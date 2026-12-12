import { Effect, Option } from "effect";
import { Clock, ProviderInputs, parseCellName, type AreaModule, type CellRef } from "@vc/kit";
import { verifySignedWebhook } from "./crypto.ts";
import {
  BUILDS_WEBHOOK_SECRET_ENV,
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
  extract: (payload: Record<string, unknown>) => { readonly cell: CellRef; readonly body: unknown } | undefined,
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
        return [{ cell: extracted.cell, type: eventType, body: extracted.body }];
      }),
  };
}

export const buildsWebhooks: ReadonlyArray<WebhookDef> = [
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
        job: type === "release.updated" ? undefined : job,
        release: payload.release,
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
