import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import { mkdirSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Effect, Stream } from "effect";
import { ids } from "@vc/kit";
import type { ContainerId, LeaseId, OrgId, ProjectId } from "@vc/kit";
import { createBoxCache } from "@vc/cache";
import { createBoxRunner } from "@vc/containers";
import { authorizeRunRequest, mintRunToken, type ExpectedRunScope, type RunTokenClaims } from "./auth.ts";
import { createEgressGuard, type EgressAuditEntry, type EgressGuard, type EgressPolicy } from "./egress.ts";
import { runStreamingExec } from "./exec.ts";
import { createHarnessManager, type HarnessManager, type HarnessSessionRecord } from "./harness.ts";
import { programs } from "./programs.vibe";

export const MAX_REQUEST_BODY_BYTES = 1_048_576;

export interface HeartbeatPayload {
  readonly org: OrgId;
  readonly project: ProjectId;
  readonly container: ContainerId;
  readonly seq: number;
  readonly at: string;
  readonly controlDelivered?: boolean;
  readonly controlStatus?: number;
}

export interface BoxDaemonConfig {
  readonly org: OrgId;
  readonly project: ProjectId;
  readonly container: ContainerId;
  readonly lease?: LeaseId;
  readonly runTokenSecret: string;
  readonly workspaceDir: string;
  readonly volumesRoot?: string;
  readonly egressPolicy?: EgressPolicy;
  readonly controlUrl?: string;
  readonly controlHeartbeatPath?: string;
  readonly cacheUrl?: string;
  readonly cacheToken?: string;
  readonly cacheTrustedPublicKey?: string;
  readonly boatUrl?: string;
  readonly sandboxId?: string;
  readonly boatApiKey?: string;
  readonly maxBodyBytes?: number;
  readonly host?: string;
  readonly port?: number;
  readonly clock?: () => number;
  readonly onHeartbeat?: (payload: HeartbeatPayload) => void | Promise<void>;
}

export interface BoxDaemonHandle {
  readonly url: string;
  readonly port: number;
  readonly emitHeartbeat: () => Promise<HeartbeatPayload>;
  /** @throws {never} */
  readonly egressLogs: () => ReadonlyArray<EgressAuditEntry>;
  /** @throws {never} */
  readonly harnessSessions: () => ReadonlyArray<HarnessSessionRecord>;
  readonly close: () => Promise<void>;
}

interface DaemonRuntime {
  readonly config: BoxDaemonConfig;
  readonly now: () => number;
  readonly startedAt: number;
  readonly maxBodyBytes: number;
  readonly egressGuard: EgressGuard;
  readonly harness: HarnessManager;
  readonly expectedScope: ExpectedRunScope;
  readonly emitHeartbeat: () => Promise<HeartbeatPayload>;
  readonly requestShutdown: () => void;
  readonly shutdown: AbortSignal;
  readonly getHeartbeatCount: () => number;
}

type BodyReadOutcome =
  | { readonly ok: true; readonly text: string }
  | { readonly ok: false; readonly tooLarge: true };

function readBodyText(req: IncomingMessage, maxBytes: number): Promise<BodyReadOutcome> {
  return new Promise((resolve, reject) => {
    const chunks: Array<Buffer> = [];
    let seen = 0;
    let settled = false;
    req.on("data", (chunk: Buffer) => {
      if (settled) return;
      seen += chunk.byteLength;
      if (seen > maxBytes) {
        settled = true;
        req.resume();
        resolve({ ok: false, tooLarge: true });
        return;
      }
      chunks.push(chunk);
    });
    req.on("end", () => {
      if (settled) return;
      settled = true;
      resolve({ ok: true, text: Buffer.concat(chunks).toString("utf8") });
    });
    req.on("error", (err) => {
      if (settled) return;
      settled = true;
      reject(err);
    });
  });
}

function parseJsonBody(text: string): Record<string, unknown> | undefined {
  if (text.trim() === "") return {};
  try {
    const parsed: unknown = JSON.parse(text);
    return typeof parsed === "object" && parsed !== null && !Array.isArray(parsed)
      ? (parsed as Record<string, unknown>)
      : undefined;
  } catch {
    return undefined;
  }
}

function safeDecodeSegment(raw: string): string | undefined {
  try {
    return decodeURIComponent(raw);
  } catch {
    return undefined;
  }
}

function writeJson(res: ServerResponse, status: number, body: unknown): void {
  const payload = JSON.stringify(body);
  res.writeHead(status, {
    "content-type": "application/json",
    "content-length": String(Buffer.byteLength(payload)),
  });
  res.end(payload);
}

function strField(obj: Record<string, unknown>, key: string, fallback = ""): string {
  const value = obj[key];
  return typeof value === "string" ? value : fallback;
}

function numField(obj: Record<string, unknown>, key: string): number | undefined {
  const value = obj[key];
  return typeof value === "number" && Number.isFinite(value) ? value : undefined;
}

function stringArray(value: unknown): ReadonlyArray<string> | undefined {
  if (!Array.isArray(value)) return undefined;
  return value.every((item): item is string => typeof item === "string") ? value : undefined;
}

function stringRecord(value: unknown): Readonly<Record<string, string>> | undefined {
  if (typeof value !== "object" || value === null || Array.isArray(value)) return undefined;
  const out: Record<string, string> = {};
  for (const [k, v] of Object.entries(value)) {
    if (typeof v === "string") out[k] = v;
  }
  return out;
}

async function handleCacheEndpoint(
  rt: DaemonRuntime,
  mode: "restore" | "save",
  body: Record<string, unknown>,
  claims: RunTokenClaims,
  res: ServerResponse,
): Promise<void> {
  const requestedBaseUrl = strField(body, "baseUrl");
  if (requestedBaseUrl !== "") {
    writeJson(res, 403, { ok: false, error: "cache_base_url_override_forbidden" });
    return;
  }

  const requestedNamespace = strField(body, "namespace");
  if (requestedNamespace !== "") {
    const allowedNamespaces = mode === "save" ? [claims.org] : [claims.org, "public"];
    if (!allowedNamespaces.includes(requestedNamespace)) {
      writeJson(res, 403, { ok: false, error: "cache_namespace_forbidden" });
      return;
    }
  }

  const baseUrl = rt.config.cacheUrl ?? "";
  const namespace = requestedNamespace !== "" ? requestedNamespace : claims.org;
  const kind = strField(body, "kind", "BuildOutput");
  const hash = strField(body, "hash");
  if (baseUrl === "" || hash === "") {
    await Effect.runPromise(mode === "restore" ? programs.cache.restore : programs.cache.save);
    writeJson(res, 200, { ok: true, mode, delegated: "programs.cache", hit: false });
    return;
  }
  const payloadBase64 = strField(body, "payloadBase64");
  const payloadBytes = payloadBase64 !== "" ? new Uint8Array(Buffer.from(payloadBase64, "base64")) : new Uint8Array();
  let restoredBytes: Uint8Array | undefined;
  const client = createBoxCache({
    baseUrl,
    token: rt.config.cacheToken || undefined,
    trustedPublicKey: rt.config.cacheTrustedPublicKey,
    projectId: claims.project,
    trustedRun: claims.trusted,
    namespace,
    kind,
    hash,
    expectedSha256: strField(body, "expectedSha256") || undefined,
    requireTrusted: body.requireTrusted === true,
    payload: payloadBytes,
    onRestored: (bytes) => {
      restoredBytes = bytes;
    },
  });
  const outcome = await Effect.runPromise(
    (mode === "restore" ? client.restore : client.save).pipe(
      Effect.map((result) => ({ ok: true as const, result })),
      Effect.catch((error) => Effect.succeed({ ok: false as const, error: error.message })),
    ),
  );
  if (!outcome.ok) {
    writeJson(res, 502, { ok: false, error: outcome.error });
    return;
  }
  writeJson(res, 200, {
    ok: true,
    mode,
    ...outcome.result,
    ...(restoredBytes === undefined ? {} : { payloadBase64: Buffer.from(restoredBytes).toString("base64") }),
  });
}

async function handleAuthorizedRoute(
  rt: DaemonRuntime,
  method: string,
  pathname: string,
  body: Record<string, unknown>,
  claims: RunTokenClaims,
  res: ServerResponse,
): Promise<void> {
  if (method === "POST" && pathname === "/exec") {
    const cmd = stringArray(body.cmd);
    if (cmd === undefined || cmd.length === 0) {
      writeJson(res, 400, { ok: false, error: "cmd array of strings is required" });
      return;
    }
    if (res.destroyed) return;
    const client = new AbortController();
    const disconnect = () => client.abort();
    res.once("close", disconnect);
    res.writeHead(200, { "content-type": "application/x-ndjson" });
    try {
      await runStreamingExec(
        {
          cmd,
          cwd: strField(body, "cwd") || undefined,
          env: stringRecord(body.env),
          stdin: strField(body, "stdin") || undefined,
          egressTargets: stringArray(body.egressTargets),
          timeoutMs: numField(body, "timeoutMs"),
          maxOutputBytes: numField(body, "maxOutputBytes"),
        },
        rt.config.workspaceDir,
        rt.egressGuard,
        rt.now,
        (frame) => {
          if (!res.destroyed) res.write(`${JSON.stringify(frame)}\n`);
        },
        AbortSignal.any([rt.shutdown, client.signal]),
      );
    } finally {
      res.off("close", disconnect);
      if (!res.destroyed) res.end();
    }
    return;
  }

  if (method === "POST" && pathname === "/checks/run") {
    const version = typeof body.version === "number" ? body.version : 1;
    const status = await Effect.runPromise(programs.checks.run(version));
    writeJson(res, 200, { ok: status === "passed", version, status, trusted: claims.trusted });
    return;
  }

  if (method === "POST" && pathname === "/preview/build") {
    const version = typeof body.version === "number" ? body.version : 1;
    const built = await Effect.runPromise(programs.hosting.buildPreview(version));
    writeJson(res, 200, { ok: true, version, bundle: built.bundle });
    return;
  }

  if (method === "POST" && pathname === "/cache/restore") {
    await handleCacheEndpoint(rt, "restore", body, claims, res);
    return;
  }

  if (method === "POST" && pathname === "/cache/save") {
    await handleCacheEndpoint(rt, "save", body, claims, res);
    return;
  }

  if (method === "POST" && pathname === "/egress/check") {
    const host = strField(body, "host", strField(body, "url"));
    const decision = rt.egressGuard.checkHost(host);
    writeJson(res, decision.allowed ? 200 : 403, { ok: decision.allowed, ...decision });
    return;
  }

  if (method === "GET" && pathname === "/egress/logs") {
    writeJson(res, 200, { ok: true, mode: rt.egressGuard.policy.mode, logs: rt.egressGuard.logs() });
    return;
  }

  if (method === "POST" && pathname === "/harness/launch") {
    const vendor = strField(body, "vendor");
    const personId = strField(body, "personId");
    const accountSlot = body.accountSlot === "second" ? "second" : "first";
    const launched = rt.harness.launch({
      vendor,
      personId,
      accountSlot,
      threadId: strField(body, "threadId") || undefined,
      prompt: strField(body, "prompt") || undefined,
      extraEnv: stringRecord(body.env),
    });
    if (!launched.ok) {
      writeJson(res, launched.status, { ok: false, error: launched.error });
      return;
    }
    writeJson(res, 201, { ok: true, session: launched.session });
    return;
  }

  if (method === "DELETE" && pathname.startsWith("/harness/volume/")) {
    const personId = safeDecodeSegment(pathname.slice("/harness/volume/".length));
    if (personId === undefined) {
      writeJson(res, 400, { ok: false, error: "invalid_person_id_encoding" });
      return;
    }
    const wiped = rt.harness.wipePersonVolume(personId);
    writeJson(res, wiped.ok ? 200 : 400, wiped);
    return;
  }

  if (method === "POST" && pathname === "/heartbeat") {
    const payload = await rt.emitHeartbeat();
    writeJson(res, 200, { ok: true, heartbeat: payload });
    return;
  }

  if (method === "POST" && pathname === "/shutdown") {
    writeJson(res, 200, { ok: true, shuttingDown: true });
    rt.requestShutdown();
    return;
  }

  writeJson(res, 404, { ok: false, error: `no route ${method} ${pathname}` });
}

async function handleDaemonRequest(rt: DaemonRuntime, req: IncomingMessage, res: ServerResponse): Promise<void> {
  const method = (req.method ?? "GET").toUpperCase();
  const pathname = (req.url ?? "/").split("?")[0] ?? "/";

  if (method === "GET" && pathname === "/health") {
    writeJson(res, 200, {
      ok: true,
      org: rt.config.org,
      project: rt.config.project,
      container: rt.config.container,
      uptimeMs: Math.max(0, rt.now() - rt.startedAt),
      egressMode: rt.egressGuard.policy.mode,
      heartbeats: rt.getHeartbeatCount(),
      activeHarnessSessions: rt.harness.listSessions().filter((s) => s.status === "running").length,
    });
    return;
  }

  const authHeader = typeof req.headers.authorization === "string" ? req.headers.authorization : undefined;
  const auth = await authorizeRunRequest(authHeader, rt.expectedScope, rt.config.runTokenSecret, rt.now());
  if (!auth.ok) {
    writeJson(res, auth.status, { ok: false, error: auth.error });
    return;
  }

  let rawText = "";
  if (method !== "GET" && method !== "HEAD") {
    const read = await readBodyText(req, rt.maxBodyBytes);
    if (!read.ok) {
      writeJson(res, 413, { ok: false, error: "payload_too_large" });
      return;
    }
    rawText = read.text;
  }
  const body = parseJsonBody(rawText);
  if (body === undefined) {
    writeJson(res, 400, { ok: false, error: "invalid JSON body" });
    return;
  }

  await handleAuthorizedRoute(rt, method, pathname, body, auth.claims, res);
}

export async function startBoxDaemon(config: BoxDaemonConfig): Promise<BoxDaemonHandle> {
  if (!config.runTokenSecret.trim()) throw new Error("Set VC_BOX_SIGNING_MATERIAL or VC_RUN_SIGNING_MATERIAL before starting Box");
  const now = config.clock ?? (() => Date.now());
  const startedAt = now();
  mkdirSync(config.workspaceDir, { recursive: true });
  const volumesRoot = config.volumesRoot ?? join(tmpdir(), `vc-box-volumes-${config.container}`);
  mkdirSync(volumesRoot, { recursive: true });

  const egressGuard = createEgressGuard(config.egressPolicy ?? { mode: "open" }, now);
  const harness = createHarnessManager(volumesRoot, config.org, now);
  const expectedScope: ExpectedRunScope = { org: config.org, project: config.project, container: config.container };
  const daemonLease = config.lease ?? ids.make("LeaseId");
  const maxBodyBytes = config.maxBodyBytes ?? MAX_REQUEST_BODY_BYTES;
  let heartbeatSeq = 0;
  const shutdown = new AbortController();
  let closed: Promise<void> | undefined;

  async function emitHeartbeat(): Promise<HeartbeatPayload> {
    if (config.boatUrl !== undefined && config.sandboxId !== undefined) {
      const runner = createBoxRunner({
        boatUrl: config.boatUrl,
        sandboxId: config.sandboxId,
        apiKey: config.boatApiKey,
      });
      await Effect.runPromise(runner.heartbeatOnce);
    } else {
      await Effect.runPromise(programs.containers.heartbeat.pipe(Stream.take(1), Stream.runDrain));
    }
    heartbeatSeq += 1;
    let controlDelivered: boolean | undefined;
    let controlStatus: number | undefined;
    if (config.controlUrl !== undefined && config.controlUrl !== "") {
      const path = config.controlHeartbeatPath ?? "/api/v1/tools/containers_readContainer";
      const target = `${config.controlUrl.replace(/\/+$/, "")}${path.startsWith("/") ? path : `/${path}`}`;
      const runToken = await mintRunToken(
        {
          org: config.org,
          project: config.project,
          container: config.container,
          lease: daemonLease,
          trusted: true,
          exp: now() + 60_000,
        },
        config.runTokenSecret,
      );
      try {
        const res = await globalThis.fetch(target, {
          method: "POST",
          headers: {
            "content-type": "application/json",
            authorization: `Bearer ${runToken}`,
          },
          body: JSON.stringify({
            org: config.org,
            project: config.project,
            container: config.container,
          }),
        });
        controlDelivered = res.ok;
        controlStatus = res.status;
      } catch {
        controlDelivered = false;
      }
    }
    const payload: HeartbeatPayload = {
      org: config.org,
      project: config.project,
      container: config.container,
      seq: heartbeatSeq,
      at: new Date(now()).toISOString(),
      ...(controlDelivered === undefined ? {} : { controlDelivered }),
      ...(controlStatus === undefined ? {} : { controlStatus }),
    };
    if (config.onHeartbeat !== undefined) {
      await config.onHeartbeat(payload);
    }
    return payload;
  }

  const runtime: DaemonRuntime = {
    config,
    now,
    startedAt,
    maxBodyBytes,
    egressGuard,
    harness,
    expectedScope,
    emitHeartbeat,
    requestShutdown: () => { void close(); },
    shutdown: shutdown.signal,
    getHeartbeatCount: () => heartbeatSeq,
  };

  const httpServer = createServer((req, res) => {
    void handleDaemonRequest(runtime, req, res).catch((err: unknown) => {
      if (!res.headersSent) {
        writeJson(res, 500, { ok: false, error: err instanceof Error ? err.message : String(err) });
      }
    });
  });

  const listenHost = config.host ?? "127.0.0.1";
  const listenPort = config.port ?? 0;

  await new Promise<void>((resolveListen, rejectListen) => {
    httpServer.once("error", rejectListen);
    httpServer.listen(listenPort, listenHost, () => {
      httpServer.off("error", rejectListen);
      resolveListen();
    });
  });

  const address = httpServer.address();
  const actualPort = typeof address === "object" && address !== null ? address.port : listenPort;
  const url = `http://${listenHost}:${actualPort}`;

  const close = (): Promise<void> => {
    shutdown.abort();
    return closed ??= new Promise<void>((resolveClose) => {
      httpServer.close(() => resolveClose());
    });
  };

  return {
    url,
    port: actualPort,
    emitHeartbeat,
    egressLogs: () => egressGuard.logs(),
    harnessSessions: () => harness.listSessions(),
    close,
  };
}
