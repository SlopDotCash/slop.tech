// spec/builds/index.md, "GitHub native execution keeps its authority and costs no Slop credits"
export * from "./schemas.ts";
export { sha256Hex as nativeDigest, githubNativeClient, verifyNativeGitHubReceipt, GitHubNativeRecord, type NativeGitHubAuthority, type GitHubNativeAccess, type GitHubNativeSource, type GitHubNativeLedger } from "./github-native.ts";
export { githubNativeLedger } from "./github-ledger.ts";
export { githubNativeArchive } from "./github-archive.ts";
export { default as nativeWorkflow } from "./slop-native.json" with { type: "json" };
