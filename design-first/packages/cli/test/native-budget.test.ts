// spec/builds/index.md, "Story: Create the app"; spec/billing/index.md, "Story: Settle provider usage in credits"
import { once } from "node:events";
import { mkdtemp, mkdir, writeFile, readFile, rm } from "node:fs/promises";
import { IncomingMessage, ServerResponse, type Server } from "node:http";
import { Socket } from "node:net";
import { Readable } from "node:stream";
import { DatabaseSync } from "node:sqlite";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Option, Schema } from "effect";
import { afterEach, expect, it } from "vitest";
import { NativeBudget, NativeJob, nativeBudget, nativePrices } from "@repo/native";
import { nativeHost } from "../src/commands/native.ts";
import { devices } from "../src/native-device.ts";
import { checkSettings, digest, host, tool } from "../src/native-host.ts";

const directories: string[] = [];
afterEach(async () => { for (const dir of directories.splice(0)) await rm(dir, { recursive: true, force: true }); });

async function directory() {
  const dir = await mkdtemp(join(tmpdir(), "native-budget-"));
  directories.push(dir);
  return dir;
}

async function request(server: Server, path: string, body?: unknown, key = "attempt", token = "private-native-host-test-token-32-chars") {
  const incoming = new IncomingMessage(new Socket());
  incoming.url = path;
  incoming.method = body === undefined ? "GET" : "POST";
  incoming.headers = { authorization: "Bearer " + token, "idempotency-key": key };
  incoming.push(body === undefined ? null : Buffer.from(JSON.stringify(body)));
  if (body !== undefined) incoming.push(null);
  const response = new ServerResponse(incoming);
  const chunks: Buffer[] = [];
  class ResponseSocket extends Socket {
    override _write(chunk: Uint8Array, _encoding: BufferEncoding, done: (error?: Error | null) => void) { chunks.push(Buffer.from(chunk)); done(); }
  }
  const socket = new ResponseSocket();
  response.assignSocket(socket);
  const done = new Promise<void>((resolve, reject) => { response.once("finish", resolve); response.once("error", reject); });
  server.emit("request", incoming, response);
  await done;
  socket.destroy();
  incoming.socket.destroy();
  const raw = Buffer.concat(chunks).toString();
  return { status: response.statusCode, value: JSON.parse(raw.slice(raw.indexOf("\r\n\r\n") + 4)) as unknown };
}

it('requires a bounded fixed-price authorization and durably replays the same host job (spec/billing/index.md, "Story: Settle provider usage in credits")', async () => {
  const dir = await directory();
  const template = join(dir, "template");
  await mkdir(template);
  const target = host === "macos" ? "ios" : host === "windows" ? "windows" : "android";
  const profile = { org: "org", project: "project", appId: "tech.slop.test", target, template };
  const config = checkSettings({ origin: "http://127.0.0.1:8197", directory: join(dir, "results"), profiles: [profile] });
  const token = "private-native-host-test-token-32-chars";
  const key = "attempt";
  const budget = nativeBudget("build", JSON.stringify([nativePrices.tariff, "build", key]));
  const input = { ...profile, platform: host, clientReference: "checked-sha", ref: "a".repeat(40), build: 1,
    version: "1.0.1", unsigned: false, budget, files: [{ path: "../outside", base64: "" }] };
  let server = await nativeHost(config, token);
  try {
    expect((await request(server, "/v1/pricing", undefined, key, "invalid")).status).toBe(401);
    expect((await request(server, "/v1/pricing")).value).toEqual(nativePrices);
    for (const invalid of [undefined, { ...budget, buyerMicro: 0 }, { ...budget, maxSeconds: 1801 }, { ...budget, operation: "other" }]) {
      expect((await request(server, "/v1/jobs", { ...input, budget: invalid })).status).toBe(400);
    }
    const first = await request(server, "/v1/jobs", input);
    expect(first.status).toBe(202);
    const job = Schema.decodeUnknownSync(NativeJob)(first.value);
    expect(job.budget).toEqual(budget);
    expect(job.deadlineAt).toBe((job.startedAt ?? 0) + 1_800_000);
    expect((await request(server, "/v1/jobs", { ...input, ref: "b".repeat(40) })).status).toBe(409);
    await expect.poll(async () => Schema.decodeUnknownSync(NativeJob)((await request(server, "/v1/jobs/" + job.id)).value), { timeout: 15_000 })
      .toMatchObject({ id: job.id, status: "failed", artifacts: [] });
    server.close();
    await new Promise<void>((resolve) => server.once("close", resolve));
    server = await nativeHost(config, token);
    const repeated = await request(server, "/v1/jobs", input);
    expect(repeated.status).toBe(200);
    expect(repeated.value).toMatchObject({ id: job.id, status: "failed", budget });
    const receipt = "/v1/metering/" + job.id;
    expect((await request(server, receipt, undefined, key, "invalid")).status).toBe(401);
    expect((await request(server, "/v1/metering/" + digest("missing"))).status).toBe(404);
    expect(await request(server, receipt)).toEqual({ status: 200, value: {
      operation: budget.operation, requestId: job.id, buyerMicro: budget.buyerMicro, maxSeconds: budget.maxSeconds,
    } });
    expect((await request(server, "/v1/jobs?org=org&project=project&target=" + target)).value).toMatchObject({ jobs: [{ id: job.id }] });
    const ledger = new DatabaseSync(join(config.directory, "runner.sqlite"), { readOnly: true });
    try {
      expect(ledger.prepare("SELECT operation,requestId,buyerMicro,maxSeconds FROM metering").all()).toEqual([
        { operation: budget.operation, requestId: job.id, buyerMicro: budget.buyerMicro, maxSeconds: budget.maxSeconds },
      ]);
    } finally { ledger.close(); }
    for (const action of ["build", "preview", "submit"] as const) {
      expect(Schema.is(NativeBudget)(nativeBudget(action, "operation"))).toBe(true);
      expect(Schema.is(NativeBudget)({ ...nativeBudget(action, "operation"), maxSeconds: nativePrices[action].maxSeconds + 1 })).toBe(false);
    }
  } finally {
    server.close();
    await new Promise<void>((resolve) => server.once("close", resolve));
  }
});

it('ends a real preview at its absolute budget even while the device is active (spec/billing/index.md, "Story: Settle provider usage in credits")', { skip: host !== "macos" && host !== "linux" }, async () => {
  const dir = await directory();
  const target = host === "macos" ? "macos" : "linux";
  const template = join(dir, "template");
  await mkdir(template);
  await mkdir(join(dir, "job"));
  await writeFile(join(template, "preview"), '#!/bin/sh\ncase "$1" in\nlaunch) cp "$5" "$5.active";;\ncapture) cat "$5.active";;\nclose) rm "$5.active";;\nesac\n', { mode: 0o700 });
  const name = target === "macos" ? "app.dmg" : "app.AppImage";
  const file = join(dir, "job", name);
  await writeFile(file, "checked package");
  const sha256 = digest(await readFile(file));
  const profile = { org: "org", project: "project", appId: "tech.slop.test", target, template, device: "adapter:vc-preview-test" } as const;
  const config = checkSettings({ origin: "http://127.0.0.1:8197", directory: dir, profiles: [profile] });
  const job = { ...profile, platform: target, clientReference: "checked", ref: "a".repeat(40), build: 1, version: "1.0.1", unsigned: false,
    status: "succeeded", artifacts: [{ name, sha256, url: config.origin + "/artifact" }] } as const;
  const sessions = devices(config);
  const input = { budget: { ...nativeBudget("preview", "operation"), maxSeconds: 3 }, target, platform: "desktop", clientReference: "checked", jobId: "job", artifactName: name, sha256, idleTimeoutSeconds: 600 };
  try {
    const imported = { ...input, jobId: "gha-" + "d".repeat(64) };
    const upload = (payload: string) => ({ bytes: Readable.from([Buffer.from(payload)]), size: Buffer.byteLength(payload) });
    await expect(sessions.open("bad", imported, () => Option.some(job), upload("altered"))).rejects.toThrow();
    const external = await sessions.open("external", imported, () => Option.some(job), upload("checked package"));
    expect(external.status).toBe("running");
    await sessions.end("external", imported.jobId);
    const opened = await sessions.open("session", input, () => Option.some(job));
    expect(opened.status).toBe("running");
    expect((await sessions.open("session", input, () => Option.some(job))).id).toBe(opened.id);
    await expect.poll(() => sessions.active("job"), { timeout: 8000 }).toBe(false);
    expect((await sessions.end("session", "job")).billedSeconds).toBeLessThanOrEqual(3);
    await expect(readFile(file + ".active")).rejects.toThrow();
    expect((await sessions.open("session", input, () => Option.some(job))).status).toBe("ended");
    await writeFile(join(template, "preview"), '#!/bin/sh\ncase "$1" in\nlaunch) sleep 30;;\nclose) exit 0;;\nesac\n', { mode: 0o700 });
    const starting = Date.now();
    await expect(sessions.open("slow-start", { ...input, budget: { ...input.budget, maxSeconds: 1 } }, () => Option.some(job))).rejects.toThrow();
    expect(Date.now() - starting).toBeLessThan(3000);
    expect(sessions.active("job")).toBe(false);
  } finally { await sessions.close(); }
});

it('kills a packaging process when its authorized deadline expires (spec/billing/index.md, "Story: Settle provider usage in credits")', async () => {
  const dir = await directory();
  const worker = "require('node:fs').writeFileSync('child.pid', String(process.pid)); process.stdout.write('ready'); setInterval(() => {}, 1000)";
  const script = `require('node:child_process').spawn(process.execPath, ['-e', ${JSON.stringify(worker)}], { stdio: 'inherit' }); setInterval(() => {}, 1000)`;
  const controller = new AbortController();
  const packaging = tool(process.execPath, ["-e", script], dir, controller.signal);
  try {
    await Promise.race([once(packaging.child.stdout, "data", { signal: AbortSignal.timeout(15_000) }), packaging]);
    const child = Number(await readFile(join(dir, "child.pid"), "utf8"));
    expect(child).toBeGreaterThan(1);
    expect(process.kill(child, 0)).toBe(true);
    const started = Date.now();
    const deadline = AbortSignal.timeout(600);
    deadline.addEventListener("abort", () => controller.abort(deadline.reason), { once: true });
    await expect(packaging).rejects.toThrow("Native command failed or exceeded its budget");
    expect(deadline.aborted).toBe(true);
    await expect.poll(() => { try { process.kill(child, 0); return false; } catch { return true; } }, { timeout: 3000 }).toBe(true);
    expect(Date.now() - started).toBeLessThan(3000);
  } finally {
    controller.abort();
    await packaging.catch(() => undefined);
  }
});
