// spec/chat/index.md, "Story: Talk to one chat per project"
import { Button, Popover, PopoverClose, PopoverContent, PopoverTrigger } from "@repo/ui"
import { surplusModels, surplusQuote, type SurplusTier } from "@vc/kit"
import { useId, useRef, useState } from "react"
import { Icon } from "./Icon.tsx"
import { attempt } from "./run.ts"
import type { AppRuntime } from "./shell/watches.ts"

const levels = ["Normal", "High"] as const
const amount = new Intl.NumberFormat(undefined, { maximumSignificantDigits: 4 })

interface ModelPickerProps {
  readonly runtime: AppRuntime
  readonly tier: SurplusTier
  readonly disabled: boolean
  readonly onChange: (tier: SurplusTier) => void
  readonly side?: "top" | "bottom"
}

export function ModelPicker({ runtime, tier, disabled, onChange, side = "top" }: ModelPickerProps) {
  const priceId = useId()
  const requestRef = useRef(0)
  const [prices, setPrices] = useState<Partial<Record<SurplusTier, string>>>({})
  const refresh = (open: boolean) => {
    const current = ++requestRef.current
    if (!open) return
    setPrices({})
    for (const level of levels) {
      void attempt(runtime, surplusQuote(level)).then((result) => {
        if (requestRef.current !== current) return
        const price = result.kind === "ok"
          ? `${amount.format(result.value.inputCredits)} in · ${amount.format(result.value.outputCredits)} out · ≥${result.value.minimumDiscount}% off`
          : "No live quote available"
        setPrices((previous) => ({ ...previous, [level]: price }))
      })
    }
  }
  return (
    <Popover onOpenChange={refresh}>
      <PopoverTrigger asChild>
        <Button type="button" variant="ghost" size="sm" className="h-8 gap-1 px-2 text-xs" disabled={disabled}
          aria-label={`Model quality, ${tier}, ${surplusModels[tier].name}`}>
          {tier}<Icon name="down" className="size-3" />
        </Button>
      </PopoverTrigger>
      <PopoverContent align="start" side={side} aria-label="Model quality" className="w-72 max-w-[90vw] max-h-[80dvh] overflow-y-auto p-2 max-sm:fixed max-sm:inset-x-0 max-sm:top-1/2 max-sm:bottom-auto max-sm:m-auto max-sm:-translate-y-1/2">
        <p className="px-2 py-1 text-xs font-medium text-muted-foreground">Estimated credits per million tokens</p>
        {levels.map((level) => (
          <PopoverClose key={level} asChild>
            <Button type="button" variant={level === tier ? "secondary" : "ghost"} aria-pressed={level === tier} aria-label={`${level}, ${surplusModels[level].name}`} aria-describedby={`${priceId}-${level}`}
              className="h-auto w-full flex-col items-start gap-1 whitespace-normal p-2 text-left" disabled={disabled} onClick={() => onChange(level)}>
              <span className="flex w-full items-center gap-2">
                {level}<span className="text-xs font-normal">{surplusModels[level].name}</span>
                {tier === level ? <Icon name="check" className="ml-auto size-3.5" /> : null}
              </span>
              <span id={`${priceId}-${level}`} aria-live="polite" className="text-xs font-normal text-muted-foreground">{prices[level] ?? "Getting live price…"}</span>
            </Button>
          </PopoverClose>
        ))}
        <p className="px-2 pt-2 pb-1 text-xs text-muted-foreground">
          Rates include a 150% markup on Surplus costs. Discounts apply to the provider’s reference price. We check again at send time and pause below 50% off.
        </p>
      </PopoverContent>
    </Popover>
  )
}
