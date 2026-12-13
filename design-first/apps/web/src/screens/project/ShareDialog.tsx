// spec/web/index.md, "Story: Share a project and open what is shared"; spec/web/index.md, "The Share dialog lets the owner choose who may open each part, invite to view either part or to edit the design, and remove anyone; someone who can edit invites and removes only viewers; someone who can view shares nothing"; spec/web/index.md, "A part shows its link to copy only while anyone with the link may open it, and the app preview's link is its address once the app has one"; spec/review/index.md, "Story: Share the design"
import { Button, CopyButton, Dialog, DialogContent, DialogTitle, Input, Label, Select, SelectOption, Skeleton, useToast } from "@repo/ui"
import type { OrgId } from "@vc/kit"
import type { Effect } from "effect"
import { type FormEvent, useState } from "react"
import type { Audience, Can, Part, Share } from "../../../gen/review.effect.vibe"
import { linkShown, previewLinkShown, type ShareOffer, shareOffers, teamsOf } from "../../../gen/web.effect.vibe"
import { spacesOf } from "../../account.vibe"
import { appViewOf } from "../../building.vibe"
import { Link } from "../../Link.tsx"
import type { ProjectCard } from "../../lists.vibe"
import { useLive } from "../../live.ts"
import { to } from "../../routes.ts"
import { attempt } from "../../run.ts"
import type { AppRuntime, AppServices } from "../../runtime.vibe"
import type { Viewer } from "../../session.vibe"
import { chooseWho, type Grantee, granteesOf, invite, type Invitee, sharingOf, uninvite } from "../../sharing.vibe"
import { LoadFailed } from "../../shell/Notices.tsx"
import type { Refused } from "../../transport.vibe"

const parts: ReadonlyArray<readonly [Part, string]> = [["Design", "Design"], ["AppPreview", "App preview"]]

const audiences: ReadonlyArray<readonly [Audience, string]> = [["OnlyMe", "Only me"], ["Invited", "People I invite"], ["Anyone", "Anyone with the link"]]

interface Team {
  readonly org: OrgId
  readonly name: string
}

interface PartProps {
  readonly runtime: AppRuntime
  readonly card: ProjectCard
  readonly owner: string
  readonly part: Part
  readonly label: string
  readonly share: Share
  readonly grantees: ReadonlyArray<Grantee>
  readonly teams: ReadonlyArray<Team>
  readonly app: string
}

const whoSaid = (g: Grantee) => (g.team ? g.name : g.name !== "" ? g.name : g.address)

const standing = (g: Grantee) => {
  const can = g.can === "CanEdit" ? "Can edit" : "Can view"
  if (g.needsPlan) return `${can}, views and comments until they choose a plan`
  return !g.team && !g.account ? `${can}, invited` : can
}

function PartShare({ runtime, card, owner, part, label, share, grantees, teams, app }: PartProps) {
  const { toast } = useToast()
  const [email, setEmail] = useState("")
  const [can, setCan] = useState<Can>("CanView")
  const [busy, setBusy] = useState(false)
  const offers: ReadonlyArray<ShareOffer> = shareOffers(card.access, part)
  const { org, project } = card
  const act = async (program: Effect.Effect<void, Refused, AppServices>, done: string) => {
    setBusy(true)
    const outcome = await attempt(runtime, program)
    setBusy(false)
    if (outcome.kind === "failed") {
      toast({ id: "share", title: outcome.error?.reason ?? "Nothing changed. Try again.", variant: "danger" })
      return false
    }
    toast({ id: "share", title: done })
    return true
  }
  const inviting = (who: Invitee, said: string, as: Can) => act(invite(org, project, part, who, as, card.access), `${said} can ${as === "CanEdit" ? "edit" : "view"} the ${label.toLowerCase()}`)
  const submit = async (event: FormEvent) => {
    event.preventDefault()
    const address = email.trim()
    if (address === "") return
    if (await inviting({ email: address }, address, can)) setEmail("")
  }
  const invitedTeams = new Set(grantees.filter((g) => g.team).map((g) => g.grantee))
  const addable = teams.filter((t) => !invitedTeams.has(t.org))
  const sharedLink = part === "Design"
    ? linkShown(share) ? `${window.location.origin}${to.shared(org, project, share.link)}` : undefined
    : previewLinkShown(share, app) ? `https://${app}` : undefined
  const id = `share-${part}`
  return (
    <section aria-labelledby={`${id}-title`} className="flex flex-col gap-3">
      <h3 id={`${id}-title`} className="text-sm font-semibold">{label}</h3>
      <div className="flex flex-col gap-1.5">
        <Label htmlFor={`${id}-who`}>Who can open it</Label>
        <Select id={`${id}-who`} value={share.audience} disabled={busy || !offers.includes("ChooseWho")} onValueChange={(next) => {
          const chosen = audiences.find(([value]) => value === next)
          if (chosen !== undefined) void act(chooseWho(org, project, part, chosen[0]), `${label}: ${chosen[1].toLowerCase()}`)
        }}>
          {audiences.map(([value, said]) => <SelectOption key={value} value={value}>{said}</SelectOption>)}
        </Select>
      </div>
      {sharedLink !== undefined ? (
        <div className="flex items-center gap-2 rounded-md border border-border bg-muted px-2 py-1">
          <span className="min-w-0 flex-1 truncate text-sm">{sharedLink}</span>
          <CopyButton value={sharedLink} label={`Copy the ${label.toLowerCase()} link`} copiedLabel="Link copied" showLabel size="sm" />
        </div>
      ) : part === "AppPreview" && linkShown(share) ? (
        <p className="text-sm text-muted-foreground">There is no app yet. Its address shows here once <Link to={to.tab(project, "app")}>the app</Link> is made.</p>
      ) : null}
      <ul aria-label={`Who can open the ${label.toLowerCase()}`} className="flex flex-col divide-y divide-border rounded-md border border-border">
        <li className="flex items-center justify-between gap-2 px-3 py-2 text-sm"><span className="truncate">{owner}</span><span className="text-muted-foreground">Owner</span></li>
        {grantees.map((g) => (
          <li key={g.grantee} className="flex items-center gap-2 px-3 py-2 text-sm">
            <span className="flex min-w-0 flex-1 flex-col">
              <span className="truncate">{whoSaid(g)}</span>
              <span className="text-xs text-muted-foreground">{standing(g)}</span>
            </span>
            {offers.includes(g.can === "CanEdit" ? "RemoveEditor" : "RemoveViewer") ? (
              <Button size="sm" variant="ghost" disabled={busy} aria-label={`Remove ${whoSaid(g)}`} onClick={() => void act(uninvite(org, project, part, g.grantee, card.access), `${whoSaid(g)} was removed`)}>Remove</Button>
            ) : null}
          </li>
        ))}
      </ul>
      {offers.includes("InviteToView") ? (
        <form className="flex flex-wrap items-end gap-2" onSubmit={(event) => void submit(event)}>
          <div className="flex min-w-48 flex-1 flex-col gap-1.5">
            <Label htmlFor={`${id}-email`}>{`Invite to the ${label.toLowerCase()}`}</Label>
            <Input id={`${id}-email`} type="email" placeholder="name@example.com" value={email} onChange={(event) => setEmail(event.target.value)} />
          </div>
          {offers.includes("InviteToEdit") ? (
            <div className="flex w-32 flex-col gap-1.5">
              <Label htmlFor={`${id}-can`} className="sr-only">What they can do</Label>
              <Select id={`${id}-can`} value={can} onValueChange={(next) => setCan(next === "CanEdit" ? "CanEdit" : "CanView")}>
                <SelectOption value="CanView">Can view</SelectOption>
                <SelectOption value="CanEdit">Can edit</SelectOption>
              </Select>
            </div>
          ) : null}
          <Button type="submit" disabled={busy}>Invite</Button>
        </form>
      ) : null}
      {offers.includes("InviteToView") && addable.length > 0 ? (
        <div className="flex flex-wrap gap-2">
          {addable.map((t) => <Button key={t.org} size="sm" variant="outline" disabled={busy} onClick={() => void inviting({ grantee: t.org }, t.name, "CanView")}>{`Add ${t.name}`}</Button>)}
        </div>
      ) : null}
    </section>
  )
}

export function ShareDialog({ runtime, viewer, card, owner, first, onClose }: { readonly runtime: AppRuntime; readonly viewer: Viewer; readonly card: ProjectCard; readonly owner: string; readonly first: Part; readonly onClose: () => void }) {
  const sharing = useLive(runtime, `sharing/${card.project}`, () => sharingOf(card.org, card.project))
  const grantees = useLive(runtime, `grantees/${card.project}`, () => granteesOf(card.org, card.project))
  const app = useLive(runtime, `app/${card.org}/${card.project}`, () => appViewOf(card.org, card.project))
  const spaces = useLive(runtime, `spaces/${viewer.id}`, () => spacesOf(viewer.id))
  const teams = spaces.kind === "value" ? teamsOf([...spaces.value]).flatMap((t) => (t.org === "" ? [] : [{ org: t.org as OrgId, name: t.name }])) : []
  return (
    <Dialog open onOpenChange={(next) => (next ? undefined : onClose())}>
      <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-xl">
        <DialogTitle>{`Share ${card.name}`}</DialogTitle>
        {sharing.kind === "failed" ? <LoadFailed why={sharing.error} retry={sharing.retry} subject="Who can open it" /> : null}
        {grantees.kind === "failed" ? <LoadFailed why={grantees.error} retry={grantees.retry} subject="Who is invited" /> : null}
        {sharing.kind !== "value" ? <Skeleton className="h-40 rounded-md" /> : (
          <div className="flex flex-col gap-6">
            {parts.toSorted(([a], [b]) => Number(b === first) - Number(a === first)).map(([part, label]) => (
              <PartShare
                key={part}
                runtime={runtime}
                card={card}
                owner={owner}
                part={part}
                label={label}
                share={part === "Design" ? sharing.value.design : sharing.value.preview}
                grantees={grantees.kind === "value" ? grantees.value.filter((g) => g.part === part) : []}
                teams={teams}
                app={app.kind === "value" ? app.value.name.addresses?.preview ?? "" : ""}
              />
            ))}
          </div>
        )}
      </DialogContent>
    </Dialog>
  )
}
