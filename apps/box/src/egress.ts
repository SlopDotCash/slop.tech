export const PACKAGE_SOURCES: ReadonlyArray<string> = [
  "registry.npmjs.org",
  "registry.yarnpkg.com",
  "pypi.org",
  "files.pythonhosted.org",
  "crates.io",
  "static.crates.io",
];

export interface EgressPolicy {
  readonly gateway: string;
}

export interface EgressDecision {
  readonly allowed: boolean;
  readonly host: string;
  readonly reason: string;
  readonly stderrLine?: string;
}

export interface EgressAuditEntry {
  readonly host: string;
  readonly allowed: boolean;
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
  if (h.startsWith("127.") || h.startsWith("169.254.") || h.startsWith("10.") || h.startsWith("fe80:") || h.startsWith("fc") || h.startsWith("fd")) return true;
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
  const gateway = normalizeHost(policy.gateway);
  const allowlist = gateway === "" ? PACKAGE_SOURCES : [...PACKAGE_SOURCES, gateway];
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
        reason: "empty destination host",
        stderrLine: "[box-egress] blocked outbound connection to <empty>: empty destination host\n",
      };
      record({ host: "", allowed: false, reason: decision.reason, at, ...(command === undefined ? {} : { command }) });
      return decision;
    }
    const allowed = host === gateway || (!isRestrictedLocalOrMetadataHost(host) && hostMatchesAllowlist(host, allowlist));
    const reason = allowed
      ? `host ${host} is a package source or the gateway proxy`
      : `a machine reaches only package sources and the gateway proxy; host ${host} is neither`;
    const stderrLine = allowed ? undefined : `[box-egress] blocked outbound connection to ${host}: ${reason}\n`;
    record({ host, allowed, reason, at, ...(command === undefined ? {} : { command }) });
    return { allowed, host, reason, ...(stderrLine === undefined ? {} : { stderrLine }) };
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
