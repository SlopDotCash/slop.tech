// spec/chat/index.md, "Story: Talk to one chat per project"
import { parse as parseScreen, parseExpression as parseMarkup } from "@babel/parser"
import { parse, parseExpressionAt, type AnyNode, type CallExpression, type Expression, type ObjectExpression, type Program, type Statement } from "acorn"
import { changeWrite, ownerInsert, losesDecimal, requireInsertResult, scopedDeletion, offerSubmitRead, rejectServiceAssumption, protectSubmittedDraft, offerMountedForm, mayObserveInput, offerClaimList, mayRepeatRead, quoteNewSelectors, offerCaseClosure, keepDelayedRoute, offerDirectCases, offerMethodRoutes, offerSharedLoader, offerWorkerEnd, revisitInsertedRow, reviewBindings, reviewRouteLabel } from "../gen/chat.ts"

function fields(object?: ObjectExpression, headers = false) {
  const result = new Map<string, Expression>()
  for (const field of object?.properties ?? []) {
    if (headers && !result.size && field.type === "SpreadElement") {
      result.set("", field.argument)
      continue
    }
    if (field.type !== "Property" || field.kind !== "init" || field.computed || field.method) return
    const name = field.key.type === "Identifier" ? field.key.name : field.key.type === "Literal" ? field.key.value : null
    if (typeof name !== "string" || !name) return
    const key = headers ? name.toLowerCase() : name
    if (result.has(key)) return
    result.set(key, field.value)
  }
  return result
}

function serialized(body?: Expression) {
  if (body?.type !== "CallExpression" || body.optional || body.arguments.length !== 1) return
  const target = body.callee
  if (target.type === "MemberExpression" && !target.computed && !target.optional &&
    target.object.type === "Identifier" && target.object.name === "JSON" &&
    target.property.type === "Identifier" && target.property.name === "stringify") return body.arguments[0]
}

function requestCall(call: CallExpression, browser?: ReadonlySet<string>) {
  const target = call.callee
  const [path, init] = call.arguments
  const prefix = path?.type === "Literal" ? path.value : path?.type === "TemplateLiteral" ? path.quasis[0].value.cooked : null
  if (call.optional || call.arguments.length > 2 || typeof prefix !== "string" || !/^\/api(?:[/?]|$)/.test(prefix)) return
  let method = "fetch"
  if (browser) {
    if (target.type !== "MemberExpression" || target.computed || target.optional || target.property.type !== "Identifier") return
    method = target.property.name
    if (method === "goto") {
      if (init || (path.type === "TemplateLiteral" && path.expressions.length)) return
      return { ...call, callee: { ...target, property: { type: "Identifier", name: "reload" } }, arguments: [] }
    }
    const source = target.object
    if (source.type !== "MemberExpression" || source.computed || source.optional ||
      source.property.type !== "Identifier" || source.property.name !== "request" ||
      !["get", "post", "put", "patch", "delete", "fetch"].includes(method)) return
    const owner = source.object
    if (owner.type === "Identifier" ? !browser.has(owner.name)
      : owner.type !== "MemberExpression" || owner.computed || owner.optional || owner.object.type !== "Identifier" ||
        owner.property.type !== "Identifier" || owner.property.name !== "page") return
  } else if (target.type !== "Identifier" || target.name !== "request") return
  const request = path.type === "TemplateLiteral" && path.expressions.length ? path : prefix
  if (init && init.type !== "ObjectExpression") {
    if (method === "get" || method === "fetch") return { request, init }
    return
  }
  const options = fields(init)
  if (!options || (method !== "fetch" && options.has("method"))) return
  const verb = method === "fetch" ? options.get("method") : { type: "Literal", value: method.toUpperCase() }
  const data = options.get("data")
  const body = options.get("body")
  const headers = options.get("headers")
  if (data && (!browser || body)) return
  const plain = data?.type === "TemplateLiteral" || (data?.type === "Literal" && typeof data.value === "string")
  const json = serialized(data ?? body) ?? (plain ? undefined : data)
  const entries = !headers || headers.type === "ObjectExpression" ? fields(headers, true) : new Map([["", headers]])
  if (!entries) return
  const contentType = entries.get("content-type") ?? (json && (data || entries.has("")) ? { type: "Literal", value: "application/json" } : undefined)
  entries.delete("content-type")
  for (const key of ["method", "data", "body", "headers"]) options.delete(key)
  return {
    request, verb: verb ?? { type: "Literal", value: "GET" }, headers: [...entries], contentType,
    json, body: json ? undefined : data ?? body, options: [...options],
  }
}

function response(value: Expression | null | undefined, pages: ReadonlySet<string>) {
  if (value?.type !== "AwaitExpression" || value.argument.type !== "CallExpression") return false
  const call = requestCall(value.argument, pages)
  return !!call && "request" in call
}

function comparable(program: Program | Statement, adapt = false) {
  const pages = new Set(["page"])
  const scopes = [{ end: program.end, bindings: new Set<string>() }]
  return JSON.stringify(program, (key: string, node: AnyNode | null | string | number | boolean | bigint) => {
    if (key === "start" || key === "end" || key === "raw") return undefined
    if (typeof node === "bigint") return { bigint: String(node) }
    if (!node || typeof node !== "object") return node
    if (node.type === "CallExpression" && node.callee.type === "Identifier") return requestCall(node) ?? node
    if (!adapt) return node
    while (scopes.length > 1 && node.start >= scopes[scopes.length - 1].end) scopes.pop()
    const bindings = scopes[scopes.length - 1].bindings
    if (node.type === "BlockStatement") scopes.push({ end: node.end, bindings: new Set(bindings) })
    if (node.type === "VariableDeclarator" && node.id.type === "Identifier") {
      const init = node.init
      if ((init?.type === "MemberExpression" && init.property.type === "Identifier" && init.property.name === "page") ||
        (init?.type === "AwaitExpression" && init.argument.type === "CallExpression" &&
          init.argument.callee.type === "MemberExpression" && init.argument.callee.property.type === "Identifier" &&
          init.argument.callee.property.name === "open")) pages.add(node.id.name)
      if (response(node.init, pages)) bindings.add(node.id.name)
      else bindings.delete(node.id.name)
    }
    if (node.type === "AssignmentExpression" && node.left.type === "Identifier") {
      if (node.operator === "=" && response(node.right, pages)) bindings.add(node.left.name)
      else bindings.delete(node.left.name)
    }
    if (node.type !== "CallExpression") return node
    const member = node.callee
    if (!node.arguments.length && member.type === "MemberExpression" && !member.computed &&
      member.property.type === "Identifier" && ["status", "ok"].includes(member.property.name)) {
      const receiver = member.object
      if ((receiver.type === "Identifier" && bindings.has(receiver.name)) || (receiver.type !== "Super" && response(receiver, pages))) return member
    }
    return requestCall(node, pages) ?? node
  })
}

function steps(program: Program) {
  const entry = program.body.find(row => row.type === "ExportDefaultDeclaration")?.declaration
  if (entry?.type === "FunctionDeclaration" || entry?.type === "FunctionExpression" || entry?.type === "ArrowFunctionExpression") {
    const site = entry.params[1]
    if (entry.body.type === "BlockStatement" && site?.type === "Identifier") return { site: site.name, body: entry.body.body, end: entry.body.end - 1 }
  }
}

function pageMethod(call: CallExpression, page: string) {
  const member = call.callee
  if (member.type !== "MemberExpression" || member.computed || member.property.type !== "Identifier") return
  let root = member.object
  while (root.type === "CallExpression" && root.callee.type === "MemberExpression") root = root.callee.object
  return root.type === "Identifier" && root.name === page ? member.property.name : undefined
}

function removeVisit(program: Program, originalLength: number) {
  const extended = steps(program)
  if (!extended || extended.body.length < originalLength + 2) return false
  const { site, body } = extended
  const index = body.findIndex(statement => statement.type === "VariableDeclaration" && statement.declarations.length === 1 &&
    statement.declarations.some(({ init }) => init?.type === "AwaitExpression" && init.argument.type === "CallExpression" &&
      !init.argument.arguments.length && pageMethod(init.argument, site) === "open"))
  const before = body.slice(0, index)
  if (index < 1 || returnsFromCheck(before) || before.some(row => row.type === "ThrowStatement")) return false
  const declaration = body[index]
  if (declaration?.type !== "VariableDeclaration") return false
  const page = declaration.declarations[0].id
  if (page.type !== "Identifier") return false
  return waitsForPage(body.splice(index, body.length - originalLength).slice(1), page.name)
}

function waitsForVisible(call: CallExpression, index: number) {
  const options = call.arguments[index]
  if (options && options.type !== "ObjectExpression") return false
  const args = fields(options)
  const state = args?.get("state")
  return !!args && (!state || (state.type === "Literal" && state.value === "visible"))
}

function waitsForPage(actions: Program["body"], page: string) {
  let waited = false
  for (const action of actions) {
    if (action.type !== "ExpressionStatement" || action.expression.type !== "AwaitExpression" ||
      action.expression.argument.type !== "CallExpression") return false
    const call = action.expression.argument
    const method = pageMethod(call, page)
    if (!method) return false
    if (method === "waitFor" && waitsForVisible(call, 0)) waited = true
    if (method === "waitForSelector" && waitsForVisible(call, 1)) waited = true
  }
  return waited
}

const moduleOptions = { ecmaVersion: "latest", sourceType: "module" } as const

function receiver(node: Expression | undefined, method: string) {
  if (node?.type !== "CallExpression" || node.optional) return
  const member = node.callee
  if (member.type === "MemberExpression" && !member.computed && !member.optional &&
    member.property.type === "Identifier" && member.property.name === method && member.object.type !== "Super") return member.object
}

function syntaxNodes(program: Program | readonly Statement[], enterFunctions = true) {
  const nodes: AnyNode[] = []
  const astNode = (value: unknown): value is AnyNode =>
    !!value && typeof value === "object" && "type" in value && typeof value.type === "string"
  const pending: unknown[] = [program]
  while (pending.length) {
    const value = pending.pop()
    if (astNode(value)) {
      if (!enterFunctions && (value.type === "FunctionDeclaration" || value.type === "FunctionExpression" ||
        value.type === "ArrowFunctionExpression")) continue
      nodes.push(value)
    } else if (!Array.isArray(value)) continue
    const children: readonly unknown[] = Array.isArray(value) ? value : Object.values(value)
    for (let i = children.length - 1; i >= 0; i--) pending.push(children[i])
  }
  return nodes
}

export function returnsFromCheck(body: readonly Statement[]) {
  return syntaxNodes(body, false).some(node => node.type === "ReturnStatement")
}

function databaseStatement(node: Expression | undefined) {
  const database = receiver(node, "prepare")
  return database?.type === "MemberExpression" && !database.computed && !database.optional &&
    database.object.type === "Identifier" && database.object.name === "env" &&
    database.property.type === "Identifier" && database.property.name === "DB"
}

/** @throws {never} */
export function draftWorker(path: string, source: string) {
  try {
    return { program: parse(source, moduleOptions), close: undefined }
  } catch (error) {
    if (!(error instanceof SyntaxError)) return
    const at = "pos" in error && typeof error.pos === "number" ? error.pos : -1
    try {
      if (at > 0 && /^(?:case\b|default\s*:)/.test(source.slice(at))) {
        const program = parse(source.slice(0, at) + "}" + source.slice(at), moduleOptions)
        for (const node of syntaxNodes(program)) {
          if (node.type !== "SwitchStatement") continue
          const index = node.cases.findIndex(label => label.start === at + 1)
          if (index < 1) continue
          const previous = node.cases[index - 1]
          const label = previous.test
          const block = previous.consequent.at(-1)
          const api = label?.type === "Literal" && typeof label.value === "string" && /^\/api(?:\/|$)/.test(label.value)
          if (block?.type === "BlockStatement" && offerCaseClosure(path, at, node.cases[index].start, block.end, api)) {
            return { program, close: at }
          }
        }
        return
      }
      const program = parse(source + "}", moduleOptions)
      const last = program.body.at(-1)
      const entry = last?.type === "ExportDefaultDeclaration" && last.declaration
      const closes = !!entry && entry.type === "ObjectExpression" && entry.end === source.length + 1 &&
        entry.properties.some(field => field.type === "Property" && !field.computed && field.key.type === "Identifier" &&
          field.key.name === "fetch" && field.value.type === "FunctionExpression")
      if (offerWorkerEnd(path, true, closes)) return { program, close: source.length }
    } catch {
      return undefined
    }
  }
}

const literalSql = (value?: AnyNode | null) => value?.type === "Literal" && typeof value.value === "string" ? value.value
  : value?.type === "TemplateLiteral" && !value.expressions.length ? value.quasis[0].value.cooked : undefined

function scopedWrite(nodes: AnyNode[], params: readonly string[], transition = false) {
  const diagnostic = transition ? "Use one UPDATE. In its WHERE clause match the previous status or state, the path ID from params and the member with userId. Check result.changes or the row from RETURNING before reporting success. Report 409 if that state changed."
    : "Use one conditional DELETE. Bind every params field and userId in its WHERE clause with ?. Store const result = await run(sql, ...values), then if (!result.changes) return empty(404). Distinguish a forbidden request with 403 before the write."
  const writes = nodes.filter((node): node is CallExpression => node.type === "CallExpression" &&
    node.callee.type === "Identifier" && ["one", "all", "run"].includes(node.callee.name) &&
    /^\s*(?:DELETE|UPDATE)\b/i.test(literalSql(node.arguments[0]) ?? ""))
  if (writes.length !== 1) return diagnostic
  const write = writes[0]
  const sql = literalSql(write.arguments[0]) ?? ""
  const where = sql.match(/\bWHERE\b(.+?)(?:\bRETURNING\b|;|$)/is)?.[1]
  if (!where || /(?:\bOR\b|--|\/\*|\?\d)/i.test(where)) return diagnostic
  const binds = where.match(/\?/g)?.length ?? 0
  const raw = write.arguments.slice(1)
  const values = raw.length === 1 && raw[0].type === "ArrayExpression" ? raw[0].elements : raw
  if (values.some(value => !value || value.type === "SpreadElement")) return diagnostic
  if ((sql.match(/\?/g)?.length ?? 0) !== values.length || !binds) return diagnostic
  const keys = new Set<string>()
  let caller = false
  for (const arg of values.slice(-binds)) {
    if (!arg) return diagnostic
    const value = arg.type === "CallExpression" && arg.callee.type === "Identifier" &&
      ["Number", "String"].includes(arg.callee.name) && arg.arguments.length === 1 ? arg.arguments[0] : arg
    if (value.type === "Identifier" && value.name === "userId") caller = true
    if (value.type === "MemberExpression" && value.object.type === "Identifier" && value.object.name === "params" &&
      value.property.type === "Identifier" && !value.computed) keys.add(value.property.name)
  }
  const assigned = nodes.find(node => node.type === "VariableDeclarator" && node.init?.type === "AwaitExpression" &&
    node.init.argument === write)
  const name = assigned?.type === "VariableDeclarator" && assigned.id.type === "Identifier" ? assigned.id.name : undefined
  const returns = write.callee.type === "Identifier" && write.callee.name === "one" && /\bRETURNING\b/i.test(sql)
  const checked = !!name && nodes.some(node => {
    if (node.type !== "IfStatement" && node.type !== "ConditionalExpression") return false
    const condition = node.test
    return nodes.some(item => {
      if (item.start < condition.start || item.end > condition.end || item.start < write.end) return false
      return returns ? item.type === "Identifier" && item.name === name
        : item.type === "MemberExpression" && item.object.type === "Identifier" && item.object.name === name &&
          !item.computed && item.property.type === "Identifier" && item.property.name === "changes"
    })
  })
  const bound = params.filter(key => keys.has(key)).length
  if (transition) {
    const guarded = /^\s*UPDATE\b/i.test(sql) && /\b(?:state|status)\s*=\s*(?:\?|['"])/i.test(where)
    return changeWrite(true, guarded, caller && bound > 0 && bound === params.length, checked) ? undefined : diagnostic
  }
  return scopedDeletion(true, caller, params.length, bound, checked) ? undefined : diagnostic
}

function bindsOwner(write: CallExpression, sql: string, table: string) {
  const columns = /^\s*INSERT\s+(?:OR\s+\w+\s+)?INTO\s+"?(\w+)"?\s*\(([^()]*)\)\s*VALUES\s*\(([^()]*)\)(?:\s*RETURNING\b[^;]*)?\s*;?\s*$/i.exec(sql)
  if (!columns || columns[1].toLowerCase() !== table) return false
  const keys = columns[2].split(",").map(key => key.trim().toLowerCase().replace(/^"(\w+)"$/, "$1"))
  const placeholders = columns[3].split(",").map(value => value.trim())
  const at = keys.indexOf("owner")
  const raw = write.arguments.slice(1)
  const values = raw.length === 1 && raw[0].type === "ArrayExpression" ? raw[0].elements : raw
  const match = values[placeholders.slice(0, at).filter(value => value === "?").length]
  const complete = at >= 0 && new Set(keys).size === keys.length && keys.length === placeholders.length &&
    placeholders.every(value => value === "?" || !value.includes("?")) && placeholders[at] === "?" &&
    values.length === placeholders.filter(value => value === "?").length && values.every(value => value && value.type !== "SpreadElement")
  return ownerInsert(true, complete, match?.type === "Identifier" && match.name === "userId")
}

/** @throws {never} */
export function serviceIssue(program: Program, conflict: boolean, removal?: readonly string[], whole = false, ownerTable?: string, stepParams?: readonly string[]) {
  const nodes = syntaxNodes(program)
  const required = stepParams ?? removal
  if (required) {
    const issue = scopedWrite(nodes, required, !!stepParams)
    if (issue) return issue
  }
  const results = new Set<string>()
  const run = (node: AnyNode | null | undefined) => node?.type === "AwaitExpression" && node.argument.type === "CallExpression" &&
    node.argument.callee.type === "Identifier" && node.argument.callee.name === "run"
  const rowFields = new Set(["rows", "results", "insertId", "lastID", "lastInsertRowid", "last_row_id", "meta", "success", "length"])
  const inserts: boolean[] = []
  let random = false, blind = false, invalid = false
  for (const node of nodes) {
    if (node.type === "VariableDeclarator" && run(node.init)) {
      if (node.id.type === "Identifier") results.add(node.id.name)
      if (node.id.type === "ArrayPattern") invalid = true
      if (node.id.type === "ObjectPattern" && node.id.properties.some(item =>
        item.type === "Property" && item.key.type === "Identifier" && rowFields.has(item.key.name))) invalid = true
    }
    if (node.type === "MemberExpression" && (run(node.object) || (node.object.type === "Identifier" && results.has(node.object.name)))) {
      const key = node.computed && node.property.type === "Literal" ? String(node.property.value)
        : !node.computed && node.property.type === "Identifier" ? node.property.name : undefined
      if (key && (rowFields.has(key) || /^\d+$/.test(key))) invalid = true
    }
    if (node.type !== "CallExpression") continue
    const call = node.callee
    const truncates = call.type === "Identifier" && call.name === "parseInt" || call.type === "MemberExpression" &&
      !call.computed && call.object.type === "Identifier" && call.property.type === "Identifier" &&
      (call.object.name === "Math" && ["floor", "ceil", "trunc", "round"].includes(call.property.name) ||
        call.object.name === "Number" && call.property.name === "parseInt")
    const value = node.arguments[0]
    if (losesDecimal(whole, truncates, value?.type === "MemberExpression" && value.object.type === "Identifier" && value.object.name === "params")) {
      return "Reject fractions before saving. Use Number.isSafeInteger on the JSON number. Do not use parseInt or round the input."
    }
    if (call.type === "MemberExpression" && call.object.type === "Identifier" && call.object.name === "Math" &&
        call.property.type === "Identifier" && call.property.name === "random") random = true
    if (call.type === "Identifier" && ["one", "all", "run"].includes(call.name)) {
      const sql = literalSql(node.arguments[0])
      if (ownerTable && sql && /^\s*INSERT\b/i.test(sql)) {
        const table = /^\s*INSERT\s+(?:OR\s+\w+\s+)?INTO\s+"?(\w+)/i.exec(sql)?.[1]
        if (table?.toLowerCase() === ownerTable) inserts.push(bindsOwner(node, sql, ownerTable))
      }
      if (sql && requireInsertResult(call.name === "one", /^\s*INSERT\b/i.test(sql), /\bRETURNING\b/i.test(sql))) {
        return "one() needs INSERT ... RETURNING with every field used on the resulting row. Use run() to read only id and changes."
      }
      if (sql && /^\s*UPDATE\b/i.test(sql) && (!/\bWHERE\b/i.test(sql) ||
          /\bWHERE\s+(?:\w+\.)?\w+\s*=\s*\?\d*\s*(?:RETURNING\b.*)?;?\s*$/is.test(sql))) blind = true
    }
  }
  if (ownerTable && (!inserts.length || inserts.includes(false))) {
    return "Use INSERT INTO " + ownerTable + " (..., owner) VALUES (..., ?) and bind userId at the owner position. Bind each value directly. Do not read ownership from body."
  }
  if (!rejectServiceAssumption(invalid, conflict, random, blind)) return
  return invalid ? "run() returns { id, changes }. Use result.id directly for a new numeric ID or one() with RETURNING for a row."
    : "Do not decide a competing write randomly. Use one UPDATE with a condition on the current state. Return 409 if the change lost the race."
}

function claimWrite(statement: Statement, path: string) {
  if (statement.type !== "VariableDeclaration" || statement.kind !== "const" || statement.declarations.length !== 1) return
  const { id, init } = statement.declarations[0]
  if (id.type !== "Identifier" || init?.type !== "AwaitExpression" || init.argument.type !== "CallExpression") return
  const { callee, arguments: [url, options] } = init.argument
  if (callee.type !== "Identifier" || callee.name !== "fetch" || literalSql(url) !== path || options?.type !== "ObjectExpression") return
  if (literalSql(fields(options)?.get("method")) === "POST") return id.name
}

function throwsRefusal(statement: Statement, response: string) {
  if (statement.type !== "IfStatement" || statement.alternate || statement.test.type !== "UnaryExpression" || statement.test.operator !== "!") return false
  const value = statement.test.argument
  const failure = statement.consequent
  return value.type === "MemberExpression" && !value.computed && value.object.type === "Identifier" && value.object.name === response &&
    value.property.type === "Identifier" && value.property.name === "ok" &&
    (failure.type === "ThrowStatement" || (failure.type === "BlockStatement" && failure.body.length === 1 && failure.body[0].type === "ThrowStatement"))
}

/** @throws {never} */
export function claimRecovery(source: string, route: string) {
  const attempts = [...source.matchAll(/^([ \t]+)try\s*\{\s*const\s+\w+\s*=\s*await\s+fetch\(/gm)]
  const found = []
  for (const attempt of attempts) {
    const start = attempt.index + attempt[1].length
    const prefix = "async () => {"
    try {
      const callback = parseExpressionAt(prefix + source.slice(start, start + 8192), 0, moduleOptions)
      if (callback.type !== "ArrowFunctionExpression" || callback.body.type !== "BlockStatement") continue
      const action = callback.body.body[0]
      if (action?.type !== "TryStatement" || !action.handler || action.finalizer) continue
      const body = action.block.body
      if (body.length < 3) continue
      const name = claimWrite(body[0], route)
      const refresh = body.at(-1)
      const call = refresh?.type === "ExpressionStatement" && refresh.expression.type === "AwaitExpression" ? refresh.expression.argument : undefined
      if (!name || !throwsRefusal(body[1], name) || call?.type !== "CallExpression" || call.arguments.length || call.callee.type !== "Identifier") continue
      const offset = start - prefix.length
      const before = source.slice(start, offset + action.end)
      const handler = source.slice(offset + action.handler.start, offset + action.handler.end)
      if (before.length > 2048 || !handler.includes("console.error(") || !handler.includes("setError(") || /\b(?:409|setLoading)\b/.test(before)) continue
      const boundary = offset + body[1].start
      const indent = source.slice(source.lastIndexOf("\n", boundary) + 1, boundary)
      if (!/^[ \t]+$/.test(indent)) continue
      const loader = call.callee.name
      const insert = [
        "if (" + name + ".status === 409) {",
        "  await " + loader + "()",
        '  setError("Already claimed.")',
        "  return",
        "}",
        "",
      ].join("\n" + indent)
      const after = "setLoading(true)\n" + attempt[1] + source.slice(start, boundary) + insert +
        source.slice(boundary, offset + action.end) + " finally {\n" + attempt[1] + "  setLoading(false)\n" + attempt[1] + "}"
      parse("async function submit() { " + after + " }", moduleOptions)
      found.push({ before, after, loader, start })
    } catch {
      continue
    }
  }
  if (found.length === 1) return found[0]
}

function jsonSuccess(statement: Statement) {
  const result = statement.type === "BlockStatement" && statement.body.length === 1 ? statement.body[0] : statement
  const value = result.type === "ReturnStatement" ? result.argument : undefined
  if (value?.type !== "CallExpression" && value?.type !== "NewExpression") return
  const target = value.type === "NewExpression" ? value.callee : receiver(value, "json")
  const [body, options] = value.arguments
  if (target?.type !== "Identifier" || target.name !== "Response" || !body || body.type === "SpreadElement") return
  if (options) {
    const init = options.type === "ObjectExpression" && fields(options)
    if (!init) return
    const status = init.get("status")
    if (status && (status.type !== "Literal" || status.value !== 200)) return
  }
  return value.type === "NewExpression" ? serialized(body) : body
}

function selectsOne(statement: Statement, previous?: Statement) {
  if (statement.type !== "VariableDeclaration" || statement.declarations.length !== 1) return
  const { id, init } = statement.declarations[0]
  if (id.type !== "Identifier" || init?.type !== "AwaitExpression" ||
    init.argument.type !== "CallExpression" || init.argument.arguments.length) return
  const query = receiver(init.argument, "first")
  if (query?.type !== "CallExpression" || !databaseStatement(query)) return
  const arg = query.arguments[0]
  const binding = previous?.type === "VariableDeclaration" && previous.kind === "const" && previous.declarations.length === 1
    ? previous.declarations[0] : undefined
  const sql = arg?.type === "Identifier" && binding?.id.type === "Identifier" && binding.id.name === arg.name
    ? literalSql(binding.init) : literalSql(arg)
  if (sql && /^\s*SELECT\s+[^;]+;?\s*$/i.test(sql)) return id.name
}

/** @throws {never} */
export function claimListEdit(path: string, source: string, read: string | undefined, journey: string | undefined, line?: number) {
  if (!read || !journey || !journey.includes("await Promise.all(pages.map(submit))")) return
  const expected = "assert.equal(lists.length, 1)"
  const requiresList = journey.includes("const response = await request(" + JSON.stringify(read) + ")") &&
    journey.includes("assert.deepEqual(await records(), [])") && journey.includes("before.map(item => item[display]), [winner]") &&
    (line === undefined ? journey.includes(expected) : journey.split("\n")[line - 1]?.trim() === expected)
  const worker = draftWorker(path, source)
  if (!worker || worker.close !== undefined) return
  const branches: Statement[][] = []
  for (const node of syntaxNodes(worker.program)) {
    if (node.type !== "IfStatement" || node.test.type !== "LogicalExpression" || node.test.operator !== "&&" ||
      node.consequent.type !== "BlockStatement") continue
    const tests = [node.test.left, node.test.right].flatMap(test => test.type === "BinaryExpression" && test.operator === "==="
      ? [{ field: source.slice(test.left.start, test.left.end), value: literalSql(test.right) }] : [])
    if (!tests.some(t => t.field === "request.method" && t.value === "GET") ||
      !tests.some(t => (t.field === "pathname" || t.field === "url.pathname") && t.value === read)) continue
    const body = node.consequent.body
    branches.push(body.length === 1 && body[0].type === "TryStatement" ? body[0].block.body : body)
  }
  const body = branches[0]
  if (!body || body.length < 3) return
  const index = body.length - 3
  const row = selectsOne(body[index], body[index - 1])
  const branch = body[index + 1]
  const last = body[index + 2]
  if (branch.type !== "IfStatement" || branch.alternate || branch.test.type !== "UnaryExpression" ||
    branch.test.operator !== "!" || branch.test.argument.type !== "Identifier" || branch.test.argument.name !== row) return
  const empty = jsonSuccess(branch.consequent)
  const saved = jsonSuccess(last)
  const paired = empty?.type === "ObjectExpression" && !empty.properties.length && saved?.type === "Identifier" && saved.name === row
  if (!offerClaimList(!!read, requiresList, branches.length, !!row, paired) || !paired) return
  const before = source.slice(branch.start, last.end)
  if (before.length > 2048 || source.indexOf(before) !== source.lastIndexOf(before)) return
  const after = source.slice(branch.start, empty.start) + "[]" + source.slice(empty.end, saved.start) +
    "[" + row + "]" + source.slice(saved.end, last.end)
  const changed = draftWorker(path, source.slice(0, branch.start) + after + source.slice(last.end))
  if (changed && changed.close === undefined) return [{ path, before, after }]
}

function returnedInsert(statement: Statement) {
  if (statement.type !== "VariableDeclaration" || statement.declarations.length !== 1) return
  const { id, init } = statement.declarations[0]
  if (id.type !== "Identifier" || init?.type !== "AwaitExpression") return
  const query = receiver(init.argument, "first")
  const prepared = receiver(query, "bind") ?? query
  if (prepared?.type !== "CallExpression" || !databaseStatement(prepared)) return
  const sql = literalSql(prepared.arguments[0])
  if (sql && /^\s*insert\s+into\s+\w+\s*\([\w,\s]{1,384}\)\s+values\s*\([^();]{1,1536}\)\s+on\s+conflict\s*(?:\([\w,\s]+\)\s*)?do\s+nothing\s+returning\s+/i.test(sql)) return id.name
}

function rejectsRow(statement: Statement, name: string) {
  if (statement.type !== "IfStatement" || statement.test.type !== "Identifier" || statement.test.name !== name) return false
  const branch = statement.consequent
  const outcome = branch.type === "BlockStatement" && branch.body.length === 1 ? branch.body[0] : branch
  const value = outcome.type === "ReturnStatement" ? outcome.argument : undefined
  if (value?.type !== "CallExpression" && value?.type !== "NewExpression") return false
  const target = value.type === "NewExpression" ? value.callee : receiver(value, "json")
  const options = value.arguments[1]
  if (target?.type !== "Identifier" || target.name !== "Response" || options?.type !== "ObjectExpression") return false
  const status = fields(options)?.get("status")
  return status?.type === "Literal" && status.value === 409
}

/** @throws {never} */
export function invertedConflict(path: string, source: string, planned: boolean, correcting: boolean) {
  if (!planned || !/\bon\s+conflict\b/i.test(source)) return
  const worker = draftWorker(path, source)
  if (!worker || worker.close !== undefined) return
  for (const node of syntaxNodes(worker.program)) {
    if (node.type !== "BlockStatement") continue
    for (let i = 1; i < node.body.length; i++) {
      const name = returnedInsert(node.body[i - 1])
      const branch = node.body[i]
      if (revisitInsertedRow(path, planned, !!name, !!name && rejectsRow(branch, name), correcting)) {
        return "The insert returns a saved row and the next condition rejects it. See " + path + " at line " +
          source.slice(0, branch.start).split("\n").length + ". Returned row variable (data): " + JSON.stringify(name)
      }
    }
  }
}

/** @throws {never} */
export function writesTable(source: string) {
  const mutation = (value?: string | null) =>
    !!value && /^\s*(?:INSERT(?:\s+OR\s+\w+)?\s+INTO|REPLACE\s+INTO|UPDATE|DELETE\s+FROM)\s+\S/i.test(value)
  try {
    const worker = draftWorker("server/index.mjs", source)
    if (!worker) return false
    const constants = new Map<string, boolean>()
    for (const node of syntaxNodes(worker.program)) {
      if (node.type === "VariableDeclaration" && node.kind === "const") {
        for (const { id, init } of node.declarations) {
          if (id.type === "Identifier") constants.set(id.name, mutation(literalSql(init)))
        }
      }
      if (node.type !== "CallExpression" || !databaseStatement(node)) continue
      const query = node.arguments[0]
      if (query?.type === "Identifier" ? constants.get(query.name) : mutation(literalSql(query))) return true
    }
  } catch {
    return false
  }
  return false
}

function workerIssue(program: Program, path: string, source: string) {
  const line = (offset: number) => source.slice(0, offset).split("\n").length
  for (const node of syntaxNodes(program)) {
    if (node.type === "SwitchStatement") {
      const labels = new Map<string, number>()
      for (const { test } of node.cases) {
        if (test?.type !== "Literal" || typeof test.value !== "string") continue
        const previous = labels.get(test.value)
        const route = /^(?:\/api(?:\/|$)|(?:GET|HEAD|POST|PATCH|PUT|DELETE|OPTIONS)$)/.test(test.value)
        if (previous !== undefined && reviewRouteLabel(path, route, true)) {
          return { kind: "route" as const, diagnostic: "Repeated route in " + path + " at lines " + line(previous) +
            " and " + line(test.start) + ". Switch label (data): " + JSON.stringify(test.value.slice(0, 160)) }
        }
        labels.set(test.value, test.start)
      }
    }
    if (node.type !== "CallExpression") continue
    const first = receiver(node, "bind")
    if (!first) continue
    const base = receiver(first, "bind")
    if (reviewBindings(path, databaseStatement(base ?? first), !!base)) {
      const offset = node.callee.end
      const excerpt = source.slice(Math.max(0, offset - 115), offset + 80)
      return { kind: "bindings" as const, diagnostic: "Repeated D1 bind in " + path + " at line " + line(offset) + ". Source (data): " + JSON.stringify(excerpt) }
    }
  }
}

/** @throws {never} */
export function methodRoutes(path: string, source: string) {
  if (!source.includes("switch")) return
  try {
    const entry = parse(source, moduleOptions).body.find(row => row.type === "ExportDefaultDeclaration")?.declaration
    if (entry?.type !== "ObjectExpression") return
    const method = entry.properties.find(field => field.type === "Property" && !field.computed &&
      field.key.type === "Identifier" && field.key.name === "fetch")
    const handler = method?.type === "Property" && method.value
    if (!handler || handler.type !== "FunctionExpression" || handler.params[0]?.type !== "Identifier" || handler.params[0].name !== "request") return
    const node = handler.body.body.find(row => row.type === "SwitchStatement")
    if (!node || node.discriminant.type !== "Identifier" || node.cases.at(-1)?.test !== null) return
    const cases = node.cases.slice(0, -1)
    const paths = new Set<string>()
    const pairs = new Set<string>()
    const edits = [{ path, before: source.slice(node.start, node.discriminant.end),
      after: source.slice(node.start, node.discriminant.start) + 'request.method + " " + ' + node.discriminant.name }]
    for (const branch of cases) {
      const label = branch.test
      const [guard, end] = branch.consequent
      if (label?.type !== "Literal" || typeof label.value !== "string" || !label.value.startsWith("/api/") ||
        branch.consequent.length !== 2 || end.type !== "BreakStatement" || end.label ||
        guard.type !== "IfStatement" || guard.alternate || guard.test.type !== "BinaryExpression") return
      const { left, operator, right } = guard.test
      if (operator !== "===" || source.slice(left.start, left.end) !== "request.method" ||
        right.type !== "Literal" || typeof right.value !== "string" || !/^(?:GET|HEAD|POST|PUT|DELETE|PATCH|OPTIONS)$/.test(right.value)) return
      const pair = right.value + " " + label.value
      paths.add(label.value)
      pairs.add(pair)
      edits.push({ path, before: source.slice(branch.start, guard.test.end),
        after: source.slice(branch.start, label.start) + JSON.stringify(pair) + source.slice(label.end, guard.test.end) })
    }
    if (offerMethodRoutes(path, cases.length, paths.size, pairs.size) &&
      edits.every(({ before }) => before.length <= 240 && source.indexOf(before) === source.lastIndexOf(before))) return edits
  } catch {
    return undefined
  }
}

function filledInputs(program: Program) {
  const inputs = new Map<string, number>()
  const waits = new Map<string, number>()
  for (const node of syntaxNodes(program)) {
    if (node.type !== "BlockStatement") continue
    const constants = new Map<string, string>()
    for (const statement of node.body) {
      if (statement.type === "VariableDeclaration" && statement.kind === "const") {
        for (const { id, init } of statement.declarations) {
          if (id.type === "Identifier" && init?.type === "Literal" && typeof init.value === "string") constants.set(id.name, init.value)
        }
      }
      if (statement.type !== "ExpressionStatement" || statement.expression.type !== "AwaitExpression") continue
      const call = statement.expression.argument
      if (call.type !== "CallExpression") continue
      const target = receiver(call, "fill")
      const wait = receiver(call, "waitFor")
      const locator = receiver(wait, "first") ?? wait
      const byText = locator?.type === "CallExpression" && receiver(locator, "getByText") && waitsForVisible(call, 0)
      const selector = receiver(call, "waitForSelector") && waitsForVisible(call, 1)
      const helper = call.callee.type === "Identifier" && call.callee.name === "waitForText"
      if (!target && !byText && !selector && !helper) continue
      const field = byText ? locator.arguments[0] : call.arguments[target && target.type !== "CallExpression" ? 1 : 0]
      const text = field?.type === "Literal" ? field.value : field?.type === "Identifier" ? constants.get(field.name) : undefined
      if (typeof text !== "string" || (selector && !text.startsWith("text="))) continue
      const value = selector ? text.slice(5) : text
      if (!value.trim() || value.length > 140) continue
      if (target) inputs.set(value, Math.min(inputs.get(value) ?? call.start, call.start))
      else waits.set(value, Math.max(waits.get(value) ?? call.start, call.start))
    }
  }
  return [...inputs.keys()].filter(value => mayRepeatRead(inputs.get(value) ?? -1, waits.get(value) ?? -1)).slice(0, 6)
}

/** @throws {never} */
export function checksOtherPage(visit: string) {
  try {
    return !/\bother\.page\b|\bsite\.open\b/.test(visit) && waitsForPage(parse(visit, moduleOptions).body, "other")
  } catch {
    return false
  }
}

/** @throws {never} */
export function requestExpression(source: string) {
  try {
    const { body } = parse(source, moduleOptions)
    const call = body.length === 1 && body[0].type === "ExpressionStatement" && body[0].expression
    return call && call.type === "CallExpression" && call.end === source.length &&
      call.callee.type === "Identifier" && !["assert", "other", "page", "site"].includes(call.callee.name)
  } catch {
    return false
  }
}

function assertionRead(statement: Statement) {
  if (statement.type !== "ExpressionStatement") return
  const call = statement.expression
  if (call.type !== "CallExpression" || !pageMethod(call, "assert")) return
  const actual = call.arguments[0]
  if (actual?.type !== "CallExpression" || actual.callee.type !== "MemberExpression" ||
    actual.callee.property.type !== "Identifier" || !["some", "every"].includes(actual.callee.property.name)) return
  const predicate = actual.arguments[0]
  if (predicate?.type !== "ArrowFunctionExpression" || predicate.params[0]?.type !== "Identifier" ||
    predicate.body.type !== "BinaryExpression" || predicate.body.operator !== "===") return
  const field = predicate.body.left
  if (field.type === "MemberExpression" && !field.computed && field.object.type === "Identifier" &&
    field.object.name === predicate.params[0].name && field.property.type === "Identifier") return field.property
}

/** @throws {never} */
export function keepsInterruptedSteps(prior: string, changed: string, line: number) {
  try {
    const before = parse(prior, moduleOptions)
    const after = parse(changed, moduleOptions)
    const original = steps(before)
    const proposed = steps(after)
    if (!original || !proposed) return false
    let index = 0
    for (const step of proposed.body) {
      const saved = original.body[index]
      if (saved && comparable(saved) === comparable(step)) {
        index++
        continue
      }
      const field = saved && assertionRead(saved)
      const next = assertionRead(step)
      if (field && next && prior.slice(0, saved.start).split("\n").length === line) {
        next.name = field.name
        if (comparable(saved) === comparable(step)) {
          index++
          continue
        }
      }
      if (step.type !== "ExpressionStatement" && step.type !== "VariableDeclaration") return false
    }
    if (index !== original.body.length) return false
    proposed.body.splice(0, proposed.body.length, ...original.body)
    return comparable(before) === comparable(after)
  } catch {
    return false
  }
}

/** @throws {never} */
export function visitChoices(source: string) {
  try {
    const program = parse(source, moduleOptions)
    const entry = steps(program)
    if (!entry || entry.site !== "site" || /\botherVisitor\b/.test(source) ||
      returnsFromCheck(entry.body) || entry.body.some(row => row.type === "ThrowStatement")) return
    const inputs = filledInputs(program)
    return inputs.length ? { inputs, end: entry.end } : undefined
  } catch {
    return undefined
  }
}

export function observeInput(source: string, choice: number, reviewingVisitor: boolean) {
  const visit = visitChoices(source)
  if (!visit || !mayObserveInput(reviewingVisitor, visit.inputs.length, choice)) return
  const value = JSON.stringify(visit.inputs[choice - 1])
  const check = "\n  const otherVisitor = await site.open()\n  await otherVisitor.getByText(" + value + ", { exact: true }).first().waitFor()\n"
  return source.slice(0, visit.end) + check + source.slice(visit.end)
}

/** @throws {never} */
export function sharedLoader(path: string, source: string, focus: { code: string; line: number; column: number }) {
  const { code, line, column } = focus
  if (code !== "TS2304" && code !== "TS2552") return
  const rows = source.split("\n")
  if (!rows[line - 1] || column < 1 || column > rows[line - 1].length) return
  const offset = rows.slice(0, line - 1).reduce((at, row) => at + row.length + 1, column - 1)
  const start = [...source.slice(0, offset).matchAll(/^([ \t]*)(?:React\.)?useEffect\s*\(/gm)].at(-1)
  if (!start) return
  const end = source.indexOf("\n" + start[1] + "return", offset)
  if (end < 0 || end - start.index > 32000) return
  let part = source.slice(start.index, end)
  let calledAt = offset - start.index
  try {
    let program: Program
    try {
      program = parse(part, moduleOptions)
    } catch {
      const statement = rows[line - 1]
      if (!path.endsWith(".tsx") || !/^\s*(?:(?:await|void)\s+)?[A-Za-z_$][\w$]*\(\);?\s*$/.test(statement)) return
      const mount = parseExpressionAt(part, start[1].length, moduleOptions)
      const between = part.slice(mount.end, calledAt - column + 1)
      if (!/^;?\s*\n/.test(between) || /^(?:}|\s*(?:export\b|function\s+[A-Z]))/m.test(between)) return
      const effect = part.slice(0, mount.end)
      const isolated = parse(statement, moduleOptions)
      if (isolated.body.length !== 1) return
      calledAt = effect.length + 2 + column - 1
      part = effect + ";\n" + statement
      program = parse(part, moduleOptions)
    }
    const first = program.body[0]
    if (first?.type !== "ExpressionStatement" || first.expression.type !== "CallExpression") return
    const [effect, deps] = first.expression.arguments
    if (effect?.type !== "ArrowFunctionExpression" || effect.body.type !== "BlockStatement" || deps?.type !== "ArrayExpression") return
    const [declaration, initial] = effect.body.body
    if (declaration?.type !== "VariableDeclaration" || declaration.kind !== "const" || declaration.declarations.length !== 1 ||
      initial?.type !== "ExpressionStatement") return
    const { init, id } = declaration.declarations[0]
    const call = initial.expression.type === "UnaryExpression" && initial.expression.operator === "void" ? initial.expression.argument : initial.expression
    if (id.type !== "Identifier" || init?.type !== "ArrowFunctionExpression" || !init.async || init.params.length ||
      call.type !== "CallExpression" || call.callee.type !== "Identifier" || call.callee.name !== id.name || call.arguments.length) return
    const same = syntaxNodes(program).some(node => node.type === "CallExpression" && !node.arguments.length &&
      node.callee.type === "Identifier" && node.callee.name === id.name && node.start > first.end && node.callee.start === calledAt)
    const before = part.slice(first.start, declaration.end)
    if (before.length > 4096 || source.indexOf(before) !== source.lastIndexOf(before)) return
    const after = part.slice(declaration.start, declaration.end) + "\n\n" + start[1] + part.slice(first.start, declaration.start).trimEnd()
    const changed = parse(part.slice(0, first.start) + after + part.slice(declaration.end), moduleOptions)
    const isolated = !deps.elements.length && !effect.params.length && !effect.async && effect.body.body.length === 2 && first.expression.arguments.length === 2
    if (offerSharedLoader(code, /\.[jt]sx$/.test(path), same, isolated, changed.body.length === program.body.length + 1)) return [{ path, before, after }]
  } catch {
    return undefined
  }
}

/** @throws {never} */
export function delayedRoute(path: string, source: string) {
  try {
    const calls = syntaxNodes(parse(source, moduleOptions)).filter((node): node is CallExpression =>
      node.type === "CallExpression" && !!receiver(node, "route") && node.arguments.length === 3 &&
      /^\{\s*times\s*:\s*1\s*\}$/.test(source.slice(node.arguments[2].start, node.arguments[2].end)))
    const call = calls[0]
    const handler = call?.arguments[1]
    if (handler?.type !== "ArrowFunctionExpression" || !handler.async || handler.params.length !== 1 ||
      handler.params[0].type !== "Identifier" || handler.body.type !== "BlockStatement" || handler.body.body.length !== 2) return
    const [delay, resume] = handler.body.body.map(row =>
      row.type === "ExpressionStatement" && row.expression.type === "AwaitExpression" ? row.expression.argument : undefined)
    const waits = delay?.type === "MemberExpression" && !delay.computed && !delay.optional &&
      delay.object.type === "Identifier" && delay.property.type === "Identifier" && delay.property.name === "promise"
    const route = receiver(resume, "fallback")
    const forwards = route?.type === "Identifier" && route.name === handler.params[0].name &&
      resume?.type === "CallExpression" && !resume.arguments.length
    const before = source.slice(call.start, call.end)
    const unique = before.length <= 2048 && source.indexOf(before) === source.lastIndexOf(before) &&
      /^\s*,\s*$/.test(source.slice(handler.end, call.arguments[2].start))
    if (keepDelayedRoute(calls.length, waits, forwards, unique)) {
      return { path, before, after: source.slice(call.start, handler.end) + source.slice(call.arguments[2].end, call.end) }
    }
  } catch {
    return undefined
  }
}

/** @throws {never} */
export function standaloneCases(path: string, source: string, kind: string, line: number, column: number) {
  if (!source || /\brunCase\b/.test(source)) return
  const rows = source.split("\n")
  if (!rows[line - 1] || column > rows[line - 1].length) return
  const offset = rows.slice(0, line - 1).reduce((at, row) => at + row.length + 1, column - 1)
  try {
    const program = parse(source, moduleOptions)
    const entry = program.body.find(row => row.type === "ExportDefaultDeclaration")?.declaration
    if (!entry || (entry.type !== "FunctionDeclaration" && entry.type !== "FunctionExpression" && entry.type !== "ArrowFunctionExpression") ||
      !entry.async || entry.body.type !== "BlockStatement") return
    const edits: Array<{ path: string; before: string; after: string }> = []
    let matches = false
    for (const statement of entry.body.body) {
      if (statement.type !== "ExpressionStatement" || statement.expression.type !== "CallExpression") continue
      const { callee, arguments: args, optional } = statement.expression
      const [title, body] = args
      if (optional || callee.type !== "Identifier" || !["it", "test"].includes(callee.name) || args.length !== 2 ||
        title.type !== "Literal" || typeof title.value !== "string" ||
        body.type !== "ArrowFunctionExpression" || !body.async || body.params.length) continue
      const before = source.slice(callee.start, body.start)
      if (before.length > 2048 || source.indexOf(before) !== source.lastIndexOf(before)) return
      if (callee.start === offset) matches = true
      const helper = edits.length ? "" : "const runCase = async (_title, action) => action()\n" +
        (source.slice(source.lastIndexOf("\n", callee.start) + 1, callee.start).match(/^[ \t]*/)?.[0] ?? "")
      edits.push({ path, before, after: helper + "await runCase" + source.slice(callee.end, body.start) })
    }
    const refs = syntaxNodes(program).filter(node => node.type === "Identifier" && (node.name === "it" || node.name === "test"))
    if (offerDirectCases(kind, matches, edits.length, refs.length)) return edits
  } catch {
    return undefined
  }
}

/** @throws {never} */
export function quoteSelectors(firstEntry: boolean, source: string) {
  if (!firstEntry || !source.includes("[")) return source
  try {
    parse(source, moduleOptions)
    return source
  } catch {
    const selectors = new Map<number, string>()
    const candidate = source.replace(/(["'])([a-zA-Z][\w-]*\[[\w-]+=\1[\w -]+\1\])\1/g,
      (_all, quote: string, value: string, offset: number) => {
        selectors.set(offset, value)
        const outer = quote === "'" ? '"' : "'"
        return outer + value + outer
      })
    if (!selectors.size) return source
    try {
      const program = parse(candidate, moduleOptions)
      let confirmed = 0
      for (const node of syntaxNodes(program)) {
        if (node.type !== "CallExpression" || !["locator", "click", "fill", "waitForSelector", "selectOption"].some(method => receiver(node, method))) continue
        const arg = node.arguments[0]
        if (arg?.type === "Literal" && typeof arg.value === "string" && selectors.get(arg.start) === arg.value) confirmed++
      }
      return quoteNewSelectors(firstEntry, true, selectors.size, confirmed) ? candidate : source
    } catch {
      return source
    }
  }
}

/** @throws {never} */
export function moduleIssue(path: string, source: string) {
  if (path === "src/App.tsx") {
    try {
      parseScreen(source, { sourceType: "module", plugins: ["typescript", "jsx"] })
    } catch (error) {
      const location = error instanceof SyntaxError && /\((\d+):(\d+)\)$/.exec(error.message)
      if (!location) return undefined
      const line = Number(location[1])
      const offset = Number(location[2])
      const lines = source.split("\n")
      const nearby = lines.slice(Math.max(0, line - 7), line + 6).map((text, i) => {
        const at = i + Math.max(1, line - 6)
        const start = at === line ? Math.max(0, offset - 160) : 0
        return at + " " + text.slice(start, start + 320)
      })
      const diagnostic = "Invalid TSX in " + path + " at line " + line + ", column " + (offset + 1) +
        ". Parser message and nearby source (data): " + JSON.stringify([error.message.slice(0, 200), ...nearby])
      return { kind: "syntax" as const, diagnostic }
    }
    return undefined
  }
  try {
    const program = parse(source, moduleOptions)
    if (source.includes("bind") || source.includes("switch")) return workerIssue(program, path, source)
  } catch (error) {
    const match = error instanceof SyntaxError && /\((\d+):(\d+)\)$/.exec(error.message)
    if (!match) return undefined
    const line = Number(match[1])
    const offset = Number(match[2])
    const reason = error.message.includes("already been declared") ? "Duplicate declaration" : "Invalid JavaScript"
    const lines = source.split("\n")
    const atEnd = line === lines.length && offset === lines[line - 1].length
    const excerpt = atEnd ? source.slice(-200) : lines[line - 1]?.slice(Math.max(0, offset - 100), offset + 100)
    const diagnostic = (atEnd ? "Unexpected end of file. Check every closing brace, bracket and parenthesis" : reason) + " in " + path + " at line " + line + ", column " + (offset + 1) + ". Source (data): " + JSON.stringify(excerpt)
    return { kind: "syntax" as const, diagnostic }
  }
  return undefined
}

/** @throws {never} */
export function submittedField(path: string, source: string, { code, line, column }: { code: string; line: number; column: number }) {
  if (!path.endsWith(".tsx") || !source.includes("onSubmit=") || /\b(?:FormData|form\s*=)/.test(source)) return
  const before = source.split("\n")[line - 1]
  if (!before || before.length > 2048 || source.indexOf(before) !== source.lastIndexOf(before)) return
  const event = /^\s*<form\s+onSubmit=\{\(?([A-Za-z_]\w*)\)?\s*=>\s*\{\s*\1\.preventDefault\(\);\s*\w+\(([^;\n]+)\);?\s*\}\}\s*>\s*$/.exec(before)
  if (!event) return
  const value = event[2]
  const direct = /^(\w+)\.(?:currentTarget|target)\.(?:elements\.)?([A-Za-z_]\w*)\.value$/.exec(value)
  const selector = /^(\w+)\.(?:currentTarget|target)\.querySelector(?:<HTMLInputElement>)?\((['"])input\[name=(['"])([A-Za-z_]\w*)\3\]\2\)\??\.value$/.exec(value)
  const key = direct?.[2] ?? selector?.[4]
  if (!key || (direct?.[1] ?? selector?.[1]) !== event[1]) return
  const start = before.indexOf(value)
  const at = column - 1 - start
  const matched = code === "TS2345" ? !!selector && at === 0 :
    at === value.length - 5 || (!!direct && (at === value.length - 6 - key.length || at === value.indexOf(".elements.") + 1 && at > 0))
  const opening = source.indexOf(before)
  const end = source.indexOf("</form>", opening)
  if (end < 0 || end - opening > 12000) return
  try {
    const node = parseMarkup(source.slice(opening, end + 7), { plugins: ["jsx", "typescript"] })
    if (node.type !== "JSXElement") return
    let fields = 0, text = false
    for (const child of node.children) {
      if (child.type === "JSXText") continue
      if (child.type !== "JSXElement" || child.openingElement.name.type !== "JSXIdentifier") return
      const tag = child.openingElement.name.name
      const attrs = child.openingElement.attributes
      if (attrs.some(a => a.type !== "JSXAttribute" || a.name.type !== "JSXIdentifier" || a.name.name === "form")) return
      const names = attrs.flatMap(a => a.type === "JSXAttribute" && a.name.name === "name" ? [a] : [])
      if (tag === "label" || tag === "button") {
        if (names.length || child.children.some(item => item.type === "JSXElement")) return
        continue
      }
      if (tag !== "input" && tag !== "textarea") return
      fields++
      if (names.length !== 1 || names[0].value?.type !== "StringLiteral" || names[0].value.value !== key) return
      text = attrs.every(a => a.type === "JSXAttribute" && a.name.name !== "disabled" && a.name.name !== "multiple" &&
        (a.name.name !== "type" || (a.value?.type === "StringLiteral" && ["text", "search", "url", "email", "tel"].includes(a.value.value))))
      if (selector && tag !== "input") return
    }
    if (!offerSubmitRead(code, matched, true, fields, text)) return
    const read = "String(new FormData(" + event[1] + ".currentTarget).get(" + JSON.stringify(key) + ') ?? "")'
    const after = before.slice(0, start) + read + before.slice(start + value.length)
    parseScreen(source.replace(before, () => after), { sourceType: "module", plugins: ["jsx", "typescript"] })
    return { path, before, after }
  } catch {
    return
  }
}

/** @throws {never} */
export function protectDraft(source: string, path: string, covered: boolean) {
  if (!covered || !source.includes("useState") || /\b(?:savingDraft|setSavingDraft)\b/.test(source)) return
  const forms = [...source.matchAll(/<form\b[^>]*\bonSubmit=\{(\w+)\}[^>]*>/g)]
  const fields = [...source.matchAll(/<(?:input|textarea|select)\b[^>]*>/g)]
  const buttons = source.match(/<button\b[^>]*>/g)
  if (forms.length !== 1 || fields.length !== 1 || buttons?.length !== 1) return
  const value = /\bvalue=\{(\w+)\}/.exec(fields[0][0])?.[1]
  const disabled = /\bdisabled=\{([^{}\n]+)\}/.exec(buttons[0])
  if (!value || !disabled || !/\btype=["']submit["']/.test(buttons[0]) || !disabled[1].includes(value)) return
  try {
    const body = parseScreen(source, { sourceType: "module", plugins: ["jsx", "typescript"] }).program.body
    const entry = body.find(item => item.type === "ExportDefaultDeclaration")?.declaration
    if (entry?.type !== "FunctionDeclaration") return
    const declarations = entry.body.body.flatMap(line => line.type === "VariableDeclaration" ? [line] : [])
    const field = declarations.find(line => line.declarations.length === 1 && line.declarations[0].id.type === "ArrayPattern" &&
      line.declarations[0].id.elements[0]?.type === "Identifier" && line.declarations[0].id.elements[0].name === value)
    const init = field?.declarations[0]
    const setter = init?.id.type === "ArrayPattern" && init.id.elements[1]
    if (!field || !setter || setter.type !== "Identifier" || init?.init?.type !== "CallExpression" ||
      init.init.callee.type !== "Identifier" || init.init.callee.name !== "useState" ||
      init.init.arguments[0]?.type !== "StringLiteral" || init.init.arguments[0].value !== "") return
    const handler = declarations.flatMap(line => line.declarations)
      .find(node => node.id.type === "Identifier" && node.id.name === forms[0][1])?.init
    if (handler?.type !== "ArrowFunctionExpression" || !handler.async || handler.body.type !== "BlockStatement") return
    const action = handler.body.body.at(-1)
    if (action?.type !== "TryStatement" || !action.handler || action.finalizer || action.start == null || action.end == null) return
    const block = action.block.body
    const clear = block.find(node => node.type === "ExpressionStatement" && node.expression.type === "CallExpression" &&
      node.expression.callee.type === "Identifier" && node.expression.callee.name === setter.name && node.expression.arguments.length === 1 &&
      node.expression.arguments[0].type === "StringLiteral" && node.expression.arguments[0].value === "")
    if (clear?.start == null || clear.end == null || field.start == null || field.end == null || handler.start == null) return
    const before = source.slice(action.start, action.end)
    const start = source.slice(handler.start, action.start)
    const saving = source.slice(action.start, clear.start)
    const calls = [...saving.matchAll(/\bawait\s+fetch\(\s*(["'])([^'"]+)\1\s*,\s*\{/g)]
    if (!start.includes(".preventDefault()") || calls.length !== 1 || calls[0][2] !== path || !saving.includes("JSON.stringify(") ||
      !saving.includes(value) || !/\bmethod:\s*['"]POST['"]/.test(saving) || before.length > 4096) return
    const guarded = /\b(?:saving|posting|pending|submitting|busy|isSubmitting|isSaving|isPending|isPosting)\b/i.test(disabled[1])
    const declaration = source.slice(field.start, field.end)
    const indent = source.slice(0, action.start).split("\n").at(-1) ?? ""
    if (indent.trim()) return
    const first = "if (savingDraft) return\n" + indent + "setSavingDraft(true)\n" + indent
    const current = value === "current" ? "stored" : "current"
    const reset = setter.name + "(" + current + " => " + current + " === " + value + " ? '' : " + current + ");"
    const last = " finally {\n" + indent + "  setSavingDraft(false)\n" + indent + "}"
    const replacements: Array<[string, string]> = [
      [declaration, declaration + "\n  const [savingDraft, setSavingDraft] = useState(false)"],
      [before, first + saving + reset + source.slice(clear.end, action.end) + last],
      [disabled[0], "disabled={savingDraft || (" + disabled[1] + ")}"],
    ]
    let next = source
    for (const [from, to] of replacements) {
      if (!next.includes(from) || next.indexOf(from) !== next.lastIndexOf(from)) return
      next = next.replace(from, () => to)
    }
    const parsed = parseScreen(next, { sourceType: "module", plugins: ["jsx", "typescript"] })
    const writes = source.match(/\bmethod:\s*['"]POST['"]/g)?.length ?? 0
    const controlled = fields[0][0].includes("onChange=") && new RegExp("\\b" + value + "\\b").test(saving)
    if (protectSubmittedDraft(covered, fields.length, writes, controlled, guarded, !parsed.errors?.length)) return replacements
  } catch {
    return undefined
  }
}

/** @throws {never} */
export function keepFormVisible(source: string, publicList: boolean): [string, string] | undefined {
  if (!publicList || !source.includes("<form")) return
  try {
    const app = parseScreen(source, { sourceType: "module", plugins: ["jsx", "typescript"] }).program.body
      .find(item => item.type === "ExportDefaultDeclaration")?.declaration
    if (app?.type !== "FunctionDeclaration") return
    const last = app.body.body.at(-1)
    if (last?.type !== "ReturnStatement" || last.argument?.type !== "JSXElement") return
    const states = new Set<string>()
    const lists = new Set<string>()
    for (const line of app.body.body) {
      if (line.type !== "VariableDeclaration") continue
      for (const { id, init } of line.declarations) {
        if (id.type !== "ArrayPattern" || id.elements[0]?.type !== "Identifier" || init?.type !== "CallExpression" ||
          init.callee.type !== "Identifier" || init.callee.name !== "useState") continue
        const value = init.arguments[0]
        if (value?.type === "BooleanLiteral") states.add(id.elements[0].name)
        if (value?.type === "ArrayExpression" && !value.elements.length) lists.add(id.elements[0].name)
      }
    }
    for (const node of last.argument.children) {
      if (node.type !== "JSXExpressionContainer" || node.expression.type !== "ConditionalExpression") continue
      const { test, alternate } = node.expression
      if (test.type !== "Identifier" || !/^(?:is)?[Ll]oading$/.test(test.name) || !states.has(test.name)) continue
      if (alternate.type === "ConditionalExpression" && (alternate.test.type !== "Identifier" ||
          !/^(?:error|loadError)$/.test(alternate.test.name))) continue
      const branch = alternate.type === "ConditionalExpression" ? alternate : node.expression
      const view = branch.alternate
      if (view.type !== "JSXElement" || view.start == null || view.end == null || branch.consequent.end == null) continue
      const form = source.slice(view.start, view.end)
      const submits = form.match(/<button\b[^>]*>/g)
      if (!/<form\s/.test(form) || !/<(?:input|textarea|select)\b/.test(form) || submits?.length !== 1) continue
      const [button] = submits
      const guard = /\bdisabled=\{\s*(?:savingDraft\s*\|\|\s*\()?(\w+)\s*(?:\}|\|\|)/.exec(button)
      const guarded = /\btype=["']submit["']/.test(button) && guard?.[1] === test.name
      const rows = [...form.matchAll(/\{(\w+)\.map\s*\(/g)]
      const initialized = rows.length > 0 && rows.length === form.split(".map(").length - 1 && rows.every(row => lists.has(row[1]))
      const boundary = source.slice(branch.consequent.end, view.start)
      if (!/^\s*\)\s*:\s*\(\s*$/.test(boundary)) continue
      const before = source.slice(branch.consequent.end, view.openingElement.end ?? view.start)
      const after = before.replace(":", ": null}{")
      if (source.indexOf(before) !== branch.consequent.end || source.lastIndexOf(before) !== branch.consequent.end) continue
      const result = parseScreen(source.replace(before, () => after), { sourceType: "module", plugins: ["jsx", "typescript"] })
      if (offerMountedForm(publicList, source.match(/<form\b/g)?.length ?? 0, guarded, initialized, !result.errors?.length)) return [before, after]
    }
  } catch {
    return undefined
  }
}

/** @throws {never} */
export function keepsJourney(prior: string, changed: string, issue: "visitor" | "request") {
  try {
    const before = parse(prior, moduleOptions)
    const after = parse(changed, moduleOptions)
    if (issue === "request") {
      const expected = comparable(before, true)
      return comparable(before) !== expected && expected === comparable(after)
    }
    const original = steps(before)
    return !!original && removeVisit(after, original.body.length) && comparable(before) === comparable(after)
  } catch {
    return false
  }
}
