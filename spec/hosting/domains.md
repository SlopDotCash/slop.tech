# Domains

A domain of the person's own on one app: connected by adding one record at
their domain company, after which the published app answers on it. Where a
domain stands is said in four words: Setting up, Active, Needs attention and
Disconnecting.
Why: [PRD, Preview, publish and domains](../product/prd.md#preview-publish-and-domains).

## Story: Use a domain I own

> As a person with a published app, I want to connect a domain I own by
> adding one record where I bought it, so that my app answers at my own
> address without my learning how domains work.

### An app has at most one domain, where it stands, and what needs doing when it needs attention

Someone who may manage the project's domains connects and disconnects it;
the Platform reports what the domain company's record and the certificate
say.

```quint
import identity as I from "../identity"
type Sender = Owner | Admin | Developer | Outsider | Staff | Platform
type Standing = NoDomain | SettingUp | Active | NeedsAttention | Disconnecting
type Problem = NoProblem | RecordMissing | RecordWrong | Refused
type Domain = { host: str, standing: Standing, problem: Problem, checks: int }

pure val initial: Domain = { host: "", standing: NoDomain, problem: NoProblem, checks: 0 }

pure val hostValues = Set("shop.example", "www.shop.example")

pure def roleOf(by: Sender): I::Role =
  if (by == Owner) I::Owner else if (by == Admin) I::Admin else if (by == Developer) I::Developer
  else if (by == Staff) I::Staff else I::Outsider
pure def mayManage(by: Sender): bool = by == Owner or by == Admin
```

### Only a sender whose role may manage domains connects or disconnects one, as the permission table says

```quint
pure def lawMayManageIsIdentitys(by: Sender): bool = mayManage(by) iff I::may(roleOf(by), I::ManageDomains)
```

### Connecting a domain shows its one record and waits until the record is seen

```quint
pure def canConnect(d: Domain, host: str, by: Sender): bool = mayManage(by) and d.standing == NoDomain and host != ""
pure def connect(d: Domain, host: str, by: Sender): Domain = { ...d, host: host, standing: SettingUp, problem: NoProblem }
```

### A domain becomes Active only once the Platform has seen its record

```quint
pure def canSeeRecord(d: Domain, by: Sender): bool =
  by == Platform and (d.standing == SettingUp or d.standing == NeedsAttention)
pure def seeRecord(d: Domain, by: Sender): Domain = { ...d, standing: Active, problem: NoProblem }

pure def stepOnlyASeenRecordActivates(before: Domain, via: str, after: Domain): bool =
  (after.standing == Active and before.standing != Active) implies via == "seeRecord"
```

### The Platform looks again at a connected domain, every minute while it is setting up or needs attention and every hour while it is Active

A domain whose record was removed or changed after it became Active is
found this way.

```quint
pure def canCheckAgain(d: Domain, by: Sender): bool =
  by == Platform and (d.standing == SettingUp or d.standing == Active or d.standing == NeedsAttention)
pure def checkAgain(d: Domain, by: Sender): Domain = { ...d, checks: d.checks + 1 }
```

### A domain whose record goes missing or wrong needs attention, and says what to do

A domain another app already holds is refused, and nothing of the app that
holds it changes.

```quint
pure def canFindProblem(d: Domain, problem: Problem, by: Sender): bool =
  by == Platform and problem != NoProblem and (d.standing == SettingUp or d.standing == Active or d.standing == NeedsAttention)
pure def findProblem(d: Domain, problem: Problem, by: Sender): Domain = { ...d, standing: NeedsAttention, problem: problem }

pure def whatToDo(p: Problem): str =
  if (p == RecordMissing) "Add the record shown here at your domain company."
  else if (p == RecordWrong) "The record at your domain company does not match. Change it to the one shown here."
  else if (p == Refused) "This domain is already in use on another site. Remove it there, then try again."
  else ""
```

### Disconnecting a domain stops the app answering on it, and the domain is gone once the Platform has let it go

```quint
pure def canDisconnect(d: Domain, by: Sender): bool =
  mayManage(by) and (d.standing == SettingUp or d.standing == Active or d.standing == NeedsAttention)
pure def disconnect(d: Domain, by: Sender): Domain = { ...d, standing: Disconnecting, problem: NoProblem }

pure def canLetGo(d: Domain, by: Sender): bool = by == Platform and d.standing == Disconnecting
pure def letGo(d: Domain, by: Sender): Domain = { ...d, host: "", standing: NoDomain, problem: NoProblem }
```

### The published app answers on a domain only while it is Active

```quint
pure def answersOn(d: Domain, host: str): bool = d.standing == Active and d.host == host and host != ""
```

### A domain has a name exactly while it is connected, and a problem exactly while it needs attention

```quint
pure def alwaysADomainIsWhereItStands(d: Domain): bool =
  ((d.standing == NoDomain) iff (d.host == "")) and
  ((d.standing == NeedsAttention) iff (d.problem != NoProblem)) and
  d.checks >= 0
```

### A connected domain becomes Active

```quint
pure def sometimesActive(d: Domain): bool = d.standing == Active

pure def sometimesNeedsAttention(d: Domain): bool = d.standing == NeedsAttention
```

## Story: Wire and tool bindings for domains

> As the control plane, I want the domain tools declared beside their
> machine, so that connecting is checked against the spec.

### Domains declares its tools

```quint
import tool as T from "../kinds/tool"

pure val toolReadDomain: T::Tool = {
  name: "readDomain", fullName: "hosting_readDomain", does: T::Reads, as: Set(),
  needs: "Nothing", surfaces: Set(T::Web), machine: reflected
}
pure val toolConnectDomain: T::Tool = {
  name: "connectDomain", fullName: "hosting_connectDomain", does: T::Sends("connect"),
  as: Set("Owner", "Admin"), needs: "ManageDomains", surfaces: Set(T::Web), machine: reflected
}
pure val toolDisconnectDomain: T::Tool = {
  name: "disconnectDomain", fullName: "hosting_disconnectDomain", does: T::Sends("disconnect"),
  as: Set("Owner", "Admin"), needs: "ManageDomains", surfaces: Set(T::Web), machine: reflected
}
```
