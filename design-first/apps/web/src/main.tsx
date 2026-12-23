// spec/web/index.md, "Story: Find and manage my projects"
import { StrictMode } from "react"
import { createRoot } from "react-dom/client"
import { App } from "./App.tsx"
import { appRuntime } from "./runtime.vibe"
import { applyTheme, readTheme } from "./shell/theme.ts"
import "./main.css"

const widgets = import.meta.env.DEV ? await import("./dev/turnstileTwin.ts") : undefined
widgets?.installTurnstileTwin(window)
const twin = import.meta.env.DEV
  ? (await import("./dev/control.ts")).makeControlTwin({ storage: localStorage, helper: (await import("./dev/sample.ts")).sampleHelper, staff: ["staff@slop.tech"], turnstile: widgets?.turnstileTestKeys.pass })
  : undefined
const runtime = appRuntime({ ...(twin ? { fetch: twin.fetch, redirect: (url: string) => window.location.assign(twin.finishProvider(url) ?? twin.stripe(url)) } : {}), storage: () => localStorage })

applyTheme(readTheme(localStorage))

const root = document.getElementById("root")
if (!root) throw new Error("Missing root element")
createRoot(root).render(<StrictMode><App runtime={runtime} /></StrictMode>)
