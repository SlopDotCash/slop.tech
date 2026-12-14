// spec/identity/index.md, "Story: Sign in and stay signed in"
import { useCallback } from "react"
import { turnstileFrom, type TurnstileWidgets } from "../../shell/browser.ts"

export type Proof = { readonly kind: "waiting" } | { readonly kind: "passed"; readonly token: string } | { readonly kind: "failed" }

export function TurnstileCheck({ siteKey, script, onProof }: { readonly siteKey: string; readonly script: string; readonly onProof: (proof: Proof) => void }) {
  const mount = useCallback((container: HTMLDivElement | null) => {
    if (container === null) return undefined
    let widgets: TurnstileWidgets | undefined
    let widget: string | undefined
    let gone = false
    const report = (proof: Proof) => {
      if (!gone) onProof(proof)
    }
    report({ kind: "waiting" })
    turnstileFrom(script).then((loaded) => {
      if (gone) return
      widgets = loaded
      widget = loaded.render(container, {
        sitekey: siteKey,
        theme: "auto",
        size: "flexible",
        callback: (token) => report({ kind: "passed", token }),
        "error-callback": () => {
          report({ kind: "failed" })
          return true
        },
        "expired-callback": () => report({ kind: "waiting" }),
      })
    }).catch(() => report({ kind: "failed" }))
    return () => {
      gone = true
      if (widgets !== undefined && widget !== undefined) widgets.remove(widget)
    }
  }, [siteKey, script, onProof])
  return <div ref={mount} className="min-h-16" />
}
