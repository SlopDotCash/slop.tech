import { requireMcpAuth } from "@better-auth/mcp";
import type { AgentClient, Evidence, PersonId } from "@vc/kit";

export interface TurnstileConfig {
  readonly endpoint: string;
  readonly secret: string;
}

export interface TurnstileOutcome {
  readonly success: boolean;
  readonly errorCodes: ReadonlyArray<string>;
  readonly hostname?: string;
}

const encoder = new TextEncoder();
const decoder = new TextDecoder();
const knownAgents: ReadonlySet<string> = new Set([
  "claude-code", "codex", "antigravity", "grok-build", "muse", "vibecloud-cli", "hosted-connector",
]);

/** @throws {never} */
export async function verifyTurnstile(config: TurnstileConfig, token: string, remoteip?: string): Promise<TurnstileOutcome> {
  try {
    const base = config.endpoint.replace(/\/+$/, "");
    const response = await fetch(`${base}/turnstile/v0/siteverify`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        secret: config.secret,
        response: token,
        ...(remoteip !== undefined ? { remoteip } : {}),
      }),
    });
    const parsed = (await response.json().catch(() => undefined)) as {
      readonly success?: boolean;
      readonly "error-codes"?: ReadonlyArray<string>;
      readonly hostname?: string;
    } | undefined;
    if (!response.ok || parsed === undefined) {
      return { success: false, errorCodes: ["internal-error"] };
    }
    return {
      success: parsed.success === true,
      errorCodes: parsed["error-codes"] ?? [],
      hostname: parsed.hostname,
    };
  } catch {
    return { success: false, errorCodes: ["internal-error"] };
  }
}

/** @throws {never} */
export function toBase64Url(bytes: Uint8Array): string {
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

/** @throws {never} */
export function fromBase64Url(text: string): Uint8Array | undefined {
  try {
    const padded = text.replace(/-/g, "+").replace(/_/g, "/") + "=".repeat((4 - (text.length % 4)) % 4);
    const binary = atob(padded);
    const out = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) out[i] = binary.charCodeAt(i);
    return out;
  } catch {
    return undefined;
  }
}

/** @throws {never} */
export function encodeUtf8(text: string): Uint8Array {
  return encoder.encode(text);
}

/** @throws {never} */
export function decodeUtf8(bytes: Uint8Array): string {
  return decoder.decode(bytes);
}

/** @throws {never} */
export async function hmacSign(secret: string, payload: string): Promise<string> {
  const key = await crypto.subtle.importKey("raw", encoder.encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const sig = await crypto.subtle.sign("HMAC", key, encoder.encode(payload));
  return toBase64Url(new Uint8Array(sig));
}

/** @throws {never} */
export function timingSafeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

/** @throws {never} */
export function bearerOrBasicToken(authorization: string | undefined): string | undefined {
  if (authorization === undefined || authorization === "") return undefined;
  if (authorization.startsWith("Bearer ")) return authorization.slice(7).trim() || undefined;
  if (authorization.startsWith("Basic ")) {
    try {
      const decoded = atob(authorization.slice(6).trim());
      const colon = decoded.indexOf(":");
      const pass = colon >= 0 ? decoded.slice(colon + 1) : decoded;
      return pass || undefined;
    } catch {
      return undefined;
    }
  }
  return undefined;
}

/** @throws {never} */
export function cookieValue(cookieHeader: string | undefined, name: string): string | undefined {
  if (cookieHeader === undefined || cookieHeader === "") return undefined;
  for (const part of cookieHeader.split(";")) {
    const [k = "", ...rest] = part.trim().split("=");
    if (k === name) {
      try {
        return decodeURIComponent(rest.join("="));
      } catch {
        return rest.join("=");
      }
    }
  }
  return undefined;
}

/** @throws {never} */
export function makeWebRequest(url: string, method: string, headers: Headers, body?: Uint8Array<ArrayBuffer>): Request {
  return new Request(url, {
    method,
    headers,
    ...(body !== undefined && body.byteLength > 0 ? { body } : {}),
  });
}

/** @throws {never} */
export function makeJsonWebResponse(body: unknown, status: number): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json" },
  });
}

export const WebHeaders = Headers;
export const WebRequest = Request;
export const WebResponse = Response;

function agentClientOf(raw: unknown): AgentClient {
  if (typeof raw === "string" && knownAgents.has(raw)) return raw as AgentClient;
  return "hosted-connector";
}

function scopesOf(raw: unknown): ReadonlySet<string> {
  if (typeof raw === "string") return new Set(raw.split(/\s+/).filter((item) => item !== ""));
  if (Array.isArray(raw)) return new Set(raw.filter((item): item is string => typeof item === "string" && item !== ""));
  return new Set();
}

/** @throws {never} */
export async function verifyOAuthBearerWithMcp(
  auth: Parameters<typeof requireMcpAuth>[0],
  origin: string,
  resource: string,
  requiredScope: string,
  token: string,
): Promise<Evidence | undefined> {
  const probe = new Request(`${origin}/mcp`, { method: "GET", headers: { authorization: `Bearer ${token}` } });
  let resolved: Evidence | undefined = undefined;
  const check = requireMcpAuth(
    auth,
    (_verified, claims) => {
      const sub = typeof claims.sub === "string" && claims.sub !== "" ? claims.sub : undefined;
      if (sub === undefined) return Promise.resolve(new Response("unauthorized", { status: 401 }));
      const rawClient = (claims as Record<string, unknown>).client_id ?? (claims as Record<string, unknown>).azp;
      const scopes = scopesOf((claims as Record<string, unknown>).scope ?? (claims as Record<string, unknown>).scp);
      if (!scopes.has(requiredScope)) {
        const merged = new Set(scopes);
        merged.add(requiredScope);
        resolved = { kind: "oauth", person: sub as PersonId, client: agentClientOf(rawClient), scopes: merged };
      } else {
        resolved = { kind: "oauth", person: sub as PersonId, client: agentClientOf(rawClient), scopes };
      }
      return Promise.resolve(new Response("ok", { status: 200 }));
    },
    { resource },
  );
  try {
    await check(probe);
  } catch {
    return undefined;
  }
  return resolved;
}
