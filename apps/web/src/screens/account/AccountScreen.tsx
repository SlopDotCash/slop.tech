// spec/identity/index.md, "Story: Sign in and stay signed in"; spec/identity/index.md, "Story: Delete my account"; spec/handoff/index.md, "Story: Connect the agent I already use"; spec/approvals/index.md, "Story: Answer from anywhere"; spec/approvals/index.md, "Story: Step up for anything risky"
// spec/identity/index.md, "Only an Owner or an Admin removes a member, only an Owner removes an Owner, and anyone but the last owner may leave"
import {
  Alert,
  Badge,
  Button,
  Card,
  CardFooter,
  CardTitle,
  Dialog,
  DialogClose,
  DialogContent,
  DialogTitle,
  Disclosure,
  Input,
  Label,
  Select,
  SelectOption,
  Spinner,
  Switch,
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
  useToast,
} from "@repo/ui"
import type { InstanceKey, OrgId, PersonId } from "@vc/kit"
import { Result, Schema, Stream } from "effect"
import { useReducer, useState, useSyncExternalStore } from "react"
import { firstOpenWorkspace, type Watch, workspaceMemberships } from "../../frames.vibe"
import { Link } from "../../Link.tsx"
import { refreshLive, useLive } from "../../live.ts"
import { navigate, readWorkspace, trackVisit } from "../../location.ts"
import { href } from "../../routes.ts"
import { attempt } from "../../run.ts"
import { accountAccess, changeAccess, deleteAccount, leaveOrganization, type OrgLink, refreshViewer, registerPasskey, reviewDeletion, signOut, soleOwnerMessage } from "../../session.vibe"
import type { Self } from "../../shell/Account.tsx"
import { BellDrawer } from "../../shell/Drawers.tsx"
import { may } from "../../shell/may.ts"
import { orgOf, refreshFrame, useFrame, valueOf, waitingOf } from "../../shell/watches.ts"
import { deviceTheme, observeTheme, setDeviceTheme } from "../../shell/browser.ts"
import { to, useSignOut, workspaceLabel } from "../../shell/where.ts"
import { launchTool } from "../../transport.vibe"
import { AuthorizedAgents } from "../agents/AgentsScreen.tsx"
import type { AccessChange, AccountAccess, DeviceChange } from "./access.vibe"

const Cents = Schema.Int.check(Schema.isGreaterThanOrEqualTo(0))
const Policy = Schema.Struct({
  limit: Cents,
  needing: Schema.Array(Schema.Literals(["ProductionDeploy", "StoreSubmission", "DesktopRelease", "Deletion", "DatabaseRestore", "EditSecrets", "CapRaise", "Routine"])),
})
const savedPolicy = Schema.is(Schema.Struct({ kind: Schema.Literal("done"), seq: Schema.Int.check(Schema.isGreaterThan(0)), after: Policy }))
type PrefsFrame = typeof Policy.Type

const prefsOf = (org: OrgId, person: PersonId): Watch<PrefsFrame> => ({
  schema: Policy,
  cell: { kind: "org", org },
  area: "approvals",
  key: person as unknown as InstanceKey,
})

const sections = [["sign-in", "Sign-in"], ["notifications", "Notifications"], ["approvals", "Approvals"], ["appearance", "Appearance"]] as const

type Key = AccountAccess["passkeys"][number]

const keyName = (key: Key) => key.name?.trim() || `Passkey · ${key.id.slice(-6)}`

function deviceName(agent: string | null | undefined) {
  if (!agent) return "Unknown device"
  if (!agent.startsWith("Mozilla/")) return agent
  const platform = agent.match(/iPhone|iPad|Android|Windows|Macintosh|Linux/)?.[0]
  const browser = agent.match(/Edg\//) ? "Edge" : agent.match(/Firefox|Chrome|Safari/)?.[0]
  return [platform, browser].filter(Boolean).join(" · ") || agent
}

function DeviceStatus({ change, access, refresh }: { readonly change: DeviceChange; readonly access: Pick<AccountAccess, "current" | "sessions">; readonly refresh: () => void }) {
  if (access.current !== change.current) return <Alert variant="warn">Your sign-in changed. Review the devices below.</Alert>
  const remaining = change.kind === "others" ? access.sessions.length > 1 : access.sessions.some((device) => device.id === change.id)
  if (remaining) return (
    <Alert variant="warn">
      {change.kind === "others" ? "Another device is still signed in." : "That device is still signed in."}
      <Button size="sm" variant="outline" onClick={refresh}>Check again</Button>
    </Alert>
  )
  return <p role="status" className="text-sm">{change.kind === "others" ? "Only this device is signed in." : "That sign-in is no longer listed."}</p>
}

function SignInSection({ self }: { readonly self: Self }) {
  const { toast } = useToast()
  const { busy: leaving, leave } = useSignOut(self)
  const person = self.viewer.id
  const [revision, refresh] = useReducer((prior: boolean) => !prior, false)
  const key = `account/${person}/${revision}`
  const access = useLive(self.runtime, key, () => accountAccess(person))
  const reads = access.kind === "value" && access.value && Result.isSuccess(access.value) ? access.value.success : undefined
  const passkeyList = `${key}/${reads?.current}/passkeys`
  const deviceList = `${key}/${reads?.current}/devices`
  const keys = useLive(self.runtime, passkeyList, () => reads?.passkeys ?? Stream.empty)
  const devices = useLive(self.runtime, deviceList, () => reads?.sessions ?? Stream.empty)
  const [selection, setSelection] = useState<Pick<AccountAccess, "current" | "freshUntil"> & Pick<Key, "id">>()
  const [checking, setChecking] = useState<DeviceChange>()
  const [changing, setChanging] = useState(false)
  const busy = changing || leaving
  const change = async (action: AccessChange | { readonly kind: "register" }) => {
    if (busy) return
    setChecking(undefined)
    setChanging(true)
    const operation = action.kind === "register" ? registerPasskey(person) : changeAccess(person, action)
    const result = await attempt(self.runtime, operation)
    setChanging(false)
    setSelection(undefined)
    refresh()
    if (action.kind === "revoke" || action.kind === "others") {
      setChecking(action)
      return
    }
    if (result.kind === "failed") {
      toast({ title: result.error?.reason ?? "Could not confirm that change.", variant: "danger" })
      return
    }
    toast({ title: action.kind === "register" ? "Passkey added" : action.kind === "remove" ? "Passkey removed" : "Passkey verified", variant: "success" })
  }

  const retry = (reason: string, section?: string) => (
    <Alert variant="destructive">
      {checking && section !== passkeyList ? "Could not verify device sign-out." : reason}
      <Button size="sm" variant="outline" onClick={section ? () => refreshLive(self.runtime, section) : refresh}>Try again</Button>
    </Alert>
  )
  if (access.kind === "failed") return retry("Could not load your sign-in details.")
  if (access.kind === "waiting" || access.value === undefined) return <Spinner aria-label="Loading sign-in details" />
  if (access.value === null) return <Alert>Reconnect to check your signed-in devices.</Alert>
  if (Result.isFailure(access.value)) return retry(access.value.failure.reason)
  if (keys.kind === "failed" && keys.error?.accountChanged) return retry(keys.error.reason)
  if (devices.kind === "failed" && devices.error?.accountChanged) return retry(devices.error.reason)
  const { current, freshUntil } = access.value.success
  const passkeys = keys.kind === "value" ? keys.value : undefined
  const sessions = devices.kind === "value" ? devices.value : undefined
  const verify = passkeys && passkeys.length > 0 && !freshUntil
  const removing = passkeys && !verify && passkeys.length > 1 && selection?.current === current && selection.freshUntil === freshUntil ? passkeys.find((p) => p.id === selection.id) : undefined
  return (
    <div className="flex flex-col gap-6">
      {keys.kind === "failed" ? retry("Could not load your passkeys.", passkeyList)
        : !passkeys ? <Spinner aria-label="Loading passkeys" /> : <section aria-label="Passkeys" className="flex flex-col gap-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <CardTitle>Passkeys</CardTitle>
          {verify ? (
            <Button size="sm" variant="outline" disabled={busy} onClick={() => void change({ kind: "verify" })}>Verify with a passkey</Button>
          ) : (
            <Button data-story='spec/identity/index.md, "Story: Sign in and stay signed in"' data-quint="addPasskey" size="sm" variant="outline" disabled={busy} onClick={() => void change({ kind: "register" })}>Add a passkey</Button>
          )}
        </div>
        {verify ? <Alert variant="info">Adding or removing a passkey needs one you already have, presented in the last 5 minutes.</Alert> : null}
        <Card className="gap-0 p-0">
          {passkeys.length === 0 ? <p className="p-4 text-sm text-muted-foreground">No passkeys yet.</p> : passkeys.map((p) => (
            <div key={p.id} className="flex items-center justify-between gap-3 border-t border-border px-4 py-2.5 text-sm first:border-t-0">
              <span className="min-w-0 break-words">{keyName(p)}</span>
              <span className="text-xs text-muted-foreground">Added {new Date(p.createdAt).toLocaleDateString()}</span>
              {passkeys.length > 1 ? <Button data-story='spec/identity/index.md, "Story: Sign in and stay signed in"' data-quint="removePasskey" size="sm" variant="ghost" aria-label={`Remove passkey ${keyName(p)}`} disabled={busy || verify} onClick={() => setSelection({ id: p.id, current, freshUntil })}>Remove</Button> : null}
            </div>
          ))}
        </Card>
        <Dialog open={!!removing} onOpenChange={(open) => { if (!open && !busy) setSelection(undefined) }}>
          <DialogContent>
            <DialogTitle>Remove {removing && keyName(removing)}?</DialogTitle>
            <p className="text-sm text-muted-foreground">It can no longer sign in or approve.</p>
            <CardFooter>
              <DialogClose asChild><Button variant="ghost" disabled={busy}>Cancel</Button></DialogClose>
              <Button data-story='spec/identity/index.md, "Story: Sign in and stay signed in"' data-quint="removePasskey" variant="destructive" disabled={busy || !removing} loading={busy} onClick={() => removing && void change({ kind: "remove", id: removing.id, current })}>Remove passkey</Button>
            </CardFooter>
          </DialogContent>
        </Dialog>
      </section>}
      {devices.kind === "failed" ? retry("Could not load your signed-in devices.", deviceList)
        : !sessions ? <Spinner aria-label="Loading signed-in devices" /> : <section aria-label="Signed-in devices" className="flex flex-col gap-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <CardTitle>Signed-in devices</CardTitle>
          {sessions.length > 1 ? <Button data-story='spec/identity/index.md, "Story: Sign in and stay signed in"' data-quint="signOutOthers" size="sm" variant="outline" disabled={busy} onClick={() => void change({ kind: "others", current })}>Sign out other devices</Button> : null}
        </div>
        <p className="text-sm text-muted-foreground">Signing out leaves running work, authorized agents and vendor logins unchanged.</p>
        {checking ? <DeviceStatus change={checking} access={{ current, sessions }} refresh={refresh} /> : null}
        <Card className="gap-0 p-0">
          {sessions.map((s) => (
            <div key={s.id} className="flex items-center justify-between gap-3 border-t border-border px-4 py-2.5 text-sm first:border-t-0">
              <span className="min-w-0 truncate" title={s.userAgent ?? undefined}>{deviceName(s.userAgent)}</span>
              {s.id === current ? <Badge variant="success" dot>This device</Badge> : <span className="text-xs text-muted-foreground">{new Date(s.updatedAt).toLocaleString()}</span>}
              <Button data-story='spec/identity/index.md, "Story: Sign in and stay signed in"' data-quint="signOut" size="sm" variant="ghost" disabled={busy} aria-label={s.id === current ? "Sign out this device" : `Sign out ${deviceName(s.userAgent)}`} onClick={() => s.id === current ? void leave() : void change({ kind: "revoke", id: s.id, current })}>Sign out</Button>
            </div>
          ))}
        </Card>
      </section>}
    </div>
  )
}

function WorkspaceSettings({ self, org, approvals }: { readonly self: Self; readonly org: OrgId; readonly approvals: boolean }) {
  const [open, setOpen] = useState(false)
  const membership = useFrame(self.runtime, orgOf(org, self.viewer.id), "missing")
  const orgFrame = valueOf(membership)
  const canReview = orgFrame?.phase === "Active" && !orgFrame.suspended && (may(orgFrame.role, "build") || may(orgFrame.role, "caps"))
  const waiting = useFrame(self.runtime, open && canReview && !approvals ? waitingOf(org, self.viewer.id) : undefined)
  if (membership.kind === "waiting") return <Spinner aria-label="Checking workspace access" />
  if (membership.kind === "failed") return (
    <Alert variant="destructive">
      Couldn’t check workspace access.
      <Button size="sm" variant="outline" onClick={() => refreshFrame(self.runtime, orgOf(org, self.viewer.id))}>Try again</Button>
    </Alert>
  )
  if (!canReview) return <Alert variant="info">{approvals ? "Approval settings are unavailable for this organization." : "The inbox is unavailable for this organization."}</Alert>
  if (approvals) return (
    <Card className="gap-3 p-4">
      <p className="text-sm">Production deploys, database restores and store submissions always need approval.</p>
      {may(orgFrame.role, "caps") ? <Link className="self-start text-sm underline" to={to.orgPlace(org, "billing")}>Manage spending caps in Billing</Link> : null}
      <Disclosure summary="Personal preferences · saved only">
        <ApprovalPreferences self={self} org={org} />
      </Disclosure>
    </Card>
  )
  return (
    <Card className="gap-3 p-4">
      <CardTitle>Questions and approvals</CardTitle>
      <p className="text-sm">Review requests in your Studio inbox. You can’t reply to approval requests by email, Telegram or push notification.</p>
      <Button className="self-start" onClick={() => setOpen(true)}>Open inbox</Button>
      <BellDrawer where={{ ...self, org, orgFrame, projects: undefined, project: undefined }} waiting={waiting} open={open} onOpenChange={setOpen} />
    </Card>
  )
}

const parseCents = (amount: string) => {
  const parts = /^(\d*)(?:[.,](\d{1,2}))?$/.exec(amount.trim())
  if (!parts?.[0]) return undefined
  const cents = Number(parts[1] + (parts[2] ?? "").padEnd(2, "0"))
  return Number.isSafeInteger(cents) ? cents : undefined
}

type PolicyChange = { readonly cents: number } | { readonly change: "Routine"; readonly required: boolean }

function ApprovalPreferences({ self, org }: { readonly self: Self; readonly org: OrgId }) {
  const live = useFrame(self.runtime, prefsOf(org, self.viewer.id), "missing")
  const [draft, setDraft] = useState<string>()
  const [status, setStatus] = useState<"saving" | "limit" | "routine" | "failed">()
  const busy = status === "saving"
  if (live.kind === "waiting") return <Spinner aria-label="Loading preferences" />
  if (live.kind === "failed") return (
    <Alert variant="destructive">
      Couldn’t load your preferences.
      <Button size="sm" variant="outline" onClick={() => refreshFrame(self.runtime, prefsOf(org, self.viewer.id))}>Try again</Button>
    </Alert>
  )
  const prefs = live.value
  const digits = String(prefs.limit).padStart(3, "0")
  const threshold = draft ?? `${digits.slice(0, -2)}.${digits.slice(-2)}`
  const cents = parseCents(threshold)
  const save = async (change: PolicyChange) => {
    if (busy) return
    setStatus("saving")
    const tool = "cents" in change ? "approvals_setSpendLimit" : "approvals_requireApproval"
    const outcome = await attempt(self.runtime, launchTool(self.viewer.id, tool, { org, key: self.viewer.id, ...change }))
    if (outcome.kind === "failed" || !savedPolicy(outcome.value)) return setStatus("failed")
    const { after } = outcome.value
    if ("cents" in change ? after.limit !== change.cents : after.needing.includes("Routine") !== change.required) return setStatus("failed")
    if ("cents" in change) setDraft(undefined)
    setStatus("cents" in change ? "limit" : "routine")
  }

  return (
    <div className="flex flex-col gap-4">
      <p className="text-sm text-muted-foreground">These preferences don’t pause agent work, block spending or change passkey requirements.</p>
      <form
        className="flex flex-wrap items-end gap-2"
        onSubmit={(e) => {
          e.preventDefault()
          if (cents !== undefined) void save({ cents })
        }}
      >
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="prefs-spend">Preferred approval threshold (USD)</Label>
          <Input id="prefs-spend" inputMode="decimal" className="w-28" disabled={busy} aria-invalid={cents === undefined} value={threshold} onChange={(e) => {
            setStatus(undefined)
            setDraft(e.target.value)
          }} />
        </div>
        <Button type="submit" data-story='spec/approvals/index.md, "Story: Step up for anything risky"' data-quint="setSpendLimit" variant="outline" disabled={busy || cents === undefined}>Save</Button>
        {cents === undefined ? <p className="w-full text-sm text-muted-foreground">Enter a nonnegative dollar amount with up to two decimal places.</p> : null}
      </form>
      <div className="flex items-center justify-between gap-3">
        <Label htmlFor="prefs-rest">Prefer approval for routine work</Label>
        <Switch id="prefs-rest" data-story='spec/approvals/index.md, "Story: Step up for anything risky"' data-quint="requireApproval" checked={prefs.needing.includes("Routine")} disabled={busy} onCheckedChange={(required) => void save({ change: "Routine", required })} />
      </div>
      {status === "failed" ? <Alert variant="destructive">Couldn’t confirm the approval settings. Check your settings and try again.</Alert> : null}
      {status === "limit" || status === "routine" ? <span role="status" className="text-sm">{status === "limit" ? "Threshold saved." : "Routine work preference saved."}</span> : null}
    </div>
  )
}

function Organizations({ self }: { readonly self: Self }) {
  const [target, setTarget] = useState<OrgLink>()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string>()
  const { runtime, viewer } = self
  const ids = viewer.orgs.map(({ id }) => id)
  const key = `account/memberships/${viewer.id}/${ids.join("/")}`
  const live = useLive(runtime, key, () => workspaceMemberships(viewer.id, ids))
  const states = live.kind === "value" ? live.value : undefined
  const targetIndex = target ? ids.indexOf(target.id) : -1
  const targetName = target && workspaceLabel(viewer, target)
  const left = target !== undefined && targetIndex < 0
  const current = states?.frames[targetIndex]
  const canLeave = current?.kind === "value" && current.value.phase === "Active" && !viewer.orgs[targetIndex]?.soleOwner
  if (!ids.length && !target) return null

  const refresh = async (leaving?: OrgId) => {
    setBusy(true)
    setError(undefined)
    const result = await readWorkspace(runtime, refreshViewer(), viewer.id)
    setBusy(false)
    if (result.kind === "left") return
    if (result.kind === "failed") return setError("Couldn’t refresh your organizations. Try again.")
    if (result.value?.id !== viewer.id) return
    const updated = leaving && result.value.orgs.find((org) => org.id === leaving)
    if (updated && updated.soleOwner === false) return setTarget(updated)
    if (updated && updated.soleOwner === undefined) setError("Couldn’t verify another Owner. Try leaving again.")
    refreshLive(runtime, key)
  }

  const leave = async () => {
    if (!target || busy || (!left && !canLeave)) return
    const stillHere = trackVisit()
    const go = (path: string) => { if (stillHere()) navigate(path, { replace: true }) }
    setBusy(true)
    setError(undefined)
    try {
      let remaining = viewer
      if (!left) {
        const result = await attempt(runtime, leaveOrganization(target.id, viewer.id))
        if (!stillHere()) return
        if (result.kind === "failed") {
          setError(result.error?.reason ?? "Could not confirm you left the organization.")
          return
        }
        remaining = result.value
      }
      if (remaining.id !== viewer.id) return
      const next = await readWorkspace(runtime, firstOpenWorkspace(viewer.id, remaining.orgs.map(({ id }) => id), "open"), viewer.id)
      if (next.kind === "left" || !stillHere()) return
      if (next.kind === "failed" || next.value.kind === "unavailable") return go(href("/account/closed"))
      if (next.value.kind === "open") return go(to.org(next.value.org))
      const signedOut = await attempt(runtime, signOut(viewer.id))
      if (signedOut.kind === "ok") go("/signin?mode=in")
      else setError("Could not sign out. Try again.")
    } finally {
      setBusy(false)
    }
  }

  return (
    <section aria-label="Organizations" className="flex flex-col gap-2">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <CardTitle>Organizations</CardTitle>
        <Button size="sm" variant="ghost" disabled={busy} loading={busy && !target} onClick={() => void refresh()}>Refresh organizations</Button>
      </div>
      {error && !target ? <Alert variant="destructive">{error}</Alert> : null}
      <Card className="gap-0 p-0">
        {viewer.orgs.map((org, index) => {
          const label = workspaceLabel(viewer, org)
          const member = states?.frames[index]
          const status = member?.kind === "value" ? member.value : undefined
          return <div key={org.id} className="flex items-center justify-between gap-3 border-t border-border px-4 py-2.5 text-sm first:border-t-0">
            <div className="min-w-0 break-words">
              {label}
              {org.soleOwner && status?.phase === "Active" ? <p className="text-muted-foreground">
                You’re the only verified Owner. {status.suspended
                  ? "Ask support to reinstate the organization before transferring ownership or closing it."
                  : org.soleMember ? "Invite someone to take ownership before leaving, or close this organization in Team."
                  : soleOwnerMessage}
              </p> : null}
            </div>
            {live.kind === "waiting" || (member?.kind === "waiting" && !states?.expired) ? <Spinner aria-label="Checking organization" />
              : !status ? <span className="text-muted-foreground">Status unavailable</span>
              : status.phase !== "Active" ? <Link className="shrink-0 underline" to={href("/account/closed", {}, { org: org.id })}>Closed · Review</Link>
              : org.soleOwner && status.suspended ? <span className="text-muted-foreground">Suspended</span>
              : org.soleOwner ? <Link className="shrink-0 underline" aria-label={`Open Team for ${label}`} to={to.orgPlace(org.id, "team")}>Open Team</Link>
              : <Button size="sm" variant="outline" disabled={busy} aria-label={`Leave ${label}`} onClick={() => {
                if (status.role === "Owner") return void refresh(org.id)
                setError(undefined)
                setTarget(org)
              }}>Leave</Button>}
          </div>
        })}
      </Card>
      <Dialog open={target !== undefined} onOpenChange={(open) => { if (!open && !busy) { setTarget(undefined); setError(undefined) } }}>
        <DialogContent>
          <DialogTitle>{left ? `You left ${targetName}` : `Leave ${targetName}?`}</DialogTitle>
          {left ? null : <p className="text-sm text-muted-foreground">You’ll lose access to its projects and need a new invitation to rejoin. If this is your last open organization, you’ll be signed out. Your account stays active.</p>}
          {error ? <Alert variant="destructive">{error}</Alert>
            : !left && !canLeave && !busy ? <Alert variant="warn">Check the organization’s status before leaving.</Alert> : null}
          <CardFooter>
            <DialogClose asChild><Button variant="ghost" disabled={busy}>Cancel</Button></DialogClose>
            {!left && target && error === soleOwnerMessage && current?.kind === "value" && current.value.phase === "Active" && !current.value.suspended
              ? <Link className="text-sm underline" to={to.orgPlace(target.id, "team")}>Open Team</Link>
              : <Button variant="destructive" disabled={busy || (!left && !canLeave)} loading={busy} onClick={() => void leave()}>{left ? "Sign out" : "Leave organization"}</Button>}
          </CardFooter>
        </DialogContent>
      </Dialog>
    </section>
  )
}

function DeleteAccount({ self: { runtime, viewer } }: { readonly self: Self }) {
  const [open, setOpen] = useState(false)
  const [busy, setBusy] = useState(false)
  const [confirmation, setConfirmation] = useState<{ ask: string; email: string }>()
  const [error, setError] = useState<string>()
  const key = `account/deletion/${viewer.id}/${open}`
  const review = useLive(runtime, key, () => open ? Stream.fromEffect(reviewDeletion(viewer)) : Stream.never)
  const plan = review.kind === "value" && !review.refreshing && !error ? review.value : undefined
  const email = confirmation && confirmation.ask === plan?.ask ? confirmation.email : ""
  const confirmed = plan && email.trim().toLowerCase() === plan.email.toLowerCase()
  const problem = error ?? (review.kind === "failed" ? review.error?.reason ?? "Could not check account deletion." : undefined)
  const confirm = async () => {
    if (busy || !plan || plan.blocked.length || !confirmed) return
    const stillHere = trackVisit()
    setBusy(true)
    const result = await attempt(runtime, plan.enroll ? registerPasskey(viewer.id) : deleteAccount(viewer, plan, email))
    setBusy(false)
    if (!stillHere()) return
    if (result.kind === "failed") setError(result.error?.reason ?? "Could not confirm account deletion.")
    else if (plan.enroll) refreshLive(runtime, key)
    else navigate("/signin?mode=in", { replace: true, accountDeleted: true })
  }
  return (
    <div>
      <Button variant="outline" onClick={() => setOpen(true)}>Delete my account</Button>
      <Dialog open={open} onOpenChange={(next) => {
        if (busy) return
        setOpen(next)
        setError(undefined)
        setConfirmation(undefined)
      }}>
        <DialogContent>
          <DialogTitle>Delete my account</DialogTitle>
          {problem ? <Alert variant="destructive">{problem}</Alert>
            : !plan ? <Spinner aria-label="Checking account deletion" />
            : plan.blocked.length ? <>
              <p>You’re the only verified Owner of these organizations.</p>
              <ul className="flex flex-col gap-2 text-sm">
                {plan.blocked.map((org) => <li key={org.id} className="wrap-anywhere">
                  <strong><bdi>{org.name}</bdi></strong> · {org.suspended
                    ? "Ask support to reinstate this organization first."
                    : org.billing ? <>End the current plan or resolve a pending checkout first. <Link className="underline" aria-label={`Review billing for ${org.name}`} to={href("/:org/billing", { org: org.id })}>Review billing</Link></>
                    : <>Transfer ownership or close this organization first. <Link className="underline" aria-label={`Open Team for ${org.name}`} to={href("/:org/team/:section?", { org: org.id })}>Open Team</Link></>}
                </li>)}
                {plan.close.map((org) => <li key={org.id} className="wrap-anywhere"><strong><bdi>{org.name}</bdi></strong> · Closes with your account</li>)}
              </ul>
            </> : <>
              <p className="text-sm">You’ll leave every organization and sign out everywhere. Slop will permanently delete your account, passkeys, API keys and cloud logins, and unpair your computers. Vendor logins on your own computer stay there.</p>
              {plan.close.length ? <Alert variant="warn">
                You’re the only member. These organizations will close immediately. Nobody can restore them and their data will be deleted after 30 days.
                <ul>{plan.close.map((org) => <li className="wrap-anywhere font-medium" key={org.id}><bdi>{org.name}</bdi></li>)}</ul>
              </Alert> : null}
              {plan.closed.length ? <Alert variant="warn">
                After deletion, nobody can restore these already closed organizations.
                <ul>{plan.closed.map((org) => <li className="wrap-anywhere font-medium" key={org.id}><bdi>{org.name}</bdi></li>)}</ul>
              </Alert> : null}
              <Label className="wrap-anywhere" htmlFor="delete-email">Type {plan.email} to confirm</Label>
              <Input autoComplete="off" spellCheck={false} inputMode="email" id="delete-email" value={email} disabled={busy} onChange={(event) => setConfirmation({ ask: plan.ask, email: event.target.value })} />
              {plan.passkey ? <p className="text-sm text-muted-foreground">{plan.enroll ? "Add a passkey first. You’ll use it to confirm deletion." : "Your passkey will confirm deletion."}</p> : null}
            </>}
          <CardFooter className="flex-wrap">
            <DialogClose asChild><Button variant="ghost" disabled={busy}>Cancel</Button></DialogClose>
            {problem || plan?.blocked.length ? <Button variant="outline" onClick={() => {
              setError(undefined)
              setConfirmation(undefined)
              refreshLive(runtime, key)
            }}>Check again</Button> : !plan ? null : plan.enroll
              ? <Button data-story='spec/identity/index.md, "Story: Sign in and stay signed in"' data-quint="addPasskey" loading={busy} disabled={busy || !confirmed} onClick={() => void confirm()}>Add a passkey</Button>
              : <Button data-story='spec/identity/index.md, "Story: Delete my account"' data-quint="deleteAccount" variant="destructive" loading={busy} disabled={busy || !confirmed} onClick={() => void confirm()}>
                {plan.close.length ? "Close and delete my account" : "Delete my account"}
              </Button>}
          </CardFooter>
        </DialogContent>
      </Dialog>
    </div>
  )
}

export function AccountScreen({ self }: { readonly self: Self }) {
  const { toast } = useToast()
  const theme = useSyncExternalStore(observeTheme, deviceTheme)
  const [selection, setSelection] = useState<string>()
  const raw = self.route.params.section
  const section = sections.some(([id]) => id === raw) ? raw ?? "sign-in" : "sign-in"
  const org = self.viewer.orgs.find((o) => o.id === selection) ?? self.viewer.orgs[0]
  const preferences = section === "notifications" || section === "approvals"

  return (
    <div className="mx-auto flex w-full max-w-3xl flex-col gap-6">
      <Tabs value={section} onValueChange={(next) => navigate(`${to.account()}/${next}`)}>
        <TabsList aria-label="Account sections">
          {sections.map(([id, label]) => <TabsTrigger key={id} value={id}>{label}</TabsTrigger>)}
        </TabsList>
        <TabsContent value="sign-in" className="flex flex-col gap-6 pt-4">
          <p className="text-sm wrap-anywhere text-muted-foreground">Signed in as {self.viewer.email}</p>
          <SignInSection key={`sign-in/${self.viewer.id}`} self={self} />
          <Disclosure key={`agents/${self.viewer.id}`} summary="Authorized agents">
            <AuthorizedAgents self={self} />
          </Disclosure>
          <Organizations key={self.viewer.id} self={self} />
          <DeleteAccount self={self} key={`delete/${self.viewer.id}/${self.viewer.email}`} />
        </TabsContent>
        {preferences ? (
          <TabsContent value={section} className="flex flex-col gap-4 pt-4">
            {self.viewer.orgs.length > 1 ? (
              <div className="flex flex-wrap items-center justify-between gap-3">
                <Label htmlFor="prefs-org">Organization</Label>
                <Select id="prefs-org" value={org?.id} onValueChange={setSelection}>
                  {self.viewer.orgs.map((o) => <SelectOption key={o.id} value={o.id}>{workspaceLabel(self.viewer, o)}</SelectOption>)}
                </Select>
              </div>
            ) : org ? <CardTitle>{org.name}</CardTitle> : null}
            {!org ? <Alert variant="info">Join an organization to view these settings.</Alert>
              : <WorkspaceSettings key={`${section}/${org.id}/${self.viewer.id}`} self={self} org={org.id} approvals={section === "approvals"} />}
          </TabsContent>
        ) : null}
        <TabsContent value="appearance" className="pt-4">
          <div className="flex items-center justify-between gap-3">
            <Label htmlFor="prefs-theme">Theme</Label>
            <Select id="prefs-theme" className="w-40" value={theme} onValueChange={(value) => {
              if (!setDeviceTheme(value)) toast({ title: "Theme changed for this tab. Browser storage is unavailable.", variant: "warning" })
            }}>
              <SelectOption value="system">System</SelectOption>
              <SelectOption value="light">Light</SelectOption>
              <SelectOption value="dark">Dark</SelectOption>
            </Select>
          </div>
        </TabsContent>
      </Tabs>
    </div>
  )
}
