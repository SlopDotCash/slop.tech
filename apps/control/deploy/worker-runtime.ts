// spec/projects/index.md, "Story: Start a project from a prompt"
import { areas } from "../src/areas.vibe";
import { productionControlWorker } from "../src/production.vibe";

export const runtime = (waitUntil: (work: Promise<void>) => void) => productionControlWorker(areas, waitUntil);
