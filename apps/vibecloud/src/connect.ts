// spec/handoff/index.md, "Story: Connect the agent I already use"
import { hash } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { asRecord } from "./client.ts";
import { normalizeUrl } from "./config.ts";

export const SUPPORTED_AGENTS = ["claude", "codex", "antigravity", "grok", "muse"] as const;
export type AgentName = (typeof SUPPORTED_AGENTS)[number];

const AGENTS_START = "<!-- >>> slop.tech >>> -->";
const AGENTS_END = "<!-- <<< slop.tech <<< -->";
const CODEX_START = "# >>> slop.tech mcp >>>";
const CODEX_END = "# <<< slop.tech mcp <<<";

export interface PlannedWrite {
  readonly path: string;
  readonly kind: "mcp" | "skill" | "agents";
  readonly changed: boolean;
}

export interface ConnectResult {
  readonly status: "planned" | "configured";
  readonly agents: readonly AgentName[];
  readonly controlUrl: string;
  readonly mcpUrl: string;
  readonly dir: string;
  readonly dryRun: boolean;
  readonly files: readonly PlannedWrite[];
}

export function isAgentName(value: string): value is AgentName {
  return (SUPPORTED_AGENTS as readonly string[]).includes(value);
}

function mergeMcpJson(existing: string | undefined, mcpUrl: string, managedUrl: string | undefined): string {
  let root: Record<string, unknown> | undefined;
  try {
    root = existing?.trim() ? asRecord(JSON.parse(existing)) : {};
  } catch {
    throw new Error("Existing MCP config is not valid JSON.");
  }
  if (!root) throw new Error("Existing MCP config is not a JSON object.");
  const servers = root.mcpServers === undefined ? {} : asRecord(root.mcpServers);
  if (!servers) throw new Error("Expected an object for mcpServers. Check your existing MCP config.");
  if (Object.hasOwn(servers, "slop")) {
    const previous = asRecord(servers.slop);
    if (existing && previous?.url === mcpUrl && previous.type === "http" && !("command" in previous)) return existing;
    if (!previous || !managedUrl || previous.url !== managedUrl || previous.type !== "http" || Object.keys(previous).length !== 2) {
      throw new Error("Review the existing mcpServers.slop settings before configuring Slop.");
    }
  }
  root.mcpServers = { ...servers, slop: { type: "http", url: mcpUrl } };
  return `${JSON.stringify(root, null, 2)}\n`;
}

function hasCodexConflict(text: string): boolean {
  let inServers = false;
  for (const line of text.split("\n")) {
    const key = line.trimStart().replace(/(["'])(mcp_servers|slop)\1/g, "$2");
    if (key.startsWith("[")) inServers = /^\[\s*mcp_servers\s*\]/.test(key);
    if (inServers && /^slop\s*[.=]/.test(key)) return true;
    if (/^(?:\[\[?\s*)?mcp_servers\s*(?:=|\.\s*slop\s*[.=\]])/.test(key)) return true;
  }
  return false;
}

function lineEnding(existing: string | undefined): string {
  return existing?.includes("\r\n") ? "\r\n" : "\n";
}

function upsertMarkedBlock(existing: string | undefined, startMarker: string, endMarker: string, blockBody: string): string {
  const eol = lineEnding(existing);
  const fullBlock = `${startMarker}\n${blockBody.trimEnd()}\n${endMarker}`.replaceAll("\n", eol);
  if (existing === undefined || existing === "") return fullBlock + eol;
  const startIdx = existing.indexOf(startMarker);
  const endIdx = existing.indexOf(endMarker);
  const marked = startIdx !== -1 || endIdx !== -1;
  if (marked && (startIdx < 0 || endIdx <= startIdx || startIdx !== existing.lastIndexOf(startMarker) || endIdx !== existing.lastIndexOf(endMarker))) {
    throw new Error("Malformed Slop configuration markers. Check the existing block before configuring Slop.");
  }
  const before = marked ? existing.slice(0, startIdx) : existing;
  const after = marked ? existing.slice(endIdx + endMarker.length) : "";
  if (startMarker === CODEX_START) {
    const conflict = new Error("Review the existing [mcp_servers.slop] entry in .codex/config.toml before configuring Slop.");
    if (hasCodexConflict(before + after)) throw conflict;
    if (marked) {
      const previous = existing.slice(startIdx + startMarker.length, endIdx).replaceAll("\r\n", "\n");
      if (previous.startsWith(`\n${blockBody}\n`)) return existing;
      const oldUrl = /^url = "([^"]+)"$/m.exec(previous)?.[1];
      const following = after.split("\n").map((line) => line.trim()).find((line) => line && !line.startsWith("#"));
      if (!oldUrl || previous !== `\n${renderCodexBlock(oldUrl)}\n` || (following && !following.startsWith("["))) throw conflict;
    }
  }
  if (marked) return before + fullBlock + after;
  const sep = existing.endsWith("\n") ? eol : eol + eol;
  return `${existing}${sep}${fullBlock}${eol}`;
}

function renderCodexBlock(mcpUrl: string): string {
  return [
    "[mcp_servers.slop]",
    `url = ${JSON.stringify(mcpUrl)}`,
  ].join("\n");
}

function renderAgentInstructions(controlUrl: string, mcpUrl: string): string {
  return [
    "## slop.tech",
    "",
    `Slop MCP endpoint: ${mcpUrl}`,
    "- Reload the agent and authorize Slop in the browser when prompted. Check the tools the server offers before using them.",
    `- Open ${controlUrl} for approvals, payments, keys, membership changes, settings, device sessions and store releases.`,
  ].join("\n");
}

function renderSkill(controlUrl: string): string {
  return [
    "---",
    "name: slop",
    "description: Work on Slop projects using the agent’s authorized MCP tools.",
    "---",
    "",
    renderAgentInstructions(controlUrl, `${controlUrl}/mcp`),
    "",
  ].join("\n");
}

const legacySkillAtSlopTech = "f14db28e38a0b19fd9a97725b8d0c010e81557d246986f64b46182d8ba3078a4";

function managedSkillUrl(existing: string | undefined): string | undefined {
  if (existing === undefined) return undefined;
  const skill = existing.replaceAll("\r\n", "\n");
  const origin = /^Slop MCP endpoint: (.+)\/mcp$/m.exec(skill)?.[1];
  if (origin && skill === renderSkill(origin)) return `${origin}/mcp`;
  const legacy = /^- Control URL: `([^`]+)`$/m.exec(skill)?.[1];
  if (legacy && hash("sha256", skill.replaceAll(legacy, "https://slop.tech")) === legacySkillAtSlopTech) return `${legacy}/mcp`;
  throw new Error("Review the custom .agents/skills/slop/SKILL.md file before configuring Slop.");
}

function mcpConfigTarget(dir: string, agent: AgentName): { readonly filePath: string; readonly format: "json" | "toml" } {
  if (agent === "claude") return { filePath: path.join(dir, ".mcp.json"), format: "json" };
  if (agent === "codex") return { filePath: path.join(dir, ".codex", "config.toml"), format: "toml" };
  if (agent === "antigravity") return { filePath: path.join(dir, ".antigravity", "mcp.json"), format: "json" };
  if (agent === "grok") return { filePath: path.join(dir, ".grok", "mcp.json"), format: "json" };
  return { filePath: path.join(dir, ".muse", "mcp.json"), format: "json" };
}

function readExisting(dir: string, filePath: string): string | undefined {
  let current = dir;
  for (const segment of path.relative(dir, filePath).split(path.sep)) {
    current = path.join(current, segment);
    const entry = fs.lstatSync(current, { throwIfNoEntry: false });
    if (!entry) return undefined;
    if (current === filePath ? !entry.isFile() || entry.nlink !== 1 : !entry.isDirectory()) {
      throw new Error("Configure Slop using regular files and directories in the project. Check for linked settings.");
    }
  }
  return fs.readFileSync(filePath, "utf8");
}

export function connectAgents(options: {
  readonly agents: readonly AgentName[];
  readonly dir: string;
  readonly controlUrl: string;
  readonly dryRun?: boolean;
}): ConnectResult {
  const uniqueAgents = [...new Set(options.agents)];
  if (uniqueAgents.length === 0) throw new Error("Specify at least one agent (claude, codex, antigravity, grok, muse) or --all.");
  const controlUrl = normalizeUrl(options.controlUrl);
  const mcpUrl = `${controlUrl}/mcp`;
  const dir = path.resolve(options.dir);
  const dryRun = options.dryRun === true;
  const writes: (PlannedWrite & { readonly content: string })[] = [];
  const skillPath = path.join(dir, ".agents", "skills", "slop", "SKILL.md");
  const prevSkill = readExisting(dir, skillPath);
  const managedUrl = managedSkillUrl(prevSkill);

  for (const agent of uniqueAgents) {
    const target = mcpConfigTarget(dir, agent);
    const prev = readExisting(dir, target.filePath);
    const next = target.format === "toml"
      ? upsertMarkedBlock(prev, CODEX_START, CODEX_END, renderCodexBlock(mcpUrl))
      : mergeMcpJson(prev, mcpUrl, managedUrl);
    writes.push({ path: target.filePath, kind: "mcp", changed: prev !== next, content: next });
  }

  const instructions = renderAgentInstructions(controlUrl, mcpUrl);
  const nextSkill = renderSkill(controlUrl).replaceAll("\n", lineEnding(prevSkill));
  writes.push({ path: skillPath, kind: "skill", changed: prevSkill !== nextSkill, content: nextSkill });

  const agentsMdPath = path.join(dir, "AGENTS.md");
  const prevAgents = readExisting(dir, agentsMdPath);
  const nextAgents = upsertMarkedBlock(prevAgents, AGENTS_START, AGENTS_END, instructions);
  writes.push({ path: agentsMdPath, kind: "agents", changed: prevAgents !== nextAgents, content: nextAgents });

  if (!dryRun) {
    for (const write of writes) {
      if (!write.changed) continue;
      fs.mkdirSync(path.dirname(write.path), { recursive: true });
      fs.writeFileSync(write.path, write.content, "utf8");
    }
  }

  const files = writes.map(({ path, kind, changed }) => ({ path, kind, changed }));
  return { status: dryRun ? "planned" : "configured", agents: uniqueAgents, controlUrl, mcpUrl, dir, dryRun, files };
}
