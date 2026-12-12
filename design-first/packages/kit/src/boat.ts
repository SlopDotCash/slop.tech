import { Schema } from "effect"

export interface BoatAt {
  readonly url: string
  readonly apiKey: string
  readonly namespace?: string
}

export interface BoatOneOff {
  readonly name: string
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

export interface BoatRan {
  readonly exitCode: number | undefined
  readonly timedOut: boolean
  readonly output: string
  readonly stdout: string
  readonly truncated: boolean
}

export class BoatRefused extends Error {
  static fromReply(message: string, status: number, data: Record<string, unknown>) {
    const refused = data.ok === false && data.type === "sandbox.error" && data.status === status &&
      (status === 503 ? data.code === "service_unavailable" : [400, 401, 402, 403, 404, 422, 429].includes(status))
    return new BoatRefused(message, status >= 500 || status === 408 || status === 429 || status === 409,
      refused && typeof data.requestId === "string" ? data.requestId : undefined)
  }
  readonly retryable: boolean
  readonly refusalId?: string
  constructor(message: string, retryable: boolean, refusalId?: string) {
    super(message)
    this.retryable = retryable
    this.refusalId = refusalId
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
  const parsed: unknown = text.trim() === "" ? {} : JSON.parse(text)
  const data = typeof parsed === "object" && parsed !== null ? (parsed as Record<string, unknown>) : {}
  if (!response.ok && (response.status !== 404 || method === "POST" && path === "/sandboxes")) {
    throw BoatRefused.fromReply(`Boat refused ${what} (${response.status})`, response.status, data)
  }
  return data
}

function sandboxOf(data: Record<string, unknown>): Record<string, unknown> {
  return typeof data.sandbox === "object" && data.sandbox !== null ? (data.sandbox as Record<string, unknown>) : data
}

/** @throws {BoatRefused} */
export async function makeOneOff(boat: BoatAt, oneOff: BoatOneOff): Promise<string> {
  const made = sandboxOf(await asked(boat, "POST", "/sandboxes", "a machine", {
    name: oneOff.name,
    type: "default",
    ttlSeconds: oneOff.ttlSeconds,
    labels: oneOff.labels,
    ...(oneOff.reaches === undefined ? {} : { network: { mode: "allowlist", allow: [...oneOff.reaches] } }),
  }, { "idempotency-key": oneOff.labels.billingOperation ?? oneOff.name }))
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

const BoatUsage = Schema.Struct({
  sandboxId: Schema.NonEmptyString,
  seconds: Schema.Number.check(Schema.isGreaterThanOrEqualTo(0)),
  dollars: Schema.Number.check(Schema.isGreaterThanOrEqualTo(0)),
  running: Schema.Boolean,
})

export function boatUsage(sandboxId: string, data: unknown) {
  if (!Schema.is(BoatUsage)(data) || data.sandboxId !== sandboxId) return undefined
  const nearest = Math.round(data.dollars * 1_000_000)
  const buyerMicro = nearest / 1_000_000 < data.dollars ? nearest + 1 : nearest
  return Number.isSafeInteger(buyerMicro) ? { sandboxId, seconds: data.seconds, buyerMicro, running: data.running } : undefined
}

/** @throws {BoatRefused} */
export async function boatCostMicro(boat: BoatAt, sandbox: string): Promise<number | undefined> {
  await asked(boat, "POST", `/sandboxes/${encodeURIComponent(sandbox)}/stop`, "stopping the meter")
  const usage = boatUsage(sandbox, await asked(boat, "GET", `/sandboxes/${encodeURIComponent(sandbox)}/usage`, "the usage receipt"))
  return usage?.running === false ? usage.buyerMicro : undefined
}
