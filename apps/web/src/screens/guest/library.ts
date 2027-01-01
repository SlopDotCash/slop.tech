// spec/projects/index.md, "Story: Start a project from a prompt"
import { ApiChecks } from "@vc/kit"
import { clean, slug } from "../../headings.ts"
import links from "../../../links.json" with { type: "json" }
import cashReceipt from "./cash-build.json" with { type: "json" }
import feedBuild from "./feed-build.json" with { type: "json" }
import { Schema } from "effect"
import { createContext, use } from "react"

const { Struct, String: text, Number: count, Array: list, optional } = Schema
const point = { title: text, line: count }
const doc = Struct({
  path: text,
  locked: Schema.Boolean,
  blocks: count,
  types: list(Struct(point)),
  actions: list(Struct(point)),
  headings: list(Struct({ ...point, level: count, links: list(Struct({ file: text, line: count })) })),
})
const component = Struct({
  name: text,
  package: text,
  title: text,
  description: optional(text),
  id: text,
  source: Struct({ file: text, line: count }),
  stories: list(Struct({ id: text, name: text, args: optional(Schema.Unknown) })),
  children: optional(list(text)),
  citations: optional(list(Struct({ spec: text, heading: text }))),
  model: optional(Struct({ spec: text, state: text, events: list(text) })),
})
const project = Schema.Literals(["feed", "cash", "operator"])
const sha = text.check(Schema.isPattern(/^[a-f0-9]{40}$/))
const strings = Schema.Record(text, text)
const entry = Struct({
  name: text,
  repo: text,
  id: project,
  sha,
  prd: text,
  docs: list(doc),
  contents: strings,
  components: list(component),
  license: text,
  audit: Struct({
    stories: count,
    rules: count,
    quint: count,
    variants: count,
    stored: count,
    types: count,
    definitions: count,
  }),
  ci: list(
    Struct({
      name: text,
      html_url: text.check(Schema.isPattern(/^https:\/\/github\.com\//)),
      conclusion: Schema.NullOr(text),
      updated_at: text,
    }),
  ),
})
const stats = { bytes: count, files: count, pack: text }
const receipt = Struct({
  sha,
  hosting: Struct({ files: count, input: Schema.Literals(["accepted manifest", "direct assets"]) }),
  verification: Struct({
    summary: text,
    checks: list(Struct({ name: text, result: text })),
    deployment: optional(Struct({ workflow: text, job: text, result: text })),
  }),
  blank: list(text),
  warnings: list(text),
  errors: list(text),
  rendered: count,
  pack: Struct({ ...stats, digest: text, revision: text, builder: text }),
})
const bundle = Schema.decodeUnknownSync(Struct({ item: entry, audit: receipt }))
const tokens = Schema.decodeUnknownSync(
  Schema.fromJsonString(Struct({ color: Struct({ light: strings, dark: strings }) })),
)
export type Project = typeof project.Type
export type Sheet = typeof doc.Type
export type Part = typeof component.Type
export const stagesPath = "packages/design-system/"
export const apps = { feed: "The Feed", cash: "slop.cash", operator: "Sloperator" } satisfies Record<Project, string>
export const partSource = (p: Part) => "packages/" + p.package.split("/").at(-1) + "/" + p.source.file
export const title = (s: Sheet) => clean(s.headings[0]?.title ?? s.path)
export const titleFor = (path: string) =>
  path
    .replace(/^spec\//, "")
    .replace(/(\/index)?\.md$/, "")
    .replaceAll("/", " / ")
    .replace(/([a-z])([A-Z])/g, "$1 $2")
export const pathOf = (path: string, line = 1) => "#plan/file/" + encodeURIComponent(path) + "/" + line

const stopWords = new Set([
  "an", "as", "at", "be", "by", "do", "if", "in", "is", "it", "me", "my", "of", "on", "or", "so", "to", "we",
  "and", "are", "can", "does", "for", "from", "happens", "how", "into", "out", "that", "the", "they", "what", "when", "with",
])
const words = (text: string): string[] => text.toLowerCase().match(/[a-z0-9]+/g) ?? []
const terms = (text: string) =>
  new Set(
    words(text)
      .filter((t) => t.length >= 2 && !stopWords.has(t))
      .map((t) => (t.length > 4 ? t.replace(/(?:ing|ed|s)$/, "") : t)),
  )

const checkedActions = new Map([
  ["POST /api/auth/email/start 200", "Request a sign-in link"],
  ["POST /api/auth/email/verify 200", "Verify the link"],
  ["POST /api/auth/email/onboard 201", "Set up an account"],
  ["GET /api/events 200", "Receive a live update"],
  ["POST /api/posts 201", "Publish a post or reply"],
  ["GET /api/feed 200", "Read the saved conversation"],
  ["POST /api/posts 401", "Sign-in required to post"],
  ["DELETE /api/posts/:id 403", "Access denied when deleting another member’s post"],
  ["POST /api/posts/:id/like 401", "Sign-in required to like a post"],
  ["POST /api/posts/:id/like 200", "Like a post and retry safely"],
  ["GET /api/posts/:id 200", "Check the like count"],
  ["DELETE /api/posts/:id/like 200", "Remove a like"],
  ["GET /api/markets 200", "Read public markets"],
  ["GET /api/v1/projects 200", "Browse public projects"],
  ["GET /api/v1/points/people 200", "Browse contributors"],
  ["POST /api/v1/points/wallet-sign-in/challenge 200", "Issue a fresh wallet challenge"],
  ["GET /api/v1/points/wallet-sign-in/setting 401", "Sign-in required to read wallet settings"],
  ["POST /api/v1/points/join 200", "Open an account session"],
  ["POST /api/v1/points/join 401", "Reject a reused sign-in"],
  ["GET /api/v1/points/me 200", "Check the current session"],
  ["GET /api/v1/notifications/email 403", "Block access after an account switch"],
  ["GET /api/v1/notifications/email 200", "Read my email preferences"],
  ["POST /api/v1/points/wallet-sign-in/setting 200", "Turn off wallet sign-in"],
  ["GET /api/v1/points/wallet-sign-in/setting 200", "Read the saved preference"],
  ["POST /api/v1/points/signout 200", "End the account session"],
])

const relatedStories = new Map<string, readonly [string, number]>([
  ["Join with email", ["spec/auth/email.md", 5]],
  ["Publish and reply", ["spec/social/posts.md", 165]],
  ["React to a post", ["spec/social/posts.md", 322]],
  ["Browse markets", ["spec/markets/prediction.md", 222]],
  ["Browse as a contributor or maintainer", ["spec/frontend/projections.md", 10]],
  ["Start a wallet login", ["spec/backend/walletSignIn.md", 31]],
  ["Sign in once", ["spec/backend/accounts.md", 43]],
  ["Protect account settings", ["spec/backend/walletSignIn.md", 169]],
  ["Sign out", ["spec/backend/accounts.md", 43]],
])

export function library(value: unknown, id: Project) {
  const { item, audit } = bundle(value)
  const record = Schema.decodeUnknownSync(Struct({ audit: Schema.Record(text, Schema.Unknown) }))(value).audit
  if (audit.sha !== item.sha || item.id !== id) throw Error("The imported build and plan differ.")
  const cashBuild = {
    ...cashReceipt,
    run: "https://github.com/SlopDotCash/slop.tech/blob/af24d1e21fcdb96502a9a80a1951c1b457dad957/apps/web/src/screens/guest/cash-build.json",
    timedOut: "https://github.com/SlopDotCash/slop.tech/actions/runs/49893418500",
  }
  const applicationCheck = [{ ...feedBuild, timedOut: undefined }, cashBuild].find(build =>
    item.id === build.scenario && item.sha === build.source && item.repo === build.repository &&
    build.kind === "passed" && build.model === "scripted" && build.scope === "isolated" &&
    build.preview.private && build.preview.providers === "simulated" && build.preview.sha === build.sha &&
    ((id === "feed" && build.preview.api === "post") || (id === "cash" && build.preview.api === "directory")) &&
    build.expectations > 0 && build.expectations === build.apiChecks.length)
  const url = "https://github.com/" + item.repo
  const file = (path: string, line?: number) => url + "/blob/" + item.sha + "/" + path + (line ? "#L" + line : "")
  const live = links[item.id]
  const visit = item.id === "feed" ? live : links.counted[item.id]
  const intro = {
    feed: "Explore the feed, inspect a prediction market or see how an agent connects to an account.",
    cash: "Follow a contribution from a GitHub project to points, review and settlement.",
    operator: "See how a maintainer follows pull requests, checks progress and switches coding accounts.",
  }[item.id]
  const canned = {
    feed: [
      "How do I open and trade a prediction market?",
      "What can a connected agent do?",
      "How do I switch between Game and Social?",
    ],
    cash: [
      "How do Points standings work?",
      "How do I replace a payout wallet?",
      "Where can I see my contributor allocation?",
    ],
    operator: [
      "What happens when an account runs out?",
      "How does a maintainer follow a repository?",
      "How do I keep CI green?",
    ],
  }[item.id]
  type Scene = {
    name: string
    path: string
    spec: string
    kind: "Web app" | "Prototype" | "Desktop demo" | "Partial data"
  }
  const demo = (name: string, page: string, spec: string): Scene => ({
    name,
    spec: "spec/" + spec + ".md",
    path: "/prototype/" + page + ".html",
    kind: item.id === "operator" ? "Desktop demo" : "Prototype",
  })
  const web = (name: string, path: string, spec: string, kind: "Web app" | "Partial data" = "Web app"): Scene => ({
    name,
    path,
    spec: "spec/" + spec + ".md",
    kind,
  })
  const scenes: Scene[] = {
    feed: [
      web("Home", "/", "app/gameplayJourney"),
      demo("Social feed", "index", "app/navigation"),
      demo("Markets", "markets", "markets/prediction"),
      demo("Wallet", "wallet", "markets/economy"),
      demo("Chats", "chats", "social/index"),
      demo("Settings", "settings", "auth/agentGrant"),
      demo("Terminal", "terminal", "markets/spotPerp"),
      demo("Admin", "admin", "engine/index"),
    ],
    cash: [
      web("Home", "/", "frontend/projectFeed"),
      web("Project", "/projects/charter", "frontend/projectLinks", "Partial data"),
      web("Points directory", "/points", "points/index"),
      web("Cycles", "/cycles", "points/periods"),
      web("Cycle details", "/cycles/charter/2026-10", "frontend/monthLock"),
      web("Contributor", "/contributors/slop-contributor", "points/profiles", "Partial data"),
      web("Requests", "/requested", "frontend/requestedRepos"),
      web("Sponsors", "/sponsors", "backend/sponsorProgrammes", "Partial data"),
      web("Sponsored pools", "/sponsored-pools", "frontend/poolListing"),
      web("Sponsor programmes", "/sponsor-programmes", "backend/sponsorProgrammes"),
      web("Record", "/record", "frontend/recordPages"),
      web("Receipts", "/receipts", "settlement/publicRecords"),
      web("Earnings board", "/earnings-board", "frontend/rankedSnapshot"),
      web("Allocation", "/october-allocation", "settlement/contributorAllocation"),
      web("Deposit", "/deposit", "frontend/batchedDeposit"),
      web("Submission fee", "/fee/slopdotcash/charter/7", "frontend/feePages"),
      web("Report fee", "/fee/report/sc_qa000001", "fees/submissionFeeReportDeposits"),
      web("Referrals", "/referrals", "frontend/referralSettings"),
      web("Buyback", "/buyback", "fees/buyback", "Partial data"),
      web("Prizes", "/prizes", "settlement/prizePots"),
      web("Seasons", "/seasons", "points/seasons"),
      web("Proving ground", "/proving-ground", "frontend/presentation"),
      web("Recruiting", "/recruiting", "frontend/presentation"),
      web("How it works", "/how-it-works", "frontend/presentation"),
      web("Security program", "/projects/charter/security", "security/program", "Partial data"),
      web("Secure your repo", "/secure-your-repo", "security/index"),
      web("Privacy", "/privacy", "security/privacy"),
      web("Sign in", "/login", "frontend/navigation"),
      web("Page not found", "/nonexistent-route-404", "frontend/routes"),
      web("Account", "/account", "backend/accounts"),
      web("My earnings", "/earnings", "frontend/paymentHistory"),
      web("Inbox", "/inbox", "frontend/navigation"),
      web("New prize", "/prizes/new", "settlement/prizePots"),
      web("New project", "/projects/new", "frontend/projectDrafts"),
      web("Manage project", "/projects/charter/manage", "frontend/ownerMonthly"),
      web("Security", "/security", "security/journey"),
      web("Admin", "/admin", "operations/payoutAudience"),
      web("Vetting evidence", "/vetting-evidence", "security/vettingComposition"),
      demo("Projects", "index", "frontend/projectFeed"),
      demo("Project detail", "project", "frontend/projectLinks"),
      demo("How it works", "how-it-works", "points/index"),
      demo("Setup", "setup", "contributor/maintainerWorkflow"),
      demo("Account", "account", "backend/accounts"),
      demo("Fees", "fee", "frontend/feePages"),
      demo("Payouts", "payouts", "settlement/index"),
      demo("Admin", "admin", "operations/payoutAudience"),
    ],
    operator: [
      demo("Accounts", "accounts", "app/accounts/index"),
      demo("Maintainer", "maintainer", "app/maintainer/index"),
      demo("Contributor", "contributor", "app/contributor/index"),
      demo("First launch", "index", "app/index"),
      web("Browser demo", "/demo", "app/index"),
      web("Website", "/", "app/index"),
    ],
  }[item.id]
  const docs = new Map(item.docs.map((d) => [d.path, d]))
  const stories = item.docs.flatMap((d) =>
    d.headings.filter((h) => h.level === 2 && h.title.startsWith("Story:")).map((h) => ({ d, h })),
  )
  const outcomes = applicationCheck ? Schema.decodeUnknownSync(ApiChecks)(applicationCheck.apiChecks) : []
  const checkedStories = Array.from(Map.groupBy(outcomes, outcome => outcome.story), ([name, checks]) => {
    const target = relatedStories.get(name)
    const related = target && stories.find(({ d, h }) => d.path === target[0] && h.line === target[1])
    return { name, checks, key: slug(name), related }
  })
  const sections = (path: string) => {
    const lines = item.contents[path].split("\n")
    const heads: { title: string; line: number; level: number }[] = []
    let fenced = false
    for (const [n, line] of lines.entries()) {
      if (/^\s*\x60{3}/.test(line)) fenced = !fenced
      const m = line.match(/^(#{1,3}) (.*)/)
      if (!fenced && m) heads.push({ title: clean(m[2]), line: n + 1, level: m[1].length })
    }
    return heads.map((h, i) => ({
      ...h,
      body: lines.slice(h.line, (heads[i + 1]?.line ?? lines.length + 1) - 1).join("\n"),
      end: heads.slice(i + 1).find((o) => o.level <= h.level)?.line ?? lines.length + 1,
    }))
  }
  const chapters = sections(item.prd)
  const targets = (part: Part) =>
    (part.citations ?? []).flatMap(({ spec, heading }) => {
      const h = docs.get(spec)?.headings.find((h) => h.title === heading)
      return h ? [{ path: spec, line: h.line, label: clean(h.title) }] : []
    })
  const linksByPart = new Map(item.components.map((c) => [c, targets(c)]))
  const connections = (part: Part) =>
    item.components.filter((c) => c !== part && (part.children?.includes(c.name) || c.children?.includes(part.name)))
  const colors = tokens(item.contents[stagesPath + "tokens.json"]).color
  const codeAt = (d: Sheet, line: number) => {
    const current = d.headings.filter((h) => h.line <= line).at(-1)
    const until = d.headings.find((h) => h.line > line && h.level <= (current?.level ?? 1))?.line
    return item.contents[d.path]
      .split("\n")
      .slice((current?.line ?? 1) - 1, until ? until - 1 : undefined)
      .join("\n")
  }
  const rankedStories = (score: (s: string) => number) =>
    stories
      .map(({ d, h }) => ({ d, h, rank: score(h.title) * 10 + score(title(d)) * 4 + score(d.path.replace(/\.md$/, "")) }))
      .filter((e) => e.rank)
      .sort((a, b) => b.rank - a.rank)
      .slice(0, 4)

  function matches(q: string) {
    const keys = [...terms(q)]
    if (!keys.length) return []
    const direct = rankedStories((s) => {
      const indexed = terms(s)
      return keys.reduce((n, k) => n + Number(indexed.has(k)), 0)
    })
    if (direct.length) return direct

    const [word, second] = words(q)
    if (!word || second || !/^[a-z]+[b-df-hj-np-tv-z]y$/.test(word)) return direct
    const plural = word.slice(0, -1) + "ies"
    return rankedStories((s) => Number(words(s).includes(plural)))
  }
  const partURL = (p: Part, story: string) => {
    const path = item.id === "cash" && p.package.endsWith("/frontend") ? "states" : "components"
    return { pack: path, route: "/iframe.html?id=" + encodeURIComponent(story) + "&viewMode=story&embed=true" } as const
  }

  const documentSections = (path: string) => path.endsWith(".md") && !docs.has(path) ? sections(path) : []
  const read = (path: string, hash = "") => {
    const headings = path === item.prd ? chapters : docs.get(path)?.headings ?? documentSections(path)
    const row = headings.find((h) => {
      const anchor = slug(h.title)
      return anchor === hash || (h.title.startsWith("Story:") && "story-" + anchor === hash)
    })
    if (path === item.prd) location.hash = "plan/prd/" + (row?.line ?? 1)
    else location.hash = pathOf(path, row?.line)
  }
  return {
    item,
    audit,
    applicationCheck,
    checkedStories,
    checkedActions,
    record: applicationCheck ? { ...record, applicationCheck } : record,
    docs,
    stories,
    colors,
    linksByPart,
    connections,
    live,
    visit,
    intro,
    url,
    partURL,
    canned,
    scenes,
    chapters,
    documentSections,
    file,
    codeAt,
    matches,
    read,
  }
}

export const Library = createContext<ReturnType<typeof library> | null>(null)
export function useLibrary() {
  const value = use(Library)
  if (!value) throw Error("Missing guest project")
  return value
}
