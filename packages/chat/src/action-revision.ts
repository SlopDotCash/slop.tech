// spec/chat/index.md, "Story: Talk to one chat per project"
import { ApiChecks } from "@vc/kit"
import { parse } from "acorn"
import { Option, Schema } from "effect"
import { returnsFromCheck } from "./journey.ts"
import { newRemoval, ownedRemoval } from "./member-actions.ts"
import { removeRecord } from "./record-model.ts"
import { matchesService, responseRevision } from "./workflow.ts"
import { checkMemberDeletion, extendService, offerRowRemoval } from "../gen/chat.ts"
import { extensionPoint, type SessionBatch } from "./session-routes.ts"

export interface ActionRevision {
  readonly worker: string
  readonly screen: string
  readonly journey: string
  readonly offset: number
  readonly upgradeSession?: string
  readonly checks: typeof ApiChecks.Type
}

type Source = Readonly<Record<string, string>>
type Check = typeof ApiChecks.Type[number]

const route = (check: Check) => check.method + " " + check.path

function conflicts(name: string, other: string) {
  const a = name.split("/")
  const b = other.split("/")
  return a.length === b.length && a.every((value, i) =>
    value === b[i] || value.startsWith(":") || b[i].startsWith(":"))
}

function distinct(names: string[], existing: Set<string>) {
  const taken = new Set(existing)
  for (const name of names) {
    const params = name.split("/").filter(segment => segment.startsWith(":"))
    if (params.length !== new Set(params).size || [...taken].some(key => conflicts(key, name))) return false
    taken.add(name)
  }
  return true
}

/** @throws {never} */
export function actionRevision(approved: boolean, files: Source, paths: readonly string[] | undefined,
  prior: typeof ApiChecks.Type, checks: typeof ApiChecks.Type, workerPath: RegExp) {
  if (!approved || !prior.length || checks.length <= prior.length) return
  const stable = Schema.toEquivalence(ApiChecks)(prior, checks.slice(0, prior.length))
  const added = checks.slice(prior.length)
  const names = [...new Set(added.map(route))]
  const successful = new Set(added.filter(item => item.status < 300).map(route))
  const previous = new Set(prior.map(route))
  const workers = (paths ?? Object.keys(files)).filter(name => workerPath.test(name))
  const worker = workers[0]
  if (!worker || !files[worker]) return
  const root = worker.slice(0, worker.lastIndexOf("server/"))
  const screen = root + "src/App.tsx"
  const journey = root + "server/check.mjs"
  if (!files[screen] || !files[journey] || endpoint(files[journey]) === "early-return") return
  const session = root + "server/session.mjs"
  const point = extensionPoint(files[worker], files[session], previous, (prefix, extra) =>
    matchesService(prefix, prior.filter(item => !extra.has(route(item)))))
  if (!point || !extendService(approved, stable, workers.length, point.offset > 0,
    distinct(names, previous), names.length, successful.size)) return
  return { worker, screen, journey, offset: point.offset, upgradeSession: point.previousSession ? session : undefined, checks: added }
}

function ownedRow(action: string, params: readonly string[], outcomes: readonly Check[], migrations: readonly string[]) {
  const parts = action.split("/")
  const table = parts.at(-2)
  const parent = params.length === 2 ? parts[2] : undefined
  if (parts[1] !== "api" || parts.length !== 2 + params.length * 2 || !table || !/^[a-z][a-z0-9_]*$/.test(table) ||
    parts.at(-1) !== ":" + params.at(-1) || parent && parts[3] !== ":" + params[0] ||
    params.some(key => !/^[a-zA-Z][a-zA-Z0-9_]*$/.test(key))) return
  return ownedTable(table, parent, params, outcomes, migrations)
}

function ownedTable(table: string, parent: string | undefined, params: readonly string[], outcomes: readonly Check[], migrations: readonly string[]) {
  const statements = migrations.flatMap(source => source.split(";").map(sql => sql.trim())).filter(Boolean)
  const definitions = statements.flatMap(sql => {
    const match = /^CREATE\s+TABLE\s+(\w+)\s*\((.+)\)$/is.exec(sql)
    return match?.[1] === table ? [match[2]] : []
  })
  const columns = (definitions[0] ?? "").split(",").map(column => column.trim())
  const stableId = columns.some(column => /^id INTEGER PRIMARY KEY AUTOINCREMENT$/i.test(column))
  const references = columns.flatMap(column => {
    const match = /^([a-z][a-z0-9_]*) INTEGER NOT NULL REFERENCES ([a-z][a-z0-9_]*)\(id\)$/i.exec(column)
    return match ? [{ field: match[1], table: match[2] }] : []
  })
  const owners = references.filter(ref => ref.table === "members")
  const parents = references.filter(ref => ref.table !== "members")
  const stable = statements.every(sql => /^CREATE\s+(?:(?:UNIQUE\s+)?INDEX|TABLE)\s+\w+\s/i.test(sql)) &&
    (!parent || parents.every(ref => ref.table === parent || ref.field + "s" === parent || ref.field.replace(/y$/, "ie") + "s" === parent))
  const statuses = new Set(outcomes.map(check => check.status))
  if (!offerRowRemoval(statuses.size === 4 && [204, 401, 403, 404].every(status => statuses.has(status)), definitions.length,
    stableId, owners.length, parents.length, params.length, stable)) return
  const owner = owners[0].field
  const fields = [...parents.map(ref => ref.field), "id"]
  return ownedRemoval(table, fields, owner, params)
}

/** @throws {never} */
export function removalMigrationIssue(files: Source, checks: typeof ApiChecks.Type) {
  const deletions = checks.filter(check => check.method === "DELETE")
  if (!deletions.length) return
  const workers = Object.keys(files).filter(path => /^server\/(?:index|routes\/group-\d+)\.mjs$/.test(path))
  const migrations = Object.keys(files).filter(path => /^(?:server\/)?migrations\/[^/]+\.sql$/.test(path)).map(path => files[path])
  const shared = files["server/index.mjs"]?.includes(removeRecord)
  for (const [name, outcomes] of Map.groupBy(deletions, route)) {
    const expected = newRemoval(true, name, ["id"], new Set(outcomes.map(check => check.status)))
    if (!expected || (!shared && !workers.some(path => files[path].includes(expected.body)))) continue
    const table = shared ? "records" : expected.table
    if (ownedTable(table, undefined, ["id"], outcomes, migrations)?.owner !== expected.owner) {
      return "For automatic deletion, define " + table +
        " with id INTEGER PRIMARY KEY AUTOINCREMENT and owner INTEGER NOT NULL REFERENCES members(id)."
    }
  }
}

/** @throws {never} */
export function actionBatch(revision: ActionRevision, source: string, migrations: readonly string[] = [],
    existing?: { readonly files: Source; readonly prior: typeof ApiChecks.Type }): SessionBatch {
  const { checks, worker, screen, journey, offset, upgradeSession } = revision
  const routes = Array.from(Map.groupBy(checks, route), ([name, outcomes]) => {
    const has = (status: number) => outcomes.some(check => check.status === status)
    const params = name.split("/").filter(part => part.startsWith(":")).map(part => part.slice(1))
    const guarded = checkMemberDeletion(name.startsWith("DELETE "), has(401), has(403), has(404), params.length)
    const owned = guarded ? ownedRow(name, params, outcomes, migrations) : undefined
    return { name, conflict: has(409), member: has(401), removal: guarded ? params : undefined, owned }
  })
  const owned = routes[0]?.owned
  const connected = routes.length === 1 && owned && existing?.files[screen] && existing.files[journey]
    ? responseRevision(existing.prior, source, existing.files[screen], existing.files[journey], routes[0].name,
      owned.table, owned.fields, owned.owner) : undefined
  return { index: 0, routes, modules: [], checks, append: { worker, screen, journey, offset, source, connected, upgradeSession } }
}

export type RevisionPart = "screen" | "journey" | "api" | "edit"
const fragment = Schema.NonEmptyString.check(Schema.isMaxLength(12000))
const change = Schema.Struct({
  edits: Schema.Array(Schema.Struct({
    before: Schema.NonEmptyString.check(Schema.isMaxLength(600)).annotate({ description: "A short, unique, exact excerpt on one line of the original source. No ellipses." }),
    after: fragment.annotate({ description: "Replacement text. Keep needed original content. Preserve existing controls and functions." }),
  })).check(Schema.isBetweenLength(1, 16)),
})
const api = Schema.Struct({
  api: fragment.annotate({ description: "Additional JavaScript statements. Exercise the new API outcomes through actual requests and assertions. No imports or wrapper." }),
})
const exercise = Schema.Struct({
  ...api.fields,
  browser: fragment.annotate({ description: "Additional Playwright statements in the same scope. Exercise the changed screen with a fresh page. No wrapper." }),
})
const strict = { onExcessProperty: "error" } as const

/** @throws {never} */
export function revisionTool(part: RevisionPart) {
  const check = part === "api" || part === "journey"
  return {
    name: "write",
    description: check ? "Append only the new checks. Existing tests and helpers stay in scope."
      : "Provide only short exact replacements in the current file. No paths or whole files.",
    input_schema: Schema.toJsonSchemaDocument(check ? part === "api" ? api : exercise : change, strict).schema,
  }
}

function endpoint(source: string) {
  try {
    const program = parse(source, { sourceType: "module", ecmaVersion: "latest" })
    const entry = program.body.find(item => item.type === "ExportDefaultDeclaration")?.declaration
    if (entry?.type === "FunctionDeclaration" && entry.async && !entry.generator) {
      return returnsFromCheck(entry.body.body) ? "early-return" : entry.body.end - 1
    }
  } catch {
    return
  }
  return
}

/** @throws {never} */
export function targetPart(screen: boolean, source: string, changesPage: boolean): RevisionPart {
  return screen ? "screen" : !endpoint(source) ? "edit" : changesPage ? "journey" : "api"
}

function statements(body: string) {
  try {
    const program = parse("async function additional() {\n" + body + "\n}", { sourceType: "module", ecmaVersion: "latest" })
    const entry = program.body[0]
    return program.body.length === 1 && entry.type === "FunctionDeclaration" && entry.body.body.length > 0 &&
      !returnsFromCheck(entry.body.body)
  } catch {
    return false
  }
}

/** @throws {never} */
export function revisionWrite(part: RevisionPart, path: string, source: string, input: unknown) {
  if (part === "screen" || part === "edit") {
    const data = Option.getOrUndefined(Schema.decodeUnknownOption(change)(input, strict))
    if (!data || data.edits.some(edit => part === "edit" && !edit.after.includes(edit.before))) return
    return { files: [], edits: data.edits.map(edit => ({ ...edit, path })) }
  }
  const offset = endpoint(source)
  const data = part === "api" ? Option.getOrUndefined(Schema.decodeUnknownOption(api)(input, strict))
    : Option.getOrUndefined(Schema.decodeUnknownOption(exercise)(input, strict))
  if (typeof offset !== "number" || !data || !statements(data.api)) return
  const browser = "browser" in data && typeof data.browser === "string" ? data.browser : undefined
  if (part === "journey" && (!browser || !statements(browser))) return
  const code = [data.api, browser].filter(Boolean).join("\n").split("\n").map(line => "    " + line).join("\n")
  const content = source.slice(0, offset) + "  {\n" + code + "\n  }\n" + source.slice(offset)
  if (content.length > 128 * 1024 || endpoint(content) !== offset + content.length - source.length) return
  return { files: [{ path, content }] }
}
