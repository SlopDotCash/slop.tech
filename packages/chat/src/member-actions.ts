// spec/chat/index.md, "Story: Talk to one chat per project"
import { ApiChecks } from "@vc/kit"
import { Schema } from "effect"
import { checkReaderBoundary, memberResponse, offerListUpdates, omitCopiedTextRange, requiresStepInput, changeRefusal, contributionPlan, accessRefusal, composeMemberService, memberOperations, newOwnerRemoval, revisitMemberAccess, supplyOwnedAction } from "../gen/chat.ts"
import { discussionPreference, hiddenReads, serviceChecks } from "./planned-services.ts"

const title = "Join, return and sign out"
const requirements = "I can join with a unique display name. Blank or taken names are refused. I stay signed in for up to seven days in this browser. Signing out ends access. My name stays registered and cannot be used to get back in."
const account = { heading: "Membership", stories: [{ title, requirements, apiChecks: serviceChecks(["membership"]) }] }
const heading = "## " + account.heading + "\n\n### " + title + "\n\n" + requirements
const expected = account.stories[0].apiChecks
const reserved = new Set<string>(expected.map(row => row.path))
const ownItem = "Only the creator can remove an item. Other records stay unchanged."

const replyText = "Each reply belongs to this item and shows who sent it. Blank replies and replies to missing items are refused. Replies do not change the item’s status."

const roleText = {
  claim: "Only another member can take this item. The first one gets it.",
  assigned: "Only the member who took this item can advance it.",
  author: "Only the original author can advance this item.",
}
const stepText = "A repeated or out-of-order change leaves the item unchanged."
const noteText = "The action requires a nonempty note."
const creditText = "Count only finished items and credit the member who took each one."
const roles = ["claim", "assigned", "author"] as const

export const MemberOperations = Schema.Array(Schema.Struct({
  method: ApiChecks.value.fields.method,
  path: Schema.NonEmptyString.check(Schema.isMaxLength(180)).annotate({ description: "One /api path without a query. Use :id for a single record." }),
  access: Schema.Literals(["public", "member", "owner", "ownerWithEffects", ...roles]).annotate({
    description: "public for guest reads, member to create, owner for a person's own record. Use ownerWithEffects when deleting changes other records. For state changes, claim assigns a second member, assigned is their next step, author is the creator’s step.",
  }),
  completedByAssignee: Schema.optional(Schema.Boolean.annotate({ description: "True only for a public GET that ranks members by their completed assignments." })),
  status: Schema.Int.check(Schema.isBetween({ minimum: 200, maximum: 299 })),
  invalidInput: Schema.Boolean.annotate({ description: "True for a form with required fields, including a required note in an assigned step. False for reads, buttons without fields and removals." }),
  errors: Schema.Array(Schema.Struct({
    status: Schema.Int.check(Schema.isBetween({ minimum: 400, maximum: 499 })),
    when: Schema.NonEmptyString.check(Schema.isMaxLength(160)),
  })).check(Schema.isMaxLength(12)).annotate({ description: "Usually []. Only other explicit product constraints. Skip access, missing records, invalid input, and conflicts on a state change." }),
})).check(Schema.isMaxLength(128))

export const preparedMembership = "\n\nAlready planned and provided by the platform:\n" + heading +
  "\nPOST /api/members, GET /api/session, DELETE /api/session. Do not repeat these responsibilities. Continue with only the other product features. Exclude all signup, join, login, logout and session operations. A public list or summary works for guests. List endpoints return 200 with an empty list if there are no records. Include each operation only once. Give each action its own story with exactly one operation. Put the limits on the requested field only. Never restrict titles or the number of records unless the brief says so. Keep access codes, API paths and technical names outside the story text."

export const memberGuide = "Use sharedChanges. The platform adds one story for joining with a unique display name, returning in this browser and signing out. Omit membership, sessions and authentication. Describe only the rest of the product. Include every read and change once in its story. Use a separate operation for each method and path. Set access to public for visitor reads, member to create, owner for a change only the creator can make. Use public for ALL reads the brief gives to anyone, including totals. Use a successful status and invalidInput for field validation. The platform adds 401 for member, and 401, 403 and 404 for owner. Use errors: [] unless there is another explicit refusal. Keep implementation details out of requirements. Keep numeric limits on their specified field. Do not make up title lengths, extra restrictions or other fields. For member replies use POST on the list path with /:id/replies, status 201, access member and invalidInput true. Include requested automatic updates in the public list story. " +
  "For an approval process use a separate story and action for each stage, using the same collection path with /:id/ and a short verb. For example, the three separate POST actions for a work list end in /:id/take with access claim, /:id/submit with access assigned, /:id/accept with access author. Never reuse a path for these actions. Each requires status 200 and invalidInput false unless the step needs a note. Conflicts, missing items and access checks are automatic. A leaderboard of completed work needs a separate story with one public GET. In this operation set completedByAssignee to true. It is a boolean property, never a path or part of a requirement."

/** @throws {never} */
export function memberStory({ title, requirements, operations }: { title: string; requirements: string; operations: typeof MemberOperations.Type }) {
  const description = requirements
    .replace(/(?:^|\s)(?:use |set )?(?:(?:public )?GET with )?completedByAssignee\s*(?:=|:|is|set to)?\s*true(?: for (?:ranking|(?:this |public )?GET))?\.?(?=\s|$)/gi, " ")
    .replace(/(?:^|\s)use (?:POST|PUT|PATCH) \/(?:api\/[\w-]+\/)?:id\/[\w-]+(?: \((?:claim|assigned|author|member) access\))?(?: for replies| to claim (?:an?|the) \w+)?\.(?=\s|$)/gi, " ")
    .replace(/\s+via (?:POST|PUT|PATCH) \/(?:api\/[\w-]+\/)?:id\/[\w-]+(?: \((?:claim|assigned|author|member) access\))?(?=\.|$)/gi, "")
    .replace(/(?:^|\s)use access (?:claim|assigned|author)(?: for \w+(?: \([^()]*\))?)?\.(?=\s|$)/gi, " ")
    .replace(/(?:^|\s)use sharedChanges for data flow\.?(?=\s|$)/gi, " ").replace(/ {2,}/g, " ").trim()
  const reply = operations.length === 1 && memberResponse(
    /^\/?api\/[^/:]+\/:id\/(?:replies|comments)$/.test(operations[0].path), operations[0].access === "member",
    operations[0].method === "POST" && operations[0].status === 201, /\b(?:repl(?:y|ies)|comments?)\b/i.test(title + " " + description))
  const note = /\b(?:submit|send|provide|include|enter|write|require|add)(?:s|ted|d|ting|ing)?\b[^.!?\n]{0,48}\bnotes?\b/i.test(description)
  const optional = /\b(?:optional|optionally|without|no note|not required)\b/i.test(description)
  const input = (operation: typeof operations[number]) =>
    requiresStepInput(operation.invalidInput, operation.access === "assigned", note, optional)
  const apiChecks = operations.flatMap(operation => {
    const { method, path, status, access, errors } = operation
    const actor = access === "ownerWithEffects" ? "owner" : access
    const added = errors.map(item => item.status)
    const inferred = [400, 401, 403, 404, 409].filter(code => !added.includes(code) &&
      (code === 400 ? reply || input(operation) : reply && code === 404 || accessRefusal(actor, code) || changeRefusal(actor, code)))
    return [status, ...added, ...inferred].map(status => ({ method, path, status }))
  })
  const constraints = operations.flatMap(row => row.errors.map(error => error.when.trim()))
  if (reply) constraints.push(replyText)
  const removals = operations.filter(row => row.method === "DELETE")
  if (removals.length === 1 && removals[0].access === "owner" && removals[0].status === 204) constraints.push(ownItem)
  const changes = operations.filter(item => item.method !== "GET")
  if (changes.length === 1) {
    const change = changes[0]
    const role = roles.find(value => value === change.access)
    if (role) constraints.push(roleText[role], ...(input(change) ? [noteText] : []), stepText)
  }
  if (operations.length === 1 && operations[0].method === "GET" && operations[0].access === "public" && operations[0].completedByAssignee) {
    constraints.push(creditText)
  }
  return { title, requirements: [description, ...constraints].join(" "), apiChecks }
}

type Outcomes = typeof ApiChecks.Type
type Action = Omit<Outcomes[number], "story">

/** @throws {never} */
export function memberSection(shared: boolean, custom: readonly Action[]) {
  const keys = new Set(custom.filter(item => item.status === 401).map(item => item.method + " " + item.path))
  const success = custom.filter(item => item.status < 300)
  const writes = success.filter(item => item.method !== "GET")
  const conflicts = custom.filter(item => reserved.has(item.path) ||
    /^\/?api\/(?:auth|login|logout|join|register|sign[-_]?(?:in|up|out)|sessions?)(?:\/|$)/i.test(item.path))
  const guests = writes.filter(item => !keys.has(item.method + " " + item.path))
  if (memberOperations(shared, conflicts.length, success.length - writes.length, writes.length, guests.length)) return account
}

/** @throws {never} */
export function usesMembership(text: string | undefined, checks: Outcomes) {
  const approved = text?.startsWith(heading + "\n\n## ") ?? false
  const complete = expected.every(({ path, method, status }, i) => {
    const row = checks[i]
    return row?.story === title && row.method === method && row.path === path && row.status === status
  })
  const custom = checks.slice(expected.length)
  return composeMemberService(approved, complete, !custom.some(row => row.story === title || reserved.has(row.path)), custom.length)
}

/** @throws {never} */
export function storyDetails(text: string | undefined) {
  const sections = new Map<string, string>()
  for (const section of text?.split(/\n(?=## )/) ?? []) {
    for (const story of section.split("\n### ").slice(1)) {
      const [title, ...content] = story.split("\n")
      sections.set(title.trim(), content.join("\n").trim())
    }
  }
  return sections
}

/** @throws {never} */
export function memberLists(checks: Outcomes) {
  const created = new Set(checks.filter(row => row.method === "POST" && row.status === 201 && !row.path.includes(":") &&
    !reserved.has(row.path)).map(row => row.path))
  return checks.filter(row => row.method === "GET" && row.status === 200 && created.has(row.path))
}

/** @throws {never} */
export function memberDraft(history: readonly { readonly role: string; readonly text: string }[], checks: Outcomes,
    proposed: string, first: boolean, attached: boolean) {
  const brief = history.filter(row => row.role === "user").map(row => row.text).join("\n")
  const requested = /\b(?:chars?|characters?|letters?|words?|bytes?|length|limit the title|shorter than)\b/i.test(brief)
  const ranges = [...brief.matchAll(/\b(\d+)\s*(?:[-–…]|to|through|and)\s*(\d+)\b/gi)]
  const text = proposed.replace(/[ \t]+\((\d+)\s*(?:[-–…]|to|through|and)\s*(\d+)\s*char(?:acter)?s?\)/gi,
    (match, low: string, high: string) => omitCopiedTextRange(first, attached, requested,
      ranges.some(range => low === range[1] && high === range[2])) ? "" : match)
  const lists = memberLists(checks)
  const list = lists[0]
  if (!list) return text
  const body = storyDetails(text).get(list.story)
  if (!body || discussionPreference(body) !== undefined) return text
  const topic = list.path.split("/").at(-1)?.toLowerCase()
  const publicList = checks.every(item => item.method !== "GET" || item.path !== list.path || item.status === 200)
  const related = brief.split(/[.!?;\n]+/).some(sentence => discussionPreference(sentence) &&
    (sentence.toLowerCase().split(/\W+/).some(word => word === topic) ||
      /\b(?:replies|comments|assignees?|assignments?|status(?:es)?|new items?|new records?)\b/i.test(sentence)))
  if (!offerListUpdates(discussionPreference(brief) === true, lists.length, publicList, !related)) return text
  const prefix = "### " + list.story + "\n\n" + body
  return text.replace(prefix, () => prefix + " The open list and its totals update automatically within a few seconds. I keep what I am typing.")
}

/** @throws {never} */
export function memberContracts(text: string | undefined, checks: Outcomes) {
  const managed = usesMembership(text, checks)
  if (!managed) return
  const sections = storyDetails(text)
  const contracts = new Map<string, {
    statuses: Set<number>; automatic: boolean; whole: boolean; limits: readonly (readonly [number, number])[]; metric?: "count" | "sum"
    labels: string[]; roles: string[]; step?: typeof roles[number]; credit: boolean; reply: boolean
  }>()
  for (const [key, group] of Map.groupBy(checks, row => row.method + " " + row.path)) {
    const statuses = new Set(group.map(item => item.status))
    const stories = [...new Set(group.map(item => item.story))].map(story => sections.get(story) ?? "")
    const whole = statuses.has(400) && stories.some(story =>
      /\b(?:whole[- ]numbers?|integers?|no (?:decimals?|fractions?)|(?:reject|refuse|disallow)[^.\n]{0,90}\b(?:decimals?|fractions?))\b/i.test(story))
    const automatic = supplyOwnedAction(managed, key.startsWith("DELETE ") && key.endsWith("/:id"),
      stories.every(story => story.endsWith(ownItem)), statuses.size === 4 && statuses.has(204))
    const terms = [...stories, ...group.map(item => item.story)].join("\n")
    const limits = whole ? [...terms.matchAll(/(?:^|[^\d.])(-?\d+)\s*(?:[-–…]|to|through|and)\s*(-?\d+)\b/gi)]
      .map(match => [Number(match[1]), Number(match[2])] as const) : []
    const metric = /\b(?:counts?|number of)\b/i.test(terms.replaceAll(creditText, "")) ? "count"
      : /\b(?:sum|totals?|leaderboard|rankings?|standings)\b/i.test(terms) ? "sum" : undefined
    const words = terms.toLowerCase()
    const labels = Array.from(words.matchAll(/\b([a-z]+)(?:['’]s)?\s+name\b/g), match => match[1])
    const subjects = Array.from(words.matchAll(/\b(?:per|for each|by each)\s+([a-z]+)\b/g), match => match[1])
    const step = /^(?:POST|PATCH|PUT) /.test(key) ? roles.find(role => stories.every(story =>
      story.endsWith(stepText) && story.includes(roleText[role]))) : undefined
    const credit = key.startsWith("GET ") && stories.every(story => story.endsWith(creditText))
    const reply = stories.every(story => story.endsWith(replyText))
    contracts.set(key, { statuses, automatic, whole, limits, metric, labels, roles: subjects, step, credit, reply })
  }
  return contracts
}

/** @throws {never} */
export function ownedRemoval(table: string, fields: string[], owner: string, params: readonly string[]) {
  const where = fields.map(field => field + " = ?").join(" AND ")
  const values = params.map(key => "params." + key).join(", ")
  const body = [
    "if (![" + values + "].every(value => /^[1-9][0-9]*$/.test(value) && Number.isSafeInteger(Number(value)))) return empty(404)",
    'const row = await one("SELECT ' + owner + ' FROM ' + table + ' WHERE ' + where + '", ' + values + ')',
    "if (!row) return empty(404)",
    "if (row." + owner + " !== userId) return empty(403)",
    'const result = await run("DELETE FROM ' + table + ' WHERE ' + where + ' AND ' + owner + ' = ?", ' + values + ', userId)',
    "return result.changes === 1 ? empty(204) : empty(404)",
  ].join("\n")
  return { table, fields, owner, body }
}

/** @throws {never} */
export function newRemoval(managed: boolean, name: string, params: readonly string[] | undefined, outcomes: ReadonlySet<number> | undefined) {
  if (!params || !outcomes) return
  const table = /^DELETE \/api\/([a-z][a-z0-9_]{0,47})\/:id$/.exec(name)?.[1]
  const exact = outcomes.size === 4 && [204, 401, 403, 404].every(code => outcomes.has(code))
  if (table && newOwnerRemoval(managed, exact, params.length === 1, table !== "members")) {
    return ownedRemoval(table, ["id"], "owner", params)
  }
}

function announcedReads(history: readonly { readonly role: string; readonly text: string }[]) {
  const terms = new Set<string>()
  for (const { role, text } of history) {
    if (role !== "user") continue
    for (const clause of text.toLowerCase().split(/[.!?;\n]+|\b(?:but|except|however)\b/)) {
      const list = /\b(?:anyone|everyone|visitors?|guests?) (?:can|may) (?:see|view|read|browse)\b(.*)/.exec(clause)?.[1]
      if (list && !/\b(?:private|never|cannot|not|only|without)\b/.test(list)) {
        for (const term of list.match(/[a-z][a-z0-9]{3,}/g) ?? []) terms.add(term)
      }
    }
  }
  return terms
}

function readReview(checks: Outcomes, text: string, intent: string) {
  const details = storyDetails(text)
  const restricted = hiddenReads(intent).map(line => new Set(line.split(/\W+/)))
  const reads = new Set(checks.filter(item => item.method === "GET").map(item => item.path))
  const attached = new Map<string, Set<string>>()
  for (const row of checks) {
    if (row.method !== "POST" || reads.has(row.path)) continue
    const parent = /^(\/api\/[^/:]+)\/:id\/(?:replies|comments)$/.exec(row.path)?.[1]
    if (!parent) continue
    const stories = attached.get(parent) ?? new Set<string>()
    stories.add(row.story)
    attached.set(parent, stories)
  }
  return (path: string, rows: Outcomes, protectedRead: boolean) => {
    const titles = new Set([...rows.map(row => row.story), ...(attached.get(path) ?? [])])
    const topics = new Set([path.split("/").at(-1)?.toLowerCase() ?? ""])
    if (attached.has(path)) for (const label of ["comments", "replies"]) topics.add(label)
    for (const title of titles) for (const word of title.toLowerCase().split(/\W+/)) {
      if (word.length >= 4 && !["read", "show", "view", "list", "open", "browse", "latest", "public"].includes(word)) topics.add(word)
    }
    const blocked = [...titles].some(title => hiddenReads(details.get(title) ?? "").length > 0)
    const requested = restricted.some(words => [...topics].some(topic => words.has(topic)))
    return checkReaderBoundary(rows.some(row => row.status < 300), protectedRead, blocked, requested)
  }
}

/** @throws {never} */
export function memberAccessIssue(history: readonly { readonly role: string; readonly text: string }[], checks: Outcomes, text: string) {
  const terms = announcedReads(history)
  const intent = history.filter(row => row.role === "user").map(row => row.text).join("\n")
  const stages = /\b(?:claim|take|takes|claimed|taken)\b/i.test(intent) && /\bsubmit(?:s|ted|ting)?\b/i.test(intent) &&
    /\b(?:approve|approved|accept|accepted|approval)\b/i.test(intent) && /\b(?:original|opener|owner|author|creator|who (?:opened|created|posted))\b/i.test(intent)
  const ranking = /\b(?:leaderboard|rankings?|standings)\b/i.test(intent) && /\b(?:contributors?|assignees?|winners?|claimants?|earned)\b/i.test(intent)
  const actions = [...(memberContracts(text, checks) ?? [])]
  const steps = new Map(actions.flatMap(([name, action]) => action.step ? [[action.step, name] as const] : []))
  const problems = new Map<string, string>()
  const conflict = readReview(checks, text, intent)
  if (!contributionPlan(stages, steps.size, new Set(steps.values()).size, ranking, actions.some(([, action]) => action.credit))) {
    problems.set("assignments", "Keep separate stories and changes for taking one item (access claim), submitting work (assigned), and accepting it (author). Keep the same collection as the form and a different POST path for each. Use /:id/take (claim), /:id/submit (assigned), /:id/accept (author) as the three suffixes. " +
      (ranking ? "Add a separate public GET for the ranking with completedByAssignee true. " : "") + "Preserve all other actions and input rules.")
  }
  for (const [key, rows] of Map.groupBy(checks.slice(expected.length), row => row.method + " " + row.path)) {
    const success = rows.filter(item => item.status < 300).length
    const privateCount = rows.filter(item => item.status === 401).length
    const path = rows[0].path.split("/").at(-1) ?? ""
    const read = rows[0].method === "GET" && !path.startsWith(":")
    const explicit = read && terms.has(path.toLowerCase())
    const inconsistent = privateCount > 0 && privateCount !== success
    if (revisitMemberAccess(explicit, read && privateCount > 0, inconsistent)) {
      problems.set(key, "Check " + key + (inconsistent ? ". Use the same access in each story." :
        ". The request names this as visible to visitors. Check the brief, use public for that read and keep private records separate."))
    } else if (rows[0].method === "GET" && conflict(rows[0].path, rows, privateCount > 0)) {
      problems.set(key, "The public read " + key + " conflicts with a restriction on visitors. Check the brief. Public reads include guests. Private reads need member access. Private replies on a public list require a separate protected read. Distinguish who can read from who can post.")
    }
  }
  if (problems.size) return { diagnostic: [...problems.values()].slice(0, 4).join("\n"), gaps: [...problems.keys()] }
}

export const memberTable = "CREATE TABLE members (id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT NOT NULL UNIQUE);\n"
export const memberRoutes = new Map([
  ["POST /api/members", { access: "public", javascriptBody: `const name = typeof body.name === "string" && body.name.length <= 80 && !body.name.includes("\\0") ? body.name.trim() : ""
if (!name) return json({ error: "Enter a name." }, 400)
const member = await one("INSERT INTO members(name) VALUES (?) ON CONFLICT DO NOTHING RETURNING id, name", name)
if (!member) return json({ error: "That name is taken." }, 409)
return signIn(member.id, member, 201)` }],
  ["GET /api/session", { access: "member", javascriptBody: `const member = await one("SELECT id, name FROM members WHERE id = ?", userId)
return member ? json(member) : empty(401)` }],
  ["DELETE /api/session", { access: "member", javascriptBody: "return signOut()" }],
])
