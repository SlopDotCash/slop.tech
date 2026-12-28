// spec/web/index.md, "Story: Give the app a domain"; spec/hosting/domains.md, "Story: Use a domain I own"; spec/hosting/domains.md, "Story: Buy a domain"; spec/billing/index.md, "Story: Pay for a domain"
import { Alert, Badge, Button, CopyButton, Dialog, DialogClose, DialogContent, DialogDescription, DialogTitle, Disclosure, EmptyState, Input, Label, Skeleton, Switch } from "@repo/ui"
import type { PersonId } from "@vc/kit"
import type { Effect } from "effect"
import { type FormEvent, type ReactNode, useState } from "react"
import type { Account } from "../../../gen/billing.effect.vibe"
import type { App as HostedApp } from "../../../gen/hosting.ts"
import type { Domain } from "../../../gen/hosting__domains.ts"
import { type Access, buysOn, disconnectOffered, domainCheckout, domainSaid, domainStart, type DomainTold, domainTold, moveOutOffered, recordShown, renewAgainOffered, renewalOffered, useOffered as usableHere } from "../../../gen/web.effect.vibe"
import { pausedFor } from "../../account.vibe"
import { buyDomain, connectDomain, continueDomainCheckout, disconnectDomain, type DomainOffer, domainOf, type DomainView, type KeptDomain, moveOut, renewAgain, renewalQuote, searchDomains, setRenewal, putOnApp } from "../../domain.vibe"
import { Link } from "../../Link.tsx"
import { useLive } from "../../live.ts"
import { to } from "../../routes.ts"
import { attempt } from "../../run.ts"
import type { AppServices } from "../../runtime.vibe"
import { LoadFailed } from "../../shell/Notices.tsx"
import { Refused } from "../../transport.vibe"
import { stripeProblem } from "../account/stripeProblem.ts"
import type { Place } from "./acting.tsx"
import { domainWords } from "./words.ts"

const toldWords: Readonly<Record<DomainTold, (published: string, host: string) => string>> = {
  AnswersHere: (published, host) => `Your app answers at ${host}, and ${published} sends visitors there.`,
  WillAnswerHere: (published, host) => `Your app will answer at ${host} once you publish it, and ${published} will send visitors there.`,
  AddTheRecord: () => "We keep looking for the record below, and switch the domain on as soon as we see it. It can take a few hours; you don't need to stay here.",
  CheckingPrice: () => "Checking the price with the registrar.",
  WaitingForPayment: () => "Waiting for payment. Registration starts once Stripe confirms it.",
  RegisteringName: () => "Payment received. The registrar is setting up your domain.",
  SetsItselfUp: () => "Bought. It sets itself up, with nothing for you to add.",
  ToldNothing: () => "",
}

const usd = (cents: number) => `$${(cents / 100).toLocaleString("en-US", { minimumFractionDigits: cents % 100 === 0 ? 0 : 2 })}`

const dayOf = (at: number) => new Date(at).toLocaleDateString("en-US", { year: "numeric", month: "long", day: "numeric" })

async function acted<A>(place: Place, program: Effect.Effect<A, unknown, AppServices>, done?: string): Promise<A | undefined> {
  const outcome = await attempt(place.runtime, program)
  if (outcome.kind === "failed") {
    place.toast({ id: "domain", title: outcome.error instanceof Refused ? outcome.error.reason : "Nothing changed. Try again.", variant: "danger" })
    return undefined
  }
  if (done !== undefined) place.toast({ id: "domain", title: done })
  return outcome.value
}

function Section({ title, children }: { readonly title: string; readonly children: ReactNode }) {
  return (
    <section aria-label={title} className="flex flex-col gap-3 rounded-xl border border-border p-4">
      <h3 className="text-sm font-semibold">{title}</h3>
      {children}
    </section>
  )
}

const companies: ReadonlyArray<readonly [string, string]> = [
  ["GoDaddy", "My Products, then DNS beside the domain, then Add New Record"],
  ["Namecheap", "Domain List, then Manage, then Advanced DNS, then Add New Record"],
  ["Squarespace Domains", "the domain, then DNS, then Add record"],
  ["Cloudflare", "the domain, then DNS, then Records, then Add record, with Proxy status set to DNS only"],
]

function RecordToAdd({ view }: { readonly view: DomainView }) {
  const record = view.record
  if (record === undefined) return null
  const forward = view.forward
  const forwardStep = forward === undefined ? "" : `Forward ${forward.from} to https://${forward.to}. ${forward.how}`
  const steps = [
    `To connect ${view.domain.host} to my app, please do this where the domain is managed:`,
    `1. Add this record. Type: ${record.type}. Name, or Host: ${record.name}. Value, or Points to: ${record.value}. At Cloudflare, set its Proxy status to DNS only.`,
    ...(forward === undefined ? [] : [`2. ${forwardStep}`]),
  ].join("\n")
  return (
    <div className="flex flex-col gap-4">
      <ol aria-label="Steps to connect the domain" className="flex flex-col gap-4">
        <li className="flex flex-col gap-3">
          <p className="text-sm font-medium">{`1. Add this record where ${forward === undefined ? "the domain" : forward.from} is managed`}</p>
          <dl aria-label="The record to add" className="grid grid-cols-[auto_1fr_auto] items-center gap-x-4 gap-y-2 rounded-lg bg-muted p-3 text-sm">
            {([["Type", record.type], ["Name, or Host", record.name], ["Value, or Points to", record.value]] as const).map(([term, value]) => (
              <div key={term} className="contents">
                <dt className="text-muted-foreground">{term}</dt>
                <dd className="font-mono break-all">{value}</dd>
                <CopyButton value={value} label={`Copy ${term}`} />
              </div>
            ))}
          </dl>
          <Disclosure summary="Where do I add it?">
            <ul className="flex flex-col gap-1 text-sm">
              {companies.map(([company, where]) => <li key={company}><strong>{`${company}:`}</strong>{` ${where}.`}</li>)}
              <li>Somewhere else: look for the domain's settings and a list of records.</li>
            </ul>
          </Disclosure>
        </li>
        {forward === undefined ? null : (
          <li className="flex flex-col gap-1">
            <p className="text-sm font-medium">{`2. Send ${forward.from} to ${forward.to}`}</p>
            <p className="text-sm text-muted-foreground">{`So that ${forward.from} opens your app too. ${forwardStep}`}</p>
          </li>
        )}
      </ol>
      <CopyButton value={steps} label="Copy the steps to send someone" showLabel variant="outline" className="self-start" />
    </div>
  )
}

function RenewalQuote({ place, host }: { readonly place: Place; readonly host: string }) {
  const [quote, setQuote] = useState<number | "checking" | "missing">()
  const check = async () => {
    setQuote("checking")
    const reply = await attempt(place.runtime, renewalQuote(place.org, place.project, host))
    setQuote(reply.kind === "failed" ? "missing" : reply.value ?? "missing")
  }
  return (
    <div className="flex flex-wrap items-center gap-2">
      <Button size="sm" variant="outline" disabled={quote === "checking"} loading={quote === "checking"} onClick={() => void check()}>{quote === undefined ? "Check renewal price" : quote === "checking" ? "Checking" : "Recheck price"}</Button>
      <span role="status" className="text-sm">{typeof quote === "number" ? `Estimated renewal ${usd(quote)} for one year` : quote === "missing" ? "Renewal price unavailable." : null}</span>
    </div>
  )
}

function Owned({ place, dom, switchable, renewable, movable }: { readonly place: Place; readonly dom: Domain; readonly switchable: boolean; readonly renewable: boolean; readonly movable: boolean }) {
  const [moving, setMoving] = useState<{ readonly name: string; readonly code: string } | undefined>(undefined)
  const [requesting, setRequesting] = useState(false)
  const transfer = async () => {
    setRequesting(true)
    setMoving(await acted(place, moveOut(place.org, place.project, dom.host)))
    setRequesting(false)
  }
  const id = `renews-${dom.host}`
  return (
    <div className="flex flex-col gap-3">
      {dom.renewalFailed ? <Alert variant="warn">The last renewal failed. Check your card and choose Renew again before the domain expires. <Link to={to.place("billing")}>Update card</Link></Alert> : null}
      {switchable ? (
        <span className="flex items-start gap-2">
          <Switch id={id} checked={dom.renews} onCheckedChange={(on) => void acted(place, setRenewal(place.org, place.project, dom.host, on), on ? "It renews every year" : "It will not renew")} />
          <span className="flex flex-col">
            <Label htmlFor={id}>Renew every year</Label>
            {dom.expires > 0 ? <span className="text-xs text-muted-foreground">{dom.renews ? `Expires ${dayOf(dom.expires)}. The registrar sets the price at renewal. We charge your card five days before expiry and retry failed payments three days and one day before expiry. A reminder comes 30 days and 7 days before.` : `It stops working on ${dayOf(dom.expires)} unless you switch this back on.`}</span> : null}
          </span>
        </span>
      ) : dom.expires > 0 ? <p className="text-sm text-muted-foreground">{dom.renews ? `Expires ${dayOf(dom.expires)}. Renewal starts five days earlier.` : `Ends on ${dayOf(dom.expires)}`}</p> : null}
      {switchable ? <RenewalQuote key={`${dom.owner}/${dom.host}/${dom.expires}`} place={place} host={dom.host} /> : null}
      {renewable ? (
        <Button size="sm" variant="outline" onClick={() => void acted(place, renewAgain(place.org, place.project, dom.host), "Renewing")}>Renew again</Button>
      ) : null}
      {movable && moving === undefined ? (
        <Disclosure summary="Move it to another company">
          <div className="flex flex-col gap-2">
            <p className="text-sm">It is registered in your name. You can transfer your domain with or without a plan once the registrar’s transfer lock expires. Requesting a code unlocks the domain. Only give this code to the company you’re moving to.</p>
            <Button size="sm" variant="outline" className="self-start" loading={requesting} disabled={requesting} onClick={() => void transfer()}>Get the transfer code</Button>
          </div>
        </Disclosure>
      ) : null}
      {!movable || moving === undefined ? null : (
        <Alert variant="info" className="flex flex-col gap-2">
          <span>{`To move ${moving.name} to another company, give them this transfer code:`}</span>
          <span className="flex items-center gap-2"><code className="min-w-0 font-mono wrap-anywhere">{moving.code}</code><CopyButton value={moving.code} label="Copy the transfer code" /><Button size="sm" variant="ghost" onClick={() => setMoving(undefined)}>Hide code</Button></span>
        </Alert>
      )}
    </div>
  )
}

function OwnOne({ place }: { readonly place: Place }) {
  const [host, setHost] = useState("")
  const [busy, setBusy] = useState(false)
  const [wrong, setWrong] = useState("")
  const submit = async (event: FormEvent) => {
    event.preventDefault()
    setBusy(true)
    const outcome = await attempt(place.runtime, connectDomain(place.org, place.project, host))
    setBusy(false)
    if (outcome.kind === "failed") return setWrong(outcome.error instanceof Refused ? outcome.error.reason : "Nothing changed. Try again.")
    place.toast({ id: "domain", title: "Almost there. Add the record below." })
  }
  return (
    <Section title="I already own one">
      <form onSubmit={(event) => void submit(event)} className="flex flex-wrap items-end gap-2">
        <span className="flex grow flex-col gap-1">
          <Label htmlFor="own-domain">Your domain</Label>
          <Input id="own-domain" placeholder="myshop.com" value={host} invalid={wrong !== ""} aria-describedby={wrong === "" ? undefined : "own-domain-wrong"} onChange={(event) => { setHost(event.target.value); setWrong("") }} autoComplete="off" />
        </span>
        <Button type="submit" loading={busy} disabled={busy || host.trim() === ""}>Connect</Button>
      </form>
      {wrong === "" ? null : <p id="own-domain-wrong" className="text-sm text-destructive">{wrong}</p>}
    </Section>
  )
}

function FindOne({ place, account, person }: { readonly place: Place; readonly account: Account; readonly person: PersonId }) {
  const [query, setQuery] = useState("")
  const [offers, setOffers] = useState<ReadonlyArray<DomainOffer> | undefined>(undefined)
  const [busy, setBusy] = useState("")
  const buys = buysOn(account)
  const search = async (event: FormEvent) => {
    event.preventDefault()
    setBusy("search")
    setOffers(await acted(place, searchDomains(place.org, place.project, query)))
    setBusy("")
  }
  const buy = async (offer: DomainOffer) => {
    setBusy(offer.name)
    const outcome = await attempt(place.runtime, buyDomain(place.org, place.project, person, offer))
    if (outcome.kind === "failed") place.toast(stripeProblem(place.runtime, outcome.error, "Domain checkout could not open. Try again."))
    setBusy("")
  }
  return (
    <Section title="Find a domain">
      <form onSubmit={(event) => void search(event)} className="flex flex-wrap items-end gap-2">
        <span className="flex grow flex-col gap-1">
          <Label htmlFor="find-domain">Search for a domain</Label>
          <Input id="find-domain" placeholder="myshop" value={query} onChange={(event) => setQuery(event.target.value)} autoComplete="off" />
        </span>
        <Button type="submit" variant="outline" loading={busy === "search"} disabled={busy !== "" || query.trim() === ""}>Search</Button>
      </form>
      {offers === undefined ? null : offers.length === 0 ? <p className="text-sm text-muted-foreground">No free names for that. Try another word.</p> : (
        <ul aria-label="Free names" className="flex flex-col divide-y divide-border">
          {offers.map((offer) => (
            <li key={offer.name} className="flex flex-wrap items-center gap-3 py-2">
              <strong className="grow break-all">{offer.name}</strong>
              <span className="flex flex-col text-sm tabular-nums">
                <span>{usd(offer.price)} for the first year</span>
                <span className="text-xs text-muted-foreground">{offer.renewalPrice !== undefined && offer.renewalPrice > 0 ? `Estimated renewal ${usd(offer.renewalPrice)} a year` : "Renewal price not quoted"}</span>
              </span>
              {buys ? <Button size="sm" aria-label={`Buy ${offer.name} for ${usd(offer.price)} the first year`} loading={busy === offer.name} disabled={busy !== ""} onClick={() => void buy(offer)}>Buy</Button> : <Button asChild size="sm" variant="outline"><Link to={to.plansFrom(place.project)}>See plans</Link></Button>}
            </li>
          ))}
        </ul>
      )}
      {buys ? <p className="text-xs text-muted-foreground">Pay on Stripe for the first year. Unless you switch off renewal, it renews each year at cost, with a reminder first. It is registered in your name. Renewal prices can change. We charge your card five days before expiry. You can transfer the domain to another company once the registrar’s transfer lock expires.</p> : <p className="text-xs text-muted-foreground">Buying a domain comes with the paid plans.</p>}
    </Section>
  )
}

function Kept({ place, kept, here, app, person, access, paused }: { readonly place: Place; readonly kept: KeptDomain; readonly here: Domain; readonly app: string; readonly person: PersonId; readonly access: Access; readonly paused: boolean }) {
  return (
    <li className="flex flex-col gap-2 py-3">
      <span className="flex flex-wrap items-center gap-3">
        <strong className="grow break-all">{kept.bare || kept.host}</strong>
        {usableHere(kept, app, person, access, here, paused) ? <Button size="sm" onClick={() => void acted(place, putOnApp(place.org, place.project, kept.host), "Setting up")}>Use on this app</Button> : null}
      </span>
      <Owned key={kept.host} place={place} dom={kept} switchable={renewalOffered(kept, person, access)} renewable={renewAgainOffered(kept, person, access)} movable={moveOutOffered(kept, person, access)} />
    </li>
  )
}

function StopUsing({ place, dom, onClose }: { readonly place: Place; readonly dom: Domain; readonly onClose: () => void }) {
  const [busy, setBusy] = useState(false)
  const stop = async () => {
    setBusy(true)
    await acted(place, disconnectDomain(place.org, place.project, dom.host), "Disconnecting")
    setBusy(false)
    onClose()
  }
  return (
    <Dialog open onOpenChange={(next) => (next ? undefined : onClose())}>
      <DialogContent>
        <DialogTitle>Stop using this domain?</DialogTitle>
        <DialogDescription>{`Your app stays at its slop.tech address. ${dom.purchase === "NotBought" ? `You can remove the record for ${dom.host} afterwards.` : `${dom.bare || dom.host} stays yours, and waits under Domain for when you want it again.`}`}</DialogDescription>
        <div className="flex justify-end gap-2">
          <DialogClose asChild><Button type="button" variant="ghost">Cancel</Button></DialogClose>
          <Button variant="destructive" loading={busy} disabled={busy} onClick={() => void stop()}>Stop using it</Button>
        </div>
      </DialogContent>
    </Dialog>
  )
}

function Ways({ place, dom, access, hosted, account, viewer, paused }: { readonly place: Place; readonly dom: Domain; readonly access: Access; readonly hosted: HostedApp; readonly account: Account | undefined; readonly viewer: PersonId; readonly paused: boolean }) {
  if (account === undefined) return access === "Owner" && dom.standing === "NoDomain" ? <Skeleton className="h-32 rounded-xl" /> : null
  const start = domainStart(dom, access, account, hosted, paused)
  switch (start) {
    case "OffersWays":
      return (
        <>
          <OwnOne place={place} />
          <FindOne place={place} account={account} person={viewer} />
        </>
      )
    case "AppFirst":
      return (
        <EmptyState title="Create the app first">
          <p className="text-sm text-muted-foreground">A domain goes on an app. Create the app, then give it an address of your own.</p>
          <Button asChild size="sm"><Link to={to.tab(place.project, "app")}>Go to App</Link></Button>
        </EmptyState>
      )
    case "PlanFirst":
      return (
        <EmptyState title="A domain comes with the paid plans">
          <p className="text-sm text-muted-foreground">Connect one you own, or buy one here, on any paid plan.</p>
          <Button asChild size="sm"><Link to={to.plansFrom(place.project)}>See plans</Link></Button>
        </EmptyState>
      )
    case "NothingToOffer":
      return null
    default: {
      const _exhaustive: never = start
      return _exhaustive
    }
  }
}

function Panel({ place, view, viewer, access, hosted, published, account, paused }: { readonly place: Place; readonly view: DomainView; readonly viewer: PersonId; readonly access: Access; readonly hosted: HostedApp; readonly published: string; readonly account: Account | undefined; readonly paused: boolean }) {
  const dom = view.domain
  const [stopping, setStopping] = useState(false)
  const [continuing, setContinuing] = useState(false)
  const [word, tone] = domainWords[domainSaid(dom, hosted)]
  const app = `${place.org}/${place.project}`
  const owner = access === "Owner"
  const toldKind = domainTold(dom, hosted)
  const canContinue = toldKind === "WaitingForPayment" && !paused && account !== undefined && domainCheckout(dom, account, viewer, access, app) !== ""
  const resume = async () => {
    setContinuing(true)
    const outcome = await attempt(place.runtime, continueDomainCheckout(place.org, place.project, viewer, dom))
    if (outcome.kind === "failed") place.toast(stripeProblem(place.runtime, outcome.error, "Domain checkout could not open. Try again."))
    setContinuing(false)
  }
  const told = toldKind === "AddTheRecord" && !owner ? "" : toldWords[toldKind](published, dom.host)
  return (
    <div className="flex flex-col gap-4">
      <section aria-label="Where the domain stands" className="flex flex-col gap-3 rounded-xl border border-border p-4">
        {dom.standing === "NoDomain" ? <p className="text-sm text-muted-foreground">No domain yet.</p> : (
          <span className="flex flex-wrap items-center gap-3">
            <strong className="grow break-all text-lg">{dom.host}</strong>
            <Badge variant={tone} dot>{word}</Badge>
          </span>
        )}
        {told === "" ? null : <p className="text-sm text-muted-foreground wrap-anywhere">{told}</p>}
        {canContinue ? <Button size="sm" className="self-start" disabled={continuing} loading={continuing} onClick={() => void resume()}>{`Continue checkout · ${usd(dom.price)}`}</Button> : null}
        {dom.standing === "NeedsAttention" && view.whatToDo !== "" ? <Alert variant="warn">{view.whatToDo}</Alert> : null}
        {recordShown(dom) && owner ? <RecordToAdd view={view} /> : null}
        {dom.purchase === "Registered" || dom.purchase === "Renewing" ? (
          <Owned key={dom.host} place={place} dom={dom} switchable={renewalOffered(dom, viewer, access)} renewable={renewAgainOffered(dom, viewer, access)} movable={moveOutOffered(dom, viewer, access)} />
        ) : null}
        {disconnectOffered(dom, access) ? <Button size="sm" variant="ghost" className="self-start text-destructive" onClick={() => setStopping(true)}>Stop using this domain</Button> : null}
      </section>
      {stopping ? <StopUsing place={place} dom={dom} onClose={() => setStopping(false)} /> : null}
      {view.notBought.map((each) => <Alert key={each.name} variant="warn">{`${each.name} was not bought. ${each.why}`}</Alert>)}
      {owner && view.kept.length > 0 ? (
        <Section title={dom.standing === "NoDomain" ? "Your domains" : "Your other domains"}>
          <ul className="flex flex-col divide-y divide-border">
            {view.kept.map((kept) => <Kept key={kept.host} place={place} kept={kept} here={dom} app={app} person={viewer} access={access} paused={paused} />)}
          </ul>
        </Section>
      ) : null}
      <Ways place={place} dom={dom} access={access} hosted={hosted} account={account} viewer={viewer} paused={paused} />
    </div>
  )
}

export function DomainPane({ place, viewer, access, hosting, published, failed, account }: { readonly place: Place; readonly viewer: PersonId; readonly access: Access; readonly hosting: { readonly app: HostedApp } | undefined; readonly published: string; readonly failed: ReactNode; readonly account: Account | undefined }) {
  const live = useLive(place.runtime, `domain/${place.org}/${place.project}`, () => domainOf(place.org, place.project, viewer))
  const paused = useLive(place.runtime, `paused/${viewer}`, () => pausedFor(viewer))
  return (
    <div className="flex min-h-0 flex-1 flex-col overflow-y-auto p-3 md:p-6">
      <div className="mx-auto flex w-full max-w-3xl flex-col gap-4">
        <span className="flex items-center gap-3">
          <Link to={to.tab(place.project, "app")} className="text-sm text-muted-foreground">App</Link>
          <h2 className="text-lg font-semibold tracking-tight">Domain</h2>
        </span>
        {live.kind === "failed" ? <LoadFailed why={live.error} retry={live.retry} subject="The domain" />
          : failed !== null ? failed
          : live.kind === "waiting" || hosting === undefined ? <Skeleton className="h-40 rounded-xl" />
          : <Panel place={place} view={live.value} viewer={viewer} access={access} hosted={hosting.app} published={published} account={account} paused={paused.kind === "value" && paused.value !== ""} />}
      </div>
    </div>
  )
}
