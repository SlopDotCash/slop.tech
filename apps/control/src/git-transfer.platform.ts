// spec/projects/index.md, "A builder turns the mirror to their own GitHub on and off, and a mirrored project is reviewed there"
import { createHash } from "node:crypto";
import { inflateSync } from "node:zlib";
import { fetchWithoutRedirect } from "@vc/kit";

interface Remote {
  readonly url: string;
  readonly authorization: string;
}

interface Advertisement {
  readonly refs: ReadonlyMap<string, string>;
  readonly capabilities: ReadonlySet<string>;
}

interface Transfer {
  readonly ref: string;
  readonly sha: string;
  readonly old: string;
  readonly pack: Uint8Array;
}

interface PackedObject {
  readonly offset: number;
  readonly kind: number;
  readonly body: Uint8Array;
  readonly base?: string | number;
}

interface GitObject {
  readonly kind: number;
  readonly body: Uint8Array;
}

interface Inflated {
  readonly buffer: Uint8Array;
  readonly engine: { readonly bytesWritten: number };
}

const encoder = new TextEncoder();
const decoder = new TextDecoder();
const zero = "0".repeat(40);
const shaPattern = /^[0-9a-f]{40}$/;
const packLimit = 16 * 1024 * 1024;
const expandedLimit = 32 * 1024 * 1024;
const metadataLimit = 1024 * 1024;
const objectNames = ["", "commit", "tree", "blob", "tag"];

class TransferError extends Error {}

/** @throws {never} */
export function transferReason(error: unknown): string {
  return error instanceof TransferError ? error.message : "Git transfer failed. Retry after checking repository access and availability.";
}

function refuse(reason: string): never {
  throw new TransferError(reason);
}

export function githubRemote(github: { readonly url: string; readonly token: string }, ref: string, sha: string, direction: "in" | "out"): Remote {
  const url = URL.parse(github.url);
  const local = url !== null && ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname);
  if (!url || url.username || url.password || url.search || url.hash ||
      !(url.origin === "https://github.com" || (local && ["http:", "https:"].includes(url.protocol))) ||
      !/^\/(?:[A-Za-z0-9_-]+\/)*[A-Za-z0-9_.-]+\.git$/.test(url.pathname) ||
      url.pathname.split("/").some((part) => part === "." || part === "..") ||
      (!local && url.pathname.split("/").length !== 3) || url.href !== github.url ||
      !github.token || /[^\x21-\x7e]/.test(github.token)) refuse("Invalid GitHub transfer destination or credential.");
  if (!shaPattern.test(sha) || sha === zero || !["in", "out"].includes(direction) ||
      !ref.startsWith("refs/heads/") || ref.length > 1024 ||
      hasControlOrSpace(ref) || /[~^:?*[\\]/.test(ref) || ref.includes("..") || ref.includes("@{") ||
      ref.split("/").some((part) => !part || part.startsWith(".") || part.endsWith(".lock")) || ref.endsWith(".") ||
      (direction === "in" && ref !== "refs/heads/main") ||
      (direction === "out" && !ref.startsWith("refs/heads/thread/"))) refuse("Invalid Git transfer ref or commit.");
  return { url: url.href, authorization: `Basic ${btoa(`x-access-token:${github.token}`)}` };
}

function hasControlOrSpace(text: string): boolean {
  return [...text].some((character) => character.charCodeAt(0) <= 32 || character.charCodeAt(0) === 127);
}

function join(chunks: readonly Uint8Array[]): Uint8Array<ArrayBuffer> {
  const size = chunks.reduce((sum, bytes) => sum + bytes.length, 0);
  const bytes = new Uint8Array(size);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.length;
  }
  return bytes;
}

function packet(text: string): Uint8Array {
  const bytes = encoder.encode(text);
  return join([encoder.encode((bytes.length + 4).toString(16).padStart(4, "0")), bytes]);
}

function readPacket(bytes: Uint8Array, at: number): { readonly body: Uint8Array; readonly next: number; readonly flush: boolean } {
  const prefix = decoder.decode(bytes.subarray(at, at + 4));
  if (!/^[0-9a-fA-F]{4}$/.test(prefix)) refuse("Malformed Git packet length.");
  const length = Number.parseInt(prefix, 16);
  if (length === 0) return { body: bytes.subarray(at + 4, at + 4), next: at + 4, flush: true };
  if (length < 4 || length > 65520 || at + length > bytes.length) refuse("Truncated or invalid Git packet.");
  return { body: bytes.subarray(at + 4, at + length), next: at + length, flush: false };
}

async function request(remote: Remote, service: string, body?: Uint8Array): Promise<Uint8Array> {
  const advertise = body === undefined;
  const expected = `application/x-${service}-${advertise ? "advertisement" : "result"}`;
  const response = await fetchWithoutRedirect(`${remote.url.replace(/\/$/, "")}/${advertise ? `info/refs?service=${service}` : service}`, {
    method: advertise ? "GET" : "POST",
    headers: {
      authorization: remote.authorization,
      "git-protocol": "version=0",
      accept: expected,
      ...(advertise ? {} : { "content-type": `application/x-${service}-request` }),
    },
    ...(body === undefined ? {} : { body: new Uint8Array(body) }),
    signal: AbortSignal.timeout(60_000),
  });
  const reader: ReadableStreamDefaultReader<Uint8Array> | undefined = response.body?.getReader();
  try {
    if (!response.ok) refuse(`Git ${service} refused the request (HTTP ${response.status}).`);
    if (response.headers.get("content-type")?.split(";")[0].trim() !== expected || !reader) refuse("Unexpected Git HTTP response.");
    const limit = advertise || service === "git-receive-pack" ? metadataLimit : packLimit;
    const chunks: Uint8Array[] = [];
    let size = 0;
    for (;;) {
      const next = await reader.read();
      if (next.done) break;
      size += next.value.length;
      if (size > limit) refuse("Git transfer exceeds the in-process size limit.");
      chunks.push(next.value);
    }
    return join(chunks);
  } finally {
    await reader?.cancel().catch(() => undefined);
  }
}

async function advertise(remote: Remote, service: string): Promise<Advertisement> {
  const bytes = await request(remote, service);
  const header = readPacket(bytes, 0);
  if (decoder.decode(header.body) !== `# service=${service}\n` || !readPacket(bytes, header.next).flush) refuse("Invalid Git service advertisement.");
  let at = header.next + 4;
  const refs = new Map<string, string>();
  let capabilities = new Set<string>();
  let first = true;
  for (;;) {
    const line = readPacket(bytes, at);
    at = line.next;
    if (line.flush) {
      if (at !== bytes.length) refuse("Trailing data in Git advertisement.");
      break;
    }
    const [entry, caps, ...extra] = decoder.decode(line.body).replace(/\n$/, "").split("\0");
    if (extra.length || (!first && caps !== undefined)) refuse("Malformed Git capabilities.");
    if (caps !== undefined) capabilities = new Set(caps.split(" ").filter(Boolean));
    first = false;
    const match = /^([0-9a-f]{40}) (.+)$/.exec(entry);
    if (!match || hasControlOrSpace(match[2]) || refs.has(match[2])) refuse("Malformed or duplicate Git ref advertisement.");
    if (match[1] === zero) {
      if (match[2] !== "capabilities^{}") refuse("Invalid zero Git ref.");
    } else refs.set(match[2], match[1]);
  }
  if ([...capabilities].some((cap) => cap.startsWith("object-format=") && cap !== "object-format=sha1")) refuse("Unsupported Git object format.");
  return { refs, capabilities };
}

function packFrom(bytes: Uint8Array, sideband: boolean): Uint8Array {
  const ack = readPacket(bytes, 0);
  if (decoder.decode(ack.body) !== "NAK\n") refuse("Unexpected Git fetch negotiation.");
  if (!sideband) return bytes.subarray(ack.next);
  const chunks: Uint8Array[] = [];
  let at = ack.next;
  for (;;) {
    const line = readPacket(bytes, at);
    at = line.next;
    if (line.flush) {
      if (at !== bytes.length) refuse("Trailing Git sideband data.");
      return join(chunks);
    }
    if (line.body[0] === 1) chunks.push(line.body.subarray(1));
    else if (line.body[0] !== 2) refuse("Git fetch failed or returned an invalid sideband.");
  }
}

function delta(base: Uint8Array, bytes: Uint8Array, reserve: (size: number) => void): Uint8Array {
  let at = 0;
  const byte = () => {
    if (at >= bytes.length) refuse("Truncated Git delta.");
    return bytes[at++];
  };
  const integer = () => {
    let value = 0;
    let scale = 1;
    for (;;) {
      const part = byte();
      value += (part & 127) * scale;
      if (!Number.isSafeInteger(value)) refuse("Invalid Git delta size.");
      if (!(part & 128)) return value;
      scale *= 128;
    }
  };
  if (integer() !== base.length) refuse("Git delta base size mismatch.");
  const size = integer();
  reserve(size);
  const output = new Uint8Array(size);
  let out = 0;
  while (at < bytes.length) {
    const op = byte();
    if (op & 128) {
      let offset = 0;
      let length = 0;
      for (let i = 0; i < 4; i++) if (op & (1 << i)) offset += byte() * 2 ** (8 * i);
      for (let i = 0; i < 3; i++) if (op & (16 << i)) length += byte() * 2 ** (8 * i);
      if (length === 0) length = 65536;
      if (offset + length > base.length || out + length > size) refuse("Git delta copy is out of bounds.");
      output.set(base.subarray(offset, offset + length), out);
      out += length;
    } else {
      if (!op || at + op > bytes.length || out + op > size) refuse("Invalid Git delta insert.");
      output.set(bytes.subarray(at, at + op), out);
      at += op;
      out += op;
    }
  }
  if (out !== size) refuse("Git delta result size mismatch.");
  return output;
}

function objectsOf(pack: Uint8Array): ReadonlyMap<string, GitObject> {
  if (pack.length < 32 || decoder.decode(pack.subarray(0, 4)) !== "PACK") refuse("Missing Git pack.");
  const view = new DataView(pack.buffer, pack.byteOffset, pack.byteLength);
  if (![2, 3].includes(view.getUint32(4))) refuse("Unsupported Git pack version.");
  const end = pack.length - 20;
  if (createHash("sha1").update(pack.subarray(0, end)).digest("hex") !== hex(pack.subarray(end))) refuse("Git pack checksum mismatch.");
  const count = view.getUint32(8);
  if (count > 100_000) refuse("Too many objects in Git transfer.");
  let expanded = 0;
  const reserve = (size: number) => {
    expanded += size;
    if (!Number.isSafeInteger(size) || size < 0 || expanded > expandedLimit) refuse("Git objects exceed the in-process size limit.");
  };
  let at = 12;
  const byte = () => {
    if (at >= end) refuse("Truncated Git pack object.");
    return pack[at++];
  };
  const entries: PackedObject[] = [];
  const offsets = new Set<number>();
  for (let index = 0; index < count; index++) {
    const offset = at;
    let part = byte();
    const kind = (part >> 4) & 7;
    let size = part & 15;
    let scale = 16;
    while (part & 128) {
      part = byte();
      size += (part & 127) * scale;
      scale *= 128;
      if (!Number.isSafeInteger(size) || scale > Number.MAX_SAFE_INTEGER) refuse("Invalid Git pack object size.");
    }
    reserve(size);
    let base: string | number | undefined;
    if (kind === 6) {
      part = byte();
      let distance = part & 127;
      while (part & 128) {
        part = byte();
        distance = (distance + 1) * 128 + (part & 127);
        if (!Number.isSafeInteger(distance)) refuse("Invalid Git delta offset.");
      }
      base = offset - distance;
      if (!offsets.has(base)) refuse("Missing Git offset delta base.");
    } else if (kind === 7) {
      if (at + 20 > end) refuse("Truncated Git delta base.");
      base = hex(pack.subarray(at, at + 20));
      at += 20;
    } else if (kind < 1 || kind > 4) refuse("Invalid Git object type.");
    const inflated = inflateSync(pack.subarray(at, end), { info: true, maxOutputLength: Math.max(1, size) }) as unknown as Inflated;
    if (inflated.buffer.length !== size || !Number.isSafeInteger(inflated.engine.bytesWritten) || inflated.engine.bytesWritten <= 0) refuse("Invalid compressed Git object.");
    at += inflated.engine.bytesWritten;
    offsets.add(offset);
    entries.push({ offset, kind, body: inflated.buffer, base });
  }
  if (at !== end) refuse("Unexpected trailing Git pack objects.");
  const objects = new Map<string, GitObject>();
  const resolved = new Map<string | number, GitObject>();
  const waiting = new Map<string | number, PackedObject[]>();
  const queue: PackedObject[] = [];
  for (const entry of entries) {
    if (entry.base === undefined) queue.push(entry);
    else {
      const pending = waiting.get(entry.base) ?? [];
      pending.push(entry);
      waiting.set(entry.base, pending);
    }
  }
  for (let index = 0; index < queue.length; index++) {
    const entry = queue[index];
    const base = entry.base === undefined ? undefined : resolved.get(entry.base);
    if (entry.base !== undefined && !base) refuse("Unresolved Git delta base.");
    const object = base ? { kind: base.kind, body: delta(base.body, entry.body, reserve) } : entry;
    const sha = createHash("sha1").update(`${objectNames[object.kind]} ${object.body.length}\0`).update(object.body).digest("hex");
    objects.set(sha, object);
    for (const key of [sha, entry.offset]) {
      resolved.set(key, object);
      for (const dependent of waiting.get(key) ?? []) queue.push(dependent);
      waiting.delete(key);
    }
  }
  if (queue.length !== entries.length) refuse("Git pack has missing or cyclic delta bases.");
  return objects;
}

function hex(bytes: Uint8Array): string {
  return [...bytes].map((byte) => byte.toString(16).padStart(2, "0")).join("");
}

function verifyAncestry(pack: Uint8Array, sha: string, old: string): void {
  const objects = objectsOf(pack);
  const pending = [sha];
  const seen = new Set<string>();
  let found = old === zero;
  for (let next = pending.pop(); next !== undefined; next = pending.pop()) {
    if (seen.has(next)) continue;
    seen.add(next);
    const commit = objects.get(next);
    if (!commit || commit.kind !== 1) refuse("Git source did not supply the complete commit history.");
    if (next === old) found = true;
    let end = 0;
    while (end + 1 < commit.body.length && (commit.body[end] !== 10 || commit.body[end + 1] !== 10)) {
      if (++end > metadataLimit) refuse("Git commit headers exceed the in-process size limit.");
    }
    const text = decoder.decode(commit.body.subarray(0, end));
    if (end + 1 >= commit.body.length || !/^tree [0-9a-f]{40}\n/.test(text)) refuse("Malformed Git commit.");
    for (const line of text.split("\n")) {
      if (!line.startsWith("parent ")) continue;
      const parent = line.slice(7);
      if (!shaPattern.test(parent)) refuse("Malformed Git parent commit.");
      pending.push(parent);
    }
  }
  if (!found) refuse("Git destination has diverged or advanced; refusing a non-fast-forward transfer.");
}

export async function prepareTransfer(source: Remote, destination: Remote, ref: string, sha: string): Promise<Transfer | "stale" | "unchanged"> {
  const from = await advertise(source, "git-upload-pack");
  const sourceSha = from.refs.get(ref);
  if (!sourceSha) refuse("Git source ref is missing.");
  if (sourceSha !== sha) return "stale";
  const to = await advertise(destination, "git-receive-pack");
  const old = to.refs.get(ref) ?? zero;
  if (old === sha) return "unchanged";
  if (!to.capabilities.has("atomic") || !to.capabilities.has("report-status")) refuse("Git destination does not support atomic updates with status reports.");
  const capabilities = ["side-band-64k", "ofs-delta"].filter((cap) => from.capabilities.has(cap));
  const response = await request(source, "git-upload-pack", join([
    packet(`want ${sha}${capabilities.length ? ` ${capabilities.join(" ")}` : ""}\n`), encoder.encode("0000"), packet("done\n"),
  ]));
  const pack = packFrom(response, capabilities.includes("side-band-64k"));
  verifyAncestry(pack, sha, old);
  if ((await advertise(source, "git-upload-pack")).refs.get(ref) !== sha) return "stale";
  return { ref, sha, old, pack };
}

export async function pushTransfer(destination: Remote, transfer: Transfer): Promise<void> {
  const { old, sha, ref, pack } = transfer;
  const response = await request(destination, "git-receive-pack", join([
    packet(`${old} ${sha} ${ref}\0report-status atomic\n`), encoder.encode("0000"), pack,
  ]));
  const unpack = readPacket(response, 0);
  const status = readPacket(response, unpack.next);
  const end = readPacket(response, status.next);
  if (decoder.decode(unpack.body) !== "unpack ok\n" || decoder.decode(status.body) !== `ok ${ref}\n` || !end.flush || end.next !== response.length) {
    refuse("Git rejected or did not confirm the atomic ref update. Retry against the current destination.");
  }
}
