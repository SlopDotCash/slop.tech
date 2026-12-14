// spec/web/index.md, "Story: Work with my teams"; spec/web/index.md, "An invitation lets the intended person join or tells them they already belong, the team is gone or the invitation is for someone else"; spec/web/index.md, "A deleted team leaves People and the account menu, and its invitation says it was deleted"; spec/identity/index.md, "Story: Work as a team"
import { Button, Skeleton, useToast } from "@repo/ui"
import { useState } from "react"
import { inviteSeen } from "../../../gen/web.effect.vibe"
import { joinTeam, spacesOf } from "../../account.vibe"
import { Link } from "../../Link.tsx"
import { useLive } from "../../live.ts"
import { navigate } from "../../location.ts"
import { to } from "../../routes.ts"
import { attempt } from "../../run.ts"
import type { AppRuntime } from "../../runtime.vibe"
import { signOut, type Viewer } from "../../session.vibe"
import { LoadFailed } from "../../shell/Notices.tsx"

export function Invitation({ runtime, viewer, org, invitedAs }: { readonly runtime: AppRuntime; readonly viewer: Viewer; readonly org: string; readonly invitedAs: string | undefined }) {
  const { toast } = useToast()
  const live = useLive(runtime, `spaces/${viewer.id}`, () => spacesOf(viewer.id))
  const [busy, setBusy] = useState(false)
  if (live.kind === "failed") return <div className="mx-auto max-w-md"><h1 className="sr-only">Invitation</h1><LoadFailed why={live.error} retry={live.retry} subject="Your invitation" /></div>
  if (live.kind === "waiting") return <div className="mx-auto max-w-md"><h1 className="sr-only">Invitation</h1><Skeleton className="h-40 w-full rounded-xl" /></div>
  const team = live.value.find((space) => space.org === org)
  const seen = inviteSeen([...live.value], org)
  const join = async () => {
    setBusy(true)
    const outcome = await attempt(runtime, joinTeam(org, viewer.id))
    setBusy(false)
    if (outcome.kind === "failed") return toast({ title: outcome.error?.reason ?? "You did not join. Try again.", variant: "danger" })
    toast({ title: `You joined ${team?.name ?? "the team"}`, variant: "success" })
    navigate(to.place("people"))
  }
  return (
    <div className="mx-auto flex max-w-md flex-col gap-4 pt-2 sm:pt-12">
      {seen === "JoinIt" ? (
        <>
          <h1 className="text-2xl font-semibold tracking-tight">You are invited to {team?.name}</h1>
          <p className="text-muted-foreground">Join to see what its people share with it. Joining is free.</p>
          <div><Button loading={busy} disabled={busy} onClick={() => void join()}>Join {team?.name}</Button></div>
        </>
      ) : seen === "AlreadyIn" ? (
        <>
          <h1 className="text-2xl font-semibold tracking-tight">You are in {team?.name}</h1>
          <div><Button asChild variant="outline"><Link to={to.place("people")}>Open People</Link></Button></div>
        </>
      ) : seen === "TeamDeleted" ? (
        <>
          <h1 className="text-2xl font-semibold tracking-tight">{team?.name} was deleted</h1>
          <p className="text-muted-foreground">An owner deleted the team, so there is nothing to join.</p>
          <div><Button asChild variant="outline"><Link to={to.projects}>Open Projects</Link></Button></div>
        </>
      ) : invitedAs !== undefined && invitedAs.toLowerCase() === viewer.email.toLowerCase() ? (
        <>
          <h1 className="text-2xl font-semibold tracking-tight">This invitation is no longer waiting</h1>
          <p className="text-muted-foreground">An owner cancelled it, or it expired after 7 days. Ask an owner of the team to add you again.</p>
          <div><Button asChild variant="outline"><Link to={to.projects}>Open Projects</Link></Button></div>
        </>
      ) : <NotForYou runtime={runtime} viewer={viewer} invitedAs={invitedAs} then={to.invite(org, invitedAs)} doing="join the team" />}
    </div>
  )
}

export function NotForYou({ runtime, viewer, invitedAs, then, doing }: { readonly runtime: AppRuntime; readonly viewer: Viewer; readonly invitedAs: string | undefined; readonly then: string; readonly doing: string }) {
  const { toast, clear } = useToast()
  const signOutFirst = async () => {
    const outcome = await attempt(runtime, signOut())
    if (outcome.kind === "failed") return toast({ title: outcome.error?.reason ?? "Could not confirm sign-out. Try again.", variant: "danger" })
    clear()
    navigate(then, { replace: true })
  }
  return (
    <>
      <h1 className="text-2xl font-semibold tracking-tight">{invitedAs === undefined ? `This invitation is not for ${viewer.email}` : `This invitation is for ${invitedAs}`}</h1>
      <p className="text-muted-foreground">{invitedAs === undefined ? "It was sent to another address, or it was cancelled. Sign out, then sign in with the address it was sent to." : `You are signed in as ${viewer.email}. Sign out, then sign in with ${invitedAs} to ${doing}.`}</p>
      <div><Button variant="outline" onClick={() => void signOutFirst()}>Sign out</Button></div>
    </>
  )
}
