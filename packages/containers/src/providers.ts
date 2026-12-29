import { Context, Effect, Layer, Option, Schema } from "effect";
import { revisionCommand } from "./revision-jobs.vibe";
import {
  BoatSandbox, BoatSandboxId, BoatSandboxReply, createdBoatSandbox,
  networkPolicyForTrial, TRIAL_OUTBOUND_ALLOWLIST, type Endpoints,
} from "@vc/kit";

const encoder = new TextEncoder();

export interface BoatNetworkPolicy {
  readonly mode: "allow" | "deny" | "open";
  readonly allow?: ReadonlyArray<string>;
}

export type BoatSandboxInfo = typeof BoatSandbox.Type;

export interface BoatCommandResult {
  readonly commandId: string;
  readonly success: boolean;
  readonly exitCode: number | null;
  readonly stdout: string;
  readonly stderr: string;
  readonly timedOut: boolean;
  readonly egressBlocked?: boolean;
  readonly blockedHost?: string;
  readonly refusalReason?: string;
}

export type BoatUsageResult = Omit<typeof Usage.Type, "ok" | "type"> & { readonly cents: number };

export interface BoatSavedSnapshotInfo {
  readonly name: string;
  readonly sourceSandboxId: string;
  readonly createdAt: string;
  readonly ageDays: number;
}

export interface BoatEgressDecision {
  readonly allowed: boolean;
  readonly host: string;
  readonly mode: string;
  readonly reason: string;
}

export interface BoatEgressLogEntry {
  readonly host: string;
  readonly allowed: boolean;
  readonly reason: string;
  readonly at: string;
}

export interface CreateSandboxInput {
  readonly name: string;
  readonly type?: string;
  readonly from?: string;
  readonly ttlSeconds?: number | null;
  readonly labels?: Readonly<Record<string, string>>;
  readonly env?: Readonly<Record<string, string>>;
  readonly noEnv?: boolean;
  readonly trial?: boolean;
  readonly network?: BoatNetworkPolicy;
  readonly idempotencyKey?: string;
}

export interface ForkSandboxInput {
  readonly sourceId: string;
  readonly name?: string;
  readonly ttlSeconds?: number | null;
  readonly trial?: boolean;
  readonly network?: BoatNetworkPolicy;
  readonly idempotencyKey?: string;
}

export interface ExecCommandInput {
  readonly sandboxId: string;
  readonly command: string;
  readonly cwd?: string;
  readonly env?: Readonly<Record<string, string>>;
  readonly stdin?: string;
  readonly timeoutSeconds?: number;
  readonly egressTargets?: ReadonlyArray<string>;
}

interface BoatRequestFailure {
  readonly retryable: boolean;
  readonly status?: number;
}

export interface BoatProviderShape {
  readonly revisionCommand: ReturnType<typeof revisionCommand>;
  readonly createSandbox: (input: CreateSandboxInput) => Effect.Effect<BoatSandboxInfo, BoatRequestFailure>;
  readonly forkSandbox: (input: ForkSandboxInput) => Effect.Effect<BoatSandboxInfo, { readonly retryable: boolean }>;
  readonly extendSandbox: (sandboxId: string, ttlSeconds: number | null) => Effect.Effect<{ readonly id: string; readonly ttlSeconds: number | null }, { readonly retryable: boolean }>;
  readonly stopSandbox: (sandboxId: string) => Effect.Effect<void, { readonly retryable: boolean }>;
  readonly resumeSandbox: (sandboxId: string) => Effect.Effect<void, { readonly retryable: boolean }>;
  readonly deleteSandbox: (sandboxId: string) => Effect.Effect<void, { readonly retryable: boolean }>;
  readonly getSandbox: (sandboxId: string) => Effect.Effect<BoatSandboxInfo | undefined, { readonly retryable: boolean }>;
  readonly listSandboxes: (name?: string) => Effect.Effect<ReadonlyArray<BoatSandboxInfo>, { readonly retryable: boolean }>;
  readonly execCommand: (input: ExecCommandInput) => Effect.Effect<BoatCommandResult, { readonly retryable: boolean }>;
  readonly getUsage: (sandboxId: string, sinceIso?: string, untilIso?: string) => Effect.Effect<BoatUsageResult, { readonly retryable: boolean }>;
  readonly saveSnapshot: (sandboxId: string, name: string) => Effect.Effect<{ readonly name: string }, { readonly retryable: boolean }>;
  readonly listSavedSnapshots: (olderThanDays?: number) => Effect.Effect<ReadonlyArray<BoatSavedSnapshotInfo>, { readonly retryable: boolean }>;
  readonly deleteSavedSnapshot: (name: string, sourceSandboxId: string) => Effect.Effect<void, { readonly retryable: boolean }>;
  readonly checkEgress: (sandboxId: string, host: string) => Effect.Effect<BoatEgressDecision, { readonly retryable: boolean }>;
  readonly getEgressLogs: (sandboxId: string) => Effect.Effect<ReadonlyArray<BoatEgressLogEntry>, { readonly retryable: boolean }>;
  readonly setNetworkPolicy: (sandboxId: string, onTrial: boolean) => Effect.Effect<
    { readonly ready: boolean; readonly changed: boolean }, { readonly retryable: boolean }
  >;
}

export class BoatProvider extends Context.Service<BoatProvider, BoatProviderShape>()("@vc/containers/BoatProvider") {}

interface SubtleHmacLike {
  importKey(
    format: "raw",
    keyData: Uint8Array,
    algorithm: { readonly name: "HMAC"; readonly hash: "SHA-256" },
    extractable: boolean,
    keyUsages: ReadonlyArray<string>,
  ): Promise<unknown>;
  sign(algorithm: { readonly name: "HMAC" }, key: unknown, data: Uint8Array): Promise<ArrayBuffer>;
}

function getSubtle(): SubtleHmacLike {
  return (globalThis.crypto as unknown as { readonly subtle: SubtleHmacLike }).subtle;
}

function str(value: unknown, fallback = ""): string {
  return typeof value === "string" ? value : typeof value === "number" ? String(value) : fallback;
}

function bytesToHex(bytes: Uint8Array): string {
  let out = "";
  for (let i = 0; i < bytes.length; i++) out += (bytes[i] ?? 0).toString(16).padStart(2, "0");
  return out;
}

function timingSafeEqualHex(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

export async function hmacSha256Hex(secret: string, message: string): Promise<string> {
  const subtle = getSubtle();
  const key = await subtle.importKey("raw", encoder.encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const sig = await subtle.sign({ name: "HMAC" }, key, encoder.encode(message));
  return bytesToHex(new Uint8Array(sig));
}

export const BOAT_WEBHOOK_REPLAY_TOLERANCE_SEC = 300;

export async function verifyBoatSignature(
  headers: Headers,
  rawBody: Uint8Array,
  secret: string,
  nowMs: number = Date.now(),
  toleranceSec: number = BOAT_WEBHOOK_REPLAY_TOLERANCE_SEC,
): Promise<boolean> {
  if (secret === "") return false;
  const signatureHeader = headers.get("x-ascii-signature") ?? "";
  const delivery = headers.get("x-ascii-delivery") ?? "";
  const timestamp = headers.get("x-ascii-timestamp") ?? "";
  if (!signatureHeader.startsWith("v1=") || delivery === "" || timestamp === "") return false;
  const tsSec = /^\d+$/.test(timestamp) ? Number(timestamp) : Math.floor(Date.parse(timestamp) / 1000);
  if (!Number.isFinite(tsSec) || tsSec <= 0) return false;
  if (Math.abs(Math.floor(nowMs / 1000) - tsSec) > toleranceSec) return false;
  const presented = signatureHeader.slice(3).trim();
  const bodyText = new TextDecoder().decode(rawBody);
  const expected = await hmacSha256Hex(secret, `${delivery}.${timestamp}.${bodyText}`);
  return timingSafeEqualHex(presented, expected);
}

const sandboxNotice = Schema.Struct({
  id: BoatSandboxId,
  name: Schema.optional(Schema.NonEmptyString),
  state: Schema.optional(Schema.NonEmptyString),
  labels: BoatSandbox.fields.labels,
});
const noticeFields = {
  sandboxId: Schema.optional(Schema.NonEmptyString),
  sandbox: Schema.optional(sandboxNotice),
  state: Schema.optional(Schema.NonEmptyString),
};
const decodeNotice = Schema.decodeUnknownOption(Schema.fromJsonString(Schema.Struct({
  type: Schema.Literals(["sandbox.ready", "sandbox.archived", "sandbox.deleted", "sandbox.egress_blocked"]),
  ...noticeFields,
  data: Schema.optional(Schema.Struct(noticeFields)),
})));

/** @throws {never} */
export function boatNotice(body: Uint8Array) {
  const envelope = Option.getOrUndefined(decodeNotice(new TextDecoder().decode(body)));
  if (!envelope || (envelope.data && envelope.sandbox)) return undefined;
  const data = envelope.data ?? envelope;
  const sandbox = data.sandbox;
  if (!sandbox || [envelope.sandboxId, data.sandboxId].some((id) => id !== undefined && id !== sandbox.id)) return undefined;
  const state = data.state ?? sandbox.state ?? envelope.state;
  if ([envelope.state, sandbox.state].some((value) => value !== undefined && value !== state)) return undefined;
  return { ...sandbox, type: envelope.type, state, nested: envelope.data !== undefined };
}

/** @throws {never} */
export function snapshotNameOf(containerKey: string): string {
  const cleaned = containerKey.toLowerCase().replace(/[^a-z0-9-]/g, "-").replace(/^-+/, "").slice(0, 50);
  return `snap-${cleaned === "" ? "box" : cleaned}`;
}

function trimSlash(url: string): string {
  return url.replace(/\/+$/, "");
}

function classifyRetryable(status: number): boolean {
  return status >= 500 || status === 429 || status === 409;
}

const SnapshotReceipt = Schema.Struct({
  snapshot: Schema.Struct({ name: Schema.NonEmptyString, sourceSandboxId: Schema.NonEmptyString, status: Schema.NonEmptyString }),
});

const decodeSandbox = Schema.decodeUnknownOption(BoatSandboxReply);
const missingSandbox = Schema.is(Schema.Struct({
  ok: Schema.Literal(false), type: Schema.Literal("sandbox.error"), code: Schema.Literal("not_found"),
}));
const stopAccepted = Schema.is(Schema.Struct({
  ok: Schema.Literal(true), type: Schema.Literals(["sandbox.archiving", "sandbox.archived"]), id: BoatSandboxId,
}));
const deletionComplete = Schema.is(Schema.Struct({
  ok: Schema.Literal(true), type: Schema.Literal("sandbox.deleting"),
  operation: Schema.Struct({ targetId: BoatSandboxId, status: Schema.Literal("completed") }),
}));
const maxPages = 100;
const pageSize = 200;
const SandboxPage = Schema.Struct({
  ok: Schema.Literal(true),
  type: Schema.Literal("sandbox.list"),
  sandboxes: Schema.Array(BoatSandbox).check(Schema.isMaxLength(pageSize)),
  pageInfo: Schema.Struct({ hasMore: Schema.Boolean, nextCursor: Schema.NullOr(Schema.NonEmptyString) }),
});
const nonnegative = Schema.Number.check(Schema.isBetween({ minimum: 0, maximum: Number.MAX_SAFE_INTEGER }));
const Usage = Schema.Struct({
  ok: Schema.Literal(true), type: Schema.Literal("sandbox.usage"),
  sandboxId: BoatSandboxId, seconds: nonnegative, dollars: nonnegative, running: Schema.Boolean,
});

const decodeReply = Schema.decodeUnknownSync(Schema.fromJsonString(Schema.Record(Schema.String, Schema.Unknown)));
const DeclinedRetry = Schema.fromJsonString(Schema.Struct({
  error: Schema.Struct({ details: Schema.Struct({ retryable: Schema.Literal(false) }) }),
}));
const decodeNetwork = Schema.decodeUnknownOption(Schema.Struct({
  ok: Schema.Literal(true),
  type: Schema.Literals(["network.info", "network.updated"]),
  network: Schema.Struct({
    mode: Schema.Literals(["open", "deny", "allow"]),
    allow: Schema.Array(Schema.String),
    status: Schema.Literals(["pending", "enforced", "none"]),
  }),
}));

function trialNetwork(network: { readonly mode: string; readonly allow: ReadonlyArray<string> }) {
  return network.mode === "allow" && network.allow.length === TRIAL_OUTBOUND_ALLOWLIST.length &&
    TRIAL_OUTBOUND_ALLOWLIST.every((host) => network.allow.includes(host));
}

const HttpFailure = Schema.Struct({ status: Schema.Int, retryable: Schema.Boolean });

function requireSandbox(box: BoatSandboxInfo | undefined) {
  return box ? Effect.succeed(box) : Effect.fail({ retryable: true });
}

function boatRequests(baseUrl: string, apiKey: string) {
  const baseHeaders: Record<string, string> = {
    "content-type": "application/json",
    ...(apiKey !== "" ? { authorization: `Bearer ${apiKey}` } : {}),
  };

  return function requestJson(
    method: string,
    path: string,
    body?: unknown,
    extraHeaders?: Readonly<Record<string, string>>,
    allowStatuses: ReadonlyArray<number> = [],
  ): Effect.Effect<{ readonly status: number; readonly data: Record<string, unknown> }, BoatRequestFailure> {
    if (baseUrl === "") {
      return Effect.fail({ retryable: false });
    }
    const request = Effect.tryPromise({
      try: async (signal) => {
        const response = await globalThis.fetch(`${baseUrl}${path}`, {
          method, signal, redirect: "error", cache: "no-store",
          headers: { ...baseHeaders, ...(extraHeaders ?? {}) },
          ...(body === undefined ? {} : { body: JSON.stringify(body) }),
        });
        const text = await response.text();
        if (method === "GET" && response.ok && response.status !== 200) throw new Error("Incomplete Boat reply");
        if (!response.ok && !allowStatuses.includes(response.status)) {
          const declined = Option.isSome(Schema.decodeUnknownOption(DeclinedRetry)(text));
          throw Object.assign(new Error("Boat request failed"), {
            status: response.status, retryable: classifyRetryable(response.status) && !declined,
          });
        }
        const parsed = text.trim() === "" ? {} : decodeReply(text);
        return { status: response.status, data: parsed };
      },
      catch: (error) => {
        return Option.getOrElse(Schema.decodeUnknownOption(HttpFailure)(error), () => ({ retryable: true }));
      },
    });
    return method === "GET" || method === "DELETE" || path.endsWith("/stop")
      ? Effect.timeoutOrElse(request, { duration: "10 seconds", orElse: () => Effect.fail({ retryable: true }) })
      : request;
  };
}

export function makeBoatProviderLayer(secrets: Readonly<Record<string, string>>, endpoints: Endpoints): Layer.Layer<BoatProvider> {
  const requestJson = boatRequests(trimSlash(endpoints.boat), secrets.BOAT_API_KEY ?? "");
  const snapshotReady = (name: string, sourceSandboxId: string) => Effect.gen(function* () {
    const receipt = yield* requestJson("GET", `/saved-snapshots/${encodeURIComponent(name)}`, undefined, undefined, [404]);
    if (receipt.status === 404) {
      if (receipt.data.code === "snapshot_not_found") return false;
      return yield* Effect.fail({ retryable: true });
    }
    const parsed = Schema.decodeUnknownOption(SnapshotReceipt)(receipt.data);
    if (Option.isNone(parsed)) return yield* Effect.fail({ retryable: true });
    const { snapshot } = parsed.value;
    if (snapshot.name !== name || snapshot.sourceSandboxId !== sourceSandboxId) return yield* Effect.fail({ retryable: false });
    if (snapshot.status !== "ready") return yield* Effect.fail({ retryable: snapshot.status === "saving" });
    return true;
  });

  const shape: BoatProviderShape = {
    createSandbox: (input) =>
      requestJson(
        "POST",
        "/sandboxes",
        {
          name: input.name,
          type: input.type ?? "default",
          ...(input.from === undefined ? {} : { from: input.from }),
          ttlSeconds: input.ttlSeconds === undefined ? 600 : input.ttlSeconds,
          ...(input.labels === undefined ? {} : { labels: input.labels }),
          ...(input.env === undefined ? {} : { env: input.env }),
          ...(input.noEnv === undefined ? {} : { noEnv: input.noEnv }),
          ...(input.network !== undefined ? { network: input.network } : input.trial ? { network: networkPolicyForTrial(true) } : {}),
        },
        input.idempotencyKey === undefined ? undefined : { "idempotency-key": input.idempotencyKey },
      ).pipe(Effect.flatMap(({ data }) => requireSandbox(createdBoatSandbox(data, input)))),

    forkSandbox: (input) =>
      requestJson(
        "POST",
        `/sandboxes/${encodeURIComponent(input.sourceId)}/fork`,
        {
          ...(input.name === undefined ? {} : { name: input.name }),
          ...(input.ttlSeconds === undefined ? {} : { ttlSeconds: input.ttlSeconds }),
          ...(input.network !== undefined ? { network: input.network } : input.trial ? { network: networkPolicyForTrial(true) } : {}),
        },
        input.idempotencyKey === undefined ? undefined : { "idempotency-key": input.idempotencyKey },
      ).pipe(Effect.flatMap(({ data }) => {
        const reply = Option.getOrUndefined(decodeSandbox(data));
        const box = reply?.sandbox;
        return requireSandbox(reply?.type === "sandbox.created" && box?.forkedFrom === input.sourceId &&
          box.id !== input.sourceId && (input.name === undefined || box.name === input.name) ? box : undefined);
      })),

    extendSandbox: (sandboxId, ttlSeconds) =>
      requestJson("POST", `/sandboxes/${encodeURIComponent(sandboxId)}/extend`, { ttlSeconds }).pipe(
        Effect.map(({ data }) => ({
          id: str(data.id, sandboxId),
          ttlSeconds: typeof data.ttlSeconds === "number" ? data.ttlSeconds : null,
        })),
      ),

    stopSandbox: (sandboxId) =>
      requestJson("POST", `/sandboxes/${encodeURIComponent(sandboxId)}/stop`, {}, undefined, [404]).pipe(
        Effect.flatMap(({ status, data }) =>
          (status === 404 ? missingSandbox(data) : stopAccepted(data) && data.id === sandboxId)
            ? Effect.void : Effect.fail({ retryable: true })),
      ),

    resumeSandbox: (sandboxId) =>
      requestJson("POST", `/sandboxes/${encodeURIComponent(sandboxId)}/resume`, {}, undefined, [404]).pipe(Effect.asVoid),

    deleteSandbox: (sandboxId) =>
      requestJson(
        "DELETE",
        `/sandboxes/${encodeURIComponent(sandboxId)}`,
        undefined,
        { "x-ascii-confirm-delete": sandboxId },
        [404],
      ).pipe(Effect.flatMap(({ status, data }) =>
        (status === 404 ? missingSandbox(data) : deletionComplete(data) && data.operation.targetId === sandboxId)
          ? Effect.void : Effect.fail({ retryable: true }))),

    getSandbox: (sandboxId) =>
      requestJson("GET", `/sandboxes/${encodeURIComponent(sandboxId)}`, undefined, undefined, [404]).pipe(
        Effect.flatMap(({ status, data }) => {
          if (status === 404) return missingSandbox(data) ? Effect.succeed(undefined) : Effect.fail({ retryable: true });
          const reply = Option.getOrUndefined(decodeSandbox(data));
          return requireSandbox(reply?.type === "sandbox.info" && reply.sandbox.id === sandboxId ? reply.sandbox : undefined);
        }),
      ),

    listSandboxes: (name) => Effect.gen(function* () {
      const items: BoatSandboxInfo[] = [];
      const query = new URLSearchParams({ limit: String(pageSize) });
      if (name !== undefined) query.set("name", name);
      const cursors = new Set<string>();
      const ids = new Set<string>();
      while (cursors.size < maxPages) {
        const { data } = yield* requestJson("GET", `/sandboxes?${query.toString()}`);
        const parsed = Schema.decodeUnknownOption(SandboxPage)(data);
        if (Option.isNone(parsed)) return yield* Effect.fail({ retryable: true });
        const { sandboxes, pageInfo: { hasMore, nextCursor } } = parsed.value;
        for (const sandbox of sandboxes) {
          if (ids.has(sandbox.id)) return yield* Effect.fail({ retryable: true });
          ids.add(sandbox.id);
          if (name === undefined || sandbox.name === name) items.push(sandbox);
        }
        if (sandboxes.length === 0 && (hasMore || cursors.size > 0)) return yield* Effect.fail({ retryable: true });
        if (!hasMore && nextCursor === null) return items;
        if (!hasMore || !nextCursor || cursors.has(nextCursor)) return yield* Effect.fail({ retryable: true });
        cursors.add(nextCursor);
        query.set("cursor", nextCursor);
      }
      return yield* Effect.fail({ retryable: true });
    }).pipe(Effect.timeoutOrElse({ duration: "30 seconds", orElse: () => Effect.fail({ retryable: true }) })),

    revisionCommand: revisionCommand(requestJson),
    execCommand: (input) =>
      requestJson("POST", `/sandboxes/${encodeURIComponent(input.sandboxId)}/commands`, {
        command: input.command,
        ...(input.cwd === undefined ? {} : { cwd: input.cwd }),
        ...(input.env === undefined ? {} : { env: input.env }),
        ...(input.stdin === undefined ? {} : { stdin: input.stdin }),
        ...(input.timeoutSeconds === undefined ? {} : { timeoutSeconds: input.timeoutSeconds }),
        ...(input.egressTargets === undefined ? {} : { egressTargets: input.egressTargets }),
      }).pipe(
        Effect.map(({ data }) => ({
          commandId: str(data.commandId),
          success: data.success === true,
          exitCode: typeof data.exitCode === "number" ? data.exitCode : null,
          stdout: typeof data.stdout === "string" ? data.stdout : "",
          stderr: typeof data.stderr === "string" ? data.stderr : "",
          timedOut: data.timedOut === true,
          egressBlocked: data.egressBlocked === true,
          blockedHost: typeof data.blockedHost === "string" ? data.blockedHost : undefined,
          refusalReason: typeof data.refusalReason === "string" ? data.refusalReason : undefined,
        })),
      ),

    getUsage: (sandboxId, sinceIso, untilIso) => {
      const params = new URLSearchParams();
      if (sinceIso !== undefined) params.set("since", sinceIso);
      if (untilIso !== undefined) params.set("until", untilIso);
      const suffix = params.toString() === "" ? "" : `?${params.toString()}`;
      return requestJson("GET", `/sandboxes/${encodeURIComponent(sandboxId)}/usage${suffix}`).pipe(
        Effect.flatMap(({ data }) => {
          const usage = Option.getOrUndefined(Schema.decodeUnknownOption(Usage)(data));
          if (!usage || usage.sandboxId !== sandboxId) return Effect.fail({ retryable: true });
          const { seconds, dollars, running } = usage;
          const micro = Math.round(dollars * 1_000_000);
          if (!Number.isSafeInteger(micro)) return Effect.fail({ retryable: true });
          return Effect.succeed({ sandboxId, seconds, dollars, running, cents: Math.round(micro / 10_000) });
        }),
      );
    },

    saveSnapshot: (sandboxId, name) => Effect.gen(function* () {
      if (!(yield* snapshotReady(name, sandboxId))) {
        yield* requestJson("POST", "/saved-snapshots", { sandboxId, name });
        if (!(yield* snapshotReady(name, sandboxId))) return yield* Effect.fail({ retryable: true });
      }
      return { name };
    }),

    listSavedSnapshots: (olderThanDays) => {
      const suffix = olderThanDays === undefined ? "" : `?olderThanDays=${olderThanDays}`;
      return requestJson("GET", `/saved-snapshots${suffix}`).pipe(
        Effect.map(({ data }) =>
          Array.isArray(data.snapshots)
            ? data.snapshots.map((item) => {
                const s = item as Record<string, unknown>;
                return {
                  name: str(s.name),
                  sourceSandboxId: str(s.sourceSandboxId),
                  createdAt: str(s.createdAt),
                  ageDays: typeof s.ageDays === "number" ? s.ageDays : 0,
                };
              })
            : [],
        ),
      );
    },

    deleteSavedSnapshot: (name, sourceSandboxId) => Effect.gen(function* () {
      if (!(yield* snapshotReady(name, sourceSandboxId))) return;
      yield* requestJson("DELETE", `/saved-snapshots/${encodeURIComponent(name)}`, undefined, undefined, [404]);
      if (yield* snapshotReady(name, sourceSandboxId)) return yield* Effect.fail({ retryable: true });
    }),

    checkEgress: (sandboxId, host) =>
      requestJson("POST", `/sandboxes/${encodeURIComponent(sandboxId)}/egress-check`, { host }, undefined, [403]).pipe(
        Effect.map(({ data }) => ({
          allowed: data.allowed === true,
          host: str(data.host, host),
          mode: str(data.mode, "open"),
          reason: str(data.reason),
        })),
      ),

    getEgressLogs: (sandboxId) =>
      requestJson("GET", `/sandboxes/${encodeURIComponent(sandboxId)}/egress-logs`).pipe(
        Effect.map(({ data }) =>
          Array.isArray(data.logs)
            ? data.logs.map((item) => {
                const entry = item as Record<string, unknown>;
                return {
                  host: str(entry.host),
                  allowed: entry.allowed === true,
                  reason: str(entry.reason),
                  at: str(entry.at),
                };
              })
            : [],
        ),
      ),

    setNetworkPolicy: (sandboxId, onTrial) => Effect.gen(function* () {
      const path = `/sandboxes/${encodeURIComponent(sandboxId)}/network`;
      const current = Option.getOrUndefined(decodeNetwork((yield* requestJson("GET", path)).data));
      const invalid = { retryable: false };
      if (!current || current.type !== "network.info") return yield* Effect.fail(invalid);
      const restricted = trialNetwork(current.network);
      if (!onTrial && !restricted) return { ready: current.network.status !== "pending", changed: false };
      if (onTrial && !restricted && current.network.mode !== "open") return yield* Effect.fail(invalid);
      if (restricted === onTrial) return { ready: current.network.status === "enforced", changed: false };
      const response = yield* requestJson("PUT", path, networkPolicyForTrial(onTrial));
      const next = Option.getOrUndefined(decodeNetwork(response.data));
      if (!next || next.type !== "network.updated" ||
          (onTrial ? !trialNetwork(next.network) : next.network.mode !== "open")) return yield* Effect.fail(invalid);
      return { ready: onTrial ? next.network.status === "enforced" : next.network.status !== "pending", changed: true };
    }),
  };

  return Layer.succeed(BoatProvider, shape);
}
