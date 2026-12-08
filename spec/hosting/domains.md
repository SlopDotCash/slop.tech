# Domains

A domain of the person's own on one app: connected by adding one record at
their domain company, after which the published app answers on it. Which
app holds a domain is kept by slop.tech itself, never by the provider that
serves it. Where a
domain stands is said in four words: Setting up, Active, Needs attention and
Disconnecting.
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
domain that is still disconnecting, and asking for a whole domain such as
example.com, which needs a part before it such as www.

```quint
import identity as I from "../identity"
type Sender = Owner | Editor | Viewer | Outsider | Staff | Platform | Projects
type Standing = NoDomain | SettingUp | Active | NeedsAttention | Disconnecting
type Problem = NoProblem | RecordMissing | RecordWrong | DomainRefused
type Domain = { host: str, app: str, standing: Standing, problem: Problem, checks: int }

pure val initial: Domain = { host: "", app: "", standing: NoDomain, problem: NoProblem, checks: 0 }

pure val hostValues = Set("shop.example")
pure val appValues = Set("o1/p1", "o2/p1")

pure def roleOf(by: Sender): I::Role =
  if (by == Owner) I::Owner else if (by == Editor) I::Editor else if (by == Viewer) I::Viewer
  else if (by == Staff) I::Staff else I::Outsider
pure def mayManage(by: Sender): bool = by == Owner

pure def heldElsewhere(d: Domain, app: str): bool = d.standing != NoDomain and d.app != app
pure val inUseElsewhere: str = "This domain is already in use on another site. Remove it there, then try again."
pure val oneAtATime: str = "This app already has a domain. Disconnect it first."
pure val stillDisconnecting: str = "This domain is still disconnecting. Try again in a minute."
pure val needsAPart: str = "Use an address with a part before your domain, such as www.example.com."
```

### Only a sender whose role may manage domains connects or disconnects one, as the permission table says

```quint
pure def lawMayManageIsIdentitys(by: Sender): bool = mayManage(by) iff I::may(roleOf(by), I::ManageDomains)
```

### Connecting a domain no app holds shows its one record and waits until the record is seen

A domain another app already holds is refused, and nothing of the app that
holds it changes.

```quint
pure def canConnect(d: Domain, host: str, app: str, by: Sender): bool =
  mayManage(by) and d.standing == NoDomain and host != "" and app != ""
pure def connect(d: Domain, host: str, app: str, by: Sender): Domain =
  { ...d, host: host, app: app, standing: SettingUp, problem: NoProblem, checks: 0 }
```

### Only the app that holds a domain lets it go, and nothing else changes which app holds it

```quint
pure def stepOnlyItsAppLetsADomainGo(before: Domain, via: str, after: Domain): bool =
  before.app != "" implies (after.app == before.app or (via == "letGo" and after.app == ""))
```

### A domain becomes Active only once the Platform has seen its record

```quint
pure def canSeeRecord(d: Domain, by: Sender): bool =
  by == Platform and (d.standing == SettingUp or d.standing == NeedsAttention)
pure def seeRecord(d: Domain, by: Sender): Domain = { ...d, standing: Active, problem: NoProblem, checks: 0 }

pure def stepOnlyASeenRecordActivates(before: Domain, via: str, after: Domain): bool =
  (after.standing == Active and before.standing != Active) implies via == "seeRecord"
```

### The Platform looks again at every connected domain: every minute for an hour after it is connected or a problem is found, then every hour; every hour while it is Active; and every minute while it is disconnecting, until it is let go

A domain whose record was removed or changed after it became Active is
found this way, and a disconnect that did not finish is tried again.

```quint
pure def canCheckAgain(d: Domain, by: Sender): bool = by == Platform and d.standing != NoDomain
pure def checkAgain(d: Domain, by: Sender): Domain = { ...d, checks: d.checks + 1 }

pure val minuteChecks: int = 60

pure def minutesToNextCheck(d: Domain): int =
  if (d.standing == NoDomain) 0
  else if (d.standing == Active) 60
  else if (d.standing == Disconnecting) 1
  else if (d.checks < minuteChecks) 1
  else 60
```

### A domain whose record goes missing or wrong needs attention, and says what to do

A domain still setting up needs attention as soon as its record is seen
pointing somewhere else, or once an hour of checks has passed without the
record being seen. A domain the provider refuses to serve needs attention at
once.

```quint
pure def problemSeen(d: Domain, recordElsewhere: bool, providerRefuses: bool): Problem =
  if (providerRefuses) DomainRefused
  else if (recordElsewhere) RecordWrong
  else if (d.standing == SettingUp and d.checks < minuteChecks) NoProblem
  else RecordMissing

pure def canFindProblem(d: Domain, problem: Problem, by: Sender): bool =
  by == Platform and problem != NoProblem and (d.standing == SettingUp or d.standing == Active or d.standing == NeedsAttention)
pure def findProblem(d: Domain, problem: Problem, by: Sender): Domain = { ...d, standing: NeedsAttention, problem: problem, checks: 0 }

pure def whatToDo(p: Problem): str =
  if (p == RecordMissing) "Add the record shown here at your domain company."
  else if (p == RecordWrong) "The record at your domain company does not match. Change it to the one shown here."
  else if (p == DomainRefused) "This domain can't be used here. Check it is spelled right, or use another domain."
  else ""
```

### Disconnecting a domain stops the app answering on it, and the domain is gone once the Platform has let it go

Only the app that holds the domain disconnects it: its owner, or
[Projects](../projects/index.md#after-30-days-the-sweeper-purges-a-deleted-project-its-records-go-with-it-and-a-purged-project-is-gone-for-ever)
when the project is purged, so the domain can be connected to another app.

```quint
pure def canDisconnect(d: Domain, app: str, by: Sender): bool =
  (mayManage(by) or by == Projects) and d.app == app and (d.standing == SettingUp or d.standing == Active or d.standing == NeedsAttention)
pure def disconnect(d: Domain, app: str, by: Sender): Domain = { ...d, standing: Disconnecting, problem: NoProblem }

pure def canLetGo(d: Domain, by: Sender): bool = by == Platform and d.standing == Disconnecting
pure def letGo(d: Domain, by: Sender): Domain = initial
```

### The published app answers on a domain only while it is Active

```quint
pure def answersOn(d: Domain, host: str): bool = d.standing == Active and d.host == host and host != ""
```

### A domain has a name and an app exactly while it is connected, and a problem exactly while it needs attention

```quint
pure def alwaysADomainIsWhereItStands(d: Domain): bool =
  ((d.standing == NoDomain) iff (d.host == "")) and
  ((d.standing == NoDomain) iff (d.app == "")) and
  ((d.standing == NeedsAttention) iff (d.problem != NoProblem)) and
  d.checks >= 0
```

### A connected domain becomes Active

```quint
pure def sometimesActive(d: Domain): bool = d.standing == Active

pure def sometimesNeedsAttention(d: Domain): bool = d.standing == NeedsAttention
```

## Story: Wire and tool bindings for domains

> As the control plane, I want the domain tools and wires declared beside
> their machine, so that connecting is checked against the spec.

### Domains declares its tools

```quint
import wire as W from "../kinds/wire"
import tool as T from "../kinds/tool"

pure val acceptProjectsReleaseDomains: W::Wire = {
  name: "projectsReleaseDomains", side: W::Accept, from: "projects",
  after: Set("purge"), to: "hosting__domains",
  does: "disconnect", as: "Projects", onRefused: W::Drop, machine: reflected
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
```
