// spec/projects/index.md, "Story: Start a project from a prompt"; spec/billing/index.md, "Story: Know what everything costs"
import { offerPrice } from "@vc/billing"
import { type ComponentProps, type ComponentType, useCallback, useState } from "react"
import links from "../../../links.json" with { type: "json" }
import { Icon } from "../../Icon.tsx"
import { Link } from "../../Link.tsx"
import { points, dollars } from "../../money.ts"
import { spine } from "../../routes.ts"
import { trial } from "./catalog.ts"

const heading = "text-[clamp(2rem,4.5vw,3.75rem)] leading-none font-extrabold tracking-tighter uppercase"
const projects = [
  ["The Feed", "feed"],
  ["slop.cash", "cash"],
  ["Sloperator", "operator"],
] as const
const sites = [
  ["elizaOS/eliza", links.eliza, "eliza"],
  ["AlphaPhone", links.alpha, "alpha"],
] as const

function startWhenVisible(video: HTMLVideoElement | null, motion: MediaQueryList | undefined, requested: boolean) {
  if (!video) return
  video.muted = true
  let manual = requested && motion?.matches === true
  let visible = typeof IntersectionObserver === "undefined"
  const sync = () => {
    if (visible && (!motion?.matches || (manual && !video.ended))) void video.play().catch(() => undefined)
    else video.pause()
  }
  const change = () => {
    manual = false
    sync()
  }
  const visibility = visible ? undefined : new IntersectionObserver((entries) => {
    visible = video.isConnected && entries.at(-1)?.isIntersecting === true
    sync()
  }, { threshold: 0.25 })
  motion?.addEventListener("change", change)
  if (visibility) visibility.observe(video)
  else sync()
  return () => {
    motion?.removeEventListener("change", change)
    visibility?.disconnect()
    video.pause()
  }
}

function Walkthrough() {
  const [step, setStep] = useState(0)
  const [motion] = useState(() => typeof matchMedia === "function" ? matchMedia("(prefers-reduced-motion: reduce)") : undefined)
  const [requests, setRequests] = useState(0)
  const playback = useCallback((video: HTMLVideoElement | null) => startWhenVisible(video, motion, requests > 0), [motion, requests])
  const stage = spine[step][1]
  const src = "/showcase/" + stage.toLowerCase()
  return (
    <section id="how" className="grid items-center gap-6 md:grid-cols-[1fr_1.56fr] md:gap-[7%]">
      <div>
        <h2 className={heading}>How it works</h2>
        <div className="mt-5 flex justify-between md:mt-8 md:block">
          {spine.map(([key, label], index) => (
            <button
              key={key}
              type="button"
              aria-pressed={step === index}
              onClick={() => { setStep(index); setRequests((value) => value + 1) }}
              className="group flex min-h-12 items-center gap-4 border-border text-sm font-semibold text-muted-foreground hover:text-foreground aria-pressed:text-primary sm:text-lg md:min-h-14 md:w-full md:border-t md:aria-pressed:text-foreground"
            >
              <span aria-hidden className="hidden font-mono text-sm group-aria-pressed:text-primary md:block">0{index + 1}</span>
              {label}
            </button>
          ))}
        </div>
      </div>
      <video
        ref={playback}
        key={src + requests}
        aria-label={stage + " in Slop Studio"}
        src={src + ".mp4"}
        poster={src + ".jpg"}
        playsInline
        muted
        preload="none"
        disablePictureInPicture
        onEnded={() => { if (!motion?.matches) setStep((step + 1) % spine.length) }}
        className="pointer-events-none aspect-[8/5] w-full rounded-xl border border-border bg-card object-cover shadow-lg"
      />
    </section>
  )
}

const offers = [
  ["Free trial", points(trial.cents), "Generate apps for up to " + trial.days + " days while points last. No card required."],
  ...(["Pro", "Business"] as const).map((plan) => [plan, "From " + dollars(offerPrice({ plan, cadence: "month", points: 100 })) + " / workspace / month", "100 points each month for generation, compute and hosting. All builders included."]),
]

export function Showcase() {
  return (
    <>
      <Walkthrough />
      <section id="plans" className="space-y-7 border-t border-border pt-10">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className={heading}>Pricing</h2>
          <Link to="/pricing" className="flex min-h-11 items-center gap-2 font-semibold hover:text-primary">Plans and usage rates <Icon name="arrow" /></Link>
        </div>
        <dl className="grid gap-x-14 gap-y-6 md:grid-cols-3">
          {offers.map(([name, price, usage]) => (
            <div key={name} className="space-y-2 border-t border-border pt-5">
              <dt className="font-semibold text-primary">{name}</dt>
              <dd className="text-2xl font-bold tracking-tight sm:text-3xl">{price}</dd>
              <dd className="text-muted-foreground">{usage}</dd>
            </div>
          ))}
        </dl>
        <p className="text-sm text-muted-foreground">Monthly points roll over for one extra cycle. Annual plans cost ten monthly payments, paid upfront, with twelve monthly point issues. <Link to="/pricing" className="underline underline-offset-4">Compare tiers, top-ups and expiry</Link>.</p>
      </section>
      <Gallery />
    </>
  )
}


export function GalleryLink(props: Omit<ComponentProps<"a">, "href">) {
  return <Link {...props} to="/#made" />
}

export function OpeningExample({ back: Back }: { readonly back?: ComponentType<ComponentProps<typeof GalleryLink>> }) {
  return (
    <div className="m-auto flex h-full flex-wrap items-center justify-center gap-4 p-8">
      <span role="status" className="text-muted-foreground">Opening preview…</span>
      {Back ? <Back className="font-medium text-primary hover:underline">All projects</Back> : null}
    </div>
  )
}

function focusGallery(node: HTMLElement | null) {
  if (!node || window.location.hash !== "#made") return
  node.focus({ preventScroll: true })
  node.scrollIntoView()
}

export function Gallery({ standalone = false }: { standalone?: boolean }) {
  const Title = standalone ? "h1" : "h2"
  return (
      <section id="made" ref={focusGallery} tabIndex={-1} aria-labelledby="made-heading" className="scroll-mt-6 space-y-7 border-t border-border pt-10">
        <div className="flex flex-wrap items-baseline justify-between gap-3">
          <Title id="made-heading" className={heading}>Explore projects</Title>
          <span className="text-muted-foreground">No sign-in required</span>
        </div>
        <div className="grid gap-6 sm:grid-cols-3">
          {projects.map(([name, key]) => (
            <Link key={key} to={"/examples/" + key} aria-label={"Explore " + name} className="space-y-3 font-semibold tracking-tight no-underline hover:text-primary">
              <img src={"/showcase/" + key + ".jpg"} alt={name + " preview"} width="800" height="500" loading="lazy" className="aspect-[8/5] w-full rounded-xl border border-border object-cover object-top" />
              <span className="flex items-center justify-between text-xl">{name}<Icon name="arrow" /></span>
            </Link>
          ))}
        </div>
        <h3 className="pt-5 text-2xl font-bold tracking-tight">More from Slop</h3>
        <div className="grid grid-cols-2 gap-6 sm:grid-cols-3">
          {sites.map(([name, url, key]) => (
            <a key={key} href={url} target="_blank" rel="noreferrer" className="space-y-3 font-semibold tracking-tight no-underline hover:text-primary">
              <img src={"/showcase/" + key + ".webp"} alt="" width="800" height="500" loading="lazy" className="aspect-[8/5] w-full rounded-xl border border-border bg-card object-contain" />
              <span className="flex items-center gap-2">{name} ↗</span>
            </a>
          ))}
        </div>
      </section>
  )
}
