// spec/web/index.md, "Story: Choose what I see"; spec/builds/index.md, "Story: Download the app's code"
export interface Copy {
  readonly blob: Blob
  readonly name: string
}

export interface CodeFile {
  readonly path: string
  readonly base64: string
}

const crcTable = Uint32Array.from({ length: 256 }, (_, n) => {
  let c = n
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1
  return c >>> 0
})

function crcOf(bytes: Uint8Array): number {
  let c = 0xffffffff
  for (const byte of bytes) c = (crcTable[(c ^ byte) & 0xff] ?? 0) ^ (c >>> 8)
  return (c ^ 0xffffffff) >>> 0
}

function bytesOf(base64: string): Uint8Array<ArrayBuffer> {
  return Uint8Array.from(atob(base64), (char) => char.charCodeAt(0))
}

function record(size: number, fill: (view: DataView) => void): Uint8Array<ArrayBuffer> {
  const bytes = new Uint8Array(size)
  fill(new DataView(bytes.buffer))
  return bytes
}

const utf8Names = 0x0800
const firstDay = 0x0021

/** @throws {never} */
export function jsonCopy(value: unknown, name: string): Copy {
  return { blob: new Blob([JSON.stringify(value, null, 2)], { type: "application/json" }), name: `${name}.json` }
}

/** @throws {DOMException} */
export function zipCopy(folder: string, files: ReadonlyArray<CodeFile>): Copy {
  const parts: Array<Uint8Array<ArrayBuffer>> = []
  const central: Array<Uint8Array<ArrayBuffer>> = []
  let offset = 0
  for (const file of files) {
    const name = new TextEncoder().encode(`${folder}/${file.path}`)
    const data = bytesOf(file.base64)
    const crc = crcOf(data)
    const local = record(30, (view) => {
      view.setUint32(0, 0x04034b50, true)
      view.setUint16(4, 20, true)
      view.setUint16(6, utf8Names, true)
      view.setUint16(12, firstDay, true)
      view.setUint32(14, crc, true)
      view.setUint32(18, data.length, true)
      view.setUint32(22, data.length, true)
      view.setUint16(26, name.length, true)
    })
    central.push(record(46, (view) => {
      view.setUint32(0, 0x02014b50, true)
      view.setUint16(4, 20, true)
      view.setUint16(6, 20, true)
      view.setUint16(8, utf8Names, true)
      view.setUint16(14, firstDay, true)
      view.setUint32(16, crc, true)
      view.setUint32(20, data.length, true)
      view.setUint32(24, data.length, true)
      view.setUint16(28, name.length, true)
      view.setUint32(42, offset, true)
    }), name)
    parts.push(local, name, data)
    offset += local.length + name.length + data.length
  }
  const size = central.reduce((sum, part) => sum + part.length, 0)
  const end = record(22, (view) => {
    view.setUint32(0, 0x06054b50, true)
    view.setUint16(8, files.length, true)
    view.setUint16(10, files.length, true)
    view.setUint32(12, size, true)
    view.setUint32(16, offset, true)
  })
  return { blob: new Blob([...parts, ...central, end], { type: "application/zip" }), name: `${folder}.zip` }
}
