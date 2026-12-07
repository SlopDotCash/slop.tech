// spec/hosting/index.md, "Story: Publish and go back"
import type { App, Event } from "../../gen/hosting.ts";
import type { Driver, Options } from "../../gen/hosting.conformance.ts";
import { machineDriver } from "../machines.ts";

export const driver: Driver = machineDriver<App, Event>("hosting", "Owner");

export const options: Options = { keys: ["app-a", "app-b"], walks: 40, steps: 30 };
