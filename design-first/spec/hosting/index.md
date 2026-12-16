# Hosting

One project's app where people reach it: the preview, which is the newest
version of the app that passed its checks, and the published app, which is
the version the person published. Versions are numbered in the order their
checks passed, from 1, and 0 means none. The app's name, unique across
slop.tech, is kept on the platform in [Names](./names.md), and a domain of
the person's own in [Domains](./domains.md).
Why: [PRD, Preview, publish and domains](../product/prd.md#preview-publish-and-domains).

The preview answers at `<name>--preview.slop.tech` and the published app at
`<name>.slop.tech`. Hosting serves the files from a checked build. Each
address also keeps what its app's users save and who of them signed in, on
slop.tech, behind the address's own `/_slop/`, as [Keep what my app's users
save](#story-keep-what-my-apps-users-save) says; nothing about it is offered
to set up or choose, and downloading the project or restoring a release
leaves it where it is. Every page of the
preview and of the published app ends in slop.tech's slim bar with its
address and "Report this page". Public pages can also name the app and
maker. Private previews keep those names off the bar. A slow or unavailable
directory cannot prevent the page opening. See
[Sharing](../review/index.md#story-take-down-what-breaks-the-rules).

## Story: Open the preview

> As a person making an app, I want every finished build to appear at my
> preview address, and only the people I chose to be able to open it, so
> that I can try it and show it before it is public.

### An app has a preview, a published version and the one published before it, whether the published app is up, who may open the preview, and what billing or staff took down

The app keeps a list of published versions. It also knows the run whose checks made its newest preview, and the
newest version uploaded to answer at the preview address. What staff took
down is kept as the reason they gave, and nothing while it is up. It also
knows the plan of the project's owner, which sets how much each of its
addresses keeps. It remembers the latest plan revision and whether billing
has answered since the app was created or restored. It also knows which of
its versions take sign-in asks only with a puzzle, as [the sign-in
rules](#an-address-whose-version-asks-for-sign-in-mail-only-with-a-worked-puzzle-takes-no-ask-without-one-and-hosting-notes-such-a-version-from-its-pages-as-it-puts-it-up)
say.

Who is asking is what they are to the project, its owner, someone who can
edit or someone who can view, and what that may do is the permission table
of [Identity](../identity/index.md#each-role-may-do-what-its-row-of-the-permission-table-says-and-nothing-else).
Checks deliver a passed run as the Owner. The sharing of the App preview
part is Review's, Billing pauses the published app and tells it the owner's plan, Staff take a preview or
a published app down, Projects withdraws both while the project is
deleted and takes them away for good when it is purged, and Domains tells
the app whenever its domain moves.

```quint
import identity as I from "../identity"
import prices as Pr from "../billing/prices"
type Sender = Owner | Editor | Viewer | Outsider | Staff | Review | Billing | Projects | Domains
type Audience = Invited | Anyone
type Part = ThePreview | ThePublished
type App = {
  preview: int, passed: str, live: int, published: int, previous: int, released: List[int], online: bool,
  audience: Audience, epoch: int,
  paused: bool, previewDown: str, publishedDown: str, withdrawn: bool, gone: bool,
  plan: Pr::Plan, planHeard: bool, planRevision: int, puzzleOnly: List[int]
}

pure val initial: App = {
  preview: 0, passed: "", live: 0, published: 0, previous: 0, released: List(), online: false,
  audience: Invited, epoch: 0,
  paused: false, previewDown: "", publishedDown: "", withdrawn: false, gone: false,
  plan: Pr::Free, planHeard: false, planRevision: 0, puzzleOnly: List()
}

pure def roleOf(by: Sender): I::Role =
  if (by == Owner) I::Owner else if (by == Editor) I::Editor else if (by == Viewer) I::Viewer
  else if (by == Staff) I::Staff else I::Outsider
pure def mayBuild(by: Sender): bool = by == Owner or by == Editor
```

### Only a sender whose role may build publishes, as the permission table says

```quint
pure def lawMayBuildIsIdentitys(by: Sender): bool = mayBuild(by) iff I::may(roleOf(by), I::Build)
```

### Every version that passed its checks becomes the preview

A build's checks passing on main make the next version, and the preview
moves to it at once, naming the run that passed. The version is the app that
run built from main; hosting keeps its own copy of each version, so the
preview, the published app and going back each put up exactly what was
built. Checks that pass on main
outside a build name no run, and the preview keeps naming the last build's
run, so a build whose version is overtaken before it goes live still hears
that it did. A preview staff took down stays down while new versions arrive.

```quint
pure def canPassMainChecks(a: App, runKey: str, by: Sender): bool = by == Owner
pure def passMainChecks(a: App, runKey: str, by: Sender): App =
  { ...a, preview: a.preview + 1, passed: if (runKey == "") a.passed else runKey }

pure val runKeyValues = Set("", "build-1/main-0")

pure def stepOnlyAPassMovesThePreview(before: App, via: str, after: App): bool =
  (after.preview != before.preview) implies (via == "passMainChecks" and after.preview == before.preview + 1)
```

### A version goes live at the preview address once it is uploaded, and only a version that passed its checks

The build whose run made the preview hears that it went live only then.

```quint
pure def canGoLive(a: App, upTo: int, by: Sender): bool = by == Owner and upTo >= 1 and upTo <= a.preview
pure def goLive(a: App, upTo: int, by: Sender): App = { ...a, live: if (upTo > a.live) upTo else a.live }

pure def alwaysOnlyAPassedVersionGoesLive(a: App): bool = 0 <= a.live and a.live <= a.preview

pure val upToValues = Set(0, 1, 2)

pure def sometimesLive(a: App): bool = a.live >= 1

pure val eval_witness_sometimesLive = (("passMainChecks", "build-1/main-0", Owner), ("goLive", 1, Owner))
```

### The preview answers only while it has a version, its project is not deleted, and staff have not taken it down

```quint
pure def previewAnswers(a: App): bool = a.preview > 0 and a.previewDown == "" and not(a.withdrawn)
```

### Who opens the preview is chosen in the Share dialog: only the people invited, or anyone with the link

Each change of who may open the project's parts reaches hosting with a newer
epoch, so a change delivered late or twice is refused, and a pass to the
preview made under an older epoch is no longer good. A pass made under a
newer epoch than the preview address has heard of yet is good: slop.tech
made it from the newer choice. Someone invited is
decided by [Review](../review/index.md); this machine only says whether an
invitation is needed.

A visitor of a preview that needs an invitation is sent to slop.tech, which
signs them in once and, if they are the owner or invited, sends them back
with a pass. The pass names the app, the preview's address, the person and
the epoch, is good for one minute, and works once, only in the browser that was sent
for it, and two pages sent at once each come back with their own. The
preview address turns it into a pass of its own while the epoch holds. A
pass works only for the app it names, so one kept from an address whose name
a rename freed opens nothing of the app that takes the name next.
Opening a page checks with slop.tech again once that pass is ten minutes
old, so someone whose access ends without a new epoch, by leaving or losing
a team that was invited, cannot open a page of the preview after ten
minutes. Only opening a page is ever sent to slop.tech: a page already open
keeps its requests and form posts answered for twelve hours, and after that,
or once the epoch moved, is asked to reload. While the preview is open to anyone, slop.tech gives a
pass that names no one, without asking anyone to sign in. Anyone else sees
a plain page saying the preview is private. The app never sees the pass or slop.tech's own sign-in, and
a cookie it sets in a reply is kept to its own address. A cookie a page's
own script sets for slop.tech as a whole still reaches every other app until
slop.tech is on the Public Suffix List.

```quint
pure val epochValues = Set(1, 2, 3)

pure def canSetAudience(a: App, audience: Audience, epoch: int, by: Sender): bool =
  by == Review and epoch > a.epoch
pure def setAudience(a: App, audience: Audience, epoch: int, by: Sender): App =
  { ...a, audience: audience, epoch: epoch }

pure def mayOpenPreview(a: App, invited: bool): bool =
  previewAnswers(a) and (a.audience == Anyone or invited)
pure def passStillGood(a: App, epoch: int): bool = epoch >= a.epoch
pure def passGoodFor(a: App, app: str, passApp: str, epoch: int): bool = passApp == app and passStillGood(a, epoch)

pure def stepTheAudienceMovesOnlyForward(before: App, via: str, after: App): bool =
  after.epoch >= before.epoch and
  ((after.audience != before.audience or after.epoch != before.epoch) implies (via == "setAudience" and after.epoch > before.epoch))
```

### A preview opens for anyone with the link

```quint
pure def sometimesAnyoneMayOpenThePreview(a: App): bool = mayOpenPreview(a, false)

pure val eval_witness_sometimesAnyoneMayOpenThePreview =
  (("passMainChecks", "build-1/main-0", Owner), ("setAudience", Anyone, 1, Review))
```

## Story: Publish and go back

> As a person making an app, I want to publish the preview in one press and
> go back to the version before in one press, so that I can put my app out
> without fear.

### Publish makes the preview the published app, in one press, by someone who may build

It needs no second person and uses no calls. The version that was
published before is kept to go back to, unless it is the one being
published again. A published app staff took down cannot be published again
by its maker, and a preview staff took down is not published while it is
down.

```quint
pure def canPublish(a: App, by: Sender): bool =
  mayBuild(by) and a.preview > 0 and a.publishedDown == "" and a.previewDown == "" and (a.preview != a.published or not(a.online))
pure def publish(a: App, by: Sender): App = {
  ...a, published: a.preview, online: true,
  released: if (a.released.includes(a.preview)) a.released else a.released.append(a.preview),
  previous: if (a.published > 0 and a.published != a.preview) a.published else a.previous
}
```

### The published app answers while it is online, its project is not deleted, and neither billing nor staff took it down

```quint
pure def publishedAnswers(a: App): bool =
  a.published > 0 and a.online and not(a.paused) and a.publishedDown == "" and not(a.withdrawn)
```

### The published app is behind whenever the preview is newer

The dot beside Publish shows exactly then.

```quint
pure def behind(a: App): bool = a.published < a.preview
```

### Only a version that passed its checks is ever published, the version kept to go back to is older than it, and the published app is up only with a version

```quint
pure def alwaysOnlyCheckedVersionsArePublished(a: App): bool =
  0 <= a.published and a.published <= a.preview and
  0 <= a.previous and a.previous <= a.preview and
  (a.previous > 0 implies a.previous < a.published) and
  (a.online implies a.published > 0) and a.epoch >= 0
```

### Go back makes the version published before live again, in one press

It changes the app, not what the app's users have saved: their data stays
as it is, and the preview's data never reaches the published app. Go back
is a one-step shortcut. The published versions list
can also restore a different release, including the one just left. It is not offered for a published app staff took down.

```quint
pure def mayGoBack(a: App): bool = a.previous > 0 and a.publishedDown == ""

pure def canGoBack(a: App, by: Sender): bool = mayBuild(by) and mayGoBack(a)
pure def goBack(a: App, by: Sender): App = { ...a, published: a.previous, previous: 0, online: true }

pure def stepGoingBackRestoresThePreviousVersion(before: App, via: str, after: App): bool =
  via == "goBack" implies (after.published == before.previous and after.online and after.previous == 0)
```

### A builder can restore any published release while the site is up and the version they saw is still current

The site switches to that release's saved files. A restore leaves the design,
stories, source, preview and customer data alone. A takedown still applies.
A builder can export the checked source of a retained release or the
uploaded preview. Only the owner can request the project archive with
built files. What the app's users saved, and who of them signed in, stay on
slop.tech at each address and are in no download; the export dialog and the
project archive's manifest say so. Exports never include data held in
browsers or external services, platform credentials or signing keys. Purge
deletes the saved files.

```quint
pure def availableVersion(a: App, version: int): bool =
  not(a.withdrawn) and version > 0 and
  (a.live == version or a.released.includes(version)) and
  (a.previewDown == "" or version != a.preview) and
  (a.publishedDown == "" or version != a.published)

pure def mayExportVersion(a: App, version: int, by: Sender): bool =
  mayBuild(by) and availableVersion(a, version)

pure def mayExportProject(a: App, version: int, by: Sender): bool =
  by == Owner and mayExportVersion(a, version, by)

pure def canRestoreRelease(a: App, version: int, expected: int, by: Sender): bool =
  mayBuild(by) and publishedAnswers(a) and a.published == expected and a.published != version and
  a.released.includes(version) and version <= a.preview and availableVersion(a, version)

pure def restoreRelease(a: App, version: int, expected: int, by: Sender): App =
  { ...a, published: version, previous: if (version > a.published) a.published else 0 }

pure val versionValues = Set(0, 1, 2, 3)
pure val expectedValues = Set(0, 1, 2, 3)

pure def stepOnlyPublishAddsARelease(before: App, via: str, after: App): bool =
  if (via == "publish") after.released == (if (before.released.includes(before.preview)) before.released else before.released.append(before.preview))
  else after.released == before.released

pure def stepRestoreOnlySelectsARelease(before: App, via: str, after: App): bool =
  via == "restoreRelease" implies (before.released.includes(after.published) and
    after.preview == before.preview and after.live == before.live and publishedAnswers(after))
```

### Exporting a version does not depend on the owner's plan, on a pause of the published app or on a paused account

The owner exports a version's code and the whole project on Free as on any
plan, while billing has paused the published app, and while their own
account is paused, as they download the design and its stories: what the
owner may export never turns on a plan or a pause. Someone invited to edit
exports a version's code while they are an editor, which takes a paid plan
of their own ([Web](../web/index.md#shared-with-me-lists-the-live-projects-others-shared-with-the-person-and-someone-invited-to-edit-acts-as-a-viewer-until-they-have-a-paid-plan));
without one they see the project as a viewer does and export nothing.
Export project offers the versions that may be exported. Once staff took
down every version the app was built to, it says that is why none can be
downloaded, and the App tab stops offering Download app code.

```quint
pure def lawAPauseLeavesExportsAlone(a: App, version: int, by: Sender): bool =
  mayExportVersion({ ...a, paused: true }, version, by) iff mayExportVersion({ ...a, paused: false }, version, by)

pure def lawTheOwnerExportsEveryAvailableVersion(a: App, version: int): bool =
  availableVersion(a, version) implies mayExportVersion(a, version, Owner)

pure def anyVersionExportable(a: App, by: Sender): bool =
  mayExportVersion(a, a.live, by) or a.released.some(v => mayExportVersion(a, v, by))
```

### Stop publishing takes the published app offline, keeps its version, and publishing again brings that version back

The preview stays. The toast's Undo, and publishing again later, are
Republish: the version that was stopped answers again. While that version is
also a preview staff took down, it is not published again. Hosting stops
publishing for the person when it cannot put up the version they published,
went back to or published again, because that version was never kept or
the upload is refused for about four minutes, so the App tab never shows a
version as published that does not answer; publishing again tries once
more.

```quint
pure def canStopPublishing(a: App, by: Sender): bool = mayBuild(by) and a.online and a.publishedDown == ""
pure def stopPublishing(a: App, by: Sender): App = { ...a, online: false }

pure def canRepublish(a: App, by: Sender): bool =
  mayBuild(by) and a.published > 0 and not(a.online) and a.publishedDown == "" and
  not(a.previewDown != "" and a.published == a.preview)
pure def republish(a: App, by: Sender): App = { ...a, online: true }

pure def stepRepublishingBringsBackTheSameVersion(before: App, via: str, after: App): bool =
  via == "republish" implies (after.published == before.published and after.online)
```

### Only a person who may build changes what is published

Nothing billing, review, checks or staff send changes the published
version or whether it is online.

```quint
pure def stepOnlyABuilderPublishes(before: App, via: str, after: App): bool =
  (after.published != before.published or after.online != before.online or after.previous != before.previous) implies
    (via == "publish" or via == "goBack" or via == "restoreRelease" or via == "stopPublishing" or via == "republish")
```

### A version is published, a newer one replaces it, and the person goes back

A newer preview alone does not count. A later version must have been released.

```quint
pure def sometimesWentBack(a: App): bool =
  a.online and a.published > 0 and a.published < a.preview and a.previous == 0 and
  a.released.some(version => version > a.published)

pure val eval_witness_sometimesWentBack = (
  ("passMainChecks", "build-1/main-0", Owner), ("publish", Owner), ("passMainChecks", "build-1/main-0", Owner), ("publish", Editor),
  ("stopPublishing", Editor), ("republish", Editor),
  ("goBack", Editor)
)
```

### A published app is stopped and keeps its version

```quint
pure def sometimesStopped(a: App): bool = a.published > 0 and not(a.online)

pure val eval_witness_sometimesStopped = (
  ("passMainChecks", "build-1/main-0", Owner), ("publish", Owner),
  ("passMainChecks", "", Owner), ("publish", Editor),
  ("restoreRelease", 1, 2, Editor), ("stopPublishing", Editor)
)
```

## Story: Keep the app up

> As a person with a published app, I want it to keep running when my calls
> run out, and to know why when it does not, so that my users are not let
> down by something I did not choose.

### Billing pauses the published app once a cancelled plan's grace has ended, and resumes it on a new plan

Running out of calls pauses nothing.

```quint
pure def canPausePublished(a: App, by: Sender): bool = by == Billing and not(a.paused)
pure def pausePublished(a: App, by: Sender): App = { ...a, paused: true }

pure def canResumePublished(a: App, by: Sender): bool = by == Billing and a.paused
pure def resumePublished(a: App, by: Sender): App = { ...a, paused: false }

pure def stepOnlyBillingPauses(before: App, via: str, after: App): bool =
  after.paused != before.paused implies (via == "pausePublished" or via == "resumePublished")

pure def sometimesPaused(a: App): bool = a.paused and a.published > 0
```

### Deleting the project withdraws its preview and published app at once, and restoring it brings them back as they were

Nothing else changes: the versions, what is published and whether it is
online stay as they were, so a restore brings the app back at the same
addresses. While the project was deleted its owner's plan may have changed
unheard, so a restored app asks billing for it again.

```quint
pure def canWithdraw(a: App, by: Sender): bool = by == Projects and not(a.withdrawn)
pure def withdraw(a: App, by: Sender): App = { ...a, withdrawn: true }

pure def canBringBack(a: App, by: Sender): bool = by == Projects and a.withdrawn and not(a.gone)
pure def bringBack(a: App, by: Sender): App = { ...a, withdrawn: false, planHeard: false }

pure def alwaysAWithdrawnAppAnswersNothing(a: App): bool =
  a.withdrawn implies (not(previewAnswers(a)) and not(publishedAnswers(a)))

pure def stepOnlyProjectsWithdraws(before: App, via: str, after: App): bool =
  after.withdrawn != before.withdrawn implies (via == "withdraw" or via == "bringBack")

pure def sometimesWithdrawnWhilePublished(a: App): bool = a.withdrawn and a.online
```

### Purging the project takes its preview and published app away for good

Both stop for good and their addresses go: what ran them is deleted, and
nothing brings them back. What both parts' users saved, the users
themselves and their sign-ins are erased with them, within 20 minutes: the
erase waits two minutes, until no edge still sends the app a request, and an
erase that fails is tried again without holding up any other.

```quint
pure def canForget(a: App, by: Sender): bool = by == Projects and a.withdrawn and not(a.gone)
pure def forget(a: App, by: Sender): App = { ...a, gone: true }

pure def alwaysAGoneAppStaysWithdrawn(a: App): bool = a.gone implies a.withdrawn

pure def stepAGoneAppNeverComesBack(before: App, after: App): bool = before.gone implies after.gone

pure def sometimesGone(a: App): bool = a.gone

pure val eval_witness_sometimesGone = (("withdraw", Projects), ("forget", Projects))
```

### Staff take down a preview or a published app that breaks the rules, saying why, and only staff put it back

The owner is told why by email and on the App tab, and cannot put it back. A published
app taken down shows the takedown as its one status. A preview taken down
here answers nobody, its owner included; the staff console sends this for a
reported preview, and Review's takedown of the App preview part only for a
reported shared link to it, which still opens for its owner. A reason
longer than 500 characters is refused when it arrives, before this rule,
which needs only that there is one. Each takedown and each putting back goes in the
space's record, under Publishing, naming the staff member who did it and,
for a takedown, why.

```quint
pure def isDown(a: App, part: Part): bool = (if (part == ThePreview) a.previewDown else a.publishedDown) != ""
pure def withDown(part: Part, why: str, a: App): App =
  if (part == ThePreview) { ...a, previewDown: why } else { ...a, publishedDown: why }

pure val whyValues = Set("it copies a shop", "")

pure def canTakeDown(a: App, part: Part, why: str, by: Sender): bool = by == Staff and why != "" and not(isDown(a, part))
pure def takeDown(a: App, part: Part, why: str, by: Sender): App = withDown(part, why, a)

pure def canReinstate(a: App, part: Part, by: Sender): bool = by == Staff and isDown(a, part)
pure def reinstate(a: App, part: Part, by: Sender): App = withDown(part, "", a)

pure def stepOnlyStaffTakeDown(before: App, via: str, after: App): bool =
  (after.previewDown != before.previewDown or after.publishedDown != before.publishedDown) implies
    (via == "takeDown" or via == "reinstate")

pure def sometimesTakenDown(a: App): bool = a.publishedDown != "" and a.published > 0
```

### Domains tells the app each time its domain moves, and hearing it changes nothing of the app

A domain lives with every other domain, not with its app, so whoever has
the app open hears through the app that its domain was connected, found,
bought, registered, needs attention or was let go, and sees where it stands
now without reloading.

```quint
pure def canHearDomain(a: App, by: Sender): bool = by == Domains
pure def hearDomain(a: App, by: Sender): App = a

pure def stepHearingADomainChangesNothing(before: App, via: str, after: App): bool =
  via == "hearDomain" implies after == before
```

### Billing tells the app its owner's plan whenever that plan changes and whenever the app asks, and the app asks until it has heard it

The plan sets how much each address keeps
([Plans](../billing/prices.md#a-built-app-keeps-100-mib-at-each-of-its-addresses-on-free-1-gib-on-20-and-25-5-gib-on-100-and-10-gib-on-200)).
A new app has not heard it, nor has one just restored, so after each of its
changes it asks its owner's billing until billing answers. Every move of the
plan, a larger plan, a lapse to Free or a new plan after it, is told to each
app the owner has, and hearing it writes the app's address record again, so
its addresses keep what the new plan gives at once. Until it has heard, its
address record names no plan, and its addresses keep 1 GiB each, what an
address record written before plans keeps, so an app older than plans or
just restored is never squeezed into Free's room by a plan it has not
heard. Only billing tells the plan. Use the position of the sending
event in the owner's billing history, including for notices queued
before an upgrade. The app starts at revision zero and applies
only newer notices. It remembers the latest revision across a restore,
so a late answer or a repeated delivery cannot undo a later change.

```quint
pure def canHearPlan(a: App, plan: Pr::Plan, planRevision: int, by: Sender): bool =
  by == Billing and not(a.gone) and planRevision > a.planRevision
pure def hearPlan(a: App, plan: Pr::Plan, planRevision: int, by: Sender): App =
  { ...a, plan: plan, planHeard: true, planRevision: planRevision }

pure def asksForPlan(a: App): bool = not(a.planHeard) and not(a.gone)

pure def stepOnlyBillingTellsThePlan(before: App, via: str, after: App): bool =
  (after.plan != before.plan or (after.planHeard and not(before.planHeard))) implies via == "hearPlan"

pure def alwaysPlanRevisionIsNonnegative(a: App): bool = a.planRevision >= 0
pure def stepOnlyANewerPlanIsHeard(before: App, via: str, after: App): bool =
  if (via == "hearPlan") after.planRevision > before.planRevision else after.planRevision == before.planRevision

pure def sometimesOnTheLargestPlan(a: App): bool = a.planHeard and a.plan == Pr::P200 and a.published > 0

pure val eval_witness_sometimesOnTheLargestPlan =
  (("passMainChecks", "build-1/main-0", Owner), ("publish", Owner), ("hearPlan", Pr::P200, 1, Billing))
```

## Story: Keep what my app's users save

> As a person making an app, I want my app to keep what its users save and
> let them sign in, without my choosing or setting up anything, so that what
> I made works like a real app.

Before an app reaches its preview, its tests and click-through already save
and sign people in: the checks run them beside `vc-box app-api`, a local
stand-in for `/_slop/` that answers the same routes from the same code as
every address, empty for each run. It sends no mail: the sign-in mail it
would send waits in a local inbox the tests read, and opening `/_slop/maker`
there makes whoever opens it a maker. Neither exists on slop.tech. It
takes no ask for sign-in mail without a worked puzzle, as a noted address
does, so a build that asks anywhere without one fails its checks before
any address refuses its people.

### Each address keeps its own saved data and users; publishing, going back, stopping, a pause, a takedown, deleting, restoring and renaming keep them; only the purge erases them

The preview keeps its own records and users and the published app its own:
publishing copies nothing, so the published app starts empty, and what
people try on the preview never reaches the published app, save the Site a
maker copies across from the preview's data page. A new version at
either address keeps what was saved there. Renaming the app keeps them too,
though its users sign in again at the new address. The app reaches what it
keeps only through `/_slop/` on its own address, never a database, server,
key or sign-in of its own. An address the purge erased keeps nothing again:
it answers that there is nothing there. Keep the purge request until its
project matches the stored address, both stores have confirmed removal and
each emptied address is recorded as keeping nothing.
Who reads and changes each record, how a user
signs in and what limits hold are the rules below.

```quint
pure def keepsData(a: App, part: Part): bool = not(a.gone)

pure def stepOnlyThePurgeErasesWhatUsersSaved(before: App, via: str, after: App): bool =
  ((keepsData(before, ThePreview) and not(keepsData(after, ThePreview))) or
   (keepsData(before, ThePublished) and not(keepsData(after, ThePublished)))) implies via == "forget"

pure def alwaysAGoneAppKeepsNothing(a: App): bool =
  a.gone implies (not(keepsData(a, ThePreview)) and not(keepsData(a, ThePublished)))
```

### A record's shelf says who reads it and who adds to it, and only its owner or a maker changes it

Every record sits on one of four shelves, named in its address. Mine is a
user's own: only they and the app's makers see it. Shared is seen by anyone
who can open the app and added to by anyone signed in, as a guestbook or
comments are. Site is what the makers put up for everyone, a menu or a list
of products. Inbox takes a record from anyone, signed in or not, as a
contact form does, and only the makers read it. Only a record's owner and
the makers change or remove it, and on Site and Inbox only the makers.

```quint
type AppShelf = MineShelf | SharedShelf | SiteShelf | InboxShelf
type AppVisitor = { appUser: str, appMaker: bool }

pure def appUserSignedIn(v: AppVisitor): bool = v.appUser != ""
pure def ownsRecord(v: AppVisitor, owner: str): bool = v.appUser != "" and v.appUser == owner

pure def mayReadRecord(s: AppShelf, v: AppVisitor, owner: str): bool =
  v.appMaker or (if (s == MineShelf) ownsRecord(v, owner) else s != InboxShelf)
pure def mayAddRecord(s: AppShelf, v: AppVisitor): bool =
  v.appMaker or (if (s == InboxShelf) true else if (s == SiteShelf) false else appUserSignedIn(v))
pure def mayChangeRecord(s: AppShelf, v: AppVisitor, owner: str): bool =
  v.appMaker or (s != InboxShelf and s != SiteShelf and ownsRecord(v, owner))

pure def lawSomeoneSignedOutChangesNothing(s: AppShelf, owner: str): bool =
  not(mayChangeRecord(s, { appUser: "", appMaker: false }, owner))
pure def lawSomeoneSignedOutAddsOnlyToAnInbox(s: AppShelf): bool =
  mayAddRecord(s, { appUser: "", appMaker: false }) iff s == InboxShelf
pure def lawWhoMayChangeMayRead(s: AppShelf, v: AppVisitor, owner: str): bool =
  mayChangeRecord(s, v, owner) implies mayReadRecord(s, v, owner)
pure def lawAMineRecordIsSeenOnlyByItsOwnerAndMakers(v: AppVisitor, owner: str): bool =
  mayReadRecord(MineShelf, v, owner) iff (v.appMaker or ownsRecord(v, owner))
pure def lawAnInboxIsReadOnlyByMakers(v: AppVisitor, owner: str): bool =
  mayReadRecord(InboxShelf, v, owner) iff v.appMaker
pure val vValues = Set(
  { appUser: "", appMaker: false }, { appUser: "", appMaker: true },
  { appUser: "u1", appMaker: false }, { appUser: "u2", appMaker: false }, { appUser: "u1", appMaker: true }
)
pure val ownerValues = Set("", "u1", "u2")
pure val someoneValues = Set("", "u1")

pure def lawAMakerMayDoAnything(s: AppShelf, someone: str, owner: str): bool =
  val v = { appUser: someone, appMaker: true }
  mayReadRecord(s, v, owner) and mayAddRecord(s, v) and mayChangeRecord(s, v, owner)
```

### A maker is someone whose slop.tech account may build the project: its owner and its editors

A maker opens the app's `/_slop/maker` once at an address, which asks
slop.tech, as an invited preview does, and comes back seeing and tidying
every record there. Their pass names the app and works once, as a
preview's does, so one copied from the address bar or sent again opens
nothing. Who stops
being able to build stops being a maker within ten minutes: the app's
requests count someone as a maker only for ten minutes after slop.tech last
said they may build, and opening a page of the app after that asks slop.tech
again.

```quint
pure def isMaker(r: I::Role): bool = I::may(r, I::Build)

pure def lawMakersAreTheOwnerAndEditors(r: I::Role): bool = isMaker(r) iff (r == I::Owner or r == I::Editor)
```

### Makers see, download and tidy everything an address keeps on slop.tech's own page

At `/_slop/data` on each address, a page from slop.tech, never from the app,
shows the app's makers how much room is used, each shelf's collections with
their records, newest first, and the people signed up there. They read any
record, remove the ones they tick or a whole collection at once, remove a
person with everything that person owns, and download everything the address
keeps as one file. On the preview they may also copy its Site to the
published app. Only the Site changes, all at once, after one complete
preview version arrives and fits alongside the published app's other
data. If either Site changes between pages, the transfer fails or the
copy would exceed the limit, the copy leaves the published Site untouched.
An unfinished copy stays private and expires. Anyone else who opens the
page is offered to open it as a maker and sees none of it. The App tab
links each address's page as "See what your app keeps". The page names the
plan whose room the address keeps, and offers a larger plan when it is full
below the largest, only once the app has heard its owner's plan; until then
it gives the room the address keeps and names no plan, for it would name one
the owner may not have.

```quint
pure def maySeeTheData(v: AppVisitor): bool = v.appMaker
pure def copiedToThePublishedApp(s: AppShelf): bool = s == SiteShelf
pure def dataPageOffersALargerPlan(heard: bool, plan: Pr::Plan): bool =
  heard and Pr::largerRoomAvailable(plan)

pure def lawWhoSeesTheDataReadsAndTidiesEveryRecord(s: AppShelf, v: AppVisitor, owner: str): bool =
  maySeeTheData(v) implies (mayReadRecord(s, v, owner) and mayChangeRecord(s, v, owner))
pure def lawACopyTakesOnlyTheSite(s: AppShelf): bool =
  copiedToThePublishedApp(s) iff s == SiteShelf
```

### A sign-in link works once, within 15 minutes, at the address that sent it, and a session lasts 30 days or until sign-out

A user of the app signs in with an emailed link. Opening the link shows a
page from slop.tech that names the address and the email, with a Sign in
button; only pressing it, on that page, uses the link and signs the browser
in. So a mail scanner that opens the link first neither uses it up nor signs
in, and a link to someone else's account signs no one in without their
pressing. Even simultaneous confirmations create only one session. The
address removes expired sign-in links and sessions even when nobody comes
back. Signing out ends the
session at once, and a user can delete themselves, their sessions and
everything they own at that address.

```quint
type SignInLink = { linkHost: str, linkSentMs: int, linkUsed: bool }
type AppSession = { sessionStartedMs: int, sessionEnded: bool }

pure val linkMs = 900000
pure val sessionMs = 2592000000

pure def linkWorks(l: SignInLink, host: str, nowMs: int): bool =
  not(l.linkUsed) and l.linkHost == host and l.linkSentMs <= nowMs and nowMs < l.linkSentMs + linkMs
pure def sessionWorks(ses: AppSession, nowMs: int): bool =
  not(ses.sessionEnded) and ses.sessionStartedMs <= nowMs and nowMs < ses.sessionStartedMs + sessionMs

pure def lawALinkWorksOnce(l: SignInLink, host: str, nowMs: int): bool =
  not(linkWorks({ ...l, linkUsed: true }, host, nowMs))
pure def lawALinkWorksOnlyAtItsAddress(l: SignInLink, host: str, nowMs: int): bool =
  linkWorks(l, host, nowMs) implies host == l.linkHost
pure def lawAnEndedSessionNeverWorks(ses: AppSession, nowMs: int): bool =
  not(sessionWorks({ ...ses, sessionEnded: true }, nowMs))

pure val lValues = Set(
  { linkHost: "a.slop.tech", linkSentMs: 0, linkUsed: false },
  { linkHost: "a.slop.tech", linkSentMs: 0, linkUsed: true },
  { linkHost: "b.slop.tech", linkSentMs: 5, linkUsed: false }
)
pure val hostValues = Set("a.slop.tech", "b.slop.tech")
pure val nowMsValues = Set(-1, 0, 4, 899999, 900000, 900005)
pure val sesValues = Set(
  { sessionStartedMs: 0, sessionEnded: false },
  { sessionStartedMs: 0, sessionEnded: true },
  { sessionStartedMs: 5, sessionEnded: false }
)
```

### Sign-in mail comes from slop.tech, names the address, carries nothing the app wrote, and keeps within limits per email, place, network, app and account, counting the app's users apart from newcomers

Its subject is "Sign in to" and the address, and its text says the link
works once for 15 minutes, to ignore it if you did not ask, and how to
report the app. The link carries only its own token: where the app asked to
go once signed in stays with slop.tech. Asking to sign in answers the same
whether or not a mail went, except when a limit is reached. Every limit
belongs to the account: an account sends at most 5 an hour to one email, 20
an hour for one place and 60 an hour for one network, 200 a day for one app,
the preview and the published app together, and 1,000 a day for all its
apps. One place is one IPv4 address or one IPv6 network of 64 bits, and one
network is that IPv4 address or the IPv6 network of 48 bits around it, so a
sender that moves around its own allocation is still counted. An email
counts as one however many +tags it carries. Mail to the app's own users,
emails that signed in at that address before, counts against its own 200 and
1,000, apart from mail to newcomers: strangers asking for links for new
emails never keep the app's users from signing in. An ask counts against
every limit at once, as it is made, so asks made together never pass a
limit; an ask whose mail could not go out is given back. What the limits
keep names an email or a place only by a keyed digest, and is gone two days
later.

```quint
pure val mailsPerEmailHour = 5
pure val mailsPerPlaceHour = 20
pure val mailsPerNetworkHour = 60
pure val mailsPerAppDay = 200
pure val mailsPerAccountDay = 1000

type DayCounts = { users: int, newcomers: int }

pure def mayMail(toEmailThisHour: int, fromPlaceThisHour: int, fromNetworkThisHour: int, fromAppToday: int, fromAccountToday: int): bool =
  toEmailThisHour < mailsPerEmailHour and fromPlaceThisHour < mailsPerPlaceHour and
  fromNetworkThisHour < mailsPerNetworkHour and
  fromAppToday < mailsPerAppDay and fromAccountToday < mailsPerAccountDay

pure def mayMailTo(toAUser: bool, toEmailThisHour: int, fromPlaceThisHour: int, fromNetworkThisHour: int, app: DayCounts, account: DayCounts): bool =
  mayMail(toEmailThisHour, fromPlaceThisHour, fromNetworkThisHour,
    if (toAUser) app.users else app.newcomers, if (toAUser) account.users else account.newcomers)

pure val toEmailThisHourValues = Set(0, 4, 5, 6)
pure val fromPlaceThisHourValues = Set(0, 19, 20, 21)
pure val fromNetworkThisHourValues = Set(0, 59, 60, 61)
pure val fromAppTodayValues = Set(0, 199, 200, 201)
pure val fromAccountTodayValues = Set(0, 999, 1000, 1001)
pure val appNewcomersValues = Set(0, 199, 200, 201)
pure val accountNewcomersValues = Set(0, 999, 1000, 1001)

pure def lawTheSixthMailAnHourToOneEmailIsRefused(fromPlaceThisHour: int, fromNetworkThisHour: int, fromAppToday: int, fromAccountToday: int): bool =
  not(mayMail(5, fromPlaceThisHour, fromNetworkThisHour, fromAppToday, fromAccountToday))
pure def lawThe21stMailAnHourForOnePlaceIsRefused(toEmailThisHour: int, fromNetworkThisHour: int, fromAppToday: int, fromAccountToday: int): bool =
  not(mayMail(toEmailThisHour, 20, fromNetworkThisHour, fromAppToday, fromAccountToday))
pure def lawThe61stMailAnHourForOneNetworkIsRefused(toEmailThisHour: int, fromPlaceThisHour: int, fromAppToday: int, fromAccountToday: int): bool =
  not(mayMail(toEmailThisHour, fromPlaceThisHour, 60, fromAppToday, fromAccountToday))
pure def lawThe201stMailADayFromOneAppIsRefused(toEmailThisHour: int, fromPlaceThisHour: int, fromNetworkThisHour: int, fromAccountToday: int): bool =
  not(mayMail(toEmailThisHour, fromPlaceThisHour, fromNetworkThisHour, 200, fromAccountToday))
pure def lawThe1001stMailADayFromOneAccountIsRefused(toEmailThisHour: int, fromPlaceThisHour: int, fromNetworkThisHour: int, fromAppToday: int): bool =
  not(mayMail(toEmailThisHour, fromPlaceThisHour, fromNetworkThisHour, fromAppToday, 1000))
pure def lawOneNetworkCannotSpendAnAppsDayInAnHour(fromNetworkThisHour: int): bool =
  mayMail(0, 0, fromNetworkThisHour, 0, 0) implies fromNetworkThisHour + 1 < mailsPerAppDay
pure def lawNewcomersNeverKeepTheUsersOut(appNewcomers: int, accountNewcomers: int): bool =
  mayMailTo(true, 0, 0, 0, { users: 0, newcomers: appNewcomers }, { users: 0, newcomers: accountNewcomers })
pure def lawMailUnderEveryLimitGoes(toEmailThisHour: int, fromPlaceThisHour: int, fromNetworkThisHour: int, fromAppToday: int, fromAccountToday: int): bool =
  (toEmailThisHour <= 4 and fromPlaceThisHour <= 19 and fromNetworkThisHour <= 59 and fromAppToday <= 199 and fromAccountToday <= 999) implies
    mayMail(toEmailThisHour, fromPlaceThisHour, fromNetworkThisHour, fromAppToday, fromAccountToday)
```

### Asking for sign-in mail carries a puzzle the asker's browser worked out, made for that address within five minutes and taken once

No app shows a captcha. Before it asks for a sign-in mail, the app's page
fetches a puzzle from its own address and its browser works it out, which
takes a moment and asks nothing of the person; the ask carries the answer.
A puzzle is made for one purpose at one address, holds for five minutes
and is taken once. An ask with a wrong answer, one made for another
address or purpose, one more than five minutes old, or one sent again is
refused before any limit counts it and before any mail goes, so every mail
asked for with an answer costs whoever asks for it a puzzle of its own. An
ask with no answer at all, which is what an app built before the puzzle
sends, is held at such an app's address to the tighter limits of the next
rule instead of being refused, so the people using it still sign in; at an
address whose version asks only with a puzzle it is refused as a wrong
answer is. The same puzzle, made for
the page reported, guards a report sent while nobody is signed in, as
[Sharing](../review/index.md#a-report-sent-while-nobody-is-signed-in-carries-a-puzzle-the-reporters-browser-worked-out-for-that-page-taken-once)
says.

```quint
type Puzzle = { puzzleFor: str, puzzleMadeMs: int, puzzleZeros: int, puzzleTaken: bool }

pure val puzzleMs = 300000
pure val zerosNeeded = 16

pure def puzzleWorked(p: Puzzle, purpose: str, atMs: int): bool =
  not(p.puzzleTaken) and p.puzzleFor == purpose and p.puzzleZeros >= zerosNeeded and
  p.puzzleMadeMs <= atMs and atMs < p.puzzleMadeMs + puzzleMs

pure def lawAPuzzleIsTakenOnce(p: Puzzle, purpose: str, atMs: int): bool =
  not(puzzleWorked({ ...p, puzzleTaken: true }, purpose, atMs))
pure def lawAPuzzleServesOnlyWhatItWasMadeFor(p: Puzzle, purpose: str, atMs: int): bool =
  puzzleWorked(p, purpose, atMs) implies purpose == p.puzzleFor
pure def lawAnUnworkedPuzzleIsRefused(p: Puzzle, purpose: str, atMs: int): bool =
  p.puzzleZeros < zerosNeeded implies not(puzzleWorked(p, purpose, atMs))
pure def lawAPuzzleLastsFiveMinutes(p: Puzzle, purpose: str): bool =
  not(puzzleWorked(p, purpose, p.puzzleMadeMs + puzzleMs))

pure val pValues = Set(
  { puzzleFor: "sign-in a.slop.tech", puzzleMadeMs: 0, puzzleZeros: 16, puzzleTaken: false },
  { puzzleFor: "sign-in a.slop.tech", puzzleMadeMs: 0, puzzleZeros: 16, puzzleTaken: true },
  { puzzleFor: "sign-in a.slop.tech", puzzleMadeMs: 0, puzzleZeros: 15, puzzleTaken: false },
  { puzzleFor: "report a.slop.tech", puzzleMadeMs: 5, puzzleZeros: 20, puzzleTaken: false },
  { puzzleFor: "", puzzleMadeMs: 0, puzzleZeros: 0, puzzleTaken: false }
)
pure val purposeValues = Set("sign-in a.slop.tech", "sign-in b.slop.tech", "report a.slop.tech")
pure val atMsValues = Set(-1, 0, 4, 299999, 300000, 300005)
```

### An ask for sign-in mail that carries no puzzle answer goes at most 3 times an hour for one email and 10 times an hour for one place, at each address

An app built before slop.tech asked for a puzzle sends no answer, and its
maker may not build it again soon; its people did nothing wrong. Such an
ask still goes, counted against every limit an ask with an answer meets,
and against two more, kept for the address it was asked at, apart from the
maker's other apps and apart from the preview: 3 an hour for one email,
however it is +tagged, and 10 an hour for one place. A person whose link
ran out asks again within the hour, a few people behind one shared
connection sign in to one app together, and a sender that skips the puzzle
gets no more than 10 mails an hour from each place it holds at each
address. An ask that carries an answer is never held to these two, and the
app's builder tells the next version of it to send one. The allowance
lasts only while a version that may send such an ask answers at the
address, as the next rule says.

```quint
pure val unworkedMailsPerEmailHour = 3
pure val unworkedMailsPerPlaceHour = 10

pure def mayMailUnworked(unworkedToEmailThisHour: int, unworkedFromPlaceThisHour: int): bool =
  unworkedToEmailThisHour < unworkedMailsPerEmailHour and unworkedFromPlaceThisHour < unworkedMailsPerPlaceHour

pure def mayAskForMail(worked: bool, unworkedToEmailThisHour: int, unworkedFromPlaceThisHour: int): bool =
  worked or mayMailUnworked(unworkedToEmailThisHour, unworkedFromPlaceThisHour)

pure val unworkedToEmailThisHourValues = Set(0, 2, 3, 4)
pure val unworkedFromPlaceThisHourValues = Set(0, 9, 10, 11)
pure val workedValues = Set(true, false)

pure def lawUnworkedAsksUnderBothLimitsGo(unworkedToEmailThisHour: int, unworkedFromPlaceThisHour: int): bool =
  (unworkedToEmailThisHour <= 2 and unworkedFromPlaceThisHour <= 9) implies mayAskForMail(false, unworkedToEmailThisHour, unworkedFromPlaceThisHour)
pure def lawTheFourthUnworkedAskAnHourForOneEmailIsRefused(unworkedFromPlaceThisHour: int): bool =
  not(mayAskForMail(false, 3, unworkedFromPlaceThisHour))
pure def lawThe11thUnworkedAskAnHourFromOnePlaceIsRefused(unworkedToEmailThisHour: int): bool =
  not(mayAskForMail(false, unworkedToEmailThisHour, 10))
pure def lawAWorkedAskIsNeverHeldToTheUnworkedLimits(unworkedToEmailThisHour: int, unworkedFromPlaceThisHour: int): bool =
  mayAskForMail(true, unworkedToEmailThisHour, unworkedFromPlaceThisHour)
```

### An address whose version asks for sign-in mail only with a worked puzzle takes no ask without one, and hosting notes such a version from its pages as it puts it up

As hosting puts a version up, at the preview address or as the published
app, it checks each of that version's pages and scripts. It notes the
version only when every file that asks for sign-in mail names the puzzle
endpoint at least as often as the mail endpoint. An unrelated page such
as `/sign-in/puzzle` never counts as `/_slop/sign-in/puzzle`. Extra
puzzle calls in one script cannot cover a second script that still
asks without one. Both `/_slop/sign-in` and the relative path
`_slop/sign-in` count as requests. A class, an id or a page's own route
that only holds the words sign-in asks for nothing. Code that builds its
`/_slop` paths from parts can share its base across files. If any file
uses a separate base, each sign-in path counts as an ask in the file
where it appears. Only the full puzzle endpoint counts as evidence for
an ask, including one built from parts. A version that asks anywhere without a puzzle of
its own, such as a second sign-in page left as it was, bundled beside one
that fetches a puzzle, is not noted, nor is one hosting has not put up since
it began noting versions, so the people using it keep the allowance of the
rule above. While a newer version that passed is going up at the preview
address, that address may already serve its code, so the preview is noted
only once the newest version that passed is live there and noted: a note
the served code does not have never refuses its pages. Reading a page cannot tell what it does
when the puzzle fails, so the guide tells every build never to ask without
an answer, even then. At
an address whose version is noted, an ask with no answer is refused as a
wrong answer is, before any limit counts it: a page that follows the guide
never sends one, so only a sender that skips the pages does. The note belongs to the
version and is never taken back, so publishing, going back and restoring
take the allowance away or bring it back with the version that answers.
The guide every build follows tells it to bring an app's sign-in up to the
puzzle whatever else it builds, and App tells the makers of an address
whose version is not noted how to turn the protection on
([Web](../web/index.md#an-address-whose-version-may-ask-for-sign-in-mail-without-a-puzzle-tells-its-makers-on-app-how-to-turn-on-the-newest-sign-in-protection)).

```quint
pure def puzzleOnlyAt(a: App, part: Part): bool =
  if (part == ThePreview) a.live == a.preview and a.puzzleOnly.includes(a.live)
  else a.puzzleOnly.includes(a.published)

pure def needsAnAnswer(puzzleOnlyHere: bool, worked: bool): bool = puzzleOnlyHere and not(worked)
pure def mayAskAt(puzzleOnlyHere: bool, worked: bool, unworkedToEmailThisHour: int, unworkedFromPlaceThisHour: int): bool =
  not(needsAnAnswer(puzzleOnlyHere, worked)) and mayAskForMail(worked, unworkedToEmailThisHour, unworkedFromPlaceThisHour)

pure def canNotePuzzleOnly(a: App, version: int, by: Sender): bool =
  by == Owner and 1 <= version and version <= a.preview and not(a.puzzleOnly.includes(version))
pure def notePuzzleOnly(a: App, version: int, by: Sender): App = { ...a, puzzleOnly: a.puzzleOnly.append(version) }

pure def alwaysOnlyAVersionThatPassedIsNoted(a: App): bool = a.puzzleOnly.every(v => 1 <= v and v <= a.preview)

pure def stepAVersionGoingUpLeavesThePreviewUnnotedUntilItIsLive(before: App, via: str, after: App): bool =
  via == "passMainChecks" implies not(puzzleOnlyAt(after, ThePreview))

pure def stepOnlyTheNewestLiveVersionCanTurnOnPreviewProtection(before: App, via: str, after: App): bool =
  (not(puzzleOnlyAt(before, ThePreview)) and puzzleOnlyAt(after, ThePreview)) implies
    ((via == "goLive" or via == "notePuzzleOnly") and after.live == after.preview and after.puzzleOnly.includes(after.live))

pure def stepOnlyHostingNotesAVersionAndNeverForgetsOne(before: App, via: str, after: App): bool =
  before.puzzleOnly.every(v => after.puzzleOnly.includes(v)) and
    (after.puzzleOnly.length() != before.puzzleOnly.length() implies via == "notePuzzleOnly")

pure def lawANotedAddressTakesNoAskWithoutAnAnswer(unworkedToEmailThisHour: int, unworkedFromPlaceThisHour: int): bool =
  not(mayAskAt(true, false, unworkedToEmailThisHour, unworkedFromPlaceThisHour))
pure def lawAnAddressNotNotedKeepsTheAllowance(unworkedToEmailThisHour: int, unworkedFromPlaceThisHour: int): bool =
  mayAskAt(false, false, unworkedToEmailThisHour, unworkedFromPlaceThisHour) iff mayAskForMail(false, unworkedToEmailThisHour, unworkedFromPlaceThisHour)
pure def lawAWorkedAskIsNeverRefusedForTheNote(puzzleOnlyHere: bool, unworkedToEmailThisHour: int, unworkedFromPlaceThisHour: int): bool =
  mayAskAt(puzzleOnlyHere, true, unworkedToEmailThisHour, unworkedFromPlaceThisHour)

pure def sometimesPublishedAsksOnlyWithAPuzzle(a: App): bool = a.published > 0 and puzzleOnlyAt(a, ThePublished)

pure val eval_witness_sometimesPublishedAsksOnlyWithAPuzzle =
  (("passMainChecks", "build-1/main-0", Owner), ("goLive", 1, Owner), ("notePuzzleOnly", 1, Owner), ("publish", Owner))
```

### A record holds at most 64 KiB, an address keeps what its owner's plan gives and is full once one more such record would not fit, and an inbox takes at most 30 records a minute and 200 a day from one place, 300 a minute in all and a quarter of the address's room

If the database itself runs out of space, adding or changing a record or
copying a Site fails as full. The previous contents and byte count remain
intact. A larger plan cannot increase the capacity of the database.

The room for record contents is the plan's
([Plans](../billing/prices.md#a-built-app-keeps-100-mib-at-each-of-its-addresses-on-free-1-gib-on-20-and-25-5-gib-on-100-and-10-gib-on-200)),
as the app last heard it, and a larger cap lifts an address that was full
on a smaller one at once. At a higher monthly list price an address
never fills sooner, even across billing intervals. A full address still takes a record small enough
to fit what is left, and refuses any that would go past the room. An address
that keeps more than its room, as after its owner moves to a smaller plan,
still takes every change that does not make it keep more: an edit that
leaves a record the same size or smaller, in the inbox too, and a copy of the
preview's Site no larger than the Site it replaces. The app's people can
then still tick a todo, fix a typo and remove what they like; only what
would grow the address is refused until the owner's plan gives it room. One place is one IPv4 address or one IPv6 network
of 64 bits, so a sender that changes addresses within its network is still
one place. A flood of inbox records therefore fills only the inbox's
quarter, and slowly: Mine, Shared and Site keep the rest of the room, and
the makers clear what a flood left with one press on the data page.

```quint
pure val recordBytes = 65536
pure def inboxBytes(plan: Pr::Plan): int = Pr::addressBytesOf(plan) / 4
pure val inboxAddsPerMinute = 30
pure val inboxAddsPerPlaceDay = 200
pure val inboxAddsPerMinuteInAll = 300

pure def recordFits(bytes: int, kept: int, plan: Pr::Plan): bool = bytes <= recordBytes and kept + bytes <= Pr::addressBytesOf(plan)
pure def inboxFits(bytes: int, inboxKept: int, kept: int, plan: Pr::Plan): bool = recordFits(bytes, kept, plan) and inboxKept + bytes <= inboxBytes(plan)
pure def roomFull(kept: int, plan: Pr::Plan): bool = not(recordFits(recordBytes, kept, plan))
pure def neverGrows(bytes: int, was: int): bool = bytes <= was and bytes <= recordBytes
pure def changeFits(bytes: int, was: int, kept: int, plan: Pr::Plan): bool =
  neverGrows(bytes, was) or recordFits(bytes, kept - was, plan)
pure def inboxChangeFits(bytes: int, was: int, inboxKept: int, kept: int, plan: Pr::Plan): bool =
  neverGrows(bytes, was) or inboxFits(bytes, inboxKept - was, kept - was, plan)
pure def siteCopyFits(prior: int, staged: int, kept: int, plan: Pr::Plan): bool =
  kept - prior + staged <= (if (kept > Pr::addressBytesOf(plan)) kept else Pr::addressBytesOf(plan))
pure def mayAddToInbox(fromPlaceThisMinute: int, inAllThisMinute: int, fromPlaceToday: int): bool =
  fromPlaceThisMinute < inboxAddsPerMinute and inAllThisMinute < inboxAddsPerMinuteInAll and
  fromPlaceToday < inboxAddsPerPlaceDay

pure val bytesValues = Set(0, 1, 65536, 65537)
pure val wasValues = Set(0, 1, 65536)
pure val priorValues = Set(0, 1, 1048576)
pure val stagedValues = Set(0, 1, 1048576, 2097152)
pure val inboxKeptValues = Set(0, 26148864, 26214399, 26214400, 268369920, 268435455, 268435456)
pure val keptValues = Set(0, 26214400, 104792064, 104792065, 104857599, 268435456, 1073676288, 1073741823, 10737418239)
pure val fromPlaceThisMinuteValues = Set(0, 29, 30)
pure val inAllThisMinuteValues = Set(0, 299, 300)
pure val fromPlaceTodayValues = Set(0, 199, 200)

pure def lawAnInboxNeverTakesTheWholeAddress(bytes: int, inboxKept: int, kept: int, plan: Pr::Plan): bool =
  inboxFits(bytes, inboxKept, kept, plan) implies inboxKept + bytes < Pr::addressBytesOf(plan)
pure def lawALargerPlanNeverFillsSooner(kept: int, smaller: Pr::Plan, larger: Pr::Plan): bool =
  (Pr::tierOf(smaller).monthly <= Pr::tierOf(larger).monthly and roomFull(kept, larger)) implies roomFull(kept, smaller)
pure def lawAFullAddressStillTakesARecordThatFitsWhatIsLeft(kept: int, plan: Pr::Plan): bool =
  (roomFull(kept, plan) and kept < Pr::addressBytesOf(plan)) implies recordFits(Pr::addressBytesOf(plan) - kept, kept, plan)
pure def lawNoRecordGoesPastTheRoom(bytes: int, kept: int, plan: Pr::Plan): bool =
  kept + bytes > Pr::addressBytesOf(plan) implies not(recordFits(bytes, kept, plan))
pure def lawAChangeThatDoesNotGrowAlwaysFits(bytes: int, was: int, inboxKept: int, kept: int, plan: Pr::Plan): bool =
  (bytes <= was and was <= recordBytes) implies (changeFits(bytes, was, kept, plan) and inboxChangeFits(bytes, was, inboxKept, kept, plan))
pure def lawAChangeThatGrowsStopsAtTheRoom(bytes: int, was: int, kept: int, plan: Pr::Plan): bool =
  (bytes > was and kept - was + bytes > Pr::addressBytesOf(plan)) implies not(changeFits(bytes, was, kept, plan))
pure def lawASiteCopyNoLargerAlwaysLands(prior: int, staged: int, kept: int, plan: Pr::Plan): bool =
  staged <= prior implies siteCopyFits(prior, staged, kept, plan)
pure def lawASiteCopyThatGrowsStopsAtTheRoom(prior: int, staged: int, kept: int, plan: Pr::Plan): bool =
  (staged > prior and kept - prior + staged > Pr::addressBytesOf(plan)) implies not(siteCopyFits(prior, staged, kept, plan))
pure def lawFreeIsFullJustShortOf100MiB(kept: int): bool =
  roomFull(kept, Pr::Free) iff kept > 104857600 - recordBytes
pure def lawTheInboxStopsAtEveryRate(fromPlaceThisMinute: int, inAllThisMinute: int, fromPlaceToday: int): bool =
  (fromPlaceThisMinute >= 30 or inAllThisMinute >= 300 or fromPlaceToday >= 200) implies
    not(mayAddToInbox(fromPlaceThisMinute, inAllThisMinute, fromPlaceToday))
```

### An address records how much it keeps when that moved by 1 MiB, a minute after it last recorded or when it fills or stops being full, once its answer has gone, and as nothing when the purge empties it

Staff's Cost reads what each address keeps from a record of every
address's room
([Billing](../billing/index.md#staff-see-what-each-app-address-keeps-and-what-that-costs-a-month-and-are-told-what-hosting-cost-is-not-measured)),
and the App tab reads from the same record what its records count against
its plan's room, to say when the address is full. An address writes that
record after a change only when its room moved by 1 MiB or more since it
last recorded, a minute or more has passed, or the change filled it or made
room in a full one, and the first change it saves records it. A copy of the preview's Site still
arriving is not part of what the address keeps: while one is part-way in,
the address does not record, and it records again when that copy lands or
is refused, or when a new copy starts and throws the unfinished one away.
The record is written once the answer to
the change has gone, so it never holds up or refuses a write. The record
lives beside what takes previews' passes and sign-in puzzles once, and
writing it this seldom keeps the busiest app from slowing those for every
app. The purge always records an address it empties as keeping nothing:
when that record cannot be written, the purge keeps its note and erases and
records the address again on its next round.

```quint
pure val roomStepBytes = 1048576
pure val roomEveryMs = 60000

pure def roomWorthRecording(bytes: int, recorded: int, sinceRecordedMs: int): bool =
  bytes - recorded >= roomStepBytes or recorded - bytes >= roomStepBytes or sinceRecordedMs >= roomEveryMs
pure def roomRecordDue(bytes: int, recorded: int, sinceRecordedMs: int, full: bool, wasFull: bool): bool =
  roomWorthRecording(bytes, recorded, sinceRecordedMs) or full != wasFull

pure val roomBytesValues = Set(0, 1, 1048575, 1048576, 2097152)
pure val recordedValues = Set(0, 1, 1048576)
pure val sinceRecordedMsValues = Set(0, 59999, 60000, 1765000000000)

pure def lawARoomThatMovedAMebibyteIsRecorded(recorded: int, sinceRecordedMs: int): bool =
  roomWorthRecording(recorded + roomStepBytes, recorded, sinceRecordedMs) and roomWorthRecording(recorded - roomStepBytes, recorded, sinceRecordedMs)
pure def lawAMinuteLaterAnyRoomIsRecorded(roomBytes: int, recorded: int): bool =
  roomWorthRecording(roomBytes, recorded, roomEveryMs)
pure def lawASmallChangeWithinAMinuteIsNotRecorded(recorded: int, sinceRecordedMs: int): bool =
  sinceRecordedMs < roomEveryMs implies not(roomRecordDue(recorded + roomStepBytes - 1, recorded, sinceRecordedMs, false, false))
pure def lawFillingUpOrMakingRoomIsRecorded(roomBytes: int, recorded: int, sinceRecordedMs: int): bool =
  roomRecordDue(roomBytes, recorded, sinceRecordedMs, true, false) and roomRecordDue(roomBytes, recorded, sinceRecordedMs, false, true)
```

### One user keeps at most 64 MiB of an address on Mine and Shared and adds at most 60 records a minute there, all users together keep at most half of it, and one place brings at most 10 new users a day

Signing in costs only an email address, so no one user may fill the app's
room or flood a guestbook: past either limit they are told so, while
everyone else keeps adding. Nor may many users together: Mine and Shared
hold at most half the address, and the inbox at most a quarter, of whatever
room the owner's plan gives, so strangers never take the room the makers'
Site needs. One user keeps at most an eighth of that half, and never more
than 64 MiB, so on Free, where the half is 50 MiB, a single stranger who
signs in keeps at most a little over 6 MiB and the app's other users keep
room of their own. Someone who signs in for the
first time at an address joins it; one place joins at most 10 new users to
an address a day, and past that is told to try again tomorrow while the
app's users go on signing in. What a user keeps counts until they remove it,
delete themselves or a maker removes them. The app's makers are never held
to it. After the owner moves to a smaller plan, a user can still edit a
record to the same size or smaller, even if that user exceeds their share
or all users together exceed their half. Growing a record requires room
under both limits.

```quint
pure val userBytes = 67108864
pure val userAddsPerMinute = 60
pure def allUsersBytes(plan: Pr::Plan): int = Pr::addressBytesOf(plan) / 2
pure val newUsersPerPlaceDay = 10

pure def userShareOf(plan: Pr::Plan): int = if (allUsersBytes(plan) / 8 < userBytes) allUsersBytes(plan) / 8 else userBytes
pure def userFits(bytes: int, userKept: int, plan: Pr::Plan): bool = bytes <= recordBytes and userKept + bytes <= userShareOf(plan)
pure def userChangeFits(bytes: int, was: int, userKept: int, plan: Pr::Plan): bool =
  neverGrows(bytes, was) or userFits(bytes, userKept - was, plan)
pure def mayUserAdd(addedThisMinute: int): bool = addedThisMinute < userAddsPerMinute
pure def usersFit(bytes: int, usersKept: int, plan: Pr::Plan): bool = bytes <= recordBytes and usersKept + bytes <= allUsersBytes(plan)
pure def usersChangeFit(bytes: int, was: int, usersKept: int, plan: Pr::Plan): bool =
  neverGrows(bytes, was) or usersFit(bytes, usersKept - was, plan)
pure def mayJoin(joinedFromPlaceToday: int): bool = joinedFromPlaceToday < newUsersPerPlaceDay

pure val userKeptValues = Set(0, 6553599, 6553600, 6553601, 67043328, 67108863, 67108864)
pure val addedThisMinuteValues = Set(0, 59, 60, 61)
pure val usersKeptValues = Set(0, 52363264, 52428799, 52428800, 536805376, 536870911, 536870912)
pure val joinedFromPlaceTodayValues = Set(0, 9, 10, 11)

pure def lawOneUserNeverFillsTheAddress(bytes: int, userKept: int, plan: Pr::Plan): bool =
  userFits(bytes, userKept, plan) implies userKept + bytes < Pr::addressBytesOf(plan)
pure def lawOneUserLeavesTheUsersHalfToOthers(bytes: int, userKept: int, plan: Pr::Plan): bool =
  userFits(bytes, userKept, plan) implies 8 * (userKept + bytes) <= allUsersBytes(plan)
pure def lawOneUserChangingWithoutGrowingAlwaysFits(bytes: int, was: int, userKept: int, plan: Pr::Plan): bool =
  (bytes <= was and was <= recordBytes) implies userChangeFits(bytes, was, userKept, plan)
pure def lawOneUserGrowingARecordStaysWithinTheirShare(bytes: int, was: int, userKept: int, plan: Pr::Plan): bool =
  (bytes > was and userChangeFits(bytes, was, userKept, plan)) implies userKept - was + bytes <= userShareOf(plan)
pure def lawThe61stAddAMinuteIsRefused(addedThisMinute: int): bool =
  addedThisMinute >= userAddsPerMinute implies not(mayUserAdd(addedThisMinute))
pure def lawUsersAndTheInboxLeaveTheSiteRoom(bytes: int, usersKept: int, inboxKept: int, plan: Pr::Plan): bool =
  (usersFit(bytes, usersKept, plan) and inboxKept <= inboxBytes(plan)) implies usersKept + bytes + inboxKept < Pr::addressBytesOf(plan)
pure def lawUsersChangingWithoutGrowingAlwaysFitTheHalf(bytes: int, was: int, usersKept: int, plan: Pr::Plan): bool =
  (bytes <= was and was <= recordBytes) implies usersChangeFit(bytes, was, usersKept, plan)
pure def lawThe11thNewUserADayFromOnePlaceIsRefused(joinedFromPlaceToday: int): bool =
  joinedFromPlaceToday >= newUsersPerPlaceDay implies not(mayJoin(joinedFromPlaceToday))
```

## Story: Wire and tool bindings for hosting

> As the control plane, I want hosting's cross-area wires and tools declared
> beside its machine, so that checks, publishing, billing's pauses and the
> project's record are checked against the spec.

Downloading a version's code, through Export project or Advanced mode's
Download app code, needs the right to build and only reads. A version built
before slop.tech kept app code has none: asked for its code, Hosting answers
with what to do in place of the code, as its domain tools answer what to do
in place of what was asked. It tells the person to pick a newer version, or
to change the design and choose Update app to build one that keeps its
code. Someone on the free plan, who is never offered Update app, is also
told that it comes with the paid plans. The project archive of that
version is still made, without code, its manifest saying so.

### Hosting declares its cross-area wires and tools

```quint
import wire as W from "../kinds/wire"
import tool as T from "../kinds/tool"

pure val codeNotKept: str = "This version was built before slop.tech kept app code, so it has no code to download. Pick a newer version, or change the design and choose Update app to build one that keeps its code."
pure val updateAppIsPaid: str = "Update app comes with the paid plans."

pure val acceptChecksPassMainHosting: W::Wire = {
  name: "checksPassMainHosting", side: W::Accept, from: "checks",
  after: Set("runStage", "reuseStage"), to: "hosting",
  does: "passMainChecks", as: "Owner", onRefused: W::Drop, machine: reflected
}
pure val emitHostingReadyBuilds: W::Wire = {
  name: "hostingReadyBuilds", side: W::Emit, from: "hosting",
  after: Set("goLive"), to: "builds",
  does: "ready", as: "Hosting", onRefused: W::Drop, machine: reflected
}
pure val emitHostingPromoteProjects: W::Wire = {
  name: "hostingPromoteProjects", side: W::Emit, from: "hosting",
  after: Set("publish"), to: "projects",
  does: "deploy", as: "Owner", onRefused: W::Drop, machine: reflected
}
pure val acceptProjectsWithdrawHosting: W::Wire = {
  name: "projectsWithdrawHosting", side: W::Accept, from: "projects",
  after: Set("remove", "removeWithOrganization"),
  to: "hosting", does: "withdraw", as: "Projects", onRefused: W::Drop, machine: reflected
}
pure val acceptProjectsForgetHosting: W::Wire = {
  name: "projectsForgetHosting", side: W::Accept, from: "projects",
  after: Set("purge"),
  to: "hosting", does: "forget", as: "Projects", onRefused: W::Drop, machine: reflected
}
pure val acceptProjectsBringBackHosting: W::Wire = {
  name: "projectsBringBackHosting", side: W::Accept, from: "projects",
  after: Set("restore"),
  to: "hosting", does: "bringBack", as: "Projects", onRefused: W::Drop, machine: reflected
}
pure val acceptReviewAudienceHosting: W::Wire = {
  name: "reviewAudienceHosting", side: W::Accept, from: "review",
  after: Set("choose", "invite", "inviteViewer", "uninvite", "uninviteViewer", "takeDown", "putBack"),
  to: "hosting", does: "setAudience", as: "Review", onRefused: W::Drop, machine: reflected
}
pure val acceptBillingPauseHosting: W::Wire = {
  name: "billingPauseHosting", side: W::Accept, from: "billing",
  after: Set("pauseApp"), to: "hosting", does: "pausePublished", as: "Billing", onRefused: W::Drop, machine: reflected
}
pure val acceptBillingResumeHosting: W::Wire = {
  name: "billingResumeHosting", side: W::Accept, from: "billing",
  after: Set("resumeApp"), to: "hosting", does: "resumePublished", as: "Billing", onRefused: W::Drop, machine: reflected
}
pure val acceptBillingPlanHosting: W::Wire = {
  name: "billingPlanHosting", side: W::Accept, from: "billing",
  after: Set("subscribed", "changed", "renewed", "newPeriod", "lapsed", "askPlan"), to: "hosting", does: "hearPlan", as: "Billing", onRefused: W::Drop, machine: reflected
}
pure val emitHostingAskBilling: W::Wire = {
  name: "hostingAskBilling", side: W::Emit, from: "hosting",
  after: Set("passMainChecks", "goLive", "setAudience", "publish", "goBack", "restoreRelease", "stopPublishing", "republish", "pausePublished", "resumePublished", "withdraw", "bringBack", "takeDown", "reinstate", "hearDomain"),
  to: "billing", does: "askPlan", as: "Hosting", onRefused: W::Drop, machine: reflected
}

pure val acceptDomainsMovedHosting: W::Wire = {
  name: "domainsMovedHosting", side: W::Accept, from: "hosting__domains",
  after: Set("connect", "seeRecord", "findProblem", "abandon", "disconnect", "letGo", "buy", "priced", "unavailable", "paid", "unpaid", "registered", "failRegistration", "use", "setRenews", "buyerLeave", "remind", "renew", "renewAgain", "quoted", "notQuoted", "movedOut", "renewed", "failRenewal", "expire"),
  to: "hosting", does: "hearDomain", as: "Domains", onRefused: W::Drop, machine: reflected
}

pure val toolReadHosting: T::Tool = {
  name: "readHosting", fullName: "hosting_readHosting", does: T::Reads, as: Set(),
  needs: "Nothing", surfaces: Set(T::Web), machine: reflected
}
pure val toolPublish: T::Tool = {
  name: "publish", fullName: "hosting_publish", does: T::Sends("publish"),
  as: Set("Owner", "Editor"), needs: "Build",
  surfaces: Set(T::Web), machine: reflected
}
pure val toolGoBack: T::Tool = {
  name: "goBack", fullName: "hosting_goBack", does: T::Sends("goBack"),
  as: Set("Owner", "Editor"), needs: "Build",
  surfaces: Set(T::Web), machine: reflected
}
pure val toolRestoreRelease: T::Tool = {
  name: "restoreRelease", fullName: "hosting_restoreRelease", does: T::Sends("restoreRelease"),
  as: Set("Owner", "Editor"), needs: "Build",
  surfaces: Set(T::Web), machine: reflected
}
pure val toolDownloadSource: T::Tool = {
  name: "downloadSource", fullName: "hosting_downloadSource", does: T::Reads,
  as: Set(), needs: "Build", surfaces: Set(T::Web), machine: reflected
}
pure val toolStopPublishing: T::Tool = {
  name: "stopPublishing", fullName: "hosting_stopPublishing", does: T::Sends("stopPublishing"),
  as: Set("Owner", "Editor"), needs: "Build",
  surfaces: Set(T::Web), machine: reflected
}
pure val toolRepublish: T::Tool = {
  name: "republish", fullName: "hosting_republish", does: T::Sends("republish"),
  as: Set("Owner", "Editor"), needs: "Build",
  surfaces: Set(T::Web), machine: reflected
}
pure val toolTakeDown: T::Tool = {
  name: "takeDown", fullName: "hosting_takeDown", does: T::Sends("takeDown"),
  as: Set("Staff"), needs: "Nothing",
  surfaces: Set(T::Web), machine: reflected
}
pure val toolReinstate: T::Tool = {
  name: "reinstate", fullName: "hosting_reinstate", does: T::Sends("reinstate"),
  as: Set("Staff"), needs: "Nothing",
  surfaces: Set(T::Web), machine: reflected
}
```
