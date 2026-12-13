export interface HttpResponse {
  readonly ok: boolean;
  readonly status: number;
  readonly json: unknown;
  readonly text: string;
}

export type Requested = { readonly ok: true; readonly res: HttpResponse } | { readonly ok: false; readonly message: string };

export function asRecord(value: unknown): Record<string, unknown> | undefined {
  if (typeof value !== "object" || value === null || Array.isArray(value)) return undefined;
  return value as Record<string, unknown>;
}

export function asArray(value: unknown): readonly unknown[] {
  return Array.isArray(value) ? value : [];
}

export function textOf(value: unknown, fallback = ""): string {
  if (typeof value === "string") return value;
  if (typeof value === "number" || typeof value === "boolean") return String(value);
  return fallback;
}

export function parseJsonSafe(text: string): unknown {
  if (text.trim() === "") return undefined;
  try {
    return JSON.parse(text) as unknown;
  } catch {
    return undefined;
  }
}

export function resolveUrl(flagUrl: string | undefined, envKey = "VC_CONTROL_URL", fallback = "http://127.0.0.1:8787"): string | undefined {
  const raw = (flagUrl ?? process.env[envKey] ?? fallback).trim();
  if (raw === "") return undefined;
  try {
    const parsed = new URL(raw);
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") return undefined;
    return parsed.toString().replace(/\/+$/, "");
  } catch {
    return undefined;
  }
}

export function resolveToken(flagToken: string | undefined): string | undefined {
  const raw = (flagToken ?? process.env.VC_STAFF_TOKEN ?? process.env.VC_API_TOKEN ?? "").trim();
  return raw === "" ? undefined : raw;
}

export function formatHttpFailure(status: number, body: unknown, action: string): string {
  const rec = asRecord(body);
  if (rec !== undefined) {
    if (typeof rec.error === "string" && rec.error !== "") return `${action} failed (HTTP ${String(status)}): ${rec.error}`;
    if (typeof rec.message === "string" && rec.message !== "") return `${action} failed (HTTP ${String(status)}): ${rec.message}`;
    const why = asRecord(rec.why);
    if (why !== undefined && typeof why.kind === "string") {
      const detail = typeof why.needs === "string" ? `: needs ${why.needs}` : typeof why.issues === "string" ? `: ${why.issues}` : "";
      return `${action} failed (HTTP ${String(status)}): ${why.kind}${detail}`;
    }
  }
  return `${action} failed (HTTP ${String(status)})`;
}

export async function requestJson(
  url: string,
  options: {
    readonly method?: "GET" | "POST";
    readonly headers?: Readonly<Record<string, string>>;
    readonly json?: unknown;
    readonly form?: Readonly<Record<string, string>>;
  } = {},
): Promise<Requested> {
  const headers: Record<string, string> = { accept: "application/json", ...options.headers };
  let body: string | undefined;
  if (options.json !== undefined) {
    headers["content-type"] = "application/json";
    body = JSON.stringify(options.json);
  } else if (options.form !== undefined) {
    headers["content-type"] = "application/x-www-form-urlencoded";
    body = new URLSearchParams(options.form).toString();
  }
  try {
    const response = await fetch(url, { method: options.method ?? "GET", headers, body });
    const text = await response.text();
    return { ok: true, res: { ok: response.ok, status: response.status, json: parseJsonSafe(text), text } };
  } catch (error: unknown) {
    const detail = error instanceof Error ? error.message : String(error);
    return { ok: false, message: `Could not reach ${url}: ${detail}` };
  }
}

export function requestControl(
  baseUrl: string,
  token: string | undefined,
  pathname: string,
  options: { readonly method?: "GET" | "POST"; readonly body?: unknown; readonly idempotencyKey?: string } = {},
): Promise<Requested> {
  const headers: Record<string, string> = {};
  if (token !== undefined) headers.authorization = `Bearer ${token}`;
  if (options.idempotencyKey !== undefined) headers["idempotency-key"] = options.idempotencyKey;
  return requestJson(`${baseUrl}${pathname}`, { method: options.method ?? "GET", headers, json: options.body });
}
