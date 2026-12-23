// spec/identity/index.md, "Story: Sign in and stay signed in"; spec/approvals/index.md, "Story: Answer from anywhere"
import { Layer, ManagedRuntime } from "effect"
import { StrictMode } from "react"
import { createRoot } from "react-dom/client"
import { App } from "./App.tsx"
import { httpLists } from "./lists.vibe"
import { httpSession } from "./session.vibe"
import { initializeTheme } from "./shell/browser.ts"
import { httpTransport } from "./transport.vibe"
import "./main.css"

initializeTheme()
const production = Layer.mergeAll(httpSession, httpTransport, httpLists)
const layer = import.meta.env.DEV ? (await import("./dev/stub.vibe")).stub : production
const runtime = ManagedRuntime.make(layer)

if (typeof navigator !== "undefined" && "serviceWorker" in navigator && !import.meta.env.DEV) {
  void navigator.serviceWorker.register("/sw.js").catch(() => undefined)
}

const root = document.getElementById("root")
if (!root) throw new Error("Missing root element")
createRoot(root).render(<StrictMode><App runtime={runtime} /></StrictMode>)
