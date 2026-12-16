// spec/chat/index.md, "Story: Talk to one chat per project"
import { Schema } from "effect"
import type { ApiChecks } from "@vc/kit"
import { bindEntryActions, entryActionsFit, offerEntryVocabulary, offerFileVocabulary, standardServicesFit } from "../gen/chat.ts"

const files = {
  joinMember: ["POST", "/api/members", [201, 400, 409]],
  resumeSession: ["GET", "/api/session", [200, 401]],
  signOut: ["DELETE", "/api/session", [204, 401]],
  listMembers: ["GET", "/api/members", [200]],
  saveMyFile: ["PUT", "/api/file", [204, 400, 401, 413]],
  readMyFile: ["GET", "/api/file", [200, 401, 404]],
  deleteMyFile: ["DELETE", "/api/file", [204, 401, 404]],
} as const

const entries = {
  joinMember: files.joinMember,
  resumeSession: files.resumeSession,
  signOut: files.signOut,
  listEntries: ["GET", "/api/entries", [200]],
  createEntry: ["POST", "/api/entries", [201, 400, 401]],
  addReply: ["POST", "/api/entries/:id/replies", [201, 400, 401, 404]],
  setMark: ["PUT", "/api/entries/:id/mark", [204, 401, 404]],
  removeMark: ["DELETE", "/api/entries/:id/mark", [204, 401, 404]],
} as const
const actions = { ...files, ...entries }
const fileNames = Object.keys(files) as (keyof typeof files)[]
const entryNames = ["joinAndResume", "signOut", "listEntries", "createEntry", "addReply", "setMark", "removeMark"] as const
const names = [...new Set([...fileNames, ...entryNames])]
export type ServiceVocabulary = "files" | "entries"

const description = "Use only the relevant standard service actions. The platform supplies their checks."
export const FileServices = Schema.Array(Schema.Literals(fileNames)).check(Schema.isMaxLength(fileNames.length)).annotate({ description })
export const EntryServices = Schema.Array(Schema.Literals(entryNames)).check(Schema.isMinLength(1), Schema.isMaxLength(entryNames.length)).annotate({ description })
export const Services = Schema.Array(Schema.Literals(names)).check(Schema.isMaxLength(7))
export const entriesGuide = "Use services for member-created public text entries with replies or one mark per member. Choose joinAndResume to join with a unique display name and stay signed in on reload in that browser for up to seven days, signOut to leave. Do not add password login. listEntries shows newest first, with authors, replies, counts and my own mark. createEntry adds an entry. addReply adds text under one entry. setMark marks one entry once for this member. A retry cannot add another. removeMark removes just my mark. These actions already handle invalid, blank, signed-out, duplicate and missing cases. Put all the outcomes in the original story. Reuse services in a second story if needed. Use the apiChecks form only for custom services or interface-only stories. Keep requirements short and in plain language. Omit the service identifiers in prose."
export const servicesGuide = "Use services for common actions. For a membership based on a unique display name, use joinMember to join, resumeSession on reload and signOut to leave. listMembers is a public alphabetical directory. For one private original file per member, use saveMyFile to upload and replace (up to 8 MiB), readMyFile to retrieve and deleteMyFile to remove. These service actions automatically cover all successful requests and all invalid, empty, oversized, missing, duplicate and signed-out outcomes. Use each applicable action. Put refusal behavior in the action’s own story. Never create an extra story for a refusal. Use an empty array for apiChecks for every standard action. Use method/path/status entries only for custom actions. Do not invent extra features. Write each requirement as one short sentence about the person using the app. Put all internal names only in services. State these exact effects for the actions you select. Everyone can see all registered names alphabetically at all times. I can join once with a unique display name. I can return in the same browser for up to seven days. Signing out ends access. My name stays listed and the file is not deleted. Knowing my name does not restore access. I can upload or replace my private file (1 byte to 8 MiB), download its exact contents or see that it is missing. I can delete only my own file. Use custom actions when a verified identity or returning login is required."

/** @throws {never} */
export function serviceVocabulary(fresh: boolean, history: readonly { readonly role: string; readonly text: string }[]): ServiceVocabulary | undefined {
  const brief = history.filter(item => item.role === "user").map(item => item.text).join("\n")
  if (offerFileVocabulary(fresh, /\b(private|personal|my own|per (?:member|user|person)|each (?:member|user|person))\b/i.test(brief),
    /\b(files?|documents?|pdfs?|photos?|images?|drawings?|sketch(?:es)?|attachments?|recordings?|videos?)\b/i.test(brief),
    /\b(uploads?|uploading|downloads?|downloading|attach|store|save|replace)\b/i.test(brief))) return "files"
  if (offerEntryVocabulary(fresh, /\b(public|anyone|everyone|shared|visitors?)\b/i.test(brief) && /\b(entr(?:y|ies)|posts?|updates?|ideas?|suggestions?|listings?|notes?|feed|board|messages?)\b/i.test(brief),
    /\b(members?|join|display names?|sign(?:ed)? (?:in|out))\b/i.test(brief),
    /\b(repl(?:y|ies)|comments?|votes?|upvotes?|likes|liked|unlike|stars|favorites|favourites|bookmarks)\b/i.test(brief),
    /\b(passwords?|private (?:chat|messages?|conversation)|direct messages?|oauth|single sign[- ]on)\b/i.test(brief))) return "entries"
}

function entryPlan(keys: ReadonlySet<string>) {
  return entryActionsFit(keys.size > 0, keys.has("joinMember"), keys.has("resumeSession"), keys.has("listEntries"), keys.has("createEntry"),
    keys.has("addReply"), keys.has("setMark"), keys.has("removeMark"))
}

function expand(choices: typeof Services.Type) {
  return new Set(choices.flatMap((key): (keyof typeof actions)[] => key === "joinAndResume" ? ["joinMember", "resumeSession"] : [key]))
}

/** @throws {never} */
export function servicePlanFits(vocabulary: ServiceVocabulary | undefined, shared: boolean, choices: typeof Services.Type) {
  const offered = new Set<string>(vocabulary === "entries" ? entryNames : fileNames)
  if (!choices.every(key => offered.has(key))) return false
  const named = expand(choices)
  return standardServicesFit(!!vocabulary, shared, named.size, named.has("saveMyFile"), named.has("readMyFile"), named.has("deleteMyFile")) &&
    (vocabulary !== "entries" || entryPlan(named))
}

/** @throws {never} */
export function serviceChecks(choices: typeof Services.Type) {
  return [...expand(choices)].flatMap(key => {
    const [method, path, statuses] = actions[key]
    return statuses.map(status => ({ method, path, status }))
  })
}

/** @throws {never} */
export function entryBindings(first: boolean, checks: typeof ApiChecks.Type = []) {
  const planned = new Set(checks.map(row => row.method + " " + row.path + " " + row.status))
  const matched = new Set<string>()
  const keys = new Set<string>()
  let expected = 0
  for (const [key, [method, path, statuses]] of Object.entries(entries)) {
    const outcomes = statuses.map(status => method + " " + path + " " + status)
    if (!outcomes.some(item => planned.has(item))) continue
    expected += outcomes.length
    for (const item of outcomes) if (planned.has(item)) matched.add(item)
    keys.add(key)
  }
  if (!bindEntryActions(first, entryPlan(keys), planned.size, matched.size, expected, matched.size)) return
  const route = (key: keyof typeof entries) => entries[key][0] + " " + entries[key][1]
  return {
    join: route("joinMember"), session: route("resumeSession"), leave: keys.has("signOut") ? route("signOut") : null,
    list: route("listEntries"), create: route("createEntry"),
    reply: keys.has("addReply") ? route("addReply") : null,
    mark: keys.has("setMark") ? route("setMark") : null,
    remove: keys.has("removeMark") ? route("removeMark") : null,
  }
}
