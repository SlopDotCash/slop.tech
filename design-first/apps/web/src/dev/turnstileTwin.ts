// spec/identity/index.md, "Story: Sign in and stay signed in"
import type { TurnstileWidgets } from "../shell/browser.ts"

export const turnstileTestKeys = { pass: "1x00000000000000000000AA", passUnseen: "1x00000000000000000000BB", block: "2x00000000000000000000AB", blockUnseen: "2x00000000000000000000BB" } as const

export const turnstileTestToken = "XXXX.DUMMY.TOKEN.XXXX"

const passing: ReadonlySet<string> = new Set([turnstileTestKeys.pass, turnstileTestKeys.passUnseen])

const turnstileTwin: TurnstileWidgets = {
  render: (container, params) => {
    if (!passing.has(params.sitekey)) {
      params["error-callback"]()
      return undefined
    }
    const said = document.createElement("span")
    said.textContent = "Success!"
    said.className = "text-sm text-muted-foreground"
    container.replaceChildren(said)
    params.callback(turnstileTestToken)
    return params.sitekey
  },
  remove: () => undefined,
}

export const installTurnstileTwin = (into: object) => {
  Reflect.set(into, "turnstile", turnstileTwin)
  return () => void Reflect.deleteProperty(into, "turnstile")
}
