// spec/hosting/index.md, "Who opens the preview is chosen in the Share dialog: only the people invited, or anyone with the link"
import { initial, passGoodFor } from "../gen/hosting.ts";

/** @throws {never} */
export function passGoodAt(at: { readonly app: string; readonly epoch: number }, pass: { readonly app: string; readonly epoch: number }): boolean {
  return passGoodFor({ ...initial, epoch: at.epoch }, at.app, pass.app, pass.epoch);
}
