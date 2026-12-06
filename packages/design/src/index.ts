import { defineArea } from "@vc/kit";
import { Layer } from "effect";

export const design = defineArea({
  name: "design",
  hosts: [],
  tools: [],
  emits: [],
  accepts: [],
  listens: [],
  webhooks: [],
  secrets: [],
  providers: () => Layer.empty,
});
