// spec/checks/index.md, "Story: Check every change"
export { checks, ChecksRunner, ChecksRunnerError, makeChecksRunner, refOfRun, summarizeRun } from "./checks.vibe";
export type { CacheDetail, ChecksSummary, ShipTo, StageStatus } from "./checks.vibe";
export { appOf, builtCheck, installScript, lookupStage, orderedStages, stageCommand, stageDisplayNames, stageReceipt, stageScripts, stageSeconds } from "./providers.ts";
export type { App, KeptStage, Pin, StageExecution, StageReceipt } from "./providers.ts";
