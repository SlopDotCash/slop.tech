import path from "node:path";
import * as Cloudflare from "@alchemy.run/cloudflare";
import { providers } from "@alchemy.run/cloudflare/Providers";
import * as Test from "@alchemy.run/test/Vitest";
import * as Alchemy from "alchemy";
import * as Effect from "effect/Effect";
import { expect } from "vitest";
import { resolveStage } from "vibestack/alchemy";
import { generateEd25519KeyPair, mintCacheToken, sha256Hex, verifyTrustedManifest } from "../src/crypto.ts";
import { PART_BYTES } from "../src/types.ts";
import { cacheGateway } from "./cache-gateway.ts";

const stage = resolveStage({ mode: "test", cwd: path.resolve(import.meta.dirname, "..") }).stage;
const testAuthSecret = "vibecloud-cache-workerd-test-secret-0123456789";

const CacheGatewayStack = Alchemy.Stack(
  "CacheGatewayWorkerdTest",
  { providers: providers(), state: Alchemy.localState() },
  Effect.gen(function* () {
    const pair = yield* Effect.promise(generateEd25519KeyPair);
    const env = {
      AUTH_SECRET: testAuthSecret,
      TRUSTED_SIGNING_KEY: pair.privateKeyJwk,
      TRUSTED_VERIFY_KEY: pair.publicKeyJwk,
    };
    const bucket = yield* Cloudflare.R2.Bucket("CacheBucket", {});
    const db = yield* Cloudflare.D1.Database("CacheDb", {});
    const kv = yield* Cloudflare.KV.Namespace("CacheKv", {});
    const worker = yield* cacheGateway({
      bucket,
      db,
      kv,
      env,
    });
    return { url: worker.url, publicKey: pair.publicKeyJwk };
  }),
);

const { test, beforeAll, afterAll, deploy, destroy } = Test.make({ providers: providers(), dev: true, sidecar: false, stage });

const stack = beforeAll(deploy(CacheGatewayStack));
afterAll(destroy(CacheGatewayStack));

const gatewayUrl = Effect.gen(function* () {
  const outputs = yield* stack;
  if (!outputs?.url) throw new Error("Missing local workerd CacheGateway URL");
  return outputs.url;
});

test(`Never install twice: CacheGateway boots in local workerd with real R2, D1, and KV bindings, enforces org-scoped Turbo remote cache integrity, and runs sweeps cleanly (spec/cache/index.md, "Story: Never install twice"; spec/cache/index.md, "A cached entry's content always matches the hash recorded when it was written"; spec/cache/index.md, "A project can measure only its own private cache")`, Effect.gen(function* () {
  const url = yield* gatewayUrl;
  expect(url).toMatch(/^http:\/\/(?:localhost|127\.0\.0\.1):/);

  const health = yield* Effect.promise(() => fetch(`${url}/health`).then(async (r) => ({ status: r.status, body: await r.json() })));
  expect(health).toEqual({ status: 200, body: { ok: true, service: "cache-gateway" } });

  const status = yield* Effect.promise(() => fetch(`${url}/v8/artifacts/status`).then(async (r) => ({ status: r.status, body: await r.json() })));
  expect(status).toEqual({ status: 200, body: { status: "enabled" } });

  const unauth = yield* Effect.promise(() => fetch(`${url}/v8/artifacts/abc123?teamId=org_alpha`));
  expect(unauth.status).toBe(401);

  const alphaToken = yield* Effect.promise(() =>
    mintCacheToken(testAuthSecret, { kind: "run", orgId: "org_alpha", projectId: "prj_1", trusted: true }),
  );
  const betaToken = yield* Effect.promise(() =>
    mintCacheToken(testAuthSecret, { kind: "run", orgId: "org_beta", projectId: "prj_2", trusted: true }),
  );
  const sweeperToken = yield* Effect.promise(() =>
    mintCacheToken(testAuthSecret, { kind: "sweeper" }),
  );
  const platformToken = yield* Effect.promise(() =>
    mintCacheToken(testAuthSecret, { kind: "platform" }),
  );
  const siblingToken = yield* Effect.promise(() =>
    mintCacheToken(testAuthSecret, { kind: "run", orgId: "org_alpha", projectId: "prj_3", trusted: false }),
  );

  const payload = new TextEncoder().encode("compiled-turborepo-artifact-payload");
  const digest = yield* Effect.promise(() => sha256Hex(payload));

  const put = yield* Effect.promise(() =>
    fetch(`${url}/v8/artifacts/hash-001?teamId=org_alpha`, {
      method: "PUT",
      headers: {
        authorization: `Bearer ${alphaToken}`,
        "content-type": "application/octet-stream",
        "x-content-sha256": digest,
        "x-artifact-duration": "412",
      },
      body: payload,
    }).then(async (r) => ({ status: r.status, body: (await r.json()) as { readonly sha256?: string } })),
  );
  expect(put.status).toBe(200);
  expect(put.body.sha256).toBe(digest);

  const head = yield* Effect.promise(() =>
    fetch(`${url}/v8/artifacts/hash-001?teamId=org_alpha`, {
      method: "HEAD",
      headers: { authorization: `Bearer ${alphaToken}` },
    }),
  );
  expect(head.status).toBe(200);
  expect(head.headers.get("x-content-sha256")).toBe(digest);

  const fetched = yield* Effect.promise(() =>
    fetch(`${url}/v8/artifacts/hash-001?teamId=org_alpha`, {
      headers: { authorization: `Bearer ${alphaToken}` },
    }).then(async (r) => ({ status: r.status, text: await r.text(), sha: r.headers.get("x-content-sha256") })),
  );
  expect(fetched).toEqual({ status: 200, text: "compiled-turborepo-artifact-payload", sha: digest });

  const crossOrg = yield* Effect.promise(() =>
    fetch(`${url}/v8/artifacts/hash-001?teamId=org_alpha`, {
      headers: { authorization: `Bearer ${betaToken}` },
    }),
  );
  expect(crossOrg.status).toBe(403);

  const sibling = yield* Effect.promise(() =>
    fetch(`${url}/v1/entries/sibling?kind=InstalledPackages`, {
      method: "PUT", headers: { authorization: `Bearer ${siblingToken}` }, body: "other",
    }),
  );
  expect(sibling.status).toBe(201);

  const sweepWith = (token: string) => Effect.promise(() =>
    fetch(`${url}/v1/sweep`, {
      method: "POST",
      headers: { authorization: `Bearer ${token}` },
    }).then(async (r) => ({ status: r.status, body: (await r.json()) as { readonly ok?: boolean; readonly expiredCount?: number; readonly metering?: ReadonlyArray<unknown> } })),
  );
  const cleanup = yield* sweepWith(sweeperToken);
  expect(cleanup.status).toBe(200);
  expect(cleanup.body.ok).toBe(true);
  expect(cleanup.body.expiredCount).toBe(0);
  expect(cleanup.body).not.toHaveProperty("metering");
  const sweep = yield* sweepWith(platformToken);
  expect(sweep.status).toBe(200);
  expect(sweep.body.ok).toBe(true);
  expect(sweep.body.expiredCount).toBe(0);
  expect(sweep.body.metering?.length).toBe(1);
  expect(sweep.body.metering).toMatchObject([{ byProject: { prj_1: payload.byteLength, prj_3: 5 } }]);

  const usageOf = (token: string) => Effect.promise(() =>
    fetch(`${url}/v1/usage/org_alpha?projectId=prj_3`, {
      headers: { authorization: `Bearer ${token}` },
    }).then(async (r) => ({ status: r.status, body: await r.json() })),
  );
  const usage = yield* usageOf(alphaToken);
  expect(usage.status).toBe(200);
  expect(usage.body).toEqual({
    ok: true, orgId: "org_alpha", projectId: "prj_1", entryCount: 1, bytesUsed: payload.byteLength,
    byKind: { BuildOutput: { count: 1, bytes: payload.byteLength } },
  });
  expect((yield* usageOf(siblingToken)).body).toEqual({
    ok: true, orgId: "org_alpha", projectId: "prj_3", entryCount: 1, bytesUsed: 5,
    byKind: { InstalledPackages: { count: 1, bytes: 5 } },
  });
  expect((yield* usageOf(sweeperToken)).status).toBe(403);
  expect((yield* usageOf(betaToken)).status).toBe(403);
  const { publicKey } = yield* stack;
  const proof = yield* Effect.promise(async () => {
    const target = `${url}/v1/entries/proof?kind=ProofResults`;
    const headers = { authorization: `Bearer ${alphaToken}` };
    const absent = await fetch(target, { method: "HEAD", headers });
    expect([absent.status, absent.headers.get("x-cache-status")]).toEqual([404, "miss"]);
    const stored = await fetch(target, { method: "PUT", headers, body: payload });
    expect(stored.status).toBe(201);
    const read = await fetch(target, { headers });
    const manifest = read.headers.get("x-cache-manifest") ?? "";
    const signature = read.headers.get("x-cache-manifest-signature") ?? "";
    const signed = Buffer.from(manifest, "base64url").toString();
    expect(await verifyTrustedManifest(publicKey, signed, signature)).toBe(true);
    expect(JSON.parse(signed)).toMatchObject({ projectId: "prj_1", kind: "ProofResults", sha256: digest });
    return sha256Hex(new Uint8Array(await read.arrayBuffer()));
  });
  expect(proof).toBe(digest);
  yield* Effect.promise(async () => {
    const target = `${url}/v8/artifacts/multipart?teamId=org_alpha`;
    const headers = { authorization: `Bearer ${alphaToken}` };
    const body = new Uint8Array(PART_BYTES + 317).fill(23);
    body.fill(61, PART_BYTES);
    const sha256 = await sha256Hex(body);
    const rejected = await fetch(target, { method: "PUT", headers: { ...headers, "x-content-sha256": "0".repeat(64) }, body });
    expect(rejected.status).toBe(422);
    expect((await fetch(target, { method: "HEAD", headers })).status).toBe(404);
    const accepted = await fetch(target, { method: "PUT", headers: { ...headers, "x-content-sha256": sha256 }, body });
    expect(accepted.status).toBe(200);
    const head = await fetch(target, { method: "HEAD", headers });
    expect([head.status, head.headers.get("content-length")]).toEqual([200, String(body.length)]);
    const restored = await fetch(target, { headers });
    expect([restored.status, restored.headers.get("x-content-sha256")]).toEqual([200, sha256]);
    expect(await sha256Hex(new Uint8Array(await restored.arrayBuffer()))).toBe(sha256);
  });
}));
