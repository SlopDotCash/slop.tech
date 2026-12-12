// spec/hosting/names.md, "Story: Name my app"
import type { Event, Names } from "../../gen/hosting__names.ts";
import type { Driver, Options } from "../../gen/hosting__names.conformance.ts";
import { machineDriver } from "../machines.ts";

export const driver: Driver = machineDriver<Names, Event>("hosting__names", "Person");

export const options: Options = { keys: ["names"], walks: 40, steps: 30 };
