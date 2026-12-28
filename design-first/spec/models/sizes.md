# Sizes

Two explicit Surplus tiers. A caller chooses Normal or High; a failed
request never falls back to another tier. Stored Tiny, Small and Medium
choices migrate to Normal; stored Large choices migrate to High.

## Story: Ask for a size, not a model

> As a person, I want Normal for everyday work and High for difficult work,
> with the selected tier held for every attempt.

### A call asks for one of two sizes

```quint
type Size = Normal | High
pure val sizes: List[Size] = [Normal, High]
```

### Each size is one model of the gateway

Normal uses GPT-6.2 Sol and High uses GPT-6.3 Astra. The live
`GET https://api.surplusintelligence.ai/api/markets` supplies estimates, never
settlement. Both tiers require trusted providers and at least 50 percent
marketplace discount. Request 80 percent when available, otherwise the best whole trusted discount. An unavailable offer fails without lowering the floor.
Deployment stops when the gateway cannot be reached or either selected model is missing from its catalog.
The routine gateway probe checks the catalog and exercises Normal. It reports
which tiers actually streamed a reply and called the requested ping tool.
The explicit `pnpm cli gateway probe both` check requires credentials and
exercises both tiers with separate requests. It succeeds only when both
return their requested model and pass both checks. A missing catalog entry
stops both commands before any completion. Worker verification remains a
separate release check.

```quint
pure def modelOf(s: Size): str = if (s == Normal) "gpt-6.2-sol" else "gpt-6.3-astra"
pure def nameOf(s: Size): str = if (s == Normal) "Surplus Normal" else "Surplus High"
pure val minDiscountPct = 50
```

### No two sizes are the same model

```quint
pure def lawEachSizeHasItsOwnModel(a: Size, b: Size): bool =
  a != b implies modelOf(a) != modelOf(b)
```

### Every size is listed

```quint
pure def lawEverySizeIsListed(s: Size): bool = sizes.foldl(false, (found, t) => found or t == s)
```
