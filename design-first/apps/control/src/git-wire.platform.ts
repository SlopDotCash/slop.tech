// spec/projects/index.md, "Story: Use GitHub as the source of truth"
const decoder = new TextDecoder();

export function concatBytes(chunks: ReadonlyArray<Uint8Array>): Uint8Array {
  let total = 0;
  for (const chunk of chunks) total += chunk.byteLength;
  const out = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    out.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return out;
}

export function parsePktLines(bytes: Uint8Array): { readonly lines: ReadonlyArray<Uint8Array>; readonly flushed: boolean } {
  const lines: Array<Uint8Array> = [];
  let at = 0;
  while (at + 4 <= bytes.byteLength) {
    const size = Number.parseInt(decoder.decode(bytes.subarray(at, at + 4)), 16);
    if (Number.isNaN(size)) return { lines, flushed: false };
    if (size === 0) return { lines, flushed: true };
    if (size < 4 || at + size > bytes.byteLength) return { lines, flushed: false };
    lines.push(bytes.subarray(at + 4, at + size));
    at += size;
  }
  return { lines, flushed: false };
}

export function parseReport(body: Uint8Array): { readonly unpacked: boolean; readonly statuses: ReadonlyArray<string> } {
  const { lines } = parsePktLines(body);
  const sideband = lines.length > 0 && (lines[0]?.[0] ?? 4) <= 3;
  const report = sideband
    ? parsePktLines(concatBytes(lines.filter((line) => line[0] === 1).map((line) => line.subarray(1)))).lines
    : lines;
  const text = report.map((line) => decoder.decode(line).trim());
  return { unpacked: text.includes("unpack ok"), statuses: text.filter((line) => line.startsWith("ok ") || line.startsWith("ng ")) };
}

export function allPktLines(bytes: Uint8Array): ReadonlyArray<Uint8Array> {
  const lines: Array<Uint8Array> = [];
  let at = 0;
  while (at + 4 <= bytes.byteLength) {
    const size = Number.parseInt(decoder.decode(bytes.subarray(at, at + 4)), 16);
    if (Number.isNaN(size)) break;
    if (size === 0) {
      at += 4;
      continue;
    }
    if (size < 4 || at + size > bytes.byteLength) break;
    lines.push(bytes.subarray(at + 4, at + size));
    at += size;
  }
  return lines;
}
