// spec/chat/index.md, "Story: Talk to one chat per project"
import { Option, Schema } from "effect"
import { fieldRange, measureRecords, modelMemberData, useMemberLabel } from "../gen/chat.ts"
import type { SessionBatch } from "./session-routes.ts"

const strict = { onExcessProperty: "error" } as const
export const label = Schema.NonEmptyString.check(Schema.isMaxLength(80), Schema.isPattern(/^\S(?:[^\r\n]*\S)?$/))
export const key = Schema.String.check(Schema.isPattern(/^[A-Za-z][A-Za-z0-9_]{0,47}$/))
const Input = Schema.Struct({ key, label, kind: Schema.Literal("text") })
const Integer = Schema.Struct({ key, label, kind: Schema.Literal("integer"), minimum: Schema.Int, maximum: Schema.Int })
const List = Schema.Struct({
  title: label, submit: label, empty: label,
  fields: Schema.Array(Schema.Union([Input, Integer])).check(Schema.isMinLength(1), Schema.isMaxLength(12))
    .annotate({ description: "Required inputs only. First a short text field. Keep numeric limits inclusive. Exclude member, owner, id, date, totals and calculated fields." }),
})
const Summary = Schema.Struct({
  title: label, label, source: Schema.NonEmptyString,
  operation: Schema.Literals(["sum", "count"]),
  field: Schema.NullOr(key).annotate({ description: "For sum use the exact integer key in the source list. For count use null." }),
})
const Model = Schema.Struct({
  title: label, lists: Schema.Record(Schema.String, List), summaries: Schema.Record(Schema.String, Summary),
})

/** @throws {never} */
export function recordBindings(group: SessionBatch) {
  if (!group.membership || group.index || group.modules.length && !group.whole) return
  const batch = group.whole ?? group
  const custom = batch.routes.filter(route => !route.supplied)
  const routes = new Map(custom.map(row => [row.name, row]))
  const statuses = Map.groupBy(batch.checks ?? [], row => row.method + " " + row.path)
  const fits = (name: string, codes: readonly number[]) => {
    const seen = new Set(statuses.get(name)?.map(row => row.status))
    return codes.length === seen.size && codes.every(code => seen.has(code))
  }
  const lists = custom.filter(row => row.name.startsWith("POST /api/")).map(row => {
    const path = row.name.slice(5)
    const list = "GET " + path
    const remove = "DELETE " + path + "/:id"
    return { list, create: row.name, whole: row.whole, limits: row.limits, visible: routes.get(list)?.labels, entered: row.labels,
      remove: routes.get(remove)?.automatic ? remove : null }
  })
  const summaries = custom.filter(row => row.name.startsWith("GET /api/") && !lists.some(list => list.list === row.name))
  const complete = lists.every(row => !row.list.includes(":") && fits(row.list, [200]) && fits(row.create, [201, 400, 401])) &&
    summaries.every(row => row.metric && !row.name.includes(":") && fits(row.name, [200]))
  const removals = lists.filter(row => row.remove).length
  const changes = removals + summaries.length + lists.filter(row => row.whole).length
  if (modelMemberData(!!group.membership, complete, lists.length, changes, lists.length * 2 + removals + summaries.length, custom.length)) {
    return { lists, summaries }
  }
}

type Bindings = NonNullable<ReturnType<typeof recordBindings>>

export const recordGuide = "Use workflow to implement the full model together. It creates the member service, public lists sorted newest first, required forms, permitted removals and public totals per member ranked highest first. Copy the lists and summaries keys exactly. Set title to the product name. The signed-in name and member ranking are automatic. Never ask who is signed in. Each field needs a short key and a clear visible label. Lead with text. Whole numbers require kind integer with both limits. Totals have operation sum and field equal to an integer key. Use count with field null to count records. Only use routes if the app needs a different storage model or custom behavior."

/** @throws {never} */
export function recordTool({ lists, summaries }: Bindings) {
  const source = Schema.Literals(lists.map(item => item.list))
  const input = Schema.Struct({
    title: label,
    lists: Schema.Struct(Object.fromEntries(lists.map(row => [row.list, List]))),
    summaries: Schema.Struct(Object.fromEntries(summaries.map(row => [row.name, Schema.Struct({ ...Summary.fields, source })]))),
  })
  return {
    name: "workflow", description: "Define the app's lists, inputs and summaries. The same model drives the service, database, screen and tests.",
    input_schema: Schema.toJsonSchemaDocument(input, strict).schema,
  }
}

/** @throws {never} */
export function recordForm({ lists, summaries }: Bindings, input: unknown) {
  const model = Option.getOrUndefined(Schema.decodeUnknownOption(Model)(input, strict))
  if (!model || Object.keys(model.lists).length !== lists.length || Object.keys(model.summaries).length !== summaries.length) {
    return "Provide a title, every list and every summary under the exact method and path keys."
  }
  const collections = []
  for (const spec of lists) {
    const list = model.lists[spec.list]
    const roles = summaries.filter(route => model.summaries[route.name]?.source === spec.list).flatMap(route => route.roles ?? [])
    const controls = list?.fields.filter(field => {
      const name = field.label.toLowerCase().replace(/[’']s?\b/g, "").replace(/[^a-z]/g, "")
      const role = name.endsWith("name") ? name.slice(0, -4) : ""
      const member = /^(?:display|your|member|creator|signedin|user|author|owner)name$/.test(name)
      return !useMemberLabel(field.kind === "text", member, !!spec.visible?.includes(role), roles.includes(role), !!spec.entered?.includes(role))
    })
    if (!list || controls?.[0]?.kind !== "text") return "Start " + spec.list + " with a required text field."
    const numbers = controls.filter(field => field.kind === "integer")
    const limits = spec.limits ?? []
    const matched = limits.filter(([low, high]) => numbers.some(field => field.minimum === low && field.maximum === high))
    if ((spec.whole && !numbers.length) || matched.length !== limits.length ||
      numbers.some(row => !fieldRange(row.minimum, row.maximum, limits.length, matched.length))) {
      return "Use integer fields and match all requested ranges in " + spec.list + ". Required limits: " + JSON.stringify(limits)
    }
    const fields = controls.map(field => field.kind === "integer"
      ? { key: field.key, label: field.label, range: [field.minimum, field.maximum] }
      : { key: field.key, label: field.label })
    collections.push({ ...list, fields, list: spec.list, create: spec.create, removal: spec.remove, initial: "Saved", transitions: [] })
  }
  const reports = []
  for (const spec of summaries) {
    const summary = model.summaries[spec.name]
    const source = summary && collections.find(item => item.list === summary.source)
    const numeric = !!source?.fields.some(field => field.key === summary.field && field.range)
    if (!summary || !measureRecords(summary.operation === "count", !!source, numeric, spec.metric === "sum") ||
      (summary.operation === "count" && summary.field !== null)) {
      return "Bind " + spec.name + " to its source list. A sum must use one of that list's integer keys. A count must use null."
    }
    reports.push({ ...summary, read: spec.name })
  }
  return {
    title: model.title, join: "POST /api/members", session: "GET /api/session", leave: "DELETE /api/session",
    nameField: "name", nameLabel: "Display name", joinButton: "Join", leaveButton: "Sign out", collections, reports,
  }
}

export const numericInput = `      if (field.range) {
        const value = body[field.key]
        if (!Number.isSafeInteger(value) || value < field.range[0] || value > field.range[1]) {
          return json({ error: "Check " + field.label + "." }, 400)
        }
        values[field.key] = value
        continue
      }
`

export const removeRecord = `  if (collection.removal) register(collection.removal, true, async ({ params, userId, run, one, empty }) => {
    const id = params.id
    if (!/^[1-9][0-9]*$/.test(id) || !Number.isSafeInteger(Number(id))) return empty(404)
    const result = await run("DELETE FROM records WHERE collection = ? AND id = ? AND owner = ?", key, id, userId)
    if (result.changes === 1) return empty(204)
    return await one("SELECT id FROM records WHERE collection = ? AND id = ?", key, id) ? empty(403) : empty(404)
  })
`

export const summarizeRecords = `
for (const report of plan.reports) {
  register(report.read, false, async ({ all, json }) => {
    const count = report.operation === "count"
    const measure = count ? "COUNT(*)" : "SUM(json_extract(r.fields, ?))"
    const values = count ? [report.source] : ["$." + report.field, report.source]
    return json(await all("SELECT m.name, " + measure + " AS total FROM records r JOIN members m ON m.id = r.owner WHERE r.collection = ? GROUP BY m.id ORDER BY total DESC, m.name ASC", ...values))
  })
}
`
