// spec/identity/index.md, "Story: Sign in and stay signed in"; spec/identity/index.md, "Story: Work as a team"; spec/billing/index.md, "Story: Try before paying"; spec/handoff/index.md, "Story: Connect the agent I already use"
import { Alert, Button, Input, Skeleton } from "@repo/ui"
import { offerPrice } from "@vc/billing"
import type { OrgId } from "@vc/kit"
import { Stream } from "effect"
import { useRef, useState } from "react"
import { verifySignInDraft } from "../../drafts.vibe"
import { Link } from "../../Link.tsx"
import { readWorkspace, trackVisit, useHere } from "../../location.ts"
import { useHomeDraft, useHomeFiles } from "./useProjectDraft.tsx"
import { Icon } from "../../Icon.tsx"
import { useLive } from "../../live.ts"
import { usd } from "../../money.ts"
import { startHref } from "../../routes.ts"
import { attempt } from "../../run.ts"
import { acceptInvite, type Door, type Provider, refreshViewer, reviewInvite, signIn, type SignInReturn, signOut, type Viewer } from "../../session.vibe"
import type { AppRuntime } from "../../shell/watches.ts"
import { roleOf } from "../team/team.vibe"
import { builderApproval, freeAllowance, trial } from "./catalog.ts"
import { Said } from "./Said.tsx"

export type Mode = "in" | "join"

const providers: ReadonlyArray<Provider> = ["GitHub", "Google"]
const looksLikeEmail = (text: string) => /^\S+@\S+\.\S+$/.test(text)

type Step =
  | { readonly kind: "choose"; readonly note?: string }
  | { readonly kind: "draft"; readonly note: string }
  | { readonly kind: "busy"; readonly door: Door }
  | { readonly kind: "redirecting"; readonly provider: Provider }
  | { readonly kind: "sent"; readonly email: string; readonly note?: string; readonly checking?: boolean }

interface DoorsProps {
  readonly runtime: AppRuntime
  readonly mode: Mode
  readonly passkey: boolean
  readonly checking?: boolean
  readonly resumeDraft?: boolean
  readonly returnTo?: SignInReturn
  readonly onEntered: (viewer: Viewer) => void
}

export function Doors({ runtime, mode, passkey, checking, resumeDraft, returnTo, onEntered }: DoorsProps) {
  const { signInFailure } = useHere()
  const [step, setStep] = useState<Step>(() => ({
    kind: "choose",
    note: signInFailure === "email" ? "That link did not work. Request a new email link."
      : signInFailure === "provider" ? "Sign-in did not finish. Try again or request an email link for your original account." : undefined,
  }))
  const [email, setEmail] = useState("")
  const challengeRef = useRef<HTMLDivElement>(null)
  const [typo, setTypo] = useState(false)
  const { reading, error } = useHomeFiles()
  const enter = async (door: Door) => {
    if (checking || step.kind === "busy" || (door.kind !== "passkey" && reading)) return
    const stillHere = trackVisit()
    setStep({ kind: "busy", door })
    if (door.kind !== "passkey") {
      const draft = await attempt(runtime, verifySignInDraft())
      if (!stillHere()) return setStep({ kind: "choose" })
      if (draft.kind === "failed") return setStep({ kind: "draft", note: draft.error ?? "Could not save your draft." })
    }
    const request = signIn(door, mode, returnTo)
    const outcome = door.kind === "email" ? await readWorkspace(runtime, request, undefined) : await attempt(runtime, request)
    if (outcome.kind === "left" || !stillHere()) return setStep({ kind: "choose" })
    if (outcome.kind === "failed") return setStep({ kind: outcome.error?.draft ? "draft" : "choose", note: outcome.error?.reason ?? "Sign-in did not finish. Try again." })
    if (outcome.value.kind === "redirecting") return setStep(outcome.value)
    if (outcome.value.kind === "linkSent") return setStep({ kind: "sent", email: outcome.value.email })
    setStep({ kind: "choose" })
    onEntered(outcome.value.viewer)
  }
  if (step.kind === "redirecting") {
    return (
      <div className="flex flex-col gap-3">
        <p role="status">Continue in {step.provider} to finish signing in.</p>
        <Button variant="outline" onClick={() => setStep({ kind: "choose" })}>Back</Button>
      </div>
    )
  }
  if (step.kind === "sent") {
    const destination = returnTo === "/signin?mode=in" ? returnTo
      : typeof returnTo === "object" && "place" in returnTo && returnTo.place === "start" ? startHref(returnTo) : "/start"
    const resume = async () => {
      const stillHere = trackVisit()
      setStep({ ...step, checking: true, note: undefined })
      const result = await attempt(runtime, refreshViewer())
      if (!stillHere()) return setStep({ kind: "choose" })
      if (result.kind === "ok" && result.value) return onEntered(result.value)
      const note = result.kind === "failed" ? result.error?.reason ?? "Could not check your sign-in." : "Open the email link in this browser first."
      setStep({ ...step, checking: false, note })
    }
    return (
      <div className="flex flex-col gap-2">
        <strong>Check your email</strong>
        <span className="truncate text-sm text-muted-foreground">{step.email}</span>
        <p className="text-sm text-muted-foreground">Only the latest link works. Use it once within 15 minutes.</p>
        <p className="text-sm">{resumeDraft ? "Your draft is saved in this tab. Open the email link in this browser, then return here if it opens a new tab." : "Open the link in this browser to finish signing in."}</p>
        {step.note ? <Alert variant="warn">{step.note}</Alert> : null}
        {resumeDraft ? (
          <Button asChild loading={step.checking}>
            <a href={destination} onClick={(event) => {
              event.preventDefault()
              void resume()
            }}>Continue with my draft</a>
          </Button>
        ) : <Button loading={step.checking} onClick={() => void resume()}>Continue</Button>}
        <Button variant="ghost" className="self-start" disabled={step.checking} onClick={() => setStep({ kind: "choose" })}>Back</Button>
      </div>
    )
  }
  const pending = step.kind === "busy" ? step.door : undefined
  const busy = checking || pending !== undefined
  const draftError = step.kind === "draft" ? step.note : busy ? undefined : error
  return (
    <div className="flex flex-col gap-4" aria-busy={checking || undefined}>
      {reading ? <p role="status">Saving your files…</p> : null}
      {draftError ? (
        <Alert variant="destructive">
          {draftError} <Link className="underline" to="/">Edit draft</Link>
        </Alert>
      ) : null}
      {step.kind === "choose" && step.note ? <Alert variant="destructive">{step.note}</Alert> : null}
      {passkey ? (
        <Button size="lg" className="h-11 w-full" disabled={busy} loading={pending?.kind === "passkey"} onClick={() => void enter({ kind: "passkey" })}>
          {pending?.kind === "passkey" ? null : <Icon name="key" className="size-4" />}Sign in with passkey
        </Button>
      ) : null}
      <div className="grid grid-cols-2 gap-2">
        {providers.map((provider) => (
          <Button key={provider} className="h-11" variant="outline" disabled={busy || reading} loading={pending?.kind === "provider" && pending.provider === provider} onClick={() => void enter({ kind: "provider", provider })}>{provider}</Button>
        ))}
      </div>
      <form
        className="flex flex-col gap-1"
        noValidate
        onSubmit={(event) => {
          event.preventDefault()
          const typed = email.trim()
          setTypo(!looksLikeEmail(typed))
          if (looksLikeEmail(typed)) void enter({ kind: "email", email: typed, challenge: challengeRef.current })
        }}
      >
        <div className="flex flex-col gap-2">
          <Input
            type="email"
            aria-label="Email"
            autoComplete="email"
            placeholder="you@example.com"
            value={email}
            disabled={pending !== undefined}
            aria-invalid={typo || undefined}
            aria-describedby={typo ? "email-note" : undefined}
            onChange={(event) => setEmail(event.target.value)}
            className="h-11 w-full"
          />
          <div ref={challengeRef} className="empty:hidden" />
          <Button type="submit" className="h-11" variant={passkey ? "secondary" : "primary"} disabled={busy || reading} loading={pending?.kind === "email"}>Email me a link</Button>
        </div>
        {typo ? <span id="email-note" role="alert" className="text-sm text-destructive">Enter a valid email address.</span> : null}
      </form>
    </div>
  )
}

export function TrialFacts() {
  return (
    <div className="grid gap-1 text-sm">
      <p className="font-medium">{freeAllowance}</p>
      <p className="text-muted-foreground">Your first workspace includes {usd(trial.cents, 0)} of extra usage. The trial ends after {trial.days} days or when that runs out. No card required.</p>
    </div>
  )
}

interface InviteBannerProps {
  readonly runtime: AppRuntime
  readonly inviteId: string
  readonly viewer: Viewer
  readonly onAccepted: (orgId: OrgId) => void
}

export function InviteBanner({ runtime, inviteId, viewer, onAccepted }: InviteBannerProps) {
  const review = useLive(runtime, `invitation/${viewer.id}/${inviteId}`, () => Stream.fromEffect(reviewInvite(inviteId)))
  const [pending, setPending] = useState<"accept" | "signOut">()
  const busy = pending !== undefined
  const [error, setError] = useState<string | undefined>(undefined)
  const recovered = error && review.kind === "value" ? viewer.orgs.find((org) => org.id === review.value.organizationId) : undefined

  const accept = async (button: HTMLButtonElement) => {
    if (busy || review.kind !== "value") return
    setPending("accept")
    setError(undefined)
    const outcome = await attempt(runtime, acceptInvite(review.value))
    setPending(undefined)
    if (outcome.kind === "failed") {
      setError(outcome.error?.reason ?? "Could not accept invitation.")
      return
    }
    if (button.isConnected) onAccepted(outcome.value.orgId)
  }

  const switchAccount = async () => {
    setPending("signOut")
    const outcome = await attempt(runtime, signOut())
    if (outcome.kind === "failed") setError(outcome.error?.reason ?? "Could not sign out.")
    setPending(undefined)
  }

  return (
    <div className="flex flex-col gap-4">
      <p className="break-words text-sm">Signed in as <strong>{viewer.email}</strong>.</p>
      {recovered ? (
        <>
          <p>Your account already has access to <strong><bdi>{recovered.name}</bdi></strong>.</p>
          <Button disabled={busy} onClick={() => onAccepted(recovered.id)}>Open {recovered.name}</Button>
        </>
      ) : review.kind === "waiting" ? <div role="status" aria-label="Checking invitation"><Skeleton className="h-16" /></div> : review.kind === "failed" ? (
        <Alert variant="destructive">{review.error?.reason ?? "Could not check this invitation."}</Alert>
      ) : (
        <>
          <p className="break-words">{review.value.inviterEmail} invited you to join <strong><bdi>{review.value.organizationName}</bdi></strong> as {roleOf[review.value.role]}.</p>
          {review.value.role !== "billing" ? <p className="text-sm text-muted-foreground">{builderApproval}</p> : null}
          <Button disabled={busy} loading={pending === "accept"} onClick={(event) => void accept(event.currentTarget)}>Accept invite</Button>
        </>
      )}
      {error && !recovered ? <Alert variant="destructive">{error}</Alert> : null}
      <Button variant="outline" disabled={busy} loading={pending === "signOut"} onClick={() => void switchAccount()}>Sign out</Button>
    </div>
  )
}

interface SignInProps extends Omit<DoorsProps, "passkey" | "resumeDraft"> {
  readonly invite?: string | null
}

// spec/identity/index.md, "Story: Delete my account"
export function SignIn({ runtime, mode, invite, checking, returnTo, onEntered }: SignInProps) {
  const { accountDeleted } = useHere()
  const join = mode === "join"
  const start = typeof returnTo === "object" && "place" in returnTo && returnTo.place === "start" ? returnTo : undefined
  const offer = start?.offer
  const joinTo = returnTo === "/signin?mode=in" ? "/signin?mode=join"
    : start ? startHref({ ...start, mode: undefined }) : undefined
  const { prompt, attachments } = useHomeDraft()
  const resumeDraft = !invite && !offer && (join || returnTo === "/signin?mode=in" || start !== undefined)

  return (
    <div className="mx-auto flex max-w-sm flex-col gap-8 pt-2 sm:pt-12">
      <h1 className="text-2xl font-semibold tracking-tight">{invite ? "Accept invitation" : offer ? "Continue with " + offer.plan : join ? "Start free" : "Sign in"}</h1>
      {accountDeleted ? <p role="status">Your account was deleted. All devices are signed out.</p> : null}
      {offer ? (
        <div data-story='spec/billing/index.md, "Story: Know what everything costs"'>
          <p className="text-lg font-medium">{usd(offerPrice(offer), 0)} / {offer.cadence}</p>
          <p className="text-sm text-muted-foreground">Review your plan before any payment.</p>
        </div>
      ) : null}
      {invite ? (
        <Alert variant="info">You have been invited to join an organization on slop.tech. Sign in with the email address that received the invitation to review it.</Alert>
      ) : resumeDraft ? <Said text={prompt} attachments={attachments} /> : null}
      {join && !invite && !offer ? <TrialFacts /> : null}
      <Doors
        key={invite || mode}
        runtime={runtime}
        mode={mode}
        checking={checking}
        passkey={!join || Boolean(invite)}
        resumeDraft={resumeDraft && (Boolean(prompt.trim()) || attachments.length > 0)}
        returnTo={invite ? `/signin?invite=${encodeURIComponent(invite)}` : returnTo}
        onEntered={onEntered}
      />
      {!invite && !join && joinTo ? (
        <p className="text-center text-sm text-muted-foreground">
          New here? <Link data-story='spec/identity/index.md, "Story: Sign in and stay signed in"' data-quint="signIn" className="font-medium text-foreground underline" to={joinTo}>Sign up</Link>
        </p>
      ) : null}
    </div>
  )
}
