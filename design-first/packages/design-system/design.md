# slop.tech design system

One accent on quiet neutrals. Color carries meaning; position and weight carry hierarchy.

- **Surfaces.** `background` is the page, `card` a raised panel, `popover` anything floating. `muted` and
  `secondary` are quiet fills, `accent` the hover and selection fill.
- **Text.** `foreground` by default, `muted-foreground` for what matters less. Every `x-foreground` is
  the text color on `x`, and each pair meets WCAG AA in both themes.
- **Edges.** `border` divides and may be faint. `input` is the edge of a control (a field, a checkbox, an
  outlined button): it and the focus `ring` stand at least 3:1 off `background` and `card` in both
  themes (WCAG 1.4.11).
- **Meaning.** `primary` is the one accent: the main action, links, the focus `ring`. `destructive`,
  `ok`, `warn` and `info` are states, never decoration.
- **Shape.** One `radius`; `rounded-sm`, `-md`, `-lg` and `-xl` derive from it. Three shadows, by elevation.
- **Motion.** `fast` for hover and press, `base` for most changes, `slow` for entering and leaving.
- **Dark.** Follows the system; a `.dark` or `.light` class on an ancestor overrides it.

Name a value by its token (`bg-primary`, `var(--primary)`), never by its value. Where a literal color
is unavoidable, such as a chart series or third-party markup, say why on the line above:
`// eslint-disable-next-line design-system/no-literal-colors -- chart series`.

## Changing it

`tokens.json` is the source; the CSS in `generated/` and the table below are built from it. Nothing reads
this prose into tokens. To change the design, describe it, and have the change written as a list in a file:

```json
[{ "path": "color.light.primary", "value": "oklch(0.45 0.2 277)", "reason": "deeper accent" }]
```

- `pnpm exec spec tokens apply changes.json` refuses an unknown path, an invalid value or a
  pair below AA, and prints each token before and after.
- The same with `--write` updates `tokens.json`, the CSS and the table.
- `pnpm build` regenerates; `pnpm check` fails on invalid tokens, low contrast or a stale table.

<!-- tokens:start -->
| Color | Light | Dark |
| --- | --- | --- |
| `background` | oklch(0.975 0.004 255) | oklch(0.165 0.012 262) |
| `foreground` | oklch(0.2 0.02 262) | oklch(0.94 0.006 255) |
| `card` | oklch(1 0 0) | oklch(0.205 0.014 262) |
| `card-foreground` | oklch(0.2 0.02 262) | oklch(0.94 0.006 255) |
| `popover` | oklch(1 0 0) | oklch(0.205 0.014 262) |
| `popover-foreground` | oklch(0.2 0.02 262) | oklch(0.94 0.006 255) |
| `primary` | oklch(0.2 0.02 262) | oklch(0.94 0.006 255) |
| `primary-foreground` | oklch(0.985 0 0) | oklch(0.165 0.012 262) |
| `secondary` | oklch(0.955 0.006 255) | oklch(0.245 0.016 262) |
| `secondary-foreground` | oklch(0.2 0.02 262) | oklch(0.94 0.006 255) |
| `muted` | oklch(0.955 0.006 255) | oklch(0.245 0.016 262) |
| `muted-foreground` | oklch(0.47 0.02 260) | oklch(0.72 0.02 258) |
| `accent` | oklch(0.95 0.025 262) | oklch(0.28 0.06 262) |
| `accent-foreground` | oklch(0.2 0.02 262) | oklch(0.94 0.006 255) |
| `destructive` | oklch(0.54 0.2 27) | oklch(0.72 0.17 24) |
| `destructive-foreground` | oklch(0.985 0 0) | oklch(0.165 0.012 262) |
| `border` | oklch(0.91 0.008 255) | oklch(0.29 0.018 262) |
| `input` | oklch(0.62 0.02 258) | oklch(0.56 0.02 260) |
| `ring` | oklch(0.5 0.19 262) | oklch(0.74 0.13 262) |
| `ok` | oklch(0.5 0.14 152) | oklch(0.78 0.16 152) |
| `warn` | oklch(0.54 0.14 60) | oklch(0.82 0.15 80) |
| `info` | oklch(0.5 0.19 262) | oklch(0.74 0.13 262) |

| Token | Value |
| --- | --- |
| `radius` | 0.5rem |
| `font.sans` | "IBM Plex Sans", ui-sans-serif, -apple-system, "Segoe UI", sans-serif |
| `font.mono` | "IBM Plex Mono", ui-monospace, "SF Mono", Menlo, Consolas, monospace |
| `shadow.sm` | 0 1px 2px oklch(0 0 0 / 0.08) |
| `shadow.md` | 0 1px 2px oklch(0 0 0 / 0.06), 0 8px 24px oklch(0 0 0 / 0.08) |
| `shadow.lg` | 0 12px 32px oklch(0 0 0 / 0.18) |
| `breakpoint.sm` | 40rem |
| `breakpoint.md` | 48rem |
| `breakpoint.lg` | 64rem |
| `breakpoint.xl` | 80rem |
| `safe.top` | max(env(safe-area-inset-top, 0px), var(--native-inset-top, 0px)) |
| `safe.bottom` | max(env(safe-area-inset-bottom, 0px), var(--native-inset-bottom, 0px)) |
| `safe.left` | max(env(safe-area-inset-left, 0px), var(--native-inset-left, 0px)) |
| `safe.right` | max(env(safe-area-inset-right, 0px), var(--native-inset-right, 0px)) |
| `duration.fast` | 100ms |
| `duration.base` | 150ms |
| `duration.slow` | 300ms |
| `ease.standard` | cubic-bezier(0.4, 0, 0.2, 1) |
<!-- tokens:end -->
