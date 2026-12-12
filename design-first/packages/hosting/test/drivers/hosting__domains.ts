// spec/hosting/domains.md, "Story: Use a domain I own"
import type { Domain, Event } from "../../gen/hosting__domains.ts";
import type { Driver, Options } from "../../gen/hosting__domains.conformance.ts";
import { machineDriver } from "../machines.ts";

export const driver: Driver = machineDriver<Domain, Event>("hosting__domains", "Owner");

export const options: Options = { keys: ["shop.example"], walks: 40, steps: 30 };
