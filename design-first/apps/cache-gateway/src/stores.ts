import type {
  ArtifactEventRecord,
  BlobHead,
  BlobObject,
  BlobStore,
  CacheEntryRecord,
  D1DatabaseLike,
  KvNamespaceLike,
  MetadataIndex,
  MeteringRecord,
  R2BucketLike,
} from "./types.ts";

export function createMemoryBlobStore(): BlobStore & { readonly rawMap: Map<string, BlobObject> } {
  const rawMap = new Map<string, BlobObject>();
  return {
    rawMap,
    get(key: string): Promise<BlobObject | null> {
      const found = rawMap.get(key);
      if (found === undefined) return Promise.resolve(null);
      const copy = new Uint8Array(found.body.byteLength);
      copy.set(found.body);
      return Promise.resolve({ body: copy, ...(found.customMetadata !== undefined ? { customMetadata: { ...found.customMetadata } } : {}) });
    },
    head(key: string): Promise<BlobHead | null> {
      const found = rawMap.get(key);
      if (found === undefined) return Promise.resolve(null);
      return Promise.resolve({ size: found.body.byteLength, ...(found.customMetadata !== undefined ? { customMetadata: { ...found.customMetadata } } : {}) });
    },
    put(key: string, value: Uint8Array, options?: { readonly customMetadata?: Readonly<Record<string, string>> }): Promise<void> {
      const copy = new Uint8Array(value.byteLength);
      copy.set(value);
      rawMap.set(key, {
        body: copy,
        ...(options?.customMetadata !== undefined ? { customMetadata: { ...options.customMetadata } } : {}),
      });
      return Promise.resolve();
    },
    delete(key: string): Promise<void> {
      rawMap.delete(key);
      return Promise.resolve();
    },
  };
}

export function r2BucketToBlobStore(bucket: R2BucketLike): BlobStore {
  return {
    async get(key: string): Promise<BlobObject | null> {
      const obj = await bucket.get(key);
      if (obj === null) return null;
      const bytes = new Uint8Array(await obj.arrayBuffer());
      return { body: bytes, ...(obj.customMetadata !== undefined ? { customMetadata: obj.customMetadata } : {}) };
    },
    async head(key: string): Promise<BlobHead | null> {
      const meta = await bucket.head(key);
      if (meta === null) return null;
      return { size: meta.size, ...(meta.customMetadata !== undefined ? { customMetadata: meta.customMetadata } : {}) };
    },
    async put(
      key: string,
      value: Uint8Array,
      options?: { readonly customMetadata?: Readonly<Record<string, string>>; readonly httpMetadata?: Readonly<Record<string, string>> },
    ): Promise<void> {
      await bucket.put(key, value, {
        ...(options?.customMetadata !== undefined ? { customMetadata: { ...options.customMetadata } } : {}),
        ...(options?.httpMetadata !== undefined ? { httpMetadata: { ...options.httpMetadata } } : {}),
      });
    },
    async delete(key: string): Promise<void> {
      await bucket.delete(key);
    },
  };
}

function entryMapKey(namespace: string, key: string): string {
  return `${namespace}\0${key}`;
}

export function createMemoryMetadataIndex(): MetadataIndex {
  const entries = new Map<string, CacheEntryRecord>();
  const events: ArtifactEventRecord[] = [];
  const metering: MeteringRecord[] = [];
  return {
    get(namespace: string, key: string): Promise<CacheEntryRecord | null> {
      return Promise.resolve(entries.get(entryMapKey(namespace, key)) ?? null);
    },
    put(record: CacheEntryRecord): Promise<void> {
      entries.set(entryMapKey(record.namespace, record.key), { ...record });
      return Promise.resolve();
    },
    delete(namespace: string, key: string): Promise<boolean> {
      return Promise.resolve(entries.delete(entryMapKey(namespace, key)));
    },
    listNamespace(namespace: string): Promise<readonly CacheEntryRecord[]> {
      const out: CacheEntryRecord[] = [];
      for (const entry of entries.values()) {
        if (entry.namespace === namespace) out.push(entry);
      }
      return Promise.resolve(out);
    },
    listAll(): Promise<readonly CacheEntryRecord[]> {
      return Promise.resolve([...entries.values()]);
    },
    recordEvent(event: ArtifactEventRecord): Promise<void> {
      events.push(event);
      return Promise.resolve();
    },
    listEvents(orgId?: string): Promise<readonly ArtifactEventRecord[]> {
      return Promise.resolve(orgId === undefined ? [...events] : events.filter((e) => e.orgId === orgId));
    },
    recordMetering(reading: MeteringRecord): Promise<void> {
      metering.push(reading);
      return Promise.resolve();
    },
    listMetering(orgId?: string): Promise<readonly MeteringRecord[]> {
      return Promise.resolve(orgId === undefined ? [...metering] : metering.filter((m) => m.orgId === orgId));
    },
  };
}

export function createKvMetadataIndex(kv: KvNamespaceLike): MetadataIndex {
  const entryPrefix = (ns: string) => `entry:${ns}:`;
  const entryKey = (ns: string, k: string) => `entry:${ns}:${k}`;
  const eventSeq = { n: 0 };
  return {
    async get(namespace: string, key: string): Promise<CacheEntryRecord | null> {
      const raw = await kv.get(entryKey(namespace, key));
      return raw === null ? null : (JSON.parse(raw) as CacheEntryRecord);
    },
    async put(record: CacheEntryRecord): Promise<void> {
      await kv.put(entryKey(record.namespace, record.key), JSON.stringify(record));
    },
    async delete(namespace: string, key: string): Promise<boolean> {
      const existing = await kv.get(entryKey(namespace, key));
      if (existing === null) return false;
      await kv.delete(entryKey(namespace, key));
      return true;
    },
    async listNamespace(namespace: string): Promise<readonly CacheEntryRecord[]> {
      const listed = await kv.list({ prefix: entryPrefix(namespace) });
      const out: CacheEntryRecord[] = [];
      for (const item of listed.keys) {
        const raw = await kv.get(item.name);
        if (raw !== null) out.push(JSON.parse(raw) as CacheEntryRecord);
      }
      return out;
    },
    async listAll(): Promise<readonly CacheEntryRecord[]> {
      const listed = await kv.list({ prefix: "entry:" });
      const out: CacheEntryRecord[] = [];
      for (const item of listed.keys) {
        const raw = await kv.get(item.name);
        if (raw !== null) out.push(JSON.parse(raw) as CacheEntryRecord);
      }
      return out;
    },
    async recordEvent(event: ArtifactEventRecord): Promise<void> {
      eventSeq.n += 1;
      await kv.put(`event:${event.orgId}:${String(event.recordedAtMs)}:${String(eventSeq.n)}`, JSON.stringify(event));
    },
    async listEvents(orgId?: string): Promise<readonly ArtifactEventRecord[]> {
      const listed = await kv.list({ prefix: orgId === undefined ? "event:" : `event:${orgId}:` });
      const out: ArtifactEventRecord[] = [];
      for (const item of listed.keys) {
        const raw = await kv.get(item.name);
        if (raw !== null) out.push(JSON.parse(raw) as ArtifactEventRecord);
      }
      return out;
    },
    async recordMetering(reading: MeteringRecord): Promise<void> {
      await kv.put(`meter:${reading.orgId}:${reading.id}`, JSON.stringify(reading));
    },
    async listMetering(orgId?: string): Promise<readonly MeteringRecord[]> {
      const listed = await kv.list({ prefix: orgId === undefined ? "meter:" : `meter:${orgId}:` });
      const out: MeteringRecord[] = [];
      for (const item of listed.keys) {
        const raw = await kv.get(item.name);
        if (raw !== null) out.push(JSON.parse(raw) as MeteringRecord);
      }
      return out;
    },
  };
}

const D1_SCHEMA_STATEMENTS: readonly string[] = [
  "CREATE TABLE IF NOT EXISTS cache_entries (namespace TEXT NOT NULL, key TEXT NOT NULL, data TEXT NOT NULL, PRIMARY KEY (namespace, key))",
  "CREATE TABLE IF NOT EXISTS cache_events (id INTEGER PRIMARY KEY AUTOINCREMENT, org_id TEXT NOT NULL, data TEXT NOT NULL)",
  "CREATE TABLE IF NOT EXISTS cache_metering (id TEXT PRIMARY KEY, org_id TEXT NOT NULL, data TEXT NOT NULL)",
];

export function createD1MetadataIndex(db: D1DatabaseLike): MetadataIndex {
  let initialized = false;
  async function ensureInit(): Promise<void> {
    if (initialized) return;
    for (const stmt of D1_SCHEMA_STATEMENTS) {
      await db.prepare(stmt).run();
    }
    initialized = true;
  }
  return {
    async get(namespace: string, key: string): Promise<CacheEntryRecord | null> {
      await ensureInit();
      const row = await db.prepare("SELECT data FROM cache_entries WHERE namespace = ? AND key = ?").bind(namespace, key).first<{ data: string }>();
      return row === null ? null : (JSON.parse(row.data) as CacheEntryRecord);
    },
    async put(record: CacheEntryRecord): Promise<void> {
      await ensureInit();
      await db
        .prepare("INSERT OR REPLACE INTO cache_entries (namespace, key, data) VALUES (?, ?, ?)")
        .bind(record.namespace, record.key, JSON.stringify(record))
        .run();
    },
    async delete(namespace: string, key: string): Promise<boolean> {
      await ensureInit();
      const existing = await db.prepare("SELECT key FROM cache_entries WHERE namespace = ? AND key = ?").bind(namespace, key).first();
      if (existing === null) return false;
      await db.prepare("DELETE FROM cache_entries WHERE namespace = ? AND key = ?").bind(namespace, key).run();
      return true;
    },
    async listNamespace(namespace: string): Promise<readonly CacheEntryRecord[]> {
      await ensureInit();
      const res = await db.prepare("SELECT data FROM cache_entries WHERE namespace = ?").bind(namespace).all<{ data: string }>();
      return res.results.map((r) => JSON.parse(r.data) as CacheEntryRecord);
    },
    async listAll(): Promise<readonly CacheEntryRecord[]> {
      await ensureInit();
      const res = await db.prepare("SELECT data FROM cache_entries").all<{ data: string }>();
      return res.results.map((r) => JSON.parse(r.data) as CacheEntryRecord);
    },
    async recordEvent(event: ArtifactEventRecord): Promise<void> {
      await ensureInit();
      await db.prepare("INSERT INTO cache_events (org_id, data) VALUES (?, ?)").bind(event.orgId, JSON.stringify(event)).run();
    },
    async listEvents(orgId?: string): Promise<readonly ArtifactEventRecord[]> {
      await ensureInit();
      const res =
        orgId === undefined
          ? await db.prepare("SELECT data FROM cache_events ORDER BY id ASC").all<{ data: string }>()
          : await db.prepare("SELECT data FROM cache_events WHERE org_id = ? ORDER BY id ASC").bind(orgId).all<{ data: string }>();
      return res.results.map((r) => JSON.parse(r.data) as ArtifactEventRecord);
    },
    async recordMetering(reading: MeteringRecord): Promise<void> {
      await ensureInit();
      await db
        .prepare("INSERT OR REPLACE INTO cache_metering (id, org_id, data) VALUES (?, ?, ?)")
        .bind(reading.id, reading.orgId, JSON.stringify(reading))
        .run();
    },
    async listMetering(orgId?: string): Promise<readonly MeteringRecord[]> {
      await ensureInit();
      const res =
        orgId === undefined
          ? await db.prepare("SELECT data FROM cache_metering").all<{ data: string }>()
          : await db.prepare("SELECT data FROM cache_metering WHERE org_id = ?").bind(orgId).all<{ data: string }>();
      return res.results.map((r) => JSON.parse(r.data) as MeteringRecord);
    },
  };
}
