import {
  BYTES_PER_GB, DEFAULT_GB_MONTH_MILLICENTS, estimate, isExpired, lruOrder, METERING_PAGE, PART_BYTES, ttlMsFor, VALID_CACHE_KINDS,
} from "./types.ts";
import type {
  ArtifactEventRecord,
  BlobHead,
  BlobObject,
  BlobStore,
  CacheEntryRecord,
  D1DatabaseLike,
  KvNamespaceLike,
  MetadataIndex,
  MetadataStore,
  MeteringRecord,
  R2BucketLike,
  R2ObjectLike,
  UsageGroup,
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
    createMultipartUpload: (key) => bucket.createMultipartUpload(key),
    async get(key: string): Promise<BlobObject | R2ObjectLike | null> {
      const obj = await bucket.get(key);
      if (obj === null || obj.size > PART_BYTES) return obj;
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

function localIndex(store: MetadataStore): MetadataIndex {
  const pending = new Map<string, Promise<void>>();
  const deletions = new Set<string>();
  async function drop(entry: CacheEntryRecord) {
    if (!await store.delete(entry.namespace, entry.key)) return false;
    deletions.add(entry.r2Key);
    return true;
  }
  const change = <T>(namespace: string, run: () => Promise<T>): Promise<T> => {
    const result = (pending.get(namespace) ?? Promise.resolve()).then(run);
    const release = () => {
      if (pending.get(namespace) === done) pending.delete(namespace);
    };
    const done = result.then(release, release);
    pending.set(namespace, done);
    return result;
  };
  return {
    ...store,
    async listUsage(namespace, atMs, projectId) {
      const entries = await store.listNamespace(namespace, projectId);
      return entries.filter((entry) => !isExpired(entry, atMs)).map((entry) => ({ ...entry, entryCount: 1 }));
    },
    pendingBlobDeletes(limit) {
      const keys: string[] = [];
      for (const key of deletions) {
        if (keys.length >= limit) break;
        keys.push(key);
      }
      return Promise.resolve(keys);
    },
    settleBlobDeletes({ deleted, retry }) {
      for (const key of deleted) deletions.delete(key);
      for (const key of retry) {
        deletions.delete(key);
        deletions.add(key);
      }
      return Promise.resolve();
    },
    admit: (record, quotaBytes) => change(record.namespace, async () => {
      if (await store.get(record.namespace, record.key)) return null;
      const removed: CacheEntryRecord[] = [];
      if (record.orgId !== null) {
        const entries = await store.listNamespace(record.namespace);
        const admittedAtMs = record.admittedAtMs ?? record.createdAtMs;
        let used = record.sizeBytes;
        for (const entry of [...entries].sort(lruOrder).reverse()) {
          const expired = isExpired(entry, admittedAtMs);
          if (!expired) used += entry.sizeBytes;
          if (expired || used > quotaBytes) removed.push(entry);
        }
        removed.reverse();
        for (const entry of removed) await drop(entry);
      }
      await store.put(record);
      return removed;
    }),
    touch: (record, access) => change(record.namespace, async () => {
      const current = await store.get(record.namespace, record.key);
      if (current?.r2Key !== record.r2Key || isExpired(current, access.at)) return null;
      const touched = {
        ...current,
        lastAccessedAtMs: Math.max(current.lastAccessedAtMs, access.at),
        hits: current.hits + Number(!access.isLent),
        lent: current.lent + Number(access.isLent),
        relied: current.relied + Number(access.isRelied),
      };
      await store.put(touched);
      return touched;
    }),
    remove: (record) => change(record.namespace, async () => {
      const current = await store.get(record.namespace, record.key);
      if (current?.r2Key !== record.r2Key || current.lastAccessedAtMs !== record.lastAccessedAtMs) return false;
      return drop(record);
    }),
  };
}

const historyLimit = 24;
function newest(readings: MeteringRecord[]): MeteringRecord[] {
  return readings.sort((a, b) => b.recordedAtMs - a.recordedAtMs).slice(0, historyLimit);
}

export function createMemoryMetadataIndex(): MetadataIndex {
  const entries = new Map<string, CacheEntryRecord>();
  const events: ArtifactEventRecord[] = [];
  const metering = new Map<string, MeteringRecord>();
  const sampled = new Set<number>();
  return localIndex({
    recordHourlyMetering(atMs, readings) {
      const hour = Math.floor(atMs / 3_600_000);
      if (sampled.has(hour)) return Promise.resolve([]);
      for (const reading of readings) metering.set(reading.id, reading);
      sampled.add(hour);
      return Promise.resolve(readings);
    },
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
    listNamespace(namespace, projectId) {
      const out: CacheEntryRecord[] = [];
      for (const entry of entries.values()) {
        if (entry.namespace === namespace && (projectId === undefined || entry.projectId === projectId)) out.push(entry);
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
      metering.set(reading.id, reading);
      return Promise.resolve();
    },
    pendingMetering() {
      return Promise.resolve([...metering.values()].filter((m) => m.delivery === "pending"));
    },
    listMetering(orgId?: string): Promise<readonly MeteringRecord[]> {
      return Promise.resolve(newest([...metering.values()].filter((m) => orgId === undefined || m.orgId === orgId)));
    },
  });
}

export function createKvMetadataIndex(kv: KvNamespaceLike): MetadataIndex {
  const entryPrefix = (ns: string) => `entry:${ns}:`;
  const entryKey = (ns: string, k: string) => `entry:${ns}:${k}`;
  const eventSeq = { n: 0 };
  async function rows<T>(prefix: string): Promise<T[]> {
    const out: T[] = [];
    const seen = new Set<string>();
    let cursor: string | undefined;
    for (;;) {
      const page = await kv.list({ prefix, cursor });
      for (const item of page.keys) {
        const raw = await kv.get(item.name);
        if (raw !== null) out.push(JSON.parse(raw) as T);
      }
      if (page.list_complete !== false) return out;
      if (!page.cursor || seen.has(page.cursor)) throw new Error("Incomplete cache listing");
      cursor = page.cursor;
      seen.add(cursor);
    }
  }
  return localIndex({
    async recordHourlyMetering(atMs, readings) {
      const key = `sample:${Math.floor(atMs / 3_600_000)}`;
      if (await kv.get(key) !== null) return [];
      const saved: MeteringRecord[] = [];
      for (const reading of readings) {
        if (await kv.get(`meter:${reading.orgId}:${reading.id}`) !== null) continue;
        await this.recordMetering(reading);
        saved.push(reading);
      }
      await kv.put(key, String(atMs));
      return saved;
    },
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
    async listNamespace(namespace, projectId) {
      const entries = await rows<CacheEntryRecord>(entryPrefix(namespace));
      return entries.filter((e) => e.namespace === namespace && (projectId === undefined || e.projectId === projectId));
    },
    listAll: () => rows<CacheEntryRecord>("entry:"),
    async recordEvent(event: ArtifactEventRecord): Promise<void> {
      eventSeq.n += 1;
      await kv.put(`event:${event.orgId}:${String(event.recordedAtMs)}:${String(eventSeq.n)}`, JSON.stringify(event));
    },
    async listEvents(orgId) {
      const events = await rows<ArtifactEventRecord>(orgId === undefined ? "event:" : `event:${orgId}:`);
      return events.filter((e) => orgId === undefined || e.orgId === orgId);
    },
    async recordMetering(reading: MeteringRecord): Promise<void> {
      await kv.put(`meter:${reading.orgId}:${reading.id}`, JSON.stringify(reading));
    },
    async pendingMetering() {
      return (await rows<MeteringRecord>("meter:")).filter((m) => m.delivery === "pending");
    },
    async listMetering(orgId) {
      const readings = await rows<MeteringRecord>(orgId === undefined ? "meter:" : `meter:${orgId}:`);
      return newest(readings.filter((m) => orgId === undefined || m.orgId === orgId));
    },
  });
}

const D1_SCHEMA_STATEMENTS: readonly string[] = [
  "CREATE TABLE IF NOT EXISTS cache_entries (namespace TEXT NOT NULL, key TEXT NOT NULL, data TEXT NOT NULL, PRIMARY KEY (namespace, key))",
  "CREATE TABLE IF NOT EXISTS cache_blob_deletes (r2_key TEXT PRIMARY KEY NOT NULL)",
  `CREATE TRIGGER IF NOT EXISTS cache_retire_blob AFTER DELETE ON cache_entries BEGIN
    INSERT OR IGNORE INTO cache_blob_deletes (r2_key) VALUES (json_extract(OLD.data, '$.r2Key'));
  END`,
  "CREATE INDEX IF NOT EXISTS cache_lru ON cache_entries (namespace, json_extract(data,'$.lastAccessedAtMs'), json_extract(data,'$.createdAtMs'), key)",
  "CREATE INDEX IF NOT EXISTS cache_project ON cache_entries (namespace, json_extract(data,'$.projectId'))",
  "CREATE TABLE IF NOT EXISTS cache_events (id INTEGER PRIMARY KEY AUTOINCREMENT, org_id TEXT NOT NULL, data TEXT NOT NULL)",
  "CREATE TABLE IF NOT EXISTS cache_metering (id TEXT PRIMARY KEY, org_id TEXT NOT NULL, data TEXT NOT NULL)",
  "CREATE INDEX IF NOT EXISTS cache_recent ON cache_metering (org_id, json_extract(data,'$.recordedAtMs') DESC)",
  "CREATE INDEX IF NOT EXISTS cache_pending_estimates ON cache_metering (id) WHERE json_extract(data,'$.delivery') = 'pending'",
  "CREATE TABLE IF NOT EXISTS cache_usage_hours (hour INTEGER PRIMARY KEY, sampled_at INTEGER NOT NULL)",
  `CREATE TABLE IF NOT EXISTS cache_usage_outbox (
    org TEXT NOT NULL, project TEXT NOT NULL, hour INTEGER NOT NULL, bytes INTEGER NOT NULL,
    lease_until INTEGER NOT NULL DEFAULT 0, PRIMARY KEY (org,project,hour)
  )`,
  "CREATE INDEX IF NOT EXISTS cache_usage_pending ON cache_usage_outbox (lease_until,hour)",
];

const retentionMs = `CASE json_extract(data,'$.kind') ${[...VALID_CACHE_KINDS].map((kind) => `WHEN '${kind}' THEN ${ttlMsFor(kind)}`).join(" ")} END`;
const retained = `
  SELECT org, project, size FROM (
    SELECT namespace, json_extract(data,'$.orgId') AS org, json_extract(data,'$.projectId') AS project,
      json_extract(data,'$.sizeBytes') AS size,
      SUM(json_extract(data,'$.sizeBytes')) OVER (
        PARTITION BY namespace ORDER BY json_extract(data,'$.lastAccessedAtMs') DESC, json_extract(data,'$.createdAtMs') DESC, key DESC
      ) AS used
    FROM cache_entries
    WHERE NOT EXISTS (SELECT 1 FROM cache_usage_hours WHERE hour = ?1)
      AND json_extract(data,'$.writer') IN ('Run','TrustedRun')
      AND COALESCE(json_extract(data,'$.admittedAtMs'), json_extract(data,'$.createdAtMs')) <= ?2
      AND json_extract(data,'$.lastAccessedAtMs') + ${retentionMs} > ?2
  )
  WHERE used <= ?3 AND namespace = 'org:' || org AND typeof(size) = 'integer' AND size > 0`;
const hourlyUsage = `
  INSERT INTO cache_usage_outbox (org, project, hour, bytes)
  SELECT org, project, ?1, SUM(size)
  FROM (${retained})
  WHERE length(org) = 30 AND org GLOB 'org_*' AND substr(org,5) NOT GLOB '*[^0-9A-HJKMNP-TV-Z]*'
    AND length(project) = 30 AND project GLOB 'prj_*' AND substr(project,5) NOT GLOB '*[^0-9A-HJKMNP-TV-Z]*'
  GROUP BY org, project`;
const hourlyEstimates = `
  INSERT INTO cache_metering (id, org_id, data)
  SELECT id, org, json_set(?4, '$.id', id, '$.orgId', org, '$.recordedAtMs', ?2,
    '$.bytesUsed', SUM(bytes), '$.entryCount', SUM(entries),
    '$.byProject', json_group_object(project, bytes) FILTER (WHERE project IS NOT NULL))
  FROM (
    SELECT 'mtr_' || org || '_hour_' || CAST(?1 AS INTEGER) AS id, org, project, SUM(size) AS bytes, COUNT(*) AS entries
    FROM (${retained}) GROUP BY org, project
  ) GROUP BY org RETURNING data`;

function meteringRow({ data }: { data: string }): MeteringRecord {
  const sample = JSON.parse(data) as Omit<MeteringRecord, "exactGb" | "billedGb" | "hourlyMillicents">;
  return { ...sample, ...estimate(sample.bytesUsed, sample.byProject, sample.gbMonthRateMillicents) };
}

const admissionEvictions = `
  DELETE FROM cache_entries
  WHERE namespace = ?1
    AND EXISTS (
      SELECT 1 FROM cache_entries WHERE namespace = ?1 AND key = ?2 AND json_extract(data,'$.r2Key') = ?3
    )
    AND key IN (
      SELECT key FROM (
        SELECT key, expired, SUM(CASE WHEN expired THEN 0 ELSE size END) OVER (ORDER BY accessed DESC, created DESC, key DESC) AS used
        FROM (
          SELECT key, json_extract(data,'$.sizeBytes') AS size, json_extract(data,'$.lastAccessedAtMs') AS accessed,
            json_extract(data,'$.createdAtMs') AS created, json_extract(data,'$.lastAccessedAtMs') + ${retentionMs} <= ?4 AS expired
          FROM cache_entries WHERE namespace = ?1 AND key != ?2
        )
      ) WHERE expired OR used > ?5
    ) RETURNING data`;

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
    async captureHourlyUsage(atMs, quotaBytes, options = {
      quotaGb: Math.max(1, Math.ceil(quotaBytes / BYTES_PER_GB)), gbMonthRateMillicents: DEFAULT_GB_MONTH_MILLICENTS,
    }) {
      await ensureInit();
      const hour = Math.floor(atMs / 3_600_000);
      const [, estimates] = await db.batch<{ data: string }>([
        db.prepare(hourlyUsage).bind(hour, atMs, quotaBytes),
        db.prepare(hourlyEstimates).bind(hour, atMs, quotaBytes, JSON.stringify(options)),
        db.prepare("INSERT OR IGNORE INTO cache_usage_hours (hour,sampled_at) VALUES (?,?)").bind(hour, atMs),
      ]);
      return estimates.results.map(meteringRow);
    },
    async listUsage(namespace, atMs, projectId) {
      await ensureInit();
      const statement = db.prepare(`SELECT json_extract(data,'$.kind') AS kind, json_extract(data,'$.projectId') AS projectId,
        SUM(json_extract(data,'$.sizeBytes')) AS sizeBytes, COUNT(*) AS entryCount
        FROM cache_entries WHERE namespace = ? AND json_extract(data,'$.lastAccessedAtMs') + ${retentionMs} > ?
        ${projectId === undefined ? "" : "AND json_extract(data,'$.projectId') = ?"}
        GROUP BY projectId, kind`);
      const query = projectId === undefined ? statement.bind(namespace, atMs) : statement.bind(namespace, atMs, projectId);
      return (await query.all<UsageGroup>()).results;
    },
    async pendingBlobDeletes(limit) {
      await ensureInit();
      const rows = await db.prepare("SELECT r2_key FROM cache_blob_deletes ORDER BY rowid LIMIT ?")
        .bind(limit).all<{ r2_key: string }>();
      return rows.results.map(({ r2_key }) => r2_key);
    },
    async settleBlobDeletes({ deleted, retry }) {
      await ensureInit();
      const statements = [];
      if (deleted.length > 0) statements.push(db.prepare(
        "DELETE FROM cache_blob_deletes WHERE r2_key IN (SELECT value FROM json_each(?))",
      ).bind(JSON.stringify(deleted)));
      if (retry.length > 0) statements.push(db.prepare(
        "INSERT OR REPLACE INTO cache_blob_deletes (r2_key) SELECT value FROM json_each(?)",
      ).bind(JSON.stringify(retry)));
      if (statements.length > 0) await db.batch(statements);
    },
    async admit(record, quotaBytes) {
      await ensureInit();
      const insert = db.prepare("INSERT OR IGNORE INTO cache_entries (namespace, key, data) VALUES (?, ?, ?) RETURNING key")
        .bind(record.namespace, record.key, JSON.stringify(record));
      if (record.orgId === null) return (await insert.first()) === null ? null : [];
      const evict = db.prepare(admissionEvictions).bind(
        record.namespace, record.key, record.r2Key, record.admittedAtMs ?? record.createdAtMs, quotaBytes - record.sizeBytes,
      );
      const [added, removed] = await db.batch<{ data: string }>([insert, evict]);
      if (added.results.length === 0) return null;
      return removed.results.map(({ data }) => JSON.parse(data) as CacheEntryRecord).sort(lruOrder);
    },
    async touch(record, access) {
      await ensureInit();
      const row = await db.prepare(`
        UPDATE cache_entries SET data = json_set(data,
          '$.lastAccessedAtMs', MAX(json_extract(data,'$.lastAccessedAtMs'), ?),
          '$.hits', json_extract(data,'$.hits') + ?,
          '$.lent', json_extract(data,'$.lent') + ?,
          '$.relied', json_extract(data,'$.relied') + ?)
        WHERE namespace = ? AND key = ? AND json_extract(data,'$.r2Key') = ?
          AND json_extract(data,'$.lastAccessedAtMs') + ${retentionMs} > ? RETURNING data`)
        .bind(access.at, Number(!access.isLent), Number(access.isLent), Number(access.isRelied), record.namespace, record.key, record.r2Key, access.at)
        .first<{ data: string }>();
      return row === null ? null : JSON.parse(row.data) as CacheEntryRecord;
    },
    async remove(record) {
      await ensureInit();
      return (await db.prepare(`DELETE FROM cache_entries WHERE namespace = ? AND key = ?
        AND json_extract(data,'$.r2Key') = ? AND json_extract(data,'$.lastAccessedAtMs') = ? RETURNING key`)
        .bind(record.namespace, record.key, record.r2Key, record.lastAccessedAtMs).first()) !== null;
    },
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
    async listNamespace(namespace, projectId) {
      await ensureInit();
      const query = projectId === undefined
        ? db.prepare("SELECT data FROM cache_entries WHERE namespace = ?").bind(namespace)
        : db.prepare("SELECT data FROM cache_entries WHERE namespace = ? AND json_extract(data, '$.projectId') = ?").bind(namespace, projectId);
      const res = await query.all<{ data: string }>();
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
    async pendingMetering() {
      await ensureInit();
      const rows = await db.prepare("SELECT data FROM cache_metering WHERE json_extract(data,'$.delivery') = 'pending' ORDER BY rowid LIMIT ?")
        .bind(METERING_PAGE).all<{ data: string }>();
      return rows.results.map(meteringRow);
    },
    async settleMetering(records) {
      await ensureInit();
      await db.prepare(`UPDATE cache_metering SET data = json_set(data,'$.delivery','delivered')
        WHERE id IN (SELECT value FROM json_each(?)) AND json_extract(data,'$.delivery') = 'pending'`)
        .bind(JSON.stringify(records.map((reading) => reading.id))).run();
    },
    async listMetering(orgId?: string): Promise<readonly MeteringRecord[]> {
      await ensureInit();
      const query = db.prepare(`SELECT data FROM cache_metering ${orgId === undefined ? "" : "WHERE org_id = ?"}
        ORDER BY json_extract(data,'$.recordedAtMs') DESC LIMIT ${historyLimit}`);
      const res = await (orgId === undefined ? query : query.bind(orgId)).all<{ data: string }>();
      return res.results.map(meteringRow);
    },
  };
}
