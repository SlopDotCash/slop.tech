// spec/hosting/index.md, "Makers see, download and tidy everything an address keeps on slop.tech's own page"
import { addressBytesOf, allUsersBytes, dataPageOffersALargerPlan, inboxBytes, roomFull, tierOf, type AppShelf, type Plan } from "@vc/hosting"
import { shelfNames, type ShelfName } from "@vc/kit"
import { escapeHtml } from "./security.ts"
import type { Collection, KeptRecord, Person, Room } from "./store.ts"

export const dataPath = "/_slop/data"
export const makerDataLink = `/_slop/maker?next=${encodeURIComponent(dataPath)}`

export const shelfOfName: Readonly<Record<ShelfName, AppShelf>> = { mine: "MineShelf", shared: "SharedShelf", site: "SiteShelf", inbox: "InboxShelf" }
const nameOfShelf: Readonly<Record<AppShelf, ShelfName>> = { MineShelf: "mine", SharedShelf: "shared", SiteShelf: "site", InboxShelf: "inbox" }

const shelfSaid: Readonly<Record<ShelfName, readonly [string, string]>> = {
  site: ["Site", "What you put up for everyone, like a menu or a list of products."],
  inbox: ["Inbox", "What people send you, like contact messages or order requests."],
  shared: ["Shared", "What signed-in people share with everyone, like a guestbook."],
  mine: ["Mine", "What each signed-in person keeps for themselves."],
}

export type Done = "removed" | "cleared" | "forgot" | "copied" | "copyFull" | "notSure"

const doneSaid: Readonly<Record<Done, (count: number) => string>> = {
  removed: (count) => (count === 1 ? "Removed 1 record." : `Removed ${count} records.`),
  cleared: (count) => (count === 1 ? "Removed the collection's 1 record." : `Removed the collection's ${count} records.`),
  forgot: () => "Removed that person and everything they saved.",
  copied: () => "The published app's Site is now the preview's.",
  copyFull: () => "The published app had no room for all of the Site. Remove something there and copy again.",
  notSure: () => "Nothing was removed or copied: tick the box to say you are sure.",
}

/** @throws {never} */
export function doneOf(raw: string | null): Done | undefined {
  return raw !== null && Object.hasOwn(doneSaid, raw) ? (raw as Done) : undefined
}

const pageHeaders = {
  "cache-control": "no-store",
  "x-content-type-options": "nosniff",
  "referrer-policy": "same-origin",
  "content-type": "text/html; charset=utf-8",
  "content-security-policy": "default-src 'none'; style-src 'unsafe-inline'; form-action 'self'; frame-ancestors 'none'; base-uri 'none'",
}

const style = [
  "body{font:16px/1.5 system-ui,sans-serif;margin:0;color:#1c1917;background:#fafaf9}",
  "main{max-width:48rem;margin:0 auto;padding:1.5rem 1rem 4rem}",
  "h1{font-size:1.5rem;margin:.5rem 0}h2{font-size:1.1rem;margin:1.5rem 0 .25rem}",
  "p,li{color:#44403c}a{color:#1d4ed8}",
  "section,article{background:#fff;border:1px solid #e7e5e4;border-radius:.75rem;padding:.75rem 1rem;margin:.75rem 0}",
  "pre{white-space:pre-wrap;word-break:break-word;font-size:.85rem;margin:.25rem 0}",
  "button{font:inherit;padding:.35rem .8rem;border-radius:.5rem;border:1px solid #a8a29e;background:#fff;cursor:pointer}",
  "button.danger{border-color:#b91c1c;color:#b91c1c}",
  ".note{background:#ecfdf5;border-color:#a7f3d0}small{color:#78716c}footer{margin-top:2rem;color:#78716c}",
].join("")

/** @throws {never} */
export function dataPage(host: string, body: string, status = 200): Response {
  const html = [
    "<!doctype html>",
    '<html lang="en">',
    `<head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>What ${escapeHtml(host)} keeps · slop.tech</title><style>${style}</style></head>`,
    `<body><main>${body}<footer>slop.tech keeps this for the app at ${escapeHtml(host)}.</footer></main></body>`,
    "</html>",
  ].join("")
  return new Response(html, { status, headers: pageHeaders })
}

/** @throws {never} */
function size(bytes: number): string {
  if (bytes < 1024) return `${bytes} bytes`
  if (bytes < 1_048_576) return `${(bytes / 1024).toFixed(1)} KB`
  if (bytes < 1_073_741_824) return `${(bytes / 1_048_576).toFixed(1)} MiB`
  return `${(bytes / 1_073_741_824).toFixed(1)} GiB`
}

/** @throws {never} */
function when(ms: number): string {
  return `${new Date(ms).toISOString().slice(0, 16).replace("T", " ")} UTC`
}

/** @throws {never} */
function link(query: Readonly<Record<string, string>>): string {
  const params = new URLSearchParams(query).toString()
  return escapeHtml(params === "" ? dataPath : `${dataPath}?${params}`)
}

/** @throws {never} */
function hidden(name: string, value: string): string {
  return `<input type="hidden" name="${name}" value="${escapeHtml(value)}">`
}

const sure = '<label><input type="checkbox" name="sure" value="yes" required> I am sure</label> '

/** @throws {never} */
function noteOf(done: Done | undefined, count: number): string {
  return done === undefined ? "" : `<section class="note" role="status">${escapeHtml(doneSaid[done](count))}</section>`
}

/** @throws {never} */
export function notAMakerPage(host: string): Response {
  return dataPage(host, [
    `<h1>What ${escapeHtml(host)} keeps</h1>`,
    "<p>Only the app's makers see this page: the owner of its project on slop.tech and the people they invited to edit it.</p>",
    `<p><a href="${escapeHtml(makerDataLink)}">Open it as a maker</a></p>`,
  ].join(""))
}

/** @throws {never} */
function collectionLine(kept: Collection): string {
  const where = { shelf: nameOfShelf[kept.shelf], collection: kept.collection }
  return `<li><a href="${link(where)}">${escapeHtml(kept.collection)}</a> <small>${kept.records === 1 ? "1 record" : `${kept.records} records`}, ${size(kept.bytes)}</small></li>`
}

export interface Overview {
  readonly host: string
  readonly preview: boolean
  readonly room: Room
  readonly plan: Plan
  readonly planHeard: boolean
  readonly done: Done | undefined
  readonly count: number
}

function planSaid(plan: Plan) {
  const tier = tierOf(plan)
  if (tier.points === 0) return plan === "Free" ? plan : `$${tier.monthly / 100}`
  return `${tier.business ? "Business" : "Pro"} ${tier.points} ${tier.annual ? "yearly" : "monthly"}`
}

/** @throws {never} */
export function overviewPage(seen: Overview): Response {
  const { room, plan, planHeard } = seen
  const full = roomFull(room.bytes, plan)
  const shelves = shelfNames.map((name) => {
    const [title, says] = shelfSaid[name]
    const kept = room.collections.filter((each) => each.shelf === shelfOfName[name])
    return `<section><h2>${title}</h2><p>${says}</p>${kept.length === 0 ? "<p><small>Nothing here yet.</small></p>" : `<ul>${kept.map(collectionLine).join("")}</ul>`}</section>`
  })
  const copy = seen.preview ? [
    "<section><h2>Copy the Site to the published app</h2>",
    "<p>Publishing copies nothing, so the published app starts with its own Site. Copying makes the published app's Site the same as this preview's; nothing else is copied, and what people saved there stays.</p>",
    `<form method="post" action="${dataPath}">${hidden("do", "copy")}${sure}<button type="submit">Copy the Site</button></form></section>`,
  ].join("") : ""
  return dataPage(seen.host, [
    `<h1>What ${escapeHtml(seen.host)} keeps</h1>`,
    noteOf(seen.done, seen.count),
    `<p>Accounts, indexes and temporary Site copies also use storage. The database can fill up before you reach the record limit.</p>`,
    full ? `<p role="status"><strong>Full.</strong> What people using the app save next may be refused. Remove what it no longer needs below${dataPageOffersALargerPlan(planHeard, plan) ? ", or move the app's owner to a larger plan" : ""}.</p>` : "",
    `<p>${size(room.bytes)} of ${size(addressBytesOf(plan))} used${planHeard ? `, the record limit on the owner’s ${planSaid(plan)} plan` : " here"}. The Inbox may take ${size(inboxBytes(plan))}, and what people save on Mine and Shared ${size(allUsersBytes(plan))} together (${size(room.usersBytes)} now).</p>`,
    `<p><a href="${link({ people: "1" })}">People signed up here</a> <small>${room.people}</small> · <a href="${escapeHtml(`${dataPath}/export`)}" download>Download everything</a></p>`,
    ...shelves,
    copy,
  ].join(""))
}

export interface ShelfSeen {
  readonly host: string
  readonly shelf: ShelfName
  readonly collection: string
  readonly records: ReadonlyArray<KeptRecord>
  readonly next: string | null
  readonly done: Done | undefined
  readonly count: number
}

/** @throws {never} */
export function shelfSeenPage(seen: ShelfSeen): Response {
  const where = { shelf: seen.shelf, collection: seen.collection }
  const [title] = shelfSaid[seen.shelf]
  const records = seen.records.map((record) => [
    "<article>",
    `<label><input type="checkbox" name="id" value="${escapeHtml(record.id)}"> <small>${when(record.created)}${record.by === "" ? "" : ` by ${escapeHtml(record.by)}`}${record.changed === record.created ? "" : `, changed ${when(record.changed)}`}</small></label>`,
    `<pre>${escapeHtml(record.body)}</pre>`,
    "</article>",
  ].join(""))
  const list = seen.records.length === 0 ? "<p>Nothing here.</p>" : [
    `<form method="post" action="${dataPath}">${hidden("do", "remove")}${hidden("shelf", seen.shelf)}${hidden("collection", seen.collection)}`,
    ...records,
    '<p><button type="submit" class="danger">Remove the ones ticked</button></p></form>',
    seen.next === null ? "" : `<p><a href="${link({ ...where, after: seen.next })}">Older records</a></p>`,
    `<section><h2>Remove the whole collection</h2><form method="post" action="${dataPath}">${hidden("do", "clear")}${hidden("shelf", seen.shelf)}${hidden("collection", seen.collection)}${sure}<button type="submit" class="danger">Remove every record in ${escapeHtml(seen.collection)}</button></form></section>`,
  ].join("")
  return dataPage(seen.host, [
    `<p><a href="${dataPath}">Everything ${escapeHtml(seen.host)} keeps</a></p>`,
    `<h1>${title}: ${escapeHtml(seen.collection)}</h1>`,
    noteOf(seen.done, seen.count),
    `<p>Accounts, indexes and temporary Site copies also use storage. The database can fill up before you reach the record limit.</p>`,
    "<p>Newest first.</p>",
    list,
  ].join(""))
}

export interface PeopleSeen {
  readonly host: string
  readonly people: ReadonlyArray<Person>
  readonly next: string | null
  readonly done: Done | undefined
}

/** @throws {never} */
export function peopleSeenPage(seen: PeopleSeen): Response {
  const people = seen.people.map((person) => [
    "<article>",
    `<p><strong>${escapeHtml(person.email)}</strong><br><small>Joined ${when(person.created)}, ${person.records === 1 ? "1 record" : `${person.records} records`}, ${size(person.bytes)}</small></p>`,
    `<form method="post" action="${dataPath}">${hidden("do", "forget")}${hidden("person", person.id)}${sure}<button type="submit" class="danger">Remove this person and what they saved</button></form>`,
    "</article>",
  ].join(""))
  return dataPage(seen.host, [
    `<p><a href="${dataPath}">Everything ${escapeHtml(seen.host)} keeps</a></p>`,
    "<h1>People signed up here</h1>",
    noteOf(seen.done, 0),
    "<p>Removing someone signs them out and deletes everything they own here. They can sign up again with a new link.</p>",
    seen.people.length === 0 ? "<p>No one has signed up yet.</p>" : people.join(""),
    seen.next === null ? "" : `<p><a href="${link({ people: "1", after: seen.next })}">Earlier sign-ups</a></p>`,
  ].join(""))
}

/** @throws {never} */
export function doneAt(query: Readonly<Record<string, string>>, done: Done, count = 0): Response {
  const params = new URLSearchParams({ ...query, done, ...(count === 0 ? {} : { n: String(count) }) })
  return new Response(null, { status: 303, headers: { "cache-control": "no-store", location: `${dataPath}?${params.toString()}` } })
}
