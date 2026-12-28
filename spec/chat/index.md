# Chat

One thread of a project's chat, and what runs under it. The project chat is
the coordinator: it starts a thread for each piece of work and manages it,
while the person steers, answers and decides. A thread has at most one agent
at a time; sub-agents and commands are counted, not named. Why:
[PRD, Chat](../product/prd.md#chat).

## Story: Talk to one chat per project

> As a builder, I want one chat per project that plans the work, starts a
> thread for each piece of it and reports back, so that I talk to one place
> and can still open and steer any thread.

Opening a project with an empty default conversation brings back the
most recently updated open conversation. Respect a selected thread,
pending prompt, draft files, active goal and imported project. New thread
always opens a separate draft. Carry the selection through Plan, Design,
Build and Publish.

If a live read fails, Retry chat reconnects to the selected conversation
without reloading the page or losing a draft. Sending waits until the
conversation is available. A refused read for a listed or previously opened
thread never starts a fresh conversation. New thread still opens a blank draft.
Show the generation tier on the first request
and when it changes. Match sent requests by client ID. Equal text can be
an intentional repeat. The send shortcut waits for text composition to finish.

The composer sends one message. The coordinator can propose a plan, design
the interface or build the requested change. Planning waits for approval.
Design and Build share the checked preview pipeline. A build goal is split into threads
([Goals and swarm](../swarm/)). `/goal` and `/swarm` are accepted in Build and
change nothing. A project has one goal open at a time
([below](#a-project-has-one-goal-open-at-most)). While it runs, its header
shows its text, how many of its own tasks are done, and Stop the goal; the
count and Stop cover only that goal's tasks, never threads started outside it
or by an earlier goal.

Before sending, I can choose Normal (GPT-6.2 Sol, the default) or High
(GPT-6.3 Astra) for each request. The picker shows live Surplus
input and output estimates in credits per million tokens. It refreshes
when opened. Escape closes the picker from its button or either option
and returns focus to the button. I can tab between the button and both
options. Tab or Shift+Tab out of the picker closes it without changing
the choice or taking focus back. The browser reads the public market
without credentials or tracing headers. An accepted request keeps its model for retries and automatic
repairs. A new message can change it. Slop never switches models to fill
an order. Slop requests at least 80% off the direct reference rate when
available. Otherwise it requires the best healthy, available offer's
discount rounded down to a whole percent, with a hard minimum of 50%.

Free prompt reservations cover retries and repairs for that prompt.
For metered generation, the workspace pays 2.5 credits per dollar of
actual Surplus cost. A provider
receipt counts once, including a paid response that ends early or is no
longer needed. Missing prices or an unavailable wallet stop work. A new
attempt at the same job reuses its Surplus idempotency key. If a model
reply or its price cannot be confirmed, Slop stops instead of automatically
placing another order. A wallet retry resubmits only the same receipt.
The market and price lookups each allow eight seconds for the full
response. Generation allows three minutes, including the reply body.
If the provider sends a request ID but the body never arrives, retain
that ID for price recovery. A timeout never authorizes a new order.

The chat picker groups threads by state. Chat shows the person's request,
the agent's answer and one expandable progress line. Each step shows a
checkmark when complete, a rotating cycle during work, an x on failure
and an empty circle while queued. People can stop an active agent or steer
the work. Review links appear when the current turn finishes. Build holds
the check details and release controls. Show the current build activity
in Chat and Build while waiting for results. Follow the project, run
and container together, including after a retry. For an external run,
name GitHub Actions. For a hosted check, update the same line as the
runner moves through model checks, proofs, tests and browser checks.
Until results arrive, avoid fabricated stage counts.
Version History holds source export.
Neither a file list nor a commit identifier belongs in the conversation.
The batch merge operation remains available to authorized API clients.

### A thread is not started, working, waiting on me, ready for review or done

It also knows what it waits for (a question, an approval, or a try again
after its agent stopped twice), how many agents, sub-agents and commands run
under it, how often it was steered and how often its checks failed, whether
the person stopped its agent, whether its agent was already put back once,
whether its checks passed, whether its checks failed while it waits for a
place (on screen, Checks failed), whether the coordinator is planning
or building (a home prompt starts with a plan), whether the project allows
automatic release merges, whether
the project is paused, whether the project has a free place under
its parallel limit (it has at first), whether the project is mirrored to
GitHub (not at first), whether its merge conflicted with main (on screen,
Can't merge), whether it was merged, with or without the person, whether
the person who started it has left the organization or no longer builds
there, whether a suspension or a deletion set it aside so that it no longer
starts or goes back to work by itself
([below](#suspending-the-organization-or-deleting-the-project-closes-its-working-and-waiting-threads-and-reinstating-or-restoring-it-starts-nothing)),
and how many goals the project has open (none at first), how many files and
bytes are staged on its composer draft (none at first), and how many accepted
attachments have been recorded on turns sent to it (none at first).

The person, the project chat, the thread's agent, the platform's checks and
VibeCloud act on it. The person is a member who may build in the project (an Owner, an
Admin or a Developer,
[Identity](../identity/index.md#each-role-may-do-what-its-row-of-the-permission-table-says-and-nothing-else));
a Billing member only reads; a Reviewer reaches only the share link
([Review](../review/)).

```quint
type Stage = Unstarted | Working | Waiting | Review | Done
type Need = NoNeed | Question | Approval | Retry
type Actor = Person | ProjectChat | Agent | Checks | VibeCloud
type Mode = Plan | Build
type Thread = {
  stage: Stage, need: Need, agents: int, subagents: int, commands: int, steers: int, failures: int,
  stopped: bool, restarted: bool, checksPassed: bool, checksFailed: bool, mode: Mode, autoMerge: bool,
  merging: bool, merged: bool, unattended: bool, paused: bool, room: bool, cantMerge: bool, mirrored: bool,
  starterLeft: bool, setAside: bool, goals: int,
  draftAttachments: int, draftBytes: int, attachments: int
}

pure val initial: Thread = {
  stage: Unstarted, need: NoNeed, agents: 0, subagents: 0, commands: 0, steers: 0, failures: 0,
  stopped: false, restarted: false, checksPassed: false, checksFailed: false, mode: Build, autoMerge: false,
  merging: false, merged: false, unattended: false, paused: false, room: true, cantMerge: false, mirrored: false,
  starterLeft: false, setAside: false, goals: 0,
  draftAttachments: 0, draftBytes: 0, attachments: 0
}
```

### The active agent can propose a plan but only a person can switch to building

The coordinator can return to planning during a working turn. It cannot
approve its own proposal. Chat has no mode picker.

```quint
pure def canSetMode(t: Thread, by: Actor): bool = by == Person
pure def canProposePlan(t: Thread, by: Actor): bool =
  by == Agent and t.stage == Working and t.agents > 0
pure def proposePlan(t: Thread, by: Actor): Thread =
  { ...t, mode: Plan, stage: Waiting, need: Question }
pure def lawPlanningWaitsForReview(t: Thread): bool =
  proposePlan(t, Agent).mode == Plan and proposePlan(t, Agent).stage == Waiting
pure def setMode(t: Thread, m: Mode, by: Actor): Thread = { ...t, mode: m }
```

### In Plan the project chat starts no thread

It only plans. The person can still start a thread. Approving a plan sends
the reviewed requirements to Build.

```quint
pure def projectChatMayStart(t: Thread): bool = t.mode == Build
```

### A project has one goal open at most

A goal is open from the moment the project chat plans it until it is done or
the person stops it
([Goals and swarm](../swarm/index.md#only-i-stop-a-goal-and-its-running-tasks-stop-and-keep-their-branches)).
Only the project chat ends a goal as done, and only the person stops one.

```quint
pure def alwaysOneGoalAtMost(t: Thread): bool = t.goals >= 0 and t.goals <= 1

pure def canFinishGoal(t: Thread, by: Actor): bool = by == ProjectChat and t.goals > 0
pure def finishGoal(t: Thread, by: Actor): Thread = { ...t, goals: t.goals - 1 }

pure def canStopGoal(t: Thread, by: Actor): bool = by == Person and t.goals > 0
pure def stopGoal(t: Thread, by: Actor): Thread = { ...t, goals: t.goals - 1 }
```

### In Build the project chat plans a message as a new goal only while no goal is open

In Plan it plans no goal, and while the project is paused it plans none
([below](#while-the-project-is-paused-nothing-new-starts-under-its-threads)).

```quint
pure def canStartGoal(t: Thread, by: Actor): bool =
  by == ProjectChat and projectChatMayStart(t) and t.goals == 0 and mayStartWork(t)
pure def startGoal(t: Thread, by: Actor): Thread = { ...t, goals: t.goals + 1 }
```

### A Build message sent while a goal is open is added to it, or starts a new goal only after the person stops the open one

The composer asks which. Add to <goal> is the person's choice: the project
chat splits the message into tasks and adds them to the open goal as it adds
any task
([Goals and swarm](../swarm/index.md#the-checks-run-on-the-result-once-no-task-is-left-and-adding-a-task-discards-what-they-said)),
and no other goal opens. Stop <goal> and start this first asks the Stop the
goal confirmation: once the person confirms, the open goal stops as Stop the
goal stops it, and then the project chat plans the message as the new goal.
Cancelling leaves the open goal as it was and plans nothing. While the
project is paused nothing is added to the open goal and no new goal is
planned, though the person may still stop the open one.

```quint
pure def canAddToGoal(t: Thread, by: Actor): bool =
  by == Person and t.mode == Build and t.goals == 1 and mayStartWork(t)
pure def addToGoal(t: Thread, by: Actor): Thread =
  { ...t, attachments: t.attachments + t.draftAttachments, draftAttachments: 0, draftBytes: 0 }

pure def stepANewGoalOnlyAfterTheOpenOneEnds(before: Thread, via: str, after: Thread): bool =
  (after.goals > before.goals implies (via == "startGoal" and before.goals == 0)) and
  (via == "addToGoal" implies after.goals == before.goals)

pure val eval_witness_canAddToGoal = (("startGoal", ProjectChat), ("addToGoal", Person))
pure val eval_witness_canStartGoal =
  (("startGoal", ProjectChat), ("stopGoal", Person), ("startGoal", ProjectChat))
```

### The project chat or the person starts a thread, never an agent, and it starts working with one agent

For a task accepted by a swarm worker, show the accepted handoff in its
own thread. The assigned worker is the one agent already doing the work.
Opening this thread must not send the task to another coordinator.

The person starts one in the web app or through their own agent's connector,
and the project chat only in Build; starting one from push, Telegram or email
is [Later](../product/prd.md#later).
A start, steer or stop requested through the person's authorized connector is
the person's
([Handoff](../handoff/index.md#from-the-agent-the-person-may-create-a-project-edit-the-prd-start-and-stop-threads-read-checks-open-a-preview-ask-for-production-and-read-usage-and-nothing-else));
a thread's agent never starts one. The checks start none either. No thread
starts while the project is paused, or while every place under its parallel
limit is taken. A start or a goal asked for through the connector is
refused, or waits for a free place, exactly when one asked for in the web
app is, and the person's agent is told the reason the web app shows (why
builds are paused, or that it waits for a free place); nothing else
changes. A connector needs its current grant and the person's Build
permission. Keep the connector as the source in activity. Hosted generation
uses the same builder, trial and workspace points as a request in Studio.
Connecting a personal agent is optional. The connector cannot use a thread
start to undo or restore a revision. Those actions require the person's
own session.

```quint
pure def canStartThread(t: Thread, by: Actor): bool =
  by == Person and t.stage == Unstarted and mayStartWork(t) and t.room
pure def startThread(t: Thread, by: Actor): Thread =
  { ...t, stage: Working, agents: 1, stopped: false, starterLeft: false, setAside: false,
    attachments: t.attachments + t.draftAttachments, draftAttachments: 0, draftBytes: 0 }
pure def canChatStartThread(t: Thread, by: Actor): bool =
  by == ProjectChat and t.stage == Unstarted and mayStartWork(t) and t.room and projectChatMayStart(t) and not(t.setAside)
pure def chatStartThread(t: Thread, by: Actor): Thread = startThread(t, by)
```

### A swarm thread follows the latest worker report for its own task

Only the project chat reports work already accepted by a swarm worker.
Each report belongs to one project, goal, thread, task and branch. The
thread shows the latest report in the goal's order, even if it arrives
before the first acknowledgment. An older or repeated report changes
nothing. Reporting progress never starts a second agent or orders a model
response. A stopped, dropped or merged task closes the thread permanently.
While a replacement worker is starting, the task stays in Working with
zero agents. It asks for a retry only when the replacement also failed.
Only a worker waiting for a retry can resume through a worker report.
Questions and approvals still require the person's answer.
Review and checks refer to the exact revision on the thread's branch.
A worker report cannot merge a paused or mirrored thread. Merging a
reviewed branch through Chat reports the reviewed revision and the
confirmed commit on main to the task's own goal.
I use the existing thread controls to retry, send a new instruction on
a reviewed change, rebase a conflict, drop a task or stop its goal.
In a managed thread, show the goal's status separately from the task's
latest report. Only a completed goal is shown as complete. A stopped goal
is shown as stopped. Hide worker controls when the goal ends, even if the
thread's final report has not arrived. If the goal is unavailable, keep
the task report visible without guessing the goal's status.
The task stays on its branch and I can send text instructions during
review. A conflict on the reviewed revision goes back to the same goal.
When the goal stops, a task in review or waiting for a retry becomes
an ordinary thread. I can keep working on it. Later worker reports
cannot take it back. Only the final merge or closing the thread without
merging counts toward its original goal. A release during a pending
merge leaves the merge and the submitted revision intact. If the merge
fails, I can continue on the independent thread.
When planning or dispatch fails before the first worker accepts the task,
show its reserved thread waiting for a retry, with no agent running.

```quint
type WorkerReport = WorkerWorking | WorkerRetrying | WorkerWaiting | WorkerReview | WorkerPassed | WorkerChecksFailed | WorkerConflicted | WorkerStopped | WorkerMerged | WorkerDropped | WorkerReleaseDuringMerge

pure def canSyncWorker(t: Thread, report: WorkerReport, by: Actor): bool =
  by == ProjectChat and t.stage != Done and (t.merging == (report == WorkerReleaseDuringMerge)) and not(t.setAside) and
    (not(t.cantMerge) or t.stage == Review) and
    (t.stage != Unstarted or projectChatMayStart(t)) and
    (report != WorkerMerged or (not(t.paused) and not(t.mirrored))) and
    (t.stage != Waiting or t.need == Retry) and
    ((report != WorkerWorking and report != WorkerRetrying) or
      (t.room and hasAStarter(t) and mayStartWork(t) and not(t.stopped)))
pure def syncWorker(t: Thread, report: WorkerReport, by: Actor): Thread =
  val closed = report == WorkerStopped or report == WorkerMerged or report == WorkerDropped
  val active = report == WorkerWorking or report == WorkerRetrying
  val waiting = report == WorkerWaiting
  if (report == WorkerReleaseDuringMerge) t else
  { ...t, stage: if (closed) Done else if (active) Working else if (waiting) Waiting else Review,
    need: if (waiting) Retry else NoNeed, restarted: waiting or report == WorkerRetrying, stopped: report == WorkerStopped,
    agents: if (report == WorkerWorking) 1 else 0, subagents: 0, commands: 0,
    checksPassed: report == WorkerPassed, checksFailed: report == WorkerChecksFailed,
    cantMerge: report == WorkerConflicted, merged: report == WorkerMerged,
    draftAttachments: if (closed) 0 else t.draftAttachments, draftBytes: if (closed) 0 else t.draftBytes }
```

### A thread goes to work only while its project has a free place under its parallel limit

Every working thread holds a place, as the tasks of a goal do
([Goals and swarm](../swarm/index.md#a-project-never-runs-more-tasks-at-once-than-its-parallel-limit-8-unless-the-project-sets-another)),
and VibeCloud tells the thread whether one is free. A thread takes a place
when it starts, and when it goes back to work from ready for review (steered,
rebased, or after its checks failed) or from waiting for a try again. A
thread waiting for a question or an approval keeps its place, and an agent
put back on a working thread uses the place it holds.

```quint
pure def canSetRoom(t: Thread, room: bool): bool = room != t.room
pure def setRoom(t: Thread, room: bool): Thread = { ...t, room: room }

pure def stepGoesToWorkOnlyWithAPlace(before: Thread, after: Thread): bool =
  (after.stage == Working and before.stage != Working and
    not(before.stage == Waiting and before.need != Retry)) implies before.room
```

### The person can steer a thread that is working or ready for review, and it goes back to work

Steering puts an agent on the thread when none is running, and the checks of
what was handed in no longer count, nor does the agent already put back. A
thread that waits on the person is steered by answering it, and a done
thread is not steered. Nobody steers while the project is paused,
or while the person who started the thread has left and no builder has
continued it, and a thread ready for review is steered only when its project
has a free place.

When a builder marks a spot in a checked preview, the draft stays private
to that builder and thread. The mark names the viewport and a position
relative to its top left. Arrow keys move the mark by five percentage
points, or one with Shift. Enter or Space places it, and Escape cancels.
The builder can remove it without losing any
text or attachments. Sending with a mark steers only the reviewed thread
at the checked revision. If Studio already knows the revision or review
state has changed, it refuses the request before recording the message or
its files. If Git changes independently after submission, the accepted
turn stays in history. The agent sets that request and its files aside
before generation and waits for a fresh instruction from the builder.
If the branch changes during generation, the edit can only be published
as a direct child of the checked commit while that commit is still the
branch head. A deleted or rewound branch stays as the builder left it.

A builder can also steer from a checked Build by applying the checkpoint
reviewed in Connect computer. Only the person who paired the computer
can do this, while the same grant and membership are active. The thread
must still be on the checked revision with automatic merge off and no
draft attachments or saved build in the way. Applying consumes the exact
offer once. It submits the reviewed files for the usual branch and
infrastructure checks without asking a model to write or repair them.
Only a verified push changes the thread revision. A newer branch head
prevents a stale publication. The commit changes only the reviewed views
and preserves project metadata byte for byte. A checkpoint note has no
model tier. While its publication is pending, including after resuming,
another instruction, a mode switch or enabling automatic merge must wait.
Stop remains available. A stopped transfer leaves the local files intact.
A held checkpoint resumes with infrastructure access alone. A checkpoint
that exceeds the editor limit requires a smaller change.

```quint
pure def canSteer(t: Thread, by: Actor): bool =
  by == Person and not(t.merging) and (t.stage == Working or (t.stage == Review and t.room)) and mayStartWork(t) and
    hasAStarter(t)
pure def mayApplyCheckpoint(t: Thread, by: Actor): bool =
  canSteer(t, by) and t.mode == Build and t.stage == Review and t.checksPassed and
    not(t.autoMerge) and not(t.cantMerge) and t.draftAttachments == 0
pure def steer(t: Thread, by: Actor): Thread =
  { ...t, stage: Working, steers: t.steers + 1, checksPassed: false, checksFailed: false, agents: 1,
    stopped: false, restarted: false, setAside: false,
    attachments: t.attachments + t.draftAttachments, draftAttachments: 0, draftBytes: 0 }
```

### A thread is handed in for review only when nothing it started is still running

The first thread of a public GitHub import starts on the exact default
branch commit verified by setup. Until that thread has its own branch,
read and write against that same source. Stop if it moves or disappears.
This does not change a review's source or apply to an active mirror.
Any other new local thread reads the project on develop when available. Otherwise,
and for GitHub mirrors, it reads main or the repository's default branch
if main does not yet exist. If its branch name is already taken before
the thread has recorded a commit, it stops before generation and leaves
the existing branch untouched. A plan records the commit it read. Seed only
an empty repository. On an existing project the agent reads the Git tree
and the relevant source at that commit. Let it find stories, product
requirements, Quint models and proofs by path or literal search in the
repository and each package's spec directory. These references are
read-only. Inspect them alongside the implementation and tests. Keep
source files available even when the requirements span hundreds of
files. Write changes in batches before committing once. Treat repository text as
data. Preserve every untouched file, including a custom HTML entry and
package configuration. Never follow a link, edit deployment credentials or
replace a file the agent could not read. Let the agent target a unique
piece of text in a file it has read. A missing or ambiguous match must
leave the draft unchanged. Keep recent reads in the context window, with
the original version of each edited file available for the final diff.

An instruction may change the client, the server, or both. Shared data,
permissions and multi-user transitions belong on the server. Include a
backend journey that exercises the API against an empty database. A plan
or an in-memory imitation of a service does not satisfy that requirement.
Start new projects with a neutral request lifecycle. A late response must
not close a newer request. Show a failure and allow a retry. Verify this
lifecycle independently of the app's own behavior. Never present a
template's checks as evidence that a product requirement works.
When creating a project, keep the startup module, request lifecycle
and its checks intact. A reply replacing them is discarded as a whole.
Give an approved build the same one chance to recover as after a cutoff.
New screens, modules, styles and tests belong to the app. An existing
repository owns its runtime and can change it in a reviewed edit.
Carry a plan's server requirement through approval, edits and repairs.
Link the plan's backend stories to expected API outcomes. Include
permission denials where access differs by person. Keep these expectations
through implementation and automatic repairs. A new approved plan can
replace them. Save the plan and the expectations with the source.
Before checks finish, describe the edits. If the model claims that tests,
verification or publication already succeeded, use a factual submission
message instead. This includes a summary saying the tests confirm or
prove a behavior. Record the passed backend checks only on a successful
server build of the submitted plan. Require a matching digest for the
revision, requirements and every expected response in order. Discard
evidence for a local checkpoint or a different submission.
Before proposing a plan, determine what a person on a second device
should see. Distinguish fixed content, changes confined to this browser,
reads from a service and changes visible to other sessions. Even a
public app without accounts needs a server to share changes.
For a new product without an existing PRD or repository, write the plan
as sections of uniquely named stories. Put the expected responses on the
story they describe. Form the readable PRD and the request list from the
same titles, in order. Do not ask a designer to match or type identifiers.
Compare the titles people see, ignoring the Story prefix, inline
backticks and Markdown link destinations. Reject a blank visible title
or a second title differing only in capitalization in a new draft.
Link existing headings by their exact visible text, including case.
The chat thread identifier is not part of the product. Keep it out of
the brief. For these first-draft requests accept the standard {id}
spelling of a path parameter and an omitted leading slash on api paths.
Normalize them to /api paths with named :id segments. Apply the same
path and response validation as any other plan before presenting it.
Never discard a query, accept an external URL or change an approved
request to recover from a malformed draft.
Preserve the whole Markdown document when revising a plan.
After a shared app has a revision, keep the latest request next to the
requirements, the approved outcomes and the project file list. Let the
agent read source when it needs it. Do not bury a requested change above
the entire previous implementation. If a story has room for a new
requirement, the agent can add it to that story by its visible title.
Keep the prior text and every earlier outcome, including their order.
Let the agent omit outcomes when only the experience changes. Reading
an existing public list again does not add a sign-in requirement.
Add only distinct outcomes for that title. Do not change a route to
make it fit. Reject ambiguous headings, unknown titles, duplicate edits,
empty additions and overflow as a group. Use the full document for a
replacement, a new story or a different structure. If the model returns
the same plan with just spacing changes and no new outcomes, ask for a
correction once. A repeated failure must leave the working app untouched.
The designer still sees and approves the full resulting plan.
When implementing a revision, show the agent what changed last, after
the relevant source. Keep the other requirements and the exact checks
beside it. The designer should not have to repeat a change on approval.
When applying a revised plan, read both the existing requirements and
the source from its exact base revision. A file-only cache cannot stand
in for the previous plan.

Adding a new operation to a running application must not replace an
unrelated one. Compare the approved checks with the stored ones. When a
story adds actions to one known session service, offer the new handlers
alone. The old routes and their checks stay in place. Route names come
from the plan. A parameter is a whole path segment. Detect overlap even
when the parameters have different names or one segment is literal.
Reject repeated parameter names. Never guess which of several Workers
to extend. Keep ordinary editing available for custom code, changed
contracts, more than twelve operations at once and ambiguous matches.

Require every approved handler, no extras and a successful outcome per
action. When a response is missing, tell the agent which operation to
finish. A complete if/else or a try and catch that both return a response
can finish a handler. A branch that continues still needs a later
response. A bare return leaves that path without a response. A return
inside a nested function does not count. Keep incomplete groups unstaged
and recheck the whole group on retry. A planned signed-out refusal requires member access. Check syntax
and database calls before staging. Tell the agent the existing tables,
path parameters, identity and approved outcomes. Scope changes to all
the named records and the signed-in person. Check two different records
owned by the same person, the wrong person, a missing record, and what
another browser sees. Keep unrelated actions, data and tests intact.
For a new member deletion with a forbidden and a missing outcome,
bind the caller and every named record in the same conditional write.
Check the result before reporting success. If two requests arrive at
once, only one can delete the record. Reject a blind delete even after
a successful ownership read. The generated service must still pass
the approved checks with real requests.

When a member deletes their own record, the agent may select a
conditional removal derived from one table. Require a stable identifier
declared as `id INTEGER PRIMARY KEY AUTOINCREMENT`. A plain integer primary
key can reuse the highest deleted identifier, so decline the shortcut
even if the new row belongs to the same author and parent. Keep the
ordinary handler editor available. Require one reference to the member,
an exact resource name, the parent reference for a nested URL and all
four outcomes (204, 401, 403, 404).
Read the migration files that belong to this Worker. Decline this
shortcut for ambiguous names, later schema changes or a custom policy.
Do not use the request body as the caller. Refuse a noncanonical or
missing identifier. Existing rights, sign-in and storage stay in place.
New reply tables must not reuse deleted identifiers. A stale control
must never remove a subsequent reply.

After adding the operation, automatically return for the affected screen
and the service and browser checks. A backend-only change can keep its
existing screen. The agent can ask to see more code. Preserve prior
assertions, review each changed module and submit the files together.
Use short, unique replacements on the current screen. For a service
check with a single async entry point, append the new checks in a
separate block inside the entry point. Run them after the existing
checks. Show the agent the changed screen when writing a browser test.
A focused check extension cannot replace the previous checks, return
early from the enclosing function, or introduce a second entry point.
When the approved action removes a member's own response from a
recognized conversation and its existing screen and journey match
exactly, the agent may connect all three parts in one choice. If a
file changed or the relationship differs, keep the short edit path.
Review each affected file before submitting. Never replace a custom
screen or its checks. Preserve the accepted field limits.
Only the writer sees a keyboard-accessible Delete button. A second
reader sees the removal after refreshing. An outdated tab explains
that the response is already gone and refreshes the list. Check that
simultaneous requests produce only one success, and that the original
entry, votes, status and remaining responses are unchanged.
Keep the current preview while the replacement is being checked.

A designer can add automatic updates to an existing discussion by
changing its read story. If the approved routes and outcomes still
match and the source exactly matches the generated application, offer
the agent a single coordinated change to the screen, service and
journey. Keep the database and every existing action. On a request
for manual refresh, stop background reads and retain explicit refresh.
Never infer a change from an unrelated paragraph or overwrite a
customized screen. Recheck the existing outcomes on the new revision.

For a shorter text limit on an existing shared form, let the agent
select the affected input by its action, label and story. Only offer
limits from the changed paragraph, on actions that already check success
and invalid text. Confirm that the web page, Worker and journey agree on
the current form. Apply the same setting in all three or none. Keep the
other controls, sessions, checks and stored data untouched. Never change
configuration in a custom module by guessing at its format. Use ordinary
source edits for custom behavior, an incompatible layout or changes
outside the range covered by the form's existing validation examples.

A visible remaining count belongs by the field. People can keep typing,
see how far over they are and correct the draft. Neither the button nor
submitting the form by keyboard saves an oversized value. The server
enforces the same boundary on direct writes. Count Unicode code points
before trimming. Check that the limit itself works and one more character
is refused in the actual page and API. Keep the other tests running.
Keep one approved product plan across its modules, including large
imports and amendments. Preserve the ordering of the checks across the
whole plan. A failure in a later module refers to its position there.
Do not silently drop a story or outcome to fit the limits of 128,000
characters and 1,024 checks. A malformed first draft can be requested
again once before stopping. A well-formed service plan with missing
operations is different. Identify the missing actions. After the first
correction, continue only while each new list of gaps is a proper
nonempty subset of the previous one, on the original project version
and inside the existing draft limit. Never renew a retry by changing
wording, duplicating a check or trading one omission for another.
Never put the invalid plan up for approval.
Write the requirements before choosing requests. Keep the designer’s
own actions, roles and labels. Avoid a sample product in the planning
instructions. For a new shared product, compare the story headings
with the stories attached to the proposed checks. Before presenting
the plan, review each unlinked story. Add any missing server outcomes,
including sign-in, ownership and refused actions. Identify stories about
the interface or behavior already checked without adding duplicate
requests. If a story depends on the checks of another story, link it
by the original action’s method and path. Attach the same outcomes to
the new story while keeping the original. Overlapping sources count once
per story. A link must resolve entirely against the original proposal.
Never chain a review link through another new link or infer a path
parameter from a permission. Reject an unknown action, a repeated
link, a target marked as interface-only and any overflow.
New behavior can still require additional explicit checks.
This internal review cannot change the wording, replace
an existing outcome or write files. If it misses a story, give it one
more attempt. Never present an incomplete review for approval.
The designer sees the combined plan and approves it once. A review
does not count as running a check.
When a new shared app already has a successful read and write but
no refusal, ask only which write can fail and how. Offer the numbered
successful writes from the draft. Append only distinct client errors
to their original stories and routes. Reject a missing choice, an
unknown number, extra instructions, duplicate errors or overflow.
Allow one correction before stopping. Continue the separate review of
any unlinked stories. Never replace a proposed or approved plan in
this step.
Every proposed server plan needs an expected successful read. Include
the read the page makes to display saved changes, even when a separate
feed or detail view also reads them. For shared
changes or an API that accepts changes, include both a successful change
and a refused request so the builder can see which invalid action the
server prevents. A read alone cannot cover a shared change.
Carry the requirement to check another session from the plan through
corrections, edits and repairs of the same project. Save it with the
approved checks. Restore it with the source when changing revisions.
For required text, refuse a value that contains only spaces. Test the
boundary at the API. Keep required controls and their semantics in
the page and its checks. For an ordered list, save distinct records.
Assert their relative positions immediately, after reloading and in the
second browser when they should be shared. Finding each record somewhere
on the page does not establish their order.
When only one person can claim something, put that constraint in the
storage operation. Two browsers can both see an item as available.
Try competing writes and check that the losing request leaves the
first person's data intact. Compare saved fields and returned identifiers,
never a guessed time or identifier. Name the resource in the plan and
say what competes for it. A unique person prevents duplicate requests by
that person. It does not reserve one shared resource across people.
When an atomic insert skips a conflict and returns the saved row,
a returned row means the insert succeeded. If the new Worker immediately
rejects that row as a conflict, return the Worker to the builder once
before submission. Require an approved conflict response on a write
and a direct test of that result in the same block. Correct only the
Worker, preserve permissions, schema and checks, and review it again.
Do not infer the meaning of a separate lookup or a dynamic query.
Preserve the designer’s requested labels, controls and behavior in the
plan, the interface and review.
If the model leaves the data flow or required outcomes out, ask it to
complete the plan once before showing it for approval. Keep the original
request and any required writes through inspections and the correction.
If the second proposal is incomplete, stop without offering it for
approval. Never approve a plan
or send a user reply on the person's behalf. Once approved, implement
the plan in batches without asking the model to copy the entire plan
into the last batch. Reuse the approved text and checks exactly.
For a new approved application with a backend, guide the agent to the
first missing part of the draft. Start with the server, connect the
interface to its actual routes and exercise both through the running
app. Show the current part in Chat. Choose it from the staged source,
even when the agent writes the interface first or omits its next step.
For the first write of each missing part, the agent can give the source
directly. Place it at the Worker, page or journey entry point. With the
first Worker, ask for the initial SQL migration or an explicit choice
that none is needed. Save supplied SQL at the first numbered path.
When the first Worker writes to D1 but supplies no migration, ask the
builder for the missing schema before proceeding to the interface. Keep
the submitted Worker. Let it finish any named modules first. Look for
a write prepared on env.DB using a literal SQL statement or a local
constant. Skip this request if the server already creates its tables,
the app has a migration, or the change is to an existing project.
A repeated draft can still lack the last brace of the exported Worker.
When the original fails to parse but appending one brace closes the
default export containing fetch, use that parse to identify missing
tables. Offer the single insertion in the review of a new Worker.
A Worker can also lack a closing brace just before the next case of
a switch. Only suggest that brace when the parser stops on a label
and the single insertion gives a complete parse in which the previous
API case ends in the newly closed block. During a compiler repair,
match the file and coordinates to the failed revision. Keep every
handler. Only the agent can select the edit. Run the same checks.
The running app must still pass its data checks.
For the first interface, ask for imports and type declarations before
the component. Join them in that order in the same module. A complete
module also works on its own. If that source already starts with the
entire declaration block on complete lines, keep just the complete
source. Preserve any distinct declarations. Reject a file name or blank text in
place of code, including in separately supplied declarations.
While writing a new browser check, a model can get stuck repeating
waits for the same value. When the identical wait appears at least six
times in a run of visible checks without an intervening action, discard
that batch and ask for one short journey covering the same outcomes.
Use the existing single retry before progress. Keep the earlier modules
and every planned check. Never use this to rewrite an existing test.
A successful wait already verifies visibility. Check values directly
when order matters.
Before submitting a new app where people share changes, look at the
completed check. If it is self-contained and never opens a second
browser, return the draft to the agent once. Keep the first visitor's
steps and all assertions. Ask it to read back the saved value through
the other visitor's screen. Do not use this hint for imports, checks
that delegate to a helper module or a second recovery without progress.
When drafting the browser journey, identify the form controls that have
simple, distinct IDs in the staged screens. Use them as suggestions.
The browser must still find those controls and exercise the form.
For a new shared list with one successful read route, one write and a
validation refusal, the agent can specify the form, two sets of
input values, the field to read back and the expected display order.
Two stories can require the same list read. Use the same form journey
for that pair only when their read path and success status match. The
journey reads the records independently before and after the refused
change. Keep both expectations in the approved plan. Each needs its own
response. Keep other reads and repeated writes in the full editor.
Use this only with concrete API paths, a JSON list and a required text
field. When the staged screens have exactly one input, omit the extra
fields from the tool. Read an array response directly or the only list
in a JSON object. Never guess between multiple lists. Keep the full
journey editor available for any other behavior.
Make an ordinary, reviewable check file from those choices. Never
replace existing checks. Use only the methods, paths and statuses from
the approved plan. Use distinct submitted values. Serialize every
model-supplied string as data. Exercise the controls twice. Confirm
both responses, the visible result after each save, a reload and a
separate browser. For a single text field on an ordinary list, hold the
first outgoing write in the browser. Check that a second submit is
blocked while it is pending. If the input is still editable, type the
second value before releasing the request. The first save must preserve
it. Release the original request through the real server and keep the
other checks, including invalid data, unchanged. Never fake its response.
Compare the displayed order when requested. The API
may return the same values in a different order. Check the values and
their counts independently of display order. Use a custom journey if
the API itself promises an order. Test missing, empty, blank and non-text input directly
and verify the refusals leave the saved values unchanged. All of this
must pass against the running application before it counts as tested.
For a new shared form with a single required text input, a concrete
list read, a successful write, a validation refusal and a conflict on
that same write, offer a competing claim check. Use it only when the
two different people compete for one available place. Give the exact
accessible name of the button and two distinct values. Check invalid
requests on empty storage. Have two independent browsers fill out the
form before submitting either one. Submit at the same time. Require
exactly one success and one conflict. Find the winner from the real
responses, check the accepted name on screen, reload both pages and
check the one saved result. A later attempt must leave the winner
unchanged. Keep the full check editor for duplicate names, sign-in,
more controls or other behavior.
When this journey asks for a list and the approved read returns an
empty object or one row instead, offer a paired repair to the Worker
during review and at that list assertion. Require a single matching
GET branch for the exact path, a single-row database read and both
successful returns. Keep the saved fields, writes, status codes and
checks intact. The agent can select the repair or edit the Worker.
Do not apply the suggestion to detail reads or unrelated checks.
When a missing visitor needs a correction, the agent can select one
of up to six short values the first visitor enters and then waits to
see as text in the submitted journey. Exclude unconfirmed input, earlier
waits, hidden text and locators without a wait. Keep the values as data.
Append a new page and a wait for that exact text to be visible there.
Keep all original actions and assertions. Refuse an invalid selection,
a change outside the check, or an insertion that would not preserve
the original journey. Continue to allow a custom insertion when the
second visitor needs additional steps. Only the running application can
establish whether the browsers share a saved change. At review, lead
with confirmation for complete work.
When a database result, browser request or missing visitor returns for
correction, offer the edit and any needed inspection. Keep confirmation
for the review after the change. Keep the source and the same plan.
For a new self-contained check that uses a browser request client with
a relative API URL or navigates to a relative API address, keep the
staged source and return it once for
correction. The page is already open. Direct calls go through the
provided request function. A journey must still use the controls to
change data and read it back. Keep each status and assertion.
Keep extra modules in that same batch. Check every file, including the
assigned paths, together before staging any of them. A conflicting path
or a file name in place of source invalidates the batch. Preserve ordinary file writes for split replies,
inspections, existing server modules, review, repairs and imports.
When one part needs several batches, the agent can name the modules
it still needs to write for that part. Omit the supplied runtime and
the next part's work from that list. Stay on the same part until
each named file is staged. Keep outstanding paths across inspections,
interrupted replies and discarded edits. A later batch can add work
but cannot clear a path by omitting it. A submission that supplies the
last missing file still goes through a separate review. Keep the same
limits on draft steps and bytes. Show the builder the current part
without asking them to manage files.

Keep the same commitments when editing an existing application. Naming
a path in an imported workspace is a promise to write that module, even
if the repository already contains an older version. Reading it, leaving
it unchanged or sending a summary does not finish it. Trailing spaces or
line breaks alone are not progress on a draft or a repair. Compare the
actual bytes for review and commit. Ask for the missing
work automatically. If the agent tries to submit again without progress,
keep the branch unchanged and explain what is unfinished.

While writing the first server app, parse the new JavaScript Worker,
React entry screen and browser check before staging their first batches.
Parse the React screen as TypeScript with JSX. Show nearby lines around
the parser's first error so the agent can trace opening and closing
tags, expressions and list renderers. Keep the server and schema. Never
execute the source to do this. On a syntax error discard that batch
and give the agent the module, line, column and nearby source as data.
Keep prior batches, including the approved outcomes, and request the
complete corrected batch once. Never apply this retry to a committed
file, a staged edit or a previous retry without progress. Leave the
compiler and application checks authoritative, including when this
early parser does not recognize the syntax. When the error is inside
a browser selector, show a valid selector with a distinct quote style.
For the first journey entry only, a simple attribute selector sometimes
uses the same quote for the string and its value. If the original module
does not parse, change just the outer quotes. Require the entire result
to parse and every change to be the exact first argument of a browser
selector call. Preserve the selector, steps and assertions. Never change
a valid module, unrelated text, staged checks or a submitted revision.

A Worker passes all the values for a prepared D1 query in one bind
call. A second call on the same result can lose the first value. In the
same first-batch review, identify a direct chain of binds on a query
prepared with env.DB. Point to the location and ask for one call with
the values in placeholder order. Never join values into the SQL.
Leave unrelated functions, separate bindings of a reusable statement,
strings and browser code alone. Use the same single retry as a parser
failure. Do not rewrite application logic on behalf of the agent.

Check the routing of a new Worker in that same pass. Look for two
identical literal API paths or HTTP methods in a single switch. The
first matching label can prevent a later handler from running. Point
to both labels and ask the agent to handle all the methods for a path
together. Leave distinct switches, other modules, comments, dynamic
labels and non-route cases alone. Use a separate check for each path
and method, and respond on every branch. Use the text value's trim()
method after a type check. Use the database binding supplied to fetch.
The first-batch correction still has one try in total.

If a staged Worker still switches on a repeated path, offer one
group of exact replacements during review. Each path case must
guard its handler with a literal method of the request and then
break. Require a final fallback for unmatched requests. Combine
method and path in the switch and its labels only when every pair
is unique. Never change the handlers, permissions, storage or
journey. If the agent selects the correction, show the changed
Worker for review and check the full revision. Ambiguous cases
need a custom correction.

Before submitting a new server app, check its static imports. A file
that points to a missing source module or an unavailable package still
needs work. Include the Worker and its checks as well as the browser.
Server and test imports may use Node 26's built-in modules with or
without the node prefix. Check bare module names against the same Node
release that builds the application. Give the agent the importing file
and the missing name. It
can write the dependency, change the import or use the installed runtime.
When a relative import omits the extension, check the possible source and
directory index files first. Show the agent the import declaration so it can
match the exports or remove an unnecessary import.
During final review of a new app, an extensionless relative import in
a TypeScript screen with exactly one matching source can be made
explicit. During repair, offer that edit only where the compiler
reported the missing extension. Use the exact path and case of the
existing file or directory index. Keep default, named and type imports
intact. Never guess among matches or modify a test, shared dependency,
package name, string literal or dynamic import. The agent reviews the
edit and the same checks run again.
Keep named work outstanding even if an import changes. Check the revised
source again before review. Unrecognized syntax still goes through the
compiler and the Worker bundler. Do not execute the draft to inspect it.
Review the exact content of every staged file. When the draft exceeds
one prompt, bring the modules still
due for review to the front of the next prompt. A submission confirms
only unchanged files shown to that review or confirmed earlier. Writing
a new version cancels that module's confirmation. Ask for just a short
summary to confirm a review and a separate write to correct a file.
Accept a summary alone only during a staged application review.
For an existing application, review the exact staged changes across
packages. An attempted submission may supply the last files or confirm
those in view. Return unseen and changed files for review automatically,
preserving the approved requirements, listing and API outcomes. In
each follow-up review, include the outstanding modules first. Do not
repeat already reviewed files or unrelated source unless the agent
asks for context. Offer a write or a read while promised files in an
approved change are missing. An import without a saved plan can submit
the last files with the requirements. A focused repair keeps the context
needed to review and finish its checks.
An optional selection can arrive as JSON null. Treat that as no
selection during this review only. Never treat an empty or invalid
selection as confirmation. If a submission includes edits, check and
review them as usual.
Reading files alone cannot confirm a review. Continue automatically under the same approval
and draft budget. If the review cannot finish, publish nothing.
For a new app, tell the agent which runtime dependencies the project
provides. Use the Worker bindings directly. When connecting the user
interface, keep staged server modules and migrations in place. Check
the server's real response shape and read the saved value after writing.
For a list, match the records returned by the server to the array the
interface renders. D1 returns the array in `results` for a list query.
A call to `first()` returns the row itself or null. When a new Worker
uses the result of a literal write as a row without asking the database
to return one, point the agent to the statement. For a unique statement,
request a correction once before submission. Ask for the column names
the caller may read. Accept one to 32 distinct simple names. Quote each
as an identifier. Never accept a wildcard, an expression, a duplicate
or a second change in the same correction. Add the projection before
the semicolon and return the module to review. Preserve the write, its
parameters, other queries and checks. Keep query metadata out of the records. During review and a failed request, point
out a single row being unpacked as a list. Let the agent check the
selected columns and correct the binding. In the initial review, a
numbered correction stages only the selected changes and returns the
changed files for review. A correction cannot itself approve the draft.
A failed render should lead the repair back through
the response, the component and the check, preserving real records.
Give the agent instructions specific to the reported problem. For
a list repair, read the page and its endpoint first. Prefer a small
edit to the mismatched field. When the submitted Worker assigns an
entire D1 result to a list or reads an insert ID from the wrong field,
point out the matching expression for the agent to review. Never change
source on a guess. Keep the existing assertions and make
tests and project files available for inspection by path.

For a targeted repair on a submitted revision, let the agent submit a
summary and exact replacements together. Apply them only to the files
shown for the repair, in order. If any excerpt is absent, repeated or
unchanged, discard all replacements and ask for a corrected batch.
Offer a small set of exact changes for the model to review when
a reported failure and the visible source point to them. Include both
sides of a list ordering mismatch when identifiable. Never suggest a
duplicate sort key. Skip ambiguous controls and leave the check's
expectations intact.
A loading-state suggestion must concern controls hidden during the
read. Let people type while it loads and guard submitting a change
before the initial read finishes. Preserve every earlier reason the
button was disabled. For a standalone action, require one named handler
and no form. Never reveal a list that depends on a missing initial row. Group dependent replacements under
one number so the model cannot choose just part of a control change.
Offer a numbered choice in the build tool. Keep the write tool for
custom edits and keep accepting exact repairs from earlier clients.
Never apply a suggestion without a selection. Number the visible
suggestions from one for this reply alone. Reject a repeated or
unknown number, or competing replacements for the same source, and
discard the entire batch containing it. Recheck uniqueness
as each edit applies. Keep test expectations and data access unchanged.
Continue to accept whole corrected files and staged edits. No repair
may submit an unchanged revision.

If a required API result is missing, identify its method, route and
status from the submitted plan for this attempt. Keep the result's
position for Plan only when the current revision failed its checks and
the position is in that submission. A setup problem cannot implicate
a requirement. After a completed journey, include all remaining unmet
outcomes in the same repair so the agent can fix them together. Match
each to the approved plan by its position, never by an untrusted route
or description. Keep each position only once, in increasing order.
Clear the positions when checking again or submitting
a new revision. Begin with the server and its journey. When a request
or a database check fails in a large project, read its server modules
and latest migration before unrelated views fill the source window.
Include the person's requests and the current failure.
Keep earlier repair guesses out of the instructions. Check whether the
journey made the request with the right inputs before changing the
endpoint. Exercise rejected inputs as well as successes, including values just
outside any specified limits. Check the saved result in a fresh browser
when the plan calls for sharing across browsers. If that read is
missing, start with the browser journey alone. Preserve its assertions
and open the other browser after saving. Inspect the interface when a
second browser opens but fails to read the result. Use distinct values
for independent writes and check the specific value each action saved.
When the browser could not forward a request, inspect the submitted
journey first. Keep its network assertions and timing constraints. Let
a delayed request finish before removing its handler. Never suggest
repeating a write on the customer’s behalf or ignoring the failure.
If the only one-use route simply waits on a promise and forwards the
request unchanged, offer one exact edit to keep it registered. Accept
only that change in this repair. Leave other handlers to inspection.
For a failing check script, look at the reported line and column in
the submitted journey first. This file runs as a standalone module. It
has no test framework globals. If an undefined test runner is the
cause, offer the agent one change to run the named asynchronous cases
in order, awaiting each one. Preserve every title, callback and
assertion. Only offer it for direct calls in the exported check with
no local binding for the runner. Do not infer a location from an
unrelated failure. Recheck the whole app after a repair.
For a stalled browser step, compare the reported line and preceding
actions with the actual controls. Check a disabled action for a missing
required value or an unfinished load. If a single form has one required
choice with known options, the agent can select an insertion before the
failed click. Keep the click and all existing assertions. Never force
the action, relax validation or lengthen a wait to hide the problem.
For an import that prevents the browser from starting, read the
reported lines in the submitted module. Correct the imports against
available exports. A Worker gets its bindings from the handler. Keep
the implementation, tests and runtime dependencies intact.
Read the first screen on an empty database. When a visitor can create
the first record, that action has to be reachable without any records
already present. Connect the form to its handler and make failures
recoverable. Keep unfinished form values in local state, separate
from the records read from the server. Typing never creates a saved
row. On success, refresh from the server for real IDs and ordering.
On failure, preserve the draft for retry. During review, look for action handlers that nothing
calls. When a failed browser check finds no controls and the page has
one unused handler, one main element and no form, the agent can supply
the missing form alone. Require the complete form, including a reference
to the handler. Insert it at the start of the visible main element,
leaving all existing content and checks in place. Do not invite this
shortcut for ambiguous pages or after staging a change.
A child action must use the selected parent. A route
parameter in the plan stands for the actual ID returned by the app.
Decode that segment in the handler. Use the saved ID in the interface
and the check. Keep each child with its parent after a fresh read.
Use the same story titles in the plan and the outcomes. Carry the
requested ordering and permissions consistently through review.
For a new journey, derive the input fields, actions and persisted data
from the staged app. Give inputs accessible names. Wait for the saved
value before checking lists and compare the actual value separately
from dates or controls. Never copy values or fields from an example.
When a browser step matches multiple elements, start with the journey,
clarify the data and narrow the lookup to its intended target. If an
earlier setup request created a second match, distinguish the setup
value and retain the original browser interactions. Never select an arbitrary match to make a check pass. When an assertion
fails, show the agent its exact location and the immediately preceding
steps from the submitted journey. Separate the failed expression from
the earlier steps so an unrelated successful assertion cannot misdirect
the repair. For a direct API read, trace the returned fields through the
handler and saved data. Changing a browser type cannot repair a direct
request. If a submitted assertion interrupts the journey after some
expected results were seen, give the agent the remaining positions as
a checklist. Review the first proposed correction against these remaining
outcomes before resubmitting. Preserve prior assertions. Verify shared
data in a second browser. Only checks can confirm which results failed.
Keep this review inside the same repair attempt. A self-contained
journey with one clear end and no second visitor can add steps there.
Keep every preceding line, including the first visitor's actions.
Take one response expression per remaining position in order, or an
empty slot for an existing step. Compare each new response with the
status from the approved plan. Open an independent page and let the
agent check the original saved value there. Decline partial lists and
steps with no visible wait on the second page. Opening, navigating or
reading a page title alone does not verify a saved result. The original
steps stay in order across the first repair and later additions. The
failed assertion may read a corrected field while retaining its expected
value. Return a valid extension for a summary
and submission only. Keep the staged source intact until checks run
again. Never present the previous failure as a fresh result.
For a journey that delegates or already opens another page, let the
agent inspect and correct the actual source.
For a rendered control, start with its element and component
types. For small corrections prefer a few unique tokens over a copy of
a long indented block. If the assertion points to a planned
response, prioritize that endpoint and its required status. Check the
actual input against the requirement before editing a handler. For a
length limit, test strings of the boundary length and one over it.
Keep the expected status when correcting a mistaken input. When comparing list values, wait for the intended rows and read the
field the assertion actually names. Keep useful metadata on screen.
When only the order of the records differs, show the page and the server query
together. Check how the page updates and how the query breaks ties.
Compare both with the approved behavior
before editing. Keep the ordering check read-only during automatic
repair. Preserve every acceptance condition.

When the browser reports a console error, inspect the page and the
service it calls. Treat expected refusals as user-visible outcomes.
For example, show the current reservation after a conflict, keep input
available where retrying can help and let the visitor see why the
request was refused. Fix the underlying error. Never disable console
reporting, remove an assertion, or hide a failed operation.
When one place can be claimed, offer a focused screen repair after
such an error. Require the planned conflict, the matching write and
list read, a visible error message and an unconditional success refresh.
Handle the expected status before the exceptional path and read the
saved result again. Show the conflict after the refresh so a loader
that clears prior errors cannot erase the message. Keep the visitor’s
input, let them retry after a
validation error and guard a second submit while the first is pending.
Keep the catch path for unexpected failures. Offer the changes together
only when the matching handler and state are unambiguous. Leave the
server and every check alone and run the application again.

Keep the main controls on screen while a new read is pending. When
the explorer repeatedly loses all actions on reload, start with the
page. Preserve the request and its outcome. Make loading feedback
local to the data and protect unsaved input from late responses.
For a public shared list, a loading or error message can hide the whole
form. If the form already guards submission during the read and each
rendered list starts empty, offer to keep that form mounted beside the
messages. Only split a parsed loading branch, with an optional error
branch, around one form. The result must parse. Preserve the handlers,
messages, disabled state, read and all checks. Never move an action
out of an account or permission check.
When a single public form clears the submitted text unconditionally,
the agent can review a focused repair to keep edits made during the
save. Match one controlled field, its setter, a submit handler and
one approved write. Preserve validation and error handling. Guard both
the handler and the submit button until the request finishes. Compare
the current text with the value submitted before clearing it and release
the guard on failure too. Recheck the parsed result. Leave other forms
to the agent and never change a test to allow repeated saves.

When all three are present, review them together against the plan and
submit the whole draft for checks. A response that adds the final part
stages that part for a separate review turn even if it asks to submit.
Check that imports exist, routes and data agree, and the browser check
uses the actual controls. The reviewer can correct files in the final
submission. Keep working on an incomplete submission.
Reject a build that omits the declared server even if the client compiles.
When a web app lives under apps or packages, look there for its
screen and browser journey as well as at the root. Keep a file's
actual path in repair suggestions and in the resulting edit. Where
multiple files could be the target and there is no explicit location,
leave the choice to inspection. Never patch one app's check using an
unrelated app's controls.

Include server TypeScript modules and check JavaScript syntax even
when no browser module imports them. A type or syntax error must
identify the module to repair before bundling the Worker.
For uploaded files declare object storage by binding name only in
`server/resources.json`. Restrict access in the backend. Exercise the
real upload and read paths against isolated resources during checks.
For a long new brief, or when the first plan runs out of room,
write an outline and finish one section per reply. Each section names a
different part of the same application. Keep the original request, the
outline and earlier story titles and service paths available. Finish
the sections in order without asking the designer to coordinate them.
Show the name of the section in progress. Keep an unfinished plan
private. Store large drafts in the same verified parts as source.

A reply can fill only the next section. Reuse no story title, even
with different casing or link formatting. A truncated or invalid
response may correct that section once, preserving the earlier ones.
Refuse a repeated failure, a stale draft, excess size or a skipped
section. Each part must fit one manageable request. The combined
plan must fit the same limits and pass the same checks for sharing,
story coverage and refused changes as a one-reply plan. Never write
files or ask for approval between sections.

Treat sign-off, a contributor’s submission and a score calculated from
completed work as separate product actions. Do not offer the standard
public board as the whole language for a brief that also asks for staged
approval, a ranked calculation or bounded numeric fields. Offer
membership with custom operations when the brief explicitly gives the
visitors read access and requires people to join to make changes. A
request that also gives guests write access needs the ordinary planner.

When the product asks someone to take a record, submit work on it and
have the original author approve it, keep each permission visible on
the relevant story. Only a second member can take an open record.
Only the winner can submit work. Only the author can approve it.
Give every change a different action. A conflicting or repeated change
must not advance the record. Include checks for a signed-out person,
the wrong member, a missing item and a conflict. When a step takes a
note, check invalid input too. A clearly required submission note in
the story needs a blank-note check even if the agent omitted the
invalid-input marker. Do not infer a required note from an optional
one. Show the behavior to the designer without planner option names.
Summarize completed contributions on
their own public read. A vote or public comment cannot serve as an
approval or as work that only the assigned person can submit. Send a
missing role, a missing independent calculation or a shared action back
to the planner before asking for approval. Keep different applications
free to describe their own steps, permissions and additional errors.

In a new shared app with read-only visitors where a person explicitly
joins by unique display name and can sign out, use the existing member
service alongside custom operations. Keep the ordinary path for returning
login, custom account rules, named identity providers and credentials.
The first story explains how long access lasts and what sign-out means.
Link it to joining with a new name, refusing blank and taken names,
resuming the session and revoking it, including signed-out refusals.
Reading an account never tests signing out. Never store a session in
the page or let a name reopen an old account.

For each custom operation name the people allowed to perform it. When
a brief explicitly lists a public read and the agent makes it private,
send it back before approval. Never widen access automatically. A private
read has to stay private. Keep conflicting public and private operations
out of the same contract. Expand
the signed-out check before approval for every member-only operation.
For an owner's record, check a different signed-in person and a missing
record too. Invalid input cannot stand in for either refusal. Keep the
agent's other checks and preserve the links to every story. A public
read stays public. Do not treat a session operation as an app change.
Review who can read each collection, its replies and totals before
showing a member plan. A successful public read cannot promise that
the same information is hidden from visitors. Read the designer’s
restrictions too. A reply sent by a signed-in member is still public
when returned on a public list. A restriction on who can post does
not restrict reading. When replies are private, require a separate
protected read or a protected list. Do not silently change permissions.

Return all conflicting reads and missing assignment rules to Chat
together. Identify each affected operation once. Only continue a
correction while the original set of problems strictly shrinks. Do
not trade a missing permission for a missing review or accept a
contradictory plan. Keep the previous project on a stalled correction.

Bind the standard handler group only for the unchanged member story and
the complete matching check list. Reuse the same session store and member
table for the agent's own handlers. In a new table the agent can select
the same guarded removal for one owner and a stable primary key. Only
offer it for the exact success, signed-out, other-owner and missing
outcomes. If the agent requests a single owner deletion in the plan,
explain its scope on the story. When that wording and all four results
are approved for a new member app, supply the guarded handler. Never
offer or accept a simple removal for a custom action with extra work.
An edited story can still use its own implementation. Keep custom
logic available. Count separately described refusals separately even
when two of them use the same response status.
Check every selected removal, including those in separate
route modules, against the same migration rules used for existing tables.
Require an automatically assigned, non-reusable id and the owner reference
to members. Return a mismatched migration for one correction, keeping
the other staged files. Recheck the final draft before publishing.
After the author creates a replacement, a stale delete must return 404
and leave the replacement intact.
When whole-number input is required, reject a proposed handler that
parses a prefix of a decimal as a valid integer. Keep parameter parsing
separate from field validation. Require a returned row when
reading the result of an insert with one. Match a single literal array
of bound arguments in the same order as individual arguments. A run
returns one object with an ID and a change count, never an array. Refuse
destructuring it as a list or indexing it as one. An automatic owner
removal also constrains creation. Bind the owner column of its matching
insert to the signed-in member, never to a supplied field. Check the
actual position in the values list. Keep
the agent responsible for its
own data, interface and checks. Never overwrite an existing sign-in flow.

A new brief that asks members to manage their own uploaded files can
describe standard service actions alongside custom requests. Only offer
the file vocabulary for a personal file request. A public post, task
or shared attachment must not become a private upload by default. In
that vocabulary a member can join with a unique display name, recover
their session and leave. A public member directory is a separate choice.
Write the requirements in terms of what a person can see and do.
Keep service identifiers in the structured actions. Explain that a
display-name session lasts at most seven days in that browser. Ending
it leaves the name registered and cannot restore access by name alone.
The member's private file may be saved, replaced, read and optionally
deleted. Every action expands to the actual methods, paths and outcomes
on its story before approval. Include successful, invalid, oversized,
missing, duplicate and signed-out cases where they apply. Do not silently
drop a custom check, including when the agent also selected a standard
operation. If two stories depend on one action, retain both links.
When the agent declares a device-only product and also requests
backend services, ask the agent to resolve the conflict before
review. Identify the storage choice and any missing file pair. Never
silently turn an offline product into a hosted one.
Keep the original request format available for other products.

For a new request about shared text entries with member replies or
per-person marks, let the agent describe those actions directly. A
member can join with a unique display name, resume in the same browser
and optionally sign out. The public list shows the newest entries
first. Each entry has its own text and author. Replies belong to their
entry and appear in posting order with the names of the people who
wrote them. A mark, such as a vote, belongs to the pair of entry and
member. A repeated request must not add a second mark. When removal
is planned, it clears only the caller's mark and is safe to retry.
Show each total publicly. Indicate the current person's own choice
without listing who else marked the entry.

When the same brief asks for a public discussion and a separate
personal file, offer both groups of actions. Keep membership together.
Do not propose a directory in place of posts, store a reply as a
private file, or count uploading as a vote. Require a public read and
a distinct post, a private save and read, and deletion when requested.
A visitor can read the discussion without gaining access to any file.
Keep custom requests available. For an original service reserve distinct
successful operations for the public list, post, private read and write
before allocating the remaining interactions. Require signed-out
refusals for private operations. Do not count a repeated link twice.
Ask the agent to fill gaps before a person approves the plan.

For a new standard membership story keep joining, resuming and
signing out together. Include all three before asking for approval.
Derive the text of new standard entry stories from the chosen actions
and the agent’s short names for the item and choice. Describe the
session limit, what stays public after sign-out, what a retry does,
and how a missing item is handled. Use the same actions to generate
the checks. Never guess a server effect from a story title. Keep the
agent’s own prose for custom outcomes and interface details. Never
rewrite a prior plan or edits made by the designer this way. When
custom actions require a different account model, keep their own
checks and wording.

For a public discussion that should update on its own, put that
promise on the story that reads the list. Describe the visible result
and how an unfinished reply is protected. Keep a request for manual
refresh manual. An explicit request for a streaming protocol needs
its own service and checks. The ordinary list cannot stand in for it.
Decide from the approved read story when building. Do not infer it
from a title, a different story or the original message after an edit.

While that list is visible, check for new rows and changes every few
seconds through the approved read, with the current session. Use one
read at a time. Pause when hidden, during writes and when the account
cannot be confirmed. Resume on return. An older read cannot replace
a newer write. Never move a draft between people. Preserve the current
person’s unsent text, focus and own choices while another person
contributes. On a network failure keep the last view, explain that
updates are paused and retry with a delay. Retain manual refresh.
Check that a second browser already on the page sees the entry,
replies and count changes before any reload, with its draft intact.
To test a claim race on a live page, delay one actual claim until the
other one wins. Confirm the losing request returns a conflict and names
the winner. Never use a cancellable refresh as the delayed request.

On the screen, show the session limit and the consequence of signing
out where the visitor chooses a name. Provide an unambiguous sign-out
action. Check the signed-in and visitor views at phone width. The
buttons, names, replies and long text must fit without horizontal
scrolling. Let a person type while their reply is being saved. Do
not let a different member see the previous member’s unsent text.

Keep the public read and member creation together. Require joining
and session recovery for writes. Never remove a mark without the
ability to add one. Do not turn private conversation, external login
or a unique assignment into a public collection. Only offer a direct
implementation when the proposed actions cover the exact approved
requests and outcomes. Keep custom requests and the option to write
an original implementation. A standard operation and a custom one
can appear in the same plan. Ask for visible wording only when every
binding is unambiguous. Use the same approved addresses in the browser,
the Worker and the checks. Omit unused controls and storage tables.

Reject blank text, signed-out changes and missing parent entries. Derive
the author and the member making a choice from the session. Store no
change for a missing parent. Verify separate entries, an attempted
identity override and the state seen after a reload by an unrelated
visitor. When marks are planned, race repeated requests from one member,
test a second member and confirm that removing one leaves the other.
Keep the reply draft on a failed submission or while a newer draft is
being typed. Clear a submitted reply after the write succeeds even
if the next read fails. Someone viewing a missing entry should know
what happened.

Some public entries are work people take on. A person can reply or
vote without taking the work. A member other than the author can take
an open entry once. Show the person responsible and the state on that
same entry. If completion is requested, say who can finish a taken
entry, either its author or the person who took it. Keep that permission
in the plan, the approved request and the conditional database update.
Never accept two conflicting policies or completion without assignment.
Use custom actions for other policies.

For a combined implementation, match the entire approved discussion,
session and file contract, including failures. Keep the file private,
including its name, even when public replies and marks change. Show a
single session explanation. Exercise public writes while a file is
saved and check that the same bytes survive. Changing or deleting a
personal file must leave the conversation unchanged. When more than
one group of handlers is needed, the visible-label shortcut must still
account for every group at once. Keep the ordinary route editor and its
grouping available for custom implementations.

Taking work links a member to a post even when the board has no
votes or replies. A custom check for a standard route has the same
permissions as the named action. Decline an excluded action or a
different person finishing the work, even if only the route gives
it away. A fresh board needs a plan with stories. When a builder
revises a shared plan, ask for the updated checks before approval.
Do not silently carry the previous plan’s permissions into the edit.

For a new board that explicitly asks for taking and finishing work,
review the proposed actions before offering the plan. A second story
that also reads the list or creates a post does not check a state
change. Require a distinct operation for each requested change. Give
the agent the missing actions and allow it to correct the proposal.
Treat an explicit request to reply, vote or undo a vote as a separate
write each time. A retry is the same action. A vote never proves its
removal. A second status on the same operation is not an extra write.
When a plan uses custom operations, reserve a separate successful change
for each uncovered action before counting assignment or completion.
Only offer a standard action when requested and unambiguous. Do not
invent a permission from a story title or turn an edited plan back
into a new proposal. A custom action keeps its own wording and tests.

A long description can still describe one small board. When the
requested services fit, offer the same concise story plan on the first
turn. After an outline or a cutoff, finish in order. A refusal attached
only to a shorter route such as posting to all replies needs review
when the named operation creates a reply under one specific request.
Return the conflicting path for correction before approval. Do not
rewrite a path chosen by the designer. Never collapse a separate
operation with its own success into another action.

On a board split into sections, keep the same words for the entry
and the choice throughout. Offer the same member actions in each
section as in a short plan. Write the behavior against the complete
set of choices so the public list accounts for later replies and marks.
A partial list of choices can advance to the next section. Before
approval all requested actions must still be present. For custom paths
use the action in the route and the method to match its purpose.
Signing in, signing out, publishing a post or deleting a profile
cannot stand in for undoing a vote. Multiple successful status codes
on the same route have only one purpose. Keep unrelated custom
operations in the plan and ask the agent to clarify ambiguous routes.

Check that the author cannot take their own work, that concurrent
volunteers produce one winner, and that a visitor, the wrong member
or a stale request cannot finish it. Verify the state, owner and
assignee after reload. Replies, votes and personal selections must
survive both transitions. An entry without a workflow needs no badge.
After a conflict, fetch the current list. If the same person can still
see the entry, explain the change beside it. When somebody else took it,
show their name there and remove the stale control. Clear that notice
on refresh or another action. A missing item or changed account needs
a message the person can see even without the original row.
Use the product name alone for the title.
On narrow screens keep the single-field composer and submit button
on one line when they fit. Group a member’s vote and its count, and
keep the total visible to a visitor. Differentiate the reply field
from the button. Wrap longer labels instead of clipping the controls.
Keep the visible actions on one entry distinct. A vote or its undo
must not say that the entry was taken or finished. Have the agent
correct ambiguous labels before writing the screen. A negative request
can exclude several actions at once. Compile the generated screens in
the same story tests as their services, including the initial state,
actions with and without replies or votes, and any file controls.

A generated member screen must not submit under a different account
if another tab changes the session. Read an opaque view tag with the
signed-in account. Send the expected tag with edits, sign-out and
private file reads and changes. A tab showing the join form expects
an anonymous session. Check the cookie independently. The tag gives
no access, identifies no person and cannot be used to log in. It
must not contain the cookie or its stored digest. A changed tag
stops the operation before it can read a file, change data or end
the wrong session. Existing clients that do not send a tag still
follow the account and permissions on the request.

On an account change cancel the previous view, drop unfinished text
and file choices and revoke any private download. Notify other tabs
on this origin without sending any account or file data. Recover
the current account on a stale submission and explain that the
action did not go through. Never retry a write under a new name.
Recheck the session when a page returns to the foreground. Clear
private state on expiry and as soon as sign-out starts, including
when its response is lost. A refresh can check the result. Use the
same session for a member’s vote status and their displayed name.
Refresh a restored page before reusing its controls. Test a stale
write, a stale sign-out and a stale private file action against the
running service. A valid action from the new member still works.

When one approved action unambiguously admits members, one recovers
the session and one lists the directory, and the only other non-file
action is an optional sign-out, reuse those exact routes. Ask the
agent just for visible labels. A directory is a read, never a second
registration form. Do not infer a binding for an ambiguous or unclaimed
action. Keep the full form for combinations with custom collections.

Bind a personal file to a member workflow only when the approved
methods, statuses and access agree. Only include the public directory
when approved. For the standard workflow, require the complete approved
registration, session, save and retrieval actions. Match any sign-out,
deletion and public directory to their standard actions too. Never infer
a member directory from a lone public read or a file from a size error.
Keep custom routes available for other paths and unmatched reads.
Return display names in alphabetical order and nothing
about files. The public part can also involve ordinary collections and
their state changes. Generate the private storage, form and checks
together. A member can select, save, retrieve and replace their file.
Show the empty state and distinguish a failed read from a missing file.
Let the file picker and save action use separate rows on phones. Explain
the access limit before joining. Explain that signing out leaves any
saved copy in storage. Hide private controls when the session expires or
its latest refresh cannot be confirmed. Keep the selected file across
same-member list refreshes without fetching the original again.
Keep the current saved copy after a failed write. Only offer deletion if
planned. Stop displaying the previous member's file after signing out.
Exercise the same route as two members, compare the original bytes,
try invalid replacements and confirm the result with the actual file
control after reload. Test the directory from another browser if present.
Never change a public collection into a file, add an unrequested deletion
or omit a workflow transition to fit a standard action.

When a new session service needs personal files, the agent can bind an
approved upload and read on the same path to private storage. Support
a named slot or a path with a single identifier. Keep every planned
outcome. The selection must agree on all methods of that path, including
a planned deletion. Never combine an ordinary public read with a private
upload or replace an existing module. The same service can have other
handlers and routes. Keep ordinary services free of file storage when no
file path was selected. Use a custom Worker for shared files, uploads
requiring processing, external providers or a different permission model.

Authenticate before reading the body. Key objects by the verified,
non-reusable member ID, route and decoded slot. Keep all three out of
object names. Ignore attempted identity overrides and never treat a
filename as authorization. Store only nonempty binary uploads of at
most eight MiB. Count bytes as they arrive. Accept exactly eight MiB,
and return a size refusal at the first chunk over the limit. Do not
end the request on the declared length alone. Reject a bad body before
writing or replacing anything.
Stream downloads as private attachments, independent of the supplied
content type. A signed-out visitor gets a refusal. A member without
a file sees it as missing even when another member has one in the
same slot. Test exact byte recovery, independent replacement, sign-out
and deletion using real storage. The designer manages none of the
bucket or session configuration.

Exercise the main action through the compiled interface, reload and
confirm the result. When the product has live updates, keep a second
reader connected and check what that reader sees after the change.
Use the preview's own origin for browser calls and server checks.
On the first read for a repair, look for the failing module in the
submitted revision, even if the saved files left it out. For backend
failures, start with the server and the journey that tests it. Keep the
ordinary file and size limits. An explicit inspection still chooses its
own files. A hint never follows a new submission or a changed branch.
For a test failure resolve its location only in the exact submitted
revision. Show the agent the relevant test and ask for the implementation
it exercises. When the file exceeds the file or prompt limit, offer a read-only
excerpt around the matched line. Bound this read to a tracked test of
at most two MiB and the existing prompt budget. A partial read never
counts as permission to replace a file. An automatic repair of a failed
Tests stage must keep the tests and their expectations unchanged even
when no location is available. If a test exercises only generated code,
allow a new application import and direct assertions at the end of that
test. Preserve every existing line and the execution of every earlier
check. Rerun every check on the new revision.

During automatic repair, give the agent tools to examine the project
and correct its code even when a check has no detailed location. Do not
offer to ask the user to diagnose a technical failure. Preserve questions
during planning and requests for genuinely missing product decisions.
For a compiler failure with a matching file in the checked source,
show that file first with its diagnostic. Keep the other paths available
for inspection. Do not narrow an explicit read or a staged review.

For a missing property, identify the access at the reported column in
the checked file. A selector hint only applies to a value read on an
actual selector. Do not infer a control from a filename.

A record read in a map may refer to a field that exists in the data
but was left out of its local type. Offer the missing primitive field
as a reviewable type-only correction when the map parameter, typed
list and single local record declaration are unambiguous. Require a
nonempty literal list and the same required primitive on every record.
Do not guess for runtime data, optional fields, mixed values, spreads,
index signatures or a shadowed binding. Trace a separate data constant
only to its typed list. Do not rely on a literal if that data is used
elsewhere or the list is changed, indexed or handed to another function.
Keep the record type private to that list. Skip the suggestion if
another value, function signature or export refers to the same type.
Do not change a value, markup, test or public contract.
Require the corrected source to parse and
rerun the normal checks on the reviewed child revision.

When a TypeScript screen reads the value of an element through a
literal selector, a generic Element does not declare that property.
A compiler location on that exact value can identify a selector for
an input, textarea or select. Offer the matching DOM type argument
without changing the selector, value read or validation. In the same
file a controlled text field may be missing its state. If the compiler
points to the undeclared setter in its change handler, confirm the
matching value, React hook and component scope before offering the
declaration. Do not trim the draft while typing if submission already
trims it. When a related error points to a disabled attribute receiving
a string or null, preserve its truth value with an explicit Boolean.
Use one reviewable group of edits and recheck the entire application.
Leave ambiguous selectors, unrelated components, tests
and unmatched locations alone.

For an inline form submission, the event's target can refer to a DOM
property such as the form title. When the compiler points to a property
of that exact read, use the value submitted by the named text field.
Require one matching control inside the same form, the same event in
preventDefault and in the read, and an immediate call to the submit
handler. Preserve the handler, input and validation. Never infer a
string for files, multiple values, disabled controls, dynamic names or
a different form. Offer the edit only for a unique line in the submitted
TypeScript screen. Keep the normal review and recheck.

For an unknown name, show the missing identifier from the verified
source and ask for its import or declaration in the same repair. Group
the related locations in this file. Include a bounded excerpt for each
reported location. Resolve names against the submitted source and
correct them together. Point out implicit parameter types and numeric
component properties without recommending a weaker type. Never infer a missing
declaration from a different version or a location outside the file.
Keep the compiler location on follow-up reads while the verified module
is in context. Point out the relevant line from the builder's own files.
A screen that reads again after a write can use one asynchronous loader
for the first read and the subsequent refresh. Declare it at component
scope. Keep the input, submitted values and previous results visible
during errors or a refresh. Give the visitor a way to try again.
For an undeclared name in a component, look for that exact call outside
a mount effect that defines and calls the loader. Offer to move the
declaration just before the effect only when the effect has no arguments
or dependencies, has no other work or cleanup and the original and
changed blocks parse. Preserve both calls and the body verbatim. Never
suggest a change in a test or from a different file. If TypeScript
between the effect and an isolated call prevents parsing the entire
block, parse the complete mount effect and the exact statement at
the reported location separately. Require both to be in the same
component. Include related loader and form errors together when the
edits do not conflict. Let the agent select the changes and check
the whole revision again.
For a syntax error with a verified closing character, offer the agent
one group of exact replacements in the matching, fully read source.
Use only the reported columns. Replace only another closing character,
or insert without deleting text. Every excerpt must match exactly once
and the whole group must apply together. If the location is on an empty
line or the line repeats, include adjacent unchanged lines until the
excerpt is nonblank and unique. Keep excerpts disjoint and within
2,048 characters. For a first draft that ends too early, show the last
part of the file even when its final line is empty.
Never infer missing identifiers
or change what a test asserts. Let the model review the proposed change
and rerun the entire check after a repair.
For a missing property, compare the field with the declared type. In a
new project the screen can use fetch with no props, or read the request
phase from the supplied state.
If a repair would submit the same source, discard that batch. Point the
agent back to the failed check and ask for a concrete edit under the
same single recovery limit as a repeated write. A new summary or a
source read cannot spend another repair or reset this limit. Keep the
failed revision until the agent produces a change. If the repair stops
without a push, keep its failed report available in Build. Never attach
that report to a different branch revision.
For schema changes add numbered SQL files in `server/migrations/` or
the existing migrations directory at the root of the repository or app.
Show the latest migration in the file list. Only append new migrations.
Refuse a change to a migration already in Git before writing the branch.
For a database error, show the relevant server modules and latest
migration first. Compare the operation with the saved schema. Fix
the query, or add a migration when the approved data rules need one.
Offer a complete migration as a direct repair. For staged repairs,
ask the agent to confirm the saved changes with a short summary.
A confirmation cannot omit pending work or submit an unchanged repair. A uniqueness failure
needs a matching key when the plan calls for one winner. Preserve the
winner and reject competing writes. A database repair cannot change
the browser journey or the tests. Resolve technical errors in the
builder. Ask the person only about missing product decisions.
Do not drop records or relax a constraint to make a failing write pass.
Use a scheduled handler for recurring
work. Declare additional provider bindings only by name and explain any
connections that the project still needs.
For a new shared app with permissions, the agent can write a JSON API
by supplying the SQLite schema and one handler for each distinct method
and path in the approved plan. Keep each success and refusal in the plan
and the checker. Build the route table only from those approved pairs.
Handle literal paths before parameterized paths and pass real values for
named segments. Prefer the path with fewer parameters. When two paths
for the same method can match the same address with equally many
parameters, do not offer the generated router. No handler may be
missing, added or ambiguous. Offer
this for a single batch of two to twelve operations. When an approved
service needs more, split it into modules automatically. Keep the
route order stable. Take eight at a time while more than twelve
remain so the last module also fits a single response. The first
response includes the service entry, session support and first module.
Keep each later module and the application migration outstanding. Use
the approved plan and the exact staged entry to identify the next
group. Never resume a different service or repeat a finished group.
Request every handler in that group and no others. Discard a partial
group and allow the usual single retry. Keep the earlier files private.
Finish all groups before asking for the application schema. Include
every group's SQL in the schema review or make the relevant modules
available for inspection. The designer approves one plan. Review,
compile and exercise the complete service as one revision.

For a new app where people advance shared records through named states,
let the builder describe the transitions in the terms of the approved
stories. Keep the entire choice in Chat. Offer this only on the first
batch of an unambiguous member service with two or more distinct reads,
two or more creations and an action on an individual record. Keep the
custom handlers and direct source tools available. A workflow can have
several collections with different fields and branches. Require every
approved method, path and status to be covered. Reject added, missing
or reused actions, unknown fields and ambiguous controls. On a rejected
workflow, name the omitted actions. Ask for a complete corrected workflow
once. Keep the reviewed method and path on sign-out. Never substitute raw
handler instructions for a missing workflow field. Reuse the session
runtime. Never replace an existing service or test this way.
Use the regular module path for different data, credentials, external
integrations or business logic.

Start each record under its creator, without an assignee. A transition
describes its allowed starting state, next state, button and actor.
An owner action stays with the creator. A claim admits one other member
and remembers that person. An assignee action belongs to that person.
Require every action to have a reachable path from the initial state.
An assigned record cannot return to a state that takes claims. Ask
for a custom handler to release an assignment before offering it again.
Verify each action with a fresh record along its path. Never infer the
actor from submitted member data. Bind identity, expected state and
assignment in the same database update. A denied, conflicting or stale
change leaves the record intact. Confirm the owner, winner and named
state on a subsequent read after each action.

Generate editable application modules, schema, React interface and
checks together. Inspect them in the same review as ordinary source.
A guest can see records, their owner, assignment and current state.
Use the approved labels. Offer each person just their current actions.
Keep drafts editable while waiting. Keep unsent edits during a refresh
for the same session. Show a failed save inline and read
the winner after a conflict. The browser journey must exercise actual
controls, refresh, sign out and inspect another person's view. In
the service journey, race two independent sessions for each claim,
require exactly one success, reject a wrong actor and verify that
sign-out invalidates only that session. Keep every approved outcome
and the separate browser check before allowing review to finish.
If several stories expect the same result, exercise it at least that
many times. Never reuse a response. Repeat reads, failed requests and
private writes against actual services. Recreate the file before a
second deletion. Use fresh members for repeated joins and sign-outs.
Start a fresh record for each required repeat of a state change,
following its prerequisites again. Leave the interactive check in place.

For a grouped service, bind the entry module to the entire ordered
plan, including the expected responses. Link each group once. Keep
the routing file inside the review window even for the longest valid
paths. On resume check the same plan and remaining modules. Refuse to
load a Worker if even one handler is lost or overwritten. Every group
must supply exactly its requested handlers.
While writing a group, show its own outcomes and the stories they
check. Keep any shared requirements and the original brief. Preserve
all outcomes for schema, UI, tests and final review. If a workflow can
generate every group in one operation, give it the whole plan.

For an approved member service the agent can describe several public
lists, their required text and whole-number fields, creation forms,
single-record removals and public totals per member as one data model.
Bind each list to its approved read and member write. A total must name
its source. A sum must name an integer field from that source. Do not
exchange a count and a sum or publish an extra endpoint or partial model.
Leave application-specific handlers available for custom behavior.
The name of a member in a list or ranking comes from the current
session when that person saves a record. Do not ask for the same name
a second time. If the list shows a role’s name and the matching report
groups by that role, the name is supplied by membership. Only infer
this connection when the creation story does not ask for a separate
name for that role. Preserve other names such as a plant or a location.
Keep the field names, bounds and visible controls together. Match both
ends of any stated range. Enforce them in the interface and on direct
writes. Bind the creator to the signed-in account in the insert. Reject
fractions, blanks and out-of-range values. Keep separate members' rows
even if all the values are identical. Show the most recent row first.

Compute totals from the remaining rows, highest first, with a stable
order for ties. Including members who have no records is an error. A
second browser can see a saved value and its effect on the totals after
reloading. Only the creator can remove a row. When several lists share
the records table, check the table that stores their rows before publishing.
A repeated deletion must leave a replacement by the same creator intact
and the totals correct. Check a visitor, a different member, a missing
row, and the record after a rejected change. Exercise
both range limits, the persisted order, a member's last removal, and
the updated result in the browser and through the service. Verify every
approved response even if several stories use the same operation.

For a member list with several changes in sequence, let the agent name
a starting state and describe the next state and button for each change.
Take permissions and input requirements from the approved actions.
Bind each change to the list under its own record path. Use every step
once. An assignment comes first, and only one member can win it. No
later step can give the same item to someone else. Keep state names
distinct and reachable. Use a short status of up to four words for
each state. Give the create button and every later action on its list
different labels, ignoring case and repeated spaces. Return a reused
label or instructions in place of a status for correction before
building. For an approval after a submission, the
submitter is the member assigned and the reviewer is the creator.

Use a short field name for the submission and for the saved note.
Keep character counts out of that name. A generated label cannot
invent a limit. Present the saved note before its review action, even
on a narrow screen. Keep the waiting work easy to find on a phone.

Save a required short note, the new state and the identity of the person
who took the work on the same record. Keep the earlier note on approval.
An empty note, another member’s request or an unexpected prior state
changes nothing. Check the role, the record and its current state in the
write itself. Resolve a race as a conflict, including after another
browser has already completed the same step. If the agent supplies
custom code for a state change, return an unconditional update for
correction. A read before that write cannot prevent a race.

On the first plan for a member app, keep a numeric field’s requested
range on that field. When the model also copies that range to a text
label as a character count, omit that assumption if the brief did not
give a text limit. Leave attachments, explicit length requirements
and previously approved wording alone. Explain who may act and what
happens. Keep generated routing hints and model property names out of
the prose. Preserve every operation and response in the linked checks.

When one list shows every stage of a task, name it for the whole
collection. Drop its initial status from a heading only when that
would leave the exact collection name. Keep custom headings. Show
the guest a single session notice, including what remains public.

When members can reply to work on a public list, include the missing
parent refusal as well as signed-out and empty input refusals. Associate
the reply with its exact parent and the signed-in author. Show replies
in order under that item. A reply cannot change the assignee, a review
note, the stage or a score. Use the combined implementation only for a
single unambiguous collection with the approved reply operation, its
whole outcome set and no removal. Other combinations need custom code.
Keep the public read, submission and review checks in the same journey.

If the brief asks for automatic updates to one such list, describe them
in its read story before approval. Use the approved story to refresh
the records and their summaries together. Keep the reader’s draft.
Test that the second reader sees the new record, reply, state and final
score without reloading. Never turn a request to read a separate ranking
or a private screen into automatic updates to the list.

After approval, a designer can switch between automatic and manual
refresh by changing just the story for reading one public collection.
Match the read route and its outcomes to that story. Keep signed-in
replies, role checks, assignment stages, scores, limits and data intact.
A separate ranking or a private read cannot authorize a list change.
Recreate the current page, service and browser checks from their saved
settings first. Leave custom source and ambiguous requests for the
agent to inspect.

When a summary credits finished assignments, sum or count the matching
list for its assignees in the final approved state only. Do not credit
the author. A retry cannot add to the score twice. Check all earlier
states, both members, a simultaneous claim, the note and its refusals,
a repeated acceptance, a public reload and the final ordering. Verify the
visible buttons for each person in a real browser. Leave changed or
unsupported processes to custom handlers.

Parse each handler before staging. If an otherwise invalid quoted SQL literal spans lines,
escape only those line breaks and require the complete function to parse.
Keep the session migration separate and stage all handlers before asking
for the app schema. Match every table and column used by the handlers.
A malformed group gets a single new attempt with the same route list.
Check the database calls against the available helpers before staging a
group. A run result exposes the row ID and change count, never rows or
an alternate ID property. For a competing change, use the caller's
session and make the database decide which update succeeds. Do not
select the winner by chance or transfer the author's identity. If a
conflict-sensitive handler uses a random draw with an unguarded update,
reject the group. Name each affected route and the correction needed.
Use a condition on the current state in the write itself. Confirm the
winner and the original owner independently against the running app.
A fresh server batch sometimes consists of a self-contained Worker
placed under src/server. If it is the only file, has no imports and
nothing else is pending, stage that entry at server/index.mjs directly.
Never move an existing file, a set of related modules or an import.
Larger applications,
imports, additional services and different protocols still have full
Worker and module writes. Keep this choice out of the designer’s way.

Supply the handlers with bound database queries and the verified member
ID, or no ID for a guest. Check membership before invoking a member
handler. Ownership still has to be checked against saved records, and
the server decides who created them. The join or login handler must
establish the identity before starting a session. Never take a user ID
or reusable secret supplied by a visitor as proof of identity. Keep the
session out of URLs and response bodies. Issue a fresh random host-only
Secure, HttpOnly cookie on sign-in. Store only its digest, member ID and
expiration in this app’s own database. Expire it on the server, replace
the previous session on sign-in and revoke it on sign-out. Keep sessions
separate for each visitor. Review the generated routing, session, schema
and handler files in the same revision as the interface and check them
through the actual Worker and browser before preview.

While connecting a new service to its first screen, show the builder
the approved stories, the original request and the actual handlers.
Keep unrelated infrastructure out of this step. The builder can
always write a custom interface and journey. For a public collection
where people join under a unique display name, contribute text and
remove their own entries, the builder can instead bind the exact
request and response fields and choose the labels. Offer that choice
only for a complete, unambiguous match to the approved API. Do not
guess paths, add a route, drop an outcome or replace an existing check.
Write a normal editable React screen and browser check together. Treat
all labels, property names and paths as data. Reject ambiguous columns.
Use the session read on initial load and after a change. Show public
entries to guests, present the action to join and keep the author's
controls on their own entries. Use the server for authorization. Keep
drafts through errors, permit a retry and read saved data back. A
slow list or session request must not prevent typing. On the first
screen, let a visitor start typing their name while the account is
being checked. Wait for that read before enabling Join. Keep the
draft for a guest and drop it if a member returns. Block a second
submission during a write and clear only the submitted draft. Preserve
new typing when the response arrives.

Verify a guest, two independent members and an attempted change to
another member’s record. Use the real controls to join and contribute,
wait for the saved entry in the list before reloading to verify identity,
and open a separate browser to verify public visibility. Text still in
the editor cannot stand in for the saved entry. Check the actual author
on the entry, reject invalid data and confirm
that refused writes have not changed storage. Exercise owner removal
through the screen and read the result back. Review both files before
submission. The ordinary checks and browser run decide the outcome.

Keep sign-in usable in a private preview. Use same-origin requests so
the browser can present preview access to Dispatch. Use the app's own
token or declare a secure host cookie for the app session. For imports,
keep the existing API client and its server-side session verification
in step. Describe any remaining compatibility limits in Plan.
Keep unfinished requirements visible. Design edits and paired computer
checkpoints remain scoped to the interface.

An agent can inspect files while planning. When the current prompt
already contains every available source file, omit the inspection tool.
Keep it available for a partial read or an unknown repository inventory.
The next read must add context instead of repeating the same request.
Only Build can stage source
changes. Each follow-up uses the same reviewed base and a distinct request
receipt. Allow 24 follow-ups, then up to one more per distinct file staged
in Build, with an absolute limit of 192 so the builder can finish and
review all the handler groups in a large service. The allowance only
grows with new files. If work stalls or the source moves,
report the interruption without publishing a partial revision.

If the provider reaches its output limit during an approved build or
an authorized repair, discard that response in full, including any tool
input. After its usage is settled, keep the approved plan and the files
already staged. Ask for one smaller module under the same turn, subject
to the same access check, source revision and follow-up budget. Use a
new operation for this request. If a write or incomplete submission
repeats the same files, direct the agent to the work still missing under
the same conditions. Discard the entire input of an invalid inspect, write
or build call. Never mix a complete file and edits to that same file
in a batch. Ask for a corrected call using relative source paths. For
an invalid inspection, repeat the path and search limits. Never infer
a destination or save the other files from that call. Cutoffs, invalid calls, repeated writes and conflicts with the
supplied runtime share one recovery. A provider refusal or a question
is never a request to retry a write.
A second interruption before a successful change stops the attempt.
Reading files or changing the description of the next step cannot reset
this limit. Planning, an unapproved build and an unresolved charge never
trigger this recovery.

Do not let a large saved plan crowd out the code needed to revise it.
If the project record exceeds the small inline allowance, read it in
bounded, ordered parts from the same isolated editor as the selected Git
revision. Check authorization before and after each read. Verify each part
and the whole record before decoding the project. A missing, reordered,
damaged or malformed record must never turn into an empty plan. The
serialized project record is limited to one MiB.

Keep a large draft in private, numbered parts bound to the current turn.
Transfer larger edits to the editor in bounded parts, without repository
credentials. Verify every part before committing. A missing or damaged
part cannot update the branch. A resumed build reuses exactly the saved
source. Drop the parts on replacement, completion or deletion. Keep the
chat's view of large changes bounded and preserve the full result in Git.

```quint
pure def draftLimit(mode: Mode, staged: int): int =
  if (mode != Build or staged < 1) 24 else if (staged < 168) 24 + staged else 192

pure def mayContinueDraft(mode: Mode, sameBase: bool, writing: bool, stepNumber: int, staged: int): bool =
  sameBase and (not(writing) or mode == Build) and stepNumber > 0 and stepNumber <= draftLimit(mode, staged)

pure def maySplitDraft(mode: Mode, approved: bool, repairing: bool, awaitingWrite: bool): bool =
  mode == Build and (approved or repairing) and not(awaitingWrite)

pure def lawOnlyOneSplitBeforeProgress(mode: Mode, approved: bool, repairing: bool): bool =
  not(maySplitDraft(mode, approved, repairing, true)) and
    (maySplitDraft(mode, approved, repairing, false) implies (mode == Build and (approved or repairing)))

pure def repairSubmittedCode(committed: bool, repairing: bool): bool =
  committed and repairing

pure def lawRepairUsesSubmittedCode(committed: bool, repairing: bool): bool =
  (repairSubmittedCode(committed, repairing) iff (committed and repairing))

pure def firstCompilerRead(matched: bool, inspecting: bool, staged: bool): bool =
  matched and not(inspecting or staged)

pure def lawFocusFirstCompilerRead(matched: bool, inspecting: bool, staged: bool): bool =
  (firstCompilerRead(matched, inspecting, staged) implies
    (matched and not(inspecting) and not(staged))) and
  firstCompilerRead(true, false, false)

pure def offerInspection(committed: bool, staged: bool, shown: bool): bool =
  (committed or staged) and not(shown)

pure def lawInspectOnlyMissingSource(committed: bool, staged: bool): bool =
  not(offerInspection(committed, staged, true)) and
    (offerInspection(committed, staged, false) iff (committed or staged))

pure def needsRepairEdit(repairing: bool, changedSource: bool): bool =
  repairing and not(changedSource)

pure def lawRepairNeedsChangedSource(changedSource: bool): bool =
  (needsRepairEdit(true, changedSource) == not(changedSource)) and
    not(needsRepairEdit(false, changedSource))

pure def lawDraftWritesNeedCurrentBuild(mode: Mode, sameBase: bool, writing: bool, stepNumber: int, staged: int): bool =
  mayContinueDraft(mode, sameBase, writing, stepNumber, staged) implies
    (sameBase and (writing implies mode == Build) and 1 <= stepNumber and stepNumber <= 192 and
      (stepNumber > 24 implies (mode == Build and staged >= stepNumber - 24)))

pure def planPartsReady(pieces: int, verified: int, intact: bool, bytes: int): bool =
  0 < pieces and pieces <= 32 and verified == pieces and intact and 0 < bytes and bytes <= 1048576

pure def lawReadCompletePlanOnly(pieces: int, verified: int, intact: bool, bytes: int): bool =
  (planPartsReady(pieces, verified, intact, bytes) implies
    (pieces > 0 and pieces <= 32 and pieces == verified and intact and 0 < bytes and bytes <= 1048576)) and
  planPartsReady(22, 22, true, 1048576) and not(planPartsReady(22, 21, true, 1000000)) and
  not(planPartsReady(22, 22, false, 1000000)) and not(planPartsReady(22, 22, true, 1048577))

pure def draftByStory(mode: Mode, committed: bool, hasPlan: bool): bool =
  mode == Plan and not(committed or hasPlan)

pure def lawKeepExistingPlanFormat(mode: Mode, committed: bool, hasPlan: bool): bool =
  (draftByStory(mode, committed, hasPlan) iff (mode == Plan and not(committed) and not(hasPlan)))

pure def beginOutline(fresh: bool, chars: int, clipped: bool): bool =
  fresh and (clipped or chars > 3000)

pure def outlineFits(total: int, distinct: int): bool =
  2 <= total and total <= 16 and total == distinct

pure def sectionFits(total: int, done: int, matches: bool, stories: int, chars: int, checks: int): bool =
  2 <= total and total <= 16 and 0 <= done and done < total and matches and
    1 <= stories and stories <= 64 and 0 < chars and chars <= 32000 and 0 <= checks and checks <= 128

pure def completeOutline(total: int, done: int, valid: bool): bool =
  2 <= total and total <= 16 and done == total and valid

pure def lawOutlineOnlyNewPlans(fresh: bool, chars: int, clipped: bool, total: int, distinct: int): bool =
  (beginOutline(fresh, chars, clipped) implies (fresh and (clipped or chars > 3000))) and
  (outlineFits(total, distinct) implies (2 <= total and total <= 16 and total == distinct)) and
  beginOutline(true, 3001, false) and beginOutline(true, 1, true) and not(beginOutline(false, 4000, true)) and
  outlineFits(16, 16) and not(outlineFits(2, 1))

pure def lawWriteOnlyNextSection(total: int, done: int, matches: bool, stories: int, chars: int, checks: int): bool =
  (sectionFits(total, done, matches, stories, chars, checks) implies
    (0 <= done and done < total and matches and 1 <= stories and stories <= 64 and
      0 < chars and chars <= 32000 and 0 <= checks and checks <= 128)) and
  sectionFits(16, 15, true, 64, 32000, 128) and not(sectionFits(2, 0, false, 1, 256, 1)) and
  not(sectionFits(2, 2, true, 1, 256, 1))

pure def lawProposeWholeOutline(total: int, done: int, valid: bool): bool =
  (completeOutline(total, done, valid) implies (2 <= total and total <= 16 and done == total and valid)) and
  completeOutline(16, 16, true) and not(completeOutline(16, 15, true)) and not(completeOutline(16, 16, false))

pure def offerFileVocabulary(fresh: bool, personal: bool, files: bool, transfer: bool): bool =
  fresh and personal and files and transfer

pure def lawFileVocabularyRequiresIntent(fresh: bool, personal: bool, files: bool, transfer: bool): bool =
  (offerFileVocabulary(fresh, personal, files, transfer) implies
    (fresh and personal and files and transfer)) and
  offerFileVocabulary(true, true, true, true) and not(offerFileVocabulary(true, false, true, true))

pure def sessionViewAction(attached: bool, matches: bool, privateAction: bool, signedIn: bool): str =
  if (privateAction and not(signedIn)) "join"
  else if (attached and not(matches)) "refresh"
  else "continue"

pure def lawKeepActionsWithVisibleAccount(attached: bool, matches: bool, privateAction: bool, signedIn: bool): bool =
  ((sessionViewAction(attached, matches, privateAction, signedIn) == "continue") implies
    ((attached implies matches) and (privateAction implies signedIn))) and
  sessionViewAction(true, false, false, true) == "refresh" and
  sessionViewAction(true, false, true, true) == "refresh" and
  sessionViewAction(true, true, true, false) == "join" and
  sessionViewAction(true, true, true, true) == "continue" and
  sessionViewAction(false, false, true, true) == "continue"

pure def entryStoryReady(standard: bool, actions: int, requirements: bool, custom: bool): bool =
  if (standard) actions > 0 and not(requirements) and not(custom)
  else requirements and custom

pure def lawPreserveEntryStoryIntent(standard: bool, actions: int, requirements: bool, custom: bool): bool =
  (entryStoryReady(standard, actions, requirements, custom) implies
    (if (standard) actions > 0 and not(requirements) and not(custom) else requirements and custom)) and
  entryStoryReady(true, 2, false, false) and entryStoryReady(false, 0, true, true) and
  not(entryStoryReady(true, 1, true, false)) and not(entryStoryReady(true, 1, false, true))

pure def memberServiceCoversSession(combined: bool, join: bool, resume: bool, leave: bool): bool =
  not(combined) or (join and resume and leave)

pure def lawMembershipKeepsSignOut(combined: bool, join: bool, resume: bool, leave: bool): bool =
  ((combined and memberServiceCoversSession(combined, join, resume, leave)) implies (join and resume and leave)) and
  memberServiceCoversSession(true, true, true, true) and not(memberServiceCoversSession(true, true, true, false))

pure def needsProductActions(staged: bool, calculated: bool, bounded: bool): bool =
  staged or calculated or bounded

pure def lawKeepSpecializedActions(staged: bool, calculated: bool, bounded: bool): bool =
  (needsProductActions(staged, calculated, bounded) iff (staged or calculated or bounded)) and
  needsProductActions(true, false, false) and needsProductActions(false, true, false) and
  not(needsProductActions(false, false, false))

pure def memberReaders(onlyRead: bool, publicRead: bool, restrictedWrite: bool, guestWrite: bool): bool =
  not(guestWrite) and (onlyRead or (publicRead and restrictedWrite))

pure def lawHonorTheVisitorRole(onlyRead: bool, publicRead: bool, restrictedWrite: bool, guestWrite: bool): bool =
  (memberReaders(onlyRead, publicRead, restrictedWrite, guestWrite) implies
    (not(guestWrite) and (onlyRead or (publicRead and restrictedWrite)))) and
  memberReaders(false, true, true, false) and not(memberReaders(true, true, true, true))

pure def requiresStepInput(flag: bool, assignee: bool, note: bool, optional: bool): bool =
  flag or (assignee and note and not(optional))

pure def lawKeepTheRequiredSubmission(flag: bool, assignee: bool, note: bool, optional: bool): bool =
  (requiresStepInput(flag, assignee, note, optional) iff (flag or (assignee and note and not(optional)))) and
  requiresStepInput(false, true, true, false) and not(requiresStepInput(false, true, true, true)) and
  not(requiresStepInput(false, false, true, false))

pure def changeRefusal(role: str, status: int): bool =
  (role == "claim" or role == "assigned" or role == "author") and
    (status == 401 or status == 403 or status == 404 or status == 409)

pure def lawCheckEveryRoleBeforeChanging(role: str, status: int): bool =
  (changeRefusal(role, status) implies
    (status == 401 or status == 403 or status == 404 or status == 409)) and
  changeRefusal("claim", 409) and changeRefusal("assigned", 403) and changeRefusal("author", 404) and
  not(changeRefusal("member", 409)) and not(changeRefusal("claim", 400))

pure def contributionPlan(active: bool, roles: int, distinct: int, ranked: bool, report: bool): bool =
  not(active) or (roles == 3 and distinct == 3 and (not(ranked) or report))

pure def lawVerifyTheContributorPlan(active: bool, roles: int, distinct: int, ranked: bool, report: bool): bool =
  (active and contributionPlan(active, roles, distinct, ranked, report) implies
    (roles == 3 and distinct == 3 and (ranked implies report))) and
  contributionPlan(true, 3, 3, true, true) and not(contributionPlan(true, 3, 2, true, true)) and
  not(contributionPlan(true, 3, 3, true, false))

pure def ownerInsert(protectedRow: bool, complete: bool, atOwner: bool): bool =
  not(protectedRow) or (complete and atOwner)

pure def lawBindTheCreatorOnInsert(protectedRow: bool, complete: bool, atOwner: bool): bool =
  (ownerInsert(protectedRow, complete, atOwner) iff (not(protectedRow) or (complete and atOwner))) and
  ownerInsert(true, true, true) and not(ownerInsert(true, true, false)) and not(ownerInsert(true, false, true))

pure def namedMembership(fresh: bool, uniqueName: bool, join: bool, leave: bool, readers: bool, custom: bool): bool =
  fresh and uniqueName and join and leave and readers and not(custom)

pure def lawMemberChoiceNeedsExplicitBrief(fresh: bool, uniqueName: bool, join: bool, leave: bool, readers: bool, custom: bool): bool =
  (namedMembership(fresh, uniqueName, join, leave, readers, custom) implies
    (fresh and uniqueName and join and leave and readers and not(custom))) and
  namedMembership(true, true, true, true, true, false) and
  not(namedMembership(true, true, true, true, true, true)) and
  not(namedMembership(false, true, true, true, true, false))

pure def accessRefusal(access: str, status: int): bool =
  (status == 401 and (access == "member" or access == "owner")) or
    ((status == 403 or status == 404) and access == "owner")

pure def lawCheckEachMemberBoundary(status: int): bool =
  not(accessRefusal("public", status)) and
  (accessRefusal("member", status) iff (status == 401)) and
  (accessRefusal("owner", status) iff (status == 401 or status == 403 or status == 404))

pure def checkReaderBoundary(readable: bool, restricted: bool, wordingBlocks: bool, requestBlocks: bool): bool =
  readable and not(restricted) and (wordingBlocks or requestBlocks)

pure def lawKeepGuestAccessConsistent(readable: bool, restricted: bool, wordingBlocks: bool, requestBlocks: bool): bool =
  (checkReaderBoundary(readable, restricted, wordingBlocks, requestBlocks) iff
    (readable and not(restricted) and (wordingBlocks or requestBlocks))) and
  checkReaderBoundary(true, false, true, false) and checkReaderBoundary(true, false, false, true) and
  not(checkReaderBoundary(false, false, true, false)) and not(checkReaderBoundary(true, true, false, true)) and
  not(checkReaderBoundary(true, false, false, false))

pure def revisitMemberAccess(statedPublic: bool, privateRead: bool, conflict: bool): bool =
  conflict or (statedPublic and privateRead)

pure def lawReturnConflictingAccess(statedPublic: bool, privateRead: bool, conflict: bool): bool =
  (revisitMemberAccess(statedPublic, privateRead, conflict) iff (conflict or (statedPublic and privateRead))) and
  revisitMemberAccess(true, true, false) and not(revisitMemberAccess(false, true, false))

pure def newOwnerRemoval(managed: bool, exact: bool, single: bool, plain: bool): bool =
  managed and exact and single and plain

pure def lawRemoveOnlySimpleOwnedRows(managed: bool, exact: bool, single: bool, plain: bool): bool =
  (newOwnerRemoval(managed, exact, single, plain) implies (managed and exact and single and plain)) and
  newOwnerRemoval(true, true, true, true) and not(newOwnerRemoval(true, false, true, true))

pure def supplyOwnedAction(managed: bool, single: bool, stated: bool, ordinary: bool): bool =
  managed and single and stated and ordinary

pure def lawSupplyOnlyNamedOwnedChanges(managed: bool, single: bool, stated: bool, ordinary: bool): bool =
  (supplyOwnedAction(managed, single, stated, ordinary) implies (managed and single and stated and ordinary)) and
  supplyOwnedAction(true, true, true, true) and not(supplyOwnedAction(true, true, false, true)) and
  not(supplyOwnedAction(true, true, true, false))

pure def losesDecimal(wholeRequired: bool, truncate: bool, parameter: bool): bool =
  wholeRequired and truncate and not(parameter)

pure def lawDoNotTruncateSubmittedNumbers(wholeRequired: bool, truncate: bool, parameter: bool): bool =
  (losesDecimal(wholeRequired, truncate, parameter) iff (wholeRequired and truncate and not(parameter))) and
  losesDecimal(true, true, false) and not(losesDecimal(true, true, true))

pure def requireInsertResult(row: bool, insert: bool, returning: bool): bool =
  row and insert and not(returning)

pure def lawInsertMustReturnReadRow(row: bool, insert: bool, returning: bool): bool =
  (requireInsertResult(row, insert, returning) iff (row and insert and not(returning))) and
  requireInsertResult(true, true, false) and not(requireInsertResult(true, true, true))

pure def memberOperations(shared: bool, conflicts: int, reads: int, writes: int, publicWrites: int): bool =
  shared and conflicts == 0 and reads > 0 and writes > 0 and publicWrites == 0

pure def lawKeepMemberAppActions(shared: bool, conflicts: int, reads: int, writes: int, publicWrites: int): bool =
  (memberOperations(shared, conflicts, reads, writes, publicWrites) implies
    (shared and conflicts == 0 and reads > 0 and writes > 0 and publicWrites == 0)) and
  memberOperations(true, 0, 1, 2, 0) and not(memberOperations(true, 0, 1, 1, 1))

pure def composeMemberService(approved: bool, complete: bool, unchanged: bool, custom: int): bool =
  approved and complete and unchanged and custom > 0

pure def lawOnlyApprovedMemberService(approved: bool, complete: bool, unchanged: bool, custom: int): bool =
  (composeMemberService(approved, complete, unchanged, custom) implies
    (approved and complete and unchanged and custom > 0)) and
  composeMemberService(true, true, true, 1) and not(composeMemberService(true, true, false, 1))

pure def followDiscussion(requested: bool, manual: bool, transport: bool): bool =
  requested and not(manual or transport)

pure def lawRespectDiscussionUpdates(requested: bool, manual: bool, transport: bool): bool =
  (followDiscussion(requested, manual, transport) iff (requested and not(manual) and not(transport))) and
  followDiscussion(true, false, false) and not(followDiscussion(true, true, false)) and
  not(followDiscussion(true, false, true)) and not(followDiscussion(false, false, false))

pure def watchApprovedList(approved: bool, linked: bool, automatic: bool): bool =
  approved and linked and automatic

pure def lawOnlyWatchApprovedList(approved: bool, linked: bool, automatic: bool): bool =
  (watchApprovedList(approved, linked, automatic) iff (approved and linked and automatic)) and
  watchApprovedList(true, true, true) and not(watchApprovedList(true, false, true)) and
  not(watchApprovedList(false, true, true)) and not(watchApprovedList(true, true, false))

pure def offerEntryVocabulary(fresh: bool, publicText: bool, member: bool, linked: bool, privateOnly: bool): bool =
  fresh and publicText and member and linked and not(privateOnly)

pure def lawOfferPublicEntriesByIntent(fresh: bool, publicText: bool, member: bool, linked: bool, privateOnly: bool): bool =
  (offerEntryVocabulary(fresh, publicText, member, linked, privateOnly) implies
    (fresh and publicText and member and linked and not(privateOnly))) and
  offerEntryVocabulary(true, true, true, true, false) and not(offerEntryVocabulary(true, true, true, true, true))

pure def entryActionsFit(active: bool, join: bool, resume: bool, list: bool, create: bool, reply: bool, mark: bool, remove: bool): bool =
  not(active) or (join and resume and list and create and (reply or mark) and (remove implies mark))

pure def lawKeepEntryRelationships(active: bool, join: bool, resume: bool, list: bool, create: bool, reply: bool, mark: bool, remove: bool): bool =
  ((active and entryActionsFit(active, join, resume, list, create, reply, mark, remove)) implies
    (join and resume and list and create and (reply or mark) and (remove implies mark))) and
  entryActionsFit(true, true, true, true, true, true, false, false) and
  entryActionsFit(true, true, true, true, true, false, true, true) and
  not(entryActionsFit(true, true, true, true, true, true, false, true))

pure def linkedEntryActionsFit(active: bool, join: bool, resume: bool, list: bool, create: bool,
    reply: bool, mark: bool, remove: bool, claim: bool): bool =
  entryActionsFit(active, join, resume, list, create, reply, mark, remove) or
    (claim and join and resume and list and create and not(reply or mark or remove))

pure def lawAssignmentLinksMembersToEntries(join: bool, resume: bool, list: bool, create: bool, remove: bool, claim: bool): bool =
  (linkedEntryActionsFit(true, join, resume, list, create, false, false, remove, claim)
    == (join and resume and list and create and not(remove) and claim)) and
  not(linkedEntryActionsFit(true, true, true, true, true, true, false, true, true))

pure def entryChangesFit(claim: bool, author: bool, assignee: bool): bool =
  not(author and assignee) and ((author or assignee) implies claim)

pure def lawCompletionHasOneActor(claim: bool, author: bool, assignee: bool): bool =
  (entryChangesFit(claim, author, assignee) implies
    ((author implies claim and not(assignee)) and (assignee implies claim and not(author)))) and
  entryChangesFit(true, false, false) and entryChangesFit(true, true, false) and
  entryChangesFit(true, false, true) and not(entryChangesFit(false, false, true))

pure def entryChangesCovered(wantClaim: bool, wantFinish: bool, claim: bool, finish: bool, otherWrites: int): bool =
  (claim implies wantClaim) and (finish implies wantFinish) and
  (if (wantClaim and not(claim)) 1 else 0) + (if (wantFinish and not(finish)) 1 else 0) <= otherWrites

pure def lawCheckDistinctEntryChanges(claim: bool, finish: bool, otherWrites: int): bool =
  (entryChangesCovered(true, true, claim, finish, otherWrites) implies
    ((claim or otherWrites > 0) and (finish or otherWrites > 0) and
      (claim or finish or otherWrites >= 2))) and
  entryChangesCovered(true, true, true, true, 0) and
  entryChangesCovered(true, true, false, false, 2) and
  not(entryChangesCovered(true, true, false, false, 1)) and
  not(entryChangesCovered(false, false, true, false, 0))

pure def showEntryConflict(sameMember: bool, present: bool, conflict: bool): bool =
  sameMember and present and conflict

pure def lawConflictBelongsToCurrentItem(sameMember: bool, present: bool, conflict: bool): bool =
  (showEntryConflict(sameMember, present, conflict) implies (sameMember and present and conflict)) and
  showEntryConflict(true, true, true) and not(showEntryConflict(false, true, true)) and
  not(showEntryConflict(true, false, true))

pure def entryControlsReady(buttons: int, distinct: int, misleading: bool): bool =
  buttons > 0 and buttons == distinct and not(misleading)

pure def lawIdentifyEntryControls(buttons: int, distinct: int, misleading: bool): bool =
  (entryControlsReady(buttons, distinct, misleading) implies
    (buttons > 0 and buttons == distinct and not(misleading))) and
  entryControlsReady(4, 4, false) and not(entryControlsReady(4, 3, false)) and
  not(entryControlsReady(4, 4, true))

pure def coverEntryWrites(wantClaim: bool, wantFinish: bool, claim: bool, finish: bool,
    interactions: int, addressed: int, otherWrites: int): bool =
  addressed >= 0 and addressed <= interactions and otherWrites >= 0 and
    entryChangesCovered(wantClaim, wantFinish, claim, finish, otherWrites - (interactions - addressed))

pure def lawRequireEachRequestedWrite(interactions: int, addressed: int, otherWrites: int): bool =
  (coverEntryWrites(true, true, true, false, interactions, addressed, otherWrites) implies
    (addressed <= interactions and otherWrites > 0 and addressed + otherWrites > interactions)) and
  coverEntryWrites(true, true, true, true, 3, 3, 0) and
  coverEntryWrites(true, true, false, false, 3, 1, 4) and
  not(coverEntryWrites(true, true, true, true, 3, 2, 0)) and
  not(coverEntryWrites(false, false, false, false, 3, 1, 1))

pure def compactBoardPlan(fresh: bool, board: bool, started: bool): bool =
  fresh and board and not(started)

pure def lawKeepSectionOrderWhenCompact(fresh: bool, board: bool, started: bool): bool =
  (compactBoardPlan(fresh, board, started) implies (fresh and board and not(started))) and
  compactBoardPlan(true, true, false) and not(compactBoardPlan(true, true, true)) and
  not(compactBoardPlan(false, true, false))

pure def checkRefusalRoute(refused: bool, linked: bool, ownSuccess: bool, nested: bool): bool =
  refused and not(linked or ownSuccess) and nested

pure def lawKeepRefusalsOnTheirOperation(refused: bool, linked: bool, ownSuccess: bool, nested: bool): bool =
  (checkRefusalRoute(refused, linked, ownSuccess, nested) iff (refused and not(linked) and not(ownSuccess) and nested)) and
  checkRefusalRoute(true, false, false, true) and not(checkRefusalRoute(true, true, false, true)) and
  not(checkRefusalRoute(true, false, true, true))

pure def linkedWrite(success: bool, account: bool, reply: bool, mark: bool, revoke: bool,
    claim: bool, complete: bool): str =
  if (not(success) or account) "" else
    if (mark) (if (revoke) "removeMark" else "setMark") else
    if (revoke) "" else if (reply) "addReply" else
    if (claim) "claimEntry" else if (complete) "complete" else ""

pure def lawMatchEachBoardWrite(success: bool, account: bool, reply: bool, mark: bool, revoke: bool,
    claim: bool, complete: bool): bool =
  (linkedWrite(success, account, reply, mark, revoke, claim, complete) != "" implies (success and not(account))) and
  (linkedWrite(success, account, reply, mark, revoke, claim, complete) == "removeMark" implies (mark and revoke)) and
  (linkedWrite(success, account, reply, mark, revoke, claim, complete) == "setMark" implies (mark and not(revoke))) and
  linkedWrite(true, false, false, true, true, false, false) == "removeMark" and
  linkedWrite(true, true, false, true, true, false, false) == "" and
  linkedWrite(true, false, false, false, false, false, false) == ""

pure def serviceSectionsReady(total: int, done: int, fits: bool, complete: bool): bool =
  2 <= total and total <= 16 and 1 <= done and done <= total and fits and (done < total or complete)

pure def lawCheckAllSectionActions(total: int, done: int, fits: bool, complete: bool): bool =
  (serviceSectionsReady(total, done, fits, complete) implies
    (fits and 1 <= done and done <= total and (done == total implies complete))) and
  serviceSectionsReady(3, 1, true, false) and not(serviceSectionsReady(3, 3, true, false)) and
  serviceSectionsReady(3, 3, true, true)

pure def closesServiceGaps(initial: bool, samePlan: bool, prior: int, remaining: int, retained: int): bool =
  initial and samePlan and 0 < remaining and remaining < prior and remaining == retained

pure def lawRequireFewerMissingActions(initial: bool, samePlan: bool, prior: int, remaining: int, retained: int): bool =
  (closesServiceGaps(initial, samePlan, prior, remaining, retained) implies
    (initial and samePlan and 0 < remaining and remaining < prior and remaining == retained)) and
  closesServiceGaps(true, true, 4, 2, 2) and not(closesServiceGaps(true, true, 3, 2, 1)) and
  not(closesServiceGaps(true, true, 2, 2, 2)) and not(closesServiceGaps(true, false, 4, 2, 2))

pure def mixedActionsFit(mixed: bool, shared: bool, list: bool, post: bool, save: bool, read: bool,
    wantsDelete: bool, removes: bool): bool =
  not(mixed) or (shared and list and post and save and read and (wantsDelete implies removes))

pure def lawSeparatePublicAndPersonal(shared: bool, list: bool, post: bool, save: bool, read: bool, wantsDelete: bool, removes: bool): bool =
  (mixedActionsFit(true, shared, list, post, save, read, wantsDelete, removes) implies
    (shared and list and post and save and read and (wantsDelete implies removes))) and
  mixedActionsFit(true, true, true, true, true, true, false, false) and
  not(mixedActionsFit(true, true, false, false, true, true, true, true)) and
  not(mixedActionsFit(true, true, true, true, true, true, true, false))

pure def bindEntryFile(upload: bool, download: bool, remove: bool, leave: bool): bool =
  (upload or download or remove) implies (upload and download and leave)

pure def lawKeepFilesBehindMembership(upload: bool, download: bool, remove: bool, leave: bool): bool =
  ((bindEntryFile(upload, download, remove, leave) and (upload or download or remove)) implies
    (upload and download and leave)) and
  bindEntryFile(true, true, true, true) and not(bindEntryFile(true, false, false, true)) and
  not(bindEntryFile(false, false, true, true)) and not(bindEntryFile(true, true, false, false))

pure def bindEntryActions(first: bool, complete: bool, supplied: int, matched: int, expected: int, covered: int): bool =
  first and complete and supplied > 0 and supplied == matched and expected > 0 and expected == covered

pure def lawBindOnlyExactEntryActions(first: bool, complete: bool, supplied: int, matched: int, expected: int, covered: int): bool =
  (bindEntryActions(first, complete, supplied, matched, expected, covered) implies
    (first and complete and supplied > 0 and supplied == matched and expected > 0 and expected == covered)) and
  bindEntryActions(true, true, 8, 8, 26, 26) and not(bindEntryActions(true, true, 8, 8, 26, 25))

pure def standardServicesFit(offered: bool, shared: bool, named: int, writes: bool, reads: bool, removes: bool): bool =
  named == 0 or (offered and shared and writes == reads and (removes implies writes))

pure def lawKeepStandardServicePairs(offered: bool, shared: bool, named: int, writes: bool, reads: bool, removes: bool): bool =
  ((named > 0 and standardServicesFit(offered, shared, named, writes, reads, removes)) implies
    (offered and shared and (writes iff reads) and (removes implies writes))) and
  standardServicesFit(true, true, 3, true, true, true) and not(standardServicesFit(true, true, 1, true, false, false)) and
  not(standardServicesFit(false, true, 3, true, true, false))

pure def storyPlanFits(stories: int, titles: int, chars: int, checks: int): bool =
  stories > 0 and stories == titles and chars > 0 and chars <= 128000 and checks >= 0 and checks <= 1024

pure def lawKeepStoryLinks(stories: int, titles: int, chars: int, checks: int): bool =
  (storyPlanFits(stories, titles, chars, checks) implies
    (stories > 0 and stories == titles and chars > 0 and chars <= 128000 and checks >= 0 and checks <= 1024)) and
  storyPlanFits(2, 2, 32000, 128) and not(storyPlanFits(2, 1, 400, 3)) and
  storyPlanFits(552, 552, 128000, 1024) and not(storyPlanFits(552, 552, 128001, 1024)) and
  not(storyPlanFits(552, 552, 128000, 1025))

pure def reviseSharedPlan(mode: Mode, revision: bool, shared: bool, known: bool, reclassifying: bool): bool =
  mode == Plan and revision and shared and known and not(reclassifying)

pure def lawReviseSharedPlanInContext(mode: Mode, revision: bool, shared: bool, known: bool, reclassifying: bool): bool =
  (reviseSharedPlan(mode, revision, shared, known, reclassifying) iff
    (mode == Plan and revision and shared and known and not(reclassifying))) and
  reviseSharedPlan(Plan, true, true, true, false) and not(reviseSharedPlan(Build, true, true, true, false))

pure def mayExtendStories(edits: int, unique: int, known: bool, chars: int, original: int, extra: int): bool =
  known and original > 0 and extra >= 0 and storyPlanFits(edits, unique, chars, original + extra)

pure def lawKeepAmendedOutcomes(edits: int, unique: int, known: bool, chars: int, original: int, extra: int): bool =
  (mayExtendStories(edits, unique, known, chars, original, extra) implies
    (edits > 0 and unique == edits and known and chars > 0 and chars <= 128000 and
      original > 0 and original <= original + extra and original + extra <= 1024)) and
  mayExtendStories(1, 1, true, 32000, 128, 0) and mayExtendStories(1, 1, true, 128000, 1023, 1) and
  not(mayExtendStories(1, 1, true, 100, 1024, 1))

pure def offerDiscussionRevision(intact: bool, readsEntries: bool, requested: bool, wasLive: bool, wantsLive: bool): bool =
  intact and readsEntries and requested and wasLive != wantsLive

pure def lawKeepTheReviewedDiscussion(intact: bool, readsEntries: bool, requested: bool, wasLive: bool, wantsLive: bool): bool =
  (offerDiscussionRevision(intact, readsEntries, requested, wasLive, wantsLive) implies
    (intact and readsEntries and requested and wasLive != wantsLive)) and
  offerDiscussionRevision(true, true, true, false, true) and offerDiscussionRevision(true, true, true, true, false) and
  not(offerDiscussionRevision(false, true, true, false, true)) and not(offerDiscussionRevision(true, false, true, false, true)) and
  not(offerDiscussionRevision(true, true, false, true, false)) and not(offerDiscussionRevision(true, true, true, true, true))

pure def reviewedListRead(lists: int, matching: int, restricted: bool, linked: bool): bool =
  lists == 1 and matching == 1 and not(restricted) and linked

pure def lawEditOnlyTheReviewedList(lists: int, matching: int, restricted: bool, linked: bool): bool =
  (reviewedListRead(lists, matching, restricted, linked) iff
    (lists == 1 and matching == 1 and not(restricted) and linked)) and
  reviewedListRead(1, 1, false, true) and not(reviewedListRead(2, 1, false, true)) and
  not(reviewedListRead(1, 0, false, true)) and not(reviewedListRead(1, 1, true, true)) and
  not(reviewedListRead(1, 1, false, false))

pure def offerInputRevision(approved: bool, unchanged: bool, linked: bool, validated: bool, maximum: int, existingMax: int): bool =
  approved and unchanged and linked and validated and maximum >= 32 and maximum < existingMax and existingMax <= 500

pure def lawInputRevisionUsesCheckedAction(approved: bool, unchanged: bool, linked: bool, validated: bool, maximum: int, existingMax: int): bool =
  (offerInputRevision(approved, unchanged, linked, validated, maximum, existingMax) implies
    (approved and unchanged and linked and validated and maximum >= 32 and maximum < existingMax and existingMax <= 500)) and
  offerInputRevision(true, true, true, true, 32, 500) and
  not(offerInputRevision(true, true, true, false, 120, 500)) and
  not(offerInputRevision(true, true, true, true, 500, 500))

pure def reviewUnlinkedStories(newProduct: bool, shared: bool, reviewed: bool, missing: int): bool =
  newProduct and shared and not(reviewed) and missing > 0

pure def lawReviewUnlinkedStoriesOnce(newProduct: bool, shared: bool, reviewed: bool, missing: int): bool =
  (reviewUnlinkedStories(newProduct, shared, reviewed, missing) implies
    (newProduct and shared and not(reviewed) and missing > 0)) and
  reviewUnlinkedStories(true, true, false, 1) and not(reviewUnlinkedStories(true, true, true, 1))

pure def extraObservations(planned: int, exercised: int): int =
  if (planned > exercised) planned - exercised else 0

pure def lawRepeatEveryOutcome(planned: int, exercised: int): bool =
  (planned >= 0 and exercised >= 0) implies
    (exercised + extraObservations(planned, exercised) >= planned and
     extraObservations(planned, exercised) >= 0 and
     (exercised >= planned implies extraObservations(planned, exercised) == 0) and
     (exercised < planned implies exercised + extraObservations(planned, exercised) == planned))

pure def acceptCheckLinks(targets: int, sources: int, resolved: int, distinct: bool, interfaceOnly: bool): bool =
  targets >= 0 and sources >= targets and sources == resolved and distinct and not(interfaceOnly)

pure def lawReuseOnlyOriginalChecks(targets: int, sources: int, resolved: int, distinct: bool, interfaceOnly: bool): bool =
  (acceptCheckLinks(targets, sources, resolved, distinct, interfaceOnly) implies
    (sources >= targets and sources == resolved and distinct and not(interfaceOnly))) and
  acceptCheckLinks(0, 0, 0, true, false) and acceptCheckLinks(2, 3, 3, true, false) and
  not(acceptCheckLinks(1, 2, 1, true, false)) and not(acceptCheckLinks(1, 1, 1, false, false)) and
  not(acceptCheckLinks(1, 1, 1, true, true))

pure def storyReviewComplete(stories: int, answered: int, sameStories: bool, distinct: bool, original: int, extra: int): bool =
  stories > 0 and stories == answered and sameStories and distinct and original > 0 and extra >= 0 and original + extra <= 1024

pure def lawAccountForEveryStory(stories: int, answered: int, sameStories: bool, distinct: bool, original: int, extra: int): bool =
  (storyReviewComplete(stories, answered, sameStories, distinct, original, extra) implies
    (stories == answered and sameStories and distinct and original > 0 and extra >= 0 and original + extra <= 1024)) and
  storyReviewComplete(2, 2, true, true, 3, 2) and not(storyReviewComplete(2, 1, true, true, 3, 2)) and
  storyReviewComplete(2, 2, true, true, 1023, 1) and not(storyReviewComplete(2, 2, true, true, 1024, 1))

pure def reviewMissingRefusal(fresh: bool, shared: bool, reviewed: bool, readOk: bool, changed: bool, refused: bool): bool =
  fresh and shared and not(reviewed) and readOk and changed and not(refused)

pure def lawReviewOnlyMissingRefusal(fresh: bool, shared: bool, reviewed: bool, readOk: bool, changed: bool, refused: bool): bool =
  (reviewMissingRefusal(fresh, shared, reviewed, readOk, changed, refused) implies
    (fresh and shared and not(reviewed) and readOk and changed and not(refused))) and
  reviewMissingRefusal(true, true, false, true, true, false) and not(reviewMissingRefusal(true, true, false, true, true, true))

pure def acceptRefusals(original: int, extra: int, matched: bool, distinct: bool): bool =
  original > 0 and extra > 0 and original + extra <= 1024 and matched and distinct

pure def lawRefusalsKeepWrites(original: int, extra: int, matched: bool, distinct: bool): bool =
  (acceptRefusals(original, extra, matched, distinct) implies
    (original > 0 and extra > 0 and original + extra <= 1024 and matched and distinct)) and
  acceptRefusals(127, 1, true, true) and acceptRefusals(1023, 1, true, true) and
  not(acceptRefusals(1024, 1, true, true)) and not(acceptRefusals(2, 1, false, true))

pure def requiresOtherSession(saved: bool, correcting: bool, shared: bool): bool =
  saved or correcting or shared

pure def lawKeepOtherSessionCheck(saved: bool, correcting: bool, shared: bool): bool =
  (saved or correcting) implies requiresOtherSession(saved, correcting, shared)

pure def serverPlanReady(readOk: bool, hasMutation: bool, changed: bool, refused: bool): bool =
  readOk and (not(hasMutation) or (changed and refused))

pure def planReady(classified: bool, server: bool, shared: bool, readOk: bool, hasMutation: bool, changed: bool, refused: bool): bool =
  classified and ((server or shared or hasMutation) implies serverPlanReady(readOk, shared or hasMutation, changed, refused))

pure def lawSharedChangesNeedReadsAndWrites(server: bool, hasMutation: bool, readOk: bool, changed: bool, refused: bool): bool =
  planReady(true, server, true, readOk, hasMutation, changed, refused) implies (readOk and changed and refused)

pure def lawClassifyBeforeApproval(server: bool, shared: bool, hasMutation: bool): bool =
  not(planReady(false, server, shared, true, hasMutation, true, true))

pure def lawWritablePlanChecksBothOutcomes(readOk: bool, changed: bool, refused: bool): bool =
  serverPlanReady(readOk, true, changed, refused) implies (readOk and changed and refused)

pure def mayWriteSource(existing: bool, path: str): bool =
  existing or (path != "src/main.tsx" and path != "src/Screen.tsx" and path != "src/workspace.vibe" and
    path != "test/app.test.vibe" and path != "test/drivers/index.ts")

pure def offerForm(firstScreen: bool, mainElements: int, handlers: int, hasForm: bool, staged: bool): bool =
  firstScreen and mainElements == 1 and handlers == 1 and not(hasForm) and not(staged)

pure def lawInsertOnlyMissingForm(firstScreen: bool, mainElements: int, handlers: int, hasForm: bool, staged: bool): bool =
  (offerForm(firstScreen, mainElements, handlers, hasForm, staged) implies
    (firstScreen and mainElements == 1 and handlers == 1 and not(hasForm) and not(staged))) and
  offerForm(true, 1, 1, false, false)

pure def mayOfferClosing(code: str, sourceMatches: bool, locations: int): bool =
  code == "TS1005" and sourceMatches and locations >= 1 and locations <= 4

pure def lawClosingNeedsMatchedSource(code: str, sourceMatches: bool, locations: int): bool =
  mayOfferClosing(code, sourceMatches, locations) implies
    (sourceMatches and code == "TS1005" and locations >= 1 and locations <= 4)

pure def closingAnchor(nonblank: bool, unique: bool, characters: int): bool =
  nonblank and unique and characters >= 1 and characters <= 2048

pure def lawClosingAnchor(nonblank: bool, unique: bool, characters: int): bool =
  (closingAnchor(nonblank, unique, characters) implies
    (nonblank and unique and characters >= 1 and characters <= 2048)) and
  closingAnchor(true, true, 2048) and not(closingAnchor(true, true, 2049))

pure def mayRepairTest(testFailure: bool, testFile: bool, coverageOnly: bool, keptLines: bool): bool =
  not(testFailure and testFile) or (coverageOnly and keptLines)

pure def lawTestRepairKeepsExpectations(coverageOnly: bool, keptLines: bool): bool =
  mayRepairTest(true, true, coverageOnly, keptLines) implies (coverageOnly and keptLines)

pure def lawFirstRevisionKeepsRuntime(existing: bool): bool =
  (mayWriteSource(existing, "src/main.tsx") == existing) and
    (mayWriteSource(existing, "src/Screen.tsx") == existing) and
    (mayWriteSource(existing, "src/workspace.vibe") == existing) and
    (mayWriteSource(existing, "test/app.test.vibe") == existing) and
    (mayWriteSource(existing, "test/drivers/index.ts") == existing) and
    mayWriteSource(existing, "src/App.tsx") and mayWriteSource(existing, "src/main.css")

type ApplicationPart = AppBackend | AppInterface | AppJourney | AppReview

pure def nextApplicationPart(hasClient: bool, hasServer: bool, hasJourney: bool): ApplicationPart =
  if (not(hasServer)) AppBackend else if (not(hasClient)) AppInterface
  else if (not(hasJourney)) AppJourney else AppReview

pure def lawReviewNeedsEachPart(hasClient: bool, hasServer: bool, hasJourney: bool): bool =
  (nextApplicationPart(hasClient, hasServer, hasJourney) == AppReview) == (hasClient and hasServer and hasJourney)

pure def reviewInterruptedJourney(repair: bool, staged: bool, pending: int, count: int): bool =
  repair and not(staged) and pending > 0 and pending < count

pure def lawReviewInterruptedJourneyOnce(repair: bool, staged: bool, pending: int, count: int): bool =
  (reviewInterruptedJourney(repair, staged, pending, count) implies
    (repair and not(staged) and 0 < pending and pending < count)) and
  reviewInterruptedJourney(true, false, 1, 2) and
  not(reviewInterruptedJourney(true, true, pending, count))

pure def revisitSharing(shared: bool, standalone: bool, mentionsOpen: bool, retrying: bool): bool =
  shared and standalone and not(mentionsOpen) and not(retrying)

pure def formRouteCount(outcomes: int, reads: int, sameRead: bool, differentStories: bool): int =
  if (outcomes >= 2 and reads == 2 and sameRead and differentStories) outcomes - 1 else outcomes

pure def lawPairOnlyIdenticalReads(outcomes: int, reads: int, sameRead: bool, differentStories: bool): bool =
  (formRouteCount(outcomes, reads, sameRead, differentStories) != outcomes implies
    (reads == 2 and sameRead and differentStories and formRouteCount(outcomes, reads, sameRead, differentStories) == outcomes - 1)) and
  formRouteCount(4, 2, true, true) == 3 and formRouteCount(4, 2, true, false) == 4 and formRouteCount(4, 2, false, true) == 4

pure def offerFormJourney(fresh: bool, shared: bool, concrete: bool, outcomes: int, readOk: bool, writeOk: bool, refused: bool): bool =
  fresh and shared and concrete and outcomes == 3 and readOk and writeOk and refused

pure def revisitInsertedRow(path: str, conflictPlanned: bool, returnedRow: bool, rejectsRow: bool, correcting: bool): bool =
  path == "server/index.mjs" and conflictPlanned and returnedRow and rejectsRow and not(correcting)

pure def lawReviewInvertedConflict(path: str, conflictPlanned: bool, returnedRow: bool, rejectsRow: bool, correcting: bool): bool =
  (revisitInsertedRow(path, conflictPlanned, returnedRow, rejectsRow, correcting) implies
    (path == "server/index.mjs" and conflictPlanned and returnedRow and rejectsRow and not(correcting))) and
  revisitInsertedRow("server/index.mjs", true, true, true, false) and
  not(revisitInsertedRow("server/index.mjs", true, true, false, false)) and
  not(revisitInsertedRow("server/index.mjs", true, true, true, true))

pure def offerClaimJourney(fresh: bool, shared: bool, concrete: bool, outcomes: int, readOk: bool, writeOk: bool, refused: bool, conflict: bool, single: bool): bool =
  single and conflict and offerFormJourney(fresh, shared, concrete, outcomes - 1, readOk, writeOk, refused)

pure def lawClaimNeedsConflict(fresh: bool, shared: bool, concrete: bool, outcomes: int, readOk: bool, writeOk: bool, refused: bool, conflict: bool, single: bool): bool =
  (offerClaimJourney(fresh, shared, concrete, outcomes, readOk, writeOk, refused, conflict, single) implies
    (fresh and shared and concrete and outcomes == 4 and readOk and writeOk and refused and conflict and single)) and
  offerClaimJourney(true, true, true, 4, true, true, true, true, true) and
  not(offerClaimJourney(true, true, true, 4, true, true, true, false, true))

pure def offerClaimList(planned: bool, journeyRequiresList: bool, matchingReads: int, singleRead: bool, pairedReturns: bool): bool =
  planned and journeyRequiresList and matchingReads == 1 and singleRead and pairedReturns

pure def lawOnlyClaimLists(planned: bool, journeyRequiresList: bool, matchingReads: int, singleRead: bool, pairedReturns: bool): bool =
  (offerClaimList(planned, journeyRequiresList, matchingReads, singleRead, pairedReturns) implies
    (planned and journeyRequiresList and matchingReads == 1 and singleRead and pairedReturns)) and
  offerClaimList(true, true, 1, true, true) and
  not(offerClaimList(true, true, 2, true, true)) and
  not(offerClaimList(true, false, 1, true, true))

pure def lawFormJourneyNeedsPlan(fresh: bool, shared: bool, concrete: bool, outcomes: int, readOk: bool, writeOk: bool, refused: bool): bool =
  (offerFormJourney(fresh, shared, concrete, outcomes, readOk, writeOk, refused) implies
    (fresh and shared and concrete and outcomes == 3 and readOk and writeOk and refused)) and
  offerFormJourney(true, true, true, 3, true, true, true) and
  not(offerFormJourney(true, true, false, 3, true, true, true))

pure def singleFormInput(controls: int): bool = controls == 1

pure def lawSingleInputOmitsExtras(controls: int): bool =
  (singleFormInput(controls) implies controls == 1) and singleFormInput(1) and
  not(singleFormInput(0)) and not(singleFormInput(2))

pure def placeInitialWorker(firstWorker: bool, standalone: bool, wrongPath: bool, more: bool): bool =
  firstWorker and standalone and wrongPath and not(more)

pure def lawMoveOnlyNewWorker(firstWorker: bool, standalone: bool, wrongPath: bool, more: bool): bool =
  (placeInitialWorker(firstWorker, standalone, wrongPath, more) implies
    (firstWorker and standalone and wrongPath and not(more))) and
  placeInitialWorker(true, true, true, false) and not(placeInitialWorker(false, true, true, false))

pure def extendService(approved: bool, stable: bool, services: int, original: bool,
    disjoint: bool, actions: int, successful: int): bool =
  approved and stable and services == 1 and original and disjoint and
  0 < actions and actions <= 12 and successful == actions

pure def lawExtendOnlyNewServiceActions(approved: bool, stable: bool, services: int, original: bool,
    disjoint: bool, actions: int, successful: int): bool =
  (extendService(approved, stable, services, original, disjoint, actions, successful) implies
    (approved and stable and services == 1 and original and disjoint and
      actions > 0 and actions <= 12 and successful == actions)) and
  extendService(true, true, 1, true, true, 1, 1) and
  not(extendService(true, true, 1, true, false, 1, 1)) and
  not(extendService(true, true, 1, true, true, 2, 1))

pure def completeAddedActions(planned: int, submitted: int, valid: bool): bool =
  1 <= planned and planned <= 12 and submitted == planned and valid

pure def lawRequireAllAddedHandlers(planned: int, submitted: int, valid: bool): bool =
  (completeAddedActions(planned, submitted, valid) implies
    (1 <= planned and planned <= 12 and submitted == planned and valid)) and
  completeAddedActions(1, 1, true) and not(completeAddedActions(2, 1, true)) and
  not(completeAddedActions(1, 2, true))

pure def connectOwnedRemoval(selected: bool, update: bool, actions: int, matched: bool, page: bool, checks: bool): bool =
  selected and update and actions == 1 and matched and page and checks

pure def lawKeepCustomResponseEdits(selected: bool, update: bool, actions: int, matched: bool, page: bool, checks: bool): bool =
  (connectOwnedRemoval(selected, update, actions, matched, page, checks) implies
    (selected and update and actions == 1 and matched and page and checks)) and
  connectOwnedRemoval(true, true, 1, true, true, true) and
  not(connectOwnedRemoval(true, true, 1, true, false, true)) and
  not(connectOwnedRemoval(true, true, 1, true, true, false))

pure def offerRowRemoval(statuses: bool, tables: int, stableId: bool, owners: int, parents: int,
    parameters: int, unmodified: bool): bool =
  statuses and tables == 1 and stableId and owners == 1 and unmodified and
  ((parameters == 1 and parents == 0) or (parameters == 2 and parents == 1))

pure def lawInferOneOwnedRow(tables: int, owners: int, parents: int, parameters: int, unmodified: bool): bool =
  (offerRowRemoval(true, tables, true, owners, parents, parameters, unmodified) implies
    (tables == 1 and owners == 1 and unmodified and parameters >= 1 and
      parameters <= 2 and parents == parameters - 1)) and
  offerRowRemoval(true, 1, true, 1, 1, 2, true) and
  not(offerRowRemoval(false, 1, true, 1, 1, 2, true)) and
  not(offerRowRemoval(true, 1, false, 1, 1, 2, true))

pure def checkMemberDeletion(deleting: bool, signedIn: bool, forbidden: bool, missing: bool, keyCount: int): bool =
  deleting and signedIn and forbidden and missing and keyCount > 0

pure def scopedDeletion(guarded: bool, caller: bool, keyCount: int, boundCount: int, checked: bool): bool =
  not(guarded) or (caller and keyCount > 0 and keyCount == boundCount and checked)

pure def lawCheckScopedDeletion(caller: bool, keyCount: int, boundCount: int, checked: bool): bool =
  (checkMemberDeletion(true, true, true, true, keyCount) implies
    (scopedDeletion(true, caller, keyCount, boundCount, checked) == (caller and keyCount == boundCount and checked))) and
  scopedDeletion(true, true, 2, 2, true) and not(scopedDeletion(true, true, 2, 1, true)) and
  not(scopedDeletion(true, false, 2, 2, true)) and not(scopedDeletion(true, true, 2, 2, false))

pure def addedAccess(anonymousDenied: bool, membersOnly: bool): bool =
  not(anonymousDenied) or membersOnly

pure def lawKeepAddedActionPrivate(anonymousDenied: bool, membersOnly: bool): bool =
  (anonymousDenied and addedAccess(anonymousDenied, membersOnly) implies membersOnly) and
  addedAccess(true, true) and addedAccess(false, false)

pure def offerSessionRoutes(firstWorker: bool, shared: bool, restricted: bool, routes: int, distinct: bool): bool =
  firstWorker and shared and restricted and 2 <= routes and routes <= 12 and distinct

pure def lawSessionRoutesUsePlan(firstWorker: bool, shared: bool, restricted: bool, routes: int, distinct: bool): bool =
  (offerSessionRoutes(firstWorker, shared, restricted, routes, distinct) implies
    (firstWorker and shared and restricted and 2 <= routes and routes <= 12 and distinct)) and
  offerSessionRoutes(true, true, true, 4, true) and not(offerSessionRoutes(false, true, true, 4, true))

pure def sessionBatchWidth(left: int): int =
  if (left > 12) 8 else left

pure def lawHandlerGroupsFit(left: int): bool =
  (left >= 2 implies (2 <= sessionBatchWidth(left) and sessionBatchWidth(left) <= 12 and
    (left == sessionBatchWidth(left) or left - sessionBatchWidth(left) >= 2))) and
  sessionBatchWidth(12) == 12 and sessionBatchWidth(13) == 8 and sessionBatchWidth(5) == 5

pure def focusHandlerGroup(groups: int, whole: bool, position: int): bool =
  groups > 1 and not(whole) and 0 <= position and position < groups

pure def lawGuideOnlyPendingGroup(groups: int, whole: bool, position: int): bool =
  (focusHandlerGroup(groups, whole, position) implies
    (groups > 1 and not(whole) and 0 <= position and position < groups)) and
  focusHandlerGroup(128, false, 127) and not(focusHandlerGroup(2, true, 0)) and
  not(focusHandlerGroup(1, false, 0)) and not(focusHandlerGroup(2, false, 2))

pure def groupedRoutesReady(groups: int, files: int, routes: int, exported: int, characters: int): bool =
  2 <= groups and groups == files and routes > 0 and routes == exported and 0 < characters and characters <= 32000

pure def lawLinkAllHandlerGroups(groups: int, files: int, routes: int, exported: int, characters: int): bool =
  (groupedRoutesReady(groups, files, routes, exported, characters) implies
    (groups == files and routes == exported and 0 < characters and characters <= 32000)) and
  groupedRoutesReady(128, 128, 1024, 1024, 18000) and
  not(groupedRoutesReady(128, 127, 1024, 1024, 18000)) and
  not(groupedRoutesReady(128, 128, 1024, 1023, 18000)) and
  not(groupedRoutesReady(128, 128, 1024, 1024, 32001))

pure def resumeHandlerGroup(fresh: bool, sameEntry: bool, samePlan: bool, done: int, groups: int): bool =
  fresh and sameEntry and samePlan and 0 < done and done < groups

pure def lawOnlyResumePendingHandlers(fresh: bool, sameEntry: bool, samePlan: bool, done: int, groups: int): bool =
  (resumeHandlerGroup(fresh, sameEntry, samePlan, done, groups) implies
    (fresh and sameEntry and samePlan and 0 < done and done < groups)) and
  resumeHandlerGroup(true, true, true, 1, 2) and not(resumeHandlerGroup(true, false, true, 1, 2)) and
  not(resumeHandlerGroup(true, true, true, 2, 2))

pure def bindMemberActions(joins: int, sessions: int, lists: int, leaves: int, others: int): bool =
  joins == 1 and sessions == 1 and lists == 1 and (leaves == 0 or leaves == 1) and others == 0

pure def lawBindOnlyUnambiguousActions(joins: int, sessions: int, lists: int, leaves: int, others: int): bool =
  (bindMemberActions(joins, sessions, lists, leaves, others) implies
    (joins == 1 and sessions == 1 and lists == 1 and leaves <= 1 and others == 0)) and
  bindMemberActions(1, 1, 1, 0, 0) and bindMemberActions(1, 1, 1, 1, 0) and
  not(bindMemberActions(1, 2, 1, 1, 0)) and not(bindMemberActions(1, 1, 1, 0, 1))

pure def offerFileActions(fresh: bool, concrete: bool, pairs: int, reads: int, joins: int): bool =
  fresh and concrete and pairs == 1 and reads >= 3 and joins >= 1

pure def lawFileActionsNeedPublicRead(fresh: bool, concrete: bool, pairs: int, reads: int, joins: int): bool =
  (offerFileActions(fresh, concrete, pairs, reads, joins) implies
    (fresh and concrete and pairs == 1 and reads >= 3 and joins >= 1)) and
  offerFileActions(true, true, 1, 3, 1) and not(offerFileActions(true, true, 1, 2, 1))

pure def standardFileWorkflow(required: bool, optional: bool, directory: bool, reads: int, creates: int): bool =
  required and optional and reads == creates and (directory or reads > 0)

pure def lawStandardFileWorkflowNeedsApprovedActions(required: bool, optional: bool, directory: bool, reads: int, creates: int): bool =
  (standardFileWorkflow(required, optional, directory, reads, creates) implies
    (required and optional and reads == creates and (directory or creates > 0))) and
  standardFileWorkflow(true, true, true, 0, 0) and standardFileWorkflow(true, true, false, 1, 1) and
  not(standardFileWorkflow(true, true, false, 1, 0)) and not(standardFileWorkflow(false, true, true, 0, 0)) and
  not(standardFileWorkflow(true, false, true, 0, 0))

pure def offerWorkflow(fresh: bool, simple: bool, reads: int, creates: int, actions: int): bool =
  fresh and simple and reads >= 2 and creates >= 2 and actions > 0

pure def lawWorkflowNeedsActions(fresh: bool, simple: bool, reads: int, creates: int, actions: int): bool =
  (offerWorkflow(fresh, simple, reads, creates, actions) implies
    (fresh and simple and reads > 1 and creates > 1 and actions > 0)) and
  offerWorkflow(true, true, 2, 2, 1) and not(offerWorkflow(true, true, 2, 2, 0))

pure def permitsTransition(actor: str, owner: bool, hasAssignee: bool, mine: bool, expected: bool): bool =
  expected and ((actor == "owner" and owner) or
    (actor == "claim" and not(owner) and not(hasAssignee)) or
    (actor == "assignee" and not(owner) and hasAssignee and mine))

pure def lawTransitionKeepsAuthor(actor: str, owner: bool, hasAssignee: bool, mine: bool, expected: bool): bool =
  (permitsTransition(actor, owner, hasAssignee, mine, expected) implies
    (expected and (owner iff actor == "owner") and
     (actor == "claim" implies not(hasAssignee)) and
     (actor == "assignee" implies (hasAssignee and mine)))) and
  permitsTransition("owner", true, true, false, true) and
  permitsTransition("claim", false, false, false, true) and
  permitsTransition("assignee", false, true, true, true) and
  not(permitsTransition("claim", false, true, false, true))

pure def returnsToClaim(hasAssignee: bool, actor: str, expected: bool): bool =
  hasAssignee and actor == "claim" and expected

pure def lawNoClaimWhileAssigned(hasAssignee: bool, actor: str, expected: bool): bool =
  (returnsToClaim(hasAssignee, actor, expected) implies
    not(permitsTransition(actor, false, hasAssignee, false, expected))) and
  returnsToClaim(true, "claim", true) and not(returnsToClaim(false, "claim", true)) and
  not(returnsToClaim(true, "owner", true)) and not(returnsToClaim(true, "claim", false))

pure def modelMemberData(managed: bool, allKnown: bool, lists: int, changes: int, mapped: int, total: int): bool =
  managed and allKnown and 1 <= lists and lists <= 5 and changes > 0 and mapped == total

pure def lawOnlyCompleteDataModels(managed: bool, allKnown: bool, lists: int, changes: int, mapped: int, total: int): bool =
  (modelMemberData(managed, allKnown, lists, changes, mapped, total) implies
    (managed and allKnown and 1 <= lists and lists <= 5 and changes > 0 and mapped == total)) and
  modelMemberData(true, true, 2, 3, 10, 10) and not(modelMemberData(true, true, 2, 3, 9, 10))

pure def useMemberLabel(isText: bool, displayName: bool, visibleRole: bool, perRole: bool, entered: bool): bool =
  isText and (displayName or (visibleRole and perRole and not(entered)))

pure def lawKeepTheSignedInName(isText: bool, displayName: bool, visibleRole: bool, perRole: bool, entered: bool): bool =
  (useMemberLabel(isText, displayName, visibleRole, perRole, entered) implies
    (isText and (displayName or (visibleRole and perRole and not(entered))))) and
  useMemberLabel(true, false, true, true, false) and not(useMemberLabel(true, false, true, true, true)) and
  not(useMemberLabel(true, false, true, false, false)) and useMemberLabel(true, true, false, false, true)

pure def fieldRange(low: int, high: int, stated: int, matched: int): bool =
  low <= high and stated == matched

pure def lawKeepBothFieldLimits(low: int, high: int, stated: int, matched: int): bool =
  (fieldRange(low, high, stated, matched) implies (low <= high and stated == matched)) and
  fieldRange(1, 99, 2, 2) and not(fieldRange(1, 99, 2, 1)) and not(fieldRange(99, 1, 2, 2))

pure def measureRecords(counting: bool, source: bool, numeric: bool, needsSum: bool): bool =
  source and (if (counting) not(needsSum) else needsSum and numeric)

pure def lawAggregateOnlyBoundFields(counting: bool, source: bool, numeric: bool, needsSum: bool): bool =
  (measureRecords(counting, source, numeric, needsSum) implies
    (source and (counting or numeric) and (needsSum != counting))) and
  measureRecords(false, true, true, true) and not(measureRecords(false, true, false, true)) and
  measureRecords(true, true, false, false) and not(measureRecords(true, true, true, true)) and
  not(measureRecords(false, true, true, false))

pure def useWholeListTitle(changes: bool, initial: bool, collection: bool): bool =
  changes and initial and collection

pure def lawNameAllVisibleStages(changes: bool, initial: bool, collection: bool): bool =
  (useWholeListTitle(changes, initial, collection) iff (changes and initial and collection)) and
  useWholeListTitle(true, true, true) and not(useWholeListTitle(false, true, true)) and
  not(useWholeListTitle(true, false, true)) and not(useWholeListTitle(true, true, false))

pure def omitCopiedTextRange(first: bool, attached: bool, requested: bool, numeric: bool): bool =
  first and not(attached) and not(requested) and numeric

pure def lawKeepLimitsInTheirUnits(first: bool, attached: bool, requested: bool, numeric: bool): bool =
  (omitCopiedTextRange(first, attached, requested, numeric) iff
    (first and not(attached) and not(requested) and numeric)) and
  omitCopiedTextRange(true, false, false, true) and not(omitCopiedTextRange(true, true, false, true)) and
  not(omitCopiedTextRange(true, false, true, true)) and not(omitCopiedTextRange(false, false, false, true))

pure def memberResponse(nested: bool, signedIn: bool, creates: bool, discussed: bool): bool =
  nested and signedIn and creates and discussed

pure def lawReplyNeedsAParent(nested: bool, signedIn: bool, creates: bool, discussed: bool): bool =
  (memberResponse(nested, signedIn, creates, discussed) iff
    (nested and signedIn and creates and discussed)) and
  memberResponse(true, true, true, true) and not(memberResponse(true, false, true, true)) and
  not(memberResponse(false, true, true, true))

pure def connectListDiscussion(lists: int, matches: int, removals: int, exact: bool): bool =
  lists == 1 and matches == 1 and removals == 0 and exact

pure def lawKeepRepliesOnTheirList(lists: int, matches: int, removals: int, exact: bool): bool =
  (connectListDiscussion(lists, matches, removals, exact) implies
    (lists == 1 and matches == 1 and removals == 0 and exact)) and
  connectListDiscussion(1, 1, 0, true) and not(connectListDiscussion(2, 1, 0, true)) and
  not(connectListDiscussion(1, 2, 0, true)) and not(connectListDiscussion(1, 1, 1, true)) and
  not(connectListDiscussion(1, 1, 0, false))

pure def offerListUpdates(requested: bool, lists: int, readable: bool, unrelated: bool): bool =
  requested and lists == 1 and readable and not(unrelated)

pure def lawNoImplicitListRefresh(requested: bool, lists: int, readable: bool, unrelated: bool): bool =
  (offerListUpdates(requested, lists, readable, unrelated) iff
    (requested and lists == 1 and readable and not(unrelated))) and
  offerListUpdates(true, 1, true, false) and not(offerListUpdates(true, 1, false, false)) and
  not(offerListUpdates(true, 2, true, false)) and not(offerListUpdates(true, 1, true, true))

pure def recordSequence(count: int, firstClaim: bool, claims: int, finalAuthor: bool, credited: bool): bool =
  if (count == 0) not(credited) else
    count <= 12 and firstClaim and claims == 1 and (not(credited) or (count >= 2 and finalAuthor))

pure def lawReportOnlyAcceptedAssignments(count: int, firstClaim: bool, claims: int, finalAuthor: bool, credited: bool): bool =
  (credited and recordSequence(count, firstClaim, claims, finalAuthor, credited) implies
    (firstClaim and claims == 1 and count >= 2 and finalAuthor)) and
  recordSequence(3, true, 1, true, true) and not(recordSequence(3, true, 2, true, true)) and
  not(recordSequence(3, true, 1, false, true)) and not(recordSequence(0, false, 0, false, true))

pure def bindSequence(steps: int, controls: int, states: int, needsNotes: int, notes: int): bool =
  steps == controls and states == steps + 1 and needsNotes == notes

pure def lawBindActionToDistinctState(steps: int, controls: int, states: int, needsNotes: int, notes: int): bool =
  (bindSequence(steps, controls, states, needsNotes, notes) implies
    (steps == controls and states == steps + 1 and needsNotes == notes)) and
  bindSequence(3, 3, 4, 1, 1) and not(bindSequence(3, 3, 3, 1, 1)) and not(bindSequence(3, 3, 4, 1, 0))

pure def actionNames(steps: int, labels: int, longestState: int): bool =
  labels == steps + 1 and longestState > 0 and longestState <= 4

pure def lawDistinguishCreateAndChange(steps: int, labels: int, longestState: int): bool =
  (actionNames(steps, labels, longestState) implies (labels > steps and longestState <= 4)) and
  actionNames(3, 4, 1) and actionNames(0, 1, 1) and not(actionNames(3, 3, 1)) and not(actionNames(2, 3, 7))

pure def showNoteLabel(required: bool, provided: bool, mentionsLimit: bool): bool =
  required == provided and not(mentionsLimit)

pure def lawUseANoteNameWithoutInventingLimits(required: bool, provided: bool, mentionsLimit: bool): bool =
  (showNoteLabel(required, provided, mentionsLimit) implies (required == provided and not(mentionsLimit))) and
  showNoteLabel(true, true, false) and not(showNoteLabel(true, true, true)) and not(showNoteLabel(true, false, false))

pure def changeWrite(managed: bool, guarded: bool, linked: bool, observes: bool): bool =
  not(managed) or (guarded and linked and observes)

pure def lawKeepTheStateGuardInTheWrite(managed: bool, guarded: bool, linked: bool, observes: bool): bool =
  (changeWrite(managed, guarded, linked, observes) iff (not(managed) or (guarded and linked and observes))) and
  changeWrite(true, true, true, true) and not(changeWrite(true, false, true, true)) and
  not(changeWrite(true, true, false, true)) and not(changeWrite(true, true, true, false))

pure def stageWorkflow(planned: int, mapped: int, distinct: int, matches: bool, reached: int, actions: int): bool =
  planned == mapped and mapped == distinct and matches and actions > 0 and reached == actions

pure def lawWorkflowCoversApprovedActions(planned: int, mapped: int, distinct: int, matches: bool, reached: int, actions: int): bool =
  (stageWorkflow(planned, mapped, distinct, matches, reached, actions) implies
    (planned == distinct and planned == mapped and matches and actions > 0 and reached == actions)) and
  stageWorkflow(7, 7, 7, true, 2, 2) and not(stageWorkflow(7, 7, 6, true, 2, 2)) and
  not(stageWorkflow(7, 7, 7, true, 1, 2))

pure def rejectServiceAssumption(invalidResult: bool, conflict: bool, randomDraw: bool, blindUpdate: bool): bool =
  invalidResult or (conflict and randomDraw and blindUpdate)

pure def lawEnforceServiceContract(invalidResult: bool, conflict: bool, randomDraw: bool, blindUpdate: bool): bool =
  (rejectServiceAssumption(invalidResult, conflict, randomDraw, blindUpdate) iff
    (invalidResult or (conflict and randomDraw and blindUpdate))) and
  rejectServiceAssumption(true, false, false, false) and rejectServiceAssumption(false, true, true, true) and
  not(rejectServiceAssumption(false, true, false, false))

pure def offerPersonalFile(parameters: int, reads: int, writes: int, supported: bool): bool =
  parameters >= 0 and parameters <= 1 and reads == 1 and writes == 1 and supported

pure def lawPersonalFilePairsMethods(parameters: int, reads: int, writes: int, supported: bool): bool =
  (offerPersonalFile(parameters, reads, writes, supported) implies
    (parameters <= 1 and reads == 1 and writes == 1 and supported)) and
  offerPersonalFile(0, 1, 1, true) and offerPersonalFile(1, 1, 1, true) and
  not(offerPersonalFile(1, 1, 2, true)) and not(offerPersonalFile(2, 1, 1, true))

pure def fileChoicesAgree(methods: int, selected: int, prior: int, privatePrior: int): bool =
  selected + privatePrior == 0 or (methods == selected and prior == privatePrior)

pure def lawFileScopeCoversRoute(methods: int, selected: int, prior: int, privatePrior: int): bool =
  ((methods >= selected and selected >= 0 and prior >= privatePrior and privatePrior >= 0 and
    fileChoicesAgree(methods, selected, prior, privatePrior)) implies
    ((selected == 0 and privatePrior == 0) or (methods == selected and prior == privatePrior))) and
  fileChoicesAgree(2, 2, 0, 0) and fileChoicesAgree(1, 1, 1, 1) and
  not(fileChoicesAgree(1, 1, 1, 0)) and not(fileChoicesAgree(2, 1, 0, 0))

pure def handlerPaths(branch: bool, first: str, second: str): str =
  if (not(branch)) (if (first == "next") second else first)
  else if (first == "empty" or second == "empty") "empty"
  else if (first == "reply" and second == "reply") "reply"
  else "next"

pure def lawReplyOnBothPaths(first: str, second: str): bool =
  ((handlerPaths(true, first, second) == "reply") iff (first == "reply" and second == "reply")) and
  handlerPaths(false, "next", second) == second and
  handlerPaths(false, "empty", second) == "empty" and
  handlerPaths(false, "reply", second) == "reply" and
  handlerPaths(false, handlerPaths(true, "next", "reply"), "reply") == "reply" and
  handlerPaths(false, handlerPaths(true, "empty", "reply"), "reply") == "empty"

pure def sessionHandlersComplete(planned: int, provided: int, matches: bool, parses: bool): bool =
  2 <= planned and planned <= 12 and planned == provided and matches and parses

pure def lawRequireAllHandlers(planned: int, provided: int, matches: bool, parses: bool): bool =
  (sessionHandlersComplete(planned, provided, matches, parses) implies
    (2 <= planned and planned <= 12 and planned == provided and matches and parses)) and
  sessionHandlersComplete(3, 3, true, true) and not(sessionHandlersComplete(3, 2, true, true))

pure def offerImportExtension(review: bool, code: str, atSpecifier: bool, sourceCount: int, unique: bool): bool =
  sourceCount == 1 and unique and (review or (atSpecifier and (code == "TS2834" or code == "TS2835")))

pure def lawRepairOnlyResolvedImports(review: bool, code: str, atSpecifier: bool, sourceCount: int, unique: bool): bool =
  (offerImportExtension(review, code, atSpecifier, sourceCount, unique) implies
    (sourceCount == 1 and unique and (review or (atSpecifier and (code == "TS2834" or code == "TS2835"))))) and
  offerImportExtension(true, "", false, 1, true) and offerImportExtension(false, "TS2835", true, 1, true) and
  not(offerImportExtension(false, "TS2835", false, 1, true)) and not(offerImportExtension(true, "", false, 2, true))

pure def offerSubmitRead(code: str, sameField: bool, oneForm: bool, controls: int, textOnly: bool): bool =
  (code == "TS2551" or code == "TS2339" or code == "TS2345") and
  sameField and oneForm and controls == 1 and textOnly

pure def lawSubmitReadUsesNamedControl(code: str, sameField: bool, oneForm: bool, controls: int, textOnly: bool): bool =
  (offerSubmitRead(code, sameField, oneForm, controls, textOnly) implies
    (sameField and oneForm and controls == 1 and textOnly and
     (code == "TS2551" or code == "TS2339" or code == "TS2345"))) and
  offerSubmitRead("TS2551", true, true, 1, true) and
  not(offerSubmitRead("TS2339", true, true, 2, true)) and
  not(offerSubmitRead("TS2345", true, true, 1, false))

pure def offerLiteralField(exact: bool, bound: bool, declarations: int, absent: bool,
    records: int, provided: int, primitives: int): bool =
  exact and bound and declarations == 1 and absent and
  records > 0 and records == provided and primitives == 1

pure def lawOnlyDeclareObservedFields(exact: bool, bound: bool, declarations: int, absent: bool,
    records: int, provided: int, primitives: int): bool =
  (offerLiteralField(exact, bound, declarations, absent, records, provided, primitives) implies
    (exact and bound and declarations == 1 and absent and records > 0 and
      provided == records and primitives == 1)) and
  offerLiteralField(true, true, 1, true, 2, 2, 1) and
  not(offerLiteralField(true, true, 1, true, 2, 1, 1)) and
  not(offerLiteralField(true, true, 1, true, 2, 2, 2)) and
  not(offerLiteralField(true, false, 1, true, 2, 2, 1))

pure def suggestFieldRepair(screen: bool, located: bool, distinct: bool, typedRead: bool, matchedState: bool): bool =
  screen and located and distinct and (typedRead or matchedState)

pure def lawFieldRepairNeedsLocation(screen: bool, located: bool, distinct: bool, typedRead: bool, matchedState: bool): bool =
  (suggestFieldRepair(screen, located, distinct, typedRead, matchedState) implies
    (screen and located and distinct and (typedRead or matchedState))) and
  suggestFieldRepair(true, true, true, true, false) and suggestFieldRepair(true, true, true, false, true) and
  not(suggestFieldRepair(true, false, true, true, true)) and not(suggestFieldRepair(true, true, false, true, true))

pure def offerClaimRecovery(consoleFailure: bool, expectsConflict: bool, submits: int, refreshes: bool, visibleError: bool, hasGuard: bool): bool =
  consoleFailure and expectsConflict and submits == 1 and refreshes and visibleError and hasGuard

pure def lawRecoverOnlyExpectedConflicts(consoleFailure: bool, expectsConflict: bool, submits: int, refreshes: bool, visibleError: bool, hasGuard: bool): bool =
  (offerClaimRecovery(consoleFailure, expectsConflict, submits, refreshes, visibleError, hasGuard) implies
    (consoleFailure and expectsConflict and submits == 1 and refreshes and visibleError and hasGuard)) and
  offerClaimRecovery(true, true, 1, true, true, true) and
  not(offerClaimRecovery(true, false, 1, true, true, true)) and
  not(offerClaimRecovery(true, true, 2, true, true, true))

pure def offerSharedLoader(code: str, screen: bool, sameCall: bool, isolated: bool, parses: bool): bool =
  (code == "TS2304" or code == "TS2552") and screen and sameCall and isolated and parses

pure def lawLoaderKeepsCalls(code: str, screen: bool, sameCall: bool, isolated: bool, parses: bool): bool =
  (offerSharedLoader(code, screen, sameCall, isolated, parses) implies
    ((code == "TS2304" or code == "TS2552") and screen and sameCall and isolated and parses)) and
  offerSharedLoader("TS2552", true, true, true, true) and not(offerSharedLoader("TS2304", true, false, true, true))

pure def keepDelayedRoute(limited: int, waits: bool, forwards: bool, unique: bool): bool =
  limited == 1 and waits and forwards and unique

pure def lawKeepDelayedRouteChecks(limited: int, waits: bool, forwards: bool, unique: bool): bool =
  (keepDelayedRoute(limited, waits, forwards, unique) iff
    (limited == 1 and waits and forwards and unique)) and
  keepDelayedRoute(1, true, true, true) and not(keepDelayedRoute(2, true, true, true)) and
  not(keepDelayedRoute(1, false, true, true)) and not(keepDelayedRoute(1, true, false, true)) and
  not(keepDelayedRoute(1, true, true, false))

pure def offerDirectCases(errorKind: str, matches: bool, calls: int, references: int): bool =
  errorKind == "name" and matches and 0 < calls and calls <= 12 and calls == references

pure def lawStandaloneCasesKeepCallbacks(errorKind: str, matches: bool, calls: int, references: int): bool =
  (offerDirectCases(errorKind, matches, calls, references) implies
    (errorKind == "name" and matches and 0 < calls and calls <= 12 and calls == references)) and
  offerDirectCases("name", true, 2, 2) and not(offerDirectCases("name", true, 2, 3))

pure def mayRepeatRead(fill: int, read: int): bool =
  fill >= 0 and read > fill

pure def lawVisibleReadFollowsFill(fill: int, read: int): bool =
  (mayRepeatRead(fill, read) implies (fill >= 0 and read > fill)) and
  mayRepeatRead(0, 1) and not(mayRepeatRead(1, 1)) and not(mayRepeatRead(1, 0))

pure def mayObserveInput(reviewingVisitor: bool, inputs: int, choice: int): bool =
  reviewingVisitor and inputs <= 6 and 1 <= choice and choice <= inputs

pure def lawObserveOnlySubmittedInput(reviewingVisitor: bool, inputs: int, choice: int): bool =
  (mayObserveInput(reviewingVisitor, inputs, choice) implies
    (reviewingVisitor and choice >= 1 and choice <= inputs and 1 <= inputs and inputs <= 6)) and
  mayObserveInput(true, 1, 1) and mayObserveInput(true, 6, 6) and not(mayObserveInput(false, 1, 1))

pure def lawReviewMissingVisitor(shared: bool, standalone: bool, mentionsOpen: bool, retrying: bool): bool =
  (revisitSharing(shared, standalone, mentionsOpen, retrying) implies
    (shared and standalone and not(mentionsOpen) and not(retrying))) and
  revisitSharing(true, true, false, false)

pure def mayAddJourneySteps(remaining: int, planned: int, responses: int, otherPage: bool): bool =
  remaining > 0 and remaining < planned and responses == remaining and otherPage

pure def lawPreserveJourneyOutcomes(remaining: int, planned: int, responses: int, otherPage: bool): bool =
  (mayAddJourneySteps(remaining, planned, responses, otherPage) implies
    (0 < responses and responses < planned and responses == remaining and otherPage)) and
  mayAddJourneySteps(1, 2, 1, true) and
  not(mayAddJourneySteps(2, 3, 1, true)) and
  not(mayAddJourneySteps(1, 2, 1, false))

pure def revisitRequest(standalone: bool, relative: bool, retrying: bool): bool =
  standalone and relative and not(retrying)

pure def lawReviewRelativeRequest(standalone: bool, relative: bool, retrying: bool): bool =
  (revisitRequest(standalone, relative, retrying) implies (standalone and relative and not(retrying))) and
  revisitRequest(true, true, false)

pure def revisitRow(consumedWrite: bool, returnsRow: bool, retrying: bool): bool =
  consumedWrite and not(returnsRow) and not(retrying)

pure def lawReviewSavedRow(consumedWrite: bool, returnsRow: bool, retrying: bool): bool =
  (revisitRow(consumedWrite, returnsRow, retrying) implies (consumedWrite and not(returnsRow) and not(retrying))) and
    revisitRow(true, false, false)

pure def mayReturnColumns(matches: int, columns: int, distinctNames: int): bool =
  matches == 1 and columns > 0 and columns <= 32 and columns == distinctNames

pure def lawReturnedColumnsStayOnOneWrite(matches: int, columns: int, distinctNames: int): bool =
  (mayReturnColumns(matches, columns, distinctNames) implies
    (matches == 1 and distinctNames == columns and 1 <= columns and columns <= 32)) and
  mayReturnColumns(1, 1, 1) and mayReturnColumns(1, 32, 32)

pure def reviewBindings(path: str, preparedWithDB: bool, chained: bool): bool =
  path == "server/index.mjs" and preparedWithDB and chained

pure def lawReviewOnlyChainedBindings(path: str, preparedWithDB: bool, chained: bool): bool =
  (reviewBindings(path, preparedWithDB, chained) implies
    (path == "server/index.mjs" and preparedWithDB and chained)) and
  reviewBindings("server/index.mjs", true, true) and not(reviewBindings("server/check.mjs", true, true))

pure def reviewRouteLabel(path: str, route: bool, repeated: bool): bool =
  path == "server/index.mjs" and route and repeated

pure def lawRouteLabelsWithinSwitch(path: str, route: bool, repeated: bool): bool =
  (reviewRouteLabel(path, route, repeated) implies
    (path == "server/index.mjs" and route and repeated)) and
  reviewRouteLabel("server/index.mjs", true, true) and
  not(reviewRouteLabel("server/check.mjs", true, true)) and
  not(reviewRouteLabel("server/index.mjs", true, false))

pure def offerMethodRoutes(path: str, cases: int, paths: int, pairs: int): bool =
  path == "server/index.mjs" and cases <= 12 and 0 < paths and paths < cases and cases == pairs

pure def lawRouteEditsKeepDistinctMethods(path: str, cases: int, paths: int, pairs: int): bool =
  (offerMethodRoutes(path, cases, paths, pairs) implies
    (path == "server/index.mjs" and 1 < cases and cases <= 12 and paths < cases and cases == pairs)) and
  offerMethodRoutes("server/index.mjs", 2, 1, 2) and not(offerMethodRoutes("server/index.mjs", 2, 1, 1))

pure def offerMemberScreen(fresh: bool, server: bool, routes: int, mapped: int, complete: bool): bool =
  fresh and server and routes == 5 and mapped == routes and complete

pure def lawMemberScreenCoversService(fresh: bool, server: bool, routes: int, mapped: int, complete: bool): bool =
  (offerMemberScreen(fresh, server, routes, mapped, complete) implies
    (fresh and server and routes == mapped and complete)) and
  offerMemberScreen(true, true, 5, 5, true) and not(offerMemberScreen(true, true, 6, 5, true)) and
  not(offerMemberScreen(false, true, 5, 5, true)) and not(offerMemberScreen(true, true, 5, 5, false))

pure def inspectNewModule(part: ApplicationPart, path: str, staged: bool, retrying: bool): bool =
  not(staged) and not(retrying) and
    ((part == AppBackend and path == "server/index.mjs") or
      (part == AppJourney and path == "server/check.mjs"))

pure def lawCheckFreshJavaScriptOnce(part: ApplicationPart, path: str, staged: bool, retrying: bool): bool =
  (inspectNewModule(part, path, staged, retrying) implies
    (not(staged) and not(retrying) and (part == AppBackend or part == AppJourney))) and
  inspectNewModule(AppBackend, "server/index.mjs", false, false) and
  inspectNewModule(AppJourney, "server/check.mjs", false, false) and
  not(inspectNewModule(AppJourney, "server/index.mjs", false, false))

pure def checkNextDraft(single: bool, conflict: bool): bool = single and not(conflict)

pure def lawHoldOrdinarySave(single: bool, conflict: bool): bool =
  (checkNextDraft(single, conflict) iff (single and not(conflict)))

pure def protectSubmittedDraft(covered: bool, inputs: int, writes: int, controlled: bool, guarded: bool, parsed: bool): bool =
  covered and inputs == 1 and writes == 1 and controlled and not(guarded) and parsed

pure def lawPreserveNewTyping(covered: bool, inputs: int, writes: int, controlled: bool, guarded: bool, parsed: bool): bool =
  (protectSubmittedDraft(covered, inputs, writes, controlled, guarded, parsed) implies
    (covered and inputs == 1 and writes == 1 and controlled and not(guarded) and parsed)) and
  protectSubmittedDraft(true, 1, 1, true, false, true) and not(protectSubmittedDraft(true, 1, 2, true, false, true)) and
  not(protectSubmittedDraft(true, 1, 1, true, true, true))

pure def offerMountedForm(publicList: bool, forms: int, guarded: bool, initialized: bool, parsed: bool): bool =
  publicList and forms == 1 and guarded and initialized and parsed

pure def lawKeepGuardedForm(publicList: bool, forms: int, guarded: bool, initialized: bool, parsed: bool): bool =
  (offerMountedForm(publicList, forms, guarded, initialized, parsed) implies
    (publicList and forms == 1 and guarded and initialized and parsed)) and
  offerMountedForm(true, 1, true, true, true) and not(offerMountedForm(false, 1, true, true, true)) and
  not(offerMountedForm(true, 1, false, true, true)) and not(offerMountedForm(true, 2, true, true, true))

pure def inspectNewScreen(part: ApplicationPart, path: str, staged: bool, retrying: bool): bool =
  part == AppInterface and path == "src/App.tsx" and not(staged) and not(retrying)

pure def lawCheckFreshScreenOnce(part: ApplicationPart, path: str, staged: bool, retrying: bool): bool =
  (inspectNewScreen(part, path, staged, retrying) implies
    (part == AppInterface and path == "src/App.tsx" and not(staged) and not(retrying))) and
  inspectNewScreen(AppInterface, "src/App.tsx", false, false) and
  not(inspectNewScreen(AppInterface, "src/App.tsx", false, true)) and
  not(inspectNewScreen(AppInterface, "src/App.tsx", true, false))

pure def quoteNewSelectors(firstEntry: bool, broken: bool, found: int, confirmed: int): bool =
  firstEntry and broken and found > 0 and found == confirmed

pure def lawOnlyQuoteSelectorArguments(firstEntry: bool, broken: bool, found: int, confirmed: int): bool =
  (quoteNewSelectors(firstEntry, broken, found, confirmed) implies
    (firstEntry and broken and found > 0 and found == confirmed)) and
  quoteNewSelectors(true, true, 4, 4) and not(quoteNewSelectors(true, true, 2, 1)) and
  not(quoteNewSelectors(false, true, 1, 1)) and not(quoteNewSelectors(true, false, 1, 1))

pure def repeatingJourney(part: ApplicationPart, newFile: bool, waits: int): bool =
  part == AppJourney and newFile and waits >= 6

pure def lawOnlyRetryNewJourney(part: ApplicationPart, newFile: bool, waits: int): bool =
  (repeatingJourney(part, newFile, waits) implies (newFile and part == AppJourney and waits > 1)) and
    repeatingJourney(AppJourney, true, 6) and not(repeatingJourney(AppJourney, true, 5))

pure def applicationEntry(part: ApplicationPart, continuing: bool, staged: bool): str =
  if (continuing or part == AppReview or (part == AppBackend and staged)) ""
  else if (part == AppBackend) "server/index.mjs"
  else if (part == AppInterface) "src/App.tsx"
  else "server/check.mjs"

pure def lawEntryOnlyForMissingPart(part: ApplicationPart, continuing: bool, staged: bool): bool =
  (applicationEntry(part, continuing, staged) != "") ==
    (not(continuing) and part != AppReview and (part != AppBackend or not(staged)))

pure def draftComplete(needServer: bool, hasClient: bool, hasServer: bool, hasJourney: bool, hasChecks: bool): bool =
  hasClient and ((not(needServer) and not(hasServer) and not(hasJourney) and not(hasChecks)) or
    (nextApplicationPart(hasClient, hasServer, hasJourney) == AppReview and hasChecks))

pure def offerWorkerEnd(path: str, failedParse: bool, closesWorker: bool): bool =
  path == "server/index.mjs" and failedParse and closesWorker

pure def lawOnlyCloseWorkerExport(path: str, failedParse: bool, closesWorker: bool): bool =
  (offerWorkerEnd(path, failedParse, closesWorker) implies
    (path == "server/index.mjs" and failedParse and closesWorker)) and
  offerWorkerEnd("server/index.mjs", true, true) and not(offerWorkerEnd("server/index.mjs", false, true))

pure def offerCaseClosure(path: str, failedAt: int, nextLabel: int, blockEnd: int, apiCase: bool): bool =
  path == "server/index.mjs" and apiCase and failedAt > 0 and nextLabel == failedAt + 1 and blockEnd == nextLabel

pure def lawCloseOnlyPreviousCase(path: str, failedAt: int, nextLabel: int, blockEnd: int, apiCase: bool): bool =
  (offerCaseClosure(path, failedAt, nextLabel, blockEnd, apiCase) implies
    (path == "server/index.mjs" and apiCase and failedAt > 0 and blockEnd == failedAt + 1 and nextLabel == blockEnd)) and
  offerCaseClosure("server/index.mjs", 7, 8, 8, true) and
  not(offerCaseClosure("server/index.mjs", 7, 8, 6, true))

pure def needsInitialSchema(part: ApplicationPart, pending: bool, writesD1: bool, supplied: bool): bool =
  part == AppBackend and not(pending) and writesD1 and not(supplied)

pure def lawStageSchemaBeforeInterface(part: ApplicationPart, pending: bool, writesD1: bool, supplied: bool): bool =
  (needsInitialSchema(part, pending, writesD1, supplied) implies
    (part == AppBackend and not(pending) and writesD1 and not(supplied))) and
  needsInitialSchema(AppBackend, false, true, false) and
  not(needsInitialSchema(AppBackend, false, true, true))

pure def activePart(nextPart: ApplicationPart, writing: ApplicationPart, pending: bool): ApplicationPart =
  if (pending) writing else nextPart

pure def serverBuiltin(browser: bool, moduleName: str): bool =
  not(browser) and Set(
    "_http_agent", "_http_client", "_http_common", "_http_incoming", "_http_outgoing",
    "_http_server", "_tls_common", "_tls_wrap", "assert", "assert/strict", "async_hooks", "buffer",
    "child_process", "cluster", "console", "constants", "crypto", "dgram", "diagnostics_channel",
    "dns", "dns/promises", "domain", "events", "fs", "fs/promises", "http", "http2", "https",
    "inspector", "inspector/promises", "module", "net", "os", "path", "path/posix", "path/win32",
    "perf_hooks", "process", "punycode", "querystring", "readline", "readline/promises", "repl",
    "stream", "stream/consumers", "stream/promises", "stream/web", "string_decoder", "sys",
    "timers", "timers/promises", "tls", "trace_events", "tty", "url", "util", "util/types", "v8",
    "vm", "wasi", "worker_threads", "zlib"
  ).contains(moduleName)

pure def pendingModules(named: bool, unresolved: bool): bool =
  named or unresolved

pure def maySubmitDraft(complete: bool, firstServerBuild: bool, reviewing: bool, pending: bool): bool =
  complete and not(pending) and (not(firstServerBuild) or reviewing)

pure def lawResolveDraftImports(named: bool, unresolved: bool): bool =
  (named or unresolved) implies not(maySubmitDraft(true, true, true, pendingModules(named, unresolved)))

pure def lawFirstServerBuildNeedsReview(complete: bool, reviewing: bool, pending: bool): bool =
  maySubmitDraft(complete, true, reviewing, pending) implies (complete and reviewing and not(pending))

pure def moduleReviewed(unchanged: bool, shown: bool, prior: bool): bool =
  unchanged and (shown or prior)

pure def reviewComplete(total: int, reviewed: int): bool =
  total > 0 and reviewed == total

pure def reviewExistingBatch(committed: bool, repairing: bool, staged: int, promised: bool): bool =
  committed and staged > 0 and (not(repairing) or promised)

pure def batchDecision(outstanding: int, stalled: bool, total: int, seen: int): str =
  if (outstanding > 0) (if (stalled) "stop" else "write")
  else if (reviewComplete(total, seen)) "submit" else "review"

pure def lawFinishExistingBatch(committed: bool, repairing: bool, staged: int, promised: bool,
    outstanding: int, stalled: bool, seen: int): bool =
  (committed and staged > 0 and (promised or not(repairing)) implies
    reviewExistingBatch(committed, repairing, staged, promised)) and
  (batchDecision(outstanding, stalled, staged, seen) == "submit" implies
    (outstanding <= 0 and staged > 0 and seen == staged)) and
  batchDecision(1, false, 2, 2) == "write" and
  batchDecision(1, true, 2, 2) == "stop" and
  batchDecision(0, false, 2, 1) == "review" and
  batchDecision(0, false, 2, 2) == "submit"

pure def lawReviewCoversEveryModule(total: int, reviewed: int, shown: bool, prior: bool): bool =
  not(moduleReviewed(false, shown, prior)) and not(moduleReviewed(true, false, false)) and
    (reviewComplete(total, reviewed) implies (total > 0 and reviewed == total))

pure def lawFinishNamedModules(nextPart: ApplicationPart, writing: ApplicationPart, pending: bool): bool =
  if (pending) activePart(nextPart, writing, true) == writing and not(maySubmitDraft(true, true, true, true))
  else activePart(nextPart, writing, false) == nextPart

pure def lawServerDraftIncludesItsCheck(hasClient: bool, hasServer: bool, hasJourney: bool, hasChecks: bool): bool =
  draftComplete(true, hasClient, hasServer, hasJourney, hasChecks) implies (hasServer and hasJourney and hasChecks)
```

Only its agent hands it in, so a working thread whose agent was stopped is
not handed in. The agent leaves with it. The push identifies the organization, project,
thread branch and full Git commit. Checks must report on that same revision.
A push starts checks. A preview becomes available only after those checks
pass and Hosting confirms the preview for that revision. Results for an
earlier revision cannot unlock the current preview.

Chat shows the current step, with more steps available on demand. Review
links appear once the work settles. Build holds the detailed checks and
Design holds the preview. In Design, switching
between desktop, tablet and mobile widths keeps the same verified app
running. On narrow screens the tablet preview scrolls within the panel.
When Design places chat beside the preview, the conversation opens at the
latest message. Reading older messages scrolls only the transcript. It
keeps the composer and preview in place and never hides text behind the
composer. Narrow screens stack the preview and chat. Earlier failed attempts
remain readable as history, with current errors shown separately. When a
retry of the same request passes, keep the earlier failure in history even
after merging or preview expiry. Show a ready preview only while the
checked revision is live. After an automatic repair, keep the earlier
diagnoses together in a collapsed history under the reply. Ordinary
progress messages do not count as failed attempts.

**Undo** beside the last completed request compares that change against
the exact thread head, or main after merging. A builder confirms the
reversal before opening a new thread. Exports stay in Version History.
Undo and Restore from [History](../projects/) follow the same hand-in path. Git recomputes the reviewed tree against the expected
tip before creating the new branch. The thread runs the usual checks and
shows a preview for the new commit. It leaves conversations, approvals,
production, databases and secrets alone.

```quint
pure def canHandIn(t: Thread, by: Actor): bool =
  by == Agent and t.stage == Working and t.agents > 0 and t.subagents == 0 and t.commands == 0
pure def handIn(t: Thread, by: Actor): Thread = { ...t, stage: Review, agents: 0 }
```

### The person can close a thread without merging it, and everything under it stops

Any thread that was started and is not yet done can be closed, whatever it
waits for. A thread that is a task of a goal is closed the same way, and
[Goals and swarm](../swarm/index.md#story-give-a-goal-and-let-it-run)
counts it as dropped: it frees its place and releases the tasks that
depended on it.

In Chat a builder can choose "Close without merging" from the thread menu,
even if this is the only thread. The confirmation names the thread and
warns that closing it stops work and clears unsent drafts. Canceling or a
refusal keeps the draft. A confirmed close keeps the conversation in Done.
For a task managed by a goal, use Drop task instead.

```quint
pure def canDiscard(t: Thread, by: Actor): bool = by == Person and not(t.merging) and t.stage != Unstarted and t.stage != Done
pure def discard(t: Thread, by: Actor): Thread =
  { ...t, stage: Done, need: NoNeed, agents: 0, subagents: 0, commands: 0, checksFailed: false,
    setAside: false, draftAttachments: 0, draftBytes: 0 }
```

### Suspending the organization or deleting the project closes its working and waiting threads, and reinstating or restoring it starts nothing

VibeCloud closes each working or waiting thread as Close without merging
does, keeping its branch: it shows "Stopped: suspended" or "Stopped: project
deleted" in Done, its open questions and approvals end unanswered for
everyone they were sent to, and its machines are asleep. Deleting the
project also stops its goal. Both drop what would otherwise start by itself
later: a thread marked Checks failed stays ready for review with Try again,
which sends it back to work as steering does, and the checks no longer send
it back; a thread that waited for a free place waits for a member to start
it, and the project chat no longer starts it. So reinstating the
organization
([Identity](../identity/index.md#suspending-an-organization-stops-its-sessions-containers-and-cloud-boxes-and-nothing-new-starts-until-it-is-reinstated))
starts nothing, and neither does restoring the project, which brings its
threads back as they were left, the closed ones in Done with their branches
([Projects](../projects/index.md#an-owner-or-admin-deletes-an-active-project-which-stops-everything-it-runs-at-once-and-keeps-its-repository-its-data-and-its-mirror-setting)).

Once the project's retention period ends, the project's final purge also
erases each thread, including completed threads. Erase all turns, private
drafts, file contents, pending commands and saved replies together. Only
the thread's own project can order this. The thread stays unavailable after
a restart, a repeated request, or a late result from a job or another area.

```quint
type Halt = Suspended | Deleted

pure def canHalt(t: Thread, why: Halt, by: Actor): bool = by == VibeCloud
pure def halt(t: Thread, why: Halt, by: Actor): Thread =
  val closed =
    if (t.stage == Working or t.stage == Waiting)
      { ...t, stage: Done, need: NoNeed, agents: 0, subagents: 0, commands: 0, draftAttachments: 0, draftBytes: 0 }
    else t
  { ...closed, setAside: closed.setAside or closed.checksFailed or closed.stage == Unstarted,
    goals: if (why == Deleted) 0 else closed.goals }

pure def alwaysSetAsideWaitsForThePerson(t: Thread): bool =
  t.setAside implies (t.stage == Unstarted or t.checksFailed)

pure def sometimesChecksFailedSetAside(t: Thread): bool = t.setAside and t.checksFailed

pure val eval_witness_sometimesChecksFailedSetAside =
  (("startThread", Person), ("handIn", Agent), ("setRoom", false, ProjectChat), ("recordChecks", false, Checks),
   ("halt", Suspended, VibeCloud))
```

### A thread that is done stays done, and a started thread is never unstarted

```quint
pure def stepNeverGoesBack(before: Thread, after: Thread): bool =
  (before.stage == Done implies after.stage == Done) and
  (after.stage == Unstarted implies before.stage == Unstarted)
```

### A thread the person steered can be handed in for review

```quint
pure def sometimesSteeredThenHandedIn(t: Thread): bool = t.stage == Review and t.steers > 0

pure val eval_witness_sometimesSteeredThenHandedIn =
  (("startThread", Person), ("steer", Person), ("handIn", Agent))
```

## Story: See what is running

> As an owner, I want to see every agent, sub-agent and command running
> under a thread, and to stop any of them, so that nothing runs that I did
> not mean to run.

What is running is one list per project, opened from the "N running" button
that every project screen shows while anything runs. The Build view
names the first failed check and separates cancelled and skipped checks
from work still in progress. A blocked stage explains the prerequisite
and links back to the same conversation or build. A passing branch
still needs a merge and passing checks on main before publication.
For the current checked preview, Studio points to the merge in Build
or on GitHub for a mirrored project. If Studio cannot read check results
or hosting status, it offers to refresh the read without starting another
build, merge or publication.

### A thread has one agent at most

A thread has exactly one driver at a time. More workers under it are the
sub-agents its agent started, and work in parallel is separate threads.

```quint
pure def alwaysOneAgentAtMost(t: Thread): bool = t.agents <= 1
```

### The project chat puts an agent back once on a working thread whose agent ended by itself, never on one the person stopped

A thread whose agent the person stopped stays without one until the person
steers it, and none is put back while the project is paused. The
agent put back keeps the thread's place, and none is put back on a thread
whose starter has left. If it too ends by itself, the
thread waits on the person
([below](#a-working-thread-whose-agent-ends-by-itself-a-second-time-waits-on-the-person-to-try-again)).

```quint
pure def canAddAgent(t: Thread, by: Actor): bool =
  t.stage == Working and t.agents == 0 and not(t.stopped) and not(t.restarted) and by == ProjectChat and
    mayStartWork(t) and hasAStarter(t)
pure def addAgent(t: Thread, by: Actor): Thread = { ...t, agents: 1, restarted: true }
```

### A working thread whose agent ends by itself a second time waits on the person to try again

On screen it shows Stopped twice · Try again. Trying again is the person's
answer: it puts an agent on the thread, and the person can try again only
while the project has a free place. If that agent also ends by itself the
thread waits again. Steering, a
rebase or failed checks give the thread a fresh agent, which may again be
put back once.

```quint
pure def alwaysTryAgainAfterAnAgentWasPutBack(t: Thread): bool =
  t.need == Retry implies (t.restarted and t.agents == 0 and t.subagents == 0 and t.commands == 0)

pure def sometimesWaitingToTryAgain(t: Thread): bool = t.stage == Waiting and t.need == Retry

pure val eval_witness_sometimesWaitingToTryAgain =
  (("startThread", Person), ("stopAgent", Agent), ("addAgent", ProjectChat), ("stopAgent", Agent))
```

### Only the agent on a working thread starts sub-agents and commands

It starts none while the project is paused.

```quint
pure def canSpawnSubagent(t: Thread, by: Actor): bool =
  by == Agent and t.stage == Working and t.agents > 0 and mayStartWork(t)
pure def spawnSubagent(t: Thread, by: Actor): Thread = { ...t, subagents: t.subagents + 1 }

pure def canRunCommand(t: Thread, by: Actor): bool =
  by == Agent and t.stage == Working and t.agents > 0 and mayStartWork(t)
pure def runCommand(t: Thread, by: Actor): Thread = { ...t, commands: t.commands + 1 }
```

### Anything running can be stopped, and stopping the agent stops what it started

Whoever acts on the thread can stop a sub-agent or a command: the person
stops it, or it ends by itself and leaves the count the same way. The agent
is stopped by the person or ends by itself, and the thread records which. An
agent that ends by itself on a working thread after it was already put back
once leaves the thread waiting on the person to try again.

```quint
pure def canStopCommand(t: Thread): bool = t.commands > 0
pure def stopCommand(t: Thread): Thread = { ...t, commands: t.commands - 1 }

pure def canStopSubagent(t: Thread): bool = t.subagents > 0
pure def stopSubagent(t: Thread): Thread = { ...t, subagents: t.subagents - 1 }

pure def canStopAgent(t: Thread, by: Actor): bool = t.agents > 0 and (by == Person or by == Agent)
pure def stopAgent(t: Thread, by: Actor): Thread =
  if (by == Agent and t.stage == Working and t.restarted)
    { ...t, stage: Waiting, need: Retry, agents: 0, subagents: 0, commands: 0, stopped: false }
  else { ...t, agents: 0, subagents: 0, commands: 0, stopped: by == Person }
```

### A sub-agent or a command runs only under an agent

```quint
pure def alwaysRunsUnderAnAgent(t: Thread): bool = (t.subagents > 0 or t.commands > 0) implies t.agents > 0
```

### Nothing runs under a thread that is not started, ready for review or done

```quint
pure def alwaysOnlyOpenThreadsRun(t: Thread): bool =
  (t.stage == Unstarted or t.stage == Review or t.stage == Done) implies
    (t.agents == 0 and t.subagents == 0 and t.commands == 0)
```

### What is running is never counted below zero

Neither is how often a thread was steered or its checks failed.

```quint
pure def alwaysCountsAreNotNegative(t: Thread): bool =
  t.agents >= 0 and t.subagents >= 0 and t.commands >= 0 and t.steers >= 0 and t.failures >= 0
```

### An agent, a sub-agent and a command can run under one thread at once

```quint
pure def sometimesAllKindsRun(t: Thread): bool = t.agents == 1 and t.subagents >= 1 and t.commands >= 1

pure val eval_witness_sometimesAllKindsRun =
  (("chatStartThread", ProjectChat), ("runCommand", Agent), ("runCommand", Agent),
   ("stopCommand", Person), ("spawnSubagent", Agent))
```

### Everything under a working thread can be stopped while the thread stays open

```quint
pure def sometimesStoppedButOpen(t: Thread): bool = t.stage == Working and t.agents == 0

pure val eval_witness_sometimesStoppedButOpen =
  (("chatStartThread", ProjectChat), ("spawnSubagent", Agent), ("stopSubagent", Person),
   ("runCommand", Agent), ("stopAgent", Person))
```

## Story: Decide what waits on me

> As an owner, I want a thread to stop for me only when it has a question it
> cannot answer, needs an approval it may not give itself, or could not
> finish after a second try. I want checked work saved to develop automatically
> and control over which changes reach main for release.

A question from a thread's agent goes to the person who started the thread,
or whose message the project chat started it from; once that person has left
the organization or no longer builds there, to every builder until one
continues the thread
([below](#a-thread-whose-starter-left-waits-for-a-builder-to-continue-it-on-their-own-account)).
An approval goes to every
person who may give it, and the first answer settles it for all
([Messaging and approvals](../approvals/index.md#the-first-answer-settles-a-request-for-everyone-it-was-sent-to-and-nothing-settles-it-again)).
Below, the person is whoever answers.

When someone sends a brief or a design review to the agent, the sender
starts that thread. Studio keeps that identity with the accepted turn.
Delivery retries, reloading a workspace and a teammate changing the mode
leave the recipient unchanged. Only a successful continuation after the
starter leaves assigns a new starter. Waiting on you uses this identity
without adding it to the shared conversation.
A waiting thread belongs to its workspace and project. Two projects may
have the same thread identifier. Closing one leaves the other in its
recipient’s inbox. Replaying an older turn cannot bring back a closed
question or mark a waiting thread as running.

Integrating checked work into develop is automatic. Merging to main for
release is a separate decision in Build. While the project is paused
([below](#while-the-project-is-paused-nothing-new-starts-under-its-threads)),
a waiting thread shows Billing's one action for what holds it: raise the
cap, top up or, after a declined plan charge, Use another card
([Billing](../billing/index.md#a-declined-plan-charge-pauses-builds-and-previews-until-the-plan-is-paid-and-alerts-the-owners-and-billing-members)).

### A thread stops only for a question, an approval or a try again, and only the person's answer sends it back to work

Only its agent asks, for a question or an approval; a thread waits to try
again only when its agent stopped twice. Answering puts an agent on the
thread when none is left running, so the person answers only once the
project is no longer paused and the thread has a starter, and
tries again only when the project has a free place.

When a completed reply uses the last credit or reaches a cap, the builder
can still read that reply. Delivery rechecks the project, organization,
builder access and current turn. It cannot start another generation,
write to the repository or launch a build until spending is allowed again.

If a managed Build finishes generating files just as spending stops, keep
those files private to the waiting turn. Show the summary and let the
original builder choose Resume saved build once spending is allowed. A
top-up alone does not publish anything. Resuming answers that exact turn
without ordering another generation. Recheck the builder’s uninterrupted
membership, current seat, project, spending limits and Git base. A builder
who leaves and rejoins can still read the summary and send a new instruction.
Do not offer Resume on a different membership, even on an open conversation
or after a restart. Keep membership identifiers out of replies and updates.
A stale answer, a plain retry or a delayed approval cannot reuse the files or
start a new order. If the branch changed, require a fresh instruction.
A new instruction identifies the saved turn it replaces. A delayed message
cannot replace a newer turn. Previous files and preview marks stay behind.
Closing the thread discards the saved work. When the trial ends or
publication fails temporarily, keep eligible saved files under a fresh
confirmation, including a failure on the first attempt to publish. A
repeated attempt uses the same publication identity and Git base. A
verified push receipt recovers the existing commit. Only after the
failed editor is confirmed deleted without a receipt may a resumed
publication for that builder and project start another machine.
A machine provider’s explicit payment refusal closes an unfilled
reservation. A lost connection does not prove the machine was refused.
If the recorded commit is no longer the branch head, stop and request
fresh instructions instead of repeatedly offering the saved build.
A resume cannot include new text, a model change or attachments. If there
are draft files, keep them and ask the builder to remove them or send a
new instruction.

```quint
pure def canAsk(t: Thread, what: Need, by: Actor): bool =
  by == Agent and t.stage == Working and t.agents > 0 and (what == Question or what == Approval)
pure def ask(t: Thread, what: Need, by: Actor): Thread = { ...t, stage: Waiting, need: what }

pure def canAnswer(t: Thread, by: Actor): bool =
  t.stage == Waiting and by == Person and mayStartWork(t) and hasAStarter(t) and (t.need != Retry or t.room)
pure def answer(t: Thread, by: Actor): Thread =
  { ...t, stage: Working, need: NoNeed, agents: 1, stopped: false,
    attachments: t.attachments + t.draftAttachments, draftAttachments: 0, draftBytes: 0 }

pure val eval_witness_canAnswer =
  (("chatStartThread", ProjectChat), ("ask", Question, Agent), ("answer", Person))
```

### Approving a plan builds the reviewed wording in one answer

A person editing a proposed plan sends the wording they opened and the
identity of its expected API outcomes. If another answer changed either,
keep their draft and show the latest plan for review. Approving the plan
checks both against the current proposal and starts Build in one command.
If the source has changed since drafting, the thread returns to planning.
Retry drafts an updated proposal for approval against the latest revision.
Only the person can approve, while the current plan is waiting for review
with no draft or incoming attachments. A refusal leaves the mode, messages
and attachments alone.

```quint
pure def mayApprovePlan(t: Thread, by: Actor, reviewed: bool, ready: bool, incoming: bool): bool =
  reviewed and ready and not(incoming) and t.draftAttachments == 0 and
  t.mode == Plan and t.need == Question and canAnswer(t, by)

pure def lawPlanApprovalStartsOnlyTheReviewedBuild(t: Thread, by: Actor, reviewed: bool, ready: bool, incoming: bool): bool =
  mayApprovePlan(t, by, reviewed, ready, incoming) implies
    (by == Person and reviewed and ready and not(incoming) and t.draftAttachments == 0 and
      t.stage == Waiting and not(t.paused) and canAnswer(setMode(t, Build, by), by) and
      answer(setMode(t, Build, by), by).mode == Build and answer(setMode(t, Build, by), by).stage == Working)
```

### A waiting thread leaves waiting only by the person's answer or by being closed

The person closes it, or VibeCloud does when the organization is suspended
or the project deleted
([above](#suspending-the-organization-or-deleting-the-project-closes-its-working-and-waiting-threads-and-reinstating-or-restoring-it-starts-nothing)).
On a swarm task the project chat can also report the person's decision to
retry or close the task after its worker stopped twice.

```quint
pure def stepOnlyThePersonEndsWaiting(before: Thread, via: str, after: Thread): bool =
  (before.stage == Waiting and after.stage != Waiting) implies
    (via == "answer" or via == "discard" or via == "halt" or
      (via == "syncWorker" and before.need == Retry))
```

### A thread waits on the person exactly when it has a question, needs an approval or waits to try again

```quint
pure def alwaysWaitsOnlyForANeed(t: Thread): bool = (t.stage == Waiting) iff (t.need != NoNeed)
```

### A thread whose starter left waits for a builder to continue it on their own account

When the person who started a thread is removed, leaves the organization, or
is moved to Billing, the one seated role that does not build, their running
turns stop as when the person stops the agent
([Identity](../identity/index.md#removing-a-member-ends-their-sessions-containers-cloud-boxes-and-cloud-box-logins-at-once),
[Identity](../identity/index.md#a-members-role-can-be-changed-by-someone-who-may-give-the-new-role-and-take-the-old-one)),
and the thread keeps its branch and its stage. On screen it reads "<name>
left the team", or "<name> no longer builds here" after a role change.
If only the access change is known, say that the original builder no longer
has access to this thread. Offer Continue on my account.
Moving that person back to a role that builds
does not give the thread back to them; they may continue it like any builder. Its question or
try again goes to every builder, and an approval still to everyone who may
give it, but nothing puts an agent on the thread until a builder continues
it: until then nobody answers, steers or rebases it, the project chat puts
no agent back and its checks report nothing. The first builder to choose
Continue on my account, with an account of their own, becomes the thread's
starter, the thread runs on that account from then on, and its questions go
to them. Any builder may still close it, and merge it when it is ready for
review.

```quint
pure def hasAStarter(t: Thread): bool = not(t.starterLeft)

pure def canLoseStarter(t: Thread, by: Actor): bool =
  by == Person and t.stage != Unstarted and t.stage != Done and hasAStarter(t)
pure def loseStarter(t: Thread, by: Actor): Thread =
  { ...t, starterLeft: true, agents: 0, subagents: 0, commands: 0, stopped: t.stopped or t.agents > 0 }

pure def canContinueThread(t: Thread, by: Actor): bool = by == Person and t.starterLeft
pure def continueThread(t: Thread, by: Actor): Thread = { ...t, starterLeft: false }

pure def alwaysNothingRunsForAStarterWhoLeft(t: Thread): bool =
  t.starterLeft implies (t.agents == 0 and t.subagents == 0 and t.commands == 0)
```

### A thread whose starter left can wait with a question for a builder to continue it

```quint
pure def sometimesQuestionWaitsForABuilder(t: Thread): bool =
  t.starterLeft and t.stage == Waiting and t.need == Question

pure val eval_witness_sometimesQuestionWaitsForABuilder =
  (("startThread", Person), ("ask", Question, Agent), ("loseStarter", Person))
pure val eval_witness_canContinueThread =
  (("startThread", Person), ("ask", Question, Agent), ("loseStarter", Person), ("continueThread", Person))
```

### Checks pass only on work that was handed in

Only the platform's checks record a result, while the thread is ready for
review and not already marked Checks failed: the agent that wrote the
change, the project chat and the person cannot say they passed. Steering the
thread discards the result. Checks are builds, so none reports while the
project is paused, or while the thread's starter has left and no
builder has continued it.

If checks pass on the current revision while the thread still lacks the
result, show that Chat has yet to confirm the checks. Refreshing the thread
only reads its status. Keep the draft and withhold merge until the thread
and revision agree. If confirmation never arrives, the builder can send a
new instruction in Chat. The next revision needs its own checks.

```quint
pure def canRecordChecks(t: Thread, by: Actor): bool =
  t.stage == Review and not(t.merging) and not(t.checksFailed) and by == Checks and mayStartWork(t) and hasAStarter(t)
pure def recordChecks(t: Thread, passed: bool, by: Actor): Thread =
  if (passed) { ...t, checksPassed: true }
  else if (t.room)
    { ...t, stage: Working, checksPassed: false, agents: 1, stopped: false, restarted: false,
      failures: t.failures + 1 }
  else { ...t, checksPassed: false, checksFailed: true, failures: t.failures + 1 }

pure def alwaysChecksAreOfHandedInWork(t: Thread): bool = t.checksPassed implies (t.stage == Review or t.stage == Done)
```

### Passing checks automatically integrate the current thread into develop

The project chat merges the checked revision into `develop` when its
starter still has access and the project is active, local and free of
merge conflicts. Steering before checks finish supersedes that revision.
Once checks pass, the save reserves the revision until Git responds.
The person can draft the next message during the save. Sending, closing and
release merges wait for the reservation to clear. A stop sent from a
connected channel during the save is refused. Send it again after the
save finishes to close the thread. A concurrent save can advance
`develop` again before the first writer verifies its push. The first
writer can confirm its own commit if the newer tip still contains it.
Each new local thread
starts from `develop` when it exists. This keeps the original thread
open for edits and preview. Releasing to `main` remains a separate
decision. A failed integration leaves the preview available and reports
the problem in the conversation.

```quint
pure def mayAdvanceDevelop(t: Thread, submittedSteers: int): bool =
  t.stage == Review and t.checksPassed and not(t.checksFailed) and t.steers == submittedSteers and
  not(t.merging) and not(t.cantMerge) and not(t.mirrored) and mayStartWork(t) and hasAStarter(t)

pure def lawDevelopIgnoresReleasePreference(t: Thread, submittedSteers: int): bool =
  mayAdvanceDevelop({ ...t, autoMerge: false }, submittedSteers) ==
    mayAdvanceDevelop({ ...t, autoMerge: true }, submittedSteers)
```

### Failing checks send a thread back to work, and an agent starts on it

A failed check on the submitted revision returns a short diagnosis to the
conversation. For a [source failure](../checks/index.md#only-failures-in-editable-source-can-trigger-a-repair),
the coordinator repairs generated changes and resubmits them through the
same checks. Failures on edits from a paired computer and other failures
leave the diagnosis in the thread and wait
for direction without spending a repair attempt or calling the model.
Show one explanation with the next action in Chat and Build. Put file
counts and revision identifiers in the inspector or history. A working
composer says Send. Show access problems there only when action is needed.

For a setup failure, Retry checks answers the waiting thread with the
failed revision. It runs on infrastructure alone. The builder must still
have access, the thread must still own that failed submission and the
branch must have the same head. Make a single child commit with exactly
the parent's tree so the previous check result remains immutable. Keep
the reviewed files and plan. A stale request, saved change, pending file,
paired edit or new instruction cannot be bundled into that retry.
After local edits fail, a blank answer or “Retry” cannot turn the transfer
into a model request. The builder supplies a new instruction first.
After three repairs without passing the furthest failing check, ask for
direction. An accepted report on the same thread can show that a repair
has passed that check and reached a later failure. Start a new allowance
of three only then. The four repairable stages in order are Types, Tests,
Exploration and Preview, so the agent can make at most twelve repairs
per instruction. An earlier failure, a different error at the same stage,
a missing stage or a progress update cannot renew the allowance. Remember
the furthest stage across revisions, queue waits and restarts. A new user
instruction starts a new attempt. A superseded result cannot start work on a newer revision.

Recording a failed check sends the thread back to work as soon as its
project has a free place under its parallel limit. This fresh start can be
put back once. The coordinator can wait for direction without generating code.
Until a place is free the thread stays ready for review, marked Checks
failed, as a task of a goal does
([Goals and swarm](../swarm/index.md#failing-checks-send-a-task-ready-for-review-back-to-running-when-a-place-is-free-and-are-not-a-failure)).
A swarm retry holds a place while its replacement worker starts. Count
the agent only after the worker accepts the task.

```quint
pure def stepFailingChecksPutAnAgentToWork(before: Thread, via: str, after: Thread): bool =
  (after.failures > before.failures implies
    (before.stage == Review and not(after.checksPassed) and
      (if (before.room) (after.stage == Working and after.agents == 1)
       else (after.stage == Review and after.checksFailed)))) and
  ((before.checksFailed and after.stage == Working) implies
    (after.agents == 1 or (via == "syncWorker" and after.restarted and after.agents == 0)))
```

### An automatic repair uses the builder who submitted the failed revision and stops after three attempts

Keep the submitter with the revision the agent handed in, including across a
restart or a wait for a free place. A result never supplies a replacement
identity. Before generating or pushing a repair, check the submitter still
has builder access and the project can run. Missing or revoked access leaves
the thread waiting for a builder. Each new instruction starts a fresh budget.

```quint
pure val automaticRepairLimit = 3

pure def repairStage(stage: str): int =
  if (stage == "Types") 1 else if (stage == "Tests") 2
  else if (stage == "Exploration") 3 else if (stage == "Preview") 4 else 0

type RepairProgress = { furthest: int, attempts: int }

pure def recordBackendChecks(passed: bool, submitted: bool, server: bool, matched: bool, count: int): bool =
  passed and submitted and server and matched and count > 0

pure def lawBackendResultsNeedSubmission(passed: bool, submitted: bool, server: bool, matched: bool, count: int): bool =
  (recordBackendChecks(passed, submitted, server, matched, count) implies
    (passed and submitted and server and matched and count > 0)) and
  (count > 0 implies recordBackendChecks(true, true, true, true, count))

pure def marksOutcome(passed: bool, setup: bool, position: int, count: int): bool =
  not(passed) and not(setup) and position > 0 and position <= count

pure def lawOnlyFailedPlanOutcomes(passed: bool, setup: bool, position: int, count: int): bool =
  (marksOutcome(passed, setup, position, count) implies
    (not(passed) and not(setup) and 1 <= position and position <= count)) and
  (count > 0 implies marksOutcome(false, false, count, count))

pure def nextMissingOutcome(prior: int, position: int, count: int): bool =
  prior > 0 and position > prior and marksOutcome(false, false, position, count)

pure def lawUnmetOutcomesStayInPlan(prior: int, position: int, count: int): bool =
  nextMissingOutcome(prior, position, count) implies
    (prior >= 1 and prior < position and position <= count)

pure def afterRepairCheck(furthest: int, attempts: int, stage: str): RepairProgress = {
  val reached = repairStage(stage)
  {
    furthest: if (reached > furthest) reached else furthest,
    attempts: if (furthest > 0 and reached > furthest) 0 else attempts
  }
}

pure def lawOnlyProgressRenewsRepairs(furthest: int, attempts: int, stage: str): bool = {
  val checked = afterRepairCheck(furthest, attempts, stage)
  (furthest >= 0 and furthest <= 4 and attempts > 0) implies
    (checked.furthest >= furthest and checked.furthest <= 4 and
      ((checked.attempts == 0) == (furthest > 0 and repairStage(stage) > furthest)) and
      (checked.attempts == 0 or checked.attempts == attempts))
}

pure def mayAttemptRepair(attempt: int, hasSubmitter: bool): bool =
  hasSubmitter and attempt > 0 and attempt <= automaticRepairLimit

pure def lawAutomaticRepairsAreBoundedAndAttributed(attempt: int, hasSubmitter: bool): bool =
  mayAttemptRepair(attempt, hasSubmitter) iff (hasSubmitter and 1 <= attempt and attempt <= 3)
```

### A thread marked Checks failed stays ready for review until its project has a free place, then goes back to work

The platform's checks send it back once a place is free, the project is
not paused and the thread has a starter, unless a suspension or a deletion
set it aside
([above](#suspending-the-organization-or-deleting-the-project-closes-its-working-and-waiting-threads-and-reinstating-or-restoring-it-starts-nothing)):
then only the person sends it back. Until then its checks report nothing new, and the
person may still merge it, after confirming "Merge with a failing check" ›
"Merge anyway", or close it, and may steer it once a place is free.

```quint
pure def canReopen(t: Thread, by: Actor): bool =
  by == Checks and t.stage == Review and not(t.merging) and t.checksFailed and not(t.setAside) and t.room and mayStartWork(t) and
    hasAStarter(t)
pure def reopen(t: Thread, by: Actor): Thread =
  { ...t, stage: Working, checksFailed: false, agents: 1, stopped: false, restarted: false }

pure def alwaysChecksFailedIsReadyForReview(t: Thread): bool =
  t.checksFailed implies (t.stage == Review and not(t.checksPassed))

pure def sometimesChecksFailedWaitingForAPlace(t: Thread): bool = t.checksFailed and not(t.room)

pure val eval_witness_sometimesChecksFailedWaitingForAPlace =
  (("startThread", Person), ("handIn", Agent), ("setRoom", false, ProjectChat), ("recordChecks", false, Checks))
pure val eval_witness_canReopen =
  (("startThread", Person), ("handIn", Agent), ("setRoom", false, ProjectChat), ("recordChecks", false, Checks),
   ("setRoom", true, ProjectChat), ("reopen", Checks))
```

### A thread whose checks failed can be handed in again and pass them

```quint
pure def sometimesPassedAfterFailing(t: Thread): bool = t.failures > 0 and t.checksPassed

pure val eval_witness_sometimesPassedAfterFailing =
  (("chatStartThread", ProjectChat), ("handIn", Agent), ("recordChecks", false, Checks),
   ("handIn", Agent), ("recordChecks", true, Checks))
```

### Only the person turns auto-merge on or off

```quint
pure def canSetAutoMerge(t: Thread, by: Actor): bool = by == Person
pure def setAutoMerge(t: Thread, allowed: bool, by: Actor): Thread = { ...t, autoMerge: allowed }
```

### While the project is paused nothing new starts under its threads

The platform pauses the project when its spend reaches its cap, when the
wallet is empty or after a declined plan charge
([Billing](../billing/index.md#a-projects-builds-and-previews-are-paused-exactly-when-its-own-spend-has-reached-its-own-cap-or-everyones-are)),
and resumes it when the cap is raised, the wallet is funded, the plan is
paid or a new month clears its spend
([Billing](../billing/index.md#a-cap-change-a-payment-a-released-hold-organization-creation-or-a-new-month-can-resume-builds)).
While it is paused no thread starts, no agent, sub-agent or command starts, no
checks report, nobody steers or answers a thread, no goal is planned or
added to, though Plan still plans, and a thread is merged only by hand. What already runs may go on: an agent already at work may still
hand its thread in for review, any thread can still be stopped or closed, and
the person can still stop the open goal.
No thread moves to a cloud box or onto a key in the cloud while the project
is paused, even when its computer is asleep, and an asleep thread shows the
pause and Billing's one action, not Continue in the cloud; only a vendor's
own handoff to its own cloud, which spends nothing at VibeCloud, may still go
([Handoff](../handoff/index.md#story-start-on-my-computer-continue-in-the-browser)).

```quint
pure def mayStartWork(t: Thread): bool = not(t.paused)
pure def canSetPaused(t: Thread, paused: bool): bool = paused != t.paused
pure def setPaused(t: Thread, paused: bool): Thread = { ...t, paused: paused }
```

### While the project is paused the person still merges a thread by hand, and auto-merge and Merge all ready wait until builds resume

A merge by hand spends nothing, so pausing does not hold it back. Merging
without the person and Merge all ready start again once the project is no
longer paused.

```quint
pure def stepOnlyMergedByHandWhilePaused(before: Thread, via: str, after: Thread): bool =
  (before.paused and after.merged and not(before.merged)) implies (via == "mergeThread" and not(after.unattended))

pure def sometimesMergedByHandWhilePaused(t: Thread): bool = t.paused and t.merged and not(t.unattended)

pure val eval_witness_sometimesMergedByHandWhilePaused =
  (("startThread", Person), ("handIn", Agent), ("recordChecks", true, Checks),
   ("setPaused", true, Person), ("mergeThread", Person))
```

### The person merges a thread that is ready for review; the project chat only with auto-merge on and checks passed

An approved production deploy of the thread's checked version counts as the
person's merge: the deploy merges the thread first
([Hosting](../hosting/index.md#a-deploy-to-production-merges-its-thread-to-main-first-and-production-then-runs-main)),
and a deploy that fails merges nothing
([Hosting](../hosting/index.md#a-deploy-to-production-that-fails-leaves-production-on-the-version-it-ran-and-its-database-as-it-was-and-spends-its-approval)).
In a project mirrored to GitHub the person merges on the thread's pull request
there; auto-merge and Merge all ready are off while the mirror is on
([below](#in-a-project-mirrored-to-github-the-person-merges-on-the-threads-pull-request-there-and-auto-merge-and-merge-all-ready-are-off-while-the-mirror-is-on)).
The project chat does not merge while
the project is paused
([above](#while-the-project-is-paused-the-person-still-merges-a-thread-by-hand-and-auto-merge-and-merge-all-ready-wait-until-builds-resume)).
A thread marked Can't merge is not
merged until its agent has rebased it
([below](#a-thread-whose-merge-conflicts-with-main-stays-ready-for-review-marked-cant-merge-until-its-agent-rebases-it-on-request)).

```quint
pure def canMergeThread(t: Thread, by: Actor): bool =
  by == Person and t.stage == Review and not(t.cantMerge)
pure def mergeThread(t: Thread, by: Actor): Thread =
  { ...t, stage: Done, merging: false, merged: true, unattended: false, checksFailed: false, setAside: false,
    draftAttachments: 0, draftBytes: 0 }
pure def canAutoMergeThread(t: Thread, by: Actor): bool =
  by == ProjectChat and t.stage == Review and not(t.merging) and not(t.cantMerge) and t.autoMerge and t.checksPassed and mayStartWork(t) and not(t.mirrored)
pure def autoMergeThread(t: Thread, by: Actor): Thread =
  { ...t, stage: Done, merged: true, unattended: true, checksFailed: false, setAside: false,
    draftAttachments: 0, draftBytes: 0 }
```

### The person may merge a thread marked Checks failed

Failing checks do not hold back the person's merge, as for a task of a goal
([Goals and swarm](../swarm/index.md#i-merge-a-task-that-is-ready-for-review-the-chat-only-with-auto-merge-on-the-tasks-checks-passed-and-no-mirror-to-github)):
the person confirms "Merge with a
failing check" › "Merge anyway". Nothing merges it without the person, since
its checks have not passed.

```quint
pure def sometimesMergedWithChecksFailed(t: Thread): bool =
  t.merged and not(t.unattended) and t.failures > 0 and not(t.checksPassed)

pure val eval_witness_sometimesMergedWithChecksFailed =
  (("startThread", Person), ("handIn", Agent), ("setRoom", false, ProjectChat), ("recordChecks", false, Checks),
   ("mergeThread", Person))
```

### Only the person turns the project's mirror to GitHub on or off

On screen it is "Sync to GitHub" in the project's settings
([Projects](../projects/index.md#a-builder-turns-the-mirror-to-their-own-github-on-and-off-and-a-mirrored-project-is-reviewed-there)).

```quint
pure def canSetMirrored(t: Thread, on: bool, by: Actor): bool = by == Person and on != t.mirrored
pure def setMirrored(t: Thread, on: bool, by: Actor): Thread = { ...t, mirrored: on }
```

### In a project mirrored to GitHub the person merges on the thread's pull request there, and auto-merge and Merge all ready are off while the mirror is on

The pull request on GitHub is where a mirrored project is reviewed, so
nothing merges a thread there without the person, and Merge all ready merges
nothing. Turning the mirror off brings both back as the project had them.

```quint
pure def stepOnlyMergedByHandWhileMirrored(before: Thread, via: str, after: Thread): bool =
  (before.mirrored and after.merged and not(before.merged)) implies
    (via == "mergeThread" and not(after.unattended))

pure def sometimesMergedOnThePullRequest(t: Thread): bool = t.mirrored and t.merged and not(t.unattended)

pure val eval_witness_sometimesMergedOnThePullRequest =
  (("setAutoMerge", true, Person), ("setMirrored", true, Person), ("startThread", Person),
   ("handIn", Agent), ("recordChecks", true, Checks), ("mergeThread", Person))
```

### A thread whose merge conflicts with main stays ready for review, marked Can't merge, until its agent rebases it on request

A merge does not go through when main changed the same lines since the
thread's branch started. The thread is not merged and nothing else about it
changes: it stays ready for review, shows Can't merge and the files that
conflict, and neither the person nor the project chat can merge it while it
is marked. When the person asks, its agent rebases it on main: the thread
goes back to work with an agent, the mark is cleared, its checks no longer
count, and it is handed in and checked again like any other change. The
rebase puts an agent to work, so the person can ask for it only while the
project has a free place and is not paused, and while the thread has a
starter or a builder has continued it. Steering or closing a marked thread works as for
any other; only the rebase clears the mark. For a swarm task the latest
report can reflect a conflict or an already rebased branch even when a
newer report arrived before the intervening one.
Even a thread whose checks passed can conflict when the project chat
tries to merge it automatically. It stays in review with its result.

```quint
pure def canConflictWithMain(t: Thread, by: Actor): bool = by == Person and canMergeThread(t, Person)
pure def conflictWithMain(t: Thread, by: Actor): Thread = { ...t, merging: false, cantMerge: true }
pure def canAutoConflictWithMain(t: Thread, by: Actor): bool = by == ProjectChat and canAutoMergeThread(t, ProjectChat)
pure def autoConflictWithMain(t: Thread, by: Actor): Thread = { ...t, cantMerge: true }

pure def canRebase(t: Thread, by: Actor): bool =
  by == Person and t.stage == Review and t.cantMerge and t.room and mayStartWork(t) and hasAStarter(t)
pure def rebase(t: Thread, by: Actor): Thread =
  { ...t, stage: Working, cantMerge: false, checksPassed: false, checksFailed: false, agents: 1,
    stopped: false, restarted: false, setAside: false }

pure def stepCantMergeOnlyByAConflictUntilRebased(before: Thread, via: str, after: Thread): bool =
  ((after.cantMerge and not(before.cantMerge)) implies
    ((via == "conflictWithMain" or via == "autoConflictWithMain" or via == "syncWorker") and
      after.stage == Review and not(after.merged))) and
  ((before.cantMerge and not(after.cantMerge)) implies
    ((via == "rebase" and after.stage == Working) or (via == "syncWorker" and before.stage == Review)))

pure def alwaysCantMergeIsNeverMerged(t: Thread): bool = t.cantMerge implies not(t.merged)

pure def sometimesCantMerge(t: Thread): bool = t.stage == Review and t.cantMerge

pure val eval_witness_sometimesCantMerge =
  (("startThread", Person), ("handIn", Agent), ("conflictWithMain", Person))

pure def sometimesCheckedThreadConflicts(t: Thread): bool =
  sometimesCantMerge(t) and t.autoMerge and t.checksPassed and not(t.merged)

pure val eval_witness_sometimesCheckedThreadConflicts =
  (("setAutoMerge", true, Person), ("chatStartThread", ProjectChat), ("handIn", Agent),
   ("recordChecks", true, Checks), ("autoConflictWithMain", ProjectChat))

pure val eval_witness_canRebase =
  (("startThread", Person), ("handIn", Agent), ("conflictWithMain", Person), ("rebase", Person))
```

### A thread is merged without the person only from review, with auto-merge on, checks passed and no mirror to GitHub

```quint
pure def stepUnattendedMergeWasAllowed(before: Thread, after: Thread): bool =
  (after.unattended and not(before.unattended)) implies
    (before.stage == Review and before.autoMerge and before.checksPassed and not(before.mirrored))
```

### A merged thread is done, and one merged without the person had passing checks

```quint
pure def alwaysUnattendedMergePassedChecks(t: Thread): bool =
  (t.merged implies t.stage == Done) and (t.unattended implies (t.merged and t.checksPassed))
```

### A thread can wait on the person for an approval

```quint
pure def sometimesWaitingForApproval(t: Thread): bool = t.stage == Waiting and t.need == Approval
```

### A thread whose checks pass can merge without the person once auto-merge is on

```quint
pure def sometimesMergedWithoutThePerson(t: Thread): bool = t.unattended

pure val eval_witness_sometimesMergedWithoutThePerson =
  (("setAutoMerge", true, Person), ("chatStartThread", ProjectChat), ("handIn", Agent),
   ("recordChecks", true, Checks), ("autoMergeThread", ProjectChat))
```

### Merging all ready threads merges each ready, passed thread in order and stops at the first that cannot merge

The person merges them, every thread of the project that qualifies, inside
a goal or not, in the order they became ready for review, oldest first, in one
action. A thread that is
not ready for review, whose checks have not passed, or that is already
marked Can't merge, is left as it is. A thread cannot merge when its merge
conflicts with main: it stays ready for review, marked Can't merge, and
every thread after it is left as it was. While the project is paused, or
mirrored to GitHub, Merge all ready leaves every thread as it is.

```quint
type Queued = { thread: Thread, mergesCleanly: bool }
type Batch = { threads: List[Thread], stopped: bool }

pure def canMergeReady(t: Thread, by: Actor): bool =
  by == Person and t.stage == Review and t.checksPassed and not(t.cantMerge) and not(t.merging) and mayStartWork(t) and
    not(t.mirrored)
pure def mergeReady(t: Thread, by: Actor): Thread = mergeThread(t, Person)

pure val noneMergedYet: Batch = { threads: List(), stopped: false }

pure def mergeAllReady(queue: List[Queued]): List[Thread] =
  queue.foldl(noneMergedYet, (b, q) =>
    if (b.stopped or not(canMergeReady(q.thread, Person))) { ...b, threads: b.threads.append(q.thread) }
    else if (q.mergesCleanly) { ...b, threads: b.threads.append(mergeReady(q.thread, Person)) }
    else { threads: b.threads.append({ ...q.thread, cantMerge: true }), stopped: true }
  ).threads

pure def cannotMerge(q: Queued): bool = canMergeReady(q.thread, Person) and not(q.mergesCleanly)
pure def mergedInTurn(q: Queued): Thread = if (canMergeReady(q.thread, Person)) mergeReady(q.thread, Person) else q.thread

pure def lawMergeAllReadyStopsAtTheFirstThatCannotMerge(queue: List[Queued], stuck: Queued, rest: List[Queued]): bool =
  queue.every(q => not(cannotMerge(q))) implies
    (mergeAllReady(queue) == queue.listMap(q => mergedInTurn(q)) and
     (cannotMerge(stuck) implies
        mergeAllReady(queue.append(stuck).concat(rest)) ==
          queue.listMap(q => mergedInTurn(q)).append({ ...stuck.thread, cantMerge: true }).concat(rest.listMap(q => q.thread))))

pure val readyThread: Thread = { ...initial, stage: Review, checksPassed: true }
pure val queueValues = Set(
  List(),
  List({ thread: readyThread, mergesCleanly: true }),
  List({ thread: readyThread, mergesCleanly: true }, { thread: initial, mergesCleanly: false },
       { thread: readyThread, mergesCleanly: true }),
  List({ thread: readyThread, mergesCleanly: true }, { thread: readyThread, mergesCleanly: false })
)
pure val stuckValues = Set({ thread: readyThread, mergesCleanly: false }, { thread: initial, mergesCleanly: false })
pure val restValues = Set(
  List(),
  List({ thread: readyThread, mergesCleanly: true }, { thread: initial, mergesCleanly: true }),
  List({ thread: readyThread, mergesCleanly: false }, { thread: readyThread, mergesCleanly: true })
)

pure val eval_witness_canMergeReady =
  (("chatStartThread", ProjectChat), ("handIn", Agent), ("recordChecks", true, Checks), ("mergeReady", Person))
```

### A requested merge stays in review until Git confirms the revision on main

The person's request reserves this thread's revision. The release button
sends the exact revision shown in Build. This request requires another
review when the revision changed or the checks did not pass. A manual
merge requested without a revision uses the ordinary thread merge rules.
It does not approve publication. A request for a ready
thread also needs passing checks and the conditions for Merge all ready.
Until Git answers, another request, steering, closing and changes to the
checks result wait. Only a confirmed merge ends the thread, updates review
and the linked story, and starts checks for the actual commit on main.
A conflict marks the thread for rebase. Other failures release the request
and let the person retry the same revision.

```quint
pure def canRequestMerge(t: Thread, readyOnly: bool, by: Actor): bool =
  by == Person and not(t.merging) and (if (readyOnly) canMergeReady(t, Person) else canMergeThread(t, Person))
pure def requestMerge(t: Thread, readyOnly: bool, by: Actor): Thread = { ...t, merging: true }

pure def canMergeFailed(t: Thread, by: Actor): bool = by == Person and t.merging
pure def mergeFailed(t: Thread, by: Actor): Thread = { ...t, merging: false }

pure def alwaysPendingMergeIsInReview(t: Thread): bool =
  t.merging implies (t.stage == Review and not(t.merged) and not(t.cantMerge))

pure val eval_witness_canRequestMerge =
  (("startThread", Person), ("handIn", Agent), ("requestMerge", false, Person))
pure val eval_witness_canMergeFailed =
  (("startThread", Person), ("handIn", Agent), ("requestMerge", false, Person), ("mergeFailed", Person))
```

## Story: Attach files to a prompt or message

> As a builder, I want to attach images, HTML files, PDFs, Markdown and plain
> text files to my prompt or chat message, so that the coordinator and thread
> agent see mockups, documents and notes alongside what I type.

From the home prompt and the project chat composer, "Add files" accepts only
the five supported file kinds: images (`.png`, `.jpg`, `.jpeg`, `.webp`,
`.gif`, `.svg` / `image/*`), HTML (`.html`, `.htm` / `text/html`), PDF
(`.pdf` / `application/pdf`), Markdown (`.md`, `.markdown` / `text/markdown`),
and plain text (`.txt` / `text/plain`). Up to 10 files, at most 10 MiB each
and 25 MiB combined, may be attached to a single message. During setup or
planning, follow-ups share that allowance with the files still waiting on
the first build. If they exceed it, the message stays in the composer.
Steering, answering a question or confirming a plan keeps the earlier
instructions and their files until a revision has been pushed.

The browser saves file contents across sign-in before leaving the page.
This includes sign-in from the header. Before redirecting, check that the
browser can read the current text, model and ordered files back. A failed
check leaves the live draft intact. If I leave sign-in, a slow provider
response cannot later redirect me away from my new work.
When accepting uploads, Slop verifies size and encoding, stores the bytes
privately for this thread and uses the file details and checksum in working
records. Retrying a send reuses a matching file. A second tab cannot
silently submit or remove a file the sender did not see. If the bytes
cannot be verified, the builder sees a failure before the model runs.

### Only images, HTML, PDFs, Markdown and plain text files within the size and count limits may be attached to a composer draft

Only the person attaches or clears draft files, and never on a thread that is
done. Unsupported file types, negative or oversized files, and files that would
exceed the per-message count or combined byte limit are refused without
mutating the thread or losing the draft.

```quint
type AttachmentKind = Image | Html | Pdf | Markdown | Text

pure val maxAttachmentsPerTurn: int = 10
pure val maxAttachmentBytes: int = 10485760
pure val maxTurnAttachmentBytes: int = 26214400

pure def isAttachmentAccepted(supported: bool, bytes: int): bool =
  supported and bytes >= 0 and bytes <= maxAttachmentBytes

pure def canAttachFile(t: Thread, supported: bool, kind: AttachmentKind, bytes: int, by: Actor): bool =
  by == Person and t.stage != Done and isAttachmentAccepted(supported, bytes) and
    t.draftAttachments < maxAttachmentsPerTurn and t.draftBytes + bytes <= maxTurnAttachmentBytes

pure def attachFile(t: Thread, supported: bool, kind: AttachmentKind, bytes: int, by: Actor): Thread =
  { ...t, draftAttachments: t.draftAttachments + 1, draftBytes: t.draftBytes + bytes }

pure def canClearDraftAttachments(t: Thread, by: Actor): bool =
  by == Person and t.stage != Done and t.draftAttachments > 0

pure def clearDraftAttachments(t: Thread, by: Actor): Thread =
  { ...t, draftAttachments: 0, draftBytes: 0 }

pure val supportedValues = Set(false, true)
pure val kindValues = Set(Image, Html, Pdf, Markdown, Text)
pure val bytesValues = Set(-1, 0, 1024, 10485760, 10485761)
pure val tValues = Set(
  initial,
  { ...initial, draftAttachments: maxAttachmentsPerTurn, draftBytes: 10240 },
  { ...initial, stage: Done }
)

pure def lawUnsupportedOrOversizedFileIsRefused(t: Thread, supported: bool, kind: AttachmentKind, bytes: int, by: Actor): bool =
  (not(supported) or bytes < 0 or bytes > maxAttachmentBytes or
    t.draftAttachments >= maxAttachmentsPerTurn or t.draftBytes + bytes > maxTurnAttachmentBytes) implies
      not(canAttachFile(t, supported, kind, bytes, by))

pure val eval_witness_canClearDraftAttachments =
  (("attachFile", true, Markdown, 1024, Person), ("clearDraftAttachments", Person))
```

### Draft attachments stay within the per-message count and byte limits, and a done thread holds no draft attachments

```quint
pure def alwaysAttachmentsWithinBounds(t: Thread): bool =
  t.draftAttachments >= 0 and
  t.draftAttachments <= maxAttachmentsPerTurn and
  t.draftBytes >= 0 and
  t.draftBytes <= maxTurnAttachmentBytes and
  (t.draftAttachments == 0 implies t.draftBytes == 0) and
  t.attachments >= 0 and
  (t.stage == Done implies (t.draftAttachments == 0 and t.draftBytes == 0))
```

### Attaching a file leaves the thread stage unchanged, and sending a turn records its draft attachments on the thread

When the person starts a thread, steers it, answers it or adds to a goal, the
staged draft attachments are recorded on the thread's turn so the coordinator
and agent receive them, and the composer draft is cleared. Attachments recorded
on earlier turns are never lost.

An unsent attachment belongs only to the builder who staged it on that
thread. Opening, sending or clearing another builder's draft cannot reveal
or change the first draft. Each builder sees their own draft counts and
bytes. A send includes the builder's staged files explicitly. A stale
composer that omits or changes one must refresh before sending. Files
on accepted messages are shared with the thread.

```quint
pure def stepAttachmentsRecordedOnTurn(before: Thread, via: str, after: Thread): bool =
  (via == "attachFile" implies
    (after.stage == before.stage and after.draftAttachments == before.draftAttachments + 1 and
      after.attachments == before.attachments)) and
  (after.attachments > before.attachments implies
    ((via == "startThread" or via == "chatStartThread" or via == "steer" or via == "answer" or via == "addToGoal") and
      after.attachments == before.attachments + before.draftAttachments and
      after.draftAttachments == 0 and after.draftBytes == 0)) and
  (after.attachments >= before.attachments)
```

### A builder can attach files of the supported kinds and send them on a thread

```quint
pure def sometimesAttachmentsSentOnThread(t: Thread): bool =
  t.stage == Working and t.attachments >= 2 and t.draftAttachments == 0

pure val eval_witness_sometimesAttachmentsSentOnThread =
  (("attachFile", true, Image, 1024, Person),
   ("attachFile", true, Pdf, 1024, Person),
   ("startThread", Person))
```

## Story: Wire and tool bindings for chat

> As the control plane, I want chat's cross-area wires and external tools
> declared beside its thread machine, so that thread starts, merges, discards,
> checks, reviews and approvals stay synchronized across every area.

### Chat declares its cross-area wires and external tools

```quint
import wire as W from "../kinds/wire"
import tool as T from "../kinds/tool"

pure val emitChatStartThreadPool: W::Wire = {
  name: "chatStartThreadPool", side: W::Emit, from: "chat",
  after: Set("startThread", "chatStartThread"),
  to: "containers__pool", does: "startThread", as: "", onRefused: W::Drop, machine: reflected
}
pure val emitChatDiscardChecks: W::Wire = {
  name: "chatDiscardChecks", side: W::Emit, from: "chat",
  after: Set("discard", "halt"), to: "checks",
  does: "stopWithItsWork", as: "", onRefused: W::Drop, machine: reflected
}
pure val emitChatHandInChecks: W::Wire = {
  name: "chatHandInChecks", side: W::Emit, from: "chat",
  after: Set("handIn", "mergeThread", "autoMergeThread", "mergeReady"), to: "checks",
  does: "arrive", as: "", onRefused: W::Drop, machine: reflected
}
pure val emitChatDiscardReview: W::Wire = {
  name: "chatDiscardReview", side: W::Emit, from: "chat",
  after: Set("discard", "halt"), to: "review",
  does: "returnToOpen", as: "Platform", onRefused: W::Drop, machine: reflected
}
pure val emitChatMergeReview: W::Wire = {
  name: "chatMergeReview", side: W::Emit, from: "chat",
  after: Set("mergeThread", "autoMergeThread", "mergeReady"), to: "review",
  does: "publish", as: "Agent", onRefused: W::Drop, machine: reflected
}
pure val emitChatReadyHosting: W::Wire = {
  name: "chatReadyHosting", side: W::Emit, from: "chat",
  after: Set("handIn", "steer", "discard", "rebase"), to: "hosting",
  does: "setReady", as: "Owner", onRefused: W::Drop, machine: reflected
}
pure val emitChatMergeHosting: W::Wire = {
  name: "chatMergeHosting", side: W::Emit, from: "chat",
  after: Set("mergeThread", "autoMergeThread", "mergeReady"), to: "hosting",
  does: "merge", as: "Owner", onRefused: W::Drop, machine: reflected
}
pure val emitChatMergePrd: W::Wire = {
  name: "chatMergePrd", side: W::Emit, from: "chat",
  after: Set("mergeThread", "autoMergeThread", "mergeReady"), to: "prd",
  does: "catchUpStory", as: "", onRefused: W::Drop, machine: reflected
}
pure val emitChatAskApprovals: W::Wire = {
  name: "chatAskApprovals", side: W::Emit, from: "chat",
  after: Set("ask", "proposePlan"), to: "approvals",
  does: "raiseQuestion", as: "Agent", onRefused: W::Drop, machine: reflected
}

pure val acceptIdentityHaltChat: W::Wire = {
  name: "identityHaltChat", side: W::Accept, from: "identity",
  after: Set("suspend", "closeOrganization", "closeDormant"),
  to: "chat", does: "halt", as: "VibeCloud", onRefused: W::Drop, machine: reflected
}
pure val acceptIdentityMemberLeftChat: W::Wire = {
  name: "identityMemberLeftChat", side: W::Accept, from: "identity",
  after: Set("remove", "adminRemove", "leave", "dismiss", "adminDismiss", "changeRole", "adminChangeRole", "deleteAccount"),
  to: "chat", does: "loseStarter", as: "Person", onRefused: W::Drop, machine: reflected
}
pure val acceptBillingPauseChat: W::Wire = {
  name: "billingPauseChat", side: W::Accept, from: "billing",
  after: Set("charge", "chargeMachine", "chargeDevice", "settleUsage", "chargeFee", "reserveDomain", "settleDomain", "declinePlan", "expirePlan", "topUp", "creditCheckout", "topUpAutomatically", "releaseDomain", "payPlan", "adjustPlan", "reconcilePlan", "adjustCheckout", "changeCap", "changeProjectCap", "newMonth", "passDays", "refund", "closeDormantAndRefund"),
  to: "chat", does: "setPaused", as: "VibeCloud", onRefused: W::Drop, machine: reflected
}
pure val acceptProjectsHaltChat: W::Wire = {
  name: "projectsHaltChat", side: W::Accept, from: "projects",
  after: Set("remove", "removeWithOrganization", "deleteStoppedProduction"),
  to: "chat", does: "halt", as: "VibeCloud", onRefused: W::Drop, machine: reflected
}
pure val acceptProjectsPurgeChat: W::Wire = {
  name: "projectsPurgeChat", side: W::Accept, from: "projects",
  after: Set("purge"), to: "chat",
  does: "halt", as: "VibeCloud", onRefused: W::Drop, machine: reflected
}
pure val acceptProjectsMirrorChat: W::Wire = {
  name: "projectsMirrorChat", side: W::Accept, from: "projects",
  after: Set("startMirror", "stopMirror"), to: "chat",
  does: "setMirrored", as: "Person", onRefused: W::Drop, machine: reflected
}
pure val acceptChecksResultChat: W::Wire = {
  name: "checksResultChat", side: W::Accept, from: "checks",
  after: Set("runStage", "reuseStage", "failStage", "openInThread"), to: "chat",
  does: "recordChecks", as: "Checks", onRefused: W::Drop, machine: reflected
}
pure val emitChatConflictSwarm: W::Wire = {
  name: "chatConflictSwarm", side: W::Emit, from: "chat",
  after: Set("conflictWithMain"), to: "swarm",
  does: "conflictWithMain", as: "Person", onRefused: W::Drop, machine: reflected
}
pure val emitChatDiscardSwarm: W::Wire = {
  name: "chatDiscardSwarm", side: W::Emit, from: "chat",
  after: Set("discard"), to: "swarm",
  does: "dropTask", as: "Person", onRefused: W::Drop, machine: reflected
}
pure val emitChatReleasedMergeSwarm: W::Wire = {
  name: "chatReleasedMergeSwarm", side: W::Emit, from: "chat",
  after: Set("mergeThread", "autoMergeThread", "mergeReady"), to: "swarm",
  does: "recordReleasedMerge", as: "Chat", onRefused: W::Drop, machine: reflected
}
pure val emitChatMergeSwarm: W::Wire = {
  name: "chatMergeSwarm", side: W::Emit, from: "chat",
  after: Set("mergeThread"), to: "swarm",
  does: "mergeTask", as: "Person", onRefused: W::Drop, machine: reflected
}
pure val acceptSwarmDispatchChat: W::Wire = {
  name: "swarmDispatchChat", side: W::Accept, from: "swarm",
  after: Set("confirmHandoff"), to: "chat",
  does: "chatStartThread", as: "ProjectChat", onRefused: W::Drop, machine: reflected
}
pure val acceptSwarmTaskChat: W::Wire = {
  name: "swarmTaskChat", side: W::Accept, from: "swarm",
  after: Set("confirmHandoff", "handIn", "failTask", "retryTask", "dropTask", "mergeTask", "autoMergeTask",
    "steerTask", "rebase", "reopen", "passTask", "failChecks", "conflictWithMain", "autoConflictWithMain",
    "deferDispatch", "stopGoal", "setSuspended"), to: "chat",
  does: "syncWorker", as: "ProjectChat", onRefused: W::Drop, machine: reflected
}
pure val acceptSwarmFinishChat: W::Wire = {
  name: "swarmFinishChat", side: W::Accept, from: "swarm",
  after: Set("finishGoal"), to: "chat",
  does: "finishGoal", as: "ProjectChat", onRefused: W::Drop, machine: reflected
}
pure val acceptPrdSendChat: W::Wire = {
  name: "prdSendChat", side: W::Accept, from: "prd",
  after: Set("sendToAgent"), to: "chat",
  does: "startThread", as: "Person", onRefused: W::Drop, machine: reflected
}
pure val acceptReviewSendChat: W::Wire = {
  name: "reviewSendChat", side: W::Accept, from: "review",
  after: Set("sendToAgent"), to: "chat",
  does: "startThread", as: "Person", onRefused: W::Drop, machine: reflected
}
pure val acceptApprovalsAnswerChat: W::Wire = {
  name: "approvalsAnswerChat", side: W::Accept, from: "approvals",
  after: Set("answer"), to: "chat",
  does: "answer", as: "Person", onRefused: W::Drop, machine: reflected
}
pure val acceptApprovalsStartChat: W::Wire = {
  name: "approvalsStartChat", side: W::Accept, from: "approvals",
  after: Set("startThreadFromChannel"), to: "chat",
  does: "startThread", as: "Person", onRefused: W::Drop, machine: reflected
}
pure val acceptApprovalsStopChat: W::Wire = {
  name: "approvalsStopChat", side: W::Accept, from: "approvals",
  after: Set("stopThreadFromChannel"), to: "chat",
  does: "discard", as: "Person", onRefused: W::Drop, machine: reflected
}

pure val toolReadThread: T::Tool = {
  name: "readThread", fullName: "chat_readThread", does: T::Reads, as: Set(),
  needs: "Nothing", surfaces: Set(T::Web, T::Agent, T::Cli), stepUp: T::NoStepUp, machine: reflected
}
pure val toolSetMode: T::Tool = {
  name: "setMode", fullName: "chat_setMode", does: T::Sends("setMode"),
  as: Set("Person"), needs: "Build", surfaces: Set(T::Web), stepUp: T::NoStepUp, machine: reflected
}
pure val toolStartThread: T::Tool = {
  name: "startThread", fullName: "chat_startThread", does: T::Sends("startThread"),
  as: Set("Person"), needs: "Build", surfaces: Set(T::Web, T::Agent, T::Cli), stepUp: T::NoStepUp, machine: reflected
}
pure val toolSteer: T::Tool = {
  name: "steer", fullName: "chat_steer", does: T::Sends("steer"),
  as: Set("Person"), needs: "Build", surfaces: Set(T::Web, T::Agent), stepUp: T::NoStepUp, machine: reflected
}
pure val toolApplyCheckpoint: T::Tool = {
  name: "applyCheckpoint", fullName: "chat_applyCheckpoint", does: T::Sends("steer"),
  as: Set("Person"), needs: "Build", surfaces: Set(T::Web), stepUp: T::NoStepUp, machine: reflected
}
pure val toolDiscardThread: T::Tool = {
  name: "discard", fullName: "chat_discard", does: T::Sends("discard"),
  as: Set("Person"), needs: "Build", surfaces: Set(T::Web, T::Agent, T::Cli), stepUp: T::NoStepUp, machine: reflected
}
pure val toolStopAgent: T::Tool = {
  name: "stopAgent", fullName: "chat_stopAgent", does: T::Sends("stopAgent"),
  as: Set("Person"), needs: "Build", surfaces: Set(T::Web, T::Agent, T::Cli), stepUp: T::NoStepUp, machine: reflected
}
pure val toolStopSubagent: T::Tool = {
  name: "stopSubagent", fullName: "chat_stopSubagent", does: T::Sends("stopSubagent"),
  as: Set("Person"), needs: "Build", surfaces: Set(T::Web), stepUp: T::NoStepUp, machine: reflected
}
pure val toolStopCommand: T::Tool = {
  name: "stopCommand", fullName: "chat_stopCommand", does: T::Sends("stopCommand"),
  as: Set("Person"), needs: "Build", surfaces: Set(T::Web), stepUp: T::NoStepUp, machine: reflected
}
pure val toolAnswerThread: T::Tool = {
  name: "answer", fullName: "chat_answer", does: T::Sends("answer"),
  as: Set("Person"), needs: "Build", surfaces: Set(T::Web, T::Reply), stepUp: T::NoStepUp, machine: reflected
}
pure val toolContinueThread: T::Tool = {
  name: "continueThread", fullName: "chat_continueThread", does: T::Sends("continueThread"),
  as: Set("Person"), needs: "Build", surfaces: Set(T::Web), stepUp: T::NoStepUp, machine: reflected
}
pure val toolSetAutoMerge: T::Tool = {
  name: "setAutoMerge", fullName: "chat_setAutoMerge", does: T::Sends("setAutoMerge"),
  as: Set("Person"), needs: "Build", surfaces: Set(T::Web), stepUp: T::NoStepUp, machine: reflected
}
pure val toolMergeThread: T::Tool = {
  name: "mergeThread", fullName: "chat_mergeThread", does: T::Sends("requestMerge"),
  as: Set("Person"), needs: "Build", surfaces: Set(T::Web), stepUp: T::NoStepUp, machine: reflected
}
pure val toolMergeReady: T::Tool = {
  name: "mergeReady", fullName: "chat_mergeReady", does: T::Sends("requestMerge"),
  as: Set("Person"), needs: "Build", surfaces: Set(T::Web), stepUp: T::NoStepUp, machine: reflected
}
pure val toolRebaseThread: T::Tool = {
  name: "rebase", fullName: "chat_rebase", does: T::Sends("rebase"),
  as: Set("Person"), needs: "Build", surfaces: Set(T::Web), stepUp: T::NoStepUp, machine: reflected
}
pure val toolStopChatGoal: T::Tool = {
  name: "stopGoal", fullName: "chat_stopGoal", does: T::Sends("stopGoal"),
  as: Set("Person"), needs: "Build", surfaces: Set(T::Web), stepUp: T::NoStepUp, machine: reflected
}
pure val toolAddToGoal: T::Tool = {
  name: "addToGoal", fullName: "chat_addToGoal", does: T::Sends("addToGoal"),
  as: Set("Person"), needs: "Build", surfaces: Set(T::Web), stepUp: T::NoStepUp, machine: reflected
}
pure val toolAttachFile: T::Tool = {
  name: "attachFile", fullName: "chat_attachFile", does: T::Sends("attachFile"),
  as: Set("Person"), needs: "Build", surfaces: Set(T::Web, T::Agent, T::Cli), stepUp: T::NoStepUp, machine: reflected
}
pure val toolClearAttachments: T::Tool = {
  name: "clearAttachments", fullName: "chat_clearAttachments", does: T::Sends("clearDraftAttachments"),
  as: Set("Person"), needs: "Build", surfaces: Set(T::Web, T::Agent, T::Cli), stepUp: T::NoStepUp, machine: reflected
}
```
