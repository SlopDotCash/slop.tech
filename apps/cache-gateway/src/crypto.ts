import type { CacheKind, CachePrincipal, CacheTokenClaims } from "./types.ts";

const encoder = new TextEncoder();
const decoder = new TextDecoder();

function toArrayBuffer(bytes: Uint8Array): ArrayBuffer {
  if (bytes.buffer instanceof ArrayBuffer && bytes.byteOffset === 0 && bytes.byteLength === bytes.buffer.byteLength) return bytes.buffer;
  const copy = new Uint8Array(bytes.byteLength);
  copy.set(bytes);
  return copy.buffer;
}

export function bytesToHex(bytes: Uint8Array): string {
  let out = "";
  for (let i = 0; i < bytes.length; i += 1) {
    out += (bytes[i] ?? 0).toString(16).padStart(2, "0");
  }
  return out;
}

export function base64UrlEncode(bytes: Uint8Array): string {
  let binary = "";
  for (let i = 0; i < bytes.length; i += 1) {
    binary += String.fromCharCode(bytes[i] ?? 0);
  }
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
}

export function base64UrlDecode(text: string): Uint8Array | null {
  try {
    const normalized = text.replace(/-/g, "+").replace(/_/g, "/");
    const pad = normalized.length % 4 === 0 ? "" : "=".repeat(4 - (normalized.length % 4));
    const binary = atob(normalized + pad);
    const out = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i += 1) {
      out[i] = binary.charCodeAt(i);
    }
    return out;
  } catch {
    return null;
  }
}

export function timingSafeEqualBytes(a: Uint8Array, b: Uint8Array): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i += 1) {
    diff |= (a[i] ?? 0) ^ (b[i] ?? 0);
  }
  return diff === 0;
}

export async function sha256Hex(bytes: Uint8Array): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", toArrayBuffer(bytes));
  return bytesToHex(new Uint8Array(digest));
}

export function isValidSha256Hex(value: string): boolean {
  return /^[a-f0-9]{64}$/i.test(value);
}

async function importHmacKey(secret: string): Promise<CryptoKey> {
  return crypto.subtle.importKey(
    "raw",
    toArrayBuffer(encoder.encode(secret)),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign", "verify"],
  );
}

export const DEFAULT_CACHE_TOKEN_TTL_MS = 365 * 24 * 60 * 60 * 1000;

export async function mintCacheToken(secret: string, claims: CacheTokenClaims): Promise<string> {
  if (!secret.trim()) throw new Error("Missing cache token signing material");
  const normalized: CacheTokenClaims = {
    ...claims,
    exp: typeof claims.exp === "number" && Number.isFinite(claims.exp) ? claims.exp : Date.now() + DEFAULT_CACHE_TOKEN_TTL_MS,
  };
  const payload = base64UrlEncode(encoder.encode(JSON.stringify(normalized)));
  const key = await importHmacKey(secret);
  const sig = new Uint8Array(await crypto.subtle.sign("HMAC", key, toArrayBuffer(encoder.encode(`vcc1.${payload}`))));
  return `vcc1.${payload}.${base64UrlEncode(sig)}`;
}

export async function verifyCacheToken(secret: string, token: string, nowMs: number): Promise<CachePrincipal | null> {
  if (!secret.trim()) return null;
  const parts = token.split(".");
  if (parts.length !== 3 || parts[0] !== "vcc1") return null;
  const payloadB64 = parts[1] ?? "";
  const sigB64 = parts[2] ?? "";
  const providedSig = base64UrlDecode(sigB64);
  if (providedSig === null) return null;
  const key = await importHmacKey(secret);
  const expectedSig = new Uint8Array(await crypto.subtle.sign("HMAC", key, toArrayBuffer(encoder.encode(`vcc1.${payloadB64}`))));
  if (!timingSafeEqualBytes(expectedSig, providedSig)) return null;
  const payloadBytes = base64UrlDecode(payloadB64);
  if (payloadBytes === null) return null;
  let parsed: unknown;
  try {
    parsed = JSON.parse(decoder.decode(payloadBytes));
  } catch {
    return null;
  }
  if (typeof parsed !== "object" || parsed === null) return null;
  const rec = parsed as Record<string, unknown>;
  if (typeof rec.exp !== "number" || !Number.isFinite(rec.exp) || nowMs >= rec.exp) return null;
  if (rec.kind === "platform") return { kind: "platform", actor: "Platform" };
  if (rec.kind === "sweeper") return { kind: "sweeper", actor: "Sweeper" };
  if (rec.projectId !== undefined && (typeof rec.projectId !== "string" || !rec.projectId.trim())) return null;
  if (rec.kind === "run") {
    if (typeof rec.orgId !== "string" || !rec.orgId.trim() || typeof rec.projectId !== "string") return null;
    const trusted = rec.trusted === true;
    return { kind: "run", orgId: rec.orgId, projectId: rec.projectId, trusted, actor: trusted ? "TrustedRun" : "Run" };
  }
  if (rec.kind === "org") {
    if (typeof rec.orgId !== "string" || !rec.orgId.trim()) return null;
    const trusted = rec.trusted === true;
    const projectId = rec.projectId;
    return { kind: "org", orgId: rec.orgId, ...(projectId !== undefined ? { projectId } : {}), trusted, actor: trusted ? "TrustedRun" : "Run" };
  }
  return null;
}

interface Ed25519Jwk {
  readonly alg?: string;
  readonly kty?: string;
  readonly crv?: string;
  readonly x?: string;
  readonly d?: string;
  readonly key_ops?: string[];
  readonly ext?: boolean;
}

interface Ed25519KeyPair {
  readonly privateKey: CryptoKey;
  readonly publicKey: CryptoKey;
}

export async function generateEd25519KeyPair(): Promise<{ readonly privateKeyJwk: string; readonly publicKeyJwk: string }> {
  const pair = (await crypto.subtle.generateKey({ name: "Ed25519" }, true, ["sign", "verify"])) as unknown as Ed25519KeyPair;
  const privateJwk = await crypto.subtle.exportKey("jwk", pair.privateKey);
  const publicJwk = await crypto.subtle.exportKey("jwk", pair.publicKey);
  return {
    privateKeyJwk: JSON.stringify(privateJwk),
    publicKeyJwk: JSON.stringify(publicJwk),
  };
}

function pemToBytes(pem: string): Uint8Array {
  const body = pem
    .replace(/-----BEGIN [A-Z0-9 ]+-----/g, "")
    .replace(/-----END [A-Z0-9 ]+-----/g, "")
    .replace(/\s+/g, "");
  const binary = atob(body);
  const out = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    out[i] = binary.charCodeAt(i);
  }
  return out;
}

async function importEd25519PrivateKey(raw: string): Promise<CryptoKey> {
  const trimmed = raw.trim();
  if (trimmed.startsWith("{")) {
    const jwk = JSON.parse(trimmed) as Ed25519Jwk;
    const key = jwk.alg === "Ed25519" ? { ...jwk, alg: undefined } : jwk;
    return crypto.subtle.importKey("jwk", key, { name: "Ed25519" }, false, ["sign"]);
  }
  return crypto.subtle.importKey("pkcs8", toArrayBuffer(pemToBytes(trimmed)), { name: "Ed25519" }, false, ["sign"]);
}

async function importEd25519PublicKey(raw: string): Promise<CryptoKey> {
  const trimmed = raw.trim();
  if (trimmed.startsWith("{")) {
    const jwk = JSON.parse(trimmed) as Ed25519Jwk;
    const publicOnly: Ed25519Jwk = { kty: jwk.kty, crv: jwk.crv, x: jwk.x, key_ops: ["verify"], ext: true };
    return crypto.subtle.importKey("jwk", publicOnly, { name: "Ed25519" }, false, ["verify"]);
  }
  return crypto.subtle.importKey("spki", toArrayBuffer(pemToBytes(trimmed)), { name: "Ed25519" }, false, ["verify"]);
}

export function canonicalManifestPayload(fields: {
  readonly namespace: string;
  readonly key: string;
  readonly kind: CacheKind;
  readonly sha256: string;
  readonly sizeBytes: number;
  readonly orgId: string | null;
  readonly projectId: string | null;
  readonly createdAtMs: number;
}): string {
  return JSON.stringify({
    createdAtMs: fields.createdAtMs,
    key: fields.key,
    kind: fields.kind,
    namespace: fields.namespace,
    orgId: fields.orgId,
    projectId: fields.projectId,
    sha256: fields.sha256,
    sizeBytes: fields.sizeBytes,
    v: 1,
  });
}

export async function signTrustedManifest(privateKeyRaw: string, payload: string): Promise<string> {
  const key = await importEd25519PrivateKey(privateKeyRaw);
  const sig = await crypto.subtle.sign({ name: "Ed25519" }, key, toArrayBuffer(encoder.encode(payload)));
  return base64UrlEncode(new Uint8Array(sig));
}

export async function verifyTrustedManifest(verifyKeyRaw: string, payload: string, signatureB64Url: string): Promise<boolean> {
  const sigBytes = base64UrlDecode(signatureB64Url);
  if (sigBytes === null) return false;
  try {
    const key = await importEd25519PublicKey(verifyKeyRaw);
    return await crypto.subtle.verify({ name: "Ed25519" }, key, toArrayBuffer(sigBytes), toArrayBuffer(encoder.encode(payload)));
  } catch {
    return false;
  }
}
