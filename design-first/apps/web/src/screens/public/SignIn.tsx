// spec/identity/index.md, "Story: Sign in and stay signed in"; spec/web/index.md, "A prompt typed on Home is kept until it makes a project or the person lets it go"; spec/web/index.md, "Story: Work with my teams"; spec/web/index.md, "Story: Choose a plan and know what is left"; spec/web/index.md, "Story: Share a project and open what is shared"
import { Alert, Button, Input, useToast } from "@repo/ui"
import { useState } from "react"
import type { PaidPlan } from "../../../gen/billing__prices.ts"
import { linkLifeMinutes } from "../../../gen/identity.ts"
import { Icon } from "../../Icon.tsx"
import { useLive } from "../../live.ts"
import { rememberInvite, useHere } from "../../location.ts"
import { to } from "../../routes.ts"
import { attempt } from "../../run.ts"
import { type AppRuntime, keptPrompt } from "../../runtime.vibe"
import { type Door, humanCheck, providers, signIn, type SignInReturn } from "../../session.vibe"
import { offerText } from "../account/words.ts"
import { Said } from "./Said.tsx"
import { type Proof, TurnstileCheck } from "./TurnstileCheck.tsx"

const looksLikeEmail = (text: string) => /^\S+@\S+\.\S+$/.test(text)

type Step =
  | { readonly kind: "choose"; readonly note?: string }
  | { readonly kind: "busy" }
  | { readonly kind: "redirecting" }
  | { readonly kind: "sent"; readonly email: string }

export function SignIn({ runtime, invite, invitedAs, plan, returnTo, onEntered }: { readonly runtime: AppRuntime; readonly invite: string | undefined; readonly invitedAs: string | undefined; readonly plan: PaidPlan | undefined; readonly returnTo: SignInReturn; readonly onEntered: () => void }) {
  const saved = useLive(runtime, "prompt/", () => keptPrompt)
  const kept = saved.kind === "value" ? saved.value : ""
  const { signInFailure } = useHere()
  const { clear } = useToast()
  const [step, setStep] = useState<Step>(() => ({
    kind: "choose",
    note: signInFailure === "email" ? "That link did not work. Request a new email link."
      : signInFailure === "provider" ? "Sign-in did not finish. Try again or request an email link for your original account." : undefined,
  }))
  const [email, setEmail] = useState(invitedAs ?? "")
  const [typo, setTypo] = useState(false)
  const check = useLive(runtime, "human-check", () => humanCheck)
  const [proof, setProof] = useState<Proof>({ kind: "waiting" })
  const [tries, setTries] = useState(0)
  const gate = check.kind === "value" ? check.value.check : undefined
  const enter = async (door: Door) => {
    if (step.kind !== "choose" && !(step.kind === "sent" && door.kind === "email")) return
    const shared = returnTo.callbackURL === to.sharedWithMe ? invitedAs : undefined
    if (shared !== undefined && door.kind === "email" && shared.toLowerCase() !== door.email.toLowerCase()) {
      return setStep({ kind: "choose", note: `Use ${shared} to open what was shared with you.` })
    }
    const invitation = door.kind !== "passkey" && invitedAs !== undefined ? rememberInvite(invitedAs, invite) : undefined
    if (shared !== undefined && door.kind === "provider" && invitation === undefined) {
      return setStep({ kind: "choose", note: "This browser could not keep the invitation. Use a passkey or email link." })
    }
    clear()
    setStep({ kind: "busy" })
    const callbackURL = door.kind === "provider" && invitation !== undefined ? invitation : returnTo.callbackURL
    const outcome = await attempt(runtime, signIn(door, { callbackURL, retry: invitation ?? returnTo.retry }))
    if (door.kind === "email") {
      setProof({ kind: "waiting" })
      setTries((done) => done + 1)
    }
    if (outcome.kind === "failed") return setStep({ kind: "choose", note: outcome.error?.reason ?? "Sign-in did not finish. Try again." })
    if (outcome.value.kind === "redirecting") return setStep({ kind: "redirecting" })
    if (outcome.value.kind === "linkSent") return setStep({ kind: "sent", email: outcome.value.email })
    if (shared === undefined) onEntered()
  }
  const busy = step.kind !== "choose"
  const challenge = check.kind === "value" && check.value.check === "turnstile" ? (
    <>
      <TurnstileCheck key={tries} siteKey={check.value.siteKey} script={check.value.script} onProof={setProof} />
      {proof.kind === "failed" ? (
        <div role="alert" className="flex flex-col items-start gap-2 text-sm text-destructive">
          The check that you are a person did not work, so no link can be sent.
          <Button type="button" variant="outline" size="sm" onClick={() => setTries((done) => done + 1)}>Retry check</Button>
        </div>
      ) : null}
    </>
  ) : null
  const proven = gate === "none" ? "" : gate === "turnstile" && proof.kind === "passed" ? proof.token : undefined
  return (
    <div className="mx-auto flex max-w-sm flex-col gap-8 pt-2 sm:pt-12">
      <h1 className="text-2xl font-semibold tracking-tight">{invite === undefined ? "Sign in" : "You are invited to a team"}</h1>
      {invite !== undefined ? <p className="text-muted-foreground">Sign in with {invitedAs ?? "the address the invitation was sent to"}, then join the team. Joining is free.</p>
        : plan !== undefined ? <p className="text-muted-foreground">{offerText(plan)}</p> : null}
      <Said text={kept} />
      {step.kind === "sent" ? (
        <div role="status" className="flex flex-col gap-2">
          <strong>Check your email</strong>
          <span className="text-sm wrap-anywhere text-muted-foreground">We sent a sign-in link to {step.email}. It works once and expires in {linkLifeMinutes} minutes.</span>
          {challenge}
          <div className="flex flex-wrap gap-2">
            <Button variant="outline" disabled={proven === undefined} onClick={() => void enter({ kind: "email", email: step.email, ...(proven ? { proof: proven } : {}) })}>Send it again</Button>
            <Button variant="ghost" onClick={() => setStep({ kind: "choose" })}>Use another way</Button>
          </div>
        </div>
      ) : (
        <div className="flex flex-col gap-4">
          {step.kind === "choose" && step.note ? <Alert variant="destructive">{step.note}</Alert> : null}
          {step.kind === "redirecting" ? (
            <div role="status" className="flex flex-col gap-2">
              <strong>Waiting for sign-in</strong>
              <Button variant="ghost" className="self-start" onClick={() => setStep({ kind: "choose" })}>Use another way</Button>
            </div>
          ) : null}
          <Button size="lg" className="w-full" disabled={busy} onClick={() => void enter({ kind: "passkey" })}>
            <Icon name="key" />Sign in with passkey
          </Button>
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
              if (looksLikeEmail(typed) && proven !== undefined) void enter({ kind: "email", email: typed, ...(proven ? { proof: proven } : {}) })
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
                onChange={(event) => { setEmail(event.target.value); setTypo(false) }}
                className="min-w-0 flex-1"
              />
              <Button type="submit" variant="secondary" disabled={busy || proven === undefined}>Email me a link</Button>
            </div>
            {typo ? <span id="email-note" role="alert" className="text-sm text-destructive">{email.trim() ? "Enter an email address like you@example.com." : "Type your email first"}</span> : null}
            {challenge}
            {gate === "unready" ? <span role="status" className="text-sm text-muted-foreground">Email links are off for now. Sign in with a passkey, Google or GitHub.</span> : null}
            {check.kind === "failed" ? (
              <span role="status" className="flex items-center gap-2 text-sm text-muted-foreground">
                Could not get the email link ready.
                <Button type="button" variant="ghost" size="sm" onClick={check.retry}>Try again</Button>
              </span>
            ) : null}
          </form>
        </div>
      )}
    </div>
  )
}
