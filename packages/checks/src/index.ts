// spec/checks/index.md, "Story: Check every change"
export { box, checks, ChecksRunner, ChecksRunnerError, makeChecksRunner, summarizeRun } from "./checks.vibe";
export type { ChecksSummary, StageStatus } from "./checks.vibe";
export {
  cacheObjectKey,
  commandForStage,
  isMainBranchRef,
  lookupStageCache,
  orderedStages,
  runStageInBoat,
  stageDisplayNames,
  storeStageCache,
  verifyArtifactsReachable,
} from "./providers.ts";
export type { CacheProbe, ChecksProviderConfig, StageExecution } from "./providers.ts";
