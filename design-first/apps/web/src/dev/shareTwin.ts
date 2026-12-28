// spec/web/index.md, "Story: Share a project and open what is shared"; spec/review/index.md, "Story: Share the design"
import { cellName, ids, type ReportedPart, reviewerId } from "@vc/kit"
import { isPaid } from "../../gen/billing__prices.ts"
import { type Access, accessTo, admits, type Can, emitReviewAudienceHosting, enabled, type Event, initial, linkAccess, type Part, previewOpensToAnyone, type Sender, type Sharing, shareOf, step } from "../../gen/review.ts"
import { type AccountKept, frameEvent, isRecord, json, pageOf, type Person, text } from "./accountTwin.ts"
import type { Done } from "./designTwin.vibe"

type Designed = (tool: string, input: Record<string, unknown>) => Done | undefined

export interface ReportKept {
  readonly entry: string
  readonly org: string
  readonly project: string
  readonly part: ReportedPart
  readonly why: string
  readonly who: string
  readonly at: number
}

export interface ShareKept {
  sharing: Record<string, Sharing>
  reports: Array<ReportKept>
}

interface Shared {
  readonly org: string
  readonly project: string
  readonly name: string
  readonly phase: string
  readonly changedAt: number
}

export interface Visitor {
  readonly guest: string | undefined
  readonly link: string
  readonly name: string
  readonly project: Shared
}

export type Role = "Owner" | "Editor" | "Viewer"

interface Watch {
  readonly channel: string
  readonly spot: number
  readonly who: Person | Visitor
}

interface Kept extends AccountKept, ShareKept {
  projects: Array<Shared>
  cards: Record<string, number>
}

interface Clock {
  readonly now: () => number
  readonly next: () => number
  readonly save: () => void
  readonly tell: (sub: string, text: string) => void
}

const parts: ReadonlyArray<Part> = ["Design", "AppPreview"]

const tools: Readonly<Record<string, Event["type"]>> = {
  review_choose: "choose",
  review_invite: "invite",
  review_inviteViewer: "inviteViewer",
  review_uninvite: "uninvite",
  review_uninviteViewer: "uninviteViewer",
  review_report: "report",
  review_takeDown: "takeDown",
  review_putBack: "putBack",
}

const partOf = (value: unknown): Part => (value === "AppPreview" ? "AppPreview" : "Design")

const canOf = (value: unknown): Can => (value === "CanEdit" ? "CanEdit" : "CanView")

export const projectSub = (p: { readonly org: string; readonly project: string }, area: string, key: string) => `${cellName({ kind: "project", org: p.org as never, project: p.project as never })}/${area}/${key}`

export function makeShareTwin(kept: Kept, { now, next, save, tell }: Clock, someone: (email: string) => Person, setAudience: (project: Shared, anyone: boolean, seq: number) => void) {
  const sharingOf = (project: string): Sharing => kept.sharing[project] ?? initial
  const live = (p: Shared) => p.phase !== "Deleted"
  const teamsOf = (who: Person) => kept.teams.filter((t) => t.phase === "Active" && (t.owners.includes(who.id) || t.members.includes(who.id))).map((t) => t.org)
  const planOf = (who: Person) => kept.accounts[who.id]?.plan ?? "Free"

  const granted = (who: Person, p: Shared, part: Part = "Design"): Access => accessTo(sharingOf(p.project), part, [who.id, ...teamsOf(who)], planOf(who))

  const roleOf = (who: Person, p: Shared): Role | undefined => {
    if (p.org === who.org) return "Owner"
    if (!live(p)) return undefined
    const access = granted(who, p)
    return access === "Edits" ? "Editor" : access === "Views" ? "Viewer" : undefined
  }

  const nameIn = (raw: string): string => {
    try {
      return decodeURIComponent(raw)
    } catch {
      return ""
    }
  }

  const visitorOf = async (headers: Headers): Promise<Visitor | undefined> => {
    const link = headers.get("x-review-link") ?? ""
    if (link === "") return undefined
    const project = kept.projects.find((p) => live(p) && sharingOf(p.project).design.link === link && linkAccess(sharingOf(p.project), "Design", link) !== "Closed")
    const guest = await reviewerId(link, headers.get("x-reviewer-key") ?? undefined)
    const name = nameIn(headers.get("x-reviewer-name") ?? "").trim()
    return project === undefined ? undefined : { link, guest, name: name.length <= 60 && !/\p{Cc}/u.test(name) ? name : "", project }
  }

  const sharedRows = (who: Person) =>
    kept.projects.flatMap((p) => {
      if (!live(p)) return []
      const sharing = sharingOf(p.project)
      const mine = [who.id, ...teamsOf(who)]
      const owner = kept.people.find((each) => each.org === p.org)
      const teams = teamsOf(who).filter((team) => parts.map((part) => shareOf(sharing, part)).some((share) => share.audience !== "OnlyMe" && [...share.editors, ...share.viewers].includes(team)))
      const row = (access: Can | "Owner", preview: boolean) => ({ org: p.org, project: p.project, name: p.name, changedAt: p.changedAt, state: p.phase, owner: owner?.name ?? "", access, preview, teams: teams.join(","), appSeq: kept.cards[p.project] ?? 0 })
      if (p.org === who.org) return teams.length === 0 ? [] : [row("Owner", true)]
      const can: Can | undefined = sharing.design.editors.some((g) => mine.includes(g)) ? "CanEdit" : granted(who, p) === "Closed" ? undefined : "CanView"
      return can === undefined ? [] : [row(can, accessTo(sharing, "AppPreview", mine, planOf(who)) !== "Closed")]
    })

  const granteeRows = (p: Shared) =>
    parts.flatMap((part) => {
      const share = shareOf(sharingOf(p.project), part)
      const row = (grantee: string, can: Can) => {
        const team = kept.teams.find((t) => t.org === grantee)
        if (team !== undefined) return { part, grantee, can, kind: "Team", name: team.name, members: team.owners.length + team.members.length }
        const person = kept.people.find((each) => each.id === grantee)
        const account = person !== undefined && kept.accounts[person.id] !== undefined
        return { part, grantee, can, kind: "Person", name: account ? person.name : "", address: person?.email ?? "", account, needsPlan: can === "CanEdit" && !(person !== undefined && isPaid(planOf(person))) }
      }
      return [...share.editors.map((g) => row(g, "CanEdit")), ...share.viewers.map((g) => row(g, "CanView"))]
    })

  const tellShared = () => {
    for (const each of kept.people) tell(`list:${each.id}:shared`, `event: list_invalidated\ndata: ${JSON.stringify({ kind: "shared", updatedAt: now() })}\n\n`)
  }

  const granteeOf = (input: Record<string, unknown>, who: Person): string | undefined => {
    const email = text(input.email).trim().toLowerCase()
    if (email !== "") return someone(email).id
    const team = text(input.grantee)
    return teamsOf(who).includes(team) ? team : undefined
  }

  const reviewTool = (tool: string, input: Record<string, unknown>, by: Sender, who: Person | undefined, p: Shared) => {
    const type = tools[tool]
    if (type === undefined) return tool === "review_readSharing" && by !== "Visitor" ? { value: sharingOf(p.project), seq: 0 } : undefined
    const part = partOf(input.part)
    const link = shareOf(sharingOf(p.project), part).link || `link_${ids.make("IdemKey").slice(-26)}`
    const grantee = type === "invite" || type === "inviteViewer" ? (who === undefined ? undefined : granteeOf(input, who)) : text(input.grantee)
    const event: Event | undefined =
      type === "choose" ? { type, part, audience: input.audience === "Anyone" ? "Anyone" : input.audience === "Invited" ? "Invited" : "OnlyMe", link }
      : type === "invite" ? (grantee === undefined ? undefined : { type, part, grantee, can: canOf(input.can), link })
      : type === "inviteViewer" ? (grantee === undefined ? undefined : { type, part, grantee, link })
      : type === "uninvite" || type === "uninviteViewer" ? { type, part, grantee: grantee ?? "" }
      : type === "putBack" ? { type, part }
      : { type, part, why: text(input.why).trim() }
    const allowed: ReadonlyArray<Sender> = admits[type]
    if (event === undefined || !allowed.includes(by) || !enabled(sharingOf(p.project), event, by)) return undefined
    const seq = next()
    const state = step(sharingOf(p.project), event, by)
    kept.sharing[p.project] = state
    if (emitReviewAudienceHosting.after.some((type) => type === event.type)) setAudience(p, previewOpensToAnyone(state), seq)
    if (event.type === "report") {
      kept.reports.push({ entry: ids.make("IdemKey"), org: p.org, project: p.project, part, why: event.why, who: who === undefined ? "visitor" : `person:${who.id}`, at: now() })
      save()
      tellShared()
    }
    return { value: state, seq }
  }

  const present = new Map<string, Array<Watch>>()
  const identity = (who: Person | Visitor) => "id" in who ? who.id : who.guest

  const arrive = (sub: string, who: Person | Visitor) => {
    const watching = present.get(sub) ?? []
    const channel = `${sub}/${next()}`
    const spot = watching.find((each) => identity(each.who) === identity(who))?.spot ?? next()
    const frame = (viewer: Person | Visitor) => {
      const here = new Map(watching.map((each) => [each.spot, each.who]))
      return frameEvent(next(), [...here].flatMap(([spot, person]): ReadonlyArray<unknown> =>
        "id" in person ? "id" in viewer ? [{ kind: "Person", person: person.id, name: person.name }]
        : [{ kind: "Someone", name: person.name.includes("@") ? "" : person.name }]
        : !person.guest || !person.name ? []
        : [{ kind: "Visitor", name: person.name, spot, self: person.guest === identity(viewer) }]))
    }
    const notify = () => {
      for (const each of watching) tell(each.channel, frame(each.who))
    }
    watching.push({ channel, spot, who })
    present.set(sub, watching)
    notify()
    return {
      channel, first: frame(who),
      leave: () => {
        const index = watching.findIndex((each) => each.channel === channel)
        if (index < 0) return
        watching.splice(index, 1)
        if (watching.length === 0) present.delete(sub)
        notify()
      },
    }
  }

  const lists = (url: URL, who: Person): Response | undefined => {
    if (url.pathname === "/api/v1/lists/shared") {
      const { limit, offset } = pageOf(url)
      const items = sharedRows(who).toSorted((a, b) => b.changedAt - a.changedAt).slice(offset, offset + limit)
      return json({ kind: "shared", person: who.id, items, limit, offset })
    }
    if (url.pathname === "/api/v1/lists/kept") return json({ kind: "kept", items: [] })
    if (url.pathname !== "/api/v1/lists/grantees") return undefined
    const p = kept.projects.find((each) => each.org === url.searchParams.get("org") && each.project === url.searchParams.get("project"))
    const role = p === undefined ? undefined : roleOf(who, p)
    if (p === undefined || role === undefined || role === "Viewer") return json({ error: "forbidden" }, 403)
    return json({ kind: "grantees", items: granteeRows(p) })
  }

  const visitorTool = (tool: string, input: Record<string, unknown>, visitor: Visitor, designed: Designed): Done | undefined => {
    const p = visitor.project
    if (text(input.org) !== p.org || text(input.project) !== p.project) return undefined
    if (tool === "review_report") return input.part === "Design" ? reviewTool(tool, input, "Visitor", undefined, p) : undefined
    if (tool === "projects_readProject") return { value: { phase: p.phase }, seq: 0 }
    if (tool !== "design_readDocument" && tool !== "design_readScreen" && tool !== "design_comment") return undefined
    return designed(tool, input)
  }

  const visitorReply = (name: string, body: unknown, visitor: Visitor, designed: Designed, changed: () => void) => {
    if (name === "design_comment" && (visitor.name === "" || !visitor.guest)) return json({ kind: "refused", why: { kind: "Rejected", event: name } }, 409)
    const done = visitorTool(name, isRecord(body) ? body : {}, visitor, designed)
    if (done === undefined) return json({ kind: "refused", why: { kind: "NotPermitted", needs: "permission" } }, 403)
    if (name !== "design_readDocument" && name !== "design_readScreen") changed()
    return json({ kind: "done", ...done })
  }

  return { granted, roleOf, visitorOf, visitorReply, reviewTool, lists, arrive, tellShared }
}
