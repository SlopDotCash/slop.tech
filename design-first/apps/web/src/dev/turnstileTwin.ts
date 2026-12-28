// spec/identity/index.md, "Story: Sign in and stay signed in"
import type { TurnstileWidgets } from "../shell/browser.ts"

export const turnstileTestKeys = { pass: "1x00000000000000000000AA", passUnseen: "1x00000000000000000000BB", block: "2x00000000000000000000AB", blockUnseen: "2x00000000000000000000BB" } as const

const proofs = new Map<string, string>()

export const consumeTurnstileProof = (siteKey: string, proof: string | null) =>
  proof !== null && proofs.get(proof) === siteKey && proofs.delete(proof)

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
    const proof = crypto.randomUUID()
    proofs.set(proof, params.sitekey)
    params.callback(proof)
    return proof
  },
  remove: (widget) => { proofs.delete(widget) },
}

export const installTurnstileTwin = (into: object) => {
  Reflect.set(into, "turnstile", turnstileTwin)
  return () => void Reflect.deleteProperty(into, "turnstile")
}
