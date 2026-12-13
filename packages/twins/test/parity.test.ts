import { generateKeyPairSync, sign } from "node:crypto";
import { Effect } from "effect";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import {
  assertNoSecrets,
  auditExternalServices,
  computeContractHash,
  createEmulatorControlClient,
  loadManifest,
  NAMESPACE_HEADER,
  resolveManifestStatus,
  SecretLeakError,
  validateCapturedExchange,
  verifyEmulatorParity,
  type CapturedExchange,
} from "vibestack/emulate";
import { startTwins, twinNames, Twins, type TwinName } from "../src/index.ts";
import { railwayTwinToken } from "../src/railway.vibe";
import { turnstileTestSecrets, turnstileTestTokens } from "../src/turnstile.vibe";
import { replayCapturedExchange, toCapturedExchange } from "./contracts.vibe";

const here = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(here, "../../..");

interface SmokeProbe {
  readonly method: "GET" | "POST";
  readonly subPath: string;
  readonly body?: unknown;
}

const smokeProbes: Readonly<Record<TwinName, SmokeProbe>> = {
  appstore: { method: "GET", subPath: "/v1/apps" },
  artifacts: { method: "GET", subPath: "/client/v4/accounts/acc_1/artifacts/namespaces" },
  boat: { method: "GET", subPath: "/sandboxes" },
  clock: { method: "GET", subPath: "/now" },
  cloudflare: { method: "GET", subPath: "/client/v4/accounts/acc_1/workers/dispatch/namespaces" },
  devices: { method: "GET", subPath: "/v1/sessions/missing" },
  email: { method: "POST", subPath: "/client/v4/accounts/acc_1/email/sending/send", body: {} },
  github: { method: "GET", subPath: "/repos/acme/app" },
  githubusercontent: { method: "GET", subPath: "/.well-known/jwks" },
  harness: { method: "GET", subPath: "/claude/api/oauth/usage" },
  llm: { method: "GET", subPath: "/openai/v1/models" },
  oauth: { method: "GET", subPath: "/google/.well-known/openid-configuration" },
  play: { method: "POST", subPath: "/androidpublisher/v3/applications/com.example.app/edits", body: {} },
  r2: { method: "GET", subPath: "/client/v4/accounts/acc_1/r2/buckets" },
  railway: { method: "POST", subPath: "/graphql/v2", body: { query: "{ me { id } }" } },
  runners: { method: "GET", subPath: "/v1/jobs/missing" },
  stripe: { method: "GET", subPath: "/v1/customers" },
  telegram: { method: "GET", subPath: "/bot123:bad/getMe" },
  turnstile: { method: "POST", subPath: "/v0/siteverify", body: { secret: "1x0000000000000000000000000000000AA", response: "XXXX.DUMMY.TOKEN.XXXX" } },
  webpush: { method: "POST", subPath: "/push/missing", body: {} },
};

function captureFilesUnder(capturesRoot: string): ReadonlyArray<{ readonly service: string; readonly filePath: string }> {
  if (!fs.existsSync(capturesRoot)) return [];
  const found: Array<{ readonly service: string; readonly filePath: string }> = [];
  for (const dir of fs.readdirSync(capturesRoot, { withFileTypes: true })) {
    if (!dir.isDirectory()) continue;
    const serviceDir = path.join(capturesRoot, dir.name);
    for (const file of fs.readdirSync(serviceDir, { withFileTypes: true })) {
      if (file.isFile() && file.name.endsWith(".json")) {
        found.push({ service: dir.name, filePath: path.join(serviceDir, file.name) });
      }
    }
  }
  return found.sort((a, b) => a.filePath.localeCompare(b.filePath));
}

function signRs256Jwt(privateKeyPem: string, claims: Readonly<Record<string, unknown>>): string {
  const head = Buffer.from(JSON.stringify({ alg: "RS256", typ: "JWT" })).toString("base64url");
  const body = Buffer.from(JSON.stringify(claims)).toString("base64url");
  const sig = sign("RSA-SHA256", Buffer.from(`${head}.${body}`), privateKeyPem).toString("base64url");
  return `${head}.${body}.${sig}`;
}

async function seedGithubParityToken(origin: string, namespace: string): Promise<string> {
  const { publicKey, privateKey } = generateKeyPairSync("rsa", { modulusLength: 2048 });
  const publicPem = publicKey.export({ type: "spki", format: "pem" }).toString();
  const privatePem = privateKey.export({ type: "pkcs8", format: "pem" }).toString();
  const nsHeaders = { "content-type": "application/json", [NAMESPACE_HEADER]: namespace };
  const appRes = await fetch(`${origin}/__control/github/app`, {
    method: "POST",
    headers: nsHeaders,
    body: JSON.stringify({ id: 901, slug: "parity-app", name: "Parity App", public_key: publicPem, installations: [{ id: 9001, account: { login: "lalalune", type: "User" }, repository_selection: "all" }] }),
  });
  expect(appRes.status).toBe(201);
  const repoRes = await fetch(`${origin}/__control/github/repo`, {
    method: "POST",
    headers: nsHeaders,
    body: JSON.stringify({ owner: "lalalune", owner_type: "User", name: "vibecloud", default_branch: "main", auto_init: true }),
  });
  expect(repoRes.status).toBe(201);
  const nowSec = Math.floor(Date.now() / 1000);
  const jwt = signRs256Jwt(privatePem, { iat: nowSec - 30, exp: nowSec + 300, iss: "901" });
  const tokRes = await fetch(`${origin}/github/app/installations/9001/access_tokens`, {
    method: "POST",
    headers: { authorization: `Bearer ${jwt}`, accept: "application/vnd.github+json", [NAMESPACE_HEADER]: namespace },
  });
  expect(tokRes.status).toBe(201);
  const tokBody = (await tokRes.json()) as { readonly token: string };
  return tokBody.token;
}

function replayTargetFor(
  service: string,
  fileName: string,
  capture: CapturedExchange,
  githubToken: string,
  namespace: string,
): { readonly path: string; readonly headers: Record<string, string>; readonly body: unknown } {
  const parsed = new URL(capture.request.url);
  const headers: Record<string, string> = { ...capture.request.headers, [NAMESPACE_HEADER]: namespace };
  if (service === "turnstile") {
    let body: unknown = capture.request.body;
    if (fileName.includes("pass")) body = { secret: turnstileTestSecrets.alwaysPass, response: turnstileTestTokens.pass };
    else if (fileName.includes("fail")) body = { secret: turnstileTestSecrets.alwaysFail, response: turnstileTestTokens.pass };
    else if (fileName.includes("spent")) body = { secret: turnstileTestSecrets.alreadySpent, response: turnstileTestTokens.pass };
    else if (fileName.includes("missing")) body = {};
    return { path: `${parsed.pathname}${parsed.search}`, headers, body };
  }
  if (service === "oauth") {
    const provider = parsed.hostname.includes("apple") ? "apple" : "google";
    return { path: `/oauth/${provider}${parsed.pathname}${parsed.search}`, headers, body: capture.request.body };
  }
  if (service === "github") {
    if (headers.authorization === "[REDACTED]") {
      headers.authorization = fileName.includes("bad-credentials") ? "Bearer ghs_invalid_parity_check" : `Bearer ${githubToken}`;
    }
    return { path: `/github${parsed.pathname}${parsed.search}`, headers, body: capture.request.body };
  }
  if (service === "railway") {
    if (headers.authorization === "[REDACTED]") headers.authorization = `Bearer ${railwayTwinToken}`;
    return { path: `/railway${parsed.pathname}${parsed.search}`, headers, body: capture.request.body };
  }
  if (service === "boat") {
    if (headers.authorization === "[REDACTED]") headers.authorization = "Bearer boat_parity_test";
    return { path: `/boat${parsed.pathname.replace(/^\/api\/v1/, "")}${parsed.search}`, headers, body: capture.request.body };
  }
  return { path: `${parsed.pathname}${parsed.search}`, headers, body: capture.request.body };
}

async function withAllTwins<A>(run: (endpoints: Readonly<Record<TwinName, string>>, origin: string) => Promise<A>): Promise<A> {
  return Effect.runPromise(
    Effect.scoped(
      Effect.gen(function* () {
        const { endpoints } = yield* Twins;
        const origin = endpoints.clock.replace(/\/clock$/, "");
        return yield* Effect.tryPromise(() => run(endpoints, origin));
      }).pipe(Effect.provide(startTwins(twinNames))),
    ),
  );
}

describe(`Emulator parity and manifest verification (spec/containers/index.md, "Story: Pay only for seconds that work"; spec/billing/index.md, "Story: Know what everything costs")`, () => {
  it(`registers all 20 services in emulators/manifest.json with zero stale hashes, zero notYet stubs, zero spike duplicates, and passing emulate audit`, () => {
    const manifest = loadManifest(repoRoot);
    const resolved = resolveManifestStatus(repoRoot, manifest);
    const registered = resolved.entries.map((e) => e.service).sort();
    const expected = [...twinNames].sort();

    expect(resolved.exists).toBe(true);
    expect(registered).toEqual(expected);
    expect(resolved.summary.total).toBe(20);
    expect(resolved.summary.stale).toBe(0);

    for (const entry of resolved.entries) {
      expect(entry.missingFiles).toEqual([]);
      expect(entry.contractHash).toBe(computeContractHash(repoRoot, entry.files));
      expect(entry.currentContractHash).toBe(entry.contractHash);
      if (entry.service !== "clock") {
        expect(entry.docsUrl).toMatch(/^https:\/\//);
      }
    }

    const srcDir = path.join(repoRoot, "packages/twins/src");
    const stubHolders = fs
      .readdirSync(srcDir)
      .filter((name) => name !== "twin.vibe" && /\.(?:vibe|ts)$/.test(name))
      .filter((name) => fs.readFileSync(path.join(srcDir, name), "utf8").includes("notYet("));
    expect(stubHolders).toEqual([]);
    expect(fs.existsSync(path.join(repoRoot, "apps/control/deploy/spikes/twins.ts"))).toBe(false);

    const audit = auditExternalServices(repoRoot);
    expect(audit.ok).toBe(true);
    expect(audit.uncovered).toEqual([]);
    expect(audit.warnings).toEqual([]);
  });

  it(`serves all 20 services over live loopback HTTP with per-namespace FaultArmory and request-log isolation`, async () => {
    await withAllTwins(async (endpoints, origin) => {
      const faultClient = createEmulatorControlClient(origin, "parity-fault-ns");
      const cleanClient = createEmulatorControlClient(origin, "parity-clean-ns");

      await fetch(`${origin}/__control/clock`, {
        method: "POST",
        headers: { "content-type": "application/json", [NAMESPACE_HEADER]: "parity-clean-ns" },
        body: JSON.stringify({ advance: 3_600_000 }),
      });

      for (const service of twinNames) {
        const probe = smokeProbes[service];
        const url = `${endpoints[service]}${probe.subPath}`;
        const body = probe.body === undefined ? undefined : JSON.stringify(probe.body);
        const baseHeaders: Record<string, string> = body === undefined ? {} : { "content-type": "application/json" };

        await faultClient.armFault({ path: `/${service}/**`, status: 429, retryAfter: 7, remaining: 1 });
        const faulted = await fetch(url, {
          method: probe.method,
          headers: { ...baseHeaders, [NAMESPACE_HEADER]: "parity-fault-ns" },
          body,
        });
        expect(faulted.status, `${service} should hit armed FaultArmory 429 in parity-fault-ns`).toBe(429);
        expect(faulted.headers.get("retry-after")).toBe("7");

        const clean = await fetch(url, {
          method: probe.method,
          headers: { ...baseHeaders, [NAMESPACE_HEADER]: "parity-clean-ns" },
          body,
        });
        expect(clean.status, `${service} must answer as a real emulator (not 501/429) in parity-clean-ns`).not.toBe(501);
        expect(clean.status).not.toBe(429);
        expect(clean.status).toBeGreaterThanOrEqual(200);
        expect(clean.status).toBeLessThan(500);
      }

      const faultRequests = await faultClient.requests();
      const cleanRequests = await cleanClient.requests();
      expect(faultRequests.length).toBe(20);
      expect(cleanRequests.length).toBe(20);
      expect(faultRequests.every((r) => r.namespace === "parity-fault-ns")).toBe(true);
      expect(cleanRequests.every((r) => r.namespace === "parity-clean-ns")).toBe(true);

      await faultClient.reset();
      const cleanState = await cleanClient.state<{ readonly clock: { readonly offset: number } }>();
      expect(cleanState.clock.offset).toBe(3_600_000);
    });
  });

  it(`enforces secret redaction on captured exchanges and verifies offline parity replay via verifyEmulatorParity`, async () => {
    const fakeSecret = ["sk", "test", "51AbCdEfGhIjKlMnOpQrStUvWxYz0123456789"].join("_");
    const fakeGithub = ["ghp", "abcdefghijklmnopqrstuvwxyz0123456789ABCD"].join("_");
    const redacted = toCapturedExchange({
      label: "redacted sample",
      status: 200,
      contentType: "application/json",
      request: {
        method: "GET",
        url: `https://api.example.test/v1/check?api_key=${fakeSecret}&ok=1`,
        headers: { authorization: `Bearer ${fakeSecret}`, "x-api-key": fakeGithub, accept: "application/json" },
        body: { token: fakeGithub, safe: "value" },
      },
      responseHeaders: { "set-cookie": "session=secret123; HttpOnly", "content-type": "application/json" },
      body: { ok: true, api_key: fakeSecret, id: "obj_123" },
    });

    expect(() => assertNoSecrets(redacted)).not.toThrow();
    expect(JSON.stringify(redacted)).not.toContain(fakeSecret);
    expect(JSON.stringify(redacted)).not.toContain(fakeGithub);
    expect(() => assertNoSecrets({ authorization: `Bearer ${fakeSecret}` })).toThrow(SecretLeakError);

    await withAllTwins(async (endpoints, origin) => {
      const oauthRes = await fetch(`${endpoints.oauth}/google/.well-known/openid-configuration`);
      const oauthCapture = toCapturedExchange({
        label: "google discovery",
        status: oauthRes.status,
        contentType: oauthRes.headers.get("content-type") ?? "application/json",
        request: {
          method: "GET",
          url: `${origin}/oauth/google/.well-known/openid-configuration`,
          headers: { accept: "application/json" },
        },
        responseHeaders: Object.fromEntries(oauthRes.headers.entries()),
        body: await oauthRes.json(),
      });
      const oauthReplay = await replayCapturedExchange(oauthCapture, origin);
      expect(oauthReplay.ok).toBe(true);
      expect(oauthReplay.issues).toEqual([]);

      const stripeRes = await fetch(`${endpoints.stripe}/v1/customers`);
      const stripeCapture = toCapturedExchange({
        label: "stripe unauthorized",
        status: stripeRes.status,
        contentType: stripeRes.headers.get("content-type") ?? "application/json",
        request: {
          method: "GET",
          url: `${origin}/stripe/v1/customers`,
          headers: { accept: "application/json" },
        },
        responseHeaders: Object.fromEntries(stripeRes.headers.entries()),
        body: await stripeRes.json(),
      });
      const stripeReplay = await replayCapturedExchange(stripeCapture, origin);
      expect(stripeReplay.ok).toBe(true);
      expect(stripeReplay.issues).toEqual([]);

      const committed = captureFilesUnder(path.join(repoRoot, "emulators/captures"));
      expect(committed.length).toBeGreaterThanOrEqual(15);
      const githubParityNs = "parity-replay-github";
      const githubToken = await seedGithubParityToken(origin, githubParityNs);
      for (const [index, item] of committed.entries()) {
        const raw: unknown = JSON.parse(fs.readFileSync(item.filePath, "utf8"));
        const validated = validateCapturedExchange(raw, item.filePath);
        expect(() => assertNoSecrets(validated)).not.toThrow();
        const ns = item.service === "github" ? githubParityNs : `parity-replay-${item.service}-${index}`;
        const target = replayTargetFor(item.service, path.basename(item.filePath), validated, githubToken, ns);
        const result = await verifyEmulatorParity({
          realCapture: validated,
          emulatorOrigin: origin,
          path: target.path,
          method: validated.request.method,
          headers: target.headers,
          body: target.body,
        });
        expect(result.issues, `capture ${item.filePath} must match local emulator`).toEqual([]);
        expect(result.ok, `capture ${item.filePath} must match local emulator`).toBe(true);
      }
    });
  });
});
