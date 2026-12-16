# Cache

One cache entry's life: something a container, a check or the builder's own
machine produced once (installed packages, a build output, a proof result)
and that every later run restores instead of producing again. Times are
whole days. Sizes are measured in bytes. One cache GB is 1,073,741,824 bytes.
Why: [PRD, App builds and progress](../product/prd.md#app-builds-and-progress).

## Story: Never install twice

> As a builder, I want everything my project generates cached once and
> restored in every container, every check and on my own machine, so that
> nothing is installed or built twice.

### An entry is absent, cached, expired or evicted

`hits` counts restores by the project that owns the entry, `relied` those of
them by a check on a merged change, and `lent` restores by another project.
`bytes` is the stored size and `otherBytes` is the total size of the
organization's other private entries. The whole-GB size `gb` remains
available for displaying a single entry. Five actors
reach it: `Run`, a run of the owning project; `TrustedRun`, that project's
check on a merged change, the run of the
[checks](../checks/index.md#a-run-takes-a-push-or-a-merge-through-ten-stages-in-order-and-is-running-passed-failed-or-cancelled)
on main that every merge starts; `Outsider`, a run of any other project, in this
organization or another; `Platform`, slop.tech itself; and the `Sweeper`.

```quint
type Phase = Absent | Cached | Expired | Evicted
type Kind = BuildOutput | InstalledPackages | PackageStore | ProofResults | Browsers | Toolchains
type Actor = Run | TrustedRun | Outsider | Platform | Sweeper
type Entry = {
  phase: Phase, kind: Kind, writer: Actor, recorded: int, digest: int, bytes: int, gb: int,
  unused: int, writes: int, hits: int, relied: int, lent: int, otherBytes: int
}

pure val initial: Entry = {
  phase: Absent, kind: BuildOutput, writer: Run, recorded: 0, digest: 0, bytes: 0, gb: 0,
  unused: 0, writes: 0, hits: 0, relied: 0, lent: 0, otherBytes: 0
}
pure val bytesPerGb = 1073741824
pure def wholeGb(bytes: int): int = if (bytes <= 0) 0 else 1 + (bytes - 1) / bytesPerGb
```

### A cached entry's content always matches the hash recorded when it was written

An entry is stored under the hash of what produced it; `recorded` is the hash
of its content written with it, and `digest` the hash of the bytes stored.
Saving requires nonempty bytes. A caller that supplies a content digest
must receive those exact bytes, even when the cache has its own digest.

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

Looking up an entry's size or existence does not use it. Only a verified
read of its contents refreshes its lifetime and increments the counters.
The gateway marks an absent or expired entry with `x-cache-status: miss`
on a 404 response. Box reports a missing route, broken storage or
unverifiable bytes as a failure so the caller can distinguish a bad
configuration from an empty cache. A cache operation needs a configured
gateway and an explicit key or a matching default. Box reports an
unavailable gateway or a missing key before it attempts a transfer.
A missing blob or a size or digest mismatch
retires only the damaged version, so the next writer can rebuild it
without disturbing a concurrent replacement.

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

Two projects that build the same inputs can each store and restore their
own result. The project on the authenticated run determines the private
entry for a Turbo or Box request. An ordinary proof and a trusted proof
for the same inputs can coexist, so an earlier branch build cannot block
main from saving its own proof.

### A project can measure only its own private cache

The signed token determines which entries count toward a usage report.
A run or a project-scoped organization token sees only its project's current
entry count and bytes, including the breakdown by kind. Its upload receipt
also limits evicted keys and bytes to that project. Trust on main does
not widen that scope. An organization-wide token can read the
organization's totals, quota, billing estimates and metering history.
The platform can read those reports for any organization. The sweeper
receives cleanup counts without usage reports or metering history.

```quint
type UsageReader = ProjectToken | OrganizationToken | PlatformToken | SweeperToken
pure def maySeeCacheBill(reader: UsageReader, sameOrg: bool): bool =
  reader == PlatformToken or (reader == OrganizationToken and sameOrg)
pure def countsForUsage(reader: UsageReader, sameOrg: bool, ownProject: bool): bool =
  maySeeCacheBill(reader, sameOrg) or (reader == ProjectToken and sameOrg and ownProject)
pure def lawProjectUsageIsPrivate(sameOrg: bool, ownProject: bool): bool =
  (countsForUsage(ProjectToken, sameOrg, ownProject) iff (sameOrg and ownProject)) and
  not(maySeeCacheBill(ProjectToken, sameOrg)) and
  not(countsForUsage(SweeperToken, sameOrg, ownProject))
```

### slop.tech itself writes only public packages and toolchains, and the project's own runs write every kind

The package store holds public packages. Any run of the project caches
what it produced, proof results too (the Quint and Dafny results of a
check's Model and Proofs stages), so a push whose inputs have not changed
does not prove again; but a proof result is trusted only when a trusted run,
a check on a merged change, wrote it. Another project's run and the sweeper
write nothing.

```quint
pure def shareable(kind: Kind): bool = kind == PackageStore or kind == Toolchains
pure def mayWrite(kind: Kind, who: Actor): bool =
  if (who == Platform) shareable(kind) else who == Run or who == TrustedRun
pure def trusted(kind: Kind, writer: Actor): bool = kind != ProofResults or writer == TrustedRun
pure def alwaysWriterIsAllowed(e: Entry): bool = e.phase == Cached implies mayWrite(e.kind, e.writer)
```

### A writer stores an entry that is not cached, when its content matches its hash and it fits in the quota

What slop.tech stored is shared with every project, counts against no
quota and is billed to no organization; everything else is its project's alone and counts against its
organization's quota, and storing it evicts just enough of that
organization's other entries to make room. An entry larger than the whole
quota is refused. A new write starts the entry's restore counts and its
unused days again.

```quint
pure def canStore(e: Entry, kind: Kind, recorded: int, digest: int, bytes: int, by: Actor): bool =
  (by == Run or by == TrustedRun) and e.phase != Cached and intact(recorded, digest) and
  0 < bytes and bytes <= quotaBytes
pure def store(e: Entry, kind: Kind, recorded: int, digest: int, bytes: int, by: Actor): Entry = {
  phase: Cached, kind: kind, writer: by,
  recorded: recorded, digest: digest, bytes: bytes, gb: wholeGb(bytes), unused: 0, writes: e.writes + 1, hits: 0, relied: 0, lent: 0,
  otherBytes: e.otherBytes - evicted(e.otherBytes, bytes)
}
pure def canStoreShared(e: Entry, kind: Kind, recorded: int, digest: int, bytes: int, by: Actor): bool =
  by == Platform and shareable(kind) and e.phase != Cached and intact(recorded, digest) and 0 < bytes
pure def storeShared(e: Entry, kind: Kind, recorded: int, digest: int, bytes: int, by: Actor): Entry = {
  phase: Cached, kind: kind, writer: by,
  recorded: recorded, digest: digest, bytes: bytes, gb: wholeGb(bytes), unused: 0, writes: e.writes + 1, hits: 0, relied: 0, lent: 0,
  otherBytes: e.otherBytes
}
```

### The project restores its own entries, a check on a merged change only trusted ones, and any other project only shared ones

An ordinary run cannot plant a pass that a merged change is then judged by:
whatever proof result such a check relied on, a trusted run wrote. A check
on a merged change that finds no trusted result for its inputs runs its
Model and Proofs stages again
([Checks](../checks/index.md#a-run-on-main-reuses-its-model-and-proof-results-only-when-a-trusted-run-wrote-them)).

```quint
pure def mayRead(e: Entry, who: Actor): bool =
  who == Run or who == TrustedRun or (who == Outsider and shared(e))
pure def canHit(e: Entry, by: Actor): bool =
  by == Run and e.phase == Cached
pure def hit(e: Entry, by: Actor): Entry =
  { ...e, unused: 0, hits: e.hits + 1 }
pure def canHitTrusted(e: Entry, by: Actor): bool =
  by == TrustedRun and e.phase == Cached and trusted(e.kind, e.writer)
pure def hitTrusted(e: Entry, by: Actor): Entry =
  { ...e, unused: 0, hits: e.hits + 1, relied: e.relied + 1 }
pure def canHitShared(e: Entry, by: Actor): bool =
  by == Outsider and e.phase == Cached and shared(e)
pure def hitShared(e: Entry, by: Actor): Entry =
  { ...e, unused: 0, lent: e.lent + 1 }
pure def alwaysReliedOnIsTrusted(e: Entry): bool = e.relied > 0 implies trusted(e.kind, e.writer)
```

### A shared entry is a public package or toolchain that slop.tech fetched, and nothing else is shared

```quint
pure def shared(e: Entry): bool = e.writer == Platform
pure def alwaysSharedIsPublic(e: Entry): bool = shared(e) implies shareable(e.kind)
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

### Another project restores a toolchain slop.tech fetched

```quint
pure def sometimesToolchainLent(e: Entry): bool = e.kind == Toolchains and e.lent >= 1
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
pure def canElapse(e: Entry, days: int): bool = days > 0 and e.phase == Cached
pure def elapse(e: Entry, days: int): Entry = { ...e, unused: atMost(e.unused + days, limitOf(e.kind)) }
pure def alwaysUnusedWithinLimit(e: Entry): bool = 0 <= e.unused and e.unused <= limitOf(e.kind)
```

### Only the sweeper expires an entry, and only one unused to its limit

```quint
pure def canExpire(e: Entry, by: Actor): bool =
  by == Sweeper and e.phase == Cached and e.unused >= limitOf(e.kind)
pure def expire(e: Entry, by: Actor): Entry = { ...e, phase: Expired }
```

### An entry unused to its limit is expired, unless it is restored or evicted first

The sweeper does not leave it: it does not stay cached and unused for ever.

```quint
pure def leadsToForgotten(e: Entry, later: Entry): bool =
  (e.phase == Cached and e.unused >= limitOf(e.kind)) implies
    (later.phase != Cached or later.unused < limitOf(later.kind))
pure val fair_expire = "weak"
```

### An organization holds at most 20 GB: making room for an entry evicts just enough

Only the organization's own entries count. The quota compares bytes,
including for entries smaller than one GB. Making room requires no eviction
while the incoming entry fits. Otherwise the model counts the bytes that
must be freed and the gateway removes whole entries until enough space is free.

```quint
pure val quotaGb = 20
pure val quotaBytes = quotaGb * bytesPerGb
pure val usedValues = Set(0, 5 * bytesPerGb, 19 * bytesPerGb, quotaBytes - 1, quotaBytes)
pure val incomingValues = Set(1, bytesPerGb, 2 * bytesPerGb, quotaBytes, 25 * bytesPerGb)
pure val bytesValues = Set(1, bytesPerGb, 5 * bytesPerGb, quotaBytes, 25 * bytesPerGb)
pure def evicted(used: int, incoming: int): int =
  if (used + incoming > quotaBytes) used + incoming - quotaBytes else 0
pure def lawEvictionKeepsTheQuota(used: int, incoming: int): bool =
  val gone = evicted(used, incoming)
  (0 <= used and used <= quotaBytes and 0 <= incoming and incoming <= quotaBytes) implies
    (0 <= gone and gone <= used and
      (if (used + incoming <= quotaBytes) gone == 0 else used + incoming - gone == quotaBytes))
pure def mine(e: Entry): int = if (e.phase == Cached and not(shared(e))) e.bytes else 0
pure def held(e: Entry): int = e.otherBytes + mine(e)
pure def alwaysWithinQuota(e: Entry): bool =
  0 <= e.otherBytes and e.gb == wholeGb(e.bytes) and
  (e.phase == Cached implies (e.bytes > 0 and e.gb > 0)) and held(e) <= quotaBytes
```

### An entry of the project is never larger than the whole quota

An own cached entry fits within the organization's quota on its own.

```quint
pure def alwaysOwnEntryFitsTheQuota(e: Entry): bool =
  (e.phase == Cached and not(shared(e))) implies (e.bytes <= quotaBytes and e.gb <= quotaGb)
```

### The organization is billed for the gigabytes its quota counts, and a shared entry for nothing

Once an hour the cache meter adds the bytes of all live private entries
across the organization's projects. Shared entries count for nothing.
Project readings stay in bytes. Both the usage estimate and the hourly
reading round the organization's total up once to whole cache GB, with
zero for an empty cache and a maximum of 20 GB. Two small receipts that
fit together in one GB cost one GB between them. The hourly charge is
the resulting quantity times the GB-month price divided by 720, rounded
down to thousandths of a cent. Day lines close like any meter's.

```quint
pure def billedGb(e: Entry): int = wholeGb(held(e))
pure def alwaysBilledAsCounted(e: Entry): bool =
  val quantity = billedGb(e)
  quantity == wholeGb(e.otherBytes + mine(e)) and 0 <= quantity and quantity <= quotaGb and
  (if (held(e) == 0) quantity == 0
   else (quantity - 1) * bytesPerGb < held(e) and held(e) <= quantity * bytesPerGb) and
  (shared(e) implies quantity == wholeGb(e.otherBytes))
```

### The sweeper evicts an entry only to make room, and only when no other entry has gone unused longer

The least recently used goes first, so this end can come before the limit:
an entry restored yesterday goes when an incoming one does not fit and
everything else was restored since. `oldestOther` is the most days any other
entry of the organization has gone unused. A shared entry is never evicted.

```quint
pure val oldestOtherValues = Set(0, 14, 30)
pure def canEvict(e: Entry, incoming: int, oldestOther: int, by: Actor): bool =
  by == Sweeper and e.phase == Cached and not(shared(e)) and 0 < incoming and incoming <= quotaBytes and
  evicted(held(e), incoming) > 0 and e.unused >= oldestOther
pure def evict(e: Entry, incoming: int, oldestOther: int, by: Actor): Entry = { ...e, phase: Evicted }
```

### The organization's other entries are stored and expired within the same quota

Another entry is stored when the room it needs can be made from the entries
beside this one, and those are evicted in this one's place only when one of
them has gone unused at least as long. The sweeper expires them too.

```quint
pure val goneValues = Set(1, bytesPerGb, 5 * bytesPerGb, quotaBytes)
pure def canStoreAnother(e: Entry, incoming: int, oldestOther: int, by: Actor): bool =
  val gone = evicted(held(e), incoming)
  (by == Run or by == TrustedRun) and 0 < incoming and incoming <= quotaBytes and gone <= e.otherBytes and
  (gone == 0 or mine(e) == 0 or e.unused <= oldestOther)
pure def storeAnother(e: Entry, incoming: int, oldestOther: int, by: Actor): Entry =
  { ...e, otherBytes: e.otherBytes + incoming - evicted(held(e), incoming) }
pure def canExpireAnother(e: Entry, gone: int, by: Actor): bool = by == Sweeper and 0 < gone and gone <= e.otherBytes
pure def expireAnother(e: Entry, gone: int, by: Actor): Entry = { ...e, otherBytes: e.otherBytes - gone }
```

### A cached entry ends only by expiry at its limit or by an eviction that frees room

```quint
pure def stepEndsByExpiryOrEviction(before: Entry, via: str, after: Entry): bool =
  (before.phase == Cached and after.phase != Cached) implies
    ((via == "expire" and after.phase == Expired and before.unused >= limitOf(before.kind)) or
     (via == "evict" and after.phase == Evicted and not(shared(before)) and held(after) < held(before)))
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
pure def sometimesAtQuota(e: Entry): bool = e.phase == Cached and e.otherBytes > 0 and held(e) == quotaBytes
```

### An expired entry can be produced and cached again

```quint
pure def sometimesCachedAgain(e: Entry): bool = e.phase == Cached and e.writes >= 2
pure val eval_witness_sometimesCachedAgain =
  (("store", BuildOutput, 1, 1, 1, Run), ("elapse", 14, Sweeper), ("expire", Sweeper), ("store", BuildOutput, 2, 2, 1, Run))
```

## Story: Wire and tool bindings for cache

> As the control plane, I want cache's cross-area wires and external tools
> declared beside its machine, so that check results, cache restores and
> storage charges are checked against the spec.

### Cache declares its cross-area wires and external tools

A stage a check ran is stored under the hash of its inputs, the commit it
checked and what the stage ran: as `Run` from a push to a task's branch and
as `TrustedRun` from a merge to main, whose model and proof results have
entries of their own. A stage a check reused restores that entry the same
way. Each store carries the verified receipt's exact byte length. Earlier
whole-GB records and messages retain their declared size in cache GB.
A stage that found its entry cached, or could not look, stores nothing.

```quint
import wire as W from "../kinds/wire"
import tool as T from "../kinds/tool"

pure val acceptChecksStoreCache: W::Wire = {
  name: "checksStoreCache", side: W::Accept, from: "checks",
  after: Set("runStage"), to: "cache",
  does: "store", as: "Run", onRefused: W::Drop, machine: reflected
}
pure val acceptChecksStoreTrustedCache: W::Wire = {
  name: "checksStoreTrustedCache", side: W::Accept, from: "checks",
  after: Set("runStage"), to: "cache",
  does: "store", as: "TrustedRun", onRefused: W::Drop, machine: reflected
}
pure val acceptChecksHitCache: W::Wire = {
  name: "checksHitCache", side: W::Accept, from: "checks",
  after: Set("reuseStage"), to: "cache",
  does: "hit", as: "Run", onRefused: W::Drop, machine: reflected
}
pure val acceptChecksHitTrustedCache: W::Wire = {
  name: "checksHitTrustedCache", side: W::Accept, from: "checks",
  after: Set("reuseStage"), to: "cache",
  does: "hitTrusted", as: "TrustedRun", onRefused: W::Drop, machine: reflected
}

pure val toolReadCache: T::Tool = {
  name: "readCache", fullName: "cache_readCache", does: T::Reads, as: Set(),
  needs: "Nothing", surfaces: Set(T::Web, T::Run), machine: reflected
}
pure val toolStoreCache: T::Tool = {
  name: "store", fullName: "cache_store", does: T::Sends("store"),
  as: Set("Run", "TrustedRun"), needs: "Build",
  surfaces: Set(T::Run), machine: reflected
}
pure val toolHitCache: T::Tool = {
  name: "hit", fullName: "cache_hit", does: T::Sends("hit"),
  as: Set("Run"), needs: "Build",
  surfaces: Set(T::Run), machine: reflected
}
pure val toolHitTrustedCache: T::Tool = {
  name: "hitTrusted", fullName: "cache_hitTrusted", does: T::Sends("hitTrusted"),
  as: Set("TrustedRun"), needs: "Build",
  surfaces: Set(T::Run), machine: reflected
}
```
