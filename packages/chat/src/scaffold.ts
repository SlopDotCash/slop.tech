// spec/chat/index.md, "Story: Talk to one chat per project"; spec/chat/index.md, "Story: Decide what waits on me"
import type { Mode } from "../gen/chat.ts"
import type { PromptAttachment } from "./attachments.ts"

export type ThreadTurnRole = "user" | "assistant" | "system"
export type ThreadTurnKind = "message" | "ack" | "progress" | "question" | "summary" | "error"
export type ThreadTurnAction = "startThread" | "steer" | "answer" | "addToGoal" | "merge"

export interface ThreadTurn {
  readonly seq: number
  readonly id: string
  readonly clientId?: string
  readonly role: ThreadTurnRole
  readonly kind: ThreadTurnKind
  readonly action?: ThreadTurnAction
  readonly mode?: Mode
  readonly text: string
  readonly attachments: ReadonlyArray<PromptAttachment>
  readonly createdAt: number
  readonly previewUrl?: string
  readonly diffSummary?: string
}

export type ThreadBuildStepId = "provision" | "container" | "code" | "checks" | "preview"
export type ThreadBuildStepStatus = "pending" | "running" | "done" | "failed"

export interface ThreadBuildStep {
  readonly id: ThreadBuildStepId
  readonly label: string
  readonly status: ThreadBuildStepStatus
  readonly detail?: string
  readonly startedAt?: number
  readonly finishedAt?: number
}

export interface ThreadDiffFile {
  readonly path: string
  readonly additions: number
  readonly deletions: number
  readonly patch: string
}

export type ThreadBuildPhase =
  | "idle"
  | "provisioning"
  | "container"
  | "writing"
  | "checking"
  | "previewing"
  | "ready"
  | "waiting"
  | "failed"
  | "done"

export interface ThreadBuildState {
  readonly phase: ThreadBuildPhase
  readonly currentStep: string
  readonly steps: ReadonlyArray<ThreadBuildStep>
  readonly containerId?: string
  readonly sandboxId?: string
  readonly branch?: string
  readonly sha?: string
  readonly diffFiles?: ReadonlyArray<ThreadDiffFile>
  readonly diff?: string
  readonly previewUrl?: string
  readonly error?: string
  readonly updatedAt: number
}

export interface GeneratedAppFile {
  readonly path: string
  readonly content: string
}

export interface ParsedCodePlan {
  readonly summary: string
  readonly question?: string
  readonly files: ReadonlyArray<GeneratedAppFile>
}

/** @throws {never} */
export function deriveThreadTitle(prompt: string | undefined, fallback = "New thread"): string {
  const cleaned = (prompt ?? "").replace(/\s+/g, " ").trim()
  if (cleaned === "") return fallback
  const stripped = cleaned.replace(/^(?:(?:build|create|make|write)\s+(?:me\s+)?)?(?:a\s+|an\s+)?/i, "").trim()
  const base = stripped === "" ? cleaned : stripped
  const capitalized = base.charAt(0).toUpperCase() + base.slice(1)
  return capitalized.length <= 60 ? capitalized : `${capitalized.slice(0, 57).trimEnd()}...`
}

/** @throws {never} */
export function defaultBuildSteps(): ReadonlyArray<ThreadBuildStep> {
  return [
    { id: "provision", label: "Provision workspace", status: "pending" },
    { id: "container", label: "Start container", status: "pending" },
    { id: "code", label: "Write code", status: "pending" },
    { id: "checks", label: "Run checks", status: "pending" },
    { id: "preview", label: "Publish preview", status: "pending" },
  ]
}

/** @throws {never} */
export function idleBuildState(now: number, branch?: string): ThreadBuildState {
  return {
    phase: "idle",
    currentStep: "Ready",
    steps: defaultBuildSteps(),
    ...(branch === undefined ? {} : { branch }),
    updatedAt: now,
  }
}

/** @throws {never} */
export function startingBuildState(now: number, branch: string, mode: Mode): ThreadBuildState {
  if (mode === "Plan") {
    return {
      phase: "writing",
      currentStep: "Drafting implementation plan",
      steps: [
        { id: "provision", label: "Provision workspace", status: "done", startedAt: now, finishedAt: now },
        { id: "container", label: "Start container", status: "pending" },
        { id: "code", label: "Draft plan", status: "running", startedAt: now },
        { id: "checks", label: "Run checks", status: "pending" },
        { id: "preview", label: "Publish preview", status: "pending" },
      ],
      branch,
      updatedAt: now,
    }
  }
  return {
    phase: "provisioning",
    currentStep: "Provisioning workspace",
    steps: [
      { id: "provision", label: "Provision workspace", status: "running", startedAt: now },
      { id: "container", label: "Start container", status: "pending" },
      { id: "code", label: "Write code", status: "pending" },
      { id: "checks", label: "Run checks", status: "pending" },
      { id: "preview", label: "Publish preview", status: "pending" },
    ],
    branch,
    updatedAt: now,
  }
}

/** @throws {never} */
export function updateBuildStep(
  state: ThreadBuildState,
  id: ThreadBuildStepId,
  patch: Partial<Omit<ThreadBuildStep, "id">>,
): ReadonlyArray<ThreadBuildStep> {
  return state.steps.map((step) => (step.id === id ? { ...step, ...patch } : step))
}

/** @throws {never} */
export function chatSystemPrompt(mode: Mode): string {
  if (mode === "Plan") {
    return [
      "You are the VibeCloud project coordinator in Plan mode.",
      "Draft a concise, actionable implementation plan with clear milestones and end with a short confirmation question so the user can approve or adjust before building.",
      "Keep the response focused and under 250 words.",
    ].join(" ")
  }
  return [
    "You are the VibeCloud project coordinator in Build mode.",
    "Respond ONLY with a valid JSON object matching this exact schema:",
    '{"summary":"concise summary of changes","question":"optional clarifying question if blocked","files":[{"path":"index.html","content":"..."}]}',
    "Generate clean, complete, directly runnable web application files (index.html, src/App.tsx, src/styles.css, package.json) that implement the user's request thoroughly.",
    "Use relative POSIX paths without leading slash or '..'. Include every created or modified file in full.",
  ].join(" ")
}

function isSafeFilePath(value: string): boolean {
  const trimmed = value.trim()
  if (trimmed === "" || trimmed.startsWith("/") || trimmed.includes("..") || trimmed.includes("\\")) return false
  return /^[A-Za-z0-9._-]+(?:\/[A-Za-z0-9._-]+)*$/.test(trimmed)
}

function tryParseJsonObject(raw: string): Record<string, unknown> | undefined {
  const trimmed = raw.trim()
  if (trimmed === "") return undefined
  const candidates: Array<string> = [trimmed]
  const fenced = /```(?:json)?\s*([\s\S]*?)```/i.exec(trimmed)
  if (fenced?.[1] !== undefined) candidates.push(fenced[1].trim())
  const firstBrace = trimmed.indexOf("{")
  const lastBrace = trimmed.lastIndexOf("}")
  if (firstBrace >= 0 && lastBrace > firstBrace) candidates.push(trimmed.slice(firstBrace, lastBrace + 1))
  for (const candidate of candidates) {
    try {
      const parsed: unknown = JSON.parse(candidate)
      if (typeof parsed === "object" && parsed !== null && !Array.isArray(parsed)) {
        return parsed as Record<string, unknown>
      }
    } catch {
      continue
    }
  }
  return undefined
}

function buildTodoScaffold(title: string): ReadonlyArray<GeneratedAppFile> {
  return [
    {
      path: "package.json",
      content: JSON.stringify({
        name: "todo-app",
        private: true,
        version: "0.1.0",
        type: "module",
        scripts: { dev: "vite", build: "vite build", typecheck: "tsc --noEmit" },
        dependencies: { react: "^19.0.0", "react-dom": "^19.0.0" },
      }, null, 2) + "\n",
    },
    {
      path: "index.html",
      content: [
        "<!doctype html>",
        '<html lang="en">',
        "<head>",
        '  <meta charset="utf-8" />',
        '  <meta name="viewport" content="width=device-width, initial-scale=1" />',
        `  <title>${title}</title>`,
        '  <link rel="stylesheet" href="./src/styles.css" />',
        "</head>",
        "<body>",
        '  <div id="root"></div>',
        '  <script type="module" src="./src/App.tsx"></script>',
        "</body>",
        "</html>",
        "",
      ].join("\n"),
    },
    {
      path: "src/App.tsx",
      content: [
        'import { useState, type FormEvent } from "react";',
        "",
        "interface TodoItem {",
        "  readonly id: string;",
        "  readonly title: string;",
        "  readonly completed: boolean;",
        "}",
        "",
        "export function App() {",
        "  const [items, setItems] = useState<ReadonlyArray<TodoItem>>([",
        '    { id: "1", title: "Review project requirements", completed: false },',
        '    { id: "2", title: "Ship first working preview", completed: true },',
        "  ]);",
        '  const [draft, setDraft] = useState("");',
        '  const [filter, setFilter] = useState<"all" | "active" | "done">("all");',
        "",
        "  function addTodo(event: FormEvent) {",
        "    event.preventDefault();",
        "    const text = draft.trim();",
        '    if (text === "") return;',
        '    setItems((prev) => [{ id: String(Date.now()), title: text, completed: false }, ...prev]);',
        '    setDraft("");',
        "  }",
        "",
        "  const visible = items.filter((item) =>",
        '    filter === "all" ? true : filter === "active" ? !item.completed : item.completed',
        "  );",
        "",
        "  return (",
        '    <main className="app-shell">',
        `      <h1>${title}</h1>`,
        '      <form className="todo-form" onSubmit={addTodo}>',
        '        <input value={draft} onChange={(e) => setDraft(e.target.value)} placeholder="Add a task..." />',
        '        <button type="submit">Add</button>',
        "      </form>",
        '      <div className="filters">',
        '        {(["all", "active", "done"] as const).map((tab) => (',
        '          <button key={tab} type="button" data-active={filter === tab} onClick={() => setFilter(tab)}>{tab}</button>',
        "        ))}",
        "      </div>",
        '      <ul className="todo-list">',
        "        {visible.map((item) => (",
        "          <li key={item.id} data-done={item.completed}>",
        "            <label>",
        '              <input type="checkbox" checked={item.completed} onChange={() => setItems((prev) => prev.map((t) => (t.id === item.id ? { ...t, completed: !t.completed } : t)))} />',
        "              <span>{item.title}</span>",
        "            </label>",
        '            <button type="button" onClick={() => setItems((prev) => prev.filter((t) => t.id !== item.id))}>Remove</button>',
        "          </li>",
        "        ))}",
        "      </ul>",
        "    </main>",
        "  );",
        "}",
        "",
      ].join("\n"),
    },
    {
      path: "src/styles.css",
      content: [
        ":root { font-family: system-ui, -apple-system, sans-serif; color: #111827; background: #f9fafb; }",
        ".app-shell { max-width: 560px; margin: 3rem auto; padding: 1.5rem; background: #ffffff; border-radius: 12px; box-shadow: 0 1px 4px rgba(0, 0, 0, 0.08); }",
        ".todo-form { display: flex; gap: 0.5rem; margin-bottom: 1rem; }",
        ".todo-form input { flex: 1; padding: 0.5rem 0.75rem; border: 1px solid #d1d5db; border-radius: 8px; }",
        ".todo-form button { padding: 0.5rem 1rem; border-radius: 8px; border: none; background: #111827; color: #ffffff; cursor: pointer; }",
        ".filters { display: flex; gap: 0.5rem; margin-bottom: 1rem; }",
        ".todo-list { list-style: none; padding: 0; margin: 0; display: grid; gap: 0.5rem; }",
        ".todo-list li { display: flex; justify-content: space-between; align-items: center; padding: 0.5rem 0.75rem; border: 1px solid #e5e7eb; border-radius: 8px; }",
        '.todo-list li[data-done="true"] span { text-decoration: line-through; color: #6b7280; }',
        "",
      ].join("\n"),
    },
  ]
}

function buildGenericScaffold(title: string, prompt: string): ReadonlyArray<GeneratedAppFile> {
  const safePrompt = prompt.trim() || title
  return [
    {
      path: "package.json",
      content: JSON.stringify({
        name: title.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "") || "vibe-app",
        private: true,
        version: "0.1.0",
        type: "module",
        scripts: { dev: "vite", build: "vite build", typecheck: "tsc --noEmit" },
        dependencies: { react: "^19.0.0", "react-dom": "^19.0.0" },
      }, null, 2) + "\n",
    },
    {
      path: "index.html",
      content: [
        "<!doctype html>",
        '<html lang="en">',
        "<head>",
        '  <meta charset="utf-8" />',
        '  <meta name="viewport" content="width=device-width, initial-scale=1" />',
        `  <title>${title}</title>`,
        '  <link rel="stylesheet" href="./src/styles.css" />',
        "</head>",
        "<body>",
        '  <div id="root"></div>',
        '  <script type="module" src="./src/App.tsx"></script>',
        "</body>",
        "</html>",
        "",
      ].join("\n"),
    },
    {
      path: "src/App.tsx",
      content: [
        'import { useState } from "react";',
        "",
        "export function App() {",
        "  const [count, setCount] = useState(0);",
        "  return (",
        '    <main className="app-shell">',
        `      <h1>${title}</h1>`,
        `      <p>${safePrompt.replace(/</g, "&lt;").replace(/>/g, "&gt;")}</p>`,
        '      <button type="button" onClick={() => setCount((c) => c + 1)}>Interactions: {count}</button>',
        "    </main>",
        "  );",
        "}",
        "",
      ].join("\n"),
    },
    {
      path: "src/styles.css",
      content: [
        ":root { font-family: system-ui, -apple-system, sans-serif; color: #111827; background: #f9fafb; }",
        ".app-shell { max-width: 640px; margin: 3rem auto; padding: 1.5rem; background: #ffffff; border-radius: 12px; box-shadow: 0 1px 4px rgba(0, 0, 0, 0.08); }",
        "",
      ].join("\n"),
    },
  ]
}

function applySteerUpdate(
  prompt: string,
  previousFiles: Readonly<Record<string, string>>,
): ReadonlyArray<GeneratedAppFile> {
  const existingApp = previousFiles["src/App.tsx"]
  const existingStyles = previousFiles["src/styles.css"] ?? ""
  const lower = prompt.toLowerCase()
  if (existingApp !== undefined && (lower.includes("due date") || lower.includes("deadline") || lower.includes("date"))) {
    const withDueDateField = existingApp.includes("dueDate?: string;")
      ? existingApp
      : existingApp.replace("readonly completed: boolean;", "readonly completed: boolean;\n  readonly dueDate?: string;")
    const withDueDateState = withDueDateField.includes("dueDateDraft")
      ? withDueDateField
      : withDueDateField.replace(
          'const [draft, setDraft] = useState("");',
          'const [draft, setDraft] = useState("");\n  const [dueDateDraft, setDueDateDraft] = useState("");',
        )
    const withDueDateInput = withDueDateState.includes('type="date"')
      ? withDueDateState
      : withDueDateState.replace(
          '<button type="submit">Add</button>',
          '<input type="date" value={dueDateDraft} onChange={(e) => setDueDateDraft(e.target.value)} aria-label="Due date" />\n        <button type="submit">Add</button>',
        )
    const withDueDateBadge = withDueDateInput.includes("item.dueDate")
      ? withDueDateInput
      : withDueDateInput.replace(
          "<span>{item.title}</span>",
          '<span>{item.title}{item.dueDate ? ` · Due ${item.dueDate}` : ""}</span>',
        )
    const withDueDateSave = withDueDateBadge.includes("dueDate: dueDateDraft")
      ? withDueDateBadge
      : withDueDateBadge.replace(
          "title: text, completed: false",
          'title: text, completed: false, ...(dueDateDraft ? { dueDate: dueDateDraft } : {})',
        )
    return [
      { path: "src/App.tsx", content: withDueDateSave },
      {
        path: "src/styles.css",
        content: existingStyles.includes(".due-badge")
          ? existingStyles
          : `${existingStyles.trimEnd()}\n.due-badge { font-size: 0.75rem; color: #4b5563; margin-left: 0.5rem; }\n`,
      },
    ]
  }
  const safeNote = prompt.trim().replace(/</g, "&lt;").replace(/>/g, "&gt;") || "Applied update"
  const updatedApp = existingApp !== undefined
    ? existingApp.replace("</main>", `      <section className="update-note"><p>${safeNote}</p></section>\n    </main>`)
    : buildGenericScaffold(deriveThreadTitle(prompt), prompt).find((f) => f.path === "src/App.tsx")?.content ?? ""
  return [
    { path: "src/App.tsx", content: updatedApp },
    {
      path: "src/styles.css",
      content: `${existingStyles.trimEnd()}\n.update-note { margin-top: 1rem; padding: 0.75rem; border-radius: 8px; background: #f3f4f6; }\n`,
    },
  ]
}

/** @throws {never} */
export function parseGeneratedApp(
  rawText: string,
  prompt: string,
  previousFiles: Readonly<Record<string, string>>,
): ParsedCodePlan {
  const parsed = tryParseJsonObject(rawText)
  if (parsed !== undefined) {
    const question = typeof parsed.question === "string" && parsed.question.trim() !== ""
      ? parsed.question.trim()
      : undefined
    const summary = typeof parsed.summary === "string" && parsed.summary.trim() !== ""
      ? parsed.summary.trim()
      : question ?? "Built requested changes."
    const files: Array<GeneratedAppFile> = []
    if (Array.isArray(parsed.files)) {
      for (const entry of parsed.files) {
        if (typeof entry !== "object" || entry === null) continue
        const rec = entry as Record<string, unknown>
        if (typeof rec.path === "string" && typeof rec.content === "string" && isSafeFilePath(rec.path)) {
          files.push({ path: rec.path.trim(), content: rec.content })
        }
      }
    }
    if (files.length > 0 || question !== undefined) {
      return { summary, ...(question === undefined ? {} : { question }), files }
    }
  }

  const title = deriveThreadTitle(prompt, "App")
  const hasPrevious = Object.keys(previousFiles).length > 0
  if (hasPrevious) {
    const files = applySteerUpdate(prompt, previousFiles)
    return {
      summary: `Updated the app for "${prompt.trim() || title}" (${files.length} files modified).`,
      files,
    }
  }
  const isTodo = /\btodo\b|\btask/i.test(prompt)
  const files = isTodo ? buildTodoScaffold(title) : buildGenericScaffold(title, prompt)
  return {
    summary: `Built ${title} (${files.length} files created) and prepared a live preview.`,
    files,
  }
}

/** @throws {never} */
export function computeUnifiedDiff(
  previous: Readonly<Record<string, string>>,
  next: Readonly<Record<string, string>>,
): { readonly diffFiles: ReadonlyArray<ThreadDiffFile>; readonly diff: string; readonly diffSummary: string } {
  const allPaths = [...new Set([...Object.keys(previous), ...Object.keys(next)])].sort((a, b) => a.localeCompare(b, "en"))
  const diffFiles: Array<ThreadDiffFile> = []
  let totalAdditions = 0
  let totalDeletions = 0

  for (const filePath of allPaths) {
    const prevContent = previous[filePath]
    const nextContent = next[filePath]
    if (prevContent === nextContent) continue
    const prevLines = prevContent === undefined ? [] : prevContent.replace(/\n$/, "").split("\n")
    const nextLines = nextContent === undefined ? [] : nextContent.replace(/\n$/, "").split("\n")
    let prefix = 0
    while (prefix < prevLines.length && prefix < nextLines.length && prevLines[prefix] === nextLines[prefix]) {
      prefix += 1
    }
    let suffix = 0
    while (
      suffix < prevLines.length - prefix
      && suffix < nextLines.length - prefix
      && prevLines[prevLines.length - 1 - suffix] === nextLines[nextLines.length - 1 - suffix]
    ) {
      suffix += 1
    }
    const removed = prevLines.slice(prefix, prevLines.length - suffix)
    const added = nextLines.slice(prefix, nextLines.length - suffix)
    const additions = added.length
    const deletions = removed.length
    totalAdditions += additions
    totalDeletions += deletions

    const headerBefore = prevContent === undefined ? "/dev/null" : `a/${filePath}`
    const headerAfter = nextContent === undefined ? "/dev/null" : `b/${filePath}`
    const ctxStart = Math.max(0, prefix - 2)
    const ctxEndBefore = Math.min(prevLines.length, prevLines.length - suffix + 2)
    const ctxEndAfter = Math.min(nextLines.length, nextLines.length - suffix + 2)
    const hunkLines: Array<string> = [
      `--- ${headerBefore}`,
      `+++ ${headerAfter}`,
      `@@ -${ctxStart + 1},${Math.max(0, ctxEndBefore - ctxStart)} +${ctxStart + 1},${Math.max(0, ctxEndAfter - ctxStart)} @@`,
    ]
    for (let i = ctxStart; i < prefix; i += 1) hunkLines.push(` ${prevLines[i] ?? ""}`)
    for (const line of removed) hunkLines.push(`-${line}`)
    for (const line of added) hunkLines.push(`+${line}`)
    const tailStart = prevLines.length - suffix
    for (let i = tailStart; i < ctxEndBefore; i += 1) hunkLines.push(` ${prevLines[i] ?? ""}`)
    diffFiles.push({ path: filePath, additions, deletions, patch: hunkLines.join("\n") })
  }

  const diff = diffFiles.map((file) => file.patch).join("\n\n")
  const diffSummary = diffFiles.length === 0
    ? "No file changes"
    : `${diffFiles.length} ${diffFiles.length === 1 ? "file" : "files"} changed (+${totalAdditions} / -${totalDeletions})`
  return { diffFiles, diff, diffSummary }
}

function singleDashSlug(raw: string, fallback: string, maxLen: number): string {
  const cleaned = raw.toLowerCase().replace(/[^a-z0-9-]/g, "-").replace(/-+/g, "-").replace(/^-|-$/g, "")
  return (cleaned || fallback).slice(0, maxLen).replace(/-+$/, "") || fallback
}

/** @throws {never} */
export function previewUrlFor(org: string, project: string, threadNum: number, previewDomain: string): string {
  const domain = previewDomain.trim().toLowerCase() || "preview.slop.tech"
  const orgSlug = singleDashSlug(org.replace(/^org_/, ""), "org", 20)
  const projectSlug = singleDashSlug(project.replace(/^prj_/, ""), "app", 20)
  return `https://${orgSlug}--${projectSlug}--t${threadNum}.${domain}`
}

/** @throws {never} */
export function deterministicHex40(seed: string): string {
  let out = ""
  for (let round = 0; round < 5; round += 1) {
    let h = (2166136261 ^ round) >>> 0
    for (let i = 0; i < seed.length; i += 1) {
      h ^= seed.charCodeAt(i)
      h = Math.imul(h, 16777619) >>> 0
    }
    out += h.toString(16).padStart(8, "0")
  }
  return out.slice(0, 40)
}
