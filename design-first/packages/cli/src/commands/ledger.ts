import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { defineCommand } from "../runner.ts";

const LEDGER = "spec/lock.json";
const DOCUMENT = "@document";
const STORY = "## ";
const EMPTY = createHash("sha256").update("").digest("hex").slice(0, 12);
const PARTS = ["prose", "model", "relied"] as const;

type Fingerprints = readonly string[];
type Part = (typeof PARTS)[number];

interface Ledger {
  readonly specs: Readonly<Record<string, Readonly<Record<string, Fingerprints>>>>;
  readonly contracts: Readonly<Record<string, string>>;
  readonly unproved: Readonly<Record<string, readonly string[]>>;
}

type Item =
  | { readonly subject: "document"; readonly spec: string }
  | { readonly subject: "story"; readonly spec: string; readonly heading: string }
  | { readonly subject: "rule"; readonly spec: string; readonly story?: string; readonly heading: string };

type Change =
  | { readonly change: "added" | "removed"; readonly item: Item }
  | { readonly change: "renamed"; readonly item: Item; readonly was: Item }
  | { readonly change: "changed"; readonly item: Item; readonly moved: readonly Part[] };

interface Moved {
  readonly added: readonly string[];
  readonly removed: readonly string[];
  readonly changed: readonly string[];
}

interface LedgerDiff {
  readonly base: string;
  readonly head: string;
  readonly changes: readonly Change[];
  readonly contracts: Moved;
  readonly unproved: Omit<Moved, "changed">;
}

interface Recorded {
  readonly item: Item;
  readonly prints: Fingerprints;
}

const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === "object" && value !== null && !Array.isArray(value);
const isStrings = (value: unknown): value is readonly string[] => Array.isArray(value) && value.every((entry) => typeof entry === "string");

function parseLedger(text: string, from: string): Ledger {
  const data: unknown = JSON.parse(text);
  const invalid = new Error(`${LEDGER} at ${from} is not a version 1 ledger.`);
  if (!isRecord(data) || data.version !== 1 || !isRecord(data.specs) || !isRecord(data.contracts) || !isRecord(data.unproved)) throw invalid;
  const specs: Record<string, Record<string, Fingerprints>> = {};
  for (const [spec, recorded] of Object.entries(data.specs)) {
    if (!isRecord(recorded)) throw invalid;
    const entries: Record<string, Fingerprints> = {};
    for (const [key, prints] of Object.entries(recorded)) {
      if (!isStrings(prints)) throw invalid;
      entries[key] = prints;
    }
    specs[spec] = entries;
  }
  const contracts: Record<string, string> = {};
  for (const [key, print] of Object.entries(data.contracts)) {
    if (typeof print !== "string") throw invalid;
    contracts[key] = print;
  }
  const unproved: Record<string, readonly string[]> = {};
  for (const [unit, accepted] of Object.entries(data.unproved)) {
    if (!isRecord(accepted) || !isStrings(accepted.unproved)) throw invalid;
    unproved[unit] = accepted.unproved;
  }
  return { specs, contracts, unproved };
}

function readLedger(rootDir: string, ref: string | undefined): Ledger {
  if (ref === undefined) return parseLedger(fs.readFileSync(path.join(rootDir, LEDGER), "utf8"), "the working tree");
  if (ref.startsWith("-")) throw new Error(`"${ref}" is not a commit.`);
  let text: string;
  try {
    text = execFileSync("git", ["-C", rootDir, "show", `${ref}:${LEDGER}`], { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"], maxBuffer: 64 * 1024 * 1024 });
  } catch {
    throw new Error(`No ${LEDGER} at commit "${ref}".`);
  }
  return parseLedger(text, ref);
}

function itemOf(spec: string, key: string, stories: readonly string[]): Item {
  if (key === DOCUMENT) return { subject: "document", spec };
  if (key.startsWith(STORY)) return { subject: "story", spec, heading: key.slice(STORY.length) };
  const story = stories.filter((title) => key.startsWith(`${title} / `)).sort((a, b) => b.length - a.length)[0];
  return story === undefined ? { subject: "rule", spec, heading: key } : { subject: "rule", spec, story, heading: key.slice(story.length + 3) };
}

function recordedIn(ledger: Ledger): ReadonlyMap<string, Recorded> {
  const all = new Map<string, Recorded>();
  for (const [spec, entries] of Object.entries(ledger.specs)) {
    const stories = Object.keys(entries).filter((key) => key.startsWith(STORY)).map((key) => key.slice(STORY.length));
    for (const [key, prints] of Object.entries(entries)) all.set(`${spec}\0${key}`, { item: itemOf(spec, key, stories), prints });
  }
  return all;
}

const sameWords = (a: Recorded, b: Recorded): boolean => {
  if (a.item.subject !== b.item.subject || a.item.subject === "document") return false;
  const compared = a.item.subject === "story" ? 1 : 2;
  const words = (r: Recorded) => Array.from({ length: compared }, (_, at) => r.prints[at] ?? EMPTY);
  return words(a).some((print) => print !== EMPTY) && words(a).every((print, at) => print === words(b)[at]);
};

function specChanges(base: Ledger, head: Ledger): readonly Change[] {
  const before = recordedIn(base);
  const after = recordedIn(head);
  const changes: Change[] = [];
  const removed = [...before].filter(([key]) => !after.has(key)).map(([, recorded]) => recorded);
  const added = [...after].filter(([key]) => !before.has(key)).map(([, recorded]) => recorded);
  const renamedTo = new Map<Recorded, Recorded>();
  for (const sameSpec of [true, false]) {
    for (const was of removed) {
      if (renamedTo.has(was)) continue;
      const taken = new Set(renamedTo.values());
      const now = added.find((candidate) => !taken.has(candidate) && (candidate.item.spec === was.item.spec) === sameSpec && sameWords(was, candidate));
      if (now !== undefined) renamedTo.set(was, now);
    }
  }
  const renamed = new Set(renamedTo.values());
  for (const was of removed) {
    const now = renamedTo.get(was);
    changes.push(now === undefined ? { change: "removed", item: was.item } : { change: "renamed", item: now.item, was: was.item });
  }
  for (const now of added) if (!renamed.has(now)) changes.push({ change: "added", item: now.item });
  for (const [key, now] of after) {
    const was = before.get(key);
    if (was === undefined) continue;
    const moved = PARTS.filter((_, at) => (was.prints[at] ?? EMPTY) !== (now.prints[at] ?? EMPTY));
    if (moved.length > 0) changes.push({ change: "changed", item: now.item, moved });
  }
  return changes;
}

function movedKeys(before: Readonly<Record<string, string>>, after: Readonly<Record<string, string>>): Moved {
  return {
    added: Object.keys(after).filter((key) => !Object.hasOwn(before, key)),
    removed: Object.keys(before).filter((key) => !Object.hasOwn(after, key)),
    changed: Object.keys(after).filter((key) => Object.hasOwn(before, key) && before[key] !== after[key]),
  };
}

const obligations = (ledger: Ledger): Readonly<Record<string, string>> =>
  Object.fromEntries(Object.entries(ledger.unproved).flatMap(([unit, names]) => names.map((name) => [`${unit}: ${name}`, ""])));

function diffLedgers(base: Ledger, head: Ledger, names: Pick<LedgerDiff, "base" | "head">): LedgerDiff {
  const { added, removed } = movedKeys(obligations(base), obligations(head));
  return { ...names, changes: specChanges(base, head), contracts: movedKeys(base.contracts, head.contracts), unproved: { added, removed } };
}

const named = (item: Item): string =>
  item.subject === "document" ? item.spec : `${item.spec}  ${item.subject === "rule" && item.story !== undefined ? `${item.story} / ` : ""}${item.heading}`;

function formatDiff(diff: LedgerDiff): readonly string[] {
  const lines = diff.changes.map((entry) => {
    const what = `  ${entry.change.padEnd(8)}${entry.item.subject.padEnd(9)}`;
    if (entry.change === "renamed") return `${what}${named(entry.item)}  (was ${named(entry.was)})`;
    if (entry.change === "changed") return `${what}${named(entry.item)}  (${entry.moved.join(", ")})`;
    return `${what}${named(entry.item)}`;
  });
  const others = [
    ...(["added", "removed", "changed"] as const).flatMap((change) => diff.contracts[change].map((key) => `  ${change.padEnd(8)}contract ${key}`)),
    ...(["added", "removed"] as const).flatMap((change) => diff.unproved[change].map((key) => `  ${change.padEnd(8)}unproved ${key}`)),
  ];
  return [`${LEDGER} ${diff.base}..${diff.head}: ${String(lines.length + others.length)} changes`, ...lines, ...others];
}

export const ledgerCommand = defineCommand({
  name: "ledger",
  summary: "List the documents, stories, rules, contracts and unproved obligations that moved between two commits of spec/lock.json",
  usage: "pnpm cli ledger diff <base> [<head>] [--json]",
  run: ({ positionals }, ctx) => {
    const [action, base, head, ...rest] = positionals;
    if (action !== "diff" || base === undefined || rest.length > 0) {
      return { ok: false, message: "Usage: pnpm cli ledger diff <base> [<head>] [--json]. Without <head> the working tree's ledger is compared.", exitCode: 2 };
    }
    const diff = diffLedgers(readLedger(ctx.rootDir, base), readLedger(ctx.rootDir, head), { base, head: head ?? "working tree" });
    return { ok: true, data: diff, lines: formatDiff(diff) };
  },
});
