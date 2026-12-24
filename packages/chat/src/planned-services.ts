// spec/chat/index.md, "Story: Talk to one chat per project"
import { Schema } from "effect"
import type { ApiChecks } from "@vc/kit"
import { followDiscussion, needsProductActions, memberReaders, namedMembership, linkedWrite, bindEntryActions, bindEntryFile, mixedActionsFit, linkedEntryActionsFit, entryChangesFit, coverEntryWrites, memberServiceCoversSession, offerEntryVocabulary, offerFileVocabulary, standardServicesFit } from "../gen/chat.ts"

export const files = {
  joinMember: ["POST", "/api/members", [201, 400, 409]],
  resumeSession: ["GET", "/api/session", [200, 401]],
  signOut: ["DELETE", "/api/session", [204, 401]],
  listMembers: ["GET", "/api/members", [200]],
  saveMyFile: ["PUT", "/api/file", [204, 400, 401, 413]],
  readMyFile: ["GET", "/api/file", [200, 401, 404]],
  deleteMyFile: ["DELETE", "/api/file", [204, 401, 404]],
} as const

const privateActions = { saveMyFile: files.saveMyFile, readMyFile: files.readMyFile, deleteMyFile: files.deleteMyFile }
const entries = {
  ...privateActions,
  joinMember: files.joinMember,
  resumeSession: files.resumeSession,
  signOut: files.signOut,
  listEntries: ["GET", "/api/entries", [200]],
  createEntry: ["POST", "/api/entries", [201, 400, 401]],
  addReply: ["POST", "/api/entries/:id/replies", [201, 400, 401, 404]],
  setMark: ["PUT", "/api/entries/:id/mark", [204, 401, 404]],
  removeMark: ["DELETE", "/api/entries/:id/mark", [204, 401, 404]],
  claimEntry: ["POST", "/api/entries/:id/claim", [200, 401, 403, 404, 409]],
  completeByAuthor: ["POST", "/api/entries/:id/complete", [200, 401, 403, 404, 409]],
  completeByAssignee: ["POST", "/api/entries/:id/finish", [200, 401, 403, 404, 409]],
} as const
const actions = { ...files, ...entries }
const fileNames = Object.keys(files) as (keyof typeof files)[]
const publicActions = ["membership", "listEntries", "createEntry", "addReply", "setMark", "removeMark"] as const
const entryNames = [...publicActions, "saveMyFile", "readMyFile", "deleteMyFile", "claimEntry", "completeByAuthor", "completeByAssignee"] as const
const names = [...new Set([...fileNames, ...entryNames, "joinAndResume" as const])]
type Interaction = "addReply" | "setMark" | "removeMark"
type Board = {
  readonly live: boolean
  readonly personal?: "keep" | "delete"
  readonly required: readonly Interaction[]
  readonly excluded: readonly Interaction[]
  readonly claim: boolean
  readonly completion: "none" | "author" | "assignee" | "either"
}
export type ServiceVocabulary = "files" | "members" | Board

const description = "Use only the relevant standard service actions. The platform supplies their checks."
export const FileServices = Schema.Array(Schema.Literals(fileNames)).check(Schema.isMaxLength(fileNames.length)).annotate({ description })
export const EntryServices = Schema.Array(Schema.Literals(entryNames)).check(Schema.isMinLength(1), Schema.isMaxLength(entryNames.length)).annotate({ description })
export const Services = Schema.Array(Schema.Literals(names)).check(Schema.isMaxLength(entryNames.length))

function boardActions({ claim, completion, excluded, personal }: Board) {
  return entryNames.filter(key => {
    if (excluded.some(item => item === key)) return false
    if (key === "deleteMyFile") return personal === "delete"
    if (key in privateActions) return !!personal
    if (key === "claimEntry") return claim
    if (key === "completeByAuthor") return completion === "author" || completion === "either"
    if (key === "completeByAssignee") return completion === "assignee" || completion === "either"
    return true
  })
}

/** @throws {never} */
export function boardServices(board: Board) {
  const fields = boardActions(board)
  return Schema.Array(Schema.Literals(fields)).check(Schema.isMinLength(1), Schema.isMaxLength(fields.length)).annotate({ description })
}
const noun = Schema.NonEmptyString.check(Schema.isMaxLength(32))
const checkedNoun = noun.check(Schema.isPattern(/^[\p{L}\p{N}]+(?:[ -][\p{L}\p{N}]+){0,3}$/u))
export const checkedEntryNames = { entryName: checkedNoun, markName: checkedNoun }
export const entryNamesSchema = {
  entryName: noun.annotate({ description: "Singular entry name such as post" }),
  markName: noun.annotate({ description: "Singular choice such as like, upvote or star" }),
}

/** @throws {never} */
export function entryRequirements(selected: typeof EntryServices.Type, all: readonly string[], entry: string, mark: string, live: boolean) {
  const replies = all.includes("addReply")
  const marks = all.includes("setMark")
  const preserved = replies && marks ? " Earlier replies and choices stay attached." :
    replies ? " The replies stay attached." : marks ? " The count and my choice stay visible." : ""
  const wording: Record<typeof EntryServices.Type[number], string> = {
    saveMyFile: "I can upload or replace my private file, from one byte to 8 MiB. It never appears in a public post. Signing out leaves it in storage.",
    readMyFile: "Only I can download the original bytes while signed in. If I have no file I see that it is missing.",
    deleteMyFile: "I can delete my own file without changing the discussion or anyone else’s file.",
    membership: "I choose an unused display name. I stay signed in on this browser for up to seven days, including after a refresh. Signing out ends access. My public contributions keep my name. A name alone cannot restore access.",
    listEntries: "Anyone can read the latest updates first, even on a phone. Each " + entry + " shows its author" +
      (replies ? " and replies in the order people wrote them" : "") + "." +
      (all.includes("claimEntry") ? " I see its status and who took it." : "") +
      (marks ? " Everyone sees the " + mark + " count. Only I see my own choice." : "") +
      (live ? " Changes appear automatically within a few seconds while this page is open. My unfinished message stays in place." : ""),
    createEntry: "As a member I can publish a short message under my name. Blank text is rejected." +
      (live ? "" : " Other visitors see what I saved when they reload."),
    addReply: "As a member I can reply to a specific " + entry + " under my name. Blank replies are rejected. If the " + entry + " is missing I see an explanation.",
    setMark: "Each member gets at most one " + mark + " per " + entry + ". Retrying leaves the count unchanged. I see an explanation if the " + entry + " is missing.",
    removeMark: "I can undo my own " + mark + ". Trying again does not change anyone else’s choice.",
    claimEntry: "As a member I can take an open " + entry + " by someone else. If we volunteer together only one of us gets it. I see who took it, even if my copy was out of date.",
    completeByAuthor: "Only the author can mark a taken " + entry + " done. Everyone sees the result." + preserved,
    completeByAssignee: "Only the member who took a " + entry + " can mark it done. Everyone sees the result." + preserved,
  }
  return [...new Set(selected)].map(key => wording[key]).join(" ")
}

/** @throws {never} */
export function entriesGuide(board: Board) {
  const required = board.required.length ? " Include " + board.required.join(", ") + " for the requested interactions. Check each action separately." : ""
  const work = !board.claim ? "" : " Use claimEntry to take an open entry by another author. Simultaneous claims have one winner." +
    (board.completion === "none" ? "" : " Finish a taken entry with " + boardActions(board).filter(name => name.startsWith("complete")).join(" or ") + " according to the requested permission.") +
    " Keep each change separate. createEntry and listEntries never take or finish work. For different permissions or extra state changes use explicit custom apiChecks."
  const personal = !board.personal ? "" : " Also include saveMyFile for uploading or replacing one private draft per member (1 byte to 8 MiB), readMyFile to download the original" +
    (board.personal === "delete" ? " and deleteMyFile to delete it" : "") + ". Keep these separate from posts, replies and marks. An upload never creates a post."
  return "Use services for member-created public text entries with replies, one mark per person or assignment. Only include the requested actions. membership lets me join with a unique display name, stay signed in after a reload in the same browser for up to seven days, and sign out. These are one story. listEntries shows newest first, with authors, replies, counts and my own mark. createEntry adds an entry. addReply adds text under one entry. setMark marks an entry once for this member including safe retries. removeMark removes only my mark. These services handle blank, duplicate, signed-out and missing cases. For each requested action write a title and services. The platform writes the exact requirements. For custom actions or visual requirements write a title, requirements and apiChecks instead. Cover each requested behavior once. Include a separate story for mobile use when requested. Keep titles and prose short and free from internal names. End with a singular noun for an entry such as post and a singular noun for a mark such as like or vote. Use choice if there are no marks." + work + required + personal
}
export const servicesGuide = "Use services for common actions. For a membership based on a unique display name, use joinMember to join, resumeSession on reload and signOut to leave. listMembers is a public alphabetical directory. For one private original file per member, use saveMyFile to upload and replace (up to 8 MiB), readMyFile to retrieve and deleteMyFile to remove. These service actions automatically cover all successful requests and all invalid, empty, oversized, missing, duplicate and signed-out outcomes. Use each applicable action. Put refusal behavior in the action’s own story. Never create an extra story for a refusal. Use an empty array for apiChecks for every standard action. Use method/path/status entries only for custom actions. Do not invent extra features. Write each requirement as one short sentence about the person using the app. Put all internal names only in services. State these exact effects for the actions you select. Only use listMembers for an explicitly requested public directory. When selected, everyone can see all registered names alphabetically. I can join once with a unique display name. I can return in the same browser for up to seven days. Signing out ends access. My name stays registered and the file is not deleted. Knowing my name does not restore access. I can upload or replace my private file (1 byte to 8 MiB), download its exact contents or see that it is missing. I can delete only my own file. Use custom actions when a verified identity or returning login is required."

function personalRequest(fresh: boolean, brief: string) {
  const file = /\b(files?|documents?|pdfs?|photos?|images?|drawings?|sketch(?:es)?|attachments?|recordings?|videos?)\b/i
  const owner = /\b(private|personal|my own|per (?:member|user|person)|each (?:member|user|person))\b/i
  const transfer = /\b(uploads?|uploading|downloads?|downloading|attach|store|save|replace)\b/i
  const parts = brief.split(/[.!?;\n]+|\b(?:but|except|however)\b/i).map(line => line.replace(/\b(?:no|without|never|don.t|cannot|can.t|must not|do not)\s+.*/i, ""))
  const active = parts.join(" ")
  if (!offerFileVocabulary(fresh, owner.test(active), file.test(active), transfer.test(active))) return
  const scoped = parts.findIndex(part => file.test(part) && owner.test(part) &&
    (/\b(?:private|personal|my own)\b(?:\s+[\w-]+){0,3}\s+(?:files?|documents?|pdfs?|photos?|images?|drawings?|sketch(?:es)?|attachments?|recordings?|videos?)\b/i.test(part) ||
      /\b(?:each|per) (?:member|user|person)\b/i.test(part) || /\b(?:private|personal)\s*$/i.test(part)))
  const remove = parts.slice(Math.max(0, scoped), scoped + 3).some(part =>
    /\b(?:delete|remove|erase)\b(?:\s+(?:my|their|the|own|private|saved|draft|personal)){0,3}\s+(?:it|file|document|draft|upload|photo|image|drawing|sketch|attachment|video|pdf)\b/i.test(part))
  return { scoped: scoped >= 0, remove }
}

const streamProtocol = /\b(?:web[ -]?sockets?|server[ -]sent events?|sse|eventsource|socket\.io|push notifications?)\b/i

/** @throws {never} */
export function discussionPreference(text: string) {
  const streaming = streamProtocol.test(text)
  const requested = /\b(?:live (?:updates?|feed|board|discussion|posts?|comments?|replies|bulletin)|real[ -]?time|auto(?:matic)?[ -]?(?:refresh|updates?)|(?:refresh|updates?|appears?|changes?|arrive|appear) automatically|automatically (?:refresh|reload|update)|without (?:having to |a |manually )?(?:reload|refresh)(?:ing)?|(?:reload|refresh) (?:every|each) \w+ seconds?|as (?:they|changes) happen)\b/i.test(text)
  const manual = /\b(?:(?:no|never|do not|don.t|disable|avoid|stop|without)\s+(?:use |show |want |enable )?(?:automatic(?:ally)?|auto[ -]?(?:refresh|updates?)|live updates?|real[ -]?time|polling)|manual(?:ly)? (?:refresh|reload|updates?) only|only (?:after|on|when) (?:a |i |we |they )?(?:manual )?(?:refresh|reload)|only (?:refresh|reload) manually)\b/i.test(text)
  if (followDiscussion(requested, manual, streaming)) return true
  if (manual && !streaming) return false
}

/** @throws {never} */
export function hiddenReads(text: string) {
  return text.toLowerCase().split(/[.!?;\n]+/).filter(line =>
    /\b(?:visitors?|guests?|non[- ]?members?|signed[- ]out users?) (?:cannot|can['’]t|can not|must not|may not|do not|don['’]t|should not|won['’]t|are not allowed to) (?:see|read|view|access|browse)\b/.test(line) ||
    /\b(?:no (?:guests?|visitors?)|only (?:signed[- ]in |registered |authenticated )?(?:members?|users?)) (?:can |may )?(?:see|read|view|access|browse)\b/.test(line) ||
    /\b(?:no [\w -]{1,50}(?:visible|available) to|hidden from|not (?:visible|available|accessible) to|visible to [\w -]{1,30}but not) (?:guests?|visitors?)\b/.test(line) ||
    /\b(?:(?:visible|available|accessible) (?:only to (?:signed[- ]in )?members|to members only)|(?:replies|comments|leaderboard|scores|rankings) (?:are|is) (?:private|members[- ]only))\b/.test(line) ||
    /\b(?:hide (?:the )?[\w -]{1,32} from (?:visitors?|guests?)|(?:private|members[- ]only) (?:replies|comments|scores|leaderboard|rankings|posts))\b/.test(line) ||
    /\b(?:sign in|be signed in|join) to (?:see|read|view|access|browse)\b/.test(line))
}

/** @throws {never} */
export function serviceVocabulary(fresh: boolean, history: readonly { readonly role: string; readonly text: string }[]): ServiceVocabulary | undefined {
  const brief = history.filter(item => item.role === "user").map(item => item.text).join("\n")
  if (streamProtocol.test(brief)) return
  const file = personalRequest(fresh, brief)
  const lines = brief.split(/[.!?;\n]+|\b(?:but|except|however)\b|,\s*(?=(?:let|allow|members?|people|visitors?|users?)\b)/i).map(line => line.trim())
  const clauses = lines.map(line => line.replace(/\b(?:no|without|never|don.t|cannot|can.t|must not|do not)\s+.*/i, ""))
  const claim = clauses.some(line => /\b(claim(?:s|ing)?\s+(?:an?|the|one|it|open|work|tasks?|requests?|jobs?|bount(?:y|ies))|volunteer (?:to|for)|take (?:an? )?open)\b/i.test(line))
  const active = clauses.join("\n")
  const staged = /\b(?:approve|approves|approval|review and accept|accepts? (?:the |an? |my )?(?:fix|submission|work)|submit(?:s|ted|ting)? (?:an? |the )?(?:fix|submission|work|solution|proof))\b/i.test(active)
  const calculated = /\b(?:leaderboard|rankings?|standings|points? (?:earned|awarded)|earn(?:s|ed)? (?:\w+ )?points)\b/i.test(active)
  const bounded = /\b(?:whole[- ]numbers?|integers?|reject decimals?|(?:at least|between|from) -?\d+ (?:and|to|through) -?\d+)\b/i.test(active)
  const restricted = hiddenReads(brief).some(line => /\b(?:posts?|entries|replies|comments?|discussion|feed|board|updates?|messages?)\b/.test(line))
  if (!needsProductActions(staged, calculated, bounded) && offerEntryVocabulary(fresh, /\b(public|anyone|everyone|shared|visitors?)\b/i.test(brief) && /\b(entr(?:y|ies)|posts?|updates?|ideas?|suggestions?|listings?|notes?|feed|board|messages?|requests?|tasks?|jobs?|bount(?:y|ies))\b/i.test(brief),
    /\b(members?|join|display names?|sign(?:ed)? (?:in|out))\b/i.test(brief),
    claim || /\b(repl(?:y|ies)|comments?|votes?|upvotes?|likes|liked|unlike|stars|favorites|favourites|bookmarks)\b/i.test(brief),
    restricted || /\b(passwords?|passkeys?|private (?:chat|messages?|conversation)|direct messages?|oauth|single sign[- ]on)\b/i.test(brief))) {
    const excluded: Interaction[] = []
    const omitted = lines.flatMap(line => /^(?:please )?(?:do not|don.t|never) (?:let members|allow members to|allow|include) (.+)$/i.exec(line)?.[1].split(/,| or | and /i) ?? [])
    if (omitted.some(item => /^\s*(?:repl(?:y|ies)|comments?)\b/i.test(item))) excluded.push("addReply")
    if (omitted.some(item => /^\s*(?:upvotes?|votes?)\b/i.test(item))) excluded.push("setMark", "removeMark")
    if (omitted.some(item => /^\s*(?:undo|remove|withdraw|retract) (?:\w+ )?(?:upvotes?|votes?|likes?)\b/i.test(item))) excluded.push("removeMark")
    const required: Interaction[] = []
    if (clauses.some(line => /\b(?:reply|comment)(?! (?:count|total|history))\b/i.test(line))) required.push("addReply")
    const undo = clauses.some(line => /\b(?:(?:undo|remove|withdraw|retract)\b.{0,22}\b(?:upvotes?|votes?|likes?|stars?|favou?rites?|bookmarks?)|unvote|unlike|unstar|unfavou?rite|unbookmark|(?:upvote|vote|like|star|favou?rite|bookmark)\b.{0,18}\bundo)\b/i.test(line))
    if (undo || clauses.some(line => /\b(?:upvote|vote)(?! (?:count|total|history))\b/i.test(line))) required.push("setMark")
    if (undo) required.push("removeMark")
    const finish = claim && clauses.find(line => /\b(?:(?:finish(?:es|ing)?|complet(?:e|es|ing|ion))\b(?! (?:app|application|site|project|website|board)\b)|mark\b.{0,55}\bdone)\b/i.test(line))
    const author = finish && /\b(?:author|owner|creator|poster|requester|who (?:created|posted))\b/i.test(finish)
    const assigned = finish && /\b(?:assignee|claimant|winner|who (?:took|claimed|volunteered))\b/i.test(finish)
    const personal = !file?.scoped ? undefined : file.remove ? "delete" : "keep"
    return { live: discussionPreference(brief) === true, claim, personal, required: required.filter(key => !excluded.includes(key)), excluded, completion: !finish ? "none" : author && !assigned ? "author" : assigned && !author ? "assignee" : "either" }
  }
  if (file) return "files"
  const guests = /\b(?:visitors?|guests?) (?:can |may )?(?:only (?:read|view|browse)|(?:are )?read[- ]only)\b/i.test(active)
  const custom = /\b(?:passwords?|passkeys?|wallets?|phone numbers?|e-?mail|magic links?|oauth|sso|single sign[- ]on|credentials?|tokens?|verification|verified|invite[- ]only|admins?|moderators?|roles?|sign (?:back )?in (?:again|with)|recover (?:my |the )?account)\b/i.test(active)
  const publicRead = /\b(?:visitors?|guests?) (?:may|can) (?:see|read|view|browse)\b/i.test(active)
  const privateWrite = /\b(?:signed[- ]in (?:members?|users?|people)|(?:anyone|people) signed in|only (?:members|people who join)|members? (?:can|may) (?:add|post|publish|write|log|create|open))\b/i.test(active)
  const guestWrite = /\b(?:visitors?|guests?) (?:may|can) [^.\n]{0,90}\b(?:post|publish|write|add|edit|change|create|delete|vote|reply|claim|submit)\b/i.test(active)
  const readers = memberReaders(guests, publicRead, privateWrite, guestWrite)
  if (namedMembership(fresh, /\bunique display names?\b/i.test(active), /\b(?:join|register|sign up)\b/i.test(active),
    /\b(?:sign|log) ?out\b/i.test(active), readers, custom)) return "members"
}

function entryPlan(keys: ReadonlySet<string>) {
  return linkedEntryActionsFit(keys.size > 0, keys.has("joinMember"), keys.has("resumeSession"), keys.has("listEntries"), keys.has("createEntry"),
    keys.has("addReply"), keys.has("setMark"), keys.has("removeMark"), keys.has("claimEntry")) &&
    entryChangesFit(keys.has("claimEntry"), keys.has("completeByAuthor"), keys.has("completeByAssignee"))
}

function expand(choices: typeof Services.Type) {
  return new Set(choices.flatMap((key): (keyof typeof actions)[] =>
    key === "membership" ? ["joinMember", "resumeSession", "signOut"] : key === "joinAndResume" ? ["joinMember", "resumeSession"] : [key]))
}

/** @throws {never} */
export function serviceGaps(board: Board, choices: typeof Services.Type) {
  const named = expand(choices)
  const required: (keyof typeof actions)[] = ["joinMember", "resumeSession", "listEntries", "createEntry", ...board.required]
  if (board.claim) required.push("claimEntry")
  if (board.personal) required.push("saveMyFile", "readMyFile", "signOut")
  if (board.personal === "delete") required.push("deleteMyFile")
  const missing: string[] = required.filter(key => !named.has(key))
  if (board.completion === "author" && !named.has("completeByAuthor")) missing.push("completeByAuthor")
  if (board.completion === "assignee" && !named.has("completeByAssignee")) missing.push("completeByAssignee")
  if (board.completion === "either" && !named.has("completeByAuthor") && !named.has("completeByAssignee")) missing.push("completion")
  return missing
}

type RequestOutcome = { method: string; path: string; status: number }
const requestKey = (row: RequestOutcome) => row.method + " " + row.path.replace(/^api\//, "/api/").replace(/\/(?:\{\w+\}|:\w+)(?=\/|$)/g, "/:id")

function purpose(route: string) {
  const [method, path] = route.split(" ")
  const words = path.replace(/\/:\w+/g, "").replace(/([a-z])([A-Z])/g, "$1-$2").toLowerCase().split(/[./_-]+/)
  const action = words.at(-1) ?? ""
  const identity = words.some(word => /^(?:auth|session|sessions|signin|signout|register|login|logout|join|credentials|profile|profiles)$/.test(word))
  const retract = /^(?:remove|delete|unvote|unlike|undo|withdraw|retract|unstar|unbookmark)$/
  const mark = /^(?:upvotes?|votes?|likes?|marks?|stars?|favou?rites?|bookmarks?|reactions?|unvote|unlike|unstar|unbookmark)$/
  return linkedWrite(method !== "GET", identity, /^(?:reply|replies|comments?)$/.test(action),
    mark.test(action) || (retract.test(action) && words.some(word => mark.test(word))),
    method === "DELETE" || words.some(word => retract.test(word)),
    /^(?:claims?|take|volunteers?|accept|reserve|assign|assignments?)$/.test(action),
    /^(?:complet(?:e|ion)|finish|resolve|done|close|fulfil|fulfill)$/.test(action))
}

function coverBoard(board: Board, shared: boolean, named: ReadonlySet<string>, custom: readonly RequestOutcome[], offered: ReadonlySet<string>) {
  const success = new Set(custom.filter(row => row.status >= 200 && row.status < 300).map(requestKey))
  const denied = new Set(custom.filter(row => row.status === 401).map(requestKey))
  const covered = new Set<string>(named)
  for (const [key, [method, path]] of Object.entries(entries)) {
    const route = method + " " + path
    if (!success.delete(route)) continue
    if (key !== "joinMember" && key !== "resumeSession" && !offered.has(key)) return false
    if (key in privateActions && !denied.has(route)) return false
    covered.add(key)
  }
  if (board.personal) {
    const reserve = (match: (name: string) => boolean) => {
      const route = [...success].find(match)
      return route !== undefined && success.delete(route)
    }
    const list = covered.has("listEntries") || reserve(name => name.startsWith("GET ") && !denied.has(name))
    const read = covered.has("readMyFile") || reserve(name => name.startsWith("GET ") && denied.has(name))
    const save = covered.has("saveMyFile") || reserve(name => name.startsWith("PUT ") && denied.has(name)) ||
      reserve(name => name.startsWith("POST ") && denied.has(name))
    const post = covered.has("createEntry") || reserve(name => name.startsWith("POST "))
    const remove = covered.has("deleteMyFile") || (board.personal === "delete" && reserve(name => name.startsWith("DELETE ") && denied.has(name)))
    if (!mixedActionsFit(true, shared, list, post, save, read, board.personal === "delete", remove)) return false
  }
  const linked = new Set([...success].map(purpose))
  if (board.required.some(key => !covered.has(key) && !linked.has(key)) ||
    board.excluded.some(key => linked.has(key)) || !shared) return false
  if (board.claim && !covered.has("claimEntry") && !linked.has("claimEntry")) return false
  if (board.completion !== "none" && !covered.has("completeByAuthor") && !covered.has("completeByAssignee") && !linked.has("complete")) return false
  if (!entryChangesFit(covered.has("claimEntry"), covered.has("completeByAuthor"), covered.has("completeByAssignee"))) return false
  return entryPlan(named) && coverEntryWrites(board.claim, board.completion !== "none", covered.has("claimEntry"),
    covered.has("completeByAuthor") || covered.has("completeByAssignee"), board.required.length,
    board.required.filter(key => covered.has(key)).length, [...linked].filter(Boolean).length)
}

/** @throws {never} */
export function servicePlanFits(vocabulary: ServiceVocabulary | undefined, shared: boolean, choices: typeof Services.Type,
  custom: readonly RequestOutcome[]) {
  const board = typeof vocabulary === "object" ? vocabulary : undefined
  const offered = new Set<string>(board ? [...boardActions(board), "joinAndResume", "signOut"] : fileNames)
  if (!choices.every(key => offered.has(key))) return false
  const named = expand(choices)
  if (board && !coverBoard(board, shared, named, custom, offered)) return false
  return standardServicesFit(!!vocabulary, shared, named.size, named.has("saveMyFile"), named.has("readMyFile"), named.has("deleteMyFile")) &&
    memberServiceCoversSession(choices.includes("membership"), named.has("joinMember"), named.has("resumeSession"), named.has("signOut"))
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
  if (!bindEntryFile(keys.has("saveMyFile"), keys.has("readMyFile"), keys.has("deleteMyFile"), keys.has("signOut"))) return
  if (!bindEntryActions(first, entryPlan(keys), planned.size, matched.size, expected, matched.size)) return
  const route = (key: keyof typeof entries) => entries[key][0] + " " + entries[key][1]
  return {
    join: route("joinMember"), session: route("resumeSession"), leave: keys.has("signOut") ? route("signOut") : null,
    personal: keys.has("saveMyFile") ? {
      save: route("saveMyFile"), read: route("readMyFile"), remove: keys.has("deleteMyFile") ? route("deleteMyFile") : undefined,
    } : undefined,
    list: route("listEntries"), create: route("createEntry"),
    reply: keys.has("addReply") ? route("addReply") : null,
    mark: keys.has("setMark") ? route("setMark") : null,
    remove: keys.has("removeMark") ? route("removeMark") : null,
    claim: keys.has("claimEntry") ? route("claimEntry") : null,
    completion: keys.has("completeByAuthor") ? route("completeByAuthor") : keys.has("completeByAssignee") ? route("completeByAssignee") : null,
    byAssignee: keys.has("completeByAssignee"),
  }
}
