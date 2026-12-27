# Slop Tech

Describe an app, review its plan, try the design, check the build and publish it. Slop Tech runs at [slop.tech](https://slop.tech) and is built with [Vibestack](https://github.com/SlopDotCash/vibestack).

The code and the product documents still use its earlier name, VibeCloud, in places. They mean the same thing.

## Run it

You need Node 26 or later and pnpm 10.

```sh
pnpm install
pnpm start
```

`pnpm start` serves the web app on http://localhost:5173 with sample data. It needs no account and no keys.

`pnpm dev` also opens Studio, where you can read and edit the stories and rules in `spec/`.

## Check a change

`pnpm check` also needs Dafny, Quint's evaluator and Chromium. This installs whatever is missing:

```sh
pnpm exec vibestack doctor --install
```

| Command | What it does |
|---|---|
| `pnpm quick` | Types, tests and lint |
| `pnpm check` | The full check: rules, proofs, types, tests and browser journeys |

## Find your way around

| Path | What it holds |
|---|---|
| [`spec/`](spec/index.md) | What the product must do, area by area. Start here. |
| [`spec/product/prd.md`](spec/product/prd.md) | Why each area exists, and what is planned |
| `apps/web` | The web app |
| `apps/control` | The service behind it |
| `apps/vibecloud` | The `slop` command-line tool |
| `packages/` | One package per area, plus the shared interface and design system |
| `prototype/` | Every screen as plain HTML |
| `design-first/` | A separate workspace with its own checks and its own version of the product |

Files in `gen/` are generated from `spec/`. Change the spec, not the generated file.

## Contribute

Read the [contribution rules](AGENTS.md#contributing-to-slop-tech) first. Pull requests go to `main`.

Issues labeled [`slop-wanted`](https://github.com/SlopDotCash/slop.tech/issues?q=is%3Aissue+is%3Aopen+label%3Aslop-wanted) are the best place to start. From January 2027, merged work here counts toward the [Slop project on Slop Cash](https://slop.cash/go/slop-tech/projects/slopdotcash). That page shows whether this month's pool is funded and how it is split.

Report security problems [privately](SECURITY.md), never in a public issue.

## More from Slop

- [Vibestack](https://github.com/SlopDotCash/vibestack): the stack Slop Tech and its apps are built on
- [Sloperator](https://slop.cash/go/slop-tech/sloperator): maintains your repositories with your own AI subscriptions
- [Slop Cash](https://slop.cash/go/slop-tech): people help build your open-source project, and you get paid

## License

[MIT](LICENSE)
