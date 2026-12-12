import { randomUUID } from "node:crypto";
import { defineCommand, type CommandResult } from "../runner.ts";
import { checkKeyTool, issuedKey } from "./staff.ts";

interface HttpCallResult {
  readonly ok: boolean;
  readonly status: number;
  readonly json: unknown;
  readonly text: string;
}

interface SeedStep {
  readonly step: string;
  readonly target: "control" | "twins";
  readonly ok: boolean;
  readonly status: number;
  readonly detail?: string;
}

const DEFAULT_STRIPE_KEY = "sk_test_vibecloud_seed";
const DEFAULT_CF_TOKEN = "cf_twin_token";
const DEFAULT_CF_ACCOUNT = "00000000000000000000000000000001";
const STRIPE_TEST_PAYMENT_CENTS = 5000;

function asRecord(value: unknown): Record<string, unknown> | undefined {
  if (typeof value !== "object" || value === null || Array.isArray(value)) return undefined;
  return value as Record<string, unknown>;
}

function parseJsonSafe(text: string): unknown {
  if (text.trim() === "") return undefined;
  try {
    return JSON.parse(text) as unknown;
  } catch {
    return undefined;
  }
}

function resolveHttpUrl(raw: string | undefined, envKey: string, fallback: string): string | undefined {
  const value = (raw ?? process.env[envKey] ?? fallback).trim();
  if (value === "") return undefined;
  try {
    const parsed = new URL(value);
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") return undefined;
    return parsed.toString().replace(/\/+$/, "");
  } catch {
    return undefined;
  }
}

function slugOf(name: string): string {
  const clean = name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
  return clean === "" ? "acme-demo" : clean;
}

async function callHttp(
  url: string,
  options: {
    readonly method?: "GET" | "POST";
    readonly headers?: Readonly<Record<string, string>>;
    readonly json?: unknown;
    readonly form?: Readonly<Record<string, string>>;
  } = {},
): Promise<{ readonly ok: true; readonly res: HttpCallResult } | { readonly ok: false; readonly message: string }> {
  const method = options.method ?? "GET";
  const headers: Record<string, string> = { accept: "application/json", ...options.headers };
  let body: string | undefined;
  if (options.json !== undefined) {
    headers["content-type"] = "application/json";
    body = JSON.stringify(options.json);
  } else if (options.form !== undefined) {
    headers["content-type"] = "application/x-www-form-urlencoded";
    body = new URLSearchParams(options.form).toString();
  }
  try {
    const response = await fetch(url, { method, headers, body });
    const text = await response.text();
    return {
      ok: true,
      res: {
        ok: response.ok,
        status: response.status,
        json: parseJsonSafe(text),
        text,
      },
    };
  } catch (error: unknown) {
    const detail = error instanceof Error ? error.message : String(error);
    return { ok: false, message: `Could not reach ${url}: ${detail}` };
  }
}

async function seedTwins(
  twinsUrl: string,
  orgSlug: string,
  orgName: string,
  namespace: string | undefined,
  reset: boolean,
  steps: SeedStep[],
): Promise<
  | {
      readonly ok: true;
      readonly state: {
        readonly reset: boolean;
        readonly stripeCustomerId: string | undefined;
        readonly stripePaymentIntentId: string | undefined;
        readonly artifactsNamespace: string;
        readonly artifactsRepo: string;
        readonly webpushSubscriptionId: string | undefined;
        readonly telegramBotUsername: string | undefined;
      };
    }
  | { readonly ok: false; readonly message: string }
> {
  const nsHeaders: Record<string, string> = namespace !== undefined ? { "x-vibestack-namespace": namespace } : {};

  if (reset) {
    const res = await callHttp(`${twinsUrl}/__control/reset`, { method: "POST", headers: nsHeaders, json: {} });
    if (!res.ok) return res;
    steps.push({ step: "twins:reset", target: "twins", ok: res.res.ok, status: res.res.status });
    if (!res.res.ok) return { ok: false, message: `Failed to reset twins at ${twinsUrl} (HTTP ${String(res.res.status)}).` };
  }

  const stripeHeaders = { ...nsHeaders, authorization: `Bearer ${DEFAULT_STRIPE_KEY}` };
  const cusRes = await callHttp(`${twinsUrl}/stripe/v1/customers`, {
    method: "POST",
    headers: stripeHeaders,
    form: { name: orgName, email: `owner@${orgSlug}.demo`, "metadata[org]": orgSlug },
  });
  if (!cusRes.ok) return cusRes;
  steps.push({ step: "twins:stripe:customer", target: "twins", ok: cusRes.res.ok, status: cusRes.res.status });
  if (!cusRes.res.ok) return { ok: false, message: `Stripe customer seed failed (HTTP ${String(cusRes.res.status)}).` };
  const customerId = typeof asRecord(cusRes.res.json)?.id === "string" ? String(asRecord(cusRes.res.json)?.id) : undefined;

  const piRes = await callHttp(`${twinsUrl}/stripe/v1/payment_intents`, {
    method: "POST",
    headers: stripeHeaders,
    form: {
      amount: String(STRIPE_TEST_PAYMENT_CENTS),
      currency: "usd",
      ...(customerId !== undefined ? { customer: customerId } : {}),
      payment_method: "pm_card_visa",
      confirm: "true",
    },
  });
  if (!piRes.ok) return piRes;
  steps.push({ step: "twins:stripe:topup", target: "twins", ok: piRes.res.ok, status: piRes.res.status });
  if (!piRes.res.ok) return { ok: false, message: `Stripe top-up seed failed (HTTP ${String(piRes.res.status)}).` };
  const paymentIntentId = typeof asRecord(piRes.res.json)?.id === "string" ? String(asRecord(piRes.res.json)?.id) : undefined;

  const cfHeaders = { ...nsHeaders, authorization: `Bearer ${DEFAULT_CF_TOKEN}` };
  const nsRes = await callHttp(`${twinsUrl}/artifacts/client/v4/accounts/${DEFAULT_CF_ACCOUNT}/artifacts/namespaces`, {
    method: "POST",
    headers: cfHeaders,
    json: { namespace: orgSlug },
  });
  if (!nsRes.ok) return nsRes;
  const nsOk = nsRes.res.ok || nsRes.res.status === 409;
  steps.push({ step: "twins:artifacts:namespace", target: "twins", ok: nsOk, status: nsRes.res.status });
  if (!nsOk) return { ok: false, message: `Artifacts namespace seed failed (HTTP ${String(nsRes.res.status)}).` };

  const repoName = "recipe-box";
  const repoRes = await callHttp(
    `${twinsUrl}/artifacts/client/v4/accounts/${DEFAULT_CF_ACCOUNT}/artifacts/namespaces/${orgSlug}/repos`,
    {
      method: "POST",
      headers: cfHeaders,
      json: { name: repoName, default_branch: "main" },
    },
  );
  if (!repoRes.ok) return repoRes;
  const repoOk = repoRes.res.ok || repoRes.res.status === 409;
  steps.push({ step: "twins:artifacts:repo", target: "twins", ok: repoOk, status: repoRes.res.status });
  if (!repoOk) return { ok: false, message: `Artifacts repo seed failed (HTTP ${String(repoRes.res.status)}).` };

  const botRes = await callHttp(`${twinsUrl}/__control/telegram/bot`, {
    method: "POST",
    headers: nsHeaders,
    json: { token: `555000:SEED_${orgSlug.toUpperCase().replace(/-/g, "_")}`, first_name: `${orgName} Bot`, username: `${orgSlug.replace(/-/g, "_")}_bot` },
  });
  if (!botRes.ok) return botRes;
  steps.push({ step: "twins:telegram:bot", target: "twins", ok: botRes.res.ok, status: botRes.res.status });
  const botUsername = typeof asRecord(asRecord(botRes.res.json)?.bot)?.username === "string"
    ? String(asRecord(asRecord(botRes.res.json)?.bot)?.username)
    : undefined;

  const wpRes = await callHttp(`${twinsUrl}/__control/webpush/subscriptions`, {
    method: "POST",
    headers: nsHeaders,
    json: {},
  });
  if (!wpRes.ok) return wpRes;
  steps.push({ step: "twins:webpush:subscription", target: "twins", ok: wpRes.res.ok, status: wpRes.res.status });
  const wpSubId = typeof asRecord(wpRes.res.json)?.id === "string" ? String(asRecord(wpRes.res.json)?.id) : undefined;

  return {
    ok: true,
    state: {
      reset,
      stripeCustomerId: customerId,
      stripePaymentIntentId: paymentIntentId,
      artifactsNamespace: orgSlug,
      artifactsRepo: repoName,
      webpushSubscriptionId: wpSubId,
      telegramBotUsername: botUsername,
    },
  };
}

async function callControlTool(
  controlUrl: string,
  token: string | undefined,
  toolName: string,
  input: Readonly<Record<string, unknown>>,
  steps: SeedStep[],
): Promise<{ readonly ok: true; readonly body: unknown } | { readonly ok: false; readonly message: string }> {
  const headers: Record<string, string> = { "idempotency-key": `cli-seed-${toolName}-${randomUUID()}` };
  if (token !== undefined) headers.authorization = `Bearer ${token}`;
  const res = await callHttp(`${controlUrl}/api/v1/tools/${encodeURIComponent(toolName)}`, {
    method: "POST",
    headers,
    json: input,
  });
  if (!res.ok) return res;
  steps.push({ step: `control:${toolName}`, target: "control", ok: res.res.ok, status: res.res.status });
  if (!res.res.ok) {
    const rec = asRecord(res.res.json);
    const detail = typeof rec?.error === "string" ? `: ${rec.error}` : "";
    return { ok: false, message: `Control tool "${toolName}" failed (HTTP ${String(res.res.status)})${detail}.` };
  }
  return { ok: true, body: res.res.json };
}

async function seedControl(
  controlUrl: string,
  token: string | undefined,
  orgSlug: string,
  orgName: string,
  steps: SeedStep[],
): Promise<
  | {
      readonly ok: true;
      readonly seeded: {
        readonly org: unknown;
        readonly members: readonly unknown[];
        readonly projects: readonly unknown[];
        readonly dealKey: NonNullable<ReturnType<typeof issuedKey>>;
      };
    }
  | { readonly ok: false; readonly message: string }
> {
  const authHeaders: Record<string, string> = token !== undefined ? { authorization: `Bearer ${token}` } : {};
  const health = await callHttp(`${controlUrl}/api/v1/health`, { headers: authHeaders });
  if (!health.ok) return health;
  steps.push({ step: "control:health", target: "control", ok: health.res.ok, status: health.res.status });
  if (!health.res.ok) {
    return { ok: false, message: `Control health check failed at ${controlUrl} (HTTP ${String(health.res.status)}).` };
  }

  const orgRes = await callControlTool(
    controlUrl,
    token,
    "identity_signIn",
    { org: orgSlug, door: "GitHub" },
    steps,
  );
  if (!orgRes.ok) return orgRes;
  const orgBody = asRecord(orgRes.body);
  const orgId = typeof orgBody?.orgId === "string"
    ? orgBody.orgId
    : typeof orgBody?.id === "string"
      ? orgBody.id
      : orgSlug;

  const memberSpecs = [
    { email: `ben@${orgSlug}.demo`, name: "Ben Hopper", role: "Developer" },
    { email: `cora@${orgSlug}.demo`, name: "Cora Babbage", role: "Billing" },
    { email: `devon@${orgSlug}.demo`, name: "Devon Turing", role: "Reviewer" },
  ] as const;
  const members: unknown[] = [];
  for (const member of memberSpecs) {
    const mRes = await callControlTool(
      controlUrl,
      token,
      "identity_invite",
      { org: orgId, key: member.email, role: member.role, forMe: true },
      steps,
    );
    if (!mRes.ok) return mRes;
    members.push(mRes.body ?? member);
  }

  const projectSpecs = [
    { slug: "recipe-box", name: "Recipe Box", defaultBranch: "main" },
    { slug: "field-notes", name: "Field Notes", defaultBranch: "main" },
  ] as const;
  const projects: unknown[] = [];
  for (const project of projectSpecs) {
    const pRes = await callControlTool(
      controlUrl,
      token,
      "projects_create",
      { org: orgId, project: project.slug, origin: "Named", name: project.name },
      steps,
    );
    if (!pRes.ok) return pRes;
    projects.push(pRes.body ?? project);
  }

  const offer = { org: orgId, percent: 50, uses: 10, days: 30, label: "Demo Launch 50%" };
  const keyRes = await callControlTool(controlUrl, token, "keys_issuePercent", offer, steps);
  if (!keyRes.ok) return keyRes;
  const dealKey = issuedKey(keyRes.body, offer);
  if (!dealKey) return { ok: false, message: "Control did not confirm the local demo key." };

  return {
    ok: true,
    seeded: {
      org: orgRes.body ?? { id: orgId, slug: orgSlug, name: orgName },
      members,
      projects,
      dealKey,
    },
  };
}

export const seedCommand = defineCommand({
  name: "seed",
  summary: "Seed a local slop.tech dev/twin environment with a demo org, team, projects, deal key, and Stripe test payment",
  usage: "pnpm cli seed [--control-url <url>] [--twins-url <url>] [--token <token>] [--org <name>] [--namespace <ns>] [--reset] [--json]",
  flags: {
    "control-url": { kind: "string", description: "Control API base URL (defaults to VC_CONTROL_URL or http://127.0.0.1:8787)" },
    "twins-url": { kind: "string", description: "Twins server base URL (defaults to VC_TWINS_URL or http://127.0.0.1:8788)" },
    token: { kind: "string", short: "t", description: "Bearer token for Control API (defaults to VC_STAFF_TOKEN or VC_API_TOKEN)" },
    org: { kind: "string", short: "o", description: "Demo organization name (defaults to Acme Demo)" },
    namespace: { kind: "string", short: "n", description: "Optional twin namespace header (x-vibestack-namespace)" },
    reset: { kind: "boolean", description: "Reset twins state before seeding" },
  },
  run: async ({ flags }): Promise<CommandResult> => {
    const controlUrl = resolveHttpUrl(flags["control-url"], "VC_CONTROL_URL", "http://127.0.0.1:8787");
    if (controlUrl === undefined) {
      return { ok: false, message: `Invalid --control-url "${String(flags["control-url"])}". Expected an http(s) URL.`, exitCode: 2 };
    }
    const twinsUrl = resolveHttpUrl(flags["twins-url"], "VC_TWINS_URL", "http://127.0.0.1:8788");
    if (twinsUrl === undefined) {
      return { ok: false, message: `Invalid --twins-url "${String(flags["twins-url"])}". Expected an http(s) URL.`, exitCode: 2 };
    }
    const tokenRaw = (flags.token ?? process.env.VC_STAFF_TOKEN ?? process.env.VC_API_TOKEN ?? "").trim();
    const token = tokenRaw === "" ? undefined : tokenRaw;
    const orgName = (flags.org ?? "Acme Demo").trim() || "Acme Demo";
    const orgSlug = slugOf(orgName);
    const steps: SeedStep[] = [];

    const supported = await checkKeyTool(controlUrl, token, "keys_issuePercent");
    if (!supported.ok) return supported;
    const twinsResult = await seedTwins(twinsUrl, orgSlug, orgName, flags.namespace, flags.reset, steps);
    if (!twinsResult.ok) {
      return { ok: false, message: twinsResult.message, exitCode: 1, data: { steps } };
    }

    const controlResult = await seedControl(controlUrl, token, orgSlug, orgName, steps);
    if (!controlResult.ok) {
      return { ok: false, message: controlResult.message, exitCode: 1, data: { twins: twinsResult.state, steps } };
    }

    const data = {
      controlUrl,
      twinsUrl,
      reset: flags.reset,
      orgSlug,
      orgName,
      stripeTestPaymentCents: STRIPE_TEST_PAYMENT_CENTS,
      twins: twinsResult.state,
      control: controlResult.seeded,
      steps,
    };
    const keyCode = controlResult.seeded.dealKey.code;
    return {
      ok: true,
      data,
      lines: [
        `seeded ${orgName} (${orgSlug})`,
        `  control: ${controlUrl}  members:${String(controlResult.seeded.members.length)}  projects:${String(controlResult.seeded.projects.length)}  key:${keyCode}`,
        `  twins:   ${twinsUrl}  customer:${twinsResult.state.stripeCustomerId ?? "-"}  test payment:$${(STRIPE_TEST_PAYMENT_CENTS / 100).toFixed(2)}  repo:${twinsResult.state.artifactsNamespace}/${twinsResult.state.artifactsRepo}  webpush:${twinsResult.state.webpushSubscriptionId ?? "-"}`,
      ],
    };
  },
});
