// spec/chat/index.md, "Story: Talk to one chat per project"
import { parse, type AnyNode, type CallExpression, type Program } from "acorn"

function requestCall(call: CallExpression) {
  const target = call.callee
  const [path, init] = call.arguments
  if (target.type !== "MemberExpression" || target.computed || target.property.type !== "Identifier" ||
    path?.type !== "Literal" || typeof path.value !== "string" || !/^\/api(?:[/?]|$)/.test(path.value)) return
  const method = target.property.name
  if (method === "goto") return { ...call, callee: { ...target, property: { type: "Identifier", name: "reload" } }, arguments: [] }
  const source = target.object
  if (source.type !== "MemberExpression" || source.property.type !== "Identifier" || source.property.name !== "request" ||
    !["get", "post", "put", "patch", "delete", "fetch"].includes(method)) return
  const callee = { type: "Identifier", name: "request" }
  if (method === "get" || method === "fetch") return { ...call, callee }
  if (init && init.type !== "ObjectExpression") return
  const properties = init?.properties ?? []
  if (properties.some(p => p.type !== "Property" || p.key.type !== "Identifier" || p.key.name === "method")) return
  const verb = { type: "Property", method: false, shorthand: false, computed: false,
    key: { type: "Identifier", name: "method" }, value: { type: "Literal", value: method.toUpperCase() }, kind: "init" }
  return { ...call, callee, arguments: [path, { type: "ObjectExpression", properties: [verb, ...properties] }] }
}

function comparable(program: Program, adapt = false) {
  const bindings = new Set<string>()
  return JSON.stringify(program, (key: string, node: AnyNode | null | string | number | boolean | bigint) => {
    if (key === "start" || key === "end" || key === "raw") return undefined
    if (typeof node === "bigint") return { bigint: String(node) }
    if (!adapt || !node || typeof node !== "object") return node
    if (node.type === "VariableDeclarator" && node.id.type === "Identifier" && node.init?.type === "AwaitExpression" &&
      node.init.argument.type === "CallExpression" && requestCall(node.init.argument)) bindings.add(node.id.name)
    if (node.type !== "CallExpression") return node
    const member = node.callee
    if (!node.arguments.length && member.type === "MemberExpression" && member.property.type === "Identifier" && ["status", "ok"].includes(member.property.name)) {
      const receiver = member.object
      if ((receiver.type === "AwaitExpression" && receiver.argument.type === "CallExpression" && requestCall(receiver.argument)) ||
        (receiver.type === "Identifier" && bindings.has(receiver.name))) return member
    }
    return requestCall(node) ?? node
  })
}

function steps(program: Program) {
  const entry = program.body.find(row => row.type === "ExportDefaultDeclaration")?.declaration
  if (entry?.type === "FunctionDeclaration" || entry?.type === "FunctionExpression" || entry?.type === "ArrowFunctionExpression") {
    if (entry.body.type === "BlockStatement") return entry.body.body
  }
}

/** @throws {never} */
export function keepsJourney(prior: string, changed: string, issue: "visitor" | "request") {
  try {
    const options = { ecmaVersion: "latest", sourceType: "module" } as const
    const before = parse(prior, options)
    const after = parse(changed, options)
    if (issue === "request") {
      const expected = comparable(before, true)
      return comparable(before) !== expected && expected === comparable(after)
    }
    const original = steps(before)
    const extended = steps(after)
    if (!original || !extended || extended.length <= original.length) return false
    const visit = extended.findIndex(statement => statement.type === "VariableDeclaration" &&
      statement.declarations.some(({ init }) => init?.type === "AwaitExpression" && init.argument.type === "CallExpression" &&
        init.argument.callee.type === "MemberExpression" && init.argument.callee.property.type === "Identifier" &&
        init.argument.callee.property.name === "open"))
    if (visit < 0) return false
    extended.splice(visit, extended.length - original.length)
    return comparable(before) === comparable(after)
  } catch {
    return false
  }
}
