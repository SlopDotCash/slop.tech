// spec/web/index.md, "Story: Create the app, follow its build and publish it"; spec/builds/index.md, "Story: Create the app"; spec/builds/index.md, "Story: Stop a build"; spec/hosting/index.md, "Story: Publish and go back"; spec/hosting/names.md, "Story: Name my app"; spec/web/index.md, "Story: Give the app a domain"; spec/builds/index.md, "Story: Download the app's code"
import { Alert, Badge, Button, CodeBlock, Dialog, DialogClose, DialogContent, DialogTitle, Disclosure, EmptyState, Input, Label, Skeleton } from "@repo/ui"
import type { Effect } from "effect"
import { createContext, type ReactNode, use, useRef, useState } from "react"
import type { Account } from "../../../gen/billing.effect.vibe"
import { addressBytesOf, costOf, type Work } from "../../../gen/billing__prices.ts"
import { type Activity, type Build, type Builds, canStop, codeOffered, keptRules, type Rule, running, type Stage, type StepState, type Why } from "../../../gen/builds.ts"
import type { Story } from "../../../gen/design.effect.vibe"
import { anyVersionExportable, behind, canPublish, canRepublish, canRestoreRelease } from "../../../gen/hosting.ts"
import { answersAt, buildDetailOn, creditsLeft, changesSince, type Doing, domainSaid, dotOn, estimate, fullAt, type Gate, heldFor, largerPlanOffered, type Line, linesOf, minutesLeft, nameToUse, previewOffered, type Primary, protectionAt, publishedOffered, rulesSaid, seePlansFor, type StageSeen, stageSeen, storyRules, toldOf, updateIsPaidFor } from "../../../gen/web.effect.vibe"
import { type AppView, appViewOf, createApp, primaryNow, dismissBuild, goBack, type Kept, keptOf, NameRefused, publishApp, restoreRelease, type Refusal, renameApp, republish, stopBuild, stopPublishing, updateApp } from "../../building.vibe"
import { historyOf, type Shown } from "../../design.vibe"
import { Icon } from "../../Icon.tsx"
import { Link } from "../../Link.tsx"
import { useLive } from "../../live.ts"
import { navigate } from "../../location.ts"
import { to } from "../../routes.ts"
import { attempt } from "../../run.ts"
import type { AppRuntime, AppServices } from "../../runtime.vibe"
import { invalidated, Refused } from "../../transport.vibe"
import { LoadFailed } from "../../shell/Notices.tsx"
import type { Place } from "./acting.tsx"
import { NativeReleases } from "./NativeReleases.tsx"
import { planName } from "../account/words.ts"
import { domainWords, historySaid, leftSaid, protectionSaid, roomSaid, usesSaid } from "./words.ts"

export type AppDialog = "none" | "create" | "update" | "rename" | "stop"

const stageNames = ["Planning", "Building", "Checking", "Preview ready"] as const

const seenSaid: Readonly<Record<StageSeen, string>> = { StageWaiting: "Waiting", StageWorking: "Working", StageDone: "Done", StoppedHere: "Stopped here" }

const refusalSaid: Readonly<Record<Exclude<Refusal, "Free">, string>> = {
  Malformed: "An address is 3 to 40 lowercase letters, digits and single dashes.",
  Reserved: "That address is kept for slop.tech.",
  Taken: "Another app has that address.",
  LooksLikeABrand: "That address looks like a well-known brand's.",
}

const primarySaid: Readonly<Record<Exclude<Primary, "NoAction">, string>> = { CreateTheApp: "Create app", BuildingIt: "Building…", UpdateTheApp: "Update app", PublishIt: "Publish", OpenTheApp: "Open app" }

const costSaid = (work: Work) => `${work === "CreateApp" ? "Create app" : "Update app"} · ${usesSaid(costOf(work, "High"))}`

const minutesSaid = (minutes: number) => (minutes === 1 ? "about a minute" : `about ${minutes} minutes`)

const slugOf = (name: string) => name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 40) || "my-app"

const addressesOf = (view: AppView) => {
  const addresses = view.name.addresses ?? { published: "", preview: "" }
  return { ...addresses, answers: answersAt(addresses.published, view.domain, view.hosting.app) }
}

function Dot({ label }: { readonly label: string }) {
  return <span role="img" aria-label={label} className="size-2 shrink-0 rounded-full bg-current" />
}

function SeePlans({ project, size }: { readonly project: string; readonly size: "sm" | "lg" }) {
  return <Button asChild size={size} variant="outline"><Link to={to.plansFrom(project)}>See plans</Link></Button>
}

function Short({ project, work, account }: { readonly project: string; readonly work: Work; readonly account: Account }) {
  return (
    <p className="text-sm text-muted-foreground">
      {`Needs ${usesSaid(costOf(work, "High"))}. You have ${leftSaid(creditsLeft(account))}. `}
      <Link to={to.plansFrom(project)}>See plans</Link>
    </p>
  )
}

type AppEffect = Effect.Effect<unknown, Refused | NameRefused, AppServices>

async function done(place: Place, program: AppEffect, said?: string): Promise<boolean> {
  const outcome = await attempt(place.runtime, program)
  if (outcome.kind === "failed") {
    place.toast({ id: "app", title: outcome.error instanceof Refused ? outcome.error.reason : "Nothing changed. Try again.", variant: "danger" })
    return false
  }
  if (said !== undefined) place.toast({ id: "app", title: said })
  return true
}

type Release = "publish" | "stop" | "again" | "previous" | number
type SubmitRelease = (action: Release, view: AppView) => Promise<void>
const ReleaseContext = createContext<{ readonly pending?: Release; readonly run: (action: Release) => void } | null>(null)

function ReleaseStatus({ place, before, action, submit }: { readonly place: Place; readonly before: AppView["hosting"]; readonly action: Release; readonly submit: SubmitRelease }) {
  const { runtime, org, project } = place
  const live = useLive(runtime, `app/${org}/${project}`, () => appViewOf(org, project))
  if (live.kind === "failed") return <Button size="sm" variant="outline" onClick={live.retry}>Check the published version again</Button>
  if (live.kind !== "value" || live.value.hosting === before) return "Checking the published version…"
  const view = live.value
  const { app } = view.hosting
  const address = addressesOf(view).answers
  if (action === "stop" && !app.online && app.published === before.app.published) return (
    <span className="flex flex-wrap items-center gap-2">
      Stopped publishing version {app.published}
      {canRepublish(app, "Editor") ? <Button size="sm" variant="ghost" onClick={() => void submit("again", view)}>Undo</Button> : null}
    </span>
  )
  if (!publishedOffered(app)) return "The app is offline. Check App for details."
  const expected = action === "publish" ? before.app.preview : action === "previous" ? before.app.previous : typeof action === "number" ? action : before.app.published
  if (action === "stop" || app.published !== expected) return (
    <span className="flex flex-wrap items-center gap-2">
      {`Version ${app.published} is online. Check the latest status.`}
      <Button size="sm" variant="outline" onClick={() => invalidated("hosting")}>Refresh</Button>
    </span>
  )
  const receipt = action === "publish" ? `Published version ${app.published}`
    : action === "again" ? `Published again · Version ${app.published}`
    : app.published < before.app.published ? `Back to version ${app.published}` : `Version ${app.published} is published again`
  return <span className="wrap-anywhere">{address ? `${receipt} at ${address}` : receipt}</span>
}

export function ReleaseControls({ place, view, children }: { readonly place: Place; readonly view?: AppView; readonly children: ReactNode }) {
  const busyRef = useRef(false)
  const [request, setRequest] = useState<{ readonly action: Release; readonly waitingForRefresh?: AppView["hosting"] }>()
  const pending = request?.waitingForRefresh && request.waitingForRefresh !== view?.hosting ? undefined : request?.action
  const submit: SubmitRelease = async (action, current) => {
    if (busyRef.current) return
    busyRef.current = true
    setRequest({ action })
    const { org, project } = place
    const { app } = current.hosting
    const program = action === "stop" ? stopPublishing(org, project)
      : action === "publish" ? publishApp(org, project)
      : action === "again" ? republish(org, project)
      : action === "previous" ? goBack(org, project, app.previous, app.published)
      : restoreRelease(org, project, action, app.published)
    place.toast({ id: "app", title: action === "stop" ? "Stopping publication…" : "Updating the published app…" })
    const outcome = await attempt(place.runtime, program)
    busyRef.current = false
    if (outcome.kind === "failed") {
      setRequest(undefined)
      place.toast({ id: "app", title: "Could not confirm the release change.", description: outcome.error?.reason ?? "Check the published version before trying again.", variant: "danger" })
      return
    }
    setRequest({ action, waitingForRefresh: current.hosting })
    place.toast({ id: "app", title: <ReleaseStatus place={place} before={current.hosting} action={action} submit={submit} /> })
  }
  return <ReleaseContext value={{ pending, run: (action) => { if (view && pending === undefined) void submit(action, view) } }}>{children}</ReleaseContext>
}

function ReleaseButton({ action, variant, children }: { readonly action: Release; readonly variant?: "outline" | "primary" | "ghost"; readonly children: ReactNode }) {
  const release = use(ReleaseContext)
  return <Button size="sm" variant={variant} disabled={!release || release.pending !== undefined} loading={release?.pending === action} onClick={() => release?.run(action)}>{children}</Button>
}

export function PrimaryAction({ place, view, account, shown, onOpen }: { readonly place: Place; readonly view: AppView; readonly account: Account | undefined; readonly shown: Shown | undefined; readonly onOpen: (dialog: AppDialog) => void }) {
  const primary = primaryNow(view)
  if (primary === "NoAction" || (primary === "CreateTheApp" && (shown?.view.doc.screens.length ?? 0) === 0)) return null
  const dot = dotOn(primary) ? <Dot label="Something new to do" /> : null
  if (account !== undefined && seePlansFor(account, primary)) return <SeePlans project={place.project} size="sm" />
  if (primary === "OpenTheApp") return <Button asChild size="sm" variant="outline"><a href={`https://${addressesOf(view).answers}`} target="_blank" rel="noreferrer"><Icon name="arrow" />Open app</a></Button>
  if (primary === "BuildingIt") return <Button asChild size="sm" variant="outline"><Link to={to.tab(place.project, "app")}>{primarySaid.BuildingIt}</Link></Button>
  if (primary === "PublishIt") return <ReleaseButton action="publish">Publish{dot}</ReleaseButton>
  const filled = account !== undefined && heldFor(account, primary)
  return <Button size="sm" variant={filled ? "primary" : "outline"} onClick={() => onOpen(primary === "CreateTheApp" ? "create" : "update")}>{primarySaid[primary]}{dot}</Button>
}

export function BuildNotice({ place, view, onApp, opensPreview, onOpen }: { readonly place: Place; readonly view: AppView; readonly onApp: boolean; readonly opensPreview: boolean; readonly onOpen: (dialog: AppDialog) => void }) {
  const told = toldOf(view.build.builds)
  if (told === "NothingTold" || (onApp && told === "BuildFailed")) return null
  const dismiss = <Button size="sm" variant="ghost" aria-label="Dismiss" onClick={() => void done(place, dismissBuild(place.org, place.project))}><Icon name="close" /></Button>
  if (told === "PreviewIsReady") {
    return (
      <Alert variant="ok" role="status" className="m-2 flex items-center gap-2">
        <span className="grow">Your preview is ready.</span>
        {previewOffered(view.hosting.app, opensPreview) ? <Button asChild size="sm" variant="outline"><a href={`https://${addressesOf(view).preview}`} target="_blank" rel="noreferrer">Open preview</a></Button> : null}
        {dismiss}
      </Alert>
    )
  }
  const created = view.build.builds.current.kind === "Create"
  return (
    <Alert variant="destructive" role="alert" className="m-2 flex items-center gap-2">
      <span className="grow">{`The app could not be ${created ? "created" : "updated"}. Actual usage is charged.`}</span>
      <Button size="sm" variant="outline" onClick={() => onOpen(created ? "create" : "update")}>Try again</Button>
      {dismiss}
    </Alert>
  )
}

function Stages({ build }: { readonly build: Build }) {
  return (
    <ol aria-label="Stages" className="grid grid-cols-2 gap-2 sm:grid-cols-4">
      {stageNames.map((name, at) => {
        const seen = stageSeen(build, at)
        return (
          <li key={name} data-state={seen} aria-current={seen === "StageWorking" || seen === "StoppedHere" ? "step" : undefined} className="flex flex-col gap-1">
            <span className={`h-1.5 rounded-full ${seen === "StageDone" ? "bg-ok" : seen === "StageWorking" ? "bg-primary" : seen === "StoppedHere" ? "bg-destructive" : "bg-muted"}`} />
            <span className="text-sm font-medium">{name}</span>
            <span className="text-xs text-muted-foreground">{seenSaid[seen]}</span>
          </li>
        )
      })}
    </ol>
  )
}

const keyed = (lines: ReadonlyArray<Line>) =>
  lines.reduce<Array<{ readonly key: string; readonly line: Line }>>((all, line) => [...all, { key: `${line.story}-${all.filter((k) => k.line.story === line.story).length}`, line }], [])

const doingSaid: Readonly<Record<Doing, string>> = { PlanningIt: "Planning", BuildingStory: "Building", CheckingIt: "Checking", TidyingUp: "Tidying up" }

const lineSaid = (line: Line) => `${doingSaid[line.doing]} ${line.title === "" ? "the app as a whole" : `“${line.title}”`}${line.doing === "TidyingUp" ? ". Nothing for you to do." : ""}`

function LineRow({ line }: { readonly line: Line }) {
  const fixing = line.state === "Repairing"
  return (
    <li data-state={line.state} className="flex items-start gap-2 text-sm">
      {line.state === "Done" ? <Icon name="check" /> : <span aria-hidden className={`mt-1.5 size-2 shrink-0 rounded-full ${line.state === "Waiting" ? "bg-muted-foreground/40" : fixing ? "bg-warn" : "bg-primary"}`} />}
      <span className="grow">{lineSaid(line)}</span>
      <span className="text-xs text-muted-foreground">{fixing ? "Fixing a problem" : line.state}</span>
    </li>
  )
}

function Progress({ builds, canEdit, onStop }: { readonly builds: Builds; readonly canEdit: boolean; readonly onStop: () => void }) {
  const build = builds.current
  const title = build.kind === "Create" ? "Creating your app" : "Updating your app"
  const stoppable = canStop(builds, "Person")
  return (
    <section aria-label={title} className="flex flex-col gap-4 rounded-xl border border-border p-4">
      <div className="flex items-center justify-between gap-2">
        <h2 className="text-lg font-semibold tracking-tight">{title}</h2>
        {!stoppable ? <span className="text-sm text-muted-foreground">Almost done</span> : canEdit ? <Button size="sm" variant="ghost" onClick={onStop}>Stop</Button> : null}
      </div>
      <Stages build={build} />
      <p className="text-sm">{`${minutesSaid(minutesLeft(build)).replace(/^a/, "A")} left`}</p>
      <ul aria-label="What the helpers are doing" className="flex flex-col gap-2">
        {keyed(linesOf(build)).map(({ key, line }) => <LineRow key={key} line={line} />)}
      </ul>
      <p className="text-sm text-muted-foreground">Keep designing, or close the tab. The build goes on.</p>
    </section>
  )
}

function Failure({ place, build, built, canEdit, onRetry }: { readonly place: Place; readonly build: Build; readonly built: boolean; readonly canEdit: boolean; readonly onRetry: () => void }) {
  return (
    <section role="alert" className="flex flex-col gap-4 rounded-xl border border-border p-4">
      <Stages build={build} />
      <div className="flex flex-col gap-1">
        <h2 className="text-lg font-semibold tracking-tight">Something went wrong.</h2>
        <p className="text-sm text-muted-foreground">{`Actual usage is charged${built ? ", and your preview and published app are as they were" : ""}. Our team has been told.`}</p>
      </div>
      {canEdit ? (
        <div className="flex gap-2">
          <Button onClick={onRetry}>Try again</Button>
          <Button variant="ghost" onClick={() => void done(place, dismissBuild(place.org, place.project))}>Close</Button>
        </div>
      ) : null}
    </section>
  )
}

const refusedSaid: Readonly<Record<string, string>> = {
  OutOfCalls: "The build did not start: there are not enough points left.",
  NotOnPlan: "The build did not start: app builds come with the paid plans.",
  Closed: "The build did not start: this account is closed.",
}

function Part({ title, children }: { readonly title: string; readonly children: ReactNode }) {
  return (
    <li className="flex flex-col gap-2 rounded-xl border border-border p-4">
      <span className="text-xs text-muted-foreground">{title}</span>
      {children}
    </li>
  )
}

function KeptData({ address }: { readonly address: string }) {
  return <Button asChild size="sm" variant="ghost"><a href={`https://${address}/_slop/maker?next=${encodeURIComponent("/_slop/data")}`} target="_blank" rel="noreferrer" aria-label={`See what your app keeps at ${address}`}>See what your app keeps</a></Button>
}

function Full({ place, view, part, owner }: { readonly place: Place; readonly view: AppView; readonly part: keyof Kept; readonly owner: boolean }) {
  const kept = useLive(place.runtime, `kept/${place.project}`, () => keptOf(place.org, place.project))
  const { app } = view.hosting
  if (kept.kind !== "value" || !fullAt(kept.value[part], app)) return null
  const plan = `${owner ? "Your" : "The owner's"} plan, ${planName(app.plan)}, keeps ${roomSaid(addressBytesOf(app.plan))} here`
  const larger = !largerPlanOffered(app) ? "" : owner ? ", or move to a larger plan" : ", or ask the owner to move to a larger plan"
  return (
    <Alert variant="warn" className="flex flex-col gap-2">
      <strong>Full</strong>
      <p className="text-sm">{`${plan}, and it is full: what people using the app save next may be refused. Remove what it no longer needs in See what your app keeps${larger}.`}</p>
      {owner && largerPlanOffered(app) ? <SeePlans project={place.project} size="sm" /> : null}
    </Alert>
  )
}

function SignInProtection({ view, part, updatePaid }: { readonly view: AppView; readonly part: "ThePreview" | "ThePublished"; readonly updatePaid: boolean }) {
  const protection = protectionAt(view.hosting.app, part, primaryNow(view))
  return protection === "Protected" || protection === "NothingToPress" ? null : <p className="text-sm">{protectionSaid(protection, updatePaid)}</p>
}

function Track({ place, view, canEdit, owner, opensPreview, updatePaid }: { readonly place: Place; readonly view: AppView; readonly canEdit: boolean; readonly owner: boolean; readonly opensPreview: boolean; readonly updatePaid: boolean }) {
  const { app, takenDown } = view.hosting
  const previewOpens = previewOffered(app, opensPreview)
  const addresses = addressesOf(view)
  const building = running(view.build.builds.current)
  const publish = <ReleaseButton action="publish">Publish{behind(app) ? <Dot label="The preview is newer" /> : null}</ReleaseButton>
  const again = app.published > 0 && app.published === app.preview
  const publishAgain = <ReleaseButton action="again" variant={again ? "primary" : "outline"}>{again ? "Publish" : `Publish version ${app.published} again`}</ReleaseButton>
  return (
    <div className="flex flex-col gap-2">
      <ol aria-label={owner ? "Your app" : "This app"} className="grid gap-3 md:grid-cols-2">
        <Part title="Preview">
          {previewOpens ? <a href={`https://${addresses.preview}`} target="_blank" rel="noreferrer" className="font-medium break-all">{addresses.preview}</a> : <span className="font-medium break-all">{addresses.preview}</span>}
          <span className="text-sm text-muted-foreground">{`Version ${app.preview}`}</span>
          {takenDown.preview !== "" ? (
            <>
              <strong>Taken down</strong>
              <p className="text-sm">{takenDown.preview}</p>
              <p className="text-sm text-muted-foreground">It opens for nobody, you included, until our team puts it back.</p>
            </>
          ) : null}
          {building ? <p className="text-sm">A newer one is being built.</p> : view.build.outOfDate ? <p className="text-sm">The design has changed since.</p> : null}
          {previewOpens ? (
            <div className="flex flex-wrap gap-2">
              <Button asChild size="sm" variant="outline"><a href={`https://${addresses.preview}`} target="_blank" rel="noreferrer" aria-label="Open the preview">Open</a></Button>
              {canEdit ? <Button asChild size="sm" variant="outline"><Link to={to.share(place.project, "app")} aria-label="Share the preview">Share</Link></Button> : null}
              {canEdit ? <KeptData address={addresses.preview} /> : null}
            </div>
          ) : takenDown.preview === "" && previewOffered(app, true) ? <p className="text-sm text-muted-foreground">Ask the owner to invite you to the preview.</p> : null}
          {canEdit && previewOpens ? <SignInProtection view={view} part="ThePreview" updatePaid={updatePaid} /> : null}
          {canEdit && previewOpens ? <Full place={place} view={view} part="preview" owner={owner} /> : null}
        </Part>
        <Part title="Published">
          {takenDown.published !== "" ? (
            <>
              <strong>Taken down</strong>
              <p className="text-sm">{takenDown.published}</p>
            </>
          ) : app.published > 0 && app.online ? (
            <>
              {publishedOffered(app) ? <a href={`https://${addresses.answers}`} target="_blank" rel="noreferrer" className="font-medium break-all">{addresses.answers}</a> : <span className="font-medium break-all">{addresses.answers}</span>}
              <span className="text-sm text-muted-foreground">{`Version ${app.published}`}</span>
              {app.paused ? <p className="text-sm">Paused with your plan. It opens again once your plan is back.</p> : null}
              {app.published < app.preview ? <p className="text-sm">The preview is newer.</p> : null}
              <div className="flex flex-wrap gap-2">
                {canEdit && canPublish(app, "Owner") ? publish : null}
                {publishedOffered(app) ? <Button asChild size="sm" variant="outline"><a href={`https://${addresses.answers}`} target="_blank" rel="noreferrer" aria-label="Open the published app">Open</a></Button> : null}
                {canEdit ? <ReleaseButton action="stop" variant="ghost">Stop publishing</ReleaseButton> : null}
                {canEdit && publishedOffered(app) ? <KeptData address={addresses.answers} /> : null}
              </div>
              {canEdit && publishedOffered(app) ? <SignInProtection view={view} part="ThePublished" updatePaid={updatePaid} /> : null}
              {canEdit && publishedOffered(app) ? <Full place={place} view={view} part="published" owner={owner} /> : null}
            </>
          ) : (
            <>
              <strong>{app.published > 0 ? "Not published" : "Not published yet"}</strong>
              <p className="text-sm text-muted-foreground">{`Publishing opens it to anyone at ${addresses.answers}. Publishing uses no extra points.`}</p>
              {canEdit ? (
                <div className="flex flex-wrap gap-2">
                  {canRepublish(app, "Owner") ? publishAgain : null}
                  {!again && canPublish(app, "Owner") ? publish : null}
                </div>
              ) : null}
            </>
          )}
        </Part>
      </ol>
      <p className="text-sm text-muted-foreground">Anything saved in the preview stays in the preview, and your published app keeps its own. What you put up on the preview’s Site can be copied to it from See what your app keeps.</p>
    </div>
  )
}

function DomainRow({ place, view, canEdit }: { readonly place: Place; readonly view: AppView; readonly canEdit: boolean }) {
  const dom = view.domain
  const [word, tone] = domainWords[domainSaid(dom, view.hosting.app)]
  return (
    <li className="flex flex-wrap items-center gap-3 p-3">
      <span className="w-20 text-xs text-muted-foreground">Domain</span>
      {dom.standing === "NoDomain" ? <span className="grow text-sm text-muted-foreground">An address of your own, like myshop.com</span> : (
        <span className="flex grow flex-wrap items-center gap-2">
          <strong className="break-all">{dom.bare || dom.host}</strong>
          <Badge variant={tone} dot>{word}</Badge>
        </span>
      )}
      {canEdit || dom.standing !== "NoDomain" ? <Button asChild size="sm" variant="outline"><Link to={to.tab(place.project, "domain")}>{!canEdit ? "View" : dom.standing === "NoDomain" ? "Add a domain" : "Manage"}</Link></Button> : null}
    </li>
  )
}

function Details({ place, view, canEdit, onOpen }: { readonly place: Place; readonly view: AppView; readonly canEdit: boolean; readonly onOpen: (dialog: AppDialog) => void }) {
  const { app } = view.hosting
  return (
    <ul className="flex flex-col divide-y divide-border rounded-xl border border-border">
      <li className="flex flex-wrap items-center gap-3 p-3">
        <span className="w-20 text-xs text-muted-foreground">Address</span>
        <strong className="grow break-all">{addressesOf(view).published}</strong>
        {canEdit ? <Button size="sm" variant="outline" aria-label="Change the app's address" onClick={() => onOpen("rename")}>Change</Button> : null}
      </li>
      <DomainRow place={place} view={view} canEdit={canEdit} />
      {view.hosting.app.previous > 0 && view.hosting.takenDown.published === "" ? (
        <li className="flex flex-wrap items-center gap-3 p-3">
          <span className="w-20 text-xs text-muted-foreground">Previous</span>
          <span className="flex grow flex-col">
            <span>{`Version ${app.previous}`}</span>
            <span className="text-sm text-muted-foreground">Going back changes the app, not what its users have saved.</span>
          </span>
          {canEdit ? <ReleaseButton action="previous" variant="outline">Go back to the previous version</ReleaseButton> : null}
        </li>
      ) : null}
    </ul>
  )
}

const checkSaid: Readonly<Record<Rule["state"], string>> = { NotChecked: "not checked yet", Proved: "proved", Tested: "tested", Failing: "failing" }

const ruleSource = import.meta.env.DEV ? "Results from build scripts (simulated)" : "Results from build scripts"

const countedSaid = (states: ReadonlyArray<Rule["state"]>) => {
  const counted = (["Proved", "Tested", "Failing", "NotChecked"] as const).flatMap((state) => {
    const n = states.filter((s) => s === state).length
    return n === 0 ? [] : [`${n} ${checkSaid[state]}`]
  })
  return counted.length === 0 ? "None" : counted.join(", ")
}

function Facts({ facts }: { readonly facts: ReadonlyArray<readonly [string, string]> }) {
  return (
    <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 text-sm">
      {facts.map(([term, value]) => <div key={term} className="contents"><dt className="text-muted-foreground">{term}</dt><dd className="break-all">{value}</dd></div>)}
    </dl>
  )
}

const stageWords: Readonly<Record<Stage, string>> = { NotStarted: "not started", Planning: "planning", Building: "building", Checking: "checking", PreviewReady: "preview ready", Failed: "failed", Stopped: "stopped", Refused: "refused" }

const whyWords: Readonly<Record<Why, string>> = { NoReason: "", OutOfCalls: "not enough points", NotOnPlan: "not on the plan", Closed: "the account is closed", Unplanned: "no plan was made", Broken: "a step kept failing", Halted: "stopped by slop.tech" }

const stepWords: Readonly<Record<StepState, string>> = { Waiting: "waiting", Working: "working", Repairing: "being repaired", Done: "done" }

const activityWords: Readonly<Record<Activity, string>> = { Idle: "", Starting: "starting", Reading: "reading the code", Writing: "writing code", Commanding: "running a command", Testing: "testing" }

function Technical({ builds, stories, canEdit, exportable, onExport }: { readonly builds: Builds; readonly stories: ReadonlyArray<Story>; readonly canEdit: boolean; readonly exportable: boolean; readonly onExport: () => void }) {
  const build = builds.current
  const checked = build.stage === "PreviewReady" ? builds.rules : keptRules(build, builds)
  const asked = build.asked.map((id) => stories.find((story) => story.id === id)?.title ?? "a story since deleted")
  const steps = Object.entries(build.steps).map(([task, step]) => [`Step ${Number(task) + 1}`, `${step.title === "" ? "the app as a whole" : step.title}: ${[stepWords[step.state], activityWords[step.activity]].filter((word) => word !== "").join(", ")}`] as const)
  const stages: ReadonlyArray<readonly [string, ReadonlyArray<readonly [string, string]>]> = [
    ["Planning", [["Planner's call", build.call === "" ? "None yet" : `${build.call}, ${build.recorded ? "recorded" : "not recorded yet"}`], ["Stories asked", asked.length === 0 ? "None" : asked.join(", ")], ["Rules written", String(build.rules.length)]]],
    ["Building", [["Steps", `${steps.length} planned, ${Object.values(build.steps).filter((s) => s.state === "Done").length} done`], ...steps, ["Repaired", build.repaired ? "Yes" : "No"]]],
    ["Checking", [["Merged into the app's code", build.merged ? "Yes" : "No"], ["Rules", countedSaid(checked.map((r) => r.state))]]],
    ["Preview ready", [["Preview live", build.previewed ? "Yes" : "No"], ["Built from", builds.built < 0 ? "Not built yet" : `Version ${builds.built} of the design`]]],
  ]
  return (
    <section data-advanced aria-label="Technical detail">
      <Disclosure summary="Technical detail" className="rounded-xl border border-border p-3">
        <div className="flex flex-col gap-3">
          <Facts facts={[["Build", build.number === 0 ? "None yet" : `${build.number}, ${build.kind === "Create" ? "a first build" : "an update"}, ${stageWords[build.stage]}${whyWords[build.why] === "" ? "" : ` (${whyWords[build.why]})`}`]]} />
          {stages.map(([name, facts], at) => (
            <section key={name} aria-label={`${name} detail`} className="flex flex-col gap-1">
              <h3 className="text-xs font-medium text-muted-foreground">{`${name} · ${build.number === 0 ? "Not started" : seenSaid[stageSeen(build, at)]}`}</h3>
              <Facts facts={facts} />
              {name === "Checking" && checked.some((r) => r.state !== "NotChecked") ? <p className="text-xs text-muted-foreground">{ruleSource}</p> : null}
            </section>
          ))}
          {canEdit && exportable && codeOffered(builds) ? <div className="flex"><Button size="sm" variant="outline" onClick={onExport}><Icon name="download" />Download app code</Button></div> : null}
        </div>
      </Disclosure>
    </section>
  )
}

function Releases({ view, onExport }: { readonly view: AppView; readonly onExport: () => void }) {
  const { app } = view.hosting
  const previousOffered = app.previous > 0 && view.hosting.takenDown.published === ""
  const others = [...app.released].reverse().filter((version) => !(previousOffered && version === app.previous))
  return (
    <section aria-label="App versions" className="flex flex-col gap-3 rounded-xl border border-border p-3">
      <div className="flex flex-wrap items-center gap-2">
        <h3 className="grow text-sm font-semibold">App versions</h3>
        <Button size="sm" variant="outline" onClick={onExport}><Icon name="download" />Export project</Button>
      </div>
      {app.released.length === 0 ? <p className="text-sm text-muted-foreground">Versions you publish will appear here.</p> : (
        <Disclosure summary="Published versions">
          <p className="text-sm text-muted-foreground">Going back changes the published app. Your design, preview and what your app’s users saved stay as they are.</p>
          <ol className="mt-2 divide-y divide-border">
            {others.map((version) => (
              <li key={version} className="flex items-center gap-2 py-2 text-sm">
                <span className="grow">Version {version}</span>
                {version === app.published ? <span>{app.online && !app.paused && app.publishedDown === "" ? "Live" : "Offline"}</span> : null}
                {canRestoreRelease(app, version, app.published, "Editor") ? (
                  <ReleaseButton action={version} variant="outline">{version < app.published ? `Go back to version ${version}` : `Publish version ${version} again`}</ReleaseButton>
                ) : null}
              </li>
            ))}
          </ol>
        </Disclosure>
      )}
    </section>
  )
}

interface PaneProps {
  readonly owner: boolean
  readonly onExport: () => void
  readonly place: Place
  readonly view: AppView | undefined
  readonly failed: ReactNode
  readonly shown: Shown | undefined
  readonly account: Account | undefined
  readonly canEdit: boolean
  readonly opensPreview: boolean
  readonly gate: Gate
  readonly onOpen: (dialog: AppDialog) => void
}

export function AppPane({ place, view, failed, shown, account, canEdit, opensPreview, gate, onOpen, owner, onExport }: PaneProps) {
  if (failed !== null) return <div className="flex-1 p-4">{failed}</div>
  if (view === undefined || shown === undefined) return <Skeleton className="m-4 flex-1 rounded-xl" />
  const { builds } = view.build
  const build = builds.current
  const primary = primaryNow(view)
  const technical = buildDetailOn(gate, "AppPage") ? <Technical builds={builds} stories={shown.view.doc.stories} canEdit={canEdit} exportable={anyVersionExportable(view.hosting.app, "Editor")} onExport={onExport} /> : null
  const retry = () => onOpen(build.kind === "Create" ? "create" : "update")
  const top = running(build) ? <Progress builds={builds} canEdit={canEdit} onStop={() => onOpen("stop")} />
    : toldOf(builds) === "BuildFailed" ? <Failure place={place} build={build} built={builds.built >= 0} canEdit={canEdit} onRetry={retry} />
    : build.stage === "Refused" ? <Alert variant="destructive">{refusedSaid[build.why] ?? "The build did not start."}</Alert>
    : null
  const screens = shown.view.doc.screens.length
  const stories = shown.view.doc.stories.length
  return (
    <div className="flex min-h-0 flex-1 flex-col overflow-y-auto p-3 md:p-6">
      <div className="mx-auto flex w-full max-w-3xl flex-col gap-4">
        {top}
        {builds.built >= 0 ? (
          <>
            <h2 className="sr-only">{owner ? "Your app" : "This app"}</h2>
            {canEdit && primary === "UpdateTheApp" ? (
              <div className="flex flex-col gap-2">
                <div className="flex flex-wrap items-center gap-2">
                  <p className="grow text-sm">The design has changed since the app was built.</p>
                  {account !== undefined && seePlansFor(account, primary) ? <SeePlans project={place.project} size="sm" /> : (
                    <Button size="sm" variant={account !== undefined && heldFor(account, primary) ? "primary" : "outline"} disabled={account === undefined || !heldFor(account, primary)} onClick={() => onOpen("update")}>{costSaid("UpdateApp")}<Dot label="The design is newer" /></Button>
                  )}
                </div>
                {account !== undefined && !seePlansFor(account, primary) && !heldFor(account, primary) ? <Short project={place.project} work="UpdateApp" account={account} /> : null}
              </div>
            ) : null}
            <Track place={place} view={view} canEdit={canEdit} owner={owner} opensPreview={opensPreview} updatePaid={account !== undefined && updateIsPaidFor(account)} />
            <Details place={place} view={view} canEdit={canEdit} onOpen={onOpen} />
            {canEdit ? <Releases view={view} onExport={onExport} /> : null}
            {owner ? <NativeReleases place={place} view={view} /> : null}
          </>
        ) : running(build) ? null : screens === 0 ? (
          <EmptyState title="Nothing to build yet">
            <p>Describe your app in the chat, and come back when you like what you see.</p>
            <Button asChild variant="outline"><Link to={to.tab(place.project, "design")}>Go to the design</Link></Button>
          </EmptyState>
        ) : (
          <section aria-label="Create the app" className="flex flex-col gap-4">
            <div className="flex flex-col gap-1">
              <h2 className="text-lg font-semibold tracking-tight">Make it a real app</h2>
              <p className="text-muted-foreground">{`Your design becomes a working app at its own address, in ${minutesSaid(estimate(stories))}, built from your ${screens === 1 ? "screen" : `${screens} screens`} and ${stories === 1 ? "story" : `${stories} stories`}.`}</p>
            </div>
            {!canEdit ? null : account !== undefined && seePlansFor(account, "CreateTheApp") ? (
              <div className="flex flex-col gap-2">
                <p>App builds come with the paid plans. Your design and stories stay yours to keep working on.</p>
                <div><SeePlans project={place.project} size="lg" /></div>
              </div>
            ) : (
              <div className="flex flex-col gap-2">
                <div><Button size="lg" variant={account !== undefined && heldFor(account, "CreateTheApp") ? "primary" : "outline"} disabled={account === undefined || !heldFor(account, "CreateTheApp")} onClick={() => onOpen("create")}>{costSaid("CreateApp")}</Button></div>
                {account !== undefined && !heldFor(account, "CreateTheApp") ? <Short project={place.project} work="CreateApp" account={account} /> : null}
              </div>
            )}
          </section>
        )}
        {technical}
      </div>
    </div>
  )
}

function NameField({ domain, name, onName, refused }: { readonly domain: string; readonly name: string; readonly onName: (name: string) => void; readonly refused: NameRefused | undefined }) {
  return (
    <div className="flex flex-col gap-1.5">
      <Label htmlFor="app-name">Address</Label>
      <span className="flex items-center gap-1">
        <Input id="app-name" value={name} aria-invalid={refused !== undefined} onChange={(event) => onName(event.target.value)} />
        <span className="text-muted-foreground">.{domain}</span>
      </span>
      {refused === undefined || refused.refusal === "Free" ? null : (
        <p role="alert" className="text-sm">
          {`${refusalSaid[refused.refusal]} `}
          <button type="button" className="underline" onClick={() => onName(nameToUse(false, name, refused.suggestion))}>{`Use ${refused.suggestion}`}</button>
        </p>
      )}
    </div>
  )
}

interface NamingProps {
  readonly domain: string
  readonly title: string
  readonly start: string
  readonly submit: string
  readonly note: ReactNode
  readonly disabled?: boolean
  readonly runtime: AppRuntime
  readonly run: (name: string) => AppEffect
  readonly onClose: () => void
  readonly onDone: () => void
}

function Naming({ domain, title, start, submit, note, disabled = false, runtime, run, onClose, onDone }: NamingProps) {
  const [name, setName] = useState(start)
  const [busy, setBusy] = useState(false)
  const [refused, setRefused] = useState<NameRefused | undefined>(undefined)
  const [problem, setProblem] = useState<string | undefined>(undefined)
  const go = async () => {
    setBusy(true)
    const outcome = await attempt(runtime, run(name.trim()))
    setBusy(false)
    if (outcome.kind === "ok") return onDone()
    const error = outcome.error
    if (error instanceof NameRefused) return setRefused(error)
    setProblem(error instanceof Refused ? error.reason : "Nothing changed. Try again.")
  }
  return (
    <Dialog open onOpenChange={(next) => (next ? undefined : onClose())}>
      <DialogContent>
        <DialogTitle>{title}</DialogTitle>
        <form className="flex flex-col gap-4" onSubmit={(event) => { event.preventDefault(); void go() }}>
          {problem === undefined ? null : <Alert variant="destructive">{problem}</Alert>}
          <NameField domain={domain} name={name} onName={(next) => { setName(next); setRefused(undefined) }} refused={refused} />
          {note}
          <div className="flex justify-end gap-2">
            <DialogClose asChild><Button type="button" variant="ghost">Cancel</Button></DialogClose>
            <Button type="submit" loading={busy} disabled={busy || disabled || name.trim() === ""}>{submit}</Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  )
}

export function AppDialogs({ place, view, shown, account, name, open, onClose }: { readonly place: Place; readonly view: AppView; readonly shown: Shown | undefined; readonly account: Account | undefined; readonly name: string; readonly open: AppDialog; readonly onClose: () => void }) {
  const toApp = () => {
    onClose()
    navigate(to.tab(place.project, "app"))
  }
  if (open === "create") {
    const granted = account !== undefined && heldFor(account, "CreateTheApp")
    const held = view.name.name
    const run = (chosen: string) => createApp(place.org, place.project, chosen, held)
    return (
      <Naming
        domain={view.name.domain ?? "slop.tech"}
        title="Create app"
        start={held === "" ? slugOf(name) : held}
        submit={costSaid("CreateApp")}
        disabled={!granted || (shown?.view.doc.screens.length ?? 0) === 0}
        note={(
          <>
            {held === "" ? null : <p className="text-sm text-muted-foreground">{`${addressesOf(view).published} is already this app's. Another address lets that one go.`}</p>}
            <p className="text-sm text-muted-foreground">It is built from your design and stories as they are now. You pay for actual model and compute usage as the build runs.</p>
            {account !== undefined && !granted ? <Short project={place.project} work="CreateApp" account={account} /> : null}
          </>
        )}
        runtime={place.runtime}
        run={run}
        onClose={onClose}
        onDone={toApp}
      />
    )
  }
  if (open === "rename") {
    const run = (chosen: string) => renameApp(place.org, place.project, chosen)
    const { published, preview } = addressesOf(view)
    return (
      <Naming
        domain={view.name.domain ?? "slop.tech"}
        title="Change the app's address"
        start={view.name.name}
        submit="Change address"
        note={<p className="text-sm">{`${published} and ${preview} will stop working. Anyone who kept the old address will need the new one. People signed in to your app sign in again.`}</p>}
        runtime={place.runtime}
        run={run}
        onClose={onClose}
        onDone={() => { onClose(); place.toast({ id: "app", title: "The app's address changed" }) }}
      />
    )
  }
  if (open === "update") return <UpdateApp place={place} view={view} account={account} onClose={onClose} onDone={toApp} />
  if (open === "stop") return <StopBuild place={place} onClose={onClose} />
  return null
}

function UpdateApp({ place, view, account, onClose, onDone }: { readonly place: Place; readonly view: AppView; readonly account: Account | undefined; readonly onClose: () => void; readonly onDone: () => void }) {
  const { runtime, org, project } = place
  const history = useLive(runtime, `history/${org}/${project}`, () => historyOf(org, project))
  const [busy, setBusy] = useState(false)
  const built = view.build.builds.built
  const entries = history.kind === "value" ? history.value : []
  const since = changesSince(entries.map(({ version, parent }) => ({ version, parent })), entries.find((entry) => entry.shown)?.version ?? -1, built)
  const listed = entries.filter((entry) => since.includes(entry.version))
  const held = account !== undefined && heldFor(account, "UpdateTheApp")
  const go = async () => {
    setBusy(true)
    const ok = await done(place, updateApp(org, project, view.name.name))
    setBusy(false)
    if (ok) onDone()
  }
  return (
    <Dialog open onOpenChange={(next) => (next ? undefined : onClose())}>
      <DialogContent>
        <DialogTitle>Update app</DialogTitle>
        <div className="flex flex-col gap-4">
          {history.kind === "failed" ? <LoadFailed why={history.error} retry={history.retry} subject="What changed" /> : null}
          {history.kind === "waiting" ? <Skeleton className="h-16 rounded-md" /> : history.kind === "failed" ? null : listed.length > 0 ? (
            <div className="flex flex-col gap-1">
              <p>Since the app was built:</p>
              <ul className="list-disc pl-5 text-sm">
                {listed.slice(0, 5).map((entry) => <li key={entry.version}>{historySaid(entry, place.nameOf)}</li>)}
                {listed.length > 5 ? <li className="text-muted-foreground">{`and ${listed.length - 5} more`}</li> : null}
              </ul>
            </div>
          ) : <p>The design went back to an earlier version than the app was built from.</p>}
          <p className="text-sm text-muted-foreground">Helpers build only what changed, then check it. Your published app stays as it is until you publish.</p>
          {account !== undefined && !held ? <Short project={place.project} work="UpdateApp" account={account} /> : null}
          <div className="flex justify-end gap-2">
            <DialogClose asChild><Button type="button" variant="ghost">Cancel</Button></DialogClose>
            <Button loading={busy} disabled={busy || !held} onClick={() => void go()}>{costSaid("UpdateApp")}</Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  )
}

function StopBuild({ place, onClose }: { readonly place: Place; readonly onClose: () => void }) {
  const [busy, setBusy] = useState(false)
  const stop = async () => {
    setBusy(true)
    const ok = await done(place, stopBuild(place.org, place.project), "Stopped. Actual usage is charged.")
    setBusy(false)
    if (ok) onClose()
  }
  return (
    <Dialog open onOpenChange={(next) => (next ? undefined : onClose())}>
      <DialogContent>
        <DialogTitle>Stop building?</DialogTitle>
        <p>You pay for usage so far. Your preview and published app stay as they are. You can start again whenever you like.</p>
        <div className="flex justify-end gap-2">
          <DialogClose asChild><Button type="button" variant="ghost">Keep going</Button></DialogClose>
          <Button variant="destructive" loading={busy} disabled={busy} onClick={() => void stop()}>Stop</Button>
        </div>
      </DialogContent>
    </Dialog>
  )
}

export function StoryRules({ builds, story }: { readonly builds: Builds | undefined; readonly story: { readonly id: number; readonly title: string } }) {
  if (builds === undefined) return null
  const rules = storyRules(builds, story.id)
  const said = rulesSaid(builds, story.id)
  return (
    <section data-advanced aria-label={`Rules of ${story.title}`} className="flex flex-col gap-2 border-t border-border pt-3">
      <h3 className="text-xs font-medium text-muted-foreground">Rules{rules.some((r) => r.state !== "NotChecked") ? ` · ${ruleSource}` : ""}</h3>
      {said === "WrittenWhenCreated" ? <p className="text-sm text-muted-foreground">No rules yet. They are written when the app is created.</p> : said === "NoneInTheLastBuild" ? <p className="text-sm text-muted-foreground">The last build wrote no rules for this story.</p> : (
        <ul className="flex flex-col gap-2">
          {rules.map((rule) => (
            <li key={rule.quint} className="flex flex-col gap-1 text-sm">
              <span className="flex items-start justify-between gap-2"><span>{rule.text}</span><span className="text-xs text-muted-foreground">{checkSaid[rule.state]}</span></span>
              <Disclosure summary="Formal model"><CodeBlock code={rule.quint} /></Disclosure>
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}
