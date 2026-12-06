import { defineArea } from "@vc/kit";
import { Layer } from "effect";

export const models = defineArea({
  name: "models",
  hosts: [],
  tools: [],
  emits: [],
  accepts: [],
  listens: [],
  webhooks: [],
  secrets: [],
  providers: () => Layer.empty,
});
