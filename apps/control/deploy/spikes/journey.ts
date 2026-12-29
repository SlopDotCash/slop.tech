import { spawn, spawnSync } from "node:child_process";
import { createHash, randomBytes } from "node:crypto";
import { mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { request } from "node:http";
import { tmpdir } from "node:os";
import path from "node:path";
import * as Effect from "effect/Effect";
import * as Schedule from "effect/Schedule";
import { expect } from "vitest";
import { Authenticator } from "./webauthn.ts";

export type Jar = Map<string, string>;
export type Call = ReturnType<typeof client>;

export const clientAddress = () => `2001:db8:${randomBytes(2).toString("hex")}:${randomBytes(2).toString("hex")}::1`;

export const removeSpikeResource = async (url: string, token: string) => {
  try {
    const response = await fetch(url, { method: "DELETE", headers: { authorization: `Bearer ${token}` }, signal: AbortSignal.timeout(30_000) });
    if (!response.ok) return `HTTP ${response.status}`;
    if (response.status === 204) return "accepted";
    const result = await response.json() as { success?: boolean };
    return result.success === true ? "accepted" : "request refused";
  } catch {
    return "no valid response";
  }
};

export const client = (origin: string, address = clientAddress()) => async (pathOrUrl: string, init: RequestInit & { readonly jar?: Jar; readonly json?: unknown; readonly form?: Record<string, string> } = {}) => {
  const { jar, json, form, ...rest } = init;
  const headers = new Headers(rest.headers);
  headers.set("origin", origin);
  headers.set("cf-connecting-ip", address);
  if (jar?.size) headers.set("cookie", [...jar].map(([name, value]) => `${name}=${value}`).join("; "));
  if (json !== undefined) headers.set("content-type", "application/json");
  const body = json !== undefined ? JSON.stringify(json) : form ? new URLSearchParams(form) : rest.body;
  const response = await fetch(new URL(pathOrUrl, origin), { ...rest, method: rest.method ?? (body ? "POST" : "GET"), headers, body, redirect: "manual" });
  for (const cookie of response.headers.getSetCookie()) {
    const [pair] = cookie.split(";");
    const name = pair.slice(0, pair.indexOf("="));
    const value = pair.slice(pair.indexOf("=") + 1);
    if (value === "" || /max-age=0/i.test(cookie)) jar?.delete(name);
    else jar?.set(name, value);
  }
  return response;
};

export const signUpWithPasskey = async (origin: string, operator: string, email: string) => {
  const call = client(origin);
  const jar: Jar = new Map();
  expect((await call("/auth/sign-in/magic-link", { jar, json: { email, callbackURL: "/" } })).status).toBe(200);
  const mail = (await (await call(`/spike/mail?email=${encodeURIComponent(email)}`, { headers: { authorization: `Bearer ${operator}` } })).json()) as { url: string };
  expect((await call(mail.url, { jar })).status).toBe(302);
  const device = new Authenticator(origin);
  const registerOptions = (await (await call("/auth/passkey/generate-register-options", { jar })).json()) as { challenge: string };
  const registered = await call("/auth/passkey/verify-registration", { jar, json: { response: device.register(registerOptions), name: "MacBook Pro" } });
  expect(registered.status).toBe(200);
  return { call, jar, device, link: mail.url };
};

export const storedWith = (secret: string) => {
  const d1 = path.resolve(import.meta.dirname, "../../.alchemy/local/d1");
  const stored = readdirSync(d1, { recursive: true, withFileTypes: true }).filter((entry) => entry.isFile()).map((entry) => readFileSync(path.join(entry.parentPath, entry.name)));
  return { files: stored.length > 0, withSecret: stored.filter((bytes) => bytes.includes(secret)).length };
};

export const pkce = () => {
  const verifier = randomBytes(32).toString("base64url");
  return { verifier, challenge: createHash("sha256").update(verifier).digest("base64url") };
};

export const deviceToken = async (origin: string, call: Call, jar: Jar, scope = "openid offline_access mcp") => {
  const metadata = (await (await call("/.well-known/oauth-authorization-server/auth")).json()) as { registration_endpoint: string; token_endpoint: string };
  const resource = `${origin}/mcp`;
  const cli = (await (await call(metadata.registration_endpoint, { json: { client_name: "vibecloud", redirect_uris: ["http://127.0.0.1:33418/callback"], token_endpoint_auth_method: "none", grant_types: ["urn:ietf:params:oauth:grant-type:device_code"], response_types: [] } })).json()) as { client_id: string };
  const deviceCodeResponse = await call("/auth/device/code", { form: { client_id: cli.client_id, scope, resource } });
  expect(deviceCodeResponse.status).toBe(200);
  const deviceCode = (await deviceCodeResponse.json()) as { device_code: string; user_code: string; verification_uri_complete: string };
  expect(new URL(deviceCode.verification_uri_complete).pathname).toBe("/signin");
  expect((await call(`/auth/device?user_code=${deviceCode.user_code}`, { jar })).status).toBe(200);
  expect((await call("/auth/device/approve", { jar, json: { userCode: deviceCode.user_code } })).status).toBe(200);
  expect(storedWith(deviceCode.device_code)).toEqual({ files: true, withSecret: 0 });
  const token = await call(metadata.token_endpoint, { form: { grant_type: "urn:ietf:params:oauth:grant-type:device_code", device_code: deviceCode.device_code, client_id: cli.client_id, resource } });
  expect(token.status).toBe(200);
  return ((await token.json()) as { access_token: string }).access_token;
};

export const memberWithAgent = async (origin: string, operator: string, email: string, org: string) => {
  const { call, jar } = await signUpWithPasskey(origin, operator, email);
  const created = await call("/auth/organization/create", { jar, json: { name: org, slug: org } });
  expect(created.status).toBe(200);
  const { id } = (await created.json()) as { id: string };
  return { call, jar, orgId: id, token: await deviceToken(origin, call, jar) };
};

export const invitedAs = async (origin: string, operator: string, owner: { readonly call: Call; readonly jar: Jar; readonly orgId: string }, email: string, role: "admin" | "developer" | "billing") => {
  const invited = await owner.call("/auth/organization/invite-member", { jar: owner.jar, json: { email, role, organizationId: owner.orgId } });
  expect(invited.status).toBe(200);
  const { id } = (await invited.json()) as { id: string };
  const { call, jar } = await signUpWithPasskey(origin, operator, email);
  expect((await call("/auth/organization/accept-invitation", { jar, json: { invitationId: id } })).status).toBe(200);
  return { call, jar, token: await deviceToken(origin, call, jar) };
};

const gitEnv = (home: string) => ({ PATH: process.env.PATH, HOME: home, GIT_CONFIG_GLOBAL: path.join(home, ".gitconfig"), GIT_CONFIG_NOSYSTEM: "1", GIT_TERMINAL_PROMPT: "0", GIT_AUTHOR_NAME: "Ada", GIT_AUTHOR_EMAIL: "ada@example.com", GIT_COMMITTER_NAME: "Ada", GIT_COMMITTER_EMAIL: "ada@example.com" });

const run = (command: string, args: ReadonlyArray<string>, cwd: string, home: string) =>
  new Promise<{ status: number; stdout: string; stderr: string }>((resolve) => {
    const child = spawn(command, args, { cwd, env: gitEnv(home) });
    let stdout = "";
    let stderr = "";
    child.stdout.on("data", (chunk: Buffer) => { stdout += chunk; });
    child.stderr.on("data", (chunk: Buffer) => { stderr += chunk; });
    child.on("close", (status) => resolve({ status: status ?? -1, stdout, stderr }));
  });

type WorkTree = {
  readonly dir: string;
  readonly git: (...args: string[]) => ReturnType<typeof run>;
  readonly pack: (revs: ReadonlyArray<string>) => Buffer;
};

export const workTree = async <A>(use: (tree: WorkTree) => Promise<A>) => {
  const home = mkdtempSync(path.join(tmpdir(), "vc-push-home-"));
  const dir = mkdtempSync(path.join(tmpdir(), "vc-push-work-"));
  try {
    writeFileSync(path.join(home, ".gitconfig"), "[credential]\n\thelper =\n");
    const git = (...args: string[]) => run("git", args, dir, home);
    await git("init", "--quiet", "--initial-branch=main");
    const pack = (revs: ReadonlyArray<string>) => spawnSync("git", ["pack-objects", "--stdout", "--revs", "-q"], { cwd: dir, env: gitEnv(home), input: `${revs.join("\n")}\n`, maxBuffer: 64 * 1024 * 1024 }).stdout;
    return await use({ dir, git, pack });
  } finally {
    rmSync(home, { recursive: true, force: true });
    rmSync(dir, { recursive: true, force: true });
  }
};

export const withPassword = (remote: string, token: string) => {
  const url = new URL(remote);
  url.username = "x";
  url.password = token;
  return url.href;
};

export const postInTwoParts = (url: string, headers: Record<string, string>, body: Buffer, splitAt: number, between: Promise<unknown>) =>
  new Promise<number>((resolve, reject) => {
    const sending = request(url, { method: "POST", headers }, (response) => {
      response.resume();
      resolve(response.statusCode ?? 0);
    });
    sending.on("error", reject);
    sending.write(body.subarray(0, splitAt));
    between.then(() => sending.end(body.subarray(splitAt)), reject);
  });

export const pktLine = (text: string) => Buffer.from(`${(Buffer.byteLength(text) + 4).toString(16).padStart(4, "0")}${text}`);

export const eventually = (check: () => Promise<void>) => Effect.runPromise(Effect.retry(Effect.tryPromise(check), { schedule: Schedule.spaced("100 millis"), times: 100 }));
