// spec/identity/index.md, "Story: Work as a team"; spec/identity/index.md, "Story: Remove someone completely"; spec/identity/index.md, "Story: Close the organization"
// spec/billing/index.md, "Each paid builder includes generation and shared infrastructure credit"
import {
  Alert,
  Badge,
  Button,
  Card,
  CardFooter,
  Dialog,
  DialogClose,
  DialogContent,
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
import type { InstanceKey, OrgId } from "@vc/kit"
import { Schema, Stream } from "effect"
import { useReducer, useState } from "react"
import type { Watch } from "../../frames.vibe"
import { useLive } from "../../live.ts"
import { navigate } from "../../location.ts"
import { agoText, dollars } from "../../money.ts"
import { attempt } from "../../run.ts"
import { changeTeam, roster } from "../../session.vibe"
import { may, type Role } from "../../shell/may.ts"
import { useFrame, valueOf } from "../../shell/watches.ts"
import { to, type Where } from "../../shell/where.ts"
import { callTool } from "../../transport.vibe"
import { builder, builderApproval } from "../public/catalog.ts"
import { roleOf, type TeamChange, type TeamMember, type TeamRow } from "./team.vibe"

const AuditEntrySchema = Schema.Struct({
  id: Schema.String,
  what: Schema.String,
  by: Schema.String,
  channel: Schema.String,
  kind: Schema.String,
  minutesAgo: Schema.Number,
})

const TeamFrameSchema = Schema.Struct({
  closed: Schema.optional(Schema.Boolean),
  restoreDaysLeft: Schema.optional(Schema.Number),
  activity: Schema.Array(AuditEntrySchema),
})

type AuditEntry = Schema.Schema.Type<typeof AuditEntrySchema>
type TeamFrame = Schema.Schema.Type<typeof TeamFrameSchema>

const teamOf = (org: OrgId): Watch<TeamFrame> => ({
  schema: TeamFrameSchema,
  cell: { kind: "org", org },
  area: "identity",
  key: "team" as InstanceKey,
})

const allRoles = Object.values(roleOf)
const activityKinds = [
  ["all", "All activity"],
  ["members", "Members"],
  ["organization", "Organization"],
  ["approvals", "Approvals"],
  ["shipping", "Shipping"],
  ["money", "Money"],
  ["staff", "Staff"],
] as const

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
    <Card className="p-0">
      <Table aria-label="Organization members">
        <TableHeader>
          <TableRow>
            <TableHead>Member</TableHead>
            <TableHead>Status</TableHead>
            <TableHead>Role</TableHead>
            {canManage ? <TableHead className="text-right">Actions</TableHead> : null}
          </TableRow>
        </TableHeader>
        <TableBody>
          {members.map((member) => {
            const active = "user" in member
            const canEdit = canManage && (isOwner || member.role !== "owner") && (!active || member.userId !== viewerId)
            const role = roleOf[member.role]
            return (
              <TableRow key={member.id}>
                <TableCell>
                  <div className="flex flex-col">
                    {active && member.user.name ? <span className="font-medium">{member.user.name}</span> : null}
                    <span className="text-xs text-muted-foreground">{active ? member.user.email : member.email}</span>
                  </div>
                </TableCell>
                <TableCell>
                  <Badge variant={active ? "success" : "warning"} dot>
                    {active ? "Member" : <time dateTime={member.expiresAt} title={new Date(member.expiresAt).toLocaleString()}>Invited · {member.expiresDays}d</time>}
                  </Badge>
                </TableCell>
                <TableCell>
                  {canEdit && active ? (
                    <Select
                      aria-label={`Role for ${member.user.name || member.user.email}`}
                      value={role}
                      disabled={busy}
                      onValueChange={(next) => {
                        const chosen = assignableRoles.find((r) => r === next)
                        if (chosen && chosen !== role) onChangeRole(member, chosen)
                      }}
                      className="w-36"
                    >
                      {assignableRoles.map((r) => <SelectOption key={r} value={r}>{r}</SelectOption>)}
                    </Select>
                  ) : (
                    <span className="text-sm text-muted-foreground">{role}</span>
                  )}
                </TableCell>
                {canManage ? <TableCell className="text-right">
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

function ActivityPanel({
  entries,
  kind,
  onKindChange,
  onExport,
}: {
  readonly entries: ReadonlyArray<AuditEntry>
  readonly kind: string
  readonly onKindChange: (value: string) => void
  readonly onExport: () => void
}) {
  const filtered = entries.filter((entry) => kind === "all" || entry.kind === kind)
  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <Label htmlFor="activity-filter">Filter</Label>
          <Select id="activity-filter" value={kind} onValueChange={onKindChange} className="w-44">
            {activityKinds.map(([value, label]) => <SelectOption key={value} value={value}>{label}</SelectOption>)}
          </Select>
        </div>
        <Button variant="outline" size="sm" onClick={onExport}>Export activity</Button>
      </div>
      <Card className="p-0">
        {filtered.length === 0 ? (
          <EmptyState title="No activity recorded yet" />
        ) : (
          <Table aria-label="12-month activity log">
            <TableHeader>
              <TableRow>
                <TableHead>Event</TableHead>
                <TableHead>Actor</TableHead>
                <TableHead>Channel</TableHead>
                <TableHead className="text-right">When</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {filtered.map((entry) => (
                <TableRow key={entry.id}>
                  <TableCell>{entry.what}</TableCell>
                  <TableCell className="text-muted-foreground">{entry.by}</TableCell>
                  <TableCell><Badge variant="neutral">{entry.channel}</Badge></TableCell>
                  <TableCell className="text-right text-muted-foreground tabular-nums">{agoText(entry.minutesAgo)}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        )}
      </Card>
    </div>
  )
}

export function TeamScreen({ where }: { readonly where: Where }) {
  const role = where.orgFrame?.role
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
  const audit = useFrame(where.runtime, canAudit ? teamOf(where.org) : undefined, "missing")
  const live = valueOf(audit)
  const orgName = where.viewer.orgs.find((o) => o.id === where.org)?.name || where.orgFrame?.name || where.org
  const [closedOverride, setClosedOverride] = useState<boolean | undefined>(undefined)
  const [inviteOpen, setInviteOpen] = useState(false)
  const [inviteEmail, setInviteEmail] = useState("")
  const [inviteRole, setInviteRole] = useState<Role>("Developer")
  const [renameOpen, setRenameOpen] = useState(false)
  const [renameDraft, setRenameDraft] = useState(orgName)
  const [removeTarget, setRemoveTarget] = useState<TeamRow | undefined>(undefined)
  const [closeOpen, setCloseOpen] = useState(false)
  const [auditKind, setAuditKind] = useState("all")
  const [busy, setBusy] = useState(false)

  const [problem, setProblem] = useState<string>()
  const isClosed = closedOverride ?? live?.closed ?? false
  const activeTab = canAudit && where.route.params.section === "activity" ? "activity" : "members"
  const disabled = busy || team.kind !== "value" || isClosed
  const assignableRoles = isOwner ? allRoles : allRoles.filter((r) => r !== "Owner")

  const runTeam = async (tool: string, input: Record<string, unknown>, message: string, after?: () => void) => {
    setBusy(true)
    const outcome = await attempt(where.runtime, callTool(tool, { org: where.org, ...input }))
    setBusy(false)
    if (outcome.kind === "failed" || outcome.value.kind === "refused") {
      toast({ title: "Team action could not be completed", variant: "danger" })
      return
    }
    after?.()
    toast({ title: message, variant: "success" })
  }

  const change = async (action: TeamChange, message: string, after?: () => void) => {
    if (disabled || !canManage) return
    setBusy(true)
    setProblem(undefined)
    const outcome = await attempt(where.runtime, changeTeam(where.org, action))
    refresh()
    setBusy(false)
    setRemoveTarget(undefined)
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

  const removal = removeTarget && ("user" in removeTarget
    ? { action: { kind: "remove" as const, memberId: removeTarget.id }, label: "Remove", target: removeTarget.user.name || removeTarget.user.email }
    : { action: { kind: "cancel" as const, invitationId: removeTarget.id }, label: "Cancel invite", target: removeTarget.email })
  const feedback = problem ? <Alert variant="destructive">{problem}</Alert> : null

  return (
    <div className="mx-auto flex w-full max-w-4xl flex-col gap-6">
      <div className="flex flex-col gap-2">
        <h2 className="break-words text-lg font-semibold">{orgName}</h2>
        {may(role, "billing") ? <p className="max-w-prose text-sm text-muted-foreground">
          Owners, Admins and Developers are builders. Each paid builder costs {dollars(builder.cents)} per month and adds {dollars(builder.includedCents)} in shared infrastructure credit. Billing members are free.
        </p> : null}
        <p className="max-w-prose text-sm text-muted-foreground">{builderApproval}</p>
      </div>
      {!inviteOpen && !renameOpen ? feedback : null}
      {isClosed ? (
        <Alert variant="warn">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span>This organization is closed. Data is retained for {live?.restoreDaysLeft ?? 30} days.</span>
            {isOwner ? (
              <Button size="sm" disabled={busy} onClick={() => void runTeam("identity_restore", {}, `${orgName} restored`, () => setClosedOverride(false))}>
                Restore
              </Button>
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
            {isOwner ? (
              <Button variant="ghost" size="sm" disabled={disabled} onClick={() => { setProblem(undefined); setRenameDraft(orgName); setRenameOpen(true) }}>
                Rename organization
              </Button>
            ) : null}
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
              onChangeRole={(member, next) => void change({ kind: "role", memberId: member.id, role: next }, `${member.user.email} is now ${next}`)}
              onRequestRemove={setRemoveTarget}
            />
          )}
          {isOwner && !isClosed ? (
            <div>
              <Button variant="destructive" disabled={disabled} onClick={() => setCloseOpen(true)}>Close organization</Button>
            </div>
          ) : null}
        </TabsContent>

        {canAudit ? (
          <TabsContent value="activity">
            {live ? <ActivityPanel
              entries={live.activity}
              kind={auditKind}
              onKindChange={setAuditKind}
              onExport={() => void runTeam("identity_exportRecord", { kind: auditKind }, "Activity export ready")}
            /> : audit.kind === "waiting" ? <Spinner aria-label="Loading activity" /> : <Alert variant="destructive">Could not load activity.</Alert>}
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
              {inviteRole === "Billing" ? "Billing members can manage payments and approve builder charges. They can’t generate apps." : `Sending an invitation is free. ${builderApproval}`}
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

      <Dialog open={removal !== undefined} onOpenChange={(open) => { if (!open && !busy) setRemoveTarget(undefined) }}>
        <DialogContent>
          <DialogTitle>{removal?.action.kind === "cancel" ? "Cancel invite for" : "Remove"} {removal?.target}</DialogTitle>
          <p className="text-sm text-muted-foreground">
            {removal?.action.kind === "cancel" ? "The invitation link will stop working immediately." : "They will lose access to this organization."}
          </p>
          <CardFooter>
            <DialogClose asChild><Button disabled={busy} variant="ghost">Keep</Button></DialogClose>
            <Button
              variant="destructive"
              disabled={disabled}
              loading={busy}
              onClick={() => {
                if (removal) void change(removal.action, `${removal.action.kind === "cancel" ? "Cancelled invite for" : "Removed"} ${removal.target}`)
              }}
            >
              {removal?.label}
            </Button>
          </CardFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={closeOpen} onOpenChange={setCloseOpen}>
        <DialogContent>
          <DialogTitle>Close {orgName}</DialogTitle>
          <p className="text-sm text-muted-foreground">Builds and production stop immediately. Data, domains, and secrets are kept for 30 days so you can restore.</p>
          <CardFooter>
            <DialogClose asChild><Button variant="ghost">Keep open</Button></DialogClose>
            <Button
              variant="destructive"
              disabled={busy}
              onClick={() => void runTeam("identity_closeOrganization", {}, "Organization closed. Restore within 30 days.", () => {
                setClosedOverride(true)
                setCloseOpen(false)
                navigate("/account/closed")
              })}
            >
              Close organization
            </Button>
          </CardFooter>
        </DialogContent>
      </Dialog>
    </div>
  )
}
