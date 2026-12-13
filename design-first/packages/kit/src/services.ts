import { Context } from "effect"
import type { ClockShape, CourierShape, PeersShape, ProgressShape, ProjectorShape, ProviderInputsShape, SignInsShape, SqlDriver, TransportShape } from "./kit.ts"

export const Courier = Context.Service<"Courier", CourierShape>("vc/Courier")
export const CellStore = Context.Service<"CellStore", SqlDriver>("vc/CellStore")
export const Clock = Context.Service<"Clock", ClockShape>("vc/Clock")
export const Transport = Context.Service<"Transport", TransportShape>("vc/Transport")
export const ProviderInputs = Context.Service<"ProviderInputs", ProviderInputsShape>("vc/ProviderInputs")
export const Projector = Context.Service<"Projector", ProjectorShape>("vc/Projector")
export const Progress = Context.Service<"Progress", ProgressShape>("vc/Progress")
export const Peers = Context.Service<"Peers", PeersShape>("vc/Peers")
export const SignIns = Context.Service<"SignIns", SignInsShape>("vc/SignIns")
export const CurrentArea = Context.Reference<string>("vc/CurrentArea", { defaultValue: () => "" })
export type Courier = "Courier"
export type CellStore = "CellStore"
export type Clock = "Clock"
export type Transport = "Transport"
export type ProviderInputs = "ProviderInputs"
export type Projector = "Projector"
export type Progress = "Progress"
export type Peers = "Peers"
export type SignIns = "SignIns"
