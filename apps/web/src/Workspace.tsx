// spec/identity/index.md, "Story: Work as a team"; spec/handoff/index.md, "Story: Connect the agent I already use"; spec/projects/index.md, "Story: Start a project from a prompt"; spec/review/index.md, "Story: Share a prototype with a client"; spec/approvals/index.md, "Story: Step up for anything risky"
import type { OrgId, ProjectId } from "@vc/kit"
import type { Here } from "./location.ts"
import { awaited, type Route, shipWeb } from "./routes.ts"
import { NotFound, PublicLayout } from "./screens/public/PublicLayout.tsx"
import type { Viewer } from "./session.vibe"
import { Settle } from "./Settle.tsx"
import { type AppRuntime, runningFacts, sectionFacts } from "./shell/watches.ts"
import type { Where } from "./shell/where.ts"
import { AccountScreen } from "./screens/account/AccountScreen.tsx"
import { AgentsScreen } from "./screens/agents/AgentsScreen.tsx"
import { BillingScreen } from "./screens/billing/BillingScreen.tsx"
import { ChatScreen } from "./screens/chat/ChatScreen.tsx"
import { DesignScreen } from "./screens/design/DesignScreen.tsx"
import { PrdScreen } from "./screens/prd/PrdScreen.tsx"
import { ProjectsScreen } from "./screens/projects/ProjectsScreen.tsx"
import { DomainRegistration } from "./screens/ship/DomainRegistration.tsx"
import { SettingsScreen } from "./screens/settings/SettingsScreen.tsx"
import { ShipScreen } from "./screens/ship/ShipScreen.tsx"
import { StaffScreen } from "./screens/staff/StaffScreen.tsx"
import { TeamScreen } from "./screens/team/TeamScreen.tsx"
import { PersonShell, Shell } from "./shell/Shell.tsx"

const orgFor = (route: Route, viewer: Viewer): OrgId | undefined =>
  route.params.org === undefined
    ? viewer.orgs[0]?.id
    : viewer.orgs.find((org) => org.id === route.params.org || org.slug === route.params.org)?.id ?? (route.params.org as OrgId)

function ScreenOf({ where }: { readonly where: Where }) {
  const place = where.route.place
  if (where.orgFrame?.role === "Billing" && (place === "projects" || where.route.shell === "project")) {
    const id = shipWeb(where.route)?.project
    return <>
      <div className="mx-auto mb-4 w-full max-w-6xl">
        {id ? <DomainRegistration key={`registrar/${where.org}/${id}/${where.viewer.id}`} where={where} project={{ org: where.org, project: id }} />
          : <p className="text-sm text-muted-foreground">Billing members manage payments for projects. Owners, Admins and Developers start them. To register a domain, ask a builder for the project’s Ship → Web link.</p>}
      </div>
      <BillingScreen where={where} />
    </>
  }
  if (place === "projects") return <ProjectsScreen where={where} />
  if (place === "chat" || place === "build") return <ChatScreen where={where} />
  if (place === "prd") return <PrdScreen where={where} />
  if (place === "design") return <DesignScreen where={where} />
  if (place === "ship") return <ShipScreen where={where} />
  if (place === "settings") return <SettingsScreen key={`${where.viewer.id}/${where.org}/${where.route.params.project}`} where={where} />
  if (place === "agents") return <AgentsScreen where={where} />
  if (place === "billing") return <BillingScreen where={where} />
  if (place === "team") return <TeamScreen where={where} />
  if (place === "account") return <AccountScreen self={where} />
  if (place === "staff") return <StaffScreen self={where} />
  return <NotFound viewer={where.viewer} />
}

function PersonScreen({ runtime, viewer, route }: { readonly runtime: AppRuntime; readonly viewer: Viewer; readonly route: Route }) {
  const self = { runtime, viewer, route }
  if (route.place === "account") return <AccountScreen self={self} />
  if (route.place === "staff") return <StaffScreen self={self} />
  return <NotFound viewer={viewer} />
}

export default function Workspace({ runtime, viewer, route, here }: { readonly runtime: AppRuntime; readonly viewer: Viewer; readonly route: Route; readonly here: Here }) {
  if (route.place === "staff" && !viewer.staff) {
    return <PublicLayout place={route.place} signinMode={null} viewer={viewer}><NotFound viewer={viewer} /></PublicLayout>
  }
  const org = orgFor(route, viewer)
  if (org === undefined || route.shell === "person") {
    return <PersonShell runtime={runtime} viewer={viewer} route={route}><PersonScreen runtime={runtime} viewer={viewer} route={route} /></PersonShell>
  }
  const waits = awaited(route, here.hash)
  return (
    <Shell key={org} runtime={runtime} viewer={viewer} route={route} org={org} href={here.href}>
      {(where) => (
        <>
          {where.orgFrame?.role !== "Billing" && waits !== undefined && waits.fact !== "home" ? (
            <Settle
              runtime={runtime}
              id={`${waits.fact}/${waits.org}/${waits.project}`}
              facts={() => (waits.fact === "running" ? runningFacts : sectionFacts)(waits.org as OrgId, waits.project as ProjectId)}
            />
          ) : null}
          <ScreenOf where={where} />
        </>
      )}
    </Shell>
  )
}
