# Tool

An external entry point into a VibeCloud area: an action or read offered to a
person in the web app, or to the build that runs on their behalf. Every tool is
declared beside the machine it drives and checked against that machine's
steps, admitted senders and identity permissions before any code is generated
(SPEC.md, "Kinds and instances").

## A tool on a machine

### A tool names its action, admitted senders, required permission and surfaces

`name` is the area-local key passed to `bindTools`; `fullName` is the globally
unique `<area>_<name>` identifier served over HTTP and MCP. `does` is
`Sends(step)` for a machine transition, `Reads` for a read-only query, or
`Unmodeled(why)` for an explicit boundary debt. `as` lists the machine senders
that may drive `step` (empty when the machine names no sender or the tool only
reads). `needs` names either `"Nothing"` or a `Permission` from
[Identity](../identity/index.md). `surfaces` lists where the tool is offered:
`Web` to a signed-in person in the web app, `Run` to a build holding a run
token.

```quint
import machine as M from "../machine"

type Surface = Web | Run
type ToolAction = Sends(str) | Reads | Unmodeled(str)
type Tool = {
  name: str,
  fullName: str,
  does: ToolAction,
  as: Set[str],
  needs: str,
  surfaces: Set[Surface],
  machine: M::MachineRef,
}

pure val knownPermissions: Set[str] = Set(
  "Nothing",
  "DeleteOrganization", "ManageMembers", "ManageSecrets", "ManageDomains",
  "ApproveProduction", "DeleteProject", "Build", "Preview", "RequestProduction",
  "SeeUsage", "ManageCards", "SeeInvoices", "SetCaps", "Comment", "ReadRecord",
  "RenameOrganization", "Clone"
)
```

### Every tool has a non-empty name, fullName and at least one surface

```quint
pure def wfToolFieldsNonEmpty(t: Tool): Set[str] =
  Set(
    if (t.name == "") "name" else "",
    if (t.fullName == "") "fullName" else "",
    if (t.surfaces.size() == 0) "surfaces" else ""
  ).filter(s => s != "")
```

### Every tool's permission is Nothing or a permission of identity's table

```quint
pure def wfNeedsValid(t: Tool): Set[str] =
  if (knownPermissions.contains(t.needs)) Set() else Set(t.needs)
```

### A mutating tool drives a step of its machine, and an unmodeled tool states why

```quint
pure def wfDrives(t: Tool): Set[str] =
  match t.does {
    | Sends(step) => if (t.machine.steps.contains(step)) Set() else Set(step)
    | Reads => Set()
    | Unmodeled(why) => if (why != "") Set() else Set("unmodeled reason is empty")
  }
```

### Every sender named by a mutating tool is admitted by its step's guard

Where the machine names no sender, `as` is empty; where it names senders, a
mutating tool lists at least one sender and every sender it lists is admitted
by that step's guard. A read-only tool drives no step and lists no sender.

```quint
pure def wfSenderAdmitted(t: Tool): Set[(str, str)] =
  match t.does {
    | Sends(step) =>
      if (t.machine.senders.size() == 0)
        t.as.map(s => (step, s))
      else if (t.as.size() == 0)
        Set((step, ""))
      else
        t.as.filter(s => not(t.machine.admits.contains((step, s)))).map(s => (step, s))
    | Reads => t.as.map(s => ("Reads", s))
    | Unmodeled(_) => Set()
  }
```

### No two tools in the project share a fullName

```quint
pure def wfAllFullNamesDistinct(ts: List[Tool]): Set[str] =
  ts.indices()
    .filter(i => ts.indices().exists(j => i != j and ts.nth(i).fullName == ts.nth(j).fullName))
    .map(i => ts.nth(i).fullName)
```

### No two tools on the same machine share a local name

```quint
pure def wfAllNamesDistinctPerMachine(ts: List[Tool]): Set[(str, str)] =
  ts.indices()
    .filter(i => ts.indices().exists(j =>
      i != j and ts.nth(i).machine.spec == ts.nth(j).machine.spec and ts.nth(i).name == ts.nth(j).name))
    .map(i => (ts.nth(i).machine.spec, ts.nth(i).name))
```
