// spec/chat/index.md, "Story: Talk to one chat per project"
import { parse, type AnyNode, type CallExpression, type Expression, type ObjectExpression, type Program, type Statement } from "acorn"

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
    if (entry.body.type === "BlockStatement" && site?.type === "Identifier") return { site: site.name, body: entry.body.body }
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
  if (index < 1 || body.slice(0, index).some(row => row.type === "ReturnStatement" || row.type === "ThrowStatement")) return false
  const declaration = body[index]
  if (declaration?.type !== "VariableDeclaration") return false
  const page = declaration.declarations[0].id
  if (page.type !== "Identifier") return false
  return waitsForPage(body.splice(index, body.length - originalLength).slice(1), page.name)
}

function waitsForPage(actions: readonly Statement[], page: string) {
  let waited = false
  for (const action of actions) {
    if (action.type !== "ExpressionStatement" || action.expression.type !== "AwaitExpression" ||
      action.expression.argument.type !== "CallExpression") return false
    const call = action.expression.argument
    const method = pageMethod(call, page)
    if (!method) return false
    if (method === "waitFor" || method === "waitForSelector") {
      const options = call.arguments[method === "waitFor" ? 0 : 1]
      if (options && options.type !== "ObjectExpression") continue
      const args = fields(options)
      const state = args?.get("state")
      if (args && (!state || (state.type === "Literal" && state.value === "visible"))) waited = true
    }
  }
  return waited
}

const moduleOptions = { ecmaVersion: "latest", sourceType: "module" } as const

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
export function moduleSyntaxIssue(path: string, source: string) {
  try {
    parse(source, moduleOptions)
  } catch (error) {
    const match = error instanceof SyntaxError && /\((\d+):(\d+)\)$/.exec(error.message)
    if (!match) return undefined
    const line = Number(match[1])
    const offset = Number(match[2])
    const reason = error.message.includes("already been declared") ? "Duplicate declaration" : "Invalid JavaScript"
    const excerpt = source.split("\n")[line - 1]?.slice(Math.max(0, offset - 100), offset + 100)
    return reason + " in " + path + " at line " + line + ", column " + (offset + 1) + ". Source (data): " + JSON.stringify(excerpt)
  }
  return undefined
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
