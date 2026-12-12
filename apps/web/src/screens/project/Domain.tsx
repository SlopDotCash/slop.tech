// spec/web/index.md, "Story: Give the app a domain"; spec/hosting/domains.md, "Story: Use a domain I own"; spec/hosting/domains.md, "Story: Buy a domain"; spec/billing/index.md, "Story: Pay for a domain"
import { Alert, Badge, Button, CopyButton, Input, Label, Skeleton, Switch } from "@repo/ui"
import type { PersonId } from "@vc/kit"
import type { Effect } from "effect"
import { type FormEvent, type ReactNode, useState } from "react"
import type { Account } from "../../../gen/billing.effect.vibe"
import type { App as HostedApp } from "../../../gen/hosting.ts"
import { type Domain, initial as noDomain } from "../../../gen/hosting__domains.ts"
import { type Access, buysOn, disconnectOffered, type DomainSaid, domainSaid, moveOutOffered, recordShown, renewAgainOffered, renewalOffered, useOffered as usableHere, waysOffered } from "../../../gen/web.effect.vibe"
import { buyDomain, connectDomain, disconnectDomain, type DomainOffer, domainOf, type DomainView, type KeptDomain, moveOut, renewAgain, searchDomains, setRenewal, putOnApp } from "../../domain.vibe"
import { Link } from "../../Link.tsx"
import { useLive } from "../../live.ts"
import { to } from "../../routes.ts"
import { attempt } from "../../run.ts"
import type { AppServices } from "../../runtime.vibe"
import { LoadFailed } from "../../shell/Notices.tsx"
import { Refused } from "../../transport.vibe"
import type { Place } from "./acting.tsx"

const said: Readonly<Record<DomainSaid, readonly [string, "neutral" | "info" | "success" | "warning" | "danger"]>> = {
  NoDomainYet: ["No domain yet", "neutral"],
  SaysSettingUp: ["Setting up", "info"],
  SaysActive: ["Active", "success"],
  SaysNeedsAttention: ["Needs attention", "warning"],
  SaysDisconnecting: ["Disconnecting", "neutral"],
  SaysPausedWhileTakenDown: ["Paused while the app is taken down", "danger"],
}

const yearly = (cents: number) => `$${(cents / 100).toLocaleString("en-US", { minimumFractionDigits: cents % 100 === 0 ? 0 : 2 })} a year`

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

function RecordToAdd({ view }: { readonly view: DomainView }) {
  const record = view.record
  if (record === undefined) return null
  const steps = `Add this record where you bought ${view.domain.bare || view.domain.host}, in its DNS settings:\nType: ${record.type}\nName, or Host: ${record.name}\nValue, or Points to: ${record.value}`
  return (
    <div className="flex flex-col gap-3">
      <p className="text-sm">Sign in where you bought the domain, open its DNS settings and add this one record. It can take a few hours to work.</p>
      <dl aria-label="The record to add" className="grid grid-cols-[auto_1fr_auto] items-center gap-x-4 gap-y-2 rounded-lg bg-muted p-3 text-sm">
        {([["Type", record.type], ["Name, or Host", record.name], ["Value, or Points to", record.value]] as const).map(([term, value]) => (
          <div key={term} className="contents">
            <dt className="text-muted-foreground">{term}</dt>
            <dd className="font-mono break-all">{value}</dd>
            <CopyButton value={value} label={`Copy ${term}`} />
          </div>
        ))}
      </dl>
      <CopyButton value={steps} label="Copy the steps to send someone" showLabel variant="outline" className="self-start" />
      {view.forward === undefined ? null : <p className="text-sm text-muted-foreground">{`To open ${view.forward.from} too, forward it to ${view.forward.to}. ${view.forward.how}`}</p>}
    </div>
  )
}

function Owned({ place, host, renews, expires, renewalFailed, switchable, renewable, movable }: { readonly place: Place; readonly host: string; readonly renews: boolean; readonly expires: number; readonly renewalFailed: boolean; readonly switchable: boolean; readonly renewable: boolean; readonly movable: boolean }) {
  const [moving, setMoving] = useState<{ readonly name: string; readonly code: string } | undefined>(undefined)
  const id = `renews-${host}`
  return (
    <div className="flex flex-col gap-3">
      {expires > 0 ? <p className="text-sm text-muted-foreground">{renews ? `Renews on ${dayOf(expires)}` : `Ends on ${dayOf(expires)}`}</p> : null}
      {renewalFailed ? <Alert variant="warn">The last renewal did not go through.</Alert> : null}
      <div className="flex flex-wrap items-center gap-3">
        {switchable ? (
          <span className="flex items-center gap-2">
            <Switch id={id} checked={renews} onCheckedChange={(on) => void acted(place, setRenewal(place.org, place.project, host, on), on ? "It renews every year" : "It will not renew")} />
            <Label htmlFor={id}>Renews every year</Label>
          </span>
        ) : null}
        {renewable ? <Button size="sm" variant="outline" onClick={() => void acted(place, renewAgain(place.org, place.project, host), "Renewing")}>Renew again</Button> : null}
        {movable ? <Button size="sm" variant="ghost" onClick={() => void acted(place, moveOut(place.org, place.project, host)).then(setMoving)}>Move out</Button> : null}
      </div>
      {moving === undefined ? null : (
        <Alert variant="info" className="flex flex-col gap-2">
          <span>{`To move ${moving.name} to another company, give them this transfer code:`}</span>
          <span className="flex items-center gap-2"><code className="font-mono">{moving.code}</code><CopyButton value={moving.code} label="Copy the transfer code" /></span>
        </Alert>
      )}
    </div>
  )
}

function OwnOne({ place }: { readonly place: Place }) {
  const [host, setHost] = useState("")
  const [busy, setBusy] = useState(false)
  const submit = async (event: FormEvent) => {
    event.preventDefault()
    setBusy(true)
    await acted(place, connectDomain(place.org, place.project, host), "Connected. Add the record below.")
    setBusy(false)
  }
  return (
    <Section title="I already own one">
      <form onSubmit={(event) => void submit(event)} className="flex flex-wrap items-end gap-2">
        <span className="flex grow flex-col gap-1">
          <Label htmlFor="own-domain">Your domain</Label>
          <Input id="own-domain" placeholder="myshop.com" value={host} onChange={(event) => setHost(event.target.value)} autoComplete="off" />
        </span>
        <Button type="submit" loading={busy} disabled={busy || host.trim() === ""}>Connect</Button>
      </form>
    </Section>
  )
}

function FindOne({ place, account, person }: { readonly place: Place; readonly account: Account | undefined; readonly person: PersonId }) {
  const [query, setQuery] = useState("")
  const [offers, setOffers] = useState<ReadonlyArray<DomainOffer> | undefined>(undefined)
  const [busy, setBusy] = useState("")
  const buys = account !== undefined && buysOn(account)
  const search = async (event: FormEvent) => {
    event.preventDefault()
    setBusy("search")
    setOffers(await acted(place, searchDomains(place.org, place.project, query)))
    setBusy("")
  }
  const buy = async (offer: DomainOffer) => {
    setBusy(offer.name)
    await acted(place, buyDomain(place.org, place.project, person, offer))
    setBusy("")
  }
  return (
    <Section title="Find a domain">
      <form onSubmit={(event) => void search(event)} className="flex flex-wrap items-end gap-2">
        <span className="flex grow flex-col gap-1">
          <Label htmlFor="find-domain">A name for your app</Label>
          <Input id="find-domain" placeholder="myshop" value={query} onChange={(event) => setQuery(event.target.value)} autoComplete="off" />
        </span>
        <Button type="submit" variant="outline" loading={busy === "search"} disabled={busy !== "" || query.trim() === ""}>Search</Button>
      </form>
      {offers === undefined ? null : offers.length === 0 ? <p className="text-sm text-muted-foreground">No free names for that. Try another word.</p> : (
        <ul aria-label="Free names" className="flex flex-col divide-y divide-border">
          {offers.map((offer) => (
            <li key={offer.name} className="flex flex-wrap items-center gap-3 py-2">
              <strong className="grow break-all">{offer.name}</strong>
              <span className="text-sm text-muted-foreground tabular-nums">{yearly(offer.price)}</span>
              {buys ? <Button size="sm" loading={busy === offer.name} disabled={busy !== ""} onClick={() => void buy(offer)}>Buy</Button> : <Button asChild size="sm" variant="outline"><Link to={to.place("pricing")}>See plans</Link></Button>}
            </li>
          ))}
        </ul>
      )}
      {buys ? <p className="text-xs text-muted-foreground">You pay on Stripe's page. The domain then sets itself up, with nothing to add.</p> : <p className="text-xs text-muted-foreground">Buying a domain comes with the paid plans.</p>}
    </Section>
  )
}

function Kept({ place, kept, app, person, access }: { readonly place: Place; readonly kept: KeptDomain; readonly app: string; readonly person: PersonId; readonly access: Access }) {
  const dom: Domain = { ...noDomain, host: kept.host, bare: kept.bare, owner: person, purchase: "Registered", price: kept.price, renews: kept.renews, expires: kept.expires, renewalFailed: kept.renewalFailed }
  return (
    <li className="flex flex-col gap-2 py-3">
      <span className="flex flex-wrap items-center gap-3">
        <strong className="grow break-all">{kept.bare || kept.host}</strong>
        {usableHere(dom, app, person, access) ? <Button size="sm" onClick={() => void acted(place, putOnApp(place.org, place.project, kept.host), "Setting up")}>Use on this app</Button> : null}
      </span>
      <Owned place={place} host={kept.host} renews={kept.renews} expires={kept.expires} renewalFailed={kept.renewalFailed} switchable={renewalOffered(dom, person, access)} renewable={renewAgainOffered(dom, person, access)} movable={moveOutOffered(dom, person, access)} />
    </li>
  )
}

function Panel({ place, view, viewer, access, hosted, account }: { readonly place: Place; readonly view: DomainView; readonly viewer: PersonId; readonly access: Access; readonly hosted: HostedApp; readonly account: Account | undefined }) {
  const dom = view.domain
  const [word, tone] = said[domainSaid(dom, hosted)]
  const app = `${place.org}/${place.project}`
  const owner = access === "Owner"
  return (
    <div className="flex flex-col gap-4">
      <section aria-label="Where the domain stands" className="flex flex-col gap-3 rounded-xl border border-border p-4">
        <span className="flex flex-wrap items-center gap-3">
          <strong className="grow break-all text-lg">{dom.standing === "NoDomain" ? "No domain" : dom.host}</strong>
          <Badge variant={tone} dot>{word}</Badge>
        </span>
        {dom.standing === "NeedsAttention" && view.whatToDo !== "" ? <Alert variant="warn">{view.whatToDo}</Alert> : null}
        {dom.standing === "SettingUp" && dom.purchase !== "NotBought" ? <p className="text-sm text-muted-foreground">Bought. It sets itself up, with nothing for you to add.</p> : null}
        {recordShown(dom) && owner ? <RecordToAdd view={view} /> : null}
        {dom.purchase === "Registered" || dom.purchase === "Renewing" ? (
          <Owned place={place} host={dom.host} renews={dom.renews} expires={dom.expires} renewalFailed={dom.renewalFailed} switchable={renewalOffered(dom, viewer, access)} renewable={renewAgainOffered(dom, viewer, access)} movable={moveOutOffered(dom, viewer, access)} />
        ) : null}
        {disconnectOffered(dom, access) ? <Button size="sm" variant="ghost" className="self-start text-destructive" onClick={() => void acted(place, disconnectDomain(place.org, place.project, dom.host), "Disconnecting")}>Disconnect</Button> : null}
      </section>
      {view.notBought.map((each) => <Alert key={each.name} variant="warn">{`${each.name} was not bought. ${each.why}`}</Alert>)}
      {waysOffered(dom, access) ? (
        <>
          <OwnOne place={place} />
          <FindOne place={place} account={account} person={viewer} />
        </>
      ) : null}
      {owner && view.kept.length > 0 ? (
        <Section title="Your other domains">
          <ul className="flex flex-col divide-y divide-border">
            {view.kept.map((kept) => <Kept key={kept.host} place={place} kept={kept} app={app} person={viewer} access={access} />)}
          </ul>
        </Section>
      ) : null}
    </div>
  )
}

export function DomainPane({ place, viewer, access, hosting, account }: { readonly place: Place; readonly viewer: PersonId; readonly access: Access; readonly hosting: { readonly app: HostedApp } | undefined; readonly account: Account | undefined }) {
  const live = useLive(place.runtime, `domain/${place.org}/${place.project}`, () => domainOf(place.org, place.project, viewer))
  return (
    <div className="flex min-h-0 flex-1 flex-col overflow-y-auto p-3 md:p-6">
      <div className="mx-auto flex w-full max-w-3xl flex-col gap-4">
        <span className="flex items-center gap-3">
          <Link to={to.tab(place.project, "app")} className="text-sm text-muted-foreground">App</Link>
          <h2 className="text-lg font-semibold tracking-tight">Domain</h2>
        </span>
        {live.kind === "failed" ? <LoadFailed why={live.error} retry={live.retry} subject="The domain" />
          : live.kind === "waiting" || hosting === undefined ? <Skeleton className="h-40 rounded-xl" />
          : <Panel place={place} view={live.value} viewer={viewer} access={access} hosted={hosting.app} account={account} />}
      </div>
    </div>
  )
}
