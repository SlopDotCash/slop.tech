# Identity and teams

One space and one person in it: how they sign in, what their account holds,
and who is in the space. A space is a person's own, made at their first
sign-in, which owns their projects, or a team: a named group of people with
no seats, no charge per member and no limit on members. Why:
[PRD, Identity](../product/prd.md#identity) and
[Sharing and teams](../product/prd.md#sharing-and-teams).

## Story: Sign in and stay signed in

> As a person, I want to sign in with something I already have and stay
> signed in on each of my devices, so that I never set a password and I
> decide where I am signed in.

On screen this is the sign-in page, with Sign in with a passkey, Google,
GitHub and Email me a link, and Settings › Signed in, which lists each device
with Sign out, and Sign out other devices once there are two.
Where slop.tech checks that whoever asks for a link is a person, Cloudflare's
check sits under the email field and Email me a link waits for it. If the
check fails, the page explains how to retry or use a passkey, Google or
GitHub, and no link is sent.
Sign out keeps this device on the current account until the server confirms
it. A failed request says to try again and keeps the invitation in place.
Deleting the account itself ends all sessions.
If a passkey signs in to a different account during a security change,
the change stops and this device signs out. If sign-out fails, the page
shows the actual account and clears the previous account's downloads.
After signing out, the previous account's notices are gone.
Opening GitHub or Google leaves the sign-in form busy. Only the return
from the provider can establish a session for that sign-in.
If I return with the browser's Back button, I can choose another way
to sign in without losing my invitation or destination.
If I cancel, the provider refuses sign-in or an email link fails, I can
try again from sign-in with the same invitation, plan or destination.
The page explains how to retry without showing the provider's error details.
My invited address stays in this tab and out of the callback URLs.

### The first sign-in by Google, GitHub or an emailed link makes the account, and every later one signs in to it

The doors are a passkey, Google, GitHub and an emailed link. The first
sign-in by Google, GitHub or an emailed link makes the person's account and
gives it a verified email: the address the emailed link was opened from, or
the verified address Google or GitHub gives. GitHub can supply a verified
primary email even if the profile address is private. A provider must
confirm the address before a new account can claim an invitation or a
session can give staff access. A returning provider must confirm the same
verified address, ignoring case. An older account without a verified
address must verify by email first. Replaying a consumed sign-in callback
cannot start another session. A person has one account and one
Free allowance, however many addresses they hold. A passkey never makes an
account: it signs in only to an account that holds one, and a passkey no
account holds is refused with "No account uses this passkey. Use Google,
GitHub or email". Every later sign-in, by any door, opens that same account on
one more device and changes nothing else: no second account, no passkey, no
entry in the record. A deleted account is never signed in to again: a
sign-in by Google, GitHub or an emailed link whose identity belonged to a
deleted account makes a new, empty account, which the model counts as
another person. Only a person whose account is made is in a space, holds a
passkey, a signed-in device or the Advanced switch. A person acts only from
a device they are signed in on, so what they may do turns on their account
being made and not deleted, never on how many devices hold a sign-in.

```quint
pure def holdsAccount(o: Org): bool = o.hasAccount and not(o.accountDeleted)

pure def canSignIn(o: Org, door: Door): bool = not(o.accountDeleted) and (door == Passkey implies o.passkeys > 0)
pure def signIn(o: Org, door: Door): Org = { ...o, hasAccount: true, devices: o.devices + 1 }

pure def stepSigningInOpensTheOneAccount(before: Org, via: str, after: Org): bool =
  (via == "signIn" implies after == { ...before, hasAccount: true, devices: before.devices + 1 }) and
  (via == "signInByLink" implies
    after == { ...before, hasAccount: true, devices: before.devices + 1, linkSent: false, linkMinutes: 0 })

pure def alwaysOnlyAnAccountHoldsAnything(o: Org): bool =
  o.devices >= 0 and
  ((belongs(o.watched) or o.passkeys > 0 or o.devices > 0 or o.advanced) implies o.hasAccount)

pure def alwaysAPasskeyNeverMakesTheAccount(o: Org): bool = canSignIn(o, Passkey) implies o.hasAccount
```

### An emailed link signs in once, and only within 15 minutes of being sent

Email me a link sends a link to the address typed. It signs in once, on the
device that opens it, and then stops working; a link not opened within 15
minutes has expired and signs nobody in. Asking again sends a new link, and
the earlier one stops working. A deleted account is sent none.

```quint
pure val linkLifeMinutes = 15
pure val minutesValues = Set(5, 15)

pure def canSendLink(o: Org): bool = not(o.accountDeleted)
pure def sendLink(o: Org): Org = { ...o, linkSent: true, linkMinutes: 0 }

pure def canAgeLink(o: Org, minutes: int): bool = o.linkSent and minutes > 0
pure def ageLink(o: Org, minutes: int): Org = { ...o, linkMinutes: o.linkMinutes + minutes }

pure def canSignInByLink(o: Org): bool = not(o.accountDeleted) and o.linkSent and o.linkMinutes < linkLifeMinutes
pure def signInByLink(o: Org): Org =
  { ...o, hasAccount: true, devices: o.devices + 1, linkSent: false, linkMinutes: 0 }

pure def alwaysOnlyAWaitingLinkAges(o: Org): bool = o.linkMinutes >= 0 and (not(o.linkSent) implies o.linkMinutes == 0)

pure def stepAnEmailedLinkSignsInOnce(before: Org, via: str, after: Org): bool =
  via == "signInByLink" implies (before.linkSent and before.linkMinutes < linkLifeMinutes and not(after.linkSent))

pure def sometimesLinkExpired(o: Org): bool = o.linkSent and o.linkMinutes >= linkLifeMinutes

pure val eval_witness_sometimesLinkExpired = (("sendLink", Owner), ("ageLink", 15, Owner))
```

### Each device holds its own sign-in, and only the person signs a device out

From Settings › Signed in the person signs out one device, or every other
device, which keeps the one they are on. That ends the sign-in on those
devices and nothing else, and nothing is recorded. Nobody else signs a
device out: removing the person from a team, changing their place in it,
deleting the team or suspending the account leaves every device signed in.
Deleting the account signs out every device (Delete my account).

```quint
pure def canSignOut(o: Org): bool = o.devices > 0
pure def signOut(o: Org): Org = { ...o, devices: o.devices - 1 }

pure def canSignOutOthers(o: Org): bool = o.devices > 1
pure def signOutOthers(o: Org): Org = { ...o, devices: 1 }

pure def stepSigningOutEndsOnlyThoseSignIns(before: Org, via: str, after: Org): bool =
  (via == "signOut" implies after == { ...before, devices: before.devices - 1 }) and
  (via == "signOutOthers" implies (before.devices > 1 and after == { ...before, devices: 1 }))

pure def stepNobodyElseSignsThePersonOut(before: Org, via: str, after: Org): bool =
  (via == "remove" or via == "changeRole" or via == "closeOrganization" or via == "suspend") implies
    after.devices == before.devices

pure val eval_witness_canSignOutOthers = (("signIn", Google, Owner), ("signIn", GitHub, Owner), ("signOutOthers", Owner))
```

### A person can be signed in on two devices

```quint
pure def sometimesSignedInOnTwoDevices(o: Org): bool = o.devices == 2 and o.hasAccount

pure val eval_witness_sometimesSignedInOnTwoDevices =
  (("signIn", Google, Owner), ("sendLink", Owner), ("signInByLink", Owner))
```

### A signed-in person adds a passkey, and nothing else changes

Signing up with Google, GitHub or email gives no passkey. A person adds one
while signed in with a verified email, from Settings, through the browser's
own prompt. An unverified session cannot begin or complete registration. On that device
Sign in then offers "Sign in with a passkey" first, and it signs in to that
account. Adding a passkey changes nothing else and adds no entry to the
record. A deleted account adds none.

```quint
pure def canAddPasskey(o: Org): bool = holdsAccount(o)
pure def addPasskey(o: Org): Org = { ...o, passkeys: o.passkeys + 1 }

pure def stepAddingAPasskeyChangesNothingElse(before: Org, via: str, after: Org): bool =
  via == "addPasskey" implies after == { ...before, passkeys: before.passkeys + 1 }

pure def sometimesFirstPasskeyAdded(o: Org): bool = o.passkeys == 1 and not(o.accountDeleted)

pure val eval_witness_sometimesFirstPasskeyAdded = (("signIn", Google, Owner), ("addPasskey", Owner))
```

### A signed-in person removes one of their passkeys, never the last

On screen each passkey in Settings shows Remove while the person holds two
or more, confirmed by "It can no longer sign in." Removing one changes
nothing else and adds no entry to the record, and the passkeys that remain
still sign in. Only deleting the account takes away the last passkey.

```quint
pure def canRemovePasskey(o: Org): bool = holdsAccount(o) and o.passkeys > 1
pure def removePasskey(o: Org): Org = { ...o, passkeys: o.passkeys - 1 }

pure def stepRemovingAPasskeyChangesNothingElse(before: Org, via: str, after: Org): bool =
  via == "removePasskey" implies (before.passkeys > 1 and after == { ...before, passkeys: before.passkeys - 1 })

pure def stepOnlyDeletingTheAccountTakesTheLastPasskey(before: Org, via: str, after: Org): bool =
  (before.passkeys > 0 and via != "deleteAccount") implies after.passkeys > 0

pure val eval_witness_canRemovePasskey =
  (("signIn", Google, Owner), ("addPasskey", Owner), ("addPasskey", Owner), ("removePasskey", Owner))
```

### Advanced mode is a switch on the person's account, off until they turn it on

It is off for every new person, is switched in Settings while signed in,
is kept across their devices, and changes only what that person sees.
Switching it changes nothing else and adds no entry to the record.

```quint
pure val onValues = Set(true, false)

pure def canSetAdvanced(o: Org, on: bool): bool = holdsAccount(o)
pure def setAdvanced(o: Org, on: bool): Org = { ...o, advanced: on }

pure def stepTheAdvancedSwitchChangesNothingElse(before: Org, via: str, after: Org): bool =
  (via == "setAdvanced" implies after == { ...before, advanced: after.advanced }) and
  (after.advanced != before.advanced implies (via == "setAdvanced" or via == "deleteAccount"))

pure def sometimesAdvancedOn(o: Org): bool = o.advanced

pure val eval_witness_sometimesAdvancedOn = (("signIn", Google, Owner), ("setAdvanced", true, Owner))
```

## Story: Work as a team

> As a person, I want my own space for my projects and teams of the people I
> work with, so that I can share with everyone at once without seats, a
> charge per member or a limit on members.

### A space counts its owners and members and watches one person

A space is the watched person's own or a team. Every person gets their own
space at their first sign-in; it holds only them, as its owner, and owns
their projects. A team is made from People by the person who becomes its
first owner. The space counts its owners and its members, who are in it with
no seat and no charge, and no count is negative. The watched person is an
outsider until added, invited until they accept, then a member or an owner,
and removed after leaving. Can edit and can view are what a person is to a
project ([Projects](../projects/)), never their place in a space. Staff act
as Staff and are in no space. Only an invite that is cancelled, expires, or
lapses when the invited person deletes their account makes someone an
outsider again.

The space has a name, is open (active), deleted or purged, and counts the
entries in its record and how often an owner exported it. A team counts the
days nobody has used it, whether its owners were told it will be deleted
for that, the days since, and whether it was deleted for disuse. A person's
own space may be suspended, with the reason staff gave. Its name, the count of its owners and members,
whether it is open or suspended, its record and its disuse are one for
everyone in it. The person's account, once their first sign-in makes it,
holds their passkeys and their Advanced switch. They are signed in
on some number of devices, may have an emailed sign-in link waiting, and
the account may be deleted.

```quint
type Role = Owner | Editor | Viewer | Member | Invited | Outsider | Removed | Staff
type Permission = DeleteOrganization | RenameOrganization | ManageMembers | ManageDomains | DeleteProject
  | Build | Preview | Comment | ReadRecord
type Door = Passkey | Google | GitHub
type Space = Own | Team
type Phase = Active | Deleted | Purged
type Org = {
  space: Space, name: str, maker: bool, owners: int, members: int,
  watched: Role, inviteDays: int, inviteForMe: bool,
  phase: Phase, daysDeleted: int, suspended: bool, pausedFor: str, recorded: int, recordExports: int,
  dormantDays: int, dormancyNoticed: bool, noticeDays: int, closedDormant: bool,
  hasAccount: bool, devices: int, linkSent: bool, linkMinutes: int,
  passkeys: int, advanced: bool, accountDeleted: bool
}

pure val initial: Org = {
  space: Team, name: "", maker: false, owners: 1, members: 0,
  watched: Outsider, inviteDays: 0, inviteForMe: false,
  phase: Active, daysDeleted: 0, suspended: false, pausedFor: "", recorded: 0, recordExports: 0,
  dormantDays: 0, dormancyNoticed: false, noticeDays: 0, closedDormant: false,
  hasAccount: false, devices: 0, linkSent: false, linkMinutes: 0,
  passkeys: 0, advanced: false, accountDeleted: false
}

pure def belongs(role: Role): bool = role == Owner or role == Member

pure def headcount(role: Role, o: Org): int =
  if (role == Owner) o.owners else if (role == Member) o.members else 0

pure def alwaysWatchedIsCounted(o: Org): bool =
  o.owners >= 0 and o.members >= 0 and (belongs(o.watched) implies headcount(o.watched, o) >= 1)

pure def alwaysASpaceIsNeverAProjectWord(o: Org): bool =
  o.watched != Editor and o.watched != Viewer and o.watched != Staff

pure def stepNobodyBecomesAnOutsider(before: Org, after: Org): bool =
  after.watched == Outsider implies (before.watched == Outsider or before.watched == Invited)
```

### Every person gets their own space at their first sign-in, which holds only them, and anyone signed in makes a team

The person who makes a space is its first owner. Their own space is made
with their account and shown under their name; it holds no member and takes
no invite, and only deleting the account closes it. A team is named by its
maker in People, and a team is never nameless. A team never takes the place
of a person's own space: it is not made where an account's own space is,
nor where the own space of an invited address that has no account yet will
be. Nothing is made by a suspended account (While suspended).

```quint
pure val spaceValues = Set(Own, Team)
pure val nameValues = Set("", "Studio", "Lab")

pure def canMakeSpace(o: Org, space: Space, name: str, by: Role): bool =
  by == Outsider and o.watched == Outsider and not(o.maker) and o.owners == 1 and o.members == 0 and
  o.phase == Active and not(o.accountDeleted) and (space == Team implies name != "")
pure def makeSpace(o: Org, space: Space, name: str, by: Role): Org =
  { ...o, space: space, name: name, maker: true, watched: Owner, hasAccount: true }

pure def alwaysAnOwnSpaceHoldsOnlyItsOwner(o: Org): bool =
  o.space == Own implies
    (o.maker and o.members == 0 and o.owners <= 1 and o.watched != Member and o.watched != Invited)

pure def sometimesOwnSpace(o: Org): bool = o.space == Own and o.watched == Owner

pure val eval_witness_sometimesOwnSpace = ("makeSpace", Own, "", Outsider)
```

### Each role may do what its row of the permission table says, and nothing else

Access is three words: owner, can edit, can view. The owner of a project may
do everything. Someone who can edit may do everything in the project except
delete it, change who can edit it, or connect or buy its domain: they
build, open the preview and comment. Someone who can view opens what is
shared with them and comments. Being a member of a team gives no power of
its own: what a team member may do in a project is what the project was
shared with the team as. An invited person who has not accepted, a removed
member, an outsider and staff hold none of these permissions; staff act
only as "Suspend an account" and "Answer a support question" say. The plan,
not the role, decides whether a person can send.

```quint
pure def may(role: Role, permission: Permission): bool =
  if (role == Owner) true
  else if (role == Editor) permission == Build or permission == Preview or permission == Comment
  else if (role == Viewer) permission == Preview or permission == Comment
  else false

pure def ownersOnly(permission: Permission): bool =
  permission == DeleteOrganization or permission == RenameOrganization or permission == ManageMembers or
  permission == ManageDomains or permission == DeleteProject or permission == ReadRecord

pure def lawOwnerMayDoEverything(permission: Permission): bool = may(Owner, permission)

pure def lawAnEditorMayDoAllButTheOwnersPowers(permission: Permission): bool =
  may(Editor, permission) iff not(ownersOnly(permission))

pure def lawAViewerOpensAndComments(permission: Permission): bool =
  (may(Viewer, permission) iff (permission == Preview or permission == Comment)) and
  (may(Viewer, permission) implies may(Editor, permission))

pure def lawOnlyAnOwnerDeletesTheOrganization(role: Role): bool =
  may(role, DeleteOrganization) iff (role == Owner)

pure def lawNobodyElseMayAnything(permission: Permission): bool =
  not(may(Member, permission)) and not(may(Outsider, permission)) and not(may(Invited, permission)) and
  not(may(Removed, permission)) and not(may(Staff, permission))
```

### Only an owner of a team changes who is in it

Not in a person's own space or a deleted team, and never by a suspended
account (While suspended); the owner must hold their own place in the team.

```quint
pure def runsTheTeam(o: Org): bool =
  o.owners > 0 and o.space == Team and o.phase == Active

pure def lawOnlyOwnersManageMembers(role: Role): bool = may(role, ManageMembers) iff (role == Owner)
```

### An owner adds a person to a team by email, and they join when they accept

The owner types the address, and the invite is mailed to it. It is for the
account whose verified email that address is; when no account has it yet,
it is for the account the first sign-in with that address makes. The
watched person is invited, also back after removal, and joins as a member
when they accept, which they do signed in: an invitee without an account
makes it by signing in first. Only an account whose verified email is
the invited address may Join: signed in as another address, the invite page
reads "This invite is for <email>. You are signed in as <other>." with Sign
out and no Join. Any other person joins the same way, as a member or an
owner, and the model counts their accepted invite as admit, recorded as that
acceptance. Nobody is invited, joins or accepts in a team that is deleted,
a suspended account does none of these, and a deleted account is never
invited.

```quint
pure val forMeValues = Set(true, false)

pure def adjust(role: Role, change: int, o: Org): Org =
  if (role == Owner) { ...o, owners: o.owners + change }
  else if (role == Member) { ...o, members: o.members + change }
  else o

pure def canAdmit(o: Org, role: Role, by: Role): bool = by == Owner and runsTheTeam(o) and belongs(role)
pure def admit(o: Org, role: Role, by: Role): Org =
  val joined = adjust(role, 1, o)
  { ...joined, recorded: o.recorded + 1 }

pure def canInvite(o: Org, forMe: bool, by: Role): bool =
  by == Owner and runsTheTeam(o) and not(o.accountDeleted) and (o.watched == Outsider or o.watched == Removed)
pure def invite(o: Org, forMe: bool, by: Role): Org =
  { ...o, watched: Invited, inviteDays: 0, inviteForMe: forMe, recorded: o.recorded + 1 }

pure def canAcceptInvite(o: Org, by: Role): bool =
  by == Invited and o.watched == Invited and o.inviteForMe and o.space == Team and o.owners > 0 and
  o.phase == Active and o.inviteDays < inviteLifeDays and not(o.accountDeleted)
pure def acceptInvite(o: Org, by: Role): Org =
  { ...o, watched: Member, members: o.members + 1, inviteDays: 0, inviteForMe: false, recorded: o.recorded + 1, hasAccount: true }

pure def stepOnlyTheInvitedAddressJoins(before: Org, via: str, after: Org): bool =
  via == "acceptInvite" implies before.inviteForMe

pure def sometimesInviteForAnotherAddress(o: Org): bool = o.watched == Invited and not(o.inviteForMe)

pure val eval_witness_sometimesInviteForAnotherAddress = ("invite", false, Owner)

pure val eval_witness_canAcceptInvite =
  (("invite", true, Owner), ("signIn", Google, Owner), ("acceptInvite", Invited))
```

### An invited person is not in the team until they accept

An invite is pending: it counts as no owner or member, and the invited
person is nobody's last owner. Accepting makes them a member.

```quint
pure def sameCounts(a: Org, b: Org): bool = a.owners == b.owners and a.members == b.members

pure def alwaysAnInviteIsPendingOnlyWhileInvited(o: Org): bool =
  o.inviteDays >= 0 and (o.watched != Invited implies (o.inviteDays == 0 and not(o.inviteForMe)))

pure def stepAnInviteCountsNobodyUntilAccepted(before: Org, via: str, after: Org): bool =
  (via == "invite" or via == "cancelInvite" or via == "ageInvite" or via == "expireInvite") implies
    sameCounts(before, after)

pure def sometimesInvitePending(o: Org): bool = o.watched == Invited

pure val eval_witness_sometimesInvitePending = ("invite", true, Owner)
```

### An owner cancels an invite that has not been accepted

Not by a suspended account. The invited person is an outsider again.

```quint
pure def canCancelInvite(o: Org, by: Role): bool =
  by == Owner and o.owners > 0 and o.watched == Invited
pure def cancelInvite(o: Org, by: Role): Org =
  { ...o, watched: Outsider, inviteDays: 0, inviteForMe: false, recorded: o.recorded + 1 }

pure val eval_witness_canCancelInvite = (("invite", true, Owner), ("cancelInvite", Owner))
```

### An invite not accepted within 7 days expires

It can no longer be accepted, and the invited person is an outsider again.

```quint
pure val inviteLifeDays = 7

pure def canAgeInvite(o: Org, days: int): bool = o.watched == Invited and days > 0
pure def ageInvite(o: Org, days: int): Org = { ...o, inviteDays: o.inviteDays + days }

pure def canExpireInvite(o: Org): bool = o.watched == Invited and o.inviteDays >= inviteLifeDays
pure def expireInvite(o: Org): Org = { ...o, watched: Outsider, inviteDays: 0, inviteForMe: false }

pure def stepAnExpiredInviteCannotBeAccepted(before: Org, via: str, after: Org): bool =
  (via == "acceptInvite" implies before.inviteDays < inviteLifeDays) and
  (via == "expireInvite" implies before.inviteDays >= inviteLifeDays)

pure val eval_witness_canExpireInvite =
  (("invite", true, Owner), ("ageInvite", 10, Owner), ("expireInvite", Owner))
```

### An owner names another owner, or makes an owner a member

Only between owner and member, and never the team's last owner, who would
leave it with a member and no owner.

```quint
pure def lastOwnerOfOthers(o: Org): bool =
  o.space == Team and o.phase == Active and o.watched == Owner and o.owners == 1 and o.members > 0

pure def canChangeRole(o: Org, role: Role, by: Role): bool =
  by == Owner and runsTheTeam(o) and belongs(o.watched) and belongs(role) and role != o.watched and
  not(o.watched == Owner and o.owners == 1)
pure def changeRole(o: Org, role: Role, by: Role): Org =
  val vacated = adjust(o.watched, -1, o)
  val filled = adjust(role, 1, vacated)
  { ...filled, watched: role, recorded: o.recorded + 1 }

pure val eval_witness_canChangeRole =
  (("invite", true, Owner), ("signIn", Google, Owner), ("acceptInvite", Invited), ("changeRole", Owner, Owner))
```

### A team that still has other members always has an owner: its last owner cannot leave, step down or delete their account

They name another owner first. A team its last owner left alone is empty
and holds nobody.

```quint
pure def alwaysAnOpenTeamWithMembersHasAnOwner(o: Org): bool =
  (o.phase == Active and o.members > 0) implies o.owners >= 1

pure def stepTheLastOwnerStays(before: Org, after: Org): bool =
  lastOwnerOfOthers(before) implies after.watched == Owner
```

### A team is named by its maker, and only an owner renames it

An owner renames it from People, beside its name, and everyone in it sees
the new name. Renaming changes nothing but the name and adding one entry to
the record, and nothing else changes the name once the space is made. Not
to an empty name, not in a deleted team, never by a suspended account, and
a person's own space is shown under their name and is not renamed.

```quint
pure def canRenameOrganization(o: Org, name: str, by: Role): bool = by == Owner and runsTheTeam(o) and name != ""
pure def renameOrganization(o: Org, name: str, by: Role): Org = { ...o, name: name, recorded: o.recorded + 1 }

pure def lawOnlyAnOwnerRenamesTheOrganization(role: Role): bool =
  may(role, RenameOrganization) iff (role == Owner)

pure def stepRenamingChangesOnlyTheName(before: Org, via: str, after: Org): bool =
  (via == "renameOrganization" implies after == { ...before, name: after.name, recorded: before.recorded + 1 }) and
  (after.name != before.name implies (via == "renameOrganization" or via == "makeSpace"))

pure def sometimesRenamed(o: Org): bool = o.space == Team and o.name == "Lab" and o.recorded == 1

pure val eval_witness_sometimesRenamed =
  (("makeSpace", Team, "Studio", Outsider), ("renameOrganization", "Lab", Owner))
```

### Every change to who is in a team, and every staff action, is recorded once, and only an owner reads the record

Each entry says who acted, about whom or what, and when. Its kinds, each
written by the area that does it:

- People: an invite, its acceptance or cancellation, a change between owner
  and member, a removal, a leaving and the account deletion of someone in
  the team, written here. An invite that expires adds no entry.
- Team: a rename, and the notice that a team nobody uses will be deleted,
  written here.
- Staff: suspending, reinstating and opening the support view, written here.
- Sharing: who may see or edit a project, written by
  [Review](../review/).
- Publishing: a publish, a go back, stopping and publishing again, an app
  name and a domain, written by [Hosting](../hosting/).
- Plan: a plan started, changed or ended, written by
  [Billing](../billing/).

Here, each of those changes and staff actions adds one entry, and nothing
else adds one. An entry is kept 12 months, and goes sooner only with its
space, when the space is purged; nothing else takes one away.

```quint
pure def recordedEvent(via: str): bool =
  via == "admit" or via == "invite" or via == "acceptInvite" or via == "cancelInvite" or via == "changeRole" or
  via == "remove" or via == "leave" or via == "dismiss" or
  via == "suspend" or via == "reinstate" or via == "openSupportView" or via == "renameOrganization" or
  via == "sendDormancyNotice"

pure def addsToTheRecord(before: Org, via: str): bool =
  recordedEvent(via) or (via == "deleteAccount" and belongs(before.watched))

pure def stepEveryMembershipChangeIsRecorded(before: Org, via: str, after: Org): bool =
  if (addsToTheRecord(before, via)) after.recorded == before.recorded + 1 else after.recorded == before.recorded

pure def lawOnlyOwnersReadTheRecord(role: Role): bool = may(role, ReadRecord) iff (role == Owner)
```

### Only an owner exports the record, and exporting changes nothing else

An owner exports the record of their own space or of a team, also while
their account is suspended, since reading the record stays open, and until
the space is purged. Exporting adds no entry to the record and changes
nothing else.

```quint
pure def canExportRecord(o: Org, by: Role): bool = by == Owner and o.owners > 0 and o.phase != Purged
pure def exportRecord(o: Org, by: Role): Org = { ...o, recordExports: o.recordExports + 1 }

pure def alwaysRecordExportsNotNegative(o: Org): bool = o.recordExports >= 0

pure def stepExportingTheRecordChangesNothingElse(before: Org, via: str, after: Org): bool =
  via == "exportRecord" implies after == { ...before, recordExports: before.recordExports + 1 }

pure def lawOnlyOwnersExportTheRecord(o: Org, by: Role): bool =
  canExportRecord(o, by) implies (may(by, ReadRecord) and o.phase != Purged)

pure def sometimesRecordExported(o: Org): bool = o.recordExports > 0 and o.recorded > 0

pure val eval_witness_sometimesRecordExported = (("openSupportView", Staff), ("exportRecord", Owner))
```

### A team can have several owners and members

```quint
pure def sometimesOwnersAndMembers(o: Org): bool = o.owners > 1 and o.members > 0

pure val eval_witness_sometimesOwnersAndMembers = (("admit", Owner, Owner), ("admit", Member, Owner))
```

## Story: Leave or remove someone from a team

> As a team's owner, I want removing someone to end the access that came
> through the team and nothing else, so that a team stays a plain list of
> people.

### An owner removes someone from a team, and anyone but its last owner may leave

Another person is dismissed, or the watched one is removed or leaves. Not
in a deleted team, and a suspended account removes nobody, but may still
leave. A person's own space is never left. On screen,
leaving takes them back to Projects.

```quint
pure def cleared(role: Role, o: Org): Org =
  val vacated = adjust(role, -1, o)
  { ...vacated, watched: Removed, recorded: o.recorded + 1 }

pure def canRemove(o: Org, by: Role): bool =
  by == Owner and runsTheTeam(o) and belongs(o.watched) and not(lastOwnerOfOthers(o)) and
  not(o.watched == Owner and o.owners == 1)
pure def remove(o: Org, by: Role): Org = cleared(o.watched, o)

pure def canLeave(o: Org): bool =
  o.space == Team and o.phase == Active and belongs(o.watched) and not(lastOwnerOfOthers(o))
pure def leave(o: Org): Org = cleared(o.watched, o)

pure def others(role: Role, o: Org): int = headcount(role, o) - (if (o.watched == role) 1 else 0)

pure def canDismiss(o: Org, role: Role, by: Role): bool =
  by == Owner and runsTheTeam(o) and belongs(role) and others(role, o) > 0 and (role != Owner or o.owners > 1)
pure def dismiss(o: Org, role: Role, by: Role): Org =
  val vacated = adjust(role, -1, o)
  { ...vacated, recorded: o.recorded + 1 }

pure val eval_witness_canLeave = (("makeSpace", Team, "Studio", Outsider), ("leave", Owner))
```

### Removing someone from a team, or deleting the team, ends the access that came through it and nothing else

What a project was shared with the team as is no longer theirs; their own
space, their account and their other teams stay as they were.

```quint
pure def stepRemovalEndsOnlyTheTeam(before: Org, via: str, after: Org): bool =
  (via == "remove" or via == "leave" or via == "closeOrganization") implies
    (after.devices == before.devices and after.passkeys == before.passkeys and after.advanced == before.advanced and
     after.hasAccount == before.hasAccount and after.space == before.space)
```

### Someone can be removed from a team

```quint
pure def sometimesRemoved(o: Org): bool = o.watched == Removed and not(o.accountDeleted)

pure val eval_witness_sometimesRemoved =
  (("invite", true, Owner), ("signIn", Google, Owner), ("acceptInvite", Invited), ("remove", Owner))
```

## Story: Delete a team

> As a team's owner, I want to delete a team we no longer need, and keep it
> 30 days, so that I can change my mind.

On screen this is People › the team › Delete team, confirmed by typing its
name. A deleted team is listed in People as "Deleted · N days left", with
Restore for an owner while it is kept. The model calls a deleted team
Deleted, and one past its 30 days Purged.

### Only an owner deletes or restores a team

A suspended account does neither, and a person's own space is neither: it
closes only with the account. An owner restores a team only
while it is kept. Deleting ends a pending invite, as expiry does and with no
entry in the record, and restoring brings none back.

```quint
pure def canCloseOrganization(o: Org, by: Role): bool = by == Owner and runsTheTeam(o)
pure def closeOrganization(o: Org, by: Role): Org =
  val closed = { ...o, phase: Deleted, daysDeleted: 0 }
  if (o.watched == Invited) { ...closed, watched: Outsider, inviteDays: 0, inviteForMe: false }
  else closed

pure def stepDeletingATeamEndsAPendingInvite(before: Org, via: str, after: Org): bool =
  via == "closeOrganization" implies after.watched != Invited

pure def canRestore(o: Org, by: Role): bool =
  by == Owner and o.owners > 0 and o.space == Team and o.phase == Deleted and o.daysDeleted < retentionDays
pure def restore(o: Org, by: Role): Org = { ...o, phase: Active }
```

### Deleting or restoring a team does so for everyone in it at once

Whether a team is open is one for everyone in it, so when an owner deletes
the team it is deleted for every person in it at once, those who were never
in it included: nobody invites, renames, is invited or accepts in it, every
pending invite ends as above, and the 30 days it is kept start for
everyone. Any owner may restore it while it is kept and still has an owner;
restoring brings it back for everyone, and no ended invite comes back.

```quint
pure def canCloseWithTeam(o: Org, by: Role): bool = by == Owner and o.space == Team and o.phase != Purged
pure def closeWithTeam(o: Org, by: Role): Org = closeOrganization(o, by)

pure def stepATeamIsDeletedForEveryoneWithoutAnInvite(before: Org, via: str, after: Org): bool =
  (via == "closeWithTeam" implies (after.phase == Deleted and after.daysDeleted == 0 and after.watched != Invited)) and
  (via == "restore" implies after.phase == Active)

pure val eval_witness_canCloseWithTeam =
  (("invite", true, Owner), ("closeOrganization", Owner), ("closeWithTeam", Owner))
```

### A deleted space is kept 30 days, then purged for good

Its data is kept for 30 full days from the deletion that closed it. Any owner
can restore the team before that deadline. Alarms and daily sweeps observe
the same elapsed days, even across a restart. A member's earlier inactivity
does not shorten the window. Restoring and deleting again starts a new
window. A purged space stays purged.

```quint
pure val retentionDays = 30
pure val daysValues = Set(1, 10, 30)

pure def canElapse(o: Org, days: int): bool = o.phase == Deleted and days > 0
pure def elapse(o: Org, days: int): Org = { ...o, daysDeleted: o.daysDeleted + days }

pure def canPurge(o: Org): bool = o.phase == Deleted and o.daysDeleted >= retentionDays
pure def purge(o: Org): Org = { ...o, phase: Purged }

pure def alwaysDaysDeletedNotNegative(o: Org): bool = o.daysDeleted >= 0

pure def stepDataIsKeptThirtyDays(before: Org, after: Org): bool =
  (before.phase == Purged implies after.phase == Purged) and
  ((before.phase == Deleted and after.phase == Active) implies before.daysDeleted < retentionDays) and
  ((before.phase != Purged and after.phase == Purged) implies
    (before.phase == Deleted and before.daysDeleted >= retentionDays))
```

### A team can be purged after 30 days

```quint
pure def sometimesPurged(o: Org): bool = o.phase == Purged

pure val eval_witness_sometimesPurged =
  (("closeOrganization", Owner), ("elapse", 30, Owner), ("purge", Owner))
```

### A team nobody uses is deleted only after 365 days and 30 days of notice, then purged

A team in which nobody is invited, joins, changes place, is removed or
leaves, and which nobody renames or exports the record of, counts each day
as unused, up to 365 (`dormancyLimit`). At 365 its record says it will be
deleted in 30 days (`dormancyNoticeDays`); any of those changes before then
keeps it and starts the count again. Once the 30 days pass unused, it is
deleted as when an owner deletes it: for everyone in it, pending invites
end, it is kept 30 days and an owner may restore it, then it is purged. A
person's own space is never deleted for disuse: it closes only with the
account.

```quint
pure val dormancyLimit = 365
pure val dormancyNoticeDays = 30

pure def atMost(a: int, b: int): int = if (a < b) a else b

pure def canAgeDormant(o: Org, days: int): bool = o.space == Team and o.maker and o.phase == Active and days > 0
pure def ageDormant(o: Org, days: int): Org = {
  ...o,
  dormantDays: atMost(o.dormantDays + days, dormancyLimit),
  noticeDays: if (o.dormancyNoticed) atMost(o.noticeDays + days, dormancyNoticeDays) else 0
}

pure def canSendDormancyNotice(o: Org): bool =
  o.space == Team and o.phase == Active and not(o.dormancyNoticed) and o.dormantDays >= dormancyLimit
pure def sendDormancyNotice(o: Org): Org = { ...o, dormancyNoticed: true, noticeDays: 0, recorded: o.recorded + 1 }

pure def canClearDormancy(o: Org): bool = o.space == Team and o.phase == Active and (o.dormantDays > 0 or o.dormancyNoticed)
pure def clearDormancy(o: Org): Org = { ...o, dormantDays: 0, dormancyNoticed: false, noticeDays: 0 }

pure def canCloseDormant(o: Org): bool =
  o.space == Team and o.phase == Active and o.dormancyNoticed and o.noticeDays >= dormancyNoticeDays
pure def closeDormant(o: Org): Org =
  { ...closeOrganization(o, Owner), closedDormant: true, dormantDays: 0, dormancyNoticed: false, noticeDays: 0 }

pure def alwaysDormancyWithinBounds(o: Org): bool =
  0 <= o.dormantDays and o.dormantDays <= dormancyLimit and
  0 <= o.noticeDays and o.noticeDays <= dormancyNoticeDays and
  (not(o.dormancyNoticed) implies o.noticeDays == 0) and
  (o.dormancyNoticed implies o.dormantDays >= dormancyLimit) and
  ((o.dormantDays > 0 or o.dormancyNoticed or o.closedDormant) implies (o.space == Team and o.maker))

pure def stepADormantTeamIsDeletedOnlyAfterNotice(before: Org, via: str, after: Org): bool =
  via == "closeDormant" implies
    (before.space == Team and before.dormancyNoticed and before.noticeDays >= dormancyNoticeDays and
     after.phase == Deleted and after.watched != Invited)

pure def sometimesClosedAfterDormancyNotice(o: Org): bool = o.closedDormant and o.phase == Purged

pure val eval_witness_sometimesClosedAfterDormancyNotice = (
  ("makeSpace", Team, "Studio", Outsider), ("ageDormant", 365, Owner), ("sendDormancyNotice", Owner), ("ageDormant", 30, Owner),
  ("closeDormant", Owner), ("elapse", 30, Owner), ("purge", Owner)
)
```

## Story: Delete my account

> As a person, I want to delete my account, so that nothing of mine stays.

### Deleting my account leaves every team, closes my own space with its projects, cancels my plan and signs me out everywhere

In a team I leave it, as if I had left, and a pending invite of mine lapses;
where I am neither there is nothing to leave. My own space closes, so its
projects are deleted with their versions, conversations and records
([Projects](../projects/)) and their published apps stop; my plan is
cancelled ([Billing](../billing/)); a domain I bought stays mine to
transfer: it stops renewing and its transfer code is emailed to me
([Domains](../hosting/domains.md#when-its-buyer-deletes-their-account-a-bought-domain-stops-renewing-and-its-transfer-code-is-emailed-to-them)). Every device I am signed in on is signed out, my passkeys and my
Advanced switch go, and an emailed link I asked for stops working. A deleted
account stays deleted: it is in no space and holds no invite, passkey or
signed-in device again, and a later sign-in by the same Google, GitHub or
email makes a new, empty account. I delete it while signed in. On screen this is
Settings › Delete my account, confirmed by typing my email.

```quint
pure def deleteAccount(o: Org): Org =
  val left = if (belongs(o.watched)) cleared(o.watched, o)
    else if (o.watched == Invited) { ...o, watched: Outsider, inviteDays: 0, inviteForMe: false }
    else o
  val closed = if (o.space == Own and o.phase == Active) { ...left, phase: Deleted, daysDeleted: 0 } else left
  { ...closed, accountDeleted: true, passkeys: 0, advanced: false, devices: 0, linkSent: false, linkMinutes: 0 }

pure def alwaysADeletedAccountHoldsNothing(o: Org): bool =
  o.passkeys >= 0 and
  (o.accountDeleted implies
    (not(belongs(o.watched)) and o.watched != Invited and o.passkeys == 0 and not(o.advanced) and
     o.devices == 0 and not(o.linkSent)))

pure def alwaysADeletedAccountsOwnSpaceIsClosed(o: Org): bool =
  (o.accountDeleted and o.space == Own) implies o.phase != Active

pure def stepDeletingMyAccountEndsEverything(before: Org, via: str, after: Org): bool =
  (before.accountDeleted implies after.accountDeleted) and
  (via == "deleteAccount" implies
    (after.accountDeleted and not(belongs(after.watched)) and after.watched != Invited and after.passkeys == 0 and
     after.devices == 0 and not(after.linkSent) and not(after.advanced)))
```

### Deleting my account is refused while I am the last owner of a team that has other members

Name another owner first. An account already deleted cannot be deleted
again. I delete it signed in, from my own space; each team I am in then
deletes it there too, whether or not I signed in to that team. For accounts
previously linked to Apple, a signed notice of deletion from Apple follows
the same rule. My account stays while I am such an owner, and is deleted once another
owner is named or nobody else is left in the team.

```quint
pure def canDeleteAccount(o: Org): bool =
  not(o.accountDeleted) and (holdsAccount(o) or o.space == Team) and not(lastOwnerOfOthers(o))

pure def stepTheLastOwnerKeepsTheirAccount(before: Org, via: str, after: Org): bool =
  via == "deleteAccount" implies not(lastOwnerOfOthers(before))
```

### Deleting an account is recorded in each team it left

```quint
pure def stepAccountDeletionIsRecorded(before: Org, via: str, after: Org): bool =
  (via == "deleteAccount" and belongs(before.watched)) implies after.recorded == before.recorded + 1
```

### A member can delete their account

```quint
pure def sometimesMemberDeletedTheirAccount(o: Org): bool = o.accountDeleted and o.watched == Removed and o.space == Team

pure val eval_witness_sometimesMemberDeletedTheirAccount =
  (("invite", true, Owner), ("signIn", Google, Owner), ("acceptInvite", Invited), ("deleteAccount", Owner))
```

### A person alone in their team, and every person in their own space, can delete their account

```quint
pure def sometimesLastOwnerDeletedTheirAccount(o: Org): bool =
  o.accountDeleted and o.watched == Removed and o.space == Team and o.owners == 0

pure def sometimesOwnSpaceClosedWithTheAccount(o: Org): bool =
  o.accountDeleted and o.space == Own and o.phase == Deleted

pure val eval_witness_sometimesLastOwnerDeletedTheirAccount =
  (("makeSpace", Team, "Studio", Outsider), ("signIn", Google, Owner), ("deleteAccount", Owner))

pure val eval_witness_sometimesOwnSpaceClosedWithTheAccount =
  (("makeSpace", Own, "", Outsider), ("signIn", Google, Owner), ("deleteAccount", Owner))
```

## Story: Suspend an account

> As staff, I want to suspend an account that abuses the service, so that
> it stops spending and nothing new starts for it until I reinstate it.

### Only staff suspend or reinstate an account, and a suspension always says why

Staff suspend the person's own space, never a team, and only with the reason
the person is told, without its leading and trailing spaces and in at most
500 characters; a reason of only spaces is no reason. What it runs stops: each
project in that space, live or still being set up, is told to stop its
container, its pool, its build, its goals and its checks. Reinstating the
account forgets the reason and tells each project's container, pool and
goals that they may go on; a build, goal or check that was stopped stays
stopped and nothing restarts it. A deleted project is left stopped.

```quint
pure val pausedForValues = Set("", "it sends spam")

pure def maySuspend(o: Org, by: Role): bool = by == Staff and o.space == Own and not(o.suspended)
pure def canSuspend(o: Org, pausedFor: str, by: Role): bool = by == Staff and o.space == Own and not(o.suspended) and pausedFor != ""
pure def suspend(o: Org, pausedFor: str, by: Role): Org = { ...o, suspended: true, pausedFor: pausedFor, recorded: o.recorded + 1 }

pure def canReinstate(o: Org, by: Role): bool = by == Staff and o.space == Own and o.suspended
pure def reinstate(o: Org, by: Role): Org = { ...o, suspended: false, pausedFor: "", recorded: o.recorded + 1 }

pure def alwaysOnlyAnOwnSpaceIsSuspended(o: Org): bool = o.suspended implies o.space == Own

pure def alwaysASuspensionSaysWhy(o: Org): bool = o.suspended iff o.pausedFor != ""
```

### Suspending an account stops its work, and nothing new starts until it is reinstated

Its builds and their machines stop ([Builds](../builds/), [Containers](../containers/),
[Swarm](../swarm/), [Checks](../checks/)); its published apps keep serving
their users and its data is kept. Every signed-in page says the account is
paused and why, with Contact support. Reinstating it restarts nothing; the
person starts what they need again.

```quint
pure def works(o: Org): bool = o.phase == Active and not(o.suspended)

pure def stepSuspendingStopsWork(before: Org, via: str, after: Org): bool =
  (via == "suspend" implies not(works(after))) and (before.suspended implies (via == "reinstate" or not(works(after))))
```

### While suspended, a person only signs in, reads, downloads and pays

Every other change is refused until staff reinstate the account: making a
space or a team, invites and every other change to who is in a team,
renaming, deleting and restoring a team, and every change to a project. The
suspension is kept with the account in the person's own space and holds in
every team they are in. Nothing a person who can edit may
do stays open. A person may still leave a team and delete their account:
both concern only them.

```quint
pure def openWhileSuspended(permission: Permission): bool = permission == ReadRecord

pure def changesTheSpace(via: str): bool =
  via == "makeSpace" or via == "admit" or via == "invite" or via == "acceptInvite" or via == "cancelInvite" or
  via == "changeRole" or via == "remove" or via == "dismiss" or
  via == "renameOrganization" or via == "closeOrganization" or via == "restore"

pure def stepASuspendedAccountOnlyReadsAndPays(before: Org, via: str, after: Org): bool =
  before.suspended implies not(changesTheSpace(via))

pure def lawNothingAnEditorDoesStaysOpenWhileSuspended(permission: Permission): bool =
  openWhileSuspended(permission) implies not(may(Editor, permission))
```

### An account can be suspended

```quint
pure def sometimesSuspended(o: Org): bool = o.suspended

pure val eval_witness_sometimesSuspended = (("makeSpace", Own, "", Outsider), ("suspend", "it sends spam", Staff))
```

## Story: Answer a support question

> As staff, I want to open a read-only summary of an account to answer its
> question, so that I can help without changing anything, and the person
> sees that I looked.

Why: [PRD, Staff](../product/prd.md#staff).

### Staff open a space only in a read-only support view, and every opening is recorded

The view is a person, with their plan, calls used, projects, builds and
their outcome; one of their projects; or the records of one send or build.
Staff name why before it opens. Opening it changes nothing in the space but
adding one entry to the record, which the person reads in Settings, with
who, when and why: "slop.tech support looked at your account", "looked at
one of your projects" or "opened a record of yours", and the reason. What
staff read while it is open adds no more entries, and they read only the
space they opened, for 12 hours; to read another, or later, they open it
again. Only staff open it, and not once the space is purged.

```quint
pure def canOpenSupportView(o: Org, by: Role): bool = by == Staff and o.phase != Purged
pure def openSupportView(o: Org, by: Role): Org = { ...o, recorded: o.recorded + 1 }

pure def stepTheSupportViewOnlyAddsItsEntry(before: Org, via: str, after: Org): bool =
  via == "openSupportView" implies after == { ...before, recorded: before.recorded + 1 }
```

### Staff can open the support view

```quint
pure def sometimesStaffLooked(o: Org): bool =
  o.recorded == 1 and not(o.suspended) and o.watched == Outsider and o.owners == 1 and o.members == 0

pure val eval_witness_sometimesStaffLooked = ("openSupportView", Staff)
```

## Story: Wire and tool bindings for identity

> As the control plane, I want identity's cross-area wires and external tools
> declared beside its machine, so that teams, suspension and account
> deletion propagate reliably across every area.

### Identity declares its cross-area wires and external tools

```quint
import wire as W from "../kinds/wire"
import tool as T from "../kinds/tool"

pure val emitIdentityTeamClosed: W::Wire = {
  name: "identityTeamClosed", side: W::Emit, from: "identity",
  after: Set("closeOrganization", "closeDormant"), to: "identity",
  does: "closeWithTeam", as: "Owner", onRefused: W::Drop, machine: reflected
}
pure val acceptIdentityTeamClosed: W::Wire = {
  name: "identityTeamClosed", side: W::Accept, from: "identity",
  after: Set("closeOrganization", "closeDormant"), to: "identity",
  does: "closeWithTeam", as: "Owner", onRefused: W::Drop, machine: reflected
}
pure val emitIdentityStopContainers: W::Wire = {
  name: "identityStopContainers", side: W::Emit, from: "identity",
  after: Set("suspend", "reinstate"),
  to: "containers", does: "setStopped", as: "", onRefused: W::Drop, machine: reflected
}
pure val emitIdentityStopPool: W::Wire = {
  name: "identityStopPool", side: W::Emit, from: "identity",
  after: Set("suspend", "reinstate"),
  to: "containers__pool", does: "setStopped", as: "", onRefused: W::Drop, machine: reflected
}
pure val emitIdentitySuspendSwarm: W::Wire = {
  name: "identitySuspendSwarm", side: W::Emit, from: "identity",
  after: Set("suspend", "reinstate"), to: "swarm",
  does: "setSuspended", as: "Platform", onRefused: W::Drop, machine: reflected
}
pure val emitIdentityStopBuilds: W::Wire = {
  name: "identityStopBuilds", side: W::Emit, from: "identity",
  after: Set("suspend"), to: "builds",
  does: "withdraw", as: "Identity", onRefused: W::Drop, machine: reflected
}
pure val emitIdentityStopChecks: W::Wire = {
  name: "identityStopChecks", side: W::Emit, from: "identity",
  after: Set("suspend"), to: "checks",
  does: "stopWithItsWork", as: "", onRefused: W::Drop, machine: reflected
}
pure val emitIdentityClosedBilling: W::Wire = {
  name: "identityClosedBilling", side: W::Emit, from: "identity",
  after: Set("deleteAccount"), to: "billing",
  does: "closeAccount", as: "Platform", onRefused: W::Drop, machine: reflected
}
pure val emitIdentityLeftDomains: W::Wire = {
  name: "identityLeftDomains", side: W::Emit, from: "identity",
  after: Set("deleteAccount"), to: "hosting__domains",
  does: "buyerLeave", as: "Platform", onRefused: W::Drop, machine: reflected
}

pure val toolReadOrg: T::Tool = {
  name: "readOrg", fullName: "identity_readOrg", does: T::Reads, as: Set(),
  needs: "Nothing", surfaces: Set(T::Web, T::Run), machine: reflected
}
pure val toolSignIn: T::Tool = {
  name: "signIn", fullName: "identity_signIn", does: T::Sends("signIn"),
  as: Set("Owner", "Member", "Invited"),
  needs: "Nothing", surfaces: Set(T::Web, T::Run), machine: reflected
}
pure val toolSendLink: T::Tool = {
  name: "sendLink", fullName: "identity_sendLink", does: T::Sends("sendLink"),
  as: Set("Owner", "Member", "Invited"),
  needs: "Nothing", surfaces: Set(T::Web), machine: reflected
}
pure val toolSignInByLink: T::Tool = {
  name: "signInByLink", fullName: "identity_signInByLink", does: T::Sends("signInByLink"),
  as: Set("Owner", "Member", "Invited"),
  needs: "Nothing", surfaces: Set(T::Web), machine: reflected
}
pure val toolSignOut: T::Tool = {
  name: "signOut", fullName: "identity_signOut", does: T::Sends("signOut"),
  as: Set("Owner", "Member", "Invited"),
  needs: "Nothing", surfaces: Set(T::Web, T::Run), machine: reflected
}
pure val toolSignOutOthers: T::Tool = {
  name: "signOutOthers", fullName: "identity_signOutOthers", does: T::Sends("signOutOthers"),
  as: Set("Owner", "Member", "Invited"),
  needs: "Nothing", surfaces: Set(T::Web), machine: reflected
}
pure val toolAddPasskey: T::Tool = {
  name: "addPasskey", fullName: "identity_addPasskey", does: T::Sends("addPasskey"),
  as: Set("Owner", "Member"),
  needs: "Nothing", surfaces: Set(T::Web), machine: reflected
}
pure val toolRemovePasskey: T::Tool = {
  name: "removePasskey", fullName: "identity_removePasskey", does: T::Sends("removePasskey"),
  as: Set("Owner", "Member"),
  needs: "Nothing", surfaces: Set(T::Web), machine: reflected
}
pure val toolSetAdvanced: T::Tool = {
  name: "setAdvanced", fullName: "identity_setAdvanced", does: T::Sends("setAdvanced"),
  as: Set("Owner", "Member"),
  needs: "Nothing", surfaces: Set(T::Web), machine: reflected
}
pure val toolMakeSpace: T::Tool = {
  name: "makeSpace", fullName: "identity_makeSpace", does: T::Sends("makeSpace"),
  as: Set("Outsider"), needs: "Nothing", surfaces: Set(T::Web), machine: reflected
}
pure val toolInvite: T::Tool = {
  name: "invite", fullName: "identity_invite", does: T::Sends("invite"),
  as: Set("Owner"), needs: "ManageMembers", surfaces: Set(T::Web), machine: reflected
}
pure val toolAcceptInvite: T::Tool = {
  name: "acceptInvite", fullName: "identity_acceptInvite", does: T::Sends("acceptInvite"),
  as: Set("Invited"), needs: "Nothing", surfaces: Set(T::Web), machine: reflected
}
pure val toolCancelInvite: T::Tool = {
  name: "cancelInvite", fullName: "identity_cancelInvite", does: T::Sends("cancelInvite"),
  as: Set("Owner"), needs: "ManageMembers", surfaces: Set(T::Web), machine: reflected
}
pure val toolChangeRole: T::Tool = {
  name: "changeRole", fullName: "identity_changeRole", does: T::Sends("changeRole"),
  as: Set("Owner"), needs: "ManageMembers", surfaces: Set(T::Web), machine: reflected
}
pure val toolRemoveMember: T::Tool = {
  name: "remove", fullName: "identity_remove", does: T::Sends("remove"),
  as: Set("Owner"), needs: "ManageMembers", surfaces: Set(T::Web), machine: reflected
}
pure val toolLeave: T::Tool = {
  name: "leave", fullName: "identity_leave", does: T::Sends("leave"),
  as: Set("Owner", "Member"),
  needs: "Nothing", surfaces: Set(T::Web), machine: reflected
}
pure val toolRenameOrganization: T::Tool = {
  name: "renameOrganization", fullName: "identity_renameOrganization", does: T::Sends("renameOrganization"),
  as: Set("Owner"), needs: "RenameOrganization", surfaces: Set(T::Web), machine: reflected
}
pure val toolCloseOrganization: T::Tool = {
  name: "closeOrganization", fullName: "identity_closeOrganization", does: T::Sends("closeOrganization"),
  as: Set("Owner"), needs: "DeleteOrganization", surfaces: Set(T::Web), machine: reflected
}
pure val toolRestoreOrganization: T::Tool = {
  name: "restore", fullName: "identity_restore", does: T::Sends("restore"),
  as: Set("Owner"), needs: "DeleteOrganization", surfaces: Set(T::Web), machine: reflected
}
pure val toolDeleteAccount: T::Tool = {
  name: "deleteAccount", fullName: "identity_deleteAccount", does: T::Sends("deleteAccount"),
  as: Set("Owner", "Member"),
  needs: "Nothing", surfaces: Set(T::Web), machine: reflected
}
pure val toolSuspend: T::Tool = {
  name: "suspend", fullName: "identity_suspend", does: T::Sends("suspend"),
  as: Set("Staff"), needs: "Nothing", surfaces: Set(T::Web), machine: reflected
}
pure val toolReinstate: T::Tool = {
  name: "reinstate", fullName: "identity_reinstate", does: T::Sends("reinstate"),
  as: Set("Staff"), needs: "Nothing", surfaces: Set(T::Web), machine: reflected
}
pure val toolExportRecord: T::Tool = {
  name: "exportRecord", fullName: "identity_exportRecord", does: T::Sends("exportRecord"),
  as: Set("Owner"), needs: "ReadRecord", surfaces: Set(T::Web), machine: reflected
}
pure val toolOpenSupportView: T::Tool = {
  name: "openSupportView", fullName: "identity_openSupportView", does: T::Sends("openSupportView"),
  as: Set("Staff"), needs: "Nothing", surfaces: Set(T::Web), machine: reflected
}
```
