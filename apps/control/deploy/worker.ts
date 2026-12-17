import { waitUntil } from "cloudflare:workers";
import * as Cloudflare from "@alchemy.run/cloudflare";
import * as Effect from "effect/Effect";

const program = Effect.flatMap(
  Effect.promise(() => import("./worker-runtime.ts")),
  ({ runtime }) => runtime(waitUntil),
);

export default Cloudflare.Worker("Control", { main: import.meta.url }, program);
