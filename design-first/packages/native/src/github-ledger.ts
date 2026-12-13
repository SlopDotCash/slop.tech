// spec/builds/index.md, "GitHub native execution keeps its authority and costs no Slop credits"
import { Schema } from "effect";
import { GitHubNativeRecord, type GitHubNativeLedger } from "./github-native.ts";

const recordCodec = Schema.fromJsonString(GitHubNativeRecord);
const encode = Schema.encodeSync(recordCodec);
const decode = Schema.decodeUnknownSync(recordCodec);
const sameOperation = Schema.toEquivalence(GitHubNativeRecord.fields.operation);

export interface NativeGitHubDatabase {
  rows<R>(sql: string, ...binds: (string | number)[]): R[] | Promise<R[]>;
  run(sql: string, ...binds: (string | number)[]): unknown;
}

export function githubNativeLedger(db: NativeGitHubDatabase): GitHubNativeLedger & { history(org: string, project: string, target: string, epoch: string): Promise<string[]> } {
  async function initialize() {
    await db.run("CREATE TABLE IF NOT EXISTS native_github_operation (id TEXT PRIMARY KEY, job TEXT NOT NULL, track TEXT NOT NULL, request_key TEXT NOT NULL, active INTEGER NOT NULL, body TEXT NOT NULL)");
    await db.run("CREATE UNIQUE INDEX IF NOT EXISTS native_github_destination ON native_github_operation(job,track) WHERE active = 1 AND track != ''");
    await db.run("CREATE UNIQUE INDEX IF NOT EXISTS native_github_approval ON native_github_operation(job,request_key) WHERE track != ''");
  }
  let ready: Promise<void> | undefined;
  const ensure = () => ready ??= initialize().catch((error: unknown) => {
    ready = undefined;
    throw error;
  });
  const read = async (id: string) => {
    await ensure();
    const [row] = await db.rows<{ body: string }>("SELECT body FROM native_github_operation WHERE id = ?", id);
    return row ? decode(row.body) : undefined;
  };
  return {
    read,
    async create(record) {
      await ensure();
      const rows = await db.rows<{ id: string }>("INSERT INTO native_github_operation(id,job,track,request_key,active,body) VALUES (?,?,?,?,?,?) ON CONFLICT DO NOTHING RETURNING id",
        record.operation.id, record.operation.release?.jobId ?? "", record.operation.release?.track ?? "", record.operation.release?.idempotencyKey ?? "", 1, encode(record));
      return rows.length === 1;
    },
    async refused(record) {
      await ensure();
      await db.rows("DELETE FROM native_github_operation WHERE id = ? AND body = ? RETURNING id", record.operation.id, encode(record));
    },
    async replace(before, after) {
      if (before.aborted || !sameOperation(before.operation, after.operation) || before.owner !== after.owner ||
          (before.runId !== undefined && before.runId !== after.runId)) throw new Error("Native operation is immutable");
      await ensure();
      const rows = await db.rows<{ id: string }>("UPDATE native_github_operation SET body = ?, active = ? WHERE id = ? AND body = ? RETURNING id",
        encode(after), after.aborted || after.receipt?.status === "rejected" ? 0 : 1, before.operation.id, encode(before));
      return rows.length === 1;
    },
    async history(org, project, target, epoch) {
      await ensure();
      const rows = await db.rows<{ id: string }>(`SELECT id FROM native_github_operation WHERE track = ''
        AND json_extract(body,'$.operation.build.org') = ? AND json_extract(body,'$.operation.build.project') = ?
        AND json_extract(body,'$.operation.build.target') = ? AND json_extract(body,'$.operation.binding.mirrorAuthority.epoch') = ?
        ORDER BY rowid DESC LIMIT 10`, org, project, target, epoch);
      return rows.map(({ id }) => id);
    },
    async releases(jobId) {
      await ensure();
      const rows = await db.rows<{ body: string }>("SELECT body FROM native_github_operation WHERE job = ? ORDER BY rowid DESC", jobId);
      return rows.map((row) => decode(row.body));
    },
  };
}
