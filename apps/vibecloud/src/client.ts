import crypto from "node:crypto";
import { Effect } from "effect";

export type FetchLike = typeof fetch;

export function defaultSleep(ms: number): Promise<void> {
  return Effect.runPromise(Effect.sleep(`${ms} millis`));
}

export async function loadKit() {
  await import("vibelang/register");
  return import("@vc/kit");
}

export async function loadIds() {
  return (await loadKit()).ids;
}

export interface DeviceCodeResponse {
  readonly clientId: string;
  readonly tokenEndpoint: string;
  readonly deviceCode: string;
  readonly userCode: string;
  readonly verificationUri: string;
  readonly verificationUriComplete?: string;
  readonly expiresIn: number;
  readonly interval: number;
}

export interface DeviceTokenResponse {
  readonly accessToken: string;
  readonly refreshToken?: string;
  readonly tokenType: string;
  readonly expiresIn?: number;
  readonly scope?: string;
}

export type ToolCallOutcome<T = Record<string, unknown>> =
  | { readonly ok: true; readonly status: number; readonly value: T }
  | { readonly ok: false; readonly status: number; readonly error: string; readonly why?: unknown };

export interface StreamCallbacks {
  readonly onStdout?: (chunk: string) => void;
  readonly onStderr?: (chunk: string) => void;
  readonly onUrl?: (url: string) => void;
}

export interface StreamedRunResult {
  readonly ok: boolean;
  readonly exitCode: number;
  readonly stdout: string;
  readonly stderr: string;
  readonly urls: readonly string[];
  readonly error?: string;
}

export function asRecord(value: unknown): Record<string, unknown> | undefined {
  return typeof value === "object" && value !== null && !Array.isArray(value) ? (value as Record<string, unknown>) : undefined;
}

export function asString(value: unknown): string | undefined {
  return typeof value === "string" && value !== "" ? value : undefined;
}

function asNumber(value: unknown): number | undefined {
  return typeof value === "number" && Number.isFinite(value) ? value : undefined;
}

function positiveNumber(value: unknown): number | undefined {
  const parsed = asNumber(value);
  return parsed !== undefined && parsed > 0 ? parsed : undefined;
}

function parseJson(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    return undefined;
  }
}

const deviceGrant = "urn:ietf:params:oauth:grant-type:device_code";

function controlEndpoint(controlUrl: string, candidate: unknown): string {
  const url = typeof candidate === "string" ? URL.parse(candidate) : null;
  if (!url || url.origin !== new URL(controlUrl).origin || url.username || url.password || url.hash) {
    throw new Error("Control advertised an invalid or unrelated OAuth endpoint.");
  }
  return url.href;
}

async function registerDevice(endpoint: string, computerName: string, fetcher: FetchLike): Promise<string> {
  const response = await fetcher(endpoint, {
    method: "POST",
    redirect: "error",
    headers: { "content-type": "application/json", accept: "application/json" },
    body: JSON.stringify({
      client_name: `Slop CLI on ${computerName}`,
      redirect_uris: ["http://127.0.0.1:33418/callback"],
      token_endpoint_auth_method: "none",
      grant_types: [deviceGrant],
      response_types: [],
    }),
  });
  const registration = asRecord(parseJson(await response.text()));
  const clientId = asString(registration?.client_id);
  if (!response.ok || !clientId?.trim()) throw new Error(`Device registration failed (HTTP ${response.status}).`);
  return clientId;
}

export async function requestDeviceCode(
  controlUrl: string,
  options: {
    readonly clientId?: string;
    readonly scope?: string;
    readonly computerName?: string;
    readonly fetchImpl?: FetchLike;
  } = {},
): Promise<DeviceCodeResponse> {
  const fetcher = options.fetchImpl ?? fetch;
  const discovery = await fetcher(`${controlUrl}/.well-known/oauth-authorization-server/auth`, {
    redirect: "error", headers: { accept: "application/json" },
  });
  const metadata = asRecord(parseJson(await discovery.text()));
  if (!discovery.ok || metadata?.issuer !== `${controlUrl}/auth`) {
    throw new Error("Control did not return its OAuth issuer.");
  }
  const deviceEndpoint = controlEndpoint(controlUrl, metadata.device_authorization_endpoint);
  const tokenEndpoint = controlEndpoint(controlUrl, metadata.token_endpoint);
  const clientId = options.clientId ?? await registerDevice(
    controlEndpoint(controlUrl, metadata.registration_endpoint), options.computerName ?? "local", fetcher,
  );
  const params = new URLSearchParams({
    client_id: clientId,
    resource: `${controlUrl}/mcp`,
    scope: options.scope ?? "openid profile email offline_access mcp",
  });
  const response = await fetcher(deviceEndpoint, {
    method: "POST",
    redirect: "error",
    headers: { "content-type": "application/x-www-form-urlencoded", accept: "application/json" },
    body: params.toString(),
  });
  const raw = parseJson(await response.text());
  const rec = asRecord(raw);
  if (!response.ok || rec === undefined) {
    const detail = asString(rec?.error_description) ?? asString(rec?.error) ?? `HTTP ${response.status}`;
    throw new Error(`Device authorization request failed: ${detail}`);
  }
  const deviceCode = asString(rec.device_code);
  const userCode = asString(rec.user_code);
  const verificationUri = controlEndpoint(controlUrl, rec.verification_uri);
  const verificationUriComplete = rec.verification_uri_complete === undefined
    ? undefined : controlEndpoint(controlUrl, rec.verification_uri_complete);
  if (!deviceCode?.trim() || !userCode?.trim() || (verificationUriComplete && new URL(verificationUriComplete).searchParams.get("user_code") !== userCode)) {
    throw new Error("Control returned an incomplete device code response.");
  }
  return {
    clientId,
    tokenEndpoint,
    deviceCode,
    userCode,
    verificationUri,
    verificationUriComplete,
    expiresIn: positiveNumber(rec.expires_in) ?? 900,
    interval: positiveNumber(rec.interval) ?? 5,
  };
}

export async function pollDeviceToken(
  controlUrl: string,
  options: {
    readonly deviceCode: string;
    readonly clientId: string;
    readonly tokenEndpoint: string;
    readonly expiresIn: number;
    readonly intervalMs?: number;
    readonly maxAttempts?: number;
    readonly fetchImpl?: FetchLike;
    readonly sleepImpl?: (ms: number) => Promise<void>;
  },
): Promise<DeviceTokenResponse> {
  const fetcher = options.fetchImpl ?? fetch;
  const sleep = options.sleepImpl ?? defaultSleep;
  const endpoint = controlEndpoint(controlUrl, options.tokenEndpoint);
  const expiresAt = Date.now() + options.expiresIn * 1000;
  let waitMs = Math.max(10, options.intervalMs ?? 5000);
  const limit = Math.max(1, options.maxAttempts ?? 180);

  for (let attempt = 0; attempt < limit; attempt += 1) {
    if (Date.now() + waitMs >= expiresAt) throw new Error("Device code expired before confirmation.");
    await sleep(waitMs);
    const remaining = expiresAt - Date.now();
    if (remaining <= 0) throw new Error("Device code expired before confirmation.");
    const params = new URLSearchParams({
      grant_type: deviceGrant,
      device_code: options.deviceCode,
      client_id: options.clientId,
      resource: `${controlUrl}/mcp`,
    });
    const response = await fetcher(endpoint, {
      method: "POST",
      redirect: "error",
      signal: AbortSignal.timeout(Math.min(remaining, 30000)),
      headers: { "content-type": "application/x-www-form-urlencoded", accept: "application/json" },
      body: params.toString(),
    });
    const rec = asRecord(parseJson(await response.text()));
    if (response.ok && rec !== undefined) {
      const accessToken = asString(rec.access_token);
      if (accessToken === undefined || !accessToken.trim()) throw new Error("Token response missing access_token.");
      return {
        accessToken,
        refreshToken: asString(rec.refresh_token),
        tokenType: asString(rec.token_type) ?? "Bearer",
        expiresIn: positiveNumber(rec.expires_in),
        scope: asString(rec.scope),
      };
    }
    const err = asString(rec?.error) ?? `http_${response.status}`;
    if (err === "authorization_pending") continue;
    if (err === "slow_down") {
      waitMs += 5000;
      continue;
    }
    if (err === "expired_token") throw new Error("Device code expired before confirmation.");
    if (err === "access_denied") throw new Error("Sign-in was denied.");
    throw new Error(`Device token exchange failed: ${asString(rec?.error_description) ?? err}`);
  }
  throw new Error("Timed out waiting for device code confirmation.");
}

function formatToolRefusal(why: unknown, fallbackStatus: number): string {
  const rec = asRecord(why);
  if (rec === undefined) return `Request failed (HTTP ${fallbackStatus})`;
  const kind = asString(rec.kind);
  if (kind === "NotPermitted") return `Permission denied (requires ${asString(rec.needs) ?? "authorization"})`;
  if (kind === "NeedsBrowser") return `Action requires the browser: ${asString(rec.url) ?? "open slop.tech"}`;
  if (kind === "NoLease") return "Work is unavailable. Check that the project is active and review your balance and spending limits in Billing.";
  if (kind === "Rejected") {
    const detail = asString(rec.reason) ?? asString(rec.message);
    if (detail && !/[\p{Cc}\p{Cf}\p{Zl}\p{Zp}]/u.test(detail)) return detail;
    if (rec.event === "runHeavyCommand") return "Check that this computer is connected and controls the thread, and that the project is active.";
    if (rec.event === "offerCheckpoint") return "Review the latest build and preview your changes again.";
    if (rec.event === "Read the computer pairing again." || rec.event === "Connect a computer to an open thread in an active project.") return rec.event;
    return "Request rejected";
  }
  if (kind === "NotAnInput") return asString(rec.issues) ?? "Invalid input";
  return asString(rec.message) ?? asString(rec.error) ?? `Request failed (HTTP ${fallbackStatus})`;
}

export async function callControlTool<T = Record<string, unknown>>(
  controlUrl: string,
  accessToken: string,
  toolName: string,
  input: Readonly<Record<string, unknown>>,
  options: { readonly idempotencyKey?: string; readonly fetchImpl?: FetchLike; readonly signal?: AbortSignal } = {},
): Promise<ToolCallOutcome<T>> {
  const fetcher = options.fetchImpl ?? fetch;
  const idem = options.idempotencyKey ?? crypto.randomUUID();
  const response = await fetcher(`${controlUrl}/api/v1/tools/${encodeURIComponent(toolName)}`, {
    method: "POST",
    signal: options.signal,
    headers: {
      "content-type": "application/json",
      accept: "application/json",
      authorization: `Bearer ${accessToken}`,
      "idempotency-key": idem,
    },
    body: JSON.stringify(input),
    redirect: "error",
  });
  const text = await response.text();
  const parsed = parseJson(text);
  const rec = asRecord(parsed);

  if (rec?.kind === "refused") {
    return { ok: false, status: response.status, error: formatToolRefusal(rec.why, response.status), why: rec.why };
  }
  if (!response.ok) {
    const detail = asString(rec?.error) ?? asString(rec?.message) ?? (text.trim() || `HTTP ${response.status}`);
    return { ok: false, status: response.status, error: detail, why: rec };
  }
  if (rec?.kind === "done" && "value" in rec) {
    return { ok: true, status: response.status, value: rec.value as T };
  }
  return { ok: false, status: response.status, error: "Control did not confirm the operation." };
}

function extractUrls(text: string, sink: Set<string>, onUrl?: (url: string) => void): void {
  const matches = text.match(/https?:\/\/[^\s"'<>]+/g);
  if (matches === null) return;
  for (const raw of matches) {
    const cleaned = raw.replace(/[.,;)]+$/, "");
    if (!sink.has(cleaned)) {
      sink.add(cleaned);
      onUrl?.(cleaned);
    }
  }
}

interface RunState {
  stdout: string;
  stderr: string;
  readonly partialLines: Record<"stdout" | "stderr", string>;
  commandId?: string;
  exitCode?: number;
  error?: string;
}

async function* commandFrames(response: Response, sse: boolean): AsyncGenerator<string> {
  if (!response.body) return;
  const decoder = new TextDecoder("utf-8", { fatal: true });
  let buffer = "";
  const data: string[] = [];
  for await (const chunk of response.body) {
    if (!(chunk instanceof Uint8Array)) throw new TypeError("Expected command output bytes");
    buffer += decoder.decode(chunk, { stream: true });
    let boundary: number;
    while ((boundary = buffer.indexOf("\n")) !== -1) {
      const line = buffer.slice(0, boundary).replace(/\r$/, "");
      buffer = buffer.slice(boundary + 1);
      if (!sse) {
        if (line.trim()) yield line;
      } else if (line === "" && data.length > 0) {
        yield data.join("\n");
        data.length = 0;
      } else if (line.startsWith("data:") || line === "data") {
        data.push(line.slice(5).replace(/^ /, ""));
      }
    }
  }
  buffer += decoder.decode();
  if (sse && (data.length > 0 || buffer.startsWith("data:"))) throw new Error("Remote command ended during an event.");
  if (!sse && buffer.trim()) yield buffer;
}

function reportsFailure(frame: Record<string, unknown>): boolean {
  return (frame.success !== undefined && frame.success !== true)
    || (frame.ok !== undefined && frame.ok !== true)
    || (frame.error != null && frame.error !== "")
    || frame.signal != null
    || ["timedOut", "interrupted", "outputTruncated", "egressBlocked"].some((key) => frame[key] !== undefined && frame[key] !== false);
}

function setExit(frame: Record<string, unknown>, state: RunState): void {
  const code = asNumber(frame.exitCode);
  if (code === undefined || !Number.isInteger(code) || code < 0 || code > 255) {
    state.error = "Remote command returned no valid exit code.";
  } else if (code === 0 && reportsFailure(frame)) {
    state.error = asString(frame.error) ?? "Remote command reported failure with exit code 0.";
  } else {
    state.exitCode = code;
  }
}

function handleStreamFrame(
  frame: Record<string, unknown>,
  state: RunState,
  urls: Set<string>,
  callbacks: StreamCallbacks,
): void {
  const type = asString(frame.type);
  if (state.exitCode !== undefined) {
    state.error = "Remote command sent data after exit.";
    return;
  }
  const commandId = asString(frame.commandId);
  if (type === "started") {
    if (!commandId || state.commandId !== undefined || state.stdout || state.stderr || urls.size) {
      state.error = "Invalid remote command start.";
    } else {
      state.commandId = commandId;
    }
    return;
  }
  if ((frame.commandId !== undefined && !commandId)
    || (state.commandId !== undefined && (type === "exit" || commandId !== undefined) && commandId !== state.commandId)) {
    state.error = "Remote command identifier did not match.";
    return;
  }
  state.commandId ??= commandId;
  if ((type === "stdout" || type === "stderr") && typeof frame.data === "string") {
    const chunk = frame.data;
    state[type] += chunk;
    if (type === "stdout") callbacks.onStdout?.(chunk);
    else callbacks.onStderr?.(chunk);
    const boundary = Math.max(chunk.lastIndexOf("\n"), chunk.lastIndexOf("\r")) + 1;
    if (boundary > 0) {
      extractUrls(state.partialLines[type] + chunk.slice(0, boundary), urls, callbacks.onUrl);
      state.partialLines[type] = "";
    }
    state.partialLines[type] += chunk.slice(boundary);
    return;
  }
  if (type === "url" && typeof frame.url === "string") {
    if (!urls.has(frame.url)) {
      urls.add(frame.url);
      callbacks.onUrl?.(frame.url);
    }
    return;
  }
  if (type === "exit") {
    setExit(frame, state);
    return;
  }
  if (type === "error") {
    state.error = asString(frame.message) ?? asString(frame.error) ?? "Remote command error";
    return;
  }
  state.error = "Invalid remote command frame.";
}

export async function streamControlTool(
  controlUrl: string,
  accessToken: string,
  toolName: string,
  input: Readonly<Record<string, unknown>>,
  callbacks: StreamCallbacks & { readonly fetchImpl?: FetchLike } = {},
): Promise<StreamedRunResult> {
  const fetcher = callbacks.fetchImpl ?? fetch;
  const response = await fetcher(`${controlUrl}/api/v1/tools/${encodeURIComponent(toolName)}`, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      accept: "application/x-ndjson, text/event-stream, application/json",
      authorization: `Bearer ${accessToken}`,
      "idempotency-key": crypto.randomUUID(),
    },
    body: JSON.stringify(input),
    redirect: "error",
  });
  const contentType = (response.headers.get("content-type") ?? "").toLowerCase();
  const state: RunState = { stdout: "", stderr: "", partialLines: { stdout: "", stderr: "" } };
  const urls = new Set<string>();

  if (!response.ok) {
    const text = await response.text();
    const rec = asRecord(parseJson(text));
    const message = rec?.kind === "refused"
      ? formatToolRefusal(rec.why, response.status)
      : (asString(rec?.error) ?? asString(rec?.message) ?? `HTTP ${response.status}`);
    return { ok: false, exitCode: 1, stdout: "", stderr: "", urls: [], error: message };
  }

  if (contentType.includes("ndjson") || contentType.includes("event-stream")) {
    try {
      for await (const text of commandFrames(response, contentType.includes("event-stream"))) {
        const frame = asRecord(parseJson(text));
        if (!frame) {
          state.error = "Invalid remote command frame.";
          break;
        }
        handleStreamFrame(frame, state, urls, callbacks);
        if (state.error) break;
      }
    } catch (error) {
      state.error = error instanceof Error ? error.message : "Remote command stream interrupted.";
    }
  } else {
    const parsed = asRecord(parseJson(await response.text()));
    if (parsed?.kind === "refused") {
      state.error = formatToolRefusal(parsed.why, response.status);
    } else if (parsed?.kind !== undefined && (parsed.kind !== "done" || reportsFailure(parsed))) {
      state.error = "Remote command did not complete.";
    } else {
      const value = parsed?.kind === "done" ? asRecord(parsed.value) : parsed;
      if (toolName === "checks_readChecks" && value && "stages" in value) {
        state.error = "This server provides check summaries only. Use `slop status` with the same project and run options.";
      } else if (value) {
        for (const type of ["stdout", "stderr"]) {
          if (asString(value[type])) handleStreamFrame({ type, data: value[type] }, state, urls, callbacks);
        }
        if (Array.isArray(value.urls)) {
          for (const url of value.urls) {
            if (asString(url)) handleStreamFrame({ type: "url", url }, state, urls, callbacks);
          }
        }
        setExit(value, state);
      }
    }
  }
  if (state.exitCode === undefined) state.error ??= "Remote command ended before reporting an exit code.";
  if (state.error === undefined) {
    for (const line of Object.values(state.partialLines)) extractUrls(line, urls, callbacks.onUrl);
  }
  const exitCode = state.error === undefined ? state.exitCode ?? 1 : 1;
  return { ok: exitCode === 0, exitCode, stdout: state.stdout, stderr: state.stderr, urls: [...urls], error: state.error };
}
