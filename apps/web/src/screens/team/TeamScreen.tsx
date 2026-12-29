// spec/identity/index.md, "Story: Work as a team"; spec/identity/index.md, "Story: Remove someone completely"; spec/identity/index.md, "Story: Close the organization"; spec/identity/index.md, "Story: Suspend an organization"; spec/identity/index.md, "Story: Answer a support question"
// spec/billing/index.md, "Each paid builder includes generation and shared infrastructure credit"
// spec/identity/index.md, "Every membership change, rename and staff action is recorded once, and only an Owner or an Admin reads the record"; spec/identity/index.md, "Only an Owner or an Admin exports the activity record, and exporting changes nothing else"; spec/delivery/index.md, "Story: A message between cells is applied once"
import {
  Alert,
  Badge,
  Button,
  Card,
  CardFooter,
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogTitle,
  EmptyState,
  Input,
  Label,
  Select,
  SelectOption,
  Spinner,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
  useToast,
} from "@repo/ui"
import { ActivityChannel, chatActivities, nativeChannels, NativeTrack, type OrgId, releaseActivities, suspensionActivity } from "@vc/kit"
import { Option, Schema, Stream } from "effect"
import { useReducer, useState } from "react"
import { watched, type Watch } from "../../frames.vibe"
import { useLive } from "../../live.ts"
import { navigate } from "../../location.ts"
import { href } from "../../routes.ts"
import { attempt } from "../../run.ts"
import { changeTeam, roster } from "../../session.vibe"
import { may, type Role } from "../../shell/may.ts"
import { orgStatus, refreshFrame, useFrame, valueOf } from "../../shell/watches.ts"
import { activeWorkspace, to, workspaceName, type Where } from "../../shell/where.ts"
import { launchTool } from "../../transport.vibe"
import { RemoveWithPasskey } from "../approve/RemoveWithPasskey.tsx"
import { builderApproval } from "../public/catalog.ts"
import { roleOf, type TeamChange, type TeamMember, type TeamRow } from "./team.vibe"

const AuditEntrySchema = Schema.Struct({
  event_id: Schema.NonEmptyString,
  event_kind: Schema.NonEmptyString,
  actor: Schema.NonEmptyString,
  project_id: Schema.String,
  summary: Schema.String,
  data: Schema.optionalKey(Schema.Unknown),
  occurred_at: Schema.Int.check(Schema.isBetween({ minimum: 0, maximum: 8_640_000_000_000_000 })),
}).check(Schema.makeFilter((entry) => {
  switch (entry.event_kind) {
    // spec/identity/index.md, "Deleting an account is recorded in each organization it left"
    case "accountDeleted": return entry.project_id === "" && entry.summary === "Deleted their account" && hasChannel(entry.data) && entry.data.via === "web"
    case "identity_openSupportView": return entry.project_id === "" && entry.actor === "Slop support"
    case "identity_suspend":
    case "identity_reinstate": {
      const expected = suspensionActivity[entry.event_kind]
      return entry.project_id === "" && entry.actor === expected.actor && entry.summary === expected.summary
    }
    default: return entry.project_id !== ""
  }
}))

const hasChannel = Schema.is(Schema.Struct({ via: ActivityChannel }))
const auditEntry = ({ data, ...entry }: typeof AuditEntrySchema.Type) => ({
  ...entry, channel: hasChannel(data) ? data.via : undefined,
})
type AuditEntry = ReturnType<typeof auditEntry>
const channelNames = {
  web: "Browser", push: "Push notification", email: "Email", telegram: "Telegram", agent: "Agent",
  cli: "CLI", guest: "Guest", staff: "Staff", system: "System", store: "Store",
} satisfies Record<ActivityChannel, string>
const activityLabels = new Map([
  ...chatActivities,
  ["projects_create", "Created a project"],
  ["identity_openSupportView", "Opened support view"],
  ["accountDeleted", "Deleted their account"],
  ["identity_suspend", "Suspended the organization"],
  ["identity_reinstate", "Reinstated the organization"],
  ["approvals_approve", "Approved a request"],
])
const Activity = Schema.Union([Schema.Struct({ activity: Schema.Array(AuditEntrySchema) }), Schema.Struct({ unavailable: Schema.Literal(true) })])
const activityOf = (org: OrgId, exportFor?: Where["viewer"]["id"]): Watch<typeof Activity.Type> => ({ schema: Activity, list: { kind: "activity", org, ...(exportFor ? { exportFor } : {}) } })
const exported = Schema.is(Schema.Struct({ recordExports: Schema.Int.check(Schema.isGreaterThan(0)) }))
const isStore = Schema.is(NativeTrack)
const allRoles = Object.values(roleOf)

function MembersTable({
  members,
  viewerId,
  busy,
  canManage,
  isOwner,
  assignableRoles,
  onChangeRole,
  onRequestRemove,
}: {
  readonly members: ReadonlyArray<TeamRow>
  readonly viewerId: Where["viewer"]["id"]
  readonly busy: boolean
  readonly canManage: boolean
  readonly isOwner: boolean
  readonly assignableRoles: ReadonlyArray<Role>
  readonly onChangeRole: (member: TeamMember, role: Role) => void
  readonly onRequestRemove: (member: TeamRow) => void
}) {
  return (
    <Card className="@container min-w-0 p-0">
      <Table aria-label="Organization members" className="@max-3xl:block">
        <TableHeader className="@max-3xl:sr-only">
          <TableRow>
            <TableHead>Member</TableHead>
            <TableHead>Status</TableHead>
            <TableHead>Role</TableHead>
            {canManage ? <TableHead className="text-right">Actions</TableHead> : null}
          </TableRow>
        </TableHeader>
        <TableBody className="@max-3xl:block">
          {members.map((member) => {
            const active = "user" in member
            const canEdit = canManage && (isOwner || member.role !== "owner") && (!active || member.userId !== viewerId)
            const role = roleOf[member.role]
            const selector = canEdit && active ? {
              "aria-label": `Role for ${member.user.name || member.user.email}`,
              value: role, disabled: busy, className: "@3xl:min-w-36",
              onValueChange: (next: string) => {
                const chosen = assignableRoles.find((r) => r === next)
                if (chosen && chosen !== role) onChangeRole(member, chosen)
              },
            } : undefined
            const options = selector && assignableRoles.map((r) => <SelectOption key={r} value={r}>{r}</SelectOption>)
            return (
              <TableRow key={member.id} className="@max-3xl:grid @max-3xl:grid-cols-[minmax(0,1fr)_auto] @max-3xl:items-center @max-3xl:gap-2 @max-3xl:p-4 @max-3xl:[&>td]:p-0">
                <TableCell className="wrap-anywhere">
                  <div className="flex flex-col">
                    {active && member.user.name ? <span className="font-medium">{member.user.name}</span> : null}
                    <span className="text-xs text-muted-foreground">{active ? member.user.email : member.email}</span>
                  </div>
                </TableCell>
                <TableCell className="@max-3xl:text-right">
                  <Badge variant={active ? "success" : "warning"} dot>
                    {active ? "Member" : <time dateTime={member.expiresAt} title={new Date(member.expiresAt).toLocaleString()}>Invited · {member.expiresDays}d</time>}
                  </Badge>
                </TableCell>
                <TableCell>
                  {!selector ? <span className="text-sm text-muted-foreground">{role}</span>
                    : isOwner ? <Select {...selector} data-story='spec/identity/index.md, "Story: Work as a team"' data-quint="changeRole">{options}</Select>
                    : <Select {...selector} data-story='spec/identity/index.md, "Story: Work as a team"' data-quint="adminChangeRole">{options}</Select>}
                </TableCell>
                {canManage ? <TableCell className="text-right @max-3xl:ml-auto">
                  {canEdit ? (
                    <Button variant="ghost" size="sm" disabled={busy} onClick={() => onRequestRemove(member)}>
                      {active ? "Remove" : "Cancel invite"}
                    </Button>
                  ) : null}
                </TableCell> : null}
              </TableRow>
            )
          })}
        </TableBody>
      </Table>
    </Card>
  )
}

function ActivityControls({ where, kinds, kind, setKind }: {
  readonly where: Where
  readonly kinds: ReadonlyArray<string>
  readonly kind: string
  readonly setKind: (kind: string) => void
}) {
  const [download, setDownload] = useState<"busy" | "failed" | "empty" | { readonly url: string; readonly count: number }>()
  const prepareExport = async (button: HTMLButtonElement) => {
    setDownload("busy")
    const result = await attempt(where.runtime, launchTool(where.viewer.id, "identity_exportRecord", { org: where.org }))
    if (!button.isConnected) return
    if (result.kind !== "ok" || result.value.kind !== "done" || !exported(result.value.value)) {
      setDownload("failed")
      return
    }
    const resultRows = await attempt(where.runtime, Stream.runHead(watched(activityOf(where.org, where.viewer.id))))
    if (!button.isConnected) return
    const record = resultRows.kind === "ok" ? Option.getOrUndefined(resultRows.value) : undefined
    if (!record || !("activity" in record)) {
      setDownload("failed")
      return
    }
    const entries = record.activity.filter((item) => kind === "all" || item.event_kind === kind).map(auditEntry)
    if (entries.length === 0) {
      setDownload("empty")
      return
    }
    const rows = entries.map(({ event_id, event_kind, actor, channel, project_id, summary, occurred_at }) => ({
      event_id, event_kind, actor, channel, project_id, summary, occurred_at: new Date(occurred_at).toISOString(),
    }))
    setDownload({ count: rows.length, url: `data:application/json;charset=utf-8,${encodeURIComponent(JSON.stringify(rows, null, 2))}` })
  }
  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex w-full max-w-sm items-center gap-2 [&>span]:min-w-0">
          <Label htmlFor="activity-filter">Filter</Label>
          <Select disabled={download === "busy"} id="activity-filter" value={kind} onValueChange={setKind}>
            <SelectOption value="all">All events</SelectOption>
            {kinds.map((value) => <SelectOption key={value} value={value}>{activityLabels.get(value) ?? releaseActivities.get(value)?.label ?? value}</SelectOption>)}
          </Select>
        </div>
        {typeof download === "object" ? (
          <Button asChild variant="outline" size="sm"><a download={`${where.org}-activity.json`} href={download.url}>Download activity</a></Button>
        ) : (
          <Button variant="outline" size="sm" disabled={download === "busy"} onClick={(event) => void prepareExport(event.currentTarget)}>{download === "busy" ? "Preparing export…" : "Export activity"}</Button>
        )}
      </div>
      {typeof download === "object" ? <p role="status">{download.count} {download.count === 1 ? "event" : "events"} ready to download.</p> : null}
      {download === "empty" ? <p role="status">No matching events in the past 12 months.</p> : null}
      {download === "failed" ? <Alert variant="destructive">Could not prepare this export. Try again.</Alert> : null}
    </>
  )
}

type ActivityContext = { readonly where: Where; readonly members?: ReadonlyArray<TeamRow> }

function ActivityPanel({ entries, where, members }: ActivityContext & { readonly entries: ReadonlyArray<AuditEntry> }) {
  const [kind, setKind] = useState("all")
  const projects = new Map<string, string>()
  for (const [name, group] of Map.groupBy(where.projects ?? [], (project) => project.name)) {
    const distinct = group.length > 1 && new Set(group.map(({ id }) => id.slice(-6))).size === group.length
    for (const { id } of group) projects.set(id, group.length === 1 ? name : `${name} · ${distinct ? id.slice(-6) : id}`)
  }
  const names = new Map<string, string>()
  for (const member of members ?? []) {
    if ("user" in member && member.user.name) names.set(member.userId, member.user.name)
  }
  function actorName({ actor, event_kind }: AuditEntry) {
    if (event_kind === "accountDeleted") return "Former member"
    const by = releaseActivities.get(event_kind)?.by
    if (by === "store" && isStore(actor)) return nativeChannels[actor]
    return by === "member" || chatActivities.has(event_kind) || event_kind === "projects_create" ? names.get(actor) ?? actor : actor
  }
  const kinds = new Set([...entries.map((item) => item.event_kind), ...activityLabels.keys(), ...releaseActivities.keys()])
  if (kind !== "all") kinds.add(kind)
  const filtered = entries.filter((entry) => kind === "all" || entry.event_kind === kind)
  const selection = JSON.stringify([kind, ...entries.map((entry) => entry.event_id)])
  return (
    <div className="flex flex-col gap-4">
      <p className="text-sm text-muted-foreground">
        Showing the 50 most recent events. Export includes all matching events from the past 12 months.
      </p>
      <ActivityControls key={selection} where={where} kinds={[...kinds]} kind={kind} setKind={setKind} />
      <Card className="@container min-w-0 p-0">
        {filtered.length === 0 ? (
          <EmptyState title="No matches in recent activity" />
        ) : (
          <Table aria-label="Recent activity" className="@max-3xl:block">
            <TableHeader className="@max-3xl:sr-only">
              <TableRow>
                <TableHead>Event</TableHead>
                <TableHead>Actor and channel</TableHead>
                <TableHead className="text-right">When</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody className="@max-3xl:block">
              {filtered.map((entry) => (
                <TableRow key={entry.event_id} className="@max-3xl:flex @max-3xl:flex-wrap @max-3xl:items-center @max-3xl:gap-2 @max-3xl:p-4 @max-3xl:[&>td]:p-0">
                  <TableCell className="wrap-anywhere @max-3xl:basis-full">
                    {entry.project_id ? <div title={entry.project_id} className="font-medium">{projects.get(entry.project_id) ?? entry.project_id}</div> : null}
                    {entry.summary}
                  </TableCell>
                  <TableCell className="wrap-anywhere @max-3xl:text-xs">
                    <span title={entry.actor}>{actorName(entry)}</span>
                    <span className="text-muted-foreground"> · {entry.channel ? channelNames[entry.channel] : "Channel unavailable"}</span>
                  </TableCell>
                  <TableCell className="text-right text-muted-foreground tabular-nums @max-3xl:text-xs">
                    <time dateTime={new Date(entry.occurred_at).toISOString()}>{new Date(entry.occurred_at).toLocaleString()}</time>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        )}
      </Card>
    </div>
  )
}

function ActivityView({ where, members }: ActivityContext) {
  const audit = useFrame(where.runtime, activityOf(where.org), "missing")
  if (audit.kind === "waiting" || (audit.kind === "value" && audit.refreshing)) return <Spinner aria-label="Loading activity" />
  if (audit.kind === "value" && "activity" in audit.value) return <ActivityPanel key={`${where.viewer.id}/${where.org}`} entries={audit.value.activity.map(auditEntry)} where={where} members={members} />
  return <Alert variant="destructive">
    Recent activity is unavailable.
    <Button size="sm" variant="outline" onClick={() => refreshFrame(where.runtime, activityOf(where.org))}>Try again</Button>
  </Alert>
}

export function TeamScreen({ where }: { readonly where: Where }) {
  const role = where.orgFrame?.role
  if (where.orgFrame?.suspended) return may(role, "audit") ? <ActivityView where={where} /> : null
  if (!role || !may(role, "team")) return <EmptyState title="Team management is available to Owners, Admins, and Developers." />
  return <Team key={`${where.org}/${where.viewer.id}/${role}`} where={where} role={role} />
}

function Team({ where, role }: { readonly where: Where; readonly role: Role }) {
  const { toast } = useToast()
  const canManage = may(role, "manage")
  const canAudit = may(role, "audit")
  const isOwner = may(role, "owner")
  const [revision, refresh] = useReducer((prior: boolean) => !prior, false)
  const team = useLive(where.runtime, `roster/${where.org}/${where.viewer.id}/${role}/${revision}`, () => Stream.fromEffect(roster(where.org, role, canManage)))
  const activeTab = canAudit && where.route.params.section === "activity" ? "activity" : "members"
  const status = useFrame(where.runtime, canManage ? orgStatus(where.org) : undefined, "missing")
  const org = valueOf(status)
  const orgName = activeWorkspace(where).name.trim()
  const [inviteOpen, setInviteOpen] = useState(false)
  const [inviteEmail, setInviteEmail] = useState("")
  const [inviteRole, setInviteRole] = useState<Role>("Developer")
  const [renameOpen, setRenameOpen] = useState(false)
  const [renameDraft, setRenameDraft] = useState(orgName)
  const [pending, setPending] = useState<{
    readonly action: Extract<TeamChange, { kind: "remove" | "cancel" | "role" }>
    readonly label: string
    readonly detail: string
    readonly message: string
  }>()
  const [busy, setBusy] = useState(false)

  const [problem, setProblem] = useState<string>()
  const disabled = busy || team.kind !== "value" || org?.phase !== "Active" || org.suspended
  const assignableRoles = isOwner ? allRoles : allRoles.filter((r) => r !== "Owner")

  const change = async (action: TeamChange, message: string, after?: () => void) => {
    if (disabled || !canManage) return
    setBusy(true)
    setProblem(undefined)
    const outcome = await attempt(where.runtime, changeTeam(where.org, action))
    refresh()
    setBusy(false)
    setPending(undefined)
    if (outcome.kind === "failed") {
      setProblem(outcome.error?.reason ?? "Could not confirm this change. Check the refreshed team before retrying.")
      return
    }
    after?.()
    toast({ title: message, variant: "success" })
  }

  const sendInvite = () => {
    const email = inviteEmail.trim()
    if (!email) return
    void change({ kind: "invite", email, role: inviteRole }, `Invited ${email} as ${inviteRole}`, () => {
      setInviteEmail("")
      setInviteRole("Developer")
      setInviteOpen(false)
    })
  }

  const stopBuilding = "Their running work stops and their cloud logins and API keys here are deleted. Saved work stays."
  const changeRole = (member: TeamMember, next: Role) => {
    const action = { kind: "role" as const, memberId: member.id, role: next }
    const message = `${member.user.email} is now ${next}`
    if (next !== "Billing") return void change(action, message)
    setPending({
      action, message, label: "Make Billing",
      detail: `${member.user.email} will manage payments and lose build access. ${stopBuilding}`,
    })
  }
  const requestRemove = (member: TeamRow) => setPending("user" in member ? {
    action: { kind: "remove", memberId: member.id },
    label: "Remove", message: `Removed ${member.user.email}`,
    detail: `${member.user.email} will lose access immediately.${member.role === "billing" ? "" : ` ${stopBuilding}`}`,
  } : {
    action: { kind: "cancel", invitationId: member.id },
    label: "Cancel invite", message: `Cancelled invite for ${member.email}`,
    detail: `The invitation link for ${member.email} will stop working immediately.`,
  })
  const confirm = () => {
    if (!pending) return null
    const props = { variant: "destructive" as const, disabled, loading: busy, onClick: () => void change(pending.action, pending.message) }
    switch (pending.action.kind) {
      case "role": return isOwner
        ? <Button {...props} data-story='spec/identity/index.md, "Story: Work as a team"' data-quint="changeRole">{pending.label}</Button>
        : <Button {...props} data-story='spec/identity/index.md, "Story: Work as a team"' data-quint="adminChangeRole">{pending.label}</Button>
      case "cancel": return isOwner
        ? <Button {...props} data-story='spec/identity/index.md, "Story: Work as a team"' data-quint="cancelInvite">{pending.label}</Button>
        : <Button {...props} data-story='spec/identity/index.md, "Story: Work as a team"' data-quint="adminCancelInvite">{pending.label}</Button>
      case "remove": return isOwner
        ? <Button {...props} data-story='spec/identity/index.md, "Story: Remove someone completely"' data-quint="remove">{pending.label}</Button>
        : <Button {...props} data-story='spec/identity/index.md, "Story: Remove someone completely"' data-quint="adminRemove">{pending.label}</Button>
    }
  }
  const feedback = problem ? <Alert variant="destructive">{problem}</Alert> : null

  return (
    <div className="mx-auto flex w-full max-w-4xl flex-col gap-6">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="wrap-anywhere text-lg font-semibold">{workspaceName(where)}</h2>
        {isOwner ? (
          <Button variant="ghost" size="sm" disabled={disabled} onClick={() => { setProblem(undefined); setRenameDraft(orgName); setRenameOpen(true) }}>
            Rename organization
          </Button>
        ) : null}
      </div>
      {!inviteOpen && !renameOpen ? feedback : null}
      {status.kind === "failed" ? <Alert variant="warn">
        Could not verify the organization’s status. Changes are unavailable.
        <Button size="sm" variant="outline" onClick={() => refreshFrame(where.runtime, orgStatus(where.org))}>Try again</Button>
      </Alert> : null}
      {org?.phase === "Deleted" ? (
        <Alert variant="warn">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span>Closed · {Math.max(0, 30 - org.daysDeleted)} days left</span>
            {isOwner && !org.suspended ? (
              <Button size="sm" onClick={() => navigate(href("/account/closed", {}, { org: where.org }))}>Review restoration</Button>
            ) : null}
          </div>
        </Alert>
      ) : null}

      <Tabs
        value={activeTab}
        variant="segmented"
        onValueChange={(next) => navigate(`${to.orgPlace(where.org, "team")}${next === "activity" ? "/activity" : ""}`)}
      >
        <div className="flex flex-wrap items-center justify-between gap-3">
          <TabsList aria-label="Team sections">
            <TabsTrigger value="members">Members</TabsTrigger>
            {canAudit ? <TabsTrigger value="activity">Activity</TabsTrigger> : null}
          </TabsList>
          <div className="flex flex-wrap items-center gap-2">
            {activeTab === "members" && team.kind === "value" ? <Button variant="ghost" size="sm" disabled={busy} onClick={refresh}>Refresh</Button> : null}
            {canManage ? <Button size="sm" disabled={disabled} onClick={() => { setProblem(undefined); setInviteOpen(true) }}>Invite member</Button> : null}
          </div>
        </div>

        <TabsContent value="members" className="flex flex-col gap-6">
          {team.kind === "waiting" ? <Spinner aria-label="Loading team" /> : team.kind === "failed" ? (
            <Alert variant="destructive">
              {team.error?.reason ?? "Could not load your team."}
              <Button size="sm" variant="outline" onClick={refresh}>Try again</Button>
            </Alert>
          ) : (
            <MembersTable
              members={team.value}
              viewerId={where.viewer.id}
              busy={disabled}
              canManage={canManage}
              isOwner={isOwner}
              assignableRoles={assignableRoles}
              onChangeRole={changeRole}
              onRequestRemove={requestRemove}
            />
          )}
          {isOwner && org?.phase === "Active" ? (
            <RemoveWithPasskey where={where} name={orgName} active={!disabled} target={{ kind: "org" }} />
          ) : null}
        </TabsContent>

        {canAudit ? (
          <TabsContent value="activity">
            {activeTab === "activity" ? <ActivityView where={where} members={team.kind === "value" ? team.value : undefined} /> : null}
          </TabsContent>
        ) : null}
      </Tabs>

      <Dialog open={inviteOpen} onOpenChange={(open) => { if (!busy) setInviteOpen(open) }}>
        <DialogContent>
          <DialogTitle>Invite member</DialogTitle>
          <form className="flex flex-col gap-4" onSubmit={(e) => { e.preventDefault(); sendInvite() }}>
            {feedback}
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="invite-email">Email</Label>
              <Input id="invite-email" type="email" required disabled={busy} placeholder="teammate@example.com" value={inviteEmail} onChange={(e) => setInviteEmail(e.target.value)} />
            </div>
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="invite-role">Role</Label>
              <Select id="invite-role" value={inviteRole} disabled={busy} onValueChange={(v) => {
                const next = assignableRoles.find((item) => item === v)
                if (next) setInviteRole(next)
              }}>
                {assignableRoles.map((r) => <SelectOption key={r} value={r}>{r}</SelectOption>)}
              </Select>
            </div>
            <p className="text-sm text-muted-foreground">
              {inviteRole === "Billing" ? "Billing members can manage payments and approve subscription charges. They can’t generate apps." : `Sending an invitation is free. ${builderApproval}`}
            </p>
            <CardFooter>
              <DialogClose asChild><Button type="button" disabled={busy} variant="ghost">Cancel</Button></DialogClose>
              <Button type="submit" disabled={disabled || !inviteEmail.trim()} loading={busy}>Send invite</Button>
            </CardFooter>
          </form>
        </DialogContent>
      </Dialog>

      <Dialog open={renameOpen} onOpenChange={(open) => { if (!busy) setRenameOpen(open) }}>
        <DialogContent>
          <DialogTitle>Rename organization</DialogTitle>
          <form
            className="flex flex-col gap-4"
            onSubmit={(e) => {
              e.preventDefault()
              const trimmed = renameDraft.trim()
              if (trimmed) {
                void change({ kind: "rename", name: trimmed }, `Renamed organization to ${trimmed}`, () => setRenameOpen(false))
              }
            }}
          >
            {feedback}
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="org-name-input">Organization name</Label>
              <Input id="org-name-input" required disabled={busy} value={renameDraft} onChange={(e) => setRenameDraft(e.target.value)} />
            </div>
            <CardFooter>
              <DialogClose asChild><Button type="button" disabled={busy} variant="ghost">Cancel</Button></DialogClose>
              <Button type="submit" disabled={disabled || !renameDraft.trim() || renameDraft.trim() === orgName} loading={busy}>Save name</Button>
            </CardFooter>
          </form>
        </DialogContent>
      </Dialog>

      <Dialog open={!!pending} onOpenChange={(open) => { if (!open && !busy) setPending(undefined) }}>
        <DialogContent>
          <DialogTitle>{pending?.label} · {workspaceName(where)}</DialogTitle>
          <DialogDescription className="wrap-anywhere text-foreground">{pending?.detail}</DialogDescription>
          <CardFooter>
            <DialogClose asChild><Button disabled={busy} variant="ghost">Keep</Button></DialogClose>
            {confirm()}
          </CardFooter>
        </DialogContent>
      </Dialog>
    </div>
  )
}
