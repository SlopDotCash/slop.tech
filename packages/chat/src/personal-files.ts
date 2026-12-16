// spec/chat/index.md, "Story: Talk to one chat per project"
import type { ApiChecks } from "@vc/kit"
import { fileChoicesAgree, offerPersonalFile } from "../gen/chat.ts"

type Checks = typeof ApiChecks.Type
export type PersonalFile = { readonly path: string; readonly status: number; readonly prior: number; readonly selected: number }

const storage = "server/personal.mjs"
const resources = "server/resources.json"
const cookie = "__Host-app-session"
const declaration = JSON.stringify({ sessionCookie: cookie, buckets: ["UPLOADS"] })

function supported(method: string, results: Set<number>) {
  const success = [...results].filter(code => code < 300)
  if (success.length !== 1) return false
  if (method === "GET" || method === "DELETE") return success[0] === (method === "GET" ? 200 : 204) &&
    [...results].every(code => code === success[0] || code === 401 || code === 404)
  return (method === "PUT" || method === "POST") && [200, 201, 204].includes(success[0]) &&
    [...results].every(code => code === success[0] || [400, 401, 413].includes(code))
}

/** @throws {never} */
export function personalPaths(checks: Checks, group: readonly string[], earlier: readonly string[], sources: readonly string[]) {
  const paths = new Map<string, PersonalFile>()
  for (const path of new Set(group.map(name => name.split(" ")[1]))) {
    const entries = checks.filter(check => check.path === path)
    const methods = [...new Set(entries.map(row => row.method))]
    const supportedAll = methods.every(method => supported(method, new Set(entries.filter(row => row.method === method).map(row => row.status))))
    if (!offerPersonalFile(path.split(":").length - 1, methods.filter(method => method === "GET").length,
      methods.filter(method => method === "POST" || method === "PUT").length, supportedAll)) continue
    const prior = earlier.filter(route => route.endsWith(" " + path))
    const selected = prior.filter(name => sources.some(code => code.includes("\n  " + JSON.stringify(name) + ": personal(")))
    for (const row of entries) {
      const route = row.method + " " + path
      if (row.status < 300 && group.includes(route)) paths.set(route, { path, status: row.status, prior: prior.length, selected: selected.length })
    }
  }
  return paths
}

/** @throws {never} */
export function fileConflict(requested: readonly string[], paths?: ReadonlyMap<string, PersonalFile>) {
  if (!paths) return requested.length ? requested[0] : undefined
  const selected = new Set(requested)
  for (const row of paths.values()) {
    const group = [...paths].filter(([, candidate]) => candidate.path === row.path)
    if (!fileChoicesAgree(group.length, group.filter(([name]) => selected.has(name)).length, row.prior, row.selected)) return row.path
  }
}

/** @throws {never} */
export function personalHandler(name: string, file: PersonalFile) {
  return "  " + JSON.stringify(name) + ": personal(" + JSON.stringify(file.path) + ", " + file.status + ")"
}

/** @throws {never} */
export function privateStore(files: Readonly<Record<string, string>>) {
  return files[storage] === code && files[resources] === declaration
}

/** @throws {never} */
export function storageFiles(personal: boolean) {
  return personal ? [{ path: resources, content: declaration }, { path: storage, content: code }]
    : [{ path: resources, content: JSON.stringify({ sessionCookie: cookie }) }]
}

export const personalGuide = [
  'For private binary files owned by one signed-in member, choose {"privateFile":true} instead of JavaScript for ALL methods at the same eligible path. Only choose it for personal uploads and downloads. Ordinary routes need JavaScript.',
  'Use a stable member ID that can never be reassigned. For SQLite registrations use INTEGER PRIMARY KEY AUTOINCREMENT. Storage and session declarations are automatic. The browser sends the file bytes as the entire PUT or POST body with Content-Type application/octet-stream. The limit is 8 MiB. GET downloads those bytes. DELETE removes them. A different member has a separate file at that path.',
  'Use write and a custom Worker for files that are public, processed, shared between members or need metadata.',
].join(" ")

export const personalScreenGuide = "Private file handlers accept a raw File as the request body up to 8 MiB. Use an input with type=file, the approved PUT or POST method, and Content-Type application/octet-stream. Never JSON-encode the bytes. A successful GET returns the original bytes as an attachment. A missing file gives 404, a missing session gives 401 and an empty upload gives 400. Verify separate members at the same address, including a download of the original bytes after reload."

const code = String.raw`const limit = 8 * 1024 * 1024
const empty = status => new Response(null, { status, headers: { "Cache-Control": "private, no-store" } })

async function write(request, bucket, key, status) {
  if (Number(request.headers.get("Content-Length")) > limit) return empty(413)
  if (!request.body) return empty(400)
  const reader = request.body.getReader()
  const chunks = []
  let size = 0
  for (;;) {
    const { done, value } = await reader.read()
    if (done) break
    size += value.byteLength
    if (size > limit) {
      await reader.cancel()
      return empty(413)
    }
    if (value.byteLength) chunks.push(value)
  }
  if (!size) return empty(400)
  await bucket.put(key, await new Blob(chunks).arrayBuffer())
  return status === 204 ? empty(204) : Response.json({ size }, { status, headers: { "Cache-Control": "private, no-store" } })
}

export function personal(route, status) {
  return { member: true, async file(request, bucket, member, params) {
    const slot = Object.values(params)[0] ?? ""
    if (slot.length > 256) return empty(400)
    const bytes = new TextEncoder().encode(JSON.stringify([member, route, slot]))
    const digest = new Uint8Array(await crypto.subtle.digest("SHA-256", bytes))
    const key = Array.from(digest, byte => byte.toString(16).padStart(2, "0")).join("")
    if (request.method === "PUT" || request.method === "POST") return write(request, bucket, key, status)
    if (request.method === "DELETE") {
      if (!await bucket.head(key)) return empty(404)
      await bucket.delete(key)
      return empty(204)
    }
    const object = await bucket.get(key)
    if (!object) return empty(404)
    return new Response(object.body, { headers: {
      "Content-Type": "application/octet-stream", "Content-Disposition": "attachment",
      "X-Content-Type-Options": "nosniff", "Cache-Control": "private, no-store"
    } })
  } }
}
`
