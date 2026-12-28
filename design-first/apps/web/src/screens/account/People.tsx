// spec/web/index.md, "Story: Work with my teams"; spec/web/index.md, "A deleted team leaves People and the account menu, and its invitation says it was deleted"; spec/identity/index.md, "Story: Work as a team"; spec/identity/index.md, "Story: Leave or remove someone from a team"; spec/identity/index.md, "Story: Delete a team"
import { Button, DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger, EmptyState, Input, Label, Skeleton, useToast } from "@repo/ui"
import type { PersonId } from "@vc/kit"
import type { Effect } from "effect"
import { type FormEvent, useState } from "react"
import { type Membership, memberActions, openTeams, recoveryTeams, teamActions } from "../../../gen/web.effect.vibe"
import {
  addToTeam,
  cancelInvite,
  deleteTeam,
  joinTeam,
  leaveTeam,
  makeOwner,
  makeTeam,
  type Member,
  membersOf,
  pausedFor,
  removeFromTeam,
  renameTeam,
  restoreTeam,
  spacesOf,
  teamDays,
} from "../../account.vibe"
import { Icon } from "../../Icon.tsx"
import { useLive } from "../../live.ts"
import { attempt } from "../../run.ts"
import type { AppRuntime, AppServices } from "../../runtime.vibe"
import type { Viewer } from "../../session.vibe"
import type { Refused } from "../../transport.vibe"
import { LoadFailed } from "../../shell/Notices.tsx"
import { FormDialog } from "../projects/ProjectDialogs.tsx"
import { type ListedTeam, listedTeams, spaceChoices } from "./words.ts"

type Change = Effect.Effect<unknown, Refused, AppServices>

interface Confirm {
  readonly title: string
  readonly text: string
  readonly submit: string
  readonly done: string
  readonly change: Change
  readonly teamName?: string
}

type Open = { readonly kind: "none" } | { readonly kind: "name"; readonly team: ListedTeam | undefined } | { readonly kind: "confirm"; readonly confirm: Confirm }

const looksLikeEmail = (text: string) => /^\S+@\S+\.\S+$/.test(text)

const folk = (n: number) => (n === 1 ? "1 person" : `${n} people`)

function useChange(runtime: AppRuntime) {
  const { toast } = useToast()
  return async (change: Change, done: string) => {
    const outcome = await attempt(runtime, change)
    toast(outcome.kind === "failed" ? { title: outcome.error?.reason ?? "That did not change. Try again.", variant: "danger" } : { title: done, variant: "success" })
    return outcome.kind === "ok"
  }
}

function NameTeam({ runtime, viewer, team, onClose }: { readonly runtime: AppRuntime; readonly viewer: Viewer; readonly team: ListedTeam | undefined; readonly onClose: () => void }) {
  const change = useChange(runtime)
  const [name, setName] = useState(team?.name ?? "")
  const [busy, setBusy] = useState(false)
  const [problem, setProblem] = useState<string | undefined>(undefined)
  const submit = async () => {
    const named = name.trim()
    if (named === "") return setProblem("Give the team a name.")
    setBusy(true)
    const made = await change(team === undefined ? makeTeam(named) : renameTeam(team.org, viewer.id, named), team === undefined ? `Made ${named}. Add people by email` : `Renamed to ${named}`)
    setBusy(false)
    if (made) onClose()
  }
  return (
    <FormDialog title={team === undefined ? "New team" : `Rename ${team.label}`} open busy={busy} problem={problem} submit={team === undefined ? "Make team" : "Save"} onClose={onClose} onSubmit={() => void submit()}>
      <div className="flex flex-col gap-1.5">
        <Label htmlFor="team-name">Team name</Label>
        <Input id="team-name" placeholder="Studio friends" value={name} onChange={(event) => setName(event.target.value)} />
      </div>
    </FormDialog>
  )
}

function ConfirmDialog({ runtime, confirm, onClose }: { readonly runtime: AppRuntime; readonly confirm: Confirm; readonly onClose: () => void }) {
  const change = useChange(runtime)
  const [busy, setBusy] = useState(false)
  const [typed, setTyped] = useState("")
  const [problem, setProblem] = useState<string>()
  const submit = async () => {
    if (confirm.teamName !== undefined && typed !== confirm.teamName) return setProblem("Type the team name exactly as shown.")
    setBusy(true)
    const done = await change(confirm.change, confirm.done)
    setBusy(false)
    if (done) onClose()
  }
  return (
    <FormDialog title={confirm.title} open busy={busy} problem={problem} submit={confirm.submit} destructive onClose={onClose} onSubmit={() => void submit()}>
      <p className="text-sm">{confirm.text}</p>
      {confirm.teamName !== undefined ? (
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="delete-team-name">Type {confirm.teamName} to confirm</Label>
          <Input id="delete-team-name" autoComplete="off" value={typed} readOnly={busy} onChange={(event) => { setTyped(event.target.value); setProblem(undefined) }} />
        </div>
      ) : null}
    </FormDialog>
  )
}

function AddPerson({ runtime, team }: { readonly runtime: AppRuntime; readonly team: ListedTeam }) {
  const change = useChange(runtime)
  const [email, setEmail] = useState("")
  const [problem, setProblem] = useState<string | undefined>(undefined)
  const submit = async (event: FormEvent) => {
    event.preventDefault()
    const typed = email.trim().toLowerCase()
    if (!looksLikeEmail(typed)) return setProblem("That doesn't look like an email address.")
    setProblem(undefined)
    if (await change(addToTeam(team.org, typed), `Invited ${typed} to ${team.label}`)) setEmail("")
  }
  return (
    <form noValidate className="flex flex-col gap-1" onSubmit={(event) => void submit(event)}>
      <div className="flex gap-2">
        <Input type="email" autoComplete="email" placeholder="name@example.com" aria-label={`Add someone to ${team.label} by email`} aria-invalid={problem !== undefined || undefined} value={email} onChange={(event) => setEmail(event.target.value)} className="min-w-0 flex-1" />
        <Button type="submit" variant="secondary" aria-label={`Add to ${team.label}`}>Add</Button>
      </div>
      {problem ? <span role="alert" className="text-sm text-destructive">{problem}</span> : null}
    </form>
  )
}

function MemberRow({ team, member, me, owners, onOpen }: { readonly team: ListedTeam; readonly member: Member; readonly me: PersonId; readonly owners: number; readonly onOpen: (open: Open) => void }) {
  const you = member.key === me
  const actions = you ? [] : memberActions(team.watched, member.watched, owners)
  const shown = member.watched === "Invited" ? member.email : member.name
  const inTeam = team.name === team.label ? "" : ` in ${team.label}`
  return (
    <li className="flex items-center gap-3 py-2">
      <span className="flex min-w-0 grow flex-col">
        <span className="truncate">{shown}{you ? " (you)" : ""}</span>
        {member.watched === "Invited" ? null : <span className="truncate text-sm text-muted-foreground">{member.email}</span>}
      </span>
      {member.watched === "Owner" || member.watched === "Invited" ? <span className="text-sm whitespace-nowrap text-muted-foreground">{member.watched}</span> : null}
      {actions.includes("CancelInvite") ? (
        <Button size="sm" variant="ghost" aria-label={`Cancel the invite to ${member.email}${inTeam}`} onClick={() => onOpen({ kind: "confirm", confirm: { title: `Cancel the invite to ${member.email}${inTeam}?`, text: `${member.email} can no longer join ${team.label} with it.`, submit: "Cancel invite", done: `Cancelled the invite to ${member.email}`, change: cancelInvite(team.org, member.key) } })}>
          <Icon name="close" />
        </Button>
      ) : actions.length > 0 ? (
        <DropdownMenu>
          <DropdownMenuTrigger aria-label={`${member.name}, in ${team.label}`} className="rounded-md p-1 text-muted-foreground hover:bg-muted hover:text-foreground"><Icon name="more" /></DropdownMenuTrigger>
          <DropdownMenuContent align="end">
            {actions.includes("MakeOwner") ? (
              <DropdownMenuItem onSelect={() => onOpen({ kind: "confirm", confirm: { title: `Make ${member.name} an owner${inTeam}?`, text: `${member.name} can then rename ${team.label}, add and remove people, and delete it. You stay an owner.`, submit: "Make owner", done: `${member.name} is an owner of ${team.label}`, change: makeOwner(team.org, member.key) } })}>Make owner</DropdownMenuItem>
            ) : null}
            {actions.includes("RemoveMember") ? (
              <DropdownMenuItem variant="destructive" onSelect={() => onOpen({ kind: "confirm", confirm: { title: `Remove ${member.name} from ${team.label}?`, text: `${member.name} loses what is shared with ${team.label}. You can add them again.`, submit: "Remove", done: `Removed ${member.name} from ${team.label}`, change: removeFromTeam(team.org, member.key) } })}>Remove from team</DropdownMenuItem>
            ) : null}
          </DropdownMenuContent>
        </DropdownMenu>
      ) : null}
    </li>
  )
}

function InvitedCard({ runtime, viewer, team }: { readonly runtime: AppRuntime; readonly viewer: Viewer; readonly team: ListedTeam }) {
  const change = useChange(runtime)
  return (
    <section aria-label={team.label} className="flex items-center gap-3 rounded-xl border border-border bg-card p-4">
      <div className="flex min-w-0 grow flex-col">
        <h2 className="break-all text-lg font-semibold tracking-tight">{team.label}</h2>
        <span className="text-sm text-muted-foreground">You are invited to this team. Joining is free.</span>
      </div>
      <Button size="sm" aria-label={`Join ${team.label}`} onClick={() => void change(joinTeam(team.org, viewer.id), `You joined ${team.label}`)}>{team.name === team.label ? `Join ${team.name}` : "Join"}</Button>
    </section>
  )
}

function TeamCard({ runtime, viewer, team, onOpen }: { readonly runtime: AppRuntime; readonly viewer: Viewer; readonly team: ListedTeam; readonly onOpen: (open: Open) => void }) {
  const live = useLive(runtime, `members/${team.org}`, () => membersOf(team.org))
  const members = live.kind === "value" ? live.value : []
  const owners = members.filter((member) => member.watched === "Owner").length
  const actions = live.kind === "value" ? teamActions({ role: team.watched, owners, members: members.filter((member) => member.watched === "Member").length }) : []
  const people = members.filter((member) => member.watched !== "Invited").length
  return (
    <section aria-label={team.label} className="flex flex-col gap-3 rounded-xl border border-border bg-card p-4">
      <div className="flex items-start gap-2">
        <div className="flex min-w-0 grow flex-col">
          <h2 className="break-all text-lg font-semibold tracking-tight">{team.label}</h2>
          {live.kind === "value" ? <span className="text-sm text-muted-foreground">{folk(people)}</span> : null}
        </div>
        {actions.includes("LeaveTeam") ? (
          <Button size="sm" variant="outline" aria-label={`Leave ${team.label}`} onClick={() => onOpen({ kind: "confirm", confirm: { title: `Leave ${team.label}?`, text: `You lose what is shared with you through ${team.label}. An owner can add you again.`, submit: "Leave team", done: `You left ${team.label}`, change: leaveTeam(team.org, viewer.id) } })}>Leave</Button>
        ) : null}
        {actions.includes("RenameTeam") || actions.includes("DeleteTeam") ? (
          <DropdownMenu>
            <DropdownMenuTrigger aria-label={`${team.label}, team menu`} className="rounded-md p-1 text-muted-foreground hover:bg-muted hover:text-foreground"><Icon name="more" /></DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              {actions.includes("RenameTeam") ? <DropdownMenuItem onSelect={() => onOpen({ kind: "name", team })}>Rename</DropdownMenuItem> : null}
              {actions.includes("DeleteTeam") ? (
                <DropdownMenuItem data-story='spec/identity/index.md, "Story: Delete a team"' data-quint="closeOrganization" variant="destructive" onSelect={() => onOpen({ kind: "confirm", confirm: { title: `Delete ${team.label}?`, text: "Team access ends now. Your projects stay as they are. Owners can restore the team for 30 days. Pending invitations end permanently.", teamName: team.name, submit: "Delete team", done: `Deleted ${team.label}`, change: deleteTeam(team.org, viewer.id) } })}>Delete team</DropdownMenuItem>
              ) : null}
            </DropdownMenuContent>
          </DropdownMenu>
        ) : null}
      </div>
      {live.kind === "failed" ? <LoadFailed why={live.error} retry={live.retry} subject={`The people of ${team.label}`} /> : null}
      <ul aria-label={`People in ${team.label}`} className="flex flex-col divide-y divide-border">
        {members.map((member) => <MemberRow key={member.key} team={team} member={member} me={viewer.id} owners={owners} onOpen={onOpen} />)}
      </ul>
      {actions.includes("AddPerson") ? <AddPerson runtime={runtime} team={team} /> : null}
    </section>
  )
}

function DeletedTeams({ runtime, viewer, teams }: { readonly runtime: AppRuntime; readonly viewer: Viewer; readonly teams: ReadonlyArray<Membership> }) {
  const [selected, setSelected] = useState("")
  const [busy, setBusy] = useState(false)
  const change = useChange(runtime)
  const choices = spaceChoices(teams, (space) => space.name)
  const chosen = choices.find(({ space }) => space.org === selected) ?? choices[0]
  const org = chosen?.space.org ?? ""
  const live = useLive(runtime, `restore/${viewer.id}/${org}`, () => teamDays(viewer.id, org))
  const paused = useLive(runtime, `paused/${viewer.id}`, () => pausedFor(viewer.id))
  if (!chosen) return null
  const { label } = chosen
  const restore = async () => {
    setBusy(true)
    await change(restoreTeam(org, viewer.id), `Restored ${label}`)
    setBusy(false)
  }
  return (
    <section className="flex flex-col gap-2" data-story='spec/identity/index.md, "Story: Delete a team"' data-quint="restore">
      <h2 className="text-lg font-semibold">Deleted teams</h2>
      <div className="flex items-center gap-3 rounded-xl border border-border bg-card p-4">
        <div className="flex min-w-0 grow flex-col items-start gap-1">
          {teams.length === 1 ? <span className="max-w-full truncate font-medium">{label}</span> : (
            <DropdownMenu>
              <DropdownMenuTrigger className="flex max-w-full items-center gap-2 font-medium" disabled={busy}>
                <span className="text-left break-all whitespace-normal">{label}</span><Icon name="down" />
              </DropdownMenuTrigger>
              <DropdownMenuContent align="start" className="max-h-64 overflow-auto">
                {choices.map(({ space, label: name }) => (
                  <DropdownMenuItem key={space.org} onSelect={() => setSelected(space.org)}>
                    <span className="max-w-64 break-all whitespace-normal">{name}</span>
                  </DropdownMenuItem>
                ))}
              </DropdownMenuContent>
            </DropdownMenu>
          )}
          {live.kind === "failed" ? <LoadFailed why={live.error} retry={live.retry} subject="Team recovery" />
            : live.kind === "waiting" ? <Skeleton className="h-4 w-32" />
            : <span className="text-sm text-muted-foreground">{live.value > 0 ? `Deleted · ${live.value} ${live.value === 1 ? "day" : "days"} left` : "This team is no longer available to restore."}</span>}
        </div>
        {live.kind === "value" && live.value > 0 && paused.kind === "value" && paused.value === "" ? (
          <Button size="sm" variant="outline" aria-label={`Restore ${label}`} disabled={busy} loading={busy} onClick={() => void restore()}>Restore</Button>
        ) : null}
      </div>
    </section>
  )
}

export function Invitations({ runtime, viewer }: { readonly runtime: AppRuntime; readonly viewer: Viewer }) {
  const live = useLive(runtime, `spaces/${viewer.id}`, () => spacesOf(viewer.id))
  const invited = live.kind === "value" ? listedTeams(openTeams([...live.value])).filter((team) => team.watched === "Invited") : []
  return invited.map((team) => <InvitedCard key={team.org} runtime={runtime} viewer={viewer} team={team} />)
}

export function People({ runtime, viewer }: { readonly runtime: AppRuntime; readonly viewer: Viewer }) {
  const live = useLive(runtime, `spaces/${viewer.id}`, () => spacesOf(viewer.id))
  const [open, setOpen] = useState<Open>({ kind: "none" })
  const close = () => setOpen({ kind: "none" })
  const teams = live.kind === "value" ? listedTeams(openTeams([...live.value])) : undefined
  const deleted = live.kind === "value" ? recoveryTeams([...live.value]) : []
  const add = <Button onClick={() => setOpen({ kind: "name", team: undefined })}><Icon name="plus" />New team</Button>
  return (
    <div className="mx-auto flex w-full max-w-2xl flex-col gap-6">
      <div className="flex flex-col gap-2">
        <div className="flex items-center gap-3">
          <h1 className="grow text-2xl font-semibold tracking-tight">People</h1>
          {teams !== undefined && (teams.length > 0 || deleted.length > 0) ? add : null}
        </div>
        <p className="text-muted-foreground">A team is a group of people you share a project with all at once. Adding people is always free.</p>
      </div>
      {live.kind === "failed" ? <LoadFailed why={live.error} retry={live.retry} subject="Your teams" />
        : teams === undefined ? <Skeleton className="h-40 rounded-xl" />
        : teams.length === 0 && deleted.length === 0 ? <EmptyState title="No teams yet">{add}</EmptyState>
        : teams.map((team) => team.watched === "Invited"
          ? <InvitedCard key={team.org} runtime={runtime} viewer={viewer} team={team} />
          : <TeamCard key={team.org} runtime={runtime} viewer={viewer} team={team} onOpen={setOpen} />)}
      {deleted.length > 0 ? <DeletedTeams runtime={runtime} viewer={viewer} teams={deleted} /> : null}
      {open.kind === "name" ? <NameTeam runtime={runtime} viewer={viewer} team={open.team} onClose={close} /> : null}
      {open.kind === "confirm" ? <ConfirmDialog runtime={runtime} confirm={open.confirm} onClose={close} /> : null}
    </div>
  )
}
