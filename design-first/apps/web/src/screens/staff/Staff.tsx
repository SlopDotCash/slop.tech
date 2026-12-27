// spec/web/index.md, "Story: Look after slop.tech as staff"; spec/web/index.md, "Staff open a person, a project or the records of a send or a build only once they name a reason, and each opening is recorded once"; spec/identity/index.md, "Story: Answer a support question"; spec/identity/index.md, "Story: Suspend an account"; spec/models/index.md, "Story: Read a call's record"; spec/billing/index.md, "Story: Watch each person's margin"; spec/review/index.md, "Story: Take down what breaks the rules"; spec/hosting/names.md, "Story: Name my app"
import { Alert, Badge, Button, CodeBlock, Dialog, DialogClose, DialogContent, DialogDescription, DialogTitle, EmptyState, Input, Label, Skeleton, Table, TableBody, TableCell, TableHead, TableHeader, TableRow, Textarea, useToast } from "@repo/ui"
import { ids, isAppName, type OrgId, ownerOfSpace, type PersonId, type ProjectId, sendTrace, spaceOf } from "@vc/kit"
import type { Effect } from "effect"
import { type FormEvent, type ReactNode, useRef, useState } from "react"
import { roomCentsAMonth } from "../../../gen/billing.ts"
import { debitOf, plans, type Plan } from "../../../gen/billing__prices.ts"
import type { Stage, StepState, Why } from "../../../gen/builds.ts"
import type { Phase } from "../../../gen/chat.ts"
import { type AccountAct, accountAct, domainSaid, hostedAct, linkAct, type MarginTone, type PartAct, recordOpens, type ReserveSaid, reserveSaid, sendsOf, toneOf } from "../../../gen/web.effect.vibe"
import { type Audience, shareOf } from "../../../gen/review.ts"
import { chatReceipts } from "../../chat.vibe"
import { Link } from "../../Link.tsx"
import type { NotLoaded } from "../../lists.vibe"
import { useLive } from "../../live.ts"
import { navigate } from "../../location.ts"
import { type StaffPage, type StaffTab, staffTabs, to } from "../../routes.ts"
import { attempt } from "../../run.ts"
import type { AppRuntime, AppServices } from "../../runtime.vibe"
import type { Viewer } from "../../session.vibe"
import { Paused } from "../../shell/Shell.tsx"
import { LoadFailed } from "../../shell/Notices.tsx"
import { activityNow, appNamed, type BuildRow, buildsOf, buildsTraced, type CallRow, callRecord, callsOf, failuresOf, found, type Found, freeName, type HelperLog, helperLogsOf, type HostedPart, type LinkPart, marginsOf, namesNow, openSupport, ownSpaceOf, personFound, placeOfDomain, plansCost, projectFound, type RoomRow, roomsCost, projectSeen, projectsOf, putBackHosted, putBackLink, reinstate, type ReportRow, reportsOf, reserveName, sendOf, staffAccess, staffAccountOf, type SupportSeen, suspend, takeDownHosted, takeDownLink } from "../../staff.vibe"
import { Refused } from "../../transport.vibe"
import { priceText } from "../account/words.ts"
import { domainWords, pointAmount, turnUsage } from "../project/words.ts"

type Act = (program: Effect.Effect<unknown, unknown, AppServices>, done: string) => Promise<boolean>

const money = (cents: number) => `${cents < 0 ? "−" : ""}$${(Math.abs(cents) / 100).toFixed(2)}`
const sizeOf = (bytes: number) => bytes >= 1_000_000_000 ? `${(bytes / 1_000_000_000).toFixed(2)} GB` : bytes >= 1_000_000 ? `${(bytes / 1_000_000).toFixed(1)} MB` : `${Math.ceil(bytes / 1000).toLocaleString("en-US")} KB`
const partSaid: Record<RoomRow["part"], string> = { preview: "Preview", published: "Published" }

const when = (at: number) => new Date(at).toLocaleString("en-US", { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" })

const monthOf = (at: number) => new Date(at).toLocaleDateString("en-US", { month: "long", year: "numeric" })

const toneSaid: Readonly<Record<MarginTone, readonly [string, "success" | "warning" | "danger"]>> = {
  InTheBlack: ["In the black", "success"],
  CloseToCost: ["Close to cost", "warning"],
  LosingMoney: ["Losing money", "danger"],
}

const reserveWords: Readonly<Record<ReserveSaid, string>> = {
  MayReserve: "",
  AlreadyReserved: "That name is reserved already.",
  AnAppHoldsIt: "An app has that name. Take the app down instead.",
  NotAName: "Use letters, digits and single hyphens, as in an address.",
}

const stageSaid: Readonly<Record<Stage, readonly [string, "neutral" | "info" | "success" | "danger"]>> = {
  NotStarted: ["Not started", "neutral"],
  Planning: ["Planning", "info"],
  Building: ["Building", "info"],
  Checking: ["Checking", "info"],
  PreviewReady: ["Ready to preview", "success"],
  Failed: ["Something went wrong", "danger"],
  Stopped: ["Stopped", "neutral"],
  Refused: ["Did not start", "neutral"],
}

const stepSaid: Readonly<Record<StepState, readonly [string, "neutral" | "info" | "success" | "danger"]>> = {
  Waiting: ["Not started", "neutral"],
  Working: ["Working", "info"],
  Repairing: ["Being tidied up", "info"],
  Done: ["Done", "success"],
}

const stoppedAt = (row: BuildRow) => (row.outcome === "Failed" ? (row.log.find((step) => step.state !== "Done")?.title ?? "") : "")

const lineOf = (frame: HelperLog["exec"][number]) => (frame.type === "start" ? `$ ${(frame.cmd ?? []).join(" ")}` : frame.type === "exit" ? `exited with ${frame.exitCode ?? "no code"}` : (frame.data ?? ""))

const whySaid: Readonly<Record<Why, string>> = {
  NoReason: "",
  OutOfCalls: "Out of points",
  NotOnPlan: "Not on their plan",
  Closed: "The project was closed",
  Unplanned: "The plan could not be made",
  Broken: "The app did not build",
  Halted: "Stopped by the person",
}

const isWhy = (why: string): why is Why => Object.hasOwn(whySaid, why)

const whyOf = (why: string) => (isWhy(why) ? whySaid[why] : why)

const phaseSaid: Readonly<Record<Phase, readonly [string, "neutral" | "info" | "success" | "danger"]>> = {
  Queued: ["Waiting", "neutral"],
  Reserving: ["Working", "info"],
  Asked: ["Working", "info"],
  Applying: ["Working", "info"],
  Applied: ["Changed the design", "success"],
  AskedBack: ["Asked a question", "success"],
  Failed: ["Something went wrong", "danger"],
  Stopped: ["Stopped", "neutral"],
  Cancelled: ["Cancelled", "neutral"],
}

const audienceSaid: Readonly<Record<Audience, string>> = { OnlyMe: "Only its people", Invited: "Invited people", Anyone: "Anyone with the link" }

const hostedParts: ReadonlyArray<readonly [HostedPart, string]> = [["ThePreview", "Preview"], ["ThePublished", "Published app"]]

const linkParts: ReadonlyArray<readonly [LinkPart, string]> = [["Design", "Shared design link"], ["AppPreview", "Shared preview link"]]

const reportedSaid: Readonly<Record<ReportRow["part"], string>> = { Design: "The design", AppPreview: "The preview", PublishedApp: "The published app" }

const isPlan = (plan: string): plan is Plan => plans.some((p) => p === plan) || plan === "Builder" || plan === "P20" || plan === "P100" || plan === "P200"

const planSaid = (plan: string) => (isPlan(plan) ? (plan === "Free" ? "Free" : `${priceText(plan)} plan`) : plan)

const seenSaid: Readonly<Record<SupportSeen, string>> = { Account: "Open their account", Project: "Open the project", Record: "Open the records" }

function useAct(runtime: AppRuntime): Act {
  const { toast } = useToast()
  return async (program, done) => {
    const outcome = await attempt(runtime, program)
    if (outcome.kind === "failed") {
      toast({ id: "staff", title: outcome.error instanceof Refused ? outcome.error.reason : "Nothing changed. Try again.", variant: "danger" })
      return false
    }
    toast({ id: "staff", title: done })
    return true
  }
}

function Heading({ title, children }: { readonly title: string; readonly children?: ReactNode }) {
  return (
    <div className="flex flex-wrap items-center gap-3">
      <h1 className="grow text-xl font-semibold tracking-tight break-all">{title}</h1>
      {children}
    </div>
  )
}

function Block({ title, children }: { readonly title: string; readonly children: ReactNode }) {
  return (
    <section aria-label={title} className="flex flex-col gap-2">
      <h2 className="text-sm font-semibold text-muted-foreground">{title}</h2>
      {children}
    </section>
  )
}

function Waiting() {
  return <Skeleton className="h-24 rounded-xl" />
}

const mostShown = 200

const sendsShown = 50

function Unloaded({ why, retry, subject }: { readonly why: NotLoaded | undefined; readonly retry: () => void; readonly subject: string }) {
  if (why?.kind !== "Forbidden") return <LoadFailed why={why} retry={retry} subject={subject} />
  return <Alert variant="warn">{`${subject} did not load: this opening does not reach it. Open it again from Find, with why.`}</Alert>
}

function Cut({ shown, what }: { readonly shown: number; readonly what: string }) {
  return shown < mostShown ? null : <p className="text-xs text-muted-foreground">{`Only the first ${mostShown} ${what} are shown.`}</p>
}

const inProgress = (phase: Phase) => phase === "Reserving" || phase === "Asked" || phase === "Applying"

function usedSaid(turn: { readonly phase: Phase; readonly calls: ReadonlyArray<string> }, calls: ReadonlyArray<CallRow>) {
  if (inProgress(turn.phase)) return "In progress"
  let total = 0
  for (const call of turn.calls) {
    const cost = calls.find((row) => row.call === call)?.data.usage?.buyerCostMicro
    if (cost === undefined) return "Cost pending"
    total += debitOf("SurplusChat", cost)
  }
  return pointAmount(total)
}

function Builds({ rows, opening, label, empty, inProject = false }: { readonly rows: ReadonlyArray<BuildRow>; readonly opening: string; readonly label: string; readonly empty: string; readonly inProject?: boolean }) {
  if (rows.length === 0) return <p className="text-sm text-muted-foreground">{empty}</p>
  const stops = rows.some((row) => stoppedAt(row) !== "")
  return (
    <>
      <Table aria-label={label}>
        <TableHeader><TableRow><TableHead>When</TableHead>{inProject ? null : <TableHead>Project</TableHead>}<TableHead>Build</TableHead><TableHead>Whose</TableHead><TableHead>Outcome</TableHead><TableHead>Why</TableHead>{stops ? <TableHead>Stopped at</TableHead> : null}</TableRow></TableHeader>
        <TableBody>
          {rows.map((row) => {
            const [word, tone] = stageSaid[row.outcome]
            return (
              <TableRow key={row.entry}>
                <TableCell className="whitespace-nowrap">{when(row.at)}</TableCell>
                {inProject ? null : <TableCell><Link to={to.staffProject(row.org, row.project, opening)}>{row.name || "A project"}</Link></TableCell>}
                <TableCell><Link to={to.staffRecord(row.trace, row.org, row.project)} className="font-mono text-xs">{row.trace}</Link></TableCell>
                <TableCell>{row.whoName || "Someone"}</TableCell>
                <TableCell><Badge variant={tone}>{word}</Badge></TableCell>
                <TableCell>{whyOf(row.why)}</TableCell>
                {stops ? <TableCell>{stoppedAt(row)}</TableCell> : null}
              </TableRow>
            )
          })}
        </TableBody>
      </Table>
      <Cut shown={rows.length} what="builds, newest first," />
    </>
  )
}

type Lookup = { readonly kind: "go"; readonly to: string } | { readonly kind: "many"; readonly rows: ReadonlyArray<Found & { readonly trace?: string }> } | { readonly kind: "none" } | { readonly kind: "unread" }

const placeOfFound = (row: Found & { readonly trace?: string }) => (row.kind === "Person" ? to.staffPerson(row.person) : row.trace === undefined ? to.staffProject(row.org, row.project) : to.staffRecord(row.trace, row.org, row.project))

function Find({ runtime }: { readonly runtime: AppRuntime }) {
  const [asked, setAsked] = useState("")
  const [busy, setBusy] = useState(false)
  const [seen, setSeen] = useState<Lookup | undefined>(undefined)
  const requestRef = useRef(0)
  const lookUp = async (text: string): Promise<Lookup> => {
    const said = text.trim()
    const [first = "", second = "", ...rest] = said.split("/")
    const person = ids.parse("PersonId", said)
    if (person !== undefined) {
      const rows = await attempt(runtime, found(person))
      if (rows.kind !== "ok") return { kind: "unread" }
      return rows.value.some((row) => row.kind === "Person" && row.person === person) ? { kind: "go", to: to.staffPerson(person) } : { kind: "none" }
    }
    const placed = ids.parse("OrgId", first) === undefined ? undefined : ids.parse("ProjectId", second)
    if (placed !== undefined) {
      const rows = await attempt(runtime, found(placed))
      if (rows.kind !== "ok") return { kind: "unread" }
      return rows.value.some((row) => row.org === first && row.project === placed) ? { kind: "go", to: rest.length === 0 ? to.staffProject(first, placed) : to.staffRecord(rest.join("/"), first, placed) } : { kind: "none" }
    }
    const project = ids.parse("ProjectId", first)
    if (project !== undefined) {
      const rows = await attempt(runtime, found(project))
      if (rows.kind !== "ok") return { kind: "unread" }
      const matches = rows.value.filter((each) => each.project === project)
      const destinations = second === "" ? matches : matches.map((row) => ({ ...row, trace: said }))
      const [one] = destinations
      return one === undefined ? { kind: "none" } : destinations.length === 1 ? { kind: "go", to: placeOfFound(one) } : { kind: "many", rows: destinations }
    }
    if (/^build-\d+$/.test(said)) {
      const builds = await attempt(runtime, buildsTraced(said))
      if (builds.kind !== "ok") return { kind: "unread" }
      const places = builds.value.map((row) => ({ kind: "Project" as const, person: "", name: `${row.name || "A project"}, ${row.trace}`, email: "", org: row.org, project: row.project, trace: row.trace }))
      const [one] = places
      return places.length === 0 ? { kind: "none" } : places.length === 1 && one !== undefined ? { kind: "go", to: to.staffRecord(one.trace, one.org, one.project) } : { kind: "many", rows: places }
    }
    const host = said.toLowerCase()
    const label = host.endsWith(".slop.tech") ? host.slice(0, -".slop.tech".length).replace(/--preview$/, "") : undefined
    if (label !== undefined) {
      const app = await attempt(runtime, appNamed(label))
      if (app.kind !== "ok") return { kind: "unread" }
      return app.value !== undefined ? { kind: "go", to: to.staffProject(app.value[0], app.value[1]) } : { kind: "none" }
    }
    if (host.includes(".") && !host.includes("@") && !host.includes(" ")) {
      const app = await attempt(runtime, placeOfDomain(host))
      if (app.kind !== "ok") return { kind: "unread" }
      if (app.value !== undefined) return { kind: "go", to: to.staffProject(app.value[0], app.value[1]) }
    }
    const rows = await attempt(runtime, found(said))
    if (rows.kind !== "ok") return { kind: "unread" }
    if (rows.value.length === 0) return { kind: "none" }
    const [only] = rows.value
    return rows.value.length === 1 && only !== undefined ? { kind: "go", to: placeOfFound(only) } : { kind: "many", rows: rows.value }
  }
  const submit = async (event: FormEvent) => {
    event.preventDefault()
    if (busy || asked.trim() === "") return
    const form = event.currentTarget
    const request = ++requestRef.current
    setBusy(true)
    setSeen(undefined)
    const lookup = await lookUp(asked).catch((): Lookup => ({ kind: "unread" }))
    if (!form.isConnected || request !== requestRef.current) return
    setBusy(false)
    if (lookup.kind === "go") return navigate(lookup.to)
    setSeen(lookup)
  }
  return (
    <div className="flex flex-col gap-4">
      <Heading title="Find" />
      <form onSubmit={(event) => void submit(event)} className="flex flex-wrap items-end gap-2">
        <span className="flex grow flex-col gap-1">
          <Label htmlFor="staff-find">A person or a project</Label>
          <Input id="staff-find" value={asked} invalid={seen?.kind === "none" || seen?.kind === "unread"} onChange={(event) => { requestRef.current++; setBusy(false); setAsked(event.target.value); setSeen(undefined) }} placeholder="An email, a name, plantshop.slop.tech, a domain or an id" autoComplete="off" />
        </span>
        <Button type="submit" loading={busy} disabled={busy || asked.trim() === ""}>Find</Button>
      </form>
      {seen?.kind === "none" ? <Alert variant="warn">Nothing matches that. Try their email, their name, the app's address, its domain, an id or a build's trace.</Alert> : null}
      {seen?.kind === "unread" ? <Alert variant="warn">That search did not load. Try again.</Alert> : null}
      {seen?.kind === "many" ? (
        <ul aria-label="Found" className="flex flex-col divide-y divide-border rounded-xl border border-border px-4">
          {seen.rows.map((row) => (
            <li key={`${row.kind}/${row.person}/${row.org}/${row.project}/${row.trace ?? ""}`} className="flex flex-wrap items-center gap-3 py-2">
              <Link to={placeOfFound(row)} className="grow font-medium">{row.name === "" ? row.email || row.person || row.project : row.name}</Link>
              <span className="text-sm text-muted-foreground">{row.kind === "Person" ? row.email : `${row.trace === undefined ? "Project" : "Build"} · ${row.org}/${row.project}`}</span>
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  )
}

function AskWhy({ runtime, org, seen, onOpened, ended = false }: { readonly runtime: AppRuntime; readonly org: string; readonly seen: SupportSeen; readonly onOpened: (opening: string) => string; readonly ended?: boolean }) {
  const { toast } = useToast()
  const [why, setWhy] = useState("")
  const [busy, setBusy] = useState(false)
  const submit = async (event: FormEvent) => {
    event.preventDefault()
    setBusy(true)
    const outcome = await attempt(runtime, openSupport(org, seen, why))
    setBusy(false)
    if (outcome.kind === "failed") return toast({ id: "staff", title: outcome.error instanceof Refused ? outcome.error.reason : "That did not open. Try again.", variant: "danger" })
    navigate(onOpened(outcome.value), { replace: true })
  }
  return (
    <form onSubmit={(event) => void submit(event)} className="flex flex-col gap-2">
      {ended ? <Alert variant="info">The last opening has ended. Say why again to open it.</Alert> : null}
      <Label htmlFor="staff-reason">Why are you opening this?</Label>
      <div role="group" aria-label="Suggested reasons" className="flex flex-wrap gap-2">
        {["Help this person", "Check a failure", "Investigate abuse"].map((reason) => (
          <Button key={reason} type="button" variant="outline" disabled={busy} onClick={() => setWhy(reason)}>{reason}</Button>
        ))}
      </div>
      <Textarea id="staff-reason" value={why} maxLength={500} onChange={(event) => setWhy(event.target.value)} />
      <p className="text-xs text-muted-foreground">The person sees this reason in their Settings, with the day you opened it.</p>
      <Button type="submit" className="self-start" loading={busy} disabled={busy || !recordOpens(why.trim())}>{seenSaid[seen]}</Button>
    </form>
  )
}

function SuspendDialog({ act, person, onClose }: { readonly act: Act; readonly person: PersonId; readonly onClose: () => void }) {
  const [why, setWhy] = useState("")
  const [busy, setBusy] = useState(false)
  const submit = async (event: FormEvent) => {
    event.preventDefault()
    setBusy(true)
    const done = await act(suspend(person, why), "Suspended")
    setBusy(false)
    if (done) onClose()
  }
  return (
    <Dialog open onOpenChange={(next) => (next ? undefined : onClose())}>
      <DialogContent>
        <DialogTitle>Suspend this account?</DialogTitle>
        <DialogDescription>Nothing new starts for them until you reinstate them: no sends, builds, publishing or domain changes. Their published apps stay up; take one down from its project page.</DialogDescription>
        <form className="flex flex-col gap-3" onSubmit={(event) => void submit(event)}>
          <Label htmlFor="suspend-why">Why</Label>
          <Textarea id="suspend-why" value={why} maxLength={500} onChange={(event) => setWhy(event.target.value)} />
          <p className="text-xs text-muted-foreground">They are told this on every page while their account is paused.</p>
          <div className="flex justify-end gap-2">
            <DialogClose asChild><Button type="button" variant="ghost">Cancel</Button></DialogClose>
            <Button type="submit" variant="destructive" loading={busy} disabled={busy || why.trim() === ""}>Suspend account</Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  )
}

function AccountButton({ act, person, own }: { readonly act: Act; readonly person: PersonId; readonly own: AccountAct }) {
  const [busy, setBusy] = useState(false)
  const [asking, setAsking] = useState(false)
  const back = async () => {
    setBusy(true)
    await act(reinstate(person), "Reinstated")
    setBusy(false)
  }
  const buttons: Readonly<Record<AccountAct, ReactNode>> = {
    SuspendIt: <Button variant="outline" className="text-destructive" onClick={() => setAsking(true)}>Suspend account</Button>,
    ReinstateIt: <Button variant="outline" loading={busy} disabled={busy} onClick={() => void back()}>Reinstate</Button>,
    NoAccountAct: null,
  }
  return (
    <>
      {buttons[own]}
      {asking ? <SuspendDialog act={act} person={person} onClose={() => setAsking(false)} /> : null}
    </>
  )
}

function Person({ runtime, act, person, opening }: { readonly runtime: AppRuntime; readonly act: Act; readonly person: string; readonly opening: string }) {
  const id = ids.parse("PersonId", person)
  if (id === undefined) return <Alert variant="warn">That is not a person's id.</Alert>
  if (opening === "") {
    return (
      <div className="flex flex-col gap-4">
        <Heading title="Open a person's account" />
        <Subject runtime={runtime} subject={{ person: id }}>
          <AskWhy runtime={runtime} org={spaceOf(id)} seen="Account" onOpened={(made) => to.staffPerson(id, made)} />
        </Subject>
      </div>
    )
  }
  return <PersonOf runtime={runtime} act={act} person={id} opening={opening} />
}

type Subjected = { readonly person: PersonId } | { readonly org: OrgId; readonly project: ProjectId }

function Subject({ runtime, subject, children }: { readonly runtime: AppRuntime; readonly subject: Subjected; readonly children?: ReactNode }) {
  const who = useLive(runtime, `staff/subject/${"person" in subject ? subject.person : `${subject.org}/${subject.project}`}`, () => ("person" in subject ? personFound(subject.person) : projectFound(subject.org, subject.project)))
  if (who.kind === "waiting") return <Waiting />
  if (who.kind === "failed") return <Unloaded why={who.error} retry={who.retry} subject="Who this is" />
  const row = who.value
  if (row === undefined) return <Alert variant="warn">{"person" in subject ? "No one has that id. Find them by their email or name." : "No project has that id. Find it by its name or address."}</Alert>
  return (
    <>
      <p className="-mt-2 text-sm break-all">{row.kind === "Person" ? `${row.name || row.email} · ${row.email}` : row.name}</p>
      {children}
    </>
  )
}

function PersonOf({ runtime, act, person, opening }: { readonly runtime: AppRuntime; readonly act: Act; readonly person: PersonId; readonly opening: string }) {
  const own = spaceOf(person)
  const who = useLive(runtime, `staff/who/${person}`, () => personFound(person))
  const account = useLive(runtime, `staff/account/${person}/${opening}`, () => staffAccountOf(person))
  const space = useLive(runtime, `staff/own/${person}/${opening}`, () => ownSpaceOf(person))
  const margins = useLive(runtime, `staff/margins/${person}`, () => marginsOf(person))
  const projects = useLive(runtime, `staff/projects/${person}/${opening}`, () => projectsOf(person))
  const builds = useLive(runtime, `staff/builds/${own}/${opening}`, () => buildsOf(own, ""))
  const org = space.kind === "value" ? space.value : undefined
  const named = who.kind === "value" ? who.value : undefined
  if (account.kind === "failed" && account.error?.kind === "Forbidden") {
    return (
      <div className="flex flex-col gap-4">
        <Heading title="Open a person's account" />
        <Subject runtime={runtime} subject={{ person }}>
          <AskWhy runtime={runtime} org={own} seen="Account" ended onOpened={(made) => to.staffPerson(person, made)} />
        </Subject>
      </div>
    )
  }
  return (
    <div className="flex flex-col gap-6">
      <Heading title={named === undefined ? person : named.name || named.email}>
        {org?.suspended === true ? <Badge variant="danger" dot>Suspended</Badge> : null}
        {org === undefined ? null : <AccountButton act={act} person={person} own={accountAct(org)} />}
      </Heading>
      <p className="-mt-4 text-sm text-muted-foreground break-all">{named === undefined ? person : `${named.email} · ${person}`}</p>
      {org?.suspended === true && org.pausedFor !== "" ? <Alert variant="warn">{`Paused: ${org.pausedFor}`}</Alert> : null}
      <Block title="Plan">
        {account.kind === "failed" ? <Unloaded why={account.error} retry={account.retry} subject="The plan" /> : account.kind === "waiting" ? <Waiting /> : (
          <>
            <p>{`${planSaid(account.value.account.plan)}. ${pointAmount(account.value.account.used)} used.`}</p>
            {account.value.account.orders.filter((order) => order.stage === "Unrefunded").map((order) => (
              <Alert key={order.id} variant="warn">{`Stripe refused to refund $${(order.amount / 100).toFixed(2)} paid for ${order.name}. Refund payment ${order.payment} in Stripe's dashboard.`}</Alert>
            ))}
          </>
        )}
      </Block>
      <Block title="Paid against cost">
        {margins.kind === "failed" ? <Unloaded why={margins.error} retry={margins.retry} subject="Their months" /> : margins.kind === "waiting" ? <Waiting /> : margins.value.length === 0 ? <p className="text-sm text-muted-foreground">No months yet.</p> : (
          <ul className="flex flex-col gap-1">
            {margins.value.map((row) => {
              const [word, tone] = (row.pendingCost ? ["Pending receipts", "neutral"] as const : toneSaid[toneOf({ revenue: row.revenueCents, cost: row.costCents })])
              return <li key={row.period} className="flex flex-wrap items-center gap-3 text-sm"><span className="grow">{`${monthOf(row.startsAt)}: paid ${money(row.revenueCents)}, cost ${row.pendingCost ? "Pending" : money(row.costCents)}`}</span><Badge variant={tone}>{word}</Badge></li>
            })}
          </ul>
        )}
      </Block>
      <Block title="Projects">
        {projects.kind === "failed" ? <Unloaded why={projects.error} retry={projects.retry} subject="Their projects" /> : projects.kind === "waiting" ? <Waiting /> : projects.value.length === 0 ? <p className="text-sm text-muted-foreground">No projects.</p> : (
          <ul aria-label="Their projects" className="flex flex-col divide-y divide-border rounded-xl border border-border px-4">
            {projects.value.map((card) => (
              <li key={card.project} className="flex flex-wrap items-center gap-3 py-2">
                <Link to={to.staffProject(card.org, card.project, card.org === own ? opening : "")} className="grow font-medium">{card.name}</Link>
                <span className="text-sm text-muted-foreground">{card.org === own ? "Their own" : "In a team"}</span>
              </li>
            ))}
          </ul>
        )}
      </Block>
      <Block title="Builds">
        {builds.kind === "failed" ? <Unloaded why={builds.error} retry={builds.retry} subject="Their builds" /> : builds.kind === "waiting" ? <Waiting /> : <Builds rows={builds.value} opening={opening} label="Their builds" empty="No builds yet." />}
      </Block>
    </div>
  )
}

function TakeDown({ act, label, state, offer, down, onDown, onBack }: { readonly act: Act; readonly label: string; readonly state: string; readonly offer: PartAct; readonly down: string; readonly onDown: (why: string) => Effect.Effect<unknown, unknown, AppServices>; readonly onBack: () => Effect.Effect<unknown, unknown, AppServices> }) {
  const [why, setWhy] = useState("")
  const [asking, setAsking] = useState(false)
  const [busy, setBusy] = useState(false)
  const id = `why-${label.replace(/\s+/g, "-")}`
  const confirm = async () => {
    setBusy(true)
    const done = await act(onDown(why), `${label} taken down`)
    setBusy(false)
    setAsking(false)
    if (done) setWhy("")
  }
  return (
    <li className="flex flex-col gap-2 py-3">
      <span className="flex flex-wrap items-center gap-3">
        <span className="flex grow flex-col"><strong>{label}</strong><span className="text-sm text-muted-foreground wrap-anywhere">{state}</span></span>
        {down !== "" ? <Badge variant="danger">{`Taken down: ${down}`}</Badge> : offer === "NothingUp" ? <span className="text-sm text-muted-foreground">Nothing up</span> : null}
        {offer === "PutItBack" ? <Button size="sm" variant="outline" onClick={() => void act(onBack(), `${label} put back`)}>Put back</Button> : null}
      </span>
      {offer === "TakeItDown" ? (
        <span className="flex flex-wrap items-end gap-2">
          <span className="flex grow flex-col gap-1">
            <Label htmlFor={id}>{`What the ${label.toLowerCase()}'s owner is told`}</Label>
            <Input id={id} value={why} onChange={(event) => setWhy(event.target.value)} autoComplete="off" />
          </span>
          <Button size="sm" variant="outline" className="text-destructive" disabled={why.trim() === ""} onClick={() => setAsking(true)}>Take down</Button>
        </span>
      ) : null}
      {asking ? (
        <Dialog open onOpenChange={(next) => (next ? undefined : setAsking(false))}>
          <DialogContent>
            <DialogTitle>{`Take down the ${label.toLowerCase()}?`}</DialogTitle>
            <DialogDescription>{`Nobody can open it until you put it back. Its owner is told: ${why.trim()}`}</DialogDescription>
            <div className="flex justify-end gap-2">
              <DialogClose asChild><Button type="button" variant="ghost">Cancel</Button></DialogClose>
              <Button variant="destructive" loading={busy} disabled={busy} onClick={() => void confirm()}>Take down</Button>
            </div>
          </DialogContent>
        </Dialog>
      ) : null}
    </li>
  )
}

function Project({ runtime, act, org, project, opening }: { readonly runtime: AppRuntime; readonly act: Act; readonly org: string; readonly project: string; readonly opening: string }) {
  const o = ids.parse("OrgId", org)
  const p = ids.parse("ProjectId", project)
  if (o === undefined || p === undefined) return <Alert variant="warn">That is not a project's place.</Alert>
  if (opening === "") {
    return (
      <div className="flex flex-col gap-4">
        <Heading title="Open a project" />
        <Subject runtime={runtime} subject={{ org: o, project: p }}>
          <AskWhy runtime={runtime} org={o} seen="Project" onOpened={(made) => to.staffProject(o, p, made)} />
        </Subject>
      </div>
    )
  }
  return <ProjectOf runtime={runtime} act={act} org={o} project={p} opening={opening} />
}

function ProjectOf({ runtime, act, org, project, opening }: { readonly runtime: AppRuntime; readonly act: Act; readonly org: OrgId; readonly project: ProjectId; readonly opening: string }) {
  const seen = useLive(runtime, `staff/project/${org}/${project}/${opening}`, () => projectSeen(org, project))
  const named = useLive(runtime, `staff/named/${org}/${project}`, () => projectFound(org, project))
  const payer = ownerOfSpace(org)
  const owner = useLive(runtime, `staff/who/${payer}`, () => personFound(payer))
  const billing = useLive(runtime, `staff/account/${payer}/${opening}`, () => staffAccountOf(payer))
  const builds = useLive(runtime, `staff/builds/${org}/${project}/${opening}`, () => buildsOf(org, project))
  const reports = useLive(runtime, `staff/reports/${org}/${project}/${opening}`, () => reportsOf(org, project))
  if (seen.kind === "failed" && seen.error?.kind === "Forbidden") {
    return (
      <div className="flex flex-col gap-4">
        <Heading title="Open a project" />
        <Subject runtime={runtime} subject={{ org, project }}>
          <AskWhy runtime={runtime} org={org} seen="Project" ended onOpened={(made) => to.staffProject(org, project, made)} />
        </Subject>
      </div>
    )
  }
  if (seen.kind === "failed") return <Unloaded why={seen.error} retry={seen.retry} subject="The project" />
  if (seen.kind === "waiting") return <Waiting />
  const { builds: now, app, sharing, addresses, domain: held, conversation } = seen.value
  const domain = held.domain
  const receipt = chatReceipts(billing.kind === "value" ? billing.value.account : undefined, org, project)
  const allSends = sendsOf(conversation)
  const sends = allSends.toReversed().slice(0, sendsShown)
  const current = now.current
  const person = owner.kind === "value" ? owner.value : undefined
  return (
    <div className="flex flex-col gap-6">
      <Heading title={named.kind === "value" && named.value !== undefined ? named.value.name : project} />
      <dl className="-mt-2 grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 text-sm">
        <dt className="text-muted-foreground">Owner</dt>
        <dd>{person === undefined ? "A team" : <Link to={to.staffPerson(person.person, spaceOf(ids.parse("PersonId", person.person) ?? ownerOfSpace(org)) === org ? opening : "")}>{person.name || person.email}</Link>}</dd>
        <dt className="text-muted-foreground">Preview</dt>
        <dd className="break-all">{addresses === undefined ? "No address yet" : addresses.preview}</dd>
        <dt className="text-muted-foreground">Published</dt>
        <dd className="break-all">{addresses === undefined ? "No address yet" : addresses.published}</dd>
        <dt className="text-muted-foreground">Domain</dt>
        <dd className="flex flex-col break-all">
          <span>{domain.standing === "NoDomain" ? "No domain" : `${domain.host} · ${domainWords[domainSaid(domain, app)][0]}`}</span>
          {domain.standing === "NeedsAttention" && held.whatToDo !== "" ? <span className="text-muted-foreground">{held.whatToDo}</span> : null}
          {held.record === undefined || domain.standing === "NoDomain" ? null : <span className="text-muted-foreground">{`The record: ${held.record.type}, name ${held.record.name}, pointing to ${held.record.value}`}</span>}
          {held.forward === undefined ? null : <span className="text-muted-foreground">{`Then forward ${held.forward.from} to https://${held.forward.to}, under Forwarding or Redirect where the domain is managed`}</span>}
        </dd>
        <dt className="text-muted-foreground">Place</dt>
        <dd className="font-mono text-xs break-all">{`${org}/${project}`}</dd>
      </dl>
      <Block title="Builds">
        {current.number === 0 ? <p className="text-sm">No builds yet.</p> : <p className="text-sm">{`Build ${current.number}: ${stageSaid[current.stage][0].toLowerCase()}.`}</p>}
        {builds.kind === "failed" ? <Unloaded why={builds.error} retry={builds.retry} subject="Builds" /> : builds.kind === "waiting" ? <Waiting /> : <Builds rows={builds.value} opening={opening} label="Builds of this project" empty="No builds yet." inProject />}
      </Block>
      <Block title="Sends">
        {sends.length === 0 ? <p className="text-sm text-muted-foreground">No sends yet.</p> : (
          <Table aria-label="Sends of this project">
            <TableHeader><TableRow><TableHead>Send</TableHead><TableHead>Who</TableHead><TableHead>Size</TableHead><TableHead>Outcome</TableHead><TableHead>Points used</TableHead><TableHead>Model requests</TableHead></TableRow></TableHeader>
            <TableBody>
              {sends.map((turn) => {
                const [word, tone] = phaseSaid[turn.phase]
                const trace = sendTrace(project, turn.id)
                const sender = ids.parse("PersonId", turn.who)
                return (
                  <TableRow key={turn.id}>
                    <TableCell><Link to={to.staffRecord(trace, org, project)} className="font-mono text-xs">{trace}</Link></TableCell>
                    <TableCell>{sender === undefined ? "Someone" : <Link to={to.staffPerson(sender)}>{sender === ownerOfSpace(org) ? "The owner" : "A teammate"}</Link>}</TableCell>
                    <TableCell>{turn.modelSize}</TableCell>
                    <TableCell><Badge variant={tone}>{word}</Badge></TableCell>
                    <TableCell className="tabular-nums">{inProgress(turn.phase) ? "In progress" : turn.who === payer && billing.kind === "value" ? turnUsage(receipt, turn, payer) : <Link to={to.staffRecord(trace, org, project)}>See record</Link>}</TableCell>
                    <TableCell className="tabular-nums">{turn.calls.length}</TableCell>
                  </TableRow>
                )
              })}
            </TableBody>
          </Table>
        )}
        {allSends.length > sendsShown ? <p className="text-xs text-muted-foreground">{`The newest ${sendsShown} of ${allSends.length} sends are shown. Find an older one by its trace.`}</p> : null}
      </Block>
      <Block title="What is up">
        <ul className="flex flex-col divide-y divide-border rounded-xl border border-border px-4">
          {hostedParts.map(([part, label]) => (
            <TakeDown key={part} act={act} label={label} state={(part === "ThePreview" ? app.preview : app.published) > 0 ? `Version ${part === "ThePreview" ? app.preview : app.published}` : "None yet"} offer={hostedAct(app, part)} down={part === "ThePreview" ? app.previewDown : app.publishedDown} onDown={(why) => takeDownHosted(org, project, part, why)} onBack={() => putBackHosted(org, project, part)} />
          ))}
          {linkParts.map(([part, label]) => (
            <TakeDown key={part} act={act} label={label} state={audienceSaid[shareOf(sharing, part).audience]} offer={linkAct(sharing, part)} down={shareOf(sharing, part).takenDown} onDown={(why) => takeDownLink(org, project, part, why)} onBack={() => putBackLink(org, project, part)} />
          ))}
        </ul>
      </Block>
      <Block title="Reports">
        {reports.kind === "value" ? (
          reports.value.length === 0 ? <p className="text-sm text-muted-foreground">No reports.</p> : (
            <ul className="flex flex-col gap-1 text-sm">
              {reports.value.map((row) => <li key={row.entry}>{`${when(row.at)}, ${reportedSaid[row.part].toLowerCase()}: ${row.why}`}</li>)}
            </ul>
          )
        ) : reports.kind === "waiting" ? <Waiting /> : <Unloaded why={reports.error} retry={reports.retry} subject="Reports" />}
      </Block>
    </div>
  )
}

function CallRecordOf({ runtime, row }: { readonly runtime: AppRuntime; readonly row: CallRow }) {
  const { toast } = useToast()
  const [record, setRecord] = useState<string | undefined>(undefined)
  const open = async () => {
    const outcome = await attempt(runtime, callRecord(row.call, row.org, row.project))
    if (outcome.kind === "failed") return toast({ id: "staff", title: outcome.error?.reason ?? "That record did not load. Try again.", variant: "danger" })
    setRecord(JSON.stringify(outcome.value.record ?? outcome.value.whole ?? {}, null, 2))
  }
  const usage = row.data.usage
  return (
    <li className="flex flex-col gap-2 py-3">
      <span className="flex flex-wrap items-center gap-3 text-sm">
        <span className="grow font-mono text-xs">{row.call}</span>
        <span>{row.size}</span>
        <span className="tabular-nums">{usage === undefined ? "No usage" : `${usage.input.toLocaleString("en-US")} in, ${usage.output.toLocaleString("en-US")} out · ${usage.buyerCostMicro === undefined ? "Cost pending" : pointAmount(debitOf(row.trace.startsWith("build-") ? "SurplusBuild" : "SurplusChat", usage.buyerCostMicro))}`}</span>
        <Badge variant={row.phase === "Answered" ? "success" : row.phase === "Failed" ? "danger" : "neutral"}>{row.phase}</Badge>
        <span className="text-muted-foreground">{when(row.openedAt)}</span>
        {record === undefined ? <Button size="sm" variant="outline" onClick={() => void open()}>{`Open ${row.call}`}</Button> : null}
      </span>
      {record === undefined ? null : <CodeBlock code={record} language="json" wrap aria-label={`What ${row.call} asked and answered`} />}
    </li>
  )
}

function BuildLog({ runtime, row }: { readonly runtime: AppRuntime; readonly row: BuildRow }) {
  const { toast } = useToast()
  const [runs, setRuns] = useState<ReadonlyArray<HelperLog> | undefined>(undefined)
  const open = async () => {
    const outcome = await attempt(runtime, helperLogsOf(row.trace, row.org, row.project))
    if (outcome.kind === "failed") return toast({ id: "staff", title: outcome.error?.reason ?? "Those logs did not load. Try again.", variant: "danger" })
    setRuns(outcome.value)
  }
  return (
    <section aria-label="Log" className="flex flex-col gap-2">
      <h3 className="text-sm font-medium">Log</h3>
      {row.log.length === 0 ? <p className="text-sm text-muted-foreground">No steps were planned.</p> : (
        <ol className="flex flex-col gap-1 text-sm">
          {row.log.map((step) => (
            <li key={step.task} className="flex flex-wrap items-center gap-2">
              <span>{`${step.task + 1}. ${step.title}`}</span>
              <Badge variant={stepSaid[step.state][1]}>{stepSaid[step.state][0]}</Badge>
            </li>
          ))}
        </ol>
      )}
      {row.failing === "" ? null : <p className="text-sm">{`Last failing check: ${row.failing}`}</p>}
      {runs === undefined ? <Button size="sm" variant="outline" className="self-start" onClick={() => void open()}>Open the helpers' logs</Button> : runs.length === 0 ? <p className="text-sm text-muted-foreground">No helper kept a log for this build.</p> : runs.map((run) => {
        const said = `Step ${run.task + 1}, try ${run.attempt + 1}`
        const refused = run.egress.filter((reached) => !reached.allowed).map((reached) => reached.host)
        return (
          <div key={`${run.task}/${run.attempt}/${run.run}`} className="flex flex-col gap-1">
            <p className="text-sm font-medium">{said}</p>
            <CodeBlock code={run.exec.map(lineOf).join("\n") || "Nothing was run."} wrap aria-label={`What the helper ran in ${said.toLowerCase()}`} />
            <p className="text-xs text-muted-foreground">{refused.length === 0 ? `Reached ${run.egress.length} addresses, none refused.` : `Refused: ${refused.join(", ")}.`}</p>
          </div>
        )
      })}
    </section>
  )
}

function Records({ runtime, trace, org, project, opening }: { readonly runtime: AppRuntime; readonly trace: string; readonly org: string; readonly project: string; readonly opening: string }) {
  const o = ids.parse("OrgId", org)
  const p = ids.parse("ProjectId", project)
  if (o === undefined || p === undefined) return <Alert variant="warn">Find the project first, then open its build or send from there.</Alert>
  return (
    <div className="flex flex-col gap-4">
      <Heading title={`Records of ${trace}`} />
      <Subject runtime={runtime} subject={{ org: o, project: p }}>
        <Link to={to.staffProject(o, p, opening)} className="self-start text-sm">The project</Link>
        {opening === "" ? <AskWhy runtime={runtime} org={o} seen="Record" onOpened={(made) => to.staffRecord(trace, o, p, made)} /> : <RecordsOf runtime={runtime} trace={trace} org={o} project={p} opening={opening} />}
      </Subject>
    </div>
  )
}

const turnOf = (trace: string, project: string) => {
  const [of = "", turn = ""] = trace.split("/turn-")
  const id = Number(turn)
  return of === project && Number.isSafeInteger(id) && id > 0 && trace === sendTrace(project, id) ? id : undefined
}

function SendOf({ runtime, org, project, turn, opening, calls }: { readonly runtime: AppRuntime; readonly org: OrgId; readonly project: ProjectId; readonly turn: number; readonly opening: string; readonly calls: ReadonlyArray<CallRow> }) {
  const send = useLive(runtime, `staff/send/${org}/${project}/${turn}/${opening}`, () => sendOf(org, project, turn))
  if (send.kind !== "value" || send.value === undefined) return null
  const [word, tone] = phaseSaid[send.value.phase]
  const sender = ids.parse("PersonId", send.value.who)
  return (
    <p className="flex flex-wrap items-center gap-2 text-sm">
      <Badge variant={tone}>{word}</Badge>
      <span>{`${send.value.modelSize}, points used: ${usedSaid(send.value, calls)}. Sent by`}</span>
      {sender === undefined ? <span>someone</span> : <Link to={to.staffPerson(sender)}>{sender === ownerOfSpace(org) ? "the owner" : "a teammate"}</Link>}
    </p>
  )
}

function RecordsOf({ runtime, trace, org, project, opening }: { readonly runtime: AppRuntime; readonly trace: string; readonly org: OrgId; readonly project: ProjectId; readonly opening: string }) {
  const build = useLive(runtime, `staff/build/${org}/${project}/${trace}/${opening}`, () => buildsOf(org, project, trace))
  const calls = useLive(runtime, `staff/calls/${org}/${project}/${trace}/${opening}`, () => callsOf(trace, org, project))
  const ended = build.kind === "value" ? build.value[0] : undefined
  const turn = turnOf(trace, project)
  if (calls.kind === "failed" && calls.error?.kind === "Forbidden") return <AskWhy runtime={runtime} org={org} seen="Record" ended onOpened={(made) => to.staffRecord(trace, org, project, made)} />
  return (
    <>
      {turn === undefined ? null : <SendOf runtime={runtime} org={org} project={project} turn={turn} opening={opening} calls={calls.kind === "value" ? calls.value : []} />}
      {ended === undefined ? null : (
        <p className="flex flex-wrap items-center gap-2 text-sm">
          <Badge variant={stageSaid[ended.outcome][1]}>{stageSaid[ended.outcome][0]}</Badge>
          <span>{`${when(ended.at)}${ended.whoName === "" ? "" : `, by ${ended.whoName}`}${whyOf(ended.why) === "" ? "" : `: ${whyOf(ended.why)}`}`}</span>
        </p>
      )}
      {ended === undefined ? null : <BuildLog runtime={runtime} row={ended} />}
      {calls.kind === "failed" ? <Unloaded why={calls.error} retry={calls.retry} subject="The records" /> : calls.kind === "waiting" ? <Waiting /> : calls.value.length === 0 ? <p className="text-muted-foreground">No calls for that trace.</p> : (
        <ul aria-label="Calls" className="flex flex-col divide-y divide-border">
          {calls.value.map((row) => <CallRecordOf key={`${row.org}/${row.project}/${row.call}`} runtime={runtime} row={row} />)}
        </ul>
      )}
    </>
  )
}

function Cost({ runtime }: { readonly runtime: AppRuntime }) {
  const plans = useLive(runtime, "staff/plans", () => plansCost)
  const margins = useLive(runtime, "staff/margins/", () => marginsOf(""))
  return (
    <div className="flex flex-col gap-4">
      <Heading title="Cost" />
      <p className="text-sm text-muted-foreground">Each plan's month, then each person's, lowest margin first. Cost is what their model calls cost; what their apps keep is below, apart.</p>
      {plans.kind === "failed" ? <Unloaded why={plans.error} retry={plans.retry} subject="Plans" /> : plans.kind === "waiting" ? <Waiting /> : plans.value.length === 0 ? null : (
        <Table aria-label="By plan">
          <TableHeader><TableRow><TableHead>Plan</TableHead><TableHead>People</TableHead><TableHead>Paid</TableHead><TableHead>Cost</TableHead><TableHead>Margin</TableHead><TableHead /></TableRow></TableHeader>
          <TableBody>
            {plans.value.map((row) => {
              const [word, tone] = (row.pendingCost ? ["Pending receipts", "neutral"] as const : toneSaid[toneOf({ revenue: row.revenueCents, cost: row.costCents })])
              return (
                <TableRow key={row.plan}>
                  <TableCell>{planSaid(row.plan)}</TableCell>
                  <TableCell className="tabular-nums">{row.people.toLocaleString("en-US")}</TableCell>
                  <TableCell className="tabular-nums">{money(row.revenueCents)}</TableCell>
                  <TableCell className="tabular-nums">{row.pendingCost ? "Pending" : money(row.costCents)}</TableCell>
                  <TableCell className="tabular-nums">{row.pendingCost ? "Pending" : money(row.marginCents)}</TableCell>
                  <TableCell><Badge variant={tone}>{word}</Badge></TableCell>
                </TableRow>
              )
            })}
          </TableBody>
        </Table>
      )}
      {margins.kind === "failed" ? <Unloaded why={margins.error} retry={margins.retry} subject="Cost" /> : margins.kind === "waiting" ? <Waiting /> : margins.value.length === 0 ? <EmptyState title="No months yet" /> : (
        <Table aria-label="Paid against cost">
          <TableHeader><TableRow><TableHead>Person</TableHead><TableHead>Month</TableHead><TableHead>Plan</TableHead><TableHead>Paid</TableHead><TableHead>Cost</TableHead><TableHead>Margin</TableHead><TableHead /></TableRow></TableHeader>
          <TableBody>
            {margins.value.map((row) => {
              const [word, tone] = (row.pendingCost ? ["Pending receipts", "neutral"] as const : toneSaid[toneOf({ revenue: row.revenueCents, cost: row.costCents })])
              return (
                <TableRow key={`${row.person}/${row.period}`}>
                  <TableCell><Link to={to.staffPerson(row.person)}>{row.name || row.email || row.person}</Link></TableCell>
                  <TableCell className="whitespace-nowrap">{monthOf(row.startsAt)}</TableCell>
                  <TableCell className="whitespace-nowrap">{planSaid(row.plan)}</TableCell>
                  <TableCell className="tabular-nums">{money(row.revenueCents)}</TableCell>
                  <TableCell className="tabular-nums">{row.pendingCost ? "Pending" : money(row.costCents)}</TableCell>
                  <TableCell className="tabular-nums">{row.pendingCost ? "Pending" : money(row.marginCents)}</TableCell>
                  <TableCell><Badge variant={tone}>{word}</Badge></TableCell>
                </TableRow>
              )
            })}
          </TableBody>
        </Table>
      )}
      {margins.kind === "value" ? <Cut shown={margins.value.length} what="months, lowest margin first," /> : null}
      <Rooms runtime={runtime} />
    </div>
  )
}

function Rooms({ runtime }: { readonly runtime: AppRuntime }) {
  const rooms = useLive(runtime, "staff/rooms", () => roomsCost)
  return (
    <section aria-label="What apps keep" className="flex flex-col gap-2">
      <h3 className="text-sm font-medium">What apps keep</h3>
      <p className="text-sm text-muted-foreground">Each address's saved data and users, as its own store measures them, largest first, at $0.20 a GB-month. Not measured: the requests, compute time and traffic built apps use, and what slop.tech keeps for each project. None of it is in the margins above.</p>
      {rooms.kind === "failed" ? <Unloaded why={rooms.error} retry={rooms.retry} subject="What apps keep" /> : rooms.kind === "waiting" ? <Waiting /> : rooms.value.length === 0 ? <EmptyState title="No address has been measured yet. Each is measured the next time it saves something." /> : (
        <Table aria-label="App storage">
          <TableHeader><TableRow><TableHead>App</TableHead><TableHead>Address</TableHead><TableHead>Keeps</TableHead><TableHead>A month</TableHead></TableRow></TableHeader>
          <TableBody>
            {rooms.value.map((row) => (
              <TableRow key={`${row.org}/${row.project}/${row.part}`}>
                <TableCell><Link to={to.staffProject(row.org, row.project)}>{row.name || row.project}</Link></TableCell>
                <TableCell>{partSaid[row.part]}</TableCell>
                <TableCell className="tabular-nums">{sizeOf(row.bytes)}</TableCell>
                <TableCell className="tabular-nums">{money(row.centsAMonth)}</TableCell>
              </TableRow>
            ))}
            <TableRow>
              <TableCell>Every address</TableCell>
              <TableCell />
              <TableCell className="tabular-nums">{sizeOf(rooms.value[0]?.allBytes ?? 0)}</TableCell>
              <TableCell className="tabular-nums">{money(roomCentsAMonth(rooms.value[0]?.allBytes ?? 0))}</TableCell>
            </TableRow>
          </TableBody>
        </Table>
      )}
      {rooms.kind === "value" ? <Cut shown={rooms.value.length} what="addresses, largest first," /> : null}
    </section>
  )
}

function FailedBuilds({ runtime }: { readonly runtime: AppRuntime }) {
  const failures = useLive(runtime, "staff/failures/", () => failuresOf(""))
  return (
    <div className="flex flex-col gap-4">
      <Heading title="Failed builds" />
      {failures.kind === "failed" ? <Unloaded why={failures.error} retry={failures.retry} subject="Failed builds" /> : failures.kind === "waiting" ? <Waiting /> : <Builds rows={failures.value} opening="" label="Failed builds" empty="No builds have failed." />}
    </div>
  )
}

function Reports({ runtime }: { readonly runtime: AppRuntime }) {
  const reports = useLive(runtime, "staff/reports/", () => reportsOf("", ""))
  return (
    <div className="flex flex-col gap-4">
      <Heading title="Reports" />
      {reports.kind === "failed" ? <Unloaded why={reports.error} retry={reports.retry} subject="Reports" /> : reports.kind === "waiting" ? <Waiting /> : reports.value.length === 0 ? <EmptyState title="No reports" /> : (
        <Table aria-label="Reports">
          <TableHeader><TableRow><TableHead>When</TableHead><TableHead>Project</TableHead><TableHead>What</TableHead><TableHead>Why</TableHead></TableRow></TableHeader>
          <TableBody>
            {reports.value.map((row) => (
              <TableRow key={row.entry}>
                <TableCell className="whitespace-nowrap">{when(row.at)}</TableCell>
                <TableCell><Link to={to.staffProject(row.org, row.project)}>{row.name || "A project"}</Link></TableCell>
                <TableCell>{reportedSaid[row.part]}</TableCell>
                <TableCell>{row.why}</TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      )}
    </div>
  )
}

function Names({ runtime, act }: { readonly runtime: AppRuntime; readonly act: Act }) {
  const names = useLive(runtime, "staff/names", () => namesNow)
  const [name, setName] = useState("")
  if (names.kind === "failed") return <Unloaded why={names.error} retry={names.retry} subject="Reserved names" />
  if (names.kind === "waiting") return <Waiting />
  const { reserved, claims } = names.value
  const asked = name.trim().toLowerCase()
  const said = reserveSaid([...reserved], claims.map((claim) => claim.name), asked, isAppName(asked))
  const submit = async (event: FormEvent) => {
    event.preventDefault()
    if (await act(reserveName(asked), `${asked} reserved`)) setName("")
  }
  return (
    <div className="flex flex-col gap-4">
      <Heading title="Reserved names" />
      <form onSubmit={(event) => void submit(event)} className="flex flex-wrap items-end gap-2">
        <span className="flex grow flex-col gap-1">
          <Label htmlFor="staff-name">A name no app may take</Label>
          <Input id="staff-name" value={name} invalid={asked !== "" && reserveWords[said] !== ""} onChange={(event) => setName(event.target.value)} autoComplete="off" />
        </span>
        <Button type="submit" disabled={said !== "MayReserve"}>Reserve</Button>
      </form>
      {asked === "" || reserveWords[said] === "" ? null : <p className="text-sm text-muted-foreground">{reserveWords[said]}</p>}
      {reserved.length === 0 ? <p className="text-sm text-muted-foreground">No names are reserved.</p> : (
        <ul aria-label="Reserved names" className="flex flex-col divide-y divide-border rounded-xl border border-border px-4">
          {reserved.map((each) => (
            <li key={each} className="flex items-center gap-3 py-2">
              <span className="grow font-mono">{each}</span>
              <Button size="sm" variant="ghost" aria-label={`Free the name ${each}`} onClick={() => void act(freeName(each), `${each} is free`)}>Free the name</Button>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}

function Activity({ runtime }: { readonly runtime: AppRuntime }) {
  const activity = useLive(runtime, "staff/activity", () => activityNow)
  return (
    <div className="flex flex-col gap-4">
      <Heading title="Activity" />
      <p className="text-sm text-muted-foreground">Your recent support openings and the reasons shared with each owner.</p>
      {activity.kind === "failed" ? <LoadFailed why={activity.error} retry={activity.retry} subject="Activity" /> : activity.kind === "waiting" ? <Waiting /> : activity.value.length === 0 ? <EmptyState title="No support openings yet" /> : (
        <>
          <Table aria-label="Your support openings">
            <TableHeader><TableRow><TableHead>When</TableHead><TableHead>Space</TableHead><TableHead>View</TableHead><TableHead>Why</TableHead></TableRow></TableHeader>
            <TableBody>
              {activity.value.map((row) => (
                <TableRow key={`${row.at}/${row.org}/${row.seen}/${row.why}`}>
                  <TableCell className="whitespace-nowrap">{when(row.at)}</TableCell>
                  <TableCell>{row.org}</TableCell>
                  <TableCell>{row.seen}</TableCell>
                  <TableCell>{row.why}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
          <Cut shown={activity.value.length} what="openings, newest first," />
        </>
      )}
    </div>
  )
}

function PageOf({ runtime, page }: { readonly runtime: AppRuntime; readonly page: StaffPage }) {
  const act = useAct(runtime)
  switch (page.kind) {
    case "find":
      return <Find runtime={runtime} />
    case "cost":
      return <Cost runtime={runtime} />
    case "builds":
      return <FailedBuilds runtime={runtime} />
    case "reports":
      return <Reports runtime={runtime} />
    case "log":
      return <Activity runtime={runtime} />
    case "names":
      return <Names runtime={runtime} act={act} />
    case "person":
      return <Person key={`${page.person}/${page.opening}`} runtime={runtime} act={act} person={page.person} opening={page.opening} />
    case "project":
      return <Project key={`${page.org}/${page.project}/${page.opening}`} runtime={runtime} act={act} org={page.org} project={page.project} opening={page.opening} />
    case "record":
      return <Records key={`${page.org}/${page.project}/${page.trace}/${page.opening}`} runtime={runtime} trace={page.trace} org={page.org} project={page.project} opening={page.opening} />
    default: {
      const _exhaustive: never = page
      return _exhaustive
    }
  }
}

const tabOf = (page: StaffPage): StaffTab | undefined => (page.kind === "person" || page.kind === "project" || page.kind === "record" ? undefined : page.kind)

export function Staff({ runtime, viewer, page }: { readonly runtime: AppRuntime; readonly viewer: Viewer; readonly page: StaffPage }) {
  const gate = useLive(runtime, "staff/access", () => staffAccess)
  const forbidden = gate.kind === "failed" && gate.error?.kind === "Forbidden"
  return (
    <div className="flex min-h-dvh flex-col">
      <header className="flex min-h-14 flex-wrap items-center gap-3 border-b border-border px-4 py-2">
        <span className="font-semibold tracking-tight">slop.tech staff</span>
        <span className="ml-auto truncate text-sm text-muted-foreground">{viewer.email}</span>
        <Link to={to.projects} className="text-sm">Projects</Link>
        {gate.kind !== "value" ? null : (
          <nav aria-label="Staff" className="order-last flex w-full gap-1 overflow-x-auto rounded-lg bg-muted p-0.5 md:order-none md:w-auto">
            {staffTabs.map(([tab, label]) => (
              <Link key={tab} to={to.staff(tab)} aria-current={tabOf(page) === tab ? "page" : undefined} className="shrink-0 rounded-md px-3 py-1 text-sm whitespace-nowrap text-muted-foreground no-underline hover:text-foreground aria-[current=page]:bg-background aria-[current=page]:font-medium aria-[current=page]:text-foreground aria-[current=page]:shadow-sm">
                {label}
              </Link>
            ))}
          </nav>
        )}
      </header>
      <Paused runtime={runtime} viewer={viewer} />
      <main className="mx-auto flex w-full max-w-5xl min-w-0 flex-col gap-4 px-4 py-6">
        {forbidden ? (
          <EmptyState title="This page is for slop.tech staff">
            <Link to={to.projects}>Back to your projects</Link>
          </EmptyState>
        ) : gate.kind === "failed" ? <LoadFailed why={gate.error} retry={gate.retry} subject="Staff access" /> : gate.kind === "waiting" ? <Waiting /> : <PageOf runtime={runtime} page={page} />}
      </main>
    </div>
  )
}
