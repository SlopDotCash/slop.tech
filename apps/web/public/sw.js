// spec/approvals/index.md, "Story: Answer from anywhere"
function notificationPath(value) {
  if (typeof value !== "string" || !/^\/approve\/ask_[0-9A-HJKMNP-TV-Z]{26}(?:\?cell=[^&#\s]+)?$/.test(value)) return "/"
  return value
}

globalThis.addEventListener("push", (event) => {
  const payload = (() => {
    try {
      return event.data?.json() ?? {}
    } catch {
      return { title: "slop.tech", body: event.data ? event.data.text() : "" }
    }
  })()
  const title = typeof payload.title === "string" && payload.title ? payload.title : "slop.tech"
  const body = typeof payload.body === "string" ? payload.body : ""
  const url = notificationPath(payload.url)
  const tag = typeof payload.tag === "string" ? payload.tag : "slop-notice"
  event.waitUntil(
    globalThis.registration.showNotification(title, {
      body,
      tag,
      data: { url },
    }),
  )
})

globalThis.addEventListener("notificationclick", (event) => {
  event.notification.close()
  const target = new globalThis.URL(notificationPath(event.notification.data?.url), globalThis.location.origin).href
  event.waitUntil(
    globalThis.clients.matchAll({ type: "window", includeUncontrolled: true }).then(async (windows) => {
      const open = windows.find((client) => client.url === target)
      const focused = typeof open?.navigate === "function" && await open.navigate(target).then((next) => next?.focus()).catch(() => null)
      return focused || globalThis.clients.openWindow(target)
    }),
  )
})
