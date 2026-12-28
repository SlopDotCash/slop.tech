# Builds

The build a person sees: Create app or Update app turns the design and its
stories, as they are when the button is pressed, into the app at its
preview address. A build checks access, plans the work in one recorded
call, hands the work to the [swarm](../swarm/) and shows its progress as a
short list of steps named after the stories, each waiting, working, being
tidied up or done. The build can reach Preview ready, fail or stop.
Each outcome retains charges for work already performed. The rules and formal models each story needs are written by
the planning call and checked by [checks](../checks/); a person sees them
only in Advanced mode.
Why: [PRD, App builds and progress](../product/prd.md#app-builds-and-progress).

## Story: Create the app

> As a person who designed an app, I want to press Create app, give it a
> name and watch it being built in plain words, so that I get a working app
> at its preview address without knowing what happens under it.

Create app asks for the app's name, which the person claims for the project
in [Names](../hosting/names.md) before the build starts, and builds from the design
and its stories as they are at that moment. The build shows four stages,
Planning, Building, Checking and Preview ready, and under the current one
a short live list of what the helpers are doing, named after the stories.
It keeps going when the person leaves; opening the project shows it where
it now is.

### A project's builds are the build now or last shown, the design, stories and rules the app was last built from, the app's name, the next build's number, and whether a notice waits

A build knows its number, whether it creates or updates the app, who
pressed the button, the version of the design it was made from with a mark
of the whole of it, when it began, its stage, whether its calls are held, each story it was made from
with its title and a mark of what the story and its screens were, the
stories it was asked to build, its planning call and whether that call was
recorded, its steps by number and how many there are, the rules planning
wrote, whether its work is merged and checked and whether its preview went
live or since when it waits for it, whether a step had to be tidied up,
and why it ended. A step names
its story and is titled after it, and is waiting, working, being tidied up or done, with what its
helper is doing. A rule names its story, its sentence, its formal model,
whether a proof or a test checks it, and its state. Nothing is built at
first. The person presses Create app, Update app or Stop; billing answers
whether the calls are held; the planner is the build's own work that asks
the model; the swarm says how each step's work goes and how the whole
ended; checks say what each rule's checks found; hosting says the preview
went live; names says the name the project claimed; and projects stops the
build of a deleted project.

```quint
import prices.* from "../billing/prices"
import sizes.* from "../models/sizes"

type Sender = Person | Projects | Identity | Billing | Planner | Swarm | Checks | Hosting | Names
type Kind = Create | Update
type Stage = NotStarted | Planning | Building | Checking | PreviewReady | Failed | Stopped | Refused
type StepState = Waiting | Working | Repairing | Done
type Activity = Idle | Starting | Reading | Writing | Commanding | Testing
type Check = NotChecked | Proved | Tested | Failing
type Ending = GoalDone | GoalFailed | GoalStopped
type Why = NoReason | OutOfCalls | NotOnPlan | Closed | Unplanned | Broken | Halted
type Mark = { story: int, title: str, mark: str }
type Step = { story: int, title: str, state: StepState, activity: Activity }
type Rule = { story: int, text: str, quint: str, proves: bool, state: Check }
type Build = {
  number: int, kind: Kind, who: str, revision: int, whole: str, began: int, stage: Stage, held: bool,
  marks: List[Mark], asked: List[int], call: str, recorded: bool, steps: int -> Step, count: int,
  rules: List[Rule], merged: bool, previewed: bool, waited: int, repaired: bool, why: Why
}
type Builds = { current: Build, built: int, marks: List[Mark], whole: str, rules: List[Rule], carried: List[Rule], app: str, next: int, notice: bool }

pure val noMarks: List[Mark] = List()
pure val noStories: List[int] = List()
pure val noRules: List[Rule] = List()
pure val noMark: Mark = { story: 0, title: "", mark: "" }
pure val noStep: Step = { story: 0, title: "", state: Waiting, activity: Idle }
pure val noBuild: Build = {
  number: 0, kind: Create, who: "", revision: -1, whole: "", began: 0, stage: NotStarted, held: false,
  marks: noMarks, asked: noStories, call: "", recorded: false, steps: Map(), count: 0,
  rules: noRules, merged: false, previewed: false, waited: 0, repaired: false, why: NoReason
}
pure val initial: Builds = { current: noBuild, built: -1, marks: noMarks, whole: "", rules: noRules, carried: noRules, app: "", next: 1, notice: false }

pure def running(b: Build): bool = b.stage == Planning or b.stage == Building or b.stage == Checking
pure def isCurrent(bs: Builds, number: int): bool = number >= 1 and bs.current.number == number
pure def taskOf(b: Build, task: int): Step = if (b.steps.keys().contains(task)) b.steps.get(task) else noStep
pure def markOf(marks: List[Mark], story: int): Mark = marks.select(m => m.story == story).nthOr(0, noMark)
pure def storiesOf(marks: List[Mark]): List[int] = marks.listMap(m => m.story)

pure val whoValues = Set("person_1")
pure val revisionValues = Set(-1, 3, 5)
pure val atValues = Set(0, 60000)
pure val marksValues = Set(
  noMarks,
  List({ story: 2, title: "Book a table", mark: "m1" }),
  List({ story: 2, title: "Book a table", mark: "m2" }),
  List({ story: 2, title: "Book a table", mark: "m1" }, { story: 4, title: "Cancel a booking", mark: "m1" })
)
pure val numberValues = Set(0, 1, 2)
pure val wholeValues = Set("w1", "w2")
```

### Each build has a number of its own, and only a running build has started

```quint
pure def alwaysBuildsAreNumbered(bs: Builds): bool =
  bs.next >= 1 and 0 <= bs.current.number and bs.current.number < bs.next and
  (bs.current.stage != NotStarted implies bs.current.number >= 1) and
  (bs.current.number >= 1 implies bs.current.revision >= 0) and bs.built >= -1
```

### A project has one build at a time

A new build starts only once the last one has ended, and the design stays
open for changes while it runs: what changes meanwhile is built by the next
Update app.

```quint
pure def stepOneBuildAtATime(before: Builds, via: str, after: Builds): bool =
  after.current.number != before.current.number implies
    ((via == "create" or via == "update") and not(running(before.current)) and after.current.number == before.next)
```

### The app's name is the one Names says the project claimed

The person claims the name in Names before Create app starts; Names tells
the project the name it claimed, the same name again when the project
claims the name it already holds, and the new one when it is renamed.

```quint
pure def canNameApp(bs: Builds, app: str, by: Sender): bool = by == Names and app != ""
pure def nameApp(bs: Builds, app: str, by: Sender): Builds = { ...bs, app: app }

pure val appValues = Set("tables")
```

### Create app builds every story of the design, and is offered only before the app was first built and once it has its name

The design must have at least one story, each named once and titled, and
the app its name, so that what is built has an address.

```quint
pure def wellMarked(marks: List[Mark]): bool =
  marks.length() >= 1 and marks.every(m => m.story >= 1 and m.title != "" and marks.select(n => n.story == m.story).length() == 1)

pure def begun(kind: Kind, bs: Builds, who: str, revision: int, whole: str, at: int, marks: List[Mark], asked: List[int]): Builds =
  { ...bs, current: { ...noBuild, number: bs.next, kind: kind, who: who, revision: revision, whole: whole, began: at, stage: Planning, marks: marks, asked: asked },
    carried: noRules, next: bs.next + 1, notice: false }

pure def canCreate(bs: Builds, who: str, revision: int, whole: str, at: int, marks: List[Mark], by: Sender): bool =
  by == Person and not(running(bs.current)) and bs.built < 0 and bs.app != "" and who != "" and revision >= 0 and whole != "" and wellMarked(marks)
pure def create(bs: Builds, who: str, revision: int, whole: str, at: int, marks: List[Mark], by: Sender): Builds =
  begun(Create, bs, who, revision, whole, at, marks, storiesOf(marks))

pure def stepCreateAsksForEveryStory(before: Builds, via: str, after: Builds): bool =
  via == "create" implies (after.current.kind == Create and after.current.asked == storiesOf(after.current.marks) and before.built < 0)
```

### Update app is offered exactly when the app is out of date, and builds only what changed since the app was last built

A story changed when its title or its mark, which covers its steps and the
screens they are linked to, is not what the last build that reached its
preview was made from; a story added since has changed too. Update app is
offered whenever the app is out of date, and its list names only the
stories that changed. What changed outside them, a story taken out or a
screen no story links to, is built by steps named after no story.

```quint
pure def changedSince(was: List[Mark], now: List[Mark]): List[int] =
  now.select(m => not(was.includes(m))).listMap(m => m.story)

pure def canUpdate(bs: Builds, who: str, revision: int, whole: str, at: int, marks: List[Mark], by: Sender): bool =
  by == Person and not(running(bs.current)) and outOfDate(bs, whole) and who != "" and revision >= 0 and wellMarked(marks)
pure def update(bs: Builds, who: str, revision: int, whole: str, at: int, marks: List[Mark], by: Sender): Builds =
  begun(Update, bs, who, revision, whole, at, marks, changedSince(bs.marks, marks))

pure def stepAnUpdateAsksOnlyWhatChanged(before: Builds, via: str, after: Builds): bool =
  via == "update" implies
    (after.current.kind == Update and after.current.asked == changedSince(before.marks, after.current.marks) and
     outOfDate(before, after.current.whole))
```

### Create app estimates 25 credits and Update app 5; every provider operation reserves separately

Billing checks access when the build starts. It refuses a closed account,
an ineligible plan, exhausted credits or a pending receipt before asking a
model. A late approval for a stopped build releases the access hold.
The estimate gives the builder a planning figure. Each provider operation
reserves its own budget and settles against its own receipt.

```quint
pure def workOf(k: Kind): Work = if (k == Create) CreateApp else UpdateApp

pure def lawCreateHoldsTwentyFiveCallsAndUpdateFive(s: Size): bool =
  costOf(workOf(Create), s) == 25 * creditUnits and costOf(workOf(Update), s) == 5 * creditUnits

pure def lawFreeBuildsNothing(k: Kind, s: Size): bool = not(allowed(Free, workOf(k), s))

pure def waitingOnBilling(bs: Builds, number: int): bool =
  isCurrent(bs, number) and bs.current.stage == Planning and not(bs.current.held)

pure def canDecide(bs: Builds, number: int, granted: bool, refusal: Why, by: Sender): bool =
  by == Billing and number >= 1 and number < bs.next and (granted or refusal == OutOfCalls or refusal == NotOnPlan or refusal == Closed)
pure def decide(bs: Builds, number: int, granted: bool, refusal: Why, by: Sender): Builds =
  if (not(waitingOnBilling(bs, number))) bs
  else if (granted) { ...bs, current: { ...bs.current, held: true } }
  else { ...bs, current: { ...bs.current, stage: Refused, why: refusal } }

pure val refusalValues = Set(OutOfCalls, NotOnPlan, Closed, NoReason)
```

### Nothing is planned or built before billing grants access and the provider operation reserves credits

```quint
pure def alwaysOnlyAHeldBuildIsPlanned(bs: Builds): bool =
  (bs.current.call != "" or bs.current.count > 0 or bs.current.stage == Building or bs.current.stage == Checking) implies
    bs.current.held
```

### Planning is one recorded call, opened before the model is asked and recorded once, whatever became of the build

```quint
pure def planning(bs: Builds, number: int): bool =
  isCurrent(bs, number) and bs.current.stage == Planning and bs.current.held

pure def canOpen(bs: Builds, number: int, call: str, request: str, began: int, by: Sender): bool =
  by == Planner and planning(bs, number) and bs.current.call == "" and call != ""
pure def open(bs: Builds, number: int, call: str, request: str, began: int, by: Sender): Builds =
  { ...bs, current: { ...bs.current, call: call } }

pure def canRecord(bs: Builds, number: int, call: str, ending: str, response: str, input: int, output: int, cached: int, began: int, ended: int, by: Sender): bool =
  by == Planner and isCurrent(bs, number) and call != "" and bs.current.call == call and not(bs.current.recorded) and
  Set("Answered", "Failed", "Stopped").contains(ending) and input >= 0 and output >= 0 and cached >= 0 and cached <= input and began <= ended
pure def record(bs: Builds, number: int, call: str, ending: str, response: str, input: int, output: int, cached: int, began: int, ended: int, by: Sender): Builds =
  { ...bs, current: { ...bs.current, recorded: true } }

pure def stepPlanningOpensOneCall(before: Builds, after: Builds): bool =
  (after.current.number == before.current.number and after.current.call != before.current.call) implies before.current.call == ""

pure val callValues = Set("", "call_1")
pure val requestValues = Set("{}")
pure val beganValues = Set(0)
pure val endingValues = Set("Answered", "Failed")
pure val responseValues = Set("{}")
pure val endedValues = Set(1000)
```

### Planning writes the steps, each named after a story it was asked to build or after none, and each story's rules and formal models

A step needs only steps planned before it, and a build plans at most
sixteen. The planner writes each step's brief for its helper, which is kept
for the helper and never shown. A step's title is its story's title as the
design has it, never what the model wrote; a step that builds what lies
outside the stories is named after none and has no rules. The rules start
not checked yet. Planning ends, and building starts, once there is a step
and every story the build was asked to build has at least one rule.

```quint
pure val maxSteps = 16

pure def fitRule(r: Rule, story: int): bool = r.story == story and story >= 1 and r.text != "" and r.quint != "" and r.state == NotChecked

pure def canPlanStep(bs: Builds, number: int, story: int, needs: Set[int], rules: List[Rule], brief: str, by: Sender): bool =
  by == Planner and planning(bs, number) and bs.current.call != "" and bs.current.count < maxSteps and
  (story == 0 or bs.current.asked.includes(story)) and needs.forall(j => 0 <= j and j < bs.current.count) and
  rules.every(r => fitRule(r, story)) and brief != ""
pure def planStep(bs: Builds, number: int, story: int, needs: Set[int], rules: List[Rule], brief: str, by: Sender): Builds =
  { ...bs, current: { ...bs.current,
      steps: bs.current.steps.put(bs.current.count, { story: story, title: if (story == 0) "" else markOf(bs.current.marks, story).title, state: Waiting, activity: Idle }),
      count: bs.current.count + 1, rules: bs.current.rules.concat(rules) } }

pure def canGo(bs: Builds, number: int, by: Sender): bool =
  by == Planner and planning(bs, number) and bs.current.count >= 1 and
  bs.current.asked.every(st => bs.current.rules.some(r => r.story == st))
pure def go(bs: Builds, number: int, by: Sender): Builds = { ...bs, current: { ...bs.current, stage: Building } }

pure def named(b: Build, task: int): bool =
  (taskOf(b, task).story == 0 and taskOf(b, task).title == "") or
  (b.asked.includes(taskOf(b, task).story) and taskOf(b, task).title == markOf(b.marks, taskOf(b, task).story).title)

pure def stepEachNewStepIsNamedAfterItsStory(before: Builds, after: Builds): bool =
  (after.current.number == before.current.number and after.current.count > before.current.count) implies
    (after.current.count == before.current.count + 1 and named(after.current, before.current.count))

pure val storyValues = Set(0, 2, 4)
pure val needsValues = Set(Set(), Set(0))
pure val rulesValues = Set(
  noRules,
  List({ story: 2, text: "Two bookings never overlap", quint: "pure def alwaysNoOverlap(s: State): bool = true", proves: true, state: NotChecked }),
  List({ story: 4, text: "A booking can be cancelled", quint: "pure def sometimesCancelled(s: State): bool = true", proves: false, state: NotChecked })
)
pure val briefValues = Set("", "Build the booking screen")
```

### A build whose planning fails ends failed and settles actual provider usage

When the model cannot be reached or its plan is not whole, the build ends
failed before anything was built: a plan with one step the build may not
take is refused whole. A planning call that was opened and never recorded,
because the work asking it was cut off, is recorded failed when that work
starts again, and the build ends failed.

```quint
pure def canGiveUp(bs: Builds, number: int, by: Sender): bool =
  by == Planner and planning(bs, number) and bs.current.count == 0
pure def giveUp(bs: Builds, number: int, by: Sender): Builds =
  { ...bs, current: { ...bs.current, stage: Failed, why: Unplanned }, notice: true }
```

### Progress is read from the state of the work: each step is waiting, working, being tidied up or done, with what its helper does from a fixed list

The swarm says how a step's work goes, with what its helper is doing in
words of a fixed list, never anything a model wrote; while it is not at
work it does nothing. Once every step's work is merged the build is
checking the whole. A step the result's checks sent back for a fix is added
as a step of its own, named after no story.

```quint
pure def canMove(bs: Builds, number: int, task: int, progress: StepState, activity: Activity, merged: bool, by: Sender): bool =
  by == Swarm and number >= 1 and task >= 0 and (progress == Working or progress == Repairing or activity == Idle)
pure def move(bs: Builds, number: int, task: int, progress: StepState, activity: Activity, merged: bool, by: Sender): Builds =
  if (not(isCurrent(bs, number)) or not(bs.current.stage == Building or bs.current.stage == Checking) or task > bs.current.count) bs
  else { ...bs, current: { ...bs.current,
    steps: bs.current.steps.put(task, { ...(if (task == bs.current.count) noStep else taskOf(bs.current, task)), state: progress, activity: activity }),
    count: if (task == bs.current.count) bs.current.count + 1 else bs.current.count,
    repaired: bs.current.repaired or progress == Repairing,
    stage: if (merged) Checking else Building } }

pure def stepStepsMoveOnlyWithTheWork(before: Builds, via: str, after: Builds): bool =
  (after.current.number == before.current.number and after.current.steps != before.current.steps) implies
    (via == "planStep" or via == "move")

pure val taskValues = Set(-1, 0, 1)
pure val progressValues = Set(Waiting, Working, Repairing, Done)
pure val activityValues = Set(Idle, Writing)
pure val mergedValues = Set(false, true)
```

### A step that fails is tidied up by the system, with every retry charged for actual usage

A step whose checks failed, whose work no longer merged or whose machine was
lost is shown as being tidied up, "Nothing for you to do", until its work is
done again. Repairs share the build's access approval. Each retry must
secure a fresh budget before it starts.

```quint
pure def stepCallsAreHeldOnlyAsABuildStarts(before: Builds, via: str, after: Builds): bool =
  (after.current.held and not(before.current.held) and after.current.number == before.current.number) implies via == "decide"
```

### Checks set each rule's state: proved, tested or failing

The result of a successful proof or test script applies only to the rules
it reports for that commit and stage. The story number, sentence and
formal model all have to match. A step checks the story it builds. A
step fixing the whole app and a check on main can cover every story.
For each eligible rule without a matching report, that stage leaves the
state at not checked yet, even if a previous attempt reported a success.
An absent script supplies no report. When a proof stage fails, the
affected story's proof rules show failing. A test stage failure applies
only to its test rules. Results for unchanged stories are carried
separately while main checks the new version. Nobody else changes a
rule, and a person sees them only in Advanced mode. These are the app's
reported results. A report is not an independent certification.

```quint
type ReportedRule = { story: int, text: str, quint: str }

pure def reportedState(r: Rule, result: Check, reported: List[ReportedRule]): Check =
  if (result == Failing or reported.includes({ story: r.story, text: r.text, quint: r.quint })) result
  else NotChecked

pure val rValues = Set(
  { story: 2, text: "Two bookings never overlap", quint: "pure def alwaysNoOverlap(s: State): bool = true", proves: true, state: Proved },
  { story: 4, text: "A booking can be cancelled", quint: "pure def sometimesCancelled(s: State): bool = true", proves: false, state: Tested }
)

pure def lawAnEmptyReportProvesNothing(r: Rule, result: Check): bool =
  result != Failing implies reportedState(r, result, List()) == NotChecked

pure def fitsResult(r: Rule, result: Check, failedProof: bool): bool =
  if (result == Failing) r.proves == failedProof else (result == Proved and r.proves) or (result == Tested and not(r.proves))

pure def checkedRules(rules: List[Rule], story: int, result: Check, failedProof: bool, reported: List[ReportedRule]): List[Rule] =
  rules.listMap(r => if ((story == 0 or r.story == story) and fitsResult(r, result, failedProof)) { ...r, state: reportedState(r, result, reported) } else r)

pure def carriedRules(bs: Builds): List[Rule] =
  if (bs.carried.length() > 0) bs.carried
  else bs.rules.select(r => not(bs.current.asked.includes(r.story)) and storiesOf(bs.current.marks).includes(r.story)).listMap(r => { ...r, state: NotChecked })

pure def storyChecked(b: Build, task: int): int = if (task < 0) 0 else taskOf(b, task).story

pure def canCheck(bs: Builds, number: int, task: int, result: Check, failedProof: bool, reported: List[ReportedRule], by: Sender): bool =
  by == Checks and number >= 1 and task >= -1 and result != NotChecked
pure def check(bs: Builds, number: int, task: int, result: Check, failedProof: bool, reported: List[ReportedRule], by: Sender): Builds =
  val story = storyChecked(bs.current, task)
  if (not(isCurrent(bs, number)) or task >= bs.current.count or not(bs.current.stage == Building or bs.current.stage == Checking)) bs
  else { ...bs,
    carried: if (task < 0) checkedRules(carriedRules(bs), 0, result, failedProof, reported) else bs.carried,
    current: { ...bs.current, rules: checkedRules(bs.current.rules, story, result, failedProof, reported) } }

pure def stepRuleStatesComeFromChecks(before: Builds, via: str, after: Builds): bool =
  (after.current.number == before.current.number and (after.current.rules != before.current.rules or after.carried != before.carried)) implies
    (via == "planStep" or via == "check")

pure val resultValues = Set(Proved, Tested, Failing)
pure val bookingReport: List[ReportedRule] = List({ story: 2, text: "Two bookings never overlap", quint: "pure def alwaysNoOverlap(s: State): bool = true" })
pure val reportedValues = Set(List(), bookingReport)
```

### A build becomes the app’s current version only after merge, checks and a live preview

The swarm says the work is merged and the checks on the result passed;
hosting says the preview went live with it, once it is uploaded, naming the
build whose work it is, so a word about another build changes nothing.
Either may come first. The build then releases its access hold and records
the version of the design
and the stories it was made from, with each story's rules: those it wrote
for the stories it was asked to build, and, for each other story still in
the design, the rules the app was built with before. These unchanged
definitions start with no credit from earlier versions. Only the checks
on main can give them a result for this version. A failed, stopped or
refused build changes nothing the app was built from, and the preview and the published
app stay as they were; only a build whose preview was late (below) may
still show up in the preview.

```quint
pure def keptRules(b: Build, bs: Builds): List[Rule] =
  b.rules.concat(carriedRules(bs))

pure def readied(b: Build, bs: Builds): Builds =
  { ...bs, current: { ...b, stage: PreviewReady, previewed: true }, built: b.revision, marks: b.marks, whole: b.whole, rules: keptRules(b, bs), notice: true }

pure def canReady(bs: Builds, number: int, by: Sender): bool = by == Hosting and number >= 1
pure def ready(bs: Builds, number: int, by: Sender): Builds =
  if (not(isCurrent(bs, number)) or not(bs.current.stage == Building or bs.current.stage == Checking)) bs
  else if (bs.current.merged) readied(bs.current, bs)
  else { ...bs, current: { ...bs.current, previewed: true } }

pure def canFinish(bs: Builds, number: int, close: Ending, by: Sender): bool = by == Swarm and number >= 1
pure def finish(bs: Builds, number: int, close: Ending, by: Sender): Builds =
  if (not(isCurrent(bs, number)) or not(bs.current.stage == Building or bs.current.stage == Checking)) bs
  else if (close == GoalDone) (if (bs.current.previewed) readied(bs.current, bs) else { ...bs, current: { ...bs.current, merged: true, stage: Checking } })
  else if (close == GoalFailed) { ...bs, current: { ...bs.current, stage: Failed, why: Broken }, notice: true }
  else { ...bs, current: { ...bs.current, stage: Stopped, why: Halted } }

pure def uses(before: Builds, after: Builds): bool =
  after.current.number == before.current.number and running(before.current) and after.current.stage == PreviewReady

pure def givesBack(before: Builds, after: Builds): bool =
  after.current.number == before.current.number and before.current.held and running(before.current) and
  (after.current.stage == Failed or after.current.stage == Stopped)

pure def stepOnlyAReadyBuildChangesTheApp(before: Builds, after: Builds): bool =
  (after.built != before.built or after.marks != before.marks or after.whole != before.whole or after.rules != before.rules) implies
    (uses(before, after) and after.built == after.current.revision and after.marks == after.current.marks and after.whole == after.current.whole)

pure def stepAStoppedOrFailedBuildUsesNothing(before: Builds, after: Builds): bool =
  givesBack(before, after) implies (not(uses(before, after)) and after.built == before.built)

pure val closeValues = Set(GoalDone, GoalFailed, GoalStopped)
```

### A build whose preview does not go live within half an hour of its work being checked ends failed

Hosting may never say the preview went live: its upload keeps being
refused, or it is not set up. Once the work is merged and checked,
slop.tech notes when the build began waiting for its preview; when half an
hour has passed with no word from hosting, the build fails and releases its
access hold. Provider receipts still settle. Its work is already merged into the app's
code, so the next build starts from it, and the preview shows it if
hosting puts that version up later; the published app stays as it was.

```quint
pure val previewWait = 1800000

pure def awaitingPreview(bs: Builds, number: int): bool =
  isCurrent(bs, number) and bs.current.stage == Checking and bs.current.merged and not(bs.current.previewed)

pure def canWaitForPreview(bs: Builds, number: int, now: int, by: Sender): bool =
  by == Planner and awaitingPreview(bs, number) and bs.current.waited == 0 and now > 0
pure def waitForPreview(bs: Builds, number: int, now: int, by: Sender): Builds =
  { ...bs, current: { ...bs.current, waited: now } }

pure def canExpire(bs: Builds, number: int, now: int, by: Sender): bool =
  by == Planner and awaitingPreview(bs, number) and bs.current.waited > 0 and now >= bs.current.waited + previewWait
pure def expire(bs: Builds, number: int, now: int, by: Sender): Builds =
  { ...bs, current: { ...bs.current, stage: Failed, why: Broken }, notice: true }

pure val eval_witness_canExpire = (
  ("nameApp", "tables", Names),
  ("create", "person_1", 3, "w1", 0, List({ story: 2, title: "Book a table", mark: "m1" }), Person),
  ("decide", 1, true, NoReason, Billing),
  ("open", 1, "call_1", "{}", 0, Planner),
  ("planStep", 1, 2, Set(), List({ story: 2, text: "Two bookings never overlap", quint: "pure def alwaysNoOverlap(s: State): bool = true", proves: true, state: NotChecked }), "Build the booking screen", Planner),
  ("go", 1, Planner),
  ("move", 1, 0, Done, Idle, true, Swarm),
  ("finish", 1, GoalDone, Swarm),
  ("waitForPreview", 1, 60000, Planner),
  ("expire", 1, 1860000, Planner)
)
```

### The app is out of date exactly when the design differs from the one it was last built from

Each build keeps a mark of the whole design it was made from: its screens,
their elements and its stories. Any change after the build, a story taken
out or a screen no story links to included, makes the design differ, and
Update app builds it; an Undo back to what was built does not. Before the
first build the app is not out of date: it is not built.

```quint
pure def outOfDate(bs: Builds, whole: str): bool = bs.built >= 0 and whole != bs.whole

pure def lawOnlyABuiltAppIsOutOfDate(bs: Builds, whole: str): bool = outOfDate(bs, whole) implies bs.built >= 0
```

### A finish is noticed: the person gets an email and a notice in the project, until they dismiss it

A build that reaches Preview ready or fails is told to the person who
pressed the button, by an email whose link opens the project's App tab and
by a banner in the project and a dot on its card. A failed build says
"Something went wrong. Try again", never a stack trace, and is listed for
staff with its trace.

```quint
pure def canDismiss(bs: Builds, by: Sender): bool = by == Person and bs.notice
pure def dismiss(bs: Builds, by: Sender): Builds = { ...bs, notice: false }

pure def stepAFinishIsNoticed(before: Builds, after: Builds): bool =
  (after.current.number == before.current.number and running(before.current) and
   (after.current.stage == PreviewReady or after.current.stage == Failed)) implies after.notice
```

### A build can be created, repaired and reach its preview, and the app updated

```quint
pure val bookTable: List[Mark] = List({ story: 2, title: "Book a table", mark: "m1" })
pure val bookTableChanged: List[Mark] = List({ story: 2, title: "Book a table", mark: "m2" })
pure val bookingRule: List[Rule] = List({ story: 2, text: "Two bookings never overlap", quint: "pure def alwaysNoOverlap(s: State): bool = true", proves: true, state: NotChecked })

pure def sometimesPreviewReady(bs: Builds): bool = bs.current.stage == PreviewReady and bs.built >= 0

pure val eval_witness_sometimesPreviewReady = (
  ("nameApp", "tables", Names),
  ("create", "person_1", 3, "w1", 0, bookTable, Person),
  ("decide", 1, true, NoReason, Billing),
  ("open", 1, "call_1", "{}", 0, Planner),
  ("planStep", 1, 2, Set(), bookingRule, "Build the booking screen", Planner),
  ("go", 1, Planner),
  ("move", 1, 0, Done, Idle, true, Swarm),
  ("ready", 1, Hosting),
  ("finish", 1, GoalDone, Swarm)
)

pure def sometimesRepairedThenReady(bs: Builds): bool = bs.current.stage == PreviewReady and bs.current.repaired

pure val eval_witness_sometimesRepairedThenReady = (
  ("nameApp", "tables", Names),
  ("create", "person_1", 3, "w1", 0, bookTable, Person),
  ("decide", 1, true, NoReason, Billing),
  ("open", 1, "call_1", "{}", 0, Planner),
  ("planStep", 1, 2, Set(), bookingRule, "Build the booking screen", Planner),
  ("go", 1, Planner),
  ("move", 1, 0, Working, Writing, false, Swarm),
  ("move", 1, 0, Repairing, Idle, false, Swarm),
  ("move", 1, 0, Done, Idle, true, Swarm),
  ("finish", 1, GoalDone, Swarm),
  ("ready", 1, Hosting)
)

pure def sometimesUpdated(bs: Builds): bool = bs.current.kind == Update and bs.current.stage == PreviewReady

pure val eval_witness_sometimesUpdated = (
  ("nameApp", "tables", Names),
  ("create", "person_1", 3, "w1", 0, bookTable, Person),
  ("decide", 1, true, NoReason, Billing),
  ("open", 1, "call_1", "{}", 0, Planner),
  ("planStep", 1, 2, Set(), bookingRule, "Build the booking screen", Planner),
  ("go", 1, Planner),
  ("move", 1, 0, Done, Idle, true, Swarm),
  ("finish", 1, GoalDone, Swarm),
  ("ready", 1, Hosting),
  ("update", "person_1", 5, "w2", 60000, bookTableChanged, Person),
  ("decide", 2, true, NoReason, Billing),
  ("open", 2, "call_1", "{}", 0, Planner),
  ("planStep", 2, 2, Set(), bookingRule, "Build the booking screen", Planner),
  ("go", 2, Planner),
  ("move", 2, 0, Done, Idle, true, Swarm),
  ("ready", 2, Hosting),
  ("finish", 2, GoalDone, Swarm)
)

pure def sometimesUpdatedOutsideTheStories(bs: Builds): bool =
  bs.current.kind == Update and bs.current.asked.length() == 0 and bs.current.stage == Building

pure val eval_witness_sometimesUpdatedOutsideTheStories = (
  ("nameApp", "tables", Names),
  ("create", "person_1", 3, "w1", 0, bookTable, Person),
  ("decide", 1, true, NoReason, Billing),
  ("open", 1, "call_1", "{}", 0, Planner),
  ("planStep", 1, 2, Set(), bookingRule, "Build the booking screen", Planner),
  ("go", 1, Planner),
  ("move", 1, 0, Done, Idle, true, Swarm),
  ("finish", 1, GoalDone, Swarm),
  ("ready", 1, Hosting),
  ("update", "person_1", 5, "w2", 60000, bookTable, Person),
  ("decide", 2, true, NoReason, Billing),
  ("open", 2, "call_1", "{}", 0, Planner),
  ("planStep", 2, 0, Set(), noRules, "Take out what the design no longer has", Planner),
  ("go", 2, Planner)
)

pure def sometimesRulesProved(bs: Builds): bool = bs.current.rules.some(r => r.state == Proved)

pure val eval_witness_sometimesRulesProved = (
  ("nameApp", "tables", Names),
  ("create", "person_1", 3, "w1", 0, bookTable, Person),
  ("decide", 1, true, NoReason, Billing),
  ("open", 1, "call_1", "{}", 0, Planner),
  ("record", 1, "call_1", "Answered", "{}", 1, 1, 0, 0, 1000, Planner),
  ("planStep", 1, 2, Set(), bookingRule, "Build the booking screen", Planner),
  ("go", 1, Planner),
  ("check", 1, 0, Proved, false, bookingReport, Checks)
)

pure def sometimesAFixStep(bs: Builds): bool = taskOf(bs.current, bs.current.count - 1).story == 0 and bs.current.count >= 2

pure val eval_witness_sometimesAFixStep = (
  ("nameApp", "tables", Names),
  ("create", "person_1", 3, "w1", 0, bookTable, Person),
  ("decide", 1, true, NoReason, Billing),
  ("open", 1, "call_1", "{}", 0, Planner),
  ("planStep", 1, 2, Set(), bookingRule, "Build the booking screen", Planner),
  ("go", 1, Planner),
  ("move", 1, 0, Done, Idle, true, Swarm),
  ("move", 1, 1, Working, Writing, false, Swarm)
)
```

### A build can fail, be refused or be stopped; actual provider usage still settles

```quint
pure def sometimesFailed(bs: Builds): bool = bs.current.stage == Failed and bs.current.why == Broken

pure val eval_witness_sometimesFailed = (
  ("nameApp", "tables", Names),
  ("create", "person_1", 3, "w1", 0, bookTable, Person),
  ("decide", 1, true, NoReason, Billing),
  ("open", 1, "call_1", "{}", 0, Planner),
  ("planStep", 1, 2, Set(), bookingRule, "Build the booking screen", Planner),
  ("go", 1, Planner),
  ("finish", 1, GoalFailed, Swarm)
)

pure def sometimesRefused(bs: Builds): bool = bs.current.stage == Refused and bs.current.why == NotOnPlan

pure val eval_witness_sometimesRefused = (
  ("nameApp", "tables", Names),
  ("create", "person_1", 3, "w1", 0, bookTable, Person),
  ("decide", 1, false, NotOnPlan, Billing)
)

pure def sometimesStoppedWhileBuilding(bs: Builds): bool = bs.current.stage == Stopped and bs.current.count >= 1

pure val eval_witness_sometimesStoppedWhileBuilding = (
  ("nameApp", "tables", Names),
  ("create", "person_1", 3, "w1", 0, bookTable, Person),
  ("decide", 1, true, NoReason, Billing),
  ("open", 1, "call_1", "{}", 0, Planner),
  ("planStep", 1, 2, Set(), bookingRule, "Build the booking screen", Planner),
  ("go", 1, Planner),
  ("stop", Person)
)
```

## Story: Stop a build

> As a person building an app, I want to stop a build I no longer want, so
> that no further work starts and I pay only for work already performed.

### Stopping a build before it is finishing, or deleting its project, ends it and settles actual usage

The work under it is stopped, and the preview and the published app stay
as they were. Steps whose work was already merged into the app's code stay
merged: the next build starts from them, and its preview shows them. Once
its work is merged and checked, or its preview has gone live, the build is
finishing: its new version is already on its way to the preview, so Stop is
no longer offered, the build says it is almost done, and it finishes as any
build does. Deleting the project still ends a finishing build and removes
the app. Work already performed remains billable. Staff suspending the account ends its
running build the same way, as halted, whatever it was doing, so a build
still planning never sets its goal running
([Identity](../identity/index.md#suspending-an-account-stops-its-work-and-nothing-new-starts-until-it-is-reinstated)).

```quint
pure def finishing(b: Build): bool = b.merged or b.previewed

pure def canStop(bs: Builds, by: Sender): bool = by == Person and running(bs.current) and not(finishing(bs.current))
pure def stop(bs: Builds, by: Sender): Builds = { ...bs, current: { ...bs.current, stage: Stopped, why: NoReason } }

pure def canWithdraw(bs: Builds, by: Sender): bool = (by == Projects or by == Identity) and running(bs.current)
pure def withdraw(bs: Builds, by: Sender): Builds =
  { ...bs, current: { ...bs.current, stage: Stopped, why: if (by == Identity) Halted else NoReason } }
```

## Story: Choose a runner and authorize native work

> As the project owner, I want each build, preview and submission to use
> the runner I selected and to see the credit budget before it starts.

### Native work requires authoritative pricing and an enforceable credit budget on every operating system

Slop reserves credits before dispatch and charges once when the authenticated
host accepts the attempt. A build reserves 1.8 credits for up to 30 minutes,
a device preview 0.45 for up to 10 minutes, and submission 0.45 for up to
five minutes. Prices include the provider markup. The host enforces the
deadline even if a preview remains active. A retry after a confirmed failure
is a new attempt. Recovering an acknowledged job uses the same operation,
including payer, organization, project, platform, application and source
commit. A refusal before work releases the hold. After a lost response, the
wallet's scheduled check and reopening the project both read the authenticated
host's durable acceptance for that request. This also recovers a preview
after a reload and a corrected submission after an earlier rejection.
Only an exact match for the reservation and price settles it. Missing or
contradictory evidence keeps the hold. Recovery never starts more work.
Reading status, history and artifacts costs no credits.

```quint
type NativeEngine = InternalNative | GitHubNative | BlockedNative
pure def nativeSeconds(operation: str): int =
  if (operation == "build") 1800 else if (operation == "preview") 600 else if (operation == "submit") 300 else 0
pure def nativeBuyerMicro(operation: str): int =
  if (operation == "build") 1000000 else if (operation == "preview" or operation == "submit") 250000 else 0
pure def nativeReserve(engine: NativeEngine, operation: str): int =
  if (engine == InternalNative or (engine == GitHubNative and operation == "preview")) debitOf(Compute, nativeBuyerMicro(operation))
  else 0
pure def nativeQuoteMatches(engine: NativeEngine, operation: str, buyerMicro: int, reserved: int, seconds: int): bool =
  reserved > 0 and reserved == nativeReserve(engine, operation) and buyerMicro == nativeBuyerMicro(operation) and
  seconds > 0 and seconds <= nativeSeconds(operation)
pure def lawNativeHoldsCoverTheQuote(engine: NativeEngine, operation: str, buyerMicro: int, reserved: int, seconds: int): bool =
  nativeQuoteMatches(engine, operation, buyerMicro, reserved, seconds) implies
    (engine != BlockedNative and reserved == debitOf(Compute, buyerMicro) and
    ((operation == "build" and seconds <= 1800 and reserved == 3600000) or
     (operation == "preview" and seconds <= 600 and reserved == 900000) or
     (operation == "submit" and seconds <= 300 and reserved == 900000)))
```

### GitHub native execution keeps its authority and costs no Slop credits

When an owner connects GitHub Actions, signing and submission run on the
project's own workflow. The private repository, installation, main commit,
workflow, protected environment and Ed25519 publisher key are verified before
dispatch. An explicit GitHub refusal releases only the unchanged reservation
for retry. Reconcile an uncertain response by the unique operation name
without dispatching twice. Missing configuration, a suspended connection or conflicting
evidence must stop work. Slop cannot silently replace the selected runner.
Only the separate publisher tools checkout runs with the protected environment.
Each operation records the approving owner in Slop. A GitHub-hosted runner
on its first attempt must present a fresh GitHub identity token bound to the
repository, protected environment, workflow commit, run, operation and step.
Slop grants preparation once and then execution once within 15 minutes.
Each grant rechecks owner access, project availability, the current checked
version and client digest, the connection epoch and the protected environment.
An upload must still match the approved build, run, package and store.
A confirmed terminal failure before execution rejects that submission and
permits a fresh approval. Once execution is authorized, an uncertain
outcome blocks another handoff until the publisher confirms its status.
If a completed run lost its receipt after execution was authorized, the
publisher may sign a fresh status with a sequence above one using that
run’s original operation. A handoff artifact alone cannot confirm a release.
This also applies when GitHub reports success but the original submission
receipt has expired or is missing from a complete listing. Until a fresh
signed update arrives, that submission stays unconfirmed and holds its
destination. Incomplete or conflicting evidence never confirms a submission.

Build history shows the last ten builds for the selected platform and
current connection. It reads saved results without downloading packages
or changing any approval. A build without a verified result is unconfirmed
until refreshed. A locally expired build with no submissions leaves the
list. Selecting a build checks the original run. Missing or expired packages
cannot be downloaded, previewed or submitted. They do not prevent an owner
from reading the recorded submissions or inspecting another build.
At preparation and execution Slop checks that the upload still has the
approved ID and belongs to the same successful build run and signed receipt.
A Snap promotion and its later updates must keep the approved candidate
revision. A saved final store decision remains readable even if the store
workflow is later rerun. Changing the connection hides previous builds.
When checking a build fails, clear its downloads and launch actions.
Keep Stop preview available for the original job and device session.

The workflow receives a short-lived link to the checked client. Slop
verifies the signed run receipt and exact package digest before a download,
preview or store approval. GitHub builds and uploads use no Slop credits.
Opening a Slop-hosted device still needs an explicit paid preview budget.
Apps that depend on their web address for sign-in or saved data stay on
the web. Check the client for the reserved `/_slop` path before authorizing
a native build, including a path assembled from this base and a suffix.
Documentation and source maps are not part of the running client.

```quint
pure def nativeEngine(linked: bool, suspended: bool, workflow: str): NativeEngine =
  if (suspended) BlockedNative else if (linked and workflow != "") GitHubNative else InternalNative
pure def lawSelectedActionsNeverFallsBack(suspended: bool, workflow: str): bool =
  workflow != "" implies nativeEngine(true, suspended, workflow) != InternalNative
pure def lawNativeActionsAreFree(operation: str): bool =
  nativeReserve(GitHubNative, operation) == (if (operation == "preview") 900000 else 0)
```

## Story: Download the app's code

> As a person who built an app, I want to download its code in Advanced
> mode, so that leaving slop.tech is easy and the app stays mine.

With Advanced mode on, the App tab offers Download app code, a shortcut to
Export project with the preview's version chosen, which saves that version's
source ZIP ([Hosting](../hosting/index.md#a-builder-can-restore-any-published-release-while-the-site-is-up-and-the-version-they-saw-is-still-current)):
the files on main as a run of the checks on main last built the version from
them ([Checks](../checks/index.md#story-check-every-change)). So the code of
a preview staff took down, or of a deleted project, is never handed out. A
run that is still building, fails, is cancelled or loses its branch cannot
replace that download. A version built before slop.tech kept app code has
none to download: Hosting refuses its code with an answer of its own, and
the dialog tells the person to Update app first, since the version Update
app builds keeps its code
([Hosting](../hosting/index.md#hosting-declares-its-cross-area-wires-and-tools)).

### Download app code is offered only once a build made the app's preview

The owner sees it on Free as on any plan and while their account is paused,
and so does someone invited to edit while they are an editor
([Hosting](../hosting/index.md#exporting-a-version-does-not-depend-on-the-owners-plan-on-a-pause-of-the-published-app-or-on-a-paused-account)).
Before the app was first built there is no code to download, and it is not
offered; it is first offered when a build's preview is ready. Once staff
took down every version the app was built to, Hosting no longer offers it.

```quint
pure def codeOffered(bs: Builds): bool = bs.built >= 0

pure def stepCodeIsFirstOfferedWhenAPreviewIsReady(before: Builds, after: Builds): bool =
  (not(codeOffered(before)) and codeOffered(after)) implies after.current.stage == PreviewReady
```

## Story: Wire and tool bindings for builds

> As the control plane, I want the builds' wires and tools declared beside
> the build, so that holding and settling calls, recording the planning
> call, driving the swarm and hearing from checks and hosting are checked
> against the spec.

### Builds declares its cross-area wires and tools

A build holds access on the plan of the person who pressed the button. It
releases that hold when it finishes, fails or stops, including a late
approval for a stopped build. Each provider operation reserves and
settles credits independently.
The planning call is opened in models before the gateway is asked and
settled there once recorded. Each planned step becomes a task of the
build's own goal in the swarm, the goal starts once every step is planned,
and Stop stops it. The swarm reports each task's work and how the goal
ended, checks what a run found of the rules, hosting that the preview
went live, and names the name the project claimed. Billing, which holds
the person's address with their plan, emails them how the build ended,
with a link to the project's App tab.
Creating, updating, stopping and dismissing a notice need the right to
build; reading a build needs the right to open the preview; a task's helper
reads its brief with the run token of the container that holds the task.

```quint
import tool as T from "../kinds/tool"
import wire as W from "../kinds/wire"

pure val emitBuildsReserveBilling: W::Wire = {
  name: "buildsReserveBilling", side: W::Emit, from: "builds",
  after: Set("create", "update"), to: "billing",
  does: "reserve", as: "Builds", onRefused: W::Drop, machine: reflected
}
pure val acceptBillingDecideBuilds: W::Wire = {
  name: "billingDecideBuilds", side: W::Accept, from: "billing",
  after: Set("reserve"), to: "builds",
  does: "decide", as: "Billing", onRefused: W::Drop, machine: reflected
}
pure val emitBuildsCommitBilling: W::Wire = {
  name: "buildsCommitBilling", side: W::Emit, from: "builds",
  after: Set("ready", "finish"), to: "billing",
  does: "commit", as: "Builds", onRefused: W::Drop, machine: reflected
}
pure val emitBuildsReleaseBilling: W::Wire = {
  name: "buildsReleaseBilling", side: W::Emit, from: "builds",
  after: Set("decide", "giveUp", "finish", "expire", "stop", "withdraw"), to: "billing",
  does: "release", as: "Builds", onRefused: W::Drop, machine: reflected
}
pure val emitBuildsAskModels: W::Wire = {
  name: "buildsAskModels", side: W::Emit, from: "builds",
  after: Set("open"), to: "models",
  does: "openAsked", as: "Builds", onRefused: W::Drop, machine: reflected
}
pure val emitBuildsSettleModels: W::Wire = {
  name: "buildsSettleModels", side: W::Emit, from: "builds",
  after: Set("record"), to: "models",
  does: "finishAsked", as: "Builds", onRefused: W::Drop, machine: reflected
}
pure val emitBuildsOpenSwarm: W::Wire = {
  name: "buildsOpenSwarm", side: W::Emit, from: "builds",
  after: Set("planStep"), to: "swarm",
  does: "planTask", as: "Builds", onRefused: W::Drop, machine: reflected
}
pure val emitBuildsRunSwarm: W::Wire = {
  name: "buildsRunSwarm", side: W::Emit, from: "builds",
  after: Set("go"), to: "swarm",
  does: "planGoal", as: "Builds", onRefused: W::Drop, machine: reflected
}
pure val emitBuildsStopSwarm: W::Wire = {
  name: "buildsStopSwarm", side: W::Emit, from: "builds",
  after: Set("stop", "withdraw"), to: "swarm",
  does: "stopGoal", as: "Builds", onRefused: W::Drop, machine: reflected
}
pure val acceptSwarmStepBuilds: W::Wire = {
  name: "swarmStepBuilds", side: W::Accept, from: "swarm",
  after: Set("start", "report", "handIn", "passChecks", "merge", "failChecks", "conflict", "loseTask", "recordChecks"), to: "builds",
  does: "move", as: "Swarm", onRefused: W::Drop, machine: reflected
}
pure val acceptSwarmFinishBuilds: W::Wire = {
  name: "swarmFinishBuilds", side: W::Accept, from: "swarm",
  after: Set("recordChecks", "failChecks", "conflict", "loseTask", "setSuspended", "abandon"), to: "builds",
  does: "finish", as: "Swarm", onRefused: W::Drop, machine: reflected
}
pure val acceptChecksRulesBuilds: W::Wire = {
  name: "checksRulesBuilds", side: W::Accept, from: "checks",
  after: Set("runStage", "reuseStage", "skipStage", "openFailure"), to: "builds",
  does: "check", as: "Checks", onRefused: W::Drop, machine: reflected
}
pure val acceptHostingReadyBuilds: W::Wire = {
  name: "hostingReadyBuilds", side: W::Accept, from: "hosting",
  after: Set("goLive"), to: "builds",
  does: "ready", as: "Hosting", onRefused: W::Drop, machine: reflected
}
pure val acceptNamesNameBuilds: W::Wire = {
  name: "namesNameBuilds", side: W::Accept, from: "hosting__names",
  after: Set("claim", "rename"), to: "builds",
  does: "nameApp", as: "Names", onRefused: W::Drop, machine: reflected
}
pure val emitBuildsTellBilling: W::Wire = {
  name: "buildsTellBilling", side: W::Emit, from: "builds",
  after: Set("giveUp", "ready", "finish", "expire"), to: "billing",
  does: "tell", as: "Builds", onRefused: W::Drop, machine: reflected
}
pure val acceptIdentityStopBuilds: W::Wire = {
  name: "identityStopBuilds", side: W::Accept, from: "identity",
  after: Set("suspend"), to: "builds",
  does: "withdraw", as: "Identity", onRefused: W::Drop, machine: reflected
}
pure val acceptProjectsStopBuilds: W::Wire = {
  name: "projectsStopBuilds", side: W::Accept, from: "projects",
  after: Set("remove", "removeWithOrganization"), to: "builds",
  does: "withdraw", as: "Projects", onRefused: W::Drop, machine: reflected
}

pure val toolCreate: T::Tool = {
  name: "create", fullName: "builds_create", does: T::Sends("create"), as: Set("Person"),
  needs: "Build", surfaces: Set(T::Web), machine: reflected
}
pure val toolUpdate: T::Tool = {
  name: "update", fullName: "builds_update", does: T::Sends("update"), as: Set("Person"),
  needs: "Build", surfaces: Set(T::Web), machine: reflected
}
pure val toolStop: T::Tool = {
  name: "stop", fullName: "builds_stop", does: T::Sends("stop"), as: Set("Person"),
  needs: "Build", surfaces: Set(T::Web), machine: reflected
}
pure val toolDismiss: T::Tool = {
  name: "dismiss", fullName: "builds_dismiss", does: T::Sends("dismiss"), as: Set("Person"),
  needs: "Build", surfaces: Set(T::Web), machine: reflected
}
pure val toolReadBuild: T::Tool = {
  name: "readBuild", fullName: "builds_readBuild", does: T::Reads, as: Set(),
  needs: "Preview", surfaces: Set(T::Web), machine: reflected
}
pure val toolReadBrief: T::Tool = {
  name: "readBrief", fullName: "builds_readBrief", does: T::Reads, as: Set(),
  needs: "Nothing", surfaces: Set(T::Run), machine: reflected
}
```
