// spec/hosting/index.md, "Story: Publish and go back"
export {
  addressOf,
  appKey,
  appOfDomain,
  appOfName,
  appRoute,
  domainTarget,
  hosting,
  HostingProvider,
  HostingProviderError,
  makeHostingProvider,
  platformDomain,
  recordFor,
  routeKeys,
  servingOf,
} from "./hosting.vibe";
export type { AppRoute, DomainRoute, NameRoute, Serving } from "./hosting.vibe";
export { passGoodAt } from "./preview.ts";
export { imitatesABrand, ownedHost, suggestion, wellFormed } from "./names.ts";
export { appRoomsTable, appScripts, readRoute } from "./cloudflare.ts";
export type { AppScripts, CloudflareConfig } from "./cloudflare.ts";
export { addressBytes, allUsersBytes, codeNotKept, copiedToThePublishedApp, inboxBytes, inboxFits, isMaker, linkMs, linkWorks, mayAddRecord, mayAddToInbox, mayAskForMail, mayChangeRecord, mayJoin, mayMailTo, mayReadRecord, maySeeTheData, mayUserAdd, puzzleMs, puzzleWorked, recordBytes, recordFits, roomWorthRecording, sessionMs, sessionWorks, userFits, usersFit, zerosNeeded } from "../gen/hosting.ts";
export type { AppShelf, AppVisitor, DayCounts, Puzzle } from "../gen/hosting.ts";
