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
import { type AskId, cellName, type IdemKey, ids, type InstanceKey, type OrgId, type ProjectId } from "@vc/kit"
import { Schema } from "effect"
import { useState } from "react"
import { type Watch, watched } from "../../frames.vibe"
import { Link } from "../../Link.tsx"
import { useLive } from "../../live.ts"
import { navigate } from "../../location.ts"
import { usd } from "../../money.ts"
import { attempt } from "../../run.ts"
import { hasPasskey, registerPasskey, verifyStepUp } from "../../session.vibe"
import { may } from "../../shell/may.ts"
import { to, type Where } from "../../shell/where.ts"
import { callTool } from "../../transport.vibe"
import { RemoveWithPasskey } from "../approve/RemoveWithPasskey.tsx"
import { releaseAsk } from "../ship/release.vibe"
import { SourceHistoryPanel } from "./SourceHistoryPanel.tsx"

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
  phase: Schema.Literals(["Absent", "Provisioning", "Active", "Deleted", "Purged"]),
  name: Schema.String,
  provisioned: Schema.Int,
  mirrored: Schema.Boolean,
  cloneUrl: Schema.optional(Schema.String),
  githubRepo: Schema.optional(Schema.String),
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

const validSections = new Set(["general", "secrets", "machines", "code", "delete"])

function SecretsSection({ where, project }: { readonly where: Where; readonly project: ProjectId }) {
  const cell = { kind: "project", org: where.org, project } as const
  const frame = useLive(where.runtime, `secret-names/${cellName(cell)}`, () =>
    watched({ schema: SecretNames, cell, area: "hosting", key: "" as InstanceKey }))
  if (frame.kind === "waiting") return <p role="status">Loading secret names…</p>
  if (frame.kind === "failed") return <Alert variant="warn">Could not load secret names. Reload to try again.</Alert>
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
      const outcome = await attempt(where.runtime, callTool(kind === "set" ? tool : "hosting_removeSecret",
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
      <Alert variant="info">Slop records the names each environment needs. Adding or removing a name leaves deployed Workers unchanged.</Alert>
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
                    <Button size="sm" variant="ghost" disabled={!!step} onClick={() => setStep({ ...entry, kind: "remove", stage: "request", idem: ids.make("IdemKey") })}>Remove</Button>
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
              <SelectOption value="Production">Production</SelectOption>
              <SelectOption value="Preview">Preview</SelectOption>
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
          <p className="text-sm text-muted-foreground">This changes the list of secret names only. Deployed Workers stay unchanged.</p>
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
  onSleep,
  onDelete,
  onWake,
}: {
  readonly containers: ReadonlyArray<ContainerRow> | undefined
  readonly sweeps: ReadonlyArray<SweepRow> | undefined
  readonly cacheHitPercent: number | undefined
  readonly canBuild: boolean
  readonly onSleep: (id: string) => void
  readonly onDelete: (id: string) => void
  readonly onWake: (id: string) => void
}) {
  const awake = containers?.filter((c) => c.state !== "hibernated") ?? []
  const asleep = containers?.filter((c) => c.state === "hibernated") ?? []
  const warmSpares = awake.filter((c) => c.role === "Warm spare").length
  const totalSaved = sweeps?.reduce((sum, entry) => sum + entry.savedCents, 0)

  return (
    <div className="flex flex-col gap-4 pt-2">
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <Card className="gap-1 p-4">
          <span className="text-xs text-muted-foreground">Awake machines</span>
          <strong className="text-2xl tabular-nums">{containers ? awake.length : "—"}</strong>
          {warmSpares > 0 ? <span className="text-xs text-muted-foreground">{warmSpares} warm {warmSpares === 1 ? "spare" : "spares"} ready</span> : null}
        </Card>
        <Card className="gap-1 p-4">
          <span className="text-xs text-muted-foreground">Cache hit rate</span>
          <strong className="text-2xl tabular-nums">{cacheHitPercent === undefined ? "—" : `${cacheHitPercent}%`}</strong>
        </Card>
        <Card className="gap-1 p-4">
          <span className="text-xs text-muted-foreground">Cleaned-up savings</span>
          <strong className="text-2xl tabular-nums">{totalSaved === undefined ? "—" : usd(totalSaved)}</strong>
        </Card>
      </div>
      <Card className="p-0">
        {awake.length === 0 ? (
          <EmptyState title={containers ? "No awake machines" : "Machine activity unavailable"} />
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
      {sweeps && sweeps.length > 0 ? (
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
  const frame = useLive(where.runtime, `settings/${where.org}/${projectId}`, () => watched(settingsOf(where.org, projectId)))
  const live = frame.kind === "value" ? frame.value : undefined
  const active = live?.phase === "Active"
  const projectName = live?.name || project?.name || projectId
  const rawSection = where.route.params.section ?? "general"
  const activeSection = validSections.has(rawSection) && (rawSection !== "delete" || canManage) ? rawSection : "general"

  const [nameDraft, setNameDraft] = useState<string>()
  const [localContainers, setLocalContainers] = useState<ReadonlyArray<ContainerRow> | undefined>(undefined)
  const [githubRepo, setGithubRepo] = useState(live?.githubRepo ?? "")
  const [busy, setBusy] = useState(false)

  const containers = localContainers ?? live?.containers
  const cloneUrl = live?.cloneUrl && /^https:\/\/[a-zA-Z0-9.-]+(:\d+)?\/[a-zA-Z0-9_/-]+\.git$/.test(live.cloneUrl)
    ? live.cloneUrl
    : live !== undefined && live.provisioned > 0
      ? `${window.location.origin}/git/${encodeURIComponent(where.org)}/${encodeURIComponent(projectId)}.git`
      : undefined
  const githubSync = live?.mirrored ?? false
  const newName = nameDraft?.trim()
  const canRename = active && canBuild && !busy && !!newName && newName !== projectName

  const rename = async () => {
    if (!canRename) return
    setBusy(true)
    const result = await attempt(where.runtime, callTool("projects_rename", { org: where.org, project: projectId, newName }, ids.make("IdemKey")))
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
    const outcome = await attempt(where.runtime, callTool(tool, { org: where.org, project: projectId, ...input }))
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
      {frame.kind === "failed" ? <Alert variant="warn">Could not load this project. Reload to try again.</Alert> : null}
      {live?.phase === "Deleted" ? <Alert variant="warn">This project is in Deleted. Open Projects to restore it.</Alert> : null}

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
                void rename()
              }}
            >
              <div className="flex min-w-48 flex-1 flex-col gap-1.5">
                <Label htmlFor="settings-project-name">Project name</Label>
                <Input id="settings-project-name" value={nameDraft ?? projectName} disabled={!canBuild || busy || !active} onChange={(e) => setNameDraft(e.target.value)} />
              </div>
              {canBuild ? <Button type="submit" disabled={!canRename}>Rename</Button> : null}
            </form>
            <div className="flex flex-wrap items-center justify-between gap-4 border-t border-border pt-4">
              <div className="flex flex-col gap-0.5">
                <span className="text-sm font-medium">Merge when checks pass</span>
                <span className="text-xs text-muted-foreground">{githubSync ? "Review and merge changes on GitHub." : "Open a thread in review to manage auto-merge for that thread."}</span>
              </div>
              {active && !githubSync && canBuild ? <Button asChild variant="outline" size="sm"><Link to={to.chat(where.org, projectId)}>Open project chat</Link></Button> : null}
            </div>
          </Card>
        </TabsContent>

        <TabsContent value="secrets">
          {!canManage ? <Alert variant="info">Only Owners and Admins manage project secrets.</Alert>
            : active && where.orgFrame?.phase === "Active" && !where.orgFrame.suspended
              ? <SecretsSection key={`${where.viewer.id}/${where.org}/${projectId}`} where={where} project={projectId} />
              : <Alert variant="info">Secret management requires an active project and organization.</Alert>}
        </TabsContent>

        <TabsContent value="machines">
          <MachinesSection
            containers={containers}
            sweeps={live?.sweeps}
            cacheHitPercent={live?.cacheHitPercent}
            canBuild={canBuild && active && !busy}
            onSleep={(id) => void runTool("containers_hibernate", { container: id }, `${id} put to sleep`, () => setLocalContainers(containers?.map((c) => (c.id === id ? { ...c, state: "hibernated" } : c))))}
            onDelete={(id) => void runTool("containers_destroy", { container: id }, `Deleted ${id}`, () => setLocalContainers(containers?.filter((c) => c.id !== id)))}
            onWake={(id) => void runTool("containers_wake", { container: id }, `Woke ${id}`, () => setLocalContainers(containers?.map((c) => (c.id === id ? { ...c, state: "ready" } : c))))}
          />
        </TabsContent>

        <TabsContent value="code" className="flex flex-col gap-4 pt-2">
          {canBuild || role === "Billing" ? cloneUrl
            ? <CodeBlock code={`slop login --url ${window.location.origin}\ngit clone ${cloneUrl} --config credential.helper= --config 'credential.helper=!slop git-credential'`} filename="Clone repository" copyable />
            : <span role="status">Setting up repository…</span> : <Alert variant="info">You need clone access to view source history.</Alert>}
          {canBuild ? (
            <Card className="gap-4">
              <div className="flex items-center justify-between gap-4">
                <div className="flex flex-col gap-0.5">
                  <Label htmlFor="settings-github-sync">Sync to GitHub</Label>
                  <span className="text-xs text-muted-foreground">Use a private, empty repository connected to this project’s GitHub App. Checks sync branches and tags without overwriting history.</span>
                </div>
                <Switch
                  id="settings-github-sync"
                  checked={githubSync}
                  disabled={!active || busy || (!githubSync && !githubRepo.trim())}
                  onCheckedChange={(checked) => void runTool(checked ? "projects_startMirror" : "projects_stopMirror", checked ? { repo: githubRepo.trim() } : {}, checked ? "GitHub sync enabled" : "GitHub sync paused")}
                />
              </div>
              {githubSync && live?.githubRepo && /^[a-zA-Z0-9-]+\/[a-zA-Z0-9_.-]+$/.test(live.githubRepo) ? (
                <a className="self-start text-sm underline" href={`https://github.com/${live.githubRepo}/pulls`} target="_blank" rel="noreferrer">Review on GitHub</a>
              ) : null}
              <div className="flex flex-col gap-1.5">
                <Label htmlFor="settings-github-repo">GitHub repository</Label>
                <Input id="settings-github-repo" placeholder="acme/harbor" value={githubSync ? live?.githubRepo ?? githubRepo : githubRepo} disabled={!active || githubSync || busy} onChange={(e) => setGithubRepo(e.target.value)} className="font-mono" />
              </div>
            </Card>
          ) : null}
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
