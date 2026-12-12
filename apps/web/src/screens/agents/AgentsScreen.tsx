// spec/agents/index.md, "Story: Bring my own subscriptions"; spec/agents/index.md, "Story: See my limits"; spec/agents/index.md, "Story: Keep working when a limit hits"; spec/handoff/index.md, "Story: Connect the agent I already use"
import {
  Badge,
  Button,
  Card,
  CardFooter,
  CardTitle,
  Dialog,
  DialogClose,
  DialogContent,
  DialogTitle,
  EmptyState,
  Label,
  Progress,
  Select,
  SelectOption,
  Switch,
  useToast,
} from "@repo/ui"
import type { InstanceKey, PersonId } from "@vc/kit"
import { Schema } from "effect"
import { useState } from "react"
import type { Watch } from "../../frames.vibe"
import { Link } from "../../Link.tsx"
import { agoText, dollars, untilText, usd } from "../../money.ts"
import { attempt } from "../../run.ts"
import { may } from "../../shell/may.ts"
import { useFrame, valueOf } from "../../shell/watches.ts"
import type { Where } from "../../shell/where.ts"
import { callTool } from "../../transport.vibe"
import { isVendor, vendors } from "../public/catalog.ts"

const Vendor = Schema.Literals(["claude", "codex", "antigravity", "grok", "muse"])
const Way = Schema.Literals(["local", "box", "key", "metered"])
type VendorId = Schema.Schema.Type<typeof Vendor>
type WayId = Schema.Schema.Type<typeof Way>

const AccountSchema = Schema.Struct({
  id: Schema.String,
  vendor: Vendor,
  label: Schema.String,
  way: Way,
  device: Schema.optional(Schema.String),
  last4: Schema.optional(Schema.String),
  windows: Schema.Array(Schema.Struct({ name: Schema.String, used: Schema.Number, resetsMin: Schema.Number })),
  capCents: Schema.optional(Schema.Number),
  spentCents: Schema.optional(Schema.Number),
})

const AgentsFrameSchema = Schema.Struct({
  accounts: Schema.Array(AccountSchema),
  askBeforeSameVendor: Schema.Boolean,
  computers: Schema.Array(Schema.Struct({ id: Schema.String, name: Schema.String, online: Schema.Boolean, lastSeenMin: Schema.Number })),
  projects: Schema.Array(Schema.Struct({ id: Schema.String, name: Schema.String, account: Schema.optional(Schema.String) })),
})

type AccountRow = Schema.Schema.Type<typeof AccountSchema>
type AgentsFrame = Schema.Schema.Type<typeof AgentsFrameSchema>

const agentsOf = (person: PersonId): Watch<AgentsFrame> => ({
  schema: AgentsFrameSchema,
  cell: { kind: "person", person },
  area: "agents",
  key: "" as InstanceKey,
})

type PersonalWay = Exclude<WayId, "metered">
const personalWays: Readonly<Record<VendorId, readonly [PersonalWay, ...PersonalWay[]]>> = {
  claude: ["local", "box", "key"],
  codex: ["local", "box", "key"],
  antigravity: ["local", "key"],
  grok: ["key"],
  muse: ["local"],
}

const wayNames: Readonly<Record<WayId, string>> = {
  local: "Subscription on my computer",
  box: "Subscription in a cloud box",
  key: "My API key",
  metered: "Included with Slop",
}

const setup: Readonly<Record<PersonalWay, string>> = {
  local: "Sign in to your agent on your computer, then run the connection command there.",
  box: "Sign in to your agent in an existing cloud box, then run the connection command in that box.",
  key: "Set your API key in your agent on your computer. Keep it there and manage spending limits with your provider.",
}

function Usage({ account }: { readonly account: AccountRow }) {
  const widest = [...account.windows].sort((a, b) => b.used - a.used)[0]
  if (widest) {
    return (
      <div className="flex min-w-40 flex-col gap-1">
        <Progress value={Math.round(widest.used * 100)} aria-label={`${account.label}, ${widest.name} window, ${Math.round(widest.used * 100)}% used`} />
        <span className="text-xs text-muted-foreground tabular-nums">
          {widest.name} {Math.round(widest.used * 100)}% · resets in {untilText(widest.resetsMin)}
        </span>
      </div>
    )
  }
  if (account.way === "metered") return <span className="text-xs text-muted-foreground">No per-call fee</span>
  if (account.capCents !== undefined) {
    const spent = account.spentCents ?? 0
    return (
      <div className="flex min-w-40 flex-col gap-1">
        <Progress value={spent} max={Math.max(1, account.capCents)} aria-label={`${account.label}, ${usd(spent)} of ${dollars(account.capCents)} this month`} />
        <span className="text-xs text-muted-foreground tabular-nums">{usd(spent)} of {dollars(account.capCents)} this month</span>
      </div>
    )
  }
  return <span className="text-xs text-muted-foreground">Usage shown at the vendor</span>
}

function AddAccount({ open, onOpenChange }: {
  readonly open: boolean
  readonly onOpenChange: (open: boolean) => void
}) {
  const [vendor, setVendor] = useState<VendorId>("claude")
  const [way, setWay] = useState<PersonalWay>("local")
  const ways = personalWays[vendor]
  const chosen = ways.includes(way) ? way : ways[0]
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogTitle>Connect your personal agent</DialogTitle>
        <div className="flex flex-col gap-4">
          <p className="text-sm text-muted-foreground">Slop includes app generation with no per-call fee. Your provider bills you directly for personal agent use.</p>
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="agent-vendor">Vendor</Label>
            <Select id="agent-vendor" value={vendor} onValueChange={(v) => { if (isVendor(v)) setVendor(v) }}>
              {Vendor.literals.map((id) => <SelectOption key={id} value={id}>{vendors[id].name}</SelectOption>)}
            </Select>
          </div>
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="agent-way">How it runs</Label>
            <Select id="agent-way" value={chosen} onValueChange={(v) => setWay(ways.find((w) => w === v) ?? chosen)}>
              {ways.map((w) => <SelectOption key={w} value={w}>{wayNames[w]}</SelectOption>)}
            </Select>
            <p className="text-sm text-muted-foreground">{setup[chosen]}</p>
          </div>
          <CardFooter>
            <DialogClose asChild><Button variant="ghost">Cancel</Button></DialogClose>
            <Button asChild><Link to={`/connect?agent=${vendor}`}>View connection steps</Link></Button>
          </CardFooter>
        </div>
      </DialogContent>
    </Dialog>
  )
}

export function AgentsScreen({ where }: { readonly where: Where }) {
  const { toast } = useToast()
  const canUse = may(where.orgFrame?.role, "agents")
  const live = useFrame(where.runtime, canUse ? agentsOf(where.viewer.id) : undefined, "missing")
  const frame = valueOf(live)
  const [order, setOrder] = useState<ReadonlyArray<string> | undefined>(undefined)
  const [removed, setRemoved] = useState<ReadonlyArray<string>>([])
  const [askOverride, setAskOverride] = useState<boolean | undefined>(undefined)
  const [picks, setPicks] = useState<Readonly<Record<string, string>>>({})
  const [unpaired, setUnpaired] = useState<ReadonlyArray<string>>([])
  const [addOpen, setAddOpen] = useState(false)
  const [busy, setBusy] = useState(false)

  if (!canUse) return <EmptyState title="Agents are for Owners, Admins and Developers." />
  if (live.kind === "waiting") return <EmptyState title="Loading your agents" />

  const base = (frame?.accounts ?? []).filter((a) => !removed.includes(a.id))
  const ids = order ?? base.map((a) => a.id)
  const accounts = ids.flatMap((id) => base.filter((a) => a.id === id))
  const askFirst = askOverride ?? frame?.askBeforeSameVendor ?? true
  const computers = (frame?.computers ?? []).filter((c) => !unpaired.includes(c.id))

  const run = async (tool: string, input: Record<string, unknown>, message: string, after?: () => void) => {
    setBusy(true)
    const outcome = await attempt(where.runtime, callTool(tool, { person: where.viewer.id, ...input }))
    setBusy(false)
    if (outcome.kind === "failed" || outcome.value.kind === "refused") {
      toast({ title: "That did not go through", variant: "danger" })
      return
    }
    after?.()
    toast({ title: message, variant: "success" })
  }

  const move = (id: string, dir: -1 | 1) => {
    const at = ids.indexOf(id)
    const next = [...ids]
    const swap = next[at + dir]
    if (swap === undefined) return
    next[at + dir] = id
    next[at] = swap
    void run("agents_setOrder", { order: next }, "Fallback order saved", () => setOrder(next))
  }

  return (
    <div className="mx-auto flex w-full max-w-3xl flex-col gap-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <span className="text-sm text-muted-foreground">New work goes to the first account that is not full.</span>
        <Button onClick={() => setAddOpen(true)}>Add an account</Button>
      </div>

      {accounts.length === 0 ? <EmptyState title="No agent accounts yet" /> : (
        <Card className="gap-0 p-0">
          <ol aria-label="Fallback order">
            {accounts.map((a, i) => (
              <li key={a.id} className="flex flex-wrap items-center gap-4 border-t border-border px-4 py-3 first:border-t-0">
                <span className="w-5 text-xs text-muted-foreground tabular-nums">{i + 1}</span>
                <div className="flex min-w-0 flex-1 flex-col">
                  <strong className="truncate text-sm">{a.label}</strong>
                  <span className="truncate text-xs text-muted-foreground">
                    {vendors[a.vendor].name} · {a.way === "local" ? a.device ?? "Your computer" : a.way === "key" ? `API key ••••${a.last4 ?? ""}` : wayNames[a.way]}
                  </span>
                </div>
                <Usage account={a} />
                <div className="flex items-center gap-1">
                  <Button size="sm" variant="ghost" aria-label={`Move ${a.label} up`} disabled={busy || i === 0} onClick={() => move(a.id, -1)}>Up</Button>
                  <Button size="sm" variant="ghost" aria-label={`Move ${a.label} down`} disabled={busy || i === accounts.length - 1} onClick={() => move(a.id, 1)}>Down</Button>
                  <Button size="sm" variant="ghost" aria-label={`Remove ${a.label}`} disabled={busy} onClick={() => void run("agents_removeLogin", { account: a.id }, `Removed ${a.label}`, () => setRemoved((p) => [...p, a.id]))}>Remove</Button>
                </div>
              </li>
            ))}
          </ol>
        </Card>
      )}

      <div className="flex items-center justify-between gap-4">
        <div className="flex flex-col">
          <Label htmlFor="agents-ask-first">Ask before moving to another subscription of the same vendor</Label>
          <span className="text-xs text-muted-foreground">Other vendors take over without asking.</span>
        </div>
        <Switch id="agents-ask-first" checked={askFirst} disabled={busy} onCheckedChange={(on) => void run("agents_answer", { on }, on ? "Will ask first" : "Moves without asking", () => setAskOverride(on))} />
      </div>

      {(frame?.projects ?? []).length > 0 ? (
        <section aria-label="Per project" className="flex flex-col gap-2">
          <CardTitle>Account for new work, per project</CardTitle>
          {(frame?.projects ?? []).map((p) => (
            <div key={p.id} className="flex items-center justify-between gap-3">
              <Label htmlFor={`agents-pick-${p.id}`}>{p.name}</Label>
              <Select id={`agents-pick-${p.id}`} className="w-56" value={picks[p.id] ?? p.account ?? ""} placeholder="First in the order" onValueChange={(v) => void run("agents_chooseAccount", { project: p.id, account: v || undefined }, `${p.name} uses ${accounts.find((a) => a.id === v)?.label ?? "the fallback order"}`, () => setPicks((prev) => ({ ...prev, [p.id]: v })))}>
                {accounts.map((a) => <SelectOption key={a.id} value={a.id}>{a.label}</SelectOption>)}
              </Select>
            </div>
          ))}
        </section>
      ) : null}

      {computers.length > 0 ? (
        <section aria-label="Computers" className="flex flex-col gap-2">
          <CardTitle>Paired computers</CardTitle>
          <Card className="gap-0 p-0">
            {computers.map((c) => (
              <div key={c.id} className="flex items-center gap-3 border-t border-border px-4 py-2.5 text-sm first:border-t-0">
                <Badge variant={c.online ? "success" : "neutral"} dot>{c.online ? "online" : `asleep ${agoText(c.lastSeenMin)}`}</Badge>
                <span className="min-w-0 flex-1 truncate">{c.name}</span>
                <Button size="sm" variant="ghost" disabled={busy} onClick={() => void run("agents_forgetComputer", { computer: c.id }, `Forgot ${c.name}`, () => setUnpaired((p) => [...p, c.id]))}>Unpair</Button>
              </div>
            ))}
          </Card>
        </section>
      ) : null}

      <AddAccount open={addOpen} onOpenChange={setAddOpen} />
    </div>
  )
}
