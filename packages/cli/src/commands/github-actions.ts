// spec/checks/index.md, "GitHub Actions checks the selected commit without spending Slop credits"
import nativeWorkflow from "@repo/native/slop-native.json" with { type: "json" };
import workflow from "@vc/checks/slop-checks.json" with { type: "json" };
import { createHash } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { defineCommand } from "../runner.ts";

export const githubActionsCommand = defineCommand({
  name: "github-actions",
  summary: "Install or verify Slop workflows in a GitHub project",
  usage: "pnpm cli github-actions --directory <project> [--native] [--check] [--json]",
  flags: {
    directory: { kind: "string", once: true, description: "Project checkout to configure" },
    native: { kind: "boolean", description: "Include the workflow for native builds and releases" },
    check: { kind: "boolean", description: "Verify the installed workflow without writing files" },
  },
  run: ({ flags, positionals }, context) => {
    if (!flags.directory || positionals.length) return { ok: false, message: "Specify --directory <project>." };
    const root = fs.realpathSync(path.resolve(context.cwd, flags.directory));
    if (!fs.existsSync(path.join(root, "package.json"))) return { ok: false, message: "Choose a project containing package.json." };
    const templates = [{ name: "slop-checks.yml", content: workflow.join("\n") }];
    if (flags.native) templates.push({
      name: "slop-native.yml",
      content: nativeWorkflow.join("\n"),
    });
    for (const name of [".github", ".github/workflows"]) {
      const folder = path.join(root, name);
      if (fs.existsSync(folder)) {
        if (!fs.lstatSync(folder).isDirectory()) return { ok: false, message: "Expected workflow directories inside the project." };
      } else if (!flags.check) fs.mkdirSync(folder);
    }
    const files = templates.map(({ name, content }) => ({
      path: path.join(root, ".github/workflows", name), content, sha256: createHash("sha256").update(content).digest("hex"),
    }));
    const plan = files.map(file => ({ ...file, existing: fs.lstatSync(file.path, { throwIfNoEntry: false }) }));
    for (const file of plan) {
      if (file.existing && (!file.existing.isFile() || fs.readFileSync(file.path, "utf8") !== file.content)) {
        return { ok: false, message: `Review the existing workflow before replacing ${file.path}. Download the current version from Settings → Code → Configure GitHub Actions, then commit it on main.` };
      }
      if (!file.existing && flags.check) return { ok: false, message: `Missing workflow ${file.path}.` };
    }
    const data = plan.map(({ path, sha256, content, existing }) => {
      if (!existing) fs.writeFileSync(path, content, { flag: "wx" });
      return { path, sha256, created: !existing };
    });
    return {
      ok: true, data,
      lines: [...data.map(file => file.path), "Commit the workflows on main and select GitHub Actions in project settings."],
    };
  },
});
