import fs from "node:fs";
import path from "node:path";
import { Effect } from "effect";
import { asRecord, asString, callControlTool, type FetchLike } from "./client.ts";
import { loadSession } from "./config.ts";
import { runGit } from "./git.ts";

export const DEFAULT_QUIET_THRESHOLD_MS = 120_000;
export const DEFAULT_HEARTBEAT_INTERVAL_MS = 30_000;

export interface CapturedLocalWork {
  readonly repoRoot: string;
  readonly branch: string;
  readonly commitSha: string;
  readonly trackedDiff: string;
  readonly untrackedFiles: readonly string[];
  readonly uncommittedFiles: readonly string[];
  readonly patch: string;
}

export interface HandoffOptions {
  readonly dir: string;
  readonly threadId?: string;
  readonly note?: string;
  readonly org?: string;
  readonly project?: string;
  readonly target?: "cloud" | "local";
  readonly configDir?: string;
  readonly env?: Readonly<Record<string, string | undefined>>;
  readonly fetchImpl?: FetchLike;
}

export interface HandoffResult {
  readonly threadId: string;
  readonly target: "cloud" | "local";
  readonly branch: string;
  readonly commitSha: string;
  readonly uncommittedFiles: readonly string[];
  readonly patchBytes: number;
  readonly note: string;
  readonly url?: string;
}

export interface HeartbeatEvent {
  readonly beat: number;
  readonly timestamp: string;
  readonly quiet: boolean;
  readonly quietMs: number;
  readonly branch: string;
  readonly uncommittedCount: number;
}

export interface DaemonOptions {
  readonly dir: string;
  readonly org?: string;
  readonly project?: string;
  readonly threadId?: string;
  readonly intervalMs?: number;
  readonly quietThresholdMs?: number;
  readonly maxBeats?: number;
  readonly configDir?: string;
  readonly env?: Readonly<Record<string, string | undefined>>;
  readonly fetchImpl?: FetchLike;
  readonly nowImpl?: () => number;
  readonly sleepImpl?: (ms: number) => Promise<void>;
  readonly isActiveImpl?: (beat: number) => boolean | Promise<boolean>;
  readonly onBeat?: (event: HeartbeatEvent) => void;
  readonly signal?: AbortSignal;
}

export interface DaemonSummary {
  readonly beatsSent: number;
  readonly wentQuiet: boolean;
  readonly quietAtBeat: number | null;
  readonly events: readonly HeartbeatEvent[];
}

function buildUntrackedPatch(repoRoot: string, relPath: string): string {
  const fullPath = path.join(repoRoot, relPath);
  if (!fs.existsSync(fullPath) || !fs.statSync(fullPath).isFile()) return "";
  const content = fs.readFileSync(fullPath, "utf8");
  const rawLines = content.split("\n");
  const lines = content.endsWith("\n") ? rawLines.slice(0, -1) : rawLines;
  const header = [
    `diff --git a/${relPath} b/${relPath}`,
    "new file mode 100644",
    "--- /dev/null",
    `+++ b/${relPath}`,
    `@@ -0,0 +1,${lines.length} @@`,
  ];
  const body = lines.map((line) => `+${line}`);
  return `${[...header, ...body].join("\n")}\n`;
}

export async function captureLocalWork(dir: string): Promise<CapturedLocalWork> {
  const top = await runGit(["rev-parse", "--show-toplevel"], dir);
  if (top.code !== 0) throw new Error(`Not a git repository: ${dir}`);
  const repoRoot = top.stdout.trim();

  const branchRes = await runGit(["rev-parse", "--abbrev-ref", "HEAD"], repoRoot);
  const branch = branchRes.code === 0 ? branchRes.stdout.trim() : "HEAD";

  const shaRes = await runGit(["rev-parse", "HEAD"], repoRoot);
  if (shaRes.code !== 0) throw new Error("Repository has no HEAD commit.");
  const commitSha = shaRes.stdout.trim();

  const trackedNamesRes = await runGit(["diff", "--name-only", "HEAD"], repoRoot);
  const trackedFiles = trackedNamesRes.stdout.split(/\r?\n/).map((line) => line.trim()).filter((line) => line !== "");

  const trackedDiffRes = await runGit(["diff", "HEAD"], repoRoot);
  const trackedDiff = trackedDiffRes.stdout;

  const untrackedRes = await runGit(["ls-files", "--others", "--exclude-standard"], repoRoot);
  const untrackedFiles = untrackedRes.stdout.split(/\r?\n/).map((line) => line.trim()).filter((line) => line !== "");

  const untrackedPatches = untrackedFiles.map((file) => buildUntrackedPatch(repoRoot, file)).filter((p) => p !== "");
  const patch = [trackedDiff, ...untrackedPatches].filter((part) => part !== "").join(trackedDiff.endsWith("\n") || trackedDiff === "" ? "" : "\n");
  const uncommittedFiles = [...new Set([...trackedFiles, ...untrackedFiles])].sort();

  return { repoRoot, branch, commitSha, trackedDiff, untrackedFiles, uncommittedFiles, patch };
}

export async function handoffWork(options: HandoffOptions): Promise<HandoffResult> {
  const session = loadSession(options.configDir, options.env);
  if (session === undefined) throw new Error("Not signed in. Run `slop login` first.");

  const work = await captureLocalWork(options.dir);
  const target = options.target ?? "cloud";
  const note = options.note?.trim() ?? "";
  const org = options.org?.trim() || session.defaultOrg || "default";
  const project = options.project?.trim() || path.basename(work.repoRoot);
  const thread = options.threadId?.trim() || "thread_current";
  const wireTarget = target === "local" ? "Local" : "Cloud";

  const outcome = await callControlTool<Record<string, unknown>>(
    session.controlUrl,
    session.accessToken,
    "handoff_handOff",
    {
      org,
      project,
      thread,
      ...(session.computer === undefined ? {} : { key: session.computer.id, computerId: session.computer.id }),
      target: wireTarget,
      branch: work.branch,
      commitSha: work.commitSha,
      patch: work.patch,
      uncommittedFiles: work.uncommittedFiles,
      uncommittedCount: work.uncommittedFiles.length,
      note,
    },
    { fetchImpl: options.fetchImpl },
  );
  if (!outcome.ok) throw new Error(`Handoff failed: ${outcome.error}`);
  const val = asRecord(outcome.value);
  const threadId = asString(val?.threadId) ?? asString(val?.thread);
  if (val?.ok !== true || val.error !== undefined || !threadId || threadId !== thread || (val.org !== undefined && val.org !== org)
    || (val.project !== undefined && val.project !== project) || (val.target !== undefined && val.target !== wireTarget)) {
    throw new Error("Control did not confirm the requested handoff. Keep your local changes.");
  }
  return {
    threadId,
    target,
    branch: work.branch,
    commitSha: work.commitSha,
    uncommittedFiles: work.uncommittedFiles,
    patchBytes: Buffer.byteLength(work.patch, "utf8"),
    note,
    url: asString(val.url),
  };
}

export async function runHandoffDaemon(options: DaemonOptions): Promise<DaemonSummary> {
  const session = loadSession(options.configDir, options.env);
  if (session === undefined) throw new Error("Not signed in. Run `slop login` first.");

  const now = options.nowImpl ?? Date.now;
  const sleep = options.sleepImpl ?? ((ms: number) => Effect.runPromise(Effect.sleep(`${ms} millis`)));
  const intervalMs = Math.max(10, options.intervalMs ?? DEFAULT_HEARTBEAT_INTERVAL_MS);
  const quietThresholdMs = Math.max(100, options.quietThresholdMs ?? DEFAULT_QUIET_THRESHOLD_MS);
  const maxBeats = options.maxBeats ?? Number.POSITIVE_INFINITY;

  let lastActivityAt = now();
  let lastSnapshotKey = "";
  let quietNotified = false;
  let quietAtBeat: number | null = null;
  const events: HeartbeatEvent[] = [];

  for (let beat = 1; beat <= maxBeats; beat += 1) {
    if (options.signal?.aborted) break;
    const work = await captureLocalWork(options.dir);
    const snapshotKey = `${work.branch}:${work.commitSha}:${work.patch}`;
    const currentNow = now();
    const explicitActive = options.isActiveImpl === undefined
      ? (beat === 1 || snapshotKey !== lastSnapshotKey)
      : await options.isActiveImpl(beat);
    lastSnapshotKey = snapshotKey;
    if (explicitActive) {
      lastActivityAt = currentNow;
      quietNotified = false;
    }

    const quietMs = Math.max(0, currentNow - lastActivityAt);
    const quiet = quietMs >= quietThresholdMs;
    const timestamp = new Date(currentNow).toISOString();
    const org = options.org?.trim() || session.defaultOrg || "default";
    const project = options.project?.trim() || path.basename(work.repoRoot);
    const thread = options.threadId?.trim() || "thread_current";

    const beatOutcome = await callControlTool<Record<string, unknown>>(
      session.controlUrl,
      session.accessToken,
      "handoff_readHandoff",
      {
        org,
        project,
        thread,
        ...(session.computer === undefined ? {} : { key: session.computer.id, computerId: session.computer.id }),
        branch: work.branch,
        commitSha: work.commitSha,
        uncommittedCount: work.uncommittedFiles.length,
        quiet,
        quietMs,
        quietThresholdMs,
        timestamp,
      },
      { fetchImpl: options.fetchImpl },
    );
    if (!beatOutcome.ok) throw new Error(`Heartbeat failed: ${beatOutcome.error}`);
    if (asRecord(beatOutcome.value)?.ok !== true) throw new Error("Control did not acknowledge the heartbeat.");

    if (quiet && !quietNotified) {
      const offer = await callControlTool<Record<string, unknown>>(
        session.controlUrl,
        session.accessToken,
        "handoff_handOff",
        {
          org,
          project,
          thread,
          target: "Cloud",
          ...(session.computer === undefined ? {} : { key: session.computer.id, computerId: session.computer.id }),
          branch: work.branch,
          commitSha: work.commitSha,
          quietMs,
          timestamp,
        },
        { fetchImpl: options.fetchImpl },
      );
      if (!offer.ok) throw new Error(`Cloud handoff offer failed: ${offer.error}`);
      if (asRecord(offer.value)?.offeredCloud !== true) throw new Error("Control did not confirm the cloud handoff offer.");
      quietNotified = true;
      quietAtBeat ??= beat;
    }

    const event: HeartbeatEvent = { beat, timestamp, quiet, quietMs, branch: work.branch, uncommittedCount: work.uncommittedFiles.length };
    events.push(event);
    options.onBeat?.(event);

    if (beat < maxBeats && !options.signal?.aborted) await sleep(intervalMs);
  }

  return { beatsSent: events.length, wentQuiet: quietAtBeat !== null, quietAtBeat, events };
}
