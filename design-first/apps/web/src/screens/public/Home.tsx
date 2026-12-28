// spec/web/index.md, "Story: Find and manage my projects"; spec/web/index.md, "A prompt typed on Home is kept until it makes a project or the person lets it go"; spec/projects/index.md, "Story: Start a project from a prompt"
import { Alert, Button, Textarea } from "@repo/ui"
import { Exit } from "effect"
import { useRef, useState } from "react"
import { useMachine } from "../../../gen/web.react.ts"
import { Icon } from "../../Icon.tsx"
import { useLive } from "../../live.ts"
import { navigate } from "../../location.ts"
import { to } from "../../routes.ts"
import { type AppRuntime, keptPrompt } from "../../runtime.vibe"
import type { Viewer } from "../../session.vibe"
import { Said } from "./Said.tsx"

const examples = [
  ["Yoga classes", "A booking page for my yoga studio, with class passes"],
  ["Plant shop", "A small shop that sells house plants and delivers them"],
  ["Restaurant bookings", "A page where people book a table at my restaurant"],
] as const

export function Home({ runtime, viewer, typed, setTyped }: { readonly runtime: AppRuntime; readonly viewer: Viewer | undefined; readonly typed: string | undefined; readonly setTyped: (value: string | undefined) => void }) {
  const { send } = useMachine(runtime)
  const saved = useLive(runtime, `prompt/${viewer?.id ?? ""}`, () => keptPrompt)
  const prompt = typed ?? (saved.kind === "value" ? saved.value : "")
  const [blank, setBlank] = useState(false)
  const [held, setHeld] = useState(false)
  const fieldRef = useRef<HTMLTextAreaElement>(null)
  const onward = viewer ? to.projects : to.signin
  const start = async () => {
    const text = prompt.trim()
    if (!text) {
      setBlank(true)
      return fieldRef.current?.focus()
    }
    const kept = await send({ type: "keepPrompt", prompt: text })
    if (Exit.isFailure(kept)) return setHeld(true)
    setTyped(undefined)
    navigate(onward)
  }
  const replace = async () => {
    if (!prompt.trim()) return start()
    await send({ type: "dropKept" })
    setHeld(false)
    await start()
  }
  return (
    <section className="mx-auto flex w-full max-w-3xl flex-col gap-7 pt-10 sm:pt-20">
      <div className="flex flex-col items-center gap-3 text-center">
        <h1 className="text-4xl leading-[1.08] font-semibold tracking-tighter text-balance sm:text-5xl">What do you want to make?</h1>
        <p className="max-w-xl text-base text-balance text-muted-foreground">Say it in your own words. You will see the screens and the stories change together.</p>
      </div>
      <form
        data-story='spec/projects/index.md, "Story: Start a project from a prompt"'
        className="mx-auto flex w-full max-w-2xl flex-col gap-2 rounded-xl border border-input bg-card p-3 shadow-sm transition-shadow focus-within:border-ring focus-within:ring-2 focus-within:ring-ring/20"
        onSubmit={(event) => {
          event.preventDefault()
          void start()
        }}
      >
        <Textarea
          ref={fieldRef}
          aria-label="What do you want to make?"
          placeholder="A booking page for my yoga studio with class passes"
          value={prompt}
          aria-invalid={blank || undefined}
          aria-describedby={blank ? "prompt-help" : undefined}
          onChange={(event) => { setTyped(event.target.value); setBlank(false) }}
          onKeyDown={(event) => {
            if (event.key !== "Enter" || event.nativeEvent.isComposing || !(event.metaKey || event.ctrlKey)) return
            event.preventDefault()
            void start()
          }}
          className="min-h-26 resize-none border-0 bg-transparent px-1 py-1 text-base focus-visible:ring-0"
        />
        <div className="flex items-center justify-between gap-2 pt-1">
          <span className="hidden pl-1 text-xs text-muted-foreground sm:inline">Ctrl or ⌘ + Enter to start</span>
          <Button type="submit" className="ml-auto"><Icon name="arrow" className="size-3.5" />Start</Button>
        </div>
      </form>
      {blank ? <p id="prompt-help" role="alert" className="text-center text-sm text-destructive">Describe what you want to make or choose an example.</p> : null}
      {prompt.trim() === "" ? (
        <div role="group" aria-label="Examples to start from" className="flex flex-wrap items-center justify-center gap-2">
          {examples.map(([name, example]) => (
            <Button key={name} size="sm" variant="outline" onClick={() => {
              setTyped(example)
              setBlank(false)
              fieldRef.current?.focus()
            }}>{name}</Button>
          ))}
        </div>
      ) : null}
      {held ? (
        <Alert variant="warn" className="mx-auto w-full max-w-2xl">
          <div className="flex flex-col gap-3">
            <span>Your earlier prompt is still starting a project. Wait for it, or let it go and start this one.</span>
            <Said text={saved.kind === "value" ? saved.value : ""} />
            <div className="flex flex-wrap gap-2">
              <Button size="sm" variant="outline" onClick={() => navigate(onward)}>Wait for it</Button>
              <Button size="sm" variant="ghost" onClick={() => void replace()}>Let it go and start this one</Button>
            </div>
          </div>
        </Alert>
      ) : null}
    </section>
  )
}
