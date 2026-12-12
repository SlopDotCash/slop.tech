// spec/handoff/index.md, "Story: Connect the agent I already use"; spec/billing/index.md, "Story: Know what everything costs"
import {
  Alert,
  Button,
  Card,
  CardFooter,
  CardTitle,
  Dialog,
  DialogClose,
  DialogContent,
  DialogTitle,
  DialogTrigger,
  EmptyState,
  Spinner,
} from "@repo/ui"
import { useReducer, useState } from "react"
import { Link } from "../../Link.tsx"
import { useLive } from "../../live.ts"
import { attempt } from "../../run.ts"
import { agentConnections, disconnectAgent } from "../../session.vibe"
import type { Self } from "../../shell/Account.tsx"
import { may } from "../../shell/may.ts"
import type { Where } from "../../shell/where.ts"
import type { AgentConnection } from "../account/access.vibe"
import type { Vendor } from "../public/catalog.ts"
import { VendorPicker } from "../public/ConnectAgent.tsx"

function ConnectAgent() {
  const [vendor, setVendor] = useState<Vendor>("claude")
  return (
    <Dialog>
      <DialogTrigger asChild><Button>Connect agent</Button></DialogTrigger>
      <DialogContent>
        <DialogTitle>Connect your personal agent</DialogTitle>
        <p className="text-sm text-muted-foreground">Choose your agent for setup instructions. Your vendor login stays on your computer. Approve access to Slop in your browser.</p>
        <VendorPicker vendor={vendor} onPick={setVendor} />
        <CardFooter>
          <DialogClose asChild><Button variant="ghost">Cancel</Button></DialogClose>
          <Button asChild><Link to={`/connect?agent=${vendor}`}>View connection steps</Link></Button>
        </CardFooter>
      </DialogContent>
    </Dialog>
  )
}

type Change =
  | { readonly kind: "confirm" | "saving"; readonly id: AgentConnection["id"] }
  | { readonly kind: "checking"; readonly clientId: AgentConnection["clientId"] }
  | { readonly kind: "failed"; readonly reason: string }

function GrantList({ where }: { readonly where: Self }) {
  const person = where.viewer.id
  const [revision, refresh] = useReducer((prior: boolean) => !prior, false)
  const live = useLive(where.runtime, `agent-connections/${person}/${revision}`, () => agentConnections(person))
  const [change, setChange] = useState<Change>()

  const disconnect = async ({ id, clientId }: AgentConnection) => {
    setChange({ kind: "saving", id })
    const result = await attempt(where.runtime, disconnectAgent(person, id))
    setChange(result.kind === "failed"
      ? { kind: "failed", reason: result.error?.reason ?? "Could not confirm the disconnect." }
      : { kind: "checking", clientId })
    refresh()
  }

  if (live.kind === "failed") return (
    <Alert variant="destructive">
      {change?.kind === "checking" ? "Could not verify the disconnect." : live.error?.reason ?? "Could not load your authorized agents."}
      <Button size="sm" variant="outline" onClick={refresh}>Try again</Button>
    </Alert>
  )
  if (live.kind === "waiting") return <Spinner aria-label="Loading authorized agents" />
  if (live.value === null) return <Alert>Reconnect to check your authorized agents.</Alert>

  const selected = change && "id" in change ? live.value.find((agent) => agent.id === change.id) : undefined
  const saving = change?.kind === "saving"
  return (
    <>
      {change?.kind === "failed" ? <Alert variant="destructive">{change.reason}</Alert> : null}
      {change?.kind === "checking" ? live.value.some((agent) => agent.clientId === change.clientId)
        ? <Alert variant="destructive">This agent still has access. Try disconnecting again.</Alert>
        : <p role="status" className="text-sm">Authorization removed.</p> : null}
      {live.value.length === 0 ? <EmptyState title="No authorized agents" /> : (
        <Card className="gap-0 p-0">
          <ul aria-label="Authorized agents">
            {live.value.map((agent) => (
              <li key={agent.id} className="flex flex-wrap items-center gap-4 border-t border-border px-4 py-3 first:border-t-0">
                <div className="flex min-w-0 flex-1 flex-col gap-1 wrap-anywhere">
                  <strong className="text-sm"><bdi>{agent.name}</bdi></strong>
                  <span className="text-xs text-muted-foreground">Client ID <code>{agent.clientId}</code></span>
                  <span className="text-xs text-muted-foreground">Approved {new Date(agent.createdAt).toLocaleDateString()} · {agent.scopes.includes("mcp") ? "Workspace access" : "No workspace access"}</span>
                  <span className="text-xs text-muted-foreground">Granted scopes <code>{agent.scopes.join(", ")}</code></span>
                </div>
                <Button size="sm" variant="outline" aria-label={`Disconnect ${agent.name} (${agent.clientId})`} disabled={saving} onClick={() => setChange({ kind: "confirm", id: agent.id })}>Disconnect</Button>
              </li>
            ))}
          </ul>
        </Card>
      )}
      {selected ? (
        <Dialog open onOpenChange={(open) => { if (!open && !saving) setChange(undefined) }}>
          <DialogContent>
            <DialogTitle>Disconnect <bdi className="wrap-anywhere">{selected.name}</bdi>?</DialogTitle>
            <p className="text-sm wrap-anywhere">This revokes the Slop authorization for client <code>{selected.clientId}</code>. Your local files and vendor login stay in place.</p>
            <CardFooter>
              <DialogClose asChild><Button variant="ghost" disabled={saving}>Cancel</Button></DialogClose>
              <Button variant="destructive" disabled={saving} loading={saving} onClick={() => void disconnect(selected)}>Confirm disconnect</Button>
            </CardFooter>
          </DialogContent>
        </Dialog>
      ) : null}
    </>
  )
}

export function AuthorizedAgents({ self }: { readonly self: Self }) {
  return (
    <div className="flex flex-col gap-3">
      <p className="text-sm text-muted-foreground">Apps choose their own names. Check each client ID and its permissions. Apps with workspace access can use your permissions across workspaces.</p>
      <GrantList key={self.viewer.id} where={self} />
    </div>
  )
}

export function AgentsScreen({ where }: { readonly where: Where }) {
  if (!may(where.orgFrame?.role, "agents")) return <EmptyState title="Agents are for Owners, Admins and Developers." />
  return (
    <div className="mx-auto flex w-full max-w-3xl flex-col gap-6">
      <section className="flex flex-col gap-2">
        <CardTitle>Slop generation</CardTitle>
        <p className="text-sm text-muted-foreground">Your plan includes generation through Surplus. There’s no charge per model call.</p>
      </section>
      <section className="flex flex-col gap-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <CardTitle>Authorized agents</CardTitle>
          <ConnectAgent />
        </div>
        <AuthorizedAgents self={where} />
      </section>
    </div>
  )
}
