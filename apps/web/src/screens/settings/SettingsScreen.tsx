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
import nativeWorkflow from "@repo/native/slop-native.json" with { type: "json" }
import checksWorkflow from "@vc/checks/slop-checks.json" with { type: "json" }
import { type AskId, cellName, type IdemKey, ids, type InstanceKey, type OrgId, type ProjectId } from "@vc/kit"
import { Schema } from "effect"
import { useState } from "react"
import { type Watch, watched } from "../../frames.vibe"
import { Link } from "../../Link.tsx"
import { refreshLive, useLive } from "../../live.ts"
import { navigate } from "../../location.ts"
import { points } from "../../money.ts"
import { attempt } from "../../run.ts"
import { hasPasskey, registerPasskey, verifyStepUp } from "../../session.vibe"
import { may } from "../../shell/may.ts"
import { to, type Where } from "../../shell/where.ts"
import { connectGitHub, launchTool } from "../../transport.vibe"
import { RemoveWithPasskey } from "../approve/RemoveWithPasskey.tsx"
import { releaseAsk } from "../ship/release.vibe"
import { SourceHistoryPanel } from "./SourceHistoryPanel.tsx"

const workflows = [
  { name: "slop-checks.yml", source: checksWorkflow },
  { name: "slop-native.yml", source: nativeWorkflow },
].map(({ name, source }) => ({ name, href: "data:application/yaml;charset=utf-8," + encodeURIComponent(source.join("\n")) }))

const SecretNames = Schema.Struct({
  productionSecrets: Schema.Array(Schema.String),
  previewSecrets: Schema.Array(Schema.String),
})
const recorded = Schema.is(Schema.Struct({ name: Schema.String, environment: Schema.Literals(["production", "preview"]), declared: Schema.Literal(true) }))
const removed = Schema.is(Schema.Struct({ name: Schema.String, place: Schema.Literals(["InProduction", "InPreview", "InBoth"]), removed: Schema.Literal(true) }))
const environments = {
  Production: { tool: "hosting_setProductionSecret", environment: "production", place: "InProduction" },
  Preview: { tool: "hosting_setPreviewSecret", environment: "preview", place: "InPreview" },
} as const

type Environment = keyof typeof environments
type SecretAction = { readonly name: string; readonly env: Environment; readonly kind: "set" | "remove"; readonly idem: IdemKey }
type SecretStep = SecretAction & ({ readonly stage: "request" } | { readonly stage: "enroll" | "passkey"; readonly ask: AskId })

const ContainerSchema = Schema.Struct({
  id: Schema.String,
  role: Schema.String,
  size: Schema.String,
  state: Schema.Literals(["busy", "ready", "hibernated"]),
  rateCentsPerHour: Schema.optional(Schema.Number),
  idleMinutes: Schema.optional(Schema.Number),
})

const SweepSchema = Schema.Struct({
  id: Schema.String,
  what: Schema.String,
  savedCents: Schema.optional(Schema.Number),
  minutesAgo: Schema.Number,
})

const SettingsFrameSchema = Schema.Struct({
  phase: Schema.Literals(["Absent", "Provisioning", "Active", "Deleted", "Purged"]),
  name: Schema.String,
  provisioned: Schema.Int,
  mirrored: Schema.Boolean,
  cloneUrl: Schema.optional(Schema.String),
  githubRepo: Schema.optional(Schema.String),
  githubCI: Schema.optional(Schema.Boolean),
  nativeCI: Schema.optional(Schema.Boolean),
  environment: Schema.optional(Schema.String),
  publisherKey: Schema.optional(Schema.String),
  cacheHitPercent: Schema.optional(Schema.Number.check(Schema.isBetween({ minimum: 0, maximum: 100 }))),
  containers: Schema.optional(Schema.Array(ContainerSchema)),
  sweeps: Schema.optional(Schema.Array(SweepSchema)),
})

type ContainerRow = Schema.Schema.Type<typeof ContainerSchema>
type SweepRow = Schema.Schema.Type<typeof SweepSchema>
type SettingsFrame = Schema.Schema.Type<typeof SettingsFrameSchema>

const settingsOf = (org: OrgId, project: ProjectId): Watch<SettingsFrame> => ({
  schema: SettingsFrameSchema,
  cell: { kind: "project", org, project },
  area: "projects",
  key: project as unknown as InstanceKey,
})

const validSections = new Set(["general", "secrets", "machines", "code", "history", "delete"])

function SecretsSection({ where, project }: { readonly where: Where; readonly project: ProjectId }) {
  const cell = { kind: "project", org: where.org, project } as const
  const key = `secret-names/${cellName(cell)}`
  const frame = useLive(where.runtime, key, () =>
    watched({ schema: SecretNames, cell, area: "hosting", key: "" as InstanceKey }))
  if (frame.kind === "waiting") return <p role="status">Loading secret names…</p>
  if (frame.kind === "failed") return <Alert variant="warn">Could not load secret names. <Button size="sm" variant="outline" onClick={() => refreshLive(where.runtime, key)}>Retry</Button></Alert>
  return <SecretEditor where={where} project={project} names={frame.value} />
}

function SecretEditor({ where, project, names }: { readonly where: Where; readonly project: ProjectId; readonly names: typeof SecretNames.Type }) {
  const { toast } = useToast()
  const [step, setStep] = useState<SecretStep>()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string>()
  const entries = [
    ...names.productionSecrets.map((name) => ({ name, env: "Production" as const })),
    ...names.previewSecrets.map((name) => ({ name, env: "Preview" as const })),
  ]

  const clear = () => {
    setStep(undefined)
    setError(undefined)
  }

  const submit = async (action: SecretStep, element: HTMLElement) => {
    if (busy) return
    setBusy(true)
    setError(undefined)
    setStep(action)
    try {
      if (action.stage === "enroll") {
        const enrolled = await attempt(where.runtime, registerPasskey(where.viewer.id))
        if (enrolled.kind === "ok") setStep({ ...action, stage: "passkey" })
        else setError("Could not add your passkey. Try again.")
        return
      }
      if (action.stage === "passkey") {
        const verified = await attempt(where.runtime, verifyStepUp({ ask: action.ask, person: where.viewer.id }))
        if (verified.kind === "failed") return setError("Passkey verification failed. Try again.")
      }
      if (!element.isConnected) return
      const { name, env, kind, idem } = action
      const { tool, environment, place } = environments[env]
      const input = { org: where.org, project, name }
      const outcome = await attempt(where.runtime, launchTool(where.viewer.id, kind === "set" ? tool : "hosting_removeSecret",
        kind === "set" ? { ...input, value: "" } : { ...input, place }, idem,
        action.stage === "passkey" ? { kind: "approved", ask: action.ask } : { kind: "inline" }))
      if (!element.isConnected) return
      const reply = outcome.kind === "ok" ? outcome.value : undefined
      if (reply?.kind === "refused" && reply.why.kind === "NeedsBrowser" && typeof reply.why.url === "string") {
        const ask = releaseAsk(reply.why.url)
        const cell = cellName({ kind: "project", org: where.org, project })
        if (ask && reply.why.url === `/approve/${ask}?${new URLSearchParams({ cell }).toString()}`) {
          const held = await attempt(where.runtime, hasPasskey(where.viewer.id))
          if (held.kind === "ok") {
            setStep({ ...action, stage: held.value ? "passkey" : "enroll", ask })
            return
          }
        }
      }
      if (action.stage === "passkey" && reply?.kind === "done" && Number.isSafeInteger(reply.seq) && reply.seq > 0) {
        const receipt = reply.value
        if (kind === "set" ? recorded(receipt) && receipt.name === name && receipt.environment === environment
          : removed(receipt) && receipt.name === name && receipt.place === place) {
          clear()
          toast({ title: `${kind === "set" ? "Recorded" : "Removed"} secret name · ${env}`, variant: "success" })
          return
        }
      }
      setError("Could not confirm the secret change. Check the names before trying again.")
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="flex flex-col gap-4 pt-2">
      <Alert variant="info">Record names only. Never paste a secret value here. Your live app and previews stay unchanged.</Alert>
      <Card className="p-0">
        {entries.length === 0 ? <EmptyState title="No secret names recorded" /> : (
          <Table aria-label="Environment secrets">
            <TableHeader>
              <TableRow>
                <TableHead>Name</TableHead>
                <TableHead>Environment</TableHead>
                <TableHead className="text-right">Actions</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {entries.map((entry) => (
                <TableRow key={`${entry.env}/${entry.name}`}>
                  <TableCell className="font-mono text-xs">{entry.name}</TableCell>
                  <TableCell><Badge variant="neutral">{entry.env}</Badge></TableCell>
                  <TableCell className="text-right">
                    <Button data-story='spec/hosting/index.md, "Story: Keep secrets in their environment"' data-quint="removeSecret" size="sm" variant="ghost" disabled={!!step} onClick={() => setStep({ ...entry, kind: "remove", stage: "request", idem: ids.make("IdemKey") })}>Remove</Button>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        )}
      </Card>
      <Card>
        <CardTitle>Declare a secret name</CardTitle>
        <form
          data-story='spec/hosting/index.md, "Story: Keep secrets in their environment"'
          className="grid grid-cols-1 gap-3 sm:grid-cols-2"
          autoComplete="off"
          onSubmit={(e) => {
            e.preventDefault()
            if (step || busy) return
            const form = e.currentTarget
            const data = new FormData(form)
            const name = data.get("name")
            const env = data.get("env")
            if (typeof name !== "string" || !name.trim() || (env !== "Production" && env !== "Preview")) return
            if (entries.some((entry) => entry.env === env && entry.name === name.trim())) {
              toast({ title: `Already recorded in ${env}` })
              return
            }
            form.reset()
            void submit({ kind: "set", name: name.trim(), env, stage: "request", idem: ids.make("IdemKey") }, form)
          }}
        >
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="secret-name">Name</Label>
            <Input id="secret-name" name="name" required pattern="[a-zA-Z_][a-zA-Z0-9_]*" placeholder="API_KEY" disabled={!!step} className="font-mono" />
          </div>
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="secret-env">Environment</Label>
            <Select id="secret-env" name="env" disabled={!!step}>
              <SelectOption data-story='spec/hosting/index.md, "Story: Keep secrets in their environment"' data-quint="setProductionSecret" value="Production">Production</SelectOption>
              <SelectOption data-story='spec/hosting/index.md, "Story: Keep secrets in their environment"' data-quint="setPreviewSecret" value="Preview">Preview</SelectOption>
            </Select>
          </div>
          <div className="sm:col-span-2">
            <Button type="submit" disabled={!!step}>Declare secret name</Button>
          </div>
        </form>
      </Card>
      <Dialog open={!!step} onOpenChange={(open) => { if (!open && !busy) clear() }}>
        <DialogContent>
          <DialogTitle>{step?.kind === "remove" ? "Remove" : "Save"} {step?.name} · {step?.env}</DialogTitle>
          <p className="text-sm text-muted-foreground">This changes the list of secret names only. Your live app and previews stay unchanged.</p>
          {step?.stage === "enroll" ? <p>Add a passkey first to confirm this change.</p> : null}
          {error ? <Alert variant="warn">{error}</Alert> : null}
          <CardFooter>
            <DialogClose asChild><Button variant="ghost" disabled={busy}>Cancel</Button></DialogClose>
            <Button
              variant={step?.kind === "remove" ? "destructive" : "primary"}
              disabled={busy}
              onClick={(event) => { if (step) void submit(step, event.currentTarget) }}
            >
              {step?.stage === "enroll" ? "Add a passkey" : step?.stage !== "passkey" ? "Continue to passkey" : step.kind === "remove" ? "Remove with passkey" : "Save with passkey"}
            </Button>
          </CardFooter>
        </DialogContent>
      </Dialog>
    </div>
  )
}

function MachinesSection({
  containers,
  sweeps,
  cacheHitPercent,
  canBuild,
  canSeeUsage,
  onSleep,
  onDelete,
  onWake,
}: {
  readonly containers: ReadonlyArray<ContainerRow> | undefined
  readonly sweeps: ReadonlyArray<SweepRow> | undefined
  readonly cacheHitPercent: number | undefined
  readonly canBuild: boolean
  readonly canSeeUsage: boolean
  readonly onSleep: (id: string) => void
  readonly onDelete: (id: string) => void
  readonly onWake: (id: string) => void
}) {
  const awake = containers?.filter((c) => c.state !== "hibernated") ?? []
  const asleep = containers?.filter((c) => c.state === "hibernated") ?? []
  const warmSpares = awake.filter((c) => c.role === "Warm spare").length
  const showRates = canSeeUsage && awake.some((box) => box.rateCentsPerHour !== undefined)
  const totalSaved = canSeeUsage && sweeps?.length
    ? sweeps.reduce<number | undefined>((sum, entry) => sum === undefined || entry.savedCents === undefined ? undefined : sum + entry.savedCents, 0)
    : undefined

  return (
    <div className="flex flex-col gap-4 pt-2">
      <dl className="flex flex-wrap gap-x-6 gap-y-2 text-sm tabular-nums empty:hidden">
        {containers ? (
          <div className="flex items-baseline gap-2">
            <dt>Awake machines</dt>
            <dd className="font-medium">{awake.length}</dd>
            {warmSpares > 0 ? <dd className="text-muted-foreground">{warmSpares} warm {warmSpares === 1 ? "spare" : "spares"} ready</dd> : null}
          </div>
        ) : null}
        {cacheHitPercent !== undefined ? (
          <div className="flex gap-2"><dt>Cache hit rate</dt><dd className="font-medium">{cacheHitPercent}%</dd></div>
        ) : null}
        {totalSaved !== undefined ? (
          <div className="flex gap-2"><dt>Cleaned-up savings</dt><dd className="font-medium">{points(totalSaved)}</dd></div>
        ) : null}
      </dl>
      <Card className="p-0">
        {awake.length === 0 ? (
          <EmptyState title={containers ? "No awake machines" : "Machine inventory unavailable"} />
        ) : (
          <Table aria-label="Awake machines">
            <TableHeader>
              <TableRow>
                <TableHead>Machine</TableHead>
                <TableHead>State</TableHead>
                {showRates ? <TableHead className="text-right">Per hour</TableHead> : null}
                {canBuild ? <TableHead className="text-right">Actions</TableHead> : null}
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
                  {showRates ? <TableCell className="text-right tabular-nums">{box.rateCentsPerHour === undefined ? "Unavailable" : points(box.rateCentsPerHour)}</TableCell> : null}
                  {canBuild ? (
                    <TableCell className="text-right">
                      {box.role !== "Warm spare" && box.state === "ready" ? (
                        <div className="flex justify-end gap-1">
                          <Button size="sm" variant="ghost" onClick={() => onSleep(box.id)}>Sleep now</Button>
                          <Button size="sm" variant="ghost" onClick={() => onDelete(box.id)}>Delete</Button>
                        </div>
                      ) : null}
                    </TableCell>
                  ) : null}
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
      {sweeps && sweeps.length > 0 ? (
        <Disclosure summary={`Cleaned up (${sweeps.length})`}>
          <Card className="divide-y divide-border p-0">
            {sweeps.map((entry) => (
              <div key={entry.id} className="flex items-center justify-between gap-3 px-4 py-2.5 text-sm">
                <span>{entry.what}</span>
                {canSeeUsage && entry.savedCents !== undefined ? <span className="text-ok tabular-nums">{points(entry.savedCents)}</span> : null}
              </div>
            ))}
          </Card>
        </Disclosure>
      ) : null}
    </div>
  )
}

const renamed = Schema.is(Schema.Struct({ phase: Schema.Literal("Active"), name: Schema.String }))

function DeleteProject({ where, project, name, active }: {
  readonly where: Where
  readonly project: ProjectId
  readonly name: string
  readonly active: boolean
}) {
  return (
    <Card className="gap-3">
      <CardTitle>Delete {name}</CardTitle>
      <p className="text-sm text-muted-foreground">Production stops and the project moves to Deleted. You can restore it for 30 days.</p>
      {active ? <Link className="text-sm underline" to={to.settings(where.org, project, "history")}>Export a copy before deleting</Link> : null}
      <RemoveWithPasskey where={where} name={name} active={active} target={{ kind: "project", project }} />
    </Card>
  )
}

export function SettingsScreen({ where }: { readonly where: Where }) {
  const { toast } = useToast()
  const role = where.orgFrame?.role
  const canBuild = may(role, "build")
  const canManage = may(role, "manage")
  const project = where.project
  const projectId = (project?.id ?? where.route.params.project ?? "") as ProjectId
  const settingsKey = `settings/${where.org}/${projectId}`
  const frame = useLive(where.runtime, settingsKey, () => watched(settingsOf(where.org, projectId)))
  const live = frame.kind === "value" ? frame.value : undefined
  const active = live?.phase === "Active"
  const projectName = live?.name || project?.name || projectId
  const rawSection = where.route.params.section ?? "general"
  const activeSection = validSections.has(rawSection) && (rawSection !== "delete" || canManage) ? rawSection : "general"

  const [nameDraft, setNameDraft] = useState<string>()
  const [localContainers, setLocalContainers] = useState<{ readonly source: SettingsFrame; readonly rows: ReadonlyArray<ContainerRow> }>()
  const [releaseEnvironment, setReleaseEnvironment] = useState<string>()
  const [publisherKey, setPublisherKey] = useState<string>()
  const environment = (releaseEnvironment ?? live?.environment ?? "").trim()
  const verificationKey = (publisherKey ?? live?.publisherKey ?? "").trim()
  const [githubRepo, setGithubRepo] = useState(live?.githubRepo ?? "")
  const [busy, setBusy] = useState(false)

  const containers = live && localContainers?.source === live ? localContainers.rows : live?.containers
  const updateContainers = (rows: ReadonlyArray<ContainerRow> | undefined) => {
    if (live && rows) setLocalContainers({ source: live, rows })
  }
  const hasMachines = containers !== undefined || live?.cacheHitPercent !== undefined || !!live?.sweeps?.length
  const cloneUrl = live?.cloneUrl && /^https:\/\/[a-zA-Z0-9.-]+(:\d+)?\/[a-zA-Z0-9_/-]+\.git$/.test(live.cloneUrl)
    ? live.cloneUrl
    : live !== undefined && live.provisioned > 0
      ? `${window.location.origin}/git/${encodeURIComponent(where.org)}/${encodeURIComponent(projectId)}.git`
      : undefined
  const githubSync = live?.mirrored ?? false
  const newName = nameDraft?.trim()
  const canRename = active && canBuild && !busy && !!newName && newName !== projectName

  const connect = async () => {
    setBusy(true)
    const result = await attempt(where.runtime, connectGitHub(where.viewer.id, where.org, projectId, githubRepo.trim()))
    setBusy(false)
    if (result.kind === "failed") toast({ title: "GitHub setup could not start", description: result.error, variant: "danger" })
  }

  const rename = async () => {
    if (!canRename) return
    setBusy(true)
    const result = await attempt(where.runtime, launchTool(where.viewer.id, "projects_rename", { org: where.org, project: projectId, newName }, ids.make("IdemKey")))
    setBusy(false)
    if (result.kind !== "ok" || result.value.kind !== "done" || !renamed(result.value.value) || result.value.value.name !== newName) {
      toast({ title: "Could not confirm the new project name", variant: "danger" })
      return
    }
    setNameDraft(undefined)
    toast({ title: `Renamed project to ${newName}`, variant: "success" })
  }

  const runTool = async (tool: string, input: Record<string, unknown>, message: string, after?: () => void): Promise<boolean> => {
    setBusy(true)
    const outcome = await attempt(where.runtime, launchTool(where.viewer.id, tool, { org: where.org, project: projectId, ...input }))
    setBusy(false)
    if (outcome.kind === "failed" || outcome.value.kind !== "done") {
      const reply = outcome.kind === "ok" ? outcome.value : undefined
      toast({ title: reply?.kind === "refused" && reply.why.kind === "NotAnInput" ? reply.why.issues : "Could not save change", variant: "danger" })
      return false
    }
    after?.()
    toast({ title: message, variant: "success" })
    return true
  }

  return (
    <div className="mx-auto flex w-full max-w-4xl flex-col gap-6">
      {frame.kind === "failed" ? <Alert variant="warn">Could not load this project. <Button size="sm" variant="outline" onClick={() => refreshLive(where.runtime, settingsKey)}>Retry</Button></Alert> : null}
      {live?.phase === "Deleted" ? <Alert variant="warn">This project is in Deleted. <Link className="underline" to={to.org(where.org)}>Open Projects</Link>{canManage ? " to restore it." : "."}</Alert> : null}

      <Tabs value={activeSection} onValueChange={(next) => navigate(to.settings(where.org, projectId, next))}>
        <TabsList aria-label="Project settings sections">
          <TabsTrigger value="general">General</TabsTrigger>
          {canManage || activeSection === "secrets" ? <TabsTrigger value="secrets">Secrets</TabsTrigger> : null}
          {hasMachines || activeSection === "machines" ? <TabsTrigger value="machines">Machines</TabsTrigger> : null}
          <TabsTrigger value="code">Code</TabsTrigger>
          <TabsTrigger value="history">History</TabsTrigger>
          {canManage ? <TabsTrigger value="delete">Delete</TabsTrigger> : null}
        </TabsList>

        <TabsContent value="general" className="pt-2">
          <Card className="gap-5">
            <form
              className="flex flex-wrap items-end gap-3"
              onSubmit={(e) => {
                e.preventDefault()
                void rename()
              }}
            >
              <div className="flex min-w-48 flex-1 flex-col gap-1.5">
                <Label htmlFor="settings-project-name">Project name</Label>
                <Input id="settings-project-name" value={nameDraft ?? projectName} disabled={!canBuild || busy || !active} onChange={(e) => setNameDraft(e.target.value)} />
              </div>
              {canBuild ? <Button type="submit" disabled={!canRename}>Rename</Button> : null}
            </form>
          </Card>
        </TabsContent>

        <TabsContent value="secrets">
          {!canManage ? <Alert variant="info">Only Owners and Admins manage project secrets.</Alert>
            : active && where.orgFrame?.phase === "Active" && !where.orgFrame.suspended
              ? <SecretsSection key={`${where.viewer.id}/${where.org}/${projectId}`} where={where} project={projectId} />
              : <Alert variant="info">Secret management requires an active project and organization.</Alert>}
        </TabsContent>

        <TabsContent value="machines">
          {frame.kind === "waiting" ? <p role="status">Loading machines…</p> : !live ? null : !hasMachines ? (
            <EmptyState title="Machine activity unavailable">
              {canBuild ? <Link to={to.chat(where.org, projectId)}>Open project chat</Link> : null}
            </EmptyState>
          ) : (
            <MachinesSection
              containers={containers}
              sweeps={live.sweeps}
              cacheHitPercent={live.cacheHitPercent}
              canBuild={canBuild && active && !busy}
              canSeeUsage={may(role, "billing")}
              onSleep={(id) => void runTool("containers_hibernate", { container: id }, `${id} put to sleep`, () => updateContainers(containers?.map((c) => (c.id === id ? { ...c, state: "hibernated" } : c))))}
              onDelete={(id) => void runTool("containers_destroy", { container: id }, `Deleted ${id}`, () => updateContainers(containers?.filter((c) => c.id !== id)))}
              onWake={(id) => void runTool("containers_wake", { container: id }, `Woke ${id}`, () => updateContainers(containers?.map((c) => (c.id === id ? { ...c, state: "ready" } : c))))}
            />
          )}
        </TabsContent>

        <TabsContent value="code" className="flex flex-col gap-4 pt-2">
          {canBuild || role === "Billing" ? cloneUrl
            ? <CodeBlock code={`slop login --url ${window.location.origin}\ngit clone ${cloneUrl} --config credential.helper= --config 'credential.helper=!slop git-credential'`} filename="Clone repository" copyable />
            : <span role="status">Setting up repository…</span> : <Alert variant="info">You need clone access to view source history.</Alert>}
          {active && canBuild ? <Link className="self-start text-sm underline" to={to.settings(where.org, projectId, "history")}>View history and export</Link> : null}
          {canBuild ? (
            <Card className="gap-4">
              <div className="flex items-center justify-between gap-4">
                <div className="flex flex-col gap-0.5">
                  <Label htmlFor="settings-github-sync">Sync to GitHub</Label>
                  <span className="text-xs text-muted-foreground">Connect a new or empty private repository. Slop copies every branch and tag, then GitHub owns main. Signed pushes sync back automatically.</span>
                </div>
                {githubSync ? <Button disabled={!active || busy} variant="outline" onClick={() => void runTool("projects_stopMirror", {}, "Slop is the source of truth")}>Move back to Slop</Button>
                  : <Button id="settings-github-sync" disabled={!active || busy || !githubRepo.trim()} onClick={() => void connect()}>Connect GitHub App</Button>}
              </div>
              {githubSync && live?.githubRepo && /^[a-zA-Z0-9-]+\/[a-zA-Z0-9_.-]+$/.test(live.githubRepo) ? (
                <a className="self-start text-sm underline" href={`https://github.com/${live.githubRepo}/pulls`} target="_blank" rel="noreferrer">Review on GitHub</a>
              ) : null}
              <div className="flex flex-col gap-1.5">
                <Label htmlFor="settings-github-repo">GitHub repository</Label>
                <Input id="settings-github-repo" placeholder="acme/harbor" value={githubSync ? live?.githubRepo ?? githubRepo : githubRepo} disabled={!active || githubSync || busy} onChange={(e) => setGithubRepo(e.target.value)} className="font-mono" />
              </div>
              <div className="flex flex-col gap-3 border-t pt-4">
                <div>
                  <h3 className="font-medium">Builds and checks</h3>
                  <p className="text-sm text-muted-foreground">{live?.githubCI
                    ? "GitHub Actions runs checks for new commits. GitHub may bill for runner time. Slop charges 0 points for these runs."
                    : "Slop runs checks and builds using workspace points. Paid work pauses when you run out or reach a cap."}</p>
                </div>
                {githubSync ? (
                  <>
                    <p className="text-sm">{live?.nativeCI ? "GitHub builds for iOS, Android, macOS, Windows and Linux." :
                      live?.githubCI ? "Native builds are paused until a protected release environment is connected." : "GitHub manages reviews and merges."}</p>
                    {canManage ? (
                      <>
                        <details className="group">
                          <summary className="cursor-pointer text-sm font-medium">{live?.githubCI ? "Configure GitHub Actions" : "Use GitHub Actions"}</summary>
                          <div className="mt-3 flex flex-col gap-3 text-sm">
                            <p>Commit <code>slop-checks.yml</code> to <code>.github/workflows/</code> on main and enable GitHub Actions. Add <code>slop-native.yml</code> for native builds.</p>
                            <div className="flex flex-wrap gap-2">
                              {workflows.map(({ name, href }) => (
                                <Button key={name} asChild variant="outline" size="sm"><a href={href} download={name}>Download {name}</a></Button>
                              ))}
                            </div>
                            <p>For native builds, configure the publisher secrets and require reviewers on the GitHub release environment. Leave both fields empty for checks only.</p>
                            <Label htmlFor="ci-environment">GitHub release environment</Label>
                            <Input id="ci-environment" autoComplete="off" value={releaseEnvironment ?? live?.environment ?? ""} onChange={(e) => setReleaseEnvironment(e.target.value)} />
                            <Label htmlFor="ci-key">Ed25519 public key in base64</Label>
                            <Input id="ci-key" autoComplete="off" value={publisherKey ?? live?.publisherKey ?? ""} onChange={(e) => setPublisherKey(e.target.value)} />
                            <Button className="self-start" disabled={busy || !active || !!environment !== !!verificationKey} onClick={() => void runTool("projects_chooseRunner", {
                              githubCI: true, ...(environment ? { environment, publisherKey: verificationKey } : {}),
                            }, "GitHub Actions selected for new revisions")}>Verify and use GitHub Actions</Button>
                          </div>
                        </details>
                        {live?.githubCI ? <Button className="self-start" variant="outline" disabled={!active || busy} onClick={() => void runTool("projects_chooseRunner", { githubCI: false }, "New runs will use workspace points")}>Use Slop runners and spend points</Button> : null}
                      </>
                    ) : <p className="text-sm text-muted-foreground">An Owner or Admin can change runners.</p>}
                  </>
                ) : <p className="text-sm text-muted-foreground">Connect GitHub to run checks with GitHub Actions.</p>}
              </div>
              {!githubSync ? (
                <details>
                  <summary className="cursor-pointer text-sm font-medium">Resume or cancel an unfinished connection</summary>
                  <div className="mt-3 flex flex-wrap gap-2">
                    <Button variant="outline" disabled={!active || busy || !githubRepo.trim()} onClick={() => void runTool("projects_startMirror", { repo: githubRepo.trim() }, "GitHub is the source of truth")}>Retry authorized synchronization</Button>
                    <Button variant="ghost" disabled={!active || busy} onClick={() => void runTool("projects_stopMirror", {}, "Pending connection canceled")}>Cancel pending connection</Button>
                  </div>
                </details>
              ) : null}
              <span className="text-xs text-muted-foreground">{githubSync
                ? "Moving back syncs accessible branches and tags. If access was revoked, Slop retains the last synchronized copy. Future internal checks use points."
                : "New repositories are private with main as the default branch. Choose repository access on GitHub, then authorize the App."}</span>
            </Card>
          ) : null}
        </TabsContent>

        <TabsContent value="history" className="pt-2">
          {live && !active ? <span role="status">Version history is available once the project is ready.</span> : null}
          {active && (canBuild || role === "Billing") ? (
            <SourceHistoryPanel key={where.org + "/" + projectId} where={where} project={projectId} canBuild={canBuild} />
          ) : null}
        </TabsContent>

        {canManage ? (
          <TabsContent value="delete" className="pt-2">
            <DeleteProject where={where} project={projectId} name={projectName} active={active && !busy} />
          </TabsContent>
        ) : null}
      </Tabs>
    </div>
  )
}
