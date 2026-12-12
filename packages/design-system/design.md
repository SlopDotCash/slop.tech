# slop.tech design system

Slop orange on warm charcoal or paper, shared with slop.cash. Bricolage Grotesque carries the interface and JetBrains Mono sets identifiers, prices and code. Use a single strong action per view.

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
| `background` | oklch(0.953 0.013 86.8) | oklch(0.164 0.004 84.6) |
| `foreground` | oklch(0.164 0.004 84.6) | oklch(0.953 0.013 86.8) |
| `card` | oklch(0.982 0.007 88.6) | oklch(0.21 0.008 84.6) |
| `card-foreground` | oklch(0.164 0.004 84.6) | oklch(0.953 0.013 86.8) |
| `popover` | oklch(0.982 0.007 88.6) | oklch(0.249 0.01 80.6) |
| `popover-foreground` | oklch(0.164 0.004 84.6) | oklch(0.953 0.013 86.8) |
| `primary` | oklch(0.528 0.17 37.4) | oklch(0.682 0.212 38.4) |
| `primary-foreground` | oklch(1 0 0) | oklch(0.164 0.004 84.6) |
| `secondary` | oklch(0.917 0.016 86.4) | oklch(0.249 0.01 80.6) |
| `secondary-foreground` | oklch(0.164 0.004 84.6) | oklch(0.953 0.013 86.8) |
| `muted` | oklch(0.917 0.016 86.4) | oklch(0.249 0.01 80.6) |
| `muted-foreground` | oklch(0.469 0.017 84.6) | oklch(0.697 0.02 86.2) |
| `accent` | oklch(0.917 0.016 86.4) | oklch(0.226 0.006 91.6) |
| `accent-foreground` | oklch(0.164 0.004 84.6) | oklch(0.953 0.013 86.8) |
| `destructive` | oklch(0.5 0.182 29.5) | oklch(0.712 0.181 22.8) |
| `destructive-foreground` | oklch(1 0 0) | oklch(0.164 0.004 84.6) |
| `border` | oklch(0.859 0.019 86.2) | oklch(0.262 0.005 67.6) |
| `input` | oklch(0.629 0.019 81.3) | oklch(0.526 0.014 79.7) |
| `ring` | oklch(0.528 0.17 37.4) | oklch(0.682 0.212 38.4) |
| `ok` | oklch(0.482 0.113 153.7) | oklch(0.793 0.18 154) |
| `warn` | oklch(0.508 0.108 73.3) | oklch(0.813 0.165 75) |
| `info` | oklch(0.485 0.133 254.6) | oklch(0.824 0.09 253.4) |

| Token | Value |
| --- | --- |
| `radius` | 0.5rem |
| `font.sans` | "Bricolage Grotesque Variable", ui-sans-serif, system-ui, sans-serif |
| `font.mono` | "JetBrains Mono", ui-monospace, "SFMono-Regular", Menlo, monospace |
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
