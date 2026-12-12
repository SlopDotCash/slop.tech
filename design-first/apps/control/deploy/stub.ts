import * as Cloudflare from "@alchemy.run/cloudflare";
import { controlWorker } from "../src/durable.vibe";
import { stubAreas, stubCredentials } from "../test/stub.vibe";

export default Cloudflare.Worker("ControlStub", { main: import.meta.url }, controlWorker(stubAreas, stubCredentials));
