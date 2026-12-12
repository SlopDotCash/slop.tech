import { createHash, randomUUID } from "node:crypto";
import { asRecord, requestJson, resolveToken, resolveUrl } from "../control.ts";
import { defineCommand, type CommandResult } from "../runner.ts";

interface SeedStep {
  readonly step: string;
  readonly target: "control" | "twins";
  readonly ok: boolean;
  readonly status: number;
  readonly detail?: string;
}

function slugOf(name: string): string {
  const clean = name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
  return clean === "" ? "acme-demo" : clean;
}

async function resetTwins(
  twinsUrl: string,
  namespace: string | undefined,
  steps: SeedStep[],
): Promise<{ readonly ok: true } | { readonly ok: false; readonly message: string }> {
  const res = await requestJson(`${twinsUrl}/__control/reset`, { method: "POST", headers: namespace !== undefined ? { "x-vibestack-namespace": namespace } : {}, json: {} });
  if (!res.ok) return res;
  steps.push({ step: "twins:reset", target: "twins", ok: res.res.ok, status: res.res.status });
  return res.res.ok ? { ok: true } : { ok: false, message: `Failed to reset twins at ${twinsUrl} (HTTP ${String(res.res.status)}).` };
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
  const res = await requestJson(`${controlUrl}/api/v1/tools/${encodeURIComponent(toolName)}`, {
    method: "POST",
    headers,
    json: input,
  });
  if (!res.ok) return res;
  const seeded = res.res.ok || res.res.status === 409;
  steps.push({ step: `control:${toolName}`, target: "control", ok: seeded, status: res.res.status });
  if (!seeded) {
    const rec = asRecord(res.res.json);
    const detail = typeof rec?.error === "string" ? `: ${rec.error}` : "";
    return { ok: false, message: `Control tool "${toolName}" failed (HTTP ${String(res.res.status)})${detail}.` };
  }
  return { ok: true, body: res.res.json };
}

const crockford = "0123456789ABCDEFGHJKMNPQRSTVWXYZ";

function seededId(prefix: "org_" | "prj_", ...parts: readonly string[]): string {
  const digest = createHash("sha256").update(parts.join("/")).digest();
  return prefix + Array.from(digest.subarray(0, 26), (byte) => crockford[byte % 32]).join("");
}

async function ownSpaceOf(
  controlUrl: string,
  headers: Readonly<Record<string, string>>,
  steps: SeedStep[],
): Promise<{ readonly ok: true; readonly org: string } | { readonly ok: false; readonly message: string }> {
  const spaces = await requestJson(`${controlUrl}/api/v1/lists/spaces`, { headers });
  if (!spaces.ok) return spaces;
  steps.push({ step: "control:spaces", target: "control", ok: spaces.res.ok, status: spaces.res.status });
  const items = asRecord(spaces.res.json)?.items;
  const own = Array.isArray(items) ? items.map(asRecord).find((item) => item?.space === "Own") : undefined;
  if (!spaces.res.ok || typeof own?.org !== "string") {
    return { ok: false, message: `The token's account has no own space at ${controlUrl} (HTTP ${String(spaces.res.status)}); sign in once with it, then seed again.` };
  }
  return { ok: true, org: own.org };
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
        readonly own: string;
        readonly team: string;
        readonly members: readonly unknown[];
        readonly projects: readonly unknown[];
      };
    }
  | { readonly ok: false; readonly message: string }
> {
  const authHeaders: Record<string, string> = token !== undefined ? { authorization: `Bearer ${token}` } : {};
  const health = await requestJson(`${controlUrl}/api/v1/health`, { headers: authHeaders });
  if (!health.ok) return health;
  steps.push({ step: "control:health", target: "control", ok: health.res.ok, status: health.res.status });
  if (!health.res.ok) {
    return { ok: false, message: `Control health check failed at ${controlUrl} (HTTP ${String(health.res.status)}).` };
  }

  const own = await ownSpaceOf(controlUrl, authHeaders, steps);
  if (!own.ok) return own;
  const team = seededId("org_", own.org, orgSlug);
  const made = await callControlTool(controlUrl, token, "identity_makeSpace", { org: team, space: "Team", name: orgName }, steps);
  if (!made.ok) return made;

  const memberSpecs = [
    { email: `ben@${orgSlug}.demo`, name: "Ben Hopper" },
    { email: `cora@${orgSlug}.demo`, name: "Cora Babbage" },
    { email: `devon@${orgSlug}.demo`, name: "Devon Turing" },
  ] as const;
  const members: unknown[] = [];
  for (const member of memberSpecs) {
    const mRes = await callControlTool(
      controlUrl,
      token,
      "identity_invite",
      { org: team, email: member.email },
      steps,
    );
    if (!mRes.ok) return mRes;
    members.push(mRes.body ?? member);
  }

  const projectSpecs = [
    { slug: "recipe-box", name: "Recipe Box" },
    { slug: "field-notes", name: "Field Notes" },
  ] as const;
  const projects: unknown[] = [];
  for (const project of projectSpecs) {
    const pRes = await callControlTool(
      controlUrl,
      token,
      "projects_create",
      { org: own.org, project: seededId("prj_", own.org, orgSlug, project.slug), origin: "Named", name: project.name },
      steps,
    );
    if (!pRes.ok) return pRes;
    projects.push(pRes.body ?? project);
  }

  return { ok: true, seeded: { own: own.org, team, members, projects } };
}

export const seedCommand = defineCommand({
  name: "seed",
  summary: "Seed a local slop.tech dev/twin environment: a demo team with invited people and projects in the token's own space, after resetting the twins with --reset",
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
    const controlUrl = resolveUrl(flags["control-url"]);
    if (controlUrl === undefined) {
      return { ok: false, message: `Invalid --control-url "${String(flags["control-url"])}". Expected an http(s) URL.`, exitCode: 2 };
    }
    const twinsUrl = resolveUrl(flags["twins-url"], "VC_TWINS_URL", "http://127.0.0.1:8788");
    if (twinsUrl === undefined) {
      return { ok: false, message: `Invalid --twins-url "${String(flags["twins-url"])}". Expected an http(s) URL.`, exitCode: 2 };
    }
    const token = resolveToken(flags.token);
    const orgName = (flags.org ?? "Acme Demo").trim() || "Acme Demo";
    const orgSlug = slugOf(orgName);
    const steps: SeedStep[] = [];

    const twinsResult = flags.reset ? await resetTwins(twinsUrl, flags.namespace, steps) : { ok: true as const };
    if (!twinsResult.ok) {
      return { ok: false, message: twinsResult.message, exitCode: 1, data: { steps } };
    }
    const twinsState = { reset: flags.reset };

    const controlResult = await seedControl(controlUrl, token, orgSlug, orgName, steps);
    if (!controlResult.ok) {
      return { ok: false, message: controlResult.message, exitCode: 1, data: { twins: twinsState, steps } };
    }

    const data = {
      controlUrl,
      twinsUrl,
      reset: flags.reset,
      orgSlug,
      orgName,
      twins: twinsState,
      control: controlResult.seeded,
      steps,
    };
    return {
      ok: true,
      data,
      lines: [
        `seeded ${orgName} (${orgSlug})`,
        `  control: ${controlUrl}  members:${String(controlResult.seeded.members.length)}  projects:${String(controlResult.seeded.projects.length)}`,
        `  twins:   ${twinsUrl}${flags.reset ? "  reset" : ""}`,
      ],
    };
  },
});
