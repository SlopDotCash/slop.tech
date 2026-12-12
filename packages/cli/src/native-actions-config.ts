// spec/builds/index.md, "GitHub native execution keeps its authority and costs no Slop credits"
import { writeFile } from "node:fs/promises";
import { resolve, join } from "node:path";
import { Schema } from "effect";
import { workflowOperation } from "./native-actions.ts";
import { checkSettings, profile } from "./native-host.ts";

const profiles = Schema.decodeUnknownSync(Schema.fromJsonString(Schema.Array(profile)))(process.env.SLOP_NATIVE_CONFIG ?? "");
if (!process.env.RUNNER_TEMP || !/^[a-f0-9]{40}$/.test(process.env.SLOP_NATIVE_TOOLS_SHA ?? "")) throw new Error("Pin the publisher's native tools commit");
const operation = workflowOperation(process.env.SLOP_NATIVE_OPERATION ?? "", process.env);
const config = checkSettings({ origin: "http://127.0.0.1:8197", directory: join(process.env.RUNNER_TEMP, "native"),
  profiles: profiles.filter((item) => item.target === operation.build.target).map((item) => ({ ...item, template: resolve(item.template) })),
});
await writeFile(join(process.env.RUNNER_TEMP, "native-host.json"), JSON.stringify(config), { flag: "wx", mode: 0o600 });
