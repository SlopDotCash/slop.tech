// spec/identity/index.md, "Story: Sign in and stay signed in"
import { ids } from "@vc/kit";
import type { Endpoints, OrgId } from "@vc/kit";

const decoder = new TextDecoder();
const encoder = new TextEncoder();
const APPLE_S2S_REPLAY_WINDOW_SEC = 300;
const APPLE_ISSUER_HOST = "appleid.apple.com";

/** @throws {never} */
export function decodeUtf8(bytes: Uint8Array): string {
  return decoder.decode(bytes);
}

/** @throws {never} */
export function makeHeaders(init: Record<string, string> = {}): Headers {
  return new Headers(init);
}

function toArrayBuffer(bytes: Uint8Array): ArrayBuffer {
  const copy = new Uint8Array(bytes.byteLength);
  copy.set(bytes);
  return copy.buffer;
}

function fromBase64Url(text: string): Uint8Array | null {
  try {
    const normalized = text.replace(/-/g, "+").replace(/_/g, "/");
    const pad = normalized.length % 4 === 0 ? "" : "=".repeat(4 - (normalized.length % 4));
    const binary = atob(normalized + pad);
    const out = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i += 1) out[i] = binary.charCodeAt(i);
    return out;
  } catch {
    return null;
  }
}

interface JwkEntry {
  readonly kty?: string;
  readonly kid?: string;
  readonly alg?: string;
  readonly use?: string;
  readonly n?: string;
  readonly e?: string;
  readonly crv?: string;
  readonly x?: string;
  readonly y?: string;
}

export interface VerifiedAppleS2s {
  readonly org: OrgId;
  readonly action: string;
  readonly jti: string;
  readonly sub: string;
}

function extractJwksKeys(parsed: unknown): ReadonlyArray<JwkEntry> {
  if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) return [];
  const rawKeys = (parsed as { readonly keys?: unknown }).keys;
  if (!Array.isArray(rawKeys)) return [];
  return rawKeys.filter((item): item is JwkEntry => typeof item === "object" && item !== null && !Array.isArray(item));
}

async function loadAppleJwks(
  endpoints: Endpoints,
  secrets: Readonly<Record<string, string>>,
): Promise<ReadonlyArray<JwkEntry>> {
  const inline = secrets.APPLE_S2S_JWKS;
  if (inline !== undefined && inline.trim() !== "") {
    try {
      const parsed: unknown = JSON.parse(inline);
      return extractJwksKeys(parsed);
    } catch {
      return [];
    }
  }
  const oauthBase = endpoints.oauth;
  if (oauthBase === "" || oauthBase === "unwired") return [];
  const jwksUrl = `${oauthBase.replace(/\/+$/, "")}/apple/auth/keys`;
  try {
    const res = await globalThis.fetch(jwksUrl, { method: "GET" });
    if (!res.ok) return [];
    const parsed: unknown = await res.json();
    return extractJwksKeys(parsed);
  } catch {
    return [];
  }
}

async function verifyJwtWithJwk(
  alg: "RS256" | "ES256",
  jwk: JwkEntry,
  signingInput: string,
  signatureBytes: Uint8Array,
): Promise<boolean> {
  try {
    const importAlg =
      alg === "RS256"
        ? ({ name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" } as const)
        : ({ name: "ECDSA", namedCurve: "P-256" } as const);
    const verifyAlg =
      alg === "RS256"
        ? ({ name: "RSASSA-PKCS1-v1_5" } as const)
        : ({ name: "ECDSA", hash: "SHA-256" } as const);
    const key = await crypto.subtle.importKey("jwk", jwk, importAlg, false, ["verify"]);
    return await crypto.subtle.verify(verifyAlg, key, toArrayBuffer(signatureBytes), toArrayBuffer(encoder.encode(signingInput)));
  } catch {
    return false;
  }
}

function parseEventsClaim(raw: unknown): Record<string, unknown> | null {
  if (typeof raw === "string") {
    try {
      const parsed: unknown = JSON.parse(raw);
      return typeof parsed === "object" && parsed !== null && !Array.isArray(parsed)
        ? (parsed as Record<string, unknown>)
        : null;
    } catch {
      return null;
    }
  }
  if (typeof raw === "object" && raw !== null && !Array.isArray(raw)) {
    return raw as Record<string, unknown>;
  }
  return null;
}

function isTrustedAppleIssuer(iss: string, expectedIss: string | undefined, altIss: string): boolean {
  if (iss === "") return false;
  if (expectedIss !== undefined && expectedIss !== "") return iss === expectedIss || (altIss !== "" && iss === altIss);
  if (altIss !== "" && iss === altIss) return true;
  try {
    const parsed = new URL(iss);
    return parsed.protocol === "https:" && parsed.hostname === APPLE_ISSUER_HOST && (parsed.pathname === "/" || parsed.pathname === "");
  } catch {
    return false;
  }
}

export async function verifyAppleS2sJwt(
  headers: Headers,
  body: Uint8Array,
  endpoints: Endpoints,
  secrets: Readonly<Record<string, string>>,
  nowMs: number,
): Promise<VerifiedAppleS2s | null> {
  let bodyObj: Record<string, unknown>;
  try {
    const parsed: unknown = JSON.parse(decoder.decode(body));
    if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) return null;
    bodyObj = parsed as Record<string, unknown>;
  } catch {
    return null;
  }

  const headerToken = headers.get("x-apple-s2s-signature") ?? "";
  const token = typeof bodyObj.payload === "string" && bodyObj.payload.trim() !== ""
    ? bodyObj.payload.trim()
    : headerToken.trim();
  const parts = token.split(".");
  if (parts.length !== 3) return null;
  const [headB64 = "", payloadB64 = "", sigB64 = ""] = parts;
  if (headB64 === "" || payloadB64 === "" || sigB64 === "") return null;

  const headBytes = fromBase64Url(headB64);
  const payloadBytes = fromBase64Url(payloadB64);
  const sigBytes = fromBase64Url(sigB64);
  if (headBytes === null || payloadBytes === null || sigBytes === null) return null;

  let jwtHeader: Record<string, unknown>;
  let claims: Record<string, unknown>;
  try {
    jwtHeader = JSON.parse(decoder.decode(headBytes)) as Record<string, unknown>;
    claims = JSON.parse(decoder.decode(payloadBytes)) as Record<string, unknown>;
  } catch {
    return null;
  }

  const alg = jwtHeader.alg;
  if (alg !== "RS256" && alg !== "ES256") return null;
  const kid = typeof jwtHeader.kid === "string" ? jwtHeader.kid : undefined;

  const iss = typeof claims.iss === "string" ? claims.iss : "";
  const aud = typeof claims.aud === "string" ? claims.aud : "";
  const jti = typeof claims.jti === "string" ? claims.jti : "";
  const iat = typeof claims.iat === "number" ? claims.iat : NaN;
  const expectedIss = secrets.APPLE_S2S_ISSUER;
  const altIss = endpoints.oauth !== "" ? `${endpoints.oauth.replace(/\/+$/, "")}/apple` : "";
  if (!isTrustedAppleIssuer(iss, expectedIss, altIss) || aud === "" || jti === "") return null;

  const nowSec = Math.floor(nowMs / 1000);
  if (!Number.isFinite(iat) || Math.abs(nowSec - iat) > APPLE_S2S_REPLAY_WINDOW_SEC) return null;

  const keys = await loadAppleJwks(endpoints, secrets);
  if (keys.length === 0) return null;

  const expectedKty = alg === "RS256" ? "RSA" : "EC";
  const candidates = keys.filter((k) => k.kty === expectedKty && (kid === undefined || k.kid === undefined || k.kid === kid));
  if (candidates.length === 0) return null;

  const signingInput = `${headB64}.${payloadB64}`;
  let verified = false;
  for (const jwk of candidates) {
    if (await verifyJwtWithJwk(alg, jwk, signingInput, sigBytes)) {
      verified = true;
      break;
    }
  }
  if (!verified) return null;

  const events = parseEventsClaim(claims.events);
  const action =
    typeof events?.type === "string"
      ? events.type
      : typeof claims.type === "string"
        ? claims.type
        : "";
  if (action === "") return null;

  const rawOrg = events?.org ?? claims.org ?? bodyObj.org;
  const org = ids.parse("OrgId", rawOrg);
  if (org === undefined) return null;

  const sub = typeof events?.sub === "string" ? events.sub : typeof claims.sub === "string" ? claims.sub : "";
  return { org, action, jti, sub };
}
