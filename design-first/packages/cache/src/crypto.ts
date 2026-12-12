const encoder = new TextEncoder();

interface SubtleLike {
  digest(algorithm: string, data: Uint8Array): Promise<ArrayBuffer>;
  importKey(
    format: "raw",
    keyData: Uint8Array,
    algorithm: { readonly name: "Ed25519" } | { readonly name: "HMAC"; readonly hash: "SHA-256" },
    extractable: boolean,
    keyUsages: ReadonlyArray<string>,
  ): Promise<unknown>;
  sign(
    algorithm: { readonly name: "HMAC" } | { readonly name: "Ed25519" },
    key: unknown,
    data: Uint8Array,
  ): Promise<ArrayBuffer>;
  verify(
    algorithm: { readonly name: "Ed25519" } | { readonly name: "HMAC" },
    key: unknown,
    signature: Uint8Array,
    data: Uint8Array,
  ): Promise<boolean>;
}

function getSubtle(): SubtleLike {
  return (globalThis.crypto as unknown as { readonly subtle: SubtleLike }).subtle;
}

/** @throws {never} */
export function bytesToHex(bytes: Uint8Array): string {
  let out = "";
  for (let i = 0; i < bytes.length; i++) {
    out += (bytes[i] ?? 0).toString(16).padStart(2, "0");
  }
  return out;
}

/** @throws {never} */
export function hexToBytes(hex: string): Uint8Array | undefined {
  if (hex.length % 2 !== 0 || !/^[0-9a-fA-F]*$/.test(hex)) return undefined;
  const out = new Uint8Array(hex.length / 2);
  for (let i = 0; i < out.length; i++) {
    out[i] = Number.parseInt(hex.slice(i * 2, i * 2 + 2), 16);
  }
  return out;
}

/** @throws {never} */
export function base64UrlDecode(text: string): Uint8Array | undefined {
  try {
    const padded = text.replace(/-/g, "+").replace(/_/g, "/") + "===".slice((text.length + 3) % 4);
    const bin = globalThis.atob(padded);
    const out = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
    return out;
  } catch {
    return undefined;
  }
}

export async function sha256Hex(data: Uint8Array | string): Promise<string> {
  const bytes = typeof data === "string" ? encoder.encode(data) : data;
  const digest = await getSubtle().digest("SHA-256", bytes);
  return bytesToHex(new Uint8Array(digest));
}

/** @throws {never} */
export function hashToInt(hex: string): number {
  const slice = hex.slice(0, 8);
  const parsed = Number.parseInt(slice, 16);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : 1;
}

export interface TrustedManifestPayload {
  readonly namespace: string;
  readonly kind: string;
  readonly hash: string;
  readonly sha256: string;
  readonly sizeBytes: number;
  readonly writer: string;
  readonly signedAt: number;
}

/** @throws {never} */
export function canonicalManifestPayload(manifest: TrustedManifestPayload): string {
  return [
    "vibecloud-cache-manifest-v1",
    manifest.namespace,
    manifest.kind,
    manifest.hash,
    manifest.sha256,
    String(manifest.sizeBytes),
    manifest.writer,
    String(manifest.signedAt),
  ].join("\n");
}

export async function verifyTrustedManifest(
  manifest: TrustedManifestPayload,
  signatureBase64Url: string | null,
  publicKeyBase64Url: string | undefined,
): Promise<boolean> {
  if (manifest.writer !== "TrustedRun" || !signatureBase64Url || !publicKeyBase64Url) return false;
  const sig = base64UrlDecode(signatureBase64Url);
  const pub = base64UrlDecode(publicKeyBase64Url);
  if (sig === undefined || pub === undefined) return false;
  try {
    const key = await getSubtle().importKey("raw", pub, { name: "Ed25519" }, false, ["verify"]);
    const payload = encoder.encode(canonicalManifestPayload(manifest));
    return await getSubtle().verify({ name: "Ed25519" }, key, sig, payload);
  } catch {
    return false;
  }
}
