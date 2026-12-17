// spec/chat/index.md, "Story: Talk to one chat per project"
import { ApiChecks } from "@vc/kit"
import { Schema } from "effect"
import { accessRefusal, composeMemberService, memberOperations } from "../gen/chat.ts"
import { serviceChecks } from "./planned-services.ts"

const title = "Join, return and sign out"
const requirements = "I can join with a unique display name. Blank or taken names are refused. I stay signed in for up to seven days in this browser. Signing out ends access. My name stays registered and cannot be used to get back in."
const account = { heading: "Membership", stories: [{ title, requirements, apiChecks: serviceChecks(["membership"]) }] }
const heading = "## " + account.heading + "\n\n### " + title + "\n\n" + requirements
const expected = account.stories[0].apiChecks
const reserved = new Set<string>(expected.map(row => row.path))

export const MemberOperations = Schema.Array(Schema.Struct({
  method: ApiChecks.value.fields.method,
  path: Schema.NonEmptyString.check(Schema.isMaxLength(180)).annotate({ description: "One /api path without a query. Use :id for a single record." }),
  access: Schema.Literals(["public", "member", "owner"]).annotate({
    description: "public for guest reads, member for signed-in people, owner for a person's own record.",
  }),
  status: Schema.Int.check(Schema.isBetween({ minimum: 200, maximum: 299 })),
  invalidInput: Schema.Boolean.annotate({ description: "True only if the app must reject invalid fields with 400. False for reads and removals." }),
  errors: Schema.Array(Schema.Struct({
    status: Schema.Int.check(Schema.isBetween({ minimum: 400, maximum: 499 })),
    when: Schema.NonEmptyString.check(Schema.isMaxLength(160)),
  })).check(Schema.isMaxLength(12)).annotate({ description: "Usually []. Only other explicit product constraints, such as a conflict. Skip access, missing records and invalid input." }),
})).check(Schema.isMaxLength(128))

export const preparedMembership = "\n\nAlready planned and provided by the platform:\n" + heading +
  "\nPOST /api/members, GET /api/session, DELETE /api/session. Do not repeat these responsibilities. Continue with only the other product features. Exclude all signup, join, login, logout and session operations. List endpoints return 200 with an empty list if there are no records."

export const memberGuide = "Use sharedChanges. The platform adds one story for joining with a unique display name, returning in this browser and signing out. Omit membership, sessions and authentication. Describe only the rest of the product. Include every read and change once in its story. Use a separate operation for each method and path. Set access to public for visitor reads, member to create, owner for a change only the creator can make. Use a successful status and invalidInput for field validation. The platform adds 401 for member, and 401, 403 and 404 for owner. Use errors: [] unless there is another explicit refusal. Keep implementation details out of requirements."

/** @throws {never} */
export function memberStory({ title, requirements, operations }: { title: string; requirements: string; operations: typeof MemberOperations.Type }) {
  const apiChecks = operations.flatMap(({ method, path, status, access, invalidInput, errors }) =>
    [...new Set([status, ...(invalidInput ? [400] : []), ...errors.map(error => error.status), ...[401, 403, 404].filter(code => accessRefusal(access, code))])]
      .map(status => ({ method, path, status })))
  const constraints = operations.flatMap(row => row.errors.map(error => error.when.trim()))
  return { title, requirements: [requirements, ...constraints].join(" "), apiChecks }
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
