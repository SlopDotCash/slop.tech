import { execFile } from "node:child_process";
import { hash } from "node:crypto";
import { devNull } from "node:os";
import path from "node:path";
import { promisify } from "node:util";
import type { ids as kitIds, OrgId, ProjectId } from "@vc/kit";
import { Effect, Schedule, Schema } from "effect";
import { asRecord, asString, callControlTool, loadIds, type FetchLike } from "./client.ts";
import { allowedGitHosts, loadSession, type SessionData } from "./config.ts";

const execFileAsync = promisify(execFile);

export interface GitRunResult {
  readonly code: number;
  readonly stdout: string;
  readonly stderr: string;
}

export interface GitCredentialFields {
  readonly protocol?: string;
  readonly host?: string;
  readonly path?: string;
  readonly username?: string;
  readonly password?: string;
}

export interface PushOptions {
  readonly dir: string;
  readonly org?: string;
  readonly project?: string;
  readonly name?: string;
  readonly branch?: string;
  readonly remoteName?: string;
  readonly configDir?: string;
  readonly env?: Readonly<Record<string, string | undefined>>;
  readonly fetchImpl?: FetchLike;
}

export interface PushResult {
  readonly org: string;
  readonly project: string;
  readonly name: string;
  readonly branch: string;
  readonly commitSha: string;
  readonly remoteName: string;
  readonly remoteUrl: string;
  readonly projectUrl: string;
  readonly previewUrl?: string;
}

export async function runGit(
  args: readonly string[],
  cwd: string,
  extraEnv?: Readonly<Record<string, string | undefined>>,
): Promise<GitRunResult> {
  return executeGit(args, cwd, { ...process.env, GIT_TERMINAL_PROMPT: "0", ...extraEnv });
}

export async function isolatedGit(cwd: string, args: readonly string[], credential?: { remote: string; token: string }) {
  const result = await executeGit([
    "--no-optional-locks", "-c", `core.hooksPath=${devNull}`, "-c", "core.fsmonitor=false",
    "-c", "credential.helper=", "-c", "http.followRedirects=false", "-c", "submodule.recurse=false",
    ...args,
  ], cwd, {
    PATH: process.env.PATH, SystemRoot: process.env.SystemRoot,
    GIT_CONFIG_GLOBAL: devNull, GIT_CONFIG_NOSYSTEM: "1", GIT_ATTR_NOSYSTEM: "1",
    GIT_TERMINAL_PROMPT: "0", GIT_ALLOW_PROTOCOL: "http:https", GIT_NO_REPLACE_OBJECTS: "1",
    ...(credential && {
      GIT_CONFIG_COUNT: "1", GIT_CONFIG_KEY_0: `http.${credential.remote}.extraHeader`,
      GIT_CONFIG_VALUE_0: `Authorization: Bearer ${credential.token}`,
    }),
  }, 60_000);
  if (result.code !== 0) throw new Error("Git could not verify the repository or checked thread revision. Check your access and retry.");
  return result.stdout;
}

async function executeGit(args: readonly string[], cwd: string, env: NodeJS.ProcessEnv, timeout?: number): Promise<GitRunResult> {
  try {
    const { stdout, stderr } = await execFileAsync("git", [...args], {
      cwd,
      env, timeout,
      maxBuffer: 16 * 1024 * 1024,
    });
    return { code: 0, stdout, stderr };
  } catch (error) {
    const err = error as { readonly code?: number | string; readonly stdout?: string; readonly stderr?: string; readonly message?: string };
    return {
      code: typeof err.code === "number" ? err.code : 1,
      stdout: typeof err.stdout === "string" ? err.stdout : "",
      stderr: typeof err.stderr === "string" ? err.stderr : (err.message ?? String(error)),
    };
  }
}

export function slugifyName(raw: string): string {
  const cleaned = raw
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 40);
  return cleaned === "" ? "app" : cleaned;
}

export function parseGitCredentialInput(stdinText: string): GitCredentialFields {
  const out: Record<string, string> = {};
  for (const rawLine of stdinText.split(/\r?\n/)) {
    if (rawLine === "") break;
    const eq = rawLine.indexOf("=");
    if (eq <= 0) continue;
    const key = rawLine.slice(0, eq).trim();
    const val = rawLine.slice(eq + 1);
    if (key === "protocol" || key === "host" || key === "path" || key === "username" || key === "password") {
      out[key] = val;
    }
  }
  return out;
}

export function formatGitCredentialOutput(fields: GitCredentialFields): string {
  const lines: string[] = [];
  if (fields.protocol !== undefined) lines.push(`protocol=${fields.protocol}`);
  if (fields.host !== undefined) lines.push(`host=${fields.host}`);
  if (fields.username !== undefined) lines.push(`username=${fields.username}`);
  if (fields.password !== undefined) lines.push(`password=${fields.password}`);
  return lines.length === 0 ? "" : `${lines.join("\n")}\n\n`;
}

function parseGitRepoPath(ids: typeof kitIds, rawPath: string | undefined, fallbackOrg?: string): { readonly org?: string; readonly project?: string } {
  if (rawPath === undefined || rawPath === "") return { org: fallbackOrg };
  const cleaned = rawPath.replace(/^\/+/, "").replace(/^git\//, "").replace(/\.git$/, "");
  const parts = cleaned.split("/").filter((part) => part !== "");
  const [repoOrg, repoProject, extra] = parts.at(-1)?.split("--") ?? [];
  const org = ids.parse("OrgId", repoOrg);
  const project = ids.parse("ProjectId", repoProject);
  if (extra === undefined && org !== undefined && project !== undefined) return { org, project };
  if (parts.length >= 2) return { org: parts[0], project: parts[1] };
  return { org: fallbackOrg, project: parts[0] };
}

export function gitEndpoint(raw: string): URL | undefined {
  const url = URL.parse(raw);
  if (!url || url.username || url.password || url.search || url.hash) return undefined;
  const local = url.protocol === "http:" && ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname);
  return url.protocol === "https:" || local ? url : undefined;
}

export async function mintRepoToken(
  controlUrl: string,
  accessToken: string,
  coords: { readonly org?: string; readonly project?: string; readonly host?: string; readonly path?: string },
  fetchImpl?: FetchLike,
): Promise<{ readonly token: string; readonly remote: string } | undefined> {
  const fetcher = fetchImpl ?? fetch;
  try {
    const response = await fetcher(`${controlUrl}/api/v1/git/repo-token`, {
      method: "POST", redirect: "error", signal: AbortSignal.timeout(15_000),
      headers: {
        "content-type": "application/json",
        accept: "application/json",
        authorization: `Bearer ${accessToken}`,
      },
      body: JSON.stringify({
        ...(coords.org === undefined ? {} : { org: coords.org }),
        ...(coords.project === undefined ? {} : { project: coords.project }),
        ...(coords.host === undefined ? {} : { host: coords.host }),
        ...(coords.path === undefined ? {} : { path: coords.path }),
      }),
    });
    if (!response.ok) return undefined;
    const raw = JSON.parse(await response.text()) as unknown;
    const rec = asRecord(raw);
    const val = rec?.kind === "done" ? asRecord(rec.value) : rec;
    const token = asString(val?.token);
    const remote = asString(val?.remote);
    return token === undefined || remote === undefined ? undefined : { token, remote };
  } catch {
    return undefined;
  }
}

export async function handleGitCredential(
  action: "get" | "store" | "erase",
  stdinText: string,
  options: {
    readonly configDir?: string;
    readonly env?: Readonly<Record<string, string | undefined>>;
    readonly fetchImpl?: FetchLike;
  } = {},
): Promise<string> {
  if (action !== "get") return "";
  const request = parseGitCredentialInput(stdinText);
  if (request.host === undefined || request.host === "") return "";
  const session = loadSession(options.configDir, options.env);
  if (session === undefined) return "";
  const allowed = allowedGitHosts(session);
  if (!allowed.has(request.host.toLowerCase())) return "";

  const host = request.host.toLowerCase();
  const control = gitEndpoint(session.controlUrl);
  if (!control || request.protocol + ":" !== control.protocol) return "";
  const minted = host === control.host ? undefined : await mintRepoToken(
    session.controlUrl, session.accessToken, parseGitRepoPath(await loadIds(), request.path, session.defaultOrg), options.fetchImpl,
  );
  const expectedRemote = request.path === undefined ? undefined : `/${request.path.replace(/^\/+/, "")}`;
  const remote = minted && gitEndpoint(minted.remote);
  const token = host === control.host ? session.accessToken
    : minted && remote && remote.protocol === control.protocol && remote.host === host && remote.pathname === expectedRemote
      ? minted.token.split("?expires=", 1)[0]
    : undefined;
  if (token === undefined) return "";
  return formatGitCredentialOutput({
    protocol: request.protocol,
    host: request.host,
    username: "slop",
    password: token,
  });
}

class PushError extends Error {}

function shellArg(value: string): string {
  return /^[a-zA-Z0-9_./-]+$/.test(value) ? value : `'${value.replaceAll("'", "'\\''")}'`;
}

async function activeProject(
  session: SessionData,
  target: { readonly org: OrgId; readonly project: ProjectId; readonly name: string },
  fetchImpl?: FetchLike,
) {
  const { org, project, name } = target;
  const input = { org, project, origin: "Imported", name };
  const created = await callControlTool<unknown>(session.controlUrl, session.accessToken, "projects_create", input, {
    fetchImpl, idempotencyKey: `create/${hash("sha256", JSON.stringify(input))}`,
  });
  const identity = { org: Schema.Literal(org), project: Schema.Literal(project) };
  const isCreation = Schema.is(Schema.Struct({
    phase: Schema.Literals(["Provisioning", "Active"]),
    org: Schema.optional(identity.org),
    project: Schema.optional(identity.project),
    previewUrl: Schema.optional(Schema.NonEmptyString),
  }));
  if (created.ok && !isCreation(created.value)) throw new PushError("Control did not confirm project creation.");
  if (!created.ok && created.status !== 409) throw new PushError(`Failed to create the project (HTTP ${created.status}).`);
  const isProject = Schema.is(Schema.Struct({
    ...identity,
    phase: Schema.Literals(["Absent", "Provisioning", "Active", "Deleted", "Purged"]),
    name: Schema.String,
  }));
  const provisioning = new PushError("Project setup is still in progress.");
  return Effect.runPromise(Effect.tryPromise({
    try: async () => {
      const read = await callControlTool<unknown>(session.controlUrl, session.accessToken, "projects_readProject", { org, project }, { fetchImpl });
      if (!read.ok) throw new PushError(`Failed to read the project (HTTP ${read.status}).`);
      if (!isProject(read.value)) throw new PushError("Control did not confirm the requested workspace and project.");
      if (read.value.phase === "Provisioning") throw provisioning;
      if (read.value.phase !== "Active") throw new PushError(`Cannot push to a project in phase ${read.value.phase}.`);
      return {
        name: read.value.name,
        previewUrl: created.ok ? asString(asRecord(created.value)?.previewUrl) : undefined,
      };
    },
    catch: (error) => error,
  }).pipe(
    Effect.retry({ schedule: Schedule.spaced("1 second"), times: 30, while: (error) => created.ok && error === provisioning }),
  ));
}

export async function pushRepository(options: PushOptions): Promise<PushResult> {
  const env = options.env ?? process.env;
  const session = loadSession(options.configDir, env);
  if (session === undefined) throw new Error("Not signed in. Run `slop login` first.");

  if (!gitEndpoint(session.controlUrl)) throw new Error("Choose an HTTPS Slop server to push this project.");
  const [top, branchRes, shaRes] = await Promise.all([
    runGit(["rev-parse", "--show-toplevel"], options.dir),
    runGit(["symbolic-ref", "--quiet", "HEAD"], options.dir),
    runGit(["rev-parse", "HEAD"], options.dir),
  ]);
  if (top.code !== 0) throw new Error(`Not a git repository: ${options.dir}`);
  if (shaRes.code !== 0) throw new Error("Repository has no HEAD commit to push.");
  const repoRoot = top.stdout.trim();
  const commitSha = shaRes.stdout.trim();
  const localBranch = branchRes.code === 0 ? branchRes.stdout.trim().replace(/^refs\/heads\//, "") : undefined;
  const branch = options.branch?.trim() || localBranch;
  if (!branch) throw new Error("Detached HEAD. Choose a target branch with --branch.");

  const name = options.name?.trim() || path.basename(repoRoot);
  const remoteName = options.remoteName?.trim() || "slop";
  const trackingRef = `refs/remotes/${remoteName}/${branch}`;
  const [validBranch, validRemote, symbolic, currentRemote] = await Promise.all([
    runGit(["check-ref-format", `refs/heads/${branch}`], repoRoot),
    runGit(["check-ref-format", trackingRef], repoRoot),
    runGit(["symbolic-ref", "--quiet", "--no-recurse", trackingRef], repoRoot),
    runGit(["config", "--null", "--get-all", `remote.${remoteName}.url`], repoRoot),
  ]);
  if (branch.toUpperCase() === "HEAD" || validBranch.code !== 0) throw new Error("Choose a valid target branch other than HEAD.");
  if (remoteName.startsWith("-") || remoteName.includes("/") || validRemote.code !== 0) {
    throw new Error("Invalid Git remote name.");
  }
  if (symbolic.code !== 1) {
    throw new Error("Choose a different branch. Its remote tracking ref is symbolic or unreadable.");
  }
  const oldRemote = currentRemote.code === 0 ? currentRemote.stdout.slice(0, -1) : undefined;
  const ids = await loadIds();
  const prefix = `${session.controlUrl}/git/`;
  const [rawOrg, rawRepo] = oldRemote?.slice(prefix.length).split("/") ?? [];
  const oldOrg = ids.parse("OrgId", rawOrg);
  const oldProject = ids.parse("ProjectId", rawRepo?.replace(/\.git$/, ""));
  const chooseRemote = new Error("Choose a different --remote. This remote belongs to another repository or a tracked branch.");
  if (currentRemote.code > 1 || (oldRemote !== undefined &&
    (!oldOrg || !oldProject || oldRemote !== `${prefix}${oldOrg}/${oldProject}.git`))) throw chooseRemote;
  const finalOrg = ids.parse("OrgId", options.org?.trim() || oldOrg || session.defaultOrg);
  if (finalOrg === undefined) throw new Error("Pass the organization ID from its Slop URL with --org.");
  if (oldOrg && oldOrg !== finalOrg) throw chooseRemote;
  const requestedProject = options.project?.trim() || oldProject;
  const finalProject = requestedProject === undefined ? ids.make("ProjectId") : ids.parse("ProjectId", requestedProject);
  if (finalProject === undefined) throw new Error("Pass the project ID from its Slop URL with --project.");

  const remoteUrl = `${prefix}${finalOrg}/${finalProject}.git`;
  const projectUrl = `${session.controlUrl}/${finalOrg}/${finalProject}`;
  if (oldRemote !== remoteUrl) {
    const tracked = await runGit(["config", "--null", "--get-regexp", "^(branch\\..*\\.(remote|pushremote)|remote\\.pushdefault)$"], repoRoot);
    if (tracked.code > 1 || tracked.stdout.split("\0").some((entry) => entry.endsWith(`\n${remoteName}`))) throw chooseRemote;
  }
  const pushUrl = await runGit(["config", "--get-all", `remote.${remoteName}.pushurl`], repoRoot);
  if (pushUrl.code !== 1 && pushUrl.stdout.trim() !== remoteUrl) {
    throw new Error("Choose a Git remote without multiple URLs or a separate push URL.");
  }
  const rewrites = await runGit(["config", "--null", "--get-regexp", "^url\\..*\\.(push)?insteadof$"], repoRoot);
  if (rewrites.code > 1 || rewrites.stdout.split("\0").some((pair) => pair && remoteUrl.startsWith(pair.slice(pair.indexOf("\n") + 1)))) {
    throw new Error("Check the Git URL rewrites for this repository before pushing.");
  }

  try {
    const verified = await activeProject(session, { org: finalOrg, project: finalProject, name }, options.fetchImpl);
    const pushed = await runGit(["push", "--", remoteUrl, `${commitSha}:refs/heads/${branch}`], repoRoot, {
      GIT_CONFIG_COUNT: "2",
      GIT_CONFIG_KEY_0: `http.${remoteUrl}.extraHeader`,
      GIT_CONFIG_VALUE_0: `Authorization: Bearer ${session.accessToken}`,
      GIT_CONFIG_KEY_1: "http.followRedirects",
      GIT_CONFIG_VALUE_1: "false",
    });
    if (pushed.code !== 0) throw new PushError("git push failed. Check your write access and branch history.");

    const configure = async (args: readonly string[]) => {
      const result = await runGit(args, repoRoot);
      if (result.code !== 0) throw new PushError(`Pushed to ${projectUrl}, but Git could not configure the local remote.`);
    };
    if (oldRemote !== remoteUrl) await configure(["remote", oldRemote ? "set-url" : "add", remoteName, remoteUrl]);
    await configure(["update-ref", "--no-deref", trackingRef, commitSha]);
    if (localBranch && (await runGit(["config", "--get", `branch.${localBranch}.remote`], repoRoot)).code === 1) {
      await configure(["branch", `--set-upstream-to=${trackingRef}`, "--", localBranch]);
    }
    return {
      org: finalOrg,
      project: finalProject,
      name: verified.name,
      branch,
      commitSha,
      remoteName,
      remoteUrl,
      projectUrl,
      ...(verified.previewUrl === undefined ? {} : { previewUrl: verified.previewUrl }),
    };
  } catch (error) {
    const reason = error instanceof PushError ? error.message : "Could not confirm project setup with Control.";
    const retry = ["slop", "push", "--org", finalOrg, "--project", finalProject, "--branch", branch,
      "--remote", remoteName, "--name", name, "--dir", repoRoot].map(shellArg).join(" ");
    throw new Error(`${reason}\nRetry with ${retry}`, { cause: error });
  }
}
