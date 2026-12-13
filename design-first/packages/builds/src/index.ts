// spec/builds/index.md, "Story: Create the app"
export { builds, buildsKey, buildsMachine, goalOf, marksOf } from "./builds.vibe";
export type { AppCode, BuildView, Proof } from "./builds.vibe";
export { nativeEngine, nativeQuoteMatches } from "../gen/builds.ts";
export type { Build, Builds, Mark, NativeEngine, Rule, Step } from "../gen/builds.ts";
