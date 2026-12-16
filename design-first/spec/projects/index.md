# Projects

One project's life, from the prompt that starts it to the day its data is
gone. A project is owned by one person and lives in their own space; the
parts behind it are never the person's to set up. Times are whole days.
Why: [PRD, Projects](../product/prd.md#projects).

## Story: Start a project from a prompt

> As a person, I want to start a project by typing what I want and nothing
> else, so that I am working on my app before I have thought about a
> repository, a cache or a server.

On screen, a prompt typed on the home page before sign-up is kept through
sign-up and never asked for again: once the person has signed in, the
project is made from it and opens with the prompt as its first message.
The project is named after what the prompt is for ("a booking page for my
yoga studio" is Yoga Studio), or else after the prompt's first phrase ("A
small shop that sells house plants" is Small shop), never cut off inside a
phrase; that name is also the address Create app suggests.

### A project is absent, provisioning, active, deleted or purged

What a person is to a project is one of three words: its owner, someone who
can edit it, or someone who can view it
([Identity](../identity/index.md#each-role-may-do-what-its-row-of-the-permission-table-says-and-nothing-else)).
The owner is the person whose own space holds the project; an editor builds,
renames and duplicates; a viewer only looks. Anyone else is an outsider. The
sweeper is slop.tech's own and holds no role. A project also knows whether it
was made from a prompt or as a copy, its name, how many pieces of work run in
it, whether it was published and serves, and whether deleting its owner's
account deleted it.

```quint
import identity as I from "../identity"
type Phase = Absent | Provisioning | Active | Deleted | Purged
type Actor = Owner | Editor | Viewer | Outsider | Sweeper
type Origin = Named | Prompted | Copied
type Project = { name: str, phase: Phase, provisioned: int, running: int, deployed: bool, serving: bool, daysDeleted: int, byOrganization: bool, keptPrompt: bool, fromPrompt: bool, copied: bool }

pure val initial: Project = {
  name: "", phase: Absent, provisioned: 0, running: 0, deployed: false, serving: false,
  daysDeleted: 0, byOrganization: false, keptPrompt: false, fromPrompt: false, copied: false
}

pure def builds(by: Actor): bool = by == Owner or by == Editor

pure def roleOf(by: Actor): I::Role =
  if (by == Owner) I::Owner else if (by == Editor) I::Editor else if (by == Viewer) I::Viewer else I::Outsider

pure def lawBuildsIsIdentitys(by: Actor): bool = builds(by) iff I::may(roleOf(by), I::Build)
```

### A prompt typed before sign-up is kept, and the person's first project can be made from it with nothing else asked

```quint
pure def canKeepPrompt(p: Project, by: Actor): bool = by == Outsider and p.phase == Absent
pure def keepPrompt(p: Project, by: Actor): Project = { ...p, keptPrompt: true }

pure def sometimesMadeFromKeptPrompt(p: Project): bool = p.phase == Active and p.keptPrompt

pure val eval_witness_sometimesMadeFromKeptPrompt =
  (("keepPrompt", Outsider), ("create", Prompted, "Recipes", Owner),
   ("provision", 0, Owner), ("provision", 1, Owner), ("provision", 2, Owner), ("provision", 3, Owner))
```

### A person creates a project in their own space from a name or a prompt, and nothing else is asked

The person who creates it is its owner. The project takes the name it is
made with, which may be empty until it is renamed, and remembers whether it
was made from a prompt. A copy is made the same way by duplicating a
project.

```quint
pure val nameValues = Set("", "Recipes")

pure def canCreate(p: Project, origin: Origin, name: str, by: Actor): bool = by == Owner and p.phase == Absent
pure def create(p: Project, origin: Origin, name: str, by: Actor): Project =
  { ...p, phase: Provisioning, fromPrompt: origin == Prompted, copied: origin == Copied, name: name }
```

### The repository, cache namespace, preview environment and first container are provisioned one after another, and the project is active once all four are there

The repository comes first, so it is there before anything that needs it.
Confirm the repository by its project name in Artifacts. Write, read back
and remove a temporary entry in the owner's cache namespace for this project.
Check access to the configured preview namespace. Finally confirm that Boat
can start a machine without a checkout. Rent the first machine when work
arrives. Each confirmation names the part it checked, starting at zero.
Only the next outstanding part counts, even when an earlier reply arrives late.

On screen, while a project is provisioning, its card on the projects page and
the header of its chat read "Setting up · N of 4", N being the parts set up
so far. A project made from a prompt shows the prompt as its first message,
and the thread that prompt starts waits, queued, until the project is
active. The composer takes messages meanwhile, and each waits, queued, in the
same way, since no work starts before the project is active. Projects tells
Chat to queue messages before sending the first prompt, then releases the
queue when the last part is confirmed.

```quint
pure val partsNeeded = 4
pure val partValues = Set(0, 1, 2, 3)

pure def hasRepository(p: Project): bool = p.provisioned >= 1
pure def whole(p: Project): bool = p.provisioned == partsNeeded

pure def canProvision(p: Project, part: int): bool =
  p.phase == Provisioning and 0 <= part and part < partsNeeded and part == p.provisioned
pure def provision(p: Project, part: int): Project =
  val made = part + 1
  { ...p, provisioned: made, phase: if (made >= partsNeeded) Active else Provisioning }
```

### Provisioning never waits on the member

No provisioning step has a sender or takes an answer: once created, a
project becomes active on its own, and nothing else can become of it on the
way. Provisioning, the end of a piece of work and the passing of days are
the platform's own and have no sender. A part that could not be set up is
tried again after a quarter of an hour without news, and again until it is
there, so an outage of whatever sets it up only delays the project.

```quint
pure def leadsToActive(p: Project, later: Project): bool = p.phase == Provisioning implies later.phase == Active

pure val fair_provision = "weak"

pure val provisionRetryMinutes = 15

pure def canRetryProvision(p: Project): bool = canProvision(p, p.provisioned)
pure def retryProvision(p: Project): Project = p

pure def stepProvisioningEndsActive(before: Project, after: Project): bool =
  before.phase == Provisioning implies (after.phase == Provisioning or after.phase == Active)
```

### A project still provisioning has a part yet to set up, an active or deleted one has had all four set up, and an absent one has none

The count is of parts that have been set up for the project, not of
containers and previews alive now.

```quint
pure def alwaysPartsFollowPhase(p: Project): bool =
  0 <= p.provisioned and p.provisioned <= partsNeeded and
  (p.phase == Provisioning implies p.provisioned < partsNeeded) and
  ((p.phase == Active or p.phase == Deleted) implies whole(p)) and
  (p.phase == Absent implies p.provisioned == 0)
```

### Only the owner or an editor starts work, and only in an active project

```quint
pure def canStartWork(p: Project, by: Actor): bool = builds(by) and p.phase == Active
pure def startWork(p: Project, by: Actor): Project = { ...p, running: p.running + 1 }

pure def canFinishWork(p: Project): bool = p.running > 0
pure def finishWork(p: Project): Project = { ...p, running: p.running - 1 }

pure def alwaysOnlyActiveRuns(p: Project): bool = p.running >= 0 and (p.phase != Active implies p.running == 0)
```

### A project made from a prompt keeps the prompt as its first message

From the moment a project is made from a prompt, while it is still being set
up, that prompt is the first message of its conversation, and it stays the
first message for the project's life. A project made from a name, or as a
copy, has no such message.

```quint
pure def alwaysOnlyAProjectMadeFromAPromptHasIt(p: Project): bool =
  (p.fromPrompt implies p.phase != Absent) and not(p.fromPrompt and p.copied)

pure def stepThePromptStaysTheFirstMessage(before: Project, after: Project): bool =
  before.fromPrompt implies after.fromPrompt

pure def sometimesSettingUpFromThePrompt(p: Project): bool = p.fromPrompt and p.phase == Provisioning

pure val eval_witness_sometimesSettingUpFromThePrompt = ("create", Prompted, "Recipes", Owner)
```

### The owner or an editor renames an active project, and its addresses and history stay as they were

A rename changes the project's name and nothing else, and once the project
is made nothing but a rename changes it. On screen this is Rename in a
card's menu and in the project name menu, which a viewer does not see.

```quint
pure val newNameValues = Set("Recipes", "Recipe box")

pure def canRename(p: Project, newName: str, by: Actor): bool = builds(by) and p.phase == Active and newName != ""
pure def rename(p: Project, newName: str, by: Actor): Project = { ...p, name: newName }

pure def stepRenameChangesOnlyTheName(before: Project, via: str, after: Project): bool =
  (via == "rename" implies after == { ...before, name: after.name }) and
  (after.name != before.name implies (via == "rename" or via == "create"))

pure def sometimesRenamed(p: Project): bool = p.phase == Active and p.name != ""

pure val eval_witness_sometimesRenamed =
  (("create", Named, "Recipes", Owner), ("provision", 0, Owner), ("provision", 1, Owner), ("provision", 2, Owner),
   ("provision", 3, Owner), ("rename", "Recipe box", Editor))
```

### Only an active project that has been published serves its app

Publishing is [Hosting](../hosting/index.md)'s; once the app is published the
project serves it while it is active.

```quint
pure def canDeploy(p: Project, by: Actor): bool = by == Owner and p.phase == Active
pure def deploy(p: Project, by: Actor): Project = { ...p, deployed: true, serving: true }

pure def alwaysOnlyActiveServes(p: Project): bool = p.serving iff (p.phase == Active and p.deployed)

pure def alwaysDeployedOnlyOnceActive(p: Project): bool =
  (p.phase == Absent or p.phase == Provisioning) implies not(p.deployed)
```

### A project created from a name or a prompt alone can be at work

```quint
pure def sometimesAtWork(p: Project): bool = p.phase == Active and p.running > 0
```

## Story: Keep my work mine

> As a person, I want my projects to be mine alone, copies I make to be mine,
> and only me to delete or restore them, so that nothing I make is lost or
> taken by someone I shared it with.

On screen, a card's menu and the project name menu offer Rename, Duplicate
and Delete; a person who can edit sees Rename and Duplicate, and a person
who can only view has no menu. Delete asks once and says what will stop. The
owner restores a deleted project from Deleted on the projects page, which
lists only their own.

### The owner or an editor duplicates an active project, which leaves the original as it was

The copy is a new project in the duplicating person's own space, owned by
them, named "Copy of" and the name. It starts from the design and stories as
they are now ([Design](../design/index.md#story-start-a-copy-of-a-design)),
with no earlier versions, no sharing, no app and no domain. Duplicating
changes nothing in the original.

```quint
pure def canDuplicate(p: Project, by: Actor): bool = builds(by) and p.phase == Active
pure def duplicate(p: Project, by: Actor): Project = p

pure def stepDuplicatingLeavesTheOriginal(before: Project, via: str, after: Project): bool =
  via == "duplicate" implies after == before

pure def sometimesACopy(p: Project): bool = p.phase == Active and p.copied and not(p.deployed)

pure val eval_witness_sometimesACopy =
  (("create", Copied, "Copy of Recipes", Owner), ("provision", 0, Owner), ("provision", 1, Owner), ("provision", 2, Owner),
   ("provision", 3, Owner))
```

### Only the owner deletes an active project, which stops everything it runs and takes its app offline at once

Someone who can edit or view cannot delete it. Everything it runs is its
work. Its links, its preview and its published app stop answering at once,
and nothing else is lost: its design, stories, versions, conversation,
sharing, app and addresses are kept.

```quint
pure def canRemove(p: Project, by: Actor): bool = by == Owner and p.phase == Active
pure def remove(p: Project, by: Actor): Project =
  { ...p, phase: Deleted, running: 0, serving: false, daysDeleted: 0, byOrganization: false }

pure def stepDeletingStopsEverything(before: Project, after: Project): bool =
  (before.phase == Active and after.phase == Deleted) implies
    (after.running == 0 and not(after.serving) and whole(after) and after.deployed == before.deployed and
     after.daysDeleted == 0)
```

### Deleting the owner's account deletes each of their projects at once, and each is kept 30 days as any deleted project is

A project still provisioning becomes active first, since provisioning never
waits. The project remembers that deleting the account deleted it.

```quint
pure def canRemoveWithOrganization(p: Project, by: Actor): bool = by == Owner and p.phase == Active
pure def removeWithOrganization(p: Project, by: Actor): Project = { ...remove(p, by), byOrganization: true }

pure val eval_witness_canRemoveWithOrganization =
  (("create", Named, "Recipes", Owner), ("provision", 0, Owner), ("provision", 1, Owner), ("provision", 2, Owner), ("provision", 3, Owner),
   ("removeWithOrganization", Owner))
```

### A deleted project is kept whole for 30 days, unchanged until the purge

Only the purge ever takes a part away.

```quint
pure val retentionDays = 30
pure val daysValues = Set(1, 10, 30)

pure def atMost(a: int, b: int): int = if (a < b) a else b

pure def canElapse(p: Project, days: int): bool = days > 0 and p.phase == Deleted
pure def elapse(p: Project, days: int): Project =
  { ...p, daysDeleted: atMost(p.daysDeleted + days, retentionDays) }

pure def alwaysDaysWithinRetention(p: Project): bool = 0 <= p.daysDeleted and p.daysDeleted <= retentionDays

pure def stepKeptUntilPurged(before: Project, after: Project): bool =
  (after.provisioned < before.provisioned implies after.phase == Purged) and
  ((before.phase == Deleted and after.phase != Purged) implies
    (after.provisioned == before.provisioned and after.deployed == before.deployed))
```

### Only the owner restores a deleted project within 30 days, and it comes back whole

Whole is every part set up and the app as it was: a published app serves
again at once, at the same addresses. Restoring starts nothing. A project
that deleting the account deleted does not come back.

```quint
pure def canRestore(p: Project, by: Actor): bool =
  by == Owner and p.phase == Deleted and p.daysDeleted < retentionDays and not(p.byOrganization)
pure def restore(p: Project, by: Actor): Project = { ...p, phase: Active, serving: p.deployed, byOrganization: false }

pure def stepRestoredWhole(before: Project, after: Project): bool =
  (before.phase == Deleted and after.phase == Active) implies
    (before.daysDeleted < retentionDays and whole(after) and after.deployed == before.deployed and
     after.serving == before.deployed and after.running == 0 and not(after.byOrganization))
```

### Only the owner's restore brings a deleted project back

```quint
pure def stepOnlyTheOwnerBringsItBack(before: Project, via: str, after: Project): bool =
  (before.phase == Deleted and after.phase == Active) implies via == "restore"
```

### After 30 days the sweeper purges a deleted project, its records go with it, and a purged project is gone for ever

The purge forgets the project's model calls
([Models](../models/index.md#a-deleted-projects-calls-are-forgotten)), lets
its app's name go ([Hosting](../hosting/names.md#a-purged-projects-name-is-released))
and its app's two addresses stop for good, with what its app's users saved
and the users themselves
([Hosting](../hosting/index.md#each-address-keeps-its-own-saved-data-and-users-publishing-going-back-stopping-a-pause-a-takedown-deleting-restoring-and-renaming-keep-them-only-the-purge-erases-them)),
and disconnects its domain
([Domains](../hosting/domains.md#disconnecting-a-domain-stops-the-app-answering-on-it-once-the-platform-has-let-it-go-a-connected-domain-is-gone-and-a-bought-one-is-kept-for-its-buyer)),
which the person can then connect to another of their apps. Its build
helpers' logs are erased within a day. Its design and every version of it,
its conversation, its comments, its sharing and reports and its builds are
erased with it, and deleting its code, its call records and its app's files
is tried again until each is done. A domain bought for it stays the
person's.

```quint
pure def canPurge(p: Project, by: Actor): bool =
  by == Sweeper and p.phase == Deleted and p.daysDeleted >= retentionDays
pure def purge(p: Project, by: Actor): Project =
  { ...p, phase: Purged, provisioned: 0, deployed: false, serving: false }

pure def alwaysPurgedAfterRetention(p: Project): bool =
  p.phase == Purged implies (p.daysDeleted >= retentionDays and p.provisioned == 0 and not(p.deployed))

pure def stepPurgedIsForEver(before: Project, after: Project): bool = before.phase == Purged implies after == before

pure def leadsToPurged(p: Project, later: Project): bool =
  (p.phase == Deleted and p.daysDeleted >= retentionDays) implies later.phase == Purged

pure val fair_purge = "weak"
```

### A deleted project can come back with its app, and one left alone is purged

```quint
pure def sometimesRestored(p: Project): bool = p.phase == Active and p.daysDeleted > 0 and p.serving

pure def sometimesPurged(p: Project): bool = p.phase == Purged

pure val eval_witness_sometimesRestored =
  (("create", Prompted, "Recipes", Owner), ("provision", 0, Owner), ("provision", 1, Owner), ("provision", 2, Owner), ("provision", 3, Owner),
   ("deploy", Owner), ("remove", Owner), ("elapse", 10, Sweeper), ("restore", Owner))

pure val eval_witness_sometimesPurged =
  (("create", Named, "Recipes", Owner), ("provision", 0, Owner), ("provision", 1, Owner), ("provision", 2, Owner), ("provision", 3, Owner),
   ("remove", Owner), ("elapse", 30, Sweeper), ("purge", Sweeper))
```

## Story: Wire and tool bindings for projects

> As the control plane, I want projects' cross-area wires and external tools
> declared beside its machine, so that creation, copying, deletion,
> restoration and the purge coordinate cleanly across every area.

### Projects declares its cross-area wires and external tools

```quint
import wire as W from "../kinds/wire"
import tool as T from "../kinds/tool"

pure val emitProjectsStopContainers: W::Wire = {
  name: "projectsStopContainers", side: W::Emit, from: "projects",
  after: Set("remove", "removeWithOrganization", "restore"),
  to: "containers", does: "setStopped", as: "", onRefused: W::Drop, machine: reflected
}
pure val emitProjectsStopPool: W::Wire = {
  name: "projectsStopPool", side: W::Emit, from: "projects",
  after: Set("remove", "removeWithOrganization", "restore"),
  to: "containers__pool", does: "setStopped", as: "", onRefused: W::Drop, machine: reflected
}
pure val emitProjectsStopChecks: W::Wire = {
  name: "projectsStopChecks", side: W::Emit, from: "projects",
  after: Set("remove", "removeWithOrganization"),
  to: "checks", does: "stopWithItsWork", as: "", onRefused: W::Drop, machine: reflected
}
pure val emitProjectsWithdrawHosting: W::Wire = {
  name: "projectsWithdrawHosting", side: W::Emit, from: "projects",
  after: Set("remove", "removeWithOrganization"),
  to: "hosting", does: "withdraw", as: "Projects", onRefused: W::Drop, machine: reflected
}
pure val emitProjectsStopBuilds: W::Wire = {
  name: "projectsStopBuilds", side: W::Emit, from: "projects",
  after: Set("remove", "removeWithOrganization"), to: "builds",
  does: "withdraw", as: "Projects", onRefused: W::Drop, machine: reflected
}
pure val emitProjectsForgetHosting: W::Wire = {
  name: "projectsForgetHosting", side: W::Emit, from: "projects",
  after: Set("purge"),
  to: "hosting", does: "forget", as: "Projects", onRefused: W::Drop, machine: reflected
}
pure val emitProjectsBringBackHosting: W::Wire = {
  name: "projectsBringBackHosting", side: W::Emit, from: "projects",
  after: Set("restore"),
  to: "hosting", does: "bringBack", as: "Projects", onRefused: W::Drop, machine: reflected
}
pure val emitProjectsCopyProjects: W::Wire = {
  name: "projectsCopyProjects", side: W::Emit, from: "projects",
  after: Set("duplicate"), to: "projects",
  does: "create", as: "Owner", onRefused: W::Drop, machine: reflected
}
pure val acceptProjectsCopyProjects: W::Wire = {
  name: "projectsCopyProjects", side: W::Accept, from: "projects",
  after: Set("duplicate"), to: "projects",
  does: "create", as: "Owner", onRefused: W::Drop, machine: reflected
}
pure val emitProjectsDuplicateDesign: W::Wire = {
  name: "projectsDuplicateDesign", side: W::Emit, from: "projects",
  after: Set("duplicate"), to: "design",
  does: "seedFrom", as: "Projects", onRefused: W::Drop, machine: reflected
}
pure val emitProjectsReadyChat: W::Wire = {
  name: "projectsReadyChat", side: W::Emit, from: "projects",
  after: Set("create", "provision"), to: "chat",
  does: "projectReady", as: "Projects", onRefused: W::Drop, machine: reflected
}
pure val emitProjectsPromptChat: W::Wire = {
  name: "projectsPromptChat", side: W::Emit, from: "projects",
  after: Set("create"), to: "chat",
  does: "prompt", as: "Projects", onRefused: W::Drop, machine: reflected
}
pure val emitProjectsPurgeModels: W::Wire = {
  name: "projectsPurgeModels", side: W::Emit, from: "projects",
  after: Set("purge"), to: "models",
  does: "forget", as: "Projects", onRefused: W::Drop, machine: reflected
}
pure val emitProjectsReleaseNames: W::Wire = {
  name: "projectsReleaseNames", side: W::Emit, from: "projects",
  after: Set("purge"), to: "hosting__names",
  does: "release", as: "Projects", onRefused: W::Drop, machine: reflected
}
pure val emitProjectsReleaseDomains: W::Wire = {
  name: "projectsReleaseDomains", side: W::Emit, from: "projects",
  after: Set("purge"), to: "hosting__domains",
  does: "disconnect", as: "Projects", onRefused: W::Drop, machine: reflected
}

pure val acceptHostingPromoteProjects: W::Wire = {
  name: "hostingPromoteProjects", side: W::Accept, from: "hosting",
  after: Set("publish"), to: "projects",
  does: "deploy", as: "Owner", onRefused: W::Drop, machine: reflected
}

pure val toolReadProject: T::Tool = {
  name: "readProject", fullName: "projects_readProject", does: T::Reads, as: Set(),
  needs: "Nothing", surfaces: Set(T::Web, T::Run), machine: reflected
}
pure val toolCreateProject: T::Tool = {
  name: "create", fullName: "projects_create", does: T::Sends("create"),
  as: Set("Owner"), needs: "Build",
  surfaces: Set(T::Web, T::Run), machine: reflected
}
pure val toolRenameProject: T::Tool = {
  name: "rename", fullName: "projects_rename", does: T::Sends("rename"),
  as: Set("Owner", "Editor"), needs: "Build",
  surfaces: Set(T::Web), machine: reflected
}
pure val toolDuplicateProject: T::Tool = {
  name: "duplicate", fullName: "projects_duplicate", does: T::Sends("duplicate"),
  as: Set("Owner", "Editor"), needs: "Build",
  surfaces: Set(T::Web), machine: reflected
}
pure val toolRemoveProject: T::Tool = {
  name: "remove", fullName: "projects_remove", does: T::Sends("remove"),
  as: Set("Owner"), needs: "DeleteProject",
  surfaces: Set(T::Web), machine: reflected
}
pure val toolRestoreProject: T::Tool = {
  name: "restore", fullName: "projects_restore", does: T::Sends("restore"),
  as: Set("Owner"), needs: "DeleteProject",
  surfaces: Set(T::Web), machine: reflected
}
```

## Story: Use GitHub as the source of truth

> As the project owner, I can connect a GitHub App, keep work in both places,
> run my existing workflow on GitHub, and return to internal source without
> losing my work or confusing external CI with a checked Slop release.

The default remains the internal Artifacts Git repository, durable design
history, checked app bundles, hosting and explicit native release approvals.
The Export dialog offers source connection management to the active owner
while Advanced mode is on.
Connecting requires a short-lived, single-use OAuth state bound to that
person, project and current connection epoch. An invalid workflow or repository
does not reserve the binding. Connecting, disconnecting or revoking rotates
the epoch, so older OAuth callbacks and in-flight transfers cannot restore
a discarded connection. GitHub must confirm that the person administers the
private repository and that the installation grants them access to it.
Control checks visibility again on every token grant. A public repository
cannot receive Slop source or authorize checks. The installation
ID is discovered with the configured App credential; the person never supplies
an installation token or installation ID. The connection view links to that
App's verified installation page. OAuth returns to the same project's App tab. The App signs
installation-token requests on the server. Tokens are restricted to the
immutable repository ID and are never returned to the browser. Repository,
installation, branch and optional workflow identity cannot be swapped on an
existing project, including after revocation. A repository branch belongs to
at most one project. Names are checked against the immutable repository ID
on each access. Credentials and endpoints belong to deployment configuration,
not to project input. Control reads GITHUB_APP_ID, GITHUB_APP_PRIVATE_KEY
(PKCS#8), GITHUB_APP_CLIENT_ID, GITHUB_APP_CLIENT_SECRET,
GITHUB_WEBHOOK_SECRET and VC_ORIGIN. The App needs repository contents and
workflows write permission for Git transfer, and Actions write permission
when a workflow is selected. Its OAuth callback is
/api/v1/source/callback and signed webhooks go to /hooks/github. The App
subscribes to push, installation and installation_repositories events.
POST /api/v1/source accepts owner-scoped read, connect, sync, disconnect,
revoke, actions, run and artifact operations; no client-supplied token,
repository ID or successful execution claim is accepted.

### Synchronizing advances only a single changed side and preserves divergent work

The binding records the last synchronized Git commit. Synchronization reads
both branch tips anew. If only one side has advanced, complete Git objects
are transferred, keeping the original SHA. GitHub is authoritative for new
external changes; they become the internal main branch only if internal main
still equals the recorded base. A local change is first kept on an immutable
slop-sync branch, and only a GitHub non-force ref update can advance the
bound branch. A rewritten GitHub history or two independently changed tips
requires reconciliation. Neither is discarded. Internal ref updates carry
the exact expected old SHA. A concurrent write therefore refuses the update.
The durable base changes only after confirmed transfer, with a compare-and-set.
An interrupted transfer is recoverable by rereading both tips. Empty branches
are admitted only when importing or exporting the first history. Transfers
over 32 MiB fail closed without replacing a branch.

```quint
type SyncChoice = AlreadySynced | ImportGitHub | ExportInternal | SourceConflict
pure def sourceSync(base: str, internal: str, github: str): SyncChoice =
  if (internal == github) AlreadySynced
  else if (internal == base) ImportGitHub
  else if (github == base) ExportInternal
  else SourceConflict

pure def lawDivergencePreservesBoth(base: str, internal: str, github: str): bool =
  (internal != github and internal != base and github != base) implies sourceSync(base, internal, github) == SourceConflict
pure def lawImportNeedsUnchangedInternal(base: str, internal: str, github: str): bool =
  sourceSync(base, internal, github) == ImportGitHub implies internal == base
pure def lawExportNeedsUnchangedGitHub(base: str, internal: str, github: str): bool =
  sourceSync(base, internal, github) == ExportInternal implies github == base
```

A signed Artifacts delivery to /hooks/artifacts requests synchronization when the
configured account and namespace match the project's repository. Set
ARTIFACTS_WEBHOOK_SECRET to the signing secret. Helpers can write only to
their assigned task branch. A session cannot push directly to main through
the helper endpoint or mint a repository token. A GitHub push must have a valid SHA-256 HMAC over
its original body and match the immutable installation, repository and branch.
Its claimed head is never used as authority: live branch tips are read again.
Replaying or reordering a delivery cannot rewind a branch. Installation
suspension, deletion and repository removal revoke the binding. An owner can
revoke immediately, retaining the last internal copy; syncing and returning
to internal first imports the current GitHub head and refuses unresolved
conflicts. Reconnecting requires the same verified binding. Revocation does
not silently erase work that exists only on GitHub.

### External workflow evidence belongs to the bound repository, workflow and exact SHA

The owner can bind an existing workflow at connection or add one later,
including after exporting to an empty repository. Adding the workflow
requires fresh authorization for the same repository and branch. Its filename
and ID are fixed once selected. Without one, the project uses Slop checks.
With one, a repository push never starts the
paid internal checks. Artifacts and GitHub webhooks synchronize first. Only a main revision confirmed at both
tips can request automatic CI. Other branches wait for merge. A stale
delivery cannot run an old SHA. A durable claim per project, repository,
workflow ID and SHA prevents duplicate automatic dispatch across retries or
concurrent deliveries. The owner can explicitly run the workflow again.
A missing App, a disconnected installation, conflicting histories or a
disabled or replaced workflow stops external CI without switching to paid
checks. Explicitly returning to internal source or revoking the connection
restores Slop checks. Selecting a workflow never certifies Slop stages.

Running the workflow
creates a revision branch for the exact synchronized SHA and dispatches the
GitHub workflow. This path performs no model generation, Boat allocation,
Slop runner allocation or billing operation; its Slop charge is zero. GitHub's
own usage terms still apply. A dispatch acknowledgement means requested, never
passed. Refresh reads GitHub's API; an absent run stays absent. Only push or
workflow_dispatch runs of the bound workflow with matching repository ID,
head repository ID, branch and SHA are shown. Results of pull requests,
foreign forks, other workflows and older SHAs cannot provide approval.
Completed success is displayed only from the GitHub run's own conclusion.
Artifacts must be nonexpired and carry matching run/SHA provenance and a
SHA-256 digest, with creation time at or after the current attempt's start.
An owner can download an artifact only after refreshing its run provenance;
the server accepts only GitHub's signed HTTPS object-storage redirect without
forwarding its installation token, verifies the complete archive's digest and
size, and rechecks revocation before returning it. Offline tests use a
configured loopback GitHub twin and accept its expiring download URL only
on the same local origin and download path. Artifact metadata and the
authenticated GitHub run link are shown together. No external artifact is automatically published, executed,
used for native signing, or treated as a Slop checked preview.

```quint
pure def sourceEvidenceMatches(repository: int, expectedRepository: int, workflow: int, expectedWorkflow: int, sha: str, expectedSha: str, ownHead: bool): bool =
  repository == expectedRepository and workflow == expectedWorkflow and sha == expectedSha and ownHead
pure def sourcePassed(matches: bool, completed: bool, success: bool): bool = matches and completed and success
pure def lawNoUnconfirmedGreen(matches: bool, completed: bool, success: bool): bool =
  sourcePassed(matches, completed, success) implies matches and completed and success
pure val externalActionsCredits = 0
pure def lawExternalActionsAreFree(p: Project): bool = p.phase == Active implies externalActionsCredits == 0
```

Existing design version restore, app rollback and export retain their original
immutable bundles and source SHAs. A source sync does not rewrite the design
history or a released app. Restoring a published version still requires the
existing explicit approval; changing source is a separate operation. A source
conflict cannot be resolved by silently rolling either side back.
