// spec/checks/index.md, "Story: Check every change"
export { box, checks, ChecksRunner, ChecksRunnerError, makeChecksRunner, refOfRun, summarizeRun } from "./checks.vibe";
export type { CacheDetail, ChecksSummary, ShipTo, StageStatus } from "./checks.vibe";
export { appOf, builtCheck, installScript, lookupStage, orderedStages, stageCommand, stageDisplayNames, stageEntry, stageScripts, stageSeconds } from "./providers.ts";
export type { App, CacheProbe, KeptStage, Pin, StageExecution } from "./providers.ts";
