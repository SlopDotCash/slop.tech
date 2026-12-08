// spec/billing/index.md, "Story: Choose a plan"
const encoder = new TextEncoder();
const decoder = new TextDecoder();

/** @throws {never} */
export function decodeUtf8(bytes: Uint8Array): string {
  return decoder.decode(bytes);
}

/** @throws {never} */
export function makeHeaders(init: Record<string, string> = {}): Headers {
  return new Headers(init);
}

/** @throws {never} */
export function encodeForm(fields: Readonly<Record<string, string | number | boolean | undefined>>): string {
  const params = new URLSearchParams();
  for (const [k, v] of Object.entries(fields)) {
    if (v !== undefined) params.set(k, String(v));
  }
  return params.toString();
}

function toHex(bytes: Uint8Array): string {
  let out = "";
  for (let i = 0; i < bytes.length; i++) {
    out += (bytes[i] ?? 0).toString(16).padStart(2, "0");
  }
  return out;
}

function timingSafeEqualHex(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) {
    diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return diff === 0;
}

export async function hmacSha256Hex(secret: string, payload: string): Promise<string> {
  const key = await crypto.subtle.importKey(
    "raw",
    encoder.encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const sig = await crypto.subtle.sign("HMAC", key, encoder.encode(payload));
  return toHex(new Uint8Array(sig));
}

export async function signStripePayload(secret: string, timestampSec: number, rawBody: string): Promise<string> {
  const mac = await hmacSha256Hex(secret, `${timestampSec}.${rawBody}`);
  return `t=${timestampSec},v1=${mac}`;
}

export const STRIPE_WEBHOOK_TOLERANCE_SEC = 300;

export async function verifyStripeSignature(
  header: string,
  rawBody: string,
  secret: string,
  nowMs: number = Date.now(),
  toleranceSec: number = STRIPE_WEBHOOK_TOLERANCE_SEC,
): Promise<boolean> {
  if (header === "" || secret === "") return false;
  let timestamp = "";
  const signatures: Array<string> = [];
  for (const part of header.split(",")) {
    const idx = part.indexOf("=");
    if (idx <= 0) continue;
    const key = part.slice(0, idx).trim();
    const value = part.slice(idx + 1).trim();
    if (key === "t") timestamp = value;
    else if (key === "v1" && value !== "") signatures.push(value);
  }
  if (timestamp === "" || signatures.length === 0) return false;
  const tsSec = Number(timestamp);
  if (!Number.isSafeInteger(tsSec) || tsSec <= 0) return false;
  const nowSec = Math.floor(nowMs / 1000);
  if (Math.abs(nowSec - tsSec) > toleranceSec) return false;
  const expected = await hmacSha256Hex(secret, `${timestamp}.${rawBody}`);
  return signatures.some((sig) => timingSafeEqualHex(sig, expected));
}
