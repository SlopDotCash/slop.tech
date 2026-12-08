// spec/billing/index.md, "Story: Choose a plan"
import { authenticated, type Sender } from "../gen/_machine.ts";
import type { Party } from "../gen/billing.ts";

/** @throws {never} */
export function senderOf(party: Party): Sender<Party> {
  return authenticated<Party>(party);
}
