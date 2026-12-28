# Domains

A domain on one app: either one the person owns, connected by adding one
record at their domain company, or one bought here, which is set up with
nothing for the person to add. Either way the published app answers on it,
and the app's own address sends visitors there. Which app holds a domain is
kept by slop.tech itself, never by the provider that serves it. Where a
domain stands is said in four words: Setting up, Active, Needs attention and
Disconnecting. A domain bought here is its buyer's: registered in their
name, renewed at the registrar's price unless they switch that off, and
theirs to move to another company at any time. A domain the person owns is
theirs to connect only while its record points where this connect asked:
each connect gets an address of its own. Times are milliseconds.
Why: [PRD, Preview, publish and domains](../product/prd.md#preview-publish-and-domains).

## Story: Use a domain I own

> As a person with a published app, I want to connect a domain I own by
> adding one record where I bought it, so that my app answers at my own
> address without my learning how domains work.

### Each domain is held by at most one app: which app, where it stands, and what needs doing when it needs attention

The platform keeps every domain connected anywhere on slop.tech, one
machine for each domain, so two apps never hold the same one. An app is
named by its owner's space and its project together. The project's owner,
who alone may manage its domains, connects and disconnects it, which is checked where
they ask, against that project; the Platform reports what the domain
company's record and the certificate say. An app connects one domain at a
time: asking for a second while another is connected, and not disconnecting,
is refused where it is asked, with what to do. So is asking again for a
domain that is still disconnecting, a name no one can own such as co.uk,
and a domain its buyer keeps here, which they use on the app instead.
Asking for a whole domain such as example.com connects www.example.com,
whose one record is the one shown, and keeps example.com beside it as its
whole name. Only a domain bought here has its whole name pointed at
slop.tech; for one the person owns, the whole name is forwarded to the www
name by their domain company, a second step shown after the record that
names both addresses. A name
being bought that is then not bought says why, on the app it was for, until
that domain is asked for again. A domain goes on an app that exists, and
comes with the paid plans: the control plane refuses connecting, buying or
using one for a project that does not exist or is deleted, and connecting
one for a person on Free, the panel offers connecting or buying one only
to an owner on a paid plan whose app was created, as
[Web](../web/index.md#only-the-projects-owner-is-offered-a-way-to-connect-or-buy-a-domain-only-on-a-paid-plan-only-once-the-app-exists-and-only-while-the-app-holds-none)
says, and paying for one needs a paid plan in
[Billing](../billing/index.md#a-domain-is-paid-for-on-its-own-checkout-apart-from-the-plan).

```quint
import identity as I from "../identity"
type Sender = Owner | Editor | Viewer | Outsider | Staff | Platform | Projects | Billing
type Standing = NoDomain | SettingUp | Active | NeedsAttention | Disconnecting
type Problem = NoProblem | RecordMissing | RecordWrong | DomainRefused
type Purchase = NotBought | Checking | Paying | Registering | Registered | Renewing
type NotBoughtBecause = Bought | NoLongerFree | PriceChanged | NotChecked | NeedsAPaidPlan | NotPaid | NotRegistered
type Registrant = { name: str, email: str, phone: str, street: str, city: str, region: str, postcode: str, country: str }
type Domain = {
  host: str, bare: str, app: str, standing: Standing, problem: Problem, checks: int, token: str, attentionSince: int,
  purchase: Purchase, owner: str, order: str, price: int, renews: bool, expires: int,
  reminded: int, tries: int, lastTried: int, renewalFailed: bool, asking: bool, registrant: Registrant, triedFor: str, because: NotBoughtBecause
}

pure val noRegistrant: Registrant = { name: "", email: "", phone: "", street: "", city: "", region: "", postcode: "", country: "" }
pure val initial: Domain = {
  host: "", bare: "", app: "", standing: NoDomain, problem: NoProblem, checks: 0, token: "", attentionSince: 0,
  purchase: NotBought, owner: "", order: "", price: 0, renews: false, expires: 0,
  reminded: 0, tries: 0, lastTried: 0, renewalFailed: false, asking: false, registrant: noRegistrant, triedFor: "", because: Bought
}

pure val hostValues = Set("www.shop.example")
pure val bareValues = Set("shop.example", "")
pure val appValues = Set("o1/p1", "o2/p1")
pure val tokenValues = Set("t1", "t2")

pure def roleOf(by: Sender): I::Role =
  if (by == Owner) I::Owner else if (by == Editor) I::Editor else if (by == Viewer) I::Viewer
  else if (by == Staff) I::Staff else I::Outsider
pure def mayManage(by: Sender): bool = by == Owner

pure def heldElsewhere(d: Domain, app: str): bool = d.standing != NoDomain and d.app != app
pure val inUseElsewhere: str = "This domain is already in use on another site. Remove it there, then try again."
pure val oneAtATime: str = "This app already has a domain. Disconnect it first."
pure val stillDisconnecting: str = "This domain is still disconnecting. Try again in a minute."
pure val needsADomain: str = "Enter a domain such as example.com."
pure val useItHere: str = "You bought this domain here. Use it on this app from your domains instead."
pure val forwardTheWholeName: str = "Where the domain is managed, look for Forwarding or Redirect."
pure val registrarAway: str = "We could not reach the domain registrar just now. Nothing changed; try again in a minute."
pure val searchRefused: str = "The domain registrar would not search for that. Try another name."
pure val notMovableYet: str = "The domain registrar will not let this domain move yet. A domain can move 60 days after it was registered or last moved; nothing changed."
```

### Only a sender whose role may manage domains connects or disconnects one, as the permission table says

```quint
pure def lawMayManageIsIdentitys(by: Sender): bool = mayManage(by) iff I::may(roleOf(by), I::ManageDomains)
```

### Connecting a domain no app holds shows its one record and waits until the record is seen

A domain another app already holds is refused, and nothing of the app that
holds it changes. So is a domain someone bought here, which only its buyer
puts on an app. The record points the domain at an address on slop.tech
made for this connect alone, so a record left behind by an earlier connect,
of this app or another, never connects it.

```quint
pure def canConnect(d: Domain, host: str, bare: str, app: str, token: str, by: Sender): bool =
  mayManage(by) and d.standing == NoDomain and d.purchase == NotBought and host != "" and app != "" and token != ""
pure def connect(d: Domain, host: str, bare: str, app: str, token: str, by: Sender): Domain =
  { ...d, host: host, bare: bare, app: app, token: token, standing: SettingUp, problem: NoProblem, checks: 0, triedFor: "", because: Bought }
```

### Only the app that holds a domain lets it go, a purchase that ends unpaid or unregistered gives up the app it was for, and nothing else changes which app holds it

```quint
pure def endsAPurchase(via: str): bool = via == "unavailable" or via == "unpaid" or via == "failRegistration"

pure def stepOnlyItsAppLetsADomainGo(before: Domain, via: str, after: Domain): bool =
  before.app != "" implies (after.app == before.app or ((via == "letGo" or endsAPurchase(via)) and after.app == ""))
```

### A domain becomes Active only once the Platform has seen its record, and a domain the person owns only once its record points at the address made for its connect

A domain being bought is looked at only once it is registered; its records
are set here, so they need no address of their own. A record that points at
slop.tech, but at another connect's address, is a record that does not
match.

```quint
pure def serving(d: Domain): bool = d.purchase == NotBought or d.purchase == Registered or d.purchase == Renewing

pure def pointsHere(d: Domain, token: str): bool = d.purchase != NotBought or (token != "" and token == d.token)

pure def canSeeRecord(d: Domain, token: str, by: Sender): bool =
  by == Platform and serving(d) and (d.standing == SettingUp or d.standing == NeedsAttention) and pointsHere(d, token)
pure def seeRecord(d: Domain, token: str, by: Sender): Domain = { ...d, standing: Active, problem: NoProblem, checks: 0 }

pure def stepOnlyASeenRecordActivates(before: Domain, via: str, after: Domain): bool =
  (after.standing == Active and before.standing != Active) implies via == "seeRecord"
```

### The Platform looks again at every connected domain: every minute for an hour after it is connected or a problem is found, then every hour; every hour while it is Active; and every minute while it is disconnecting, until it is let go

A domain whose record was removed or changed after it became Active is
found this way, and a disconnect that did not finish is tried again. A
domain still being bought is not looked at.

```quint
pure def canCheckAgain(d: Domain, by: Sender): bool = by == Platform and d.standing != NoDomain and serving(d)
pure def checkAgain(d: Domain, by: Sender): Domain = { ...d, checks: d.checks + 1 }

pure val minuteChecks: int = 60

pure def minutesToNextCheck(d: Domain): int =
  if (d.standing == NoDomain or not(serving(d))) 0
  else if (d.standing == Active) 60
  else if (d.standing == Disconnecting) 1
  else if (d.checks < minuteChecks) 1
  else 60
```

### A domain whose record goes missing or wrong, or that the provider refuses, needs attention, and says what to do

A domain still setting up needs attention as soon as its record is seen
pointing somewhere else, or once an hour of checks has passed without the
record being seen, including when the record could not be looked up at all.
A record the domain company serves through its own proxy, as Cloudflare does
unless it is set to DNS only, is not seen. A domain the provider refuses to serve needs attention at
once. A domain bought here asks nothing of the person: the Platform sets its
records again.

```quint
pure def problemSeen(d: Domain, recordElsewhere: bool, providerRefuses: bool): Problem =
  if (providerRefuses) DomainRefused
  else if (recordElsewhere) RecordWrong
  else if (d.standing == SettingUp and d.checks < minuteChecks) NoProblem
  else RecordMissing

pure def canFindProblem(d: Domain, problem: Problem, now: int, by: Sender): bool =
  by == Platform and serving(d) and problem != NoProblem and now >= 0 and
  not(d.standing == SettingUp and problem == RecordMissing and d.checks < minuteChecks) and
  (d.standing == SettingUp or d.standing == Active or d.standing == NeedsAttention)
pure def findProblem(d: Domain, problem: Problem, now: int, by: Sender): Domain =
  { ...d, standing: NeedsAttention, problem: problem, checks: 0, attentionSince: if (d.standing == NeedsAttention) d.attentionSince else now }

pure def whatToDo(d: Domain): str =
  if (d.problem == NoProblem) ""
  else if (d.purchase != NotBought) "We are setting this domain up again. There is nothing for you to do."
  else if (d.problem == DomainRefused) "This domain can't be used here. Check the spelling or use another domain. After a day, Slop disconnects it."
  else if (d.problem == RecordMissing) "Add the record shown here at your domain company. At Cloudflare, set its Proxy status to DNS only. After a day, Slop disconnects the domain if DNS confirms the record is missing or incorrect."
  else "The record at your domain company does not match. Change it to the one shown here. After a day, Slop disconnects the domain if DNS confirms the record is missing or incorrect."
```

### A domain the person owns is let go a day after it needed attention if its record is still missing or wrong, or the domain cannot be used here, so that whoever owns it can connect it

A domain needs attention from the time the Platform finds its problem. After
a day, the Platform disconnects it if a fresh DNS lookup confirms that the
record is still missing or points elsewhere, or if the domain is one that
cannot be used here, whatever its record says. If the lookup fails, the
Platform tries again. The app can reconnect with a new record. A domain
bought here is never let go this way.

```quint
pure def canAbandon(d: Domain, token: str, now: int, by: Sender): bool =
  by == Platform and d.purchase == NotBought and d.standing == NeedsAttention and
  (not(pointsHere(d, token)) or d.problem == DomainRefused) and now >= d.attentionSince + day
pure def abandon(d: Domain, token: str, now: int, by: Sender): Domain = { ...d, standing: Disconnecting, problem: NoProblem }

pure def stepOnlyAnUnseenDomainIsAbandoned(before: Domain, via: str, after: Domain): bool =
  via == "abandon" implies (before.purchase == NotBought and before.standing == NeedsAttention and after.standing == Disconnecting)

pure val eval_witness_canAbandon = (
  ("connect", "www.shop.example", "shop.example", "o2/p1", "t2", Owner),
  ("findProblem", RecordWrong, 28944000000, Platform),
  ("abandon", "t1", 31104000000, Platform)
)
```

### Disconnecting a domain stops the app answering on it; once the Platform has let it go, a connected domain is gone and a bought one is kept for its buyer

Only the app that holds the domain disconnects it: its owner, or
[Projects](../projects/index.md#after-30-days-the-sweeper-purges-a-deleted-project-its-records-go-with-it-and-a-purged-project-is-gone-for-ever)
when the project is purged, so the domain can be connected to another app.
A domain still being bought is not disconnected. A domain bought here is
not gone: once let go it is kept for its buyer, on no app.

```quint
pure def canDisconnect(d: Domain, app: str, by: Sender): bool =
  (mayManage(by) or by == Projects) and serving(d) and d.app == app and
  (d.standing == SettingUp or d.standing == Active or d.standing == NeedsAttention)
pure def disconnect(d: Domain, app: str, by: Sender): Domain = { ...d, standing: Disconnecting, problem: NoProblem }

pure def owned(d: Domain): bool = d.purchase == Registered or d.purchase == Renewing

pure def canLetGo(d: Domain, by: Sender): bool = by == Platform and d.standing == Disconnecting
pure def letGo(d: Domain, by: Sender): Domain =
  if (owned(d)) { ...d, app: "", standing: NoDomain, problem: NoProblem, checks: 0, token: "" } else initial
```

### The published app answers on a domain only while it is Active, and a bought domain's whole name forwards there

While the domain is Active the app's own address on slop.tech sends
visitors to it too. Only a bought domain's whole name points at slop.tech,
so only it is served here.

```quint
pure def answersOn(d: Domain, host: str): bool = d.standing == Active and d.host == host and host != ""
pure def wholeNameServed(d: Domain): bool = owned(d) and d.bare != ""
pure def forwardsFrom(d: Domain, name: str): bool = d.standing == Active and wholeNameServed(d) and d.bare == name and name != ""
```

### A domain has a name exactly while it is connected or bought, an app exactly while it is connected, and a problem exactly while it needs attention

A domain being bought is always setting up on the app it is for, and only a
bought domain has a buyer, an order, a price, an end, reminders and a
registrant. Only a name that was not bought says why, and for which app.

```quint
pure def alwaysADomainIsWhereItStands(d: Domain): bool =
  ((d.standing == NoDomain and d.purchase == NotBought) iff (d.host == "")) and
  ((d.standing == NoDomain) iff (d.app == "")) and
  ((d.standing == NeedsAttention) iff (d.problem != NoProblem)) and
  d.checks >= 0 and 0 <= d.reminded and d.reminded <= 2 and 0 <= d.tries and d.tries <= renewTries and
  (d.token != "" implies (d.purchase == NotBought and d.standing != NoDomain)) and
  ((d.purchase == NotBought and (d.standing == SettingUp or d.standing == Active or d.standing == NeedsAttention)) implies d.token != "") and
  ((d.purchase == NotBought) iff (d.owner == "")) and
  (d.purchase == NotBought implies
    (d.order == "" and d.price == 0 and not(d.renews) and d.expires == 0 and d.reminded == 0 and d.tries == 0 and
     not(d.renewalFailed) and d.registrant == noRegistrant)) and
  (d.asking implies d.purchase == Registered) and
  ((d.purchase == Checking or d.purchase == Paying or d.purchase == Registering) implies
    (d.standing == SettingUp and d.order != "" and d.price > 0)) and
  (owned(d) implies (d.price > 0 and d.expires > 0)) and
  (d.purchase == Renewing implies d.order != "") and
  ((d.because == Bought) iff (d.triedFor == "")) and
  (d.because != Bought implies (d.standing == NoDomain and d.purchase == NotBought))
```

### A connected domain becomes Active

```quint
pure def sometimesActive(d: Domain): bool = d.standing == Active

pure def sometimesNeedsAttention(d: Domain): bool = d.standing == NeedsAttention
```

## Story: Buy a domain

> As a person with an app, I want to search for a domain, see what it costs
> each year, pay for it once and have it set up with nothing to add, so that
> my app has its own address and the domain stays mine.

Search shows each name's price for a year and never offers a name someone
already holds; a search the registrar refuses asks for another name. Buying pays on a one-off Stripe Checkout apart from the plan
([Billing](../billing/index.md#a-domain-is-paid-for-on-its-own-checkout-apart-from-the-plan)),
and the person is the registrant. Once registered the domain's records are
set at the registrar, so it reads Setting up and then Active with nothing
for the person to add. Taken off an app it stays theirs, offered again
under Domain on any of their apps with its renewal switch and the way to
move it out.

### Buying a name no one holds is for one app and checks its price again before anything is paid

The project's owner buys a name for the app, at the price for a year they
were shown, and becomes its buyer. Before the Checkout opens the Platform
asks the registrar again: a name that is no longer free, or whose price
changed, or that the registrar cannot be asked about, is not bought,
nothing is paid, and the app it was for is told why.

```quint
pure val personValues = Set("per_1", "per_2")
pure val orderValues = Set("ord_1", "ord_2")
pure val priceValues = Set(1200, 1500)

pure def canBuy(d: Domain, host: str, bare: str, app: str, person: str, order: str, price: int, by: Sender): bool =
  mayManage(by) and d.standing == NoDomain and d.purchase == NotBought and
  host != "" and bare != "" and app != "" and person != "" and order != "" and price > 0
pure def buy(d: Domain, host: str, bare: str, app: str, person: str, order: str, price: int, by: Sender): Domain =
  { ...initial, host: host, bare: bare, app: app, standing: SettingUp,
    purchase: Checking, owner: person, order: order, price: price, renews: true }

pure def canPriced(d: Domain, by: Sender): bool = by == Platform and d.purchase == Checking
pure def priced(d: Domain, by: Sender): Domain = { ...d, purchase: Paying }

pure def notBought(because: NotBoughtBecause, d: Domain): Domain = { ...initial, triedFor: d.app, because: because }

pure def canUnavailable(d: Domain, because: NotBoughtBecause, by: Sender): bool =
  by == Platform and d.purchase == Checking and
  (because == NoLongerFree or because == PriceChanged or because == NotChecked)
pure def unavailable(d: Domain, because: NotBoughtBecause, by: Sender): Domain = notBought(because, d)

pure def whyNotBought(because: NotBoughtBecause): str =
  if (because == NoLongerFree) "Someone else has this domain now. Nothing was paid."
  else if (because == PriceChanged) "The price of this domain changed. Nothing was paid; search again to see the new price."
  else if (because == NotChecked) "We could not check this domain with the registrar. Nothing was paid; try again."
  else if (because == NeedsAPaidPlan) "Buying a domain needs a paid plan. Nothing was paid."
  else if (because == NotPaid) "The payment was not finished, so the domain was not bought. Nothing was paid; buy it again to try once more."
  else if (because == NotRegistered) "This domain could not be registered. Your payment is being refunded in full."
  else ""

pure def stepTheNameIsCheckedAgainBeforePaying(before: Domain, via: str, after: Domain): bool =
  (after.purchase == Paying and before.purchase != Paying) implies (via == "priced" and before.purchase == Checking)
```

### A bought domain is registered only after its payment clears, in its buyer's name

Billing says when the Checkout is paid, with the registrant Stripe
collected. If Billing would not open Checkout, Checkout ends unpaid or
Billing returns a payment confirmed after account closure, Domains gives
the name up without registering it. The app it was for is told
which: a Checkout Billing would not open needs a paid plan, and one that
was opened and ended unpaid was not finished. A Checkout left unfinished
ends about half an hour after it opens, so a purchase waiting on it keeps
the app from connecting or buying another domain for no longer than that. Registration then sets the
domain's records, so it goes on setting up like a connected domain with no
record for the person to add.

```quint
pure val registrantValues = Set(
  { name: "Ada Lovelace", email: "ada@example.com", phone: "+44.2071234567", street: "1 High St", city: "London", region: "London", postcode: "N1 1AA", country: "GB" }
)
pure val expiresValues = Set(31536000000, 63072000000)

pure def canPaid(d: Domain, order: str, registrant: Registrant, by: Sender): bool =
  by == Billing and order != "" and d.order == order and not(d.asking) and (d.purchase == Paying or d.purchase == Registered)
pure def paid(d: Domain, order: str, registrant: Registrant, by: Sender): Domain =
  if (d.purchase == Paying) { ...d, purchase: Registering, registrant: registrant }
  else if (d.renews) { ...d, purchase: Renewing }
  else { ...d, order: "" }

pure def canUnpaid(d: Domain, order: str, opened: bool, by: Sender): bool =
  by == Billing and order != "" and d.order == order and not(d.asking) and (d.purchase == Paying or d.purchase == Registered)
pure def unpaid(d: Domain, order: str, opened: bool, by: Sender): Domain =
  if (d.purchase == Paying) notBought(if (opened) NotPaid else NeedsAPaidPlan, d) else { ...d, order: "", renewalFailed: true }

pure def canRegistered(d: Domain, expires: int, by: Sender): bool = by == Platform and d.purchase == Registering and expires > 0
pure def registered(d: Domain, expires: int, by: Sender): Domain =
  { ...d, purchase: Registered, order: "", expires: expires, reminded: 0, checks: 0 }

pure def stepRegisteredOnlyAfterPayment(before: Domain, via: str, after: Domain): bool =
  ((after.purchase == Registering and before.purchase != Registering) implies (via == "paid" and before.purchase == Paying)) and
  ((after.purchase == Registered and not(owned(before))) implies (via == "registered" and before.purchase == Registering))
```

### A payment for a domain that then cannot be registered is refunded in full, without being asked

The name is given up at once, the app it was for is told why, and Billing
is told to give the whole payment back.

```quint
pure def canFailRegistration(d: Domain, by: Sender): bool = by == Platform and d.purchase == Registering
pure def failRegistration(d: Domain, by: Sender): Domain = notBought(NotRegistered, d)

pure def stepAFailedRegistrationKeepsNothing(before: Domain, via: str, after: Domain): bool =
  via == "failRegistration" implies (after == notBought(NotRegistered, before) and before.purchase == Registering)
```

### A bought domain stays its buyer's: only they put it on an app, switch its renewal or move it out, and taken off an app it is kept for them

It stops being kept here only when it ends unrenewed, or when the registrar
no longer holds it because its buyer moved it to another company. Moving it
out gets a valid transfer code before asking the registrar to unlock the
name. Only the buyer receives the code, after the registrar confirms the
name is unlocked. A lost unlock reply is checked against the domain itself.
If a step fails, show the last confirmed lock state or say it is unknown,
and let the buyer retry. A retry for an unlocked name needs only the code.
A name the registrar will not let move yet, such as in the 60 days after
registration, says so in plain words and nothing changes.

```quint
pure def canUse(d: Domain, app: str, person: str, by: Sender): bool =
  mayManage(by) and d.purchase == Registered and d.standing == NoDomain and person != "" and d.owner == person and app != ""
pure def use(d: Domain, app: str, person: str, by: Sender): Domain =
  { ...d, app: app, standing: SettingUp, problem: NoProblem, checks: 0 }

pure def canSetRenews(d: Domain, on: bool, person: str, by: Sender): bool =
  mayManage(by) and owned(d) and person != "" and d.owner == person
pure def setRenews(d: Domain, on: bool, person: str, by: Sender): Domain = { ...d, renews: on }

pure def mayMoveOut(d: Domain, person: str): bool = owned(d) and person != "" and d.owner == person

pure def stepABoughtDomainStaysItsBuyers(before: Domain, via: str, after: Domain): bool =
  (owned(before) and via != "expire" and via != "movedOut") implies (owned(after) and after.owner == before.owner)
```

### When its buyer deletes their account, a bought domain stops renewing and its transfer code is emailed to them

It stays theirs until it ends, and nothing is charged for it again. The
Platform unlocks it at the registrar and emails the transfer code to the
address it is registered to, so they can move it to another company; one
the registrar will not let move yet is emailed the day it can move and an
address to write to for its code then.

```quint
pure def canBuyerLeave(d: Domain, person: str, by: Sender): bool =
  by == Platform and owned(d) and person != "" and d.owner == person
pure def buyerLeave(d: Domain, person: str, by: Sender): Domain = { ...d, renews: false }

pure def stepABuyerWhoLeftIsNotChargedAgain(before: Domain, via: str, after: Domain): bool =
  via == "buyerLeave" implies (not(after.renews) and after.owner == before.owner and after.purchase == before.purchase)
```

### A bought domain renews five days before it ends, and tries again three days and one day before when a try does not go through, at the registrar's renewal price then, unless its buyer switched renewal off; a reminder with that price goes 30 days and 7 days before

Before each reminder and each renewal the Platform asks the registrar about
the domain. One its buyer has moved to another company is let go, with no
reminder and nothing charged, and so is one the registrar no longer holds
when the Platform sets its records again. Otherwise the reminder quotes, and the
renewal charges, the registrar's renewal price at that time; when the
registrar cannot be asked, a reminder quotes the last price known and a
renewal is marked failed. A renewal is paid like the purchase, from the
card Stripe keeps for the buyer. A renewal that is not paid is marked so
the buyer can update their card and try again before the domain ends, which
asks the registrar again and switches renewal back on; one the registrar
then refuses is refunded in full and marked the same way. A renewal marked
failed is tried again at the next of its three times without being asked.
A late check makes one attempt and skips any earlier dates it missed.
The buyer is emailed when a renewal fails, with the way to renew again, and
not again while the Platform tries again without being asked. A renewal paid
after its buyer switched renewal off is refunded in full, and one not yet
charged is not charged. A domain that reaches its end unrenewed is let go:
off its app first, then for good. A late check never starts a reminder
or automatic renewal once the term has ended.

```quint
pure val day: int = 86400000
pure val year: int = 365 * day
pure val nowValues = Set(0, 28944000000, 30931200000, 31104000000, 31276800000, 31449600000, 31536000000, 63072000000)

pure val renewTries: int = 3

pure def reminderDue(d: Domain): int = d.expires - (if (d.reminded == 0) 30 * day else 7 * day)
pure def renewalDue(d: Domain): int =
  if (d.tries == 0) d.expires - 5 * day
  else if (d.lastTried < d.expires - 3 * day) d.expires - 3 * day
  else if (d.lastTried < d.expires - day) d.expires - day
  else d.expires

pure def canRemind(d: Domain, now: int, by: Sender): bool =
  by == Platform and d.purchase == Registered and not(d.asking) and d.reminded < 2 and now >= reminderDue(d) and now < d.expires
pure def remind(d: Domain, now: int, by: Sender): Domain = { ...d, reminded: d.reminded + 1, asking: true }

pure def canRenew(d: Domain, order: str, now: int, by: Sender): bool =
  by == Platform and order != "" and d.purchase == Registered and d.order == "" and not(d.asking) and
  d.renews and d.tries < renewTries and now >= renewalDue(d) and now < d.expires
pure def renew(d: Domain, order: str, now: int, by: Sender): Domain =
  { ...d, order: order, asking: true, tries: d.tries + 1, lastTried: now }

pure def canRenewAgain(d: Domain, order: str, person: str, by: Sender): bool =
  mayManage(by) and order != "" and d.purchase == Registered and d.order == "" and not(d.asking) and
  person != "" and person == d.owner and d.renewalFailed
pure def renewAgain(d: Domain, order: str, person: str, by: Sender): Domain =
  { ...d, order: order, renewalFailed: false, renews: true, asking: true }

pure val eval_witness_canRenewAgain = (
  ("buy", "www.shop.example", "shop.example", "o1/p1", "per_1", "ord_1", 1200, Owner),
  ("priced", Platform),
  ("paid", "ord_1", { name: "Ada Lovelace", email: "ada@example.com", phone: "+44.2071234567", street: "1 High St", city: "London", region: "London", postcode: "N1 1AA", country: "GB" }, Billing),
  ("registered", 31536000000, Platform),
  ("renew", "ord_2", 31104000000, Platform), ("notQuoted", Platform),
  ("renewAgain", "ord_3", "per_1", Owner)
)

pure def canQuoted(d: Domain, price: int, by: Sender): bool = by == Platform and d.asking and price > 0
pure def quoted(d: Domain, price: int, by: Sender): Domain =
  if (d.order != "" and not(d.renews)) { ...d, price: price, asking: false, order: "" }
  else { ...d, price: price, asking: false }

pure def canNotQuoted(d: Domain, by: Sender): bool = by == Platform and d.asking
pure def notQuoted(d: Domain, by: Sender): Domain =
  { ...d, asking: false, order: "", renewalFailed: d.renewalFailed or d.order != "" }

pure def goneFrom(app: str, host: str, bare: str, checks: int): Domain =
  if (app == "") initial
  else { ...initial, host: host, bare: bare, app: app, standing: Disconnecting, checks: checks }

pure def canMovedOut(d: Domain, by: Sender): bool = by == Platform and d.purchase == Registered and (d.asking or d.order == "")
pure def movedOut(d: Domain, by: Sender): Domain = goneFrom(d.app, d.host, d.bare, d.checks)

pure def canRenewed(d: Domain, expires: int, by: Sender): bool = by == Platform and d.purchase == Renewing and expires > d.expires
pure def renewed(d: Domain, expires: int, by: Sender): Domain =
  { ...d, purchase: Registered, order: "", expires: expires, reminded: 0, tries: 0, lastTried: 0, renewalFailed: false }

pure def canFailRenewal(d: Domain, by: Sender): bool = by == Platform and d.purchase == Renewing
pure def failRenewal(d: Domain, by: Sender): Domain = { ...d, purchase: Registered, order: "", renewalFailed: true }

pure def canExpire(d: Domain, now: int, by: Sender): bool =
  by == Platform and d.purchase == Registered and d.order == "" and not(d.asking) and now >= d.expires
pure def expire(d: Domain, now: int, by: Sender): Domain = goneFrom(d.app, d.host, d.bare, d.checks)

pure def dueAt(d: Domain): int =
  if (d.purchase != Registered or d.asking) -1
  else if (d.reminded < 2) reminderDue(d)
  else if (d.renews and d.order == "" and d.tries < renewTries) renewalDue(d)
  else if (d.order == "") d.expires
  else -1

pure def stepTheRegistrarIsAskedBeforeEachReminderAndRenewal(before: Domain, via: str, after: Domain): bool =
  (owned(before) and (after.reminded > before.reminded or (after.order != "" and after.order != before.order))) implies
    (after.asking and not(before.asking))

pure def stepTheRenewalPriceIsTheRegistrarsThen(before: Domain, via: str, after: Domain): bool =
  (owned(before) and owned(after) and after.price != before.price) implies (via == "quoted" and before.asking)

pure def stepNoRenewalIsKeptOnceSwitchedOff(before: Domain, via: str, after: Domain): bool =
  (via == "paid" and before.purchase == Registered and not(before.renews)) implies (after.purchase == Registered and after.order == "")

pure def stepARenewalIsTriedAtMostThreeTimesAYear(before: Domain, via: str, after: Domain): bool =
  after.tries > before.tries implies (via == "renew" and after.tries == before.tries + 1 and after.tries <= renewTries)

pure def stepTheNextRenewalDateIsInTheFuture(before: Domain, via: str, after: Domain): bool =
  via == "renew" implies (after.lastTried >= renewalDue(before) and renewalDue(after) > after.lastTried)

pure def renewalJustFailed(before: Domain, after: Domain): bool =
  owned(before) and owned(after) and after.renewalFailed and not(before.renewalFailed)
```

### A domain is bought, renewed and kept for its buyer

```quint
pure def sometimesBoughtAndActive(d: Domain): bool = d.purchase == Registered and d.standing == Active
pure def sometimesKeptForItsBuyer(d: Domain): bool = d.purchase == Registered and d.standing == NoDomain
pure def sometimesRenewed(d: Domain): bool = d.purchase == Registered and d.expires == 63072000000

pure val eval_witness_sometimesBoughtAndActive = (
  ("buy", "www.shop.example", "shop.example", "o1/p1", "per_1", "ord_1", 1200, Owner),
  ("priced", Platform),
  ("paid", "ord_1", { name: "Ada Lovelace", email: "ada@example.com", phone: "+44.2071234567", street: "1 High St", city: "London", region: "London", postcode: "N1 1AA", country: "GB" }, Billing),
  ("registered", 31536000000, Platform),
  ("seeRecord", "", Platform)
)
pure val eval_witness_sometimesKeptForItsBuyer = (
  ("buy", "www.shop.example", "shop.example", "o1/p1", "per_1", "ord_1", 1200, Owner),
  ("priced", Platform),
  ("paid", "ord_1", { name: "Ada Lovelace", email: "ada@example.com", phone: "+44.2071234567", street: "1 High St", city: "London", region: "London", postcode: "N1 1AA", country: "GB" }, Billing),
  ("registered", 31536000000, Platform),
  ("disconnect", "o1/p1", Owner),
  ("letGo", Platform)
)
pure val eval_witness_sometimesRenewed = (
  ("buy", "www.shop.example", "shop.example", "o1/p1", "per_1", "ord_1", 1200, Owner),
  ("priced", Platform),
  ("paid", "ord_1", { name: "Ada Lovelace", email: "ada@example.com", phone: "+44.2071234567", street: "1 High St", city: "London", region: "London", postcode: "N1 1AA", country: "GB" }, Billing),
  ("registered", 31536000000, Platform),
  ("remind", 28944000000, Platform),
  ("quoted", 1500, Platform),
  ("remind", 30931200000, Platform),
  ("quoted", 1500, Platform),
  ("renew", "ord_2", 31104000000, Platform),
  ("quoted", 1500, Platform),
  ("paid", "ord_2", { name: "Ada Lovelace", email: "ada@example.com", phone: "+44.2071234567", street: "1 High St", city: "London", region: "London", postcode: "N1 1AA", country: "GB" }, Billing),
  ("renewed", 63072000000, Platform)
)
```

### A renewal that was paid and that the registrar then refuses is refunded, and the domain waits for its buyer to renew it again or for its next try

```quint
pure def sometimesARenewalFailedAfterPaying(d: Domain): bool =
  d.purchase == Registered and d.renewalFailed and d.order == "" and d.expires == 31536000000 and d.reminded == 2

pure def sometimesARenewalIsTriedAgain(d: Domain): bool =
  d.purchase == Renewing and d.renewalFailed and d.tries == 2

pure val eval_witness_sometimesARenewalFailedAfterPaying = (
  ("buy", "www.shop.example", "shop.example", "o1/p1", "per_1", "ord_1", 1200, Owner),
  ("priced", Platform),
  ("paid", "ord_1", { name: "Ada Lovelace", email: "ada@example.com", phone: "+44.2071234567", street: "1 High St", city: "London", region: "London", postcode: "N1 1AA", country: "GB" }, Billing),
  ("registered", 31536000000, Platform),
  ("remind", 28944000000, Platform),
  ("quoted", 1500, Platform),
  ("remind", 30931200000, Platform),
  ("quoted", 1500, Platform),
  ("renew", "ord_2", 31104000000, Platform),
  ("quoted", 1500, Platform),
  ("paid", "ord_2", { name: "Ada Lovelace", email: "ada@example.com", phone: "+44.2071234567", street: "1 High St", city: "London", region: "London", postcode: "N1 1AA", country: "GB" }, Billing),
  ("failRenewal", Platform)
)
pure val eval_witness_sometimesARenewalIsTriedAgain = (
  ("buy", "www.shop.example", "shop.example", "o1/p1", "per_1", "ord_1", 1200, Owner),
  ("priced", Platform),
  ("paid", "ord_1", { name: "Ada Lovelace", email: "ada@example.com", phone: "+44.2071234567", street: "1 High St", city: "London", region: "London", postcode: "N1 1AA", country: "GB" }, Billing),
  ("registered", 31536000000, Platform),
  ("remind", 28944000000, Platform),
  ("quoted", 1500, Platform),
  ("remind", 30931200000, Platform),
  ("quoted", 1500, Platform),
  ("renew", "ord_2", 31104000000, Platform),
  ("notQuoted", Platform),
  ("renew", "ord_1", 31276800000, Platform),
  ("quoted", 1500, Platform),
  ("paid", "ord_1", { name: "Ada Lovelace", email: "ada@example.com", phone: "+44.2071234567", street: "1 High St", city: "London", region: "London", postcode: "N1 1AA", country: "GB" }, Billing)
)
```

## Story: Wire and tool bindings for domains

> As the control plane, I want the domain tools and wires declared beside
> their machine, so that connecting and buying are checked against the spec.

### Domains declares its tools

Reading a domain answers it without its registrant. Finding which app holds
a domain is for staff only, and answers the domain's name and its app and
nothing else.

```quint
import wire as W from "../kinds/wire"
import tool as T from "../kinds/tool"

pure val acceptProjectsReleaseDomains: W::Wire = {
  name: "projectsReleaseDomains", side: W::Accept, from: "projects",
  after: Set("purge"), to: "hosting__domains",
  does: "disconnect", as: "Projects", onRefused: W::Drop, machine: reflected
}
pure val acceptIdentityLeftDomains: W::Wire = {
  name: "identityLeftDomains", side: W::Accept, from: "identity",
  after: Set("deleteAccount"), to: "hosting__domains",
  does: "buyerLeave", as: "Platform", onRefused: W::Drop, machine: reflected
}

pure val toolReadDomain: T::Tool = {
  name: "readDomain", fullName: "hosting_readDomain", does: T::Reads, as: Set(),
  needs: "Nothing", surfaces: Set(T::Web), machine: reflected
}
pure val toolConnectDomain: T::Tool = {
  name: "connectDomain", fullName: "hosting_connectDomain", does: T::Sends("connect"),
  as: Set("Owner"), needs: "ManageDomains", surfaces: Set(T::Web), machine: reflected
}
pure val toolDisconnectDomain: T::Tool = {
  name: "disconnectDomain", fullName: "hosting_disconnectDomain", does: T::Sends("disconnect"),
  as: Set("Owner"), needs: "ManageDomains", surfaces: Set(T::Web), machine: reflected
}
pure val toolSearchDomains: T::Tool = {
  name: "searchDomains", fullName: "hosting_searchDomains", does: T::Reads, as: Set(),
  needs: "ManageDomains", surfaces: Set(T::Web), machine: reflected
}
pure val toolFindDomain: T::Tool = {
  name: "findDomain", fullName: "hosting_findDomain", does: T::Reads, as: Set(),
  needs: "Nothing", surfaces: Set(T::Web), machine: reflected
}
pure val toolMoveOutDomain: T::Tool = {
  name: "moveOutDomain", fullName: "hosting_moveOutDomain",
  does: T::Unmodeled("unlocks the domain at the registrar and hands its buyer the transfer code; the move itself is heard when the registrar no longer holds it"), as: Set(),
  needs: "ManageDomains", surfaces: Set(T::Web), machine: reflected
}
pure val toolBuyDomain: T::Tool = {
  name: "buyDomain", fullName: "hosting_buyDomain", does: T::Sends("buy"),
  as: Set("Owner"), needs: "ManageDomains", surfaces: Set(T::Web), machine: reflected
}
pure val toolUseDomain: T::Tool = {
  name: "useDomain", fullName: "hosting_useDomain", does: T::Sends("use"),
  as: Set("Owner"), needs: "ManageDomains", surfaces: Set(T::Web), machine: reflected
}
pure val toolSetRenewal: T::Tool = {
  name: "setRenewal", fullName: "hosting_setRenewal", does: T::Sends("setRenews"),
  as: Set("Owner"), needs: "ManageDomains", surfaces: Set(T::Web), machine: reflected
}
pure val toolRenewAgain: T::Tool = {
  name: "renewAgain", fullName: "hosting_renewAgain", does: T::Sends("renewAgain"),
  as: Set("Owner"), needs: "ManageDomains", surfaces: Set(T::Web), machine: reflected
}
```

### Domains asks Billing for each payment and refund, for each reminder and to tell the buyer when a renewal fails, and hears back when a payment clears or does not

Each reminder and each failed renewal names the page its email links to:
the Domain page of the project whose app the domain is on, or the buyer's
projects for a domain kept for them on no app.

```quint
pure val emitHostingOrderBilling: W::Wire = {
  name: "hostingOrderBilling", side: W::Emit, from: "hosting__domains",
  after: Set("priced", "quoted"), to: "billing",
  does: "openOrder", as: "Hosting", onRefused: W::Drop, machine: reflected
}
pure val acceptBillingPaidHosting: W::Wire = {
  name: "billingPaidHosting", side: W::Accept, from: "billing",
  after: Set("orderPaid"), to: "hosting__domains",
  does: "paid", as: "Billing", onRefused: W::Drop, machine: reflected
}
pure val acceptBillingUnpaidHosting: W::Wire = {
  name: "billingUnpaidHosting", side: W::Accept, from: "billing",
  after: Set("openOrder", "orderEnded", "orderFailed", "orderPaid"), to: "hosting__domains",
  does: "unpaid", as: "Billing", onRefused: W::Drop, machine: reflected
}
pure val emitHostingRefundBilling: W::Wire = {
  name: "hostingRefundBilling", side: W::Emit, from: "hosting__domains",
  after: Set("failRegistration", "failRenewal", "paid"), to: "billing",
  does: "refund", as: "Hosting", onRefused: W::Drop, machine: reflected
}
pure val emitHostingRemindBilling: W::Wire = {
  name: "hostingRemindBilling", side: W::Emit, from: "hosting__domains",
  after: Set("quoted", "notQuoted", "unpaid", "failRenewal"), to: "billing",
  does: "remindRenewal", as: "Hosting", onRefused: W::Drop, machine: reflected
}
```

### Domains tells the app that holds a domain each time the domain moves

Every step but a routine look again is told to the app that held the domain
before it or holds it after, so its project hears where the domain stands
now, as [Hosting](index.md#domains-tells-the-app-each-time-its-domain-moves-and-hearing-it-changes-nothing-of-the-app) says.

```quint
pure val emitDomainsMovedHosting: W::Wire = {
  name: "domainsMovedHosting", side: W::Emit, from: "hosting__domains",
  after: Set("connect", "seeRecord", "findProblem", "abandon", "disconnect", "letGo", "buy", "priced", "unavailable", "paid", "unpaid", "registered", "failRegistration", "use", "setRenews", "buyerLeave", "remind", "renew", "renewAgain", "quoted", "notQuoted", "movedOut", "renewed", "failRenewal", "expire"),
  to: "hosting", does: "hearDomain", as: "Domains", onRefused: W::Drop, machine: reflected
}
```
