import fs from "node:fs";
import path from "node:path";
import { hash } from "node:crypto";
import { Schema } from "effect";
import { checkpointPairing, type AuthDeps } from "./auth.ts";
import { callControlTool, loadKit } from "./client.ts";
import { loadSession, resolveControlUrl, type ComputerTarget, type SessionData } from "./config.ts";
import { gitEndpoint, isolatedGit, mintRepoToken } from "./git.ts";

export interface HandoffOptions extends AuthDeps {
  readonly dir: string;
  readonly controlUrl?: string;
  readonly threadId?: string;
  readonly note?: string;
  readonly confirm?: string;
  readonly org?: string;
  readonly project?: string;
  readonly target?: "cloud" | "local";
}

type Target = typeof ComputerTarget.Type;
type Revision = { readonly branch: string; readonly baseSha: string };
type Paths = { readonly paths: readonly string[] };
export type HandoffResult = Revision & { readonly threadId: string; readonly url: string } & (
  | { readonly kind: "checkout"; readonly target: "local"; readonly directory: string }
  | (Paths & { readonly kind: "preview"; readonly target: "cloud"; readonly digest: string; readonly replacing: boolean })
  | (Paths & { readonly kind: "offered"; readonly target: "cloud"; readonly id: string })
);

async function checkedRevision(session: SessionData, target: Target, deps: HandoffOptions): Promise<Revision> {
  const result = await callControlTool<unknown>(session.controlUrl, session.accessToken, "chat_readThread", target,
    { fetchImpl: deps.fetchImpl, signal: AbortSignal.timeout(15_000) });
  const { SourceRevisionSchema, checksRunKey } = await loadKit();
  const branch = `thread/${target.thread}`;
  const checked = Schema.is(Schema.Struct({
    state: Schema.Struct({
      stage: Schema.Literal("Review"), checksPassed: Schema.Literal(true), checksFailed: Schema.Literal(false),
      setAside: Schema.Literal(false), merging: Schema.Literal(false), merged: Schema.Literal(false),
      mode: Schema.Literals(["Build", "Plan"]), autoMerge: Schema.Boolean,
    }),
    buildState: Schema.Struct({
      branch: Schema.Literal(branch), sha: SourceRevisionSchema.fields.sha, threadSha: Schema.optional(SourceRevisionSchema.fields.sha),
      runKey: Schema.NonEmptyString,
    }),
  }));
  if (!result.ok || !checked(result.value)) throw new Error("Choose an open thread with a passing Build in Review.");
  if (deps.target !== "local" && (result.value.state.mode !== "Build" || result.value.state.autoMerge)) {
    throw new Error("Switch to Build and turn off automatic merging before offering local changes.");
  }
  const { sha, threadSha, runKey } = result.value.buildState;
  if ((threadSha ?? sha) !== sha || runKey !== checksRunKey(`refs/heads/${branch}`, sha)) {
    throw new Error("Review the latest checked thread revision in Studio before continuing.");
  }
  return { branch, baseSha: sha };
}

async function projectRoot(dir: string, remote: string) {
  const root = fs.realpathSync((await isolatedGit(dir, ["rev-parse", "--show-toplevel"])).replace(/\n$/, ""));
  const config = (await isolatedGit(root, ["config", "--null", "--local", "--no-includes", "--list"])).split("\0");
  if (!config.some((setting) => /^remote\..+\.url\n/.test(setting) && setting.slice(setting.indexOf("\n") + 1) === remote)) {
    throw new Error("The repository does not match the paired Slop project. Check the Git remote.");
  }
  const settings = (await isolatedGit(root, ["config", "--null", "--list"])).split("\0");
  if (settings.some((entry) => /^url\..+\.(?:push)?insteadof\n/i.test(entry) && remote.startsWith(entry.slice(entry.indexOf("\n") + 1)))) {
    throw new Error("Remove the Git URL rewrite for the paired repository before handing off.");
  }
  if (settings.some((entry) => /^filter\..+\.(?:process|clean)\n/i.test(entry))) {
    throw new Error("Use a separate Slop checkout without Git filters.");
  }
  return root;
}

async function checkout(root: string, session: SessionData, target: Target, remote: string, revision: Revision, options: HandoffOptions) {
  const credential = await mintRepoToken(session.controlUrl, session.accessToken, target, options.fetchImpl);
  if (!credential || credential.remote !== remote || !/^slopgit\.[A-Za-z0-9_-]+$/.test(credential.token)) {
    throw new Error("Control did not authorize this repository.");
  }
  const { branch, baseSha } = revision;
  const directory = fs.mkdtempSync(path.join(path.dirname(root), "slop-thread-"));
  try {
    await isolatedGit(directory, ["init", "--quiet", "--template="]);
    await isolatedGit(directory, ["remote", "add", "origin", remote]);
    await isolatedGit(directory, ["fetch", "--quiet", "--depth=1", "--no-tags", "--no-recurse-submodules", "--", remote, `refs/heads/${branch}`], credential);
    if ((await isolatedGit(directory, ["rev-parse", "--verify", "FETCH_HEAD^{commit}"])).trim() !== baseSha) {
      throw new Error("The thread branch moved. Wait for its checks and retry.");
    }
    const tree = await isolatedGit(directory, ["ls-tree", "-rz", baseSha]);
    if (tree.split("\0").some((entry) => entry && !/^100(?:644|755) blob /.test(entry))) {
      throw new Error("Only regular files can be checked out. This revision contains links or submodules.");
    }
    await isolatedGit(directory, ["checkout", "--quiet", "--no-recurse-submodules", "-b", branch, baseSha]);
    const head = (await isolatedGit(directory, ["rev-parse", "HEAD"])).trim();
    const current = await checkedRevision(session, target, options);
    await checkpointPairing(session, target, options);
    if (head !== baseSha || current.baseSha !== baseSha) throw new Error("The checked thread revision changed. Refresh Studio and retry.");
    return directory;
  } catch (error) {
    fs.rmSync(directory, { recursive: true, force: true });
    throw error;
  }
}

const invalidFile = "Use regular UTF-8 files without links, binary data or empty content. A checkpoint must fit in 128 KiB.";
function fileContent(root: string, name: string) {
  const absolute = path.join(root, name);
  if (fs.realpathSync(absolute) !== absolute || !fs.lstatSync(absolute).isFile()) throw new Error(invalidFile);
  const fd = fs.openSync(absolute, fs.constants.O_RDONLY | fs.constants.O_NOFOLLOW | fs.constants.O_NONBLOCK);
  try {
    const stat = fs.fstatSync(fd);
    if (!stat.isFile() || stat.nlink !== 1 || !stat.size || stat.size > 128 * 1024) throw new Error(invalidFile);
    const bytes = Buffer.alloc(stat.size + 1);
    if (fs.readSync(fd, bytes) !== stat.size) throw new Error(invalidFile);
    return new TextDecoder("utf-8", { fatal: true, ignoreBOM: true }).decode(bytes.subarray(0, stat.size));
  } catch {
    throw new Error(invalidFile);
  } finally {
    fs.closeSync(fd);
  }
}

async function captureLocalWork(root: string, { branch, baseSha }: Revision, note: string) {
  const { CheckpointInput, viewPath } = await loadKit();
  const current = (await isolatedGit(root, ["symbolic-ref", "HEAD"])).trim();
  const head = (await isolatedGit(root, ["rev-parse", "HEAD"])).trim();
  if (current !== `refs/heads/${branch}` || head !== baseSha) {
    throw new Error("Start from the checked thread revision. Use `slop handoff --target local` in this repository.");
  }
  const status = await isolatedGit(root, ["status", "--porcelain=v1", "-z", "--no-renames", "--untracked-files=normal", "--ignore-submodules=none"]);
  const entries = status.split("\0").filter(Boolean);
  if (!entries.length) throw new Error("Edit a tracked app view before offering a checkpoint.");
  if (entries.length > 100 || entries.some((entry) => !/^(?: M|M ) /.test(entry) || !viewPath.test(entry.slice(3)))) {
    throw new Error("Nothing sent. Offer up to 100 modified tracked app views. Leave out added, untracked, deleted, renamed, partially staged and unsupported files.");
  }
  const paths = entries.map((entry) => entry.slice(3)).sort();
  const tracked = (await isolatedGit(root, ["ls-tree", "-z", baseSha, "--", ...paths])).split("\0").filter(Boolean);
  const files = paths.map((name, i) => {
    const row = tracked[i];
    if (!row || !/^100(?:644|755) blob /.test(row) || !row.endsWith("\t" + name)) throw new Error(invalidFile);
    const content = fileContent(root, name);
    if (row.includes(` blob ${hash("sha1", `blob ${Buffer.byteLength(content)}\0${content}`)}\t`)) {
      throw new Error("A checkpoint can only change file contents. Check your pending file permissions.");
    }
    return { path: name, content };
  });
  const input = { baseSha, note, files };
  if (!Schema.is(CheckpointInput)(input)) throw new Error(invalidFile);
  return input;
}

export async function handoffWork(options: HandoffOptions): Promise<HandoffResult> {
  const session = loadSession(options.configDir, options.env);
  if (!session) throw new Error("Not signed in. Run `slop login` first.");
  const { controlUrl } = session;
  if (controlUrl !== resolveControlUrl(options.controlUrl, session, options.env) || gitEndpoint(controlUrl)?.origin !== controlUrl) {
    throw new Error("Use the server where this computer was paired.");
  }
  const requested = { org: options.org, project: options.project, thread: options.threadId };
  const { target, computerId, proof, pending } = await checkpointPairing(session, requested, options);
  const { org, project, thread } = target;
  const remote = `${controlUrl}/git/${org}/${project}.git`;
  const root = await projectRoot(options.dir, remote);
  const { CheckpointInput, checkpointId, fingerprint } = await loadKit();
  const { note, confirm } = options;
  if (options.target === "local" && (note !== undefined || confirm !== undefined)) {
    throw new Error("A local checkout cannot include a note or confirmation.");
  }
  const revision = await checkedRevision(session, target, options);
  const link = { ...revision, threadId: thread, url: `${controlUrl}/${org}/${project}/chat/${thread}` };
  if (options.target === "local") {
    const directory = await checkout(root, session, target, remote, revision, options);
    return { ...link, kind: "checkout", target: "local", directory };
  }

  if (!Schema.is(CheckpointInput.fields.note)(note)) throw new Error("Describe your changes with --note using 1 to 500 printable characters.");
  const change = await captureLocalWork(root, revision, note);
  const paths = change.files.map(({ path }) => path);
  const id = checkpointId(computerId, change);
  const unconfirmed = "Control did not confirm this checkpoint. Keep your files and check the paired thread before retrying.";
  const verifiedOffer = async () => {
    if ((await checkpointPairing(session, target, options)).pending !== id) throw new Error(unconfirmed);
    return { ...link, kind: "offered", target: "cloud", id, paths } as const;
  };
  if (pending === id) return verifiedOffer();
  const replaces = pending ?? null;
  const digest = fingerprint([controlUrl, org, project, thread, id, JSON.stringify(replaces)]);
  if (confirm === undefined) {
    return { ...link, kind: "preview", target: "cloud", paths, digest, replacing: !!pending };
  }
  if (confirm !== digest) throw new Error("The preview no longer matches. Repeat without --confirm to review the current changes.");
  const current = await checkedRevision(session, target, options);
  if (revision.baseSha !== current.baseSha || (await checkpointPairing(session, target, options)).pending !== pending) {
    throw new Error("This thread changed. Review the latest build and preview your changes again.");
  }
  const result = await callControlTool<unknown>(controlUrl, session.accessToken, "handoff_offerCheckpoint",
    { ...target, computerId, proof, replaces, ...change },
    { fetchImpl: options.fetchImpl, signal: AbortSignal.timeout(30_000) }).catch(() => undefined);
  const confirmed = Schema.is(Schema.Struct({
    org: Schema.Literal(org), project: Schema.Literal(project), thread: Schema.Literal(thread), computerId: Schema.Literal(computerId),
    id: Schema.Literal(id), baseSha: Schema.Literal(change.baseSha), offered: Schema.Literal(true),
  }));
  if (!result?.ok || !confirmed(result.value)) throw new Error(unconfirmed);
  return verifiedOffer();
}
