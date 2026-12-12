import fs from "node:fs";
import path from "node:path";
import { requireTransfers } from "./auth.ts";
import { Effect } from "effect";
import { asRecord, asString, callControlTool, type FetchLike } from "./client.ts";
import { loadSession, resolveControlUrl, type SessionData } from "./config.ts";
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
  readonly controlUrl?: string;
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
  readonly controlUrl?: string;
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

const recentBeats = 120;

async function transferTarget(session: SessionData, options: HandoffOptions | DaemonOptions) {
  if (session.controlUrl !== resolveControlUrl(options.controlUrl, session, options.env)) {
    throw new Error("Use the server where this computer was paired.");
  }
  const target = await requireTransfers(session, { org: options.org, project: options.project, thread: options.threadId }, options);
  const repo = `${session.controlUrl}/git/${target.org}/${target.project}.git`;
  const remotes = await runGit(["config", "--local", "--null", "--get-regexp", "^remote\\..*\\.url$"], options.dir);
  if (remotes.code !== 0 || !remotes.stdout.split("\0").some((entry) => entry.slice(entry.indexOf("\n") + 1) === repo)) {
    throw new Error("The repository does not match the paired Slop project. Check the Git remote.");
  }
  return target;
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

  const trackedNamesRes = await runGit(["diff", "--name-only", "-z", "HEAD"], repoRoot);
  const trackedDiffRes = await runGit(["diff", "--binary", "--no-ext-diff", "--no-textconv", "HEAD"], repoRoot);
  const untrackedRes = await runGit(["ls-files", "-z", "--others", "--exclude-standard"], repoRoot);
  if (trackedNamesRes.code || trackedDiffRes.code || untrackedRes.code) throw new Error("Could not capture all local changes.");
  const trackedFiles = trackedNamesRes.stdout.split("\0").filter(Boolean);
  const trackedDiff = trackedDiffRes.stdout;
  const untrackedFiles = untrackedRes.stdout.split("\0").filter(Boolean);
  let patch = trackedDiff;
  for (const file of untrackedFiles) {
    if (!fs.lstatSync(path.join(repoRoot, file)).isFile()) throw new Error("Only regular untracked files can be handed off.");
    const diff = await runGit(["diff", "--binary", "--no-ext-diff", "--no-textconv", "--no-index", "--", "/dev/null", file], repoRoot);
    if (diff.code !== 1 || !diff.stdout) throw new Error("Could not capture an untracked file.");
    patch += diff.stdout;
  }
  const uncommittedFiles = [...new Set([...trackedFiles, ...untrackedFiles])].sort();

  return { repoRoot, branch, commitSha, trackedDiff, untrackedFiles, uncommittedFiles, patch };
}

export async function handoffWork(options: HandoffOptions): Promise<HandoffResult> {
  const session = loadSession(options.configDir, options.env);
  if (session === undefined) throw new Error("Not signed in. Run `slop login` first.");

  const { org, project, thread } = await transferTarget(session, options);
  const work = await captureLocalWork(options.dir);
  const target = options.target ?? "cloud";
  const note = options.note?.trim() ?? "";
  const wireTarget = target === "local" ? "Local" : "Cloud";

  const outcome = await callControlTool<Record<string, unknown>>(
    session.controlUrl,
    session.accessToken,
    "handoff_handOff",
    {
      org,
      project,
      thread,
      computerId: session.computer?.id,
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
  if (val?.ok !== true || val.error !== undefined || threadId !== thread || val.org !== org
    || val.project !== project || val.target !== wireTarget) {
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
  let beatsSent = 0;
  const events: HeartbeatEvent[] = [];

  for (let beat = 1; beat <= maxBeats; beat += 1) {
    if (options.signal?.aborted) break;
    const { org, project, thread } = await transferTarget(session, options);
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

    const beatOutcome = await callControlTool<Record<string, unknown>>(
      session.controlUrl,
      session.accessToken,
      "handoff_readHandoff",
      {
        org,
        project,
        thread,
        computerId: session.computer?.id,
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
          computerId: session.computer?.id,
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
    beatsSent = beat;
    if (events.length === recentBeats) events.shift();
    events.push(event);
    options.onBeat?.(event);

    if (beat < maxBeats && !options.signal?.aborted) await sleep(intervalMs);
  }

  return { beatsSent, wentQuiet: quietAtBeat !== null, quietAtBeat, events };
}
