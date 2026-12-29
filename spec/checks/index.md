# Checks

One run of the checks on one push to a thread's branch or one merge to
main: ten stages in a fixed order, each paid for by the second when it
really runs. Times are whole seconds.
Why: [PRD, Checks](../product/prd.md#checks).

## Story: Check every change

> As a builder, I want every push to my thread's branch, and every merge to
> main, checked from restore to preview deploy, stopping at the first
> failure, so that I know a change is sound before anyone sees it.

Build shows a summary with expandable check results. Keep Build available
while preparing a retry and checking the submitted revision, even before
its first preview. Show the current stage as checks advance. The stages are
named Set up, Generate, Model, Simulate, Replay, Types, Proofs, Tests,
Click-through and Deploy preview: restore is shown as Set up, page
exploration as Click-through and preview deploy as Deploy preview. Build
tracks the merged revision separately from the thread preview. Main's
checked version, which production takes once a thread is
merged ([Hosting](../hosting/index.md#story-ship-to-production-safely)), is
a merge whose run on main passed.

A project check summary describes the latest reported run across branches.
When a person selects a revision or run, report the attempt that selection
resolves to. Include its run key, Git ref and commit together only when
the saved push matches the project, attempt and trigger. A passing thread
check gives no result for main.

If an active build goes quiet for 30 seconds, Chat and Build reopen the
affected live view to read the current result. Refreshing never submits
another prompt or reruns checks. Settled results stay subscribed without
periodic refreshes.

When I stop or pause checks through a thread or branch, the change belongs
to the run selected at that moment. Its saved state, event log and sequence
number agree whether I read through the thread or open that run directly.
A later push moves the thread to the new run without relabeling old events.

In Build, an open review thread follows checks for the latest push to its
own Git branch, including a push after restoring a commit from History.
The commit shown, check stages, logs, export and undo all refer to the
same revision. A link pinned to an older revision offers the latest build.
If the branch has moved beyond the revision reviewed in Chat, Build keeps
the earlier diff and preview out of view. A live preview for the new push
can be opened only when its thread, commit and address match the latest
passed run. It does not replace the review in Chat. Passing checks on a direct Git
push alone cannot approve a merge or a release. Worker tasks, imports and
merged revisions continue to show checks for their exact recorded commit.

On the latest failed main build or original import, a current builder
can retry checks on the same commit. Wait until the failure has reached
the project. Never modify Git to do this. A retry starts a separate run
on the same runner with a new request and the current builder's authority.
Keep the failure, stage times and charges of each attempt. A second
request for the previous attempt cannot enqueue the same work twice.
An already connected GitHub project keeps the same installation,
repository and workflow. Never write to a GitHub branch to retry a check.
Recheck the source before starting work and before delivering the build.
The pending release stays tied to the original main push and still
requires approval. Retrying does not send Hosting another push.
Show the newest attempt when following a revision. An explicit run key
still opens the original attempt. Superseded, cancelled, running and
successful attempts cannot be retried. Routine duplicate push events,
late job results and receipts for another attempt have no effect.

### A run takes a push or a merge through ten stages in order, and is running, passed, failed or cancelled

The stages are restore, generate, model, simulate, replay, types, proofs,
tests, page exploration and preview deploy. A run arrives once, from a push
to a thread's branch or from a merge to main, and every merge is checked as
a push to a thread's branch is. It then starts running, before the first
stage. A run knows what started it, its position (how many stages have
passed), how many of those were reused from the cache, how many seconds
were billed, whether a cancel cut a stage off part way, whether it reused a
model or proof result that an ordinary run wrote, and whether, where and
with what it was opened. The project chooses a runner at arrival. Internal
runs use a Slop container by default. A project connected to GitHub and
configured for Actions runs the workflow on GitHub instead, even when its
Slop balance is exhausted. Nothing happens to a run before it arrives.

```quint
type Stage = Restore | Generate | Model | Simulate | Replay | Types | Proofs | Tests | Exploration | Preview
type Outcome = Running | Passed | Failed | Cancelled
type Trigger = NotArrived | Push | Merge | GitHubPush | GitHubMerge
type Evidence = NoEvidence | ErrorOutput | TraceAndBrokenRule | UnprovedRule | FailingTest
type Place = NotOpened | ItsThread | ProjectChatAndMergedThread
type Run = {
  trigger: Trigger, external: bool, position: int, result: Outcome, reused: int, billed: int, cutOff: bool,
  reusedUntrusted: bool, opened: bool, shows: Evidence, openedIn: Place, pausedGrace: bool
}

pure val stageCount = 10
pure val pauseGrace = 600
pure val initial: Run = {
  trigger: NotArrived, external: false, position: 0, result: Running, reused: 0, billed: 0, cutOff: false,
  reusedUntrusted: false, opened: false, shows: NoEvidence, openedIn: NotOpened, pausedGrace: false
}
pure val secondsValues = Set(0, 1, 30, 600)
pure val triggerValues = Set(Push, Merge, GitHubPush, GitHubMerge)

pure def stageAt(place: int): Stage =
  if (place <= 1) Restore
  else if (place == 2) Generate
  else if (place == 3) Model
  else if (place == 4) Simulate
  else if (place == 5) Replay
  else if (place == 6) Types
  else if (place == 7) Proofs
  else if (place == 8) Tests
  else if (place == 9) Exploration
  else Preview

pure def upNext(r: Run): Stage = stageAt(r.position + 1)
pure def resultAt(place: int): Outcome = if (place >= stageCount) Passed else Running
pure def arrived(r: Run): bool = r.trigger != NotArrived

pure def mayRetryRevision(r: Run, imported: bool, latestAttempt: bool, sameRunner: bool): bool =
  r.result == Failed and r.opened and latestAttempt and sameRunner and
  (r.trigger == Merge or (r.trigger == Push and imported and not(r.external)))

pure def canArrive(r: Run, trigger: Trigger): bool = r == initial and trigger != NotArrived
pure def arrive(r: Run, trigger: Trigger): Run = {
  ...r, trigger: if (trigger == GitHubPush) Push else if (trigger == GitHubMerge) Merge else trigger,
  external: trigger == GitHubPush or trigger == GitHubMerge
}

pure val fair_arrive = "weak"
```

### The leased container reports results for the revision it actually checked

The report belongs to one accepted push. Download pinned tools over HTTPS,
retry a transient transfer failure at most twice within the command deadline,
and verify the archive digest before unpacking. Hosted checks and the
GitHub workflow use the same verifier for a project's pinned dependency or
vendored Vibestack version. An unsupported version stops verification.
Restore the frozen lockfile without install scripts. If it needs the
workspace hook that maps vendored Eliza packages to the project's
Vibestack release, run only the reviewed hook with its pinned digest.
New applications pin the integrity of the Vibestack download in their
lockfile. For an older application missing that integrity, the installer
may supply only the digest of the identical, verified release archive.
Never overwrite an existing integrity, change a dependency or run the
project with a modified checkout. Restore the original bytes even on error.
An install that rejects the lockfile must identify a dependency lock
problem on either runner. A failed proof stays at Proofs. If the checks
reach the final review but the saved rule record is stale, preserve the
completed checks and show that reason at the final verification step.
Never ask the coding agent to repair a frozen review by editing source.
For projects that pin the 0.4.7 fix for sealed record fields, install the
same reviewed release variant in the isolated verifier. Require the
patch digest from the frozen lockfile to match its reviewed bytes.
For the vendored 0.3.8 toolchain that resolves transitive Quint type
aliases, verify the paths and bytes of the complete runner against its
reviewed digest before copying it into the isolated tools directory.
Keep a separate digest for each reviewed variant, including revisions
with the remote lock fix and the packaging and shard selection fixes.
For an older workspace with a vendored runner and no dependency pin
or version file, require the reviewed source digest for that layout.
Use its own generator for the application's machines and its original
Dafny installation command. Substituting a newer generator can change
the types exported by existing models.
When that workspace also owns the runner's tests, install its Quint
evaluator first and run the complete root suite before the frozen check.
The tests start their own package fixtures. Running those fixtures inside
the check suppresses the receipts the tests verify. Leave the suite and
its receipts intact. The frozen check must still verify its own inputs.
Count the time under Tests and fail that stage if either run fails.
Resolve its dependencies there. A version label alone cannot authorize
running project code as the verifier.
When the project includes contract tests, run them against disposable
local chains. For a Foundry package install Forge, Anvil, the Solidity
compiler and Z3. For a Solana package include Rust, Agave and its
matching program tools. Verify pinned archives before extraction and keep
these tools out of the application artifact. A missing tool or failed
contract check blocks the release. Never use a live network or wallet
to qualify these flows. A project without contract packages needs none
of those downloads.
Use the same application package for preparing dependencies, installing
the browser, building the site, bundling its Worker, finding resources
and running the journey. Apply the same choice in the hosted runner,
the command line and the GitHub workflow. Preserve the conventional
apps/app package. Otherwise prefer the root when it has a web build
or a build script and browser entry page. Look one level below apps
and packages for other packages with this evidence. A package declaring
build:web identifies a web build. A library with only a build script
does not. Use the sole web package, including when its Worker and
check live beside it. With none, use the usual root build. Never
guess between several candidates. Report the ambiguity at setup and
explain how to select the application. Do not follow a link out of
the checkout or interpolate package names as executable instructions.
Accept only ordinary directory names. Never package an old bundle
from a different directory. Keep root-level backend files available
when the selected package uses them.

A passing browser check for a sibling package cannot qualify the
selected app. Attribute each exploration result to the package where
the browser actually ran. A successful root check can omit browser
exploration when its spec covers a shared library and the page belongs
to a different package.
In that case use the pinned verifier's browser explorer in the
selected web package. Respect the package's actual page, configuration
and start command. Run it on the checked revision. Count only an
observed exploration result, never a skip or an empty result. Keep
existing failures and retry a transient browser failure only within
the existing limit. A missing page or unavailable explorer stops the
build at Exploration and explains how to provide a runnable page.
Do not misreport it as a broken model.

Install Chromium for the packaged preview when the checkout includes a
server journey. A static build without that journey needs no browser
installation for packaging.
Never run an arbitrary generator supplied by the project as the verifier.
Restoring dependencies and verifying the project happen on that commit.
Public GitHub submodules are checked out
at the commit recorded in the parent repository without its credentials.
When the workspace includes Eliza and declares its generation step, that
step runs before the app dependencies build. The final stage also needs the built
artifact uploaded. Build the browser and any declared Worker from the same
commit. Check the bundled server against disposable resources and exercise
its HTTP journey. A missing Worker, an unmet binding or a failed server
journey must stop the release. Report the kind of failure so the agent can
repair source errors without retrying a missing provider indefinitely.
Losing a build machine's lease interrupts its pending revision. Show a
retry action and keep the previous published version unchanged.
For each approved backend story check, observe a response to its expected
method and path with its expected status. A named path parameter matches
one concrete segment. After decoding, reject an empty segment, a path
separator or an unfilled parameter such as `:id`, `{id}` or `${record.id}`.
Malformed encoding cannot prove a route. Match method and address
before comparing status. Only consider the matching path with the fewest
parameters. If distinct paths tie, credit neither. Each response proves
at most one expectation, even when the same story repeats a request.
Never count an HTML page,
a different method, or an unobserved request. After a completed journey,
identify every missing result by its number in the approved plan, in
plan order. Report the expected method
and status of the first one and how many more are missing. Keep the
report bounded to the 1,024 approved outcomes. Keep all positions even
across module boundaries. For plans above 128 outcomes allow up to
4,096 observed requests, including session setup and readbacks. Smaller
plans keep the 1,000 request limit. Do not infer any remaining
failures when the journey itself stopped early. If an assertion interrupts
the journey after some responses were seen, send the positions of the
remaining unobserved results to the agent for review. Exclude a result
already tied to the assertion. Keep pending responses separate from
failed checks in Plan. Never send the values used in the assertion.
For a failed API call, report the
request number, method and status. Build links the expected backend
checks to Plan. Chat uses the submitted plan to identify the story
affected by a missing observation.
When all the approved responses were observed and the journey passed,
include a digest of the revision, submitted requirements and ordered
story, method, path and status for each outcome in the checked server
package. Preserve it through upload and successful verification. Only
a report from that run can tell Chat which checks passed. An older
package without this digest carries no evidence for individual outcomes.
When the check itself cannot run, distinguish a missing import, invalid
syntax, an undefined name and calling an unsupported method. Recognize
a browser wrapper reporting an invalid URL when the check uses its
request client with a relative API path. Keep the URL private. Include a
line and column only from the actual journey module. Keep an API failure
ahead of any secondary error in the test. Never report a successful
response as the cause of a runtime error in the test.
When a backend call stops on a known SQLite error, identify the class
of failure. Distinguish a missing table or column, a missing uniqueness
rule, duplicate values, a missing required value, a broken reference,
a parameter count mismatch and invalid SQL. Only diagnose an actual
HTTP 500 from the isolated worker. Keep the request number and method,
but never forward SQL, schema names, values or the engine's message.
The test harness must not give the application check access to the
diagnostic channel. Other failures keep their existing explanation.
Never copy a URL, credentials, request body or a stack trace from the app
into the chat. Require a successful write followed by a separate read
against the same disposable storage. Verify an actual row change in the
application database or a stored object during the journey. Migrations
and responses from memory alone do not count as application writes.
Record the SQLite baseline after setup and test rows. If the connection's
change counter does not advance, compare the saved rows against that
baseline. A new connection may have lost the counter. Empty tables and
unchanged fixtures are insufficient evidence. Discard the fingerprints
with the test database.
An explicitly read-only API must
demonstrate two successful reads and refuse writes in the runtime.
Run probes with the same restricted headers and response visibility as
the deployed app. Test separately signed-in users with isolated sessions.
Read Worker requirements from the project and its deployment manifest.
Build compatible Node modules for the Worker runtime. Use disposable
PostgreSQL for a Hyperdrive project. Allow up to 32 local connections
so several browsers can read concurrently during live updates. Verify
SQLite migrations and requested schedules where present. Use isolated test values for credentials.
A check may supply local values for its declared settings and secret bindings,
for example to route test delivery to an offline email inbox.
For a declared HTTP service the check can link a Worker from the same
checkout with its own local settings. Both Workers may use the same
temporary SQLite database under different binding names. After migrations
and before measuring writes, the check can insert test records such as an
expiring identity assertion. Setup cannot count as an app action. Keep
unlinked services offline. Exclude test data, settings and linked Workers
from the release. Require the actual service grant before publishing.
The runner assigns a fresh HTTPS preview host. A project cannot substitute a host
it already trusts. Bind the site's public URL to that host. Route all
requests to the isolated Worker with outbound network access disabled.
Open the packaged homepage in Chromium before the journey, using those
same public files, Worker, storage and host. Leave the page connected
through the journey. Keep cookies isolated between browser contexts.
Deliver live response bodies as a stream and close them with the reader.
For the discussion journey, subscribe before the writer publishes. Verify
that the other browser receives that post on the open stream and can
still read it from the board after a reload.
Finish the interactive journey within three minutes of opening the page.
A stalled request or stream fails the interaction and releases the browser.
Count completed API outcomes from the browser and direct checks together.
An already open stream cannot prove a subsequent read. For a planned
interactive backend, exercise a successful API action from the page.
When the plan names successful write outcomes, a browser write must
match one of them by method, route and status. A read-only app must
match a planned successful read when one is specified. A direct probe
can cover the same outcome without replacing the browser interaction.
For a plan with both writes and reads, the browser must start a new
planned read after a successful planned write from the page. A read
from the test runner, an unrelated route, or a response already in
flight cannot establish that the interface can retrieve saved work.
For a plan that shares changes, also require a successful planned read
started by a different browser session after a successful planned write.
Give each browser context its own private identity. Tabs of one context
count as one session. A direct API client cannot replace either session.
The journey compares the actual value or verifies the promised privacy
from the other session. Tell the agent which interaction is missing.
When a member app offers private file downloads, exercise an upload
and download in the running browser. Compare the saved bytes to the
original. Allow a browser check to try a download only for a session
app with object storage and a planned successful API read. Every observed
download must finish and match the bytes of an approved binary attachment
received with that browser's app cookie. Fail the journey on any mismatch,
interrupted transfer or download that cannot be verified, even after a
successful download. Verify up to 16 downloads per journey and fail if
that limit is exceeded. Record support for this exact build only after
at least one verified download. Keep the result with the checked API for
this revision. Never infer download support from a declaration in the source,
a different visitor's request or a server-only probe.
When the test browser cannot forward a request, record the failed
journey with the other stage results. This includes a handler expiring
while it passes an action to the application. Keep the request inside
the preview. Do not retry the write, pass the check, reveal the request
or lose the result to an unhandled rejection. Only a started preview
with that finding can direct Chat to repair the browser request.
Tell the agent when the browser never read the saved change. Distinguish
waiting too long from a single browser action matching several elements.
If a timed-out browser action found a disabled control, say which
requirement to check first, such as a missing field or a pending load.
Only a failed preview with a matching step can direct this repair.
A timeout without that evidence cannot identify a disabled control.
Locate the failing step in the journey without copying the selector,
page content or URL. If the check itself fails to import, has a syntax
error, refers to an undefined name or uses an unexpected type, forward
the category and its checked line and column to Chat. Only do this for
a located failure in the preview. Send no stack or private values.
Never attribute a browser error to a successful
request. Reserve request context for failed responses and assertions.
For a failed assertion in the journey, retain its line and column.
Include the last observed request number, method and status as context
when available. The last response need not be the cause. If an equality
check compares that status with a single different approved status on
the same method and route, link the corresponding story by its position
in the plan. Leave ambiguous matches unlinked. For a strict comparison
of short lists of text or integer values, distinguish a change of order
from a change of membership. Count duplicates. Never copy the assertion
text or any of the compared values into the report.
The generated server journey checks the API through HTTP. It can open a
second page and inspect the rendered app after a reload. It has no direct
access to Worker bindings. Verify saved content with a fresh read, then
compare what the page shows. Only create accounts if the plan needs them.
The runner checks storage independently. Give the same instructions
when repairing a failed journey.

A blank page, broken application script, failed interaction, server error
or missing browser must stop the release. Distinguish a runner that
cannot launch Chromium from application failures the agent can repair.
Report only the failure category and the safe request details above.
Discard test settings with the database. Never package them with the app.
Do not count an HTML fallback as a working API. Check for provider grants
after running the isolated tests and before publishing. Report all the
missing names together with their environment. Keep that revision
available to retry after setup. Never ask the agent to remove a service
or change the app to work around a missing credential.
When access is missing, Build offers a setup request for the current
failed check only. Include the project, organization, full branch, commit,
binding kinds, names and required service entrypoints. Do not include
other grants, provider identifiers, secrets, request bodies or raw logs.
Do not suggest editing the code to fix the connection.
Keep private modules outside both the public site and the native package.

For a backend preview, confirm the uploaded Worker answers for this
commit before reporting a pass. The home page must serve nonempty
HTML with status 200. During the isolated journey remember at most one
planned literal GET. Prefer the first eligible read in plan order, even
when requests finish out of order. Require a response before any write,
without fixtures, credentials, query values, range requests or a live stream. If a candidate
GET has no headers, send `Accept: application/json` on the isolated
request. Preserve explicit headers. Only replay a read whose sole
request header was `Accept: application/json`. Include only its path
and expected status in the private package. For an app with
sessions, only a declared 401 or 403 can be replayed. Otherwise a
successful read is also eligible. Require that exact non-HTML result
from the uploaded preview. Never guess a parameter, start a session,
follow a redirect or replay a write. Without an eligible read, check
just the uploaded page. Keep the full isolated journey mandatory.

To reproduce a check on a trusted checkout, run
`pnpm cli app-check --directory <checkout> --json` on an isolated builder
with Node 26, pnpm, Git and Chromium's system dependencies. Use the
committed revision in an independent repository. Give the checkout,
tool install and browser setup a short private directory outside the
invoking workspace. A nested temporary directory may inherit dependency
settings or exceed the browser socket path limit before tests start.
Never copy an uncommitted change, an origin credential or a private
environment into the check.
Run the same workflow and validate the same receipt and artifact used
by hosted verification. A source snapshot or an earlier bundle cannot
stand in for this run.
Use the hosted journey report for the command line as well. Keep
the location of a disabled control and the numbers of all unobserved
outcomes. Explain the failure in the same language as Build, without
printing the request URL, private page content or raw server errors.

For an ordinary checkout, check the same commit on a disposable preview
branch. Upload the verified bytes and open the private page through the
dispatcher. Check the revision and deny anonymous and expired preview
access. Use only the read recorded during the isolated journey. Require
its path, method and result to match an approved check. With no such
observation, verify only the page. An approved read that succeeds on a
populated database can fail on the fresh preview. Never invent path parameters or
perform a write to discover a route. A page-only check makes no claim
about a signed-in API. Use isolated storage. Report any required external
connections before claiming the private preview works. Name the failed
preview step without printing URLs, response bodies, keys or cookies.

With `--case feed` or `--case cash` start at the recorded source commit
for The Feed or slop.cash. Preserve its tree and gitlinks. Replay the
reviewed plan, approval, source inspections and edits through Chat
using scripted model replies. Include the final review of the staged
browser and service journey. The reply that first supplies that file
cannot also stand for reading it back. If the thread never reaches a
commit, report that the import stopped before verification. Build the
commit fetched from the thread.
Check the tree against the reviewed adaptation before running it.
In The Feed, post from one account. Check delivery on an open stream
and read the saved conversation in a separately signed-in browser.
Deny a non-author's deletion and a visitor's reaction. Retry a member's
like, check the shared count and per-account selection, then undo it.
While the like is active, twelve simultaneous visitors must each see
one like and no personal selection.
After a reload, check that markets are public and positions are personal.
Use the published slop.cash repository’s main branch at the recorded
revision. Run its release evidence tests as shipped with that revision.
Verify session isolation, reject a replayed assertion and
check the wallet sign-in preference from a second sign-in to the account.
Use disposable credentials and leave real login providers disconnected.

For both examples, take the verified asset and Worker bytes through
tenant upload and registration against isolated services. Scope the
test connections to the exact preview branch. Refuse missing grants,
unknown databases, anonymous access to the preview and an expired link.
Open the private address, check its revision, then exercise the API
through the same address. For The Feed use loopback sign-in and verify
that a saved post appears in an already open event stream and survives
another request to the deployed Worker. Close the stream afterwards. For
slop.cash read the projects and people lists and check that private
settings still require an application session. A private preview grant
does not sign the visitor into the app. Do not advertise a verified
preview if upload, migration, registration or the API check fails.
Report both revisions, the verified tree, the workflow and artifact
digests, the API expectations and the provider names still needed.
This exercise covers the editor, the application and disposable services.
It cannot establish unaided model generation, provider authorization,
live delivery or payments. Keep application-specific data out of the
hosted generator. Never update the original checkout or publish the run.
If the selected repository lacks the approved commit, stop before install.
For a failed workflow report the check stage, failure category and any
safe API observation. Keep file contents and subprocess output private.
When the deadline expires or the operator cancels, stop the verifier and
its child processes, including test workers in separate process groups.
Leave concurrent checks running. Remove the disposable copy on every exit.
Retry a late tool cache write during cleanup. If cleanup still fails,
preserve the original stage and failure, warn that the builder must be
discarded and withhold success.

A report from an earlier push leaves the current run alone.
Accepting a report records the restore outcome immediately, then subsequent
stage results advance the run in order. If provisioning fails before any
stage starts, the initial report fails the run with zero elapsed seconds.
If no usable report arrives, show the last known obstacle to verification
in the build log and the thread. Distinguish workspace access, starting the
machine, installing its tools, reading the commit and delivering the result.
Keep commands, credentials and provider responses out of those messages.
An interrupted check never authorizes a source edit or a preview.
Report the active verification phase during long checks. The pinned
runner can announce overlapping work. Track start and finish together
and show only a recognized activity, never a path, log or claimed pass.
A phase announcement has no bearing on the final receipt.
Give a large revision up to six hours to run, including generation,
verification and packaging. Stop the machine as soon as work finishes.
Use the same limit for the leased machine, the GitHub job and the
isolated reproduction. Keep the existing allowance for queueing and
collecting GitHub results. If verification runs out of time, say so in
Build and Chat. A timeout cannot authorize a source repair or publication.
A GitHub timeout still needs the matching run and current revision.
Keep the actual stage durations even when one stage exceeds ten minutes.
The ten-minute grace period for a billing pause applies separately.
Polling an in-progress command does not complete a stage or start a new
machine. Assign one container to each internal attempt at dispatch.
Before the report arrives, show that container's activity only for the
active run. A report from another container cannot complete the attempt.
Progress carries no result, billing, repair, preview or release authority.
Stop following it on cancellation, replacement or the first result.
Reduce a large verifier report to its required stage outcomes
and elapsed times inside the sandbox. Require agreement between the
verifier's exit status, every result row and the overall result.

```quint
pure def canReportRevisionChecks(r: Run, seconds: int, restored: bool): bool =
  r.position == 0 and (if (restored) canRunStage(r, seconds)
    else canFailStage(r, seconds) or (arrived(r) and r.result == Running and seconds == 0))
pure def reportRevisionChecks(r: Run, seconds: int, restored: bool): Run =
  if (restored) runStage(r, seconds) else failStage(r, seconds)

pure def concreteSegment(decoded: bool, empty: bool, separator: bool, placeholder: bool): bool =
  decoded and not(empty) and not(separator) and not(placeholder)

pure def lawRouteNeedsConcreteParameter(decoded: bool, empty: bool, separator: bool, placeholder: bool): bool =
  (concreteSegment(decoded, empty, separator, placeholder) implies
    (decoded and not(empty) and not(separator) and not(placeholder))) and
  concreteSegment(true, false, false, false)

pure def webPackage(conventional: bool, rootWeb: bool, nested: int): str =
  if (conventional) "apps/app"
  else if (rootWeb or nested == 0) "root"
  else if (nested == 1) "nested"
  else "ambiguous"

pure def lawUseOneWebPackage(conventional: bool, rootWeb: bool, nested: int): bool =
  ((webPackage(conventional, rootWeb, nested) == "nested") implies
    (not(conventional) and not(rootWeb) and nested == 1)) and
  ((not(conventional) and not(rootWeb) and nested > 1) implies
    (webPackage(conventional, rootWeb, nested) == "ambiguous")) and
  webPackage(true, true, 2) == "apps/app" and webPackage(false, true, 2) == "root" and
  webPackage(false, false, 0) == "root" and webPackage(false, false, 1) == "nested"

pure def pageEvidence(failed: bool, observed: bool, nested: bool): str =
  if (failed) "stop"
  else if (observed) "checked"
  else if (nested) "explore"
  else "missing"

pure def lawRequireObservedPage(failed: bool, observed: bool, nested: bool): bool =
  ((pageEvidence(failed, observed, nested) == "checked") iff (observed and not(failed))) and
  ((pageEvidence(failed, observed, nested) == "explore") iff (nested and not(observed) and not(failed))) and
  pageEvidence(false, false, false) == "missing" and pageEvidence(true, false, true) == "stop"

pure def mayCarryDownloads(confirmed: bool, api: bool, session: bool, buckets: int): bool =
  confirmed and api and session and buckets > 0

pure def lawDownloadsNeedCheckedStorage(confirmed: bool, api: bool, session: bool, buckets: int): bool =
  (mayCarryDownloads(confirmed, api, session, buckets) implies
    (confirmed and api and session and buckets > 0)) and
  mayCarryDownloads(true, true, true, 1) and not(mayCarryDownloads(false, true, true, 1)) and
  not(mayCarryDownloads(true, true, false, 1)) and not(mayCarryDownloads(true, true, true, 0))

pure def mayProbePreview(method: str, status: int, literal: bool, session: bool): bool =
  method == "GET" and literal and
    (status == 401 or status == 403 or (not(session) and status >= 200 and status < 300))

pure def lawProbeOnlySignedOutReads(method: str, status: int, literal: bool, session: bool): bool =
  mayProbePreview(method, status, literal, session) implies
    (method == "GET" and literal and (not(session) or status == 401 or status == 403))

pure def matchesObservedRead(method: str, literal: bool, session: bool, path: str, status: int, observedPath: str, observedStatus: int): bool =
  mayProbePreview(method, status, literal, session) and path == observedPath and status == observedStatus

pure def lawReplayOnlyObservedReads(method: str, literal: bool, session: bool, path: str, status: int, observedPath: str, observedStatus: int): bool =
  matchesObservedRead(method, literal, session, path, status, observedPath, observedStatus) implies
    (method == "GET" and literal and path == observedPath and status == observedStatus)

pure def matchesPreviewResponse(sameRevision: bool, page: bool, html: bool, content: bool, status: int, expected: int): bool =
  sameRevision and status == expected and
    (if (page) html and content and status == 200 else not(html))

pure def lawPreviewNeedsMatchingRevision(sameRevision: bool, page: bool, html: bool, content: bool, status: int, expected: int): bool =
  matchesPreviewResponse(sameRevision, page, html, content, status, expected) implies
    (sameRevision and status == expected and html == page and (not(page) or content))

pure def mayWatchRevision(r: Run): bool =
  not(r.external) and arrived(r) and r.result == Running and r.position == 0

pure def lawProgressEndsWithReport(r: Run, seconds: int, restored: bool): bool =
  canReportRevisionChecks(r, seconds, restored) implies
    not(mayWatchRevision(reportRevisionChecks(r, seconds, restored)))
```

### A stage runs only when every stage before it passed

The stage at the run's position runs for some seconds. Only an internal run counts those seconds toward billing.
Passing it moves the run to the next stage, and the tenth pass ends the run.
An empty workspace, a different commit or an invalid command response
cannot pass a stage. A queued job checks that its stage is still current
before starting a container and again before saving a successful result.

```quint
pure def accrued(r: Run, seconds: int): int = if (r.external) 0 else r.billed + seconds

pure def canRunStage(r: Run, seconds: int): bool = arrived(r) and r.result == Running and seconds > 0
pure def runStage(r: Run, seconds: int): Run =
  { ...r, position: r.position + 1, result: resultAt(r.position + 1), billed: accrued(r, seconds) }

pure val weight_runStage = 3
```

### A stage that fails ends the run where it stands

Internal seconds are billed, and no later stage runs.

```quint
pure def canFailStage(r: Run, seconds: int): bool = arrived(r) and r.result == Running and seconds > 0
pure def failStage(r: Run, seconds: int): Run = { ...r, result: Failed, billed: accrued(r, seconds) }
```

### A run passes only when all ten stages passed

```quint
pure def alwaysPassedMeansAllTen(r: Run): bool = (r.result == Passed) iff (r.position == stageCount)
```

### The position only advances, one stage at a time, and never past the last stage

```quint
pure def alwaysPositionIsAStage(r: Run): bool = 0 <= r.position and r.position <= stageCount

pure def stepPositionOnlyAdvances(before: Run, after: Run): bool =
  after.position == before.position or after.position == before.position + 1
```

### Every run ends: it passes, fails or is cancelled

The runner does not leave a running run waiting. It ends within eleven
events, because the first is its arrival and each one after it passes a
stage or ends the run.

```quint
pure def leadsToEnded(r: Run, later: Run): bool = later.result != Running

pure val fair_runStage = "weak"
pure val within_leadsToEnded = 11
```

### A run can pass all ten stages

```quint
pure def sometimesPassed(r: Run): bool = r.result == Passed and r.billed > 0

pure val eval_witness_sometimesPassed = (
  ("arrive", Push),
  ("runStage", 30), ("runStage", 30), ("runStage", 30), ("runStage", 30), ("runStage", 30),
  ("runStage", 30), ("runStage", 30), ("runStage", 30), ("runStage", 30), ("runStage", 30)
)
```

### GitHub Actions checks the selected commit without spending Slop credits

The installed App dispatches the configured workflow on main. The workflow
checks out the exact source SHA. Accept only that repository's run for this
request, runner configuration, workflow, main SHA and source revision.
The artifact must match the digest reported by GitHub. Revocation, an
invalid report or an unavailable runner never causes a paid fallback.
GitHub runs neither restore nor populate Slop's stage cache.

A large application with at least 160 specification documents and a
reviewed vendored 0.3.8 runner may divide simulation work into eight
groups on GitHub. Start the six-hour clock before the sizing checkout.
Determine the size from committed paths on the requested revision.
If that optional checkout or size probe is unavailable, run the full
verifier without groups. A checkout of a different revision stops the
run. The final verifier always checks its own checkout independently.
Only the verified tool may produce and restore its
own simulation receipts. Keep them inside one workflow attempt and
bind each group to the same revision. Ignore an incomplete group, a
different attempt, a changed file or an unexpected kind of receipt.
If an optional simulation job or an artifact download fails, the
final verifier recomputes the missing work. Only the final verifier
can emit a success or failure report. Its failure fails the run.
The final job still runs the full frozen verification, browser checks
and package step. A group alone can never approve a build, replace a
failed check or produce the result artifact. Smaller revisions run
the same verification without group work. Give the final verifier only
the whole minutes left in that budget. When none remain or the verifier
runs out of time before writing a result, the final job may report the
deadline for the checked revision. Preserve an existing result. Accept
a deadline receipt only for a failed run with no stage times, diagnostics
or build payload. Missing evidence alone never establishes a timeout.
If the installed workflow differs, stop before dispatch. Show where to
get the current file and how to commit it on main. Verify the contents
again on the next run. Never replace a customized workflow.
Use the time of the original request when rechecking project access at
dispatch and before accepting a result. Deleting and restoring a project
cannot revive the old request or make its artifact eligible to ship.

```quint
pure def simulationGroups(docs: int, compatible: bool): int =
  if (compatible and docs >= 160) 8 else 0

pure def lawOnlySplitLargeCompatibleRevisions(docs: int, compatible: bool): bool =
  (simulationGroups(docs, compatible) == 8 iff (compatible and docs >= 160)) and
  simulationGroups(159, true) == 0 and simulationGroups(160, true) == 8 and simulationGroups(320, false) == 0

pure def simulationGroupMatches(sameAttempt: bool, sameRevision: bool, matchesPart: bool, validBytes: bool): bool =
  sameAttempt and sameRevision and matchesPart and validBytes

pure def lawRejectOtherSimulationGroups(sameAttempt: bool, sameRevision: bool, matchesPart: bool, validBytes: bool): bool =
  (simulationGroupMatches(sameAttempt, sameRevision, matchesPart, validBytes) implies (sameAttempt and sameRevision and matchesPart and validBytes)) and
  simulationGroupMatches(true, true, true, true) and not(simulationGroupMatches(true, false, true, true)) and
  not(simulationGroupMatches(false, true, true, true)) and not(simulationGroupMatches(true, true, true, false))

pure def alwaysExternalRunsAreFree(r: Run): bool =
  r.external implies (r.billed == 0 and r.reused == 0 and not(r.pausedGrace))

pure def stepRunnerIsFixed(before: Run, after: Run): bool =
  arrived(before) implies after.external == before.external

pure def sometimesGitHubPassed(r: Run): bool = r.external and r.result == Passed and r.billed == 0

pure val eval_witness_sometimesGitHubPassed = (
  ("arrive", GitHubPush),
  ("runStage", 30), ("runStage", 30), ("runStage", 30), ("runStage", 30), ("runStage", 30),
  ("runStage", 30), ("runStage", 30), ("runStage", 30), ("runStage", 30), ("runStage", 30)
)
```

### A run can fail at its proofs, with the six stages before them passed

```quint
pure def sometimesFailedAtProofs(r: Run): bool = r.result == Failed and upNext(r) == Proofs
```

### A failed run is opened once, at the stage that failed: a push's in its thread, a merge's in the project chat and on the merged thread

It is opened once and stays where it stopped, and its Checks open at the
stage that failed. A failed run on a thread's branch opens in that thread. A
failed run on main opens in the project chat and in Build for the
merged thread. Only a failed run is opened. The thread records it as failed checks,
and goes back to work once its project has a free place and is not paused;
until then it waits as ready for review, marked Checks failed
([Chat](../chat/index.md#a-thread-marked-checks-failed-stays-ready-for-review-until-its-project-has-a-free-place-then-goes-back-to-work)).
A failure on main inside a goal makes the chat add a task to fix it
([Goals and swarm](../swarm/index.md#the-checks-run-on-the-result-once-no-task-is-left-and-adding-a-task-discards-what-they-said));
outside a goal it waits for the person.

```quint
pure def placeFor(t: Trigger): Place = if (t == Merge) ProjectChatAndMergedThread else ItsThread

pure def canOpenInThread(r: Run): bool = r.result == Failed and not(r.opened)
pure def openInThread(r: Run): Run =
  { ...r, opened: true, shows: carries(upNext(r)), openedIn: placeFor(r.trigger) }

pure def alwaysOnlyAFailureIsOpened(r: Run): bool = r.opened implies r.result == Failed
```

### A failure carries what its stage found

A failure at model, simulate or replay carries a trace and the rule it
breaks; at proofs, the rule that was not proved; at tests or page
exploration, the failing test or journey; and at restore, generate, types
or preview deploy, the error output. An unopened run shows nothing and is
opened nowhere.

```quint
pure def carries(s: Stage): Evidence =
  if (s == Model or s == Simulate or s == Replay) TraceAndBrokenRule
  else if (s == Proofs) UnprovedRule
  else if (s == Tests or s == Exploration) FailingTest
  else ErrorOutput

pure def alwaysOpenedWithWhatItsStageFound(r: Run): bool =
  if (r.opened) r.shows == carries(upNext(r)) and r.openedIn == placeFor(r.trigger)
  else r.shows == NoEvidence and r.openedIn == NotOpened
```

### Only failures in editable source can trigger a repair

A failed type check, test, browser journey or preview build can send the
agent back to the source. The check must have run. A missing import, a
type mismatch or an ordinary failure of that stage qualifies. A reported
problem with the build machine, network, time limit, report, artifact or
locked project files only returns a diagnosis.

Types includes server modules even if no browser code imports them.
Check TypeScript and parse JavaScript, including the Worker entry point
and its journey. A missing brace should lead the agent to the broken
module before packaging. Earlier generated projects can omit the server
or exclude JavaScript. For those exact configurations, include the
missing modules in a separate check with the project's compiler and
options. Leave the checkout and custom configurations untouched.

When Types fails on a source file, the two runners can report the
compiler's diagnostic number, line and column with a digest of a tracked
file name at the checked commit. Attach up to eleven other distinct
diagnostic locations from the same reported file in their original
order. Each has only the diagnostic number, line and column. Skip
malformed coordinates and other files. Never pass through compiler text,
absolute paths, snippets or the surrounding log. Ignore an ambiguous
location. Apply the same package naming rules to test and compiler
locations as to the web build, including names with dots. If both the
root and the reported package contain the same relative path, omit the
hint unless the report identifies the file uniquely.
A hint belongs only to that failed type check. It gives the
agent no new permission to read or change files.

For a missing token (TS1005), the verifier can also report a closing
parenthesis, square bracket or brace and whether to insert it or replace
an existing closing character. Only consider a tracked JavaScript or
TypeScript file of at most 128 KiB with up to four such locations.
Column one of an empty line, including a final newline at the end of
the file, is a valid insertion point. Reject positions beyond it.
Parse the original file and trial changes in memory without running them or
writing to disk. If the original parses, or zero or multiple corrections
parse, omit the hint. Apply the same trial to every reported TS1005 in
the file. If either the captured log or the list of related locations
was truncated, omit the closing suggestion. Never send a source excerpt
or arbitrary replacement. A parse
does not establish correctness. Keep the check failed.

When exploration cannot start because the bundler cannot resolve a
module or find an export, identify the import in the application.
Resolve the path against the tracked checkout just as for Types.
Convert the bundler's zero-based byte column to a one-based source
column. Return only the file digest, coordinates and the fixed category
for each location. Keep at most eleven related locations in the same
file. Ignore untracked dependencies, ambiguous paths and the contents
of the error. A bundler location belongs to a failed Exploration
result and a TypeScript location to a failed Types result. Do not mix
the two kinds in one report or accept closing hints from a bundler.

When Tests fails, identify a failing application test in the checked
commit. The isolated runner and GitHub Actions may return one path digest,
one line and a category. Distinguish a failed expectation, a timeout, an
exception and a test that exercises only generated code. Prefer the unique
test declaration over a shared assertion helper. For multiple failures,
use the first failure's own stack frames and cause. Never infer its
location or reason from a later failure. Resolve a suite's relative
path inside its workspace. Ignore ambiguous files, symbolic links and
invalid locations. Never send a test name, failure message, stack trace,
expected value or actual value from the runner to the user or the model.
When no safe location is available, keep reporting the failed stage.
Only accept a test location on a failed Tests result.

If the browser reports an uncaught error while applying a list operation
to another kind of value, identify the data mismatch without exposing a
variable, URL, stack trace or response body. Show the agent the server
and the page together. Give each frozen check a short private temporary
directory. A deeply nested workspace can prevent the browser from
opening its local socket. Remove the directory on success or failure.
Repeat the frozen check once on the same checkout within the same
deadline when every failure is a browser startup or screenshot timeout,
or exploration ran out of actions while reloading after a click.
The latter must end at a reload and optional waits with the explorer's
specific no-actions error. Never retry a property violation this way.
When the same report also identifies a property violation, diagnose
that failure first even if the transient browser problem appeared earlier.
Count both attempts. Require the full passing report before advancing.
A repeated browser timeout cannot trigger a source repair. If controls
keep disappearing after a reload, have the agent check the page's
loading, empty and error states without hiding a failing assertion.
If the explorer only reloaded the initial page and found no actions
before a single click, diagnose the first screen. The agent must check
how a new visitor starts with an empty account or database. This is
different from a transient reload after a click. Do not rerun the same
build automatically for an empty screen.

A failed browser console property identifies a page that logged an error,
even if its controls still respond. Report that failure to the person and
direct the builder to the page's error handling. Exclude the exception
message, form input and console output from the diagnostic. Keep the
property active and recheck the corrected revision.

```quint
pure def useCompilerLocation(s: Stage, failed: bool, bundler: bool): bool =
  failed and (if (bundler) s == Exploration else s == Types)

pure def lawCompilerLocationMatchesStage(s: Stage, failed: bool, bundler: bool): bool =
  (useCompilerLocation(s, failed, bundler) implies
    (failed and (s == Types or s == Exploration) and ((s == Exploration) == bundler))) and
  useCompilerLocation(Types, true, false) and useCompilerLocation(Exploration, true, true)

pure def useTestLocation(s: Stage, failed: bool, located: bool): bool =
  failed and s == Tests and located

pure def lawTestLocationBelongsToFailure(s: Stage, failed: bool, located: bool): bool =
  useTestLocation(s, failed, located) implies (s == Tests and failed and located)

pure def repairRequestForwarding(s: Stage, started: bool, stopped: bool): bool =
  s == Preview and started and stopped

pure def lawForwardOnlyFailedBrowserRequests(s: Stage, started: bool, stopped: bool): bool =
  (repairRequestForwarding(s, started, stopped) iff (s == Preview and started and stopped)) and
  repairRequestForwarding(Preview, true, true) and not(repairRequestForwarding(Preview, false, true)) and
  not(repairRequestForwarding(Tests, true, true)) and not(repairRequestForwarding(Preview, true, false))

pure def useJourneyStep(s: Stage, failed: bool, located: bool): bool =
  s == Preview and failed and located

pure def lawJourneyStepNeedsLocation(s: Stage, failed: bool, located: bool): bool =
  useJourneyStep(s, failed, located) implies (s == Preview and failed and located)

pure def useDatabaseFailure(s: Stage, started: bool, status: int): bool =
  s == Preview and started and status == 500

pure def lawDatabaseFailureNeedsRequest(s: Stage, started: bool, status: int): bool =
  useDatabaseFailure(s, started, status) implies (s == Preview and started and status == 500)

pure def mayRepairSource(s: Stage, started: bool, sourceFailure: bool): bool =
  started and sourceFailure and (s == Types or s == Tests or s == Exploration or s == Preview)

pure def lawRepairRequiresSourceFailure(s: Stage, started: bool, sourceFailure: bool): bool =
  mayRepairSource(s, started, sourceFailure) implies
    (started and sourceFailure and s != Restore and s != Generate and s != Model and
      s != Simulate and s != Replay and s != Proofs)
```

### A run finds each rule broken, held on traces or held by proof, and a rule it did not reach keeps its last finished state

A run that passed or failed finds a rule broken when its model, simulate
or replay stage failed on a trace that breaks that rule; held by proof when
its proofs stage ran and proved the rule; and held on traces when its
simulate and replay stages passed but the rule was not proved: it has no
proof, the run stopped before its proofs, or its proofs failed on that rule.
A rule the run did not reach keeps its last finished state: the run
stopped before its replay passed, at an error or on a trace that broke
another rule. So does every rule of a run that was cancelled or is still
running, as a stage result that arrives after a cancel is not recorded. The
[PRD](../prd/index.md#story-see-whether-each-rule-holds) shows these as
failing, proved and tested.

```quint
type Finding = KeepsItsLastState | FoundBroken | FoundHeldOnTraces | FoundHeldByProof

pure def finished(r: Run): bool = r.result == Passed or r.result == Failed
pure def failedAt(r: Run, s: Stage): bool = r.result == Failed and upNext(r) == s
pure def breaksOnATrace(s: Stage): bool = s == Model or s == Simulate or s == Replay
pure def heldOnTraces(r: Run): bool = r.position >= 5
pure def proofsRan(r: Run): bool = r.position >= 7 or failedAt(r, Proofs)

pure def findingFor(r: Run, named: bool, hasProof: bool): Finding =
  if (not(finished(r))) KeepsItsLastState
  else if (named and r.result == Failed and breaksOnATrace(upNext(r))) FoundBroken
  else if (not(heldOnTraces(r))) KeepsItsLastState
  else if (hasProof and proofsRan(r) and not(named and failedAt(r, Proofs))) FoundHeldByProof
  else FoundHeldOnTraces

pure def lawOnlyATraceBreaksARule(r: Run, named: bool, hasProof: bool): bool =
  findingFor(r, named, hasProof) == FoundBroken iff (named and r.result == Failed and breaksOnATrace(upNext(r)))
pure def lawOnlyItsProofsProveARule(r: Run, named: bool, hasProof: bool): bool =
  findingFor(r, named, hasProof) == FoundHeldByProof implies
    (hasProof and proofsRan(r) and not(named and failedAt(r, Proofs)))
pure def lawARuleNotReachedKeepsItsLastState(r: Run, named: bool, hasProof: bool): bool =
  (not(finished(r)) or (r.position < 5 and not(named and r.result == Failed and breaksOnATrace(upNext(r))))) implies
    findingFor(r, named, hasProof) == KeepsItsLastState
```

### The PRD shows each rule as main's latest finished run found it, and a run on a thread's branch shows only in its thread

Keep the digest of a verified backend journey with the run that passed
it. A merged plan can only reuse results from its own completed main
run with a matching digest. A later attempt, another head or different
requirements invalidate the displayed success. No API result is a
proof of a specification rule.

What a run on a thread's branch finds shows in Build for that thread,
beside the stories and rules the thread has not merged. It
never sets the state the PRD shows. The PRD shows each section's stories
and rules as they stand on main, each with what the latest run on main that
passed or failed found of it.

```quint
pure def setsThePrd(r: Run): bool = r.trigger == Merge and finished(r)
pure def prdFindingFor(r: Run, named: bool, hasProof: bool): Finding =
  if (setsThePrd(r)) findingFor(r, named, hasProof) else KeepsItsLastState

pure def lawABranchRunLeavesThePrd(r: Run, named: bool, hasProof: bool): bool =
  r.trigger == Push implies prdFindingFor(r, named, hasProof) == KeepsItsLastState
```

### A run on main can prove a rule on the PRD, and can find one broken

```quint
pure def sometimesMainProvesARule(r: Run): bool = prdFindingFor(r, false, true) == FoundHeldByProof
pure def sometimesMainBreaksARule(r: Run): bool = prdFindingFor(r, true, false) == FoundBroken

pure val eval_witness_sometimesMainBreaksARule = (
  ("arrive", Merge), ("runStage", 30), ("runStage", 30), ("failStage", 30)
)
```

### Every failed run is opened

The runner does not leave a failure unreported: opening it is the next thing
that happens to it.

```quint
pure def leadsToFailureOpened(r: Run, later: Run): bool = r.result == Failed implies later.opened

pure val fair_openInThread = "weak"
pure val within_leadsToFailureOpened = 1
```

### A run that failed at its proofs can be opened there

```quint
pure def sometimesOpenedAtProofs(r: Run): bool = r.opened and upNext(r) == Proofs

pure val eval_witness_sometimesOpenedAtProofs = (
  ("arrive", Push),
  ("runStage", 30), ("runStage", 30), ("runStage", 30), ("runStage", 30), ("runStage", 30),
  ("runStage", 30), ("failStage", 30), "openInThread"
)
```

### A failed run on main can be opened in the project chat

```quint
pure def sometimesMainFailureOpened(r: Run): bool = r.trigger == Merge and r.opened

pure val eval_witness_sometimesMainFailureOpened = (
  ("arrive", Merge), ("runStage", 30), ("failStage", 30), "openInThread"
)
```

## Story: Stop paying for stale runs

> As the person paying, I want a run cancelled the moment a newer push
> replaces it, and unchanged stages reused instead of run again, so that I
> pay only for checks that still matter.

A retry creates a separate attempt. No person can cancel an active run.
A newer push, a newer merge to
main, closing its thread, deleting its project or suspending the
organization cancels it. What is running lists a run without a Stop, and
stopping the agent that pushed leaves it running
([Chat](../chat/index.md#anything-running-can-be-stopped-and-stopping-the-agent-stops-what-it-started)).

### A newer push to the same branch, or a newer merge to main, cancels a run that is still running

An internal stage the cancel cuts off is billed for the seconds it had run, as its
container was awake for them, and nothing after it is. A cancel that lands
before a stage has run for a second bills nothing.
When an internal attempt is cancelled, tell its dedicated container to stop,
even if the next attempt checks the same revision. Never stop a sibling
branch, another attempt or an external runner.

```quint
pure def canSupersede(r: Run, spent: int): bool = arrived(r) and r.result == Running and spent >= 0
pure def supersede(r: Run, spent: int): Run =
  { ...r, result: Cancelled, cutOff: spent > 0, billed: accrued(r, spent) }

pure val spentValues = Set(0, 1, 30)
```

### Closing its thread, deleting its project or suspending its organization cancels a run that is still running

Each of them stops the containers the run's stages execute in: closing a
thread stops everything under it
([Chat](../chat/index.md#the-person-can-close-a-thread-without-merging-it-and-everything-under-it-stops)),
deleting a project stops everything it runs
([Projects](../projects/index.md#an-owner-or-admin-deletes-an-active-project-which-stops-everything-it-runs-at-once-and-keeps-its-repository-its-data-and-its-mirror-setting)),
closing the organization deletes each of its projects, and suspending it
stops its containers
([Identity](../identity/index.md#suspending-an-organization-stops-its-sessions-containers-and-cloud-boxes-and-nothing-new-starts-until-it-is-reinstated)).
A run on main has no thread to close. The run ends cancelled and is billed
as a run a newer push cancelled: the stage cut off is billed for the
seconds it had run, nothing after it is, and a cancel that lands before a
stage has run for a second bills nothing. A stage result that arrives after
the cancel is not recorded.

```quint
pure def canStopWithItsWork(r: Run, spent: int): bool = arrived(r) and r.result == Running and spent >= 0
pure def stopWithItsWork(r: Run, spent: int): Run =
  { ...r, result: Cancelled, cutOff: spent > 0, billed: accrued(r, spent) }
```

### At a pause, a stage already running finishes within 10 minutes and nothing new starts

Billing pauses apply only to Slop runners. When billing pauses builds while a check stage is already running, that stage
has up to ten minutes (`pauseGrace`) to finish; its seconds are counted on the
container and charged nothing by billing. If it finishes the final stage within
ten minutes the run passes; if it finishes an earlier stage or reaches ten
minutes without finishing, no later stage starts and the run ends cancelled.
A pause without a stage report cancels the pending work immediately. It
adds zero seconds and records no cut-off. Only a confirmed timeout counts
the full ten minutes for an unfinished stage.

```quint
pure def canPauseRun(r: Run, finished: bool, seconds: int): bool =
  not(r.external) and arrived(r) and r.result == Running and
  (if (finished) 0 < seconds and seconds <= pauseGrace else seconds == 0 or seconds == pauseGrace)
pure def pauseRun(r: Run, finished: bool, seconds: int): Run =
  if (finished)
    { ...r, position: r.position + 1,
      result: if (r.position + 1 >= stageCount) Passed else Cancelled,
      billed: accrued(r, seconds), pausedGrace: true }
  else { ...r, result: Cancelled, cutOff: seconds > 0, billed: accrued(r, seconds), pausedGrace: true }

pure def stepPauseGraceEndsWithinTenMinutes(before: Run, via: str, after: Run): bool =
  via == "pauseRun" implies
    (after.result != Running and after.billed - before.billed <= pauseGrace and after.pausedGrace)

pure def sometimesFinishedStageInPauseGrace(r: Run): bool =
  r.pausedGrace and r.result == Cancelled and not(r.cutOff) and r.position >= 1

pure def sometimesCutOffAtPauseGrace(r: Run): bool =
  r.pausedGrace and r.result == Cancelled and r.cutOff

pure val eval_witness_sometimesFinishedStageInPauseGrace = (("arrive", Push), ("pauseRun", true, 30))
pure val eval_witness_sometimesCutOffAtPauseGrace = (("arrive", Push), ("pauseRun", false, 600))
```

### Only a cancelled run has a stage cut off

```quint
pure def alwaysOnlyACancelCutsOff(r: Run): bool = r.cutOff implies r.result == Cancelled
```

### A stage whose inputs did not change is reused from the cache and bills nothing

It counts as passed, as if it had run, and is shown as reused, free. The
cache says whether the result it holds was written by a trusted run, a
check on a merged change.
Reusing an individual stage requires a verified result for the same
organization, project, revision, stage and commands through that stage.
The preview also depends on the supplied preview content. A log line or
an object listing alone cannot establish a pass or waive a charge.

```quint
pure def trustSensitive(s: Stage): bool = s == Model or s == Proofs

pure def canReuseStage(r: Run, trustedResult: bool): bool =
  not(r.external) and arrived(r) and r.result == Running and
  ((r.trigger == Merge and trustSensitive(upNext(r))) implies trustedResult)
pure def reuseStage(r: Run, trustedResult: bool): Run =
  { ...r, position: r.position + 1, result: resultAt(r.position + 1), reused: r.reused + 1,
    reusedUntrusted: r.reusedUntrusted or (trustSensitive(upNext(r)) and not(trustedResult)) }

pure def stepReuseIsFree(before: Run, after: Run): bool =
  after.reused > before.reused implies after.billed == before.billed

pure val weight_reuseStage = 3
```

### A run on main reuses its model and proof results only when a trusted run wrote them

A run on main reuses its model and proofs stages only when the cache lets a
check on a merged change restore them
([Cache](../cache/index.md#the-project-restores-its-own-entries-a-check-on-a-merged-change-only-trusted-ones-and-any-other-project-only-shared-ones));
otherwise it runs them again. A push to a thread's branch may reuse what an
ordinary run wrote, so an ordinary run cannot plant a pass that main is
then judged by.

```quint
pure def alwaysMainReliesOnlyOnTrustedResults(r: Run): bool =
  r.trigger == Merge implies not(r.reusedUntrusted)
```

### Seconds are billed only for stages that really ran

The stages that ran are the passed ones that were not reused, the one that
failed and the one a cancel cut off. A provisioning failure at position
zero with no billed seconds ran no stage. Each internal stage that ran billed at least a second,
and nothing else billed anything: a step either runs no stage and bills
nothing, or runs one stage and bills its seconds, and nothing billed is
taken back.

```quint
pure def stagesRun(r: Run): int =
  r.position - r.reused + (if (r.result == Failed and (r.position > 0 or r.billed > 0)) 1 else 0) + (if (r.cutOff) 1 else 0)

pure def alwaysBilledOnlyForWork(r: Run): bool =
  0 <= r.reused and r.reused <= r.position and r.billed >= 0 and
  (if (r.external) r.billed == 0 else r.billed >= stagesRun(r) and (r.billed > 0 implies stagesRun(r) > 0))

pure def stepBilledExactlyWhenAStageRan(before: Run, after: Run): bool =
  if (after.external) after.billed == 0 and before.billed == 0
  else (stagesRun(after) == stagesRun(before) and after.billed == before.billed) or
  (stagesRun(after) == stagesRun(before) + 1 and after.billed > before.billed)
```

### A finished run never changes, except that a failed one is opened

A passed, failed or cancelled run bills nothing more, and no later push,
merge, closed thread, deleted project or suspension touches it. Opening a
failed run changes nothing about it but that it is opened, where and with
what.

```quint
pure def stepFinishedOnlyOpens(before: Run, after: Run): bool =
  before.result != Running implies
    (after == before or
      (before.result == Failed and
        after == { ...before, opened: true, shows: after.shows, openedIn: after.openedIn }))
```

### A late task hand-in can retrieve its own completed checks

When the worker hands in a task after its push was checked, Swarm can
retrieve the result for that exact commit while it is still the latest
push to the task's thread. When the final task is merged or dropped,
the goal can likewise retrieve the result for its latest merge while
that commit is still current on main. A goal that missed the result
during a pause asks for it again on resume. If the builder retried the
same merge, only the newest attempt can report the result or answer
that request. A failure is available once it
has opened in chat. When a slot opens for a task waiting on that failure,
return permission to reopen only for the same failed push to its thread.
The receipt leaves the run unchanged. No stage
runs again, no time is billed and no second preview is published.

```quint
pure def canReplayTaskChecks(r: Run): bool =
  (r.trigger == Push or r.trigger == Merge) and
    (r.result == Passed or (r.result == Failed and r.opened))
pure def replayTaskChecks(r: Run): Run = r

pure def lawTaskReceiptPreservesTheRun(r: Run): bool = replayTaskChecks(r) == r

pure val eval_witness_canReplayTaskChecks =
  (("arrive", Push), ("failStage", 1), "openInThread", "replayTaskChecks")
```

### Nothing changes a passed or cancelled run

No stage runs, fails or is reused in it, it does not arrive again, no push,
merge, closed thread, deleted project or suspension cancels it and it is
not opened, whatever state it is in, so a stage result that arrives late is
not recorded.

```quint
pure def lawPassedOrCancelledTakesNoEvent(
  r: Run, trigger: Trigger, seconds: int, spent: int, trustedResult: bool, finished: bool
): bool =
  (r.result == Passed or r.result == Cancelled) implies
    not(canArrive(r, trigger) or canRunStage(r, seconds) or canFailStage(r, seconds) or
      canSupersede(r, spent) or canStopWithItsWork(r, spent) or canPauseRun(r, finished, seconds) or
      canReuseStage(r, trustedResult) or canOpenInThread(r))
```

### A run can be cancelled part way, with stages still to run

```quint
pure def sometimesCancelledPartWay(r: Run): bool = r.result == Cancelled and r.position >= 3
```

### A cancel can cut a stage off, and can land before anything was billed

```quint
pure def sometimesCutOffMidStage(r: Run): bool = r.cutOff and r.billed > 0
pure def sometimesCancelledForFree(r: Run): bool = r.result == Cancelled and r.billed == 0
```

### A run whose inputs did not change passes and bills nothing

```quint
pure def sometimesFreeRerun(r: Run): bool =
  r.result == Passed and r.reused == stageCount and r.billed == 0

pure val eval_witness_sometimesFreeRerun = (
  ("arrive", Push),
  ("reuseStage", false), ("reuseStage", false), ("reuseStage", false), ("reuseStage", false),
  ("reuseStage", false), ("reuseStage", false), ("reuseStage", false), ("reuseStage", false),
  ("reuseStage", false), ("reuseStage", false)
)
```

### A push may reuse a model or proof result an ordinary run wrote

```quint
pure def sometimesPushReusedUntrusted(r: Run): bool = r.trigger == Push and r.reusedUntrusted
```

### A run on main can reuse every stage when trusted runs wrote its results

```quint
pure def sometimesMainFreeRerun(r: Run): bool =
  r.trigger == Merge and r.result == Passed and r.reused == stageCount

pure val eval_witness_sometimesMainFreeRerun = (
  ("arrive", Merge),
  ("reuseStage", true), ("reuseStage", true), ("reuseStage", true), ("reuseStage", true),
  ("reuseStage", true), ("reuseStage", true), ("reuseStage", true), ("reuseStage", true),
  ("reuseStage", true), ("reuseStage", true)
)
```

## Story: Wire and tool bindings for checks

> As the control plane, I want checks' cross-area wires and read tool declared
> beside its machine, so that pushes, merges, pauses and stage outcomes reach
> hosting, chat, swarm and cache reliably.

### Checks declares its cross-area wires and read tool

An authenticated push carries the same repository, branch and commit into
the selected runner. Only an internal run requests a container. The container needs its normal
organization lease before it can provision the build. An accepted update to
main tells Hosting which revision arrived before any checks finish.
Swarm receives a result for the exact pushed thread revision or main
merge, including a run that failed during setup before its first stage.
An unrelated revision cannot satisfy another task's checks.

```quint
import wire as W from "../kinds/wire"
import tool as T from "../kinds/tool"

pure val emitChecksBuildRevision: W::Wire = {
  name: "checksBuildRevision", side: W::Emit, from: "checks",
  after: Set("arrive"), to: "containers",
  does: "provision", as: "Owner", onRefused: W::Drop, machine: reflected
}
pure val emitChecksStopRevision: W::Wire = {
  name: "checksStopRevision", side: W::Emit, from: "checks",
  after: Set("supersede", "stopWithItsWork", "pauseRun"), to: "containers",
  does: "setStopped", as: "Owner", onRefused: W::Drop, machine: reflected
}
pure val emitChecksReceiveMainPush: W::Wire = {
  name: "checksReceiveMainPush", side: W::Emit, from: "checks",
  after: Set("arrive"), to: "hosting",
  does: "receiveMainPush", as: "Owner", onRefused: W::Drop, machine: reflected
}
pure val acceptContainersReportRevisionChecks: W::Wire = {
  name: "containersReportRevisionChecks", side: W::Accept, from: "containers",
  after: Set("endRun", "destroy", "setStopped", "sleepStopped"), to: "checks",
  does: "reportRevisionChecks", as: "", onRefused: W::Drop, machine: reflected
}
pure val emitChecksPassHosting: W::Wire = {
  name: "checksPassHosting", side: W::Emit, from: "checks",
  after: Set("runStage", "reuseStage", "pauseRun"), to: "hosting",
  does: "passChecks", as: "Owner", onRefused: W::Drop, machine: reflected
}
pure val emitChecksPassMainHosting: W::Wire = {
  name: "checksPassMainHosting", side: W::Emit, from: "checks",
  after: Set("runStage", "reuseStage", "pauseRun"), to: "hosting",
  does: "passMainChecks", as: "Owner", onRefused: W::Drop, machine: reflected
}
pure val emitChecksResultChat: W::Wire = {
  name: "checksResultChat", side: W::Emit, from: "checks",
  after: Set("runStage", "reuseStage", "failStage", "openInThread"), to: "chat",
  does: "recordChecks", as: "Checks", onRefused: W::Drop, machine: reflected
}
pure val acceptSwarmReviewChecks: W::Wire = {
  name: "swarmReviewChecks", side: W::Accept, from: "swarm",
  after: Set("handIn", "mergeTask", "autoMergeTask", "dropTask", "pauseProject",
    "failTask", "deferDispatch", "setLimit", "projectRuns"), to: "checks",
  does: "replayTaskChecks", as: "", onRefused: W::Drop, machine: reflected
}
pure val emitChecksPassSwarm: W::Wire = {
  name: "checksPassSwarm", side: W::Emit, from: "checks",
  after: Set("runStage", "reuseStage", "replayTaskChecks"), to: "swarm",
  does: "passTask", as: "Checks", onRefused: W::Drop, machine: reflected
}
pure val emitChecksFailSwarm: W::Wire = {
  name: "checksFailSwarm", side: W::Emit, from: "checks",
  after: Set("failStage", "openInThread", "replayTaskChecks"), to: "swarm",
  does: "failChecks", as: "Checks", onRefused: W::Drop, machine: reflected
}
pure val emitChecksReopenSwarm: W::Wire = {
  name: "checksReopenSwarm", side: W::Emit, from: "checks",
  after: Set("replayTaskChecks"), to: "swarm",
  does: "reopen", as: "Checks", onRefused: W::Drop, machine: reflected
}
pure val emitChecksFinalSwarm: W::Wire = {
  name: "checksFinalSwarm", side: W::Emit, from: "checks",
  after: Set("runStage", "reuseStage", "failStage", "openInThread", "replayTaskChecks"), to: "swarm",
  does: "recordChecks", as: "Checks", onRefused: W::Drop, machine: reflected
}
pure val emitChecksStoreCache: W::Wire = {
  name: "checksStoreCache", side: W::Emit, from: "checks",
  after: Set("runStage"), to: "cache",
  does: "store", as: "TrustedRun", onRefused: W::Drop, machine: reflected
}

pure val acceptIdentityStopChecks: W::Wire = {
  name: "identityStopChecks", side: W::Accept, from: "identity",
  after: Set("suspend", "closeOrganization", "closeDormant"), to: "checks",
  does: "stopWithItsWork", as: "", onRefused: W::Drop, machine: reflected
}
pure val acceptBillingPauseChecks: W::Wire = {
  name: "billingPauseChecks", side: W::Accept, from: "billing",
  after: Set("charge", "chargeMachine", "chargeDevice", "settleUsage", "chargeFee", "reserveDomain", "settleDomain", "declinePlan", "expirePlan", "adjustPlan", "reconcilePlan", "adjustCheckout", "passDays", "refund", "closeDormantAndRefund"),
  to: "checks", does: "pauseRun", as: "", onRefused: W::Drop, machine: reflected
}
pure val acceptProjectsImportChecks: W::Wire = {
  name: "projectsImportChecks", side: W::Accept, from: "projects",
  after: Set("provision"), to: "checks",
  does: "arrive", as: "", onRefused: W::Drop, machine: reflected
}
pure val acceptProjectsStopChecks: W::Wire = {
  name: "projectsStopChecks", side: W::Accept, from: "projects",
  after: Set("remove", "removeWithOrganization", "deleteStoppedProduction"),
  to: "checks", does: "stopWithItsWork", as: "", onRefused: W::Drop, machine: reflected
}
pure val acceptChatDiscardChecks: W::Wire = {
  name: "chatDiscardChecks", side: W::Accept, from: "chat",
  after: Set("discard", "halt"), to: "checks",
  does: "stopWithItsWork", as: "", onRefused: W::Drop, machine: reflected
}
pure val acceptChatHandInChecks: W::Wire = {
  name: "chatHandInChecks", side: W::Accept, from: "chat",
  after: Set("handIn", "mergeThread", "autoMergeThread", "mergeReady"), to: "checks",
  does: "arrive", as: "", onRefused: W::Drop, machine: reflected
}

pure val toolReadChecks: T::Tool = {
  name: "readChecks", fullName: "checks_readChecks", does: T::Reads, as: Set(),
  needs: "Nothing", surfaces: Set(T::Web, T::Agent, T::Cli), stepUp: T::NoStepUp, machine: reflected
}
pure val toolRetryRevision: T::Tool = {
  name: "retryRevision", fullName: "checks_retryRevision", does: T::Sends("arrive"), as: Set(),
  needs: "Build", surfaces: Set(T::Web), stepUp: T::NoStepUp, machine: reflected
}
```
