// spec/identity/index.md, "Story: Close the organization"; spec/identity/index.md, "Story: Sign in and stay signed in"
import { Alert, Badge, Button, Card, CardTitle, Spinner } from "@repo/ui"
import { useState } from "react"
import { Link } from "../../Link.tsx"
import { navigate } from "../../location.ts"
import { attempt } from "../../run.ts"
import { type OrgLink, signOut, type Viewer } from "../../session.vibe"
import { type AppRuntime, orgOf, orgStatus, restored, useFrame, valueOf } from "../../shell/watches.ts"
import { to } from "../../shell/where.ts"
import { callTool } from "../../transport.vibe"

interface ClosedProps {
  readonly runtime: AppRuntime
  readonly viewer: Viewer
  readonly closedOrg?: string
}

function OrganizationRecovery({ runtime, viewer, org, pending, restore }: {
  readonly runtime: AppRuntime
  readonly viewer: Viewer
  readonly org: OrgLink
  readonly pending?: string
  readonly restore: (org: OrgLink) => void
}) {
  const member = useFrame(runtime, orgOf(org.id, viewer.id), "missing")
  const self = valueOf(member)
  const owner = self?.role === "Owner"
  const status = useFrame(runtime, owner ? orgStatus(org.id) : undefined, "missing")
  const state = owner ? valueOf(status) : self
  const waiting = member.kind === "waiting" || (owner && status.kind === "waiting")
  const days = 30 - (state?.daysDeleted ?? 0)
  return (
    <Card>
      <CardTitle>{org.name}</CardTitle>
      {waiting ? <Spinner aria-label="Checking organization" />
        : member.kind === "failed" ? <Alert variant="warn">You no longer have access to this organization.</Alert>
        : !state ? <Alert variant="warn">Could not verify the organization’s status.</Alert>
        : state.phase === "Active" && state.suspended ? <Link to={to.org(org.id)}>Open {org.name} with limited access</Link>
        : state.phase === "Active" ? <Link to={to.org(org.id)}>Open {org.name}</Link>
        : state.phase === "Deleted" && days > 0 ? (
          <>
            <Badge variant="warning" dot className="w-fit">Closed · {days} days left</Badge>
            {owner ? <Button disabled={pending !== undefined} loading={pending === org.id} onClick={() => restore(org)}>Restore organization</Button>
              : <p>Only an Owner can restore this organization.</p>}
          </>
        ) : <p>The restoration period has ended.</p>}
    </Card>
  )
}

export function Closed({ runtime, viewer, closedOrg }: ClosedProps) {
  const [pending, setPending] = useState<string>()
  const [error, setError] = useState<string>()
  const targets = closedOrg === undefined ? viewer.orgs : viewer.orgs.filter((item) => item.id === closedOrg)

  const restore = async (org: OrgLink) => {
    const address = window.location.href
    setPending(org.id)
    setError(undefined)
    const outcome = await attempt(runtime, callTool("identity_restore", { org: org.id }))
    setPending(undefined)
    if (window.location.href !== address) return
    if (outcome.kind === "failed" || outcome.value.kind !== "done" || !restored(outcome.value.value)) {
      setError(`Could not confirm restoration of ${org.name}. Check its status before trying again.`)
      return
    }
    navigate(to.org(org.id), { replace: true })
  }

  const leave = async () => {
    setPending("leave")
    setError(undefined)
    const outcome = await attempt(runtime, signOut(viewer.id))
    if (outcome.kind === "failed") {
      setPending(undefined)
      setError("Could not sign out. Try again.")
      return
    }
    navigate("/signin?mode=in", { replace: true })
  }

  return (
    <div className="mx-auto flex max-w-lg flex-col gap-6 pt-4">
      <h1 className="text-2xl font-semibold tracking-tight">{closedOrg ? "Organization recovery" : "Your organizations"}</h1>
      {error ? <Alert variant="destructive">{error}</Alert> : null}
      {targets.length === 0 ? <Alert variant="warn">This organization is unavailable for your account.</Alert> : null}
      {targets.map((org) => (
        <OrganizationRecovery key={org.id} runtime={runtime} viewer={viewer} org={org} pending={pending} restore={(target) => void restore(target)} />
      ))}
      <Card>
        <CardTitle>Restore within 30 days</CardTitle>
        <p className="text-sm text-muted-foreground">
          Data, domains, and secrets are retained for 30 days after closing. You can restore an organization or start a new one.
        </p>
        <div className="flex flex-wrap items-center gap-2 pt-2">
          {closedOrg && viewer.orgs.some((item) => item.id !== closedOrg) ? <Link to="/">Your organizations</Link> : null}
          <Button asChild variant="outline" disabled={pending !== undefined}>
            <Link to="/start?step=organization">Start a new organization</Link>
          </Button>
          <Button variant="ghost" disabled={pending !== undefined} loading={pending === "leave"} onClick={() => void leave()}>
            Sign out
          </Button>
        </div>
      </Card>
    </div>
  )
}
