// spec/handoff/index.md, "Story: Connect the agent I already use"; spec/handoff/index.md, "Sign-in from a terminal shows a device code, and only the person confirms it"
import { Button } from "@repo/ui"
import { useState } from "react"
import { Icon } from "../../Icon.tsx"
import { Link } from "../../Link.tsx"
import { href } from "../../routes.ts"
import { productionAgentOrigin, trustedAgentOrigin } from "./agentLinks.ts"
import { type Vendor, vendors } from "./catalog.ts"
import { browserOrigin } from "./code.ts"
import { VendorMark } from "./VendorMark.tsx"

export function VendorPicker({ vendor, onPick, disabled }: { readonly vendor: Vendor; readonly onPick: (vendor: Vendor) => void; readonly disabled?: boolean }) {
  return (
    <div role="radiogroup" aria-label="Agent" className="@container flex flex-wrap gap-2">
      {(Object.keys(vendors) as Vendor[]).map((id) => (
        <button
          key={id}
          type="button"
          role="radio"
          aria-label={vendors[id].name}
          aria-checked={vendor === id}
          disabled={disabled}
          onClick={() => { if (vendor !== id) onPick(id) }}
          className="flex min-w-0 grow basis-1/4 flex-col items-center gap-1.5 rounded-lg border border-border bg-card px-1 py-3 transition-colors hover:border-input aria-checked:border-info aria-checked:ring-1 aria-checked:ring-info @lg:basis-0"
        >
          <VendorMark vendor={id} large />
          <span className="max-w-full text-xs @lg:text-sm">{vendors[id].name}</span>
        </button>
      ))}
    </div>
  )
}

export function Command({ text }: { readonly text: string }) {
  const [copied, setCopied] = useState<string | undefined>(undefined)
  const done = copied === text
  return (
    <div className="flex min-w-0 items-center gap-2 rounded-md bg-card py-1.5 pr-2 pl-3 font-mono text-sm">
      <code className="min-w-0 flex-1 text-xs wrap-anywhere sm:text-sm">{text}</code>
      <Button
        variant="ghost"
        size="icon"
        className="size-7"
        aria-label={done ? "Copied" : `Copy ${text}`}
        onClick={() => void navigator.clipboard.writeText(text).then(() => setCopied(text), () => setCopied(undefined))}
      >
        <Icon name={done ? "check" : "copy"} className="size-3.5" />
      </Button>
    </div>
  )
}

export function OnYourComputer({ vendor, back, org }: { readonly vendor: Vendor; readonly back: "/start" | "/connect"; readonly org?: string }) {
  const origin = trustedAgentOrigin(browserOrigin())
  if (!origin) {
    return <Button asChild><a href={`${productionAgentOrigin}/connect?agent=${vendor}`}>Open connection steps on slop.tech</a></Button>
  }
  const target = origin.includes("[") ? `'${origin}'` : origin
  const resume = back === "/connect" && vendor === "claude" ? back : href(back, {}, { agent: vendor, org })
  return (
    <div className="flex flex-col gap-3 rounded-lg bg-muted p-4">
      <span>Add Slop as an HTTP MCP server in {vendors[vendor].harness}</span>
      <Command text={`${origin}/mcp`} />
      <p className="text-sm text-muted-foreground">Sign in through the agent and approve access in your browser. Review your authorizations in Your account.</p>
      <span>If you already have the Slop CLI, sign in from your terminal</span>
      <Command text={`slop login --url ${target}`} />
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="text-sm text-muted-foreground">Confirm the code from your terminal.</span>
        <Button asChild variant="outline" size="sm">
          <Link to={`/signin?device=1&back=${encodeURIComponent(resume)}`}>Enter the code</Link>
        </Button>
      </div>
      <span>Then configure {vendors[vendor].harness} in your project folder</span>
      <Command text={`slop connect ${vendor} --url ${target}`} />
      <p className="text-sm text-muted-foreground">This writes local settings. Open your agent to authorize its own access.</p>
    </div>
  )
}
