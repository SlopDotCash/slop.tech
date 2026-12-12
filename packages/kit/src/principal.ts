import type { Acting, CellRef, Evidence, Principal, Verified } from "./kit.ts"

/** @throws {never} */
function principalOf(evidence: Evidence): Principal {
  switch (evidence.kind) {
    case "session": return { kind: "person", person: evidence.person, via: evidence.via, ...(evidence.passkey === undefined ? {} : { passkey: evidence.passkey }) }
    case "oauth": return { kind: "agent", person: evidence.person, client: evidence.client, grantId: evidence.grantId, scopes: evidence.scopes }
    case "review": return { kind: "reviewer", link: evidence.link, ...(evidence.name === undefined ? {} : { name: evidence.name }) }
    case "runToken": return { kind: "run", org: evidence.org, project: evidence.project, container: evidence.container, lease: evidence.lease, trusted: evidence.trusted }
    case "delivered": return { kind: "service", service: evidence.service, cause: evidence.cause }
    case "access": return { kind: "staff", person: evidence.person }
  }
}

/** @throws {never} */
export function verifiedFrom(evidence: Evidence): Verified {
  return Object.freeze(principalOf(evidence)) as Verified
}

/** @throws {never} */
export function principalKey(principal: Principal): string {
  switch (principal.kind) {
    case "person": return `person:${principal.person}`
    case "agent": return `agent:${principal.person}:${principal.client}`
    case "reviewer": return `reviewer:${principal.link}`
    case "run": return `run:${principal.org}/${principal.project}/${principal.container}`
    case "service": return `service:${principal.service}`
    case "staff": return `staff:${principal.person}`
  }
}

/** @throws {never} */
export function mayWatch(cell: CellRef, viewer: Acting): boolean {
  const principal = viewer.principal
  if (principal.kind === "service" || principal.kind === "staff") return true
  if (principal.kind === "run") return runSees(cell, principal)
  switch (cell.kind) {
    case "platform": return false
    case "person": return (principal.kind === "person" || principal.kind === "agent") && principal.person === cell.person
    case "cache": return cell.scope === "public" || member(viewer, cell.scope)
    case "org":
    case "project":
    case "thread":
    case "container": return member(viewer, cell.org)
  }
}

/** @throws {never} */
function runSees(cell: CellRef, run: Extract<Principal, { kind: "run" }>): boolean {
  switch (cell.kind) {
    case "project":
    case "thread": return cell.org === run.org && cell.project === run.project
    case "container": return cell.org === run.org && cell.project === run.project && cell.container === run.container
    case "platform":
    case "person":
    case "org":
    case "cache": return false
  }
}

/** @throws {never} */
function member(viewer: Acting, org: string): boolean {
  return viewer.org === org && viewer.role !== undefined
}
