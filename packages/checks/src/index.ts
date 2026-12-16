// spec/checks/index.md, "Story: Check every change"
import workflow from "./slop-checks.json" with { type: "json" };
export const checksWorkflow = workflow.join("\n");
const workspace = workflow.findIndex((line) => line.trimStart().startsWith("function applicationWorkspace("));
const tools = workflow.findIndex((line) => line.trimStart().startsWith("async function installApplicationTools("));
const verify = workflow.findIndex((line) => line.trimStart().startsWith("async function verifyApplication("));
const pack = workflow.findIndex((line) => line.trimStart().startsWith("async function packageApplication("));
export const applicationWorkspaceSource = workflow.slice(workspace, tools).map((line) => line.slice(10)).join("\n");
export const applicationToolSource = workflow.slice(workspace, verify).map((line) => line.slice(10)).join("\n");
export const applicationVerificationSource = applicationWorkspaceSource + "\n" + workflow.slice(verify, pack).map((line) => line.slice(10)).join("\n");
export const applicationPackSource = applicationWorkspaceSource + "\n" + workflow.slice(pack, workflow.indexOf("          SLOP_CHECK")).map((line) => line.slice(10)).join("\n");
export { checks, checksForRevision, leasedChecks, ChecksRunner, ChecksRunnerError, makeChecksRunner, summarizeRun } from "./checks.vibe";
export type { ActionsBinding, ExternalChecks, ChecksDetailRow, ChecksStageDetail, ChecksSummary, StageStatus } from "./checks.vibe";
export { checksRunKey } from "@vc/kit";
export { matchesObservedRead, matchesPreviewResponse, mayCarryDownloads, mayProbePreview } from "../gen/checks.ts";
export {
  cacheObjectKey,
  commandForStage,
  isLocalBoatUrl,
  isMainBranchRef,
  lookupStageCache,
  orderedStages,
  parseThreadNumber,
  stageDisplayNames,
  threadFromRunKey,
  verifyArtifactsReachable,
} from "./providers.ts";
export type { CacheProbe, ChecksProviderConfig, StageExecution, StageInput } from "./providers.ts";
