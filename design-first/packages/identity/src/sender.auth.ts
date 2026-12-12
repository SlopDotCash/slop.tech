// spec/identity/index.md, "Story: Work as a team"
import type { Acting } from "@vc/kit";
import { authenticated, type Sender } from "../gen/_machine.ts";
import type { Role } from "../gen/identity.ts";

/** @throws {never} */
export function roleOfActing(acting: Acting): Sender<Role> {
  if (acting.principal.kind === "staff" || acting.role === "Staff") {
    return authenticated<Role>("Staff");
  }
  const role: Role = acting.role ?? "Outsider";
  return authenticated<Role>(role);
}

/** @throws {never} */
export function staffSender(): Sender<Role> {
  return authenticated<Role>("Staff");
}

/** @throws {never} */
export function ownerSender(): Sender<Role> {
  return authenticated<Role>("Owner");
}

/** @throws {never} */
export function invitedSender(): Sender<Role> {
  return authenticated<Role>("Invited");
}

/** @throws {never} */
export function senderOf(role: Role): Sender<Role> {
  return authenticated<Role>(role);
}
