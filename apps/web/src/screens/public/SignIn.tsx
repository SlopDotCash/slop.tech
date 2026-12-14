// spec/identity/index.md, "Story: Work as a team"; spec/billing/index.md, "Story: Try before paying"; spec/handoff/index.md, "Story: Connect the agent I already use"
import { Alert, Button, Input, Spinner } from "@repo/ui"
import type { OrgId } from "@vc/kit"
import { Stream } from "effect"
import { useState } from "react"
import { verifySignInDraft } from "../../drafts.vibe"
import { Link } from "../../Link.tsx"
import { trackVisit, useHere } from "../../location.ts"
import { useHomeDraft, useHomeFiles } from "./useProjectDraft.tsx"
import { Icon } from "../../Icon.tsx"
import { useLive } from "../../live.ts"
import { credits } from "../../money.ts"
import { startHref } from "../../routes.ts"
import { attempt } from "../../run.ts"
import { acceptInvite, type Door, type Provider, refreshViewer, reviewInvite, signIn, type SignInReturn, signOut, type Viewer } from "../../session.vibe"
import type { AppRuntime } from "../../shell/watches.ts"
import { roleOf } from "../team/team.vibe"
import { builderApproval, trial } from "./catalog.ts"
import { Said } from "./Said.tsx"

export type Mode = "in" | "join"

const providers: ReadonlyArray<Provider> = ["GitHub", "Google"]
const looksLikeEmail = (text: string) => /^\S+@\S+\.\S+$/.test(text)

type Step =
  | { readonly kind: "choose"; readonly note?: string }
  | { readonly kind: "draft"; readonly note: string }
  | { readonly kind: "busy" }
  | { readonly kind: "redirecting"; readonly provider: Provider }
  | { readonly kind: "sent"; readonly email: string; readonly note?: string; readonly checking?: boolean }

interface DoorsProps {
  readonly runtime: AppRuntime
  readonly mode: Mode
  readonly passkey: boolean
  readonly resumeDraft?: boolean
  readonly returnTo?: SignInReturn
  readonly onEntered: (viewer: Viewer) => void
}

export function Doors({ runtime, mode, passkey, resumeDraft, returnTo, onEntered }: DoorsProps) {
  const { signInFailure } = useHere()
  const [step, setStep] = useState<Step>(() => ({
    kind: "choose",
    note: signInFailure === "email" ? "That link did not work. Request a new email link."
      : signInFailure === "provider" ? "Sign-in did not finish. Try again or request an email link for your original account." : undefined,
  }))
  const [email, setEmail] = useState("")
  const [typo, setTypo] = useState(false)
  const { reading, error } = useHomeFiles()
  const enter = async (door: Door) => {
    if (step.kind === "busy" || (door.kind !== "passkey" && reading)) return
    const stillHere = trackVisit()
    setStep({ kind: "busy" })
    if (door.kind !== "passkey") {
      const draft = await attempt(runtime, verifySignInDraft())
      if (!stillHere()) return setStep({ kind: "choose" })
      if (draft.kind === "failed") return setStep({ kind: "draft", note: draft.error ?? "Could not save your draft." })
    }
    const outcome = await attempt(runtime, signIn(door, mode, returnTo))
    if (!stillHere()) return setStep({ kind: "choose" })
    if (outcome.kind === "failed") return setStep({ kind: outcome.error?.draft ? "draft" : "choose", note: outcome.error?.reason ?? "Sign-in did not finish. Try again." })
    if (outcome.value.kind === "redirecting") return setStep(outcome.value)
    if (outcome.value.kind === "linkSent") return setStep({ kind: "sent", email: outcome.value.email })
    setStep({ kind: "choose" })
    onEntered(outcome.value.viewer)
  }
  if (step.kind === "redirecting") return (
    <div className="flex flex-col gap-2">
      <p role="status">Continue in {step.provider} to finish signing in.</p>
      <Button variant="ghost" className="self-start" onClick={() => setStep({ kind: "choose" })}>Back</Button>
    </div>
  )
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
        {resumeDraft ? (
          <>
            <p className="text-sm">Your draft is saved in this tab. Open the email link in this browser, then return here if it opens a new tab.</p>
            {step.note ? <Alert variant="warn">{step.note}</Alert> : null}
            <Button asChild>
              <a href={destination} aria-disabled={step.checking} onClick={(event) => {
                event.preventDefault()
                if (!step.checking) void resume()
              }}>Continue with my draft</a>
            </Button>
          </>
        ) : null}
        <Button variant="ghost" className="self-start" disabled={step.checking} onClick={() => setStep({ kind: "choose" })}>Back</Button>
      </div>
    )
  }
  const busy = step.kind === "busy"
  const draftError = step.kind === "draft" ? step.note : busy ? undefined : error
  return (
    <div className="flex flex-col gap-4">
      {reading ? <p role="status">Saving your files…</p> : null}
      {draftError ? (
        <Alert variant="destructive">
          {draftError} <Link className="underline" to="/">Edit draft</Link>
        </Alert>
      ) : null}
      {step.kind === "choose" && step.note ? <Alert variant="destructive">{step.note}</Alert> : null}
      {passkey ? (
        <Button size="lg" className="w-full" disabled={busy} onClick={() => void enter({ kind: "passkey" })}>
          <Icon name="key" className="size-4" />Sign in with passkey
        </Button>
      ) : null}
      <div className="grid grid-cols-2 gap-2">
        {providers.map((provider) => (
          <Button key={provider} variant="outline" disabled={busy || reading} onClick={() => void enter({ kind: "provider", provider })}>{provider}</Button>
        ))}
      </div>
      <form
        className="flex flex-col gap-1"
        noValidate
        onSubmit={(event) => {
          event.preventDefault()
          const typed = email.trim()
          setTypo(!looksLikeEmail(typed))
          if (looksLikeEmail(typed)) void enter({ kind: "email", email: typed })
        }}
      >
        <div className="flex gap-2">
          <Input
            type="email"
            aria-label="Email"
            autoComplete="email"
            placeholder="you@example.com"
            value={email}
            aria-invalid={typo || undefined}
            aria-describedby={typo ? "email-note" : undefined}
            onChange={(event) => setEmail(event.target.value)}
            className="min-w-0 flex-1"
          />
          <Button type="submit" variant="secondary" disabled={busy || reading}>Email me a link</Button>
        </div>
        {typo ? <span id="email-note" role="alert" className="text-sm text-destructive">Type your email first</span> : null}
      </form>
    </div>
  )
}

export function TrialFacts() {
  return (
    <div className="flex flex-wrap gap-x-4 gap-y-1 text-sm font-medium">
      <span>{credits(trial.cents, 0)} for generation and infrastructure</span>
      <span>Up to {trial.days} days while credit lasts</span>
      <span>No card required</span>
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
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | undefined>(undefined)
  const recovered = error && review.kind === "value" ? viewer.orgs.find((org) => org.id === review.value.organizationId) : undefined

  const accept = async (button: HTMLButtonElement) => {
    if (busy || review.kind !== "value") return
    setBusy(true)
    setError(undefined)
    const outcome = await attempt(runtime, acceptInvite(review.value))
    setBusy(false)
    if (outcome.kind === "failed") {
      setError(outcome.error?.reason ?? "Could not accept invitation.")
      return
    }
    if (button.isConnected) onAccepted(outcome.value.orgId)
  }

  const switchAccount = async () => {
    setBusy(true)
    const outcome = await attempt(runtime, signOut())
    if (outcome.kind === "failed") setError(outcome.error?.reason ?? "Could not sign out.")
    setBusy(false)
  }

  return (
    <div className="flex flex-col gap-4">
      <p className="break-words text-sm">Signed in as <strong>{viewer.email}</strong>.</p>
      {recovered ? (
        <>
          <p>Your account already has access to <strong><bdi>{recovered.name}</bdi></strong>.</p>
          <Button disabled={busy} onClick={() => onAccepted(recovered.id)}>Open {recovered.name}</Button>
        </>
      ) : review.kind === "waiting" ? <Spinner aria-label="Checking invitation" /> : review.kind === "failed" ? (
        <Alert variant="destructive">{review.error?.reason ?? "Could not check this invitation."}</Alert>
      ) : (
        <>
          <p className="break-words">{review.value.inviterEmail} invited you to join <strong><bdi>{review.value.organizationName}</bdi></strong> as {roleOf[review.value.role]}.</p>
          {review.value.role !== "billing" ? <p className="text-sm text-muted-foreground">{builderApproval}</p> : null}
          <Button disabled={busy} onClick={(event) => void accept(event.currentTarget)}>Accept invite</Button>
        </>
      )}
      {error && !recovered ? <Alert variant="destructive">{error}</Alert> : null}
      <Button variant="outline" disabled={busy} onClick={() => void switchAccount()}>Sign out</Button>
    </div>
  )
}

interface SignInProps extends Omit<DoorsProps, "passkey" | "resumeDraft"> {
  readonly invite?: string | null
}

export function SignIn({ runtime, mode, invite, returnTo, onEntered }: SignInProps) {
  const join = mode === "join"

  const { prompt, attachments } = useHomeDraft()

  return (
    <div className="mx-auto flex max-w-sm flex-col gap-8 pt-2 sm:pt-12">
      <h1 className="text-2xl font-semibold tracking-tight">{invite ? "Accept invitation" : join ? "Start free" : "Sign in"}</h1>
      {invite ? (
        <Alert variant="info">You have been invited to join an organization on slop.tech. Sign in with the email address that received the invitation to review it.</Alert>
      ) : <Said text={prompt} attachments={attachments} />}
      {join && !invite ? <TrialFacts /> : null}
      <Doors
        key={invite || mode}
        runtime={runtime}
        mode={mode}
        passkey={!join || Boolean(invite)}
        resumeDraft={(join || returnTo === "/signin?mode=in") && !invite && (Boolean(prompt.trim()) || attachments.length > 0)}
        returnTo={invite ? `/signin?invite=${encodeURIComponent(invite)}` : returnTo}
        onEntered={onEntered}
      />
    </div>
  )
}
