// spec/builds/index.md, "GitHub native execution keeps its authority and costs no Slop credits"
import { Schema } from "effect";
import nativeWorkflow from "./slop-native.json" with { type: "json" };
import { GitHubNativeBinding, GitHubNativeBuild, GitHubNativeOperation, GitHubNativeReceipt } from "./schemas.ts";
export { GitHubNativeBinding, GitHubNativeBuild, GitHubNativeOperation, GitHubNativeReceipt };
export async function sha256Hex(value: string) {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value));
  return Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2, "0")).join("");
}
import { type NativeArtifact, NativeJob, NativeJobView, NativeReceipt, RunnerError, nativeArtifact, type NativeStart, type NativeRelease, type NativeStream, type NativePreview } from "./schemas.ts";

const positive = Schema.Int.check(Schema.isGreaterThan(0));
const sha = NativeJob.fields.ref;
const text = Schema.NonEmptyString;
const phase = Schema.Literals(["prepare", "execute"]);
export const WorkflowAuthorization = Schema.Struct({ operation: GitHubNativeOperation, runId: positive, stage: phase });
export type WorkflowAuthorization = typeof WorkflowAuthorization.Type;
export const GitHubNativeRecord = Schema.Struct({
  owner: Schema.optional(text), authorized: Schema.optional(phase), aborted: Schema.optional(Schema.Boolean),
  operation: GitHubNativeOperation, runId: Schema.optional(positive),
  receipt: Schema.optional(GitHubNativeReceipt), expired: Schema.optional(Schema.Boolean),
});
export type GitHubNativeRecord = typeof GitHubNativeRecord.Type;
type Requester = { readonly person: string; readonly epoch: string };
export interface GitHubNativeLedger {
  read(id: string): Promise<GitHubNativeRecord | undefined>;
  create(record: GitHubNativeRecord): Promise<boolean>;
  refused(record: GitHubNativeRecord): Promise<void>;
  replace(before: GitHubNativeRecord, after: GitHubNativeRecord): Promise<boolean>;
  history(org: string, project: string, target: NativeJob["target"], binding: GitHubNativeBinding): Promise<readonly GitHubNativeRecord[]>;
  releases(jobId: string): Promise<readonly GitHubNativeRecord[]>;
}
export interface GitHubNativeAccess {
  readonly binding: GitHubNativeBinding;
  readonly token: string;
  readonly expiresAt: number;
}
export interface GitHubNativeSource {
  readonly id: string;
  readonly org: string;
  readonly project: string;
  readonly ref: string;
  readonly sha: string;
}
export interface NativeGitHubAuthority {
  readonly ledger: GitHubNativeLedger;
  readonly authorize: (org: string, project: string) => Promise<GitHubNativeAccess | undefined>;
  readonly client: (source: GitHubNativeSource) => Promise<{ readonly url: string; readonly sha256: string }>;
}
export interface NativeGitHubArchive {
  readonly json: (response: Response) => Promise<unknown>;
  readonly stream: (response: Response, file: NativeArtifact) => Promise<NativeStream>;
}
const Run = Schema.Struct({
  id: positive, workflow_id: positive, head_sha: sha, event: text, run_attempt: positive,
  repository: Schema.Struct({ id: positive }), head_repository: Schema.Struct({ id: positive }),
  status: text, conclusion: Schema.NullOr(Schema.String), display_title: text,
});
const Artifact = Schema.Struct({ id: positive, name: text, expired: Schema.Boolean,
  workflow_run: Schema.Struct({ id: positive, repository_id: positive, head_repository_id: positive, head_sha: sha }),
});
const ArtifactList = Schema.Struct({ total_count: Schema.Int.check(Schema.isGreaterThanOrEqualTo(0)), artifacts: Schema.Array(Artifact) });
const decode = <A>(codec: Schema.Codec<A>, value: unknown): A => {
  const parsed = Schema.decodeUnknownOption(codec)(value);
  if (parsed._tag === "None") throw new RunnerError(409, "Invalid GitHub native evidence");
  return parsed.value;
};
function canonical(value: unknown): string {
  return JSON.stringify(value, (_key: string, item: unknown) => item !== null && typeof item === "object" && !Array.isArray(item)
    ? Object.fromEntries(Object.entries(item).sort(([a], [b]) => a.localeCompare(b))) : item);
}
const same = (a: unknown, b: unknown) => canonical(a) === canonical(b);
function fail(message: string): never { throw new RunnerError(409, message); }
const platforms = { ios: "macos", android: "linux", macos: "macos", windows: "windows", linux: "linux" } as const;
const tracks = { AppStore: "ios", TestFlightExternal: "ios", MacAppStore: "macos", GooglePlay: "android", PlayClosedTesting: "android", MicrosoftStore: "windows", SnapCandidate: "linux", SnapStore: "linux" } as const;
const bytes = (raw: string) => Uint8Array.from(atob(raw), (c) => c.charCodeAt(0));

export async function verifyNativeGitHubReceipt(envelope: unknown, operation: GitHubNativeOperation, runId: number, previous?: GitHubNativeReceipt) {
  const signed = decode(Schema.Struct({ payload: text, signature: text }), envelope);
  const key = await crypto.subtle.importKey("raw", bytes(operation.binding.publisherKey), "Ed25519", false, ["verify"]);
  if (!await crypto.subtle.verify("Ed25519", key, bytes(signed.signature), new TextEncoder().encode(signed.payload))) fail("Invalid publisher signature");
  const receipt = decode(GitHubNativeReceipt, JSON.parse(signed.payload));
  if (!same(receipt.operation, operation) || receipt.runId !== runId || receipt.attempt !== 1 ||
      receipt.issuedAt < operation.createdAt || receipt.issuedAt > Date.now() + 60_000 ||
      platforms[operation.build.target] !== operation.build.platform ||
      (operation.release ? receipt.status === "succeeded" : receipt.status !== "succeeded")) fail("Receipt differs from approved native operation");
  if (previous) {
    if (receipt.sequence < previous.sequence || receipt.issuedAt < previous.issuedAt ||
        (receipt.sequence === previous.sequence && !same(receipt, previous)) ||
        (["released", "rejected", "succeeded"].includes(previous.status) && !same(receipt, previous)) ||
        (previous.status === "in_review" && receipt.status === "submitted")) fail("Stale or conflicting native receipt");
  }
  const snap = operation.release?.track === "SnapCandidate" || operation.release?.track === "SnapStore";
  if ((receipt.revision !== undefined && (!snap || !/^[1-9][0-9]*$/.test(receipt.revision))) ||
      (operation.release?.revision !== undefined && operation.release.revision !== receipt.revision) ||
      (previous?.revision !== undefined && previous.revision !== receipt.revision) ||
      (operation.release?.track === "SnapCandidate" && receipt.status === "released" && !receipt.revision)) fail("Invalid or changed store revision");
  if (receipt.url) {
    const url = URL.parse(receipt.url);
    if (!url || url.protocol !== "https:" || url.username || url.password) fail("Invalid store receipt URL");
  }
  return receipt;
}

function nativeApi(authority: NativeGitHubAuthority, api: string) {
  const apiUrl = new URL(api);
  if (api !== "https://api.github.com" && !(apiUrl.protocol === "http:" && apiUrl.hostname === "127.0.0.1" &&
      (api === apiUrl.origin || api === apiUrl.origin + "/github"))) fail("Invalid GitHub API origin");
  async function access(org: string, project: string, binding?: GitHubNativeBinding) {
    const grant = await authority.authorize(org, project);
    if (!grant) return binding ? fail("GitHub authority was removed") : undefined;
    const current = decode(GitHubNativeBinding, grant.binding);
    if (binding && !same(current, binding)) fail("GitHub project binding changed");
    if (!grant.token || grant.expiresAt <= Date.now() + 30_000 || grant.expiresAt > Date.now() + 3_600_000) fail("Installation access is not short lived");
    return { ...grant, binding: current };
  }
  async function call(grant: GitHubNativeAccess, path: string, method = "GET", body?: unknown) {
    const response = await fetch(api + "/repos/" + grant.binding.githubRepo + path, {
      method, redirect: "manual", signal: AbortSignal.timeout(30_000),
      headers: { authorization: "Bearer " + grant.token, "user-agent": "slop-tech", accept: "application/vnd.github+json", "content-type": "application/json", "x-github-api-version": "2026-03-10" },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    if (!response.ok && response.status !== 302) throw new RunnerError(response.status, "GitHub native request failed (HTTP " + response.status + ")");
    return response;
  }
  async function json<A>(grant: GitHubNativeAccess, path: string, codec: Schema.Codec<A>) {
    return decode(codec, await (await call(grant, path)).json());
  }
  async function authorized(record: GitHubNativeRecord) {
    const { operation: op } = record;
    return (await access(op.build.org, op.build.project, op.binding)) ?? fail("GitHub authority unavailable");
  }
  async function read(id: string) {
    return (await authority.ledger.read(id)) ?? fail("Unknown GitHub native operation");
  }
  async function save(before: GitHubNativeRecord, after: GitHubNativeRecord) {
    if (!await authority.ledger.replace(before, after) && !(after.receipt && same(await read(after.operation.id), after))) {
      fail("Native operation changed; reconcile before retrying");
    }
    return after;
  }
  async function requireProtection(op: GitHubNativeOperation, grant: GitHubNativeAccess) {
    const environment = await json(grant, "/environments/" + encodeURIComponent(op.binding.environment), Schema.Struct({
      protection_rules: Schema.Array(Schema.Struct({ type: text })),
    }));
    if (!environment.protection_rules.some((rule) => rule.type === "required_reviewers")) fail("A protected environment is required");
  }
  async function dispatch(op: GitHubNativeOperation, grant: GitHubNativeAccess, requester: Requester) {
    if (!requester.person || requester.epoch !== op.binding.mirrorAuthority.epoch) fail("Native approval belongs to a different connection");
    const prior = await authority.ledger.read(op.id);
    if (prior) {
      const { createdAt: _time, client: _client, ...expected } = op;
      const { createdAt: _previousTime, client: _previousClient, ...stored } = prior.operation;
      if (!same(expected, stored) || requester.person !== prior.owner || op.client.sha256 !== prior.operation.client.sha256) fail("Native operation idempotency conflict");
      return prior;
    }
    const repo = await json(grant, "", Schema.Struct({ id: positive, private: Schema.Literal(true) }));
    const workflow = await json(grant, "/actions/workflows/" + op.binding.nativeWorkflowId, Schema.Struct({
      id: positive, state: text, path: Schema.Literal(".github/workflows/slop-native.yml"),
    }));
    const head = await json(grant, "/git/ref/heads/main", Schema.Struct({ object: Schema.Struct({ sha }) }));
    const template = await json(grant, "/contents/" + workflow.path + "?ref=" + op.workflowSha,
      Schema.Struct({ encoding: Schema.Literal("base64"), content: text }));
    const installed = new TextDecoder().decode(bytes(template.content));
    if (installed.replaceAll("\r\n", "\n") !== nativeWorkflow.join("\n")) fail("Update the native workflow on main before dispatching");
    await requireProtection(op, grant);
    if (repo.id !== op.binding.repositoryId || workflow.id !== op.binding.nativeWorkflowId || workflow.state !== "active" || head.object.sha !== op.workflowSha) fail("Repository, checked SHA or workflow differs");
    const initial = { operation: op, owner: requester.person };
    if (!await authority.ledger.create(initial)) {
      if (!await authority.ledger.read(op.id)) fail("A conflicting native submission already owns this destination");
      return dispatch(op, grant, requester);
    }
    const response = await call(grant, "/actions/workflows/" + op.binding.nativeWorkflowId + "/dispatches", "POST", {
      ref: "main", inputs: { operation: JSON.stringify(op), target: op.build.target },
    }).catch(async (error: unknown) => {
      if (error instanceof RunnerError && [400, 401, 403, 404, 422, 429].includes(error.status)) await authority.ledger.refused(initial);
      throw error;
    });
    const result = decode(Schema.Struct({ workflow_run_id: positive }), await response.json());
    return save(initial, { ...initial, runId: result.workflow_run_id });
  }
  async function run(record: GitHubNativeRecord, grant: GitHubNativeAccess) {
    const op = record.operation;
    let current = record;
    if (!current.runId) {
      const runs = await json(grant, "/actions/workflows/" + op.binding.nativeWorkflowId + "/runs?event=workflow_dispatch&head_sha=" + op.workflowSha + "&per_page=100", Schema.Struct({ workflow_runs: Schema.Array(Run) }));
      const matches = runs.workflow_runs.filter((item) => item.display_title === op.id);
      if (matches.length !== 1) fail("Dispatch unconfirmed; refusing to dispatch twice");
      current = await save(current, { ...current, runId: matches[0].id });
    }
    const evidence = await json(grant, "/actions/runs/" + current.runId, Run);
    if (evidence.id !== current.runId || evidence.workflow_id !== op.binding.nativeWorkflowId || evidence.head_sha !== op.workflowSha ||
        evidence.repository.id !== op.binding.repositoryId || evidence.head_repository.id !== op.binding.repositoryId ||
        evidence.event !== "workflow_dispatch" || evidence.run_attempt !== 1 || evidence.display_title !== op.id) fail("Untrusted GitHub run provenance");
    return { record: current, evidence };
  }
  async function artifacts(record: GitHubNativeRecord, grant: GitHubNativeAccess) {
    const response = await call(grant, "/actions/runs/" + record.runId + "/artifacts?per_page=100");
    if (response.status !== 200) fail("Incomplete GitHub artifact list");
    const result = decode(ArtifactList, await response.json());
    const { binding, workflowSha } = record.operation;
    if (result.artifacts.some((item) => item.workflow_run.id !== record.runId || item.workflow_run.repository_id !== binding.repositoryId ||
        item.workflow_run.head_repository_id !== binding.repositoryId || item.workflow_run.head_sha !== workflowSha)) fail("Artifact provenance differs");
    const byName = new Map(result.artifacts.map((item) => [item.name, item]));
    if (result.total_count !== result.artifacts.length || byName.size !== result.total_count ||
        new Set(result.artifacts.map((item) => item.id)).size !== result.total_count) fail("Incomplete or duplicate GitHub artifact list");
    return byName;
  }
  async function download(grant: GitHubNativeAccess, id: number) {
    const response = await call(grant, "/actions/artifacts/" + id + "/zip");
    if (response.status !== 302) return response;
    const location = new URL(response.headers.get("location") ?? "");
    if (location.protocol !== "https:" || location.username || location.password ||
        !(location.hostname.endsWith(".blob.core.windows.net") || location.hostname.endsWith(".githubusercontent.com"))) fail("Untrusted artifact download location");
    const blob = await fetch(location, { redirect: "error", signal: AbortSignal.timeout(60_000) });
    if (!blob.ok) throw new RunnerError(blob.status, "Artifact download failed");
    return blob;
  }
  return { access, authorized, call, json, read, save, requireProtection, dispatch, run, artifacts, download };
}

export function githubNativeClient(authority: NativeGitHubAuthority, archive: NativeGitHubArchive, api = "https://api.github.com") {
  const { access, authorized, call, json, read, save, requireProtection, dispatch, run, artifacts, download } = nativeApi(authority, api);
  async function withInitialReceipt(record: GitHubNativeRecord, evidence: typeof Run.Type, grant: GitHubNativeAccess) {
    if (record.expired) return { record, missing: "expired" as const };
    if (evidence.status !== "completed" || evidence.conclusion !== "success" || record.receipt) return { record };
    if (record.authorized !== "execute") fail("Missing native workflow authorization");
    const found = (await artifacts(record, grant)).get("native-receipt-" + record.operation.id);
    if (!found || found.expired) return { record, missing: found ? "expired" as const : "unavailable" as const };
    const receipt = await verifyNativeGitHubReceipt(await archive.json(await download(grant, found.id)), record.operation, evidence.id);
    return { record: await save(record, { ...record, receipt }) };
  }
  async function reconcile(stored: GitHubNativeRecord, grant: GitHubNativeAccess) {
    const { record, evidence } = await run(stored, grant);
    return { ...await withInitialReceipt(record, evidence, grant), evidence, grant };
  }
  async function refresh(id: string) {
    const stored = await read(id);
    return reconcile(stored, await authorized(stored));
  }
  function summary(op: GitHubNativeOperation, status: "unconfirmed" | "expired" | "unavailable" | "succeeded") {
    return decode(NativeJobView, { ...op.build, id: op.id, status, billedSeconds: 0, secretReleased: false, artifacts: [] });
  }
  async function history(org: string, project: string, target: NativeJob["target"]) {
    const grant = await access(org, project) ?? fail("GitHub authority unavailable");
    const rows = await authority.ledger.history(org, project, target, grant.binding);
    return rows.map((record) => {
      const { operation: op } = record;
      if (op.release || op.build.org !== org || op.build.project !== project || op.build.target !== target ||
          !same(op.binding, grant.binding)) fail("Unexpected GitHub build history");
      return summary(op, record.expired ? "expired" : record.authorized === "execute" && record.receipt?.status === "succeeded" ? "succeeded" : "unconfirmed");
    });
  }
  type Inspection = Awaited<ReturnType<typeof refresh>>;
  async function viewOf({ record, evidence, grant, missing }: Inspection): Promise<NativeJobView> {
    const { operation: op, receipt } = record;
    const id = op.id;
    if (op.release) fail("Expected a build operation");
    if (missing) return summary(op, missing);
    const success = evidence.status === "completed" && evidence.conclusion === "success" && receipt?.status === "succeeded";
    const files: NativeArtifact[] = [];
    if (success) {
      const list = await artifacts(record, grant);
      for (const file of receipt.artifacts) {
        const item = list.get("native-package-" + id + "-" + file.name);
        if (!item || item.expired) return summary(op, item ? "expired" : "unavailable");
        files.push({ ...file, url: api + "/repos/" + op.binding.githubRepo + "/actions/artifacts/" + item.id + "/zip" });
      }
    }
    const result = decode(NativeJob, { ...op.build, id, billedSeconds: 0, secretReleased: false, artifacts: files,
      status: success ? "succeeded" : evidence.status !== "completed" ? "running" : evidence.conclusion === "cancelled" ? "cancelled" : "failed" });
    if (success && (!nativeArtifact(result, "preview") || (!op.build.unsigned && !nativeArtifact(result, "store")) ||
        new Set(files.map((file) => file.name)).size !== files.length ||
        (!op.build.unsigned && ["macos", "windows", "linux"].includes(op.build.target) && !nativeArtifact(result, "preview")?.signature))) fail("Missing required signed native packages");
    return result;
  }
  async function job(id: string): Promise<NativeJob> {
    const view = await viewOf(await refresh(id));
    if (Schema.is(NativeJob)(view)) return view;
    fail(view.status === "expired" ? "GitHub native artifacts expired" : "Missing signed native receipt or package");
  }
  function packageArtifact(list: ReadonlyMap<string, typeof Artifact.Type>, id: string, file: NativeArtifact) {
    const item = list.get("native-package-" + id + "-" + file.name);
    if (!item || item.expired) fail("Missing or expired signed package artifact");
    return item;
  }
  async function stream(id: string, file: NativeArtifact) {
    const checked = await job(id);
    if (checked.status !== "succeeded" || !checked.artifacts.some((item) => same(item, file))) fail("Artifact differs from approved build");
    const record = await read(id);
    const grant = await authorized(record);
    const item = packageArtifact(await artifacts(record, grant), id, file);
    return archive.stream(await download(grant, item.id), file);
  }
  async function receipts(id: string) {
    return submissions(await refresh(id));
  }
  async function submissions({ record: build, evidence: runEvidence, grant }: Inspection) {
    const id = build.operation.id;
    if (build.operation.release) fail("Expected a build operation");
    const rows = await authority.ledger.releases(id);
    if (rows.length && (build.authorized !== "execute" || build.receipt?.status !== "succeeded" ||
        runEvidence.status !== "completed" || runEvidence.conclusion !== "success")) fail("Missing approved build receipt");
    return Promise.all(rows.map(async (row) => {
      const approved = row.operation.release ?? fail("Missing release approval");
      if (approved.jobId !== id || approved.runId !== build.runId || !same(row.operation.binding, build.operation.binding) ||
          !same(row.operation.build, build.operation.build)) fail("Submission differs from approved build");
      const identity = { id: row.operation.id, jobId: id, track: approved.track, sha256: approved.sha256, idempotencyKey: approved.idempotencyKey };
      const stopped = { ...identity, status: "rejected" as const, revision: undefined,
        reason: "GitHub stopped before store handoff. Review the run and approve a fresh submission." };
      if (row.aborted) return stopped;
      if (row.receipt && (row.receipt.runId !== row.runId || !same(row.receipt.operation, row.operation) ||
          row.authorized !== "execute" || row.receipt.status === "succeeded")) fail("Submission differs from saved receipt");
      if (row.receipt?.status === "released" || row.receipt?.status === "rejected") {
        return { ...identity, status: row.receipt.status, revision: row.receipt.revision, reason: row.receipt.reason, url: row.receipt.url };
      }
      const { record, evidence } = await reconcile(row, grant);
      if (record.owner && !record.receipt && record.authorized !== "execute" &&
          evidence.status === "completed" && evidence.conclusion && ["cancelled", "failure", "timed_out", "skipped", "action_required", "startup_failure"].includes(evidence.conclusion)) {
        await save(record, { ...record, aborted: true });
        return stopped;
      }
      return { ...identity,
        status: record.receipt?.status === "succeeded" ? "unconfirmed" as const : record.receipt?.status ?? "unconfirmed" as const,
        revision: record.receipt?.revision, reason: record.receipt?.reason, url: record.receipt?.url };
    }));
  }
  return {
    access,
    async authorizeWorkflow(input: WorkflowAuthorization, current: (person: string) => Promise<boolean>) {
      const { operation, runId, stage } = input;
      const record = await read(operation.id);
      if (record.aborted || record.expired || record.receipt || record.runId !== runId || !same(record.operation, operation) ||
          !record.owner || record.authorized !== (stage === "prepare" ? undefined : "prepare")) return false;
      const grant = await authorized(record);
      const { evidence } = await run(record, grant);
      if (evidence.status !== "in_progress" || evidence.conclusion !== null) return false;
      await requireProtection(operation, grant);
      if (operation.release) {
        const approval = operation.release;
        const build = await read(approval.jobId);
        if (build.expired || build.authorized !== "execute" || build.owner !== record.owner || build.runId !== approval.runId ||
            build.operation.release || build.receipt?.status !== "succeeded" || !same(build.operation.build, operation.build) ||
            !same(build.operation.binding, operation.binding) || !same(build.operation.client, operation.client) ||
            !build.receipt.artifacts.some((item) => item.name === approval.name && item.sha256 === approval.sha256 && item.size === approval.size)) return false;
        const original = await run(build, grant);
        if (original.evidence.status !== "completed" || original.evidence.conclusion !== "success") return false;
        const expected = (await artifacts(build, grant)).get("native-package-" + approval.jobId + "-" + approval.name);
        if (!expected || expected.expired || expected.id !== approval.artifactId) return false;
      }
      if (!await current(record.owner)) return false;
      const age = Date.now() - operation.createdAt;
      if (age < 0 || age >= 15 * 60_000) return false;
      return authority.ledger.replace(record, { ...record, authorized: stage });
    },
    async start(input: Omit<NativeStart, "budget">, key: string, source: GitHubNativeSource, requester: Requester) {
      if (input.signingSecrets && Object.keys(input.signingSecrets).length) fail("GitHub never receives Slop signing secrets");
      const grant = await access(input.org, input.project) ?? fail("GitHub native execution is not approved");
      const build = decode(GitHubNativeBuild, input);
      if (platforms[build.target] !== build.platform || source.sha !== build.ref || source.org !== build.org || source.project !== build.project || source.ref !== "refs/heads/main") fail("Native source or platform differs");
      const id = "gha-" + await sha256Hex(JSON.stringify([input.org, input.project, grant.binding.mirrorAuthority.epoch, key]));
      const client = await authority.client(source);
      if (new URL(client.url).protocol !== "https:") fail("Checked client requires HTTPS");
      await dispatch(decode(GitHubNativeOperation, { id, binding: grant.binding, build, workflowSha: build.ref, client, createdAt: Date.now() }), grant, requester);
      return job(id);
    },
    job, stream, receipts, history,
    async inspect(id: string) {
      const checked = await refresh(id);
      return { job: await viewOf(checked), receipts: () => submissions(checked) };
    },
    async preview(id: string, input: Omit<NativePreview, "budget">) {
      const checked = await job(id);
      const artifact = nativeArtifact(checked, "preview") ?? fail("Missing GitHub preview");
      if (input.clientReference !== checked.clientReference || input.target !== checked.target || input.jobId !== id ||
          input.artifactUrl !== artifact.url || input.artifactName !== artifact.name || input.sha256 !== artifact.sha256) fail("Unapproved GitHub preview");
      const { build } = (await read(id)).operation;
      const { body } = await stream(id, artifact);
      return { metadata: { jobId: id, build, artifact, idleTimeoutSeconds: input.idleTimeoutSeconds }, body };
    },
    async artifact(id: string, file: NativeArtifact) {
      const result = await stream(id, file);
      return new Uint8Array(await new Response(result.body).arrayBuffer());
    },
    async cancel(id: string) {
      const record = await read(id);
      const grant = await authorized(record);
      const current = await run(record, grant);
      if (current.evidence.status !== "completed") await call(grant, "/actions/runs/" + current.record.runId + "/cancel", "POST");
      return job(id);
    },
    async expire(id: string) {
      const record = await read(id);
      const grant = await authorized(record);
      const current = await run(record, grant);
      if (current.evidence.status !== "completed" || (await authority.ledger.releases(id)).some((row) => !row.aborted)) fail("Cannot expire active or submitted artifacts");
      for (const file of (await artifacts(current.record, grant)).values()) {
        if (!file.expired) await call(grant, "/actions/artifacts/" + file.id, "DELETE");
      }
      await save(current.record, { ...current.record, expired: true });
      return { ...record.operation.build, id, status: "cancelled" as const, billedSeconds: 0, secretReleased: false, artifacts: [] };
    },
    async release(id: string, input: Omit<NativeRelease, "signingSecrets" | "budget">, key: string, requester: Requester) {
      const built = await job(id);
      const record = await read(id);
      const op = record.operation;
      if (record.owner !== requester.person || requester.epoch !== op.binding.mirrorAuthority.epoch || record.authorized !== "execute") fail("Build is no longer approved");
      const file = built.artifacts.find((item) => item.name === input.name && item.sha256 === input.sha256);
      if (!file || nativeArtifact(built, "store")?.name !== input.name || built.status !== "succeeded" || op.build.unsigned || input.appId !== op.build.appId || input.version !== op.build.version ||
          input.clientReference !== op.build.clientReference || tracks[input.track] !== op.build.target) fail("Release differs from exact approved artifact and destination");
      const grant = await authorized(record);
      const artifact = packageArtifact(await artifacts(record, grant), id, file);
      const previous = await receipts(id);
      const sameKey = previous.find((row) => row.idempotencyKey === key);
      if (sameKey) {
        if (sameKey.track !== input.track || sameKey.sha256 !== input.sha256) fail("Conflicting release approval");
        return sameKey;
      }
      if (previous.some((row) => row.track === input.track && row.status !== "rejected")) fail("Submission already pending or complete");
      const testTrack = input.track === "AppStore" ? "TestFlightExternal" : input.track === "GooglePlay" ? "PlayClosedTesting" : input.track === "SnapStore" ? "SnapCandidate" : undefined;
      const beta = previous.find((row) => row.track === testTrack);
      if (beta && (beta.status !== "released" || (input.track === "SnapStore" && !beta.revision))) fail("Test release must be confirmed before promotion");
      const releaseId = "gha-" + await sha256Hex(JSON.stringify([id, key, input.track, input.sha256]));
      const head = await json(grant, "/git/ref/heads/main", Schema.Struct({ object: Schema.Struct({ sha }) }));
      await dispatch({ ...op, id: releaseId, workflowSha: head.object.sha, createdAt: Date.now(), release: {
        jobId: id, name: file.name, sha256: file.sha256, size: file.size, artifactId: artifact.id,
        track: input.track, idempotencyKey: key, runId: record.runId ?? fail("Missing build provenance"), promote: !!beta, revision: beta?.revision,
      } }, grant, requester);
      return (await receipts(id)).find((row) => row.id === releaseId) ?? fail("Submission is unconfirmed");
    },
    async acceptReceipt(id: string, envelope: unknown) {
      const record = await read(id);
      if (!record.operation.release || !record.runId) fail("Incomplete submission provenance");
      const receipt = await verifyNativeGitHubReceipt(envelope, record.operation, record.runId, record.receipt);
      if (record.aborted || record.expired || (!record.receipt && record.authorized !== "execute")) fail("Missing native workflow authorization");
      const grant = await authorized(record);
      const { evidence } = await run(record, grant);
      if (evidence.status !== "completed" || !evidence.conclusion) fail("Store status requires a completed submission run");
      const { record: current } = await withInitialReceipt(record, evidence, grant);
      if (!same(current.receipt, receipt)) {
        if (receipt.sequence <= 1 || receipt.artifacts.length || !["in_review", "released", "rejected"].includes(receipt.status) ||
            Math.abs(Date.now() - receipt.issuedAt) > 300_000) fail("Stale or unverified store status receipt");
        await verifyNativeGitHubReceipt(envelope, current.operation, evidence.id, current.receipt);
        await save(current, { ...current, receipt });
      }
      return decode(NativeReceipt, { ...receipt, id });
    },
  };
}
