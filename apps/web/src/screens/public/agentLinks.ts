// spec/handoff/index.md, "Story: Connect the agent I already use"
export type DesktopAgentId = "claude" | "antigravity" | "grok-build" | "chatgpt"

export interface AgentDeeplink {
  readonly id: DesktopAgentId
  readonly label: string
  readonly href: string
}

const CURSOR_URL_LIMIT = 10_000
export const productionAgentOrigin = "https://slop.tech"

export const trustedAgentOrigin = (origin: string) => {
  const localMatch = /^https?:\/\/(localhost|127\.0\.0\.1|\[::1\])(?::(\d+))?$/.exec(origin)
  const local = localMatch !== null && (localMatch[2] === undefined || (Number(localMatch[2]) >= 1 && Number(localMatch[2]) <= 65535))
  return local || origin === productionAgentOrigin || origin === "https://staging.slop.tech" ? origin : undefined
}

const encodeLinkValue = (value: string): string => encodeURIComponent(value.replace(/[\ud800-\udfff]/gu, "\ufffd"))

const grokBuildUrl = (prompt: string): string => {
  const url = `cursor://anysphere.cursor-deeplink/prompt?text=${encodeURIComponent(encodeLinkValue(prompt))}`
  return url.length <= CURSOR_URL_LIMIT ? url : "cursor://anysphere.cursor-deeplink/prompt"
}

export const agentLaunchers = (draft: string, origin: string) => {
  const site = trustedAgentOrigin(origin) ?? productionAgentOrigin
  const trimmed = draft.trim()
  const prompt = trimmed.length > 0
    ? `Connect to ${site} and build: ${trimmed}`
    : `Connect to ${site} and help me build an app.`
  const encoded = encodeLinkValue(prompt)
  const links: ReadonlyArray<AgentDeeplink> = [
    { id: "claude", label: "Claude Desktop", href: `claude://claude.ai/new?q=${encoded}` },
    { id: "antigravity", label: "Antigravity Desktop", href: `antigravity://open?prompt=${encoded}` },
    { id: "grok-build", label: "Grok Build", href: grokBuildUrl(prompt) },
    { id: "chatgpt", label: "ChatGPT Desktop", href: `codex://threads/new?prompt=${encoded}&mode=chat` },
  ]
  return { prompt, links }
}
