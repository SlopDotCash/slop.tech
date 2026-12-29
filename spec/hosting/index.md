# Hosting

One app's environments: a preview for each of its threads, production and
its database, a long-running service, the secrets each environment
receives, and a custom domain. Versions are numbered in the order they were
pushed, and 0 means none. Threads are numbered from 1, and main is branch 0.
Times are whole days.
Why: [PRD, Hosting](../product/prd.md#hosting).

## Story: Preview every change

> As a builder, I want every change I push to appear at a preview address
> once its checks pass, and the preview to go away by itself when I stop, so
> that I can show work without managing an environment.

### An app has a newest pushed version, each thread's and main's newest pushed and checked versions, a production version and every version production has run

It also knows which threads have pushed and every version that passed its
checks; which threads were merged to main; whether the project is mirrored
to GitHub, which threads are marked Can't merge and which threads Chat
reports ready for review; the open requests for production, each for one
thread's or main's checked version, whether it was given and which role
gave it, and the approved main release awaiting confirmation;
how many requests were declined and how many deploys failed;
today; which threads have a preview, whether each is live and on which day
it was last deployed, and how many times a preview was opened; which
database it has, how many changes that has taken, the restore points taken
and a restored copy waiting to be swapped in; how often production was
rolled back; which fixed fees were accepted and where its long-running
service stands; the names of the secrets each environment receives; its
custom domain's name and where it stands; whether its builds are paused and
whether production is stopped for an empty wallet; and how many entries it
added to the organization's record. A new app's database is SQLite.

```quint
import identity as I from "../identity"
type Role = Owner | Admin | Developer | Billing | Reviewer
type Request = { branch: int, version: int, given: bool, approver: Role }
type PreviewState = NoPreview | Live | Lapsed
type ThreadPreview = { state: PreviewState, deployed: int }
type Engine = Sqlite | Postgres
type RestorePoint = { taken: int, changes: int }
type FixedFee = PostgresFee | DomainFee | ServiceFee
type Service = NoService | Running | Asleep
type Domain = NoDomain | AwaitingRecord | Serving | RenewalDue
type Observability = { liveLogs: int, requests: int, errors: int, costCents: int }
type App = {
  pushed: int, started: List[int], newest: int -> int, checked: int -> int, passed: List[int],
  production: int, shipped: List[int],
  merged: List[int], mirrored: bool, cantMerge: List[int], ready: int -> bool,
  requests: List[Request], publishing: List[Request], refusals: int, failedDeploys: int,
  day: int, threads: List[int], previews: int -> ThreadPreview, previewOpens: int,
  engine: Engine, database: int, points: List[RestorePoint], copy: int, rollbacks: int,
  fees: Set[FixedFee], service: Service,
  previewSecrets: Set[str], productionSecrets: Set[str], domain: Domain, hostname: str,
  paused: bool, stopped: bool, recorded: int,
  logs: List[int], requestsLogged: int, errorsLogged: int, resourceCostCents: int, logsExpired: int
}

pure val initial: App = {
  pushed: 0, started: List(), newest: Map(), checked: Map(), passed: List(),
  production: 0, shipped: List(),
  merged: List(), mirrored: false, cantMerge: List(), ready: Map(),
  requests: List(), publishing: List(), refusals: 0, failedDeploys: 0,
  day: 0, threads: List(), previews: Map(), previewOpens: 0,
  engine: Sqlite, database: 0, points: List(), copy: -1, rollbacks: 0,
  fees: Set(), service: NoService,
  previewSecrets: Set(), productionSecrets: Set(), domain: NoDomain, hostname: "",
  paused: false, stopped: false, recorded: 0,
  logs: List(), requestsLogged: 0, errorsLogged: 0, resourceCostCents: 0, logsExpired: 0
}

pure val noPreview: ThreadPreview = { state: NoPreview, deployed: 0 }
pure def previewOf(thread: int, a: App): ThreadPreview = a.previews.getOr(thread, noPreview)
pure def newestOf(branch: int, a: App): int = a.newest.getOr(branch, 0)
pure def checkedOf(branch: int, a: App): int = a.checked.getOr(branch, 0)
pure def isReady(thread: int, a: App): bool = a.ready.getOr(thread, false)
```

### Every push is a new version from its thread, and the newest push is deployed to that thread's preview when its checks pass

It becomes that thread's checked version. A request asked for the thread's
older version is closed: a newly checked version needs its own. A request
for another thread's version or for main's stays as it was, so one thread's
pass never cancels another's way to production. A push leaves its thread's
Can't merge mark as it was.

For a managed preview, the project accepts a pass only from its own
Checks run for the pending thread and commit. The report must include
all ten successful stages and the uploaded revision's Worker name and
ETag. A version number, HTML or a report for an older push cannot stand
in for the upload. Keep the last good preview while a new check runs.

Before passing a backend preview, prepare its private database, then
fetch the page directly from the uploaded Worker. If the isolated
journey identified a safe signed-out read, check that endpoint too
with the same `Accept: application/json` header used in isolation.
Use only the preview's own bindings. Never run these requests on main
or forward visitor credentials. A missing dispatcher, bad response or
different revision keeps the previous preview in place. Retry a
temporary dispatch failure within the check's existing retry limit.
Report the failing step without returning tenant headers or bodies.
Thread numbers start at one. A thread push with number zero must leave
main and every preview unchanged.

```quint
pure val threadValues = Set(0, 1, 2)
pure val eval_refuse_canPush = { thread: 0 }

pure def canPush(a: App, thread: int): bool = thread > 0
pure def push(a: App, thread: int): App = {
  ...a, pushed: a.pushed + 1, newest: a.newest.put(thread, a.pushed + 1),
  started: if (a.started.includes(thread)) a.started else a.started.append(thread),
  checked: if (a.started.includes(thread)) a.checked else a.checked.put(thread, 0)
}

pure def canPassChecks(a: App, thread: int): bool =
  a.started.includes(thread) and checkedOf(thread, a) < newestOf(thread, a)
pure def passChecks(a: App, thread: int): App = {
  ...a, checked: a.checked.put(thread, newestOf(thread, a)), passed: a.passed.append(newestOf(thread, a)),
  requests: a.requests.select(r => r.branch != thread),
  threads: if (a.threads.includes(thread)) a.threads else a.threads.append(thread),
  previews: a.previews.put(thread, { state: Live, deployed: a.day })
}

pure val weight_passChecks = 3
```

### A pass closes only the request for the branch that passed

A pass on one thread closes that thread's request and leaves every other
thread's request and main's open; a pass on main closes only main's.

```quint
pure def stepAPassClosesOnlyItsOwnRequest(before: App, via: str, after: App): bool =
  (via == "passChecks" or via == "passMainChecks") implies
    before.requests.every(r => after.requests.includes(r) iff checkedOf(r.branch, after) == checkedOf(r.branch, before))
```

### A rebase is a push, and only a rebase clears its thread's Can't merge mark

Its agent rebases a thread marked Can't merge on main when the person asks
([Chat](../chat/index.md#a-thread-whose-merge-conflicts-with-main-stays-ready-for-review-marked-cant-merge-until-its-agent-rebases-it-on-request)):
the result is a new version from that thread, and its mark is cleared.
Steering a marked thread pushes too, and leaves the mark.
After a conflict at deploy, a rebase leaves the old approval spent and
the new version waiting for its own checks.

```quint
pure def canRebase(a: App, thread: int): bool = thread > 0 and a.cantMerge.includes(thread)
pure def rebase(a: App, thread: int): App =
  { ...push(a, thread), cantMerge: a.cantMerge.select(t => t != thread) }

pure def stepOnlyARebaseClearsCantMerge(before: App, via: str, after: App): bool =
  before.cantMerge.every(t => after.cantMerge.includes(t) or via == "rebase") and
  (via == "rebase" implies
    (after.pushed == before.pushed + 1 and after.cantMerge.every(t => before.cantMerge.includes(t)) and
     before.cantMerge.some(t => not(after.cantMerge.includes(t)) and newestOf(t, after) == after.pushed)))

pure def sometimesRebasedAfterConflict(a: App): bool =
  a.failedDeploys == 1 and a.production == 0 and a.requests.length() == 0 and
  a.cantMerge.length() == 0 and checkedOf(1, a) == 1 and newestOf(1, a) == 2

pure val eval_witness_sometimesRebasedAfterConflict = (
  ("push", 1, Developer), ("passChecks", 1, Developer), ("setReady", 1, true, Developer),
  ("requestApproval", 1, Developer), ("approve", 1, Admin), ("failMerge", 1, Admin),
  ("rebase", 1, Developer)
)
```

### Days pass, and a preview was last deployed on a day that has come

A day ends every open request as described in "An approval lasts one day".
An interval of zero days is refused and keeps open requests intact.

```quint
pure val previewDays = 7
pure val daysValues = Set(0, 1, 7, 31)
pure val eval_refuse_canElapse = { days: 0 }

pure def canElapse(a: App, days: int): bool = days > 0
pure def elapse(a: App, days: int): App = { ...a, day: a.day + days, requests: List() }

pure def alwaysDeploysAreInThePast(a: App): bool =
  a.day >= 0 and a.threads.every(t => 0 <= previewOf(t, a).deployed and previewOf(t, a).deployed <= a.day)
```

### A preview expires seven days after its last deploy, and never sooner

```quint
pure def isLive(a: App, thread: int): bool = previewOf(thread, a).state == Live
pure def isStale(a: App, thread: int): bool = a.day - previewOf(thread, a).deployed >= previewDays

pure def canExpirePreview(a: App, thread: int): bool = isLive(a, thread) and isStale(a, thread)
pure def expirePreview(a: App, thread: int): App =
  { ...a, previews: a.previews.put(thread, { ...previewOf(thread, a), state: Lapsed }) }

pure def stepPreviewExpiresOnlyWhenStale(before: App, after: App): bool =
  before.threads.every(t => (isLive(before, t) and previewOf(t, after).state == Lapsed) implies isStale(before, t))
```

### Deploying again revives the preview and starts its seven days again

```quint
pure def stepDeployRevives(before: App, after: App): bool =
  after.threads.every(t =>
    checkedOf(t, after) > checkedOf(t, before) implies previewOf(t, after) == { state: Live, deployed: after.day })
```

### Each thread has its own preview at its own address, and a deploy from one thread never changes another thread's preview

A thread has a preview once one of its pushes passed its checks. A version
passes from a thread with a preview or directly on main. A thread preview is
live or was deleted when it expired. The next deploy from its thread
creates it again at the same address. Production runs the checked version
of main.

An application with a server has a separate SQLite database for each
preview branch and for production, scoped to its project and hosting
environment. If the app uses object storage it also has a separate private
bucket per binding in each scope, with up to eight distinct names.
New versions and rollbacks within a scope reuse the data. Never bind a
production bucket to a preview.
Only the platform assigns resource identities. An app can request a
binding by name and cannot supply an account, an existing resource ID,
or the routing database. Reclaim its managed resources on project purge
after retiring scripts. Verify ownership before deleting data.
Reusing or deleting an existing database requires its recorded UUID.
For a bucket, including an empty one, require its recorded creation time.
Neither a matching name nor a conflict during creation proves ownership.
If the identity is missing or has changed, leave the resource alone and
keep the reservation for reconciliation. Once every Worker is gone,
retry each database and bucket separately. A missing receipt, a failed
provider request or a partially emptied bucket must not delay cleanup
of other verified resources, including later pages. Keep the retry
schedule across restarts. Purge finishes only once the provider confirms
each resource is absent, including on a retry.
The Build result identifies a checked backend. Publish shows which
storage the app uses and explains that preview data stays separate.
Keep that information with each release, including after a rollback.

An application may use an existing PostgreSQL connection, a Worker
service, a mail sender or server secrets. The project supplies binding
names and any required service entrypoint. The platform resolves them
only within the same account, namespace, organization, project and
branch. A repository cannot choose a provider resource by identifier.
In the isolated Cloudflare service give each known Hyperdrive
configuration its own local PostgreSQL database. Reuse that database
within the same configuration, including across Worker versions. Keep
the same 32-connection limit as the application check. Never
connect to the configured origin. Release it with the test account.
Keep long-lived responses open end to end in both preview and production.
Forward each event as it arrives. When the reader leaves, release the
upstream connection.
Never create a paid service as a side effect of a build. Report every
missing connection by kind and binding name in one result. Keep credentials,
provider identifiers and account details private. A declaration in Settings
or an export is not an approved runtime binding. Recheck the required
connections and the exact uploaded script before activation, including
a rollback. Adding an unrelated grant leaves the checked application valid.
Older releases recorded only a digest of the entire branch grant. Keep
those releases in history and require that exact grant for activation
until the application passes checks again with named requirements.

The optional `APP_CONNECTIONS` entry in the encrypted control configuration
is an array of grants. Each grant names `accountId`, `namespace`, `org`,
`project`, `ref` and `bindings`. A binding has a `name` and a Cloudflare
`type`. Use `hyperdrive` with `id`, `service` with `service` and any
`entrypoint`, `send_email` with `allowed_sender_addresses` and
`allowed_destination_addresses`, `secret_text` for credentials or
`plain_text` for ordinary settings, both with `text`. Settings such as
a deployment mode may have the same value in different environments.
Require distinct resources for preview and production, including separate
sender addresses even if the destination lists differ. Never send a
grant to the model, browser, source repository or build machine.

The operator can check the names and scopes from Build without running
tenant code or deploying. Run `pnpm cli deploy --stage staging
--check-connections request.json --json` in the deployment environment
(use `production` for the live platform). The request conveys no authority.
Read the account and namespace from the deployment, never the request.
`APP_CONNECTIONS` is a JSON string inside `SLOP_CONTROL_CONFIG`.
Validate the grants using the same rules as upload. Fail deployment on a
malformed grant, duplicate scope or binding, or a private resource shared
across scopes. Report missing names without values or provider identities.
This checks the configuration only. It does not authorize a deployment,
test provider availability or change a published application.

An app can ask for its own signing keys by name in `generatedKeys`.
Derive each with a separate HMAC purpose bound to the hosting account,
namespace, organization, project, full branch and name. A rebuild uses
the same key so existing sessions remain valid. Preview and production
never share one. Keep the root in control. Rotating the control secret
invalidates old connection approvals. Running Workers retain their
installed keys until replaced. Rebuild and redeploy each affected
preview and release to complete rotation. Only use these keys for replaceable signatures, never
for encryption of stored data or as a substitute for a provider credential.
Bind the release to the required values with a keyed fingerprint. Never
put those values or an unkeyed digest of them in a public identifier.

```quint
pure def alwaysEachThreadKeepsItsPreview(a: App): bool =
  ((a.passed.length() > 0) iff (a.threads.length() > 0 or checkedOf(0, a) > 0)) and
  a.threads.every(t =>
    a.started.includes(t) and checkedOf(t, a) > 0 and a.passed.includes(checkedOf(t, a)) and
    previewOf(t, a).state != NoPreview)

pure def stepPreviewsStay(before: App, after: App): bool = before.threads.every(t => after.threads.includes(t))

pure def stepADeployLeavesOtherThreadsAlone(before: App, via: str, after: App): bool =
  via == "passChecks" implies
    before.threads.every(t => checkedOf(t, after) == checkedOf(t, before) implies previewOf(t, after) == previewOf(t, before))
```

### A new push keeps the previous checked preview and its expiry

While the next build runs, or if it fails or stops, a builder can still
open the last working preview of the same thread. It keeps its original
expiry and access checks. The previous preview identifies its own commit
and gives no approval to merge or release the new one.

```quint
pure def stepPushKeepsCheckedPreview(before: App, via: str, after: App): bool =
  via == "push" implies
    after.previews == before.previews and
    before.threads.every(t => checkedOf(t, after) == checkedOf(t, before))
```

### A live preview opens only for a signed-in member whose role holds Preview

A preview address is not public. It opens for a person signed in to the
project's organization whose row of the permission table holds Preview
([Identity](../identity/index.md#each-role-may-do-what-its-row-of-the-permission-table-says-and-nothing-else)),
and the web app offers a preview link only to them. Anyone else, a
signed-out visitor, an invited person who has not accepted, a removed
member, a Reviewer on the share link or staff, is asked to sign in or is
refused, and an expired preview opens for nobody until its thread deploys
again. Opening one only counts it.

Open a checked server app at the root of its own HTTPS origin. An
application can use `/assets`, `/api`, a history router and deep links
unchanged. Separate member and client origins, revisions and environments.
The origin name never contains an access token. Exchange the signed
entry link for a secure, HTTP-only host cookie and redirect to `/`.
Validate the grant, revision, project, lifecycle and hostname on every
request. Closing the share or replacing the preview revokes that access
even in an open browser. Keep the grant out of app code and telemetry.

Keep a preview open while another thread changes or its entry link
renews in the background. Use the new link to open the app. Copy member
link copies the Studio address of that project, thread and revision.
The recipient signs in and opens it with their own membership. Never
put a signed entry link on the clipboard. A client uses Review instead.
Unsent input in the running app survives until the builder refreshes,
the origin, registration or revision changes, or access ends.
Refresh in Design asks for the current preview again. If the entry link
has expired, Studio opens the newly authorized link for that revision.
If Studio cannot get a link for a live preview, hide the old link and
let the builder refresh access in Build or Design without running the
build again. Wait for a valid link before offering to merge.
Renewing access keeps the viewport and any mark on the same preview.
If the project or preview is no longer available, discard the old link.

```quint
pure def mayOpenPreview(viewer: I::Role): bool = I::may(viewer, I::Preview)

pure def canOpenPreview(a: App, thread: int, viewer: I::Role): bool =
  a.threads.includes(thread) and isLive(a, thread) and mayOpenPreview(viewer)
pure def openPreview(a: App, thread: int, viewer: I::Role): App = { ...a, previewOpens: a.previewOpens + 1 }
```

### A member opens a live preview

```quint
pure def sometimesAPreviewWasOpened(a: App): bool = a.previewOpens > 0

pure val eval_witness_sometimesAPreviewWasOpened =
  (("push", 1, Developer), ("passChecks", 1, Developer), ("openPreview", 1, I::Developer, Developer))
```

### A preview left seven days is expired

The sweeper does not leave it live: the next thing that happens to it is a
new deploy or its end.

```quint
pure def leadsToPreviewExpired(a: App, later: App): bool =
  a.threads.every(t => (isLive(a, t) and isStale(a, t)) implies
    (not(isLive(later, t)) or previewOf(t, later).deployed > previewOf(t, a).deployed))

pure val fair_expirePreview = "weak"
```

### A preview nobody deploys to expires

```quint
pure def sometimesPreviewLapsed(a: App): bool = a.threads.some(t => previewOf(t, a).state == Lapsed)
```

### Two threads have live previews at once

```quint
pure def sometimesTwoPreviewsLive(a: App): bool = a.threads.select(t => isLive(a, t)).length() >= 2

pure val eval_witness_sometimesTwoPreviewsLive = (
  ("push", 1, Developer), ("passChecks", 1, Developer), ("push", 2, Developer), ("passChecks", 2, Developer)
)
```

## Story: Ship to production safely

> As an owner, I want production to take only a version whose checks passed
> and that an Owner or Admin approved, so that nothing reaches my users by
> accident.

Publish opens on Web unless a link selects another destination. The
destination picker keeps the thread, revision and approval request.
An ambiguous link stays invalid when switching destinations. Put release
history and rollback next to the release decision, before domain setup.
Before switching versions, explain that only code changes and the current
data and database migrations stay in place. Omit empty history and restore
panels.

In the general branch model a production request names the checked version
of one thread or main. Each thread and main can have one request open, so requests for
several threads can wait at once, and each is approved, declined or
deployed on its own. A newer pass on a thread closes only that thread's
request ([above](#a-pass-closes-only-the-request-for-the-branch-that-passed)),
so one thread can ship while another's newer push is being checked.

Studio publishes the client and its optional server together from checked main. Review a thread's
preview in Design before merging it. After the merge, Build checks main.
An imported project may already have a checked main without a thread.
Publish identifies the version and commit being reviewed. It links to a
live signed preview only for that commit, and shows search and sharing
details only from a matching merged build. If no matching preview or
details are available, Publish says so. An invalid or outdated thread or
revision link never selects a different build for approval.

A request to publish checked main appears in Waiting on you for the
active project's Owners and Admins. The link opens Publish for that
project, revision, commit, version and request. Approval, refusal and
promotion apply only to that request. If someone declines and requests the same commit
again, the old link and any pending passkey confirmation are stale.
Publish checks the current request again before acting.

The inbox entry reflects the original request time and its remaining
life. Delivery retries cannot extend the deadline or restore an older
entry. The request leaves the inbox when it is granted, declined,
superseded or expired, or the project is no longer active. A failed
check for another commit leaves the prior passing candidate unchanged.

An Owner or Admin approves that exact main revision with a passkey.
Publishing installs its checked artifact without merging a thread. A new
candidate needs its own approval. Slop serves the production
release at `org-<id>--prj-<id>.slop.tech`.
The public route identifies the organization, project, checked commit and
immutable Worker. Dispatch serves only the matching release, strips credentials
and isolates scripts from the Slop session. The wildcard excludes staging,
both cache services and both dedicated tenant hosts. Staging keeps the
configured smoke release on its own dedicated tenant host. Each other
staging server app gets a distinct staging origin.

For a server release the immutable Worker identity includes private code
and its resource scope. Pass application requests, including their method,
query, body and application credentials, only after resolving the same
grant and lifecycle policy as the page. Strip the mount, preview grant
and platform credentials. Static sites remain read-only. A browser in
the sandbox can send JSON to the mounted API without Slop cookies.

Use an application token on shared paths and keep their sandbox opaque.
Never forward a platform cookie or accept a browser's opaque origin as
proof of identity. On a dedicated app origin, including a verified
customer domain, an app can declare one `__Host-` session cookie. Allow
same-origin requests with only the app's own session. Require that exact
origin for browser writes. Scope the cookie to the host, project and
current domain claim or preview grant audience.
Keep it secure, HTTP-only and inaccessible to sibling sites. Preserve
logout and expiry. A new claim cannot use the previous claim's sessions.
Only a checked download on a dedicated app with its own session can
enable downloads in the sandbox. Carry that result from the checked
revision through private previews, publication and rollback. Shared
paths and static apps cannot opt in. Keep the rest of the sandbox
and credential boundaries intact. Only preserve a plain attachment
for a successful binary read. Never reflect a supplied filename,
inline content directive or unrelated upstream headers.
Forward the application's expected GitHub account header to its server
so a stale tab can detect an account switch. This value is a precondition
supplied by the client. It never grants access or identifies a session.
An app can declare names for public URL bindings. Derive each URL from
the validated host, never from source configuration or a forwarded header.

Numbered SQLite migrations belong to the private Worker. Apply them
to an empty database during verification, then to the selected preview
or approved production database. Take a recovery bookmark before changing
production. Apply every pending migration and its digest in the same
transaction. If a later statement fails against existing data, leave
earlier changes from the attempted release unapplied too. Refuse to
replace a recorded migration. A code rollback never reapplies
or undoes an earlier migration. A failed preparation keeps the old route.

Scheduled work belongs to the live release. Deliver the original schedule,
minute and active application origin only to the current production Worker. Reserve each
scheduled minute once for the project and schedule. Skip paused, suspended,
deleted and unapproved applications and every preview. A public request
cannot invoke the platform's database preparation or scheduler.
For each schedule keep the latest delivery time, release and outcome.
Publish shows when a background job fails, including a failure in work
the handler deferred. A failure of one job cannot prevent delivery to
the next application. Remove the delivery records and recovery bookmarks
when the application is purged.

Before uploading a checked Worker, reserve its exact name in the dispatch
account and namespace for the active project. A Worker carries independent
evidence of the organization, project and checked revision that made it.
Keep the upload record even if confirmation is lost or the revision never
goes live. Retrying the same build reuses that ownership claim immediately.
Confirmation requires the same active project policy that allowed the upload.
A deleted project cannot reserve another upload. Its existing
Workers remain available for restoration until [permanent removal](../projects/#after-30-days-the-sweeper-purges-a-deleted-project-and-a-purged-project-is-gone-for-ever).

The general branch model also allows a thread's checked version to go to
production before the thread is merged. In that case the deploy merges it,
and the request and its approval say so
("Merge and deploy …"): an approved deploy is the person's merge
([Chat](../chat/index.md#the-person-merges-a-thread-that-is-ready-for-review-the-project-chat-only-with-auto-merge-on-and-checks-passed)).
A thread's own version is offered only while the person could merge it
now: Chat reports it ready for review
([Chat](../chat/index.md#the-person-merges-a-thread-that-is-ready-for-review-the-project-chat-only-with-auto-merge-on-and-checks-passed)),
it is not marked Can't merge and the project is not mirrored to GitHub. It
must also be newer than every version merged to main, so that the deploy
moves main forward and never back; an older one is merged first, or its
agent pushes again. A merged or closed thread's own version is no longer
offered: production then takes main's checked version. Every merge to main
is checked as a push to a thread's branch is
([Checks](../checks/index.md#a-run-takes-a-push-or-a-merge-through-ten-stages-in-order-and-is-running-passed-failed-or-cancelled)),
reusing model and proof results only that a trusted run wrote
([Checks](../checks/index.md#a-run-on-main-reuses-its-model-and-proof-results-only-when-a-trusted-run-wrote-them)),
and main's checked version is the newest merge whose run on main passed,
which holds every merged change. In a project mirrored to GitHub the person
merges on the thread's pull request there
([Chat](../chat/index.md#in-a-project-mirrored-to-github-the-person-merges-on-the-threads-pull-request-there-and-auto-merge-and-merge-all-ready-are-off-while-the-mirror-is-on)),
so production takes main's checked version once that pull request has
merged and its run on main passed, and a deploy never merges past the pull
request. A merge that conflicts with main at deploy time fails the deploy:
production, main and the database stay as they were, the thread is marked
Can't merge and the approval is spent.

### A version is offered for production only while it can reach main

Main's checked version is offered once main has one. A thread's own
checked version is offered while Chat reports the thread ready for review,
it is not merged, not marked Can't merge, the project is not mirrored to
GitHub, and the version is newer than main's newest version. A request
closes by itself once its version is no longer the branch's checked
version, is no longer newer than production, or is no longer offered.

```quint
pure val branchValues = Set(0, 1, 2)

pure def offered(a: App, branch: int): bool =
  if (branch == 0) checkedOf(0, a) > 0
  else
    a.threads.includes(branch) and isReady(branch, a) and not(a.merged.includes(branch)) and
    not(a.cantMerge.includes(branch)) and not(a.mirrored) and checkedOf(branch, a) > newestOf(0, a)

pure def stillAsked(a: App, r: Request): bool =
  r.version == checkedOf(r.branch, a) and r.version > a.production and offered(a, r.branch)
pure def openRequests(a: App): List[Request] = a.requests.select(r => stillAsked(a, r))
pure def hasRequest(a: App, branch: int): bool = a.requests.some(r => r.branch == branch)
```

### Chat says when a thread becomes ready for review and when it stops being ready

A thread is ready for review when Chat says so
([Chat](../chat/index.md#the-person-merges-a-thread-that-is-ready-for-review-the-project-chat-only-with-auto-merge-on-and-checks-passed)),
and stops being ready when Chat sends it back to work or closes it. A
request for a thread that stops being ready closes.

```quint
pure def canSetReady(a: App, thread: int, on: bool): bool = thread > 0 and isReady(thread, a) != on
pure def setReady(a: App, thread: int, on: bool): App =
  val changed = { ...a, ready: a.ready.put(thread, on) }
  { ...changed, requests: openRequests(changed) }

pure val weight_setReady = 3
```

### An Owner, an Admin or a Developer asks for a thread's or main's checked version to go to production

Only when it is newer than production, it is offered, no request for that
thread or for main is already open and production is not stopped. Requests
for other threads may be open.

```quint
pure def mayBuild(who: Role): bool = who == Owner or who == Admin or who == Developer
pure def mayApprove(who: Role): bool = who == Owner or who == Admin

pure def canRequestApproval(a: App, branch: int, by: Role): bool =
  mayBuild(by) and not(hasRequest(a, branch)) and checkedOf(branch, a) > a.production and offered(a, branch) and
  (branch != 0 or a.publishing.length() == 0) and not(a.stopped)
pure def requestApproval(a: App, branch: int, by: Role): App =
  { ...a, requests: a.requests.append({ branch: branch, version: checkedOf(branch, a), given: false, approver: by }) }
```

### Only an Owner or an Admin approves a pending request

```quint
pure def isPending(a: App, branch: int): bool = a.requests.some(r => r.branch == branch and not(r.given))

pure def canApprove(a: App, branch: int, by: Role): bool = mayApprove(by) and isPending(a, branch)
pure def approve(a: App, branch: int, by: Role): App =
  { ...a, requests: a.requests.listMap(r => if (r.branch == branch) { ...r, given: true, approver: by } else r) }
```

### An Owner or an Admin can decline a pending request, which can then be asked again

Declining closes the request and counts it (the model calls this refusing).
Production does not change, and the same version can be asked for again.

```quint
pure def canRefuseApproval(a: App, branch: int, by: Role): bool = mayApprove(by) and isPending(a, branch)
pure def refuseApproval(a: App, branch: int, by: Role): App =
  { ...a, requests: a.requests.select(r => r.branch != branch), refusals: a.refusals + 1 }

pure def sometimesAskedAgain(a: App): bool = a.requests.some(r => not(r.given)) and a.refusals >= 1

pure val eval_witness_sometimesAskedAgain = (("push", 1, Developer), ("passChecks", 1, Developer),
  ("setReady", 1, true, Developer), ("requestApproval", 1, Developer), ("refuseApproval", 1, Admin),
  ("requestApproval", 1, Developer))
```

### An approval lasts one day

A request nobody answered and an approval nobody used are both closed when a
day passes. Production then needs a new request.

```quint
pure def stepApprovalLastsADay(before: App, via: str, after: App): bool =
  via == "elapse" implies after.requests.length() == 0
```

### Production takes the checked version once its approval is given

Unless production is stopped for an empty wallet. The version joins the
ones production has run, and the approval is used up. When it is a
thread's version, in the same step the thread is merged to main, and main
then holds the version production runs: main's newest and checked version
both become it. A request for a version that is now no newer than
production, or no longer offered, closes.

```quint
pure def isGiven(a: App, branch: int): bool = a.requests.some(r => r.branch == branch and r.given)

pure def released(branch: int, a: App): App =
  val v = checkedOf(branch, a)
  val live = { ...a, production: v, shipped: a.shipped.append(v), recorded: a.recorded + 1 }
  if (branch == 0) live
  else {
    ...live, newest: a.newest.put(0, v), checked: a.checked.put(0, v),
    merged: if (a.merged.includes(branch)) a.merged else a.merged.append(branch)
  }

pure def canPromote(a: App, branch: int): bool =
  isGiven(a, branch) and not(a.stopped) and (branch == 0 or a.publishing.length() == 0)
pure def promote(a: App, branch: int): App =
  val out = { ...released(branch, a), publishing: List() }
  { ...out, requests: openRequests(out) }

pure val weight_requestApproval = 4
pure val weight_approve = 4
pure val weight_promote = 4
```

### Publishing a checked main revision waits for its route to be installed

The approved main revision is queued with its exact commit and artifact.
Production changes after the runtime confirms that artifact is active.
The runtime verifies the checked Worker and its etag for static and server
releases alike. It reads the installed route back under the latest release
generation and checks the project, hostname, commit and exact Worker.
If the reply is lost, the same installed route confirms the release without
repeating its migration or installation. A different route cannot confirm
the request. If the required connections have changed since installation,
the runtime may still confirm the exact installed generation. It may only
read that route and verify its Worker. Any new installation or rollback
requires current connections. While a release is queued, the version
production already runs stays in place.
If a newer main revision passes checks during publication, Hosting holds its
result until the approved version finishes. A result still matching the
newest main revision then becomes a candidate with no approval of its own.
Finishing the first publication cannot promote or spend approval for the next one.

Queue a release only when exactly one approved request matches main.
Keep that request with the in-flight release until it settles.
If billing stops production or the request expires during publication, no
new work may start on that approval. Once production is running, read the
exact generation back without reserving a route, running a migration or
installing a Worker. Only the already installed release can be recorded,
once. If it is absent, discard the receipt and require a new request.
When a provider reply is inconclusive, keep the release pending and retry
the read.

```quint
pure def approvedRequests(a: App, branch: int): List[Request] =
  a.requests.select(r => r.branch == branch and r.given)
pure def canQueuePromotion(a: App, branch: int, by: Role): bool =
  branch == 0 and mayApprove(by) and canPromote(a, branch) and
  a.publishing.length() == 0 and approvedRequests(a, branch).length() == 1
pure def queuePromotion(a: App, branch: int, by: Role): App =
  { ...a, publishing: approvedRequests(a, branch) }

pure def canConfirmPromotion(a: App, version: int): bool =
  not(a.stopped) and not(hasRequest(a, 0)) and version == checkedOf(0, a) and
  a.publishing.some(r => r.version == version and r.branch == 0 and r.given and mayApprove(r.approver))
pure def confirmPromotion(a: App, version: int): App =
  val out = { ...released(0, a), publishing: List() }
  { ...out, requests: openRequests(out) }

pure def canDiscardPromotion(a: App, version: int): bool = canConfirmPromotion(a, version)
pure def discardPromotion(a: App, version: int): App = { ...a, publishing: List() }

pure def alwaysPublicationHasApproval(a: App): bool =
  a.publishing.length() <= 1 and a.publishing.every(r =>
    r.branch == 0 and r.given and mayApprove(r.approver) and stillAsked(a, r) and a.passed.includes(r.version))

pure def stepPublicationUsesOneApproval(before: App, via: str, after: App): bool =
  (after.publishing != before.publishing and after.publishing.length() > 0 implies
    (via == "queuePromotion" and not(before.stopped) and before.publishing.length() == 0 and
     after.publishing.every(r => before.requests.includes(r)))) and
  (via == "confirmPromotion" implies
    (canConfirmPromotion(before, after.production) and after.publishing.length() == 0 and
     after.requests.every(r => before.requests.includes(r))))
```

### A deploy to production that fails leaves production on the version it ran and its database as it was, and spends its approval

A version can fail to start, or its migration can fail. Production keeps
serving the version it ran, and nothing joins the versions it has run. A
migration the deploy began is undone from the restore point taken before
it, so the database holds every change it held before the deploy. The
deploy is all or nothing: its thread is not merged and main stays as it
was. The approval is used up, so a retry needs a new request and a new
approval; other requests stay as they were. The failure and its reason are
recorded in Team › Activity
([below](#every-production-deploy-rollback-and-secret-change-is-recorded-once))
and shown on Ship until the next deploy. A deploy whose merge conflicts with
main fails the same way
([below](#a-deploy-whose-merge-conflicts-with-main-fails-marks-its-thread-cant-merge-and-spends-its-approval)).

```quint
pure def canFailPromote(a: App, branch: int): bool = isGiven(a, branch) and not(a.stopped)
pure def failPromote(a: App, branch: int): App = {
  ...a, requests: a.requests.select(r => r.branch != branch),
  publishing: if (branch == 0) List() else a.publishing,
  failedDeploys: a.failedDeploys + 1, recorded: a.recorded + 1
}

pure def failedDeploy(via: str): bool = via == "failPromote" or via == "failMerge"

pure def stepAFailedDeployChangesNothingButSpendsItsApproval(before: App, via: str, after: App): bool =
  (failedDeploy(via) implies
    (after.production == before.production and after.shipped == before.shipped and
     newestOf(0, after) == newestOf(0, before) and checkedOf(0, after) == checkedOf(0, before) and
     after.merged == before.merged and after.database == before.database and after.points == before.points and
     after.requests.every(r => before.requests.includes(r)) and
     before.requests.some(r => r.given and not(after.requests.includes(r))) and
     after.failedDeploys == before.failedDeploys + 1)) and
  (after.failedDeploys != before.failedDeploys implies failedDeploy(via))

pure def alwaysFailedDeploysAreCounted(a: App): bool = a.failedDeploys >= 0

pure def sometimesShippedAfterAFailedDeploy(a: App): bool = a.failedDeploys >= 1 and a.production > 0

pure val eval_witness_sometimesShippedAfterAFailedDeploy = (
  ("push", 1, Developer), ("passChecks", 1, Developer), ("setReady", 1, true, Developer),
  ("requestApproval", 1, Developer), ("approve", 1, Admin), ("failPromote", 1, Admin),
  ("requestApproval", 1, Developer), ("approve", 1, Owner), ("promote", 1, Owner)
)
```

### A deploy whose merge conflicts with main fails, marks its thread Can't merge and spends its approval

Its thread's version is no longer offered until its agent rebases it.

```quint
pure def canFailMerge(a: App, branch: int): bool =
  isGiven(a, branch) and not(a.stopped) and branch > 0 and not(a.merged.includes(branch))
pure def failMerge(a: App, branch: int): App =
  val marked = {
    ...a, failedDeploys: a.failedDeploys + 1, recorded: a.recorded + 1,
    cantMerge: if (a.cantMerge.includes(branch)) a.cantMerge else a.cantMerge.append(branch)
  }
  { ...marked, requests: openRequests(marked) }

pure def stepAConflictMarksItsThread(before: App, via: str, after: App): bool =
  via == "failMerge" implies
    before.requests.some(r => r.given and r.branch > 0 and after.cantMerge.includes(r.branch) and not(offered(after, r.branch)))

pure def sometimesConflictAtDeploy(a: App): bool =
  a.cantMerge.length() >= 1 and a.failedDeploys >= 1 and a.production == 0

pure val eval_witness_sometimesConflictAtDeploy = (
  ("push", 1, Developer), ("passChecks", 1, Developer), ("setReady", 1, true, Developer),
  ("requestApproval", 1, Developer), ("approve", 1, Admin), ("failMerge", 1, Admin)
)
```

### A thread marked Can't merge is not merged

```quint
pure def alwaysCantMergeIsUnmerged(a: App): bool = a.cantMerge.every(t => not(a.merged.includes(t)))
```

### A builder turns the mirror to GitHub on and off, and turning it on closes an open approval for a thread that is not merged

([Projects](../projects/index.md#a-builder-turns-the-mirror-to-their-own-github-on-and-off-and-a-mirrored-project-is-reviewed-there))
A request for main's checked version stays open.

```quint
pure def canSetMirrored(a: App, on: bool, by: Role): bool = mayBuild(by) and on != a.mirrored
pure def setMirrored(a: App, on: bool, by: Role): App =
  val changed = { ...a, mirrored: on }
  { ...changed, requests: openRequests(changed) }
```

### A thread is merged on its pull request in a project mirrored to GitHub, or in VibeCloud otherwise, and main then has a new version to check

Only a thread with a preview, not marked Can't merge, and not merged yet;
outside GitHub, only one Chat reports ready for review, where the person
merges it or the project chat does with auto-merge on
([Chat](../chat/index.md#the-person-merges-a-thread-that-is-ready-for-review-the-project-chat-only-with-auto-merge-on-and-checks-passed)).
The merge is a new version on main, checked as a push is; until its run
passes, main's checked version stays as it was. A request for a version no
longer newer than main's newest closes.

```quint
pure def canMerge(a: App, thread: int): bool =
  a.threads.includes(thread) and not(a.merged.includes(thread)) and not(a.cantMerge.includes(thread)) and
  (a.mirrored or isReady(thread, a))
pure def merge(a: App, thread: int): App =
  val done = { ...a, merged: a.merged.append(thread), pushed: a.pushed + 1, newest: a.newest.put(0, a.pushed + 1) }
  { ...done, requests: openRequests(done) }

pure def sometimesShippedFromAPullRequest(a: App): bool =
  a.mirrored and a.production > 0 and a.production == checkedOf(0, a) and a.merged.length() > 0

pure val eval_witness_sometimesShippedFromAPullRequest = (
  ("setMirrored", true, Developer), ("push", 1, Developer), ("passChecks", 1, Developer),
  ("merge", 1, Developer), ("passMainChecks", Developer),
  ("requestApproval", 0, Developer), ("approve", 0, Owner), ("promote", 0, Owner)
)
```

### A verified update to main is checked, and main's checked version is its newest update whose run passed

([Checks](../checks/index.md#a-run-takes-a-push-or-a-merge-through-ten-stages-in-order-and-is-running-passed-failed-or-cancelled))
A failed run on main leaves main's checked version as it was, and Checks
opens it in the project chat
([Checks](../checks/index.md#a-failed-run-on-main-can-be-opened-in-the-project-chat)).
A pass closes a request for main's older checked version. If the managed Git
repository confirms a direct update to main, that update advances main's newest
version and leaves its previous checked version in place until checks pass.
A thread's request closes if its version can no longer reach the newer main.

```quint
pure def canReceiveMainPush(a: App): bool = true
pure def receiveMainPush(a: App): App =
  val received = { ...a, pushed: a.pushed + 1, newest: a.newest.put(0, a.pushed + 1) }
  { ...received, requests: openRequests(received) }

pure def canPassMainChecks(a: App): bool = checkedOf(0, a) < newestOf(0, a) and a.publishing.length() == 0
pure def passMainChecks(a: App): App = {
  ...a, checked: a.checked.put(0, newestOf(0, a)), passed: a.passed.append(newestOf(0, a)),
  requests: a.requests.select(r => r.branch != 0)
}
```

### A deploy to production merges its thread to main first, and production then runs main

A deploy of main's checked version merges nothing. In a project mirrored to
GitHub a deploy never merges: its thread was merged on its pull request.
Only a merge on a pull request or in VibeCloud merges a thread. Those merges
and a verified direct update in the managed Git repository move main's newest
version. Main's checked version also moves when its checks pass. Rollback
and a failed deploy both leave main as it is.

```quint
pure def stepDeployMergesItsThread(before: App, via: str, after: App): bool =
  (via == "promote" implies
    (after.production == checkedOf(0, after) and
     before.requests.some(r =>
       r.given and r.version == after.production and (r.branch == 0 or after.merged.includes(r.branch))))) and
  ((via == "promote" and before.mirrored) implies after.merged == before.merged) and
  (via == "merge" implies (after.merged.length() == before.merged.length() + 1 and newestOf(0, after) == after.pushed)) and
  ((via != "promote" and via != "merge") implies
    (after.merged == before.merged and
     (if (via == "receiveMainPush") newestOf(0, after) == after.pushed and after.pushed == before.pushed + 1
      else newestOf(0, after) == newestOf(0, before)) and
     (via == "passMainChecks" or checkedOf(0, after) == checkedOf(0, before))))
```

### Nothing reaches production that has not passed checks and been approved by an Owner or Admin

Production moves only to a version under an approval an Owner or Admin
gave for it, or to a version it has already run; and a version joins the
ones production has run only by such a release. The approval for an
in-flight main release remains evidence for that release alone, even if
the open request closed before the provider replied.

```quint
pure def givenFor(a: App, version: int): bool =
  a.requests.concat(a.publishing).some(r => r.given and r.version == version and mayApprove(r.approver))

pure def stepProductionNeedsApproval(before: App, after: App): bool =
  after.production != before.production implies
    (before.shipped.includes(after.production) or givenFor(before, after.production))

pure def stepOnlyAReleaseJoinsTheVersionsRun(before: App, after: App): bool =
  after.shipped != before.shipped implies
    (after.shipped == before.shipped.append(after.production) and givenFor(before, after.production))
```

### An open request is for its branch's offered checked version, newer than production and passed, and a given one came from an Owner or Admin

```quint
pure def alwaysApprovalIsSound(a: App): bool =
  a.requests.every(r => stillAsked(a, r) and a.passed.includes(r.version) and (r.given implies mayApprove(r.approver)))
```

### Production runs only a version that was pushed, and no branch's checked version is newer than its newest push

Every version that passed its checks was pushed, main's newest version too.

```quint
pure def alwaysVersionsAreOrdered(a: App): bool =
  0 <= a.production and a.production <= a.pushed and
  0 <= checkedOf(0, a) and checkedOf(0, a) <= newestOf(0, a) and newestOf(0, a) <= a.pushed and
  a.started.every(t =>
    t > 0 and 0 <= checkedOf(t, a) and checkedOf(t, a) <= newestOf(t, a) and newestOf(t, a) <= a.pushed) and
  a.passed.every(v => 0 < v and v <= a.pushed)
```

### Every version production has run passed its checks, and the one it runs now is among them

So did main's checked version.

```quint
pure def alwaysShippedPassedChecks(a: App): bool =
  a.shipped.every(v => a.passed.includes(v)) and
  (a.production == 0 or a.shipped.includes(a.production)) and
  (checkedOf(0, a) > 0 implies a.passed.includes(checkedOf(0, a)))
```

### Version numbers only grow

The newest pushed version, and each thread's and main's newest pushed and
newest checked version, never go back. Only production does, by a
rollback.

```quint
pure def stepVersionsOnlyGrow(before: App, after: App): bool =
  after.pushed >= before.pushed and
  newestOf(0, after) >= newestOf(0, before) and checkedOf(0, after) >= checkedOf(0, before) and
  before.started.every(t => newestOf(t, after) >= newestOf(t, before) and checkedOf(t, after) >= checkedOf(t, before))
```

### Every production deploy, rollback and secret change is recorded once

Each adds one entry to Team › Activity under Shipping, saying who, when and
from which channel: a deploy with the version, a deploy that failed or
whose merge conflicted with the version and why, a rollback with the
version it restored, and a secret change (set, or removed from one
environment or both) with its name and environment, never its value
([Identity](../identity/index.md#every-membership-change-rename-and-staff-action-is-recorded-once-and-only-an-owner-or-an-admin-reads-the-record)).
The approval that let a deploy or a secret change through is its own entry,
written by Approvals.

```quint
pure def deployOrSecretChange(via: str): bool =
  via == "promote" or via == "confirmPromotion" or failedDeploy(via) or via == "rollBack" or via == "setPreviewSecret" or
  via == "setProductionSecret" or via == "removeSecret"

pure def stepDeploysRollbacksAndSecretsAreRecorded(before: App, via: str, after: App): bool =
  deployOrSecretChange(via) implies after.recorded == before.recorded + 1
```

### Every database restore and every custom domain added or removed is recorded once

Each adds one entry to Team › Activity under Shipping, saying who, when and
from which channel: a restore when the copy replaces production's database,
with the point it went back to, and a domain when it is added or removed,
with its name. Making
a copy changes nothing in production and is not recorded. The approval that
let a restore through is its own entry, written by Approvals.

```quint
pure def restoreOrDomain(via: str): bool = via == "swapIn" or via == "addDomain" or via == "removeDomain"

pure def stepRestoresAndDomainsAreRecorded(before: App, via: str, after: App): bool =
  restoreOrDomain(via) implies after.recorded == before.recorded + 1
```

### Nothing else in hosting adds an entry to the record, and nothing takes one away

```quint
pure def recordedHere(via: str): bool = deployOrSecretChange(via) or restoreOrDomain(via)

pure def stepOnlyRecordedChangesAddAnEntry(before: App, via: str, after: App): bool =
  not(recordedHere(via)) implies after.recorded == before.recorded
```

### Production can run an approved version while a newer push is still unchecked

```quint
pure def sometimesShipped(a: App): bool =
  a.production > 0 and a.started.some(t => newestOf(t, a) > checkedOf(t, a))

pure val eval_witness_sometimesShipped = (
  ("push", 1, Developer), ("passChecks", 1, Developer), ("setReady", 1, true, Developer),
  ("requestApproval", 1, Developer), ("approve", 1, Admin), ("promote", 1, Admin), ("push", 2, Developer)
)
```

### One thread ships under its approval while another thread's newer push is checked

```quint
pure def sometimesOneShipsWhileAnotherIsChecked(a: App): bool =
  a.production > 0 and a.threads.some(t => not(a.merged.includes(t)) and checkedOf(t, a) > a.production)

pure val eval_witness_sometimesOneShipsWhileAnotherIsChecked = (
  ("push", 1, Developer), ("passChecks", 1, Developer), ("setReady", 1, true, Developer),
  ("requestApproval", 1, Developer), ("approve", 1, Admin),
  ("push", 2, Developer), ("passChecks", 2, Developer), ("promote", 1, Admin)
)
```

### Billing pauses the project's builds at a cap or for an empty wallet, and stops production once the wallet has been empty 72 hours, until a top-up

Hosting follows billing: builds pause when the organization's spend or the
project's reaches its cap, the wallet is empty or the plan charge was
declined
([Billing](../billing/index.md#a-projects-builds-and-previews-are-paused-exactly-when-its-own-spend-has-reached-its-own-cap-or-everyones-are)),
and production stops after the wallet has been empty 72 hours
([Billing](../billing/index.md#production-stays-up-until-the-wallet-is-empty-and-for-72-hours-after-then-stops)).
A top-up, a plan payment, releasing a domain hold or restoring a project
with funds in the wallet can restart production
([Billing](../billing/index.md#a-payment-a-released-hold-or-restoring-a-deleted-project-can-restart-production)),
and builds resume only once production is back. Stopped production is
always paused. Stopping closes an open request or approval for production:
a deploy is refused while production is stopped, never queued, and after the
restart it needs a new request. Recording a route already installed before
the stop does not approve or start a deployment.

```quint
pure def canPauseBuilds(a: App): bool = not(a.paused)
pure def pauseBuilds(a: App): App = { ...a, paused: true }

pure def canResumeBuilds(a: App): bool = a.paused and not(a.stopped)
pure def resumeBuilds(a: App): App = { ...a, paused: false }

pure def canStopProduction(a: App): bool = not(a.stopped)
pure def stopProduction(a: App): App = { ...a, stopped: true, paused: true, requests: List() }

pure def canRestartProduction(a: App): bool = a.stopped
pure def restartProduction(a: App): App = { ...a, stopped: false }

pure def alwaysStoppedProductionIsPausedWithNothingToApprove(a: App): bool =
  a.stopped implies (a.paused and a.requests.length() == 0)
```

### While production is stopped no deploy, rollback or database restore runs, and while builds are paused nothing with a monthly fee starts

Until a top-up brings production back, it stays on the version it runs,
nothing joins the versions it has run, no deploy fails, no request for
production is open, and the database, its restore points and a restored copy
waiting stay as they are. Ship shows
production stopped with a top-up instead of these controls. While the
project's builds are paused, at a cap, for an empty wallet or a declined
plan charge, no monthly fee is accepted and Postgres, a long-running service and a custom domain do not
start; what already runs keeps its fee, which billing charges only while
production is up
([Billing](../billing/index.md#a-fixed-fee-is-charged-only-after-its-price-was-shown-and-accepted)).
Merging, rolling back and restoring spend nothing, so a pause alone stops
none of them.

```quint
pure def stepNothingStartsWhileStoppedOrPaused(before: App, via: str, after: App): bool =
  (before.stopped implies
    (after.production == before.production and after.shipped == before.shipped and
     after.rollbacks == before.rollbacks and after.failedDeploys == before.failedDeploys and
     after.database == before.database and after.points == before.points and after.copy == before.copy and
     after.requests.length() == 0)) and
  (before.paused implies
    (after.fees.subseteq(before.fees) and
     (before.engine == Sqlite implies after.engine == Sqlite) and
     (before.service == NoService implies after.service == NoService) and
     (before.domain == NoDomain implies after.domain == NoDomain)))
```

### Production can be stopped with a version live

```quint
pure def sometimesStoppedWithAVersionLive(a: App): bool = a.stopped and a.production > 0

pure val eval_witness_sometimesStoppedWithAVersionLive = (
  ("push", 1, Developer), ("passChecks", 1, Developer), ("setReady", 1, true, Developer), ("requestApproval", 1, Developer), ("approve", 1, Owner), ("promote", 1, Owner),
  ("stopProduction", Owner)
)
```

### Production stays up while the project's builds are paused, and can still be rolled back

```quint
pure def sometimesRolledBackWhilePaused(a: App): bool =
  a.paused and not(a.stopped) and a.rollbacks >= 1

pure val eval_witness_sometimesRolledBackWhilePaused = (
  ("push", 1, Developer), ("passChecks", 1, Developer), ("setReady", 1, true, Developer), ("requestApproval", 1, Developer), ("approve", 1, Owner), ("promote", 1, Owner),
  ("push", 2, Developer), ("passChecks", 2, Developer), ("pauseBuilds", Owner), ("setReady", 2, true, Developer),
  ("requestApproval", 2, Developer), ("approve", 2, Admin), ("promote", 2, Admin), ("rollBack", 1, Owner)
)
```

## Story: Take it back

> As an owner, I want to put production back on the version before in one
> step, without losing anything my users wrote since, so that a bad release
> costs minutes.

### An Owner or an Admin puts production back on any other version it has run, in one step

However many releases ago, and whether its number is lower or higher: a
rollback can itself be undone. Not while production is stopped for an empty
wallet. Every checked version stays as it is, and main too. A request
for a version no newer than the one restored closes, because production
would not move forward by it. For a managed release the request queues
the switch without changing production. Retain the checked artifact for
each published version. Only a confirmed switch to that exact artifact
applies the rollback. If production stops during the switch, recheck the
same artifact and route generation on restart before recording the rollback.
A missing release leaves the current site live.

```quint
pure val versionValues = Set(1, 2, 3)

pure def canRollBack(a: App, version: int, by: Role): bool =
  mayApprove(by) and a.shipped.includes(version) and version != a.production and not(a.stopped) and a.publishing.length() == 0
pure def canQueueRollBack(a: App, version: int, by: Role): bool =
  canRollBack(a, version, by)
pure def queueRollBack(a: App, version: int, by: Role): App = a
pure def rollBack(a: App, version: int, by: Role): App =
  val back = { ...a, production: version, rollbacks: a.rollbacks + 1, recorded: a.recorded + 1 }
  { ...back, requests: openRequests(back) }
```

### A rollback can be undone in one step

Two releases and two rollbacks later production is back on the newest
version: the second rollback restored a version newer than the one running.

```quint
pure def sometimesRollbackUndone(a: App): bool =
  a.rollbacks == 2 and a.shipped.length() == 2 and a.production == checkedOf(0, a)

pure val eval_witness_sometimesRollbackUndone = (
  ("push", 1, Developer), ("passChecks", 1, Developer), ("setReady", 1, true, Developer), ("requestApproval", 1, Developer), ("approve", 1, Owner), ("promote", 1, Owner),
  ("push", 2, Developer), ("passChecks", 2, Developer), ("setReady", 2, true, Developer), ("requestApproval", 2, Developer), ("approve", 2, Admin), ("promote", 2, Admin),
  ("queueRollBack", 1, Owner), ("rollBack", 1, Owner), ("rollBack", 2, Admin)
)
```

### No version production has run is forgotten

So a version that can be restored today can be restored later: the only one
that cannot be restored is the one running.

```quint
pure def stepShippedIsKept(before: App, after: App): bool =
  before.shipped.every(v => after.shipped.includes(v))
```

### The production database takes migrations and writes once a version is live

Each change first keeps the database as it was as a restore point, taken
that day. Production stopped for an empty wallet takes none.

```quint
pure def canWriteDatabase(a: App): bool = a.production > 0 and not(a.stopped)
pure def writeDatabase(a: App): App =
  { ...a, database: a.database + 1, points: a.points.append({ taken: a.day, changes: a.database }) }
```

### A restore point is taken before every migration

And before every write, so the database can go back to any day of the last
30.

```quint
pure def stepRestorePointBeforeEveryChange(before: App, via: str, after: App): bool =
  via == "writeDatabase" implies after.points == before.points.append({ taken: before.day, changes: before.database })
```

### The production database is restored into a copy, to a point taken in the last 30 days, and replaces production's database only with an Owner's or an Admin's approval

The 30 days are the same for every engine, SQLite or Postgres. A restore is
an Owner's or an Admin's own step, or an agent's request, which reaches every
Owner and Admin as an approval
([Approvals](../approvals/index.md#an-agent-raises-a-question-or-an-approval-vibecloud-only-a-question)).
An Owner or an Admin restores the copy, and an Owner or an Admin swaps it in;
a Developer, a Billing member or a Reviewer can do neither, nor ask for it.
Neither runs while production is stopped for an empty wallet. Nothing else
takes the database back. The swap is recorded
([below](#every-database-restore-and-every-custom-domain-added-or-removed-is-recorded-once)).

```quint
pure val restoreDays = 30
pure val pointValues = Set(0, 1, 2)

pure def canRestoreToCopy(a: App, point: int, by: Role): bool =
  mayApprove(by) and not(a.stopped) and a.points.some(p => p.changes == point and a.day - p.taken <= restoreDays)
pure def restoreToCopy(a: App, point: int, by: Role): App = { ...a, copy: point }

pure def canSwapIn(a: App, by: Role): bool = mayApprove(by) and a.copy >= 0 and not(a.stopped)
pure def swapIn(a: App, by: Role): App = { ...a, database: a.copy, copy: -1, recorded: a.recorded + 1 }

pure def stepOnlyASwapTakesTheDatabaseBack(before: App, via: str, after: App): bool =
  after.database < before.database implies (via == "swapIn" and after.database == before.copy)
```

### Production's database can be restored to a point before later changes

```quint
pure def sometimesDatabaseRestored(a: App): bool = a.points.some(p => p.changes > a.database)

pure val eval_witness_sometimesDatabaseRestored = (
  ("push", 1, Developer), ("passChecks", 1, Developer), ("setReady", 1, true, Developer), ("requestApproval", 1, Developer), ("approve", 1, Owner), ("promote", 1, Owner),
  ("writeDatabase", Developer), ("writeDatabase", Developer), ("restoreToCopy", 0, Owner), ("swapIn", Admin)
)
```

### A code rollback never rolls back the database

```quint
pure def stepRollbackKeepsTheDatabase(before: App, after: App): bool =
  (after.production < before.production or after.rollbacks > before.rollbacks) implies
    after.database == before.database
```

### The database is SQLite until an Owner, an Admin or a Developer asks for Postgres, after accepting its monthly fee, and the move keeps every change

Not while the project's builds are paused. Nothing but the request
provisions Postgres, and it is not undone. It
starts at the smallest size, 0.025 vCPU, 0.5 GB memory, 1 GB disk and 1 GB
egress a month. CPU, memory, disk and egress contribute 50, 500, 15 and 5
cents respectively at the [listed prices](../product/prd.md#pricing).
The monthly quote applies the 1.80 multiplier to their sum. VibeCloud runs
Postgres on Railway, which Cloudflare cannot host, so an export carries it
as a `pg_dump` file listed as needing a host of the person's own
([Projects](../projects/index.md#an-export-holds-the-repository-the-data-the-secrets-names-what-needs-another-host-and-a-deploy-file-and-leaves-none-of-them-out)).

```quint
pure val starterMonthlyProviderCents = 50 + 500 + 15 + 5

pure def canAskForPostgres(a: App, by: Role): bool =
  mayBuild(by) and a.engine == Sqlite and a.fees.contains(PostgresFee) and not(a.paused)
pure def askForPostgres(a: App, by: Role): App = { ...a, engine: Postgres }

pure def stepPostgresOnlyWhenAsked(before: App, via: str, after: App): bool =
  after.engine != before.engine implies
    (via == "askForPostgres" and after.engine == Postgres and after.database == before.database)

pure def sometimesPostgresWithData(a: App): bool = a.engine == Postgres and a.database >= 1
```

### Data, restore points, a restored copy and rollbacks exist only once a version has shipped

No count of changes is ever negative.

```quint
pure def alwaysShippedBeforeData(a: App): bool =
  a.database >= 0 and a.rollbacks >= 0 and a.copy >= -1 and a.points.every(p => p.changes >= 0) and
  ((a.database > 0 or a.rollbacks > 0 or a.copy >= 0 or a.points.length() > 0) implies a.production > 0)
```

### Production can be rolled back with the data written since kept

```quint
pure def sometimesRolledBack(a: App): bool =
  a.rollbacks >= 1 and a.database >= 1 and a.production < checkedOf(0, a)

pure val eval_witness_sometimesRolledBack = (
  ("push", 1, Developer), ("passChecks", 1, Developer), ("setReady", 1, true, Developer), ("requestApproval", 1, Developer), ("approve", 1, Owner), ("promote", 1, Owner),
  ("push", 2, Developer), ("passChecks", 2, Developer), ("setReady", 2, true, Developer), ("requestApproval", 2, Developer), ("approve", 2, Admin), ("promote", 2, Admin),
  ("writeDatabase", Developer), ("rollBack", 1, Owner)
)
```

### After a rollback production can be more than one release behind the newest

Main's checked version and an older one have both run, and production
is on a version older than both.

```quint
pure def sometimesSkippedBack(a: App): bool =
  a.rollbacks >= 1 and a.shipped.includes(checkedOf(0, a)) and
  a.shipped.some(v => a.production < v and v < checkedOf(0, a))

pure val eval_witness_sometimesSkippedBack = (
  ("push", 1, Developer), ("passChecks", 1, Developer), ("setReady", 1, true, Developer), ("requestApproval", 1, Developer), ("approve", 1, Owner), ("promote", 1, Owner),
  ("push", 2, Developer), ("passChecks", 2, Developer), ("setReady", 2, true, Developer), ("requestApproval", 2, Developer), ("approve", 2, Admin), ("promote", 2, Admin),
  ("push", 3, Developer), ("passChecks", 3, Developer), ("setReady", 3, true, Developer), ("requestApproval", 3, Developer), ("approve", 3, Owner), ("promote", 3, Owner),
  ("rollBack", 1, Owner)
)
```

## Story: Run a long-lived backend

> As a builder, I want a backend that needs a long-running process to run as
> a service whose monthly fee I saw and accepted first, and to sleep when
> nobody uses it, so that I never pay for something I did not agree to.

### A fixed fee is accepted, once its monthly price was shown, by whoever may start what it pays for

Postgres and a long-running service by an Owner, an Admin or a Developer, a
custom domain by an Owner or an Admin. Each is accepted once, and none while
the project's builds are paused. On screen a fixed fee is called a monthly
fee. To accept a Postgres or service fee the caller echoes the monthly price
in cents and the starter CPU and memory limits from the current quote for
that resource. A missing or stale value requires a fresh quote. Reading an
estimate does not grant permission to provision anything.

```quint
pure def mayStart(fee: FixedFee, by: Role): bool = if (fee == DomainFee) mayApprove(by) else mayBuild(by)

pure def canAcceptDomainFee(a: App, by: Role): bool =
  mayApprove(by) and not(a.fees.contains(DomainFee)) and not(a.paused)
pure def acceptDomainFee(a: App, by: Role): App = { ...a, fees: a.fees.union(Set(DomainFee)) }

pure def canAcceptBuilderFee(a: App, fee: FixedFee, by: Role): bool =
  mayBuild(by) and fee != DomainFee and not(a.fees.contains(fee)) and not(a.paused)
pure def acceptBuilderFee(a: App, fee: FixedFee, by: Role): App = { ...a, fees: a.fees.union(Set(fee)) }
```

### Nothing with a fixed fee starts before its fee was accepted

Postgres, a custom domain and a long-running service each run only once
their monthly fee was accepted.

```quint
pure def alwaysFixedFeesAcceptedFirst(a: App): bool =
  (a.engine == Postgres implies a.fees.contains(PostgresFee)) and
  (a.domain != NoDomain implies a.fees.contains(DomainFee)) and
  (a.service != NoService implies a.fees.contains(ServiceFee))
```

### A backend that declares a long-running process runs as a service only after its monthly fee was accepted, sleeps when idle and wakes on a request

An Owner, an Admin or a Developer starts it, while the project's builds are
not paused. Its size is what the agent
declared for it. Before the agent declares a size, Publish can show a
starter-size estimate using the Postgres resources above. An estimate
does not authorize provisioning or establish that the service is live.
The actual quote uses the same calculation as Postgres, that size's provider price
from the [provider prices](../product/prd.md#pricing) times 1.80 in credits. VibeCloud
runs it on Railway, so an export lists it, with its Dockerfile, as needing
a host of the person's own
([Projects](../projects/index.md#an-export-holds-the-repository-the-data-the-secrets-names-what-needs-another-host-and-a-deploy-file-and-leaves-none-of-them-out)).

```quint
pure def canStartService(a: App, by: Role): bool =
  mayBuild(by) and a.service == NoService and a.fees.contains(ServiceFee) and not(a.paused)
pure def startService(a: App, by: Role): App = { ...a, service: Running }

pure def canSleepService(a: App): bool = a.service == Running
pure def sleepService(a: App): App = { ...a, service: Asleep }

pure def canWakeService(a: App): bool = a.service == Asleep
pure def wakeService(a: App): App = { ...a, service: Running }
```

### A service nobody uses sleeps

```quint
pure def sometimesServiceAsleep(a: App): bool = a.service == Asleep
```

## Story: Keep secrets in their environment

> As an owner, I want each secret set by name for the preview or for
> production, never shown again and never handed to the other environment,
> so that a preview cannot read what production runs on.

### An Owner or an Admin sets a secret by name for the preview or for production, and its value is never shown again

Hosted project settings record a name for one environment at a time.
They never ask for a value. Recording an existing name for the same
environment requires no change or approval. A name may still be recorded
separately in the other environment. Declarations alone neither supply
credentials to the application nor change a deployed Worker.

The app keeps the name only. The value has a secret type: the check refuses
a spec that puts it anywhere it could be read, and nothing here lets it out.
An export carries each secret by name only, in `.env.example`, never its
value, and the exported deploy file stops until the person sets it in their
own account
([Projects](../projects/index.md#an-export-holds-the-repository-the-data-the-secrets-names-what-needs-another-host-and-a-deploy-file-and-leaves-none-of-them-out)).

```quint
type SecretValue = str
type Place = InPreview | InProduction | InBoth

pure def canSetPreviewSecret(a: App, by: Role): bool = mayApprove(by)
pure def setPreviewSecret(a: App, name: str, value: SecretValue, by: Role): App =
  { ...a, previewSecrets: a.previewSecrets.union(Set(name)), recorded: a.recorded + 1 }

pure def canSetProductionSecret(a: App, by: Role): bool = mayApprove(by)
pure def setProductionSecret(a: App, name: str, value: SecretValue, by: Role): App =
  { ...a, productionSecrets: a.productionSecrets.union(Set(name)), recorded: a.recorded + 1 }
```

### An Owner or an Admin removes a secret by name from the preview, from production or from both, as one secret change

The next deploy to that environment runs without it.

```quint
pure def fromPreview(place: Place): bool = place == InPreview or place == InBoth
pure def fromProduction(place: Place): bool = place == InProduction or place == InBoth

pure def canRemoveSecret(a: App, name: str, place: Place, by: Role): bool =
  mayApprove(by) and
  (fromPreview(place) implies a.previewSecrets.contains(name)) and
  (fromProduction(place) implies a.productionSecrets.contains(name))
pure def removeSecret(a: App, name: str, place: Place, by: Role): App = {
  ...a, recorded: a.recorded + 1,
  previewSecrets: if (fromPreview(place)) a.previewSecrets.exclude(Set(name)) else a.previewSecrets,
  productionSecrets: if (fromProduction(place)) a.productionSecrets.exclude(Set(name)) else a.productionSecrets
}

pure def sometimesSecretRemovedFromOneEnvironment(a: App): bool =
  a.productionSecrets.exists(n => not(a.previewSecrets.contains(n))) and a.recorded >= 3

pure val eval_witness_sometimesSecretRemovedFromOneEnvironment = (
  ("setPreviewSecret", "API_URL", "a", Owner), ("setProductionSecret", "API_URL", "b", Admin),
  ("removeSecret", "API_URL", InPreview, Owner)
)
```

### A secret reaches only the environment it was set for

What the preview receives grows only when a secret is set for the preview,
and what production receives only when one is set for production; either
shrinks only when a secret is removed from it. A deploy, a release or a
rollback never carries a secret across.

```quint
pure def stepSecretsStayInTheirEnvironment(before: App, via: str, after: App): bool =
  (via == "setPreviewSecret" or after.previewSecrets.subseteq(before.previewSecrets)) and
  (via == "setProductionSecret" or after.productionSecrets.subseteq(before.productionSecrets)) and
  (via == "removeSecret" or before.previewSecrets.subseteq(after.previewSecrets)) and
  (via == "removeSecret" or before.productionSecrets.subseteq(after.productionSecrets))
```

### One name can be set in both environments while another is production's alone

```quint
pure def sometimesSecretsDiffer(a: App): bool =
  a.previewSecrets.exists(n => a.productionSecrets.contains(n)) and
  a.productionSecrets.exists(n => not(a.previewSecrets.contains(n)))

pure val eval_witness_sometimesSecretsDiffer = (
  ("setPreviewSecret", "API_URL", "a", Owner), ("setProductionSecret", "API_URL", "b", Admin),
  ("setProductionSecret", "LIVE_KEY", "c", Owner)
)
```

## Story: Use my own domain

> As an owner, I want to link a domain I control or buy a domain through
> Slop, so that people can find my app at a stable address.

A published app has a Slop address. Before the first release, Ship distinguishes
an unavailable publishing service from a project waiting for a checked main
revision and explains how to reach the next step. Linking a domain requires
a live production release. Under Address in Ship, an Owner or Admin
can also link a domain. Show the monthly hosting price before accepting a
specific name. Reject a changed quote. Give the owner both DNS records to
copy. The TXT record proves control for this project and this request. The
CNAME directs traffic to the platform. Refresh shows the latest check.
Check pending records automatically and periodically recheck active names.
Only display Live when ownership, the certificate, the route and production
are all active. Never serve another project's release on a name.

In the one-year pilot, Eliza Labs Inc registers the domain with Cloudflare
and licenses it to the buyer under the
[registration terms](../billing/index.md#a-domain-order-reserves-the-entire-price-from-paid-balance-and-settles-or-releases-once).
Show the exact name, term, initial price, renewal price and expiry of the offer before
requesting approval. Show the registration separately from monthly hosting.
An authorized wallet holder confirms the purchase and the registration
terms. Reserve the full amount from paid funds before submitting the order.
Capture it once after confirmation, release it on a definitive refusal and
keep it reserved while a result is unknown. A retry must reconcile the
original order before any further submission. A renewal requires its own
funded approval. Removing the hosting link leaves the registration intact.
An expired offer can be priced again for the same name without repeating
the search. A new price needs fresh approval. Once a live purchase is
confirmed for this project, suggest its name under Address. Linking still
requires a separate acceptance of the monthly hosting price. A sandbox
order never supplies a name for production.

### An Owner or an Admin adds a domain after accepting its monthly fee and serves it after ownership and certificate verification

Not while the project's builds are paused.

```quint
pure def canAddDomain(a: App, hostname: str, by: Role): bool =
  mayApprove(by) and a.domain == NoDomain and hostname != "" and a.fees.contains(DomainFee) and not(a.paused)
pure def addDomain(a: App, hostname: str, by: Role): App =
  { ...a, domain: AwaitingRecord, hostname: hostname, recorded: a.recorded + 1 }

pure def canSeeRecord(a: App): bool = a.domain == AwaitingRecord
pure def seeRecord(a: App): App = { ...a, domain: Serving }

pure def alwaysDomainHasItsName(a: App): bool = (a.domain != NoDomain) iff (a.hostname != "")
```

### A verified domain costs ten provider cents once per active calendar month

The project keeps the accepted monthly price with the hostname. The first
successful check in each UTC calendar month records a charge for that name
and project. Rechecks, removal and relinking in the same month never add a
second charge. A pending certificate or stopped production adds nothing.
The wallet applies its production markup. Accepting or removing a resource
does not accept or discard any other quote in the organization.

```quint
pure val domainMonthlyProviderCents = 10
pure def canBillDomain(a: App): bool =
  a.domain == Serving and a.fees.contains(DomainFee) and a.production > 0 and not(a.stopped)
pure def billDomain(a: App): App =
  { ...a, resourceCostCents: a.resourceCostCents + domainMonthlyProviderCents }
pure def stepOnlyAServingDomainCostsMoney(before: App, via: str, after: App): bool =
  via == "billDomain" implies (canBillDomain(before) and
    after.resourceCostCents == before.resourceCostCents + domainMonthlyProviderCents)

pure def sometimesServingDomainBilled(a: App): bool =
  canBillDomain(a) and a.resourceCostCents == domainMonthlyProviderCents

pure val eval_witness_sometimesServingDomainBilled = (
  ("push", 1, Developer), ("passChecks", 1, Developer), ("setReady", 1, true, Developer),
  ("requestApproval", 1, Developer), ("approve", 1, Admin), ("promote", 1, Admin),
  ("acceptDomainFee", Owner), ("addDomain", "app.example.org", Owner), ("seeRecord", Owner), ("billDomain", Owner)
)
```

### An Owner or an Admin removes a custom domain, which stops serving at once and ends its monthly fee

The app stops answering at that name, and billing drops the fee from the
next month
([Billing](../billing/index.md#a-fixed-fee-is-charged-only-after-its-price-was-shown-and-accepted)):
adding a domain again needs its fee accepted again. Nothing else ends a
domain's monthly fee. The removal is recorded
with the domain's name
([above](#every-database-restore-and-every-custom-domain-added-or-removed-is-recorded-once)).

Deleting a project suspends serving at its custom address. The binding
stays available for restoration during the 30 days in Trash. On permanent
purge, release only the binding issued to that project and claim. First
confirm that the dispatch policy has disabled this project at the purge
sequence or later. If a newer active policy blocks the update, keep the
claim and retry. Confirm the provider identity before removing it. A new project can then link the
name with its own verification.

```quint
pure def canRemoveDomain(a: App, by: Role): bool = mayApprove(by) and a.domain != NoDomain
pure def removeDomain(a: App, by: Role): App =
  { ...a, domain: NoDomain, hostname: "", fees: a.fees.exclude(Set(DomainFee)), recorded: a.recorded + 1 }

pure def stepARemovedDomainStopsAndEndsItsFee(before: App, via: str, after: App): bool =
  via == "removeDomain" implies (after.domain == NoDomain and not(after.fees.contains(DomainFee)))

pure def stepOnlyARemovedDomainEndsItsFee(before: App, via: str, after: App): bool =
  (before.fees.contains(DomainFee) and not(after.fees.contains(DomainFee))) implies via == "removeDomain"
```

### A certificate that comes due is renewed without anyone asking

Unless an Owner or an Admin removes its domain first.

```quint
pure def canComeDue(a: App): bool = a.domain == Serving
pure def comeDue(a: App): App = { ...a, domain: RenewalDue }

pure def canRenewCertificate(a: App): bool = a.domain == RenewalDue
pure def renewCertificate(a: App): App = { ...a, domain: Serving }

pure val eval_witness_canRenewCertificate = (
  ("acceptDomainFee", Owner), ("addDomain", "app.example.org", Owner), ("seeRecord", Owner),
  ("comeDue", Owner), ("renewCertificate", Owner)
)

pure def leadsToCertificateRenewed(a: App, later: App): bool =
  a.domain == RenewalDue implies (later.domain == Serving or later.domain == NoDomain)

pure val fair_renewCertificate = "weak"
```

### A domain serves only after its record was seen, and then keeps serving under the name typed until it is removed

Adding it is the only way it starts to wait, and its record being seen the
only way it starts to serve. Its certificate is then current or due for
renewal, never expired: nothing but its removal by an Owner or an Admin
takes a domain down or changes its name.

```quint
pure def serves(d: Domain): bool = d == Serving or d == RenewalDue

pure def stepDomainServesAfterItsRecord(before: App, via: str, after: App): bool =
  (before.domain == NoDomain implies
    (after.domain == NoDomain or (via == "addDomain" and after.domain == AwaitingRecord))) and
  (before.domain == AwaitingRecord implies
    (after.domain == AwaitingRecord or (via == "seeRecord" and after.domain == Serving) or
     (via == "removeDomain" and after.domain == NoDomain))) and
  (serves(before.domain) implies (serves(after.domain) or (via == "removeDomain" and after.domain == NoDomain))) and
  (after.hostname != before.hostname implies (via == "addDomain" or via == "removeDomain"))

pure def sometimesDomainServesProduction(a: App): bool = a.domain == Serving and a.production > 0
```

## Story: Watch logs, requests, errors and cost

> As an owner or builder, I want logs, requests, errors and cost per resource on
> one page, with old logs cleaned up after 7 days, so that I can diagnose an app
> without paying to store logs forever.

### Logs are kept for 7 days and then deleted, while requests, errors and cost per resource appear on one page

Measuring a response must never read ahead of the visitor. With no
metering destination, leave the body untouched. For a response without
a declared size, count the bytes sent through the response stream once,
including when the stream fails or the reader disconnects. Do not retain
a second copy or delay the first event to compute the size. A response
without a body, a HEAD request and a WebSocket upgrade transfer no HTTP
body bytes.

Each batch of logs records the day it was written (`a.day`). The sweeper deletes
logs once 7 days have passed (`logRetentionDays`), and never sooner. The
observability view returns live log count, requests, errors, and cost per
resource; cost is shown only to roles holding `SeeUsage` in
[Identity](../identity/index.md). Use the current role for hosting reads,
each streamed update, and the before and after snapshots of an action, even
when replaying an earlier result. Without that permission, return zero for
accumulated cost. Leave request counts, errors and up-front quotes visible.

```quint
pure val logRetentionDays = 7
pure val costCentsValues = Set(0, 5, 50)

pure def canRecordTraffic(a: App, isError: bool, costCents: int): bool =
  a.production > 0 and not(a.stopped) and costCents >= 0
pure def recordTraffic(a: App, isError: bool, costCents: int): App = {
  ...a,
  logs: a.logs.append(a.day),
  requestsLogged: a.requestsLogged + 1,
  errorsLogged: if (isError) a.errorsLogged + 1 else a.errorsLogged,
  resourceCostCents: a.resourceCostCents + costCents
}

pure def canPurgeExpiredLogs(a: App): bool =
  a.logs.some(d => a.day - d >= logRetentionDays)
pure def purgeExpiredLogs(a: App): App = {
  ...a,
  logs: a.logs.select(d => a.day - d < logRetentionDays),
  logsExpired: a.logsExpired + 1
}

pure def observabilityFor(a: App, viewer: I::Role): Observability = {
  liveLogs: a.logs.length(),
  requests: a.requestsLogged,
  errors: a.errorsLogged,
  costCents: if (I::may(viewer, I::SeeUsage)) a.resourceCostCents else 0
}

pure def alwaysLogsAndObservabilityAreSound(a: App): bool =
  a.logs.every(d => 0 <= d and d <= a.day) and
  0 <= a.errorsLogged and a.errorsLogged <= a.requestsLogged and
  a.resourceCostCents >= 0 and a.logsExpired >= 0

pure def stepLogsKeptSevenDays(before: App, after: App): bool =
  before.logs.every(d => (before.day - d < logRetentionDays) implies after.logs.includes(d))

pure def leadsToExpiredLogsPurged(a: App, later: App): bool =
  a.logs.some(d => a.day - d >= logRetentionDays) implies
    later.logs.every(d => later.day - d < logRetentionDays)

pure val fair_purgeExpiredLogs = "weak"

pure def lawObservabilityCostNeedsSeeUsage(a: App, viewer: I::Role): bool =
  observabilityFor(a, viewer).costCents == (if (I::may(viewer, I::SeeUsage)) a.resourceCostCents else 0)

pure def sometimesLogsExpired(a: App): bool = a.logsExpired > 0 and a.requestsLogged > 0
pure def sometimesTrafficWithErrorsLogged(a: App): bool = a.errorsLogged > 0 and a.resourceCostCents > 0

pure val eval_witness_sometimesLogsExpired = (
  ("push", 1, Developer), ("passChecks", 1, Developer), ("setReady", 1, true, Developer),
  ("requestApproval", 1, Developer), ("approve", 1, Owner), ("promote", 1, Owner),
  ("recordTraffic", true, 5, Developer), ("elapse", 7, Developer), ("purgeExpiredLogs", Developer)
)
pure val eval_witness_sometimesTrafficWithErrorsLogged = (
  ("push", 1, Developer), ("passChecks", 1, Developer), ("setReady", 1, true, Developer),
  ("requestApproval", 1, Developer), ("approve", 1, Owner), ("promote", 1, Owner),
  ("recordTraffic", true, 50, Developer)
)
```

## Story: Wire and tool bindings for hosting

> As the control plane, I want hosting's cross-area wires and external tools
> declared beside its machine, so that previews, production deploys, rollbacks,
> databases, secrets, domains and observability are checked against the spec.

### Hosting declares its cross-area wires and external tools

```quint
import wire as W from "../kinds/wire"
import tool as T from "../kinds/tool"

pure val emitHostingChargeBilling: W::Wire = {
  name: "hostingChargeBilling", side: W::Emit, from: "hosting",
  after: Set("recordTraffic", "billDomain"), to: "billing",
  does: "charge", as: "Staff", onRefused: W::Absorb, machine: reflected
}
pure val emitHostingPromoteProjects: W::Wire = {
  name: "hostingPromoteProjects", side: W::Emit, from: "hosting",
  after: Set("promote", "confirmPromotion"), to: "projects",
  does: "deploy", as: "Owner", onRefused: W::Drop, machine: reflected
}
pure val emitHostingRequestApprovals: W::Wire = {
  name: "hostingRequestApprovals", side: W::Emit, from: "hosting",
  after: Set("requestApproval"), to: "approvals",
  does: "requestApproval", as: "Person", onRefused: W::Alert, machine: reflected
}

pure val acceptBillingPauseHostingBuilds: W::Wire = {
  name: "billingPauseHostingBuilds", side: W::Accept, from: "billing",
  after: Set("charge", "chargeMachine", "chargeDevice", "settleUsage", "chargeFee", "reserveDomain", "settleDomain", "declinePlan", "expirePlan", "adjustPlan", "reconcilePlan", "adjustCheckout", "passDays", "refund", "closeDormantAndRefund"),
  to: "hosting", does: "pauseBuilds", as: "Owner", onRefused: W::Drop, machine: reflected
}
pure val acceptBillingResumeHostingBuilds: W::Wire = {
  name: "billingResumeHostingBuilds", side: W::Accept, from: "billing",
  after: Set("topUp", "creditCheckout", "topUpAutomatically", "releaseDomain", "payPlan", "adjustPlan", "reconcilePlan", "adjustCheckout", "changeCap", "changeProjectCap", "newMonth", "makeOrganization"),
  to: "hosting", does: "resumeBuilds", as: "Owner", onRefused: W::Drop, machine: reflected
}
pure val acceptBillingStopHostingProd: W::Wire = {
  name: "billingStopHostingProd", side: W::Accept, from: "billing",
  after: Set("passHours"), to: "hosting",
  does: "stopProduction", as: "Owner", onRefused: W::Drop, machine: reflected
}
pure val acceptBillingRestartHostingProd: W::Wire = {
  name: "billingRestartHostingProd", side: W::Accept, from: "billing",
  after: Set("topUp", "creditCheckout", "topUpAutomatically", "releaseDomain", "payPlan", "adjustPlan", "reconcilePlan", "adjustCheckout", "restoreProject"), to: "hosting",
  does: "restartProduction", as: "Owner", onRefused: W::Drop, machine: reflected
}
pure val acceptProjectsMirrorHosting: W::Wire = {
  name: "projectsMirrorHosting", side: W::Accept, from: "projects",
  after: Set("startMirror", "stopMirror"), to: "hosting",
  does: "setMirrored", as: "Owner", onRefused: W::Drop, machine: reflected
}
pure val acceptChatReadyHosting: W::Wire = {
  name: "chatReadyHosting", side: W::Accept, from: "chat",
  after: Set("handIn", "steer", "discard", "rebase"), to: "hosting",
  does: "setReady", as: "Owner", onRefused: W::Drop, machine: reflected
}
pure val acceptChatMergeHosting: W::Wire = {
  name: "chatMergeHosting", side: W::Accept, from: "chat",
  after: Set("mergeThread", "autoMergeThread", "mergeReady"), to: "hosting",
  does: "merge", as: "Owner", onRefused: W::Drop, machine: reflected
}
pure val acceptChecksPassHosting: W::Wire = {
  name: "checksPassHosting", side: W::Accept, from: "checks",
  after: Set("runStage", "reuseStage", "pauseRun"), to: "hosting",
  does: "passChecks", as: "Owner", onRefused: W::Drop, machine: reflected
}
pure val acceptChecksReceiveMainPush: W::Wire = {
  name: "checksReceiveMainPush", side: W::Accept, from: "checks",
  after: Set("arrive"), to: "hosting",
  does: "receiveMainPush", as: "Owner", onRefused: W::Drop, machine: reflected
}
pure val acceptChecksPassMainHosting: W::Wire = {
  name: "checksPassMainHosting", side: W::Accept, from: "checks",
  after: Set("runStage", "reuseStage", "pauseRun"), to: "hosting",
  does: "passMainChecks", as: "Owner", onRefused: W::Drop, machine: reflected
}
pure val acceptApprovalsApproveHosting: W::Wire = {
  name: "approvalsApproveHosting", side: W::Accept, from: "approvals",
  after: Set("approve"), to: "hosting",
  does: "approve", as: "Owner", onRefused: W::Alert, machine: reflected
}
pure val acceptApprovalsRefuseHosting: W::Wire = {
  name: "approvalsRefuseHosting", side: W::Accept, from: "approvals",
  after: Set("refuse"), to: "hosting",
  does: "refuseApproval", as: "Owner", onRefused: W::Drop, machine: reflected
}

pure val toolReadHosting: T::Tool = {
  name: "readHosting", fullName: "hosting_readHosting", does: T::Reads, as: Set(),
  needs: "Nothing", surfaces: Set(T::Web, T::Agent, T::Cli), stepUp: T::NoStepUp, machine: reflected
}
pure val toolReadObservability: T::Tool = {
  name: "readObservability", fullName: "hosting_readObservability", does: T::Reads, as: Set(),
  needs: "Nothing", surfaces: Set(T::Web), stepUp: T::NoStepUp, machine: reflected
}
pure val toolOpenPreview: T::Tool = {
  name: "openPreview", fullName: "hosting_openPreview", does: T::Sends("openPreview"),
  as: Set("Owner", "Admin", "Developer"), needs: "Preview",
  surfaces: Set(T::Web, T::Agent, T::Cli), stepUp: T::NoStepUp, machine: reflected
}
pure val toolRequestApproval: T::Tool = {
  name: "requestApproval", fullName: "hosting_requestApproval", does: T::Sends("requestApproval"),
  as: Set("Owner", "Admin", "Developer"), needs: "RequestProduction",
  surfaces: Set(T::Web, T::Agent), stepUp: T::NoStepUp, machine: reflected
}
pure val toolApproveDeploy: T::Tool = {
  name: "approve", fullName: "hosting_approve", does: T::Sends("approve"),
  as: Set("Owner", "Admin"), needs: "ApproveProduction",
  surfaces: Set(T::Web), stepUp: T::Passkey, machine: reflected
}
pure val toolRefuseDeploy: T::Tool = {
  name: "refuseApproval", fullName: "hosting_refuseApproval", does: T::Sends("refuseApproval"),
  as: Set("Owner", "Admin"), needs: "ApproveProduction",
  surfaces: Set(T::Web), stepUp: T::NoStepUp, machine: reflected
}
pure val toolPromote: T::Tool = {
  name: "promote", fullName: "hosting_promote", does: T::Sends("promote"),
  as: Set("Owner", "Admin"), needs: "ApproveProduction",
  surfaces: Set(T::Web), stepUp: T::NoStepUp, machine: reflected
}
pure val toolRollBack: T::Tool = {
  name: "rollBack", fullName: "hosting_rollBack", does: T::Sends("rollBack"),
  as: Set("Owner", "Admin"), needs: "ApproveProduction",
  surfaces: Set(T::Web), stepUp: T::NoStepUp, machine: reflected
}
pure val toolRestoreToCopy: T::Tool = {
  name: "restoreToCopy", fullName: "hosting_restoreToCopy", does: T::Sends("restoreToCopy"),
  as: Set("Owner", "Admin"), needs: "ApproveProduction",
  surfaces: Set(T::Web), stepUp: T::NoStepUp, machine: reflected
}
pure val toolSwapIn: T::Tool = {
  name: "swapIn", fullName: "hosting_swapIn", does: T::Sends("swapIn"),
  as: Set("Owner", "Admin"), needs: "ApproveProduction",
  surfaces: Set(T::Web), stepUp: T::Passkey, machine: reflected
}
pure val toolAcceptDomainFee: T::Tool = {
  name: "acceptDomainFee", fullName: "hosting_acceptDomainFee", does: T::Sends("acceptDomainFee"),
  as: Set("Owner", "Admin"), needs: "ManageDomains",
  surfaces: Set(T::Web), stepUp: T::NoStepUp, machine: reflected
}
pure val toolAcceptBuilderFee: T::Tool = {
  name: "acceptBuilderFee", fullName: "hosting_acceptBuilderFee", does: T::Sends("acceptBuilderFee"),
  as: Set("Owner", "Admin", "Developer"), needs: "Build",
  surfaces: Set(T::Web), stepUp: T::NoStepUp, machine: reflected
}
pure val toolAskForPostgres: T::Tool = {
  name: "askForPostgres", fullName: "hosting_askForPostgres", does: T::Sends("askForPostgres"),
  as: Set("Owner", "Admin", "Developer"), needs: "Build",
  surfaces: Set(T::Web), stepUp: T::NoStepUp, machine: reflected
}
pure val toolStartService: T::Tool = {
  name: "startService", fullName: "hosting_startService", does: T::Sends("startService"),
  as: Set("Owner", "Admin", "Developer"), needs: "Build",
  surfaces: Set(T::Web), stepUp: T::NoStepUp, machine: reflected
}
pure val toolSetPreviewSecret: T::Tool = {
  name: "setPreviewSecret", fullName: "hosting_setPreviewSecret", does: T::Sends("setPreviewSecret"),
  as: Set("Owner", "Admin"), needs: "ManageSecrets",
  surfaces: Set(T::Web), stepUp: T::Passkey, machine: reflected
}
pure val toolSetProductionSecret: T::Tool = {
  name: "setProductionSecret", fullName: "hosting_setProductionSecret", does: T::Sends("setProductionSecret"),
  as: Set("Owner", "Admin"), needs: "ManageSecrets",
  surfaces: Set(T::Web), stepUp: T::Passkey, machine: reflected
}
pure val toolRemoveSecret: T::Tool = {
  name: "removeSecret", fullName: "hosting_removeSecret", does: T::Sends("removeSecret"),
  as: Set("Owner", "Admin"), needs: "ManageSecrets",
  surfaces: Set(T::Web), stepUp: T::Passkey, machine: reflected
}
pure val toolAddDomain: T::Tool = {
  name: "addDomain", fullName: "hosting_addDomain", does: T::Sends("addDomain"),
  as: Set("Owner", "Admin"), needs: "ManageDomains",
  surfaces: Set(T::Web), stepUp: T::NoStepUp, machine: reflected
}
pure val toolRemoveDomain: T::Tool = {
  name: "removeDomain", fullName: "hosting_removeDomain", does: T::Sends("removeDomain"),
  as: Set("Owner", "Admin"), needs: "ManageDomains",
  surfaces: Set(T::Web), stepUp: T::NoStepUp, machine: reflected
}
```
