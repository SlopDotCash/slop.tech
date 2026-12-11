import { Effect, Option } from "effect";
import { Clock, ProviderInputs, parseCellName, type AreaModule, type CellRef } from "@vc/kit";
import { verifySignedWebhook } from "./crypto.ts";
import {
  BUILDS_WEBHOOK_SECRET_ENV,
  buildsVault,
  getBuildsWebhookSecret,
  validSecretValue,
  type BuildsWebhookVendor,
} from "./vault.ts";

type WebhookDef = AreaModule<"builds">["webhooks"][number];

function parseJson(bytes: Uint8Array): Record<string, unknown> | undefined {
  try {
    const parsed = JSON.parse(new TextDecoder().decode(bytes)) as unknown;
    return typeof parsed === "object" && parsed !== null && !Array.isArray(parsed) ? (parsed as Record<string, unknown>) : undefined;
  } catch {
    return undefined;
  }
}

function asRecord(value: unknown): Record<string, unknown> | undefined {
  return typeof value === "object" && value !== null && !Array.isArray(value) ? (value as Record<string, unknown>) : undefined;
}

function asString(value: unknown): string | undefined {
  return typeof value === "string" && value !== "" ? value : undefined;
}

function resolveCell(vendor: string, externalId: string | undefined): CellRef | undefined {
  if (externalId === undefined) return undefined;
  const hit = buildsVault.resolveExternal(vendor, externalId);
  return hit === undefined ? undefined : { kind: "project", org: hit.org, project: hit.project };
}

function providerTarget(reference: unknown) {
  if (typeof reference !== "string") return undefined;
  const locator = parseJson(new TextEncoder().encode(reference));
  const source = asString(locator?.source);
  const cell = source === undefined ? undefined : parseCellName(source);
  if (cell?.kind !== "project" || typeof locator?.key !== "string") return undefined;
  return { cell, source, key: locator.key };
}

function makeWebhook(
  vendor: BuildsWebhookVendor,
  sigHeaderName: string,
  eventType: string,
  extract: (payload: Record<string, unknown>) => { readonly externalId?: string; readonly cell?: CellRef; readonly body: unknown } | undefined,
): WebhookDef {
  return {
    vendor,
    verify: (headers, body) =>
      Effect.gen(function* () {
        const inputs = yield* Effect.serviceOption(ProviderInputs);
        const fromInputs = Option.isSome(inputs)
          ? validSecretValue(inputs.value.secrets[BUILDS_WEBHOOK_SECRET_ENV[vendor]])
          : undefined;
        const secret = fromInputs ?? getBuildsWebhookSecret(vendor);
        if (secret === undefined) return yield* Effect.fail({ kind: "Unsigned" as const });
        const clockOpt = yield* Effect.serviceOption(Clock);
        const nowMs = Option.isSome(clockOpt) ? yield* clockOpt.value.now : Date.now();
        const nowSec = Math.floor(nowMs / 1000);
        const ok = yield* Effect.tryPromise({
          try: () => verifySignedWebhook(headers.get(sigHeaderName), secret, body, nowSec),
          catch: () => ({ kind: "Unsigned" as const }),
        });
        if (!ok) return yield* Effect.fail({ kind: "Unsigned" as const });
        const payload = parseJson(body);
        if (payload === undefined) return yield* Effect.fail({ kind: "Unsigned" as const });
        const extracted = extract(payload);
        if (extracted === undefined) return [];
        const cell = extracted.cell ?? resolveCell(vendor, extracted.externalId);
        if (cell === undefined) return [];
        return [{ cell, type: eventType, body: extracted.body }];
      }),
  };
}

export const buildsWebhooks: ReadonlyArray<WebhookDef> = [
  makeWebhook("appstore", "x-appstore-signature", "builds.appstore.review", (payload) => {
    const data = asRecord(payload.data);
    const state = asString(data?.state);
    const submissionId = asString(data?.submissionId);
    if (state === undefined || submissionId === undefined) return undefined;
    return {
      externalId: submissionId,
      body: {
        submissionId,
        state,
        ...(asString(data?.reason) === undefined ? {} : { reason: asString(data?.reason) }),
      },
    };
  }),
  makeWebhook("play", "x-play-signature", "builds.play.review", (payload) => {
    const data = asRecord(payload.data);
    const status = asString(data?.status);
    const packageName = asString(data?.packageName);
    if (status === undefined || packageName === undefined) return undefined;
    return {
      externalId: packageName,
      body: {
        packageName,
        status,
        ...(asString(data?.message) === undefined ? {} : { message: asString(data?.message) }),
      },
    };
  }),
  makeWebhook("runners", "x-runners-signature", "builds.runners.job", (payload) => {
    const type = asString(payload.type);
    const job = asRecord(payload.job);
    const jobId = asString(job?.id);
    const target = providerTarget(job?.clientReference);
    if (type === undefined || jobId === undefined || target === undefined) return undefined;
    return {
      cell: target.cell,
      body: {
        source: target.source,
        key: target.key,
        jobId,
        event: type,
        status: asString(job?.status) ?? "",
      },
    };
  }),
  makeWebhook("devices", "x-devices-signature", "builds.devices.session", (payload) => {
    const session = asRecord(payload.session);
    if (payload.type !== "session.ended" || session?.status !== "ended") return undefined;
    const { id, billedSeconds, clientReference, recordingUrl } = session;
    const target = providerTarget(clientReference);
    if (!asString(id) || typeof billedSeconds !== "number" || !Number.isSafeInteger(billedSeconds) || billedSeconds < 0 || target === undefined) return undefined;
    return {
      cell: target.cell,
      body: {
        source: target.source,
        key: target.key,
        receipt: { id, status: "ended", billedSeconds, recordingUrl: asString(recordingUrl) },
      },
    };
  }),
];
