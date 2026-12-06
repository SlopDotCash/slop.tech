# Identity and teams

One organization's membership: how many people hold each role, and one person
under watch with their role, how they sign in, what is running for them and
what their account holds. Why:
[PRD, Identity and teams](../product/prd.md#identity-and-teams).

## Story: Sign in and stay signed in

> As a person, I want to sign in with something I already have and stay
> signed in on each of my devices, so that I never set a password and I
> decide where I am signed in.

On screen this is the sign-in page, with Sign in with passkey, GitHub,
Google, Apple and Email me a link, and Your account › Sign-in › Signed in, which lists
each device with Sign out, and Sign out other devices once there are two.
An agent on a computer signs in by a device code instead
([Handoff](../handoff/index.md#sign-in-from-a-terminal-shows-a-device-code-and-only-the-person-confirms-it)).

### The first sign-in by GitHub, Google, Apple or an emailed link makes the account, and every later one signs in to it

The doors are a passkey, GitHub, Google, Apple and an emailed link. The
first sign-in by GitHub, Google, Apple or an emailed link makes the person's
account and gives it a verified email: the address the emailed link was
opened from, or the verified address GitHub, Google or Apple gives. A passkey
never makes an account: it signs in only to an account that holds one, and a
passkey no account holds is refused with "No account uses this passkey. Use
GitHub, Google, Apple or email". Every later sign-in, by any door, opens that
same account on one more device and changes nothing else: no second account,
no passkey, no entry in the record. Either way the sign-in goes on to the
address the person was going to, if any (below). A deleted account is never
signed in to again: a sign-in by GitHub, Google, Apple or an emailed link whose identity
belonged to a deleted account makes a new, empty account, which the model
counts as another person. Nothing of the deleted one carries over to it, no
seat, passkey, paired computer or channel or signed-in device, and its first
organization gets no trial, because [Billing](../billing/) grants the trial
once per verified email. Only a person whose account is made holds a seat, a passkey, a paired
computer, a paired channel or a signed-in device.

```quint
pure def signedIn(o: Org): bool = o.hasAccount and not(o.accountDeleted) and o.devices > 0

pure def canSignIn(o: Org, door: Door): bool = not(o.accountDeleted) and (door == Passkey implies o.passkeys > 0)
pure def signIn(o: Org, door: Door): Org = { ...o, hasAccount: true, devices: o.devices + 1, heldAddress: false }

pure def stepSigningInOpensTheOneAccount(before: Org, via: str, after: Org): bool =
  (via == "signIn" implies after == { ...before, hasAccount: true, devices: before.devices + 1, heldAddress: false }) and
  (via == "signInByLink" implies
    after == { ...before, hasAccount: true, devices: before.devices + 1, linkSent: false, linkMinutes: 0,
               heldAddress: false })

pure def alwaysOnlyAnAccountHoldsAnything(o: Org): bool =
  o.devices >= 0 and o.channels >= 0 and
  ((seated(o.watched) or o.passkeys > 0 or o.pairedComputers > 0 or o.channels > 0 or o.devices > 0) implies
    o.hasAccount)

pure def alwaysAPasskeyNeverMakesTheAccount(o: Org): bool = canSignIn(o, Passkey) implies o.hasAccount
```

### An emailed link signs in once, and only within 15 minutes of being sent

Email me a link sends a link to the address typed. It signs in once, on the
device that opens it, and then stops working; a link not opened within 15
minutes has expired and signs nobody in. Asking again sends a new link, and
the earlier one stops working. A deleted account is sent none. Where the
person was going is stored with the request and carried by the link: an
address in the app, or the prompt they typed on the home page before
signing up ([Projects](../projects/)). So the device that opens the link,
which need not be the one that asked for it, goes on there; a prompt lands
on `#start` with it, and the tab that asked shows that sign-in finished on
another device.

```quint
pure val linkLifeMinutes = 15
pure val minutesValues = Set(5, 15)

pure def canSendLink(o: Org): bool = not(o.accountDeleted)
pure def sendLink(o: Org): Org = { ...o, linkSent: true, linkMinutes: 0 }

pure def canAgeLink(o: Org, minutes: int): bool = o.linkSent and minutes > 0
pure def ageLink(o: Org, minutes: int): Org = { ...o, linkMinutes: o.linkMinutes + minutes }

pure def canSignInByLink(o: Org): bool = not(o.accountDeleted) and o.linkSent and o.linkMinutes < linkLifeMinutes
pure def signInByLink(o: Org): Org =
  { ...o, hasAccount: true, devices: o.devices + 1, linkSent: false, linkMinutes: 0, heldAddress: false }

pure def alwaysOnlyAWaitingLinkAges(o: Org): bool = o.linkMinutes >= 0 and (not(o.linkSent) implies o.linkMinutes == 0)

pure def stepAnEmailedLinkSignsInOnce(before: Org, via: str, after: Org): bool =
  via == "signInByLink" implies (before.linkSent and before.linkMinutes < linkLifeMinutes and not(after.linkSent))

pure def sometimesLinkExpired(o: Org): bool = o.linkSent and o.linkMinutes >= linkLifeMinutes

pure val eval_witness_sometimesLinkExpired = (("sendLink", Owner), ("ageLink", 15, Owner))
```

### An address in the app opened while signed out goes to Sign in, and signing in goes on to that address

Every address of the app but a client link needs a signed-in person. Opened
on a device that is signed out, it goes to Sign in, which holds it, and the
sign-in, by any door, goes on to it; a prompt typed on the home page before
signing up is held the same way and lands on `#start` with it. For GitHub,
Google and Apple, the provider's sign-in state carries it there and back,
and an emailed link carries it as above. Only then is the address opened as
for any signed-in person: one for something deleted, purged or unknown goes
to Projects with a toast naming what was not found, and one the person's
role may not open goes to Projects ([PRD, Product map](../product/prd.md#product-map)).
A client link (`#review`) asks for no sign-in: it stays open to anyone who
holds it while [Review](../review/) lets it open. Holding an address changes
nothing else and adds no entry to the record.

```quint
pure def canHoldAddress(o: Org): bool = true
pure def holdAddress(o: Org): Org = { ...o, heldAddress: true }

pure def stepSigningInGoesOnToTheHeldAddress(before: Org, via: str, after: Org): bool =
  (via == "holdAddress" implies after == { ...before, heldAddress: true }) and
  ((via == "signIn" or via == "signInByLink") implies not(after.heldAddress))

pure def sometimesAddressHeldThroughAnEmailedLink(o: Org): bool = o.heldAddress and o.linkSent

pure val eval_witness_sometimesAddressHeldThroughAnEmailedLink = (("holdAddress", Owner), ("sendLink", Owner))
```

### Each device holds its own sign-in, and only the person signs a device out

From Your account › Sign-in › Signed in the person signs out one device, or every other
device, which keeps the one they are on. That ends the sign-in on those
devices and nothing else: their sessions, containers and cloud boxes, and
the turns running in them, go on, and nothing is recorded. Nobody else signs
a device out: removing the person, changing their role or suspending the
organization leaves every device signed in. Deleting the account signs out
every device (Delete my account).

```quint
pure def canSignOut(o: Org): bool = o.devices > 0
pure def signOut(o: Org): Org = { ...o, devices: o.devices - 1 }

pure def canSignOutOthers(o: Org): bool = o.devices > 1
pure def signOutOthers(o: Org): Org = { ...o, devices: 1 }

pure def stepSigningOutEndsOnlyThoseSignIns(before: Org, via: str, after: Org): bool =
  (via == "signOut" implies after == { ...before, devices: before.devices - 1 }) and
  (via == "signOutOthers" implies (before.devices > 1 and after == { ...before, devices: 1 }))

pure def stepNobodyElseSignsThePersonOut(before: Org, via: str, after: Org): bool =
  (via == "remove" or via == "changeRole" or via == "suspend") implies after.devices == before.devices

pure val eval_witness_canSignOutOthers = (("signIn", GitHub, Owner), ("signIn", Google, Owner), ("signOutOthers", Owner))
```

### A person can be signed in on two devices

```quint
pure def sometimesSignedInOnTwoDevices(o: Org): bool = o.devices == 2 and o.hasAccount

pure val eval_witness_sometimesSignedInOnTwoDevices =
  (("signIn", GitHub, Owner), ("sendLink", Owner), ("signInByLink", Owner))
```

### A computer is paired only by its signed-in person confirming its device code

The person confirms the code in a browser where they are signed in
([Handoff](../handoff/index.md#sign-in-from-a-terminal-shows-a-device-code-and-only-the-person-confirms-it)).
Pairing changes nothing else and adds no entry to the record.

```quint
pure def canPairComputer(o: Org): bool = signedIn(o)
pure def pairComputer(o: Org): Org = { ...o, pairedComputers: o.pairedComputers + 1 }

pure def stepPairingChangesNothingElse(before: Org, via: str, after: Org): bool =
  via == "pairComputer" implies after == { ...before, pairedComputers: before.pairedComputers + 1 }
```

### A signed-in person pairs each of their message channels, and that changes nothing else here

Push, Telegram and email are each paired on their own, from a signed-in
session, as
[Approvals](../approvals/index.md#a-channel-is-paired-once-by-the-person-from-a-signed-in-session)
says, so a person holds at most three. Pairing one changes nothing else here
and adds no entry to the record.

```quint
pure val channelKinds = 3

pure def canPairChannel(o: Org): bool = signedIn(o) and o.channels < channelKinds
pure def pairChannel(o: Org): Org = { ...o, channels: o.channels + 1 }

pure def alwaysAtMostOneOfEachChannel(o: Org): bool = o.channels <= channelKinds

pure def stepPairingAChannelChangesNothingElse(before: Org, via: str, after: Org): bool =
  via == "pairChannel" implies after == { ...before, channels: before.channels + 1 }
```

### A signed-in person forgets one of their paired computers, and that changes nothing else here

On screen this is Forget this computer under Agents › Computers. Only the
person forgets their own computer, signed in, and [Handoff](../handoff/)
refuses it while a turn runs on that computer and says what becomes of the
threads it drove. Besides the person, only VibeCloud forgets it: when their
account is deleted, once no turn runs there (Delete my account). Forgetting
unpairs it, so it signs in again only by a new device code. It changes nothing else here and adds no entry to the record:
the vendor logins on that computer stay the person's, and VibeCloud only
forgets the pairing.

```quint
pure def canForgetComputer(o: Org): bool = signedIn(o) and o.pairedComputers > 0
pure def forgetComputer(o: Org): Org = { ...o, pairedComputers: o.pairedComputers - 1 }

pure def stepForgettingAComputerChangesNothingElse(before: Org, via: str, after: Org): bool =
  via == "forgetComputer" implies
    (before.pairedComputers > 0 and after == { ...before, pairedComputers: before.pairedComputers - 1 })

pure val eval_witness_canForgetComputer = (("signIn", GitHub, Owner), ("pairComputer", Owner), ("forgetComputer", Owner))
```

### A person without a passkey adds one when a step asks for it, and the step goes on

Signing up with GitHub, Google, Apple or email gives no passkey. A person
without one who reaches a step that needs their passkey is first offered
"Add a passkey to approve this", the browser's own prompt; once it is added,
the step goes on. They add it signed in. Adding a passkey changes nothing
else and adds no entry to the record. A deleted account adds none.

```quint
pure def canAddPasskey(o: Org): bool = signedIn(o)
pure def addPasskey(o: Org): Org = { ...o, passkeys: o.passkeys + 1 }

pure def stepAddingAPasskeyChangesNothingElse(before: Org, via: str, after: Org): bool =
  via == "addPasskey" implies after == { ...before, passkeys: before.passkeys + 1 }

pure def sometimesFirstPasskeyAdded(o: Org): bool = o.passkeys == 1 and not(o.accountDeleted)

pure val eval_witness_sometimesFirstPasskeyAdded = (("signIn", GitHub, Owner), ("addPasskey", Owner))
```

### A signed-in person removes one of their passkeys, never the last

On screen each passkey in Your account › Sign-in › Passkeys shows Remove
while the person holds two or more, confirmed by "It can no longer sign in or
approve." Removing one changes nothing else and adds no entry to the record.
It asks for no passkey step: removing one is not on the approval list
([Approvals](../approvals/)), and the passkeys that remain still sign in and
approve. Only deleting the account takes away the last passkey.

```quint
pure def canRemovePasskey(o: Org): bool = signedIn(o) and o.passkeys > 1
pure def removePasskey(o: Org): Org = { ...o, passkeys: o.passkeys - 1 }

pure def stepRemovingAPasskeyChangesNothingElse(before: Org, via: str, after: Org): bool =
  via == "removePasskey" implies (before.passkeys > 1 and after == { ...before, passkeys: before.passkeys - 1 })

pure def stepOnlyDeletingTheAccountTakesTheLastPasskey(before: Org, via: str, after: Org): bool =
  (before.passkeys > 0 and via != "deleteAccount") implies after.passkeys > 0

pure val eval_witness_canRemovePasskey =
  (("signIn", GitHub, Owner), ("addPasskey", Owner), ("addPasskey", Owner), ("removePasskey", Owner))
```

## Story: Work as a team

> As an owner, I want to bring people in with a role that says exactly what
> they may do, so that a team can share a project without sharing every
> power.

### An organization counts the people in each role and watches one person

A member is someone with a seat: an Owner, Admin, Developer or Billing
member. The watched person is an outsider until invited, invited until they
accept, and removed after leaving; their invite is sent either to the
verified email of their account or to another address; the counts include them while they are a
member, and no count is negative. A reviewer comments without an account, so
none is counted and the watched person is never one. Only an invite that is
cancelled, expires, or lapses when the invited person deletes their account
makes someone an outsider again. Whoever acts is known
by their role; VibeCloud's staff act as Staff and hold no seat.

The organization is open (active), closed (Deleted) or purged, may be
suspended, and counts the entries in its record. What runs for the watched person is their
sessions (an agent's or a browser's work, not their sign-in), containers and
cloud boxes. A cloud box is a container of theirs that holds their agent
logins, made, put to sleep, woken and deleted as [Agents](../agents/) and
[Containers](../containers/) say. Their account, once their first sign-in
makes it, holds their passkeys, their computers paired with VibeCloud, their
paired message channels (push, Telegram and email,
[Approvals](../approvals/)) and their cloud-box logins: the subscription
logins VibeCloud holds inside their cloud boxes. A vendor login on their own
computer is theirs and not VibeCloud's. They are signed in on some number of
devices, may have an emailed sign-in link waiting and an address held for
after sign-in, and the account may be deleted.

```quint
type Role = Owner | Admin | Developer | Billing | Reviewer | Invited | Outsider | Removed | Staff
type Permission = DeleteOrganization | ManageMembers | ManageSecrets | ManageDomains | ApproveProduction
  | DeleteProject | Build | Preview | RequestProduction | SeeUsage | ManageCards | SeeInvoices | SetCaps
  | Comment | ReadRecord | RenameOrganization | Clone
type Resource = Session | Container | CloudBox
type Door = Passkey | GitHub | Google | Apple
type Phase = Active | Deleted | Purged
type Org = {
  owners: int, admins: int, developers: int, billers: int,
  watched: Role, invitedAs: Role, inviteDays: int, inviteForMe: bool, sessions: int, containers: int, boxes: int,
  phase: Phase, daysDeleted: int, finalInvoice: bool, balanceRefunded: bool, suspended: bool, recorded: int,
  hasAccount: bool, devices: int, linkSent: bool, linkMinutes: int, heldAddress: bool,
  passkeys: int, pairedComputers: int, channels: int, boxLogins: int, accountDeleted: bool
}

pure val initial: Org = {
  owners: 1, admins: 0, developers: 0, billers: 0,
  watched: Outsider, invitedAs: Outsider, inviteDays: 0, inviteForMe: false, sessions: 0, containers: 0, boxes: 0,
  phase: Active, daysDeleted: 0, finalInvoice: false, balanceRefunded: false, suspended: false, recorded: 0,
  hasAccount: false, devices: 0, linkSent: false, linkMinutes: 0, heldAddress: false,
  passkeys: 0, pairedComputers: 0, channels: 0, boxLogins: 0, accountDeleted: false
}

pure def seated(role: Role): bool =
  role == Owner or role == Admin or role == Developer or role == Billing

pure def headcount(role: Role, o: Org): int =
  if (role == Owner) o.owners else if (role == Admin) o.admins
  else if (role == Developer) o.developers else if (role == Billing) o.billers else 0

pure def alwaysWatchedMemberIsCounted(o: Org): bool =
  o.owners >= 0 and o.admins >= 0 and o.developers >= 0 and o.billers >= 0 and
  (seated(o.watched) implies headcount(o.watched, o) >= 1)

pure def alwaysWatchedIsNeverAReviewer(o: Org): bool = o.watched != Reviewer

pure def stepNobodyBecomesAnOutsider(before: Org, after: Org): bool =
  after.watched == Outsider implies (before.watched == Outsider or before.watched == Invited)
```

### Each role may do what its row of the permission table says, and nothing else

The permission table is the role table in the
[PRD, Identity and teams](../product/prd.md#identity-and-teams); `may` below
is its rows. An Owner may do everything, and only an Owner closes or renames
the organization. A Reviewer only comments. Someone who is not in the table, an invited person
who has not accepted, a removed member or staff included, holds none of
these permissions; staff act only as "Suspend an organization", "Answer a
support question", [Keys](../keys/index.md#story-issue-and-revoke-keys)'
"Issue and revoke keys" and [Containers](../containers/)' Cleanup say, where
only staff delete, at its provider, a listed resource that no record owns.
A Developer builds, opens previews and asks for production. An Admin may do everything a Developer may, runs the
team (members, secrets, domains, production approvals and deleting a
project), reads the organization's Activity and sees usage and invoices. A
Billing member sees usage and
invoices and moves money and limits (cards and caps), and opens no preview.
Preview is the power to open a thread's preview, in the web app or from an
agent, so only an Owner, an Admin or a Developer holds it. Comment is the share
link's power: a Reviewer uses it, and no member's screen offers it. SeeUsage
is the power to see what things cost: the Meter and every money figure need
it, with two exceptions. A builder sees the monthly fee quoted before they
accept it, and sees their own keys on [Agents](../agents/), where they see and
set each key's spend and monthly limit, pay as you go included. Beside its
row, every member, Billing included, holds Clone, the power to clone a
project's repository, as the PRD's Projects section says.

```quint
pure def may(role: Role, permission: Permission): bool =
  if (role == Owner) true
  else if (role == Admin)
    permission == Build or permission == Preview or permission == RequestProduction or
    permission == ManageMembers or permission == ManageSecrets or
    permission == ManageDomains or permission == ApproveProduction or permission == DeleteProject or
    permission == ReadRecord or permission == SeeUsage or permission == SeeInvoices or permission == Clone
  else if (role == Developer)
    permission == Build or permission == Preview or permission == RequestProduction or permission == Clone
  else if (role == Billing)
    permission == SeeUsage or permission == ManageCards or permission == SeeInvoices or permission == SetCaps or
    permission == Clone
  else if (role == Reviewer) permission == Comment
  else false

pure def lawOwnerMayDoEverything(permission: Permission): bool = may(Owner, permission)

pure def lawAdminMayDoWhatADeveloperMay(permission: Permission): bool =
  may(Developer, permission) implies may(Admin, permission)

pure def lawOnlyAnOwnerDeletesTheOrganization(role: Role): bool =
  may(role, DeleteOrganization) iff (role == Owner)

pure def lawOnlyBuildersOpenPreviews(role: Role): bool =
  may(role, Preview) iff (role == Owner or role == Admin or role == Developer)

pure def lawReviewerOnlyComments(permission: Permission): bool =
  (may(Reviewer, permission) iff (permission == Comment)) and
  not(may(Outsider, permission)) and not(may(Invited, permission)) and
  not(may(Removed, permission)) and not(may(Staff, permission))
```

### Running the team, building and paying are separate powers

Members, secrets, domains, production approvals and deleting a project need
an Owner or an Admin. A Developer asks for production and cannot approve it.
Moving money and limits, a card or a cap, needs an Owner or a Billing
member; an Admin cannot. A cap here is the organization's or a project's. A
key's monthly limit is not a cap: only the builder whose key it is sets it,
signed in ([Agents](../agents/)); no agent sets it or asks anyone to raise
it, and no approval exists for it. Nothing a Developer may do can a Billing
member do, but clone a project's repository, which every member may.

```quint
pure def runsTheTeam(role: Role): bool = role == Owner or role == Admin

pure def pays(role: Role): bool = role == Owner or role == Billing

pure def lawTeamPowersNeedAnOwnerOrAdmin(role: Role): bool =
  (may(role, ManageMembers) iff runsTheTeam(role)) and (may(role, ManageSecrets) iff runsTheTeam(role)) and
  (may(role, ManageDomains) iff runsTheTeam(role)) and (may(role, ApproveProduction) iff runsTheTeam(role)) and
  (may(role, DeleteProject) iff runsTheTeam(role))

pure def lawMoneyNeedsAnOwnerOrBillingMember(role: Role): bool =
  (may(role, ManageCards) iff pays(role)) and (may(role, SetCaps) iff pays(role))

pure def lawBuildingAndPayingShareNothing(permission: Permission): bool =
  (permission != Clone implies not(may(Developer, permission) and may(Billing, permission))) and
  may(Developer, RequestProduction) and not(may(Developer, ApproveProduction))
```

### Every member may clone a project's repository, with a git credential that works only while they hold a seat

Clone is the power to clone a project's repository with git, as the PRD
says: "git clone works for every member at any time". An Owner, an Admin, a
Developer and a Billing member hold it; a Reviewer, an invited person, a
removed member and staff do not. Git signs in over HTTPS with the person's
own VibeCloud sign-in, through the vibecloud CLI's git credential helper,
which pairs their computer by a device code as an agent on a computer signs
in. That credential clones this organization's repositories only while the
person holds a seat here: it stops working when they are removed or leave,
and when they delete their account, which unpairs their computers. Cloning
stays open while the organization is suspended, since its members still
read. [Projects](../projects/) says from when until when a project's
repository can be cloned.

```quint
pure def clonesWithGit(o: Org): bool = o.pairedComputers > 0 and may(o.watched, Clone)

pure def lawEverySeatedMemberClones(role: Role): bool = may(role, Clone) iff seated(role)

pure def alwaysOnlyAMemberClones(o: Org): bool =
  clonesWithGit(o) implies (seated(o.watched) and o.hasAccount and not(o.accountDeleted))

pure def sometimesABillingMemberClones(o: Org): bool = clonesWithGit(o) and o.watched == Billing

pure val eval_witness_sometimesABillingMemberClones =
  (("invite", Billing, true, Owner), ("signIn", GitHub, Owner), ("acceptInvite", Invited), ("pairComputer", Owner))
```

### Only an Owner or an Admin changes who is a member, and only an Owner makes or removes an Owner

```quint
pure def appoints(actor: Role, role: Role): bool =
  may(actor, ManageMembers) and (role != Owner or actor == Owner)

pure def lawOnlyOwnersAppointOwners(actor: Role, role: Role): bool =
  (appoints(actor, role) implies runsTheTeam(actor)) and (appoints(actor, Owner) iff (actor == Owner))
```

### A person joins in a seat given by a member who may give it

Whoever gives a seat must hold their own role in this organization. The
watched person is invited, also back after removal, and takes the seat when
they accept, which they do signed in: an invitee without an account makes it
by signing in first. Only an account whose verified email is the invited
address may Join: signed in as another address, the invite page reads "This
invite is for <email>. You are signed in as <other>." with Sign out and no
Join. Any other person joins the same way, and the model counts their
accepted invite as admit, recorded as that acceptance. Nobody is invited,
joins or accepts in an organization that is not open or is suspended, and a
deleted account is never invited. While the organization is suspended, its
invite link reads "<organization> can't take new members right now" with no
Join; once it is closed, the link reads "This invite has ended. Ask
<inviter> for a new one."

```quint
pure def entitled(by: Role, role: Role, o: Org): bool = appoints(by, role) and headcount(by, o) > 0

pure def adjust(role: Role, change: int, o: Org): Org =
  if (role == Owner) { ...o, owners: o.owners + change }
  else if (role == Admin) { ...o, admins: o.admins + change }
  else if (role == Developer) { ...o, developers: o.developers + change }
  else if (role == Billing) { ...o, billers: o.billers + change }
  else o

pure def canAdmit(o: Org, role: Role, by: Role): bool =
  o.phase == Active and not(o.suspended) and seated(role) and entitled(by, role, o)
pure def admit(o: Org, role: Role, by: Role): Org =
  val joined = adjust(role, 1, o)
  { ...joined, recorded: o.recorded + 1 }

pure def canInvite(o: Org, role: Role, forMe: bool, by: Role): bool =
  o.phase == Active and not(o.suspended) and not(o.accountDeleted) and
  (o.watched == Outsider or o.watched == Removed) and seated(role) and entitled(by, role, o)
pure def invite(o: Org, role: Role, forMe: bool, by: Role): Org =
  { ...o, watched: Invited, invitedAs: role, inviteDays: 0, inviteForMe: forMe, recorded: o.recorded + 1 }

pure def canAcceptInvite(o: Org, by: Role): bool =
  by == Invited and o.watched == Invited and o.inviteForMe and o.phase == Active and not(o.suspended) and
  o.inviteDays < inviteLifeDays and signedIn(o)
pure def acceptInvite(o: Org, by: Role): Org =
  val joined = adjust(o.invitedAs, 1, o)
  { ...joined, watched: o.invitedAs, invitedAs: Outsider, inviteDays: 0, inviteForMe: false,
    recorded: o.recorded + 1 }

pure def stepOnlyTheInvitedAddressJoins(before: Org, via: str, after: Org): bool =
  via == "acceptInvite" implies before.inviteForMe

pure def sometimesInviteForAnotherAddress(o: Org): bool = o.watched == Invited and not(o.inviteForMe)

pure val eval_witness_sometimesInviteForAnotherAddress = ("invite", Developer, false, Owner)
```

### An invited person holds no seat and is not billed until they accept

An invite is pending: it counts toward no role, so it is not a seat the plan
charges for, and the invited person is nobody's last owner. Accepting seats
them in the role they were invited to.

```quint
pure def sameSeats(a: Org, b: Org): bool =
  a.owners == b.owners and a.admins == b.admins and a.developers == b.developers and a.billers == b.billers

pure def alwaysAPendingInviteIsForASeat(o: Org): bool =
  o.inviteDays >= 0 and (o.watched == Invited iff seated(o.invitedAs)) and
  (o.watched != Invited implies (o.inviteDays == 0 and not(o.inviteForMe)))

pure def stepAnInviteHoldsNoSeatUntilAccepted(before: Org, via: str, after: Org): bool =
  (via == "invite" or via == "cancelInvite" or via == "ageInvite" or via == "expireInvite") implies
    sameSeats(before, after)

pure def sometimesInvitePending(o: Org): bool = o.watched == Invited

pure val eval_witness_sometimesInvitePending = ("invite", Developer, true, Owner)

pure val eval_witness_canAcceptInvite =
  (("invite", Developer, true, Owner), ("signIn", GitHub, Owner), ("acceptInvite", Invited))
```

### An Owner or an Admin cancels an invite that has not been accepted

Whoever cancels it must hold their own role in this organization, and not
while it is suspended. The invited person is an outsider again.

```quint
pure def canCancelInvite(o: Org, by: Role): bool =
  o.watched == Invited and not(o.suspended) and runsTheTeam(by) and headcount(by, o) > 0
pure def cancelInvite(o: Org, by: Role): Org =
  { ...o, watched: Outsider, invitedAs: Outsider, inviteDays: 0, inviteForMe: false, recorded: o.recorded + 1 }

pure val eval_witness_canCancelInvite = (("invite", Developer, true, Owner), ("cancelInvite", Admin))
```

### An invite not accepted within 7 days expires

It can no longer be accepted, and the invited person is an outsider again.

```quint
pure val inviteLifeDays = 7

pure def canAgeInvite(o: Org, days: int): bool = o.watched == Invited and days > 0
pure def ageInvite(o: Org, days: int): Org = { ...o, inviteDays: o.inviteDays + days }

pure def canExpireInvite(o: Org): bool = o.watched == Invited and o.inviteDays >= inviteLifeDays
pure def expireInvite(o: Org): Org = { ...o, watched: Outsider, invitedAs: Outsider, inviteDays: 0, inviteForMe: false }

pure def stepAnExpiredInviteCannotBeAccepted(before: Org, via: str, after: Org): bool =
  (via == "acceptInvite" implies before.inviteDays < inviteLifeDays) and
  (via == "expireInvite" implies before.inviteDays >= inviteLifeDays)

pure val eval_witness_canExpireInvite =
  (("invite", Developer, true, Owner), ("ageInvite", 10, Owner), ("expireInvite", Owner))
```

### A member's role can be changed by someone who may give the new role and take the old one

Not in an organization that is not open or is suspended. A member moved to a
role that does not build stops building, as a removed member does (Removing
a member ends their sessions, containers, cloud boxes and cloud-box logins
at once): their running turns stop first, and then what was running for
them ends. The container of each thread they started is put to sleep as soon
as its run ends ([Containers](../containers/)), their cloud boxes are deleted
with the logins in them, and [Agents](../agents/) deletes their keys there,
their own API key and pay as you go. VibeCloud withdraws the requests they
raised ([Approvals](../approvals/)): an approval they asked for, such as Ask
for production, is recorded as expired.

```quint
pure def soleOwner(o: Org): bool = o.phase == Active and o.watched == Owner and o.owners == 1

pure def canChangeRole(o: Org, role: Role, by: Role): bool =
  o.phase == Active and not(o.suspended) and seated(o.watched) and seated(role) and role != o.watched and
  not(soleOwner(o)) and entitled(by, role, o) and entitled(by, o.watched, o)
pure def changeRole(o: Org, role: Role, by: Role): Org =
  val vacated = adjust(o.watched, -1, o)
  val filled = adjust(role, 1, vacated)
  if (builds(role)) { ...filled, watched: role, recorded: o.recorded + 1 }
  else { ...filled, watched: role, recorded: o.recorded + 1, sessions: 0, containers: 0, boxes: 0, boxLogins: 0 }
```

### An open organization always has an owner: its last one cannot leave or be demoted

Closing or purging the organization releases its last owner, who may then
delete their account.

```quint
pure def alwaysHasAnOwner(o: Org): bool = o.phase == Active implies o.owners >= 1

pure def stepLastOwnerStays(before: Org, after: Org): bool =
  soleOwner(before) implies after.watched == Owner
```

### An organization is named by its maker, and only an Owner renames it

The first organization a person makes is named after them, so
theo.park@example.com makes "Theo Park". A later one asks for its name in the
New organization dialog, one field prefilled "<First>'s organization". An
Owner renames it from Team, beside its name, and the new name shows in the
organization switcher, the top bar and Activity. Renaming changes nothing
but adding one entry to Team › Activity, under Organization. Not in an
organization that is not open or is suspended.

```quint
pure def canRenameOrganization(o: Org, by: Role): bool =
  may(by, RenameOrganization) and headcount(by, o) > 0 and o.phase == Active and not(o.suspended)
pure def renameOrganization(o: Org, by: Role): Org = { ...o, recorded: o.recorded + 1 }

pure def lawOnlyAnOwnerRenamesTheOrganization(role: Role): bool =
  may(role, RenameOrganization) iff (role == Owner)

pure def stepRenamingOnlyAddsItsEntry(before: Org, via: str, after: Org): bool =
  via == "renameOrganization" implies after == { ...before, recorded: before.recorded + 1 }
```

### Every membership change, rename and staff action is recorded once, and only an Owner or an Admin reads the record

On screen the record is Team › Activity. Each entry says who, when and from
which channel, and is kept 12 months. Its kinds, each written by the spec
that does it:

- Members: an invite, its acceptance or cancellation, a role change, a
  removal, a leaving and the account deletion of a member, written here. An
  invite that expires adds no entry.
- Organization: a rename, written here.
- Staff: suspending, reinstating and opening the support view, written here.
- Approvals: every approval given, declined or expired, written by
  [Approvals](../approvals/).
- Shipping: every production deploy with its version, failed or conflicting
  deploy with its version and why, rollback with the version restored,
  database restore, secret change with its name and environment, never its
  value, and domain, written by [Hosting](../hosting/); every store
  submission, the store's answer and every desktop release, written by
  [Builds](../builds/).
- Money: every top-up, automatic top-up, card replaced, refund, cap change
  and trial started, written by [Billing](../billing/); every deal key
  applied, written by [Keys](../keys/).

Here, each of those membership changes, renames and staff actions adds one
entry, and nothing else adds one. Nothing ever takes an entry away.

```quint
pure def recordedEvent(via: str): bool =
  via == "admit" or via == "invite" or via == "acceptInvite" or via == "cancelInvite" or
  via == "changeRole" or via == "remove" or via == "leave" or via == "dismiss" or
  via == "suspend" or via == "reinstate" or via == "openSupportView" or via == "renameOrganization"

pure def addsToTheRecord(before: Org, via: str): bool =
  recordedEvent(via) or (via == "deleteAccount" and seated(before.watched))

pure def stepEveryMembershipChangeIsRecorded(before: Org, via: str, after: Org): bool =
  if (addsToTheRecord(before, via)) after.recorded == before.recorded + 1 else after.recorded == before.recorded

pure def lawOnlyOwnersAndAdminsReadTheRecord(role: Role): bool = may(role, ReadRecord) iff runsTheTeam(role)
```

### A team can have someone in every role

```quint
pure def sometimesEveryRoleFilled(o: Org): bool = o.admins > 0 and o.developers > 0 and o.billers > 0

pure val eval_witness_sometimesEveryRoleFilled =
  (("admit", Admin, Owner), ("admit", Developer, Admin), ("admit", Billing, Admin))
```

## Story: Remove someone completely

> As an owner or admin, I want removing a member to end everything running
> for them at once, so that nobody keeps access through a session or a box
> left behind.

### Only an Owner, an Admin or a Developer has sessions, containers, cloud boxes and cloud-box logins

These are the builders the plan charges for; a Billing member runs nothing.
Nothing starts in an organization that is not open or is suspended. A
builder signs an agent in inside one of their running cloud boxes
([Agents](../agents/)).

```quint
pure def builds(role: Role): bool = role == Owner or role == Admin or role == Developer

pure def running(resource: Resource, o: Org): int =
  if (resource == Session) o.sessions else if (resource == Container) o.containers else o.boxes

pure def canStart(o: Org, resource: Resource): bool =
  builds(o.watched) and o.phase == Active and not(o.suspended)
pure def start(o: Org, resource: Resource): Org =
  if (resource == Session) { ...o, sessions: o.sessions + 1 }
  else if (resource == Container) { ...o, containers: o.containers + 1 }
  else { ...o, boxes: o.boxes + 1 }

pure def canStop(o: Org, resource: Resource): bool = running(resource, o) > 0
pure def stop(o: Org, resource: Resource): Org =
  if (resource == Session) { ...o, sessions: o.sessions - 1 }
  else if (resource == Container) { ...o, containers: o.containers - 1 }
  else { ...o, boxes: o.boxes - 1 }

pure def canSignInInBox(o: Org): bool = builds(o.watched) and o.boxes > 0
pure def signInInBox(o: Org): Org = { ...o, boxLogins: o.boxLogins + 1 }

pure def alwaysOnlyBuildersRunAnything(o: Org): bool =
  o.sessions >= 0 and o.containers >= 0 and o.boxes >= 0 and o.boxLogins >= 0 and
  (not(builds(o.watched)) implies (o.sessions == 0 and o.containers == 0 and o.boxes == 0 and o.boxLogins == 0))
```

### Only an Owner or an Admin removes a member, only an Owner removes an Owner, and anyone but the last owner may leave

Another member is dismissed, or the watched one is removed or leaves. Not in
an organization that is not open. While it is suspended nobody is removed or
dismissed, but a member may still leave. On screen, leaving takes them to
Projects in their next open organization, or signs them out when they have
none.

```quint
pure def cleared(role: Role, o: Org): Org =
  val vacated = adjust(role, -1, o)
  { ...vacated, watched: Removed, sessions: 0, containers: 0, boxes: 0, boxLogins: 0, recorded: o.recorded + 1 }

pure def canRemove(o: Org, by: Role): bool =
  o.phase == Active and not(o.suspended) and seated(o.watched) and not(soleOwner(o)) and
  entitled(by, o.watched, o)
pure def remove(o: Org, by: Role): Org = cleared(o.watched, o)

pure def canLeave(o: Org): bool = o.phase == Active and seated(o.watched) and not(soleOwner(o))
pure def leave(o: Org): Org = cleared(o.watched, o)

pure def others(role: Role, o: Org): int = headcount(role, o) - (if (o.watched == role) 1 else 0)

pure def canDismiss(o: Org, role: Role, by: Role): bool =
  o.phase == Active and not(o.suspended) and others(role, o) > 0 and (role != Owner or o.owners > 1) and
  entitled(by, role, o)
pure def dismiss(o: Org, role: Role, by: Role): Org =
  val vacated = adjust(role, -1, o)
  { ...vacated, recorded: o.recorded + 1 }
```

### Removing a member ends their sessions, containers, cloud boxes and cloud-box logins at once

Removal first stops the member's running turns, so no login is deleted
under a running turn. The container of each thread they started is then put
to sleep as soon as its run ends, never mid-run and not as the sweeper does
it, so nothing of it shows under Cleanup ([Containers](../containers/)), and
their cloud boxes are deleted with the logins in them
([Agents](../agents/)). Each of their threads keeps its branch, with its
uncommitted work as a commit, and waits for the remaining builders, who can
continue it on their own account. A question on such a thread shows to every
builder until one continues the thread; that builder then answers it and
becomes the person the thread waits on
([Chat](../chat/index.md#story-decide-what-waits-on-me)). VibeCloud withdraws
the requests the member raised themselves ([Approvals](../approvals/)): an
approval they asked for, such as Ask for production, is recorded as expired,
once. Removal also deletes their
API key and pay as you go there ([Agents](../agents/)), and their git
credential no longer clones this organization's repositories.

```quint
pure def stepRemovalEndsEverything(before: Org, after: Org): bool =
  (seated(before.watched) and not(seated(after.watched))) implies
    (after.watched == Removed and after.sessions == 0 and after.containers == 0 and after.boxes == 0 and
     after.boxLogins == 0 and not(clonesWithGit(after)))
```

### A member can be removed

```quint
pure def sometimesRemoved(o: Org): bool = o.watched == Removed
```

## Story: Close the organization

> As an owner, I want closing the organization to stop everything at once
> and keep the data 30 days, so that I can change my mind and get one last
> bill.

On screen this is Team › Close organization (the dialog is titled
Close <organization>), confirmed by typing its name,
and with the Owner's passkey while Deletions is on their approval list (the
default, [Approvals](../approvals/)). Closing takes them to Projects in their next open organization, or
signs them out when they have none. In the organization switcher, an Owner
sees each closed organization they own as "Closed · N days left", with
Restore, which opens the organization again. Signing in with no open
organization lands on Your organizations are closed. It lists each closed
organization the person belongs to as "Closed · N days left", with Restore
for an Owner while its data is kept, and offers New organization and Sign
out. The model calls a closed
organization Deleted, and one past its 30 days Purged.

### Only an Owner closes or restores the organization

Neither is possible while the organization is suspended. An Owner restores
it only while its data is still kept. Restoring brings
back, whole, every project that closing it deleted, and no other
([Projects](../projects/index.md#closing-the-organization-deletes-each-of-its-projects-at-once-and-each-is-kept-30-days-as-any-deleted-project-is)).
Restoring undoes a change, so it is not on the approval list and asks for no
passkey. Closing ends a pending invite, as expiry does and with no entry in
the record, and restoring brings none back. While it is closed the
organization is charged no plan, fee or automatic top-up; restoring makes
the plan due again, charged to the card on file ([Billing](../billing/)).
Its client links let nobody in while it is closed and open again once it is
restored ([Review](../review/)).

```quint
pure def canCloseOrganization(o: Org, by: Role): bool =
  may(by, DeleteOrganization) and headcount(by, o) > 0 and o.phase == Active and not(o.suspended)
pure def closeOrganization(o: Org, by: Role): Org =
  val closed = { ...o, phase: Deleted, daysDeleted: 0, sessions: 0, containers: 0, boxes: 0 }
  if (o.watched == Invited) { ...closed, watched: Outsider, invitedAs: Outsider, inviteDays: 0, inviteForMe: false }
  else closed

pure def stepClosingEndsAPendingInvite(before: Org, via: str, after: Org): bool =
  via == "closeOrganization" implies after.watched != Invited

pure def canRestore(o: Org, by: Role): bool =
  may(by, DeleteOrganization) and headcount(by, o) > 0 and o.phase == Deleted and not(o.suspended) and
  o.daysDeleted < retentionDays
pure def restore(o: Org, by: Role): Org = { ...o, phase: Active }
```

### Closing the organization stops everything it runs

A closed or purged organization runs no session, container or cloud box.

```quint
pure def alwaysAClosedOrganizationRunsNothing(o: Org): bool =
  o.phase != Active implies (o.sessions == 0 and o.containers == 0 and o.boxes == 0)
```

### A closed organization is purged after 30 days, with a final invoice and its paid balance refunded

Its data is kept 30 days and can be restored in that time. Only then is it
purged, with its cloud boxes and the logins in them, which until then sleep
([Containers](../containers/)). When it is purged, a final invoice is sent,
listing its usage up to its closing, and its paid balance, if any, goes back
to its card with that invoice ([Billing](../billing/)); never before, so a
restored organization keeps its balance. A purged organization stays purged.

```quint
pure val retentionDays = 30
pure val daysValues = Set(1, 10, 30)

pure def canElapse(o: Org, days: int): bool = o.phase == Deleted and days > 0
pure def elapse(o: Org, days: int): Org = { ...o, daysDeleted: o.daysDeleted + days }

pure def canPurge(o: Org): bool = o.phase == Deleted and o.daysDeleted >= retentionDays
pure def purge(o: Org): Org = { ...o, phase: Purged, finalInvoice: true, balanceRefunded: true, boxLogins: 0 }

pure def alwaysAFinalInvoiceIsSentOnPurge(o: Org): bool =
  o.daysDeleted >= 0 and (o.finalInvoice iff o.phase == Purged) and (o.balanceRefunded iff o.phase == Purged) and
  (o.phase == Purged implies o.boxLogins == 0)

pure def stepDataIsKeptThirtyDays(before: Org, after: Org): bool =
  (before.phase == Purged implies after.phase == Purged) and
  ((before.phase == Deleted and after.phase == Active) implies before.daysDeleted < retentionDays) and
  ((before.phase != Purged and after.phase == Purged) implies
    (before.phase == Deleted and before.daysDeleted >= retentionDays))
```

### An organization can be purged after 30 days

```quint
pure def sometimesPurged(o: Org): bool = o.phase == Purged

pure val eval_witness_sometimesPurged =
  (("closeOrganization", Owner), ("elapse", 30, Owner), ("purge", Owner))
```

## Story: Delete my account

> As a person, I want to delete my account, so that nothing of mine stays.

### Deleting my account leaves every organization, deletes my passkeys and cloud-box logins, and unpairs my computers and message channels

In an organization where I hold a seat I leave it, as if I had left, so my
running turns stop, my sessions, containers and cloud boxes end, my cloud
boxes are deleted with the logins in them, [Agents](../agents/) deletes my
API key and pay as you go there, VibeCloud withdraws the requests I raised
there ([Approvals](../approvals/)) and my git credential no longer clones
its repositories; a pending invite of mine lapses; where I hold neither
there is nothing to leave. VibeCloud then forgets each of my paired
computers and unpairs each of my message channels, push, Telegram and
email, as
[Approvals](../approvals/index.md#the-person-unpairs-a-channel-from-a-signed-in-session-and-a-pending-request-is-no-longer-sent-to-it-or-settled-from-it)
unpairs one, so nothing more is sent to me. Every device I am signed in on
is signed out, and an emailed link I asked for stops working. The vendor
login on my own computer stays mine to remove. A deleted account stays
deleted: it holds no seat, invite, passkey, paired computer or channel,
signed-in device or cloud-box login again. I delete it while signed in. On
screen this is Your account › Delete my account, confirmed by typing my email, and
with my passkey while Deletions is on my approval list (the default,
[Approvals](../approvals/)).

```quint
pure def deleteAccount(o: Org): Org =
  val left = if (seated(o.watched)) cleared(o.watched, o)
    else if (o.watched == Invited) { ...o, watched: Outsider, invitedAs: Outsider, inviteDays: 0, inviteForMe: false }
    else o
  { ...left, accountDeleted: true, passkeys: 0, pairedComputers: 0, channels: 0, boxLogins: 0,
    devices: 0, linkSent: false, linkMinutes: 0 }

pure def alwaysADeletedAccountHoldsNothing(o: Org): bool =
  o.passkeys >= 0 and o.pairedComputers >= 0 and
  (o.accountDeleted implies
    (not(seated(o.watched)) and o.watched != Invited and o.passkeys == 0 and o.pairedComputers == 0 and
     o.channels == 0 and o.boxLogins == 0 and o.devices == 0 and not(o.linkSent)))

pure def stepDeletingMyAccountEndsEverything(before: Org, via: str, after: Org): bool =
  (before.accountDeleted implies after.accountDeleted) and
  (via == "deleteAccount" implies
    (after.accountDeleted and not(seated(after.watched)) and after.watched != Invited and after.sessions == 0 and
     after.containers == 0 and after.boxes == 0 and after.passkeys == 0 and after.pairedComputers == 0 and
     after.channels == 0 and after.boxLogins == 0 and after.devices == 0 and not(after.linkSent) and
     not(clonesWithGit(after))))
```

### Deleting my account is refused while I am the last owner of an open organization

Close the organization first, or appoint another owner. Where I am the last
owner of organizations I alone am in, Delete my account offers to close them
and then delete my account as one confirmed step (Close the organization).
Nobody can restore an organization whose last owner has deleted their
account; it is purged after its 30 days. An account already deleted cannot be deleted again.

```quint
pure def canDeleteAccount(o: Org): bool = signedIn(o) and not(soleOwner(o))

pure def stepTheLastOwnerKeepsTheirAccount(before: Org, via: str, after: Org): bool =
  via == "deleteAccount" implies not(soleOwner(before))
```

### Deleting an account is recorded in each organization it left

```quint
pure def stepAccountDeletionIsRecorded(before: Org, via: str, after: Org): bool =
  (via == "deleteAccount" and seated(before.watched)) implies after.recorded == before.recorded + 1
```

### A member can delete their account

```quint
pure def sometimesMemberDeletedTheirAccount(o: Org): bool = o.accountDeleted and o.watched == Removed

pure val eval_witness_sometimesMemberDeletedTheirAccount =
  (("invite", Developer, true, Owner), ("signIn", GitHub, Owner), ("acceptInvite", Invited), ("deleteAccount", Owner))
```

### The last owner can delete their account once the organization is closed

```quint
pure def sometimesLastOwnerDeletedTheirAccount(o: Org): bool =
  o.accountDeleted and o.watched == Removed and o.phase != Active and o.owners == 0

pure val eval_witness_sometimesLastOwnerDeletedTheirAccount =
  (("invite", Owner, true, Owner), ("signIn", GitHub, Owner), ("acceptInvite", Invited), ("dismiss", Owner, Owner),
   ("closeOrganization", Owner), ("deleteAccount", Owner))
```

## Story: Suspend an organization

> As staff, I want to suspend an organization that abuses the service, so
> that it stops spending and nothing new starts for it until I reinstate it.

### Only staff suspend or reinstate an organization

```quint
pure def canSuspend(o: Org, by: Role): bool = by == Staff and not(o.suspended)
pure def suspend(o: Org, by: Role): Org =
  { ...o, suspended: true, sessions: 0, containers: 0, boxes: 0, recorded: o.recorded + 1 }

pure def canReinstate(o: Org, by: Role): bool = by == Staff and o.suspended
pure def reinstate(o: Org, by: Role): Org = { ...o, suspended: false, recorded: o.recorded + 1 }
```

### Suspending an organization stops its sessions, containers and cloud boxes, and nothing new starts until it is reinstated

Its production keeps serving its users and its data is kept. Its members can
still sign in, read, clone and pay (While suspended, members only read and pay),
and every screen of the organization says
"Suspended by VibeCloud. Contact support", which writes to
support@vibecloud.example. Suspension closes each working or waiting thread
as Close without merging does, keeping its branch; it shows "Stopped:
suspended" in Done. VibeCloud withdraws every pending request
([Approvals](../approvals/)): an approval is recorded as expired, once, and
a question ends unanswered. Its machines are asleep
([Containers](../containers/)). A live device session ends, recorded, and
stops being billed, and a build waiting for builds to resume is dropped as
"Stopped: suspended" ([Builds](../builds/)); a top-up while suspended starts
none of them. Suspension also drops what was waiting to start: a thread whose
checks failed stays ready for review with Try again, and a queued thread
waits for a member to start it ([Chat](../chat/)). Its client links let
nobody in, reading "This link has ended", until it is reinstated
([Review](../review/)). Reinstating it restarts nothing; its members start
what they need again.

```quint
pure def alwaysSuspendedRunsNothing(o: Org): bool =
  o.suspended implies (o.sessions == 0 and o.containers == 0 and o.boxes == 0)

pure def stepNothingStartsWhileSuspended(before: Org, after: Org): bool =
  before.suspended implies
    (after.sessions <= before.sessions and after.containers <= before.containers and after.boxes <= before.boxes)
```

### While suspended, members only read and pay

Members still see whatever of usage, invoices and Team › Activity their role
shows them, every member may still clone a project's repository, and an
Owner or a Billing member still tops up, turns automatic top-up on or off,
replaces the card and gets a refund: ManageCards stays open for those money
steps only. Every other change is refused until staff reinstate the
organization: deploys, rollbacks, database restores, workers, secrets,
domains, caps, applying or giving up a deal key ([Keys](../keys/)), machines
(Sleep now, Wake and Delete, where each machine's row says "Suspended by
VibeCloud"), project and organization settings, invites and every other
change to who is a member, renaming, closing and restoring the organization.
Nothing a Developer may do stays open but cloning. Each screen hides those controls and says "Read only while
suspended". A member who is not the last owner may still leave, and a
person may still delete their account: both concern only them.

```quint
pure def openWhileSuspended(permission: Permission): bool =
  permission == SeeUsage or permission == SeeInvoices or permission == ReadRecord or permission == ManageCards or
  permission == Clone

pure def changesTheOrganization(via: str): bool =
  via == "admit" or via == "invite" or via == "acceptInvite" or via == "cancelInvite" or
  via == "changeRole" or via == "remove" or via == "dismiss" or via == "renameOrganization" or
  via == "closeOrganization" or via == "restore"

pure def stepASuspendedOrganizationOnlyReadsAndPays(before: Org, via: str, after: Org): bool =
  before.suspended implies not(changesTheOrganization(via))

pure def lawNothingADeveloperDoesStaysOpenWhileSuspended(permission: Permission): bool =
  (openWhileSuspended(permission) and permission != Clone) implies not(may(Developer, permission))
```

### An organization can be suspended

```quint
pure def sometimesSuspended(o: Org): bool = o.suspended

pure val eval_witness_sometimesSuspended = ("suspend", Staff)
```

## Story: Answer a support question

> As staff, I want to open a read-only summary of an organization to answer
> its question, so that I can help without changing anything, and its owners see
> that I looked.

### Staff open an organization only in a read-only support view, and every opening is recorded

The summary shows the organization's plan, builders, machines awake, the
month's bill, its projects with their spend, and its last 5 Activity
entries. No thread, PRD, secret, Billing or Team page opens from it. Opening
it changes nothing in the organization but adding one entry to
Team › Activity, under Staff: "VibeCloud support opened <organization>
read-only". Only staff open it, and not once the
organization is purged.

```quint
pure def canOpenSupportView(o: Org, by: Role): bool = by == Staff and o.phase != Purged
pure def openSupportView(o: Org, by: Role): Org = { ...o, recorded: o.recorded + 1 }

pure def stepTheSupportViewOnlyAddsItsEntry(before: Org, via: str, after: Org): bool =
  via == "openSupportView" implies after == { ...before, recorded: before.recorded + 1 }
```

### Staff can open the support view

```quint
pure def sometimesStaffLooked(o: Org): bool =
  o.recorded == 1 and not(o.suspended) and o.watched == Outsider and
  o.owners == 1 and o.admins == 0 and o.developers == 0 and o.billers == 0

pure val eval_witness_sometimesStaffLooked = ("openSupportView", Staff)
```
