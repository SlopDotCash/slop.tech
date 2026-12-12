// spec/projects/index.md, "A builder turns the mirror to their own GitHub on and off, and a mirrored project is reviewed there"
import { createHash } from "node:crypto";
import { deflateSync } from "node:zlib";
import { Effect } from "effect";
import { expect, test, vi } from "vitest";
import { artifactsRepoName, ids, type Instant } from "@vc/kit";
import { memoryPermitStore } from "../src/git.vibe";
import { transferRef } from "../src/git-transfer.vibe";
import { gitHttpTwin } from "./http.ts";

const citation = 'spec/projects/index.md, "A builder turns the mirror to their own GitHub on and off, and a mirrored project is reviewed there"';
const main = "refs/heads/main";
const thread = "refs/heads/thread/transfer";
const allow = () => Effect.succeed(true);

async function fixture() {
  const cell = { org: ids.make("OrgId"), project: ids.make("ProjectId") };
  const twin = await gitHttpTwin(artifactsRepoName(cell));
  vi.stubGlobal("fetch", twin.exchange);
  const git = {
    apiUrl: twin.origin, accountId: "transfer", namespace: "default", token: "cf-transfer-test",
    permits: memoryPermitStore(), clock: { now: Effect.sync(() => Date.now() as Instant) },
  };
  return {
    ...twin,
    close: async () => { vi.unstubAllGlobals(); await twin.close(); },
    transfer: (ref: string, sha: string, direction: "in" | "out", authorize = allow, github = twin.github) =>
      Effect.runPromise(transferRef(git, cell, github, ref, sha, direction, authorize)),
    head: (repo: "github" | "internal", ref = main) => twin.git(repo, ["rev-parse", ref]),
    move: (repo: "github" | "internal", sha: string, ref = main) => twin.git(repo, ["update-ref", ref, sha]),
    pushes: () => twin.calls.filter((call) => call.method === "POST" && call.path.endsWith("/git-receive-pack")),
  };
}

function packets(bytes: Buffer, change: (line: string) => string): Buffer {
  const chunks: Buffer[] = [];
  for (let at = 0; at < bytes.length;) {
    const size = Number.parseInt(bytes.subarray(at, at + 4).toString(), 16);
    if (size === 0) {
      chunks.push(Buffer.from("0000"));
      at += 4;
    } else {
      const text = Buffer.from(change(bytes.subarray(at + 4, at + size).toString()));
      chunks.push(Buffer.from((text.length + 4).toString(16).padStart(4, "0")), text);
      at += size;
    }
  }
  return Buffer.concat(chunks);
}

test(`GitHub and Artifacts transfer exact commits and fast-forward merge parents without runners (${citation})`, async () => {
  const f = await fixture();
  try {
    let sha = f.commit("github", [], "root\n" + "similar data\n".repeat(2000));
    const first = sha;
    f.move("github", sha);
    expect(await f.transfer(main, sha, "in")).toBe("updated");
    expect(f.head("internal")).toBe(sha);
    expect(await f.transfer(main, sha, "in")).toBe("unchanged");
    for (let n = 0; n < 12; n++) sha = f.commit("internal", [sha], `revision ${n}\n` + "similar data\n".repeat(2000));
    f.move("internal", sha, thread);
    f.git("internal", ["repack", "-adf", "--window=50", "--depth=50"]);
    expect(await f.transfer(thread, sha, "out")).toBe("updated");
    expect(f.head("github", thread)).toBe(sha);
    expect(f.git("github", ["show", `${sha}:file.txt`])).toContain("revision 11");
    const other = f.commit("github", [first], "other parent");
    const merge = f.commit("github", [other, sha], "merged");
    f.move("github", merge);
    f.move("internal", sha);
    f.controls.response = (call, bytes) => call.method === "GET" && call.path.includes("git-upload-pack")
      ? packets(bytes, (line) => line.replace(/\b(?:side-band-64k|side-band|ofs-delta)\b/g, "")) : bytes;
    expect(await f.transfer(main, merge, "in")).toBe("updated");
    expect(f.head("internal")).toBe(merge);
    expect(await f.transfer(main, first, "in")).toBe("stale");
    expect(f.pushes()).toHaveLength(3);
    for (const call of f.pushes()) expect(call.body.subarray(0, 180).toString()).toContain("\0report-status atomic\n");
    expect(f.calls.every((call) => /^(?:\/client\/v4\/|\/github\/owner\/repo.git\/|\/artifacts\/internal.git\/)/.test(call.path))).toBe(true);
    for (const call of f.calls) {
      if (call.path.startsWith("/github/")) expect(call.authorization).toBe(`Basic ${btoa("x-access-token:github-transfer-test")}`);
      if (call.path.startsWith("/artifacts/")) expect(call.authorization).toMatch(/^Bearer internal-(read|write)-/);
    }
    expect(f.calls.filter((call) => call.path.endsWith("/tokens")).map((call) => (JSON.parse(call.body.toString()) as { scope: string }).scope).sort()).toEqual(["read", "write"]);
  } finally {
    await f.close();
  }
}, 30_000);

test(`Stale, diverged, revoked and racing transfers never roll back a destination (${citation})`, async () => {
  const f = await fixture();
  try {
    const root = f.commit("github", [], "root");
    const next = f.commit("github", [root], "next");
    const ahead = f.commit("github", [next], "ahead");
    const diverged = f.commit("github", [root], "diverged");
    f.move("github", next);
    expect(await f.transfer(main, root, "in")).toBe("stale");
    expect(f.pushes()).toHaveLength(0);
    const beforeDenied = f.calls.length;
    await expect(f.transfer(main, next, "in", () => Effect.succeed(false))).rejects.toThrow(/authorization/);
    expect(f.calls).toHaveLength(beforeDenied);
    let authorized = 0;
    await expect(f.transfer(main, next, "in", () => Effect.sync(() => ++authorized === 1))).rejects.toThrow(/authorization/);
    expect(authorized).toBe(2);
    expect(f.pushes()).toHaveLength(0);
    f.copy("github", "internal", ahead);
    f.copy("github", "internal", diverged);
    for (const existing of [ahead, diverged]) {
      f.move("internal", existing);
      await expect(f.transfer(main, next, "in")).rejects.toThrow(/non-fast-forward/);
      expect(f.head("internal")).toBe(existing);
    }
    f.move("internal", root);
    let checks = 0;
    await expect(f.transfer(main, next, "in", () => Effect.sync(() => {
      if (++checks === 2) f.move("internal", ahead);
      return true;
    }))).rejects.toThrow(/atomic ref update/);
    expect(f.head("internal")).toBe(ahead);
    f.move("internal", root);
    f.controls.response = (call, bytes) => {
      if (call.method === "POST" && call.path.endsWith("git-upload-pack")) f.move("github", ahead);
      return bytes;
    };
    expect(await f.transfer(main, next, "in")).toBe("stale");
    expect(f.head("internal")).toBe(root);
    expect(f.pushes()).toHaveLength(1);
    delete f.controls.response;
    f.move("github", next);
    expect(await f.transfer(main, next, "in")).toBe("updated");
    expect(f.head("internal")).toBe(next);
  } finally {
    await f.close();
  }
}, 30_000);

test(`Transfers fail closed on invalid endpoints, refs, HTTP redirects and malformed Git responses (${citation})`, async () => {
  const f = await fixture();
  try {
    const sha = f.commit("github", [], "root");
    f.move("github", sha);
    for (const url of ["http://github.com/owner/repo.git", "https://github.com.evil.invalid/owner/repo.git", "https://github.com@evil.invalid/owner/repo.git", `${f.github.url}?secret=1`, `${f.github.url}#fragment`, `${f.origin}/github/owner/../repo.git`]) {
      await expect(f.transfer(main, sha, "in", allow, { ...f.github, url })).rejects.toThrow(/Invalid GitHub/);
    }
    for (const ref of ["refs/heads/main\n", "refs/heads/../main", "refs/heads/main.lock", "refs/heads/thread/x", "refs/tags/v1"]) {
      await expect(f.transfer(ref, sha, "in")).rejects.toThrow(/Invalid Git transfer/);
    }
    await expect(f.transfer(main, "0".repeat(40), "in")).rejects.toThrow(/Invalid Git transfer/);
    expect(f.calls).toHaveLength(0);
    f.controls.remote = "https://evil.invalid/internal.git";
    await expect(f.transfer(main, sha, "in")).rejects.toThrow(/Git transfer failed/);
    delete f.controls.remote;
    f.controls.tokenStatus = 403;
    await expect(f.transfer(main, sha, "in")).rejects.toThrow(/Git transfer failed/);
    delete f.controls.tokenStatus;
    f.controls.before = (call) => {
      if (call.path.startsWith("/github/")) f.controls.redirect = `${f.origin}/stolen`;
    };
    await expect(f.transfer(main, sha, "in")).rejects.toThrow(/Git transfer failed/);
    expect(f.calls.some((call) => call.path === "/stolen")).toBe(false);
    delete f.controls.before;
    delete f.controls.redirect;
    for (const fault of ["length", "truncated", "duplicate", "atomic", "checksum", "fatal", "wrong-commit"] as const) {
      f.controls.response = (call, bytes) => {
        if (call.method === "GET") {
          if (fault === "length") return Buffer.from("zzzz");
          if (fault === "truncated") return bytes.subarray(0, bytes.length - 2);
          if (fault === "duplicate") {
            const start = Number.parseInt(bytes.subarray(0, 4).toString(), 16) + 4;
            const size = Number.parseInt(bytes.subarray(start, start + 4).toString(), 16);
            const duplicate = Buffer.from(bytes.subarray(start + 4, start + size).toString().split("\0")[0].trimEnd() + "\n");
            return Buffer.concat([bytes.subarray(0, -4), Buffer.from((duplicate.length + 4).toString(16).padStart(4, "0")), duplicate, Buffer.from("0000")]);
          }
          if (fault === "atomic") return packets(bytes, (line) => line.replace(/\batomic\b/g, ""));
          if (fault === "wrong-commit") return packets(bytes, (line) => line.replace(/\b(?:side-band-64k|side-band|ofs-delta)\b/g, ""));
        }
        if (call.method === "POST" && call.path.endsWith("git-upload-pack")) {
          if (fault === "checksum") {
            const damaged = Buffer.from(bytes);
            let last = 0;
            for (let at = 8; at < damaged.length;) {
              const size = Number.parseInt(damaged.subarray(at, at + 4).toString(), 16);
              if (!size) break;
              if (damaged[at + 4] === 1) last = at + size - 1;
              at += size;
            }
            damaged[last] ^= 1;
            return damaged;
          }
          if (fault === "fatal") return Buffer.from("0008NAK\n0006\x03!0000");
          if (fault === "wrong-commit") {
            const body = Buffer.from("tree " + "a".repeat(40) + "\nparent " + "b".repeat(40) + "\n\nmissing\n");
            const head = Buffer.alloc(12);
            head.write("PACK"); head.writeUInt32BE(2, 4); head.writeUInt32BE(1, 8);
            const entry = Buffer.from([0x90 | (body.length & 15), body.length >> 4]);
            const pack = Buffer.concat([head, entry, deflateSync(body)]);
            return Buffer.concat([Buffer.from("0008NAK\n"), pack, createHash("sha1").update(pack).digest()]);
          }
        }
        return bytes;
      };
      await expect(f.transfer(main, sha, "in")).rejects.toThrow();
      expect(f.pushes()).toHaveLength(0);
    }
    delete f.controls.response;
    expect(await f.transfer(main, sha, "in")).toBe("updated");
    expect(f.head("internal")).toBe(sha);
    const next = f.commit("github", [sha], "next");
    f.move("github", next);
    f.controls.response = (call, bytes) => call.method === "POST" && call.path.endsWith("git-receive-pack") ? bytes.subarray(0, -4) : bytes;
    await expect(f.transfer(main, next, "in")).rejects.toThrow();
    expect(f.head("internal")).toBe(next);
    delete f.controls.response;
    expect(await f.transfer(main, next, "in")).toBe("unchanged");
  } finally {
    await f.close();
  }
}, 30_000);
