// spec/identity/index.md, "Each role may do what its row of the permission table says, and nothing else"
import type { MeterFrame, OrgFrame } from "../frames.vibe"

export type Role = OrgFrame["role"]
export type Gate = "agents" | "billing" | "team" | "build" | "manage" | "owner" | "caps" | "topUp" | "approve" | "audit"

const opens: Readonly<Record<Gate, ReadonlyArray<Role>>> = {
  agents: ["Owner", "Admin", "Developer"],
  billing: ["Owner", "Admin", "Billing"],
  team: ["Owner", "Admin", "Developer"],
  build: ["Owner", "Admin", "Developer"],
  manage: ["Owner", "Admin"],
  owner: ["Owner"],
  caps: ["Owner", "Billing"],
  topUp: ["Owner", "Billing"],
  approve: ["Owner", "Admin"],
  audit: ["Owner", "Admin"],
}

export const may = (role: Role | undefined, gate: Gate) => role !== undefined && opens[gate].includes(role)

export const walletActive = (meter: MeterFrame) => meter.made !== false && !meter.dormantClosed && meter.refunds?.organizationActive !== false

// spec/billing/index.md, "A warning is due when the wallet empties and each day after: three before production stops"
export const walletWarning = (role: Role | undefined, meter: MeterFrame | undefined) =>
  meter?.stop && !meter.stop.deleted && walletActive(meter) && may(role, "topUp") ? meter.stop : undefined
