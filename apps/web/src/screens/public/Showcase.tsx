// spec/projects/index.md, "Story: Start a project from a prompt"; spec/billing/index.md, "Story: Know what everything costs"
import { useState } from "react"
import links from "../../../links.json" with { type: "json" }
import { Icon } from "../../Icon.tsx"
import { Link } from "../../Link.tsx"
import { dollars } from "../../money.ts"
import { spine } from "../../routes.ts"
import { builder, trial } from "./catalog.ts"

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

export function Orbit() {
  return (
    <svg aria-hidden viewBox="-300 -300 600 600" className="pointer-events-none absolute top-0 -right-[4%] -z-10 hidden w-[49%] overflow-visible text-primary opacity-75 mask-l-from-70% mask-l-to-97% md:block">
      <g className="origin-center motion-safe:animate-[orbit_32s_linear_infinite_alternate]" fill="none" stroke="currentColor" strokeWidth="1.12">
        {Array.from({ length: 76 }, (_, i) => {
          const angle = i / 76 * Math.PI * 2
          const x = 118 * Math.cos(angle)
          const y = 128 * Math.sin(angle)
          return <ellipse key={i} cx={x} cy={y} rx={86 + 42 * Math.cos(3 * angle)} ry={172 + 42 * Math.sin(2 * angle)} transform={`rotate(${i * 360 / 76 + 32} ${x} ${y})`} />
        })}
      </g>
    </svg>
  )
}

function startWhenVisible(video: HTMLVideoElement | null) {
  if (!video) return
  video.muted = true
  if (typeof IntersectionObserver === "undefined") {
    void video.play().catch(() => undefined)
    return
  }
  const visibility = new IntersectionObserver(([entry]) => {
    if (entry.isIntersecting) void video.play().catch(() => undefined)
    else video.pause()
  }, { threshold: 0.25 })
  visibility.observe(video)
  return () => visibility.disconnect()
}

function Walkthrough() {
  const [step, setStep] = useState(0)
  const [reduced] = useState(() => typeof matchMedia === "function" && matchMedia("(prefers-reduced-motion: reduce)").matches)
  const [requests, setRequests] = useState(0)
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
        ref={reduced && !requests ? undefined : startWhenVisible}
        key={src + requests}
        aria-label={stage + " in Slop Studio"}
        src={src + ".mp4"}
        poster={src + ".jpg"}
        playsInline
        muted
        preload="metadata"
        disablePictureInPicture
        onEnded={() => { if (!reduced) setStep((step + 1) % spine.length) }}
        className="pointer-events-none aspect-[8/5] w-full rounded-xl border border-border bg-card object-cover shadow-lg"
      />
    </section>
  )
}

const offers = [
  ["Trial", dollars(trial.cents) + " infrastructure credit", "Generate apps for up to " + trial.days + " days while credit lasts. No card required."],
  ["Builder", dollars(builder.cents) + " per builder / month", "App generation and " + dollars(builder.includedCents) + " monthly infrastructure credit included."],
]

export function Showcase() {
  return (
    <>
      <Walkthrough />
      <section id="plans" className="space-y-7 border-t border-border pt-10">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className={heading}>Pricing</h2>
          <Link to="/pricing" className="flex min-h-11 items-center gap-2 font-semibold hover:text-primary">Usage rates <Icon name="arrow" /></Link>
        </div>
        <dl className="grid gap-x-14 gap-y-6 sm:grid-cols-2">
          {offers.map(([name, price, usage]) => (
            <div key={name} className="space-y-2 border-t border-border pt-5">
              <dt className="font-semibold text-primary">{name}</dt>
              <dd className="text-2xl font-bold tracking-tight sm:text-3xl">{price}</dd>
              <dd className="text-muted-foreground">{usage}</dd>
            </div>
          ))}
        </dl>
      </section>
      <Gallery />
    </>
  )
}


function focusGallery(node: HTMLElement | null) {
  if (node && window.location.hash === "#made") node.scrollIntoView()
}

export function Gallery({ standalone = false }: { standalone?: boolean }) {
  const Title = standalone ? "h1" : "h2"
  return (
      <section id="made" ref={focusGallery} className="scroll-mt-6 space-y-7 border-t border-border pt-10">
        <div className="flex flex-wrap items-baseline justify-between gap-3">
          <Title className={heading}>Explore projects</Title>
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
