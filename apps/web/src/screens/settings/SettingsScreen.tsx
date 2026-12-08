// spec/projects/index.md, "Story: Keep my work mine"; spec/hosting/index.md, "Story: Keep secrets in their environment"; spec/containers/index.md, "Story: Pay only for seconds that work"; spec/containers/index.md, "Story: Clean up after me"
import {
  Alert,
  Badge,
  Button,
  Card,
  CardFooter,
  CardTitle,
  CodeBlock,
  Dialog,
  DialogClose,
  DialogContent,
  DialogTitle,
  Disclosure,
  EmptyState,
  Input,
  Label,
  Select,
  SelectOption,
  Switch,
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
  useToast,
} from "@repo/ui"
import type { InstanceKey, OrgId, ProjectId } from "@vc/kit"
import { Schema } from "effect"
import { useState } from "react"
import type { Watch } from "../../frames.vibe"
import { navigate } from "../../location.ts"
import { agoText, usd } from "../../money.ts"
import { attempt } from "../../run.ts"
import { may } from "../../shell/may.ts"
import { useFrame, valueOf } from "../../shell/watches.ts"
import { to, type Where } from "../../shell/where.ts"
import { callTool } from "../../transport.vibe"

const EnvName = Schema.Literals(["Production", "Previews", "Both"])
type EnvScope = Schema.Schema.Type<typeof EnvName>

const SecretEntrySchema = Schema.Struct({
  name: Schema.String,
  env: EnvName,
  setMinutesAgo: Schema.Number,
})

const ContainerSchema = Schema.Struct({
  id: Schema.String,
  role: Schema.String,
  size: Schema.String,
  state: Schema.Literals(["busy", "ready", "hibernated"]),
  rateCentsPerHour: Schema.Number,
  idleMinutes: Schema.optional(Schema.Number),
})

const SweepSchema = Schema.Struct({
  id: Schema.String,
  what: Schema.String,
  savedCents: Schema.Number,
  minutesAgo: Schema.Number,
})

const SettingsFrameSchema = Schema.Struct({
  autoMerge: Schema.optional(Schema.Boolean),
  maxParallel: Schema.optional(Schema.Number),
  cloneUrl: Schema.optional(Schema.String),
  githubSync: Schema.optional(Schema.Boolean),
  githubRepo: Schema.optional(Schema.String),
  deletedDaysLeft: Schema.optional(Schema.Number),
  cacheHitPercent: Schema.optional(Schema.Number),
  secrets: Schema.optional(Schema.Array(SecretEntrySchema)),
  containers: Schema.optional(Schema.Array(ContainerSchema)),
  sweeps: Schema.optional(Schema.Array(SweepSchema)),
})

type SecretRow = Schema.Schema.Type<typeof SecretEntrySchema>
type ContainerRow = Schema.Schema.Type<typeof ContainerSchema>
type SweepRow = Schema.Schema.Type<typeof SweepSchema>
type SettingsFrame = Schema.Schema.Type<typeof SettingsFrameSchema>

const settingsOf = (org: OrgId, project: ProjectId): Watch<SettingsFrame> => ({
  schema: SettingsFrameSchema,
  cell: { kind: "project", org, project },
  area: "projects",
  key: "settings" as InstanceKey,
})

const repositoryOf = (org: OrgId, project: ProjectId): Watch<{ readonly provisioned: number }> => ({
  schema: Schema.Struct({ provisioned: Schema.Number }),
  cell: { kind: "project", org, project },
  area: "projects",
  key: project as unknown as InstanceKey,
})

const validSections = new Set(["general", "secrets", "machines", "code", "delete"])

const parseEnvScope = (raw: string): EnvScope =>
  raw === "Previews" ? "Previews" : raw === "Both" ? "Both" : "Production"

function SecretsSection({
  entries,
  canManage,
  busy,
  onSave,
  onRequestRemove,
}: {
  readonly entries: ReadonlyArray<SecretRow>
  readonly canManage: boolean
  readonly busy: boolean
  readonly onSave: (name: string, value: string, env: EnvScope) => Promise<boolean>
  readonly onRequestRemove: (row: SecretRow) => void
}) {
  const [name, setName] = useState("")
  const [val, setVal] = useState("")
  const [env, setEnv] = useState<EnvScope>("Production")

  return (
    <div className="flex flex-col gap-4 pt-2">
      <Card className="p-0">
        {entries.length === 0 ? (
          <EmptyState title="No secrets configured yet" />
        ) : (
          <Table aria-label="Environment secrets">
            <TableHeader>
              <TableRow>
                <TableHead>Name</TableHead>
                <TableHead>Environment</TableHead>
                <TableHead>Updated</TableHead>
                <TableHead className="text-right">Actions</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {entries.map((item) => (
                <TableRow key={`${item.name}-${item.env}`}>
                  <TableCell className="font-mono text-xs">{item.name}</TableCell>
                  <TableCell><Badge variant="neutral">{item.env}</Badge></TableCell>
                  <TableCell className="text-muted-foreground">{agoText(item.setMinutesAgo)} ago</TableCell>
                  <TableCell className="text-right">
                    {canManage ? (
                      <Button size="sm" variant="ghost" onClick={() => onRequestRemove(item)}>Remove</Button>
                    ) : null}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        )}
      </Card>
      {canManage ? (
        <Card>
          <CardTitle>Add secret (write-only)</CardTitle>
          <form
            className="grid grid-cols-1 gap-3 sm:grid-cols-3"
            onSubmit={(e) => {
              e.preventDefault()
              void onSave(name, val, env).then((ok) => {
                if (ok) {
                  setName("")
                  setVal("")
                }
              })
            }}
          >
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="secret-name">Name</Label>
              <Input id="secret-name" placeholder="STRIPE_SECRET_KEY" value={name} onChange={(e) => setName(e.target.value)} className="font-mono" />
            </div>
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="secret-value">Value</Label>
              <Input id="secret-value" type="password" value={val} onChange={(e) => setVal(e.target.value)} className="font-mono" />
            </div>
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="secret-env">Environment</Label>
              <Select id="secret-env" value={env} onValueChange={(v) => setEnv(parseEnvScope(v))}>
                <SelectOption value="Production">Production</SelectOption>
                <SelectOption value="Previews">Previews</SelectOption>
                <SelectOption value="Both">Both</SelectOption>
              </Select>
            </div>
            <div className="sm:col-span-3">
              <Button type="submit" disabled={busy} loading={busy}>Save secret</Button>
            </div>
          </form>
        </Card>
      ) : (
        <Alert variant="info">Only Owners and Admins manage project secrets.</Alert>
      )}
    </div>
  )
}

function MachinesSection({
  containers,
  sweeps,
  cacheHitPercent,
  canBuild,
  onSleep,
  onDelete,
  onWake,
}: {
  readonly containers: ReadonlyArray<ContainerRow>
  readonly sweeps: ReadonlyArray<SweepRow>
  readonly cacheHitPercent: number
  readonly canBuild: boolean
  readonly onSleep: (id: string) => void
  readonly onDelete: (id: string) => void
  readonly onWake: (id: string) => void
}) {
  const awake = containers.filter((c) => c.state !== "hibernated")
  const asleep = containers.filter((c) => c.state === "hibernated")
  const warmSpares = awake.filter((c) => c.role === "Warm spare").length
  const totalSaved = sweeps.reduce((sum, entry) => sum + entry.savedCents, 0)

  return (
    <div className="flex flex-col gap-4 pt-2">
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <Card className="gap-1 p-4">
          <span className="text-xs text-muted-foreground">Awake machines</span>
          <strong className="text-2xl tabular-nums">{awake.length}</strong>
          <span className="text-xs text-muted-foreground">{warmSpares} warm spare ready</span>
        </Card>
        <Card className="gap-1 p-4">
          <span className="text-xs text-muted-foreground">Cache hit rate</span>
          <strong className="text-2xl tabular-nums">{cacheHitPercent}%</strong>
        </Card>
        <Card className="gap-1 p-4">
          <span className="text-xs text-muted-foreground">Cleaned-up savings</span>
          <strong className="text-2xl text-ok tabular-nums">{usd(totalSaved)}</strong>
        </Card>
      </div>
      <Card className="p-0">
        {awake.length === 0 ? (
          <EmptyState title="No awake machines" />
        ) : (
          <Table aria-label="Awake machines">
            <TableHeader>
              <TableRow>
                <TableHead>Machine</TableHead>
                <TableHead>State</TableHead>
                <TableHead className="text-right">Per hour</TableHead>
                <TableHead className="text-right">Actions</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {awake.map((box) => (
                <TableRow key={box.id}>
                  <TableCell>
                    <div className="flex flex-col">
                      <span className="font-medium">{box.role}</span>
                      <span className="font-mono text-xs text-muted-foreground">{box.id} · {box.size}</span>
                    </div>
                  </TableCell>
                  <TableCell><Badge variant={box.state === "busy" ? "info" : "success"} dot>{box.state}</Badge></TableCell>
                  <TableCell className="text-right tabular-nums">{usd(box.rateCentsPerHour)}</TableCell>
                  <TableCell className="text-right">
                    {canBuild && box.role !== "Warm spare" && box.state === "ready" ? (
                      <div className="flex justify-end gap-1">
                        <Button size="sm" variant="ghost" onClick={() => onSleep(box.id)}>Sleep now</Button>
                        <Button size="sm" variant="ghost" onClick={() => onDelete(box.id)}>Delete</Button>
                      </div>
                    ) : null}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        )}
      </Card>
      {asleep.length > 0 ? (
        <Disclosure summary={`Asleep, free (${asleep.length})`}>
          <Card className="divide-y divide-border p-0">
            {asleep.map((box) => (
              <div key={box.id} className="flex items-center justify-between gap-3 px-4 py-3 text-sm">
                <div className="flex flex-col">
                  <span className="font-medium">{box.role}</span>
                  <span className="font-mono text-xs text-muted-foreground">{box.id}</span>
                </div>
                {canBuild ? <Button size="sm" variant="ghost" onClick={() => onWake(box.id)}>Wake</Button> : null}
              </div>
            ))}
          </Card>
        </Disclosure>
      ) : null}
      {sweeps.length > 0 ? (
        <Disclosure summary={`Cleaned up (${sweeps.length})`}>
          <Card className="divide-y divide-border p-0">
            {sweeps.map((entry) => (
              <div key={entry.id} className="flex items-center justify-between gap-3 px-4 py-2.5 text-sm">
                <span>{entry.what}</span>
                <span className="text-ok tabular-nums">{usd(entry.savedCents)}</span>
              </div>
            ))}
          </Card>
        </Disclosure>
      ) : null}
    </div>
  )
}

export function SettingsScreen({ where }: { readonly where: Where }) {
  const { toast } = useToast()
  const role = where.orgFrame?.role
  const canBuild = may(role, "build")
  const canManage = may(role, "manage")
  const project = where.project
  const projectId = (project?.id ?? where.route.params.project ?? "") as ProjectId
  const live = valueOf(useFrame(where.runtime, projectId ? settingsOf(where.org, projectId) : undefined, "missing"))
  const rawSection = where.route.params.section ?? "general"
  const repo = valueOf(useFrame(where.runtime, projectId && rawSection === "code" ? repositoryOf(where.org, projectId) : undefined))


  const activeSection = validSections.has(rawSection) ? rawSection : "general"

  const [nameDraft, setNameDraft] = useState(project?.name ?? projectId)
  const [autoMergeOverride, setAutoMergeOverride] = useState<boolean | undefined>(undefined)
  const [maxParallelOverride, setMaxParallelOverride] = useState<number | undefined>(undefined)
  const [localSecrets, setLocalSecrets] = useState<ReadonlyArray<SecretRow> | undefined>(undefined)
  const [removeSecretTarget, setRemoveSecretTarget] = useState<SecretRow | undefined>(undefined)
  const [localContainers, setLocalContainers] = useState<ReadonlyArray<ContainerRow> | undefined>(undefined)
  const [githubSyncOverride, setGithubSyncOverride] = useState<boolean | undefined>(undefined)
  const [githubRepo, setGithubRepo] = useState(live?.githubRepo ?? "")
  const [exportArchive, setExportArchive] = useState<string | undefined>(undefined)
  const [deleteOpen, setDeleteOpen] = useState(false)
  const [deletedOverride, setDeletedOverride] = useState<boolean | undefined>(undefined)
  const [busy, setBusy] = useState(false)

  const autoMerge = autoMergeOverride ?? live?.autoMerge ?? false
  const maxParallel = maxParallelOverride ?? live?.maxParallel ?? 8
  const secrets = localSecrets ?? live?.secrets ?? []
  const containers = localContainers ?? live?.containers ?? []
  const sweeps = live?.sweeps ?? []
  const cloneUrl = live?.cloneUrl ?? (repo !== undefined && repo.provisioned > 0
    ? `${window.location.origin}/git/${encodeURIComponent(where.org)}/${encodeURIComponent(projectId)}.git`
    : undefined)
  const githubSync = githubSyncOverride ?? live?.githubSync ?? false
  const isDeleted = deletedOverride ?? (live?.deletedDaysLeft !== undefined)

  const runTool = async (tool: string, input: Record<string, unknown>, message: string, after?: () => void): Promise<boolean> => {
    setBusy(true)
    const outcome = await attempt(where.runtime, callTool(tool, { org: where.org, project: projectId, ...input }))
    setBusy(false)
    if (outcome.kind === "failed" || outcome.value.kind === "refused") {
      toast({ title: "Could not save change", variant: "danger" })
      return false
    }
    after?.()
    toast({ title: message, variant: "success" })
    return true
  }

  const saveSecret = async (rawName: string, rawVal: string, env: EnvScope) => {
    const clean = rawName.trim().toUpperCase().replace(/[^A-Z0-9]+/g, "_")
    if (!clean || !rawVal) {
      toast({ title: "A secret needs both a name and a value", variant: "warning" })
      return false
    }
    const tool = env === "Production" ? "hosting_setProductionSecret" : "hosting_setPreviewSecret"
    return runTool(tool, { name: clean, value: rawVal, env }, `Set ${clean} for ${env}`, () => {
      setLocalSecrets([...secrets.filter((s) => !(s.name === clean && s.env === env)), { name: clean, env, setMinutesAgo: 0 }])
    })
  }

  return (
    <div className="mx-auto flex w-full max-w-4xl flex-col gap-6">
      {isDeleted ? (
        <Alert variant="warn">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span>This project is scheduled for deletion in {live?.deletedDaysLeft ?? 30} days.</span>
            {canManage ? (
              <Button size="sm" disabled={busy} onClick={() => void runTool("projects_restore", {}, "Project restored", () => setDeletedOverride(false))}>
                Restore project
              </Button>
            ) : null}
          </div>
        </Alert>
      ) : null}

      <Tabs value={activeSection} onValueChange={(next) => navigate(to.settings(where.org, projectId, next))}>
        <TabsList aria-label="Project settings sections">
          <TabsTrigger value="general">General</TabsTrigger>
          <TabsTrigger value="secrets">Secrets</TabsTrigger>
          <TabsTrigger value="machines">Machines</TabsTrigger>
          <TabsTrigger value="code">Code</TabsTrigger>
          {canManage ? <TabsTrigger value="delete">Delete</TabsTrigger> : null}
        </TabsList>

        <TabsContent value="general" className="pt-2">
          <Card className="gap-5">
            <form
              className="flex flex-wrap items-end gap-3"
              onSubmit={(e) => {
                e.preventDefault()
                const trimmed = nameDraft.trim()
                if (trimmed) void runTool("projects_rename", { name: trimmed }, `Renamed project to ${trimmed}`)
              }}
            >
              <div className="flex min-w-48 flex-1 flex-col gap-1.5">
                <Label htmlFor="settings-project-name">Project name</Label>
                <Input id="settings-project-name" value={nameDraft} disabled={!canBuild} onChange={(e) => setNameDraft(e.target.value)} />
              </div>
              {canBuild ? <Button type="submit" disabled={busy}>Save name</Button> : null}
            </form>
            <div className="flex items-center justify-between gap-4 border-t border-border pt-4">
              <div className="flex flex-col gap-0.5">
                <Label htmlFor="settings-auto-merge">Merge when checks pass</Label>
                <span className="text-xs text-muted-foreground">Automatically merges reviewed threads once all checks succeed.</span>
              </div>
              <Switch
                id="settings-auto-merge"
                checked={autoMerge && !githubSync}
                disabled={!canBuild || githubSync || busy}
                onCheckedChange={(checked) => void runTool("chat_setAutoMerge", { enabled: checked }, checked ? "Auto-merge turned on" : "Auto-merge turned off", () => setAutoMergeOverride(checked))}
              />
            </div>
            <div className="flex items-center justify-between gap-4 border-t border-border pt-4">
              <Label htmlFor="settings-parallel">Threads at once</Label>
              <Select
                id="settings-parallel"
                value={String(maxParallel)}
                disabled={!canBuild || busy}
                onValueChange={(value) => {
                  const next = Number(value)
                  void runTool("swarm_setAutoMerge", { maxParallel: next }, `Max parallel threads set to ${next}`, () => setMaxParallelOverride(next))
                }}
                className="w-28"
              >
                {[1, 2, 4, 8, 12, 16].map((n) => <SelectOption key={n} value={String(n)}>{n}</SelectOption>)}
              </Select>
            </div>
          </Card>
        </TabsContent>

        <TabsContent value="secrets">
          <SecretsSection entries={secrets} canManage={canManage} busy={busy} onSave={saveSecret} onRequestRemove={setRemoveSecretTarget} />
        </TabsContent>

        <TabsContent value="machines">
          <MachinesSection
            containers={containers}
            sweeps={sweeps}
            cacheHitPercent={live?.cacheHitPercent ?? 92}
            canBuild={canBuild}
            onSleep={(id) => void runTool("containers_hibernate", { container: id }, `${id} put to sleep`, () => setLocalContainers(containers.map((c) => (c.id === id ? { ...c, state: "hibernated", rateCentsPerHour: 0 } : c))))}
            onDelete={(id) => void runTool("containers_destroy", { container: id }, `Deleted ${id}`, () => setLocalContainers(containers.filter((c) => c.id !== id)))}
            onWake={(id) => void runTool("containers_wake", { container: id }, `Woke ${id}`, () => setLocalContainers(containers.map((c) => (c.id === id ? { ...c, state: "ready" } : c))))}
          />
        </TabsContent>

        <TabsContent value="code" className="flex flex-col gap-4 pt-2">
          {cloneUrl
            ? <CodeBlock code={`git clone ${cloneUrl}`} filename="Clone repository" copyable />
            : <span role="status">Setting up repository…</span>}
          <Card className="gap-4">
            <div className="flex items-center justify-between gap-4">
              <div className="flex flex-col gap-0.5">
                <Label htmlFor="settings-github-sync">Sync to GitHub</Label>
                <span className="text-xs text-muted-foreground">Mirror commits and review changes in GitHub pull requests.</span>
              </div>
              <Switch
                id="settings-github-sync"
                checked={githubSync}
                disabled={!canBuild || busy}
                onCheckedChange={(checked) => void runTool(checked ? "projects_startMirror" : "projects_stopMirror", { repo: githubRepo.trim() || undefined }, checked ? "GitHub sync enabled" : "GitHub sync paused", () => setGithubSyncOverride(checked))}
              />
            </div>
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="settings-github-repo">GitHub repository</Label>
              <Input id="settings-github-repo" placeholder="acme/harbor" value={githubRepo} disabled={!canBuild} onChange={(e) => setGithubRepo(e.target.value)} className="font-mono" />
            </div>
          </Card>
          <Card className="gap-3">
            <div className="flex items-center justify-between gap-3">
              <div className="flex flex-col gap-0.5">
                <CardTitle>Export archive</CardTitle>
                <span className="text-xs text-muted-foreground">Download your repository and deploy directly to your own Cloudflare account.</span>
              </div>
              {canBuild ? (
                <Button size="sm" variant="outline" disabled={busy} onClick={() => void runTool("projects_exportProject", {}, "Export archive ready", () => setExportArchive(`${projectId}-export.tar.gz`))}>
                  Export
                </Button>
              ) : null}
            </div>
            {exportArchive ? (
              <div className="flex flex-col gap-2 pt-2">
                <Badge variant="success" dot className="w-fit">{exportArchive}</Badge>
                <CodeBlock code="pnpm cli deploy" copyable />
              </div>
            ) : null}
          </Card>
        </TabsContent>

        {canManage ? (
          <TabsContent value="delete" className="pt-2">
            <Card className="gap-3">
              <CardTitle>Delete {project?.name ?? projectId}</CardTitle>
              <p className="text-sm text-muted-foreground">Production stops and the project moves to deleted. You can restore it for 30 days.</p>
              <div>
                <Button variant="destructive" disabled={busy || isDeleted} onClick={() => setDeleteOpen(true)}>Delete project</Button>
              </div>
            </Card>
          </TabsContent>
        ) : null}
      </Tabs>

      <Dialog open={removeSecretTarget !== undefined} onOpenChange={(open) => { if (!open) setRemoveSecretTarget(undefined) }}>
        <DialogContent>
          <DialogTitle>Remove {removeSecretTarget?.name ?? "secret"}</DialogTitle>
          <p className="text-sm text-muted-foreground">The next deploy runs without this secret.</p>
          <CardFooter>
            <DialogClose asChild><Button variant="ghost">Keep</Button></DialogClose>
            <Button
              variant="destructive"
              disabled={busy}
              onClick={() => {
                if (!removeSecretTarget) return
                const target = removeSecretTarget
                void runTool("hosting_removeSecret", { name: target.name, env: target.env }, `Removed ${target.name}`, () => {
                  setLocalSecrets(secrets.filter((s) => !(s.name === target.name && s.env === target.env)))
                  setRemoveSecretTarget(undefined)
                })
              }}
            >
              Remove
            </Button>
          </CardFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={deleteOpen} onOpenChange={setDeleteOpen}>
        <DialogContent>
          <DialogTitle>Delete {project?.name ?? projectId}?</DialogTitle>
          <p className="text-sm text-muted-foreground">Data, domains, and secrets are kept for 30 days so an Owner or Admin can restore it.</p>
          <CardFooter>
            <DialogClose asChild><Button variant="ghost">Cancel</Button></DialogClose>
            <Button
              variant="destructive"
              disabled={busy}
              onClick={() => void runTool("projects_remove", {}, "Project deleted. Restore within 30 days.", () => {
                setDeletedOverride(true)
                setDeleteOpen(false)
              })}
            >
              Delete project
            </Button>
          </CardFooter>
        </DialogContent>
      </Dialog>
    </div>
  )
}
