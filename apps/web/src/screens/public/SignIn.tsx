// spec/identity/index.md, "Story: Work as a team"; spec/billing/index.md, "Story: Try before paying"; spec/handoff/index.md, "Story: Connect the agent I already use"
import { Alert, Button, Input } from "@repo/ui"
import { useState } from "react"
import { loadHomeDraft } from "../../attachments.ts"
import { Icon } from "../../Icon.tsx"
import type { Kept } from "../../location.ts"
import { dollars } from "../../money.ts"
import { attempt } from "../../run.ts"
import { acceptInvite, type Door, type Provider, signIn, type SignInReturn, type Viewer } from "../../session.vibe"
import type { AppRuntime } from "../../shell/watches.ts"
import { trial } from "./catalog.ts"
import { Said } from "./Said.tsx"

export type Mode = "in" | "join"

const providers: ReadonlyArray<Provider> = ["GitHub", "Google"]
const looksLikeEmail = (text: string) => /^\S+@\S+\.\S+$/.test(text)

type Step =
  | { readonly kind: "choose"; readonly note?: string }
  | { readonly kind: "busy" }
  | { readonly kind: "sent"; readonly email: string }

interface DoorsProps {
  readonly runtime: AppRuntime
  readonly mode: Mode
  readonly passkey: boolean
  readonly resumeDraft?: boolean
  readonly returnTo?: SignInReturn
  readonly onEntered: (viewer: Viewer) => void
}

export function Doors({ runtime, mode, passkey, resumeDraft, returnTo, onEntered }: DoorsProps) {
  const [step, setStep] = useState<Step>({ kind: "choose" })
  const [email, setEmail] = useState("")
  const [typo, setTypo] = useState(false)
  const enter = async (door: Door) => {
    setStep({ kind: "busy" })
    const outcome = await attempt(runtime, signIn(door, mode, returnTo))
    if (outcome.kind === "failed") return setStep({ kind: "choose", note: outcome.error?.reason ?? "Sign-in did not finish. Try again." })
    if (outcome.value.kind === "linkSent") return setStep({ kind: "sent", email: outcome.value.email })
    setStep({ kind: "choose" })
    onEntered(outcome.value.viewer)
  }
  if (step.kind === "sent") {
    return (
      <div className="flex flex-col gap-2">
        <strong>Check your email</strong>
        <span className="truncate text-sm text-muted-foreground">{step.email}</span>
        {resumeDraft ? (
          <>
            <p className="text-sm">Your draft is saved in this tab. Open the email link in this browser, then return here if it opens a new tab.</p>
            <Button asChild><a href="/start">Continue with my draft</a></Button>
          </>
        ) : null}
        <Button variant="ghost" className="self-start" onClick={() => setStep({ kind: "choose" })}>Back</Button>
      </div>
    )
  }
  const busy = step.kind === "busy"
  return (
    <div className="flex flex-col gap-4">
      {step.kind === "choose" && step.note ? <Alert variant="destructive">{step.note}</Alert> : null}
      {passkey ? (
        <Button size="lg" className="w-full" disabled={busy} onClick={() => void enter({ kind: "passkey" })}>
          <Icon name="key" className="size-4" />Sign in with passkey
        </Button>
      ) : null}
      <div className="grid grid-cols-2 gap-2">
        {providers.map((provider) => (
          <Button key={provider} variant="outline" disabled={busy} onClick={() => void enter({ kind: "provider", provider })}>{provider}</Button>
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
          <Button type="submit" variant="secondary" disabled={busy}>Email me a link</Button>
        </div>
        {typo ? <span id="email-note" role="alert" className="text-sm text-destructive">Type your email first</span> : null}
      </form>
    </div>
  )
}

export function TrialFacts() {
  return (
    <div role="img" aria-label={`Trial: ${dollars(trial.cents)} of usage, ${trial.days} days, no card`} className="flex flex-wrap gap-x-6 gap-y-2 text-xl font-semibold tracking-tight">
      <span>{dollars(trial.cents)} of usage</span>
      <span>{trial.days} days</span>
      <span>No card</span>
    </div>
  )
}

interface InviteBannerProps {
  readonly runtime: AppRuntime
  readonly inviteId: string
  readonly viewer?: Viewer
  readonly onAccepted: (orgId: string) => void
}

export function InviteBanner({ runtime, inviteId, viewer, onAccepted }: InviteBannerProps) {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | undefined>(undefined)

  const accept = async () => {
    setBusy(true)
    setError(undefined)
    const outcome = await attempt(runtime, acceptInvite(inviteId))
    setBusy(false)
    if (outcome.kind === "failed") {
      setError(outcome.error?.reason ?? "Could not accept invitation.")
      return
    }
    onAccepted(outcome.value.orgId)
  }

  return (
    <div className="flex flex-col gap-2">
      <Alert variant="info">
        <div className="flex flex-col gap-2">
          <span>You have been invited to join an organization on slop.tech.</span>
          {viewer ? (
            <div>
              <Button size="sm" disabled={busy} loading={busy} onClick={() => void accept()}>
                Accept invite
              </Button>
            </div>
          ) : (
            <span className="text-xs text-muted-foreground">Sign in below to accept your invitation.</span>
          )}
        </div>
      </Alert>
      {error ? <Alert variant="destructive">{error}</Alert> : null}
    </div>
  )
}

interface SignInProps extends Omit<DoorsProps, "passkey" | "resumeDraft"> {
  readonly kept: Kept
  readonly invite?: string | null
}

export function SignIn({ runtime, mode, kept, invite, returnTo, onEntered }: SignInProps) {
  const join = mode === "join"
  const [inviteError, setInviteError] = useState<string | undefined>(undefined)

  const handleEntered = async (who: Viewer) => {
    if (invite) {
      const outcome = await attempt(runtime, acceptInvite(invite))
      if (outcome.kind === "failed") {
        setInviteError(outcome.error?.reason ?? "Could not accept invitation.")
        return
      }
    }
    onEntered(who)
  }

  const storedDraft = loadHomeDraft()
  const promptText = kept.prompt ?? (storedDraft.prompt || undefined)
  const promptAttachments = kept.attachments && kept.attachments.length > 0 ? kept.attachments : storedDraft.attachments

  return (
    <div className="mx-auto flex max-w-sm flex-col gap-8 pt-2 sm:pt-12">
      <h1 className="text-2xl font-semibold tracking-tight">{invite ? "Accept invitation" : join ? "Start free" : "Sign in"}</h1>
      {invite ? <InviteBanner runtime={runtime} inviteId={invite} onAccepted={() => undefined} /> : null}
      {inviteError ? <Alert variant="destructive">{inviteError}</Alert> : null}
      <Said text={promptText} attachments={promptAttachments} />
      {join && !invite ? <TrialFacts /> : null}
      <Doors
        key={mode}
        runtime={runtime}
        mode={mode}
        passkey={!join || Boolean(invite)}
        resumeDraft={join && !invite && (Boolean(promptText) || promptAttachments.length > 0)}
        returnTo={returnTo}
        onEntered={(who) => void handleEntered(who)}
      />
    </div>
  )
}
