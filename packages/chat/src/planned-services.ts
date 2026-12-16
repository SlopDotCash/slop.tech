// spec/chat/index.md, "Story: Talk to one chat per project"
import { Schema } from "effect"
import { offerFileVocabulary, standardServicesFit } from "../gen/chat.ts"

const actions = {
  joinMember: ["POST", "/api/members", [201, 400, 409]],
  resumeSession: ["GET", "/api/session", [200, 401]],
  signOut: ["DELETE", "/api/session", [204, 401]],
  listMembers: ["GET", "/api/members", [200]],
  saveMyFile: ["PUT", "/api/file", [204, 400, 401, 413]],
  readMyFile: ["GET", "/api/file", [200, 401, 404]],
  deleteMyFile: ["DELETE", "/api/file", [204, 401, 404]],
} as const

export const Services = Schema.Array(Schema.Literals(Object.keys(actions) as (keyof typeof actions)[]))
  .check(Schema.isMaxLength(7)).annotate({ description: "Use only the relevant standard service actions. The platform supplies their checks." })
export const servicesGuide = "Use services for common actions. For a membership based on a unique display name, use joinMember to join, resumeSession on reload and signOut to leave. listMembers is a public alphabetical directory. For one private original file per member, use saveMyFile to upload and replace (up to 8 MiB), readMyFile to retrieve and deleteMyFile to remove. These service actions automatically cover all successful requests and all invalid, empty, oversized, missing, duplicate and signed-out outcomes. Use each applicable action. Put refusal behavior in the action’s own story. Never create an extra story for a refusal. Use an empty array for apiChecks for every standard action. Use method/path/status entries only for custom actions. Do not invent extra features. Write each requirement as one short sentence about the person using the app. Put all internal names only in services. State these exact effects for the actions you select. Everyone can see all registered names alphabetically at all times. I can join once with a unique display name. I can return in the same browser for up to seven days. Signing out ends access. My name stays listed and the file is not deleted. Knowing my name does not restore access. I can upload or replace my private file (1 byte to 8 MiB), download its exact contents or see that it is missing. I can delete only my own file. Use custom actions when a verified identity or returning login is required."

/** @throws {never} */
export function fileVocabulary(fresh: boolean, history: readonly { readonly role: string; readonly text: string }[]) {
  const brief = history.filter(item => item.role === "user").map(item => item.text).join("\n")
  return offerFileVocabulary(fresh, /\b(private|personal|my own|per (?:member|user|person)|each (?:member|user|person))\b/i.test(brief),
    /\b(files?|documents?|pdfs?|photos?|images?|drawings?|sketch(?:es)?|attachments?|recordings?|videos?)\b/i.test(brief),
    /\b(uploads?|uploading|downloads?|downloading|attach|store|save|replace)\b/i.test(brief))
}

/** @throws {never} */
export function servicePlanFits(offered: boolean, shared: boolean, choices: typeof Services.Type) {
  const named = new Set(choices)
  return standardServicesFit(offered, shared, named.size, named.has("saveMyFile"), named.has("readMyFile"), named.has("deleteMyFile"))
}

/** @throws {never} */
export function serviceChecks(choices: typeof Services.Type) {
  return [...new Set(choices)].flatMap(key => {
    const [method, path, statuses] = actions[key]
    return statuses.map(status => ({ method, path, status }))
  })
}
