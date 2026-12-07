// spec/web/index.md, "Story: Find and manage my projects"
import { StrictMode } from "react"
import { createRoot } from "react-dom/client"
import { App } from "./App.tsx"
import { appRuntime } from "./runtime.vibe"
import "./main.css"

const twin = import.meta.env.DEV
  ? (await import("./dev/control.ts")).makeControlTwin({ storage: localStorage, firstTurn: (await import("./dev/sample.ts")).sampleDesign })
  : undefined
const runtime = appRuntime({ ...(twin ? { fetch: twin.fetch } : {}), storage: () => localStorage })

createRoot(document.getElementById("root")!).render(<StrictMode><App runtime={runtime} /></StrictMode>)
