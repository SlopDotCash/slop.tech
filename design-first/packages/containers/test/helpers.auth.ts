import { ids, verifiedFrom } from "@vc/kit";
import type { Acting, OrgId, PersonId } from "@vc/kit";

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
export function staffActing(): Acting {
  const person: PersonId = ids.make("PersonId");
  return {
    principal: verifiedFrom({ kind: "access", person }),
    role: "Staff",
  };
}
