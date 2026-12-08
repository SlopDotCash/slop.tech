import { ids, verifiedFrom } from "@vc/kit";
import type { Acting, ContainerId, LeaseId, OrgId, PersonId, ProjectId } from "@vc/kit";

/** @throws {never} */
export function runActing(org: OrgId, project: ProjectId, container: ContainerId, trusted = false): Acting {
  const lease: LeaseId = ids.make("LeaseId");
  return {
    principal: verifiedFrom({ kind: "runToken", org, project, container, lease, trusted }),
    org,
  };
}

/** @throws {never} */
export function memberActing(org: OrgId, role: "Owner" | "Editor" | "Viewer"): Acting {
  const person: PersonId = ids.make("PersonId");
  return {
    principal: verifiedFrom({ kind: "session", person, via: "web" }),
    org,
    role,
  };
}

/** @throws {never} */
export function platformActing(): Acting {
  return {
    principal: verifiedFrom({
      kind: "delivered",
      service: "platform",
      cause: { cell: { kind: "platform" }, area: "cache", key: "" as never, seq: 0 },
    }),
  };
}

/** @throws {never} */
export function staffActing(): Acting {
  const person: PersonId = ids.make("PersonId");
  return {
    principal: verifiedFrom({ kind: "access", person }),
    role: "Staff",
  };
}
