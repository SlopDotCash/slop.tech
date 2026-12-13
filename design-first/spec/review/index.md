# Sharing

Who may open a project besides its owner. A project is shared in two parts
set on their own, its design and its app preview, each opened to nobody,
to the people and teams invited, or to anyone with its link. Viewing and
commenting are free; editing needs the editor's own paid plan. Anyone who
opens a shared part, the app preview or the published app may report it,
and staff take down what breaks the rules and put it back.
Why: [PRD, Sharing and teams](../product/prd.md#sharing-and-teams).

## Story: Share the design

> As the owner of a project, I want to choose who may open its design and
> who may open its app preview, by inviting people or a team by email or by
> turning on a link, so that the people I choose see my work and comment on
> it, nobody else does, and nobody pays for looking.

The Share dialog has the two parts, "Design" and "App preview", and each
asks who can open it: "Only me", "People I invite" or "Anyone with the
link". "Anyone with the link" shows the link to copy. A person is invited
by their email address; the invitation is mailed to them, and they open the
project with a free account at that address. A team is invited by name. A
visitor of the link needs no account and gives a name before their first
comment. Someone who can view clicks through the design, reads its stories
and comments on elements; they cannot edit, send or see the conversation.
Someone who can edit may do everything in the project but delete it, change
who can edit it, or connect or buy its domain; the owner and they may
download a copy of the design and its stories. Viewing and commenting never
use anyone's calls. The project's top bar shows who has it open now: to
the owner and editors by name, or by address when they gave none, and to
anyone else only by the names people gave themselves.

### Each part says who may open it, its link, who is invited to it as a viewer or an editor, and what staff took down

The people and teams invited are named by their ids: a person by the id
their address was given when it was first invited, which is the id of
their account once they have one, and a team by its own id; no person and
no team share one. The owner is never on the lists: the project is theirs.
A part staff took down holds the reason the owner is told; an empty reason
means it is up. Each part counts the reports made about it, and the
published app, which is open to everyone and shared with no one, has its
own count of reports. Who asks is the owner, someone who can edit the project,
someone signed in who can view it, a visitor of a link, or staff.

```quint
import prices as Pr from "../billing/prices"

type Sender = Owner | Editor | Viewer | Visitor | Staff
type Part = Design | AppPreview
type Audience = OnlyMe | Invited | Anyone
type Can = CanView | CanEdit
type Access = Closed | Views | Edits
type Share = { audience: Audience, link: str, viewers: Set[str], editors: Set[str], takenDown: str, reports: int }
type Sharing = { design: Share, preview: Share, appReports: int }

pure val unshared: Share = { audience: OnlyMe, link: "", viewers: Set(), editors: Set(), takenDown: "", reports: 0 }

pure def shareOf(s: Sharing, part: Part): Share = if (part == Design) s.design else s.preview
pure def withShare(part: Part, p: Share, s: Sharing): Sharing =
  if (part == Design) { ...s, design: p } else { ...s, preview: p }
pure def invited(p: Share, grantee: str): bool = p.viewers.contains(grantee) or p.editors.contains(grantee)

pure val granteeValues = Set("per_ana", "org_crew")
pure val linkValues = Set("l1", "l2")
pure val whyValues = Set("it copies a shop", "")
pure val whoValues = Set(Set("per_ana"), Set("per_bo", "org_crew"), Set("per_bo"))
```

### A project is private until it is shared: at first only its owner opens either part

```quint
pure val initial: Sharing = { design: unshared, preview: unshared, appReports: 0 }
```

### A part set to Only me opens to nobody but its owner; one set to People I invite opens to the people and teams invited; one set to Anyone with the link also opens to whoever has its link

A person is asked about as themselves together with the teams they are in
at that moment, as [Identity](../identity/index.md#story-work-as-a-team)
keeps them, so whoever joins a team later opens what was shared with it,
and whoever leaves it or is removed, or a team that is deleted, no longer
does. A link opens a part only while it is set to Anyone with the link and
only with the address that part was given. A part staff took down opens to
nobody but its owner. An editor of a part opens it as one, and anyone else
invited as a viewer.

```quint
pure def invitedAs(p: Share, who: Set[str]): Access =
  if (p.takenDown != "" or p.audience == OnlyMe) Closed
  else if (who.exists(w => p.editors.contains(w))) Edits
  else if (who.exists(w => p.viewers.contains(w))) Views
  else Closed

pure def opensByLink(p: Share, link: str): bool =
  p.takenDown == "" and p.audience == Anyone and link != "" and link == p.link

pure def linkAccess(s: Sharing, part: Part, link: str): Access =
  if (opensByLink(shareOf(s, part), link)) Views else Closed
```

### Someone invited to edit the design edits the whole project while they have a paid plan, and otherwise views and comments

Editing reaches the design, its stories, the chat and the app alike, so an
editor of the design opens the app preview too, as an editor with a paid
plan and as a viewer without one. Without a paid plan of their own the
editor views the design and comments on it, and sees one line saying what a
plan adds; nobody is charged for inviting anyone, or for anything an
invited person does. Only the design is shared to edit: whoever opens the
app preview without editing the design only views it. A part staff took
down opens to none of them, editors of the design included.

```quint
pure def accessTo(s: Sharing, part: Part, who: Set[str], plan: Pr::Plan): Access =
  val design = invitedAs(s.design, who)
  if (shareOf(s, part).takenDown != "") Closed
  else if (design == Edits) (if (Pr::isPaid(plan)) Edits else Views)
  else if (part == Design) design
  else if (invitedAs(s.preview, who) == Closed) Closed
  else Views

pure def lawAnEditorWithoutAPlanOnlyViews(s: Sharing, part: Part, who: Set[str]): bool =
  accessTo(s, part, who, Pr::Free) != Edits
```

### The owner chooses who may open each part, and choosing for one part leaves the other as it was

Only the owner chooses among Only me, People I invite and Anyone with the
link; someone who can edit sees the choice in the Share dialog and does not
change it, since turning the link on opens the owner's work to people
nobody invited, and Only me would close it to the editors themselves. An
invitation, the owner's or an editor's, opens a part set to Only me to the
people invited, as below.
Choosing Only me keeps the people and teams invited, who open the part
again once it is set to People I invite or Anyone with the link. A part
staff took down keeps its choice until they put it back.

```quint
pure def canChoose(s: Sharing, part: Part, audience: Audience, link: str, by: Sender): bool =
  by == Owner and link != "" and shareOf(s, part).takenDown == ""
pure def choose(s: Sharing, part: Part, audience: Audience, link: str, by: Sender): Sharing =
  val p = shareOf(s, part)
  withShare(part, { ...p, audience: audience, link: if (p.link == "") link else p.link }, s)

pure def sameSets(a: Set[str], b: Set[str]): bool = a.subseteq(b) and b.subseteq(a)
pure def sameShare(a: Share, b: Share): bool =
  a.audience == b.audience and a.link == b.link and sameSets(a.viewers, b.viewers) and
  sameSets(a.editors, b.editors) and a.takenDown == b.takenDown and a.reports == b.reports

pure def stepOnePartAtATime(before: Sharing, after: Sharing): bool =
  sameShare(before.design, after.design) or sameShare(before.preview, after.preview)
```

### A part's link is made the first time the part is chosen or someone is invited to it, and stays the same however often it is switched off and on

The link of a part is its own and never another project's or part's: the
shell makes it at random.

```quint
pure def stepALinkStays(before: Sharing, after: Sharing): bool =
  (before.design.link != "" implies after.design.link == before.design.link) and
  (before.preview.link != "" implies after.preview.link == before.preview.link)

pure def alwaysAnyoneHasALink(s: Sharing): bool =
  (s.design.audience != OnlyMe implies s.design.link != "") and
  (s.preview.audience != OnlyMe implies s.preview.link != "")
```

### The owner invites a person or a team to view either part or to edit the design; someone who can edit invites only viewers

Inviting someone already invited changes what they can do. Inviting to a
part set to Only me sets it to People I invite, whether the owner or someone
who can edit invites. Someone who can edit cannot make anyone an editor, nor
make an editor a viewer.

```quint
pure def grantable(p: Share, part: Part, grantee: str, can: Can, link: str): bool =
  grantee != "" and link != "" and p.takenDown == "" and (part == Design or can == CanView)

pure def canInvite(s: Sharing, part: Part, grantee: str, can: Can, link: str, by: Sender): bool =
  by == Owner and grantable(shareOf(s, part), part, grantee, can, link)
pure def invite(s: Sharing, part: Part, grantee: str, can: Can, link: str, by: Sender): Sharing =
  val p = shareOf(s, part)
  val opened = { ...p, audience: if (p.audience == OnlyMe) Invited else p.audience, link: if (p.link == "") link else p.link }
  val granted = if (can == CanEdit)
      { ...opened, viewers: p.viewers.exclude(Set(grantee)), editors: p.editors.union(Set(grantee)) }
    else
      { ...opened, viewers: p.viewers.union(Set(grantee)), editors: p.editors.exclude(Set(grantee)) }
  withShare(part, granted, s)

pure def canInviteViewer(s: Sharing, part: Part, grantee: str, link: str, by: Sender): bool =
  by == Editor and grantable(shareOf(s, part), part, grantee, CanView, link) and not(shareOf(s, part).editors.contains(grantee))
pure def inviteViewer(s: Sharing, part: Part, grantee: str, link: str, by: Sender): Sharing =
  invite(s, part, grantee, CanView, link, by)

pure def alwaysOneAccessEach(s: Sharing): bool =
  s.design.viewers.forall(g => not(s.design.editors.contains(g))) and
  s.preview.viewers.forall(g => not(s.preview.editors.contains(g)))

pure def alwaysNobodyEditsThePreviewAlone(s: Sharing): bool = s.preview.editors.size() == 0
```

### The owner removes anyone invited; someone who can edit removes only viewers

Removing someone ends the access they had to that part at once; the other
part stays as it was.

```quint
pure def canUninvite(s: Sharing, part: Part, grantee: str, by: Sender): bool =
  by == Owner and invited(shareOf(s, part), grantee)
pure def uninvite(s: Sharing, part: Part, grantee: str, by: Sender): Sharing =
  val p = shareOf(s, part)
  withShare(part, { ...p, viewers: p.viewers.exclude(Set(grantee)), editors: p.editors.exclude(Set(grantee)) }, s)

pure def canUninviteViewer(s: Sharing, part: Part, grantee: str, by: Sender): bool =
  by == Editor and shareOf(s, part).viewers.contains(grantee)
pure def uninviteViewer(s: Sharing, part: Part, grantee: str, by: Sender): Sharing = uninvite(s, part, grantee, by)
```

### A design can be open to anyone with its link, edited by a person and viewed by a team, while its app preview is open to people invited

```quint
pure def sometimesSharedEveryWay(s: Sharing): bool =
  s.design.audience == Anyone and s.design.editors.size() > 0 and s.design.viewers.size() > 0 and
  s.preview.audience == Invited

pure val eval_witness_sometimesSharedEveryWay =
  (("choose", Design, Anyone, "l1", Owner), ("invite", Design, "per_ana", CanEdit, "l1", Owner),
   ("invite", Design, "org_crew", CanView, "l1", Owner), ("invite", AppPreview, "per_ana", CanView, "l2", Owner))

pure def sometimesBackOnWithItsLink(s: Sharing): bool =
  s.design.audience == Anyone and s.design.link == "l1" and s.design.viewers.size() > 0

pure val eval_witness_sometimesBackOnWithItsLink =
  (("choose", Design, Anyone, "l1", Owner), ("invite", Design, "org_crew", CanView, "l1", Owner),
   ("choose", Design, OnlyMe, "l2", Owner), ("choose", Design, Anyone, "l2", Owner))
```

## Story: Take down what breaks the rules

> As slop.tech's staff, I want anyone who opens a shared part, an app
> preview or a published app to be able to report it, and to take it down
> with the reason its owner is told and put it back, so that nothing harmful
> stays reachable through slop.tech.

A shared design carries "Report this page" at its foot. Every page of an
app preview or published app ends in a slim bar with its address and
"Report this page". A public page also names the app and its maker when
the directory answers: the name on the maker's account, or for a team the
team's name. A maker with no name on their account is left off, so no part
of their email address is shown, and Privacy says the name is shown on the
bar. An invitation-only preview keeps those details
inside slop.tech. Only someone with current access may read them there.
The report page checks access again on submission. A public page needs
no sign-in. A private page needs the same access as the preview. The page
tells the app's owner, signed in, that it is their own app and offers no
form; any other refusal keeps what was typed and says why.
The page and its report carry a receipt for the address, project, part
and served version. Each time the target or preview audience changes, the
form reads the page again and asks the person to check it before sending
again. It keeps what was typed only for the same address and viewer.
One person, or one place while nobody is signed in, reports one
version of a page once: a repeat, whatever its key or reason, counts once,
so a script cannot bury staff's Reports or a project's record. One place is
one IPv4 address or one IPv6 network of 64 bits. The bar is slop.tech's best
effort: a page's own styles or script can hide it, and a document served as
anything but HTML carries none. Pages of an app may be framed only by the
app itself and slop.tech, so another app cannot frame one to trick its
makers. Projects saved before published reports keep their
existing grants and start with zero published reports.
Staff read every report under Reports and on the project's page in the
staff console, beside Take down.

### Anyone who opens a shared part may report it to staff, saying what is wrong

Who reports is a viewer, an editor or a visitor of a link, never the owner;
the control plane lets them report only a part they open themselves.

```quint
pure def canReport(s: Sharing, part: Part, why: str, by: Sender): bool =
  (by == Viewer or by == Editor or by == Visitor) and why != "" and shareOf(s, part).audience != OnlyMe
pure def report(s: Sharing, part: Part, why: str, by: Sender): Sharing =
  val p = shareOf(s, part)
  withShare(part, { ...p, reports: p.reports + 1 }, s)

pure def stepReportsAreKept(before: Sharing, after: Sharing): bool =
  after.design.reports >= before.design.reports and after.preview.reports >= before.preview.reports and
  after.appReports >= before.appReports
```

### Anyone who opens the published app may report it to staff, saying what is wrong

The published app answers everyone, so who reports it is a viewer, an
editor or anyone who opened its address, never the owner and never staff.
The control plane takes a report from the report page only while the
published app answers at the address it names. Owners and staff cannot
submit reports. Only the report page on the web may send the command for
a published app. The general tool interface does not offer it.

```quint
pure def canReportApp(s: Sharing, why: str, by: Sender): bool =
  (by == Viewer or by == Editor or by == Visitor) and why != ""
pure def reportApp(s: Sharing, why: str, by: Sender): Sharing = { ...s, appReports: s.appReports + 1 }
```

### A report sent while nobody is signed in carries a puzzle the reporter's browser worked out for that page, taken once

The report page shows no captcha. When nobody is signed in, it fetches a
puzzle made for the page reported and the browser works it out before the
report is sent, as an app's page does before asking for sign-in mail in
[Hosting](../hosting/index.md#asking-for-sign-in-mail-carries-a-puzzle-the-askers-browser-worked-out-made-for-that-address-within-five-minutes-and-taken-once).
A report with no answer, a wrong or stale one, one made for another page,
or one sent again is refused and counts nothing; the page fetches a new
puzzle and sends again. Whether someone is signed in is what slop.tech finds
when the report arrives, not what the page last knew: a report sent
without an answer by someone whose sign-in ended while the page was open is
refused, and the page works out a puzzle and sends it once more, so it goes.
Someone signed in is never asked for one.

```quint
pure def takesAReport(signedIn: bool, puzzleWorked: bool): bool = signedIn or puzzleWorked

pure def lawNobodySignedOutReportsWithoutAWorkedPuzzle(puzzleWorked: bool): bool =
  takesAReport(false, puzzleWorked) iff puzzleWorked
pure def lawSomeoneSignedInNeedsNoPuzzle(puzzleWorked: bool): bool = takesAReport(true, puzzleWorked)
```

### Staff take a part down with the reason its owner is told, which closes it to everyone but its owner, and put it back

This takes down the sharing of a part: the staff console sends it for a
reported shared link, and the owner is told the reason by email and reads
it in the Share dialog.
A reported preview itself, which then answers nobody, its owner included,
is taken down in [Hosting](../hosting/index.md). A reason longer than 500
characters is refused when it arrives, before this rule, which needs only
that there is one.

```quint
pure def canTakeDown(s: Sharing, part: Part, why: str, by: Sender): bool =
  by == Staff and why != "" and shareOf(s, part).takenDown == ""
pure def takeDown(s: Sharing, part: Part, why: str, by: Sender): Sharing =
  withShare(part, { ...shareOf(s, part), takenDown: why }, s)

pure def canPutBack(s: Sharing, part: Part, by: Sender): bool = by == Staff and shareOf(s, part).takenDown != ""
pure def putBack(s: Sharing, part: Part, by: Sender): Sharing =
  withShare(part, { ...shareOf(s, part), takenDown: "" }, s)

pure def lawATakenDownPartOpensToNobody(s: Sharing, part: Part, who: Set[str], link: str, plan: Pr::Plan): bool =
  shareOf(s, part).takenDown != "" implies (accessTo(s, part, who, plan) == Closed and linkAccess(s, part, link) == Closed)
```

### A published app can be reported

```quint
pure def sometimesThePublishedAppIsReported(s: Sharing): bool = s.appReports > 0

pure val eval_witness_sometimesThePublishedAppIsReported = ("reportApp", "it copies a shop", Visitor)
```

### A reported design can be taken down

```quint
pure def sometimesReportedAndDown(s: Sharing): bool = s.design.reports > 0 and s.design.takenDown != ""

pure val eval_witness_sometimesReportedAndDown =
  (("choose", Design, Anyone, "l1", Owner), ("report", Design, "it copies a shop", Visitor),
   ("takeDown", Design, "it copies a shop", Staff))
```

## Story: Wire and tool bindings for sharing

> As the control plane, I want sharing's wire and tools declared beside its
> machine, so that every choice, invitation, report and takedown is checked
> against the spec, and the app preview opens to exactly the people chosen.

### Every change to who may open the parts tells hosting whether the app preview opens to anyone

The preview answers to anyone only while its part is set to Anyone with the
link and staff have not taken it down; otherwise slop.tech gives a pass to
it only to the owner and to the people the part opens to. Every change but
a report is told, because inviting or removing an editor of the design
changes who opens the preview too, and each change makes the passes given
before it no good.

```quint
import wire as W from "../kinds/wire"

pure def previewOpensToAnyone(s: Sharing): bool = s.preview.audience == Anyone and s.preview.takenDown == ""

pure val emitReviewAudienceHosting: W::Wire = {
  name: "reviewAudienceHosting", side: W::Emit, from: "review",
  after: Set("choose", "invite", "inviteViewer", "uninvite", "uninviteViewer", "takeDown", "putBack"),
  to: "hosting", does: "setAudience", as: "Review", onRefused: W::Drop, machine: reflected
}
```

### Sharing declares its tools

Reading who may open the parts needs the right to build in the project.
Choosing who may open a part needs the owner's power over who is in. An
invitation names an email address or a team, which the control plane turns
into the grantee before it reaches the machine; inviting and removing need
the right to build, and the owner and someone who can edit each have their
own pair of tools, since only the owner makes editors. Reporting a part or
the published app needs the right to comment, which everyone who opens a
part holds; the report page reaches the same two, for whoever opened the
address. Staff take down and put back.

```quint
import tool as T from "../kinds/tool"

pure val toolReadSharing: T::Tool = {
  name: "readSharing", fullName: "review_readSharing", does: T::Reads, as: Set(),
  needs: "Build", surfaces: Set(T::Web), machine: reflected
}
pure val toolChooseAudience: T::Tool = {
  name: "choose", fullName: "review_choose", does: T::Sends("choose"),
  as: Set("Owner"), needs: "ManageMembers", surfaces: Set(T::Web), machine: reflected
}
pure val toolInvite: T::Tool = {
  name: "invite", fullName: "review_invite", does: T::Sends("invite"),
  as: Set("Owner"), needs: "Build", surfaces: Set(T::Web), machine: reflected
}
pure val toolInviteViewer: T::Tool = {
  name: "inviteViewer", fullName: "review_inviteViewer", does: T::Sends("inviteViewer"),
  as: Set("Editor"), needs: "Build", surfaces: Set(T::Web), machine: reflected
}
pure val toolUninvite: T::Tool = {
  name: "uninvite", fullName: "review_uninvite", does: T::Sends("uninvite"),
  as: Set("Owner"), needs: "Build", surfaces: Set(T::Web), machine: reflected
}
pure val toolUninviteViewer: T::Tool = {
  name: "uninviteViewer", fullName: "review_uninviteViewer", does: T::Sends("uninviteViewer"),
  as: Set("Editor"), needs: "Build", surfaces: Set(T::Web), machine: reflected
}
pure val toolReport: T::Tool = {
  name: "report", fullName: "review_report", does: T::Sends("report"),
  as: Set("Viewer", "Editor", "Visitor"), needs: "Comment", surfaces: Set(T::Web), machine: reflected
}
pure val toolReportApp: T::Tool = {
  name: "reportApp", fullName: "review_reportApp", does: T::Sends("reportApp"),
  as: Set("Viewer", "Editor", "Visitor"), needs: "Comment", surfaces: Set(T::Page), machine: reflected
}
pure val toolTakeDown: T::Tool = {
  name: "takeDown", fullName: "review_takeDown", does: T::Sends("takeDown"),
  as: Set("Staff"), needs: "Nothing", surfaces: Set(T::Web), machine: reflected
}
pure val toolPutBack: T::Tool = {
  name: "putBack", fullName: "review_putBack", does: T::Sends("putBack"),
  as: Set("Staff"), needs: "Nothing", surfaces: Set(T::Web), machine: reflected
}
```
