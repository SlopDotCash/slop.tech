// spec/web/index.md, "Story: Choose what I see"; spec/builds/index.md, "Story: Download the app's code"
import type { AppFile } from "@vc/kit"
import { zipSync } from "fflate"

export interface Copy {
  readonly blob: Blob
  readonly name: string
}

/** @throws {never} */
export function jsonCopy(value: unknown, name: string): Copy {
  return { blob: new Blob([JSON.stringify(value, null, 2)], { type: "application/json" }), name: `${name}.json` }
}

/** @throws {Error | DOMException} */
export function archiveFiles(folder: string, files: ReadonlyArray<AppFile>): Record<string, Uint8Array> {
  if (folder.includes("/")) throw new Error("Invalid archive folder")
  const entries: Record<string, Uint8Array> = {}
  for (const file of files) {
    const path = `${folder}/${file.path}`
    if (/[\\:\p{Cc}]/u.test(path) || path.split("/").some((part) => part === "" || part === "." || part === "..") || Object.hasOwn(entries, path)) throw new Error("Invalid archive path")
    entries[path] = Uint8Array.from(atob(file.base64), (byte) => byte.charCodeAt(0))
  }
  return entries
}

/** @throws {Error} */
export function zipCopy(name: string, files: Record<string, Uint8Array>): Copy {
  const blob = new Blob([new Uint8Array(zipSync(files, { level: 0 }))], { type: "application/zip" })
  return { name: `${name}.zip`, blob }
}
