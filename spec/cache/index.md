# Cache

One cache entry's life: something a container, a check or the builder's own
machine produced once (installed packages, a build output, a proof result)
and that every later run restores instead of producing again. Times are
whole days. An entry counts by the bytes it stores; the model counts them in
whole gigabytes, its unit.
Why: [PRD, Cache](../product/prd.md#cache).

## Story: Never install twice

> As a builder, I want everything my project generates cached once and
> restored in every container, every check and on my own machine, so that
> nothing is installed or built twice.

### An entry is absent, cached, expired, evicted or purged

`hits` counts restores by the project that owns the entry (its runs and its
builders' own machines), `relied` those of them by a check on a merged
change, and `lent` restores by another project. `others` is the gigabytes
the organization's other entries hold. `isPublic` says the content is a
public package or toolchain that anyone may download, and `deleted` that the
project owning the entry is deleted. Six actors reach it: `Run`, a run of
the owning project; `TrustedRun`, that project's check on a merged change,
the run of the
[checks](../checks/index.md#a-run-takes-a-push-or-a-merge-through-ten-stages-in-order-and-is-running-passed-failed-or-cancelled)
on main that every merge starts; `LocalMachine`, the builder's own computer,
signed in to the project from a terminal; `Outsider`, a run of any other
project, in this organization or another; `Platform`, VibeCloud itself; and
the `Sweeper`.

```quint
type Phase = Absent | Cached | Expired | Evicted | Purged
type Kind = BuildOutput | InstalledPackages | PackageStore | ProofResults | Browsers | Toolchains
type Actor = Run | TrustedRun | LocalMachine | Outsider | Platform | Sweeper
type Entry = {
  phase: Phase, kind: Kind, writer: Actor, isPublic: bool, recorded: int, digest: int, gb: int,
  unused: int, writes: int, hits: int, relied: int, lent: int, others: int, deleted: bool
}

pure val initial: Entry = {
  phase: Absent, kind: BuildOutput, writer: Run, isPublic: false, recorded: 0, digest: 0, gb: 0,
  unused: 0, writes: 0, hits: 0, relied: 0, lent: 0, others: 0, deleted: false
}
```

### A cached entry's content always matches the hash recorded when it was written

An entry is stored under the hash of what produced it; `recorded` is the hash
of its content written with it, and `digest` the hash of the bytes stored.

```quint
pure def intact(recorded: int, digest: int): bool = recorded == digest
pure val recordedValues = Set(1, 2)
pure val digestValues = Set(1, 2)
pure def alwaysCachedIsIntact(e: Entry): bool = e.phase == Cached implies intact(e.recorded, e.digest)
```

### What is cached is restored, not produced again

A second write of a cached entry is refused: its content is already there.

```quint
pure def stepCachedIsNotWrittenAgain(before: Entry, after: Entry): bool =
  before.phase == Cached implies after.writes == before.writes
```

### Only a cached entry is restored, and a restore counts as a use

```quint
pure def stepOnlyCachedIsRestored(before: Entry, after: Entry): bool =
  (after.hits > before.hits or after.lent > before.lent) implies (before.phase == Cached and after.unused == 0)
```

### An entry that exists was written, and its counts are never negative

```quint
pure def alwaysCountsAreSound(e: Entry): bool =
  e.writes >= 0 and e.hits >= 0 and e.relied >= 0 and e.lent >= 0 and
  (e.phase != Absent implies e.writes >= 1)
```

### One write can serve many restores

```quint
pure def sometimesRestoredNotRebuilt(e: Entry): bool = e.writes == 1 and e.hits >= 3
```

## Story: Keep my cache mine

> As an owner, I want my project's cache read and written only by that
> project's own runs, so that no other project's run sees its outputs or
> plants results among them.

### VibeCloud fetches every public package and toolchain, the project's runs write every kind of their own content, and the builder's own machine only build outputs and installed packages

A public package or toolchain that a run or the builder's own machine needs
is always fetched by VibeCloud into the shared store, never by the run, so
it is shared, free and counted against no quota; VibeCloud writes nothing
else. A run of the project writes a package store or toolchain entry only
for content that is not public, such as a private package, and caches every
other kind it produced, proof results too (the Quint and Dafny results of a
check's Model and Proofs stages), so a push whose inputs have not changed
does not prove again; but a proof result is trusted only when a trusted run,
a check on a merged change, wrote it. The builder's own machine writes only
build outputs and installed packages: never proof results, the package
store or toolchains. Another project's run and the sweeper write nothing.

```quint
pure def shareable(kind: Kind): bool = kind == PackageStore or kind == Toolchains
pure def localKind(kind: Kind): bool = kind == BuildOutput or kind == InstalledPackages
pure def mayWrite(kind: Kind, isPublic: bool, who: Actor): bool =
  if (isPublic) shareable(kind) and who == Platform
  else if (who == LocalMachine) localKind(kind)
  else who == Run or who == TrustedRun
pure def trusted(kind: Kind, writer: Actor): bool = kind != ProofResults or writer == TrustedRun
pure def alwaysWriterIsAllowed(e: Entry): bool = e.phase == Cached implies mayWrite(e.kind, e.isPublic, e.writer)
```

### A public package or toolchain that is cached was fetched by VibeCloud

```quint
pure def alwaysPublicIsFetchedByVibeCloud(e: Entry): bool =
  (e.phase == Cached and e.isPublic) implies e.writer == Platform
```

### The builder's own machine never writes a proof result

So no check, on a push or on a merged change, ever restores a proof result
that a person's computer produced.

```quint
pure def alwaysNoProofFromTheBuildersMachine(e: Entry): bool =
  not(e.kind == ProofResults and e.writer == LocalMachine)
```

### The builder's own machine restores and writes the project's cache only while a person who may build there is signed in on it

The machine holds the credential that signing in from a terminal paired
with the person
([Handoff](../handoff/index.md#sign-in-from-a-terminal-shows-a-device-code-and-only-the-person-confirms-it)).
`paired` says that it still does and that the person may still build in the
project; once they may not, or forget the computer, it restores and writes
nothing.

```quint
pure def signedIn(who: Actor, paired: bool): bool = who != LocalMachine or paired
```

### A writer stores an entry that is not cached, when its content matches its hash and it fits in the quota

What VibeCloud stored is shared with every project, counts against no
quota and is billed to no organization; everything else is its project's alone and counts against its
organization's quota, and storing it evicts just enough of that
organization's other entries to make room. An entry larger than the whole
quota is refused. A new write starts the entry's restore counts and its
unused days again. Nothing is written for a deleted or purged project.

```quint
pure def canStore(e: Entry, kind: Kind, recorded: int, digest: int, gb: int, isPublic: bool, by: Actor, paired: bool): bool =
  e.phase != Cached and e.phase != Purged and not(e.deleted) and intact(recorded, digest) and
  mayWrite(kind, isPublic, by) and signedIn(by, paired) and
  0 < gb and (by == Platform or gb <= quotaGb)
pure def store(e: Entry, kind: Kind, recorded: int, digest: int, gb: int, isPublic: bool, by: Actor, paired: bool): Entry = {
  ...e, phase: Cached, kind: kind, writer: by, isPublic: isPublic,
  recorded: recorded, digest: digest, gb: gb, unused: 0, writes: e.writes + 1, hits: 0, relied: 0, lent: 0,
  others: if (by == Platform) e.others else e.others - evicted(e.others, gb)
}
```

### The project restores its own entries, a check on a merged change only trusted ones, and any other project only shared ones

The project's own runs and the builder's own machine, while a person who
may build is signed in on it, restore every entry of the project and every
shared one. An ordinary run cannot plant a pass that a merged change is then
judged by: whatever proof result such a check relied on, a trusted run
wrote. A check on a merged change that finds no trusted result for its
inputs runs its Model and Proofs stages again
([Checks](../checks/index.md#a-run-on-main-reuses-its-model-and-proof-results-only-when-a-trusted-run-wrote-them)).
Nothing restores an entry of a deleted project.

```quint
pure def mayRead(e: Entry, who: Actor, paired: bool): bool =
  signedIn(who, paired) and
    (who == Run or who == TrustedRun or who == LocalMachine or (who == Outsider and shared(e)))
pure def canHit(e: Entry, by: Actor, paired: bool): bool =
  e.phase == Cached and not(e.deleted) and mayRead(e, by, paired) and
  (by == TrustedRun implies trusted(e.kind, e.writer))
pure def hit(e: Entry, by: Actor, paired: bool): Entry =
  if (by == Outsider) { ...e, unused: 0, lent: e.lent + 1 }
  else { ...e, unused: 0, hits: e.hits + 1, relied: if (by == TrustedRun) e.relied + 1 else e.relied }
pure def alwaysReliedOnIsTrusted(e: Entry): bool = e.relied > 0 implies trusted(e.kind, e.writer)
```

### A shared entry is a public package or toolchain that VibeCloud fetched, and nothing else is shared

```quint
pure def shared(e: Entry): bool = e.writer == Platform
pure def alwaysSharedIsPublic(e: Entry): bool = shared(e) implies (shareable(e.kind) and e.isPublic)
```

### An entry another project restored is shared

```quint
pure def alwaysLentIsShared(e: Entry): bool = e.lent > 0 implies shared(e)
```

### A trusted run's proof result is restored by a later check on a merged change

```quint
pure def sometimesTrustedProofRestored(e: Entry): bool =
  e.kind == ProofResults and e.writer == TrustedRun and e.relied >= 1
```

### An ordinary run's proof result is restored by a later ordinary run

```quint
pure def sometimesOwnProofReused(e: Entry): bool = e.kind == ProofResults and e.writer == Run and e.hits >= 1
```

### Another project restores a toolchain VibeCloud fetched

```quint
pure def sometimesToolchainLent(e: Entry): bool = e.kind == Toolchains and e.lent >= 1
```

### A project's run caches a toolchain that is not public, for that project alone

```quint
pure def sometimesPrivateToolchainCached(e: Entry): bool =
  e.phase == Cached and e.kind == Toolchains and not(e.isPublic) and e.writer == Run
```

### The builder's own machine caches a build output that the project restores

```quint
pure def sometimesBuiltOnTheBuildersMachine(e: Entry): bool =
  e.phase == Cached and e.kind == BuildOutput and e.writer == LocalMachine and e.hits >= 1
```

## Story: Forget what nobody uses

> As the person paying, I want cache entries nobody restores to expire on a
> schedule I can read, and my organization's cache capped, so that storage
> never grows without limit.

### Build outputs and installed packages are kept 14 days unused, everything else 30

```quint
pure val shortLife = 14
pure val longLife = 30
pure val daysValues = Set(1, 7, 14, 30)
pure def limitOf(kind: Kind): int =
  if (kind == BuildOutput or kind == InstalledPackages) shortLife else longLife
```

### Days unused grow with time for a cached entry, and the count stops at the entry's limit

```quint
pure def atMost(a: int, b: int): int = if (a < b) a else b
pure def canElapse(e: Entry, days: int): bool = days > 0 and e.phase == Cached and not(e.deleted)
pure def elapse(e: Entry, days: int): Entry = { ...e, unused: atMost(e.unused + days, limitOf(e.kind)) }
pure def alwaysUnusedWithinLimit(e: Entry): bool = 0 <= e.unused and e.unused <= limitOf(e.kind)
```

### Only the sweeper expires an entry, and only one unused to its limit whose project is not deleted

```quint
pure def canExpire(e: Entry, by: Actor): bool =
  by == Sweeper and e.phase == Cached and not(e.deleted) and e.unused >= limitOf(e.kind)
pure def expire(e: Entry, by: Actor): Entry = { ...e, phase: Expired }
```

### An entry unused to its limit is expired, unless it is restored or evicted or its project deleted first

The sweeper does not leave it: it does not stay cached and unused for ever.

```quint
pure def leadsToForgotten(e: Entry, later: Entry): bool =
  (e.phase == Cached and not(e.deleted) and e.unused >= limitOf(e.kind)) implies
    (later.phase != Cached or later.unused < limitOf(later.kind) or later.deleted)
pure val fair_expire = "weak"
```

### An organization holds at most 20 GB: making room for an entry evicts just enough

Only the organization's own entries of projects that are not deleted
count, each by the bytes it stores, and the quota compares their sum with
20 GB; the model counts that sum in whole gigabytes, and a cached entry in
it is never empty. Making room evicts nothing while the incoming entry fits,
and otherwise exactly what brings the organization back to its quota.

```quint
pure val quotaGb = 20
pure val usedValues = Set(0, 5, 19, 20)
pure val incomingValues = Set(1, 2, 20, 25)
pure val gbValues = Set(1, 5, 20, 25)
pure def evicted(used: int, incoming: int): int =
  if (used + incoming > quotaGb) used + incoming - quotaGb else 0
pure def lawEvictionKeepsTheQuota(used: int, incoming: int): bool =
  val gone = evicted(used, incoming)
  (0 <= used and used <= quotaGb and 0 <= incoming and incoming <= quotaGb) implies
    (0 <= gone and gone <= used and
      (if (used + incoming <= quotaGb) gone == 0 else used + incoming - gone == quotaGb))
pure def mine(e: Entry): int = if (e.phase == Cached and not(shared(e)) and not(e.deleted)) e.gb else 0
pure def held(e: Entry): int = e.others + mine(e)
pure def alwaysWithinQuota(e: Entry): bool =
  0 <= e.others and (e.phase == Cached implies e.gb > 0) and held(e) <= quotaGb
```

### An entry of the project is never larger than the whole quota

Discovered by the proof: without it, restoring a deleted project could count
back an entry too large for any room to be made for it.

```quint
pure def alwaysOwnEntryFitsTheQuota(e: Entry): bool =
  (e.phase == Cached and not(shared(e))) implies e.gb <= quotaGb
```

### The organization is billed for the gigabytes its quota counts, and a shared entry for nothing

Once an hour each project's Cache meter reads the bytes its own entries
that count against its organization's quota hold, and accrues those
gigabytes, counted to the byte, × 1/720 of the GB-month price, in
thousandths of a cent; the part of a reading below a thousandth of a cent
carries to the meter's next reading and is never charged when the meter
ends, as [prices](../billing/prices.md) says for every GB-month meter. Its
day lines close like any meter's. An entry VibeCloud fetched and shares, and
an entry of a deleted project, count against no quota and are billed to no
organization, so the organization's readings together are never more than
its 20 GB.

```quint
pure def billedGb(e: Entry): int = held(e)
pure def alwaysBilledAsCounted(e: Entry): bool =
  billedGb(e) == e.others + mine(e) and billedGb(e) <= quotaGb and
  (shared(e) implies billedGb(e) == e.others)
```

### The sweeper evicts an entry only to make room, and only when no other entry has gone unused longer

The least recently used goes first, so this end can come before the limit:
an entry restored yesterday goes when an incoming one does not fit and
everything else was restored since. `oldestOther` is the most days any other
entry of the organization has gone unused. A shared entry, and an entry of
a deleted project, is never evicted.

```quint
pure val oldestOtherValues = Set(0, 14, 30)
pure def canEvict(e: Entry, incoming: int, oldestOther: int, by: Actor): bool =
  by == Sweeper and e.phase == Cached and not(shared(e)) and not(e.deleted) and 0 < incoming and incoming <= quotaGb and
  evicted(held(e), incoming) > 0 and e.unused >= oldestOther
pure def evict(e: Entry, incoming: int, oldestOther: int, by: Actor): Entry = { ...e, phase: Evicted }
```

### The organization's other entries are stored and expired within the same quota

Another entry is stored when the room it needs can be made from the entries
beside this one, and those are evicted in this one's place only when one of
them has gone unused at least as long. The sweeper expires them too.

```quint
pure val goneValues = Set(1, 5, 20)
pure def canStoreAnother(e: Entry, incoming: int, oldestOther: int, by: Actor): bool =
  val gone = evicted(held(e), incoming)
  (by == Run or by == TrustedRun) and 0 < incoming and incoming <= quotaGb and gone <= e.others and
  (gone == 0 or mine(e) == 0 or e.unused <= oldestOther)
pure def storeAnother(e: Entry, incoming: int, oldestOther: int, by: Actor): Entry =
  { ...e, others: e.others + incoming - evicted(held(e), incoming) }
pure def canExpireAnother(e: Entry, gone: int, by: Actor): bool = by == Sweeper and 0 < gone and gone <= e.others
pure def expireAnother(e: Entry, gone: int, by: Actor): Entry = { ...e, others: e.others - gone }
```

### A cached entry ends only by expiry at its limit, by an eviction that frees room, or by the purge of its deleted project

```quint
pure def stepEndsByExpiryOrEviction(before: Entry, via: str, after: Entry): bool =
  (before.phase == Cached and after.phase != Cached) implies
    ((via == "expire" and after.phase == Expired and before.unused >= limitOf(before.kind)) or
     (via == "evict" and after.phase == Evicted and not(shared(before)) and held(after) < held(before)) or
     (via == "purge" and after.phase == Purged and before.deleted))
```

### A deleted project's entries are kept as they are, bill nothing and count against no quota, until it is restored or purged

While the project is deleted
([Projects](../projects/index.md#a-deleted-projects-repository-data-and-mirror-setting-are-kept-for-30-days-unchanged-until-the-purge)),
its entries stay as they were: nothing restores or writes them, their unused
days stop, and the sweeper neither expires nor evicts them. They count
against no quota, so they bill nothing and push out none of the
organization's other entries. Restoring the project counts them again,
making room among the organization's other entries as a store does; its
purge removes what it still has. VibeCloud does each as the project is
deleted, restored and purged. A shared entry belongs to no project.

```quint
pure def canDeleteProject(e: Entry, by: Actor): bool =
  by == Platform and not(e.deleted) and e.phase != Purged and not(shared(e))
pure def deleteProject(e: Entry, by: Actor): Entry = { ...e, deleted: true }
pure def canRestoreProject(e: Entry, by: Actor): bool = by == Platform and e.deleted and e.phase != Purged
pure def restoreProject(e: Entry, by: Actor): Entry =
  { ...e, deleted: false, others: if (e.phase == Cached) e.others - evicted(e.others, e.gb) else e.others }
pure def canPurge(e: Entry, by: Actor): bool =
  by == Platform and e.deleted and e.phase != Absent and e.phase != Purged
pure def purge(e: Entry, by: Actor): Entry = { ...e, phase: Purged }
pure def alwaysDeletedCountsForNothing(e: Entry): bool = e.deleted implies (mine(e) == 0 and not(shared(e)))
pure def stepDeletedIsKept(before: Entry, after: Entry): bool =
  (before.deleted and after.deleted and after.phase != Purged) implies
    (after.phase == before.phase and after.unused == before.unused and after.writes == before.writes and
     after.hits == before.hits and after.lent == before.lent and after.gb == before.gb and
     after.digest == before.digest)
```

### A deleted project's cached entry is kept, uncounted, while it can still be restored

```quint
pure def sometimesKeptWhileDeleted(e: Entry): bool = e.deleted and e.phase == Cached and e.others > 0
```

### The purge removes a deleted project's entry

```quint
pure def sometimesPurged(e: Entry): bool = e.phase == Purged and e.writes >= 1
```

### The sweeper can forget an entry nobody restored

```quint
pure def sometimesForgotten(e: Entry): bool = e.phase == Expired and e.hits == 0 and e.lent == 0
```

### An entry can be evicted for room before its limit

```quint
pure def sometimesEvictedBeforeItsLimit(e: Entry): bool = e.phase == Evicted and e.unused < limitOf(e.kind)
```

### An organization can hold exactly its quota, this entry and others together

```quint
pure def sometimesAtQuota(e: Entry): bool = e.phase == Cached and e.others > 0 and held(e) == quotaGb
```

### An expired entry can be produced and cached again

```quint
pure def sometimesCachedAgain(e: Entry): bool = e.phase == Cached and e.writes >= 2
pure val eval_witness_sometimesCachedAgain =
  (("store", BuildOutput, 1, 1, 1, false, Run, false), ("elapse", 14, Sweeper), ("expire", Sweeper),
   ("store", BuildOutput, 2, 2, 1, false, Run, false))
```
