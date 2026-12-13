// spec/builds/index.md, "GitHub native execution keeps its authority and costs no Slop credits"
import { realpath, writeFile } from "node:fs/promises";
import { isAbsolute, join, sep } from "node:path";
import { Schema } from "effect";
import { authorizeWorkflow, checkedWorkflow } from "./native-actions.ts";
import { checkSettings, profile, selectProfile } from "./native-host.ts";

const operation = await checkedWorkflow(process.env.SLOP_NATIVE_OPERATION ?? "");
if (process.argv[2] === "prepare") {
  await authorizeWorkflow(operation, "prepare", process.env);
  if (operation.release && process.env.RUNNER_TEMP) {
    const handoff = { operation, runId: Number(process.env.GITHUB_RUN_ID), attempt: 1, sequence: 1, artifacts: [] };
    await writeFile(join(process.env.RUNNER_TEMP, "native-handoff.json"), JSON.stringify(handoff), { flag: "wx", mode: 0o600 });
  }
} else if (process.argv[2] === "configure" && process.env.RUNNER_TEMP) {
  const parsed = Schema.decodeUnknownOption(Schema.fromJsonString(Schema.Array(profile)))(process.env.SLOP_NATIVE_CONFIG ?? "");
  if (parsed._tag === "None") throw new Error("Invalid publisher profiles");
  const host = { origin: "http://127.0.0.1:8197", directory: join(process.env.RUNNER_TEMP, "native") };
  const selected = selectProfile({ ...host, profiles: parsed.value }, operation.build);
  if (isAbsolute(selected.template) || selected.template.split(/[\\/]/).includes("..")) throw new Error("Use a relative publisher template path");
  const tools = await realpath(process.cwd());
  const template = await realpath(selected.template);
  if (!template.startsWith(tools + sep)) throw new Error("Use a template inside the pinned publisher checkout");
  const config = checkSettings({ ...host, profiles: [{ ...selected, template }] });
  await writeFile(join(process.env.RUNNER_TEMP, "native-host.json"), JSON.stringify(config), { flag: "wx", mode: 0o600 });
} else {
  throw new Error("Expected a native workflow preparation or configuration step");
}
