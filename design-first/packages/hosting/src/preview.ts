// spec/hosting/index.md, "Who opens the preview is chosen in the Share dialog: only the people invited, or anyone with the link"
import { initial, passStillGood } from "../gen/hosting.ts";

/** @throws {never} */
export function passGoodAt(addressEpoch: number, passEpoch: number): boolean {
  return passStillGood({ ...initial, epoch: addressEpoch }, passEpoch);
}
