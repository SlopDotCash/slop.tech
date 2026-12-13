// spec/builds/index.md, "GitHub native execution keeps its authority and costs no Slop credits"
import { RunnerError, type NativeArtifact } from "./schemas.ts";

const invalid = (): never => { throw new RunnerError(409, "Invalid or changed GitHub artifact archive"); };
export const githubNativeArchive = {
  async json(response: Response): Promise<unknown> {
    const reader = response.body?.getReader();
    if (!reader) return invalid();
    const parts: Uint8Array[] = [];
    let size = 0;
    try {
      while (true) {
        const chunk = await reader.read();
        if (chunk.done) break;
        size += chunk.value.length;
        if (size > 1_048_576) return invalid();
        parts.push(chunk.value);
      }
    } finally { await reader.cancel(); }
    const zip = Buffer.concat(parts);
    let end = zip.length - 22;
    while (end >= Math.max(0, zip.length - 65557) && zip.readUInt32LE(end) !== 0x06054b50) end--;
    if (end < 0 || zip.readUInt16LE(end + 10) !== 1) return invalid();
    const directory = zip.readUInt32LE(end + 16);
    if (directory + 46 > end || zip.readUInt32LE(directory) !== 0x02014b50) return invalid();
    const local = zip.readUInt32LE(directory + 42);
    const compressed = zip.readUInt32LE(directory + 20);
    const uncompressed = zip.readUInt32LE(directory + 24);
    const method = zip.readUInt16LE(directory + 10);
    if (local + 30 > directory || zip.readUInt32LE(local) !== 0x04034b50 || uncompressed > 524288 || (zip.readUInt16LE(local + 6) & 1)) return invalid();
    const offset = local + 30 + zip.readUInt16LE(local + 26) + zip.readUInt16LE(local + 28);
    if (offset + compressed > directory) return invalid();
    const content = method === 0 ? zip.subarray(offset, offset + compressed) : method === 8
      ? (await import("node:zlib")).inflateRawSync(zip.subarray(offset, offset + compressed), { maxOutputLength: 524288 }) : invalid();
    if (content.length !== uncompressed) return invalid();
    return JSON.parse(content.toString("utf8"));
  },
  async stream(response: Response, file: NativeArtifact) {
    const reader = response.body?.getReader();
    if (!reader) return invalid();
    let buffered = new Uint8Array();
    async function take(size: number) {
      while (buffered.length < size) {
        const chunk = await reader!.read();
        if (chunk.done) return invalid();
        const joined = new Uint8Array(buffered.length + chunk.value.length);
        joined.set(buffered); joined.set(chunk.value, buffered.length); buffered = joined;
      }
      const result = buffered.slice(0, size);
      buffered = buffered.slice(size);
      return result;
    }
    let descriptor = false;
    try {
      const header = new DataView((await take(30)).buffer);
      if (header.getUint32(0, true) !== 0x04034b50 || header.getUint16(8, true) !== 0 || (header.getUint16(6, true) & 1)) return invalid();
      descriptor = !!(header.getUint16(6, true) & 8);
      if (!descriptor && (header.getUint32(18, true) !== file.size || header.getUint32(22, true) !== file.size)) return invalid();
      const name = new TextDecoder().decode(await take(header.getUint16(26, true)));
      if (name !== file.name) return invalid();
      await take(header.getUint16(28, true));
    } catch (error) { await reader.cancel(); throw error; }
    const digest = (await import("node:crypto")).createHash("sha256");
    let remaining = file.size;
    const body = new ReadableStream<Uint8Array>({
      async pull(controller) {
        try {
          if (remaining === 0) {
            if (digest.digest("hex") !== file.sha256) return invalid();
            if (descriptor) {
              const end = new DataView((await take(16)).buffer);
              if (end.getUint32(0, true) !== 0x08074b50 || end.getUint32(8, true) !== file.size || end.getUint32(12, true) !== file.size) return invalid();
            }
            await reader.cancel(); controller.close(); return;
          }
          const chunk = await take(Math.min(remaining, 65536));
          remaining -= chunk.length; digest.update(chunk); controller.enqueue(chunk);
        } catch (error) { await reader.cancel(); controller.error(error); }
      },
      cancel: () => reader.cancel(),
    });
    return { body, sha256: file.sha256, size: file.size };
  },
};
