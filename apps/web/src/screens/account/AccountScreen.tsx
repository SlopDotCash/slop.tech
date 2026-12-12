// spec/identity/index.md, "Story: Sign in and stay signed in"; spec/identity/index.md, "Story: Delete my account"; spec/approvals/index.md, "Story: Answer from anywhere"; spec/approvals/index.md, "Story: Step up for anything risky"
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
import { Schema, Stream } from "effect"
import { useReducer, useState, useSyncExternalStore } from "react"
import type { Watch } from "../../frames.vibe"
import { useLive } from "../../live.ts"
import { navigate } from "../../location.ts"
import { dollars } from "../../money.ts"
import { attempt } from "../../run.ts"
import { accountAccess, changeAccess, leaveOrganization, type OrgLink, registerPasskey, signOut } from "../../session.vibe"
import type { Self } from "../../shell/Account.tsx"
import { useFrame, valueOf } from "../../shell/watches.ts"
import { deviceTheme, observeTheme, setDeviceTheme } from "../../shell/browser.ts"
import { to, useSignOut } from "../../shell/where.ts"
import { callTool } from "../../transport.vibe"
import type { AccessChange, AccountAccess } from "./access.vibe"

const PrefsFrameSchema = Schema.Struct({
  push: Schema.Boolean,
  telegram: Schema.Struct({ paired: Schema.Boolean, code: Schema.String }),
  emailReplies: Schema.Boolean,
  quiet: Schema.Struct({ on: Schema.Boolean, from: Schema.String, to: Schema.String }),
  approvals: Schema.Struct({ passkeyFor: Schema.Array(Schema.String), spendThresholdCents: Schema.Number, everythingElse: Schema.Literals(["any", "web"]) }),
})

type PrefsFrame = Schema.Schema.Type<typeof PrefsFrameSchema>

const prefsOf = (org: OrgId, person: PersonId): Watch<PrefsFrame> => ({
  schema: PrefsFrameSchema,
  cell: { kind: "org", org },
  area: "approvals",
  key: person as unknown as InstanceKey,
})

const fallback: PrefsFrame = {
  push: false,
  telegram: { paired: false, code: "" },
  emailReplies: true,
  quiet: { on: false, from: "22:00", to: "07:00" },
  approvals: { passkeyFor: ["Production deploys", "Desktop releases", "Deletions", "Secret changes"], spendThresholdCents: 500, everythingElse: "any" },
}

const hours = Array.from({ length: 24 }, (_, h) => `${String(h).padStart(2, "0")}:00`)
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

function SignInSection({ self }: { readonly self: Self }) {
  const { toast } = useToast()
  const { busy: leaving, leave } = useSignOut(self)
  const person = self.viewer.id
  const [revision, refresh] = useReducer((prior: boolean) => !prior, false)
  const access = useLive(self.runtime, `account/${person}/${revision}`, () => Stream.fromEffect(accountAccess(person)))
  const [removing, setRemoving] = useState<Key>()
  const [changing, setChanging] = useState(false)
  const busy = changing || leaving
  const change = async (action: AccessChange | { readonly kind: "register" }, message: string) => {
    if (busy) return
    setChanging(true)
    const operation = action.kind === "register" ? registerPasskey(person) : changeAccess(person, action)
    const result = await attempt(self.runtime, operation)
    setChanging(false)
    setRemoving(undefined)
    refresh()
    if (result.kind === "failed") {
      toast({ title: result.error?.reason ?? "Could not confirm that change.", variant: "danger" })
      return
    }
    toast({ title: message, variant: "success" })
  }

  if (access.kind === "waiting") return <Spinner aria-label="Loading sign-in details" />
  if (access.kind === "failed") return (
    <Alert variant="destructive">
      {access.error?.reason ?? "Could not load your sign-in details."}
      <Button size="sm" variant="outline" onClick={refresh}>Try again</Button>
    </Alert>
  )
  const { fresh, passkeys, sessions } = access.value
  const verify = passkeys.length > 0 && !fresh
  return (
    <div className="flex flex-col gap-6">
      <section aria-label="Passkeys" className="flex flex-col gap-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <CardTitle>Passkeys</CardTitle>
          {verify ? (
            <Button size="sm" variant="outline" disabled={busy} onClick={() => void change({ kind: "verify" }, "Passkey verified")}>Verify with a passkey</Button>
          ) : (
            <Button size="sm" variant="outline" disabled={busy} onClick={() => void change({ kind: "register" }, "Passkey added")}>Add a passkey</Button>
          )}
        </div>
        {verify ? <Alert variant="info">Adding or removing a passkey needs one you already have, presented in the last 5 minutes.</Alert> : null}
        <Card className="gap-0 p-0">
          {passkeys.length === 0 ? <p className="p-4 text-sm text-muted-foreground">No passkeys yet.</p> : passkeys.map((p) => (
            <div key={p.id} className="flex items-center justify-between gap-3 border-t border-border px-4 py-2.5 text-sm first:border-t-0">
              <span className="min-w-0 break-words">{keyName(p)}</span>
              <span className="text-xs text-muted-foreground">Added {new Date(p.createdAt).toLocaleDateString()}</span>
              {passkeys.length > 1 ? <Button size="sm" variant="ghost" aria-label={`Remove passkey ${keyName(p)}`} disabled={busy || verify} onClick={() => setRemoving(p)}>Remove</Button> : null}
            </div>
          ))}
        </Card>
        <Dialog open={!!removing} onOpenChange={(open) => { if (!open && !busy) setRemoving(undefined) }}>
          <DialogContent>
            <DialogTitle>Remove {removing && keyName(removing)}?</DialogTitle>
            <p className="text-sm text-muted-foreground">It can no longer sign in or approve.</p>
            <CardFooter>
              <DialogClose asChild><Button variant="ghost" disabled={busy}>Cancel</Button></DialogClose>
              <Button variant="destructive" disabled={busy} loading={busy} onClick={() => removing && void change({ kind: "remove", id: removing.id }, "Passkey removed")}>Remove passkey</Button>
            </CardFooter>
          </DialogContent>
        </Dialog>
      </section>
      <section aria-label="Signed-in devices" className="flex flex-col gap-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <CardTitle>Signed-in devices</CardTitle>
          {sessions.length > 1 ? <Button size="sm" variant="outline" disabled={busy} onClick={() => void change({ kind: "others" }, "Other devices signed out")}>Sign out other devices</Button> : null}
        </div>
        <Card className="gap-0 p-0">
          {sessions.map((s) => (
            <div key={s.id} className="flex items-center justify-between gap-3 border-t border-border px-4 py-2.5 text-sm first:border-t-0">
              <span className="min-w-0 truncate" title={s.userAgent ?? undefined}>{deviceName(s.userAgent)}</span>
              {s.here ? <Badge variant="success" dot>This device</Badge> : <span className="text-xs text-muted-foreground">{new Date(s.updatedAt).toLocaleString()}</span>}
              <Button size="sm" variant="ghost" disabled={busy} aria-label={s.here ? "Sign out this device" : `Sign out ${deviceName(s.userAgent)}`} onClick={() => s.here ? void leave() : void change({ kind: "revoke", id: s.id }, "Device signed out")}>Sign out</Button>
            </div>
          ))}
        </Card>
      </section>
    </div>
  )
}

type Run = (tool: string, input: Record<string, unknown>, message: string, after?: () => void) => Promise<void>

function NotificationsSection({ prefs, run, busy }: { readonly prefs: PrefsFrame; readonly run: Run; readonly busy: boolean }) {
  const [push, setPush] = useState(prefs.push)
  const [email, setEmail] = useState(prefs.emailReplies)
  const [quiet, setQuiet] = useState(prefs.quiet)
  const saveQuiet = (next: PrefsFrame["quiet"]) => void run(next.on ? "approvals_startQuietHours" : "approvals_endQuietHours", next, next.on ? `Quiet from ${next.from} to ${next.to}` : "Quiet hours off", () => setQuiet(next))
  return (
    <div className="flex flex-col gap-4">
      <div className="flex items-center justify-between gap-3">
        <Label htmlFor="prefs-push">Web Push on this device</Label>
        <Switch id="prefs-push" checked={push} disabled={busy} onCheckedChange={(on) => void run(on ? "approvals_pairChannel" : "approvals_unpairChannel", { channel: "push" }, on ? "Push notifications on" : "Push notifications off", () => setPush(on))} />
      </div>
      <Card className="gap-2 p-4">
        <span className="text-sm font-medium">Telegram</span>
        {prefs.telegram.paired ? <Badge variant="success" dot className="w-fit">Paired</Badge> : (
          <>
            <span className="text-xs text-muted-foreground">Send this code to the slop.tech bot to pair.</span>
            <code className="font-mono text-2xl tracking-widest">{prefs.telegram.code}</code>
          </>
        )}
      </Card>
      <div className="flex items-center justify-between gap-3">
        <Label htmlFor="prefs-email">Answer by replying to email</Label>
        <Switch id="prefs-email" checked={email} disabled={busy} onCheckedChange={(on) => void run(on ? "approvals_pairChannel" : "approvals_unpairChannel", { channel: "email", on }, on ? "Email replies on" : "Email replies off", () => setEmail(on))} />
      </div>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Label htmlFor="prefs-quiet">Quiet hours</Label>
        <div className="flex items-center gap-2">
          <Select aria-label="Quiet from" value={quiet.from} disabled={!quiet.on || busy} onValueChange={(from) => saveQuiet({ ...quiet, from })} className="w-24">
            {hours.map((h) => <SelectOption key={h} value={h}>{h}</SelectOption>)}
          </Select>
          <Select aria-label="Quiet until" value={quiet.to} disabled={!quiet.on || busy} onValueChange={(until) => saveQuiet({ ...quiet, to: until })} className="w-24">
            {hours.map((h) => <SelectOption key={h} value={h}>{h}</SelectOption>)}
          </Select>
          <Switch id="prefs-quiet" checked={quiet.on} disabled={busy} onCheckedChange={(on) => saveQuiet({ ...quiet, on })} />
        </div>
      </div>
    </div>
  )
}

function ApprovalsSection({ prefs, run, busy }: { readonly prefs: PrefsFrame; readonly run: Run; readonly busy: boolean }) {
  const [threshold, setThreshold] = useState(String(prefs.approvals.spendThresholdCents / 100))
  const [rest, setRest] = useState(prefs.approvals.everythingElse)
  return (
    <div className="flex flex-col gap-4">
      <section aria-label="Always needs a passkey" className="flex flex-col gap-2">
        <CardTitle>Always needs a passkey</CardTitle>
        <ul className="flex flex-wrap gap-2">{prefs.approvals.passkeyFor.map((p) => <li key={p}><Badge variant="warning">{p}</Badge></li>)}</ul>
      </section>
      <form
        className="flex flex-wrap items-end gap-2"
        onSubmit={(e) => {
          e.preventDefault()
          const cents = Math.round(Number(threshold) * 100)
          if (Number.isFinite(cents) && cents >= 0) void run("approvals_setSpendLimit", { spendThresholdCents: cents }, `Spending over ${dollars(cents)} needs a passkey`)
        }}
      >
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="prefs-spend">Spending over (USD) needs a passkey</Label>
          <Input id="prefs-spend" type="number" min="0" className="w-28" value={threshold} onChange={(e) => setThreshold(e.target.value)} />
        </div>
        <Button type="submit" variant="outline" disabled={busy}>Save</Button>
      </form>
      <div className="flex items-center justify-between gap-3">
        <Label htmlFor="prefs-rest">Everything else</Label>
        <Select id="prefs-rest" className="w-64" value={rest} onValueChange={(v) => {
          const next = v === "web" ? "web" : "any"
          void run("approvals_requireApproval", { everythingElse: next }, "Approval policy saved", () => setRest(next))
        }}>
          <SelectOption value="any">Any channel: push, Telegram, email</SelectOption>
          <SelectOption value="web">Only in the browser</SelectOption>
        </Select>
      </div>
    </div>
  )
}

function Organizations({ self }: { readonly self: Self }) {
  const [target, setTarget] = useState<OrgLink>()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string>()
  const left = self.viewer.orgs.length === 0
  if (left && !target) return null

  const leave = async () => {
    if (!target || busy) return
    const address = window.location.href
    setBusy(true)
    setError(undefined)
    const result = left ? await attempt(self.runtime, signOut()) : await attempt(self.runtime, leaveOrganization(target.id))
    setBusy(false)
    if (result.kind === "failed") {
      setError(result.error?.reason ?? "Could not confirm you left the organization.")
      return
    }
    if (window.location.href === address) navigate(result.value ? to.org(result.value.id) : "/signin?mode=in", { replace: true })
  }

  return (
    <section aria-label="Organizations" className="flex flex-col gap-2">
      <CardTitle>Organizations</CardTitle>
      <Card className="gap-0 p-0">
        {self.viewer.orgs.map((org) => (
          <div key={org.id} className="flex items-center justify-between gap-3 border-t border-border px-4 py-2.5 text-sm first:border-t-0">
            <span className="break-words">{org.name}</span>
            <Button size="sm" variant="outline" disabled={busy} aria-label={`Leave ${org.name}`} onClick={() => { setError(undefined); setTarget(org) }}>Leave</Button>
          </div>
        ))}
      </Card>
      <Dialog open={target !== undefined} onOpenChange={(open) => { if (!open && !busy) setTarget(undefined) }}>
        <DialogContent>
          <DialogTitle>{left ? `You left ${target?.name}` : `Leave ${target?.name}?`}</DialogTitle>
          {left ? null : <p className="text-sm text-muted-foreground">You’ll lose access to its projects and need a new invitation to rejoin. {self.viewer.orgs.length === 1 ? "Leaving your last organization will sign you out." : ""}</p>}
          {error ? <Alert variant="destructive">{error}</Alert> : null}
          <CardFooter>
            <DialogClose asChild><Button variant="ghost" disabled={busy}>Cancel</Button></DialogClose>
            <Button variant="destructive" disabled={busy} loading={busy} onClick={() => void leave()}>{left ? "Sign out" : "Leave organization"}</Button>
          </CardFooter>
        </DialogContent>
      </Dialog>
    </section>
  )
}

export function AccountScreen({ self }: { readonly self: Self }) {
  const { toast } = useToast()
  const accountOrg = self.viewer.orgs[0]?.id
  const live = useFrame(self.runtime, accountOrg ? prefsOf(accountOrg, self.viewer.id) : undefined, "missing")
  const prefs = valueOf(live) ?? fallback
  const loaded = live.kind === "value" ? "loaded" : "fallback"
  const theme = useSyncExternalStore(observeTheme, deviceTheme)
  const [busy, setBusy] = useState(false)
  const raw = self.route.params.section
  const section = sections.some(([id]) => id === raw) ? raw ?? "sign-in" : "sign-in"

  const run: Run = async (tool, input, message, after) => {
    setBusy(true)
    const outcome = await attempt(self.runtime, callTool(tool, { person: self.viewer.id, ...input }))
    setBusy(false)
    if (outcome.kind === "failed" || outcome.value.kind === "refused") {
      toast({ title: "That did not go through", variant: "danger" })
      return
    }
    after?.()
    toast({ title: message, variant: "success" })
  }

  return (
    <div className="mx-auto flex w-full max-w-3xl flex-col gap-6">
      <Tabs value={section} onValueChange={(next) => navigate(`${to.account()}/${next}`)}>
        <TabsList aria-label="Account sections">
          {sections.map(([id, label]) => <TabsTrigger key={id} value={id}>{label}</TabsTrigger>)}
        </TabsList>
        <TabsContent value="sign-in" className="flex flex-col gap-6 pt-4">
          <SignInSection key={`sign-in/${self.viewer.id}`} self={self} />
          <Organizations key={self.viewer.id} self={self} />
        </TabsContent>
        <TabsContent value="notifications" className="pt-4"><NotificationsSection key={loaded} prefs={prefs} run={run} busy={busy} /></TabsContent>
        <TabsContent value="approvals" className="pt-4"><ApprovalsSection key={loaded} prefs={prefs} run={run} busy={busy} /></TabsContent>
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
      <div className="flex flex-wrap items-center gap-3 border-t border-border pt-6">
        <Button variant="destructive" disabled>Delete my account</Button>
        <span className="text-sm text-muted-foreground">Account deletion isn’t available yet.</span>
      </div>
    </div>
  )
}
