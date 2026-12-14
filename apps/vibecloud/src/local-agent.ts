// spec/agents/index.md, "Story: Bring my own subscriptions"; spec/handoff/index.md, "Only the paired computer can offer edits for its owner to review"
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { Option, Schema } from "effect";

type Agent = "claude" | "codex";
type Environment = Readonly<Record<string, string | undefined>>;

const names = new Set([
  "PATH", "HOME", "USER", "LOGNAME", "SHELL", "LANG", "LC_ALL", "LC_CTYPE", "TERM", "COLORTERM", "NO_COLOR",
  "TMPDIR", "TEMP", "TMP", "SYSTEMROOT", "WINDIR", "COMSPEC", "PATHEXT", "USERPROFILE", "USERNAME", "APPDATA",
  "LOCALAPPDATA", "PROGRAMDATA", "XDG_CONFIG_HOME", "XDG_RUNTIME_DIR", "DBUS_SESSION_BUS_ADDRESS",
]);

function executable(agent: Agent, env: Environment) {
  const search = env.PATH ?? env.Path ?? "";
  for (const folder of search.split(path.delimiter).filter(path.isAbsolute)) {
    const filename = path.join(folder, process.platform === "win32" ? agent + ".exe" : agent);
    if (fs.statSync(filename, { throwIfNoEntry: false })?.isFile()) return { filename, args: [] };
    if (process.platform !== "win32") continue;
    const entry = agent === "codex" ? "@openai/codex/bin/codex.js" : "@anthropic-ai/claude-code/cli.js";
    const script = path.join(folder, "node_modules", entry);
    if (fs.statSync(script, { throwIfNoEntry: false })?.isFile()) return { filename: process.execPath, args: [script] };
  }
  throw new Error(`Install ${agent === "codex" ? "Codex CLI" : "Claude Code"} and open a new terminal.`);
}

const claudeAccount = Schema.decodeUnknownOption(Schema.fromJsonString(Schema.Struct({
  loggedIn: Schema.Literal(true), authMethod: Schema.Literal("claude.ai"),
})));

export function localAgent(agent: string | undefined, directory: string, environment: Environment = process.env) {
  if (agent !== "codex" && agent !== "claude") throw new Error("Choose one local agent, codex or claude.");
  const config = agent === "codex" ? "CODEX_HOME" : "CLAUDE_CONFIG_DIR";
  const env = Object.fromEntries(Object.entries(environment).filter(([key]) => names.has(key.toUpperCase()) || key === config));
  const { filename, args } = executable(agent, env);
  const verify = (cwd: string) => {
    const status = spawnSync(filename, [...args, ...(agent === "codex" ? ["login", "status"] : ["auth", "status"])], {
      cwd, env, encoding: "utf8", windowsHide: true, timeout: 15_000, maxBuffer: 64 * 1024, stdio: ["ignore", "pipe", "pipe"],
    });
    const verified = status.status === 0 && (agent === "codex"
      ? [status.stdout, status.stderr].some((text) => text.trim() === "Logged in using ChatGPT")
      : Option.isSome(claudeAccount(status.stdout)));
    if (!verified) {
      const login = agent === "codex" ? "codex login and choose ChatGPT" : "claude auth login with your Claude account";
      throw new Error(`Could not verify the account for ${agent}. Run ${login}, then try again.`);
    }
  };
  const initial = path.resolve(directory);
  verify(initial);
  return {
    account: { agent, signedInWith: agent === "codex" ? "ChatGPT" : "Claude" },
    open(cwd: string, task?: string) {
      if (path.resolve(cwd) !== initial) verify(cwd);
      const prompt = task ? [`Work in this checkout. Edit tracked app views only. Leave changes uncommitted for review. Task: ${task}`] : [];
      const child = spawnSync(filename, [...args, ...prompt], { env, cwd, stdio: "inherit" });
      if (child.status !== 0) throw new Error(`${agent} did not finish. Review your local files in ${JSON.stringify(cwd)}.`);
    },
  };
}
