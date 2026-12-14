// spec/identity/index.md, "Story: Answer a support question"; spec/identity/index.md, "Story: Suspend an organization"; spec/billing/index.md, "Story: Watch each organization's margin"; spec/keys/index.md, "Story: Issue and revoke keys"; spec/containers/index.md, "Story: Clean up after me"
import {
  Alert,
  Badge,
  Button,
  Card,
  CardTitle,
  EmptyState,
  Input,
  Spinner,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
} from "@repo/ui"
import { ids, type OrgId } from "@vc/kit"
import { Stream } from "effect"
import { useState } from "react"
import { useLive } from "../../live.ts"
import { navigate } from "../../location.ts"
import { usd } from "../../money.ts"
import { attempt } from "../../run.ts"
import { openSupportView, staffOrganizations } from "../../session.vibe"
import type { Self } from "../../shell/Account.tsx"
import { PersonShell } from "../../shell/Shell.tsx"
import { to, useStaffAccess } from "../../shell/where.ts"
import { NotFound, PublicLayout } from "../public/PublicLayout.tsx"
import { pageSize, supportProjectLimit, type SupportSummary, type Visit } from "./directory.vibe"

const sections = [["organizations", "Organizations"], ["keys", "Keys"], ["cleanup", "Cleanup"]] as const
const amount = (cents?: number) => cents === undefined ? "Unavailable" : usd(cents)
const suspensionStatus = (suspended?: boolean) => suspended === undefined ? "Status unavailable" : suspended ? "Suspended" : "Not suspended"

function Summary({ summary }: { readonly summary: SupportSummary }) {
  return (
    <>
      <Alert variant="info">Support view · read-only for {summary.name}</Alert>
      <p className="text-sm text-muted-foreground">This visit is recorded in the organization’s Activity.</p>
      <Card className="gap-3">
        <CardTitle>{summary.name}</CardTitle>
        <Badge variant={summary.suspended ? "warning" : "neutral"} className="w-fit">{suspensionStatus(summary.suspended)}</Badge>
        <dl className="grid grid-cols-2 gap-2 text-sm tabular-nums">
          <dt className="text-muted-foreground">Workspace plan</dt><dd>{summary.plan ?? "Unavailable"}</dd>
          <dt className="text-muted-foreground">Builders</dt><dd>{summary.builders}</dd>
          <dt className="text-muted-foreground">Machines awake</dt><dd>Unavailable</dd>
          <dt className="text-muted-foreground">Plan charges</dt><dd>{amount(summary.planChargedCents)}</dd>
          {summary.pointPackCents ? <><dt className="text-muted-foreground">Point packs</dt><dd>{amount(summary.pointPackCents)}</dd></> : null}
          <dt className="text-muted-foreground">Usage paid from wallet</dt><dd>{amount(summary.cashSpentCents)}</dd>
          <dt className="text-muted-foreground">Paid this month</dt><dd>{amount(summary.billCents)}</dd>
        </dl>
      </Card>
      <Card className="gap-3">
        <CardTitle>Projects</CardTitle>
        {summary.projects.length === 0 ? <p className="text-sm text-muted-foreground">No projects</p> : (
          <>
            <p className="text-sm text-muted-foreground">
              {summary.projectsTruncated !== false && summary.projects.length === supportProjectLimit ?
                `Showing the ${supportProjectLimit} most recently updated projects. ` : null}
              Spend by project is unavailable.
            </p>
            <ul aria-label="Projects" className="flex max-h-64 flex-col gap-2 overflow-y-auto text-sm">
              {summary.projects.map((project) => <li key={project.id} className="wrap-anywhere">{project.name}</li>)}
            </ul>
          </>
        )}
      </Card>
      <Card className="gap-3">
        <CardTitle>Recent activity</CardTitle>
        {summary.activity.length === 0 ? <p className="text-sm text-muted-foreground">No recent activity</p> : (
          <ol className="flex flex-col gap-3 text-sm">
            {summary.activity.map((entry) => (
              <li key={entry.id} className="flex flex-wrap justify-between gap-2">
                <span className="break-words">{entry.summary}</span>
                <time className="text-muted-foreground" dateTime={new Date(entry.occurredAt).toISOString()}>{new Date(entry.occurredAt).toLocaleString()}</time>
              </li>
            ))}
          </ol>
        )}
      </Card>
    </>
  )
}

function Directory({ self, offset, page, open }: {
  readonly self: Self
  readonly offset: number
  readonly page: (offset: number) => void
  readonly open: (org: OrgId) => void
}) {
  const [retry, setRetry] = useState(false)
  const [query, setQuery] = useState("")
  const person = self.viewer.id
  const result = useLive(self.runtime, `staff/orgs/${person}/${offset}/${retry}`, () => Stream.fromEffect(staffOrganizations(person, offset)))
  if (result.kind === "waiting") return <Spinner aria-label="Loading organizations" />
  if (result.kind === "failed") return result.error?.reason === "denied" ? <NotFound viewer={self.viewer} /> : (
    <EmptyState title="Could not load organizations">
      <Button onClick={() => setRetry(!retry)}>Try again</Button>
    </EmptyState>
  )
  const { rows, more } = result.value
  const needle = query.trim().toLowerCase()
  const matches = rows.filter((row) => [row.name, row.slug, row.id].some((text) => text.toLowerCase().includes(needle)))
  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Input aria-label="Find an organization on this page" placeholder="Search this page" value={query} onChange={(event) => setQuery(event.target.value)} className="max-w-xs" />
        <Button variant="outline" size="sm" onClick={() => setRetry(!retry)}>Refresh</Button>
      </div>
      {matches.length === 0 ? <EmptyState title={rows.length ? "No matching organizations on this page" : "No organizations found"} /> : (
        <>
          <p className="text-sm text-muted-foreground">This month · Lowest known margin first</p>
          <Card className="overflow-x-auto p-0">
            <Table aria-label="Organizations margin table">
              <TableHeader>
                <TableRow>
                  <TableHead>Organization</TableHead>
                  <TableHead className="text-right">Builders</TableHead>
                  <TableHead className="text-right">Revenue</TableHead>
                  <TableHead className="text-right">Provider cost</TableHead>
                  <TableHead className="text-right">Margin</TableHead>
                  <TableHead className="text-right">Support</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {matches.map((row) => (
                  <TableRow key={row.id}>
                    <TableCell>
                      <div className="font-medium">{row.name}</div>
                      <div className="text-xs text-muted-foreground">{row.slug} · {suspensionStatus(row.suspended)}</div>
                    </TableCell>
                    <TableCell className="text-right tabular-nums">{row.builders}</TableCell>
                    <TableCell className="text-right tabular-nums">{amount(row.revenueCents)}</TableCell>
                    <TableCell className="text-right tabular-nums">{amount(row.costCents)}</TableCell>
                    <TableCell className={row.marginCents !== undefined && row.marginCents < 0 ? "text-right font-medium text-destructive tabular-nums" : "text-right tabular-nums"}>{amount(row.marginCents)}</TableCell>
                    <TableCell className="text-right">
                      <Button size="sm" variant="ghost" aria-label={`Open ${row.name} read-only`} onClick={() => open(row.id)}>Open read-only</Button>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </Card>
        </>
      )}
      {offset > 0 || more ? (
        <nav aria-label="Organization pages" className="flex items-center justify-end gap-3 text-sm">
          <Button size="sm" variant="outline" disabled={offset === 0} onClick={() => page(offset - pageSize)}>Previous</Button>
          Page {offset / pageSize + 1}
          <Button size="sm" variant="outline" disabled={!more} onClick={() => page(offset + pageSize)}>Next</Button>
        </nav>
      ) : null}
    </div>
  )
}

type Review =
  | { readonly kind: "pending" | "failed"; readonly visit: Visit }
  | { readonly kind: "opened"; readonly summary: SupportSummary }
  | { readonly kind: "denied" }
  | { readonly kind: "changed" }

function Organizations({ self }: { readonly self: Self }) {
  const [offset, setOffset] = useState(0)
  const [review, setReview] = useState<Review>()
  const open = async (visit: Visit) => {
    setReview({ kind: "pending", visit })
    const result = await attempt(self.runtime, openSupportView(self.viewer.id, visit))
    setReview((current) => {
      if (current?.kind !== "pending" || current.visit !== visit) return current
      if (result.kind === "ok") return { kind: "opened", summary: result.value }
      if (result.error?.reason === "denied") return { kind: "denied" }
      if (result.error?.reason === "changed") return { kind: "changed" }
      return { kind: "failed", visit }
    })
  }
  if (!review) return <Directory key={offset} self={self} offset={offset} page={setOffset} open={(org) => void open({ org, idem: ids.make("IdemKey") })} />
  if (review.kind === "denied") return <NotFound viewer={self.viewer} />
  return (
    <div className="flex flex-col gap-4">
      <Button className="self-start" variant="outline" size="sm" onClick={() => setReview(undefined)}>Close support view</Button>
      {review.kind === "pending" ? <Spinner aria-label="Opening support view" />
        : review.kind === "opened" ? <Summary summary={review.summary} />
        : review.kind === "changed" ? <EmptyState title="The support summary changed">Close this view and open the organization again to record a new visit.</EmptyState>
        : <EmptyState title="Could not confirm the support view"><Button onClick={() => void open(review.visit)}>Try again</Button></EmptyState>}
    </div>
  )
}

export function StaffScreen({ self }: { readonly self: Self }) {
  const [retry, setRetry] = useState(false)
  const access = useStaffAccess(self, retry)
  if (access.kind !== "value" || !access.value) {
    return (
      <PublicLayout place="staff" signinMode={null} viewer={self.viewer}>
        {access.kind === "waiting" ? <Spinner aria-label="Checking staff access" />
          : access.kind === "failed" && access.error?.reason !== "denied" ? (
            <EmptyState title="Could not check staff access"><Button onClick={() => setRetry(!retry)}>Try again</Button></EmptyState>
          ) : <NotFound viewer={self.viewer} />}
      </PublicLayout>
    )
  }
  const current = sections.find(([id]) => id === self.route.params.section)?.[0] ?? "organizations"
  return (
    <PersonShell {...self}>
      <div className="mx-auto flex w-full max-w-5xl flex-col gap-6">
        <Tabs value={current} onValueChange={(next) => navigate(`${to.staff()}/${next}`)}>
          <TabsList aria-label="Staff console sections">
            {sections.map(([id, label]) => <TabsTrigger key={id} value={id}>{label}</TabsTrigger>)}
          </TabsList>
          <TabsContent value="organizations" className="pt-4">
            {current === "organizations" ? <Organizations self={self} /> : null}
          </TabsContent>
          <TabsContent value="keys" className="pt-4">
            <EmptyState title="Deal keys unavailable">Issuing and revoking keys is unavailable in the staff console.</EmptyState>
          </TabsContent>
          <TabsContent value="cleanup" className="pt-4">
            <EmptyState title="Provider inventory unavailable">Slop can’t confirm which resources are unowned. Scanning and deletion are unavailable.</EmptyState>
          </TabsContent>
        </Tabs>
      </div>
    </PersonShell>
  )
}
