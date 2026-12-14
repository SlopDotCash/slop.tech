// spec/chat/index.md, "Story: Talk to one chat per project"
import { Button, Popover, PopoverClose, PopoverContent, PopoverTrigger } from "@repo/ui"
import { pointUnits } from "@vc/billing"
import { surplusQuote, type SurplusTier } from "@vc/kit"
import { useId, useRef, useState } from "react"
import { Icon } from "./Icon.tsx"
import { attempt } from "./run.ts"
import { modelName } from "./screens/chat/chatFrames.ts"
import type { AppRuntime } from "./shell/watches.ts"

const levels = ["Normal", "High"] as const
const amount = new Intl.NumberFormat(undefined, { maximumSignificantDigits: 4 })

interface ModelPickerProps {
  readonly tier: SurplusTier
  readonly disabled: boolean
  readonly onChange: (tier: SurplusTier) => void
  readonly side?: "top" | "bottom"
  readonly align?: "start" | "end"
}

type Quotes = {
  readonly prices: Partial<Record<SurplusTier, string>>
  readonly refresh: (open: boolean) => void
}

export function ModelPicker({ runtime, ...props }: ModelPickerProps & { readonly runtime: AppRuntime }) {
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
          ? `${amount.format(result.value.inputCredits * 100 / pointUnits)} in · ${amount.format(result.value.outputCredits * 100 / pointUnits)} out · ≥${result.value.minimumDiscount}% off`
          : "No live quote available"
        setPrices((previous) => ({ ...previous, [level]: price }))
      })
    }
  }
  return <ModelPickerView {...props} quotes={{ prices, refresh }} />
}

export function ModelPickerView({ tier, disabled, onChange, side = "top", align = "start", quotes }: ModelPickerProps & { readonly quotes: Quotes | "offline" }) {
  const priceId = useId()
  return (
    <Popover {...(quotes === "offline" ? {} : { onOpenChange: quotes.refresh })}>
      <PopoverTrigger asChild>
        <Button type="button" variant="ghost" size="sm" className="h-8 gap-1 px-2 text-xs" disabled={disabled}
          aria-label={`Model quality, ${tier}, ${modelName(tier)}`}>
          {tier}<Icon name="down" className="size-3" />
        </Button>
      </PopoverTrigger>
      <PopoverContent align={align} side={side} aria-label="Model quality" className="w-72 max-w-[90vw] max-h-[80dvh] overflow-y-auto p-2 max-sm:fixed max-sm:inset-x-0 max-sm:top-1/2 max-sm:bottom-auto max-sm:m-auto max-sm:-translate-y-1/2">
        <p className="px-2 py-1 text-xs font-medium text-muted-foreground">{quotes === "offline" ? "Model quality" : "Estimated points per million tokens"}</p>
        {levels.map((level) => (
          <PopoverClose key={level} asChild>
            <Button type="button" variant={level === tier ? "secondary" : "ghost"} aria-pressed={level === tier} aria-label={`${level}, ${modelName(level)}`} aria-describedby={quotes === "offline" ? undefined : `${priceId}-${level}`}
              className="h-auto w-full flex-col items-start gap-1 whitespace-normal p-2 text-left" disabled={disabled} onClick={() => onChange(level)}>
              <span className="flex w-full items-center gap-2">
                {level}<span className="text-xs font-normal">{modelName(level)}</span>
                {tier === level ? <Icon name="check" className="ml-auto size-3.5" /> : null}
              </span>
              {quotes !== "offline" && <span id={`${priceId}-${level}`} aria-live="polite" className="text-xs font-normal text-muted-foreground">{quotes.prices[level] ?? "Getting live price…"}</span>}
            </Button>
          </PopoverClose>
        ))}
        <p className="px-2 pt-2 pb-1 text-xs text-muted-foreground">
          {quotes === "offline"
            ? "This prototype saves your choice. Open Slop to see live prices."
            : "Rates include a 150% markup on Surplus costs. Discounts apply to the provider’s reference price. We check again at send time and pause below 50% off."}
        </p>
      </PopoverContent>
    </Popover>
  )
}
