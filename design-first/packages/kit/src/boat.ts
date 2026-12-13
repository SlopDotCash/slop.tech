export interface BoatAt {
  readonly url: string
  readonly apiKey: string
  readonly namespace?: string
}

export const PACKAGE_SOURCES: ReadonlyArray<string> = [
  "registry.npmjs.org",
  "registry.yarnpkg.com",
  "pypi.org",
  "files.pythonhosted.org",
  "crates.io",
  "static.crates.io",
]

export const HELPER_BIN = "$HOME/.local/bin"

export interface BoatOneOff {
  readonly name: string
  readonly from?: string
  readonly labels: Readonly<Record<string, string>>
  readonly reaches?: ReadonlyArray<string>
  readonly ttlSeconds: number
}

export interface BoatCommand {
  readonly command: string
  readonly env: Readonly<Record<string, string>>
  readonly reaches: ReadonlyArray<string>
  readonly timeoutSeconds: number
}

export interface BoatFile {
  readonly path: string
  readonly base64: string
}

export interface BoatRan {
  readonly exitCode: number | undefined
  readonly timedOut: boolean
  readonly output: string
  readonly stdout: string
  readonly truncated: boolean
}

export class BoatRefused extends Error {
  readonly retryable: boolean
  constructor(message: string, retryable: boolean) {
    super(message)
    this.retryable = retryable
  }
}

/** @throws {never} */
export function boatOf(secrets: Readonly<Record<string, string>>, url: string): BoatAt | undefined {
  const apiKey = secrets.BOAT_API_KEY ?? ""
  const namespace = secrets.TWIN_NAMESPACE ?? ""
  return url === "" || apiKey === "" ? undefined : { url: url.replace(/\/+$/, ""), apiKey, ...(namespace === "" ? {} : { namespace }) }
}

async function asked(boat: BoatAt, method: string, path: string, what: string, body?: unknown, headers: Readonly<Record<string, string>> = {}): Promise<Record<string, unknown>> {
  const response = await fetch(`${boat.url}${path}`, {
    method,
    headers: { authorization: `Bearer ${boat.apiKey}`, "content-type": "application/json", ...(boat.namespace === undefined ? {} : { "x-vibestack-namespace": boat.namespace }), ...headers },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  })
  const text = await response.text()
  if (!response.ok && response.status !== 404) throw new BoatRefused(`Boat refused ${what} (${response.status})`, response.status >= 500 || response.status === 408 || response.status === 429)
  const parsed: unknown = text.trim() === "" ? {} : JSON.parse(text)
  return typeof parsed === "object" && parsed !== null ? (parsed as Record<string, unknown>) : {}
}

function sandboxOf(data: Record<string, unknown>): Record<string, unknown> {
  return typeof data.sandbox === "object" && data.sandbox !== null ? (data.sandbox as Record<string, unknown>) : data
}

/** @throws {BoatRefused} */
export async function makeOneOff(boat: BoatAt, oneOff: BoatOneOff): Promise<string> {
  const made = sandboxOf(await asked(boat, "POST", "/sandboxes", "a machine", {
    name: oneOff.name,
    type: "default",
    ...(oneOff.from === undefined ? {} : { from: oneOff.from }),
    ttlSeconds: oneOff.ttlSeconds,
    labels: oneOff.labels,
    ...(oneOff.reaches === undefined ? {} : { network: { mode: "allowlist", allow: [...oneOff.reaches] } }),
  }))
  if (typeof made.message === "string" && made.ok === false) throw new BoatRefused(`Boat made no machine: ${made.message}`, false)
  if (typeof made.id !== "string" || made.id === "") throw new BoatRefused("Boat made a machine with no id", true)
  return made.id
}

/** @throws {BoatRefused} */
export async function stateOf(boat: BoatAt, sandbox: string): Promise<string> {
  const found = sandboxOf(await asked(boat, "GET", `/sandboxes/${encodeURIComponent(sandbox)}`, "how the machine is"))
  return typeof found.state === "string" ? found.state : typeof found.status === "string" ? found.status : "gone"
}

/** @throws {BoatRefused} */
export async function runIn(boat: BoatAt, sandbox: string, command: BoatCommand): Promise<BoatRan> {
  const ran = await asked(boat, "POST", `/sandboxes/${encodeURIComponent(sandbox)}/commands`, "the command", {
    command: command.command,
    env: command.env,
    timeoutSeconds: command.timeoutSeconds,
    egressTargets: [...command.reaches],
  })
  return {
    exitCode: typeof ran.exitCode === "number" ? ran.exitCode : undefined,
    timedOut: ran.timedOut === true,
    output: [ran.stdout, ran.stderr].filter((part): part is string => typeof part === "string" && part !== "").join("\n").trim(),
    stdout: typeof ran.stdout === "string" ? ran.stdout : "",
    truncated: ran.stdoutTruncated === true,
  }
}

/** @throws {never} */
export async function dropOneOff(boat: BoatAt, sandbox: string): Promise<void> {
  await asked(boat, "DELETE", `/sandboxes/${encodeURIComponent(sandbox)}`, "deleting the machine", undefined, { "x-ascii-confirm-delete": sandbox }).catch(() => undefined)
}

/** @throws {BoatRefused} */
export async function writeInto(boat: BoatAt, sandbox: string, file: BoatFile): Promise<void> {
  const written = await asked(boat, "PUT", `/sandboxes/${encodeURIComponent(sandbox)}/files`, `writing ${file.path}`, { path: file.path, content: file.base64, encoding: "base64" })
  if (written.ok !== true) throw new BoatRefused(`Boat wrote no ${file.path}`, false)
}

/** @throws {BoatRefused} */
export async function imageOf(boat: BoatAt, name: string): Promise<string> {
  const found = await asked(boat, "GET", `/saved-snapshots/${encodeURIComponent(name)}`, `the image ${name}`)
  const snapshot = typeof found.snapshot === "object" && found.snapshot !== null ? (found.snapshot as Record<string, unknown>) : undefined
  return typeof snapshot?.status === "string" ? snapshot.status : "missing"
}

/** @throws {BoatRefused} */
export async function saveImage(boat: BoatAt, sandbox: string, name: string): Promise<void> {
  const saved = await asked(boat, "POST", "/saved-snapshots", `saving the image ${name}`, { sandboxId: sandbox, name })
  if (saved.ok !== true) throw new BoatRefused(`Boat saved no image from ${sandbox}`, false)
}
