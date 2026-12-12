// spec/builds/index.md, "Each native platform offers its own store channels"
import { Schema } from "effect"

export const NativeReceiptStatus = Schema.Literals(["unconfirmed", "submitted", "in_review", "released", "rejected"])
export const NativeTrack = Schema.Literals([
  "AppStore", "TestFlightExternal", "GooglePlay", "PlayClosedTesting",
  "MacAppStore", "MicrosoftStore", "SnapCandidate", "SnapStore",
])
