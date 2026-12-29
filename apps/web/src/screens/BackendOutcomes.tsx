// spec/projects/index.md, "Story: Start a project from a prompt"; spec/prd/index.md, "Story: Edit the PRD and keep the specs in step"; spec/prd/index.md, "Story: Follow a link both ways"
import type { ApiChecks } from "@vc/kit"

const refused: Readonly<Partial<Record<number, string>>> = {
  400: "Invalid request rejected", 401: "Sign-in required", 403: "Access denied", 404: "Not found",
  409: "Conflict rejected", 422: "Invalid data rejected", 429: "Rate limit enforced",
}
const allowed = { GET: "Read succeeds", POST: "Request accepted", PUT: "Save succeeds", PATCH: "Update succeeds", DELETE: "Delete succeeds" }

export function BackendOutcomes({ checks, detail, unlinked, failed = [], actions }: {
  readonly checks: typeof ApiChecks.Type
  readonly detail: boolean
  readonly unlinked?: boolean
  readonly failed?: typeof ApiChecks.Type
  readonly actions?: ReadonlyMap<string, string>
}) {
  const outcomes = Map.groupBy(checks, ({ story, method, path, status }) => JSON.stringify([story, method, path, status]))
  return (
    <ul className="grid gap-1 text-muted-foreground">
      {Array.from(outcomes, ([key, rows]) => {
        const [first] = rows
        if (!first) return null
        const { story, method, path, status } = first
        const missed = failed.filter(check => rows.includes(check)).length
        return <li key={key} className="flex flex-wrap items-baseline gap-x-3 gap-y-0.5 break-words">
          {unlinked ? <span className="text-foreground">{story}</span> : null}
          <span>{actions?.get(method + " " + path + " " + status) ??
            (status >= 400 ? refused[status] ?? "Request rejected" : allowed[method])}</span>
          {rows.length > 1 ? <span>×{rows.length}</span> : null}
          {detail || missed > 0 ? <code className="min-w-0 max-w-full text-xs [overflow-wrap:anywhere]">
            {method} {Array.from(path.matchAll(/\/[^/]*|^[^/]+/g), part =>
              <span key={part.index}>{part.index > 0 && <wbr />}{part[0]}</span>)} · {status}
          </code> : null}
          {missed ? <span className="font-medium text-destructive">Needs attention{rows.length > 1 ? ` (${missed} of ${rows.length})` : ""}</span> : null}
        </li>
      })}
    </ul>
  )
}
