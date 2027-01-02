import type { CellRef } from "./kit.ts"

type Brand<T, B extends string> = T & { readonly __brand: B }

const prefixes: Readonly<Record<string, string>> = {
  OrgId: "org_", ProjectId: "prj_", ThreadId: "thr_", ContainerId: "ctr_",
  PersonId: "per_", RunId: "run_", AskId: "ask_", LeaseId: "lse_", ComputerId: "cmp_",
}

const crockford = "0123456789ABCDEFGHJKMNPQRSTVWXYZ"
const ulidPattern = /^[0-7][0-9A-HJKMNP-TV-Z]{25}$/

/** @throws {never} */
function ulid(): string {
  let time = Date.now()
  let head = ""
  for (let i = 0; i < 10; i++) {
    head = crockford[time % 32] + head
    time = Math.floor(time / 32)
  }
  const random = crypto.getRandomValues(new Uint8Array(16))
  let tail = ""
  for (const byte of random) tail += crockford[byte % 32]
  return head + tail
}

/** @throws {never} */
function prefixOf(brand: string): string {
  return prefixes[brand] ?? `${brand.toLowerCase()}_`
}

export const ids = {
  /** @throws {never} */
  parse: <B extends string>(brand: B, input: unknown): Brand<string, B> | undefined => {
    const prefix = prefixOf(brand)
    return typeof input === "string" && input.startsWith(prefix) && ulidPattern.test(input.slice(prefix.length))
      ? input as Brand<string, B>
      : undefined
  },
  /** @throws {never} */
  make: <B extends string>(brand: B): Brand<string, B> => `${prefixOf(brand)}${ulid()}` as Brand<string, B>,
}

/** @throws {never} */
export function cellName(ref: CellRef): string {
  switch (ref.kind) {
    case "org": return `org:${ref.org}`
    case "project": return `project:${ref.org}/${ref.project}`
    case "thread": return `thread:${ref.org}/${ref.project}/${ref.thread}`
    case "container": return `container:${ref.org}/${ref.project}/${ref.container}`
    case "person": return `person:${ref.person}`
    case "cache": return `cache:${ref.scope}`
    case "platform": return "platform"
  }
}

/** @throws {never} */
export function parseCellName(name: string): CellRef | undefined {
  const [kind, rest = ""] = name.split(/:(.*)/s)
  const parts = rest.split("/")
  const org = ids.parse("OrgId", parts[0])
  const project = ids.parse("ProjectId", parts[1])
  switch (kind) {
    case "platform": return rest === "" && name === "platform" ? { kind: "platform" } : undefined
    case "org": return parts.length === 1 && org ? { kind: "org", org } : undefined
    case "project": return parts.length === 2 && org && project ? { kind: "project", org, project } : undefined
    case "thread": {
      const thread = ids.parse("ThreadId", parts[2])
      return parts.length === 3 && org && project && thread ? { kind: "thread", org, project, thread } : undefined
    }
    case "container": {
      const container = ids.parse("ContainerId", parts[2])
      return parts.length === 3 && org && project && container ? { kind: "container", org, project, container } : undefined
    }
    case "person": {
      const person = ids.parse("PersonId", rest)
      return person ? { kind: "person", person } : undefined
    }
    case "cache": {
      if (rest === "public") return { kind: "cache", scope: "public" }
      return org && parts.length === 1 ? { kind: "cache", scope: org } : undefined
    }
    default: return undefined
  }
}

/** @throws {never} */
export function sameCell(a: CellRef, b: CellRef): boolean {
  return cellName(a) === cellName(b)
}

/** @throws {never} */
export function threadNumberOf(threadId: string): number {
  const colon = threadId.indexOf(":")
  const base = colon >= 0 ? threadId.slice(0, colon) : threadId
  const trimmed = base.trim()
  if (/^\d+$/.test(trimmed)) {
    const parsed = Number.parseInt(trimmed, 10)
    if (Number.isSafeInteger(parsed) && parsed > 0) return parsed
  }
  if (ids.parse("ThreadId", trimmed) === undefined) {
    const delimited = /(?:^|[:/_-])t?(\d+)$/.exec(trimmed)
    if (delimited !== null) {
      const parsed = Number.parseInt(delimited[1] ?? "1", 10)
      if (Number.isSafeInteger(parsed) && parsed > 0) return parsed
    }
  }
  let hash = 0
  for (let i = 0; i < trimmed.length; i += 1) {
    hash = ((hash * 31) + trimmed.charCodeAt(i)) % 999_983
  }
  return hash + 1
}
