import { execFile } from "node:child_process";
import path from "node:path";
import { promisify } from "node:util";
import { ids } from "@vc/kit";
import { Effect, Schedule } from "effect";
import { callControlTool, type FetchLike } from "./client.ts";
import { allowedGitHosts, hostKeyOf, loadSession, saveSession } from "./config.ts";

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

function asRecord(value: unknown): Record<string, unknown> | undefined {
  return typeof value === "object" && value !== null && !Array.isArray(value) ? (value as Record<string, unknown>) : undefined;
}

function asString(value: unknown): string | undefined {
  return typeof value === "string" && value !== "" ? value : undefined;
}

export async function runGit(
  args: readonly string[],
  cwd: string,
  extraEnv?: Readonly<Record<string, string | undefined>>,
): Promise<GitRunResult> {
  try {
    const { stdout, stderr } = await execFileAsync("git", [...args], {
      cwd,
      env: { ...process.env, GIT_TERMINAL_PROMPT: "0", ...extraEnv },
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

function parseGitRepoPath(rawPath: string | undefined, fallbackOrg?: string): { readonly org?: string; readonly project?: string } {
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

async function mintRepoToken(
  controlUrl: string,
  accessToken: string,
  coords: { readonly org?: string; readonly project?: string; readonly host?: string; readonly path?: string },
  fetchImpl?: FetchLike,
): Promise<{ readonly token: string; readonly remote: string } | undefined> {
  const fetcher = fetchImpl ?? fetch;
  try {
    const response = await fetcher(`${controlUrl}/api/v1/git/repo-token`, {
      method: "POST",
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

  const coords = parseGitRepoPath(request.path, session.user?.org);
  const host = request.host.toLowerCase();
  const controlHost = hostKeyOf(session.controlUrl);
  const minted = host === controlHost ? undefined : await mintRepoToken(session.controlUrl, session.accessToken, coords, options.fetchImpl);
  const expectedRemote = request.path === undefined ? undefined : `/${request.path.replace(/^\/+/, "")}`;
  const token = host === controlHost ? session.accessToken
    : minted !== undefined && hostKeyOf(minted.remote) === host && new URL(minted.remote).pathname === expectedRemote
      ? minted.token.split("?expires=", 1)[0]
    : undefined;
  if (token === undefined) return "";
  return formatGitCredentialOutput({
    protocol: request.protocol ?? "https",
    host: request.host,
    username: "slop",
    password: token,
  });
}

async function waitForRepository(remote: string, accessToken: string, fetcher: FetchLike): Promise<void> {
  const unavailable = Symbol("repository is provisioning");
  await Effect.runPromise(Effect.tryPromise({
    try: async () => {
      const url = `${remote}/info/refs?service=git-upload-pack`;
      const response = await fetcher(url, { headers: { authorization: `Bearer ${accessToken}` }, redirect: "error" });
      await response.body?.cancel();
      if (response.status === 404) throw unavailable;
      if (!response.ok) throw new Error(`Repository is unavailable (HTTP ${response.status}).`);
    },
    catch: (error) => error,
  }).pipe(
    Effect.retry({ schedule: Schedule.spaced("1 second"), times: 30, while: (error) => error === unavailable }),
    Effect.mapError((error) => error === unavailable ? new Error("Repository setup is still in progress. Try again shortly.") : error),
  ));
}

export async function pushRepository(options: PushOptions): Promise<PushResult> {
  const env = options.env ?? process.env;
  const session = loadSession(options.configDir, env);
  if (session === undefined) throw new Error("Not signed in. Run `slop login` first.");

  const top = await runGit(["rev-parse", "--show-toplevel"], options.dir);
  if (top.code !== 0) throw new Error(`Not a git repository: ${options.dir}`);
  const repoRoot = top.stdout.trim();

  const branchRes = await runGit(["rev-parse", "--abbrev-ref", "HEAD"], repoRoot);
  if (branchRes.code !== 0) throw new Error("Repository has no commits yet. Make an initial commit before pushing.");
  const branch = options.branch?.trim() || branchRes.stdout.trim();

  const shaRes = await runGit(["rev-parse", "HEAD"], repoRoot);
  if (shaRes.code !== 0) throw new Error("Repository has no HEAD commit to push.");
  const commitSha = shaRes.stdout.trim();

  const name = options.name?.trim() || path.basename(repoRoot);
  const remoteName = options.remoteName?.trim() || "slop";
  const validBranch = await runGit(["check-ref-format", `refs/heads/${branch}`], repoRoot);
  if (validBranch.code !== 0) throw new Error(`Invalid target branch '${branch}'.`);
  const currentRemote = await runGit(["remote", "get-url", remoteName], repoRoot);
  const oldRemote = currentRemote.code === 0 ? currentRemote.stdout.trim() : undefined;
  const oldTarget = oldRemote?.startsWith(`${session.controlUrl}/git/`) ? parseGitRepoPath(new URL(oldRemote).pathname) : undefined;
  const finalOrg = ids.parse("OrgId", options.org?.trim() || oldTarget?.org || session.user?.org);
  if (finalOrg === undefined) throw new Error("Pass the organization ID from its Slop URL with --org.");
  const requestedProject = options.project?.trim() || (finalOrg === oldTarget?.org ? oldTarget.project : undefined);
  const finalProject = requestedProject === undefined ? ids.make("ProjectId") : ids.parse("ProjectId", requestedProject);
  if (finalProject === undefined) throw new Error("Pass the project ID from its Slop URL with --project.");

  let resolved = await callControlTool<Record<string, unknown>>(
    session.controlUrl, session.accessToken, "projects_create",
    { org: finalOrg, project: finalProject, origin: "Imported", name },
    { fetchImpl: options.fetchImpl, idempotencyKey: `create/${finalProject}` },
  );
  if (!resolved.ok && resolved.status === 409) {
    resolved = await callControlTool<Record<string, unknown>>(
      session.controlUrl, session.accessToken, "projects_readProject",
      { org: finalOrg, project: finalProject }, { fetchImpl: options.fetchImpl },
    );
  }
  if (!resolved.ok) throw new Error(`Failed to resolve slop.tech project: ${resolved.error}`);

  const remoteUrl = `${session.controlUrl}/git/${finalOrg}/${finalProject}.git`;
  const projectUrl = `${session.controlUrl}/${finalOrg}/${finalProject}`;
  const previewUrl = asString(asRecord(resolved.value)?.previewUrl);

  const setRemote = currentRemote.code === 0
    ? await runGit(["remote", "set-url", remoteName, remoteUrl], repoRoot)
    : await runGit(["remote", "add", remoteName, remoteUrl], repoRoot);
  if (setRemote.code !== 0) throw new Error(`Failed to configure git remote '${remoteName}': ${setRemote.stderr.trim()}`);

  const remoteHost = hostKeyOf(remoteUrl);
  if (remoteHost !== undefined) {
    const knownHosts = new Set(session.gitHosts ?? []);
    if (!knownHosts.has(remoteHost)) {
      knownHosts.add(remoteHost);
      saveSession({ ...session, gitHosts: [...knownHosts] }, options.configDir, env);
    }
  }

  await waitForRepository(remoteUrl, session.accessToken, options.fetchImpl ?? fetch);
  const pushed = await runGit(["push", "-u", remoteName, `HEAD:refs/heads/${branch}`], repoRoot, {
    GIT_CONFIG_COUNT: "2",
    GIT_CONFIG_KEY_0: `http.${remoteUrl}.extraHeader`,
    GIT_CONFIG_VALUE_0: `Authorization: Bearer ${session.accessToken}`,
    GIT_CONFIG_KEY_1: "http.followRedirects",
    GIT_CONFIG_VALUE_1: "false",
  });
  if (pushed.code !== 0) throw new Error(`git push failed: ${pushed.stderr.trim() || pushed.stdout.trim()}`);

  return {
    org: finalOrg,
    project: finalProject,
    name,
    branch,
    commitSha,
    remoteName,
    remoteUrl,
    projectUrl,
    ...(previewUrl === undefined ? {} : { previewUrl }),
  };
}
