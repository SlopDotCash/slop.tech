// spec/prd/index.md, "Story: See whether each rule holds"
import { Badge, Button, CodeBlock } from "@repo/ui"
import { useState } from "react"
import type { PrdRule } from "../../frames.vibe"

interface RuleResults {
  readonly title: string
  readonly rules: ReadonlyArray<PrdRule>
}

const status = {
  proved: { label: "Proved", variant: "success" },
  tested: { label: "Tested", variant: "info" },
  failing: { label: "Failing", variant: "danger" },
  unchecked: { label: "Not checked", variant: "neutral" },
} as const

export function RuleSummary({ rules, title }: RuleResults) {
  if (!rules.length) return null
  const groups = Object.groupBy(rules, (rule) => rule.state)
  const proved = groups.proved?.length ?? 0
  const checking = rules.some((rule) => rule.checking)
  const unchecked = groups.unchecked?.filter((rule) => !rule.checking).length
  const lead = [groups.failing && `${groups.failing.length} failing`, checking && "Checking"].filter(Boolean)
  const counts = [`${proved} proved of ${rules.length}`, groups.tested && `${groups.tested.length} tested`, unchecked && `${unchecked} unchecked`]
  return (
    <span role="status" className="text-sm text-muted-foreground">
      <span aria-hidden>{[...lead, `${proved} of ${rules.length} proved`].join(" · ")}</span>
      <span className="sr-only">{title}. {[...lead, ...counts].filter(Boolean).join(", ")}</span>
    </span>
  )
}

function RuleItem({ rule }: { readonly rule: PrdRule }) {
  const [open, setOpen] = useState(false)
  const { variant, label } = status[rule.state]
  return (
    <li className="flex min-w-0 flex-col gap-1">
      <div className="flex flex-wrap items-center gap-2 text-sm">
        {rule.state === "unchecked" && rule.checking ? null : (
          <Badge variant={variant} dot title={rule.state === "tested" ? "Held on simulated runs" : undefined}>{label}</Badge>
        )}
        {rule.checking ? <Badge variant="info" dot>Checking</Badge> : null}
        <span className="min-w-0 grow break-words">{rule.title}</span>
        {rule.quint ? (
          <Button size="sm" variant="ghost" aria-expanded={open} aria-label={`Quint for ${rule.title}`} onClick={() => setOpen(!open)}>Quint</Button>
        ) : null}
      </div>
      {open && rule.quint ? <CodeBlock code={rule.quint} language="quint" /> : null}
    </li>
  )
}

export function RuleList({ rules, title }: RuleResults) {
  return rules.length ? (
    <ul data-story='spec/prd/index.md, "Story: See whether each rule holds"' aria-label={`Rules of ${title}`} className="flex flex-col gap-2">
      {rules.map((rule) => <RuleItem key={rule.id} rule={rule} />)}
    </ul>
  ) : <p className="text-sm text-muted-foreground">No rule results</p>
}
