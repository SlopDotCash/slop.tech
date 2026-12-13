import type { Twin } from "./twin.vibe";
import { serveTwins } from "./server.vibe";
import { stripe } from "./stripe.vibe";
import { boat } from "./boat.vibe";
import { artifacts } from "./artifacts.vibe";
import { github, githubusercontent } from "./github.vibe";
import { cloudflare } from "./cloudflare.vibe";
import { railway } from "./railway.vibe";
import { telegram } from "./telegram.vibe";
import { webpush } from "./webpush.vibe";
import { appstore } from "./appstore.vibe";
import { play } from "./play.vibe";
import { runners } from "./runners.vibe";
import { devices } from "./devices.vibe";
import { harness } from "./harness.vibe";
import { oauth } from "./oauth.vibe";
import { clock } from "./clock.vibe";
import { email } from "./email.vibe";
import { llm } from "./llm.vibe";
import { turnstile } from "./turnstile.vibe";
import { r2 } from "./r2.vibe";

export const twins = {
  stripe, boat, artifacts, github, githubusercontent, cloudflare, railway, telegram, webpush,
  appstore, play, runners, devices, harness, oauth, clock,
  email, llm, turnstile, r2,
} satisfies Record<string, Twin>;
export type TwinName = keyof typeof twins;
export const twinNames: ReadonlyArray<TwinName> = [
  "stripe", "boat", "artifacts", "github", "githubusercontent", "cloudflare", "railway", "telegram", "webpush",
  "appstore", "play", "runners", "devices", "harness", "oauth", "clock",
  "email", "llm", "turnstile", "r2",
];
export const startTwins = (which: ReadonlyArray<TwinName> = twinNames, port?: number) => serveTwins(which.map((name) => twins[name]), port);
export { makeP8Key, playServiceAccount } from "./runners.vibe";
export { DEFAULT_NAMESPACE, NAMESPACE_COOKIE, NAMESPACE_HEADER, Twins } from "./server.vibe";
export type { Call, FaultRule, FaultRuleInput, RecordedRequest, RequestLogFilter } from "./server.vibe";
export type { Controls, Running, Twin } from "./twin.vibe";
