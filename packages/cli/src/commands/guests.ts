import { createHash } from "node:crypto"
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs"
import { dirname, extname, join, resolve } from "node:path"
import { isDeepStrictEqual } from "node:util"
import { gzipSync, gunzipSync } from "node:zlib"
import { defineCommand } from "../runner.ts"

const sources = {
  feed: { app: "web", prototype: "prototype", components: "stories" },
  cash: { app: "dist/guest", prototype: "dist/prototype", components: "dist/components", states: "dist/states" },
  operator: { app: "dist", prototype: "dist/prototype", components: "dist/storybook" },
}

type Project = keyof typeof sources
type Reads = {
  roles: Record<string, string>
  responses: Record<string, Record<string, { status: number; body: string }>>
}
const read = (path: string) => readFileSync(path, "utf8")
const digest = (bytes: Uint8Array | string) => createHash("sha256").update(bytes).digest("hex")

function record(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== "object" || Array.isArray(value)) throw Error("Expected an object")
  return Object.fromEntries(Object.entries(value))
}

function webDigest(root: string) {
  const manifest = createHash("sha256")
  const worker = existsSync(join(root, "_worker.js"))
  const privateFiles = new Set(["_worker.js", "notify.js", "_headers", "_redirects", "_routes.json"])
  const paths: string[] = []
  let bytes = 0
  function collect(prefix: string) {
    for (const entry of readdirSync(join(root, prefix), { withFileTypes: true })) {
      if (worker && !prefix && privateFiles.has(entry.name)) continue
      const path = prefix + entry.name
      if (entry.isDirectory()) collect(path + "/")
      else {
        if (!entry.isFile()) throw Error("Unexpected public asset " + path)
        paths.push(path)
      }
    }
  }
  collect("")
  for (const path of paths.sort()) {
    const content = readFileSync(join(root, path))
    manifest.update(path + "\0" + digest(content) + "\n")
    bytes += content.length
  }
  return { files: paths.length, bytes, digest: manifest.digest("hex") }
}

function verifyArchive(data: Record<string, unknown>, project: Project) {
  const item = record(data.item)
  const audit = record(data.audit)
  const blobs = record(item.blobs)
  const contents = record(item.contents)
  if (
    item.id !== project ||
    audit.sha !== item.sha ||
    typeof item.sha !== "string" ||
    !Array.isArray(item.components) ||
    Object.keys(contents).length !== Object.keys(blobs).length
  )
    throw Error("Invalid import for " + project)
  for (const [path, text] of Object.entries(contents)) {
    if (
      typeof text !== "string" ||
      createHash("sha1")
        .update("blob " + Buffer.byteLength(text) + "\0")
        .update(text)
        .digest("hex") !== blobs[path]
    ) {
      throw Error("Source file differs from its Git blob: " + path)
    }
  }
  const variants = new Set<string>()
  for (const component of item.components) {
    const stories = record(component).stories
    if (!Array.isArray(stories)) throw Error("Invalid component catalog")
    for (const example of stories) {
      const id = record(example).id
      if (typeof id !== "string" || variants.has(id)) throw Error("Unexpected or duplicate component state")
      variants.add(id)
    }
  }
  if (audit.variants !== variants.size) throw Error("Incomplete catalog for " + project)
  return { revision: item.sha, files: Object.keys(contents).length, examples: variants.size, variants }
}

function verifyCatalog(data: Record<string, unknown>, variants: Set<string>) {
  const responses = record(record(data.reads).responses)
  const index = record(record(responses.public)["/index.json"]).body
  if (typeof index !== "string") throw Error("Missing component index")
  const entries = record(record(JSON.parse(index)).entries)
  for (const entry of Object.keys(entries)) if (!variants.delete(entry)) throw Error("Unknown component state " + entry)
}

function delivery(project: Project, pack: Record<string, unknown>) {
  const evidence = record(JSON.parse(read(resolve(import.meta.dirname, "../../fixtures/guest/hosting.json"))))
  const extra = record(JSON.parse(read(resolve(import.meta.dirname, "../../fixtures/guest/checks.json"))))
  const verification = record(extra[project])
  if (verification.sha !== pack.sha) throw Error("Backend checks reference a different revision")
  const hosting = record(record(evidence.results)[project])
  if (
    hosting.sha !== pack.sha ||
    hosting.revisionHeader !== pack.sha ||
    pack.pack !== hosting.pack ||
    pack.digest !== hosting.digest ||
    pack.files !== hosting.files ||
    pack.bytes !== hosting.bytes ||
    pack.revision !== (hosting.revision ?? evidence.base) ||
    hosting.input !== "accepted manifest"
  ) {
    throw Error("Delivery check does not match the build for " + project)
  }
  return {
    verification,
    pack,
    hosting,
    scope: evidence.scope,
    verifiedAt: hosting.verifiedAt ?? evidence.verifiedAt,
    limitations: evidence.limitations,
    source: evidence.source,
  }
}

function workspace(root: string, project: Project, pack: Record<string, unknown>) {
  const archive = read(join(root, "archive", project + ".json"))
  const item = record(JSON.parse(archive))
  const html = read(resolve(root, "../..", project + ".html"))
  const receipt = html.split('type="application/json" id="receipt">')[1]?.split("</script>")[0]
  if (!receipt) throw Error("Missing verification record for " + project)
  const audit = record(JSON.parse(receipt))
  if (item.id !== project || audit.sha !== item.sha || digest(archive) !== audit.archiveSha256) {
    throw Error("Verification record does not match the source archive for " + project)
  }
  return {
    item,
    audit: {
      ...audit,
      previous: { pack: audit.pack, hosting: audit.hosting },
      ...delivery(project, pack),
    },
  }
}

function samples(root: string, project: Project): Reads {
  const raw =
    project === "cash"
      ? record(JSON.parse(read(join(root, "cash/dist/responses.json"))))
      : {
          roles: {},
          responses: {
            public:
              project === "feed"
                ? record(JSON.parse(read(resolve(import.meta.dirname, "../../fixtures/guest/feed.json"))))
                : {},
          },
        }
  const data: Reads = { roles: {}, responses: {} }
  for (const [route, role] of Object.entries(record(raw.roles))) {
    if (typeof role !== "string") throw Error("Missing sample role")
    data.roles[route] = role
  }
  for (const [role, entries] of Object.entries(record(raw.responses))) {
    const reads: Reads["responses"][string] = {}
    for (const [path, response] of Object.entries(record(entries))) {
      const { body, status } = record(response)
      if (!path.startsWith("/") || typeof body !== "string" || typeof status !== "number") {
        throw Error("Invalid sample response for " + path)
      }
      reads[path] = { body, status }
    }
    data.responses[role] = reads
  }
  return data
}

const media: Record<string, string> = {
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".webp": "image/webp",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".gif": "image/gif",
  ".woff2": "font/woff2",
  ".woff": "font/woff",
}
const publicPath = (from: string, path: string) => resolve("/", dirname(from), path).slice(1)
const moduleRef = /(["'`])(\.{1,2}\/[^"'`\s]+\.js)\1/g
const virtualLocation =
  /(?<![\w$.])(?:(?:window|globalThis|document)\.location\b|location(?=\.(?:hostname|pathname|protocol|host|origin|hash|search|href|reload|replace|assign)\b))/g

function client(root: string, project: Project, kind: string, directory: string) {
  const base = join(root, project, directory)
  const reads: Reads = kind === "app" ? samples(root, project) : { roles: {}, responses: { public: {} } }
  const files = readdirSync(base, { recursive: true, encoding: "utf8" })
    .filter((path) => !/^(?:prototype|storybook|sb-manager|sb-addons)\//.test(path))
    .sort()
  const pages: Record<string, string> = {}
  const scripts: Record<string, string> = {}
  const styles: Record<string, string> = {}
  const assets: Record<string, string> = {}
  const sampled = JSON.stringify(reads.responses.public)
  for (const path of files) {
    const file = join(base, path)
    const ext = extname(path)
    if (ext === ".js") {
      scripts[path] = read(file)
        .replace(moduleRef, (ref: string, quote: string, relative: string) => {
          const target = publicPath(path, relative)
          return files.includes(target) ? quote + "guest/" + target + quote : ref
        })
        .replace(/__vite__mapDeps\(\[[\d,]*\]\)/g, "[]")
        .replaceAll("import.meta.url", JSON.stringify("https://guest.invalid/" + path))
        .replace(/(?<![\w$.])\w+\??\.location(?=\??\.(?:search|pathname)\b)/g, (match) =>
          path.startsWith("assets/iframe-") ? "globalThis.guestLocation" : match,
        )
        .replace(virtualLocation, "globalThis.guestLocation")
        .replaceAll(root, "")
        .replace(/\/Users\/[^/]+\/(?:[^/"'\s]+\/)*?(?=(?:packages|apps)\/)/g, "/")
    } else if (ext === ".html" && (kind === "prototype" || path === (kind === "app" ? "index.html" : "iframe.html"))) {
      pages[path] = read(file)
    } else if (ext === ".css") {
      styles[path] = read(file)
    } else if (ext === ".json" && !/^(?:_routes|project|catalog|oembed)\.json$/.test(path)) {
      reads.responses.public["/" + path] = { body: read(file), status: 200 }
    } else if (media[ext]) {
      if (/^(?:og-|sloperator-card|icon-|icons\/)/.test(path)) continue
      if (project === "feed" && /^(?:images|assets\/user-)/.test(path) && !sampled?.includes(path)) continue
      assets[path] = "data:" + media[ext] + ";base64," + readFileSync(file).toString("base64")
    }
  }
  for (const [path, code] of Object.entries(scripts)) {
    scripts[path] = code.replace(
      /new URL\(`(\/assets\/[a-zA-Z0-9._-]+)`,``\+"https:\/\/guest\.invalid\/[^"]+"\)\.href/g,
      (ref, src: string) => (assets[src.slice(1)] ? JSON.stringify(assets[src.slice(1)]) : ref),
    )
  }
  if (project === "cash") {
    assets["slop-mark.png"] =
      "data:image/png;base64," + readFileSync(join(root, "cash/dist/app/slop-mark-200.png")).toString("base64")
  }
  for (const [path, html] of Object.entries(pages)) {
    pages[path] = html
      .replace(/url\(\.\/(sb-common-assets\/[\w.-]+)\)/g, (ref, src: string) =>
        assets[src] ? "url(" + assets[src] + ")" : ref,
      )
      .replace(/<link\b[^>]*>/gi, (tag) => {
        const href = /href="([^"]+)"/.exec(tag)?.[1]
        if (!href || !tag.includes('rel="stylesheet"')) return ""
        const key = publicPath(path, href)
        const css = styles[key]
        if (!css) throw Error("Missing stylesheet " + key)
        return (
          "<style>" +
          css.replace(/url\(["']?([^"')]+)["']?\)/g, (ref, url: string) => {
            const asset = assets[publicPath(key, url)]
            return asset ? "url(" + asset + ")" : ref
          }) +
          "</style>"
        )
      })
      .replace(/<script([^>]*)src="([^"]+)"[^>]*><\/script>/gi, (_, attrs: string, src: string) => {
        const key = publicPath(path, src)
        if (!scripts[key]) throw Error("Missing script " + key)
        return attrs.includes('type="module"')
          ? '<script type="module">import "guest/' + key + '"</script>'
          : '<script src="guest/' + key + '"></script>'
      })
  }
  if (!Object.keys(pages).length || !Object.keys(scripts).length) throw Error("Missing client for " + project)
  return { pages, scripts, assets, reads }
}

export const guestsCommand = defineCommand({
  name: "guests",
  summary: "Verify portable guest previews or refresh them from the reviewed showcase",
  usage: "pnpm cli guests [--from <showcase>] [--dist <directory>] [--json]",
  flags: {
    dist: { kind: "string", description: "Compare a new public web build against the verified delivery records" },
    from: { kind: "string", description: "Rebuild from the original showcase directory and its verified exports" },
  },
  run({ flags }, { rootDir, cwd }) {
    const out = join(rootDir, "apps/web/public/guest")
    const from = flags.from && resolve(cwd, flags.from)
    const manifest = join(out, "manifest.json")
    const dist = flags.dist ? webDigest(resolve(cwd, flags.dist)) : undefined
    let matched: Project | undefined
    const previous = from ? {} : record(JSON.parse(read(manifest)))
    const builds = record(JSON.parse(read(resolve(import.meta.dirname, "../../fixtures/guest/pack.json"))))
    const pending = new Map<string, Uint8Array>()
    const checks: Record<string, string> = {}
    const projects: Record<string, { revision: string; files: number; examples: number }> = {}
    let bytes = 0
    for (const project of Object.keys(sources) as Project[]) {
      const build = record(builds[project])
      const clients = record(build.clients)
      let archive: ReturnType<typeof verifyArchive> | undefined
      for (const [kind, directory] of Object.entries({ workspace: "", ...sources[project] })) {
        const key = project + "/" + kind + ".pack"
        const dest = join(out, key)
        const pack = from
          ? gzipSync(JSON.stringify(directory
            ? { ...client(from, project, kind, directory), revision: archive?.revision }
            : workspace(from, project, build)), { level: 9 })
          : readFileSync(dest)
        if (pack.length > 25 * 1024 * 1024) throw Error("Static file too large " + key)
        const content = gunzipSync(pack)
        const data = record(JSON.parse(content.toString()))
        if (kind === "workspace") {
          archive = verifyArchive(data, project)
          const audit = record(data.audit)
          const publicFiles = record(audit.pack)
          if (build.sha !== archive.revision || Object.entries(delivery(project, build)).some(([key, value]) => !isDeepStrictEqual(audit[key], value))) {
            throw Error("Public build revision mismatch for " + project)
          }
          if (dist && publicFiles.digest === dist.digest && publicFiles.files === dist.files && publicFiles.bytes === dist.bytes) matched = project
          projects[project] = { revision: archive.revision, files: archive.files, examples: archive.examples }
        } else {
          if (!archive || data.revision !== archive.revision || digest(content) !== clients[kind]) throw Error("Unexpected preview revision " + key)
          if (kind === "components" || kind === "states") verifyCatalog(data, archive.variants)
        }
        if (from) pending.set(dest, pack)
        checks[key] = digest(pack)
        if (!from && previous[key] !== checks[key]) throw Error("Content mismatch " + key)
        bytes += pack.length
      }
      if (archive?.variants.size) throw Error("Missing component states for " + project)
    }
    if (dist && !matched) throw Error("No verified build matches this directory. SHA-256 " + dist.digest)
    for (const [dest, pack] of pending) {
      mkdirSync(dirname(dest), { recursive: true })
      writeFileSync(dest, pack)
    }
    if (from) writeFileSync(manifest, JSON.stringify(checks, null, 2) + "\n")
    return {
      ok: true,
      data: { bytes, projects, checks, ...(matched ? { webBuild: { project: matched, ...dist } } : {}) },
      lines: [Object.keys(checks).length + " guest packs verified", ...(matched ? ["Web build matches " + matched] : [])],
    }
  },
})
