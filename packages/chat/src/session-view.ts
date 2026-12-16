// spec/chat/index.md, "Story: Talk to one chat per project"

export const sessionView = `function version(response: Response) {
  if (response.status === 401) return '"app-view-out"'
  const tag = response.headers.get("etag")
  if (!tag || !/^"app-view-[0-9a-f]{64}"$/.test(tag)) throw Error("Missing session version")
  return tag
}

function channel() {
  try { return new BroadcastChannel("member-changed") } catch { return null }
}

const changes = channel()
function useSessionCheck(path: string, tag: string, busy: boolean, reset: (notice: string) => void) {
  useEffect(() => {
    if (!tag || busy) return
    const controller = new AbortController()
    const signal = controller.signal
    let checking = false
    async function confirm() {
      if (checking || document.visibilityState !== "visible") return
      checking = true
      try {
        const response = await fetch(path, { signal })
        if (!signal.aborted && version(response) !== tag) reset("This browser switched sessions.")
      } catch {
        if (!signal.aborted) reset("Couldn’t confirm your session.")
      } finally {
        checking = false
      }
    }
    window.addEventListener("focus", confirm, { signal })
    document.addEventListener("visibilitychange", confirm, { signal })
    return () => controller.abort()
  }, [path, tag, busy, reset])
}

export default function App() {
  const [view, setView] = useState({ number: 0, notice: "" })
  const reset = (notice: string) => setView(old => ({ number: old.number + 1, notice }))
  useEffect(() => {
    const switched = () => reset("This browser switched sessions.")
    const restored = (event: PageTransitionEvent) => { if (event.persisted) reset("") }
    changes?.addEventListener("message", switched)
    window.addEventListener("pageshow", restored)
    return () => {
      changes?.removeEventListener("message", switched)
      window.removeEventListener("pageshow", restored)
    }
  }, [])
  return <Workspace key={view.number} notice={view.notice} reset={reset} />
}

type WorkspaceProps = { notice: string, reset: (notice: string) => void }
function Workspace({ notice, reset }: WorkspaceProps) {
  const [tag, setTag] = useState("")
  const switched = () => reset("Your session changed. Nothing was submitted.")
`
