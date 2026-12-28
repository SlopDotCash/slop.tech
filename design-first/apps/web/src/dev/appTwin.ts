// spec/web/index.md, "Story: Create the app, follow its build and publish it"; spec/builds/index.md, "Story: Create the app"; spec/hosting/index.md, "Story: Open the preview"; spec/hosting/names.md, "Story: Name my app"; spec/builds/index.md, "Story: Download the app's code"
import { type AppBundle, asksOnlyWithPuzzle, type BuildRow, endedLog, isAppName } from "@vc/kit"
import * as Builds from "../../gen/builds.ts"
import * as Hosting from "../../gen/hosting.ts"
import type { Doc } from "../../gen/design.ts"
import type { Work } from "../../gen/billing__prices.ts"
import type { Why } from "../../gen/chat.ts"
import type { Size } from "../../gen/models__sizes.ts"
import { type Person, text, type TwinClock, frameEvent, type Spender } from "./accountTwin.ts"
import type { HelperChange } from "./chatTwin.ts"
import { projectSub, type Role } from "./shareTwin.ts"

export interface CallKept {
  readonly call: string
  readonly org: string
  readonly project: string
  readonly trace: string
  readonly phase: string
  readonly size: Size
  readonly whose: string
  readonly openedAt: number
  readonly data: { readonly attempts: number; readonly usage: { readonly input: number; readonly output: number; readonly cached: number; readonly buyerCostMicro?: number }; readonly ended: number }
  readonly asked: string
  readonly answered: string
}

export interface EndingKept {
  readonly entry: string
  readonly org: string
  readonly project: string
  readonly trace: string
  readonly outcome: Builds.Stage
  readonly why: string
  readonly who: string
  readonly at: number
  readonly log: BuildRow["log"]
  readonly failing: string
}

export interface AppKept {
  builds: Record<string, Builds.Builds>
  hosting: Record<string, Hosting.App>
  bundles: Record<string, AppBundle>
  names: Record<string, string>
  calls: Array<CallKept>
  endings: Array<EndingKept>
  cards: Record<string, number>
}

interface Where {
  readonly org: string
  readonly project: string
}

interface Shown {
  readonly doc: Doc
  readonly design: HelperChange
  readonly version: number
}

interface Billing {
  readonly hold: (person: string, held: string, size: Size, work: Work, party: Spender) => Why
  readonly settle: (person: string, held: string, used: boolean, party: Spender) => void
}

type Refusal = "Free" | "Malformed" | "Reserved" | "Taken" | "LooksLikeABrand"

const platformDomain = "slop.tech"

const endedStages: ReadonlyArray<Builds.Stage> = ["PreviewReady", "Failed", "Stopped", "Refused"]
const brands = ["google", "paypal", "apple", "microsoft", "amazon", "facebook", "stripe", "github", "netflix", "slop"]
const lookalikes: Readonly<Record<string, string>> = { "0": "o", "1": "l", "3": "e", "4": "a", "5": "s", "7": "t", "8": "b", "9": "g" }

const plain = (word: string) => [...word].map((c) => lookalikes[c] ?? c).join("").replace(/[^a-z]/g, "")
const isABrand = (word: string) => brands.some((brand) => plain(word) === brand || plain(word).replace(/l/g, "i") === brand)
const imitatesABrand = (name: string) => isABrand(name) || name.split("-").some(isABrand)

const digest = (words: string) => {
  let hash = 0x811c9dc5
  for (let i = 0; i < words.length; i++) hash = Math.imul(hash ^ words.charCodeAt(i), 0x01000193) >>> 0
  return hash.toString(16).padStart(8, "0")
}

const marksOf = ({ doc, design }: Shown): Array<Builds.Mark> =>
  doc.stories.map((story) => {
    const linked = new Set(story.steps.flatMap((step) => step.links))
    const screens = new Set(doc.elements.filter((element) => linked.has(element.id)).map((element) => element.screen))
    const pages = design.screens.filter((screen) => screens.has(screen.id ?? -1)).map((screen) => [screen.id, screen.html])
    return { story: story.id, title: story.title, mark: digest(JSON.stringify([story.purpose, story.steps.map((step) => [step.text, step.links]), pages])) }
  })

const wholeOf = ({ design }: Shown) => digest(JSON.stringify([design.screens, design.stories]))

const publishing: Readonly<Record<string, Hosting.Event>> = {
  hosting_publish: { type: "publish" },
  hosting_goBack: { type: "goBack" },
  hosting_stopPublishing: { type: "stopPublishing" },
  hosting_republish: { type: "republish" },
}

export const addressOf = (name: string) => ({ published: `${name}.${platformDomain}`, preview: `${name}--preview.${platformDomain}` })

export function makeAppTwin(kept: AppKept, { now, next, save, tell }: TwinClock, billing: Billing, shownIn: (at: Where) => Shown, projectAt: (at: { readonly project: string }) => Where | undefined, byHand: boolean, moved: (at: Where) => void) {
  const buildsOf = (at: Where) => ({ ...Builds.initial, ...kept.builds[at.project] })
  const appOf = (at: Where) => kept.hosting[at.project] ?? Hosting.initial
  const holdOf = (at: Where, number: number) => `${at.org}/${at.project}/build-${number}`

  const told = (at: Where, area: string, key: string) => {
    save()
    tell(projectSub(at, area, key), frameEvent(next()))
    moved(at)
  }

  const built = (at: Where, event: Builds.Event, by: Builds.Sender): boolean => {
    const before = buildsOf(at)
    if (!Builds.enabled(before, event, by)) return false
    const after = Builds.step(before, event, by)
    kept.builds[at.project] = after
    if (after.current.number > 0 && endedStages.includes(after.current.stage) && (before.current.stage !== after.current.stage || before.current.number !== after.current.number)) {
      kept.endings.push({ entry: `${at.org}/${at.project}/build-${after.current.number}`, org: at.org, project: at.project, trace: `build-${after.current.number}`, outcome: after.current.stage, why: after.current.why, who: after.current.who, at: now(), ...endedLog(after.current) })
    }
    if (Builds.uses(before, after)) billing.settle(after.current.who, holdOf(at, after.current.number), true, "Builds")
    if (Builds.givesBack(before, after)) billing.settle(after.current.who, holdOf(at, after.current.number), false, "Builds")
    told(at, "builds", "builds")
    return true
  }

  const hosted = (at: Where, event: Hosting.Event, by: Hosting.Sender): boolean => {
    const before = appOf(at)
    if (!Hosting.enabled(before, event, by)) return false
    kept.hosting[at.project] = Hosting.step(before, event, by)
    told(at, "hosting", "")
    return true
  }

  const planned = (at: Where, b: Builds.Build) => {
    const call = `call-${b.number}`
    const began = now()
    built(at, { type: "open", number: b.number, call, request: "Plan the build", began }, "Planner")
    const stories = b.asked.length === 0 ? [0] : b.asked
    for (const story of stories) {
      const title = b.marks.find((m) => m.story === story)?.title ?? "the app"
      const rules: Array<Builds.Rule> = story === 0 ? [] : [{ story, text: `Each step of "${title}" works as it is written`, quint: `pure def lawStory${story}Works(s: State): bool = stepsHold(s, ${story})`, proves: true, state: "NotChecked" }]
      built(at, { type: "planStep", number: b.number, story, needs: [], rules, brief: `Build ${title}` }, "Planner")
    }
    built(at, { type: "record", number: b.number, call, ending: "Answered", response: "", input: 0, output: 0, cached: 0, began, ended: now() }, "Planner")
    kept.calls.push({ call, org: at.org, project: at.project, trace: `build-${b.number}`, phase: "Answered", size: "High", whose: b.who, openedAt: began, data: { attempts: 1, usage: { input: 2400, output: 900, cached: 0 }, ended: now() }, asked: "Plan the build", answered: stories.map((story) => b.marks.find((m) => m.story === story)?.title ?? "the app").join(", ") })
    built(at, { type: "go", number: b.number }, "Planner")
  }

  const worked = (at: Where, b: Builds.Build) => {
    const open = Object.entries(b.steps).filter(([, s]) => s.state !== "Done")
    if (open.length === 0) return built(at, { type: "finish", number: b.number, close: "GoalDone" }, "Swarm")
    for (const [task, s] of open) {
      const progress: Builds.StepState = s.state === "Waiting" ? "Working" : s.state === "Working" && task === open[0]?.[0] && !b.repaired ? "Repairing" : "Done"
      built(at, { type: "move", number: b.number, task: Number(task), progress, activity: progress === "Done" ? "Idle" : progress === "Repairing" ? "Testing" : "Writing", merged: false }, "Swarm")
    }
    return true
  }

  const checked = (at: Where, b: Builds.Build) => {
    built(at, { type: "check", number: b.number, task: -1, result: "Proved", failedProof: false, reported: b.rules.map(({ story, text, quint }) => ({ story, text, quint })) }, "Checks")
    hosted(at, { type: "passMainChecks", runKey: `build-${b.number}/main-1` }, "Owner")
    const { preview } = appOf(at)
    const encoded = (value: string) => btoa(Array.from(new TextEncoder().encode(value), (byte) => String.fromCharCode(byte)).join(""))
    const manifest = { name: buildsOf(at).app, private: true, scripts: { build: "mkdir -p dist && cp screens/*.html dist/" } }
    const code = [{ path: "package.json", base64: encoded(JSON.stringify(manifest, null, 2)) }]
    const names = new Set<string>()
    const files = shownIn(at).design.screens.map((screen, index) => {
      const base64 = encoded(screen.html)
      const slug = screen.name.toLowerCase().replace(/[^a-z0-9]+/g, "-")
      let name = slug
      for (let n = 2; names.has(name); n++) name = `${slug}-${n}`
      names.add(name)
      code.push({ path: `screens/${name}.html`, base64 })
      return { path: index === 0 ? "index.html" : `screen-${index}.html`, base64 }
    })
    kept.bundles[`${at.project}/${preview}`] = { files, source: code, commit: digest(JSON.stringify(files)).repeat(5) }
    if (asksOnlyWithPuzzle(files)) hosted(at, { type: "notePuzzleOnly", version: preview }, "Owner")
    hosted(at, { type: "goLive", upTo: preview }, "Owner")
    built(at, { type: "ready", number: b.number }, "Hosting")
  }

  const advance = (at: Where): boolean => {
    const b = buildsOf(at).current
    if (!Builds.running(b) || !b.held) return false
    if (b.stage === "Planning") planned(at, b)
    else if (b.stage === "Building") worked(at, b)
    else checked(at, b)
    return true
  }

  const fail = (at: Where): boolean => {
    const b = buildsOf(at).current
    return b.stage === "Planning" ? built(at, { type: "giveUp", number: b.number }, "Planner") : built(at, { type: "finish", number: b.number, close: "GoalFailed" }, "Swarm")
  }

  const runOn = (at: Where) => {
    if (!byHand && advance(at)) void Promise.resolve().then(() => runOn(at))
  }

  const started = (at: Where, type: "create" | "update", who: Person) => {
    const shown = shownIn(at)
    if (!built(at, { type, who: who.id, revision: shown.version, whole: wholeOf(shown), at: now(), marks: marksOf(shown) }, "Person")) return undefined
    const b = buildsOf(at).current
    const why = billing.hold(who.id, holdOf(at, b.number), "High", b.kind === "Create" ? "CreateApp" : "UpdateApp", "Builds")
    const refusal = why === "OutOfCalls" || why === "NotOnPlan" || why === "Closed" ? why : "NoReason"
    built(at, { type: "decide", number: b.number, granted: refusal === "NoReason", refusal }, "Billing")
    void Promise.resolve().then(() => runOn(at))
    return buildsOf(at)
  }

  const refusalOf = (name: string, at: Where): Refusal =>
    !isAppName(name) ? "Malformed" : Object.entries(kept.names).some(([project, held]) => held === name && project !== at.project) ? "Taken" : imitatesABrand(name) ? "LooksLikeABrand" : "Free"

  const suggestionFor = (name: string, at: Where) => {
    const base = name.toLowerCase().replace(/[^a-z0-9-]/g, "-").split("-").filter((word) => word !== "" && !isABrand(word)).join("-").slice(0, 30)
    const stem = base.length >= 3 && !imitatesABrand(base) ? base : "my-app"
    const free = (candidate: string) => refusalOf(candidate, at) === "Free"
    let n = 2
    for (const candidate of [stem, `${stem}-app`, `${stem}-site`]) if (free(candidate)) return candidate
    while (!free(`${stem}-${n}`)) n += 1
    return `${stem}-${n}`
  }

  const answer = (name: string, at: Where) => {
    const refusal = refusalOf(name, at)
    return { refusal, suggestion: refusal === "Free" ? name : suggestionFor(name, at) }
  }

  const named = (at: Where, name: string, renaming: boolean) => {
    const said = answer(name, at)
    if (said.refusal !== "Free") return { named: false, ...said }
    const held = kept.names[at.project]
    if (renaming ? held === undefined || held === name : held !== undefined && held !== name) return undefined
    kept.names[at.project] = name
    built(at, { type: "nameApp", app: name }, "Names")
    return { named: true, ...said, addresses: addressOf(name) }
  }

  const answered = (tool: string, input: Record<string, unknown>, who: Person, at: Where, role: Role): unknown => {
    const name = text(input.name)
    if (tool === "builds_readBuild") return { builds: buildsOf(at), outOfDate: Builds.outOfDate(buildsOf(at), wholeOf(shownIn(at))) }
    if (tool === "builds_create") return started(at, "create", who)
    if (tool === "builds_update") return started(at, "update", who)
    if (tool === "builds_stop") return built(at, { type: "stop" }, "Person") ? buildsOf(at) : undefined
    if (tool === "builds_dismiss") return built(at, { type: "dismiss" }, "Person") ? buildsOf(at) : undefined
    if (tool === "hosting_readHosting") {
      const app = appOf(at)
      return { app, behind: Hosting.behind(app), mayGoBack: Hosting.mayGoBack(app), previewAnswers: Hosting.previewAnswers(app), publishedAnswers: Hosting.publishedAnswers(app), takenDown: { preview: app.previewDown, published: app.publishedDown } }
    }
    if (tool === "hosting_checkName") {
      const held = kept.names[at.project] ?? ""
      return { name: held, ...(held === "" ? {} : { addresses: addressOf(held) }), ...(name === "" ? {} : answer(name, at)) }
    }
    if (tool === "hosting_claimName") return named(at, name, false)
    if (tool === "hosting_renameApp") return named(at, name, true)
    const by = role === "Owner" ? "Owner" : "Editor"
    if (tool === "hosting_goBack" && ((input.expected !== undefined && input.expected !== appOf(at).published) || (input.version !== undefined && input.version !== appOf(at).previous))) return undefined
    if (tool === "hosting_downloadSource" && typeof input.version === "number" && Hosting.mayExportVersion(appOf(at), input.version, by)) {
      if (input.archive === "project" && !Hosting.mayExportProject(appOf(at), input.version, by)) return undefined
      const bundle = kept.bundles[`${at.project}/${input.version}`]
      if (bundle === undefined) return undefined
      if (bundle.source === undefined && input.archive !== "project") return { whatToDo: Hosting.codeNotKept }
      return { ...bundle, files: input.archive === "project" ? bundle.files : [], customerData: { status: "kept-on-slop", addresses: ["preview", "published"], included: false } }
    }
    const event: Hosting.Event | undefined = tool === "hosting_restoreRelease" && typeof input.version === "number" && typeof input.expected === "number"
      ? { type: "restoreRelease", version: input.version, expected: input.expected }
      : publishing[tool]
    return event !== undefined && hosted(at, event, by) ? appOf(at) : undefined
  }

  const appTool = (tool: string, input: Record<string, unknown>, who: Person, at: Where, role: Role) => {
    const value = answered(tool, input, who, at, role)
    return value === undefined ? undefined : { value, seq: next() }
  }

  const onProject = (project: string, act: (at: Where) => boolean) => {
    const at = projectAt({ project })
    return at !== undefined && act(at)
  }

  const controls = {
    advanceBuild: (project: string) => onProject(project, advance),
    failBuild: (project: string) => onProject(project, fail),
    takeDown: (project: string, part: Hosting.Part, why: string) => onProject(project, (at) => hosted(at, { type: "takeDown", part, why }, "Staff")),
    reinstate: (project: string, part: Hosting.Part) => onProject(project, (at) => hosted(at, { type: "reinstate", part }, "Staff")),
    forgetCode: (project: string, version: number) => {
      const bundle = kept.bundles[`${project}/${version}`]
      if (bundle === undefined) return false
      kept.bundles[`${project}/${version}`] = { files: bundle.files }
      return true
    },
  }

  const firstFrame = (at: Where, sub: string) => (sub === projectSub(at, "builds", "builds") || sub === projectSub(at, "hosting", "") ? frameEvent(next()) : undefined)

  const pageAt = (host: string) => {
    const found = Object.entries(kept.names).flatMap(([project, name]) => {
      const addresses = addressOf(name)
      const part = host === addresses.preview ? "preview" as const : host === addresses.published ? "published" as const : undefined
      const at = part === undefined ? undefined : projectAt({ project })
      return at === undefined || part === undefined ? [] : [{ at, part }]
    })[0]
    if (found === undefined) return undefined
    const app = appOf(found.at)
    if (!(found.part === "preview" ? Hosting.previewAnswers(app) : Hosting.publishedAnswers(app))) return undefined
    const version = found.part === "preview" ? [app.live, app.epoch] : [app.published]
    const receipt = digest(JSON.stringify([host, found.at.org, found.at.project, found.part, ...version]))
    return { ...found, anyone: Hosting.mayOpenPreview(app, false), receipt }
  }

  const setAudience = (at: Where, anyone: boolean, seq: number) =>
    hosted(at, { type: "setAudience", audience: anyone ? "Anyone" : "Invited", epoch: Math.max(seq, appOf(at).epoch + 1) }, "Review")

  return { appTool, firstFrame, controls, pageAt, setAudience }
}
