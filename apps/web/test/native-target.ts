// spec/builds/index.md, "Each native platform offers its own store channels"
export function nativeTarget(key: string, platform: string, state: unknown, metadata: object) {
  const desktop = key === "macos" || key === "windows" || key === "linux"
  const file = { platform, build: 3, revision: "3".repeat(40), version: "1.0.3", appId: "com.tidewater.harbor" }
  return {
    platform, engine: typeof state === "object" && state !== null && "engine" in state ? state.engine : "InternalNative", revision: file.revision, checklistTotal: 1, hasOrgKey: true, canPublish: desktop,
    eligibleTracks: key === "android" ? ["GooglePlay", "PlayClosedTesting"] : key === "ios" ? ["AppStore", "TestFlightExternal"]
      : key === "macos" ? ["MacAppStore"] : key === "windows" ? ["MicrosoftStore"] : ["SnapCandidate", "SnapStore"],
    storeFile: { ...file, sha256: "c".repeat(64) },
    previewFile: { ...file, sha256: "d".repeat(64) },
    state: {
      platform, added: true, paused: false, hasKey: true, unsigned: false, todo: 0, build: "Built", started: 3, waiting: false,
      submission: key === "ios" ? "Rejected" : "NotSubmitted", sent: key === "ios" ? 3 : 0, track: "AppStore",
      sending: false, requestedTrack: "AppStore", publishing: false, download: 0, device: "NoDevice", idle: 0, keptRecordings: 0,
      ...(typeof state === "object" && state !== null ? state : {}),
    },
    metadata: {
      bundleId: file.appId, platform, activeTesterEmails: key === "android" ? ["android-qa@tidewater.example"] : [],
      invitedTesterEmails: [], receipts: [], publishedFeedUrl: desktop ? "https://releases.slop.example/harbor/" + key + "/latest.json" : undefined,
      lastRejectionReason: key === "ios" ? "Demo account missing (Guideline 2.1)" : undefined,
      streamUrl: key === "ios" ? "https://devices.slop.example/preview/ios" : undefined,
      ...metadata,
    },
  }
}
