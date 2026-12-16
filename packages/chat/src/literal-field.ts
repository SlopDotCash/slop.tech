// spec/chat/index.md, "Story: Talk to one chat per project"
import { parse } from "@babel/parser"
import { offerLiteralField } from "../gen/chat.ts"

type Point = { code: string; line: number; column: number }
type Statement = ReturnType<typeof parse>["program"]["body"][number]
type Expression = Extract<Statement, { type: "ExpressionStatement" }>["expression"]
type Call = Extract<Expression, { type: "CallExpression" }>
type Identifier = Extract<Expression, { type: "Identifier" }>

/** @throws {never} */
export function propertyAt(text: string | undefined, point: Point) {
  if (!text || point.code !== "TS2339" || point.column < 2) return
  const start = point.column - 1
  const name = /^[a-zA-Z_$][\w$]{0,99}(?![\w$])/.exec(text.slice(start))?.[0]
  if (!name || text[start - 1] !== ".") return
  const prefix = text.slice(Math.max(0, start - 256), start)
  const receiver = /(?:^|[^\w$.])([a-zA-Z_$][\w$]*)\??\.$/.exec(prefix)?.[1]
  const selector = name === "value" && /\.querySelector\([^()]*\)\??\.$/.test(prefix)
  return { name, receiver, selector }
}

function kind<K extends Expression["type"]>(value: unknown, type: K): value is Extract<Expression, { type: K }> {
  return !!value && typeof value === "object" && "type" in value && value.type === type
}

function nodes(root: unknown, visit: (value: unknown, parent: unknown) => void, parent?: unknown) {
  if (!root || typeof root !== "object") return
  if (Array.isArray(root)) {
    for (const child of root) nodes(child, visit, parent)
  } else if ("type" in root) {
    visit(root, parent)
    for (const child of Object.values(root)) nodes(child, visit, root)
  }
}

function bound(root: unknown, id: Identifier, use: "row" | "list" | "data" | "type", key?: string, alias?: Identifier) {
  const permitted = new Set<unknown>([id, alias])
  let unique = true
  nodes(root, (node, parent) => {
    if (kind(node, "CallExpression") && kind(node.callee, "MemberExpression") && !node.callee.computed &&
      kind(node.callee.property, "Identifier") && node.callee.property.name === "map" && use === "list") {
      const list = node.callee.object
      if (!key) permitted.add(list)
      else if (kind(list, "MemberExpression") && !list.computed && kind(list.property, "Identifier") &&
        list.property.name === key) permitted.add(list.object)
    }
    if (!kind(node, "Identifier") || node.name !== id.name || permitted.has(node)) return
    if (use === "type") {
      unique = false
      return
    }
    if (kind(parent, "MemberExpression") || kind(parent, "OptionalMemberExpression")) {
      if (!parent.computed && parent.property === node) return
      if (parent.object === node && !parent.computed && kind(parent.property, "Identifier") &&
        (use === "row" || use === "list" && key && parent.property.name !== key)) return
    }
    if (parent && typeof parent === "object" && "type" in parent) {
      if (parent.type === "TSTypeQuery") return
      if (parent.type === "ObjectProperty" && "key" in parent && parent.key === node &&
        "computed" in parent && !parent.computed && "shorthand" in parent && !parent.shorthand) return
    }
    unique = false
  })
  return unique
}

function member(node: Expression | undefined, name: string) {
  if (node?.type !== "ObjectExpression") return
  const values = []
  for (const entry of node.properties) {
    if (entry.type !== "ObjectProperty" || entry.computed || entry.key.type !== "Identifier" && entry.key.type !== "StringLiteral") return
    if ((entry.key.type === "Identifier" ? entry.key.name : entry.key.value) === name) values.push(entry.value)
  }
  return values.length === 1 ? values[0] : undefined
}

function correction(source: string, point: Point, name: string, receiver: string) {
  const program = parse(source, { sourceType: "module", plugins: ["typescript", "jsx"] }).program
  const mappings: Call[] = []
  let location: number | undefined
  nodes(program, node => {
    if (kind(node, "MemberExpression") && !node.computed && node.object.type === "Identifier" && node.object.name === receiver &&
      node.property.type === "Identifier" && node.property.name === name &&
      node.property.loc?.start.line === point.line && node.property.loc.start.column === point.column - 1) location = node.property.start ?? undefined
    if (!kind(node, "CallExpression") || node.callee.type !== "MemberExpression" || node.callee.computed ||
      node.callee.property.type !== "Identifier" || node.callee.property.name !== "map") return
    const [fn] = node.arguments
    if (fn?.type === "ArrowFunctionExpression" && fn.params[0]?.type === "Identifier" && fn.params[0].name === receiver &&
      fn.loc && fn.loc.start.line <= point.line && fn.loc.end.line >= point.line) mappings.push(node)
  })
  if (location === undefined || mappings.length !== 1) return
  const { callee, arguments: [fn] } = mappings[0]
  if (callee.type !== "MemberExpression" || fn.type !== "ArrowFunctionExpression" || fn.params[0].type !== "Identifier" ||
    fn.body.start == null || fn.body.end == null || fn.params[0].typeAnnotation) return
  const located = location >= fn.body.start && location < fn.body.end
  const matched = bound(fn, fn.params[0], "row")
  const list = callee.object
  const key = list.type === "MemberExpression" && !list.computed && list.property.type === "Identifier" ? list.property.name : undefined
  const variable = list.type === "MemberExpression" && key ? list.object : list
  if (variable.type !== "Identifier") return
  const bindings = program.body.flatMap(statement => statement.type === "VariableDeclaration" && statement.kind === "const" ? statement.declarations : [])
  const declaration = bindings.find(d => d.id.type === "Identifier" && d.id.name === variable.name)
  if (!declaration || declaration.id.type !== "Identifier" || declaration.id.typeAnnotation?.type !== "TSTypeAnnotation" ||
    !bound(program, declaration.id, "list", key)) return
  const annotated = declaration.id.typeAnnotation.typeAnnotation
  const parts = annotated.type === "TSIntersectionType" ? annotated.types : [annotated]
  const fields = key ? parts.flatMap(part => part.type !== "TSTypeLiteral" ? [] : part.members.flatMap(field =>
    field.type === "TSPropertySignature" && !field.optional && !field.computed &&
    field.key.type === "Identifier" && field.key.name === key && field.typeAnnotation ? [field.typeAnnotation.typeAnnotation] : [])) : parts
  const array = fields[0]
  if (fields.length !== 1 || array?.type !== "TSArrayType" || array.elementType.type !== "TSTypeReference" ||
    array.elementType.typeName.type !== "Identifier" || array.elementType.typeParameters) return
  const type = array.elementType.typeName.name
  const aliases = program.body.filter(statement => statement.type === "TSTypeAliasDeclaration" && statement.id.name === type)
  const alias = aliases[0]
  if (alias?.type !== "TSTypeAliasDeclaration" || alias.typeParameters || alias.typeAnnotation.type !== "TSTypeLiteral" ||
    alias.start == null || alias.end == null || alias.typeAnnotation.start == null ||
    !bound(program, alias.id, "type", undefined, array.elementType.typeName)) return
  const absent = alias.typeAnnotation.members.every(item => item.type === "TSPropertySignature" && !item.computed &&
    item.key.type === "Identifier" && item.key.name !== name)
  const init = declaration.init
  let raw = init
  if (init?.type === "Identifier") {
    const data = bindings.find(d => d.id.type === "Identifier" && d.id.name === init.name)
    if (data?.id.type !== "Identifier" || !bound(program, data.id, "data", undefined, init)) return
    raw = data.init
  }
  const items = key ? member(raw ?? undefined, key) : raw
  if (items?.type !== "ArrayExpression") return
  const values = items.elements.flatMap(item => {
    if (item?.type !== "ObjectExpression") return []
    const field = member(item, name)
    return field?.type === "StringLiteral" ? ["string"] : field?.type === "BooleanLiteral" ? ["boolean"] : field?.type === "NumericLiteral" ? ["number"] : []
  })
  if (!offerLiteralField(located, matched, aliases.length, absent, items.elements.length, values.length, new Set(values).size)) return
  const before = source.slice(alias.start, alias.end)
  const insert = alias.typeAnnotation.start - alias.start + 1
  if (before.length > 1400 || source.indexOf(before) !== source.lastIndexOf(before)) return
  const after = before.slice(0, insert) + " " + name + ": " + values[0] + "," + before.slice(insert)
  parse(source.replace(before, () => after), { sourceType: "module", plugins: ["typescript", "jsx"] })
  return { before, after }
}

/** @throws {never} */
export function literalField(path: string, source: string, point: Point) {
  if (!/\.tsx?$/.test(path)) return
  const read = propertyAt(source.split("\n")[point.line - 1], point)
  if (!read?.receiver || read.name === "__proto__") return
  try {
    const edit = correction(source, point, read.name, read.receiver)
    if (edit) return { path, ...edit }
  } catch {
    return
  }
}
