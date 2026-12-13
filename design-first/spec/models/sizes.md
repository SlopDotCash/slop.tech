# Sizes

The four sizes a caller asks for, and the one table that says which model
each size is. A caller never names a model: it names a size, and this table
picks the model the gateway is asked for, so changing a model is one line
here.
Why: [PRD, Models and records](../product/prd.md#models-and-records).

## Story: Ask for a size, not a model

> As anyone who calls a model, I want to ask for Tiny, Small, Medium or
> Large, so that I never pin a vendor's model id and the platform can move
> every caller to a better model in one place.

### A call asks for one of four sizes

```quint
type Size = Tiny | Small | Medium | Large
pure val sizes: List[Size] = [Tiny, Small, Medium, Large]
```

### Each size is one model of the gateway

Tiny is DeepSeek's fast model, Small Claude Haiku, Medium Claude Sonnet and
Large Claude Opus. Each model also has the name a person reads. A deploy
stops when a model in this table is missing from the gateway's list, and when
the gateway it would use cannot be asked.

```quint
pure def modelOf(s: Size): str =
  if (s == Tiny) "deepseek-v4.1-flash"
  else if (s == Small) "claude-haiku-5.5"
  else if (s == Medium) "claude-sonnet-5.5"
  else "claude-opus-5.5"

pure def nameOf(s: Size): str =
  if (s == Tiny) "DeepSeek V4.1 Flash"
  else if (s == Small) "Claude Haiku 5.5"
  else if (s == Medium) "Claude Sonnet 5.5"
  else "Claude Opus 5.5"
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
