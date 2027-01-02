// spec/cache/index.md, "Story: Never install twice"; spec/cache/index.md, "Story: Keep my cache mine"; spec/cache/index.md, "Story: Forget what nobody uses"
import { createServer } from "node:http";
import { DatabaseSync, type SQLInputValue } from "node:sqlite";
import { describe, expect, it } from "vitest";
import { PART_BYTES } from "../src/types.ts";
import {
  BYTES_PER_GB,
  DAY_MS,
  cacheGatewayWorker,
  createD1MetadataIndex,
  createKvMetadataIndex,
  createMemoryBlobStore,
  createMemoryMetadataIndex,
  generateEd25519KeyPair,
  mintCacheToken,
  sha256Hex,
  verifyCacheToken,
  type CacheEntryRecord,
  type CacheGatewayEnv,
  type D1DatabaseLike,
  type D1PreparedStatementLike,
  type KvNamespaceLike,
  type MeteringRecord,
} from "../src/index.ts";

const AUTH_SECRET = "test-cache-gateway-hmac-secret";
const enc = new TextEncoder();

function sqliteD1(sqlite: DatabaseSync): D1DatabaseLike {
  const queries = new WeakMap<D1PreparedStatementLike, () => unknown[]>();
  const d1: D1DatabaseLike = {
    prepare(query) {
      const statement = sqlite.prepare(query);
      let bindings: SQLInputValue[] = [];
      const allRows = () => statement.all(...bindings);
      const prepared: D1PreparedStatementLike = {
        bind(...values) {
          bindings = values.map((value) => {
            if (typeof value === "string" || typeof value === "number" || value === null) return value;
            throw new Error("Unexpected D1 binding");
          });
          return prepared;
        },
        first<T>() { return Promise.resolve((statement.get(...bindings) ?? null) as T | null); },
        all<T>() { return Promise.resolve({ results: allRows() as T[] }); },
        run() { return Promise.resolve(statement.run(...bindings)); },
      };
      queries.set(prepared, allRows);
      return prepared;
    },
    batch<T>(statements: readonly D1PreparedStatementLike[]) {
      sqlite.exec("BEGIN");
      try {
        const results = statements.map((statement) => {
          const execute = queries.get(statement);
          if (!execute) throw new Error("Wrong D1 connection");
          return { results: execute() as T[] };
        });
        sqlite.exec("COMMIT");
        return Promise.resolve(results);
      } catch (error) {
        sqlite.exec("ROLLBACK");
        return Promise.reject(error instanceof Error ? error : new Error("D1 batch failed", { cause: error }));
      }
    },
  };
  return d1;
}

async function makeFixture(options?: { readonly quotaBytes?: number; readonly gbMonthMillicents?: number }) {
  let currentMs = Date.parse("2026-12-06T00:00:00.000Z");
  const keys = await generateEd25519KeyPair();
  const blobStore = createMemoryBlobStore();
  const metadataIndex = createMemoryMetadataIndex();
  const emittedMetering: MeteringRecord[] = [];
  const env: CacheGatewayEnv = {
    AUTH_SECRET,
    TRUSTED_SIGNING_KEY: keys.privateKeyJwk,
    TRUSTED_VERIFY_KEY: keys.publicKeyJwk,
    QUOTA_BYTES: options?.quotaBytes ?? 1024,
    GB_MONTH_MILLICENTS: options?.gbMonthMillicents ?? 1_500,
    blobStore,
    metadataIndex,
    now: () => currentMs,
    onMetering: (records) => {
      emittedMetering.push(...records);
    },
  };
  const call = (path: string, init?: RequestInit) =>
    cacheGatewayWorker.fetch(new Request(`https://cache.vibecloud.test${path}`, init), env);
  return {
    env,
    keys,
    blobStore,
    metadataIndex,
    emittedMetering,
    call,
    advanceMs: (delta: number) => {
      currentMs += delta;
    },
    nowMs: () => currentMs,
  };
}

async function readAtExpiry(env: CacheGatewayEnv, token: string, record: CacheEntryRecord | null) {
  const bucket = env.blobStore;
  if (!bucket || !record) throw new Error("Expected a stored cache entry");
  const expires = record.lastAccessedAtMs + record.ttlMs;
  for (const method of ["GET", "HEAD"]) {
    let now = expires - 1;
    const finishAtExpiry = async <T>(pending: Promise<T>) => {
      const result = await pending;
      now = expires;
      return result;
    };
    const headers = { authorization: `Bearer ${token}` };
    const response = await cacheGatewayWorker.fetch(new Request(`https://cache.example/v1/entries/${record.key}`, { method, headers }), {
      ...env,
      now: () => now,
      blobStore: {
        ...bucket,
        get: (key) => finishAtExpiry(bucket.get(key)),
        head: (key) => finishAtExpiry(bucket.head(key)),
      },
    });
    expect(now).toBe(expires);
    expect([response.status, response.headers.get("x-cache-status")]).toEqual([404, "miss"]);
  }
}

describe(`Cache Gateway Worker (spec/cache/index.md, "Story: Never install twice"; spec/cache/index.md, "Story: Keep my cache mine"; spec/cache/index.md, "Story: Forget what nobody uses")`, () => {
  it(`rejects blank signing secrets and empty org identities in cache tokens (spec/cache/index.md, "Story: Keep my cache mine")`, async () => {
    await expect(mintCacheToken("   ", { kind: "org", orgId: "org-a" })).rejects.toThrow("Missing cache token signing material");
    const valid = await mintCacheToken(AUTH_SECRET, { kind: "org", orgId: "org-a" });
    expect(await verifyCacheToken("   ", valid, Date.now())).toBeNull();
    const emptyOrg = await mintCacheToken(AUTH_SECRET, { kind: "org", orgId: "" });
    expect(await verifyCacheToken(AUTH_SECRET, emptyOrg, Date.now())).toBeNull();
    const blankOrgRun = await mintCacheToken(AUTH_SECRET, { kind: "run", orgId: "  ", projectId: "proj-1", trusted: false });
    expect(await verifyCacheToken(AUTH_SECRET, blankOrgRun, Date.now())).toBeNull();
    expect(await verifyCacheToken(AUTH_SECRET, valid, Date.now())).toMatchObject({ kind: "org", orgId: "org-a" });
  });

  it(`verifies SHA-256 integrity on upload and download and refuses duplicate writes (spec/cache/index.md, "A cached entry's content always matches the hash recorded when it was written")`, async () => {
    const fx = await makeFixture();
    const runToken = await mintCacheToken(AUTH_SECRET, { kind: "run", orgId: "org-a", projectId: "proj-1", trusted: false });
    const payload = enc.encode("compiled-bundle-v1");
    const goodSha = await sha256Hex(payload);
    const badSha = "0".repeat(64);

    for (const method of ["GET", "HEAD"]) {
      const init = { method, headers: { authorization: `Bearer ${runToken}` } };
      const miss = await fx.call("/v1/entries/build-1", init);
      expect([miss.status, miss.headers.get("x-cache-status")]).toEqual([404, "miss"]);
      const wrongRoute = await fx.call("/v1/unknown/build-1", init);
      expect([wrongRoute.status, wrongRoute.headers.get("x-cache-status")]).toEqual([404, null]);
    }

    const malformed = await fx.call("/v1/entries/build-1?kind=BuildOutput", {
      method: "PUT",
      headers: { authorization: `Bearer ${runToken}`, "x-content-sha256": "not-hex" },
      body: payload,
    });
    expect(malformed.status).toBe(400);

    const mismatched = await fx.call("/v1/entries/build-1?kind=BuildOutput", {
      method: "PUT",
      headers: { authorization: `Bearer ${runToken}`, "x-content-sha256": badSha },
      body: payload,
    });
    expect(mismatched.status).toBe(422);
    expect(((await mismatched.json()) as { error: string }).error).toBe("digest_mismatch");

    const stored = await fx.call("/v1/entries/build-1?kind=BuildOutput", {
      method: "PUT",
      headers: { authorization: `Bearer ${runToken}`, "x-content-sha256": goodSha },
      body: payload,
    });
    expect(stored.status).toBe(201);
    expect(stored.headers.get("x-content-sha256")).toBe(goodSha);

    const duplicate = await fx.call("/v1/entries/build-1?kind=BuildOutput", {
      method: "PUT",
      headers: { authorization: `Bearer ${runToken}` },
      body: enc.encode("different-payload"),
    });
    expect(duplicate.status).toBe(409);

    const fetched = await fx.call("/v1/entries/build-1", {
      method: "GET",
      headers: { authorization: `Bearer ${runToken}` },
    });
    expect(fetched.status).toBe(200);
    expect(await fetched.text()).toBe("compiled-bundle-v1");
    expect(fetched.headers.get("x-cache-hits")).toBe("1");

    const headers = { authorization: `Bearer ${runToken}` };
    for (const method of ["GET", "HEAD"]) {
      const original = await fx.metadataIndex.get("org:org-a", "build-1");
      if (!original) throw new Error("Missing size check fixture");
      await fx.metadataIndex.put({ ...original, sizeBytes: original.sizeBytes + 1 });
      const drift = await fx.call("/v1/entries/build-1", { method, headers });
      expect([drift.status, drift.headers.get("x-cache-status")]).toEqual([422, null]);
      expect(await fx.metadataIndex.get("org:org-a", "build-1")).toBeNull();
      expect(fx.blobStore.rawMap.has(original.r2Key)).toBe(false);
      expect((await fx.call("/v1/entries/build-1", { method: "PUT", headers, body: payload })).status).toBe(201);
      for (const missing of [false, true]) {
        const uploaded = await fx.metadataIndex.get("org:org-a", "build-1");
        if (uploaded === null) throw new Error("Missing uploaded cache record");
        if (missing) fx.blobStore.rawMap.delete(uploaded.r2Key);
        else fx.blobStore.rawMap.set(uploaded.r2Key, { body: method === "GET" ? new Uint8Array(payload.length) : payload.slice(1) });
        const broken = await fx.call("/v1/entries/build-1", { method, headers });
        expect([broken.status, broken.headers.get("x-cache-status")]).toEqual([422, null]);
        if (method === "GET") expect(await broken.json()).toMatchObject({ error: "integrity_check_failed" });
        expect((await fx.call("/v1/entries/build-1", { method: "PUT", headers, body: payload })).status).toBe(201);
        expect(await (await fx.call("/v1/entries/build-1", { headers })).text()).toBe("compiled-bundle-v1");
      }
    }
  });

  it(`enforces org and project namespace isolation while sharing platform-written packages and toolchains (spec/cache/index.md, "Story: Keep my cache mine")`, async () => {
    const fx = await makeFixture();
    const orgARun1 = await mintCacheToken(AUTH_SECRET, { kind: "run", orgId: "org-a", projectId: "proj-1", trusted: false });
    const orgARun2 = await mintCacheToken(AUTH_SECRET, { kind: "run", orgId: "org-a", projectId: "proj-2", trusted: false });
    const orgBRun = await mintCacheToken(AUTH_SECRET, { kind: "run", orgId: "org-b", projectId: "proj-9", trusted: false });
    const platformToken = await mintCacheToken(AUTH_SECRET, { kind: "platform" });

    const unauthWrite = await fx.call("/v1/entries/secret-1?namespace=org:org-a", {
      method: "PUT",
      body: enc.encode("nope"),
    });
    expect(unauthWrite.status).toBe(401);

    const unauthorized = new Request("https://cache.vibecloud.test/v1/entries/incoming?namespace=org:org-a", {
      method: "PUT",
      body: enc.encode("unauthorized"),
    });
    expect((await cacheGatewayWorker.fetch(unauthorized, fx.env)).status).toBe(401);
    expect(unauthorized.bodyUsed).toBe(false);

    const putA = await fx.call("/v1/entries/secret-1?kind=InstalledPackages", {
      method: "PUT",
      headers: { authorization: `Bearer ${orgARun1}` },
      body: enc.encode("org-a-node-modules"),
    });
    expect(putA.status).toBe(201);

    const crossOrgRead = await fx.call("/v1/entries/secret-1?namespace=org:org-a", {
      method: "GET",
      headers: { authorization: `Bearer ${orgBRun}` },
    });
    expect(crossOrgRead.status).toBe(403);

    const crossOrgWrite = await fx.call("/v1/entries/planted?namespace=org:org-a", {
      method: "PUT",
      headers: { authorization: `Bearer ${orgBRun}` },
      body: enc.encode("planted"),
    });
    expect(crossOrgWrite.status).toBe(403);

    const crossProjectRead = await fx.call("/v1/entries/secret-1?namespace=org:org-a", {
      method: "GET",
      headers: { authorization: `Bearer ${orgARun2}` },
    });
    expect(crossProjectRead.status).toBe(403);
    const siblingToken = await mintCacheToken(AUTH_SECRET, { kind: "org", orgId: "org-a", projectId: "proj-2" });
    for (const token of [orgARun2, siblingToken]) {
      const headers = { authorization: `Bearer ${token}` };
      expect((await fx.call("/v1/entries/secret-1", { method: "HEAD", headers })).status).toBe(403);
      expect((await fx.call("/v1/entries/secret-1", { method: "DELETE", headers })).status).toBe(403);
      expect((await fx.call("/v1/entries/secret-1", { method: "PUT", headers, body: "replacement" })).status).toBe(403);
    }
    const owner = { authorization: `Bearer ${orgARun1}` };
    expect(await (await fx.call("/v1/entries/secret-1", { headers: owner })).text()).toBe("org-a-node-modules");
    const artifact = "/v8/artifacts/shared-hash";
    const original = await fx.call(artifact, { method: "PUT", headers: owner, body: "same-content" });
    expect(original.status).toBe(200);
    const peer = { authorization: `Bearer ${orgARun2}` };
    const firstProject = await fx.metadataIndex.listNamespace("org:org-a", "proj-1");
    const output = firstProject.find((entry) => entry.kind === "BuildOutput");
    expect(output).toBeDefined();
    const privateEntry = `/v1/entries/${encodeURIComponent(output!.key)}`;
    for (const method of ["HEAD", "GET", "PUT"]) {
      const request = { method, headers: peer, ...(method === "PUT" ? { body: "same-content" } : {}) };
      expect((await fx.call(privateEntry, request)).status).toBe(403);
      expect((await fx.call(`${artifact}?teamId=org-b`, request)).status).toBe(403);
      if (method !== "PUT") expect((await fx.call(artifact, request)).status).toBe(404);
    }
    const sibling = await fx.call(artifact, { method: "PUT", headers: peer, body: "sibling-content" });
    expect(sibling.status).toBe(200);
    expect(await sibling.json()).toMatchObject({ alreadyCached: false });
    expect(await (await fx.call(artifact, { headers: owner })).text()).toBe("same-content");
    expect(await (await fx.call(artifact, { headers: { authorization: `Bearer ${siblingToken}` } })).text()).toBe("sibling-content");
    const sweeper = await mintCacheToken(AUTH_SECRET, { kind: "sweeper" });
    expect((await fx.call("/v1/entries/peer?kind=Browsers", { method: "PUT", headers: peer, body: "peer" })).status).toBe(201);
    const usage = (token: string) => fx.call("/v1/usage/org-a?projectId=proj-1", {
      headers: { authorization: `Bearer ${token}`, "x-cache-project-id": "proj-1" },
    });
    expect((await fx.call("/v1/usage/org-a")).status).toBe(401);
    expect((await usage(orgBRun)).status).toBe(403);
    expect((await usage(sweeper)).status).toBe(403);
    const cleanup = await fx.call("/v1/sweep", { method: "POST", headers: { authorization: `Bearer ${sweeper}` } });
    expect(cleanup.status).toBe(200);
    expect(await cleanup.json()).toEqual({
      ok: true, sweptAtMs: fx.nowMs(), expiredCount: 0, expiredBytes: 0, evictedCount: 0, evictedBytes: 0,
    });
    const siblingBytes = enc.encode("sibling-content").length;
    const byProject = { "proj-1": enc.encode("org-a-node-modules").length + enc.encode("same-content").length, "proj-2": 4 + siblingBytes };
    expect(fx.emittedMetering).toMatchObject([{ orgId: "org-a", byProject }]);
    const orgToken = await mintCacheToken(AUTH_SECRET, { kind: "org", orgId: "org-a" });
    const organization = { authorization: `Bearer ${orgToken}` };
    const embeddedProject = `/v8/artifacts/${encodeURIComponent("proj-1/shared-hash")}`;
    expect((await fx.call(artifact, { headers: organization })).status).toBe(404);
    expect((await fx.call(embeddedProject, { headers: organization })).status).toBe(404);
    for (const token of [orgToken, platformToken]) {
      expect(await (await usage(token)).json()).toMatchObject({
        ok: true, orgId: "org-a", entryCount: 4, bytesUsed: byProject["proj-1"] + byProject["proj-2"],
        byProject, recentMetering: fx.emittedMetering, billedGb: (byProject["proj-1"] + byProject["proj-2"]) / BYTES_PER_GB,
      });
    }
    for (const token of [orgARun2, siblingToken]) {
      const response = await usage(token);
      expect(response.status).toBe(200);
      expect(response.headers.get("cache-control")).toBe("private, no-store");
      expect(await response.json()).toEqual({
        ok: true, orgId: "org-a", projectId: "proj-2", entryCount: 2, bytesUsed: byProject["proj-2"],
        byKind: { Browsers: { count: 1, bytes: 4 }, BuildOutput: { count: 1, bytes: siblingBytes } },
      });
    }
    for (const token of [platformToken, sweeper]) {
      const headers = { authorization: `Bearer ${token}` };
      for (const method of ["GET", "HEAD"]) {
        for (const path of ["/v1/entries/secret-1?namespace=org:org-a", "/v8/artifacts/shared-hash?teamId=org-a"]) {
          expect((await fx.call(path, { method, headers })).status).toBe(403);
        }
      }
    }
    const removed = await fx.call("/v1/entries/secret-1?namespace=org:org-a", {
      method: "DELETE", headers: { authorization: `Bearer ${sweeper}` },
    });
    expect(removed.status).toBe(200);
    expect((await fx.call("/v1/entries/secret-1", { headers: owner })).status).toBe(404);

    const nonPlatformShared = await fx.call("/v1/entries/node-26?namespace=shared&kind=Toolchains", {
      method: "PUT",
      headers: { authorization: `Bearer ${orgARun1}` },
      body: enc.encode("toolchain-tarball"),
    });
    expect(nonPlatformShared.status).toBe(403);

    const nonShareableKind = await fx.call("/v1/entries/bad?namespace=shared&kind=BuildOutput", {
      method: "PUT",
      headers: { authorization: `Bearer ${platformToken}` },
      body: enc.encode("private-output"),
    });
    expect(nonShareableKind.status).toBe(403);

    const sharedToolchain = await fx.call("/v1/entries/dafny-4.9?namespace=shared&kind=Toolchains", {
      method: "PUT",
      headers: { authorization: `Bearer ${platformToken}` },
      body: enc.encode("dafny-binary-image"),
    });
    expect(sharedToolchain.status).toBe(201);

    const readByOrgB = await fx.call("/v1/entries/dafny-4.9?namespace=shared", {
      method: "GET",
      headers: { authorization: `Bearer ${orgBRun}` },
    });
    expect(readByOrgB.status).toBe(200);
    expect(await readByOrgB.text()).toBe("dafny-binary-image");
    expect(readByOrgB.headers.get("x-cache-lent")).toBe("1");
    const published = await fx.call("/v1/entries/dafny-4.9?namespace=shared");
    expect(await published.text()).toBe("dafny-binary-image");
    expect(published.headers.get("x-cache-lent")).toBe("2");

    const usageB = await fx.call("/v1/usage/org-b", {
      method: "GET",
      headers: { authorization: `Bearer ${orgBRun}` },
    });
    expect(usageB.status).toBe(200);
    expect(((await usageB.json()) as { bytesUsed: number }).bytesUsed).toBe(0);
  });

  it(`signs trusted main manifests with Ed25519, verifies on read, and refuses untrusted overwrites or reliance (spec/cache/index.md, "The project restores its own entries, a check on a merged change only trusted ones, and any other project only shared ones")`, async () => {
    const fx = await makeFixture();
    const branchRun = await mintCacheToken(AUTH_SECRET, { kind: "run", orgId: "org-a", projectId: "proj-1", trusted: false });
    const mainRun = await mintCacheToken(AUTH_SECRET, { kind: "run", orgId: "org-a", projectId: "proj-1", trusted: true });

    const branchProof = await fx.call("/v1/entries/proof-branch?kind=ProofResults", {
      method: "PUT",
      headers: { authorization: `Bearer ${branchRun}` },
      body: enc.encode("branch-proof-ok"),
    });
    expect(branchProof.status).toBe(201);

    const branchReuse = await fx.call("/v1/entries/proof-branch", {
      method: "GET",
      headers: { authorization: `Bearer ${branchRun}` },
    });
    expect(branchReuse.status).toBe(200);

    const mainRefusesBranchProof = await fx.call("/v1/entries/proof-branch", {
      method: "GET",
      headers: { authorization: `Bearer ${mainRun}` },
    });
    expect(mainRefusesBranchProof.status).toBe(403);
    expect(((await mainRefusesBranchProof.json()) as { error: string }).error).toBe("untrusted_proof_not_reusable");

    const trustedProof = await fx.call("/v1/entries/proof-main?kind=ProofResults", {
      method: "PUT",
      headers: { authorization: `Bearer ${mainRun}` },
      body: enc.encode("verified-dafny-proof"),
    });
    expect(trustedProof.status).toBe(201);
    const sig = trustedProof.headers.get("x-cache-manifest-signature");
    expect(sig).toBeTruthy();

    const untrustedOverwrite = await fx.call("/v1/entries/proof-main?kind=ProofResults", {
      method: "PUT",
      headers: { authorization: `Bearer ${branchRun}` },
      body: enc.encode("forged-proof"),
    });
    expect(untrustedOverwrite.status).toBe(403);
    expect(((await untrustedOverwrite.json()) as { error: string }).error).toBe("trusted_overwrite_forbidden");

    const untrustedDelete = await fx.call("/v1/entries/proof-main", {
      method: "DELETE",
      headers: { authorization: `Bearer ${branchRun}` },
    });
    expect(untrustedDelete.status).toBe(403);

    const probe = (key: string) => fx.call(`/v1/entries/${key}`, { method: "HEAD", headers: { authorization: `Bearer ${mainRun}` } });
    expect((await probe("proof-branch")).status).toBe(403);
    const proofHead = await probe("proof-main");
    expect(proofHead.status).toBe(200);
    expect(proofHead.headers.get("x-cache-manifest-signature")).toBe(sig);
    expect([proofHead.headers.get("x-cache-hits"), proofHead.headers.get("x-cache-relied")]).toEqual(["0", "0"]);

    const trustedRead = await fx.call("/v1/entries/proof-main", {
      method: "GET",
      headers: { authorization: `Bearer ${mainRun}` },
    });
    expect(trustedRead.status).toBe(200);
    expect(await trustedRead.text()).toBe("verified-dafny-proof");
    expect(trustedRead.headers.get("x-cache-hits")).toBe("1");
    expect(trustedRead.headers.get("x-cache-relied")).toBe("1");
    expect(trustedRead.headers.get("x-cache-manifest-signature")).toBe(sig);

    const storedRecord = await fx.metadataIndex.get("org:org-a", "proof-main");
    expect(storedRecord).not.toBeNull();
    await fx.metadataIndex.put({ ...storedRecord!, manifestSignature: "AAAAtamperedSignature" });
    expect((await probe("proof-main")).status).toBe(422);
    const tamperedRead = await fx.call("/v1/entries/proof-main", {
      method: "GET",
      headers: { authorization: `Bearer ${mainRun}` },
    });
    expect(tamperedRead.status).toBe(422);
    expect(((await tamperedRead.json()) as { error: string }).error).toBe("invalid_manifest_signature");
  });

  it(`enforces org quota with LRU eviction while never evicting shared entries (spec/cache/index.md, "An organization holds at most 20 GB: making room for an entry evicts just enough")`, async () => {
    const fx = await makeFixture({ quotaBytes: 100 });
    const runToken = await mintCacheToken(AUTH_SECRET, { kind: "run", orgId: "org-a", projectId: "proj-1", trusted: false });
    const platformToken = await mintCacheToken(AUTH_SECRET, { kind: "platform" });

    const tooBig = await fx.call("/v1/entries/huge?kind=BuildOutput", {
      method: "PUT",
      headers: { authorization: `Bearer ${runToken}` },
      body: new Uint8Array(101).fill(1),
    });
    expect(tooBig.status).toBe(413);
    const declared = new Request("https://cache.vibecloud.test/v8/artifacts/too-big", {
      method: "PUT", headers: { authorization: `Bearer ${runToken}`, "content-length": "101" }, body: "tiny",
    });
    expect((await cacheGatewayWorker.fetch(declared, fx.env)).status).toBe(413);
    expect(declared.bodyUsed).toBe(false);
    const fallback = await makeFixture({ quotaBytes: PART_BYTES * 2 });
    const headers = { authorization: `Bearer ${runToken}` };
    const path = "/v1/entries/valid";
    expect((await fallback.call(path, { method: "PUT", headers, body: "existing" })).status).toBe(201);
    const reduced = { ...fallback.env, QUOTA_BYTES: 1 };
    for (const method of ["HEAD", "GET"]) {
      const probe = await cacheGatewayWorker.fetch(new Request("https://cache.example" + path, { method, headers }), reduced);
      expect(probe.status).toBe(200);
      expect(probe.headers.get("content-length")).toBe("8");
      if (method === "GET") expect(await probe.text()).toBe("existing");
    }
    const excess = new Request("https://cache.example/v1/entries/new", { method: "PUT", headers, body: "new" });
    expect((await cacheGatewayWorker.fetch(excess, reduced)).status).toBe(413);
    const oversized = new Uint8Array(PART_BYTES + 1).fill(7);
    const refused = await fallback.call("/v1/entries/large", { method: "PUT", headers, body: oversized });
    expect(refused.status).toBe(413);
    expect(await refused.json()).toMatchObject({ error: "streaming_required" });
    const incorrect = await fallback.call("/v1/entries/short", {
      method: "PUT", headers: { ...headers, "content-length": "12" }, body: "tiny",
    });
    expect(incorrect.status).toBe(422);
    expect(await (await fallback.call(path, { headers })).text()).toBe("existing");
    const small = await fallback.metadataIndex.get("org:org-a", "valid");
    if (!small) throw new Error("Missing existing cache entry");
    const large = { ...small, sizeBytes: oversized.length, sha256: await sha256Hex(oversized) };
    fallback.blobStore.rawMap.set(large.r2Key, { body: oversized });
    await fallback.metadataIndex.put(large);
    for (const method of ["HEAD", "GET", "PUT"]) {
      const blocked = await fallback.call(path, { method, headers, ...(method === "PUT" ? { body: "new" } : {}) });
      expect([blocked.status, blocked.headers.get("x-cache-status")]).toEqual([413, null]);
    }
    expect(await fallback.metadataIndex.get("org:org-a", "valid")).toEqual(large);
    expect(fallback.blobStore.rawMap.get(large.r2Key)?.body).toBe(oversized);

    const sqlite = new DatabaseSync(":memory:");
    try {
      for (const metadataIndex of [createMemoryMetadataIndex(), createD1MetadataIndex(sqliteD1(sqlite))]) {
        let now = fx.nowMs() - 20 * DAY_MS;
        const env = { AUTH_SECRET, QUOTA_BYTES: 2, blobStore: createMemoryBlobStore(), metadataIndex, now: () => now };
        const call = (key: string, init: RequestInit) =>
          cacheGatewayWorker.fetch(new Request(`https://cache.example/v1/entries/${key}`, init), env);
        expect((await call("tool?kind=Toolchains", { method: "PUT", headers, body: "a" })).status).toBe(201);
        now += 6 * DAY_MS;
        expect((await call("output?kind=BuildOutput", { method: "PUT", headers, body: "b" })).status).toBe(201);
        now += 14 * DAY_MS - 1;
        const body = new ReadableStream<Uint8Array>({
          pull(controller) {
            now += 1;
            controller.enqueue(enc.encode("c"));
            controller.close();
          },
        }, { highWaterMark: 0 });
        const upload = { method: "PUT", headers, body, duplex: "half" } as const;
        const admitted = await call("incoming?kind=BuildOutput", upload);
        expect(admitted.status).toBe(201);
        expect(await admitted.json()).toMatchObject({
          evictedKeys: [], evictedBytes: 0, entry: { expiresAtMs: now + 14 * DAY_MS },
        });
        expect(await metadataIndex.get("org:org-a", "incoming")).toMatchObject({ admittedAtMs: now, lastAccessedAtMs: now });
        expect(await metadataIndex.get("org:org-a", "output")).toBeNull();
        expect(await (await call("tool", { headers })).text()).toBe("a");
      }
    } finally {
      sqlite.close();
    }

    const sharedLarge = await fx.call("/v1/entries/shared-big?namespace=shared&kind=PackageStore", {
      method: "PUT",
      headers: { authorization: `Bearer ${platformToken}` },
      body: new Uint8Array(150).fill(7),
    });
    expect(sharedLarge.status).toBe(201);

    await fx.call("/v1/entries/entry-a?kind=BuildOutput", { method: "PUT", headers: { authorization: `Bearer ${runToken}` }, body: new Uint8Array(40).fill(1) });
    fx.advanceMs(1_000);
    await fx.call("/v1/entries/entry-b?kind=BuildOutput", { method: "PUT", headers: { authorization: `Bearer ${runToken}` }, body: new Uint8Array(40).fill(2) });
    fx.advanceMs(1_000);
    await fx.call("/v1/entries/entry-a", { method: "GET", headers: { authorization: `Bearer ${runToken}` } });
    fx.advanceMs(1_000);

    const putC = await fx.call("/v1/entries/entry-c?kind=BuildOutput", {
      method: "PUT",
      headers: { authorization: `Bearer ${runToken}` },
      body: new Uint8Array(40).fill(3),
    });
    expect(putC.status).toBe(201);
    const putCBody = (await putC.json()) as { evictedKeys: string[]; evictedBytes: number };
    expect(putCBody.evictedKeys).toEqual(["entry-b"]);
    expect(putCBody.evictedBytes).toBe(40);

    expect((await fx.call("/v1/entries/entry-b", { method: "HEAD", headers: { authorization: `Bearer ${runToken}` } })).status).toBe(404);
    expect((await fx.call("/v1/entries/entry-a", { method: "HEAD", headers: { authorization: `Bearer ${runToken}` } })).status).toBe(200);
    expect((await fx.call("/v1/entries/entry-c", { method: "HEAD", headers: { authorization: `Bearer ${runToken}` } })).status).toBe(200);
    expect((await fx.call("/v1/entries/shared-big?namespace=shared", { method: "HEAD" })).status).toBe(200);

    const sibling = await mintCacheToken(AUTH_SECRET, { kind: "run", orgId: "org-a", projectId: "proj-2" });
    const replaced = await fx.call("/v1/entries/sibling", {
      method: "PUT", headers: { authorization: `Bearer ${sibling}` }, body: new Uint8Array(100),
    });
    expect(replaced.status).toBe(201);
    expect(await replaced.json()).toMatchObject({ evictedKeys: [], evictedBytes: 0 });
    expect(await (await fx.call("/v1/usage/org-a", { headers: { authorization: `Bearer ${runToken}` } })).json())
      .toEqual({ ok: true, orgId: "org-a", projectId: "proj-1", entryCount: 0, bytesUsed: 0, byKind: {} });
  });

  it(`expires outputs and installed packages at 14d for every writer, proofs at 30d, and allows re-caching (spec/cache/index.md, "Build outputs and installed packages are kept 14 days unused, everything else 30")`, async () => {
    const fx = await makeFixture();
    const branchToken = await mintCacheToken(AUTH_SECRET, { kind: "run", orgId: "org-a", projectId: "proj-1", trusted: false });
    const mainToken = await mintCacheToken(AUTH_SECRET, { kind: "run", orgId: "org-a", projectId: "proj-1", trusted: true });
    const sweeperToken = await mintCacheToken(AUTH_SECRET, { kind: "sweeper" });

    await fx.call("/v1/entries/branch-out?kind=BuildOutput", { method: "PUT", headers: { authorization: `Bearer ${branchToken}` }, body: enc.encode("branch-v1") });
    await fx.call("/v1/entries/main-out?kind=BuildOutput", { method: "PUT", headers: { authorization: `Bearer ${mainToken}` }, body: enc.encode("main-v1") });
    const headers = { authorization: `Bearer ${mainToken}` };
    for (const kind of ["ProofResults", "InstalledPackages"]) {
      expect((await fx.call(`/v1/entries/${kind}?kind=${kind}`, { method: "PUT", headers, body: "main" })).status).toBe(201);
    }

    const branch = await fx.metadataIndex.get("org:org-a", "branch-out");
    await readAtExpiry(fx.env, branchToken, branch);
    expect(await fx.metadataIndex.get("org:org-a", "branch-out")).toEqual(branch);
    fx.advanceMs(13 * DAY_MS);
    expect((await fx.call("/v1/entries/branch-out", { method: "HEAD", headers: { authorization: `Bearer ${branchToken}` } })).status).toBe(200);

    fx.advanceMs(DAY_MS);
    expect((await fx.call("/v1/entries/branch-out", { method: "GET", headers: { authorization: `Bearer ${branchToken}` } })).status).toBe(404);
    const expired = await fx.call("/v1/entries/InstalledPackages", { method: "GET", headers });
    expect([expired.status, expired.headers.get("x-cache-status")]).toEqual([404, "miss"]);
    expect((await fx.call("/v1/entries/main-out", { method: "HEAD", headers })).status).toBe(404);
    fx.advanceMs(13 * DAY_MS);
    expect((await fx.call("/v1/entries/branch-out", { method: "GET", headers: { authorization: `Bearer ${branchToken}` } })).status).toBe(404);
    expect((await fx.call("/v1/entries/main-out", { method: "HEAD", headers })).status).toBe(404);
    expect((await fx.call("/v1/entries/ProofResults", { method: "HEAD", headers })).status).toBe(200);

    const sweep1 = await fx.call("/v1/sweep", { method: "POST", headers: { authorization: `Bearer ${sweeperToken}` } });
    expect(sweep1.status).toBe(200);
    expect(((await sweep1.json()) as { expiredCount: number }).expiredCount).toBe(3);

    const recached = await fx.call("/v1/entries/branch-out?kind=BuildOutput", {
      method: "PUT",
      headers: { authorization: `Bearer ${branchToken}` },
      body: enc.encode("branch-v2"),
    });
    expect(recached.status).toBe(201);
    expect(((await recached.json()) as { entry: { writes: number } }).entry.writes).toBe(1);

    fx.advanceMs(30 * DAY_MS);
    expect((await fx.call("/v1/entries/ProofResults", { method: "GET", headers })).status).toBe(404);
    expect((await fx.call("/v1/entries/main-out", { method: "GET", headers: { authorization: `Bearer ${mainToken}` } })).status).toBe(404);
  });

  it(`serves Turborepo /v8/artifacts/* round-trip and keeps unattributed storage out of hourly estimates (spec/cache/index.md, "The organization is billed for the gigabytes its quota counts, and a shared entry for nothing")`, async () => {
    const fx = await makeFixture({ quotaBytes: 20 * 1024 * 1024 * 1024, gbMonthMillicents: 1_500 });
    const orgToken = await mintCacheToken(AUTH_SECRET, { kind: "org", orgId: "acme", trusted: false });
    const platformToken = await mintCacheToken(AUTH_SECRET, { kind: "platform" });

    const statusRes = await fx.call("/v8/artifacts/status", { method: "GET" });
    expect(statusRes.status).toBe(200);
    expect(await statusRes.json()).toEqual({ status: "enabled" });

    const artifactBytes = enc.encode("turbo-artifact-tar-zst");
    const sha = await sha256Hex(artifactBytes);

    const putArtifact = await fx.call("/v8/artifacts/hash-abc123?teamId=acme", {
      method: "PUT",
      headers: {
        authorization: `Bearer ${orgToken}`,
        "x-artifact-duration": "4321",
        "x-artifact-tag": "signed-tag-1",
        "x-artifact-client-ci": "VIBECLOUD",
        "x-artifact-sha": sha,
      },
      body: artifactBytes,
    });
    expect(putArtifact.status).toBe(200);

    const putReplay = await fx.call("/v8/artifacts/hash-abc123?teamId=acme", {
      method: "PUT",
      headers: { authorization: `Bearer ${orgToken}`, "x-artifact-sha": sha },
      body: artifactBytes,
    });
    expect(putReplay.status).toBe(200);
    expect(((await putReplay.json()) as { alreadyCached: boolean }).alreadyCached).toBe(true);

    const crossTeam = await fx.call("/v8/artifacts/hash-abc123?teamId=other-org", {
      method: "GET",
      headers: { authorization: `Bearer ${orgToken}` },
    });
    expect(crossTeam.status).toBe(403);

    const headArtifact = await fx.call("/v8/artifacts/hash-abc123?teamId=acme", {
      method: "HEAD",
      headers: { authorization: `Bearer ${orgToken}` },
    });
    expect(headArtifact.status).toBe(200);
    expect(headArtifact.headers.get("x-artifact-duration")).toBe("4321");
    expect(headArtifact.headers.get("x-artifact-tag")).toBe("signed-tag-1");

    const getArtifact = await fx.call("/v8/artifacts/hash-abc123?teamId=acme", {
      method: "GET",
      headers: { authorization: `Bearer ${orgToken}` },
    });
    expect(getArtifact.status).toBe(200);
    expect(await getArtifact.text()).toBe("turbo-artifact-tar-zst");

    const eventsRes = await fx.call("/v8/artifacts/events?teamId=acme", {
      method: "POST",
      headers: { authorization: `Bearer ${orgToken}`, "content-type": "application/json" },
      body: JSON.stringify([{ sessionId: "sess-1", source: "REMOTE", event: "HIT", hash: "hash-abc123", duration: 12 }]),
    });
    expect(eventsRes.status).toBe(200);
    expect((await fx.metadataIndex.listEvents("acme")).length).toBe(1);

    await fx.call("/v1/entries/public-pkg?namespace=shared&kind=PackageStore", {
      method: "PUT",
      headers: { authorization: `Bearer ${platformToken}` },
      body: enc.encode("shared-npm-tarball"),
    });

    const waitPromises: Promise<unknown>[] = [];
    await cacheGatewayWorker.scheduled({ scheduledTime: fx.nowMs(), cron: "0 * * * *" }, fx.env, {
      waitUntil: (p) => {
        waitPromises.push(p);
      },
    });
    await Promise.all(waitPromises);

    await cacheGatewayWorker.scheduled({ scheduledTime: fx.nowMs() + 1000 }, fx.env);
    expect(fx.emittedMetering.length).toBe(1);
    expect(fx.emittedMetering[0]?.orgId).toBe("acme");
    expect(fx.emittedMetering[0]?.bytesUsed).toBe(artifactBytes.byteLength);
    expect(fx.emittedMetering[0]?.exactGb).toBe(artifactBytes.byteLength / BYTES_PER_GB);
    expect(fx.emittedMetering[0]?.billedGb).toBe(0);
    expect(fx.emittedMetering[0]?.hourlyMillicents).toBe(0);

    const usageRes = await fx.call("/v1/usage/acme", {
      method: "GET",
      headers: { authorization: `Bearer ${orgToken}` },
    });
    expect(usageRes.status).toBe(200);
    const usageJson = (await usageRes.json()) as { billedGb: number; recentMetering: MeteringRecord[] };
    expect(usageJson.billedGb).toBe(0);
    expect(usageJson.recentMetering.length).toBe(1);

    const probe = (team: string) => fx.call(`/v8/artifacts/hash-abc123?teamId=${team}`, { method: "HEAD", headers: { authorization: `Bearer ${orgToken}` } });
    fx.advanceMs(13 * DAY_MS);
    expect((await probe("other-org")).status).toBe(403);
    expect((await probe("acme")).status).toBe(200);
    const target = "/v8/artifacts/hash-abc123?teamId=acme";
    const headers = { authorization: `Bearer ${orgToken}` };
    const prior = await fx.metadataIndex.get("org:acme", "turbo/hash-abc123");
    expect((await fx.call(target, { method: "PUT", headers, body: artifactBytes })).status).toBe(200);
    expect(await fx.metadataIndex.get("org:acme", "turbo/hash-abc123")).toEqual(prior);
    const put = (body: Uint8Array<ArrayBuffer>) => fx.call(target, { method: "PUT", headers, body });
    const staleReplay = async (change: () => Promise<void> | void) => {
      const reading = Promise.withResolvers<void>();
      const resume = Promise.withResolvers<void>();
      const body = new ReadableStream<Uint8Array>({
        async pull(controller) {
          reading.resolve();
          await resume.promise;
          controller.enqueue(artifactBytes);
          controller.close();
        },
      }, { highWaterMark: 0 });
      const upload = { method: "PUT", headers, body, duplex: "half" } as const;
      const replay = fx.call(target, upload);
      await reading.promise;
      try {
        await change();
      } finally {
        resume.resolve();
      }
      const result = await replay;
      expect(result.status).toBe(409);
      expect(await result.json()).toMatchObject({ error: "entry_changed" });
    };
    await staleReplay(() => { fx.advanceMs(DAY_MS); });
    expect((await probe("acme")).status).toBe(404);
    expect((await put(artifactBytes)).status).toBe(200);
    const remove = async () => {
      expect((await fx.call("/v1/entries/turbo/hash-abc123", { method: "DELETE", headers })).status).toBe(200);
    };
    await staleReplay(remove);
    expect((await probe("acme")).status).toBe(404);
    expect((await put(artifactBytes)).status).toBe(200);
    const replacement = enc.encode("new artifact");
    await staleReplay(async () => {
      await remove();
      expect((await put(replacement)).status).toBe(200);
    });
    expect(await (await fx.call(target, { headers })).text()).toBe("new artifact");
    const replaced = await cacheGatewayWorker.fetch(new Request("https://cache.example" + target, { method: "PUT", headers, body: replacement }), {
      ...fx.env,
      blobStore: {
        ...fx.blobStore,
        async get(key) {
          const previous = await fx.blobStore.get(key);
          await remove();
          expect((await put(replacement)).status).toBe(200);
          return previous;
        },
      },
    });
    expect(replaced.status).toBe(409);
    expect(await replaced.json()).toMatchObject({ error: "entry_changed" });
    for (const damage of ["missing", "short", "same-size", "metadata", "oversized"]) {
      const record = await fx.metadataIndex.get("org:acme", "turbo/hash-abc123");
      if (!record) throw new Error("Missing Turbo replay fixture");
      if (damage === "missing") fx.blobStore.rawMap.delete(record.r2Key);
      else if (damage === "short") fx.blobStore.rawMap.set(record.r2Key, { body: replacement.slice(1) });
      else if (damage === "same-size") {
        const stored = fx.blobStore.rawMap.get(record.r2Key);
        if (!stored) throw new Error("Missing Turbo bytes");
        stored.body[0] ^= 1;
      } else {
        const drift = { ...record, sizeBytes: damage === "metadata" ? replacement.length + 1 : PART_BYTES + 1 };
        for (const restricted of [{ ...drift, projectId: "another-project" }, { ...drift, trusted: true }]) {
          await fx.metadataIndex.put(restricted);
          expect((await put(replacement)).status).toBe(403);
          expect(await fx.metadataIndex.get(record.namespace, record.key)).toEqual(restricted);
          expect(fx.blobStore.rawMap.has(record.r2Key)).toBe(true);
        }
        await fx.metadataIndex.put(drift);
      }
      const damaged = await put(replacement);
      expect(damaged.status).toBe(422);
      expect(await damaged.json()).toMatchObject({ error: "integrity_check_failed" });
      expect((await probe("acme")).status).toBe(404);
      expect((await put(replacement)).status).toBe(200);
      expect(await (await fx.call(target, { headers })).text()).toBe("new artifact");
      expect(await (await fx.call("/v1/entries/turbo/hash-abc123", { headers })).text()).toBe("new artifact");
    }
  });

  it(`seals one D1 snapshot per scheduled hour, including empty hours, across retries and concurrent workers (spec/cache/index.md, "Story: Forget what nobody uses"; spec/cache/index.md, "The organization is billed for the gigabytes its quota counts, and a shared entry for nothing")`, async () => {
    using sqlite = new DatabaseSync(":memory:");
    const db = sqliteD1(sqlite);
    const sample = Date.parse("2026-12-06T00:30:00Z");
    const hour = Math.floor(sample / 3_600_000);
    let now = sample - 14 * DAY_MS;
    const env = { AUTH_SECRET, CACHE_DB: db, blobStore: createMemoryBlobStore(), now: () => now };
    const estimates: MeteringRecord[] = [];
    const scheduled = (scheduledTime: number) => cacheGatewayWorker.scheduled({ scheduledTime, cron: "30 * * * *" }, {
      ...env, onMetering: (records) => { estimates.push(...records); },
    });
    const rows = () => sqlite.prepare("SELECT * FROM cache_usage_outbox ORDER BY hour, org, project").all();
    const org = "org_" + "A".repeat(26);
    const project = "prj_" + "B".repeat(26);
    const sibling = "prj_" + "Z".repeat(26);
    const token = (projectId: string, orgId = org) => mintCacheToken(AUTH_SECRET, { kind: "run", orgId, projectId, exp: sample + DAY_MS });
    const first = await token(project);
    const second = await mintCacheToken(AUTH_SECRET, { kind: "org", orgId: org, projectId: sibling, exp: sample + DAY_MS });
    const platform = await mintCacheToken(AUTH_SECRET, { kind: "platform", exp: sample + DAY_MS });
    const legacy = await mintCacheToken(AUTH_SECRET, { kind: "org", orgId: org, exp: sample + DAY_MS });
    const call = (path: string, bearer: string, method: string, body?: string) => cacheGatewayWorker.fetch(
      new Request("https://cache.example" + path, { method, headers: { authorization: `Bearer ${bearer}` }, body }), env,
    );
    const put = async (key: string, bearer: string, bytes: string) => {
      expect((await call("/v1/entries/" + key, bearer, "PUT", bytes)).status).toBe(201);
    };

    await scheduled(now);
    await put("expires", first, "temporary");
    await put("kept?kind=PackageStore", first, "abc");
    await scheduled(now + 1);
    expect(rows()).toEqual([]);
    expect(estimates).toEqual([]);
    now = sample - 100;
    await put("old", first, "retired");
    expect((await call("/v1/entries/old", first, "DELETE")).status).toBe(200);
    await put("public?namespace=shared&kind=Toolchains", platform, "free");
    await put("org-only", legacy, "unassigned");
    await put("invalid", await token("prj_" + "I".repeat(26)), "invalid");
    await put("other", await token(project, "other-org"), "invalid");
    await put("sibling", second, "xyz");
    for (const id of ["__proto__", "constructor"]) await put(id, await token(id), "ok");
    const turbo = () => call("/v8/artifacts/artifact", first, "PUT", "π");
    const uploads = await Promise.all([turbo(), turbo()]);
    expect(uploads.map((response) => response.status)).toEqual([200, 200]);
    for (let i = 0; i < 25; i++) {
      now++;
      expect((await call("/v1/sweep", platform, "POST")).status).toBe(200);
    }
    expect(rows()).toEqual([]);
    const usage = await (await call("/v1/usage/" + org, legacy, "GET")).json() as { recentMetering: MeteringRecord[]; byProject: Record<string, number> };
    expect(usage.recentMetering).toHaveLength(24);
    expect(usage.recentMetering[0].recordedAtMs).toBe(now);
    expect(usage.byProject["__proto__"]).toBe(2);
    expect(usage.recentMetering[0].byProject["constructor"]).toBe(2);
    expect(usage.byProject[project]).toBe(14);

    now = sample + 1;
    await put("after-sample", first, "late");
    sqlite.exec("CREATE TRIGGER reject_seal BEFORE INSERT ON cache_usage_hours BEGIN SELECT RAISE(ABORT, 'seal failed'); END");
    await expect(scheduled(sample)).rejects.toThrow("seal failed");
    expect(rows()).toEqual([]);
    sqlite.exec("DROP TRIGGER reject_seal");
    const saved = () => sqlite.prepare("SELECT org_id FROM cache_metering WHERE id LIKE ? ORDER BY org_id").all(`%_hour_${hour}`);
    expect(saved()).toEqual([]);
    sqlite.exec("CREATE TRIGGER reject_estimate BEFORE INSERT ON cache_metering WHEN NEW.org_id = 'other-org' BEGIN SELECT RAISE(ABORT, 'estimate failed'); END");
    await expect(scheduled(sample)).rejects.toThrow("estimate failed");
    expect(rows()).toEqual([]);
    expect(saved()).toEqual([]);
    expect(sqlite.prepare("SELECT * FROM cache_usage_hours WHERE hour = ?").all(hour)).toEqual([]);
    sqlite.exec("DROP TRIGGER reject_estimate");
    await Promise.all([scheduled(sample), scheduled(sample)]);
    expect(saved()).toEqual([{ org_id: org }, { org_id: "other-org" }]);
    expect(estimates.find((r) => r.orgId === org)).toMatchObject({
      bytesUsed: 29, entryCount: 7, hourlyMillicents: 19 / BYTES_PER_GB * 1_500 / 720,
      byProject: { [project]: 5, [sibling]: 3, ["__proto__"]: 2, constructor: 2 },
    });
    expect(estimates.filter((r) => r.orgId === org)).toHaveLength(1);
    expect(rows()).toEqual([
      { org, project, hour, bytes: 5, lease_until: 0 },
      { org, project: sibling, hour, bytes: 3, lease_until: 0 },
    ]);
    expect(await (await call("/v1/usage/" + org, first, "GET")).json()).toEqual({
      ok: true, orgId: org, projectId: project, entryCount: 3, bytesUsed: 9,
      byKind: { PackageStore: { count: 1, bytes: 3 }, BuildOutput: { count: 2, bytes: 6 } },
    });
    sqlite.exec("DELETE FROM cache_usage_outbox");
    await put("new-project", await token("prj_" + "C".repeat(26)), "new");
    await scheduled(sample + 2);
    expect(rows()).toEqual([]);
    expect(estimates.filter((r) => r.orgId === org)).toHaveLength(1);
    now = sample + 3_600_000;
    await scheduled(now);
    expect(rows()).toEqual([
      { org, project, hour: hour + 1, bytes: 9, lease_until: 0 },
      { org, project: "prj_" + "C".repeat(26), hour: hour + 1, bytes: 3, lease_until: 0 },
      { org, project: sibling, hour: hour + 1, bytes: 3, lease_until: 0 },
    ]);
    const expanded = await cacheGatewayWorker.fetch(new Request("https://cache.example/v1/usage/" + org, {
      headers: { authorization: `Bearer ${legacy}` },
    }), { ...env, QUOTA_BYTES: 21 * BYTES_PER_GB });
    expect(await expanded.json()).toMatchObject({ quotaBytes: 20 * BYTES_PER_GB });
    now++;
    expect((await call("/v1/entries/sibling", second, "GET")).status).toBe(200);
    now++;
    await put("unattributed", legacy, "x");
    now += 3_600_000;
    await cacheGatewayWorker.scheduled({ scheduledTime: now }, { ...env, QUOTA_BYTES: 4 });
    expect(sqlite.prepare("SELECT project, bytes FROM cache_usage_outbox WHERE hour = ?").all(hour + 2))
      .toEqual([{ project: sibling, bytes: 3 }]);
    expect(await (await call("/v1/usage/" + org, legacy, "GET")).json()).toMatchObject({
      entryCount: 2, bytesUsed: 4, byProject: { [sibling]: 3 }, hourlyMillicents: (3 / BYTES_PER_GB) * 1_500 / 720,
    });
  });

  it(`replays pending estimates without resampling or debiting a manual sweep (spec/cache/index.md, "Story: Forget what nobody uses"; spec/cache/index.md, "The organization is billed for the gigabytes its quota counts, and a shared entry for nothing")`, async () => {
    using sqlite = new DatabaseSync(":memory:");
    const db = sqliteD1(sqlite);
    const sample = Date.parse("2026-12-06T00:30:00Z");
    const orgId = "org_" + "A".repeat(26);
    const projectId = "prj_" + "B".repeat(26);
    const auth = await mintCacheToken(AUTH_SECRET, { kind: "run", orgId, projectId, exp: sample + DAY_MS });
    const platform = await mintCacheToken(AUTH_SECRET, { kind: "platform", exp: sample + DAY_MS });
    const requests: { auth?: string; body: unknown }[] = [];
    const server = createServer((req, res) => {
      let data = "";
      req.setEncoding("utf8");
      req.on("data", (chunk: string) => { data += chunk; });
      req.on("end", () => {
        requests.push({ auth: req.headers.authorization, body: JSON.parse(data) });
        if (requests.length === 1) res.writeHead(503).end();
        else if (requests.length < 4) res.writeHead(200).end(JSON.stringify({ ok: true, accepted: requests.length === 2 ? 0 : 1 }));
        else res.writeHead(204).end();
      });
    });
    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
    try {
      const address = server.address();
      if (!address || typeof address === "string") throw new Error("Missing local metering sink");
      let now = sample - 14 * DAY_MS;
      const env = {
        AUTH_SECRET, CACHE_DB: db, blobStore: createMemoryBlobStore(), now: () => now,
        METERING_SINK_URL: `http://127.0.0.1:${address.port}/metering`, METERING_TOKEN: "estimates",
      };
      const call = (path: string, token: string, method: string, body?: string) => cacheGatewayWorker.fetch(
        new Request("https://cache.example" + path, { method, headers: { authorization: `Bearer ${token}` }, body }), env,
      );
      const scheduled = (scheduledTime: number) => cacheGatewayWorker.scheduled({ scheduledTime }, { ...env });
      const history = async () => (await (await call("/v1/usage/" + orgId, platform, "GET")).json() as { recentMetering: MeteringRecord[] }).recentMetering;
      for (let i = 0; i < 97; i++) {
        expect((await call("/v1/entries/old-" + i, auth, "PUT", "old")).status).toBe(201);
      }
      expect((await call("/v1/entries/artifact?kind=PackageStore", auth, "PUT", "π")).status).toBe(201);
      now = sample;
      await expect(scheduled(sample)).rejects.toThrow("HTTP 503");
      expect((await call("/v1/entries/old-96", auth, "GET")).status).toBe(404);
      expect(await history()).toMatchObject([{ delivery: "pending", bytesUsed: 2, hourlyMillicents: 2 / BYTES_PER_GB * 1500 / 720 }]);
      expect(requests[0]?.auth).toBe("Bearer estimates");
      expect((await call("/v1/entries/artifact", auth, "DELETE")).status).toBe(200);
      await expect(scheduled(sample + 1)).rejects.toThrow("Incomplete cache estimate receipt");
      expect(await history()).toMatchObject([{ delivery: "pending" }]);
      expect((await call("/v1/sweep", platform, "POST")).status).toBe(200);
      expect(await history()).toMatchObject([{ delivery: "delivered" }]);
      expect((await call("/v1/entries/old-96", auth, "PUT", "replacement")).status).toBe(201);
      await scheduled(sample + 2);
      expect(env.blobStore.rawMap.size).toBe(1);
      expect(await (await call("/v1/entries/old-96", auth, "GET")).text()).toBe("replacement");
      expect((await call("/v1/entries/old-96", auth, "DELETE")).status).toBe(200);
      await scheduled(sample + 3600000);
      expect(requests).toEqual([requests[0], requests[0], requests[0]]);
      for (let i = 0; i < 257; i++) {
        const bearer = await mintCacheToken(AUTH_SECRET, { kind: "org", orgId: `queued-${i}`, exp: sample + DAY_MS });
        expect((await call("/v1/entries/item", bearer, "PUT", "a")).status).toBe(201);
      }
      await scheduled(sample + 2 * 3_600_000);
      expect(requests).toHaveLength(8);
      expect(requests.at(-1)?.body).toMatchObject({ records: [{ bytesUsed: 1, billedGb: 0 }] });
      expect(await createD1MetadataIndex(db).pendingMetering?.()).toEqual([]);
      expect(sqlite.prepare("SELECT org, project, bytes FROM cache_usage_outbox").all()).toEqual([{ org: orgId, project: projectId, bytes: 2 }]);
    } finally {
      await new Promise<void>((resolve) => server.close(() => resolve()));
    }
  });

  it(`persists metadata cleanly through KV and D1 adapters (spec/cache/index.md, "Story: Never install twice")`, async () => {
    const kvStore = new Map<string, string>();
    const kv: KvNamespaceLike = {
      get(k) {
        return Promise.resolve(kvStore.get(k) ?? null);
      },
      put(k, v) {
        kvStore.set(k, v);
        return Promise.resolve();
      },
      delete(k) {
        kvStore.delete(k);
        return Promise.resolve();
      },
      list(opts) {
        const prefix = opts?.prefix ?? "";
        const offset = Number(opts?.cursor ?? "0");
        const names = [...kvStore.keys()].filter((k) => k.startsWith(prefix));
        return Promise.resolve({
          keys: names.slice(offset, offset + 1).map((name) => ({ name })),
          list_complete: offset + 1 >= names.length,
          cursor: String(offset + 1),
        });
      },
    };
    const kvIdx = createKvMetadataIndex(kv);
    await kvIdx.put({
      namespace: "org:kv-org",
      orgId: "kv-org",
      projectId: "p1",
      key: "k1",
      r2Key: "org:kv-org/k1",
      kind: "BuildOutput",
      writer: "Run",
      trusted: false,
      sha256: "a".repeat(64),
      sizeBytes: 12,
      createdAtMs: 100,
      lastAccessedAtMs: 100,
      ttlMs: 14 * DAY_MS,
      writes: 1,
      hits: 0,
      relied: 0,
      lent: 0,
    });
    expect((await kvIdx.get("org:kv-org", "k1"))?.sizeBytes).toBe(12);
    expect((await kvIdx.listNamespace("org:kv-org")).length).toBe(1);
    const existing = await kvIdx.get("org:kv-org", "k1");
    if (!existing) throw new Error("Expected a stored entry");
    await kvIdx.put({ ...existing, key: "k2", r2Key: "org:kv-org/k2", projectId: "p2" });
    expect((await kvIdx.listAll()).map((entry) => entry.key)).toEqual(["k1", "k2"]);
    expect(await kvIdx.listNamespace("org:kv-org", "p2")).toMatchObject([{ key: "k2" }]);
    const stalled = createKvMetadataIndex({ ...kv, list: () => Promise.resolve({ keys: [], list_complete: false, cursor: "stuck" }) });
    await expect(stalled.listAll()).rejects.toThrow("Incomplete cache listing");
    const schedule = (scheduledTime: number, CACHE_KV: KvNamespaceLike) =>
      cacheGatewayWorker.scheduled({ scheduledTime }, { AUTH_SECRET, CACHE_KV });
    await expect(schedule(200, {
      ...kv, put: (key, value) => key.startsWith("meter:") ? Promise.reject(new Error("KV write failed")) : kv.put(key, value),
    })).rejects.toThrow("KV write failed");
    await schedule(201, kv);
    await schedule(202, kv);
    expect(await kvIdx.listMetering("kv-org")).toMatchObject([{ recordedAtMs: 201, bytesUsed: 24 }]);
    expect(await kvIdx.delete("org:kv-org", "k1")).toBe(true);
    expect(await kvIdx.get("org:kv-org", "k1")).toBeNull();

    using sqlite = new DatabaseSync(":memory:");
    const d1 = sqliteD1(sqlite);
    const d1Idx = createD1MetadataIndex(d1);
    await d1Idx.put({
      namespace: "org:d1-org",
      orgId: "d1-org",
      projectId: "p2",
      key: "k2",
      r2Key: "org:d1-org/k2",
      kind: "ProofResults",
      writer: "TrustedRun",
      trusted: true,
      sha256: "b".repeat(64),
      sizeBytes: 34,
      createdAtMs: 200,
      lastAccessedAtMs: 200,
      ttlMs: 30 * DAY_MS,
      writes: 1,
      hits: 0,
      relied: 0,
      lent: 0,
    });
    expect((await d1Idx.get("org:d1-org", "k2"))?.sizeBytes).toBe(34);
    expect((await d1Idx.listAll()).length).toBe(1);
    expect(await d1Idx.delete("org:d1-org", "k2")).toBe(true);
    expect(await d1Idx.get("org:d1-org", "k2")).toBeNull();

    const token = await mintCacheToken(AUTH_SECRET, { kind: "run", orgId: "org-a", projectId: "proj-1" });
    const blobStore = createMemoryBlobStore();
    const unavailable = {
      ...blobStore,
      delete() { return Promise.reject(new Error("Bucket unavailable")); },
    };
    let bucket = blobStore;
    const headers = { authorization: `Bearer ${token}` };
    const call = (key: string, method: string, body?: string) =>
      cacheGatewayWorker.fetch(new Request(`https://cache.example/v1/entries/${key}`, { method, headers, body }), {
        AUTH_SECRET, CACHE_DB: d1, blobStore: bucket, QUOTA_BYTES: 10,
      });
    const contenders = ["first!", "second"];
    const writes = await Promise.all(contenders.map((body) => call("same", "PUT", body)));
    expect(writes.map((response) => response.status).sort()).toEqual([201, 409]);
    const winner = contenders[writes.findIndex((response) => response.status === 201)];
    expect(await (await call("same", "GET")).text()).toBe(winner);
    expect(blobStore.rawMap.size).toBe(1);
    const reads = await Promise.all(Array.from({ length: 5 }, () => call("same", "GET")));
    expect(reads.map((response) => response.status)).toEqual([200, 200, 200, 200, 200]);
    expect((await d1Idx.get("org:org-a", "same"))?.hits).toBe(6);
    const prior = await d1Idx.get("org:org-a", "same");
    await readAtExpiry({ AUTH_SECRET, CACHE_DB: d1, blobStore }, token, prior);
    expect(await d1Idx.get("org:org-a", "same")).toEqual(prior);
    sqlite.exec(`
      CREATE TRIGGER reject_admission BEFORE INSERT ON cache_entries WHEN NEW.key = 'bad'
      BEGIN SELECT RAISE(ABORT, 'admission failed'); END;
      CREATE TRIGGER reject_cleanup BEFORE INSERT ON cache_blob_deletes
      BEGIN SELECT RAISE(ABORT, 'queue failed'); END;
    `);
    try {
      await expect(call("bad", "PUT", "reject")).rejects.toThrow("admission failed");
      expect(await d1Idx.get("org:org-a", "bad")).toBeNull();
      expect(blobStore.rawMap.size).toBe(1);
      expect((await call("same", "HEAD")).status).toBe(200);
    } finally {
      sqlite.exec("DROP TRIGGER reject_admission; DROP TRIGGER reject_cleanup;");
    }
    const downloaded = Promise.withResolvers<void>();
    const probed = Promise.withResolvers<void>();
    const resume = Promise.withResolvers<void>();
    const pauseRead = (method: "GET" | "HEAD") => cacheGatewayWorker.fetch(new Request("https://cache.example/v1/entries/same", { method, headers }), {
      AUTH_SECRET, CACHE_DB: d1, QUOTA_BYTES: 10,
      blobStore: {
        ...blobStore,
        async head(key) {
          const metadata = await blobStore.head(key);
          probed.resolve();
          await resume.promise;
          return metadata;
        },
        async get(key) {
          const blob = await blobStore.get(key);
          downloaded.resolve();
          await resume.promise;
          return blob;
        },
      },
    });
    const delayed = pauseRead("GET");
    const delayedProbe = pauseRead("HEAD");
    await Promise.all([downloaded.promise, probed.promise]);
    try {
      expect((await call("same", "DELETE")).status).toBe(200);
      expect((await call("same", "PUT", "new value")).status).toBe(201);
    } finally {
      resume.resolve();
    }
    for (const stale of [await delayed, await delayedProbe]) {
      expect([stale.status, stale.headers.get("x-cache-status")]).toEqual([404, null]);
    }
    expect(await (await call("same", "GET")).text()).toBe("new value");
    expect((await d1Idx.get("org:org-a", "same"))?.hits).toBe(1);
    const more = await Promise.all(["next", "last"].map((key) => call(key, "PUT", "1234567")));
    expect(more.map((response) => response.status)).toEqual([201, 201]);
    const remaining = await d1Idx.listNamespace("org:org-a");
    expect(remaining).toHaveLength(1);
    expect(blobStore.rawMap.size).toBe(1);
    expect(await (await call(remaining[0].key, "GET")).text()).toBe("1234567");
    expect((await call(remaining[0].key, "DELETE")).status).toBe(200);
    expect(blobStore.rawMap.size).toBe(0);

    for (const key of ["replace", "oldest", "next"]) {
      expect((await call(key, "PUT", "abc")).status).toBe(201);
    }
    bucket = unavailable;
    expect((await call("replace", "DELETE")).status).toBe(200);
    const replacement = await call("replace", "PUT", "new-value");
    expect(replacement.status).toBe(201);
    expect(await replacement.json()).toMatchObject({ evictedBytes: 6 });
    for (const key of ["oldest", "next"]) expect((await call(key, "GET")).status).toBe(404);
    expect(blobStore.rawMap.size).toBe(4);
    const sweep = () => cacheGatewayWorker.scheduled({}, { AUTH_SECRET, CACHE_DB: d1, QUOTA_BYTES: 10, blobStore: bucket });
    await sweep();
    expect(blobStore.rawMap.size).toBe(4);
    bucket = blobStore;
    await sweep();
    await sweep();
    expect(blobStore.rawMap.size).toBe(1);
    expect(await (await call("replace", "GET")).text()).toBe("new-value");

    const deleting = Promise.withResolvers<void>();
    const finishDelete = Promise.withResolvers<void>();
    bucket = {
      ...blobStore,
      async delete(key) {
        deleting.resolve();
        await finishDelete.promise;
        await blobStore.delete(key);
      },
    };
    const writing = call("other", "PUT", "ab");
    await deleting.promise;
    try {
      bucket = blobStore;
      await sweep();
      expect(blobStore.rawMap.size).toBe(1);
      expect((await call("replace", "PUT", "second")).status).toBe(201);
    } finally {
      finishDelete.resolve();
    }
    expect((await writing).status).toBe(201);
    expect(await (await call("replace", "GET")).text()).toBe("second");
    expect(await (await call("other", "GET")).text()).toBe("ab");
  });

  it(`rejects malformed URI percent-encoding with 400 and rejects bearer tokens missing finite exp (spec/cache/index.md, "Story: Keep my cache mine")`, async () => {
    const fx = await makeFixture();
    const runToken = await mintCacheToken(AUTH_SECRET, { kind: "run", orgId: "org-a", projectId: "proj-1", trusted: false, exp: fx.nowMs() + 60_000 });

    const badTurbo = await fx.call("/v8/artifacts/%E0%A4%A?teamId=org-a", {
      method: "GET",
      headers: { authorization: `Bearer ${runToken}` },
    });
    expect(badTurbo.status).toBe(400);

    const badUsage = await fx.call("/v1/usage/%E0%A4%A", {
      method: "GET",
      headers: { authorization: `Bearer ${runToken}` },
    });
    expect(badUsage.status).toBe(400);

    const badEntry = await fx.call("/v1/entries/%E0%A4%A", {
      method: "GET",
      headers: { authorization: `Bearer ${runToken}` },
    });
    expect(badEntry.status).toBe(400);

    const hmacKey = await crypto.subtle.importKey("raw", enc.encode(AUTH_SECRET), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
    const signed = async (claims: unknown) => {
      const payload = Buffer.from(JSON.stringify(claims), "utf8").toString("base64url");
      const signature = await crypto.subtle.sign("HMAC", hmacKey, enc.encode(`vcc1.${payload}`));
      return `vcc1.${payload}.${Buffer.from(signature).toString("base64url")}`;
    };
    const noExpToken = await signed({ kind: "platform" });
    for (const projectId of [null, 7, " "]) {
      const token = await signed({ kind: "org", orgId: "org-a", projectId, exp: fx.nowMs() + 60_000 });
      expect((await fx.call("/v1/usage/org-a", { headers: { authorization: `Bearer ${token}` } })).status).toBe(401);
    }

    const noExpRes = await fx.call("/v1/sweep", {
      method: "POST",
      headers: { authorization: `Bearer ${noExpToken}` },
    });
    expect(noExpRes.status).toBe(401);

    const expiredToken = await mintCacheToken(AUTH_SECRET, { kind: "platform", exp: fx.nowMs() - 1 });
    const expiredRes = await fx.call("/v1/sweep", {
      method: "POST",
      headers: { authorization: `Bearer ${expiredToken}` },
    });
    expect(expiredRes.status).toBe(401);
  });
});
