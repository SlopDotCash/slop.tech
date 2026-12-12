// spec/web/index.md, "Story: Look after slop.tech as staff"; spec/identity/index.md, "Story: Answer a support question"; spec/identity/index.md, "Story: Suspend an account"; spec/models/index.md, "Story: Read a call's record"; spec/billing/index.md, "Story: Watch each person's margin"; spec/review/index.md, "Story: Take down what breaks the rules"; spec/hosting/names.md, "Story: Name my app"
import { Alert, Badge, Button, CodeBlock, EmptyState, Input, Label, Skeleton, Table, TableBody, TableCell, TableHead, TableHeader, TableRow, Textarea, useToast } from "@repo/ui"
import { ids, type OrgId, type PersonId, type ProjectId, spaceOf } from "@vc/kit"
import type { Effect } from "effect"
import { type FormEvent, type ReactNode, useState } from "react"
import type { Plan } from "../../../gen/billing__prices.ts"
import type { Stage } from "../../../gen/builds.ts"
import { type AccountAct, accountAct, hostedAct, linkAct, type MarginTone, type PartAct, recordOpens, type ReserveSaid, reserveSaid, toneOf } from "../../../gen/web.effect.vibe"
import { type Audience, shareOf } from "../../../gen/review.ts"
import { Link } from "../../Link.tsx"
import { useLive } from "../../live.ts"
import { navigate } from "../../location.ts"
import { type StaffPage, type StaffTab, staffTabs, to } from "../../routes.ts"
import { attempt } from "../../run.ts"
import type { AppRuntime, AppServices } from "../../runtime.vibe"
import type { Viewer } from "../../session.vibe"
import { LoadFailed } from "../../shell/Notices.tsx"
import { type CallRow, callRecord, callsOf, failuresOf, type FailureRow, freeName, type HostedPart, type LinkPart, marginsOf, namesNow, ownSpaceOf, projectSeen, putBackHosted, putBackLink, reinstate, reportsOf, reserveName, staffAccountOf, suspend, takeDownHosted, takeDownLink } from "../../staff.vibe"
import { Refused } from "../../transport.vibe"
import { planName } from "../account/words.ts"

type Act = (program: Effect.Effect<unknown, unknown, AppServices>, done: string) => Promise<boolean>

const money = (cents: number) => `${cents < 0 ? "−" : ""}$${(Math.abs(cents) / 100).toFixed(2)}`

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
  NotAName: "A name is 3 to 40 lowercase letters, digits and single dashes.",
}

const stageSaid: Readonly<Record<Stage, string>> = {
  NotStarted: "not started",
  Planning: "planning",
  Building: "building",
  Checking: "checking",
  PreviewReady: "ready to preview",
  Failed: "failed",
  Stopped: "stopped",
  Refused: "refused",
}

const audienceSaid: Readonly<Record<Audience, string>> = { OnlyMe: "Only its people", Invited: "Invited people", Anyone: "Anyone with the link" }

const hostedParts: ReadonlyArray<readonly [HostedPart, string]> = [["ThePreview", "Preview"], ["ThePublished", "Published app"]]

const linkParts: ReadonlyArray<readonly [LinkPart, string]> = [["Design", "Shared design link"], ["AppPreview", "Shared preview link"]]

const isPlan = (plan: string): plan is Plan => plan === "Free" || plan === "P20" || plan === "P100" || plan === "P200"

const planSaid = (plan: string) => (isPlan(plan) ? planName(plan) : plan)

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

function Failures({ rows }: { readonly rows: ReadonlyArray<FailureRow> }) {
  if (rows.length === 0) return <p className="text-sm text-muted-foreground">No failed builds.</p>
  return (
    <Table aria-label="Failed builds">
      <TableHeader><TableRow><TableHead>When</TableHead><TableHead>Project</TableHead><TableHead>Trace</TableHead><TableHead>What went wrong</TableHead></TableRow></TableHeader>
      <TableBody>
        {rows.map((row) => (
          <TableRow key={row.entry}>
            <TableCell className="whitespace-nowrap">{when(row.at)}</TableCell>
            <TableCell><Link to={to.staffProject(row.org, row.project)} className="font-mono text-xs">{`${row.org}/${row.project}`}</Link></TableCell>
            <TableCell><Link to={to.staffRecord(row.trace, row.org, row.project)} className="font-mono text-xs">{row.trace}</Link></TableCell>
            <TableCell>{row.why}</TableCell>
          </TableRow>
        ))}
      </TableBody>
    </Table>
  )
}

function Find() {
  const [asked, setAsked] = useState("")
  const [wrong, setWrong] = useState(false)
  const placeOf = (text: string): string | undefined => {
    const said = text.trim()
    if (ids.parse("PersonId", said) !== undefined) return to.staffPerson(said)
    const [first = "", second = "", ...rest] = said.split("/")
    if (ids.parse("OrgId", first) !== undefined && ids.parse("ProjectId", second) !== undefined) return rest.length === 0 ? to.staffProject(first, second) : to.staffRecord(rest.join("/"), first, second)
    if (ids.parse("ProjectId", first) !== undefined && second !== "" && rest.length === 0) return to.staffRecord(said, "", "")
    return undefined
  }
  const submit = (event: FormEvent) => {
    event.preventDefault()
    const place = placeOf(asked)
    setWrong(place === undefined)
    if (place !== undefined) navigate(place)
  }
  return (
    <div className="flex flex-col gap-4">
      <Heading title="Find" />
      <form onSubmit={submit} className="flex flex-wrap items-end gap-2">
        <span className="flex grow flex-col gap-1">
          <Label htmlFor="staff-find">A person, a project or a trace</Label>
          <Input id="staff-find" value={asked} invalid={wrong} onChange={(event) => setAsked(event.target.value)} placeholder="per_…, org_…/prj_… or org_…/prj_…/build-3" autoComplete="off" />
        </span>
        <Button type="submit" disabled={asked.trim() === ""}>Find</Button>
      </form>
      {wrong ? <Alert variant="warn">Type a person's id (per_…), a project's place (org_…/prj_…) or a trace (org_…/prj_…/build-3, or prj_…/turn-…).</Alert> : null}
    </div>
  )
}

function AccountButton({ act, person, own }: { readonly act: Act; readonly person: PersonId; readonly own: ReturnType<typeof accountAct> }) {
  const [busy, setBusy] = useState(false)
  const run = async (program: Effect.Effect<unknown, unknown, AppServices>, done: string) => {
    setBusy(true)
    await act(program, done)
    setBusy(false)
  }
  const buttons: Readonly<Record<AccountAct, ReactNode>> = {
    SuspendIt: <Button variant="outline" className="text-destructive" loading={busy} disabled={busy} onClick={() => void run(suspend(person), "Suspended")}>Suspend account</Button>,
    ReinstateIt: <Button variant="outline" loading={busy} disabled={busy} onClick={() => void run(reinstate(person), "Reinstated")}>Reinstate</Button>,
    NoAccountAct: null,
  }
  return buttons[own]
}

function Person({ runtime, act, person }: { readonly runtime: AppRuntime; readonly act: Act; readonly person: string }) {
  const id = ids.parse("PersonId", person)
  if (id === undefined) return <Alert variant="warn">That is not a person's id.</Alert>
  return <PersonOf runtime={runtime} act={act} person={id} />
}

function PersonOf({ runtime, act, person }: { readonly runtime: AppRuntime; readonly act: Act; readonly person: PersonId }) {
  const account = useLive(runtime, `staff/account/${person}`, () => staffAccountOf(person))
  const own = useLive(runtime, `staff/own/${person}`, () => ownSpaceOf(person))
  const margins = useLive(runtime, `staff/margins/${person}`, () => marginsOf(person))
  const failures = useLive(runtime, `staff/failures/${spaceOf(person)}`, () => failuresOf(spaceOf(person)))
  const org = own.kind === "value" ? own.value : undefined
  return (
    <div className="flex flex-col gap-6">
      <Heading title={person}>
        {org?.suspended === true ? <Badge variant="danger" dot>Suspended</Badge> : null}
        {org === undefined ? null : <AccountButton act={act} person={person} own={accountAct(org)} />}
      </Heading>
      <Block title="Plan">
        {account.kind === "failed" ? <LoadFailed why={account.error} retry={account.retry} subject="The plan" /> : account.kind === "waiting" ? <Waiting /> : (
          <p>{`On ${planSaid(account.value.account.plan)}, ${(account.value.allowance - account.value.calls).toLocaleString("en-US")} of ${account.value.allowance.toLocaleString("en-US")} calls used this month.`}</p>
        )}
      </Block>
      <Block title="Paid against cost">
        {margins.kind === "failed" ? <LoadFailed why={margins.error} retry={margins.retry} subject="Their months" /> : margins.kind === "waiting" ? <Waiting /> : margins.value.length === 0 ? <p className="text-sm text-muted-foreground">No months yet.</p> : (
          <ul className="flex flex-col gap-1">
            {margins.value.map((row) => {
              const [word, tone] = toneSaid[toneOf({ revenue: row.revenueCents, cost: row.costCents })]
              return <li key={row.period} className="flex flex-wrap items-center gap-3 text-sm"><span className="grow">{`${monthOf(row.startsAt)}: paid ${money(row.revenueCents)}, cost ${money(row.costCents)}`}</span><Badge variant={tone}>{word}</Badge></li>
            })}
          </ul>
        )}
      </Block>
      <Block title="Failed builds">
        {failures.kind === "failed" ? <LoadFailed why={failures.error} retry={failures.retry} subject="Their failed builds" /> : failures.kind === "waiting" ? <Waiting /> : <Failures rows={failures.value} />}
      </Block>
    </div>
  )
}

function TakeDown({ act, label, state, offer, down, onDown, onBack }: { readonly act: Act; readonly label: string; readonly state: string; readonly offer: PartAct; readonly down: string; readonly onDown: (why: string) => Effect.Effect<unknown, unknown, AppServices>; readonly onBack: () => Effect.Effect<unknown, unknown, AppServices> }) {
  const [why, setWhy] = useState("")
  const id = `why-${label.replace(/\s+/g, "-")}`
  return (
    <li className="flex flex-col gap-2 py-3">
      <span className="flex flex-wrap items-center gap-3">
        <span className="flex grow flex-col"><strong>{label}</strong><span className="text-sm text-muted-foreground">{state}</span></span>
        {down !== "" ? <Badge variant="danger">{`Taken down: ${down}`}</Badge> : offer === "NothingUp" ? <span className="text-sm text-muted-foreground">Nothing up</span> : null}
        {offer === "PutItBack" ? <Button size="sm" variant="outline" onClick={() => void act(onBack(), `${label} put back`)}>Put back</Button> : null}
      </span>
      {offer === "TakeItDown" ? (
        <span className="flex flex-wrap items-end gap-2">
          <span className="flex grow flex-col gap-1">
            <Label htmlFor={id}>What its owner is told</Label>
            <Input id={id} value={why} onChange={(event) => setWhy(event.target.value)} autoComplete="off" />
          </span>
          <Button size="sm" variant="outline" className="text-destructive" disabled={why.trim() === ""} onClick={() => void act(onDown(why), `${label} taken down`).then((done) => { if (done) setWhy("") })}>Take down</Button>
        </span>
      ) : null}
    </li>
  )
}

function Project({ runtime, act, org, project }: { readonly runtime: AppRuntime; readonly act: Act; readonly org: string; readonly project: string }) {
  const o = ids.parse("OrgId", org)
  const p = ids.parse("ProjectId", project)
  if (o === undefined || p === undefined) return <Alert variant="warn">That is not a project's place.</Alert>
  return <ProjectOf runtime={runtime} act={act} org={o} project={p} />
}

function ProjectOf({ runtime, act, org, project }: { readonly runtime: AppRuntime; readonly act: Act; readonly org: OrgId; readonly project: ProjectId }) {
  const seen = useLive(runtime, `staff/project/${org}/${project}`, () => projectSeen(org, project))
  const failures = useLive(runtime, `staff/failures/${org}`, () => failuresOf(org))
  const reports = useLive(runtime, `staff/reports/${org}`, () => reportsOf(org))
  if (seen.kind === "failed") return <LoadFailed why={seen.error} retry={seen.retry} subject="The project" />
  if (seen.kind === "waiting") return <Waiting />
  const { builds, app, sharing } = seen.value
  const last = builds.current
  return (
    <div className="flex flex-col gap-6">
      <Heading title={`${org}/${project}`} />
      <Block title="Builds">
        <p>{last.number === 0 ? "No builds yet." : `${last.number} ${last.number === 1 ? "build" : "builds"}; the last ${stageSaid[last.stage]}.`}</p>
        {last.number === 0 ? null : <Link to={to.staffRecord(`build-${last.number}`, org, project)} className="self-start text-sm">{`Records of build ${last.number}`}</Link>}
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
          reports.value.filter((row) => row.project === project).length === 0 ? <p className="text-sm text-muted-foreground">No reports.</p> : (
            <ul className="flex flex-col gap-1 text-sm">
              {reports.value.filter((row) => row.project === project).map((row) => <li key={row.entry}>{`${when(row.at)}, ${row.part === "Design" ? "the design" : "the preview"}: ${row.why}`}</li>)}
            </ul>
          )
        ) : reports.kind === "waiting" ? <Waiting /> : <LoadFailed why={reports.error} retry={reports.retry} subject="Reports" />}
      </Block>
      <Block title="Failed builds">
        {failures.kind === "value" ? <Failures rows={failures.value.filter((row) => row.project === project)} /> : failures.kind === "waiting" ? <Waiting /> : <LoadFailed why={failures.error} retry={failures.retry} subject="Failed builds" />}
      </Block>
    </div>
  )
}

function CallRecordOf({ runtime, row, reason }: { readonly runtime: AppRuntime; readonly row: CallRow; readonly reason: string }) {
  const { toast } = useToast()
  const [record, setRecord] = useState<string | undefined>(undefined)
  const open = async () => {
    const outcome = await attempt(runtime, callRecord(row.call, row.org, row.project, reason))
    if (outcome.kind === "failed") return toast({ id: "staff", title: outcome.error?.reason ?? "That record did not load. Try again.", variant: "danger" })
    setRecord(JSON.stringify(outcome.value.record ?? outcome.value.whole ?? {}, null, 2))
  }
  const usage = row.data.usage
  return (
    <li className="flex flex-col gap-2 py-3">
      <span className="flex flex-wrap items-center gap-3 text-sm">
        <span className="grow font-mono text-xs">{row.call}</span>
        <span>{row.size}</span>
        <span className="tabular-nums">{usage === undefined ? "No usage" : `${usage.input.toLocaleString("en-US")} in, ${usage.output.toLocaleString("en-US")} out`}</span>
        <Badge variant={row.phase === "Answered" ? "success" : row.phase === "Failed" ? "danger" : "neutral"}>{row.phase}</Badge>
        <span className="text-muted-foreground">{when(row.openedAt)}</span>
        {record === undefined ? <Button size="sm" variant="outline" onClick={() => void open()}>{`Open ${row.call}`}</Button> : null}
      </span>
      {record === undefined ? null : <CodeBlock code={record} language="json" wrap aria-label={`What ${row.call} asked and answered`} />}
    </li>
  )
}

function Records({ runtime, trace, org, project }: { readonly runtime: AppRuntime; readonly trace: string; readonly org: string; readonly project: string }) {
  const { toast } = useToast()
  const [reason, setReason] = useState("")
  const [busy, setBusy] = useState(false)
  const [opened, setOpened] = useState<{ readonly reason: string; readonly rows: ReadonlyArray<CallRow> } | undefined>(undefined)
  const submit = async (event: FormEvent) => {
    event.preventDefault()
    setBusy(true)
    const outcome = await attempt(runtime, callsOf(trace, org, project, reason))
    setBusy(false)
    if (outcome.kind === "failed") return toast({ id: "staff", title: outcome.error?.reason ?? "Those records did not load. Try again.", variant: "danger" })
    setOpened({ reason: reason.trim(), rows: outcome.value })
  }
  return (
    <div className="flex flex-col gap-4">
      <Heading title={`Records of ${trace}`} />
      {project === "" ? null : <Link to={to.staffProject(org, project)} className="self-start text-sm">{`${org}/${project}`}</Link>}
      {opened === undefined ? (
        <form onSubmit={(event) => void submit(event)} className="flex flex-col gap-2">
          <Label htmlFor="staff-reason">Why are you opening this?</Label>
          <Textarea id="staff-reason" value={reason} maxLength={500} onChange={(event) => setReason(event.target.value)} />
          <p className="text-xs text-muted-foreground">The person sees this reason in their Settings, with the day you read it.</p>
          <Button type="submit" className="self-start" loading={busy} disabled={busy || !recordOpens(reason.trim())}>Open the records</Button>
        </form>
      ) : opened.rows.length === 0 ? <p className="text-muted-foreground">No calls for that trace.</p> : (
        <ul aria-label="Calls" className="flex flex-col divide-y divide-border">
          {opened.rows.map((row) => <CallRecordOf key={`${row.org}/${row.project}/${row.call}`} runtime={runtime} row={row} reason={opened.reason} />)}
        </ul>
      )}
    </div>
  )
}

function Cost({ runtime }: { readonly runtime: AppRuntime }) {
  const margins = useLive(runtime, "staff/margins/", () => marginsOf(""))
  return (
    <div className="flex flex-col gap-4">
      <Heading title="Cost" />
      <p className="text-sm text-muted-foreground">Each person's month, lowest margin first.</p>
      {margins.kind === "failed" ? <LoadFailed why={margins.error} retry={margins.retry} subject="Cost" /> : margins.kind === "waiting" ? <Waiting /> : margins.value.length === 0 ? <EmptyState title="No months yet" /> : (
        <Table aria-label="Paid against cost">
          <TableHeader><TableRow><TableHead>Person</TableHead><TableHead>Month</TableHead><TableHead>Plan</TableHead><TableHead>Paid</TableHead><TableHead>Cost</TableHead><TableHead>Margin</TableHead><TableHead /></TableRow></TableHeader>
          <TableBody>
            {margins.value.map((row) => {
              const [word, tone] = toneSaid[toneOf({ revenue: row.revenueCents, cost: row.costCents })]
              return (
                <TableRow key={`${row.person}/${row.period}`}>
                  <TableCell><Link to={to.staffPerson(row.person)} className="font-mono text-xs">{row.person}</Link></TableCell>
                  <TableCell>{monthOf(row.startsAt)}</TableCell>
                  <TableCell>{planSaid(row.plan)}</TableCell>
                  <TableCell className="tabular-nums">{money(row.revenueCents)}</TableCell>
                  <TableCell className="tabular-nums">{money(row.costCents)}</TableCell>
                  <TableCell className="tabular-nums">{money(row.marginCents)}</TableCell>
                  <TableCell><Badge variant={tone}>{word}</Badge></TableCell>
                </TableRow>
              )
            })}
          </TableBody>
        </Table>
      )}
    </div>
  )
}

function FailedBuilds({ runtime }: { readonly runtime: AppRuntime }) {
  const failures = useLive(runtime, "staff/failures/", () => failuresOf(""))
  return (
    <div className="flex flex-col gap-4">
      <Heading title="Failed builds" />
      {failures.kind === "failed" ? <LoadFailed why={failures.error} retry={failures.retry} subject="Failed builds" /> : failures.kind === "waiting" ? <Waiting /> : <Failures rows={failures.value} />}
    </div>
  )
}

function Reports({ runtime }: { readonly runtime: AppRuntime }) {
  const reports = useLive(runtime, "staff/reports/", () => reportsOf(""))
  return (
    <div className="flex flex-col gap-4">
      <Heading title="Reports" />
      {reports.kind === "failed" ? <LoadFailed why={reports.error} retry={reports.retry} subject="Reports" /> : reports.kind === "waiting" ? <Waiting /> : reports.value.length === 0 ? <EmptyState title="No reports" /> : (
        <Table aria-label="Reports">
          <TableHeader><TableRow><TableHead>When</TableHead><TableHead>Project</TableHead><TableHead>What</TableHead><TableHead>Why</TableHead></TableRow></TableHeader>
          <TableBody>
            {reports.value.map((row) => (
              <TableRow key={row.entry}>
                <TableCell className="whitespace-nowrap">{when(row.at)}</TableCell>
                <TableCell><Link to={to.staffProject(row.org, row.project)} className="font-mono text-xs">{`${row.org}/${row.project}`}</Link></TableCell>
                <TableCell>{row.part === "Design" ? "The design" : "The preview"}</TableCell>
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
  if (names.kind === "failed") return <LoadFailed why={names.error} retry={names.retry} subject="Reserved names" />
  if (names.kind === "waiting") return <Waiting />
  const { reserved, claims } = names.value
  const asked = name.trim().toLowerCase()
  const said = reserveSaid([...reserved], claims.map((claim) => claim.name), asked)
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
          <Input id="staff-name" value={name} invalid={asked !== "" && said !== "MayReserve"} onChange={(event) => setName(event.target.value)} autoComplete="off" />
        </span>
        <Button type="submit" disabled={said !== "MayReserve"}>Reserve</Button>
      </form>
      {asked !== "" && said !== "MayReserve" ? <p className="text-sm text-muted-foreground">{reserveWords[said]}</p> : null}
      {reserved.length === 0 ? <p className="text-sm text-muted-foreground">No names are reserved.</p> : (
        <ul aria-label="Reserved names" className="flex flex-col divide-y divide-border rounded-xl border border-border px-4">
          {reserved.map((each) => (
            <li key={each} className="flex items-center gap-3 py-2">
              <span className="grow font-mono">{each}</span>
              <Button size="sm" variant="ghost" onClick={() => void act(freeName(each), `${each} is free`)}>Free</Button>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}

function PageOf({ runtime, page }: { readonly runtime: AppRuntime; readonly page: StaffPage }) {
  const act = useAct(runtime)
  switch (page.kind) {
    case "find":
      return <Find />
    case "cost":
      return <Cost runtime={runtime} />
    case "builds":
      return <FailedBuilds runtime={runtime} />
    case "reports":
      return <Reports runtime={runtime} />
    case "names":
      return <Names runtime={runtime} act={act} />
    case "person":
      return <Person key={page.person} runtime={runtime} act={act} person={page.person} />
    case "project":
      return <Project key={`${page.org}/${page.project}`} runtime={runtime} act={act} org={page.org} project={page.project} />
    case "record":
      return <Records key={`${page.org}/${page.project}/${page.trace}`} runtime={runtime} trace={page.trace} org={page.org} project={page.project} />
    default: {
      const _exhaustive: never = page
      return _exhaustive
    }
  }
}

const tabOf = (page: StaffPage): StaffTab | undefined => (page.kind === "person" || page.kind === "project" || page.kind === "record" ? undefined : page.kind)

export function Staff({ runtime, viewer, page }: { readonly runtime: AppRuntime; readonly viewer: Viewer; readonly page: StaffPage }) {
  const gate = useLive(runtime, "staff/failures/", () => failuresOf(""))
  const forbidden = gate.kind === "failed" && gate.error?.kind === "Forbidden"
  return (
    <div className="flex min-h-dvh flex-col">
      <header className="flex min-h-14 flex-wrap items-center gap-3 border-b border-border px-4">
        <span className="font-semibold tracking-tight">slop.tech staff</span>
        {forbidden ? null : (
          <nav aria-label="Staff" className="flex gap-1 rounded-lg bg-muted p-0.5">
            {staffTabs.map(([tab, label]) => (
              <Link key={tab} to={to.staff(tab)} aria-current={tabOf(page) === tab ? "page" : undefined} className="rounded-md px-3 py-1 text-sm whitespace-nowrap text-muted-foreground no-underline hover:text-foreground aria-[current=page]:bg-background aria-[current=page]:font-medium aria-[current=page]:text-foreground aria-[current=page]:shadow-sm">
                {label}
              </Link>
            ))}
          </nav>
        )}
        <span className="ml-auto truncate text-sm text-muted-foreground">{viewer.email}</span>
        <Link to={to.projects} className="text-sm">Projects</Link>
      </header>
      <main className="mx-auto flex w-full max-w-5xl flex-col gap-4 px-4 py-6">
        {forbidden ? (
          <EmptyState title="This page is for slop.tech staff">
            <Link to={to.projects}>Back to your projects</Link>
          </EmptyState>
        ) : gate.kind === "waiting" ? <Waiting /> : <PageOf runtime={runtime} page={page} />}
      </main>
    </div>
  )
}
