// spec/projects/index.md, "Story: Start a project from a prompt"
import { cn, Input } from "@repo/ui"
import { type Effect, type ManagedRuntime, Stream } from "effect"
import { createContext, memo, use, useMemo, useRef, useState, useSyncExternalStore, type ComponentProps, type ComponentType, type ReactNode } from "react"
import { clean } from "../../headings.ts"
import { Icon } from "../../Icon.tsx"
import { BackendOutcomes } from "../BackendOutcomes.tsx"
import { GalleryLink, OpeningExample } from "../public/Showcase.tsx"
import { useLive } from "../../live.ts"
import { navigate } from "../../location.ts"
import { spine } from "../../routes.ts"
import { frameDocument } from "./frame.ts"
import {
  apps,
  title,
  titleFor,
  partSource,
  pathOf,
  stagesPath,
  useLibrary,
  Library,
  type Part,
  type Project,
} from "./library.ts"
import { loadWorkspace, type Preview } from "./packs.vibe"
import { Text } from "./Text.tsx"
import { styles } from "./appearance.ts"

interface Navigation {
  readonly GalleryLink: ComponentType<ComponentProps<typeof GalleryLink>>
  readonly select: (project: string) => void
}

const site: Navigation = {
  GalleryLink,
  select: (id) => navigate("/examples/" + id),
}

interface Packs {
  readonly GalleryLink: Navigation["GalleryLink"]
  readonly runtime: ManagedRuntime.ManagedRuntime<never, never>
  readonly preview: Effect.Success<ReturnType<typeof loadWorkspace>>["preview"]
  readonly retry: () => void
}

const PacksContext = createContext<Packs | null>(null)

function usePacks() {
  const packs = use(PacksContext)
  if (!packs) throw Error("Missing example data")
  return packs
}

function Missing({ retry, GalleryLink }: Pick<Packs, "retry" | "GalleryLink">) {
  return (
    <div className="m-auto flex flex-wrap items-center justify-center gap-4 p-8" role="alert">
      <span>Couldn’t load this example.</span>
      <button className="text-primary" onClick={retry}>
        Try again
      </button>
      <GalleryLink>All projects</GalleryLink>
    </div>
  )
}

interface FrameProps {
  readonly route: string
  readonly name: string
  readonly standalone?: boolean
}

function Content({ data, route, name, standalone }: FrameProps & { readonly data: Parameters<typeof frameDocument>[0] }) {
  const { scenes, live } = useLibrary()
  const html = useMemo(() => frameDocument(data, route, live), [data, route, live])
  const [notice, setNotice] = useState(false)
  return (
    <>
      <iframe
        title={name}
        sandbox="allow-scripts"
        referrerPolicy="no-referrer"
        srcDoc={html}
        ref={(element) => {
          if (!element) return
          const message = (event: MessageEvent<unknown>) => {
            if (event.source !== element.contentWindow || event.origin !== "null") return
            const message = event.data
            if (!message || typeof message !== "object" || !("type" in message)) return
            if (message.type === "guest:screen" && "path" in message) {
              const index = scenes.findIndex((scene) => scene.path === message.path)
              if (index >= 0) {
                const anchor = "anchor" in message ? anchorOf(message.anchor) : ""
                location.hash = sceneOf({ index, anchor }, standalone)
                return
              }
            } else if (message.type !== "guest:readonly") return
            setNotice(true)
          }
          window.addEventListener("message", message)
          return () => window.removeEventListener("message", message)
        }}
        onLoad={(e) => e.currentTarget.contentWindow?.postMessage({ type: "guest:sample", reads: data.reads }, "*")}
      />
      {notice && (
        <button
          className="absolute bottom-4 left-1/2 z-10 flex -translate-x-1/2 items-center gap-3 rounded-lg border border-border bg-card px-4 py-2 text-sm shadow-sm"
          onClick={() => setNotice(false)}
        >
          Read-only preview
          <Icon name="x" />
        </button>
      )}
    </>
  )
}

function Frame({ pack, ...props }: FrameProps & { readonly pack: Preview }) {
  const { item } = useLibrary()
  const { GalleryLink, runtime, preview, retry } = usePacks()
  const [attempt, setAttempt] = useState(0)
  const client = useLive(runtime, `guest/${item.id}/${item.sha}/${pack}/${attempt}`, () => Stream.fromEffect(preview(pack)))
  if (client.kind === "waiting") return <OpeningExample back={props.standalone ? GalleryLink : undefined} />
  if (client.kind === "failed") return <Missing GalleryLink={GalleryLink} retry={() => setAttempt(attempt + 1)} />
  if (client.value.revision !== item.sha) return <Missing GalleryLink={GalleryLink} retry={retry} />
  return <Content key={props.route} {...props} data={client.value} />
}

const paths = spine.map(([, label]) => label.toLowerCase())
const refresh = (fn: () => void) => {
  window.addEventListener("hashchange", fn)
  return () => window.removeEventListener("hashchange", fn)
}
interface ScenePosition {
  readonly index: number
  readonly anchor?: string
}
const anchorOf = (value: unknown) => typeof value === "string" && /^[a-zA-Z][a-zA-Z0-9_-]{0,127}$/.test(value) ? value : ""
const sceneOf = ({ index, anchor }: ScenePosition, standalone = false) =>
  (standalone ? "#preview/" : "#design/app/") + index + (anchor ? "/" + anchor : "")
const sceneRoute = (path: string, anchor?: string) => anchor && !path.startsWith("/prototype/") ? path + "#" + anchor : path
const nameOf = (key: string) =>
  key === "prd" ? "Full PRD" : key === "stories" ? "Stories" : key === "models" ? "Models" : "Files"
const external = (label: string, href: string) => (
  <a className={styles.out} href={href} target="_blank" rel="noreferrer">
    {label}
    <Icon name="arrow" className="-rotate-45" />
  </a>
)
const choosePart = (part: Part, story = part.stories[0]?.id) => "#design/components/" + part.id + "/" + (story ?? "")
const highlight = (q: string, s: string) => s.toLowerCase().includes(q.toLowerCase().trim())
const pretty = (n: number) => n.toLocaleString("en-US")
function Filter({ q, update, label }: { q: string; update: (s: string) => void; label: string }) {
  return (
    <label className={styles.filter}>
      <Input
        type="search"
        className="h-11 bg-card"
        placeholder={label}
        aria-label={label}
        value={q}
        onChange={(e) => update(e.target.value)}
      />
    </label>
  )
}
function Links({ list }: { list: ReactNode[] }) {
  return list.length ? (
    <div className={styles.choices}>{list}</div>
  ) : (
    <p className={styles.empty}>No matches. Try a different word.</p>
  )
}
function Contents({
  mode,
  section,
  path,
  line,
  sub,
}: {
  mode: string
  section: string
  path: string
  line: number
  sub?: number
}) {
  const { item, chapters, stories } = useLibrary()
  const q = new URLSearchParams(location.hash.split("?")[1]).get("q") ?? ""
  const update = (value: string) => {
    const next = location.hash.split("?")[0] + (value ? "?q=" + encodeURIComponent(value) : "")
    history.replaceState(null, "", next)
    window.dispatchEvent(new HashChangeEvent("hashchange"))
  }
  const entry = (file: string, n = 1) =>
    "#plan/" +
    (mode === "unlocked" ? mode : section) +
    "/" +
    encodeURIComponent(file) +
    "/" +
    n +
    (q ? "?q=" + encodeURIComponent(q) : "")
  const listRef = useRef<HTMLDivElement>(null)
  const find = (s: string) => highlight(q, s)
  const target = (name: string) => {
    location.hash = "plan/" + name
    if (listRef.current) listRef.current.scrollTop = 0
  }
  const showAll = section === "prd" && !sub && path === item.prd
  return (
    <>
      <div className={styles.switch}>
        {["prd", "stories", "models", "files"].map((k) => (
          <button key={k} aria-pressed={k === section} onClick={() => target(k)}>
            {nameOf(k)}
          </button>
        ))}
      </div>
      <Filter
        q={q}
        update={update}
        label={section === "models" ? "Find models or states" : "Search " + nameOf(section).toLowerCase()}
      />
      {mode === "unlocked" && (
        <button className={styles.jump} onClick={() => target("models")}>
          Show all models
        </button>
      )}
      <div className={styles.list} ref={listRef}>
        {section === "prd" ? (
          <Links
            list={chapters
              .filter((h) => h.level <= (q ? 3 : 2) && find(h.title + " " + h.body))
              .map((c) => (
                <a
                  key={c.line}
                  href={"#plan/prd/" + c.line + (q ? "?q=" + encodeURIComponent(q) : "")}
                  aria-current={c.line === sub || (showAll && c === chapters[0]) ? "page" : undefined}
                >
                  {c === chapters[0] ? "Full PRD" : c.title}
                </a>
              ))}
          />
        ) : section === "stories" ? (
          <Links
            list={stories
              .filter(({ d, h }) => find(title(d) + " " + h.title + " " + d.path))
              .map(({ d, h }) => (
                <a
                  key={d.path + h.line}
                  href={entry(d.path, h.line)}
                  aria-current={path === d.path && line === h.line ? "page" : undefined}
                >
                  <small>{title(d)}</small>
                  {clean(h.title)}
                </a>
              ))}
          />
        ) : section === "files" ? (
          <Links
            list={Object.keys(item.contents)
              .filter(find)
              .map((p) => (
                <a key={p} className={styles.code} href={entry(p)} aria-current={p === path ? "page" : undefined}>
                  {p}
                </a>
              ))}
          />
        ) : (
          <Links
            list={item.docs
              .filter(
                (d) =>
                  (mode !== "unlocked" || !d.locked) &&
                  (find(d.path + " " + title(d)) ||
                    d.types.some((t) => find(t.title)) ||
                    d.actions.some((t) => find(t.title))),
              )
              .map((d) => (
                <a key={d.path} href={entry(d.path)} aria-current={d.path === path ? "page" : undefined}>
                  <small>{titleFor(d.path)}</small>
                  {title(d)}
                </a>
              ))}
          />
        )}
      </div>
    </>
  )
}
function Plan({
  mode,
  keyId,
  line,
  part,
  example,
  last,
}: {
  mode: string
  keyId: string
  line: number
  part: string
  example: string
  last: ScenePosition
}) {
  const { item, docs, linksByPart, scenes, chapters, documentSections, file, codeAt, matches, read, checkedStories } = useLibrary()
  const section =
    mode === "unlocked"
      ? "models"
      : mode === "files" || mode === "stories"
        ? mode
        : mode === "models" || mode === "file"
          ? "models"
          : "prd"
  const path = Object.hasOwn(item.contents, keyId) ? keyId : item.prd
  const sheet = docs.get(path)
  const isDoc = path === item.prd
  const current = isDoc ? chapters.find((h) => h.line === Number(keyId)) : undefined
  const sub = current !== chapters[0] ? current : undefined
  const visible = sub ? chapters.filter((h) => h.line >= sub.line && h.line < sub.end) : chapters
  const head = sheet?.headings.find((h) => h.line === line)
  const checked = head ? checkedStories.filter(group => group.related?.h === head) : []
  const excerpt = !isDoc && line > 1 ? documentSections(path).find((h) => h.line === line) : undefined
  const start = head?.line ?? excerpt?.line ?? 1
  const broad = head && head.level > 1 ? head : undefined
  const proof = path.replace(/\.md$/, ".proof.dfy")
  const end = broad
    ? (sheet?.headings.find((h) => h.line > start && h.level <= broad.level)?.line ?? Infinity)
    : Infinity
  const inRange = (n: number) => n >= start && n < end
  const variants = item.components.filter(
    (c) => c.model?.spec === path || linksByPart.get(c)?.some((r) => r.path === path && inRange(r.line)),
  )
  const links = sheet?.headings.filter((h) => inRange(h.line)).flatMap((h) => h.links) ?? []
  const rows = Array.from(new Map(links.map((l) => [l.file, l])).values())
  const scene = scenes[last.index]?.spec === path ? last : { index: scenes.findIndex((s) => s.spec === path) }
  const readTitle = path === item.prd ? "Product requirements" : titleFor(path)
  const focusKey = section + "#" + keyId + "#" + line
  const [panel, setPanel] = useState({ key: "", open: false })
  const index = (open: boolean) => setPanel({ key: focusKey, open })
  const indexOpen = panel.key === focusKey ? panel.open : !keyId && !!mode
  return (
    <div className={styles.split}>
      <div className={styles.mobileBar}>
        <button onClick={() => index(!indexOpen)}>
          <Icon name={indexOpen ? "arrow" : "menu"} className={indexOpen ? "rotate-180" : ""} />
          {indexOpen ? "Back to document" : "Contents"}
        </button>
        <span>{readTitle}</span>
      </div>
      <aside
        className={cn(styles.rail, !indexOpen && "max-md:hidden")}
        onClick={(event) => {
          if (event.target instanceof Element && event.target.closest("a")?.hash === location.hash) index(false)
        }}
      >
        <Contents mode={mode} section={section} path={path} line={line} sub={sub?.line} />
      </aside>
      <section className={cn(styles.paper, indexOpen && "max-md:hidden")} key={focusKey}>
        <article className={styles.reader}>
          <header className={styles.source}>
            {!isDoc || sub ? (
              <a href="#plan">
                <Icon name="arrow" className="rotate-180" />
                Full PRD
              </a>
            ) : (
              <span className="max-md:sr-only">{readTitle}</span>
            )}
            {external("Source", file(path, sub?.line ?? start))}
          </header>
          {isDoc ? (
            <>
              {visible.map((c, i) => {
                const Heading = i === 0 ? "h1" : c.level === 2 ? "h2" : "h3"
                return (
                  <section key={c.line}>
                    <Heading>{i === 0 ? c.title : <a href={"#plan/prd/" + c.line}>{c.title}</a>}</Heading>
                    <Text body={c.body} path={path} go={read} />
                  </section>
                )
              })}
              {sub && (
                <section>
                  <h2>Related stories</h2>
                  <Links
                    list={matches(sub.title.replace(/^[0-9.]+ /, "")).map(({ h, d }) => (
                      <a href={pathOf(d.path, h.line)} key={d.path + h.line}>
                        {clean(h.title)}
                      </a>
                    ))}
                  />
                </section>
              )}
            </>
          ) : sheet ? (
            <>
              <div className={styles.tools}>
                {broad && <a href={pathOf(path)}>Full model</a>}
                {checked.map(group => (
                  <a key={group.key} href={"#build/checks/" + group.key}>
                    {checked.length > 1 ? group.name + " · " : ""}{group.checks.length} backend checks
                  </a>
                ))}
                {scene.index >= 0 && (
                  <a href={sceneOf(scene)}>
                    View {scenes[scene.index].name}
                    <Icon name="arrow" />
                  </a>
                )}
                {variants.length > 0 && (
                  <button
                    className={styles.jump}
                    onClick={() => document.getElementById("related-components")?.scrollIntoView()}
                  >
                    Components ({variants.length})
                  </button>
                )}
                {proof !== path && Object.hasOwn(item.contents, proof) && <a href={pathOf(proof)}>Proof file</a>}
              </div>
              {broad ? (
                <Text body={codeAt(sheet, start)} path={path} go={read} />
              ) : (
                <>
                  {sheet.headings.map((h, i) => {
                    const H = h.level === 1 ? "h1" : h.level === 2 ? "h2" : "h3"
                    const body = item.contents[path]
                      .split("\n")
                      .slice(h.line, (sheet.headings[i + 1]?.line ?? Infinity) - 1)
                      .join("\n")
                    return (
                      <section key={h.line}>
                        <H>{i ? <a href={pathOf(path, h.line)}>{clean(h.title)}</a> : clean(h.title)}</H>
                        {i === 0 && sheet.types.length > 0 && (
                          <div className={styles.models}>
                            {sheet.types.map((t) => (
                              <a
                                key={t.line}
                                href={pathOf(path, sheet.headings.filter((r) => r.line < t.line).at(-1)?.line)}
                              >
                                {t.title}
                              </a>
                            ))}
                          </div>
                        )}
                        <Text body={body} path={path} go={read} />
                      </section>
                    )
                  })}
                </>
              )}
              {variants.length > 0 && (
                <section id="related-components">
                  <h2>Components</h2>
                  <div className={styles.tools}>
                    {variants.map((p) => (
                      <a key={p.id} href={choosePart(p, p.id === part && example ? example : undefined)}>
                        {p.name}
                      </a>
                    ))}
                  </div>
                </section>
              )}
              {rows.length > 0 && (
                <section>
                  <h2>Implementation and tests</h2>
                  {rows.map((r) => (
                    <div key={r.file}>{external(r.file, file(r.file, r.line))}</div>
                  ))}
                </section>
              )}
            </>
          ) : (
            <>
              <h1>{path.split("/").at(-1)}</h1>
              {excerpt ? (
                <>
                  <a href={pathOf(path)}>Full document</a>
                  <Text body={item.contents[path].split("\n").slice(start - 1, excerpt.end - 1).join("\n")} path={path} go={read} />
                </>
              ) : path.endsWith(".md") ? (
                <Text body={item.contents[path]} path={path} go={read} />
              ) : (
                <pre>{item.contents[path]}</pre>
              )}
            </>
          )}
        </article>
      </section>
    </div>
  )
}
function ComponentView({ id, example }: { id: string; example: string }) {
  const { item, audit, linksByPart, connections, partURL, file } = useLibrary()
  const [q, setQ] = useState("")
  const part = item.components.find((p) => p.id === id) ?? item.components.find((p) => p.stories.length > 0)
  if (!part) return <div className={styles.paper}>No generated catalog in this revision.</div>
  const selected = part.stories.find((v) => v.id === example) ?? part.stories[0]
  const source = selected ? partURL(part, selected.id) : undefined
  const related = connections(part)
  const references = linksByPart.get(part) ?? []
  const filtered = item.components.filter((c) =>
    highlight(q, [c.name, c.title, ...c.stories.map((t) => t.name)].join(" ")),
  )
  return (
    <div className={cn(styles.split, styles.components)}>
      <aside className={styles.rail}>
        <Filter q={q} update={setQ} label="Find a component or state" />
        <div className={styles.list}>
          <Links
            list={filtered.map((c) => (
              <a key={c.id} href={choosePart(c)} aria-current={c === part ? "page" : undefined}>
                {c.name}
                <small>{c.stories.length}</small>
              </a>
            ))}
          />
        </div>
        <select
          className={styles.picker}
          aria-label="Component"
          value={part.id}
          onChange={(e) => (location.hash = "design/components/" + e.target.value)}
        >
          {item.components.map((c) => (
            <option key={c.id} value={c.id}>
              {c.title}
            </option>
          ))}
        </select>
      </aside>
      <div key={part.id} className={styles.parts}>
        <header>
          <h2>{part.name}</h2>
          {external("Source", file(partSource(part), part.source.line))}
        </header>
        <p>{part.description}</p>
        <div className={styles.tools}>
          {part.stories.map((t) => (
            <a key={t.id} aria-current={t === selected ? "page" : undefined} href={choosePart(part, t.id)}>
              {t.name}
            </a>
          ))}
        </div>
        {selected && audit.errors.includes(selected.id) && (
          <p className={styles.note}>
            The browser check for this example failed.{" "}
            <a href="#build">Build details</a>
          </p>
        )}
        {selected && audit.warnings.includes(selected.id) && (
          <p className={styles.note}>Accessibility check · The heading order skips a level.</p>
        )}
        {selected && audit.blank.includes(selected.id) && (
          <p className={styles.note}>
            This state renders no visible content. <a href={choosePart(part)}>View default</a>
          </p>
        )}
        {source ? (
          <Frame {...source} name={part.name + " · " + selected.name} />
        ) : (
          <p>No individual preview in the catalog.</p>
        )}
        {references.length > 0 && (
          <section>
            <h3>Requirements</h3>
            <Links
              list={references.map((r) => (
                <a key={r.path + r.line} href={pathOf(r.path, r.line)}>
                  {r.label}
                </a>
              ))}
            />
          </section>
        )}
        {part.model && (
          <div className={styles.tools}>
            <a href={pathOf(part.model.spec)}>
              {part.model.state}
              <Icon name="arrow" />
            </a>
            {part.model.events.map((e) => (
              <code key={e}>{e}</code>
            ))}
          </div>
        )}
        {related.length > 0 && (
          <section>
            <h3>Related components</h3>
            <div className={styles.tools}>
              {related.map((c) => (
                <a key={c.id} href={choosePart(c)}>
                  {c.name}
                </a>
              ))}
            </div>
          </section>
        )}
        {selected && selected.args !== undefined && (
          <section>
            <h3>Example data</h3>
            <pre>{JSON.stringify(selected.args, null, 2)}</pre>
          </section>
        )}
      </div>
    </div>
  )
}
function Styles() {
  const { item, colors, file, read } = useLibrary()
  const path = stagesPath + "design.md"
  const tokens = stagesPath + "tokens.json"
  return (
    <div className={styles.paper}>
      <article className={styles.reader}>
        <header className={styles.source}>
          <a href={pathOf(tokens)}>View tokens</a>
          {external("Source", file(path))}
        </header>
        <div className={styles.palette}>
          {(["light", "dark"] as const).map((key) => (
            <div key={key} style={{ background: colors[key].background, color: colors[key].foreground }}>
              {["primary", "secondary", "accent", "muted", "destructive", "border", "foreground"]
                .filter((token) => colors[key][token])
                .map((token) => (
                  <span
                    title={token + " · " + colors[key][token]}
                    key={token}
                    style={{ background: colors[key][token] }}
                  />
                ))}
            </div>
          ))}
        </div>
        <Text body={item.contents[path]} path={path} go={read} />
      </article>
    </div>
  )
}
const feedLayout = (screen: string) =>
  cn(styles.feed, screen === "Markets" && styles.markets, screen === "Chats" && styles.chats)

function Design({ mode, id, example, last }: { mode: string; id: string; example: string; last: ScenePosition }) {
  const { item, scenes } = useLibrary()

  const [device, setDevice] = useState(false)
  const [full, setFull] = useState(false)
  const app = !["styles", "components"].includes(mode)
  const [opened, setOpened] = useState(app)
  if (app && !opened) setOpened(true)
  const which = last.index
  const selected = scenes[which]
  const path = sceneRoute(selected.path, last.anchor)
  const desktop = item.id === "operator" && selected.name !== "Website"
  return (
    <section className={styles.design}>
      <div className={styles.toolbar}>
        <div className={styles.switch}>
          <a href={sceneOf(last)} aria-current={app ? "page" : undefined}>
            App
          </a>
          <a href="#design/components" aria-current={mode === "components" ? "page" : undefined}>
            Components
          </a>
          <a href="#design/styles" aria-current={mode === "styles" ? "page" : undefined}>
            Styles
          </a>
        </div>
        {app && (
          <div className={styles.control}>
            <span className={styles.startAt}>Start at</span>
            <select
              aria-label="Start screen"
              title="Choose a starting screen"
              value={which}
              onChange={(e) => (location.hash = sceneOf({ index: Number(e.target.value) }))}
            >
              {["Web app", "Desktop demo", "Prototype", "Partial data"].map(
                (kind) =>
                  scenes.some((s) => s.kind === kind) && (
                    <optgroup key={kind} label={kind}>
                      {scenes.map(
                        (s, i) =>
                          s.kind === kind && (
                            <option key={s.path} value={i}>
                              {s.name}
                            </option>
                          ),
                      )}
                    </optgroup>
                  ),
              )}
            </select>
            <a
              href={pathOf(selected.spec)}
              title={"Requirements for " + selected.name}
              aria-label={selected.name + " plan"}
            >
              <Icon name="doc" />
              Plan
            </a>
            {desktop && (
              <button className={styles.fit} aria-pressed={device} onClick={() => setDevice(!device)}>
                {device ? "Fit" : "100%"}
              </button>
            )}
            {item.id === "feed" && (
              <button className={styles.feedFit} aria-pressed={full} onClick={() => setFull(!full)}>
                {full ? "Fit" : "100%"}
              </button>
            )}
            {!desktop && (
              <button
                className={styles.device}
                title={device ? "Desktop width" : "Phone width"}
                aria-pressed={device}
                onClick={() => setDevice(!device)}
              >
                <Icon name="desktop" className={device ? "" : "rotate-90"} />
              </button>
            )}
            <a
              href={sceneOf(last, true)}
              className={styles.pop}
              target="_blank"
              rel="noreferrer"
              aria-label="Open preview in a new tab"
            >
              <Icon name="arrow" className="-rotate-45" />
            </a>
          </div>
        )}
      </div>
      <div
        hidden={!app}
        className={cn(
          styles.viewport,
          device && !desktop && styles.phone,
          desktop && styles.desktop,
          desktop && device && styles.full,
          item.id === "feed" && feedLayout(selected.name),
          item.id === "feed" && full && styles.full,
        )}
      >
        {opened && (
          <Frame
            name={item.name + " guest app"}
            pack={path.startsWith("/prototype/") ? "prototype" : "app"}
            route={path}
          />
        )}
      </div>
      {app && (
        <div className={styles.disclaimer}>
          <span>
            {selected.kind} ·{" "}
            {selected.kind === "Web app" && item.id === "operator" ? "Local preview" : "Sample data · Read only"}
          </span>
          <a href="#build">
            Build details <Icon name="arrow" />
          </a>
        </div>
      )}
      {mode === "components" && <ComponentView id={id} example={example} />}
      {mode === "styles" && <Styles />}
    </section>
  )
}
const Answer = memo(function Answer({ question }: { question: string }) {
  const { canned, matches, codeAt, read } = useLibrary()
  const found = matches(question)
  const first = found[0]
  const scope = first
    ? codeAt(first.d, first.h.line)
        .split("\n")
        .slice(1)
        .join("\n")
        .split(/\n### |\x60{3}/)[0]
        .trim()
    : ""
  return (
    <div>
      <p className={styles.bubble}>{question}</p>
      <div className={styles.response}>
        <Icon name="brand" className="size-7" />
        <div>
          {first ? (
            <>
              <h3>{clean(first.h.title)}</h3>
              {scope && <Text body={scope} path={first.d.path} go={read} />}
              <Links
                list={found.map(({ h, d }, n) => (
                  <a href={pathOf(d.path, h.line)} key={d.path + h.line}>
                    {n ? clean(h.title) : "Read story · " + title(d)}
                  </a>
                ))}
              />
            </>
          ) : (
            <p>
              No matching story. <a href="#plan">Search the full plan</a> or try “{canned[0]}”
            </p>
          )}
        </div>
      </div>
    </div>
  )
})
function Chat({ preview }: { preview: string }) {
  const { item, intro, canned } = useLibrary()
  const [prompt, setPrompt] = useState("")
  const [questions, setQuestions] = useState<{ id: string; question: string }[]>([])
  const send = (q: string) => {
    if (!q.trim()) return
    setQuestions([...questions, { id: crypto.randomUUID(), question: q.trim() }])
    setPrompt("")
  }
  return (
    <div className={styles.thread}>
      <section
        className={styles.messages}
        ref={(el) => {
          if (el && el.dataset.count !== String(questions.length)) {
            el.dataset.count = String(questions.length)
            el.scrollTop = el.scrollHeight
          }
        }}
      >
        <div className={styles.response}>
          <Icon name="brand" className="size-7" />
          <div>
            <h2>{item.name}</h2>
            <p>{intro}</p>
            <div className={styles.tools}>
              <a className={styles.solid} href={preview}>
                Explore app <Icon name="arrow" />
              </a>
              <a href="#plan">Read plan</a>
            </div>
            {!questions.length && (
              <div className={styles.questions}>
                {canned.map((q) => (
                  <button key={q} onClick={() => send(q)}>
                    {q}
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>
        {questions.map(({ question, id }) => (
          <Answer key={id} question={question} />
        ))}
      </section>
      <form
        onSubmit={(e) => {
          e.preventDefault()
          send(prompt)
        }}
      >
        <label className={styles.entry}>
          <Input
            className="border-0 bg-transparent text-base focus-visible:ring-0"
            value={prompt}
            maxLength={240}
            aria-label="Search project stories"
            onChange={(e) => setPrompt(e.target.value)}
            placeholder="Ask about this project…"
          />
          <button disabled={!prompt.trim()} aria-label="Search stories">
            <Icon name="arrow" className="-rotate-90" />
          </button>
        </label>
        <small>Searches the imported stories · Read only</small>
      </form>
    </div>
  )
}
function CheckedStories({ action }: { action: string }) {
  const { applicationCheck, checkedStories, checkedActions } = useLibrary()
  if (!applicationCheck) return null
  const selected = checkedStories.find(group => group.key === action)
  return (
    <section className={styles.paper}>
      <article className={cn(styles.reader, styles.status)}>
        <header className={styles.source}>
          <a href={selected ? "#build/checks" : "#build"}>
            <Icon name="arrow" className="rotate-180" />
            {selected ? "All backend checks" : "Build"}
          </a>
          {external(applicationCheck.timedOut ? "View receipt" : "View run", applicationCheck.run)}
        </header>
        <h1>{selected?.name ?? "Backend checks"}</h1>
        <p>
          {selected?.checks.length ?? applicationCheck.expectations} checks passed in an isolated build with simulated providers.
        </p>
        {(selected ? [selected] : checkedStories).map(({ key, name, checks, related }) => (
          <section key={key} className="my-8">
            {!selected && <h2>{name}</h2>}
            <div className="text-sm [&_li]:border-b [&_li]:border-border [&_li]:py-2 [&_li>span:first-child]:text-foreground sm:[&_li>code]:ml-auto max-sm:[&_li>code]:w-fit max-sm:[&_li]:grid max-sm:[&_li]:grid-cols-[1fr_auto] max-sm:[&_li>code]:col-span-full">
              <BackendOutcomes checks={checks} detail actions={checkedActions} />
            </div>
            {related && (
              <div className={styles.tools}>
                <a href={"#plan/stories/" + encodeURIComponent(related.d.path) + "/" + related.h.line}>
                  Read story <span className="sr-only">{name}</span><Icon name="arrow" />
                </a>
              </div>
            )}
          </section>
        ))}
      </article>
    </section>
  )
}
function Build({ preview }: { preview: string }) {
  const { item, audit, applicationCheck, record, scenes, url } = useLibrary()
  const { pack, hosting, errors, warnings } = audit
  const { deployment } = audit.verification
  const failedJob = deployment && item.ci.some(run => run.html_url === deployment.workflow && run.conclusion === "failure") &&
    deployment.job.startsWith(deployment.workflow + "/job/")
  const counts = item.audit
  const missing = item.docs.length - counts.stored
  const previews = item.components.filter((c) => c.stories.length).length
  const short = item.sha.slice(0, 8)
  return (
    <section className={styles.paper}>
      <article className={cn(styles.reader, styles.status)}>
        <header className={styles.source}>
          <span>Build · {item.name}</span>
          {external(short, url + "/tree/" + item.sha)}
        </header>
        <h1>{pack.pack !== "accepted" ? "Packaging blocked"
          : applicationCheck ? "Web and backend checks passed" : "Web package verified locally"}</h1>
        {applicationCheck ? (
          <p>
            An adapted import passed <a href="#build/checks">{applicationCheck.expectations} API checks</a>.{" "}
            {applicationCheck.scenario === "cash"
              ? "A private preview listed projects and contributors. Wallet settings still required sign-in."
              : "In a private preview, a test user signed in, posted, received the live update and read the saved post back."}{" "}
            {external(applicationCheck.timedOut ? "View receipt" : "View run", applicationCheck.run)}
          </p>
        ) : (
          <p>
            Slop.tech packaged the web build and served it in a local Worker. Each of the {pretty(pack.files)} files
            matched the original bytes and commit ID.
          </p>
        )}
        <div className={styles.tools}>
          <a href={preview} className={styles.solid}>
            View preview <Icon name="arrow" />
          </a>
          <a href="#plan">Open plan</a>
        </div>
        <h2>Imported from GitHub</h2>
        <div className={styles.facts}>
          <a href="#plan/stories">
            Product stories <b>{pretty(counts.stories)}</b>
          </a>
          <a href="#plan/models">
            Specification documents <b>{pretty(item.docs.length)}</b>
          </a>
          <a href="#plan/models">
            Quint blocks <b>{pretty(counts.quint)}</b>
          </a>
          <a href="#plan/models">
            Types and definitions{" "}
            <b>
              {pretty(counts.types)} · {pretty(counts.definitions)}
            </b>
          </a>
          <a href="#design/components">
            Catalog entries with previews{" "}
            <b>
              {pretty(previews)} of {pretty(item.components.length)}
            </b>
          </a>
          <a href="#design/components">
            Component examples <b>{pretty(counts.variants)}</b>
          </a>
        </div>
        <p>
          The specification files match their Git hashes. These counts measure what was imported. Tests are reported
          separately.
        </p>
        {missing > 0 && (
          <p className={styles.caution}>
            <a href="#plan/unlocked">{missing} documents</a> are missing from the committed spec lock. They are included
            for review.
          </p>
        )}
        <h2>{applicationCheck ? "Guest preview" : "Local verification"}</h2>
        {applicationCheck && <p>The public preview serves the web build only. Its data is separate from the private test.</p>}
        <div className={styles.facts}>
          <div>
            Web build{" "}
            <b>
              {pretty(pack.files)} files · {(pack.bytes / 1048576).toFixed(2)} MiB
            </b>
          </div>
          <div>
            Slop.tech packaging <b>{pack.pack === "accepted" ? "Passed" : pack.pack}</b>
          </div>
          <div>
            File delivery{" "}
            <b>
              {pretty(hosting.files)} of {pretty(pack.files)} matched
            </b>
          </div>
        </div>
        <h2>Application checks</h2>
        <p>{audit.verification.summary}</p>
        <div className={styles.facts}>
          {audit.verification.checks.map((check) => (
            <div key={check.name}>
              {check.name}
              <b>{check.result}</b>
            </div>
          ))}
        </div>
        {item.id === "cash" && (
          <>
            <h2>Sample data gaps</h2>
            <p>
              This preview uses the app’s development build with recorded sample data. Rankings and test projects cover
              different repositories. These views have partial data. Two fee records were missing during capture.
            </p>
            <div className={styles.tools}>
              {scenes.map(
                (s, i) =>
                  s.kind === "Partial data" && (
                    <a key={s.path} href={sceneOf({ index: i })}>
                      {s.name}
                    </a>
                  ),
              )}
            </div>
          </>
        )}
        <h2>Component checks</h2>
        <p>
          {pretty(audit.rendered)} of {pretty(counts.variants)} examples rendered in Chromium.
          {audit.blank.length > 0 && " " + pretty(audit.blank.length) + " have an intentionally empty or closed state."}
        </p>
        {errors.length > 0 && (
          <>
            <p>Browser checks failed for {pretty(errors.length)} of the imported examples.</p>
            <div className={styles.tools}>
              {item.components.flatMap((c) =>
                c.stories
                  .filter((t) => errors.includes(t.id))
                  .map((t) => (
                    <a key={t.id} href={choosePart(c, t.id)}>
                      {c.name} · {t.name}
                    </a>
                  )),
              )}
            </div>
          </>
        )}
        {warnings.length > 0 && (
          <p>
            The accessibility scan flagged skipped heading levels in{" "}
            <a href={"#design/components/ui-markets-trading-terminal/" + warnings[0]}>
              {warnings.length} trading terminal examples
            </a>
            .
          </p>
        )}
        <h2>What remains unverified</h2>
        <p>
          {applicationCheck ? (
            <>{applicationCheck.timedOut && <>The separate {external("GitHub run", applicationCheck.timedOut)} timed out.{" "}</>}
              The import used a scripted conversation and simulated providers. Generating this app from a prompt,
              connecting live services and deploying to production remain unverified.</>
          ) : (
            <>
              These results cover the pinned revision and the listed checks. Prompt-to-app generation, a hosted rebuild and
              production deployment remain unverified.{" "}
              {item.id === "operator"
                ? "Native desktop operations require the installed app."
                : "The server and external services run separately from the website."}
            </>
          )}
        </p>
        <h2>Repository checks</h2>
        <div className={styles.facts}>
          {item.ci.map((run) => (
            <a key={run.html_url} href={run.html_url} target="_blank" rel="noreferrer">
              {run.name}
              <b>{run.conclusion ?? "In progress at import"}</b>
            </a>
          ))}
        </div>
        {failedJob && <p>{external("Deployment check", deployment.job)} · {deployment.result}</p>}
        <p>GitHub Actions at the imported revision. These results can change on rerun.</p>
        <a
          className={styles.out}
          download={item.id + "-verification.json"}
          href={"data:application/json;charset=utf-8," + encodeURIComponent(JSON.stringify(record))}
        >
          Save verification record
          <Icon name="down" />
        </a>
      </article>
    </section>
  )
}
function Publish({ preview }: { preview: string }) {
  const { item, url, live, visit } = useLibrary()
  return (
    <section className={styles.paper}>
      <article className={cn(styles.reader, styles.status)}>
        <header className={styles.source}>
          <span>Publish · {item.name}</span>
          {external("Repository", url + "/tree/" + item.sha)}
        </header>
        <h1>Guest preview</h1>
        <p>
          This is a read-only copy of {item.name} at {item.sha.slice(0, 8)}. Only the owners can publish changes.
        </p>
        <div className={styles.tools}>
          <a className={styles.solid} href={preview}>
            View app <Icon name="arrow" />
          </a>
          <a href="#build">Build details</a>
        </div>
        <h2>Public project</h2>
        {external(new URL(live).hostname, visit)}
        <p>
          The public site may run a different revision. This preview cannot access your account or change the live site.
        </p>
        <h2>Preview scope</h2>
        <p>
          {item.id === "feed"
            ? "The Feed replays an isolated sample player’s views. Posting, scheduled activity and external integrations are disabled."
            : item.id === "cash"
              ? "Guest views use sample records. They cannot move funds, publish changes or access a real account."
              : "The app renderer uses sample accounts and repositories. Native operations and live GitHub requests are disabled."}
        </p>
      </article>
    </section>
  )
}
function Explore({ GalleryLink, select }: Navigation) {
  const { item, scenes, applicationCheck } = useLibrary()
  const hash = useSyncExternalStore(refresh, () => location.hash)
  const [raw, mode = "", key = "", detail = ""] = hash.slice(1).split("?")[0].split("/")
  const current = paths.find((s) => s === raw) ?? "design"
  const full = raw === "preview" ? scenes[Number(mode)] : undefined
  const [last, setLast] = useState<ScenePosition>({ index: 0, anchor: "" })
  const [plan, setPlan] = useState("#plan")
  if (current === "plan" && plan !== hash) setPlan(hash)
  if (!full && current === "design" && mode !== "components" && mode !== "styles") {
    const index = scenes[Number(key)] ? Number(key) : 0
    const anchor = mode === "app" && scenes[Number(key)] ? anchorOf(detail) : ""
    if (index !== last.index || anchor !== last.anchor) setLast({ index, anchor })
  }
  const [previous, setPrevious] = useState<string[]>([])
  if (current === "design" && previous.join("/") !== [mode, key, detail].join("/")) setPrevious([mode, key, detail])
  const [a = "", b = "", c = ""] = current === "design" ? [mode, key, detail] : previous
  let path: string
  try {
    path = decodeURIComponent(key)
  } catch {
    path = ""
  }

  if (full)
    return (
      <main className={cn(styles.guest, item.id === "feed" && feedLayout(full.name))}>
        <header className="sr-only"><h1>{item.name} · {full.name}</h1></header>
        <Frame standalone name={item.name} pack={full.path.startsWith("/prototype/") ? "prototype" : "app"} route={sceneRoute(full.path, anchorOf(key))} />
      </main>
    )
  return (
    <main className={styles.guest}>
      <header className={styles.mast}>
        {current === "design" || current === "chat" || current === "plan" ? (
          <h1 className="sr-only">{item.name} · {spine[paths.indexOf(current)]?.[1]}</h1>
        ) : null}
        <div className={styles.identity}>
          <GalleryLink aria-label="All projects">
            <Icon name="brand" className="size-7" />
          </GalleryLink>
          <span>/</span>
          <select
            aria-label="Project"
            value={item.id}
            onChange={(e) => select(e.currentTarget.value)}
          >
            {Object.entries(apps).map(([id, name]) => (
              <option key={id} value={id}>
                {name}
              </option>
            ))}
          </select>
        </div>
        <nav className={styles.nav} aria-label="Workspace">
          {paths.map((p, i) => (
            <a
              key={p}
              aria-current={current === p ? "page" : undefined}
              href={p === "design" ? ["#design", ...previous.filter(Boolean)].join("/") : p === "plan" ? plan : "#" + p}
            >
              {spine[i][1]}
            </a>
          ))}
        </nav>
        <GalleryLink className={styles.back}>
          <Icon name="arrow" className="rotate-180" />
          All projects
        </GalleryLink>
      </header>
      <div className={styles.body} hidden={current !== "design"}>
        {previous.length > 0 && <Design last={last} mode={a} id={b} example={c} />}
      </div>
      <div className={styles.body} hidden={current !== "chat"}>
        <Chat preview={sceneOf(last)} />
      </div>
      {current === "plan" && (
        <Plan mode={mode} part={a === "components" ? b : ""} example={c} keyId={path} line={Number(detail) || 1} last={last} />
      )}
      {current === "build" && (mode === "checks" && applicationCheck ? <CheckedStories key={key} action={key} /> : <Build preview={sceneOf(last)} />)}
      {current === "publish" && <Publish preview={sceneOf(last)} />}
    </main>
  )
}

interface GuestProps {
  readonly project: Project
  readonly runtime: Packs["runtime"]
  readonly navigation?: Navigation
}

export default function Guest({ project, runtime, navigation = site }: GuestProps) {
  const [attempt, setAttempt] = useState(0)
  const workspace = useLive(runtime, `guest/${project}/${attempt}`, () => Stream.fromEffect(loadWorkspace(project)))
  if (workspace.kind === "waiting") return <OpeningExample back={navigation.GalleryLink} />
  const retry = () => setAttempt(attempt + 1)
  if (workspace.kind === "failed") return <Missing GalleryLink={navigation.GalleryLink} retry={retry} />
  return (
    <PacksContext value={{ GalleryLink: navigation.GalleryLink, runtime, preview: workspace.value.preview, retry }}>
      <Library value={workspace.value.data}>
        <Explore {...navigation} />
      </Library>
    </PacksContext>
  )
}
