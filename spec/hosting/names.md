# Names

Every app's name, kept once for all of slop.tech on the platform. The name
is the app's address: `<name>.slop.tech` for the published app and
`<name>--preview.slop.tech` for its preview, so no two apps hold one name.
Why: [PRD, Preview, publish and domains](../product/prd.md#preview-publish-and-domains).

## Story: Name my app

> As a person making an app, I want to choose its address, be told plainly
> when a name cannot be had and offered one that can, and rename it later,
> so that people find my app under a name I chose.

### The platform keeps each app's one name and the names staff reserved

A project is named by its owner's space and its id together, so a claim made
in one space never touches a project of another. A person claims and
renames a name for a project they may build in, and only while that project
exists and is not deleted; both are checked where they ask, so here the
person is only a Person. Projects release a purged project's name, and
Staff keep the reserved list.

```quint
type Sender = Person | Staff | Projects
type Claim = { name: str, project: str }
type Refusal = Free | Malformed | Reserved | Taken | LooksLikeABrand
type Names = { claims: List[Claim], reserved: List[str] }

pure val initial: Names = { claims: List(), reserved: List() }

pure val nameValues = Set("shop", "paypa1", "shop-2")
pure val projectValues = Set("p1", "p2")

pure def holds(n: Names, project: str): bool = n.claims.some(c => c.project == project)
pure def claimed(n: Names, name: str): bool = n.claims.some(c => c.name == name)
pure def nameOf(n: Names, project: str): str =
  n.claims.foldl("", (found, c) => if (c.project == project) c.name else found)
```

### A name is refused when it is not an address, is reserved, is another app's, or imitates a known brand

What makes a name an address and what imitates a brand, digits written for
letters included ("paypa1", "g00gle"), is the shell's to say; the refusal
names the first reason that holds, and the person is offered a name that is
itself free.

```quint
const wellFormed: (str) => bool
const imitatesABrand: (str) => bool

pure def refusal(n: Names, name: str, project: str): Refusal =
  if (not(wellFormed(name))) Malformed
  else if (n.reserved.includes(name)) Reserved
  else if (n.claims.some(c => c.name == name and c.project != project)) Taken
  else if (imitatesABrand(name)) LooksLikeABrand
  else Free
```

### A project claims one free name

A project may claim the name it already holds again: that changes nothing
here, and its builds are told the name once more, so a project named
before its builds kept the name learns it as Create app starts.

```quint
pure def canClaim(n: Names, name: str, project: str, by: Sender): bool =
  by == Person and project != "" and (not(holds(n, project)) or nameOf(n, project) == name) and refusal(n, name, project) == Free
pure def claim(n: Names, name: str, project: str, by: Sender): Names =
  if (holds(n, project)) n else { ...n, claims: n.claims.append({ name: name, project: project }) }
```

### Renaming an app gives it a free name and lets its old one go

The old address stops working, and the person is told so before.

```quint
pure def canRename(n: Names, name: str, project: str, by: Sender): bool =
  by == Person and holds(n, project) and nameOf(n, project) != name and refusal(n, name, project) == Free
pure def rename(n: Names, name: str, project: str, by: Sender): Names =
  { ...n, claims: n.claims.select(c => c.project != project).append({ name: name, project: project }) }
```

### A purged project's name is released

A deleted project keeps its name for the 30 days it can be restored.

```quint
pure def canRelease(n: Names, project: str, by: Sender): bool = by == Projects and holds(n, project)
pure def release(n: Names, project: str, by: Sender): Names =
  { ...n, claims: n.claims.select(c => c.project != project) }
```

### Staff reserve a name nobody holds, and let a reserved name go

Each reserving and letting go goes in the platform's record, under Staff,
naming the staff member and the name.

```quint
pure def canReserve(n: Names, name: str, by: Sender): bool =
  by == Staff and not(claimed(n, name)) and not(n.reserved.includes(name))
pure def reserve(n: Names, name: str, by: Sender): Names = { ...n, reserved: n.reserved.append(name) }

pure def canUnreserve(n: Names, name: str, by: Sender): bool = by == Staff and n.reserved.includes(name)
pure def unreserve(n: Names, name: str, by: Sender): Names = { ...n, reserved: n.reserved.select(r => r != name) }
```

### A name belongs to at most one app, an app has at most one name, and a reserved name belongs to none

```quint
pure def alwaysANameIsOneAppsAlone(n: Names): bool =
  n.claims.every(c =>
    n.claims.select(d => d.name == c.name).length() == 1 and
    n.claims.select(d => d.project == c.project).length() == 1 and
    not(n.reserved.includes(c.name)) and c.project != "")
```

### Two apps are named, and one of them renamed

```quint
pure def sometimesTwoAppsNamed(n: Names): bool = n.claims.length() >= 2

pure def sometimesARenamedApp(n: Names): bool = n.claims.some(c => c.name == "shop-2" and c.project == "p1")
```

## Story: Wire and tool bindings for names

> As the control plane, I want the names' tools declared beside their
> machine, so that claiming and renaming are checked against the spec.

### Names declares its tools

A claim or a rename runs on the platform but is asked for a project, by
someone who may build in it, and the project's builds are told the name.

```quint
import tool as T from "../kinds/tool"
import wire as W from "../kinds/wire"

pure val acceptProjectsReleaseNames: W::Wire = {
  name: "projectsReleaseNames", side: W::Accept, from: "projects",
  after: Set("purge"), to: "hosting__names",
  does: "release", as: "Projects", onRefused: W::Drop, machine: reflected
}
pure val emitNamesNameBuilds: W::Wire = {
  name: "namesNameBuilds", side: W::Emit, from: "hosting__names",
  after: Set("claim", "rename"), to: "builds",
  does: "nameApp", as: "Names", onRefused: W::Drop, machine: reflected
}

pure val toolCheckName: T::Tool = {
  name: "checkName", fullName: "hosting_checkName", does: T::Reads, as: Set(),
  needs: "Nothing", surfaces: Set(T::Web), machine: reflected
}
pure val toolClaimName: T::Tool = {
  name: "claimName", fullName: "hosting_claimName", does: T::Sends("claim"),
  as: Set("Person"), needs: "Build", surfaces: Set(T::Web), machine: reflected
}
pure val toolRenameApp: T::Tool = {
  name: "renameApp", fullName: "hosting_renameApp", does: T::Sends("rename"),
  as: Set("Person"), needs: "Build", surfaces: Set(T::Web), machine: reflected
}
pure val toolReserveName: T::Tool = {
  name: "reserveName", fullName: "hosting_reserveName", does: T::Sends("reserve"),
  as: Set("Staff"), needs: "Nothing", surfaces: Set(T::Web), machine: reflected
}
pure val toolUnreserveName: T::Tool = {
  name: "unreserveName", fullName: "hosting_unreserveName", does: T::Sends("unreserve"),
  as: Set("Staff"), needs: "Nothing", surfaces: Set(T::Web), machine: reflected
}
```
