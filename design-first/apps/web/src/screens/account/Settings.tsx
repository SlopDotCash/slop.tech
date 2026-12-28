// spec/web/index.md, "Story: Choose what I see"; spec/web/index.md, "The page learns whether the person's Advanced switch is on from their account, and forgets it when they sign out"; spec/identity/index.md, "Story: Sign in and stay signed in"; spec/identity/index.md, "Story: Delete my account"; spec/identity/index.md, "Story: Answer a support question"
import { Button, DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger, Input, Label, Skeleton, Switch, useToast } from "@repo/ui"
import { type ReactNode, useState } from "react"
import { useMachine } from "../../../gen/web.react.ts"
import { type Membership, recordSpaces } from "../../../gen/web.effect.vibe"
import { activityOf, copyOf, deleteAccount, devicesOf, passkeysOf, setAdvanced, spacesOf, staffReadsOf } from "../../account.vibe"
import { Icon } from "../../Icon.tsx"
import { Link } from "../../Link.tsx"
import { useLive } from "../../live.ts"
import { navigate } from "../../location.ts"
import { to } from "../../routes.ts"
import { attempt, type Outcome } from "../../run.ts"
import type { AppRuntime } from "../../runtime.vibe"
import { addPasskey, removePasskey, type SignInRefused, signOutDevice, signOutOthers, type Viewer } from "../../session.vibe"
import { AdvancedFailed, LoadFailed } from "../../shell/Notices.tsx"
import { type Copy, jsonCopy } from "../../shell/copies.ts"
import { SaveBlob, SavedCopy } from "../../shell/SavedCopy.tsx"
import { chooseTheme, readTheme, type Theme, themes } from "../../shell/theme.ts"
import { FormDialog } from "../projects/ProjectDialogs.tsx"
import { dayText, spaceChoices } from "./words.ts"

function Row({ label, note, children }: { readonly label: ReactNode; readonly note?: ReactNode; readonly children?: ReactNode }) {
  return (
    <li className="flex flex-wrap items-center gap-3 p-4">
      <span className="flex min-w-0 grow flex-col">
        <span className="truncate">{label}</span>
        {note === undefined ? null : <span className="text-sm text-muted-foreground">{note}</span>}
      </span>
      {children}
    </li>
  )
}

const list = "flex flex-col divide-y divide-border rounded-xl border border-border bg-card"

function ThemePicker() {
  const [theme, setTheme] = useState<Theme>(() => readTheme(window.localStorage))
  return (
    <div role="group" aria-label="Theme" className="flex gap-1 rounded-lg bg-muted p-0.5">
      {themes.map((each) => (
        <button
          key={each}
          type="button"
          aria-pressed={theme === each}
          onClick={() => {
            chooseTheme(window.localStorage, each)
            setTheme(each)
          }}
          className="rounded-md px-3 py-1 text-sm text-muted-foreground aria-pressed:bg-background aria-pressed:font-medium aria-pressed:text-foreground aria-pressed:shadow-sm"
        >
          {each}
        </button>
      ))}
    </div>
  )
}

function AdvancedSwitch({ runtime, viewer }: { readonly runtime: AppRuntime; readonly viewer: Viewer }) {
  const { toast } = useToast()
  const gate = useMachine(runtime).state?.gate ?? "Unread"
  const [busy, setBusy] = useState(false)
  const flip = async (on: boolean) => {
    setBusy(true)
    const outcome = await attempt(runtime, setAdvanced(viewer.id, on))
    setBusy(false)
    toast(outcome.kind === "failed"
      ? { title: outcome.error?.reason ?? "Advanced mode did not change. Try again.", variant: "danger" }
      : { title: on ? "Advanced mode is on. Each story on Stories now shows its rules" : "Advanced mode is off", variant: "success" })
  }
  return (
    <Row label={<Label htmlFor="advanced-switch">Advanced mode</Label>} note="Shows the rules behind each story. Most people never need it.">
      <Switch id="advanced-switch" checked={gate === "On"} disabled={gate === "Unread" || busy} onCheckedChange={(on) => void flip(on)} />
    </Row>
  )
}

function Passkeys({ runtime, viewer }: { readonly runtime: AppRuntime; readonly viewer: Viewer }) {
  const { toast } = useToast()
  const live = useLive(runtime, `passkeys/${viewer.id}`, () => passkeysOf())
  const [pending, setPending] = useState<typeof live>()
  const busy = pending === live
  const change = async (asked: Promise<Outcome<void, { readonly reason?: string } | undefined>>, done: string) => {
    setPending(live)
    const outcome = await asked
    if (outcome.kind === "failed") setPending(undefined)
    toast(outcome.kind === "failed" ? { title: outcome.error?.reason ?? "Your passkey did not change. Try again.", variant: "danger" } : { title: done, variant: "success" })
  }
  if (live.kind === "failed") return <LoadFailed why={live.error} retry={live.retry} subject="Your passkey" />
  if (live.kind === "waiting") return <Skeleton className="h-16 rounded-xl" />
  return (
    <ul aria-label="Passkey" className={list}>
      {live.value.map((key) => (
        <Row key={key.id} label="Passkey" note={key.added > 0 ? `Added ${dayText(key.added)}` : "Added"}>
          {live.value.length > 1 ? <Button size="sm" variant="outline" aria-label={`Remove the passkey added ${dayText(key.added)}`} loading={busy} disabled={busy} onClick={() => void change(attempt(runtime, removePasskey(key.id)), "Passkey removed. It can no longer sign in")}>Remove</Button> : null}
        </Row>
      ))}
      <Row label={live.value.length === 0 ? "Passkey" : "Another passkey"} note={live.value.length === 0 ? "Sign in with your fingerprint or face instead of a link." : "Add one on each device you sign in on."}>
        <Button size="sm" variant="outline" loading={busy} disabled={busy} onClick={() => void change(attempt(runtime, addPasskey()), "Passkey added. You can sign in with it on this device")}><Icon name="key" />Add a passkey</Button>
      </Row>
    </ul>
  )
}

function Devices({ runtime, viewer }: { readonly runtime: AppRuntime; readonly viewer: Viewer }) {
  const { toast } = useToast()
  const live = useLive(runtime, `devices/${viewer.device}`, () => devicesOf(viewer.device))
  const out = async (asked: Promise<Outcome<void, SignInRefused>>, done: string) => {
    const ended = await asked
    toast(ended.kind === "failed" ? { title: ended.error?.reason ?? "Still signed in there. Try again.", variant: "danger" } : { title: done, variant: "success" })
  }
  if (live.kind === "failed") return <LoadFailed why={live.error} retry={live.retry} subject="Your devices" />
  if (live.kind === "waiting") return <Skeleton className="h-16 rounded-xl" />
  const others = live.value.filter((device) => !device.here)
  return (
    <ul aria-label="Devices" className={list}>
      <Row label={viewer.email} note="You sign in with GitHub, Google, a passkey or a link sent to this address." />
      {live.value.map((device) => (
        <Row key={device.token} label={device.name} note={device.here ? "This device" : device.seen > 0 ? `Last used ${dayText(device.seen)}` : undefined}>
          {device.here ? null : <Button size="sm" variant="outline" aria-label={`Sign out on ${device.name}`} onClick={() => void out(attempt(runtime, signOutDevice(device.token)), `Signed out on ${device.name}`)}>Sign out</Button>}
        </Row>
      ))}
      {others.length > 1 ? <li className="p-4"><Button size="sm" variant="outline" onClick={() => void out(attempt(runtime, signOutOthers()), "Signed out everywhere else")}>Sign out everywhere else</Button></li> : null}
    </ul>
  )
}

function StaffReads({ runtime, viewer }: { readonly runtime: AppRuntime; readonly viewer: Viewer }) {
  const live = useLive(runtime, `staff/${viewer.id}`, () => staffReadsOf(viewer.id))
  if (live.kind === "failed") return <LoadFailed why={live.error} retry={live.retry} subject="Who has opened your records" />
  if (live.kind === "waiting") return <Skeleton className="h-16 rounded-xl" />
  return (
    <ul aria-label="Who has opened your records" className={list}>
      {live.value.length === 0 ? <Row label="Nobody at slop.tech has opened your records." note={<Link to={to.place("privacy")}>What we keep</Link>} /> : live.value.map((read) => (
        <Row key={read.entry} label={`${read.said}, ${dayText(read.at)}`} note={read.why} />
      ))}
    </ul>
  )
}

function DownloadCopy({ runtime, viewer }: { readonly runtime: AppRuntime; readonly viewer: Viewer }) {
  const { toast } = useToast()
  const [busy, setBusy] = useState(false)
  const [copy, setCopy] = useState<Copy | undefined>(undefined)
  const download = async () => {
    setBusy(true)
    const outcome = await attempt(runtime, copyOf(viewer.id, viewer.email))
    setBusy(false)
    if (outcome.kind === "failed") return toast({ title: outcome.error?.kind === "Forbidden" ? "Sign in again to download a copy." : "The copy did not download. Try again.", variant: "danger" })
    setCopy(jsonCopy(outcome.value.copy, "slop.tech copy"))
    if (outcome.value.missed.length > 0) toast({ title: `The copy is missing ${outcome.value.missed.join(", ")}, which did not load. Download again to try them.`, variant: "danger" })
  }
  return (
    <>
      <Button size="sm" variant="outline" loading={busy} disabled={busy} onClick={() => void download()}><Icon name="download" />Download</Button>
      {copy === undefined ? null : <SavedCopy copy={copy} />}
    </>
  )
}

function DownloadActivity({ runtime, viewer }: { readonly runtime: AppRuntime; readonly viewer: Viewer }) {
  const live = useLive(runtime, `spaces/${viewer.id}`, () => spacesOf(viewer.id))
  if (live.kind === "failed") return <LoadFailed why={live.error} retry={live.retry} subject="Activity record" />
  if (live.kind === "waiting") return <Skeleton className="h-8 w-36" />
  const spaces = recordSpaces([...live.value])
  return spaces.length ? <ActivityActions runtime={runtime} viewer={viewer} spaces={spaces} /> : null
}

function ActivityActions({ runtime, viewer, spaces }: { readonly runtime: AppRuntime; readonly viewer: Viewer; readonly spaces: ReadonlyArray<Membership> }) {
  const { toast } = useToast()
  const [busy, setBusy] = useState(false)
  const [copy, setCopy] = useState<Copy>()
  const download = async (space: Membership) => {
    setBusy(true)
    const outcome = await attempt(runtime, activityOf(viewer.id, space.org))
    setBusy(false)
    if (outcome.kind === "failed") return toast({ title: outcome.error?.kind === "Forbidden" ? "Sign in as the owner to download activity." : "Couldn’t get the complete activity record. Try again.", variant: "danger" })
    setCopy(jsonCopy(outcome.value, `slop.tech activity ${space.org}`))
  }
  const first = spaces[0]
  if (!first) return null
  const button = <><Icon name="download" />Download activity</>
  return (
    <>
      {spaces.length === 1 && !first.team ? (
        <Button size="sm" variant="outline" loading={busy} disabled={busy} onClick={() => void download(first)}>{button}</Button>
      ) : (
        <DropdownMenu>
          <DropdownMenuTrigger asChild><Button size="sm" variant="outline" loading={busy} disabled={busy}>{button}</Button></DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="max-h-64 overflow-auto">
            {spaceChoices(spaces, (space) => space.team ? `${space.name}${space.phase === "Deleted" ? " (deleted)" : ""}` : "Personal account").map(({ space, label }) => (
              <DropdownMenuItem key={space.org} onSelect={() => void download(space)}>
                <span className="max-w-64 break-all whitespace-normal">{label}</span>
              </DropdownMenuItem>
            ))}
          </DropdownMenuContent>
        </DropdownMenu>
      )}
      {copy === undefined ? null : <SaveBlob file={copy.blob} name={copy.name} onSaved={() => setCopy(undefined)} />}
    </>
  )
}

function DeleteAccount({ runtime, viewer, onClose }: { readonly runtime: AppRuntime; readonly viewer: Viewer; readonly onClose: () => void }) {
  const [busy, setBusy] = useState(false)
  const [problem, setProblem] = useState<string | undefined>(undefined)
  const [email, setEmail] = useState("")
  const matches = email.trim() !== "" && email.trim().toLowerCase() === viewer.email.toLowerCase()
  const submit = async () => {
    if (!matches) return setProblem("Enter the email address shown below to confirm deletion.")
    setBusy(true)
    const outcome = await attempt(runtime, deleteAccount(viewer.id))
    setBusy(false)
    if (outcome.kind === "failed") return setProblem(outcome.error?.reason ?? "Your account is still here. Try again.")
    navigate(to.home, { replace: true })
  }
  return (
    <FormDialog title="Delete your account?" open busy={busy} problem={problem} submit="Delete my account" dismiss="Keep my account" destructive onClose={onClose} onSubmit={() => void submit()}>
      <ul className="flex list-disc flex-col gap-1 pl-5 text-sm">
        <li>Your projects, with every version and conversation, and everything we recorded are deleted.</li>
        <li>A paid plan is cancelled.</li>
        <li>This cannot be undone. Signing in again later starts a new, empty account.</li>
      </ul>
      <div className="flex flex-col gap-2">
        <Label htmlFor="delete-email" className="break-all">{`Type ${viewer.email} to confirm`}</Label>
        <Input id="delete-email" inputMode="email" autoComplete="off" autoCapitalize="none" spellCheck={false} value={email} aria-invalid={problem !== undefined && !matches} disabled={busy} onChange={(event) => {
          setEmail(event.target.value)
          setProblem(undefined)
        }} />
      </div>
    </FormDialog>
  )
}

export function Settings({ runtime, viewer }: { readonly runtime: AppRuntime; readonly viewer: Viewer }) {
  const [deleting, setDeleting] = useState(false)
  return (
    <div className="mx-auto flex w-full max-w-2xl flex-col gap-8">
      <h1 className="text-2xl font-semibold tracking-tight">Settings</h1>
      <ul aria-label="What you see" className={list}>
        <Row label="Theme"><ThemePicker /></Row>
        <AdvancedSwitch runtime={runtime} viewer={viewer} />
      </ul>
      <AdvancedFailed runtime={runtime} />
      <section aria-labelledby="signing-in" className="flex flex-col gap-3">
        <h2 id="signing-in" className="text-lg font-semibold tracking-tight">Signing in</h2>
        <Passkeys runtime={runtime} viewer={viewer} />
        <Devices runtime={runtime} viewer={viewer} />
      </section>
      <section aria-labelledby="your-work" className="flex flex-col gap-3">
        <h2 id="your-work" className="text-lg font-semibold tracking-tight">Your work</h2>
        <ul className={list}>
          <Row label="Download a copy" note="The design and stories of every project you own."><DownloadCopy runtime={runtime} viewer={viewer} /></Row>
          <Row label="Activity record" note="Up to 12 months of account or team activity, as JSON."><DownloadActivity key={viewer.id} runtime={runtime} viewer={viewer} /></Row>
        </ul>
        <h3 className="font-medium">Who has opened your records</h3>
        <StaffReads runtime={runtime} viewer={viewer} />
      </section>
      <div><Button variant="ghost" className="text-destructive" onClick={() => setDeleting(true)}>Delete account</Button></div>
      {deleting ? <DeleteAccount runtime={runtime} viewer={viewer} onClose={() => setDeleting(false)} /> : null}
    </div>
  )
}
