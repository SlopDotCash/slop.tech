export const TRIAL_EGRESS_ALLOWLIST: ReadonlyArray<string> = [
  "registry.npmjs.org",
  "registry.yarnpkg.com",
  "pypi.org",
  "files.pythonhosted.org",
  "crates.io",
  "static.crates.io",
  "github.com",
  "api.github.com",
  "objects.githubusercontent.com",
  "codeload.github.com",
  "api.anthropic.com",
  "api.openai.com",
  "generativelanguage.googleapis.com",
  "api.x.ai",
];

export interface EgressPolicy {
  readonly mode: "open" | "allowlist";
  readonly allow?: ReadonlyArray<string>;
}

export interface EgressDecision {
  readonly allowed: boolean;
  readonly host: string;
  readonly mode: "open" | "allowlist";
  readonly reason: string;
  readonly stderrLine?: string;
}

export interface EgressAuditEntry {
  readonly host: string;
  readonly allowed: boolean;
  readonly mode: "open" | "allowlist";
  readonly reason: string;
  readonly at: string;
  readonly command?: string;
}

export interface EgressGuard {
  readonly policy: EgressPolicy;
  readonly checkHost: (rawHostOrUrl: string, command?: string) => EgressDecision;
  readonly inspectCommand: (cmd: ReadonlyArray<string>, extraTargets?: ReadonlyArray<string>) => EgressDecision | undefined;
  readonly logs: () => ReadonlyArray<EgressAuditEntry>;
}

/** @throws {never} */
export function normalizeHost(raw: string): string {
  const trimmed = raw.trim().toLowerCase();
  if (trimmed === "") return "";
  try {
    const parsed = new URL(trimmed.includes("://") ? trimmed : `https://${trimmed}`);
    return parsed.hostname.replace(/^\[|\]$/g, "").toLowerCase();
  } catch {
    return trimmed.replace(/^https?:\/\//, "").split("/")[0]?.split(":")[0]?.replace(/^\[|\]$/g, "") ?? "";
  }
}

/** @throws {never} */
export function isRestrictedLocalOrMetadataHost(host: string): boolean {
  const h = host.toLowerCase();
  if (h === "localhost" || h.endsWith(".localhost") || h === "::1" || h === "0.0.0.0") return true;
  if (h.startsWith("127.") || h.startsWith("169.254.") || h.startsWith("10.") || h.startsWith("0.")) return true;
  if (/^100\.(6[4-9]|[7-9]\d|1[01]\d|12[0-7])\./.test(h)) return true;
  if (h.includes(":")) {
    if (/^f[cd][0-9a-f]{2}:/.test(h) || /^fe[89ab][0-9a-f]:/.test(h)) return true;
    const mapped = /^::ffff:([0-9a-f]{1,4}):([0-9a-f]{1,4})$/.exec(h);
    if (mapped) {
      const hi = parseInt(mapped[1] ?? "0", 16);
      const lo = parseInt(mapped[2] ?? "0", 16);
      return isRestrictedLocalOrMetadataHost(`${hi >> 8}.${hi & 255}.${lo >> 8}.${lo & 255}`);
    }
    if (h.startsWith("::ffff:")) return isRestrictedLocalOrMetadataHost(h.slice(7));
  }
  if (/^172\.(1[6-9]|2\d|3[0-1])\./.test(h)) return true;
  if (h.startsWith("192.168.")) return true;
  if (h === "metadata.google.internal" || h === "metadata") return true;
  return false;
}

function hostMatchesAllowlist(host: string, allowlist: ReadonlyArray<string>): boolean {
  for (const entry of allowlist) {
    const rule = entry.trim().toLowerCase();
    if (rule === "") continue;
    if (rule.startsWith("*.")) {
      const suffix = rule.slice(1);
      if (host.endsWith(suffix) || host === rule.slice(2)) return true;
    } else if (host === rule) {
      return true;
    }
  }
  return false;
}

/** @throws {never} */
export function extractHostsFromCommand(cmd: ReadonlyArray<string>, extraTargets?: ReadonlyArray<string>): ReadonlyArray<string> {
  const found = new Set<string>();
  const joined = cmd.join(" ");
  const urlPattern = /https?:\/\/([^\s/'":;)]+)/gi;
  let match = urlPattern.exec(joined);
  while (match !== null) {
    const h = normalizeHost(match[1] ?? "");
    if (h !== "") found.add(h);
    match = urlPattern.exec(joined);
  }
  const toolHostPattern = /\b(?:curl|wget|nc|ncat|ssh|scp|ftp)\b[^\n;|&]*?\s+([a-z0-9](?:[a-z0-9-]*[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]*[a-z0-9])?)+)/gi;
  match = toolHostPattern.exec(joined);
  while (match !== null) {
    const h = normalizeHost(match[1] ?? "");
    if (h !== "") found.add(h);
    match = toolHostPattern.exec(joined);
  }
  const ipv4Pattern = /\b((?:25[0-5]|2[0-4]\d|1?\d?\d)(?:\.(?:25[0-5]|2[0-4]\d|1?\d?\d)){3})\b/g;
  match = ipv4Pattern.exec(joined);
  while (match !== null) {
    const h = normalizeHost(match[1] ?? "");
    if (h !== "") found.add(h);
    match = ipv4Pattern.exec(joined);
  }
  const localRefPattern = /\b(localhost|metadata\.google\.internal)\b/gi;
  match = localRefPattern.exec(joined);
  while (match !== null) {
    const h = normalizeHost(match[1] ?? "");
    if (h !== "") found.add(h);
    match = localRefPattern.exec(joined);
  }
  for (const extra of extraTargets ?? []) {
    const h = normalizeHost(extra);
    if (h !== "") found.add(h);
  }
  return [...found];
}

/** @throws {never} */
export function createEgressGuard(
  policy: EgressPolicy,
  now: () => number = () => Date.now(),
  maxEntries = 200,
): EgressGuard {
  const allowlist = policy.allow ?? TRIAL_EGRESS_ALLOWLIST;
  const ring: Array<EgressAuditEntry> = [];

  function record(entry: EgressAuditEntry): void {
    ring.push(entry);
    if (ring.length > maxEntries) ring.shift();
  }

  function checkHost(rawHostOrUrl: string, command?: string): EgressDecision {
    const host = normalizeHost(rawHostOrUrl);
    const at = new Date(now()).toISOString();
    if (host === "") {
      const decision: EgressDecision = {
        allowed: false,
        host: "",
        mode: policy.mode,
        reason: "empty destination host",
        stderrLine: "[box-egress] blocked outbound connection to <empty>: empty destination host\n",
      };
      record({ host: "", allowed: false, mode: policy.mode, reason: decision.reason, at, ...(command === undefined ? {} : { command }) });
      return decision;
    }
    if (policy.mode === "open") {
      const decision: EgressDecision = { allowed: true, host, mode: "open", reason: "open egress policy" };
      record({ host, allowed: true, mode: "open", reason: decision.reason, at, ...(command === undefined ? {} : { command }) });
      return decision;
    }
    if (isRestrictedLocalOrMetadataHost(host)) {
      const reason = `loopback, private, and link-local metadata host ${host} is forbidden under trial egress policy`;
      const stderrLine = `[box-egress] blocked outbound connection to ${host}: ${reason}\n`;
      record({ host, allowed: false, mode: "allowlist", reason, at, ...(command === undefined ? {} : { command }) });
      return { allowed: false, host, mode: "allowlist", reason, stderrLine };
    }
    const allowed = hostMatchesAllowlist(host, allowlist);
    const reason = allowed
      ? `host ${host} matches trial allowlist`
      : `trial outbound egress allows only package registries, GitHub, and agent vendor APIs; host ${host} is not on the allowlist`;
    const stderrLine = allowed ? undefined : `[box-egress] blocked outbound connection to ${host}: ${reason}\n`;
    record({ host, allowed, mode: "allowlist", reason, at, ...(command === undefined ? {} : { command }) });
    return { allowed, host, mode: "allowlist", reason, ...(stderrLine === undefined ? {} : { stderrLine }) };
  }

  function inspectCommand(cmd: ReadonlyArray<string>, extraTargets?: ReadonlyArray<string>): EgressDecision | undefined {
    const commandStr = cmd.join(" ");
    const hosts = extractHostsFromCommand(cmd, extraTargets);
    for (const host of hosts) {
      const decision = checkHost(host, commandStr);
      if (!decision.allowed) return decision;
    }
    return undefined;
  }

  return {
    policy,
    checkHost,
    inspectCommand,
    logs: () => [...ring],
  };
}
