import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import { once } from "node:events";
import { createServer as createSocketServer, Socket } from "node:net";
import { existsSync, mkdtempSync, rmSync, symlinkSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Effect } from "effect";
import { generateEd25519KeyPair, handleFetch, mintCacheToken } from "@vc/cache-gateway";
import {
  mintRunToken,
  startBoxDaemon,
  type BoxDaemonConfig,
  type BoxDaemonHandle,
  type ExecNdjsonFrame,
  type HeartbeatPayload,
  type RunTokenClaims,
} from "../src/index.ts";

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
export function pathExists(p: string): boolean {
  return existsSync(p);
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
          if (req.method === "POST" && req.url === "/api/v1/tools/containers_readContainer") {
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

function parseFrames(text: string): ReadonlyArray<ExecNdjsonFrame> {
  return text.split("\n").filter((line) => line.trim() !== "").map((line) => JSON.parse(line) as ExecNdjsonFrame);
}

export function runCommandTree(
  daemon: BoxDaemonHandle,
  token: string,
  action: "finish" | "disconnect" | "shutdown" | "detached",
): Effect.Effect<ReadonlyArray<ExecNdjsonFrame>, Error> {
  return Effect.tryPromise({
    try: async () => {
      const listener = createSocketServer();
      const signal = AbortSignal.timeout(10_000);
      let peer: Socket | undefined;
      try {
        listener.listen(0, "127.0.0.1");
        await once(listener, "listening", { signal });
        const address = listener.address();
        if (!address || typeof address === "string") throw new Error("Missing child connection port");
        const detached = action === "detached";
        const connect = `require('node:net').connect(${address.port}, "127.0.0.1")`;
        const descendant = detached
          ? `process.once("disconnect", () => ${connect}.resume()); AbortSignal.timeout(3000).onabort = () => process.exit(0); process.send("ready")`
          : `${connect}.once("data", () => process.send("done"))`;
        const command = `require("node:child_process").spawn(process.execPath, ["-e", ${JSON.stringify(descendant)}],
          {detached: ${detached}, stdio: ["ignore", "inherit", "inherit", "ipc"]}).once("message", () => process.exit(0))`;
        const [response, connection] = await Promise.all([
          globalThis.fetch(`${daemon.url}/exec`, {
            method: "POST",
            headers: { authorization: `Bearer ${token}`, "content-type": "application/json" },
            body: JSON.stringify({ cmd: [nodeBinary(), "-e", command], timeoutMs: detached ? 1000 : undefined }),
            signal,
          }),
          once(listener, "connection", { signal }),
        ]);
        const socket: unknown = connection[0];
        if (!(socket instanceof Socket)) throw new Error("Missing child connection");
        peer = socket;
        const stopped = once(peer, "close", { signal });
        peer.resume();
        if (detached) {
          const text = await response.text();
          peer.end();
          await stopped;
          return parseFrames(text);
        }
        if (action === "disconnect") {
          await response.body?.cancel();
          await stopped;
          return [];
        }
        if (action === "finish") peer.write("finish");
        const [text] = await Promise.all([response.text(), stopped, action === "shutdown" && daemon.close()]);
        return parseFrames(text);
      } finally {
        peer?.destroy();
        listener.close();
      }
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
      const frames = parseFrames(text);
      return { status: response.status, frames };
    },
    catch: (err) => (err instanceof Error ? err : new Error(String(err))),
  });
}
