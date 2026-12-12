// spec/cache/index.md, "Story: Never install twice"; spec/cache/index.md, "Story: Keep my cache mine"; spec/cache/index.md, "Story: Forget what nobody uses"
import { describe, expect, it } from "vitest";
import {
  DAY_MS,
  cacheGatewayWorker,
  createD1MetadataIndex,
  createKvMetadataIndex,
  createMemoryBlobStore,
  createMemoryMetadataIndex,
  generateEd25519KeyPair,
  mintCacheToken,
  sha256Hex,
  type CacheGatewayEnv,
  type D1DatabaseLike,
  type KvNamespaceLike,
  type MeteringRecord,
} from "../src/index.ts";

const AUTH_SECRET = "test-cache-gateway-hmac-secret";
const enc = new TextEncoder();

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

describe(`Cache Gateway Worker (spec/cache/index.md, "Story: Never install twice"; spec/cache/index.md, "Story: Keep my cache mine"; spec/cache/index.md, "Story: Forget what nobody uses")`, () => {
  it(`verifies SHA-256 integrity on upload and download and refuses duplicate writes (spec/cache/index.md, "A cached entry's content always matches the hash recorded when it was written")`, async () => {
    const fx = await makeFixture();
    const runToken = await mintCacheToken(AUTH_SECRET, { kind: "run", orgId: "org-a", projectId: "proj-1", trusted: false });
    const payload = enc.encode("compiled-bundle-v1");
    const goodSha = await sha256Hex(payload);
    const badSha = "0".repeat(64);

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

    fx.blobStore.rawMap.set("org:org-a/build-1", { body: enc.encode("corrupted-bytes!!!") });
    const corrupted = await fx.call("/v1/entries/build-1", {
      method: "GET",
      headers: { authorization: `Bearer ${runToken}` },
    });
    expect(corrupted.status).toBe(422);
    expect(((await corrupted.json()) as { error: string }).error).toBe("integrity_check_failed");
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

    const trustedRead = await fx.call("/v1/entries/proof-main", {
      method: "GET",
      headers: { authorization: `Bearer ${mainRun}` },
    });
    expect(trustedRead.status).toBe(200);
    expect(await trustedRead.text()).toBe("verified-dafny-proof");
    expect(trustedRead.headers.get("x-cache-relied")).toBe("1");
    expect(trustedRead.headers.get("x-cache-manifest-signature")).toBe(sig);

    const storedRecord = await fx.metadataIndex.get("org:org-a", "proof-main");
    expect(storedRecord).not.toBeNull();
    await fx.metadataIndex.put({ ...storedRecord!, manifestSignature: "AAAAtamperedSignature" });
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
  });

  it(`expires branch entries at 14d and trusted main entries at 30d via injectable clock and allows re-caching (spec/cache/index.md, "Build outputs and installed packages are kept 14 days unused, everything else 30")`, async () => {
    const fx = await makeFixture();
    const branchToken = await mintCacheToken(AUTH_SECRET, { kind: "run", orgId: "org-a", projectId: "proj-1", trusted: false });
    const mainToken = await mintCacheToken(AUTH_SECRET, { kind: "run", orgId: "org-a", projectId: "proj-1", trusted: true });
    const sweeperToken = await mintCacheToken(AUTH_SECRET, { kind: "sweeper" });

    await fx.call("/v1/entries/branch-out?kind=BuildOutput", { method: "PUT", headers: { authorization: `Bearer ${branchToken}` }, body: enc.encode("branch-v1") });
    await fx.call("/v1/entries/main-out?kind=BuildOutput", { method: "PUT", headers: { authorization: `Bearer ${mainToken}` }, body: enc.encode("main-v1") });

    fx.advanceMs(13 * DAY_MS);
    expect((await fx.call("/v1/entries/branch-out", { method: "HEAD", headers: { authorization: `Bearer ${branchToken}` } })).status).toBe(200);

    fx.advanceMs(14 * DAY_MS);
    expect((await fx.call("/v1/entries/branch-out", { method: "GET", headers: { authorization: `Bearer ${branchToken}` } })).status).toBe(404);
    expect((await fx.call("/v1/entries/main-out", { method: "HEAD", headers: { authorization: `Bearer ${mainToken}` } })).status).toBe(200);

    const sweep1 = await fx.call("/v1/sweep", { method: "POST", headers: { authorization: `Bearer ${sweeperToken}` } });
    expect(sweep1.status).toBe(200);
    expect(((await sweep1.json()) as { expiredCount: number }).expiredCount).toBe(1);

    const recached = await fx.call("/v1/entries/branch-out?kind=BuildOutput", {
      method: "PUT",
      headers: { authorization: `Bearer ${branchToken}` },
      body: enc.encode("branch-v2"),
    });
    expect(recached.status).toBe(201);
    expect(((await recached.json()) as { entry: { writes: number } }).entry.writes).toBe(1);

    fx.advanceMs(30 * DAY_MS);
    expect((await fx.call("/v1/entries/main-out", { method: "GET", headers: { authorization: `Bearer ${mainToken}` } })).status).toBe(404);
  });

  it(`serves Turborepo /v8/artifacts/* round-trip and emits hourly GB-month billing on scheduled sweep (spec/cache/index.md, "The organization is billed for the gigabytes its quota counts, and a shared entry for nothing")`, async () => {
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

    expect(fx.emittedMetering.length).toBe(1);
    expect(fx.emittedMetering[0]?.orgId).toBe("acme");
    expect(fx.emittedMetering[0]?.bytesUsed).toBe(artifactBytes.byteLength);
    expect(fx.emittedMetering[0]?.billedGb).toBe(1);
    expect(fx.emittedMetering[0]?.hourlyMillicents).toBe(Math.floor(1_500 / 720));

    const usageRes = await fx.call("/v1/usage/acme", {
      method: "GET",
      headers: { authorization: `Bearer ${orgToken}` },
    });
    expect(usageRes.status).toBe(200);
    const usageJson = (await usageRes.json()) as { billedGb: number; recentMetering: MeteringRecord[] };
    expect(usageJson.billedGb).toBe(1);
    expect(usageJson.recentMetering.length).toBe(1);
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
        return Promise.resolve({ keys: [...kvStore.keys()].filter((k) => k.startsWith(prefix)).map((name) => ({ name })) });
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
    expect(await kvIdx.delete("org:kv-org", "k1")).toBe(true);
    expect(await kvIdx.get("org:kv-org", "k1")).toBeNull();

    const rows = new Map<string, string>();
    const d1: D1DatabaseLike = {
      exec() {
        return Promise.resolve(undefined);
      },
      prepare(query: string) {
        let binds: unknown[] = [];
        return {
          bind(...values: unknown[]) {
            binds = values;
            return this;
          },
          first<T>() {
            if (query.includes("FROM cache_entries")) {
              const val = rows.get(`${String(binds[0])}\0${String(binds[1])}`);
              return Promise.resolve((val === undefined ? null : { key: binds[1], data: val }) as T | null);
            }
            return Promise.resolve(null);
          },
          all<T>() {
            if (query.includes("WHERE namespace = ?")) {
              const ns = String(binds[0]);
              const results = [...rows.entries()].filter(([k]) => k.startsWith(`${ns}\0`)).map(([, data]) => ({ data }));
              return Promise.resolve({ results: results as T[] });
            }
            return Promise.resolve({ results: [...rows.values()].map((data) => ({ data })) as T[] });
          },
          run() {
            if (query.startsWith("INSERT OR REPLACE INTO cache_entries")) {
              rows.set(`${String(binds[0])}\0${String(binds[1])}`, String(binds[2]));
            } else if (query.startsWith("DELETE FROM cache_entries")) {
              rows.delete(`${String(binds[0])}\0${String(binds[1])}`);
            }
            return Promise.resolve(undefined);
          },
        };
      },
    };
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

    const noExpPayload = Buffer.from(JSON.stringify({ kind: "platform" }), "utf8").toString("base64url");
    const hmacKey = await crypto.subtle.importKey("raw", enc.encode(AUTH_SECRET), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
    const rawSig = new Uint8Array(await crypto.subtle.sign("HMAC", hmacKey, enc.encode(`vcc1.${noExpPayload}`)));
    const noExpToken = `vcc1.${noExpPayload}.${Buffer.from(rawSig).toString("base64url")}`;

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
