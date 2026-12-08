import { execFile } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { promisify } from "node:util";
import { Effect } from "effect";
import { openRepo, readRepoFile, repoName, type RepoAt, type RepoStore } from "@vc/kit";

const run = promisify(execFile);

async function rest(store: RepoStore, path: string, body: unknown): Promise<number> {
  const response = await fetch(`${store.apiUrl}/client/v4/accounts/${store.accountId}/artifacts/namespaces${path}`, {
    method: "POST",
    headers: { authorization: `Bearer ${store.token}`, "content-type": "application/json" },
    body: JSON.stringify(body),
  });
  await response.body?.cancel();
  return response.status;
}

async function madeRepo(store: RepoStore, repo: RepoAt): Promise<void> {
  await rest(store, "", { namespace: store.namespace });
  const made = await rest(store, `/${store.namespace}/repos`, { name: repoName(repo) });
  if (made !== 200 && made !== 201) throw new Error(`the repository was not made: ${made}`);
}

async function pushedBranch(store: RepoStore, repo: RepoAt, branch: string, files: Readonly<Record<string, string>>, onMain: boolean): Promise<void> {
  const opened = await openRepo(store, repo, "write");
  const dir = mkdtempSync(join(tmpdir(), "swarm-branch-"));
  const git = (...args: ReadonlyArray<string>) =>
    run("git", ["-c", "user.name=helper", "-c", "user.email=helper@slop.test", ...args], { cwd: dir, env: { ...process.env, ...opened.env } });
  try {
    await git("init", "-q");
    if (onMain) {
      await git("fetch", "-q", opened.remote, "refs/heads/main");
      await git("checkout", "-q", "-B", "work", "FETCH_HEAD");
    }
    for (const [path, content] of Object.entries(files)) writeFileSync(join(dir, path), content);
    await git("add", "-A");
    await git("commit", "-q", "-m", `work on ${branch}`);
    await git("push", "-q", "--force", opened.remote, `HEAD:refs/heads/${branch}`);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

/** @throws {never} */
export function makeRepo(store: RepoStore, repo: RepoAt): Effect.Effect<void, unknown> {
  return Effect.tryPromise(() => madeRepo(store, repo));
}

/** @throws {never} */
export function pushBranch(store: RepoStore, repo: RepoAt, branch: string, files: Readonly<Record<string, string>>, onMain: boolean): Effect.Effect<void, unknown> {
  return Effect.tryPromise(() => pushedBranch(store, repo, branch, files, onMain));
}

/** @throws {never} */
export function onMain(store: RepoStore, repo: RepoAt, path: string): Effect.Effect<string | undefined, unknown> {
  return Effect.tryPromise(() => readRepoFile(store, repo, "main", path));
}
