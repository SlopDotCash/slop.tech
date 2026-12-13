import type { Twin } from "./twin.vibe";
import { serveTwins } from "./server.vibe";
import { stripe } from "./stripe.vibe";
import { boat } from "./boat.vibe";
import { artifacts } from "./artifacts.vibe";
import { github, githubusercontent } from "./github.vibe";
import { cloudflare } from "./cloudflare.vibe";
import { oauth } from "./oauth.vibe";
import { clock } from "./clock.vibe";
import { email } from "./email.vibe";
import { llm } from "./llm.vibe";
import { turnstile } from "./turnstile.vibe";
import { r2 } from "./r2.vibe";
import { registrar } from "./registrar.vibe";
import { runners } from "./runners.vibe";
import { dns } from "./dns.vibe";

export const twins = {
  stripe, boat, artifacts, github, githubusercontent, cloudflare,
  oauth, clock,
  email, llm, turnstile, r2, registrar, runners, dns,
} satisfies Record<string, Twin>;
export type TwinName = keyof typeof twins;
export const twinNames: ReadonlyArray<TwinName> = [
  "stripe", "boat", "artifacts", "github", "githubusercontent", "cloudflare",
  "oauth", "clock",
  "email", "llm", "turnstile", "r2", "registrar", "runners", "dns",
];
export const startTwins = (which: ReadonlyArray<TwinName> = twinNames, port?: number) => serveTwins(which.map((name) => twins[name]), port);
export { DEFAULT_NAMESPACE, NAMESPACE_COOKIE, NAMESPACE_HEADER, Twins } from "./server.vibe";
export type { Call, FaultRule, FaultRuleInput, RecordedRequest, RequestLogFilter } from "./server.vibe";
export type { Controls, Running, Twin } from "./twin.vibe";
export { r2TwinKeys, r2TwinSecrets } from "./r2.vibe";
