// spec/hosting/index.md, "Story: Publish and go back"
export {
  addressOf,
  appBundle,
  appKey,
  appRoute,
  box,
  domainTarget,
  hosting,
  HostingProvider,
  HostingProviderError,
  makeHostingProvider,
  platformDomain,
  previewScript,
  publishedScript,
  recordFor,
  routeKeys,
} from "./hosting.vibe";
export type { AppRoute, DomainRoute, NameRoute } from "./hosting.vibe";
export { imitatesABrand, ownedHost, suggestion, wellFormed } from "./names.ts";
export { readRoute } from "./cloudflare.ts";
export type { CloudflareConfig } from "./cloudflare.ts";
