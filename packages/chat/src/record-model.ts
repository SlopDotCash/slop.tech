// spec/chat/index.md, "Story: Talk to one chat per project"
import { Option, Schema } from "effect"
import { connectListDiscussion, actionNames, bindSequence, recordSequence, fieldRange, measureRecords, modelMemberData, showNoteLabel, useMemberLabel, useWholeListTitle } from "../gen/chat.ts"
import type { SessionBatch } from "./session-routes.ts"

const strict = { onExcessProperty: "error" } as const
export const label = Schema.NonEmptyString.check(Schema.isMaxLength(80), Schema.isPattern(/^\S(?:[^\r\n]*\S)?$/))
export const key = Schema.String.check(Schema.isPattern(/^[A-Za-z][A-Za-z0-9_]{0,47}$/))
const Input = Schema.Struct({ key, label, kind: Schema.Literal("text") })
const Integer = Schema.Struct({ key, label, kind: Schema.Literal("integer"), minimum: Schema.Int, maximum: Schema.Int })
const List = Schema.Struct({
  title: label, submit: label.annotate({ description: "Create a new record, e.g. Open issue. Never a later action." }), empty: label,
  fields: Schema.Array(Schema.Union([Input, Integer])).check(Schema.isMinLength(1), Schema.isMaxLength(12))
    .annotate({ description: "Required inputs only. First a short text field. Keep numeric limits inclusive. Exclude member, owner, id, date, totals and calculated fields." }),
})
const Summary = Schema.Struct({
  title: label, label, source: Schema.NonEmptyString,
  operation: Schema.Literals(["sum", "count"]),
  field: Schema.NullOr(key).annotate({ description: "For sum use the exact integer key in the source list. For count use null." }),
})
const status = label.annotate({ description: "Short status, one to four words. No instructions." })
const Progress = Schema.Struct({ ...List.fields, initial: status })
const Control = Schema.Struct({ button: label, state: status })
const WithNote = Schema.Struct({ ...Control.fields, note: label.annotate({ description: "Short field name for the form and saved entry, such as Fix note. Exclude limits." }) })
const Model = Schema.Struct({
  title: label, lists: Schema.Record(Schema.String, Schema.Union([Progress, List])), summaries: Schema.Record(Schema.String, Summary),
  changes: Schema.optional(Schema.Record(Schema.String, Schema.Union([WithNote, Control]))),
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
  const lists = custom.filter(row => row.name.startsWith("POST /api/") && !row.name.includes(":")).map(row => {
    const path = row.name.slice(5)
    const list = "GET " + path
    const remove = "DELETE " + path + "/:id"
    const actions = custom.flatMap(action => {
      const endpoint = action.name.split(" ")[1]
      if (!action.step || !endpoint.startsWith(path + "/:") || !/^\/:[a-zA-Z]\w*\/[^/:]+$/.test(endpoint.slice(path.length))) return []
      const note = statuses.get(action.name)?.some(test => test.status === 400) ?? false
      const denied = [...(note ? [400] : []), 401, 403, 404, 409]
      const valid = fits(action.name, [200, ...denied]) || fits(action.name, [204, ...denied])
      const actor = action.step === "author" ? "owner" : action.step === "assigned" ? "assignee" : "claim"
      return [{ route: action.name, actor, note, valid } as const]
    })
    return { list, create: row.name, whole: row.whole, limits: row.limits, visible: routes.get(list)?.labels, entered: row.labels, actions,
      remove: routes.get(remove)?.automatic ? remove : null }
  })
  const summaries = custom.filter(row => row.name.startsWith("GET /api/") && !lists.some(list => list.list === row.name))
  const complete = lists.every(row => row.actions.every(action => action.valid) &&
    recordSequence(row.actions.length, row.actions[0]?.actor === "claim", row.actions.filter(action => action.actor === "claim").length,
      row.actions.at(-1)?.actor === "owner", false) && fits(row.list, [200]) && fits(row.create, [201, 400, 401])) &&
    summaries.every(row => row.metric && !row.name.includes(":") && fits(row.name, [200]))
  const removals = lists.filter(row => row.remove).length
  const actions = lists.flatMap(row => row.actions)
  const replies = custom.filter(row => row.reply && lists.some(list =>
    ["replies", "comments"].some(suffix => row.name === list.create + "/:id/" + suffix)))
  const reply = connectListDiscussion(lists.length, replies.length, removals,
    replies.length === 1 && fits(replies[0].name, [201, 400, 401, 404])) ? replies[0].name : undefined
  const changes = removals + summaries.length + actions.length + Number(!!reply)
  if (modelMemberData(!!group.membership, complete, lists.length, changes + lists.filter(row => row.whole).length, lists.length * 2 + changes, custom.length)) {
    return { lists, summaries, actions, reply }
  }
}

type Bindings = NonNullable<ReturnType<typeof recordBindings>>

export const recordGuide = "Use workflow to implement the full model together. It creates the member service, public lists sorted newest first, required forms, permitted removals and public totals per member ranked highest first. Copy the lists and summaries keys exactly. Set title to the product name. The signed-in name and member ranking are automatic. Never ask who is signed in. Each field needs a short key and a clear visible label. Lead with text. Whole numbers require kind integer with both limits. Totals have operation sum and field equal to an integer key. Use count with field null to count records. Only use routes if the app needs a different storage model or custom behavior."

/** @throws {never} */
export function sequenceGuide(model: Bindings) {
  const guide = recordGuide + (model.reply ? " Public replies on each item are supplied separately. Do not add them as fields or state changes." : "")
  if (!model.actions.length) return guide
  return guide + " For each list with changes, submit is the button to create a record (Open issue), initial is the starting status (Open). Each status is one to four words. Give every action its own distinct button label, including create. Use changes to name each button and the new state it produces, in this exact order. Use a short noun phrase for note. Omit instructions and lengths. Name lists for every status they show. Use the units of a total as its label. Do not add fields for status, submission details or assignment to the initial form. The service handles assignment, authorization, conflicts and scoring." +
    "\n" + JSON.stringify(model.actions.map(item => ({ action: item.route, by: item.actor, noteRequired: item.note })))
}

/** @throws {never} */
export function recordTool({ lists, summaries, actions }: Bindings) {
  const source = Schema.Literals(lists.map(item => item.list))
  const input = Schema.Struct({
    title: label,
    lists: Schema.Struct(Object.fromEntries(lists.map(row => [row.list, row.actions.length ? Progress : List]))),
    ...(actions.length ? { changes: Schema.Struct(Object.fromEntries(actions.map(step => [step.route, step.note ? WithNote : Control]))) } : {}),
    summaries: Schema.Struct(Object.fromEntries(summaries.map(row => [row.name, Schema.Struct({ ...Summary.fields, source })]))),
  })
  return {
    name: "workflow", description: "Define the app's lists, inputs and summaries. The same model drives the service, database, screen and tests.",
    input_schema: Schema.toJsonSchemaDocument(input, strict).schema,
  }
}

/** @throws {never} */
export function recordForm({ lists, summaries, actions }: Bindings, input: unknown) {
  const model = Option.getOrUndefined(Schema.decodeUnknownOption(Model)(input, strict))
  if (!model || Object.keys(model.lists).length !== lists.length || Object.keys(model.summaries).length !== summaries.length) {
    return "Provide a title, every list and every summary under the exact method and path keys."
  }
  const changes = model.changes ?? {}
  if (Object.keys(changes).length !== actions.length || actions.some(action => !Object.hasOwn(changes, action.route))) {
    return "Give every action a button and the resulting state under changes, using the exact operation keys."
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
    if (!!spec.actions.length !== ("initial" in list)) {
      return "Give only lists with state changes an initial state."
    }
    const initial = "initial" in list ? list.initial : "Saved"
    const states = [initial]
    const transitions = spec.actions.map(({ route, actor, note }) => {
      const item = changes[route]
      const from = states[states.length - 1]
      states.push(item.state)
      const input = "note" in item ? item.note : undefined
      const limit = input !== undefined && /\d[\d,]*[\s-]*(?:char(?:acter)?s?|words?|bytes?)\b|\b(?:max(?:imum)?|limit|up to)\D{0,6}\d/i.test(input)
      return { route, actor, button: item.button, from, to: item.state, note: input, fits: showNoteLabel(note, !!input, limit) }
    })
    const normalized = (name: string) => name.toLowerCase().replace(/\s+/g, " ")
    const names = new Set([list.submit, ...transitions.map(step => step.button)].map(normalized))
    if (!actionNames(spec.actions.length, names.size, Math.max(...states.map(state => state.split(/\s+/).length)))) {
      return "For " + spec.list + " use submit for creating a record and a different button label for every change. Limit initial and each later state to one to four words."
    }
    if (!transitions.every(step => step.fits) || !bindSequence(spec.actions.length, transitions.length, new Set(states.map(normalized)).size,
      spec.actions.filter(step => step.note).length, transitions.filter(step => step.note).length)) {
      return "Use a different state after every change. Include a note label only for actions that require it. Use a field name alone, without instructions or character limits."
    }
    const heading = list.title.split(/\s+/)
    const prefix = initial.split(/\s+/).length
    const noun = heading.slice(prefix).join(" ")
    const title = useWholeListTitle(transitions.length > 0, normalized(heading.slice(0, prefix).join(" ")) === normalized(initial),
      normalized(noun) === normalized(spec.list.split("/").at(-1) ?? "").replace(/[-_]+/g, " ")) ? noun : list.title
    collections.push({ ...list, title, fields, list: spec.list, create: spec.create, removal: spec.remove, initial,
      transitions: transitions.map(({ route, actor, button, from, to, note }) => ({ route, actor, button, from, to, note })) })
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
    const steps = source?.transitions ?? []
    if (!recordSequence(steps.length, steps[0]?.actor === "claim", steps.filter(step => step.actor === "claim").length,
      steps.at(-1)?.actor === "owner", !!spec.credit)) return "Credit completed work from a list with an assignment and final author approval."
    reports.push({ ...summary, read: spec.name, accepted: spec.credit ? steps.at(-1)?.to : undefined })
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

/** @throws {never} */
export const summarizeRecords = (steps: boolean) => `
for (const report of plan.reports) {
  register(report.read, false, async ({ all, json }) => {
    const count = report.operation === "count"
    const measure = count ? "COUNT(*)" : "SUM(json_extract(r.fields, ?))"
    const values = count ? [report.source] : ["$." + report.field, report.source]
${steps ? `    const member = report.accepted ? "r.assignee" : "r.owner"
    const when = report.accepted ? " AND r.status = ?" : ""
    if (report.accepted) values.push(report.accepted)
` : ""}    return json(await all("SELECT m.name, " + measure + " AS total FROM records r JOIN members m ON m.id = ${steps ? '" + member + "' : "r.owner"} WHERE r.collection = ?${steps ? '" + when + "' : ""} GROUP BY m.id ORDER BY total DESC, m.name ASC", ...values))
  })
}
`
