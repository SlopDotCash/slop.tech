// spec/chat/index.md, "Story: Talk to one chat per project"
import { fingerprint, type ApiChecks } from "@vc/kit"
import { parse, type Statement } from "acorn"
import { Option, Schema } from "effect"
import { fileConflict, personalHandler, personalPaths, privateStore, storageFiles, type PersonalFile } from "./personal-files.ts"
import { serviceIssue } from "./journey.ts"
import { discussionPreference } from "./planned-services.ts"
import { memberContracts, memberLists, memberRoutes, memberTable, newRemoval, storyDetails } from "./member-actions.ts"
import { watchApprovedList, groupedRoutesReady, handlerPaths, addedAccess, completeAddedActions, connectOwnedRemoval, sessionViewAction, offerSessionRoutes, resumeHandlerGroup, sessionBatchWidth, sessionHandlersComplete } from "../gen/chat.ts"

const strict = { onExcessProperty: "error" } as const
const Handler = Schema.Struct({
  access: Schema.Literals(["public", "member"]),
  javascriptBody: Schema.NonEmptyString.check(Schema.isMaxLength(12000)).annotate({
    description: "JavaScript statements ending in return json(value, status), return signIn(id, value, status), return signOut() or return empty(204).",
  }),
})
const Personal = Schema.Struct({ privateFile: Schema.Literal(true) })
const Remove = Schema.Struct({ removeOwn: Schema.Literal(true) })
const FileChoice = Schema.Union([Handler, Personal])
const args = "{ body, params, query, userId, signIn, signOut, one, all, run, json, empty }"
const schema = "CREATE TABLE _app_sessions (digest TEXT PRIMARY KEY, member NOT NULL, expires INTEGER NOT NULL);\n" +
  "CREATE INDEX _app_session_expiration ON _app_sessions(expires);\n"

export interface SessionRoute {
  readonly name: string
  readonly conflict: boolean
  readonly member?: boolean
  readonly supplied?: boolean
  readonly automatic?: boolean
  readonly whole?: boolean
  readonly limits?: readonly (readonly [number, number])[]
  readonly metric?: "sum" | "count"
  readonly labels?: readonly string[]
  readonly roles?: readonly string[]
  readonly reply?: boolean
  readonly step?: "claim" | "assigned" | "author"
  readonly credit?: boolean
  readonly removal?: readonly string[]
  readonly owned?: { readonly table: string; readonly fields: readonly string[]; readonly owner: string; readonly body: string }
}

export interface SessionBatch {
  readonly append?: { readonly worker: string; readonly screen: string; readonly journey: string; readonly offset: number; readonly source: string; readonly upgradeSession?: string; readonly connected?: { readonly page: string; readonly check: string } }
  readonly routes: readonly SessionRoute[]
  readonly whole?: { readonly routes: readonly SessionRoute[]; readonly checks: typeof ApiChecks.Type }
  readonly index: number
  readonly modules: readonly string[]
  readonly entry?: string
  readonly checks?: typeof ApiChecks.Type
  readonly personal?: ReadonlyMap<string, PersonalFile>
  readonly stored?: boolean
  readonly live?: boolean
  readonly membership?: boolean
}

interface Pending {
  readonly files: Readonly<Record<string, string>>
  readonly paths: readonly string[]
}

/** @throws {never} */
export function sessionRoutes(firstWorker: boolean, shared: boolean, checks: typeof ApiChecks.Type = [], pending?: Pending, requirements?: string): SessionBatch | undefined {
  if (!firstWorker) return
  const keys = checks.map(check => check.method + " " + check.path)
  const names = [...new Set(keys)]
  const conflicts = new Set(keys.filter((_, i) => checks[i].status === 409))
  const patterns = names.map(name => {
    const parts = name.split("/")
    return { parts, params: parts.filter(part => part.startsWith(":")) }
  })
  const distinct = patterns.every(({ parts, params }, i) =>
    !params.length || new Set(params).size === params.length && !patterns.some((other, j) =>
      j < i && other.parts.length === parts.length && other.params.length === params.length &&
      parts.every((part, k) => part === other.parts[k] || part.startsWith(":") || other.parts[k].startsWith(":"))))
  const restricted = checks.some(check => check.status === 401 || check.status === 403)
  const width = sessionBatchWidth(names.length)
  if (!offerSessionRoutes(firstWorker, shared, restricted, width, distinct)) return
  const contracts = memberContracts(requirements, checks)
  const lists = contracts ? memberLists(checks) : checks.filter(row => row.method === "GET" && row.path === "/api/entries" && row.status === 200)
  const stories = lists.length ? storyDetails(requirements) : undefined
  const wording = lists.map(row => stories?.get(row.story)).filter((text): text is string => !!text)
  const live = watchApprovedList(wording.length > 0, wording.length === lists.length, discussionPreference(wording.join("\n")) === true)
  const membership = !!contracts
  const routes = names.sort((left, right) => left.split(":").length - right.split(":").length).map(name => {
    const route = { name, conflict: conflicts.has(name) }
    if (!membership) return route
    const details = contracts?.get(name)
    const outcomes = details?.statuses
    const removal = name.startsWith("DELETE ") && name.includes(":") && outcomes?.has(403)
      ? name.split("/").filter(part => part.startsWith(":")).map(part => part.slice(1)) : undefined
    const owned = details?.automatic ? newRemoval(membership, name, removal, outcomes) : undefined
    return { ...route, supplied: memberRoutes.has(name), member: outcomes?.has(401), removal, owned,
      automatic: !!owned, whole: details?.whole, limits: details?.limits,
      metric: details?.metric, labels: details?.labels, roles: details?.roles, step: details?.step, credit: details?.credit, reply: details?.reply }
  })
  if (width === names.length) return pending ? undefined : { routes, index: 0, modules: [], checks, membership, live, personal: personalPaths(checks, names, [], []) }
  const groups: SessionRoute[][] = []
  for (let i = 0; i < routes.length;) {
    const count = sessionBatchWidth(routes.length - i)
    groups.push(routes.slice(i, i + count))
    i += count
  }
  const modules = groups.map((_, i) => "server/routes/group-" + (i + 1) + ".mjs")
  const imports = modules.map((path, i) => "import group" + (i + 1) + " from " + JSON.stringify(path.replace("server/", "./")))
  const contract = "routes_" + fingerprint(checks.map((check, i) => JSON.stringify([keys[i], check.story, check.status])))
  const links = groups.map((_, i) => "  ...group" + (i + 1))
  const entry = 'import { service } from "./session.mjs"\n' + imports.join("\n") +
    "\n\nconst " + contract + " = {\n" + links.join(",\n") + "\n}\n" +
    "if (Object.keys(" + contract + ").length !== " + routes.length + ') throw new Error("Incomplete service routes")\n' +
    "export default service(" + contract + ")\n"
  const exported = new Set(groups.flatMap(group => group.map(route => route.name)))
  if (!groupedRoutesReady(links.length, modules.length, names.length, exported.size, entry.length)) return
  const index = pending ? modules.length - pending.paths.length : 0
  const stored = !!pending && privateStore(pending.files)
  if (pending) {
    if (!stored && (Object.hasOwn(pending.files, "server/personal.mjs") ||
      pending.files["server/resources.json"] !== storageFiles(false)[0].content)) return
    const same = pending.files["server/index.mjs"] === entry && pending.files["server/session.mjs"] === sessionWorker &&
      pending.files["server/migrations/0000_session.sql"] === sessionSchema(membership)
    const matches = modules.every((path, i) => i < index ? Object.hasOwn(pending.files, path)
      : !Object.hasOwn(pending.files, path) && pending.paths[i - index] === path)
    if (!resumeHandlerGroup(firstWorker, same, matches, index, modules.length)) return
  }
  const earlier = groups.slice(0, index).flat().map(route => route.name)
  const sources = modules.slice(0, index).map(path => pending?.files[path] ?? "")
  const personal = personalPaths(checks, groups[index].map(route => route.name), earlier, sources)
  return { routes: groups[index], index, modules, entry, personal, stored, membership, live, whole: pending ? undefined : { routes, checks } }
}

export const routesGuide = [
  "Implement only the approved API in this step. The app is new. Use routes for a JSON service with a private SQLite database and browser sessions. Use write for a different runtime, provider integration or other behavior that needs a custom Worker. Never request credentials or deployment access.",
  "With routes, supply a JavaScript function body for each endpoint. Table definitions follow in the next step. Use one-line SQL strings. The platform handles routing, cookie sessions, JSON parsing and response headers. Each javascriptBody field MUST contain executable JavaScript with at least one return. A SQL string on its own is invalid. No imports or surrounding function. The available variables are body (the parsed JSON object), params (path names like params.id), userId (the current member ID, null when signed out) and query (URLSearchParams). Sessions already exist. For session recovery just check userId and fetch the public member fields by that ID. There is no request variable, cookies API, token or session table available to handlers. Choose access member to return 401 automatically when signed out. Use public for sign-in and anonymous reads.",
  "Return json(value, status) for a response. Return empty(204) for deletion. After creating a member or verifying their credentials, return signIn(row.id, row, 201) to set the session cookie. Expose public fields only. Return signOut() to revoke the session. Never use tokens, headers, passwords or an ID from the request body as proof of identity. Derive ownership from userId and check it before changing a record. Use the path parameter value to find the record.",
  "Every body must return a Response. Example read: const rows = await all(\"SELECT ...\"); return json(rows, 200); Use only these database functions. await one(sql, ...values) returns one row or null. await all(sql, ...values) returns an array. await run(sql, ...values) returns { id, changes } with id (new numeric ID after an insert) and changes. No db object, imports, bind, prepare or direct driver APIs. Use ? for each bound value, pass the values separately. Use await one(\"INSERT ... ON CONFLICT DO NOTHING RETURNING id, ...\", value) for new records and handle null with 409 where needed. Select only real columns. JOIN the author when displaying records. Trim user text before validation. Use INTEGER PRIMARY KEY for SQLite IDs. Use only userId for caller identity. Do not create a sessions table or use request.cookies. Use body fields only for data. For owner-only operations compare the saved owner's ID with userId and return 403 on mismatch. Always preserve every planned status and refusal.",
].join(" ")

/** @throws {never} */
export function routesTool({ routes, personal, append, membership }: SessionBatch) {
  const handlers = Schema.Struct(Object.fromEntries(routes.filter(route => !route.supplied && !route.automatic).map(({ name, member, owned }) => {
    if (membership && !member) return [name, Schema.Struct({ ...Handler.fields, access: Schema.Literal("public") })]
    if ((append || membership) && member) {
      const custom = Schema.Struct({ ...Handler.fields, access: Schema.Literal("member") })
      return [name, !owned ? custom : Schema.Union([Remove.annotate({
        description: "Remove exactly one record in " + owned.table + " by " + owned.fields.join(" and ") +
          " if " + owned.owner + " matches the signed-in member. Return 204 or 401, 403 or 404.",
      }), custom])]
    }
    const file = personal?.get(name)
    return [name, !file ? Handler : !file.prior ? FileChoice : file.selected ? Personal : Handler]
  })))
  return {
    name: "routes",
    description: personal?.size ? "Implement each listed operation. Select privateFile for every method at a personal upload path. Supply JavaScript for other endpoints."
      : "Implement the listed JSON API endpoints. Return the JavaScript body for each request. Keep SQL strings on one line.",
    input_schema: Schema.toJsonSchemaDocument(append ? Schema.Struct({
      handlers, screen: Schema.Literals(["update", "keep"]).annotate({
        description: "Choose update for a visible change, including a new control. Keep only for a backend-only operation.",
      }),
    }) : Schema.Struct({ handlers }), strict).schema,
  }
}

function responsePath(node?: Statement | null): string {
  if (!node) return "next"
  if (node.type === "ReturnStatement") {
    const value = node.argument
    return !value || value.type === "Identifier" && value.name === "undefined" ||
      value.type === "Literal" && value.value === null || value.type === "UnaryExpression" && value.operator === "void" ? "empty" : "reply"
  }
  if (node.type === "BlockStatement") {
    for (const statement of node.body) {
      const result = responsePath(statement)
      if (result !== "next") return result
    }
  }
  if (node.type === "IfStatement") return handlerPaths(true, responsePath(node.consequent), responsePath(node.alternate))
  if (node.type === "TryStatement") {
    const result = responsePath(node.block)
    const handled = node.handler ? handlerPaths(true, result, responsePath(node.handler.body)) : result
    return handlerPaths(false, responsePath(node.finalizer), handled)
  }
  return "next"
}

function parseHandler(code: string) {
  try {
    const program = parse("async function handle(" + args + ") {\n" + code + "\n}", { ecmaVersion: "latest", sourceType: "module" })
    const [fn] = program.body
    if (program.body.length === 1 && fn.type === "FunctionDeclaration") return { program, response: responsePath(fn.body) }
  } catch {
    return undefined
  }
}

function handlerSource(route: SessionRoute, input: unknown, ownerTable?: string, addedRead = false) {
  const handler = route.owned && Option.isSome(Schema.decodeUnknownOption(Remove)(input, strict))
    ? { access: "member", javascriptBody: route.owned.body }
    : Option.getOrUndefined(Schema.decodeUnknownOption(Handler)(input, strict))
  if (!handler) return { issue: route.name + " — Supply access and a JavaScript body for this operation." }
  if (!addedAccess(!!route.member, handler.access === "member")) return { issue: route.name + " — Use member access for the planned signed-out refusal." }
  let code = handler.javascriptBody.trim()
  let parsed = parseHandler(code)
  if (!parsed) {
    const repaired = code.replace(/\b(?:one|all|run)\s*\(\s*(["'])(?:SELECT|UPDATE|DELETE|INSERT)\b[^"'\\]*\1(?=\s*[,)])/gi,
      sql => sql.replace(/\r?\n/g, "\\n"))
    if (repaired !== code) parsed = parseHandler(repaired)
    if (!parsed) return { issue: route.name + " — Invalid JavaScript. Supply statements for the body of an async function." }
    code = repaired
  }
  if (parsed.response !== "reply") return { issue: route.name + " — Return a response on every path. Check missing branches and bare returns." }
  const params = route.step ? route.name.split("/").filter(part => part.startsWith(":")).map(part => part.slice(1)) : undefined
  const issue = serviceIssue(parsed.program, route.conflict, route.removal, route.whole, ownerTable, params)
  if (issue) return { issue: route.name + " — " + issue }
  return "  " + JSON.stringify(route.name) + ": { member: " + (handler.access === "member") + ", conflict: " + route.conflict +
    (addedRead ? ", recovery: false" : "") + ", async handle(" + args + ") {\n" + code + "\n  } }"
}

const Submission = Schema.Struct({ handlers: Schema.Record(Schema.String, Schema.Unknown) })
const Added = Schema.Struct({ ...Submission.fields, screen: Schema.Literals(["update", "keep"]) })

/** @throws {never} */
export function extensionPoint(source: string, companion: string | undefined, previous: ReadonlySet<string>,
  workflow: (prefix: string, added: Set<string>) => boolean) {
  if ((companion !== sessionWorker && companion !== previousSessionWorker) || !source.startsWith('import { service } from "./session.mjs"\n')) return
  try {
    const last = parse(source, { sourceType: "module", ecmaVersion: "latest" }).body.at(-1)
    if (last?.type !== "ExportDefaultDeclaration" || last.declaration.type !== "CallExpression") return
    const call = last.declaration
    const table = call.arguments[0]
    if (call.callee.type !== "Identifier" || call.callee.name !== "service" || call.arguments.length !== 1 || table.type !== "ObjectExpression") return
    const added = new Set<string>()
    const spread: string[] = []
    for (const item of table.properties) {
      if (item.type === "SpreadElement") {
        if (item.argument.type !== "Identifier") return
        spread.push(item.argument.name)
      } else {
        if (item.computed || item.key.type !== "Literal" || typeof item.key.value !== "string" ||
          !previous.has(item.key.value) || added.has(item.key.value)) return
        added.add(item.key.value)
      }
    }
    if (spread.length) {
      if (spread.join(",") !== "handlers,changes" || !workflow(source.slice(0, last.start), added)) return
    } else if (added.size !== previous.size) return
    return { offset: table.start + 1, previousSession: companion === previousSessionWorker }
  } catch {
    return
  }
}

/** @throws {never} */
export function routeFiles(batch: SessionBatch, input: unknown) {
  const { routes, modules, index } = batch
  const proposal = batch.append ? Option.getOrUndefined(Schema.decodeUnknownOption(Added)(input, strict))
    : Option.getOrUndefined(Schema.decodeUnknownOption(Submission)(input, strict))
  if (!proposal) return
  const data = { ...proposal, handlers: { ...proposal.handlers } }
  if (batch.membership) {
    for (const route of routes) {
      if (route.automatic && !Object.hasOwn(data.handlers, route.name)) data.handlers[route.name] = { removeOwn: true }
      if (route.supplied) {
        if (Object.hasOwn(data.handlers, route.name)) return "Leave the built-in membership operations unchanged. Only supply the custom operations."
        data.handlers[route.name] = memberRoutes.get(route.name)
      }
    }
  }
  const selected = routes.filter(route => batch.personal?.has(route.name) &&
    Option.isSome(Schema.decodeUnknownOption(Personal)(data.handlers[route.name], strict))).map(route => route.name)
  const conflict = fileConflict(selected, batch.personal)
  if (conflict) return "Choose privateFile: true for every method at " + conflict +
    " or use ordinary handlers for every method. Match any previously staged methods for this path."
  const owners = new Map(routes.flatMap(route => route.owned && route.automatic &&
    Option.isSome(Schema.decodeUnknownOption(Remove)(data.handlers[route.name], strict)) ? [["POST /api/" + route.owned.table, route.owned.table]] as const : []))
  const addedRead = (route: SessionRoute) => !!batch.append && route.name.startsWith("GET ") && !route.name.includes(":")
  const handlers = routes.map(route => {
    const file = batch.personal?.get(route.name)
    return file && selected.includes(route.name) ? personalHandler(route.name, file) :
      handlerSource(route, data.handlers[route.name], owners.get(route.name), addedRead(route))
  })
  const matches = routes.every(route => Object.hasOwn(data.handlers, route.name))
  const submitted = Object.keys(data.handlers).length
  if (batch.append ? !completeAddedActions(routes.length, submitted, matches && handlers.every(Boolean))
    : !sessionHandlersComplete(routes.length, submitted, matches, handlers.every(Boolean))) {
    const missing = routes.filter(route => !Object.hasOwn(data.handlers, route.name)).map(route => route.name)
    if (missing.length) return "Resend the whole group. Missing operations: " + missing.join(", ")
    if (submitted > routes.length) return "Remove extra operations. Supply only the listed method and path pairs."
    return
  }
  const problems = handlers.flatMap(item => typeof item === "object" ? [item.issue] : [])
  if (problems.length) return problems.join("\n")
  if (!handlers.every(handler => typeof handler === "string")) return
  if (batch.append) {
    const { worker, source, offset, screen, journey } = batch.append
    const content = source.slice(0, offset) + "\n" + handlers.join(",\n") + ",\n " + source.slice(offset)
    const update = "screen" in data && data.screen === "update"
    const selected = Option.isSome(Schema.decodeUnknownOption(Remove)(data.handlers[routes[0].name], strict))
    const linked = batch.append.connected
    if (linked && connectOwnedRemoval(selected, update, routes.length, !!routes[0].owned, !!linked.page, !!linked.check)) {
      return { files: [{ path: worker, content }, { path: screen, content: linked.page }, { path: journey, content: linked.check }] }
    }
    const remaining = update ? [screen, journey] : [journey]
    const files = [{ path: worker, content }]
    if (batch.append.upgradeSession && routes.some(addedRead)) files.push({ path: batch.append.upgradeSession, content: sessionWorker })
    return { files, remaining }
  }
  const table = "{\n" + handlers.join(",\n") + "\n}"
  const install = selected.length > 0 && !batch.stored
  const include = selected.length ? "import { personal } from " + JSON.stringify(modules.length ? "../personal.mjs" : "./personal.mjs") + "\n" : ""
  const group = modules.length ? [{ path: modules[index], content: include + "export default " + table + "\n" }] : []
  if (index) return install ? [...group, ...storageFiles(true)] : group
  const entry = batch.entry ?? include + 'import { service } from "./session.mjs"\n\nexport default service(' + table + ')\n'
  return sessionFiles(entry, group, install, batch.membership)
}

function sessionSchema(membership: boolean) {
  return schema + (membership ? memberTable : "")
}

/** @throws {never} */
export function sessionFiles(entry: string, group: readonly { path: string; content: string }[] = [], personal = false, membership = false) {
  return [
    { path: "server/index.mjs", content: entry },
    ...group,
    { path: "server/session.mjs", content: sessionWorker },
    ...storageFiles(personal),
    { path: "server/migrations/0000_session.sql", content: sessionSchema(membership) },
  ]
}

const sessionWorker = String.raw`const cookie = "__Host-app-session"
const lifetime = 604800
const hex = bytes => Array.from(bytes, byte => byte.toString(16).padStart(2, "0")).join("")
const hash = async text => hex(new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text))))
const headers = token => ({ "Set-Cookie": cookie + "=" + token + "; Path=/; Max-Age=" + (token ? lifetime : 0) + "; HttpOnly; Secure; SameSite=Strict", "Cache-Control": "no-store" })
const json = (value, status = 200) => Response.json(value, { status, headers: { "Cache-Control": "no-store" } })
const empty = (status = 204) => new Response(null, { status })

function match(pattern, segments) {
  const keys = pattern.split("/")
  if (keys.length !== segments.length) return
  const params = Object.create(null)
  for (let i = 0; i < keys.length; i++) {
    if (keys[i].startsWith(":")) {
      if (!segments[i]) return
      try {
        const value = decodeURIComponent(segments[i])
        if (value.includes("/") || value.includes("\\") || value.includes("\0")) return
        params[keys[i].slice(1)] = value
      } catch {
        return
      }
    } else if (keys[i] !== segments[i]) return
  }
  return params
}

async function session(db, request) {
  const cookies = (request.headers.get("Cookie") ?? "").split(";").map(field => field.trim()).filter(field => field.startsWith(cookie + "="))
  const value = cookies.length === 1 ? cookies[0].slice(cookie.length + 1) : ""
  const key = /^[a-f0-9]{64}$/.test(value) ? await hash(value) : ""
  const actor = key && await db.prepare("SELECT member, expires FROM _app_sessions WHERE digest = ? AND expires > unixepoch()").bind(key).first()
  const signIn = async (id, data, status = 201) => {
    if (!(Number.isSafeInteger(id) || (typeof id === "string" && id.trim() && id.length <= 256))) throw Error("Missing member ID")
    const token = hex(crypto.getRandomValues(new Uint8Array(32)))
    const result = Response.json(data, { status, headers: headers(token) })
    if (!result.ok) throw Error("Invalid sign-in response")
    await db.batch([
      db.prepare("DELETE FROM _app_sessions WHERE digest = ? OR expires <= unixepoch()").bind(key),
      db.prepare("INSERT INTO _app_sessions(digest, member, expires) VALUES (?, ?, unixepoch() + ?)").bind(await hash(token), id, lifetime)
    ])
    return result
  }
  const signOut = async () => {
    if (key) await db.prepare("DELETE FROM _app_sessions WHERE digest = ?").bind(key).run()
    return new Response(null, { status: 204, headers: headers("") })
  }
  const version = async () => actor ? '"app-view-' + await hash("view:" + key) + '"' : '"app-view-out"'
  return { userId: actor?.member ?? null, expires: actor?.expires ?? null, signIn, signOut, version }
}

function database(db) {
  const statement = (sql, args) => {
    const values = args.length === 1 && Array.isArray(args[0]) ? args[0] : args
    const prepared = db.prepare(sql)
    return values.length ? prepared.bind(...values) : prepared
  }
  return {
    one: (sql, ...args) => statement(sql, args).first(),
    all: async (sql, ...args) => (await statement(sql, args).all()).results,
    run: async (sql, ...args) => {
      const { meta } = await statement(sql, args).run()
      return { id: meta.changes ? meta.last_row_id : null, changes: meta.changes }
    }
  }
}

export function service(handlers) {
  const reads = Object.keys(handlers).filter(name => name.startsWith("GET ") && handlers[name].member && !handlers[name].file && !name.includes(":") && handlers[name].recovery !== false)
  const recovery = reads.length === 1 ? reads[0] : null
  return { async fetch(request, env) {
    const url = new URL(request.url)
    const segments = url.pathname.split("/")
    for (const [route, handler] of Object.entries(handlers)) {
      const [method, pattern] = route.split(" ")
      if (method !== request.method) continue
      const params = match(pattern, segments)
      if (!params) continue
      const account = await session(env.DB, request)
      if (handler.member && account.userId === null) return json({ error: "Sign in first" }, 401)
      const condition = request.headers.get("if-match")
      if (condition?.startsWith('"app-view-') && condition !== await account.version()) {
        return json({ error: "Your session changed.", next: "${sessionViewAction(true, false, true, true)}" }, 412)
      }
      if (handler.file) return handler.file(request, env.UPLOADS, account.userId, params)
      let body = {}
      if (request.body) {
        try {
          const raw = await request.text()
          if (raw) body = JSON.parse(raw)
          if (!body || typeof body !== "object" || Array.isArray(body)) return json({ error: "Expected an object" }, 400)
        } catch {
          return json({ error: "Invalid JSON" }, 400)
        }
      }
      try {
        const result = await handler.handle({ ...database(env.DB), ...account, body, params, query: url.searchParams, json, empty })
        if (route === recovery && result.ok && !result.headers.has("etag")) result.headers.set("etag", await account.version())
        return result
      } catch (error) {
        if (handler.conflict && /UNIQUE constraint failed:/i.test(error.message)) return json({ error: "Already in use" }, 409)
        throw error
      }
    }
    return empty(404)
  } }
}
`

const previousSessionWorker = sessionWorker.replace(" && handlers[name].recovery !== false", "")
