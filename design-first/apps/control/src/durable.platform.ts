import type { DurableObjectState, WebSocket } from "@cloudflare/workers-types"
import type { Acting, InstanceKey, SqlDriver, SqlValue } from "@vc/kit"
import * as HttpServerRequest from "effect/http/HttpServerRequest"
import type * as HttpServerResponse from "effect/http/HttpServerResponse"

export interface Watching { readonly area: string; readonly key: InstanceKey; readonly viewer: Acting }

/** @throws {never} */
export function sqlDriver(state: DurableObjectState, wall: (at: number) => number): SqlDriver {
  const sql = state.storage.sql
  return {
    rows: <R>(query: string, ...binds: ReadonlyArray<SqlValue>) => sql.exec(query, ...binds).toArray() as unknown as ReadonlyArray<R>,
    run: (query, ...binds) => {
      sql.exec(query, ...binds)
    },
    transaction: (body) => state.storage.transactionSync(body),
    setAlarm: (at) => {
      void (at === undefined ? state.storage.deleteAlarm() : state.storage.setAlarm(wall(at)))
    },
  }
}

/** @throws {never} */
export function watching(state: DurableObjectState): ReadonlyArray<{ readonly socket: WebSocket; readonly watch: Watching }> {
  return state.getWebSockets().flatMap((socket) => {
    const watch = socket.deserializeAttachment() as Watching | null
    return watch === null ? [] : [{ socket, watch }]
  })
}

/** @throws {never} */
export function remember(socket: WebSocket, watch: Watching): void {
  socket.serializeAttachment(watch)
}

/** @throws {never} */
export function say(socket: WebSocket, text: string): void {
  socket.send(text)
}

/** @throws {never} */
export function hangUp(socket: WebSocket, code: number, reason: string): void {
  try {
    socket.close(code, reason)
  } catch {
    return
  }
}

/** @throws {never} */
export function watchRequest(name: string, watch: string): HttpServerRequest.HttpServerRequest {
  const url = new URL("https://cell/watch")
  url.searchParams.set("cell", name)
  return HttpServerRequest.fromWeb(new Request(url, { headers: { upgrade: "websocket", "x-watch": watch } }))
}

/** @throws {never} */
export function socketOf(response: HttpServerResponse.HttpServerResponse): WebSocket | undefined {
  const raw = response.body._tag === "Raw" ? (response.body.body as { readonly webSocket?: WebSocket | null }) : undefined
  return raw?.webSocket ?? undefined
}

/** @throws {never} */
export function messages(socket: WebSocket, refusedWith: number): ReadableStream<string> {
  return new ReadableStream<string>({
    start(controller) {
      socket.accept()
      socket.addEventListener("message", (event) => controller.enqueue(String(event.data)))
      socket.addEventListener("close", (event) => (event.code === refusedWith ? controller.error(event.reason) : controller.close()))
    },
    cancel() {
      socket.close()
    },
  })
}
