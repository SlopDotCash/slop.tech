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
Google and Email me a link, and Your account › Sign-in › Signed in, which lists
each device with Sign out, and Sign out other devices once there are two.
Leaving a page during the first session check does not interrupt sign-in for
another page. Concurrent requests share initialization and a later request
can retry after a failed start. A plain session check without credentials or
an account selection returns signed out without waiting for the database.
Its answer stays out of caches. If the service cannot verify a credential,
show the retry option and keep the draft and attachments until it can.
While the sign-in page itself loads, offer a way to reload the same address
with the saved draft and attachments intact.
Opening the provider leaves the sign-in form waiting for that provider.
The browser checks for a new session only on its return. If the redirect
fails, the person can try again with the same draft. A declined provider
request or expired email link returns to the same invitation, consent
request, approval or project. Show how to retry and remove the provider's
error fields before interpreting the destination.

Sign in offers Sign up for a first visit. A person can type their email
while the session is being checked. Only the selected sign-in method shows
progress, and the others wait for it. Opening GitHub or Google hands off
sign-in without claiming success or failure before the person comes back.
If the email link opens another tab, the original tab can resume the session.

An action in a signed-in workspace belongs to the person who opened it.
If another tab signs in as someone else, reject the original action and
refresh the session even when both people belong to the same organization.
This includes opening source history, comparing versions and starting a
GitHub connection. Never retry the action as the replacement user.
Recheck the account when a window regains focus, even if it stayed visible.
When someone approves or denies a terminal sign-in, the server must check
that the decision comes from the person who reviewed the device code.
Clients visiting a review link continue to use their own visitor permission.
Pin each page of workspace results and each reconnected live feed to the
account that opened it. Only that person can see their pending projects.

Pages keep a heading for the destination while code loads or access is checked. Billing,
Team, Settings, Publish and Staff load their own screens on first visit.
A failed download offers a reload at the same destination. Moving
between projects in one organization keeps its navigation and membership
live. Show an empty project list only after it loads, and offer a retry if
it cannot load.

An agent on a computer signs in by a device code instead
([Handoff](../handoff/index.md#sign-in-from-a-terminal-shows-a-device-code-and-only-the-person-confirms-it)).

### The first sign-in by GitHub, Google or an emailed link makes the account, and every later one signs in to it

The doors are a passkey, GitHub, Google and an emailed link. The
first sign-in by GitHub, Google or an emailed link makes the person's
account and gives it a verified email: the address the emailed link was
opened from, or the verified address GitHub or Google gives. GitHub can
confirm a private primary address. Before creating or linking an account
or starting another provider session, check the verified address in the
current callback. For an existing account it must match the account email
ignoring case. A different or unverified address leaves the account and
its organizations untouched. A legacy account without a verified address
must verify with a fresh email link before a provider can sign in. A passkey
never makes an account: it signs in only to an account that holds one, and a
passkey no account holds is refused with "No account uses this passkey. Use
GitHub, Google or email". Every later sign-in, by any door, opens that
same account on one more device and changes nothing else: no second account,
no passkey, no entry in the record. A deleted account is never signed in to
again: a sign-in by GitHub, Google or an emailed link whose identity
belonged to a deleted account makes a new, empty account, which the model
counts as another person. Nothing of the deleted one carries over to it, no
seat, passkey, paired computer or signed-in device, and its first
organization gets no trial, because [Billing](../billing/) grants the trial
once per verified email. Only a person whose account is made holds a seat, a passkey, a paired
computer or a signed-in device.

```quint
pure def signedIn(o: Org): bool = o.hasAccount and not(o.accountDeleted) and o.devices > 0

pure def canSignIn(o: Org, door: Door): bool = not(o.accountDeleted) and (door == Passkey implies o.passkeys > 0)
pure def signIn(o: Org, door: Door): Org = { ...o, hasAccount: true, devices: o.devices + 1 }

pure def stepSigningInOpensTheOneAccount(before: Org, via: str, after: Org): bool =
  (via == "signIn" implies after == { ...before, hasAccount: true, devices: before.devices + 1 }) and
  (via == "signInByLink" implies
    after == { ...before, hasAccount: true, devices: before.devices + 1, linkSent: false, linkMinutes: 0 })

pure def alwaysOnlyAnAccountHoldsAnything(o: Org): bool =
  o.devices >= 0 and
  ((seated(o.watched) or o.passkeys > 0 or o.pairedComputers > 0 or o.devices > 0) implies o.hasAccount)

pure def alwaysAPasskeyNeverMakesTheAccount(o: Org): bool = canSignIn(o, Passkey) implies o.hasAccount
```

### An emailed link signs in once, and only within 15 minutes of being sent

Email me a link sends a link to the address typed. If the sign-in service
requires human verification, requesting a link completes that check in
the same form before sending. A failed check sends nothing and leaves
the address, draft and destination intact. Trying again uses a fresh
proof. Other sign-in methods do not depend on this check.

The link signs in once, on the
device that opens it, and then stops working; a link not opened within 15
minutes has expired and signs nobody in. When the provider includes
the expiration instant, use the last millisecond before the 15-minute
cutoff. Asking again sends a new link, and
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
  (via == "remove" or via == "adminRemove" or via == "changeRole" or via == "adminChangeRole" or
   via == "confirmMembership" or via == "suspend") implies after.devices == before.devices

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

### A signed-in person forgets one of their paired computers, and that changes nothing else here

On screen this is Forget this computer under Agents › Computers. Only the
person forgets their own computer, signed in, and [Handoff](../handoff/)
refuses it while a turn runs on that computer and says what becomes of the
threads it drove. Forgetting unpairs it, so it signs in again only by a new
device code. It changes nothing else here and adds no entry to the record:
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

Signing up with GitHub, Google or email gives no passkey. A person
without one who reaches a step that needs their passkey is first offered
"Add a passkey to approve this", the browser's own prompt; once it is added,
the step goes on. They add it while signed in with a verified email address.
An older session without a verified email cannot start or finish adding a
passkey. After the first passkey, the
sign-in service requires proof from one of their existing passkeys within
the last five minutes to add another. Adding a passkey changes nothing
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
The sign-in service requires the same recent proof as adding another
passkey. A removal applies only to the account and sign-in that opened
the confirmation. When the five minutes run out, close any open
confirmation and ask the person to verify again, even if they never left
the page. This creates no workspace approval. The remaining passkeys
still sign in and approve.
Only deleting the account takes away the last passkey.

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
member. The watched person starts as an outsider, then takes the initial
Owner seat as founder or accepts an invitation, and is removed after leaving.
Their invite goes to their verified email or to another address. The counts
include them while they are a member, and no count is negative. A reviewer
comments without an account, so none is counted and the watched person is
never one. Only an invite that is
cancelled, expires, or lapses when the invited person deletes their account
makes someone an outsider again. Whoever acts is known
by their role; VibeCloud's staff act as Staff and hold no seat.

The organization is open (active), closed (Deleted) or purged, may be
suspended, and counts the entries in its record. What runs for the watched person is their
sessions (an agent's or a browser's work, not their sign-in), containers and
cloud boxes. Their account, once their first sign-in makes it, holds their
passkeys, their computers paired with VibeCloud, and their cloud-box logins:
the subscription logins VibeCloud holds inside their cloud boxes. A vendor
login on their own computer is theirs and not VibeCloud's. They are signed
in on some number of devices, may have an emailed sign-in link waiting, and
the account may be deleted.

```quint
type Role = Owner | Admin | Developer | Billing | Reviewer | Invited | Outsider | Removed | Staff
type Permission = DeleteOrganization | ManageMembers | ManageSecrets | ManageDomains | ApproveProduction
  | DeleteProject | Build | Preview | RequestProduction | SeeUsage | ManageCards | SeeInvoices | SetCaps
  | Comment | ReadRecord | RenameOrganization | Clone
type Resource = Session | Container | CloudBox
type Door = Passkey | GitHub | Google
type Phase = Active | Deleted | Purged
type Org = {
  owners: int, admins: int, developers: int, billers: int,
  watched: Role, invitedAs: Role, inviteDays: int, inviteForMe: bool, sessions: int, containers: int, boxes: int,
  phase: Phase, daysDeleted: int, finalInvoice: bool, balanceRefunded: bool, suspended: bool, recorded: int,
  recordExports: int, dormantDays: int, dormancyNoticed: bool, noticeDays: int, closedDormant: bool,
  hasAccount: bool, devices: int, linkSent: bool, linkMinutes: int,
  passkeys: int, pairedComputers: int, boxLogins: int, accountDeleted: bool
}

pure val initial: Org = {
  owners: 1, admins: 0, developers: 0, billers: 0,
  watched: Outsider, invitedAs: Outsider, inviteDays: 0, inviteForMe: false, sessions: 0, containers: 0, boxes: 0,
  phase: Active, daysDeleted: 0, finalInvoice: false, balanceRefunded: false, suspended: false, recorded: 0,
  recordExports: 0, dormantDays: 0, dormancyNoticed: false, noticeDays: 0, closedDormant: false,
  hasAccount: false, devices: 0, linkSent: false, linkMinutes: 0,
  passkeys: 0, pairedComputers: 0, boxLogins: 0, accountDeleted: false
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

### The signed-in founder takes the initial Owner seat once

When the control plane confirms a new organization and its signed-in founder,
it fills that person's initial identity with the Owner role, an existing
account and one signed-in device. The organization already has one Owner seat.
Only the trusted Staff delivery can establish the founder, and only from the
initial identity.

```quint
pure def canFoundOrganization(o: Org, by: Role): bool = by == Staff and o == initial
pure def foundOrganization(o: Org, by: Role): Org =
  { ...o, watched: Owner, hasAccount: true, devices: 1 }

pure def stepFoundersTakeTheInitialOwnerSeat(before: Org, via: str, after: Org): bool =
  via == "foundOrganization" implies
    before == initial and after == { ...before, watched: Owner, hasAccount: true, devices: 1 }
```

### Each role may do what its row of the permission table says, and nothing else

The permission table is the role table in the
[PRD, Identity and teams](../product/prd.md#identity-and-teams); `may` below
is its rows. An Owner may do everything, and only an Owner closes or renames
the organization. A Reviewer only comments. Someone who is not in the table, an invited person
who has not accepted, a removed member or staff included, holds none of
these permissions. A browser session must have a verified address to
manage the organization or act as staff, including when a staff account
is identified by its person ID. The control plane confirms the founder and the verified
roster as Staff. Staff also act as "Suspend an organization", "Answer a
support question" and [Keys](../keys/index.md#story-issue-and-revoke-keys)'
"Issue and revoke keys" say. A Developer builds, opens previews and asks for
production. An Admin may do everything a Developer may, runs the
team (members, secrets, domains, production approvals and deleting a
project), reads the organization's Activity and sees usage and invoices. A
Billing member sees usage and
invoices and moves money and limits (cards and caps), and opens no preview.
Preview is the power to open a thread's preview, in the web app or from an
agent, so only an Owner, an Admin or a Developer holds it. When a member loses
Preview, invalidate their open previews. Every minute, retry pending changes
without waiting for anyone to sign in. Keep a failed change behind the others
so it cannot block another organization. A successful retry clears only the
membership change it covered. Comment is the share
link's power: a Reviewer uses it, and no member's screen offers it. SeeUsage
is the power to see what things cost: the Meter and every money figure need
it, with two exceptions. A builder sees the monthly fee quoted before they
accept it, and sees their own keys on [Agents](../agents/), where they see any usage
their provider reports and manage limits with that provider. Beside its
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
member; an Admin cannot. A cap here is the organization's or a project's; the
monthly limit a builder sets on their own key is theirs to set
([Agents](../agents/)). Nothing a Developer may do can a Billing member do,
but clone a project's repository, which every member may.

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

Whoever gives a seat must hold their own role in this organization. Show
an invite to its recipient only while it is unexpired and the inviter can
still grant the offered role. Rejoining an organization does not revive
invites sent during an earlier membership. The watched person is
invited, also back after removal, and takes the seat when
they accept, which they do signed in: an invitee without an account makes it
by signing in first. Only an account whose verified email is the invited
address may Join. If the address differs, the page shows only the signed-in
address and Sign out. It keeps the invited address private and offers no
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
  by == Owner and o.owners > 0 and o.phase == Active and not(o.suspended) and seated(role)
pure def admit(o: Org, role: Role, by: Role): Org =
  val joined = adjust(role, 1, o)
  { ...joined, recorded: o.recorded + 1 }

pure def canAdminAdmit(o: Org, role: Role, by: Role): bool =
  by == Admin and o.admins > 0 and o.phase == Active and not(o.suspended) and seated(role) and role != Owner
pure def adminAdmit(o: Org, role: Role, by: Role): Org =
  val joined = adjust(role, 1, o)
  { ...joined, recorded: o.recorded + 1 }

pure def canInvite(o: Org, role: Role, forMe: bool, by: Role): bool =
  by == Owner and o.owners > 0 and o.phase == Active and not(o.suspended) and not(o.accountDeleted) and
  (o.watched == Outsider or o.watched == Removed) and seated(role)
pure def invite(o: Org, role: Role, forMe: bool, by: Role): Org =
  { ...o, watched: Invited, invitedAs: role, inviteDays: 0, inviteForMe: forMe, recorded: o.recorded + 1 }

pure def canAdminInvite(o: Org, role: Role, forMe: bool, by: Role): bool =
  by == Admin and o.admins > 0 and o.phase == Active and not(o.suspended) and not(o.accountDeleted) and
  (o.watched == Outsider or o.watched == Removed) and seated(role) and role != Owner
pure def adminInvite(o: Org, role: Role, forMe: bool, by: Role): Org =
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

### Only the control plane confirms a person's role from the verified roster

After an acceptance, role change, removal or rejoin, the server checks the
revision of the organization's D1 roster and delivers the person's role and
all four active seat counts together as Staff. A confirmation requires a
valid person ID. It cannot replace the shared organization record. A repair
uses the same path. Every minute the server revisits pending organizations
in turn, even if nobody signs in. A failure in one organization does not
hold up the others. Keep a change pending until both Identity and Billing
confirm its revision. A late confirmation cannot clear a newer change.
Pending invites and builder upgrades awaiting approval
or payment confer no seat. [Billing](../billing/) receives the totals directly
from that roster.

Only an open, unsuspended organization accepts a confirmation. A seated
person already has an account and must appear in their role's count. A
deleted account stays deleted. Confirmation clears any stale invitation
without signing anyone in or out. Losing builder access ends all running
work and cloud-box logins. Repeating the same confirmation changes nothing.

```quint
pure val ownersValues = Set(0, 1, 2)
pure val adminsValues = Set(0, 1)
pure val developersValues = Set(0, 1)
pure val billersValues = Set(0, 1)

pure def canConfirmMembership(o: Org, role: Role, owners: int, admins: int, developers: int, billers: int, by: Role): bool =
  by == Staff and o.phase == Active and not(o.suspended) and not(o.accountDeleted) and
  (seated(role) or role == Removed) and owners > 0 and
  alwaysWatchedMemberIsCounted(confirmMembership(o, role, owners, admins, developers, billers, by))

pure def confirmMembership(o: Org, role: Role, owners: int, admins: int, developers: int, billers: int, by: Role): Org =
  val roster = { ...o, watched: role, owners: owners, admins: admins, developers: developers, billers: billers,
    hasAccount: o.hasAccount or seated(role), invitedAs: Outsider, inviteDays: 0, inviteForMe: false,
    recorded: if (o.watched == role) o.recorded else o.recorded + 1 }
  if (builds(role)) roster
  else { ...roster, sessions: 0, containers: 0, boxes: 0, boxLogins: 0 }

pure def lawOnlyStaffConfirmMembership(o: Org, role: Role, owners: int, admins: int, developers: int, billers: int, by: Role): bool = {
  val after = confirmMembership(o, role, owners, admins, developers, billers, by)
  canConfirmMembership(o, role, owners, admins, developers, billers, by) implies
    (by == Staff and o.phase == Active and not(o.suspended) and not(o.accountDeleted) and
     (seated(role) or role == Removed) and after.watched == role and
     after.owners == owners and after.admins == admins and after.developers == developers and after.billers == billers)
}

pure def stepConfirmedMembershipCanBeReplayed(before: Org, via: str, after: Org): bool =
  via == "confirmMembership" implies
    (canConfirmMembership(after, after.watched, after.owners, after.admins, after.developers, after.billers, Staff) and
     after == confirmMembership(after, after.watched, after.owners, after.admins, after.developers, after.billers, Staff))

pure val eval_witness_canConfirmMembership = (
  ("foundOrganization", Staff), ("confirmMembership", Removed, 1, 0, 0, 0, Staff),
  ("confirmMembership", Developer, 1, 0, 1, 0, Staff), ("confirmMembership", Developer, 1, 0, 1, 0, Staff))
```

### An invited person holds no seat and is not billed until they accept

An invite counts toward no role. The invited person cannot be the last
owner. Accepting grants the invited role. Pro and Business share points
across the workspace. On a legacy per-builder agreement, accepting an
invite does not purchase an extra seat.

```quint
pure def sameSeats(a: Org, b: Org): bool =
  a.owners == b.owners and a.admins == b.admins and a.developers == b.developers and a.billers == b.billers

pure def alwaysAPendingInviteIsForASeat(o: Org): bool =
  o.inviteDays >= 0 and (o.watched == Invited iff seated(o.invitedAs)) and
  (o.watched != Invited implies (o.inviteDays == 0 and not(o.inviteForMe)))

pure def stepAnInviteHoldsNoSeatUntilAccepted(before: Org, via: str, after: Org): bool =
  (via == "invite" or via == "adminInvite" or via == "cancelInvite" or via == "adminCancelInvite" or via == "ageInvite" or via == "expireInvite") implies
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
  by == Owner and o.owners > 0 and o.watched == Invited and not(o.suspended)
pure def cancelInvite(o: Org, by: Role): Org =
  { ...o, watched: Outsider, invitedAs: Outsider, inviteDays: 0, inviteForMe: false, recorded: o.recorded + 1 }

pure def canAdminCancelInvite(o: Org, by: Role): bool =
  by == Admin and o.admins > 0 and o.watched == Invited and not(o.suspended)
pure def adminCancelInvite(o: Org, by: Role): Org =
  { ...o, watched: Outsider, invitedAs: Outsider, inviteDays: 0, inviteForMe: false, recorded: o.recorded + 1 }

pure val eval_witness_canCancelInvite = (("invite", Developer, true, Owner), ("cancelInvite", Owner))
pure val eval_witness_canAdminCancelInvite = (("admit", Admin, Owner), ("invite", Developer, true, Owner), ("adminCancelInvite", Admin))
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

Not in an organization that is not open or is suspended. A member moved to a role that does
not build loses what was running for them and the logins in their cloud
boxes, and [Agents](../agents/) deletes their keys there, their own API key
and provider-managed keys.

```quint
pure def soleOwner(o: Org): bool = o.phase == Active and o.watched == Owner and o.owners == 1

pure def canChangeRole(o: Org, role: Role, by: Role): bool =
  by == Owner and o.owners > 0 and o.phase == Active and not(o.suspended) and seated(o.watched) and seated(role) and
  role != o.watched and not(soleOwner(o))
pure def changeRole(o: Org, role: Role, by: Role): Org =
  val vacated = adjust(o.watched, -1, o)
  val filled = adjust(role, 1, vacated)
  if (builds(role)) { ...filled, watched: role, recorded: o.recorded + 1 }
  else { ...filled, watched: role, recorded: o.recorded + 1, sessions: 0, containers: 0, boxes: 0, boxLogins: 0 }

pure def canAdminChangeRole(o: Org, role: Role, by: Role): bool =
  by == Admin and o.admins > 0 and o.phase == Active and not(o.suspended) and seated(o.watched) and seated(role) and
  role != o.watched and role != Owner and o.watched != Owner
pure def adminChangeRole(o: Org, role: Role, by: Role): Org =
  val vacated = adjust(o.watched, -1, o)
  val filled = adjust(role, 1, vacated)
  if (builds(role)) { ...filled, watched: role, recorded: o.recorded + 1 }
  else { ...filled, watched: role, recorded: o.recorded + 1, sessions: 0, containers: 0, boxes: 0, boxLogins: 0 }
```

### An open organization always has an owner: its last one cannot leave or be demoted

Closing or purging the organization releases its last owner, who may then
delete their account. If a person's local record still shows them as sole
Owner after a handover, only a verified roster showing another remaining
Owner can reconcile that record. No membership command may remove the last
Owner. A remaining Owner must have verified their email to manage the
organization. Check this both when reviewing ownership and when writing a
departure, removal or demotion, so simultaneous changes cannot leave the
organization without a verified Owner.

```quint
pure def alwaysHasAnOwner(o: Org): bool = o.phase == Active implies o.owners >= 1

pure def stepLastOwnerStays(before: Org, via: str, after: Org): bool =
  (soleOwner(before) and after.watched != Owner) implies
    (via == "confirmMembership" and after.phase == Active and others(Owner, after) > 0)
```

### An organization is named by its maker, and only an Owner renames it

The first organization starts with an editable name based on its creator.
For theo.park@example.com the suggestion is "Theo Park". If two workspaces
share a name, include their unique identifiers in the chooser and show
which workspace a payment or settings change affects. Use the workspace
ID for the action and the original name for typed confirmation. A later one asks for its name in the
New organization dialog, one field prefilled "<First>'s organization". An
Owner renames it from Team, beside its name, and the new name shows in the
organization switcher, the top bar and Activity. Renaming changes nothing
but adding one entry to Team › Activity, under Organization. Not in an
organization that is not open or is suspended.

```quint
pure def canRenameOrganization(o: Org, by: Role): bool =
  by == Owner and o.owners > 0 and o.phase == Active and not(o.suspended)
pure def renameOrganization(o: Org, by: Role): Org = { ...o, recorded: o.recorded + 1 }

pure def lawOnlyAnOwnerRenamesTheOrganization(role: Role): bool =
  may(role, RenameOrganization) iff (role == Owner)

pure def stepRenamingOnlyAddsItsEntry(before: Org, via: str, after: Org): bool =
  via == "renameOrganization" implies after == { ...before, recorded: before.recorded + 1 }
```

### Every membership change, rename and staff action is recorded once, and only an Owner or an Admin reads the record

On screen the record is Team › Activity. Each entry says who, when and from
which channel. Keep the last 12 calendar months in UTC. Include both the
cutoff and the server read time. Exclude older and future entries before
paging or selecting the last five for support. On February 29 the cutoff
stays at the start of March 1 of the previous year. Use the occurrence
time supplied with the event even if it reaches the list later.
Keep the channel of the original action when someone retries from a
different channel. Show that channel beside the actor and include it in
the export. If an older entry has no channel, leave it unknown. Show
which project a thread belongs to even when two threads share a title.

This window applies to what people can read and export. Older entries
remain recorded for audit, retry detection and routing questions to a
thread’s original owner. The record covers the following actions.

- Members: an invite, its acceptance or cancellation, a role change, a
  removal, a leaving and the account deletion of a member, written here. An
  invite that expires adds no entry.
- Organization: a rename, written here.
- Projects and chat: project creation and changes to shared threads,
  including goals, merge settings and requests, recorded once by
  [Delivery](../delivery/).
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
entry, and nothing else adds one. Confirmation records a change to the
watched person's role once. Refreshing counts or replaying the same role
adds no entry. Nothing ever takes an entry away.

For suspension and reinstatement the customer sees Slop staff, the action
and its time. The entry belongs to the organization as a whole. It never
contains the staff member's login, a private reason or a project. Delivering
the same change again creates no second entry.

```quint
pure val activityMonths = 12

pure def recordedEvent(via: str): bool =
  via == "admit" or via == "adminAdmit" or via == "invite" or via == "adminInvite" or via == "acceptInvite" or
  via == "cancelInvite" or via == "adminCancelInvite" or via == "changeRole" or via == "adminChangeRole" or
  via == "remove" or via == "adminRemove" or via == "leave" or via == "dismiss" or via == "adminDismiss" or
  via == "suspend" or via == "reinstate" or via == "openSupportView" or via == "renameOrganization"

pure def addsToTheRecord(before: Org, via: str, after: Org): bool =
  recordedEvent(via) or (via == "deleteAccount" and seated(before.watched)) or
  (via == "confirmMembership" and before.watched != after.watched)

pure def stepEveryMembershipChangeIsRecorded(before: Org, via: str, after: Org): bool =
  if (addsToTheRecord(before, via, after)) after.recorded == before.recorded + 1 else after.recorded == before.recorded

pure def lawOnlyOwnersAndAdminsReadTheRecord(role: Role): bool = may(role, ReadRecord) iff runsTheTeam(role)
```

### A team can have someone in every role

```quint
pure def sometimesEveryRoleFilled(o: Org): bool = o.admins > 0 and o.developers > 0 and o.billers > 0

pure val eval_witness_sometimesEveryRoleFilled =
  (("admit", Admin, Owner), ("adminAdmit", Developer, Admin), ("adminAdmit", Billing, Admin))
```

## Story: Remove someone completely

> As an owner or admin, I want removing a member to end everything running
> for them at once, so that nobody keeps access through a session or a box
> left behind.

### Only an Owner, an Admin or a Developer has sessions, containers, cloud boxes and cloud-box logins

These roles can build within the workspace plan. A Billing member runs
nothing. Starting a session, container or box clears any inactivity notice
and restarts the count of dormant days at zero.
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
  val awake = clearDormancy(o)
  if (resource == Session) { ...awake, sessions: o.sessions + 1 }
  else if (resource == Container) { ...awake, containers: o.containers + 1 }
  else { ...awake, boxes: o.boxes + 1 }

pure def canStop(o: Org, resource: Resource): bool = running(resource, o) > 0
pure def stop(o: Org, resource: Resource): Org =
  if (resource == Session) { ...o, sessions: o.sessions - 1 }
  else if (resource == Container) { ...o, containers: o.containers - 1 }
  else { ...o, boxes: o.boxes - 1 }

pure def canSignInInBox(o: Org): bool = builds(o.watched) and o.boxes > 0
pure def signInInBox(o: Org): Org = { ...o, boxLogins: o.boxLogins + 1 }

pure val eval_witness_canSignInInBox =
  (("foundOrganization", Staff), ("start", CloudBox, Owner), ("signInInBox", Owner))

pure val eval_witness_canStop =
  (("foundOrganization", Staff), ("start", Container, Owner), ("stop", Container, Owner))

pure def alwaysOnlyBuildersRunAnything(o: Org): bool =
  o.sessions >= 0 and o.containers >= 0 and o.boxes >= 0 and o.boxLogins >= 0 and
  (not(builds(o.watched)) implies (o.sessions == 0 and o.containers == 0 and o.boxes == 0 and o.boxLogins == 0))
```

### Only an Owner or an Admin removes a member, only an Owner removes an Owner, and anyone but the last owner may leave

Another member is dismissed, or the watched one is removed or leaves. Not in
an organization that is not open. While it is suspended nobody is removed or
dismissed, but a member may still leave. On screen, leaving takes them to
Projects in their next open organization, or signs them out when they have
none. Show the sole owner why they cannot leave and link to Team to
appoint another owner. If they are also the only member, explain that they
can close the organization there. When an Owner chooses Leave, refresh
ownership before asking for confirmation. If the check is unavailable,
offer a retry and keep the membership. The server checks again on leave.
Leaving, signing out and disconnecting agents do not delete the account.

```quint
pure def cleared(role: Role, o: Org): Org =
  val vacated = adjust(role, -1, o)
  { ...vacated, watched: Removed, sessions: 0, containers: 0, boxes: 0, boxLogins: 0, recorded: o.recorded + 1 }

pure def canRemove(o: Org, by: Role): bool =
  by == Owner and o.owners > 0 and o.phase == Active and not(o.suspended) and seated(o.watched) and not(soleOwner(o))
pure def remove(o: Org, by: Role): Org = cleared(o.watched, o)

pure def canAdminRemove(o: Org, by: Role): bool =
  by == Admin and o.admins > 0 and o.phase == Active and not(o.suspended) and seated(o.watched) and o.watched != Owner
pure def adminRemove(o: Org, by: Role): Org = cleared(o.watched, o)

pure def canLeave(o: Org): bool = o.phase == Active and seated(o.watched) and not(soleOwner(o))
pure def leave(o: Org): Org = cleared(o.watched, o)

pure def others(role: Role, o: Org): int = headcount(role, o) - (if (o.watched == role) 1 else 0)

pure def canDismiss(o: Org, role: Role, by: Role): bool =
  by == Owner and o.owners > 0 and o.phase == Active and not(o.suspended) and others(role, o) > 0 and (role != Owner or o.owners > 1)
pure def dismiss(o: Org, role: Role, by: Role): Org =
  val vacated = adjust(role, -1, o)
  { ...vacated, recorded: o.recorded + 1 }

pure def canAdminDismiss(o: Org, role: Role, by: Role): bool =
  by == Admin and o.admins > 0 and o.phase == Active and not(o.suspended) and others(role, o) > 0 and role != Owner
pure def adminDismiss(o: Org, role: Role, by: Role): Org =
  val vacated = adjust(role, -1, o)
  { ...vacated, recorded: o.recorded + 1 }
```

### Removing a member ends their sessions, containers, cloud boxes and cloud-box logins at once

Removal first stops the member's running turns, so no login is deleted
under a running turn. Each of their threads keeps its branch, with its
uncommitted work as a commit, and waits for the remaining builders, who can
continue it on their own account. A question on such a thread shows to every
builder until one continues the thread; that builder then answers it and
becomes the person the thread waits on
([Chat](../chat/index.md#story-decide-what-waits-on-me)). The requests the
member raised themselves, such as Ask for production, expire and are
recorded as expired ([Approvals](../approvals/)). Removal also deletes their
API key and provider-managed keys there ([Agents](../agents/)), and their git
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
for an Owner while its data is kept, and offers New organization, Your
account and Sign out. Your account shows the signed-in email and lets me
review devices and agent access without reopening or creating an organization.
The model calls a closed organization Deleted, and one past its 30 days Purged.

### Only an Owner closes or restores the organization

Neither is possible while the organization is suspended. An Owner restores
it only while its data is still kept. The workspace record sends its
decision to every registered project in that organization, including
projects without a production address. A change on a member record
cannot delete or restore projects. Delivery retries after an interruption
and resumes after a restart. The sequence of decisions determines
their order even when they share a timestamp. An accepted restore
protects a project's data while delivery is pending, even beyond day 30.
Restoring brings
back, whole, every project that closing it deleted, and no other
([Projects](../projects/index.md#closing-the-organization-deletes-each-of-its-projects-at-once-and-each-is-kept-30-days-as-any-deleted-project-is)).
Restoring undoes a change, so it is not on the approval list and asks for no
passkey. Closing ends a pending invite, as expiry does and with no entry in
the record, and restoring brings none back.

```quint
pure def canCloseOrganization(o: Org, by: Role): bool =
  by == Owner and o.owners > 0 and o.phase == Active and not(o.suspended)
pure def closeOrganization(o: Org, by: Role): Org =
  val closed = { ...o, phase: Deleted, daysDeleted: 0, sessions: 0, containers: 0, boxes: 0, closedDormant: false }
  if (o.watched == Invited) { ...closed, watched: Outsider, invitedAs: Outsider, inviteDays: 0, inviteForMe: false }
  else closed

pure def stepClosingEndsAPendingInvite(before: Org, via: str, after: Org): bool =
  via == "closeOrganization" implies after.watched != Invited

pure def canRestore(o: Org, by: Role): bool =
  by == Owner and o.owners > 0 and o.phase == Deleted and not(o.suspended) and o.daysDeleted < retentionDays
pure def restore(o: Org, by: Role): Org = clearDormancy({ ...o, phase: Active, closedDormant: false })

pure def stepOwnerControlsClosure(before: Org, via: str, after: Org): bool =
  (via == "closeOrganization" or via == "restore") implies not(after.closedDormant)
```

### Closing the organization stops everything it runs

A closed or purged organization runs no session, container or cloud box.

```quint
pure def alwaysAClosedOrganizationRunsNothing(o: Org): bool =
  o.phase != Active implies (o.sessions == 0 and o.containers == 0 and o.boxes == 0)
```

### A closed organization is purged after 30 days, with a final invoice and its paid balance refunded

Its data is kept 30 days and can be restored in that time. Only then is it
purged, with the logins in its cloud boxes. When it is purged, a final invoice
is sent and its paid balance, if any, goes back to its card with that invoice
([Billing](../billing/)); never before, so a restored organization keeps its
balance. A purged organization stays purged.

The workspace's persisted retention timer counts complete 24-hour periods
since the owner closed it, including across restarts. A purge sweep can
check whether the time is up. It cannot add days, shorten the restore
window or trigger a refund before 30 days have elapsed. Only the
workspace record can authorize that purge. A member record cannot start
the retention timer or refund the workspace. A legacy automatic closure
without verified notice must be held for review. Restoring the workspace
or closing it explicitly clears the automatic closure marker.
Only an accepted workspace purge with the original owner's closure on
record confirms the deadline to projects. Send that confirmation to
each project, including a late registration or a project that missed
the closure. A missing receipt cannot authorize erasure.

```quint
pure val retentionDays = 30
pure val daysValues = Set(1, 10, 30, 365)

pure def ownerClosed(o: Org): bool = o.phase == Deleted and not(o.closedDormant)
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

### Deleting my account leaves every organization, deletes my passkeys and cloud-box logins, and unpairs my computers

In an organization where I hold a seat I leave it, as if I had left, so my
sessions, containers and cloud boxes end, [Agents](../agents/) deletes my API
key and provider-managed keys there, and my git credential no longer clones its
repositories; a pending invite of mine lapses;
where I hold neither there is nothing to leave. Every device I am signed in
on is signed out, and an emailed link I asked for stops working. The vendor
login on my own computer stays mine to remove. A deleted account stays
deleted: it holds no seat, invite, passkey, paired computer, signed-in
device or cloud-box login again. I delete it while signed in. On screen
this is Your account › Delete my account, confirmed by typing my email, and
with my passkey while Deletions is on my approval list (the default,
[Approvals](../approvals/)). A provider deleting its own account cannot
confirm deletion here. The hosted service accepts no Apple notifications
or forwarded Apple events because it has no Apple sign-in. In the standalone
identity service only a signed consent revocation can sign out, once per
event. Email changes do neither.

```quint
pure def deleteAccount(o: Org): Org =
  val left = if (seated(o.watched)) cleared(o.watched, o)
    else if (o.watched == Invited) { ...o, watched: Outsider, invitedAs: Outsider, inviteDays: 0, inviteForMe: false }
    else o
  { ...left, accountDeleted: true, passkeys: 0, pairedComputers: 0, boxLogins: 0,
    devices: 0, linkSent: false, linkMinutes: 0 }

pure def alwaysADeletedAccountHoldsNothing(o: Org): bool =
  o.passkeys >= 0 and o.pairedComputers >= 0 and
  (o.accountDeleted implies
    (not(seated(o.watched)) and o.watched != Invited and o.passkeys == 0 and o.pairedComputers == 0 and
     o.boxLogins == 0 and o.devices == 0 and not(o.linkSent)))

pure def stepDeletingMyAccountEndsEverything(before: Org, via: str, after: Org): bool =
  (before.accountDeleted implies after.accountDeleted) and
  (via == "deleteAccount" implies
    (after.accountDeleted and not(seated(after.watched)) and after.watched != Invited and after.sessions == 0 and
     after.containers == 0 and after.boxes == 0 and after.passkeys == 0 and after.pairedComputers == 0 and
     after.boxLogins == 0 and after.devices == 0 and not(after.linkSent) and not(clonesWithGit(after))))
```

### Deleting my account is refused while I am the last owner of an open organization

Your account lists the open organizations where I am the only verified
Owner. I must first close each of these organizations or appoint another
verified Owner. If an organization is suspended, it must be reinstated
before I can transfer ownership or close it. Where I am the last owner of
organizations I alone am in, Delete my account offers to close them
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

Only an active organization can be suspended or reinstated.
Staff change access in the organization directory, separately from the
read-only support view. Show the action only for a known suspension
status. Confirm the organization by typing its current name and choosing
the explicit action. The server checks the same-origin staff session,
the current organization ID and name, and the active organization’s
current suspension status before sending the matching command. A stale
choice, missing identity or uncertain result calls for a fresh directory
read. Never turn a repeat request into the opposite action.

```quint
pure def canSuspend(o: Org, by: Role): bool = by == Staff and o.phase == Active and not(o.suspended)
pure def suspend(o: Org, by: Role): Org =
  { ...o, suspended: true, sessions: 0, containers: 0, boxes: 0, recorded: o.recorded + 1 }

pure def canReinstate(o: Org, by: Role): bool = by == Staff and o.phase == Active and o.suspended
pure def reinstate(o: Org, by: Role): Org = { ...o, suspended: false, recorded: o.recorded + 1 }
```

### Suspending an organization stops its sessions, containers and cloud boxes, and nothing new starts until it is reinstated

Its production keeps serving its users and its data is kept. Its members can
still sign in, read, clone and pay (While suspended, members only read and pay),
and every screen of the organization says
"Suspended by VibeCloud. Contact support", which writes to
support@vibecloud.example. Suspension closes each working thread as Close
without merging does, keeping its branch; it shows "Stopped: suspended" in
Done, and its open questions and approvals end unanswered. Its machines are
asleep. Suspension also drops what was waiting to start: a thread whose
checks failed stays ready for review with Try again, and a queued thread
waits for a member to start it ([Chat](../chat/)). Reinstating it restarts
nothing; its members start what they need again.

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
  via == "confirmMembership" or
  via == "admit" or via == "adminAdmit" or via == "invite" or via == "adminInvite" or via == "acceptInvite" or
  via == "cancelInvite" or via == "adminCancelInvite" or via == "changeRole" or via == "adminChangeRole" or
  via == "remove" or via == "adminRemove" or via == "dismiss" or via == "adminDismiss" or
  via == "renameOrganization" or via == "closeOrganization" or via == "restore"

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

Staff can find an organization by a literal part of its name, slug or ID.
Search across the directory before paging, preserve the margin order and
keep the search and page when a support view closes. Only staff may
search the directory.

Staff can page through the retained Activity of all current organizations
in one log, newest first, and filter by organization, project, category or
UTC time range. Keep events with the same timestamp in stable order across
pages. Include support visits, access changes, discount actions and build
outcomes. Record when a build fails or checks pass, even when a preview
is still being prepared. A completed check refreshes the thread and
project counts even when it leaves no further work queued. For a setup
failure, name the step that stopped.
Identify organizations and projects by their directory entries. In both
logs and support views, hide a project title derived from the customer's
opening message. Keep that title in the customer's workspace.
Use fixed event labels. Omit message contents, commands, credentials, codes,
member details and provider responses. Honor the same retention and purge
boundaries as Activity. Check staff access again for every page.

### Staff open an organization only in a read-only support view, and every opening is recorded

The summary shows the organization's plan, builders, machine leases, the
month's bill and its projects with their spend. The plan is the workspace
entitlement in [Billing](../billing/). A paid term must still be eligible
and unexpired. Show Pro or Business from the workspace offer. If the offer
is missing, show Unavailable. Builder identifies an existing legacy seat
agreement. Trial requires an eligible trial
with credit and days remaining and no prior paid term. Otherwise the
organization has no plan. Suspension is shown separately. This label
does not certify any member's seat, approval or access to start work.
The month's total includes plan charges, point packs and usage paid
from the prepaid wallet. Show the amounts separately. Count each pack
once when purchased. Exclude spending its points, trial credit, included
usage and deposits from the total.

List 200 current projects per page in order of most recent update.
Staff can page through the full project list. The customer view reuses
the workspace project cards and their setup, waiting, running and production
status. It shows the workspace's remaining free allowance when applicable.
It never obtains a customer's session or enables project actions. In the
usage view, show active unexpired machine leases per project as a separate
count from running threads and historical seconds. Include both metered
machines and attached revision checks. A pending reservation, a revoked
check or a closed machine waiting for settlement does not count. Show recorded prompts,
model calls, tokens, machine seconds and credits from the project's own
receipts. A repair or a retry does not count as another prompt. Working
threads do not count as awake machines. Organization spend cannot
establish spend by project. Show the last five Activity entries before
this visit with access to older retained events, using times and
general descriptions. Each page is a new audited read. Do not
include personal identities, deployment
details or free text from the record. No thread, PRD, secret, Billing
or Team page opens from the summary. Opening
it changes nothing in the organization but adding one entry to
Team › Activity, under Staff: "Slop support opened <organization>
read-only". Only staff open it, and not once the
organization is purged.

The server checks the staff identity on each request. The visit time on
both the private audit and the shared record is when the organization
accepted the opening. Retrying preserves that time. A visit is bound
to the staff member, organization and summary they opened. Retrying a
visit returns the same summary or requires a new opening if it changed.
No summary is shown until the audit entry is recorded. Directory access
alone never counts as a visit. The directory reads suspension from the
organization's current state. An active organization may still be suspended.
The founder's record establishes that a new organization exists before
its first organization-wide action. A directory entry alone cannot
establish this. Until the identity record is available, the status is
unknown and support cannot open the summary. An unavailable measurement stays visibly
unavailable. It must never be reported as zero.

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

### Only an Owner or an Admin exports the activity record, and exporting changes nothing else

An Owner or Admin exports the organization's Activity record (including while
the organization is suspended, since reading the record stays open) until the
organization is purged. Team shows the newest 50 events. Export retrieves
the entire retained record for the selected filter, using one server time
cutoff across pages. Every page must belong to the same organization and
viewer. An incomplete export offers a retry and never downloads a partial
file. Exporting adds no entry to the record and changes nothing else.

```quint
pure def canExportRecord(o: Org, by: Role): bool = runsTheTeam(by) and o.phase != Purged
pure def exportRecord(o: Org, by: Role): Org = { ...o, recordExports: o.recordExports + 1 }

pure def alwaysRecordExportsNotNegative(o: Org): bool = o.recordExports >= 0

pure def stepExportingRecordChangesNothingElse(before: Org, via: str, after: Org): bool =
  via == "exportRecord" implies after == { ...before, recordExports: before.recordExports + 1 }

pure def lawOnlyOwnersAndAdminsExportTheRecord(o: Org, by: Role): bool =
  canExportRecord(o, by) implies (may(by, ReadRecord) and o.phase != Purged)

pure def sometimesRecordExported(o: Org): bool = o.recordExports > 0 and o.recorded > 0

pure val eval_witness_sometimesRecordExported = (("openSupportView", Staff), ("exportRecord", Owner))
```

### A dormant organization is closed only after 365 days of inactivity and 30 days of prior notice, then purged with its paid balance refunded

An active organization with nothing running accumulates dormant days up to
365 (`dormancyLimit`). Once it reaches 365 days dormant, VibeCloud sends
dormancy notice and waits 30 more days (`dormancyNoticeDays`). Activity clears
dormancy before closure; if the 30-day notice period passes without activity,
VibeCloud closes the organization (into `Deleted` for 30 days before purge and
paid-balance refund in [Billing](../billing/index.md)).

Count only verified inactivity across the entire workspace. Time between
alarms on a member record or the organization record gives no evidence of
inactivity elsewhere. Start the notice period only after confirmed delivery
to an owner. A running session, container or box prevents both notice and
closure. Starting work or restoring a workspace clears the count and any
prior notice. Without workspace activity records and delivery confirmation,
automatic closure stays off. Stop any queued notice that lacks this evidence
before sending mail and retain the failure for inspection. The 30-day
retention clock for a workspace an owner explicitly closed still runs.

```quint
pure val dormancyLimit = 365
pure val dormancyNoticeDays = 30

pure def atMost(a: int, b: int): int = if (a < b) a else b

pure def idleWorkspace(o: Org): bool =
  o.phase == Active and not(o.suspended) and o.sessions == 0 and o.containers == 0 and o.boxes == 0

pure def canAgeDormant(o: Org, days: int): bool = idleWorkspace(o) and days > 0
pure def ageDormant(o: Org, days: int): Org = {
  ...o,
  dormantDays: atMost(o.dormantDays + days, dormancyLimit),
  noticeDays: if (o.dormancyNoticed) atMost(o.noticeDays + days, dormancyNoticeDays) else 0
}

pure def canSendDormancyNotice(o: Org): bool =
  idleWorkspace(o) and not(o.dormancyNoticed) and o.dormantDays >= dormancyLimit
pure def sendDormancyNotice(o: Org): Org = { ...o, dormancyNoticed: true, noticeDays: 0 }

pure def canClearDormancy(o: Org): bool = o.phase == Active and (o.dormantDays > 0 or o.dormancyNoticed)
pure def clearDormancy(o: Org): Org = { ...o, dormantDays: 0, dormancyNoticed: false, noticeDays: 0 }

pure def canCloseDormant(o: Org): bool =
  idleWorkspace(o) and o.dormancyNoticed and o.noticeDays >= dormancyNoticeDays
pure def closeDormant(o: Org): Org =
  val closed = {
    ...o, phase: Deleted, daysDeleted: 0, sessions: 0, containers: 0, boxes: 0,
    closedDormant: true, dormantDays: 0, dormancyNoticed: false, noticeDays: 0
  }
  if (o.watched == Invited) { ...closed, watched: Outsider, invitedAs: Outsider, inviteDays: 0, inviteForMe: false }
  else closed

pure def alwaysDormancyWithinBounds(o: Org): bool =
  0 <= o.dormantDays and o.dormantDays <= dormancyLimit and
  0 <= o.noticeDays and o.noticeDays <= dormancyNoticeDays and
  (not(o.dormancyNoticed) implies o.noticeDays == 0) and
  (o.dormancyNoticed implies o.dormantDays >= dormancyLimit)

pure def stepDormantCloseNeedsPriorNotice(before: Org, via: str, after: Org): bool =
  via == "closeDormant" implies
    (idleWorkspace(before) and before.dormancyNoticed and before.noticeDays >= dormancyNoticeDays and after.phase == Deleted)

pure def stepWorkResetsDormancy(before: Org, via: str, after: Org): bool =
  (via == "start" or via == "restore") implies
    (after.dormantDays == 0 and not(after.dormancyNoticed) and after.noticeDays == 0)

pure def sometimesClosedAfterDormancyNotice(o: Org): bool =
  o.closedDormant and o.phase == Purged and o.balanceRefunded

pure val eval_witness_sometimesClosedAfterDormancyNotice = (
  ("ageDormant", 365, Owner), ("sendDormancyNotice", Owner), ("ageDormant", 30, Owner),
  ("closeDormant", Owner), ("elapse", 30, Owner), ("purge", Owner)
)
```

## Story: Wire and tool bindings for identity

> As the control plane, I want identity's cross-area wires and external tools
> declared beside its machine, so that membership, suspension, closure and
> account actions propagate reliably across every area.

### Identity declares its cross-area wires and external tools

```quint
import wire as W from "../kinds/wire"
import tool as T from "../kinds/tool"

pure val emitIdentityOrgClosedProjects: W::Wire = {
  name: "identityOrgClosedProjects", side: W::Emit, from: "identity",
  after: Set("closeOrganization", "closeDormant"), to: "projects",
  does: "removeWithOrganization", as: "Owner", onRefused: W::Drop, machine: reflected
}
pure val emitIdentityOrgRestoredProjects: W::Wire = {
  name: "identityOrgRestoredProjects", side: W::Emit, from: "identity",
  after: Set("restore"), to: "projects",
  does: "restoreWithOrganization", as: "Owner", onRefused: W::Drop, machine: reflected
}
pure val emitIdentityOrgPurgedProjects: W::Wire = {
  name: "identityOrgPurgedProjects", side: W::Emit, from: "identity",
  after: Set("purge"), to: "projects",
  does: "confirmOrganizationPurge", as: "Sweeper", onRefused: W::Drop, machine: reflected
}
pure val emitIdentityPurgeRefundsBilling: W::Wire = {
  name: "identityPurgeRefundsBilling", side: W::Emit, from: "identity",
  after: Set("purge"), to: "billing",
  does: "refundAtPurge", as: "Staff", onRefused: W::Drop, machine: reflected
}
pure val emitIdentityDormancyNoticeBilling: W::Wire = {
  name: "identityDormancyNoticeBilling", side: W::Emit, from: "identity",
  after: Set("sendDormancyNotice"), to: "billing",
  does: "noticeDormant", as: "Staff", onRefused: W::Drop, machine: reflected
}
pure val emitIdentityDormantCloseBilling: W::Wire = {
  name: "identityDormantCloseBilling", side: W::Emit, from: "identity",
  after: Set("closeDormant"), to: "billing",
  does: "closeDormantAndRefund", as: "Staff", onRefused: W::Drop, machine: reflected
}
pure val emitIdentitySuspendKeys: W::Wire = {
  name: "identitySuspendKeys", side: W::Emit, from: "identity",
  after: Set("suspend"), to: "keys",
  does: "suspend", as: "Staff", onRefused: W::Drop, machine: reflected
}
pure val emitIdentityReinstateKeys: W::Wire = {
  name: "identityReinstateKeys", side: W::Emit, from: "identity",
  after: Set("reinstate"), to: "keys",
  does: "reinstate", as: "Staff", onRefused: W::Drop, machine: reflected
}
pure val emitIdentityStopContainers: W::Wire = {
  name: "identityStopContainers", side: W::Emit, from: "identity",
  after: Set("suspend", "reinstate", "closeOrganization", "closeDormant", "restore"),
  to: "containers", does: "setStopped", as: "Owner", onRefused: W::Drop, machine: reflected
}
pure val emitIdentityStopPool: W::Wire = {
  name: "identityStopPool", side: W::Emit, from: "identity",
  after: Set("suspend", "reinstate", "closeOrganization", "closeDormant", "restore"),
  to: "containers__pool", does: "setStopped", as: "", onRefused: W::Drop, machine: reflected
}
pure val emitIdentityHaltChat: W::Wire = {
  name: "identityHaltChat", side: W::Emit, from: "identity",
  after: Set("suspend", "closeOrganization", "closeDormant"),
  to: "chat", does: "halt", as: "VibeCloud", onRefused: W::Drop, machine: reflected
}
pure val emitIdentityMemberLeftChat: W::Wire = {
  name: "identityMemberLeftChat", side: W::Emit, from: "identity",
  after: Set("remove", "adminRemove", "leave", "dismiss", "adminDismiss", "changeRole", "adminChangeRole", "deleteAccount"),
  to: "chat", does: "loseStarter", as: "Person", onRefused: W::Drop, machine: reflected
}
pure val emitIdentitySuspendSwarm: W::Wire = {
  name: "identitySuspendSwarm", side: W::Emit, from: "identity",
  after: Set("suspend", "reinstate"), to: "swarm",
  does: "setSuspended", as: "VibeCloud", onRefused: W::Drop, machine: reflected
}
pure val emitIdentityStopBuilds: W::Wire = {
  name: "identityStopBuilds", side: W::Emit, from: "identity",
  after: Set("suspend", "closeOrganization", "closeDormant"),
  to: "builds", does: "stopBuild", as: "Staff", onRefused: W::Drop, machine: reflected
}
pure val emitIdentityStopBuildingAgents: W::Wire = {
  name: "identityStopBuildingAgents", side: W::Emit, from: "identity",
  after: Set("remove", "adminRemove", "leave", "dismiss", "adminDismiss", "changeRole", "adminChangeRole", "deleteAccount"),
  to: "agents", does: "stopBuilding", as: "VibeCloud", onRefused: W::Drop, machine: reflected
}
pure val emitIdentityClearCloudLoginHandoff: W::Wire = {
  name: "identityClearCloudLoginHandoff", side: W::Emit, from: "identity",
  after: Set("remove", "adminRemove", "leave", "dismiss", "adminDismiss", "changeRole", "adminChangeRole", "deleteAccount"),
  to: "handoff", does: "clearCloudLogin", as: "VibeCloud", onRefused: W::Drop, machine: reflected
}
pure val emitIdentityForgetComputerHandoff: W::Wire = {
  name: "identityForgetComputerHandoff", side: W::Emit, from: "identity",
  after: Set("forgetComputer", "deleteAccount"), to: "handoff",
  does: "forgetComputer", as: "VibeCloud", onRefused: W::Drop, machine: reflected
}
pure val emitIdentityStopChecks: W::Wire = {
  name: "identityStopChecks", side: W::Emit, from: "identity",
  after: Set("suspend", "closeOrganization", "closeDormant"), to: "checks",
  does: "stopWithItsWork", as: "", onRefused: W::Drop, machine: reflected
}

pure val acceptHandoffPairIdentity: W::Wire = {
  name: "handoffPairIdentity", side: W::Accept, from: "handoff",
  after: Set("confirmCode"), to: "identity",
  does: "pairComputer", as: "Owner", onRefused: W::Drop, machine: reflected
}
pure val acceptHandoffForgetIdentity: W::Wire = {
  name: "handoffForgetIdentity", side: W::Accept, from: "handoff",
  after: Set("forgetComputer"), to: "identity",
  does: "forgetComputer", as: "Owner", onRefused: W::Drop, machine: reflected
}

pure val toolReadOrg: T::Tool = {
  name: "readOrg", fullName: "identity_readOrg", does: T::Reads, as: Set(),
  needs: "Nothing", surfaces: Set(T::Web, T::Cli), stepUp: T::NoStepUp, machine: reflected
}
pure val toolSignIn: T::Tool = {
  name: "signIn", fullName: "identity_signIn", does: T::Sends("signIn"),
  as: Set("Owner", "Admin", "Developer", "Billing", "Reviewer", "Invited", "Outsider"),
  needs: "Nothing", surfaces: Set(T::Web, T::Cli), stepUp: T::NoStepUp, machine: reflected
}
pure val toolSendLink: T::Tool = {
  name: "sendLink", fullName: "identity_sendLink", does: T::Sends("sendLink"),
  as: Set("Owner", "Admin", "Developer", "Billing", "Reviewer", "Invited", "Outsider"),
  needs: "Nothing", surfaces: Set(T::Web), stepUp: T::NoStepUp, machine: reflected
}
pure val toolSignInByLink: T::Tool = {
  name: "signInByLink", fullName: "identity_signInByLink", does: T::Sends("signInByLink"),
  as: Set("Owner", "Admin", "Developer", "Billing", "Reviewer", "Invited", "Outsider"),
  needs: "Nothing", surfaces: Set(T::Web), stepUp: T::NoStepUp, machine: reflected
}
pure val toolSignOut: T::Tool = {
  name: "signOut", fullName: "identity_signOut", does: T::Sends("signOut"),
  as: Set("Owner", "Admin", "Developer", "Billing", "Reviewer", "Invited", "Outsider"),
  needs: "Nothing", surfaces: Set(T::Web, T::Cli), stepUp: T::NoStepUp, machine: reflected
}
pure val toolSignOutOthers: T::Tool = {
  name: "signOutOthers", fullName: "identity_signOutOthers", does: T::Sends("signOutOthers"),
  as: Set("Owner", "Admin", "Developer", "Billing", "Reviewer", "Invited", "Outsider"),
  needs: "Nothing", surfaces: Set(T::Web), stepUp: T::NoStepUp, machine: reflected
}
pure val toolPairComputer: T::Tool = {
  name: "pairComputer", fullName: "identity_pairComputer", does: T::Sends("pairComputer"),
  as: Set("Owner", "Admin", "Developer", "Billing"),
  needs: "Nothing", surfaces: Set(T::Web, T::Cli), stepUp: T::NoStepUp, machine: reflected
}
pure val toolForgetComputer: T::Tool = {
  name: "forgetComputer", fullName: "identity_forgetComputer", does: T::Sends("forgetComputer"),
  as: Set("Owner", "Admin", "Developer", "Billing"),
  needs: "Nothing", surfaces: Set(T::Web, T::Cli), stepUp: T::NoStepUp, machine: reflected
}
pure val toolAddPasskey: T::Tool = {
  name: "addPasskey", fullName: "identity_addPasskey", does: T::Sends("addPasskey"),
  as: Set("Owner", "Admin", "Developer", "Billing"),
  needs: "Nothing", surfaces: Set(T::Web), stepUp: T::NoStepUp, machine: reflected
}
pure val toolRemovePasskey: T::Tool = {
  name: "removePasskey", fullName: "identity_removePasskey", does: T::Sends("removePasskey"),
  as: Set("Owner", "Admin", "Developer", "Billing"),
  needs: "Nothing", surfaces: Set(T::Web), stepUp: T::NoStepUp, machine: reflected
}
pure val toolInvite: T::Tool = {
  name: "invite", fullName: "identity_invite", does: T::Sends("invite"),
  as: Set("Owner"), needs: "ManageMembers", surfaces: Set(T::Web), stepUp: T::NoStepUp, machine: reflected
}
pure val toolAdminInvite: T::Tool = {
  name: "adminInvite", fullName: "identity_adminInvite", does: T::Sends("adminInvite"),
  as: Set("Admin"), needs: "ManageMembers", surfaces: Set(T::Web), stepUp: T::NoStepUp, machine: reflected
}
pure val toolAcceptInvite: T::Tool = {
  name: "acceptInvite", fullName: "identity_acceptInvite", does: T::Sends("acceptInvite"),
  as: Set("Invited"), needs: "Nothing", surfaces: Set(T::Web), stepUp: T::NoStepUp, machine: reflected
}
pure val toolCancelInvite: T::Tool = {
  name: "cancelInvite", fullName: "identity_cancelInvite", does: T::Sends("cancelInvite"),
  as: Set("Owner"), needs: "ManageMembers", surfaces: Set(T::Web), stepUp: T::NoStepUp, machine: reflected
}
pure val toolAdminCancelInvite: T::Tool = {
  name: "adminCancelInvite", fullName: "identity_adminCancelInvite", does: T::Sends("adminCancelInvite"),
  as: Set("Admin"), needs: "ManageMembers", surfaces: Set(T::Web), stepUp: T::NoStepUp, machine: reflected
}
pure val toolChangeRole: T::Tool = {
  name: "changeRole", fullName: "identity_changeRole", does: T::Sends("changeRole"),
  as: Set("Owner"), needs: "ManageMembers", surfaces: Set(T::Web), stepUp: T::NoStepUp, machine: reflected
}
pure val toolAdminChangeRole: T::Tool = {
  name: "adminChangeRole", fullName: "identity_adminChangeRole", does: T::Sends("adminChangeRole"),
  as: Set("Admin"), needs: "ManageMembers", surfaces: Set(T::Web), stepUp: T::NoStepUp, machine: reflected
}
pure val toolRemoveMember: T::Tool = {
  name: "remove", fullName: "identity_remove", does: T::Sends("remove"),
  as: Set("Owner"), needs: "ManageMembers", surfaces: Set(T::Web), stepUp: T::NoStepUp, machine: reflected
}
pure val toolAdminRemoveMember: T::Tool = {
  name: "adminRemove", fullName: "identity_adminRemove", does: T::Sends("adminRemove"),
  as: Set("Admin"), needs: "ManageMembers", surfaces: Set(T::Web), stepUp: T::NoStepUp, machine: reflected
}
pure val toolLeave: T::Tool = {
  name: "leave", fullName: "identity_leave", does: T::Sends("leave"),
  as: Set("Owner", "Admin", "Developer", "Billing"),
  needs: "Nothing", surfaces: Set(T::Web), stepUp: T::NoStepUp, machine: reflected
}
pure val toolRenameOrganization: T::Tool = {
  name: "renameOrganization", fullName: "identity_renameOrganization", does: T::Sends("renameOrganization"),
  as: Set("Owner"), needs: "RenameOrganization", surfaces: Set(T::Web), stepUp: T::NoStepUp, machine: reflected
}
pure val toolCloseOrganization: T::Tool = {
  name: "closeOrganization", fullName: "identity_closeOrganization", does: T::Sends("closeOrganization"),
  as: Set("Owner"), needs: "DeleteOrganization", surfaces: Set(T::Web), stepUp: T::Passkey, machine: reflected
}
pure val toolRestoreOrganization: T::Tool = {
  name: "restore", fullName: "identity_restore", does: T::Sends("restore"),
  as: Set("Owner"), needs: "DeleteOrganization", surfaces: Set(T::Web), stepUp: T::NoStepUp, machine: reflected
}
pure val toolDeleteAccount: T::Tool = {
  name: "deleteAccount", fullName: "identity_deleteAccount", does: T::Sends("deleteAccount"),
  as: Set("Owner", "Admin", "Developer", "Billing", "Outsider"),
  needs: "Nothing", surfaces: Set(T::Web), stepUp: T::Passkey, machine: reflected
}
pure val toolSuspend: T::Tool = {
  name: "suspend", fullName: "identity_suspend", does: T::Sends("suspend"),
  as: Set("Staff"), needs: "Nothing", surfaces: Set(T::Web), stepUp: T::NoStepUp, machine: reflected
}
pure val toolReinstate: T::Tool = {
  name: "reinstate", fullName: "identity_reinstate", does: T::Sends("reinstate"),
  as: Set("Staff"), needs: "Nothing", surfaces: Set(T::Web), stepUp: T::NoStepUp, machine: reflected
}
pure val toolOpenSupportView: T::Tool = {
  name: "openSupportView", fullName: "identity_openSupportView", does: T::Sends("openSupportView"),
  as: Set("Staff"), needs: "Nothing", surfaces: Set(T::Web), stepUp: T::NoStepUp, machine: reflected
}
pure val toolExportRecord: T::Tool = {
  name: "exportRecord", fullName: "identity_exportRecord", does: T::Sends("exportRecord"),
  as: Set("Owner", "Admin"), needs: "ReadRecord", surfaces: Set(T::Web), stepUp: T::NoStepUp, machine: reflected
}
```
