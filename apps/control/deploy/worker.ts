import { waitUntil } from "cloudflare:workers";
import * as Cloudflare from "@alchemy.run/cloudflare";
import { areas } from "../src/areas.vibe";
import { productionControlWorker } from "../src/production.vibe";

export default Cloudflare.Worker("Control", { main: import.meta.url }, productionControlWorker(areas, waitUntil));
