// spec/chat/index.md, "Story: Talk to one chat per project"
import { ApiChecks } from "@vc/kit"
import { Schema } from "effect"
import { matchesService } from "./workflow.ts"
import { extendService } from "../gen/chat.ts"
import { extensionPoint, type SessionBatch } from "./session-routes.ts"

export interface ActionRevision {
  readonly worker: string
  readonly screen: string
  readonly journey: string
  readonly offset: number
  readonly checks: typeof ApiChecks.Type
}

type Source = Readonly<Record<string, string>>
type Check = typeof ApiChecks.Type[number]

const route = (check: Check) => check.method + " " + check.path

function conflicts(name: string, other: string) {
  const a = name.split("/")
  const b = other.split("/")
  return a.length === b.length && a.every((value, i) =>
    value === b[i] || value.startsWith(":") || b[i].startsWith(":"))
}

function distinct(names: string[], existing: Set<string>) {
  const taken = new Set(existing)
  for (const name of names) {
    const params = name.split("/").filter(segment => segment.startsWith(":"))
    if (params.length !== new Set(params).size || [...taken].some(key => conflicts(key, name))) return false
    taken.add(name)
  }
  return true
}

/** @throws {never} */
export function actionRevision(approved: boolean, files: Source, paths: readonly string[] | undefined,
  prior: typeof ApiChecks.Type, checks: typeof ApiChecks.Type, workerPath: RegExp) {
  if (!approved || !prior.length || checks.length <= prior.length) return
  const stable = Schema.toEquivalence(ApiChecks)(prior, checks.slice(0, prior.length))
  const added = checks.slice(prior.length)
  const names = [...new Set(added.map(route))]
  const successful = new Set(added.filter(item => item.status < 300).map(route))
  const previous = new Set(prior.map(route))
  const workers = (paths ?? Object.keys(files)).filter(name => workerPath.test(name))
  const worker = workers[0]
  if (!worker || !files[worker]) return
  const root = worker.slice(0, worker.lastIndexOf("server/"))
  const screen = root + "src/App.tsx"
  const journey = root + "server/check.mjs"
  if (!files[screen] || !files[journey]) return
  const offset = extensionPoint(files[worker], files[root + "server/session.mjs"], previous, (prefix, extra) =>
    matchesService(prefix, prior.filter(item => !extra.has(route(item)))))
  if (offset === undefined || !extendService(approved, stable, workers.length, offset > 0,
    distinct(names, previous), names.length, successful.size)) return
  return { worker, screen, journey, offset, checks: added }
}

/** @throws {never} */
export function actionBatch(revision: ActionRevision, source: string): SessionBatch {
  const { checks, worker, screen, journey, offset } = revision
  const routes = Array.from(Map.groupBy(checks, route), ([name, outcomes]) => ({
    name, conflict: outcomes.some(check => check.status === 409),
    member: outcomes.some(check => check.status === 401),
  }))
  return { index: 0, routes, modules: [], checks, append: { worker, screen, journey, offset, source } }
}
