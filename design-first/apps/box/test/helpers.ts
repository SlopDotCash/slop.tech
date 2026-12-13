import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { mkdtempSync, readdirSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Effect } from "effect";
import { generateEd25519KeyPair, handleFetch, mintCacheToken } from "@vc/cache-gateway";
import { mintRunToken, type RunTokenClaims } from "@vc/containers";
import {
  startBoxDaemon,
  type BoxDaemonConfig,
  type BoxDaemonHandle,
  type ExecNdjsonFrame,
  type HeartbeatPayload,
} from "../src/index.ts";

const runFile = promisify(execFile);

export interface HttpJsonResponse {
  readonly status: number;
  readonly body: Record<string, unknown>;
}

export interface HttpNdjsonResponse {
  readonly status: number;
  readonly frames: ReadonlyArray<ExecNdjsonFrame>;
}

export interface LoopbackControlSink {
  readonly url: string;
  readonly received: ReadonlyArray<{
    readonly path: string;
    readonly authorization: string;
    readonly body: Record<string, unknown>;
  }>;
  readonly close: () => Effect.Effect<void>;
}

type CacheFault = "body" | "unsigned" | "signature" | "replay";

export interface LoopbackCacheGateway {
  readonly url: string;
  readonly token: string;
  readonly projectToken: (projectId: string, trusted?: boolean) => Promise<string>;
  readonly platformToken: string;
  readonly publicKey: string;
  /** @throws {never} */
  readonly corruptNextGet: (fault: CacheFault) => void;
  readonly close: () => Effect.Effect<void>;
}

function readAllBytes(req: IncomingMessage): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const chunks: Array<Buffer> = [];
    req.on("data", (chunk: Buffer) => chunks.push(chunk));
    req.on("end", () => resolve(Buffer.concat(chunks)));
    req.on("error", reject);
  });
}

function listenLoopback(handler: (req: IncomingMessage, res: ServerResponse) => void): Promise<{ readonly url: string; readonly close: () => Promise<void> }> {
  return new Promise((resolve, reject) => {
    const server = createServer(handler);
    server.once("error", reject);
    server.listen(0, "127.0.0.1", () => {
      server.off("error", reject);
      const addr = server.address();
      const port = typeof addr === "object" && addr !== null ? addr.port : 0;
      resolve({
        url: `http://127.0.0.1:${port}`,
        close: () =>
          new Promise<void>((done) => {
            if (!server.listening) {
              done();
              return;
            }
            server.close(() => done());
          }),
      });
    });
  });
}

/** @throws {never} */
export function makeTempDir(prefix: string): string {
  return mkdtempSync(join(tmpdir(), prefix));
}

/** @throws {never} */
export function cleanupDir(dir: string): void {
  rmSync(dir, { recursive: true, force: true });
}

/** @throws {never} */
export function nodeBinary(): string {
  return process.execPath;
}

/** @throws {never} */
export function utf8ToBase64(text: string): string {
  return Buffer.from(text, "utf8").toString("base64");
}

/** @throws {never} */
export function makeSymlink(target: string, linkPath: string): void {
  symlinkSync(target, linkPath);
}

export function startDaemonEffect(config: BoxDaemonConfig): Effect.Effect<BoxDaemonHandle, Error> {
  return Effect.tryPromise({
    try: () => startBoxDaemon(config),
    catch: (err) => (err instanceof Error ? err : new Error(String(err))),
  });
}

export function closeDaemonEffect(handle: BoxDaemonHandle): Effect.Effect<void> {
  return Effect.promise(() => handle.close());
}

export function emitHeartbeatEffect(handle: BoxDaemonHandle): Effect.Effect<HeartbeatPayload, Error> {
  return Effect.tryPromise({
    try: () => handle.emitHeartbeat(),
    catch: (err) => (err instanceof Error ? err : new Error(String(err))),
  });
}

export function mintTokenEffect(claims: RunTokenClaims, secret: string): Effect.Effect<string, Error> {
  return Effect.tryPromise({
    try: () => mintRunToken(claims, secret),
    catch: (err) => (err instanceof Error ? err : new Error(String(err))),
  });
}

export function startControlSinkEffect(): Effect.Effect<LoopbackControlSink, Error> {
  return Effect.tryPromise({
    try: async () => {
      const received: Array<{
        readonly path: string;
        readonly authorization: string;
        readonly body: Record<string, unknown>;
      }> = [];
      const srv = await listenLoopback((req, res) => {
        void readAllBytes(req).then((buf) => {
          if (req.method === "POST" && req.url?.startsWith("/api/v1/tools/") === true) {
            const parsed = JSON.parse(buf.toString("utf8")) as Record<string, unknown>;
            const authorization = typeof req.headers.authorization === "string" ? req.headers.authorization : "";
            received.push({ path: req.url, authorization, body: parsed });
            res.writeHead(200, { "content-type": "application/json" });
            res.end(JSON.stringify({ ok: true }));
            return;
          }
          res.writeHead(404);
          res.end();
        });
      });
      return {
        url: srv.url,
        received,
        close: () => Effect.promise(() => srv.close()),
      };
    },
    catch: (err) => (err instanceof Error ? err : new Error(String(err))),
  });
}

export function startCacheGatewayEffect(orgId: string, projectId: string): Effect.Effect<LoopbackCacheGateway, Error> {
  return Effect.tryPromise({
    try: async () => {
      const { privateKeyJwk, publicKeyJwk } = await generateEd25519KeyPair();
      const env = { AUTH_SECRET: crypto.randomUUID(), TRUSTED_SIGNING_KEY: privateKeyJwk, TRUSTED_VERIFY_KEY: publicKeyJwk };
      const projectToken = (id: string, trusted = true) => mintCacheToken(env.AUTH_SECRET, { kind: "run", orgId, projectId: id, trusted });
      const token = await projectToken(projectId);
      const platformToken = await mintCacheToken(env.AUTH_SECRET, { kind: "platform" });
      let fault: CacheFault | undefined;
      let lastRead: Headers | undefined;
      const srv = await listenLoopback((req, res) => {
        void readAllBytes(req).then(async (bytes) => {
          const headers = new Headers();
          for (const [name, value] of Object.entries(req.headers)) {
            if (typeof value === "string") headers.set(name, value);
          }
          const response = await handleFetch(new Request(`http://localhost${req.url}`, {
            method: req.method,
            headers,
            body: req.method === "PUT" ? new Uint8Array(bytes) : undefined,
          }), env);
          let body = Buffer.from(await response.arrayBuffer());
          const out = new Headers(response.headers);
          if (req.method === "GET" && response.ok) {
            if (fault === "body") body = Buffer.from("corrupted-bytes");
            if (fault === "unsigned") out.delete("x-cache-manifest-signature");
            if (fault === "signature") out.set("x-cache-manifest-signature", Buffer.alloc(64).toString("base64url"));
            if (fault === "replay" && lastRead) {
              for (const name of ["x-cache-manifest", "x-cache-manifest-signature"]) out.set(name, lastRead.get(name) ?? "");
            }
            lastRead = response.headers;
            fault = undefined;
          }
          out.set("content-length", String(body.byteLength));
          res.writeHead(response.status, Object.fromEntries(out));
          res.end(body);
        }).catch(() => {
          res.writeHead(500);
          res.end();
        });
      });
      return {
        url: srv.url,
        token,
        projectToken,
        platformToken,
        publicKey: publicKeyJwk,
        corruptNextGet: (value: CacheFault) => {
          fault = value;
        },
        close: () => Effect.promise(() => srv.close()),
      };
    },
    catch: (err) => (err instanceof Error ? err : new Error(String(err))),
  });
}

export function httpJson(
  url: string,
  options: { readonly method?: string; readonly token?: string; readonly body?: unknown } = {},
): Effect.Effect<HttpJsonResponse, Error> {
  return Effect.tryPromise({
    try: async () => {
      const headers: Record<string, string> = {};
      if (options.token !== undefined) headers.authorization = `Bearer ${options.token}`;
      if (options.body !== undefined) headers["content-type"] = "application/json";
      const response = await globalThis.fetch(url, {
        method: options.method ?? "GET",
        headers,
        body: options.body === undefined ? undefined : JSON.stringify(options.body),
      });
      const text = await response.text();
      const parsed = text.trim() === "" ? {} : (JSON.parse(text) as Record<string, unknown>);
      return { status: response.status, body: parsed };
    },
    catch: (err) => (err instanceof Error ? err : new Error(String(err))),
  });
}

export function httpNdjson(
  url: string,
  options: { readonly token: string; readonly body: unknown },
): Effect.Effect<HttpNdjsonResponse, Error> {
  return Effect.tryPromise({
    try: async () => {
      const response = await globalThis.fetch(url, {
        method: "POST",
        headers: {
          authorization: `Bearer ${options.token}`,
          "content-type": "application/json",
        },
        body: JSON.stringify(options.body),
      });
      const text = await response.text();
      const frames = text
        .split("\n")
        .map((line) => line.trim())
        .filter((line) => line !== "")
        .map((line) => JSON.parse(line) as ExecNdjsonFrame);
      return { status: response.status, frames };
    },
    catch: (err) => (err instanceof Error ? err : new Error(String(err))),
  });
}

export interface ClonedBranch {
  readonly files: ReadonlyArray<string>;
  readonly subjects: ReadonlyArray<string>;
  readonly merges: ReadonlyArray<string>;
}

export function cloneBranch(remote: string, token: string, branch: string): Effect.Effect<ClonedBranch, Error> {
  return Effect.tryPromise({
    try: async () => {
      const dir = mkdtempSync(join(tmpdir(), "vc-box-clone-"));
      try {
        await runFile("git", ["-c", `http.extraHeader=Authorization: Bearer ${token}`, "clone", "-q", "--branch", branch, remote, dir]);
        const { stdout } = await runFile("git", ["log", "--format=%s"], { cwd: dir });
        const merged = await runFile("git", ["log", "--merges", "--format=%s"], { cwd: dir });
        return { files: readdirSync(dir).filter((name) => name !== ".git").sort(), subjects: stdout.trim().split("\n"), merges: merged.stdout.trim().split("\n").filter((line) => line !== "") };
      } finally {
        rmSync(dir, { recursive: true, force: true });
      }
    },
    catch: (err) => (err instanceof Error ? err : new Error(String(err))),
  });
}

export function pushMain(remote: string, token: string, files: Readonly<Record<string, string>>, subject: string): Effect.Effect<void, Error> {
  return Effect.tryPromise({
    try: async () => {
      const dir = mkdtempSync(join(tmpdir(), "vc-box-main-"));
      const git = (args: ReadonlyArray<string>) => runFile("git", ["-c", "user.name=someone", "-c", "user.email=someone@example.com", ...args], { cwd: dir });
      try {
        await git(["init", "-q", "-b", "main"]);
        for (const [path, content] of Object.entries(files)) writeFileSync(join(dir, path), content);
        await git(["add", "-A"]);
        await git(["commit", "-q", "-m", subject]);
        await git(["-c", `http.extraHeader=Authorization: Bearer ${token}`, "push", "-q", remote, "HEAD:refs/heads/main"]);
      } finally {
        rmSync(dir, { recursive: true, force: true });
      }
    },
    catch: (err) => (err instanceof Error ? err : new Error(String(err))),
  });
}

/** @throws {never} */
export function notServingYet(): Promise<Response> {
  return Promise.resolve(new Response("starting", { status: 503 }))
}
