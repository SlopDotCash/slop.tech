// spec/checks/index.md, "Story: Check every change"
import workflow from "./slop-checks.json" with { type: "json" };
export const checksWorkflow = workflow.join("\n");
export { box, checks, checksForRevision, leasedChecks, ChecksRunner, ChecksRunnerError, makeChecksRunner, summarizeRun } from "./checks.vibe";
export type { ActionsBinding, ExternalChecks, ChecksDetailRow, ChecksStageDetail, ChecksSummary, StageStatus } from "./checks.vibe";
export { checksRunKey } from "@vc/kit";
export {
  cacheObjectKey,
  commandForStage,
  isLocalBoatUrl,
  isMainBranchRef,
  lookupStageCache,
  orderedStages,
  parseThreadNumber,
  stageDisplayNames,
  storeStageCache,
  threadFromRunKey,
  verifyArtifactsReachable,
} from "./providers.ts";
export type { CacheProbe, ChecksProviderConfig, StageExecution } from "./providers.ts";
