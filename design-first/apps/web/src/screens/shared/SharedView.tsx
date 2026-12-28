// spec/web/index.md, "Story: Share a project and open what is shared"; spec/web/index.md, "A visitor of a link gives a name before their first comment, and the page keeps it"; spec/web/index.md, "A visitor sees only their own comments, each waiting on the owner until the change it asked for lands, then done"; spec/review/index.md, "Story: Share the design"
import { Button, EmptyState, Input, Label, Skeleton, Textarea, useToast } from "@repo/ui"
import { ids, type OrgId, type ProjectId } from "@vc/kit"
import { type FormEvent, useState } from "react"
import type { Comment, Doc } from "../../../gen/design.effect.vibe"
import { useMachine } from "../../../gen/web.react.ts"
import { type Seen, seenAs, screenOfStep } from "../../../gen/web.effect.vibe"
import { designOf, type Shown } from "../../design.vibe"
import { Icon } from "../../Icon.tsx"
import { Link } from "../../Link.tsx"
import { useLive } from "../../live.ts"
import { to } from "../../routes.ts"
import { attempt } from "../../run.ts"
import type { Viewer } from "../../session.vibe"
import { Paused } from "../../shell/Shell.tsx"
import { type AppRuntime, nameVisitor, visitorName } from "../../runtime.vibe"
import { projectNamed, report } from "../../sharing.vibe"
import { FormDialog } from "../projects/ProjectDialogs.tsx"
import { DesignCanvas } from "../project/Design.tsx"
import { Presence } from "../project/Presence.tsx"
import { elementIn, partName } from "../project/words.ts"

const seenSaid: Readonly<Record<Seen, string>> = { WaitsOnTheOwner: "Sent to the owner", Landed: "Done", SetAside: "Set aside" }

function GiveName({ runtime, link }: { readonly runtime: AppRuntime; readonly link: string }) {
  const [name, setName] = useState("")
  const given = name.trim().slice(0, 60)
  const submit = (event: FormEvent) => {
    event.preventDefault()
    if (given) void attempt(runtime, nameVisitor(link, given))
  }
  return (
    <form data-story='spec/web/index.md, "Story: Share a project and open what is shared"' data-quint="giveName" className="flex flex-col gap-2" onSubmit={submit}>
      <Label htmlFor="visitor-name">Your name, so the owner knows who commented</Label>
      <Input id="visitor-name" autoFocus autoComplete="name" maxLength={60} value={name} onChange={(event) => setName(event.target.value)} />
      <Button type="submit" size="sm" className="self-end" disabled={given === ""}>Continue</Button>
    </form>
  )
}

function Stories({ runtime, doc }: { readonly runtime: AppRuntime; readonly doc: Doc }) {
  const { send } = useMachine(runtime)
  if (doc.stories.length === 0) return <p className="text-sm text-muted-foreground">No stories yet.</p>
  return (
    <ol className="flex flex-col gap-4">
      {doc.stories.map((story) => (
        <li key={story.id} className="flex flex-col gap-1">
          <h3 className="font-medium">{story.title}</h3>
          {story.purpose === "" ? null : <p className="text-sm text-muted-foreground">{story.purpose}</p>}
          <ol className="flex list-decimal flex-col gap-1 pl-5 text-sm">
            {story.steps.map((step) => (
              <li key={step.id}>
                {step.links.length === 0 ? step.text : (
                  <button type="button" className="text-left underline-offset-2 hover:underline" onClick={() => void send({ type: "showStep", stepId: step.id, screen: screenOfStep(doc, step.id) })}>{step.text}</button>
                )}
              </li>
            ))}
          </ol>
        </li>
      ))}
    </ol>
  )
}

function YourComments({ shown, comments }: { readonly shown: Shown; readonly comments: ReadonlyArray<Comment> }) {
  if (comments.length === 0) return <p className="text-sm text-muted-foreground">Switch to Comment and pick any part of the design to say what should change.</p>
  return (
    <ul className="flex flex-col gap-2">
      {comments.map((c) => (
        <li key={c.id} className="flex flex-col gap-0.5 rounded-md border border-border p-2 text-sm">
          <span>{c.text}</span>
          <span className="text-xs text-muted-foreground">{`${partName(elementIn(shown.screens, c.element))} · ${seenSaid[seenAs(c)]}`}</span>
        </li>
      ))}
    </ul>
  )
}

function Report({ runtime, org, project, onClose }: { readonly runtime: AppRuntime; readonly org: OrgId; readonly project: ProjectId; readonly onClose: () => void }) {
  const { toast } = useToast()
  const [why, setWhy] = useState("")
  const [busy, setBusy] = useState(false)
  const [problem, setProblem] = useState<string | undefined>(undefined)
  const submit = async () => {
    if (why.trim() === "") return setProblem("Say what is wrong with it.")
    setBusy(true)
    const outcome = await attempt(runtime, report(org, project, why.trim()))
    setBusy(false)
    if (outcome.kind === "failed") return setProblem(outcome.error?.reason ?? "The report was not sent. Try again.")
    toast({ title: "Thank you. slop.tech will look at it.", variant: "success" })
    onClose()
  }
  return (
    <FormDialog title="Report this page" open busy={busy} problem={problem} submit="Send report" onClose={onClose} onSubmit={() => void submit()}>
      <div className="flex flex-col gap-1.5">
        <Label htmlFor="report-why">What is wrong with it?</Label>
        <Textarea id="report-why" value={why} onChange={(event) => setWhy(event.target.value)} />
      </div>
    </FormDialog>
  )
}

function Visit({ runtime, viewer, org, project, link }: { readonly runtime: AppRuntime; readonly viewer: Viewer | undefined; readonly org: OrgId; readonly project: ProjectId; readonly link: string }) {
  const saved = useLive(runtime, `visitor/${link}`, () => visitorName)
  const visitor = saved.kind === "value" ? saved.value : ""
  const named = useLive(runtime, `named/${project}/${link}`, () => projectNamed(org, project))
  const design = useLive(runtime, `design/${org}/${project}/${link}`, () => designOf(org, project))
  const [reporting, setReporting] = useState(false)
  const name = named.kind === "value" ? named.value : ""
  const shown = design.kind === "value" ? design.value : undefined
  if (design.kind === "failed") {
    return (
      <div className="flex min-h-dvh items-center justify-center p-6">
        <h1 className="sr-only">Shared design</h1>
        <EmptyState title="This link does not open anything now">
          <p className="text-sm text-muted-foreground">The owner may have stopped sharing it.</p>
          <Link to={to.home}>slop.tech</Link>
        </EmptyState>
      </div>
    )
  }
  return (
    <div className="flex h-dvh flex-col bg-background pt-safe-top">
      <header className="flex min-h-14 shrink-0 items-center gap-2 border-b border-border bg-card px-3 py-2 md:px-4">
        <Link to={to.home} aria-label="slop.tech" className="rounded-md p-1.5 text-foreground no-underline hover:bg-muted"><Icon name="brand" className="size-5.5" /></Link>
        <h1 className="min-w-0 flex-1 truncate text-base font-semibold tracking-tight">{name === "" ? "Shared design" : name}</h1>
        <Presence runtime={runtime} org={org} project={project} as={visitor} />
      </header>
      {viewer ? <Paused runtime={runtime} viewer={viewer} /> : null}
      <main id="view" className="flex min-h-0 flex-1 flex-col md:flex-row">
        <div className="flex min-h-[60dvh] flex-1 flex-col md:min-h-0">
          {shown === undefined ? <Skeleton className="m-4 flex-1 rounded-xl" /> : (
            <DesignCanvas place={{ runtime, org, project, nameOf: () => "Someone" }} shown={shown} talk={undefined} canEdit={false} storiesAt="#stories" ask={visitor === "" ? <GiveName runtime={runtime} link={link} /> : undefined} />
          )}
        </div>
        <div className="flex flex-col gap-6 overflow-y-auto border-t border-border p-4 md:w-80 md:border-t-0 md:border-l">
          <section aria-labelledby="stories" className="flex flex-col gap-3">
            <h2 id="stories" className="text-sm font-semibold">Stories</h2>
            {shown === undefined ? <Skeleton className="h-24 rounded-md" /> : <Stories runtime={runtime} doc={shown.view.doc} />}
          </section>
          <section aria-labelledby="your-comments" className="flex flex-col gap-3">
            <h2 id="your-comments" className="text-sm font-semibold">Your comments</h2>
            {shown === undefined ? null : <YourComments shown={shown} comments={shown.view.comments} />}
          </section>
          <footer className="mt-auto">
            <Button size="sm" variant="ghost" onClick={() => setReporting(true)}><Icon name="flag" />Report this page</Button>
          </footer>
        </div>
      </main>
      {reporting ? <Report runtime={runtime} org={org} project={project} onClose={() => setReporting(false)} /> : null}
    </div>
  )
}

export function SharedView({ runtime, viewer, org, project, link }: { readonly runtime: AppRuntime; readonly viewer: Viewer | undefined; readonly org: string; readonly project: string; readonly link: string }) {
  const orgId = ids.parse("OrgId", org)
  const projectId = ids.parse("ProjectId", project)
  if (orgId === undefined || projectId === undefined) {
    return (
      <div className="flex min-h-dvh items-center justify-center p-6">
        <h1 className="sr-only">Shared design</h1>
        <EmptyState title="There is nothing at this address"><Link to={to.home}>slop.tech</Link></EmptyState>
      </div>
    )
  }
  return <Visit runtime={runtime} viewer={viewer} org={orgId} project={projectId} link={link} />
}
