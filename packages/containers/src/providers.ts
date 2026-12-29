import { Context, Effect, Layer, Option, Schema } from "effect";
import { revisionCommand } from "./revision-jobs.vibe";
import { networkPolicyForTrial, TRIAL_OUTBOUND_ALLOWLIST, type Endpoints } from "@vc/kit";

const encoder = new TextEncoder();

export interface BoatNetworkPolicy {
  readonly mode: "allow" | "deny" | "open";
  readonly allow?: ReadonlyArray<string>;
}

export interface BoatSandboxInfo {
  readonly id: string;
  readonly name: string;
  readonly state: string;
  readonly type: string;
  readonly ttlSeconds: number | null;
  readonly createdAt?: string;
  readonly labels?: Readonly<Record<string, string>>;
}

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

export interface BoatUsageResult {
  readonly sandboxId: string;
  readonly seconds: number;
  readonly dollars: number;
  readonly running: boolean;
}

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
  id: Schema.NonEmptyString,
  name: Schema.optional(Schema.NonEmptyString),
  state: Schema.optional(Schema.NonEmptyString),
  labels: Schema.optional(Schema.Record(Schema.String, Schema.String)),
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
  if (!sandbox || !/^[A-Za-z0-9_-]+$/.test(sandbox.id) ||
      [envelope.sandboxId, data.sandboxId].some((id) => id !== undefined && id !== sandbox.id)) return undefined;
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

const SandboxPage = Schema.Struct({
  sandboxes: Schema.Array(Schema.Unknown),
  pageInfo: Schema.Struct({ hasMore: Schema.Boolean, nextCursor: Schema.NullOr(Schema.NonEmptyString) }),
});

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

function parseSandbox(raw: unknown): BoatSandboxInfo {
  const obj = (typeof raw === "object" && raw !== null ? raw : {}) as Record<string, unknown>;
  const inner = (typeof obj.sandbox === "object" && obj.sandbox !== null ? obj.sandbox : obj) as Record<string, unknown>;
  return {
    id: str(inner.id),
    name: str(inner.name),
    state: str(inner.state, str(inner.status, "provisioning")),
    type: str(inner.type, "default"),
    ttlSeconds: typeof inner.ttlSeconds === "number" ? inner.ttlSeconds : null,
    createdAt: typeof inner.createdAt === "string" ? inner.createdAt : undefined,
    labels: typeof inner.labels === "object" && inner.labels !== null ? (inner.labels as Record<string, string>) : undefined,
  };
}

export function makeBoatProviderLayer(secrets: Readonly<Record<string, string>>, endpoints: Endpoints): Layer.Layer<BoatProvider> {
  const baseUrl = trimSlash(endpoints.boat);
  const apiKey = secrets.BOAT_API_KEY ?? "";
  const baseHeaders: Record<string, string> = {
    "content-type": "application/json",
    ...(apiKey !== "" ? { authorization: `Bearer ${apiKey}` } : {}),
  };

  function requestJson(
    method: string,
    path: string,
    body?: unknown,
    extraHeaders?: Readonly<Record<string, string>>,
    allowStatuses: ReadonlyArray<number> = [],
  ): Effect.Effect<{ readonly status: number; readonly data: Record<string, unknown> }, BoatRequestFailure> {
    if (baseUrl === "") {
      return Effect.fail({ retryable: false });
    }
    return Effect.tryPromise({
      try: async () => {
        const response = await globalThis.fetch(`${baseUrl}${path}`, {
          method,
          headers: { ...baseHeaders, ...(extraHeaders ?? {}) },
          ...(body === undefined ? {} : { body: JSON.stringify(body) }),
        });
        const text = await response.text();
        if (!response.ok && !allowStatuses.includes(response.status)) {
          const declined = Option.isSome(Schema.decodeUnknownOption(DeclinedRetry)(text));
          throw Object.assign(new Error("Boat request failed"), {
            status: response.status, retryable: classifyRetryable(response.status) && !declined,
          });
        }
        const parsed = text.trim() === "" ? {} : (JSON.parse(text) as Record<string, unknown>);
        return { status: response.status, data: parsed };
      },
      catch: (error) => {
        return Option.getOrElse(Schema.decodeUnknownOption(HttpFailure)(error), () => ({ retryable: true }));
      },
    });
  }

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
      ).pipe(Effect.map(({ data }) => parseSandbox(data))),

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
      ).pipe(Effect.map(({ data }) => parseSandbox(data))),

    extendSandbox: (sandboxId, ttlSeconds) =>
      requestJson("POST", `/sandboxes/${encodeURIComponent(sandboxId)}/extend`, { ttlSeconds }).pipe(
        Effect.map(({ data }) => ({
          id: str(data.id, sandboxId),
          ttlSeconds: typeof data.ttlSeconds === "number" ? data.ttlSeconds : null,
        })),
      ),

    stopSandbox: (sandboxId) =>
      requestJson("POST", `/sandboxes/${encodeURIComponent(sandboxId)}/stop`, {}, undefined, [404]).pipe(Effect.asVoid),

    resumeSandbox: (sandboxId) =>
      requestJson("POST", `/sandboxes/${encodeURIComponent(sandboxId)}/resume`, {}, undefined, [404]).pipe(Effect.asVoid),

    deleteSandbox: (sandboxId) =>
      requestJson(
        "DELETE",
        `/sandboxes/${encodeURIComponent(sandboxId)}`,
        undefined,
        { "x-ascii-confirm-delete": sandboxId },
        [404],
      ).pipe(Effect.asVoid),

    getSandbox: (sandboxId) =>
      requestJson("GET", `/sandboxes/${encodeURIComponent(sandboxId)}`, undefined, undefined, [404]).pipe(
        Effect.map(({ status, data }) => (status === 404 ? undefined : parseSandbox(data))),
      ),

    listSandboxes: (name) => Effect.gen(function* () {
      const items: BoatSandboxInfo[] = [];
      const query = new URLSearchParams();
      if (name !== undefined) query.set("name", name);
      const cursors = new Set<string>();
      while (true) {
        const { data } = yield* requestJson("GET", query.size ? `/sandboxes?${query.toString()}` : "/sandboxes");
        const parsed = Schema.decodeUnknownOption(SandboxPage)(data);
        if (Option.isNone(parsed)) return yield* Effect.fail({ retryable: true });
        const { sandboxes, pageInfo } = parsed.value;
        for (const raw of sandboxes) {
          const sandbox = parseSandbox(raw);
          if (!sandbox.id || !sandbox.name) return yield* Effect.fail({ retryable: true });
          if (name === undefined || sandbox.name === name) items.push(sandbox);
        }
        if (!pageInfo.hasMore) return items;
        if (!pageInfo.nextCursor || cursors.has(pageInfo.nextCursor)) return yield* Effect.fail({ retryable: true });
        cursors.add(pageInfo.nextCursor);
        query.set("cursor", pageInfo.nextCursor);
      }
    }),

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
          if (data.sandboxId !== sandboxId || typeof data.seconds !== "number" || !Number.isFinite(data.seconds) ||
              data.seconds < 0 || typeof data.running !== "boolean") return Effect.fail({ retryable: true });
          return Effect.succeed({
            sandboxId,
            seconds: data.seconds,
            dollars: typeof data.dollars === "number" ? data.dollars : 0,
            running: data.running,
          });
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
