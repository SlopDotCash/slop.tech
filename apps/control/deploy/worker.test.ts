import { createHash, randomBytes } from "node:crypto";
import { once } from "node:events";
import { request as httpRequest } from "node:http";
import { mkdtempDisposableSync, readdirSync } from "node:fs";
import { tmpdir } from "node:os";
import { DatabaseSync } from "node:sqlite";
import path from "node:path";
import * as Cloudflare from "@alchemy.run/cloudflare";
import { providers } from "@alchemy.run/cloudflare/Providers";
import * as Test from "@alchemy.run/test/Vitest";
import * as Alchemy from "alchemy";
import { findAvailablePort } from "alchemy/Util/Node";
import * as Effect from "effect/Effect";
import * as Cause from "effect/Cause";
import * as Exit from "effect/Exit";
import * as Redacted from "effect/Redacted";
import * as Schedule from "effect/Schedule";
import * as Schema from "effect/Schema";
import * as Scope from "effect/Scope";
import { type Browser, chromium, type Page, type Route } from "playwright";
import { expect } from "vitest";
import { hashAssetDirectory, resolveStage } from "vibestack/alchemy";
import { callControlTool, loadSession, pairComputer, pollDeviceToken, requestDeviceCode, saveSession } from "vibecloud";
import { controlWorker } from "../src/durable.vibe";
import { cellName, ids, type OrgId, type ProjectId } from "@vc/kit";
import { hmacOf } from "../test/http.ts";
import { capped, cappedContainer, checkoutTestEndpoints, container, everyCell, misnamed, notesKey, org, outsider, owner, payer, project, stubAreas, stubCredentials } from "../test/stub.vibe";
import { prebuild } from "./build.ts";
import { control, verifyControl } from "./control.ts";
import { Authenticator } from "./spikes/webauthn.ts";

const stubMain = Effect.runSync(Effect.cached(Effect.promise(() => prebuild("stub.ts"))));
const twinScope = Effect.runSync(Scope.make());
const endpoints = await Effect.runPromise(checkoutTestEndpoints(twinScope));
process.env.VC_ENDPOINTS = JSON.stringify(endpoints);

const localCells = path.resolve(import.meta.dirname, "..", ".alchemy", "local");
const webDist = path.resolve(import.meta.dirname, "../../web/dist");
const revision = "a".repeat(40);
const controlPort = await Effect.runPromise(findAvailablePort("localhost"));

const baseStage = resolveStage({ mode: "test", cwd: path.resolve(import.meta.dirname, "..") }).stage;
const stage = `${baseStage}-worker-${process.pid}`;

const ControlStack = Alchemy.Stack(
  "ControlWorkerdTest",
  { providers: providers(), state: Alchemy.localState() },
  Effect.gen(function* () {
    const storage = yield* Cloudflare.R2.Bucket("ControlStorage", {});
    const db = yield* Cloudflare.D1.Database("ControlDb", {});
    const worker = yield* control(hashAssetDirectory(webDist), {
      db,
      port: controlPort,
      env: {
        STORAGE: storage,
        VC_ORIGIN: `http://localhost:${String(controlPort)}`,
        DEPLOY_SHA: revision,
        AUTH_SECRET: Redacted.make("vibecloud-control-workerd-test-secret-0123456789"),
        VC_ENDPOINTS: Redacted.make(JSON.stringify(endpoints)),
        CF_ACCOUNT_ID: Redacted.make("00000000000000000000000000000001"),
        ARTIFACTS_NAMESPACE: Redacted.make("default"),
        ARTIFACTS_TOKEN: Redacted.make("cf_twin_token"),
        CF_EMAIL_TOKEN: Redacted.make("cf_twin_token"),
        EMAIL_FROM: Redacted.make("Slop <auth@slop.test>"),
        STRIPE_SECRET_KEY: Redacted.make("sk_test_twin"),
        STRIPE_WEBHOOK_SECRET: Redacted.make("whsec_workerd_stage_test"),
      },
    });
    const main = yield* stubMain;
    const reports = yield* Cloudflare.D1.Database("StubDb", {});
    const stubbed = yield* Cloudflare.Worker("ControlStub", { main, env: { STORAGE: storage, DB: reports } }, controlWorker(stubAreas, stubCredentials));
    return { url: worker.url, stub: stubbed.url };
  }),
);

const { test, beforeAll, afterAll, deploy, destroy } = Test.make({ providers: providers(), dev: true, sidecar: false, stage });

const stack = beforeAll(deploy(ControlStack));
afterAll(destroy(ControlStack).pipe(Effect.ensuring(Scope.close(twinScope, Exit.void))));

const urls = Effect.gen(function* () {
  const outputs = yield* stack;
  if (!outputs?.url || !outputs.stub) throw new Error("Missing local workerd URL");
  expect(new URL(outputs.url).origin).toBe(`http://localhost:${String(controlPort)}`);
  return { control: outputs.url, stub: outputs.stub };
});

const as = (credential: string) => ({ authorization: `Bearer ${credential}`, "content-type": "application/json" });

const session = as(`session:${owner}`);

const note = (text: string) => JSON.stringify({ org, project, text });

const call = (url: string, tool: string, body: unknown, headers: Record<string, string> = session) =>
  Effect.promise(() => fetch(`${url}/api/v1/tools/${tool}`, { method: "POST", headers, body: JSON.stringify(body) }).then(async (r) => ({ status: r.status, body: (await r.json()) as { readonly value?: unknown; readonly why?: { readonly kind: string } } })));

const watchOf = (url: string, ...subs: ReadonlyArray<string>) => {
  const watched = new URL(`${url}/api/v1/watch`);
  for (const sub of subs) watched.searchParams.append("sub", sub);
  return watched;
};

const projectNotes = `${cellName({ kind: "project", org, project })}/notes/${notesKey}`;

interface Event<State> { readonly event: string; readonly sub: string; readonly frame?: { readonly seq: number; readonly state: State; readonly rows?: readonly unknown[] } }

const openWatch = <State = { readonly notes: ReadonlyArray<string> }>(watched: URL, headers: Record<string, string>) => Effect.gen(function* () {
  const sse = yield* Effect.promise((signal) => fetch(watched, { headers, signal }));
  expect([sse.status, sse.headers.get("content-type")]).toEqual([200, "text/event-stream"]);
  const { body } = sse;
  if (!body) throw new Error("Missing event stream");
  const reader = yield* Effect.acquireRelease(
    Effect.sync(() => body.getReader()),
    (stream) => Effect.promise(async () => {
      try {
        await stream.cancel();
      } finally {
        stream.releaseLock();
      }
    }),
  );
  const decoder = new TextDecoder();
  let buffered = "";
  return () => Effect.promise(async (): Promise<Event<State> | undefined> => {
    while (!buffered.includes("\n\n")) {
      const { done, value } = await reader.read();
      if (done) return undefined;
      buffered += decoder.decode(value, { stream: true });
    }
    const [head = "", ...rest] = buffered.split("\n\n");
    buffered = rest.join("\n\n");
    const [event = "", data = ""] = head.split("\n").map((line) => line.replace(/^(event|data): /, ""));
    return { event, ...(JSON.parse(data) as Omit<Event<State>, "event">) };
  });
});

const authCookies = (response: Response) => response.headers.getSetCookie().map((cookie) => cookie.split(";", 1)[0]).join("; ");

const useSession = (page: Page, origin: string, cookie: string) => page.context().addCookies(cookie.split("; ").map((pair) => {
  const separator = pair.indexOf("=");
  return { name: pair.slice(0, separator), value: pair.slice(separator + 1), url: origin };
}));

async function verifyInstalledApp(page: Page, origin: string) {
  const session = await page.context().newCDPSession(page);
  const manifest = await session.send("Page.getAppManifest");
  expect(manifest.url).toBe(`${origin}/manifest.webmanifest`);
  expect(manifest.errors).toEqual([]);
  const install = Schema.decodeUnknownSync(Schema.fromJsonString(Schema.Struct({
    scope: Schema.Literal("/"),
    start_url: Schema.Literal("/"),
    icons: Schema.NonEmptyArray(Schema.Struct({ src: Schema.Literal("/icon.svg") })),
  })))(manifest.data);
  const active = await page.evaluate(async (src) => {
    const icon = new Image();
    icon.src = src;
    await icon.decode();
    const registration = await navigator.serviceWorker.ready;
    return [icon.naturalWidth, icon.naturalHeight, registration.scope, registration.active?.scriptURL];
  }, install.icons[0].src);
  expect(active).toEqual([512, 512, `${origin}/`, `${origin}/sw.js`]);
  expect((await session.send("Page.getInstallabilityErrors")).installabilityErrors).toEqual([]);
  await session.detach();
  const worker = page.context().serviceWorkers().find((candidate) => candidate.url() === active[3]);
  if (!worker) throw new Error("The installed service worker is missing");
  const approval = `/approve/${ids.make("AskId")}?cell=${encodeURIComponent(cellName({ kind: "org", org: ids.make("OrgId") }))}`;
  const notifications = await worker.evaluate(async (destinations) => {
    const { registration, PushEvent } = globalThis as typeof globalThis & {
      registration: ServiceWorkerRegistration;
      PushEvent: new (type: "push", init: { data: string }) => globalThis.Event;
    };
    const output: unknown[] = [];
    const pending: Promise<unknown>[] = [];
    registration.showNotification = async (_title, options) => { output.push(options?.data); };
    try {
      for (const url of destinations) {
        const push = new PushEvent("push", { data: JSON.stringify({ title: "Approval needed", url }) });
        Object.defineProperty(push, "waitUntil", { value: (task: Promise<unknown>) => pending.push(task) });
        globalThis.dispatchEvent(push);
      }
      await Promise.all(pending);
      return output;
    } finally {
      Reflect.deleteProperty(registration, "showNotification");
    }
  }, [approval, "//example.invalid/approve", "https://example.invalid/"]);
  expect(notifications).toEqual([{ url: approval }, { url: "/" }, { url: "/" }]);
}

function stageBrief(
  post: (route: string, body: unknown, headers: Record<string, string>) => Effect.Effect<Response>,
  address: { org: string; project: string; thread: string },
  ownerCookie: string,
) {
  return Effect.gen(function* () {
    const content = "\uFEFF" + "List".repeat(9 * 1024 * 256);
    const brief = { id: "brief", name: "design.md", mimeType: "text/markdown", encoding: "utf8", bytes: Buffer.byteLength(content) };
    const digest = createHash("sha256").update(content).digest("hex");
    const headers = { cookie: ownerCookie };
    const attach = (body: object) => post("/api/v1/tools/chat_attachFile", { ...address, ...brief, ...body }, headers);
    const small = { ...address, ...brief, bytes: 4, content: "List" };
    expect((yield* post("/api/v1/tools/chat_attachFile", small, { ...headers, origin: "https://other.example" })).status).toBe(401);
    expect((yield* post("/api/v1/tools/chat_attachFile", { ...small, org: ids.make("OrgId") }, headers)).status).toBe(403);
    for (const invalid of [
      { bytes: 3, content: "🍋" },
      { bytes: 4, content: "List", sha256: digest },
      { bytes: 4, name: "file.zip", mimeType: "application/zip", content: "List" },
      { bytes: 3, name: "design.png", mimeType: "image/png", encoding: "base64", content: "!!!=" },
    ]) expect((yield* attach(invalid)).status).toBe(400);
    const forged = yield* post("/api/v1/tools/chat_startThread", {
      ...address, message: "Build a todo app", attachments: [{ ...brief, sha256: digest, stored: true }],
    }, headers);
    expect(forged.status).toBe(409);
    const broken = yield* post("/api/v1/tools/chat_startThread", {
      ...address, message: "Build a todo app", attachments: [small, { ...small, id: "corrupt", bytes: 2 }],
    }, headers);
    expect(broken.status).toBe(400);
    const staged = yield* attach({ content });
    expect(staged.status).toBe(200);
    const reference = { ...brief, kind: "Markdown", sha256: digest };
    const draft = Schema.decodeUnknownSync(Schema.Struct({
      value: Schema.Struct({ draftAttachments: Schema.Array(Schema.Unknown) }),
    }))(yield* Effect.promise(() => staged.json()));
    expect(draft.value.draftAttachments).toEqual([reference]);
    return reference;
  });
}

async function authorizeComputer(origin: string, cookie: string, deviceAddress: string) {
  const headers = { cookie, origin, "cf-connecting-ip": deviceAddress };
  const device = await requestDeviceCode(origin, { computerName: "Second computer", scope: "openid mcp" });
  const review = await fetch(`${origin}/auth/device?user_code=${encodeURIComponent(device.userCode)}`, { headers });
  expect(await review.json()).toMatchObject({ status: "pending", client_id: device.clientId });
  const approval = await fetch(`${origin}/auth/device/approve`, {
    method: "POST", headers: { ...headers, "content-type": "application/json" }, body: JSON.stringify({ userCode: device.userCode }),
  });
  expect(await approval.json()).toEqual({ success: true });
  const { accessToken } = await pollDeviceToken(origin, { ...device, maxAttempts: 1, sleepImpl: async () => {} });
  return { accessToken, clientId: device.clientId };
}

type ProjectAddress = { org: OrgId; project: ProjectId };

async function verifyFirstProject({ page, origin, address, title, person }: {
  page: Page; origin: string; address: ProjectAddress; title: string; person: string;
}) {
  const projectUrl = `${origin}/${address.org}/${address.project}`;
  const [coverage] = await Promise.all([
    page.waitForResponse(`${origin}/api/v1/generation?org=${address.org}`, { timeout: 10000 }),
    page.goto(projectUrl),
  ]);
  expect(await coverage.json()).toEqual({ org: address.org, person, kind: "subscriptionRequired" });
  await page.waitForURL(`${projectUrl}/chat`, { timeout: 10000 });
  const [tour] = await Promise.all([
    page.waitForResponse(`${origin}/auth/update-user`, { timeout: 10000 }),
    page.getByRole("button", { name: "Skip tour" }).click({ timeout: 10000 }),
  ]);
  expect(tour.status()).toBe(200);
  await page.getByRole("button", { name: `${title}, project menu`, exact: true }).waitFor({ timeout: 10000 });
}

async function verifyThreadPairing({ page, origin, address, clientId, accessToken, otherToken, otherCookie }: {
  page: Page; origin: string; address: ProjectAddress;
  clientId: string; accessToken: string; otherToken: string; otherCookie: string;
}) {
  const target = { ...address, thread: ids.make("ThreadId") };
  const threadUrl = `${origin}/${target.org}/${target.project}/chat/${target.thread}`;
  const endpoint = (tool: string) => `${origin}/api/v1/tools/${tool}`;
  const browser = (tool: string, input: object = {}) => page.request.post(endpoint(tool), {
    headers: { origin }, data: { ...target, ...input },
  });
  const name = "Founder laptop";
  const proof = randomBytes(32).toString("hex");
  const code = randomBytes(5).toString("hex").toUpperCase();
  const request = () => callControlTool(origin, accessToken, "handoff_requestCode", { ...target, name, proof, code });
  const read = (token: string, proof: string) => callControlTool(origin, token, "handoff_readHandoff", { ...target, proof });
  const release = (token: string, computerId: string, proof: string) =>
    callControlTool(origin, token, "handoff_releaseComputer", { ...target, computerId, proof });
  expect(await request()).toMatchObject({ ok: false, status: 409, why: { kind: "Rejected" } });
  expect((await browser("chat_startThread", { mode: "Plan", prompt: "Plan the release" })).status()).toBe(200);
  const first = await request();
  if (!first.ok) throw new Error(first.error);
  const computerId = Schema.decodeUnknownSync(Schema.Struct({ computerId: Schema.NonEmptyString }))(first.value).computerId;
  expect(first.value).toEqual({ ...target, status: "pending", computerId });
  const confirmation = { ...target, computerId, code };
  expect((await callControlTool(origin, accessToken, "handoff_confirmCode", confirmation)).status).toBe(404);
  const stranger = await fetch(endpoint("handoff_confirmCode"), {
    method: "POST", headers: { cookie: otherCookie, origin, "content-type": "application/json" }, body: JSON.stringify(confirmation),
  });
  expect(stranger.status).toBe(403);
  await stranger.body?.cancel();
  const wrongCode = (code.startsWith("0") ? "1" : "0") + code.slice(1);
  const wrong = await browser("handoff_confirmCode", { ...confirmation, code: wrongCode });
  expect(await wrong.json()).toMatchObject({ kind: "refused", why: { kind: "NotPermitted" } });
  const pending = await read(accessToken, proof);
  if (!pending.ok) throw new Error(pending.error);
  expect(pending.value).toMatchObject({ ...target, key: "", state: { access: "CodeShown" } });
  expect(pending.value.pairing).toEqual({ status: "pending", name, computerId });
  expect(await (await browser("handoff_confirmCode", confirmation)).json()).toMatchObject({
    kind: "done", value: { paired: true, computerId },
  });
  for (const [token, attempt] of [[otherToken, proof], [accessToken, randomBytes(32).toString("hex")]]) {
    const hidden = await read(token, attempt);
    if (!hidden.ok) throw new Error(hidden.error);
    expect(hidden.value).not.toHaveProperty("pairing");
    expect(await release(token, computerId, attempt)).toMatchObject({ ok: false, status: 403 });
  }
  expect(await release(accessToken, computerId, proof)).toMatchObject({ ok: true, value: { forgotten: true, computerId } });
  const open = async () => {
    await page.goto(threadUrl);
    const [handoff] = await Promise.all([
      page.waitForResponse(endpoint("handoff_readHandoff"), { timeout: 10000 }),
      page.getByRole("button", { name: "Connect computer", exact: true }).click({ timeout: 10000 }),
    ]);
    expect(await handoff.json()).toMatchObject({ kind: "done", value: { ...target, pairing: { name } } });
    return page.getByRole("dialog", { name: "Connect computer" });
  };
  using config = mkdtempDisposableSync(path.join(tmpdir(), "slop-pair-"));
  saveSession({ controlUrl: origin, clientId, accessToken, tokenType: "Bearer" }, config.path);
  let displayedCode = "";
  const { computer } = await pairComputer({
    ...target, controlUrl: origin, configDir: config.path, computerName: name, maxAttempts: 1,
    onPairingCode: (code, url) => {
      expect(url).toBe(threadUrl);
      displayedCode = code;
    },
    sleepImpl: async () => {
      expect(await release(accessToken, computerId, proof)).toMatchObject({ ok: false, status: 403 });
      const dialog = await open();
      await dialog.getByText(clientId, { exact: false }).waitFor({ timeout: 10000 });
      await dialog.getByLabel("Pairing code").fill(displayedCode, { timeout: 10000 });
      const [confirmed] = await Promise.all([
        page.waitForResponse(endpoint("handoff_confirmCode"), { timeout: 10000 }),
        dialog.getByRole("button", { name: "Approve pairing" }).click({ timeout: 10000 }),
      ]);
      expect(await confirmed.json()).toMatchObject({ kind: "done", value: { paired: true } });
      await dialog.getByRole("button", { name: "Disconnect computer" }).waitFor({ timeout: 10000 });
    },
  });
  expect(computer).toMatchObject({ name, target });
  expect(computer.id).not.toBe(computerId);
  const savedProof = loadSession(config.path)?.pairingProof;
  if (!savedProof) throw new Error("The CLI did not save its approved installation");
  const paired = await read(accessToken, savedProof);
  if (!paired.ok) throw new Error(paired.error);
  expect(paired.value).toMatchObject({ ...target, state: { access: "SignedIn" } });
  expect(paired.value.pairing).toEqual({ status: "paired", computerId: computer.id, name, checkpointVersion: 1 });
  return async () => {
    expect((await release(accessToken, computer.id, savedProof)).status).toBe(401);
    expect(await (await browser("handoff_readHandoff")).json()).toMatchObject({
      kind: "done", value: { pairing: { status: "paired", computerId: computer.id, disconnected: true } },
    });
    const stale = await open();
    await stale.getByRole("button", { name: "Disconnect computer" }).click({ timeout: 10000 });
    const [forgotten] = await Promise.all([
      page.waitForResponse(endpoint("handoff_forgetComputer"), { timeout: 10000 }),
      stale.getByRole("button", { name: "Confirm disconnect" }).click({ timeout: 10000 }),
    ]);
    expect(await forgotten.json()).toMatchObject({ kind: "done", value: { forgotten: true, computerId: computer.id } });
    const cleared: unknown = await (await browser("handoff_readHandoff")).json();
    expect(cleared).toMatchObject({ kind: "done", value: { state: { access: "SignedOut" } } });
    expect(cleared).not.toHaveProperty("value.pairing");
  };
}

async function verifyWorkspaceApprovals(page: Page, origin: string, org: OrgId) {
  const post = (name: string, data: object) => page.request.post(`${origin}/api/v1/tools/approvals_${name}`, { headers: { origin }, data: { org, ...data } });
  for (const name of ["sendPairingCode", "pairChannel", "unpairChannel", "answer"]) {
    expect((await post(name, { channel: "Email" })).status()).toBe(404);
  }
  for (const vendor of ["telegram", "email"]) {
    expect((await page.request.post(`${origin}/hooks/${vendor}`, { data: {} })).status()).toBe(404);
  }
  const key = ids.make("AskId");
  const request = { key, change: "ProductionDeploy", cents: 0 };
  expect((await post("requestApproval", request)).status()).toBe(200);
  expect(await (await post("readPending", { key })).json()).toMatchObject({
    kind: "done", value: { key, org, requiresPasskey: true, state: { status: "Pending", change: request.change } },
  });
  expect((await post("approve", request)).status()).toBe(409);
  const challenge = await post("presentPasskey", { ...request, approve: true });
  expect(challenge.status()).toBe(403);
  expect(await challenge.json()).toMatchObject({ kind: "refused", why: { kind: "NeedsBrowser" } });
  expect((await post("refuse", request)).status()).toBe(200);
  const pending = Array.from({ length: 9 }, () => ids.make("AskId"));
  for (const next of pending) {
    expect((await post("requestApproval", { ...request, key: next })).status()).toBe(200);
  }
  const viewport = page.viewportSize();
  await page.setViewportSize({ width: 320, height: 480 });
  await page.goto(`${origin}/account/notifications`);
  await page.locator("#prefs-org").selectOption(org, { timeout: 10000 });
  await page.getByRole("button", { name: "Open inbox" }).click({ timeout: 10000 });
  const inbox = page.getByRole("dialog", { name: "Waiting on you" });
  const links = inbox.getByRole("link");
  await links.nth(pending.length - 1).waitFor({ timeout: 10000 });
  const last = links.last();
  const destination = await last.getAttribute("href");
  expect(pending.map((ask) => `/approve/${ask}?org=${org}`)).toContain(destination);
  await last.click({ timeout: 5000 });
  const [declined] = await Promise.all([
    page.waitForResponse(`${origin}/api/v1/tools/approvals_refuse`, { timeout: 10000 }),
    page.getByRole("button", { name: "Decline" }).click({ timeout: 10000 }),
  ]);
  expect(declined.status()).toBe(200);
  expect(page.url()).toBe(`${origin}${destination}`);
  if (viewport) await page.setViewportSize(viewport);
}

async function verifyHostedAgents(page: Page, origin: string, org: OrgId, person: string) {
  const endpoint = `${origin}/api/v1/tools`;
  const catalog = await page.request.get(endpoint);
  const tools = Schema.decodeUnknownSync(Schema.Struct({ tools: Schema.Array(Schema.Struct({ name: Schema.String })) }))(await catalog.json()).tools;
  expect(tools.some(({ name }) => name === "handoff_confirmCode")).toBe(true);
  expect(tools.filter(({ name }) => name.startsWith("agents_") || name.startsWith("keys_"))).toEqual([]);
  for (const [name, data] of [
    ["agents_readAgents", { org, person }],
    ["agents_signIn", { org, person, vendor: "VendorA", home: "OnDevice" }],
    ["keys_redeem", { org, code: "VC-LAUNCH-0050" }],
    ["keys_giveUp", { org }],
  ] as const) {
    expect((await page.request.post(`${endpoint}/${name}`, { headers: { origin }, data })).status()).toBe(404);
  }
  const [access] = await Promise.all([
    page.waitForResponse(`${origin}/api/v1/generation?org=${org}`, { timeout: 10000 }),
    page.goto(`${origin}/${org}/agents`),
  ]);
  expect(await access.json()).toEqual({ org, person, kind: "trial" });
  await page.getByRole("button", { name: "Connect agent" }).waitFor({ timeout: 10000 });
}

async function verifyGuestRecovery(browser: Browser, origin: string) {
  await using page = await browser.newPage({ serviceWorkers: "block" });
  page.setDefaultTimeout(10000);
  const requests: string[] = [];
  page.on("request", (request) => requests.push(new URL(request.url()).pathname));
  const guestAsset = `${origin}/assets/Guest-*.js`;
  const example = `${origin}/examples/feed#design`;
  const home = page.getByRole("link", { name: "All projects", exact: true });
  await page.route(guestAsset, async (route) => {
    await home.waitFor();
    await route.abort();
  });
  const [missing] = await Promise.all([
    page.waitForEvent("requestfailed", { predicate: (request) => /^\/assets\/Guest-[^/]+\.js$/.test(new URL(request.url()).pathname), timeout: 10000 }),
    page.goto(example),
  ]);
  const reload = page.getByRole("button", { name: "Reload page" });
  await reload.waitFor();
  await page.unroute(guestAsset);
  const [recovered] = await Promise.all([
    page.waitForResponse(missing.url()),
    reload.click(),
  ]);
  expect(recovered.ok()).toBe(true);
  const project = page.getByRole("combobox", { name: "Project", exact: true });
  expect(await project.inputValue()).toBe("feed");
  await page.locator('nav a[aria-current="page"][href="#design"]').waitFor();
  await page.locator('iframe[sandbox="allow-scripts"]').first().waitFor();
  expect(page.url()).toBe(example);
  const screen = page.getByRole("combobox", { name: "Start screen" });
  const markets = `${example}/app/2`;
  await screen.selectOption({ label: "Markets" });
  await page.waitForURL(markets);
  const app = page.locator('iframe[sandbox="allow-scripts"][title="The Feed guest app"]');
  await app.waitFor();
  await page.route(`${origin}/guest/feed/components.pack`, (route) => route.abort(), { times: 1 });
  await page.getByRole("link", { name: "Components", exact: true }).click();
  const retry = page.getByRole("button", { name: "Try again", exact: true });
  await retry.click();
  await page.locator('iframe[sandbox="allow-scripts"]:visible').waitFor();
  await page.getByRole("link", { name: "App", exact: true }).click();
  expect(await screen.inputValue()).toBe("2");
  await app.waitFor();
  expect(page.url()).toBe(markets);
  expect(requests.filter((path) => /^\/(auth|api)\//.test(path))).toEqual([]);
  expect((await page.pageErrors()).map(String)).toEqual([]);

  await page.goto(`${origin}/examples/cash#plan`);
  await page.locator('nav a[aria-current="page"][href="#plan"]').waitFor();
  await home.first().click();
  const prompt = page.getByRole("textbox", { name: "What do you want to build?" });
  await prompt.waitFor();
  expect(requests.filter((path) => path.startsWith("/guest/cash/"))).toEqual(["/guest/cash/workspace.pack"]);
  const reloadsOrWrites: string[] = [];
  page.on("request", (request) => {
    if (!["GET", "HEAD", "OPTIONS"].includes(request.method()) || (request.isNavigationRequest() && request.frame() === page.mainFrame())) {
      reloadsOrWrites.push(request.method() + " " + new URL(request.url()).pathname);
    }
  });
  await page.evaluate(() => {
    const write = Storage.prototype.setItem;
    Storage.prototype.setItem = function (this: Storage, key: string, value: string) {
      if (this === sessionStorage && key === "slop.home-draft.v1") throw new DOMException("Quota exceeded", "QuotaExceededError");
      write.call(this, key, value);
    };
  });
  const brief = "Build a bakery with a weekly menu";
  await prompt.fill(brief);
  await page.locator("main form").getByRole("alert").waitFor();
  await page.locator('input[type="file"][aria-label="Add files"]').setInputFiles({
    name: "menu.txt", mimeType: "text/plain", buffer: Buffer.from("Tuesday: sourdough"),
  });
  const attachment = page.getByRole("button", { name: "Remove menu.txt" });
  await attachment.waitFor();
  await page.route("https://api.surplusintelligence.ai/**", (route) => route.abort());
  await page.getByRole("button", { name: /^Model quality, Normal,/ }).click();
  await page.getByRole("button", { name: /^High,/ }).click();
  const high = page.getByRole("button", { name: /^Model quality, High,/ });
  await high.waitFor();
  const pack = `${origin}/guest/cash/workspace.pack`;
  const pending = Promise.withResolvers<Route>();
  await page.route(pack, (route) => pending.resolve(route), { times: 1 });
  const [request] = await Promise.all([
    page.waitForRequest(pack),
    page.getByRole("link", { name: "Explore slop.cash" }).click(),
  ]);
  const stopped = page.waitForEvent("requestfailed", { predicate: (item) => item === request });
  await home.click();
  await page.locator("#made:focus").waitFor();
  await (await pending.promise).continue();
  await stopped;
  expect(await prompt.inputValue()).toBe(brief);
  await attachment.waitFor();
  await high.waitFor();
  await page.getByRole("link", { name: "Explore The Feed" }).click();
  expect(await project.inputValue()).toBe("feed");
  const interrupted = requests.length;
  await page.route(pack, (route) => route.abort());
  await project.selectOption("cash");
  await retry.waitFor();
  expect(requests.slice(interrupted).filter((path) => path === "/guest/cash/workspace.pack")).toHaveLength(2);
  await page.unroute(pack);
  await retry.click();
  expect(await project.inputValue()).toBe("cash");
  await page.setViewportSize({ width: 320, height: 480 });
  const workspace = "/guest/operator/workspace.pack";
  const prototype = "/guest/operator/prototype.pack";
  const operatorPacks = (from: number) => requests.slice(from).filter((path) => path.startsWith("/guest/operator/"));
  const accounts = page.frameLocator('iframe[sandbox="allow-scripts"][title="Sloperator guest app"]')
    .getByRole("heading", { name: /^accounts$/i, level: 1 });
  await project.selectOption("operator");
  await page.waitForURL(`${origin}/examples/operator`);
  expect(await project.inputValue()).toBe("operator");
  await accounts.waitFor();
  await page.goBack();
  await page.waitForURL(`${origin}/examples/cash`);
  await page.locator('iframe[title="slop.cash guest app"]').waitFor();
  const forward = requests.length;
  const stalled = Promise.withResolvers<Route>();
  await page.route(origin + prototype, (route) => stalled.resolve(route), { times: 1 });
  const [slow] = await Promise.all([page.waitForRequest(origin + prototype), page.goForward()]);
  await Promise.all([
    page.waitForEvent("requestfailed", { predicate: (item) => item === slow }),
    page.waitForRequest((item) => item !== slow && item.url() === origin + prototype)
      .then(async () => (await stalled.promise).continue()),
  ]);
  await accounts.waitFor();
  expect(page.url()).toBe(`${origin}/examples/operator`);
  expect(operatorPacks(forward)).toEqual([workspace, prototype, prototype]);
  await home.last().click();
  await page.locator("#made:focus").waitFor();
  const reentry = requests.length;
  await page.route(origin + workspace, (route) => route.abort("connectionreset"), { times: 1 });
  await Promise.all([
    page.waitForEvent("requestfailed", { predicate: (item) => item.url() === origin + workspace }),
    page.getByRole("link", { name: "Explore Sloperator" }).click(),
  ]);
  await accounts.waitFor();
  expect(page.url()).toBe(`${origin}/examples/operator`);
  expect(operatorPacks(reentry)).toEqual([workspace, workspace, prototype]);
  await home.last().click();
  await page.waitForURL(`${origin}/#made`);
  expect(await prompt.inputValue()).toBe(brief);
  await attachment.waitFor();
  await high.waitFor();
  expect(reloadsOrWrites).toEqual([]);
  expect((await page.pageErrors()).map(String)).toEqual([]);
}

function verifyBrowserSignIn({ origin, cookie, email, otherCookie, walletOrg, projectsOrg, foreignOrg }: {
  origin: string; cookie: string; email: string; otherCookie: string;
  walletOrg: OrgId; projectsOrg: OrgId; foreignOrg: OrgId;
}) {
  return Effect.promise(async () => {
    await using browser = await chromium.launch();
    await verifyGuestRecovery(browser, origin);
    const page = await browser.newPage();
    const anonymous = new Set<string>();
    const record = (request: { url(): string }) => anonymous.add(new URL(request.url()).pathname);
    page.on("request", record);
    await page.goto(`${origin}/signin`);
    expect((await page.pageErrors()).map(String)).toEqual([]);
    await page.getByRole("button", { name: /github/i }).waitFor({ timeout: 10000 });
    page.off("request", record);
    expect(anonymous.has("/auth/get-session")).toBe(true);
    expect(anonymous.has("/auth/organization/list")).toBe(false);
    const workspace = /^\/assets\/Workspace-[^/]+\.js$/;
    expect([...anonymous].some((pathname) => workspace.test(pathname))).toBe(false);
    const scripts = await page.evaluate(() => performance.getEntriesByType("resource")
      .map((resource) => new URL(resource.name).pathname).filter((pathname) => pathname.endsWith(".js")));
    expect(scripts.some((path) => path.startsWith("/assets/"))).toBe(true);
    expect(scripts.filter((path) => workspace.test(path))).toEqual([]);
    await verifyInstalledApp(page, origin);
    await useSession(page, origin, cookie);
    await page.emulateMedia({ colorScheme: "light" });
    const workspaceAsset = `${origin}/assets/Workspace-*.js`;
    await page.route(workspaceAsset, (route) => route.abort());
    const appearance = `${origin}/account/appearance`;
    const [missing] = await Promise.all([
      page.waitForEvent("requestfailed", { predicate: (request) => workspace.test(new URL(request.url()).pathname), timeout: 10000 }),
      page.goto(appearance),
    ]);
    const reload = page.getByRole("button", { name: "Reload workspace" });
    await reload.waitFor({ timeout: 10000 });
    await page.unroute(workspaceAsset);
    const [recovered] = await Promise.all([
      page.waitForResponse(missing.url(), { timeout: 10000 }),
      reload.click({ timeout: 10000 }),
    ]);
    expect(recovered.ok()).toBe(true);
    const theme = page.getByRole("combobox", { name: "Theme" });
    const background = () => page.evaluate(() => getComputedStyle(document.body).backgroundColor);
    expect(await theme.inputValue({ timeout: 10000 })).toBe("dark");
    expect(page.url()).toBe(appearance);
    const dark = await background();
    await theme.selectOption("light");
    const light = await background();
    expect(light).not.toBe(dark);
    await page.reload();
    expect(await theme.inputValue({ timeout: 10000 })).toBe("light");
    expect(await background()).toBe(light);
    await theme.selectOption("dark");
    expect(await background()).toBe(dark);
    await page.reload();
    expect(await theme.inputValue({ timeout: 10000 })).toBe("dark");
    expect(await background()).toBe(dark);
    await theme.selectOption("system");
    expect(await background()).toBe(light);
    await page.reload();
    expect(await theme.inputValue({ timeout: 10000 })).toBe("system");
    expect(await background()).toBe(light);
    await page.emulateMedia({ colorScheme: "dark" });
    await expect.poll(background).toBe(dark);
    await page.emulateMedia({ colorScheme: "light" });
    await expect.poll(background).toBe(light);
    const registration = await fetch(`${origin}/auth/oauth2/register`, {
      method: "POST", headers: { "content-type": "application/json" },
      body: JSON.stringify({
        client_name: "Planning agent", redirect_uris: ["http://127.0.0.1:33418/callback"], token_endpoint_auth_method: "none",
        grant_types: ["urn:ietf:params:oauth:grant-type:device_code", "refresh_token"], response_types: [],
      }),
    });
    expect(registration.ok).toBe(true);
    const planner = Schema.decodeUnknownSync(Schema.Struct({ client_id: Schema.NonEmptyString }))(await registration.json()).client_id;
    for (const [decision, scope, clientId] of [
      ["deny", "openid mcp"], ["approve", "openid profile email offline_access mcp"], ["approve", "openid"], ["approve", "openid offline_access mcp", planner],
    ] as const) {
      const code = await requestDeviceCode(origin, { computerName: "Founder laptop", scope, clientId });
      expect(code.expiresIn).toBe(900);
      expect(new URL(code.verificationUri).pathname).toBe("/signin");
      const lookup = `${origin}/auth/device?user_code=${encodeURIComponent(code.userCode)}`;
      const registrationUrl = `${origin}/auth/oauth2/public-client?client_id=${encodeURIComponent(code.clientId)}`;
      if (!code.verificationUriComplete) throw new Error("The CLI is missing its verification URL");
      const [review, app] = scope === "openid"
        ? await Promise.all([fetch(lookup, { headers: { cookie } }), fetch(registrationUrl, { headers: { cookie } })])
        : await Promise.all([
            page.waitForResponse(lookup, { timeout: 10000 }),
            page.waitForResponse(registrationUrl, { timeout: 10000 }),
            page.goto(code.verificationUriComplete),
          ]);
      expect(await review.json()).toMatchObject({
        status: "pending", user_code: code.userCode, client_id: code.clientId, scope, resource: `${origin}/mcp`,
      });
      const name = clientId === planner ? "Planning agent" : "Slop CLI on Founder laptop";
      expect(await app.json()).toMatchObject({ client_id: code.clientId, client_name: name });
      const target = `${origin}/auth/device/${decision}`;
      if (scope === "openid") {
        const answer = await fetch(target, {
          method: "POST", headers: { cookie, origin, "content-type": "application/json" }, body: JSON.stringify({ userCode: code.userCode }),
        });
        expect(await answer.json()).toEqual({ success: true });
      } else {
        const choice = page.getByRole("button", { name: decision === "approve" ? "Approve" : "Deny", exact: true });
        const [answer] = await Promise.all([
          page.waitForResponse((response) => response.url() === target && response.request().method() === "POST", { timeout: 15000 }),
          choice.click({ timeout: 10000 }),
        ]);
        expect(await answer.json()).toEqual({ success: true });
      }
      const redeem = () => pollDeviceToken(origin, { ...code, maxAttempts: 1, sleepImpl: async () => {} });
      if (decision === "deny") {
        await expect(redeem()).rejects.toThrow(/denied/);
        continue;
      }
      const { accessToken, refreshToken } = await redeem();
      await expect(redeem()).rejects.toThrow();
      let nextId = 1;
      const rpc = async (method: string, params: object = {}, extra: Record<string, string> = {}) => {
        const id = nextId++;
        const response = await fetch(`${origin}/mcp`, {
          method: "POST", headers: { ...as(accessToken), ...extra },
          body: JSON.stringify({ jsonrpc: "2.0", method, id, params }),
        });
        const body: unknown = await response.json();
        if (response.ok) expect(body).toMatchObject({ jsonrpc: "2.0", id });
        return { status: response.status, session: response.headers.get("mcp-session-id"), body };
      };
      const initialize = async (extra?: Record<string, string>) => (await rpc("initialize", {}, extra)).status;
      const user = await fetch(`${origin}/auth/oauth2/userinfo`, { headers: as(accessToken) });
      expect(user.status).toBe(200);
      const identity = Schema.decodeUnknownSync(Schema.Struct({ sub: Schema.NonEmptyString, email: Schema.optional(Schema.String) }))(await user.json());
      if (scope.includes("email")) expect(identity.email).toBe(email);
      const endpoint = `${origin}/auth/agent-connections`;
      const headers = { "x-slop-person": identity.sub };
      const connections = async () => {
        const listed = await page.request.get(endpoint, { headers });
        expect(listed.status()).toBe(200);
        return Schema.decodeUnknownSync(Schema.Struct({
          connections: Schema.Array(Schema.Struct({
            id: Schema.NonEmptyString, clientId: Schema.NonEmptyString, name: Schema.NonEmptyString,
            scopes: Schema.Array(Schema.String), createdAt: Schema.DateFromString,
          })),
        }))(await listed.json(), { onExcessProperty: "error" }).connections;
      };
      if (scope === "openid") {
        expect([await initialize(), await initialize({ cookie })]).toEqual([401, 401]);
      } else {
        expect(await initialize()).toBe(200);
      }
      const listed = await connections();
      expect(listed).toHaveLength(1);
      const [grant] = listed;
      if (!grant) throw new Error("Missing approved device");
      expect(grant).toMatchObject({ clientId: code.clientId, name, scopes: expect.arrayContaining(scope.split(" ")) });
      const disconnect = (id = grant.id) => page.evaluate(async ({ endpoint, headers, id }) => {
        const response = await fetch(`${endpoint}/disconnect`, {
          method: "POST", headers: { ...headers, "content-type": "application/json" }, body: JSON.stringify({ id }),
        });
        return { status: response.status, result: response.ok ? await response.json() : undefined };
      }, { endpoint, headers, id });
      const bearerOnly = await fetch(`${endpoint}/disconnect`, {
        method: "POST", headers: { ...as(accessToken), ...headers, origin }, body: JSON.stringify({ id: grant.id }),
      });
      expect([401, 403]).toContain(bearerOnly.status);
      expect(await initialize()).toBe(scope === "openid" ? 401 : 200);
      if (clientId === planner) {
        const other = await fetch(`${origin}/auth/get-session`, { headers: { cookie: otherCookie } });
        const otherPerson = Schema.decodeUnknownSync(Schema.Struct({ user: Schema.Struct({ id: Schema.NonEmptyString }) }))(await other.json()).user.id;
        const stranger = { cookie: otherCookie, "x-slop-person": otherPerson };
        expect(otherPerson).not.toBe(identity.sub);
        expect(await (await fetch(endpoint, { headers: stranger })).json()).toEqual({ connections: [] });
        const forbidden = await fetch(`${endpoint}/disconnect`, {
          method: "POST", headers: { ...stranger, origin, "content-type": "application/json" }, body: JSON.stringify({ id: grant.id }),
        });
        expect(forbidden.status).toBe(404);
        const initialized = await rpc("initialize", { protocolVersion: "2025-06-18" });
        expect(initialized).toMatchObject({ status: 200, body: { result: { protocolVersion: "2025-06-18" } } });
        if (!initialized.session) throw new Error("Missing MCP session after authorization");
        const sessionHeaders = { "mcp-session-id": initialized.session };
        const inventory = await rpc("tools/list", {}, sessionHeaders);
        expect(inventory.status).toBe(200);
        const { result } = Schema.decodeUnknownSync(Schema.Struct({
          result: Schema.Struct({ tools: Schema.Array(Schema.Struct({ name: Schema.NonEmptyString })) }),
        }))(inventory.body);
        const names = result.tools.map((tool) => tool.name);
        expect(names).toEqual(expect.arrayContaining(["billing_readWallet", "projects_create", "projects_readProject", "handoff_requestCode", "handoff_readHandoff", "handoff_releaseComputer", "handoff_offerCheckpoint"]));
        for (const restricted of ["billing_topUp", "identity_pairComputer", "handoff_confirmCode", "handoff_forgetComputer", "handoff_handOff", "chat_applyCheckpoint", "projects_exportProject"]) expect(names).not.toContain(restricted);
        const tool = (name: string, input: object) => rpc("tools/call", { name, arguments: input }, sessionHeaders);
        const done = (value: object) => ({
          status: 200, body: { result: { isError: false, structuredContent: { kind: "done", value } } },
        });
        expect(await tool("billing_readWallet", { org: walletOrg })).toMatchObject(done({ made: true, balance: 0, trialGranted: true }));
        expect(await tool("billing_readWallet", { org: foreignOrg })).toMatchObject({
          status: 200, body: { result: { isError: true, structuredContent: { kind: "refused", why: { kind: "NotPermitted" } } } },
        });
        await verifyWorkspaceApprovals(page, origin, walletOrg);
        await verifyHostedAgents(page, origin, walletOrg, identity.sub);
        const address = { org: projectsOrg, project: ids.make("ProjectId") };
        const readProject = () => tool("projects_readProject", address);
        expect(await readProject()).toMatchObject(done({ ...address, phase: "Absent" }));
        const title = "Planning workspace";
        expect(await tool("projects_create", { ...address, origin: "Named", name: title })).toMatchObject(done({ phase: "Provisioning" }));
        await expect.poll(readProject, { interval: 100, timeout: 3000 }).toMatchObject(done({ ...address, name: title, phase: "Active" }));
        await verifyFirstProject({ page, origin, address, title, person: identity.sub });
        const otherDevice = await authorizeComputer(origin, cookie, "192.0.2.1");
        const otherGrant = (await connections()).find((connection) => connection.clientId === otherDevice.clientId);
        if (!otherGrant) throw new Error("Missing second device for the same person");
        const afterDisconnect = await verifyThreadPairing({ page, origin, address, clientId, accessToken, otherToken: otherDevice.accessToken, otherCookie });
        expect(await disconnect(otherGrant.id)).toEqual({ status: 200, result: { success: true } });
        await page.goto(`${origin}/account/sign-in`);
        await page.getByRole("button", { name: "Authorized agents", exact: true }).click({ timeout: 10000 });
        await page.getByRole("button", { name: `Disconnect ${name} (${grant.clientId})` }).click({ timeout: 10000 });
        const [removed] = await Promise.all([
          page.waitForResponse(`${endpoint}/disconnect`, { timeout: 10000 }),
          page.getByRole("button", { name: "Confirm disconnect" }).click({ timeout: 10000 }),
        ]);
        expect(removed.status()).toBe(200);
        await page.getByRole("status").filter({ hasText: "Authorization removed" }).waitFor({ timeout: 10000 });
        expect((await readProject()).status).toBe(401);
        await afterDisconnect();
      } else {
        expect(await disconnect()).toEqual({ status: 200, result: { success: true } });
      }
      expect(await connections()).toEqual([]);
      expect((await disconnect()).status).toBe(404);
      expect(await initialize()).toBe(401);
      expect((await fetch(`${origin}/auth/oauth2/userinfo`, { headers: as(accessToken) })).status).toBe(401);
      if (clientId === planner) {
        if (!refreshToken) throw new Error("The offline agent did not receive a refresh token");
        const refresh = await fetch(code.tokenEndpoint, {
          method: "POST", body: new URLSearchParams({
            grant_type: "refresh_token", refresh_token: refreshToken, client_id: clientId, resource: `${origin}/mcp`,
          }),
        });
        expect(refresh.status).toBe(400);
        expect(await refresh.json()).toMatchObject({ error: "invalid_grant" });
      }
    }
  });
}

function workspaceClient(url: string) {
  const origin = new URL(url).origin;
  const post = (route: string, body: unknown, headers: Record<string, string> = {}) => Effect.promise(() => fetch(`${url}${route}`, {
    method: "POST", headers: { origin, "content-type": "application/json", ...headers }, body: JSON.stringify(body), redirect: "manual",
  }));
  const signIn = (email: string) => Effect.gen(function* () {
    expect((yield* post("/auth/sign-in/magic-link", { email, callbackURL: `${url}/start` })).status).toBe(200);
    const inbox = yield* Effect.promise(() => fetch(`${endpoints.email}/__twin/messages`).then((r) => r.json()));
    const messages = Schema.decodeUnknownSync(Schema.Struct({ messages: Schema.Array(Schema.Struct({ to: Schema.Array(Schema.String), links: Schema.Array(Schema.String) })) }))(inbox).messages;
    const signInLink = messages.filter((message) => message.to.includes(email)).flatMap((message) => message.links).find((link) => link.includes("/auth/magic-link/verify"));
    if (!signInLink) throw new Error("Expected a magic link for the team member");
    const signedIn = yield* Effect.promise(() => fetch(signInLink, { redirect: "manual" }));
    const sessionCookie = authCookies(signedIn);
    expect(sessionCookie).not.toBe("");
    return sessionCookie;
  });
  const createWorkspace = (sessionCookie: string, name: string, slug: string) => Effect.gen(function* () {
    const create = yield* post("/auth/organization/create", { name, slug }, { cookie: sessionCookie });
    expect(create.status).toBe(200);
    const created = Schema.decodeUnknownSync(Schema.Struct({ id: Schema.String }))(yield* Effect.promise(() => create.json()));
    const id = ids.parse("OrgId", created.id);
    if (!id) throw new Error("Expected a canonical organization ID");
    return id;
  });
  return { origin, post, signIn, createWorkspace };
}

test("Work as a team and fund the wallet: a founder signs in, disconnects an authorized agent, keeps exactly 15 credits after Stripe retries a $10 payment, and opens the project's Git repository (spec/identity/index.md, \"Story: Work as a team\"; spec/identity/index.md, \"Story: Sign in and stay signed in\"; spec/agents/index.md, \"Story: Bring my own subscriptions\"; spec/keys/index.md, \"Story: Redeem a key\"; spec/billing/index.md, \"Each paid builder includes generation and shared infrastructure credit\"; spec/handoff/index.md, \"Story: Connect the agent I already use\"; spec/approvals/index.md, \"Story: Answer from anywhere\"; spec/billing/index.md, \"A top-up is at least $10\"; spec/projects/index.md, \"Story: Start a project from a prompt\"; spec/projects/index.md, \"Story: Keep my work mine\"; spec/chat/index.md, \"Story: Attach files to a prompt or message\")", Effect.gen(function* () {
  const { control: url } = yield* urls;
  const { origin, post, signIn, createWorkspace } = workspaceClient(url);
  yield* Effect.promise(async () => {
    const headers = { cookie: "better-auth.session_token=expired" };
    const session = () => fetch(`${url}/auth/get-session`, { headers });
    const leave = new AbortController();
    const initial = httpRequest(`${url}/auth/get-session`, { headers, signal: leave.signal });
    const interrupted = once(initial, "error");
    initial.once("finish", () => leave.abort());
    initial.end();
    expect((await interrupted)[0]).toMatchObject({ name: "AbortError" });
    const [guest, ...concurrent] = await Promise.all([fetch(`${url}/auth/get-session`), session(), session()]);
    expect(guest.status).toBe(200);
    expect(guest.headers.get("cache-control")).toContain("no-store");
    expect(await guest.json()).toBeNull();
    for (const reply of [...concurrent, await session()]) {
      expect(reply.status).toBe(200);
      expect(await reply.json()).toBeNull();
    }
  });
  const email = "checkout-owner@slop.test";
  const cookie = yield* signIn(email);

  const teammate = "checkout-builder@slop.test";
  const builderCookie = yield* signIn(teammate);
  const org = yield* createWorkspace(cookie, "Checkout founder", "workerd-checkout-founder");
  const projectsOrg = yield* createWorkspace(cookie, "Agent projects", "workerd-agent-projects");
  const foreignOrg = yield* createWorkspace(builderCookie, "Other founder", "workerd-other-founder");
  yield* verifyBrowserSignIn({ origin, cookie, email, otherCookie: builderCookie, walletOrg: org, projectsOrg, foreignOrg });
  const wallet = (sessionCookie: string) => Effect.gen(function* () {
    const next = yield* openWatch<{ readonly made: boolean; readonly balance: number; readonly domainCash: number; readonly trialGranted: boolean }>(watchOf(url, `${cellName({ kind: "org", org })}/billing/`), { cookie: sessionCookie });
    const first = yield* next();
    if (!first?.frame) throw new Error("Expected a wallet frame for the founder");
    const { made, balance, domainCash, trialGranted } = first.frame.state;
    return { made, balance, domainCash, trialGranted };
  }).pipe(Effect.scoped);
  expect(yield* wallet(cookie)).toEqual({ made: true, balance: 0, domainCash: 0, trialGranted: true });

  const topUp = { org, amount: 1000, purpose: "domain" };
  const idempotency = { "idempotency-key": "workerd-founder-checkout" };
  const requested = yield* post("/api/v1/tools/billing_topUp", topUp, { cookie, ...idempotency });
  expect(requested.status).toBe(403);
  const askUrl = Schema.decodeUnknownSync(Schema.Struct({ why: Schema.Struct({ url: Schema.String }) }))(yield* Effect.promise(() => requested.json())).why.url;
  const ask = ids.parse("AskId", new URL(askUrl, url).pathname.split("/").at(-1));
  if (!ask) throw new Error("Expected a Checkout passkey challenge");
  const device = new Authenticator(origin);
  const challengeOf = (endpoint: string) => Effect.gen(function* () {
    const reply = yield* Effect.promise(() => fetch(`${url}/auth/passkey/${endpoint}`, { headers: { cookie } }));
    expect(reply.status).toBe(200);
    const challenge = Schema.decodeUnknownSync(Schema.Struct({ challenge: Schema.String }))(yield* Effect.promise(() => reply.json()));
    return { challenge, cookie: `${cookie}; ${authCookies(reply)}` };
  });
  const enrollment = yield* challengeOf("generate-register-options");
  expect((yield* post("/auth/passkey/verify-registration", { response: device.register(enrollment.challenge), name: "Checkout test key" }, { cookie: enrollment.cookie })).status).toBe(200);
  const assertion = yield* challengeOf("generate-authenticate-options");
  const asserted = yield* post("/auth/passkey/verify-authentication", { response: device.assert(assertion.challenge) }, { cookie: assertion.cookie, "x-vibecloud-ask": ask });
  expect(asserted.status).toBe(200);
  const ownerCookie = authCookies(asserted);
  const checkout = yield* post("/api/v1/tools/billing_topUp", topUp, { ...idempotency, cookie: ownerCookie, "x-vibecloud-ask": ask });
  expect(checkout.status).toBe(200);
  const { checkoutUrl } = Schema.decodeUnknownSync(Schema.Struct({ value: Schema.Struct({ checkoutUrl: Schema.String }) }))(yield* Effect.promise(() => checkout.json())).value;
  const payment = yield* Effect.promise(() => fetch(checkoutUrl, { method: "POST", body: new URLSearchParams({ card: "4242424242424242" }), redirect: "manual" }));
  expect(payment.status).toBe(303);
  const sessionId = new URL(checkoutUrl).pathname.split("/").at(-1);
  const paidSession = yield* Effect.promise(() => fetch(`${endpoints.stripe}/v1/checkout/sessions/${sessionId}`, { headers: { authorization: "Bearer sk_test_twin" } }).then((r) => r.json()));
  const { now } = Schema.decodeUnknownSync(Schema.Struct({ now: Schema.Number }))(yield* Effect.promise(() => fetch(`${endpoints.clock}/now`).then((r) => r.json())));
  const deliver = (event: string) => Effect.gen(function* () {
    const body = { id: event, type: "checkout.session.completed", livemode: false, data: { object: paidSession } };
    const time = Math.floor(now / 1000);
    const signature = yield* Effect.promise(() => hmacOf("whsec_workerd_stage_test", `${time}.${JSON.stringify(body)}`));
    return yield* post("/hooks/stripe", body, { "stripe-signature": `t=${time},v1=${signature}` });
  });
  expect((yield* deliver("evt_workerd_checkout")).status).toBe(200);
  expect(yield* wallet(ownerCookie)).toEqual({ made: true, balance: 0, domainCash: 1500, trialGranted: true });
  expect((yield* deliver("evt_workerd_checkout_replay")).status).toBe(200);
  expect(yield* wallet(ownerCookie)).toEqual({ made: true, balance: 0, domainCash: 1500, trialGranted: true });

  const sessionReply = yield* Effect.promise(() => fetch(`${url}/auth/get-session`, { headers: { cookie: ownerCookie } }));
  expect(sessionReply.status).toBe(200);
  const founderId = Schema.decodeUnknownSync(Schema.Struct({ user: Schema.Struct({ id: Schema.String }) }))(yield* Effect.promise(() => sessionReply.json())).user.id;
  const todoProject = ids.make("ProjectId");
  const rootThread = `thr_${todoProject.slice(4)}` as const;
  const projectReply = yield* post("/api/v1/tools/projects_create", {
    org, project: todoProject, origin: "Prompted", name: "Todo App", prompt: "Build a new todo app",
  }, { cookie: ownerCookie, "idempotency-key": "workerd-founder-todo" });
  expect(projectReply.status).toBe(200);
  expect(Schema.decodeUnknownSync(Schema.Struct({ kind: Schema.Literal("done") }))(yield* Effect.promise(() => projectReply.json())).kind).toBe("done");
  yield* Effect.gen(function* () {
    const refs = yield* Effect.promise(() => fetch(`${url}/git/${org}/${todoProject}.git/info/refs?service=git-upload-pack`, { headers: { cookie: ownerCookie } }));
    if (refs.status === 404) {
      yield* Effect.promise(() => refs.body?.cancel() ?? Promise.resolve());
      return yield* Effect.fail("Waiting for the project repository");
    }
    expect(refs.status).toBe(200);
    expect(refs.headers.get("content-type")).toContain("application/x-git-upload-pack-advertisement");
    expect(yield* Effect.promise(() => refs.text())).toContain("# service=git-upload-pack");
  }).pipe(Effect.retry({ schedule: Schedule.spaced("100 millis"), times: 30 }));
  const cloneStatus = async () => {
    const refs = await fetch(`${url}/git/${org}/${todoProject}.git/info/refs?service=git-upload-pack`, { headers: { cookie: builderCookie } });
    await refs.body?.cancel();
    return refs.status;
  };
  const { member } = yield* Effect.promise(async () => {
    await using browser = await chromium.launch();
    const team = await browser.newPage();
    team.setDefaultTimeout(10000);
    await useSession(team, origin, ownerCookie);
    const [projectsWatch, waitingWatch] = await Promise.all([
      team.waitForResponse(watchOf(origin, `list:${org}:projects`).href),
      team.waitForResponse(watchOf(origin, `list:${org}:waiting`).href),
      team.goto(`${origin}/${org}/team`),
    ]);
    expect([projectsWatch.status(), waitingWatch.status()]).toEqual([204, 204]);
    const denied = await fetch(watchOf(url, `list:${org}:projects`), { headers: { cookie: builderCookie } });
    expect(denied.status).toBe(403);
    await team.getByRole("button", { name: "Invite member" }).click();
    await team.getByRole("dialog").getByLabel("Email", { exact: true }).fill(teammate);
    const pending = team.waitForResponse(`${origin}/auth/organization/invite-member`);
    await team.getByRole("button", { name: "Send invite" }).click();
    const invitation = await pending;
    expect(invitation.status()).toBe(200);
    await team.getByRole("row").filter({ hasText: teammate }).getByRole("button", { name: "Cancel invite" }).waitFor();
    const invitationId = Schema.decodeUnknownSync(Schema.Struct({ id: Schema.NonEmptyString }))(await invitation.json()).id;
    expect(await cloneStatus()).toBe(403);
    const invitee = await browser.newPage();
    invitee.setDefaultTimeout(10000);
    await useSession(invitee, origin, builderCookie);
    await invitee.goto(`${origin}/signin?invite=${invitationId}`);
    const [joined] = await Promise.all([
      invitee.waitForResponse(`${origin}/auth/organization/accept-invitation`),
      invitee.getByRole("button", { name: "Accept invite" }).click(),
    ]);
    expect(joined.status()).toBe(200);
    await invitee.waitForURL(`${origin}/${org}`);
    return Schema.decodeUnknownSync(Schema.Struct({
      member: Schema.Struct({ id: Schema.NonEmptyString, userId: Schema.NonEmptyString, organizationId: Schema.Literal(org) }),
    }))(await joined.json());
  });
  expect(yield* Effect.promise(cloneStatus)).toBe(200);
  for (const action of ["remove", "deleteAccount", "signOut", "addPasskey"]) {
    const legacy = yield* post(`/api/v1/tools/identity_${action}`, { org, key: member.userId }, { cookie: ownerCookie });
    expect(legacy.status).toBe(404);
  }
  expect((yield* post("/api/v1/tools/identity_closeOrganization", { org, key: member.userId }, { cookie: ownerCookie })).status).toBe(400);
  expect(yield* Effect.promise(cloneStatus)).toBe(200);
  const work = { org, project: todoProject, thread: ids.make("ThreadId") };
  expect((yield* post("/api/v1/tools/chat_startThread", { ...work, mode: "Plan", prompt: "Plan the work" }, { cookie: ownerCookie })).status).toBe(200);
  const replacement = yield* Effect.promise(async () => {
    const builder = await authorizeComputer(origin, builderCookie, "192.0.2.2");
    const owner = await authorizeComputer(origin, ownerCookie, "192.0.2.1");
    const request = (token: string) => {
      const code = randomBytes(5).toString("hex").toUpperCase();
      const proof = randomBytes(32).toString("hex");
      return { code, proof, reply: callControlTool(origin, token, "handoff_requestCode", { ...work, name: "Laptop", proof, code }) };
    };
    const first = request(builder.accessToken);
    const pending = await first.reply;
    if (!pending.ok) throw new Error(pending.error);
    const computerId = pending.value.computerId;
    const approved = await fetch(`${origin}/api/v1/tools/handoff_confirmCode`, {
      method: "POST", headers: { origin, cookie: builderCookie, "content-type": "application/json" },
      body: JSON.stringify({ ...work, computerId, code: first.code }),
    });
    expect(await approved.json()).toMatchObject({ kind: "done", value: { paired: true, computerId } });
    expect(await request(owner.accessToken).reply).toMatchObject({ ok: false, status: 409 });
    return async () => {
      expect(await callControlTool(origin, builder.accessToken, "handoff_readHandoff", { ...work, proof: first.proof })).toMatchObject({ ok: false, status: 403 });
      const current = await request(owner.accessToken).reply;
      if (!current.ok) throw new Error(current.error);
      expect(current.value).toMatchObject({ ...work, status: "pending" });
      expect(current.value.computerId).not.toBe(computerId);
    };
  });
  expect((yield* post("/auth/organization/remove-member", { organizationId: org, memberIdOrEmail: member.id }, { cookie: ownerCookie })).status).toBe(200);
  expect(yield* Effect.promise(cloneStatus)).toBe(403);
  yield* Effect.promise(replacement);
  expect(yield* wallet(ownerCookie)).toEqual({ made: true, balance: 0, domainCash: 1500, trialGranted: true });
  const address = { org, project: todoProject, thread: rootThread };
  const guest = yield* post("/api/v1/tools/chat_startThread", { ...address, mode: "Plan", prompt: "Generate a guest app" });
  expect(guest.status).toBe(401);
  const reference = yield* stageBrief(post, address, ownerCookie);
  const threadReply = yield* post("/api/v1/tools/chat_startThread", {
    org, project: todoProject, thread: rootThread, mode: "build", prompt: "Build a new todo app", message: "Build a new todo app",
    attachments: [reference, { id: "pdf", name: "notes.pdf", mimeType: "application/pdf", bytes: 4, content: "JVBERg==", encoding: "base64" }],
  }, { cookie: ownerCookie, "idempotency-key": "workerd-founder-thread" });
  expect(threadReply.status).toBe(200);
  const started = Schema.decodeUnknownSync(Schema.Struct({
    kind: Schema.Literal("done"),
    value: Schema.Struct({ state: Schema.Struct({ stage: Schema.String }) }),
  }))(yield* Effect.promise(() => threadReply.json()));
  expect(started.value.state.stage).toBe("Working");
  const listedProjects = yield* Effect.promise(() => fetch(`${url}/api/v1/lists/projects?org=${encodeURIComponent(org)}`, { headers: { cookie: ownerCookie } }));
  expect(listedProjects.status).toBe(200);
  const projectItems = Schema.decodeUnknownSync(Schema.Struct({ items: Schema.Array(Schema.Struct({ project_id: Schema.String, name: Schema.String })) }))(yield* Effect.promise(() => listedProjects.json())).items;
  expect(projectItems).toEqual([{ project_id: todoProject, name: "Todo App" }]);
  const listedWaiting = yield* Effect.promise(() => fetch(`${url}/api/v1/lists/waiting?org=${encodeURIComponent(org)}&person=${encodeURIComponent(founderId)}`, { headers: { cookie: ownerCookie } }));
  expect(listedWaiting.status).toBe(200);
  const threadFrame = yield* Effect.gen(function* () {
    const next = yield* openWatch<{ readonly stage: string }>(watchOf(url, `thread:${org}/${todoProject}/${rootThread}/chat/${rootThread}`), { cookie: ownerCookie });
    let frame = (yield* next())?.frame;
    while (frame?.state.stage === "Working") frame = (yield* next())?.frame;
    return frame;
  }).pipe(Effect.scoped);
  expect(threadFrame?.state.stage).toBe("Waiting");
  const turn = Schema.decodeUnknownSync(Schema.Struct({ turns: Schema.Array(Schema.Struct({ attachments: Schema.Array(Schema.Unknown) })) }))(threadFrame?.rows?.[0]);
  expect(turn.turns[0]?.attachments).toEqual([reference, {
    id: "pdf", name: "notes.pdf", mimeType: "application/pdf", bytes: 4, encoding: "base64", kind: "Pdf",
    sha256: createHash("sha256").update("%PDF").digest("hex"),
  }]);
  const { buildState } = Schema.decodeUnknownSync(Schema.Struct({
    kind: Schema.Literal("chat_meta"),
    buildState: Schema.Struct({
      phase: Schema.String, error: Schema.NonEmptyString,
      sha: Schema.optional(Schema.String), previewUrl: Schema.optional(Schema.String),
    }),
  }))(threadFrame?.rows?.[0]);
  expect([buildState.phase, buildState.sha, buildState.previewUrl]).toEqual(["failed", undefined, undefined]);
  const close = (headers: Record<string, string>) => post("/api/v1/tools/identity_closeOrganization", { org }, { "idempotency-key": "workerd-close-founded", ...headers });
  const closeRequest = yield* close({ cookie: ownerCookie });
  expect(closeRequest.status).toBe(403);
  const closeUrl = Schema.decodeUnknownSync(Schema.Struct({ why: Schema.Struct({ url: Schema.String }) }))(yield* Effect.promise(() => closeRequest.json())).why.url;
  const closeAsk = ids.parse("AskId", new URL(closeUrl, url).pathname.split("/").at(-1));
  if (!closeAsk) throw new Error("Expected a workspace closure challenge");
  const challenged = yield* challengeOf("generate-authenticate-options");
  const confirmed = yield* post("/auth/passkey/verify-authentication", { response: device.assert(challenged.challenge) }, { cookie: challenged.cookie, "x-vibecloud-ask": closeAsk });
  expect(confirmed.status).toBe(200);
  const recovery = { cookie: authCookies(confirmed) };
  const projects = () => Effect.promise(() => fetch(`${url}/api/v1/lists/projects?org=${encodeURIComponent(org)}`, { headers: recovery }));
  yield* Effect.scoped(Effect.gen(function* () {
    const nextIdentity = yield* openWatch<{ readonly phase: string }>(
      watchOf(url, `${cellName({ kind: "org", org })}/identity/${founderId}`), recovery,
    );
    expect((yield* nextIdentity())?.frame?.state.phase).toBe("Active");
    expect((yield* close({ ...recovery, "x-vibecloud-ask": closeAsk })).status).toBe(200);
    expect((yield* nextIdentity())?.frame?.state.phase).toBe("Deleted");
    expect((yield* projects()).status).toBe(403);
    expect((yield* post("/api/v1/tools/identity_restore", { org }, recovery)).status).toBe(200);
    expect((yield* nextIdentity())?.frame?.state.phase).toBe("Active");
  }));
  const reopened = yield* projects();
  expect(reopened.status).toBe(200);
  expect(Schema.decodeUnknownSync(Schema.Struct({ items: Schema.Array(Schema.Struct({ project_id: Schema.String })) }))(yield* Effect.promise(() => reopened.json())).items).toEqual([{ project_id: todoProject }]);
}));

test('GitHub native installers stream through R2 to public downloads in workerd (spec/builds/index.md, "GitHub native execution keeps its authority and costs no Slop credits")', Effect.gen(function* () {
  const { control, stub } = yield* urls;
  const { post, signIn, createWorkspace } = workspaceClient(control);
  const cookie = yield* signIn("release-owner@slop.test");
  const org = yield* createWorkspace(cookie, "Desktop publisher", "workerd-desktop-publisher");
  const project = ids.make("ProjectId");
  const installer = randomBytes(150_000);
  const digest = createHash("sha256").update(installer).digest("hex");
  const name = Buffer.from("studio.msi");
  const header = Buffer.alloc(30);
  header.writeUInt32LE(0x04034b50);
  header.writeUInt32LE(installer.length, 18);
  header.writeUInt32LE(installer.length, 22);
  header.writeUInt16LE(name.length, 26);
  const publish = (data: Buffer) => Effect.promise(() => fetch(`${stub}/native-archive`, {
    method: "POST", headers: { "x-org": org, "x-project": project, "x-sha256": digest, "x-size": String(installer.length) }, body: Buffer.concat([header, name, data]),
  }));
  const download = `${control}/api/v1/downloads/${org}/${project}/windows/${digest}/studio.msi`;
  const create = yield* post("/api/v1/tools/projects_create", {
    org, project, origin: "Named", name: "Studio installer",
  }, { cookie, "idempotency-key": "workerd-desktop-app" });
  expect(create.status).toBe(200);
  yield* Effect.gen(function* () {
    const read = yield* post("/api/v1/tools/projects_readProject", { org, project }, { cookie });
    expect(read.status).toBe(200);
    const state = Schema.decodeUnknownSync(Schema.Struct({ value: Schema.Struct({ phase: Schema.String }) }))(yield* Effect.promise(() => read.json()));
    if (state.value.phase === "Provisioning") return yield* Effect.fail("Waiting for the project repository");
    expect(state.value.phase).toBe("Active");
  }).pipe(Effect.retry({ schedule: Schedule.spaced("100 millis"), times: 30 }));
  for (const invalid of [installer.subarray(0, -1), randomBytes(installer.length)]) {
    expect((yield* publish(invalid)).status).toBe(422);
    expect((yield* Effect.promise(() => fetch(download))).status).toBe(404);
  }
  expect((yield* publish(installer)).status).toBe(204);
  const response = yield* Effect.promise(() => fetch(download));
  expect([response.status, response.headers.get("content-length")]).toEqual([200, String(installer.length)]);
  expect(installer.equals(Buffer.from(yield* Effect.promise(() => response.arrayBuffer())))).toBe(true);
}));

test("Connect the agent I already use: in local workerd the control Worker answers its routes, sends an agent that has not signed in to where it signs in, and a signed-in CLI's tool call reaches each of the seven cells, which keeps it in its own SQLite (spec/handoff/index.md, \"Story: Connect the agent I already use\")", Effect.gen(function* () {
  const { control: url, stub } = yield* urls;
  expect(url).toMatch(/^http:\/\/(?:localhost|127\.0\.0\.1):/);
  const receipt = yield* Effect.promise(() => verifyControl(url, hashAssetDirectory(webDist), revision));
  expect(receipt.ok).toBe(true);
  expect(receipt.probes.filter((probe) => probe.ok).map((probe) => new URL(probe.url).pathname)).toEqual(
    expect.arrayContaining(["/examples/cash", "/examples/feed", "/examples/operator"]),
  );
  const health = yield* Effect.promise(() => fetch(`${url}/api/v1/health`));
  expect(health.headers.get("x-commit-sha")).toBe(revision);
  expect({ status: health.status, body: yield* Effect.promise(() => health.json()) }).toEqual({ status: 200, body: { ok: true } });
  const session = yield* Effect.promise(() => fetch(`${url}/auth/get-session`));
  expect({ status: session.status, body: yield* Effect.promise(() => session.json()) }).toEqual({ status: 200, body: null });
  const unknown = yield* Effect.promise(() => fetch(`${url}/api/v1/nothing`));
  const streamed = yield* Effect.promise(() => fetch(`${url}/mcp`));
  const anonymous = yield* Effect.promise(() => fetch(`${url}/mcp`, { method: "POST", body: "{}" }));
  expect([unknown.status, streamed.status, streamed.headers.get("allow"), anonymous.status, anonymous.headers.get("www-authenticate")?.includes("oauth-protected-resource")])
    .toEqual([404, 405, "POST", 401, true]);
  yield* Effect.promise(() => Promise.all([unknown, streamed, anonymous].map((reply) => reply.arrayBuffer())));

  const unopened = ids.make("ProjectId");
  const peek = yield* call(stub, "notes_peek", { org, project: unopened });
  expect(peek.body.value).toEqual({ notes: [] });
  const jotted = [];
  for (const cell of everyCell) {
    const headers = cell.kind === "platform" ? as(`staff:${owner}`) : as(`agent:vibecloud-cli:mcp:${owner}`);
    const reply = yield* Effect.promise(() => fetch(`${stub}/api/v1/tools/notes_jot`, { method: "POST", headers, body: JSON.stringify({ cell: cellName(cell), text: "booted" }) }).then((r) => r.json()));
    jotted.push([cell.kind, reply]);
  }
  expect(jotted).toEqual(everyCell.map((cell) => [cell.kind, { kind: "done", value: { notes: ["booted"] }, before: { notes: [] }, after: { notes: ["booted"] }, seq: 1 }]));
  const directory = `${stub}/api/v1/lists/cells`;
  const denied = yield* Effect.promise(() => fetch(directory, { headers: as(`session:${owner}`) }));
  expect(denied.status).toBe(403);
  yield* Effect.gen(function* () {
    const response = yield* Effect.promise(() => fetch(directory, { headers: as(`staff:${owner}`) }));
    expect(response.status).toBe(200);
    const { items } = Schema.decodeUnknownSync(Schema.Struct({ items: Schema.Array(Schema.Struct({
      cell: Schema.NonEmptyString, status: Schema.String, machines: Schema.Natural, outboxPending: Schema.Natural, updated_at: Schema.Natural,
    })) }))(yield* Effect.promise(() => response.json()));
    const observed = items.filter((row) => row.status === "reported" && row.machines > 0).map((row) => row.cell);
    expect(items.map((row) => row.cell)).not.toContain(cellName({ kind: "project", org, project: unopened }));
    if (everyCell.some((cell) => !observed.includes(cellName(cell)))) return yield* Effect.fail("Waiting for the seven committed cell reports");
  }).pipe(Effect.retry({ schedule: Schedule.spaced("100 millis"), times: 30 }));
}));

test("Work runs only while the organization may pay for it: in workerd a box asks its organization for a lease through the courier, works once granted, and a project at its cap gets none (spec/system/index.md, \"Story: Work runs only while the organization may pay for it\")", Effect.gen(function* () {
  const { stub: url } = yield* urls;
  const start = (inProject: string, box: string) => call(url, "containers_start", { org, project: inProject, container: box });
  const asked = yield* start(project, container);
  const cappedAsked = yield* start(capped, cappedContainer);
  expect([asked.status, asked.body.why?.kind, cappedAsked.status, cappedAsked.body.why?.kind]).toEqual([409, "NoLease", 409, "NoLease"]);
  const working = yield* start(project, container).pipe(
    Effect.flatMap((answered) => (answered.status === 200 ? Effect.succeed(answered) : Effect.fail(answered))),
    Effect.retry({ schedule: Schedule.spaced("100 millis"), times: 200 }),
  );
  const cappedLater = yield* start(capped, cappedContainer);
  expect([working.body.value, cappedLater.status, cappedLater.body.why?.kind]).toEqual([{ running: true }, 409, "NoLease"]);
}));

test("Work as a team: in workerd a member's web session and their agent watch their project live through a hibernatable WebSocket and SSE, a watch the cell refuses ends forbidden beside the ones it allows, a Billing member may not watch the project's work, and watches of organizations and projects that were never made leave no cell behind (spec/identity/index.md, \"Story: Work as a team\"; spec/identity/index.md, \"Each role may do what its row of the permission table says, and nothing else\")", Effect.gen(function* () {
  const { stub: url } = yield* urls;
  const add = (text: string, headers: Record<string, string> = session) =>
    Effect.promise(() => fetch(`${url}/api/v1/tools/notes_add`, { method: "POST", headers, body: note(text) }).then((r) => r.json()));
  const added = yield* add("first", { ...session, "idempotency-key": "k1" });
  expect(added).toEqual({ kind: "done", value: { notes: ["first"] }, before: { notes: [] }, after: { notes: ["first"] }, seq: 1 });

  yield* Effect.scoped(Effect.gen(function* () {
    const open = (headers: Record<string, string>) =>
      Effect.map(openWatch(watchOf(url, projectNotes), headers), (next) => () => Effect.map(next(), (event) => event?.frame));
    const frame = yield* open(session);
    const agentFrame = yield* open(as(`agent:claude-code:mcp:${owner}`));
    expect(yield* frame()).toEqual({ seq: 1, state: { notes: ["first"] } });
    expect(yield* agentFrame()).toEqual({ seq: 1, state: { notes: ["first"] } });
    yield* add("second");
    expect(yield* frame()).toEqual({ seq: 2, state: { notes: ["first", "second"] } });
    expect(yield* agentFrame()).toEqual({ seq: 2, state: { notes: ["first", "second"] } });
    yield* add("later");
    expect(yield* frame()).toEqual({ seq: 3, state: { notes: ["first", "second", "later"] } });
    expect(yield* frame()).toEqual({ seq: 4, state: { notes: ["first", "second", "later", "tick"] } });
    expect(yield* add("first", { ...session, "idempotency-key": "k1" })).toEqual(added);

    const unknown = `${cellName({ kind: "project", org, project })}/nothing/${notesKey}`;
    const refused = yield* openWatch(watchOf(url, unknown), session);
    expect([yield* refused(), yield* refused()]).toEqual([{ event: "forbidden", sub: unknown }, undefined]);
    const projectList = `list:${org}:projects`;
    const mixed = yield* openWatch(watchOf(url, unknown, projectNotes, projectList), session);
    const events = [yield* mixed(), yield* mixed(), yield* mixed()].map((event) => [event?.event, event?.sub]).sort();
    expect(events).toEqual([["forbidden", unknown], ["frame", projectNotes], ["list_poll", projectList]]);
  }));

  const status = (watched: URL, credential: string) => Effect.promise(async () => {
    const answered = await fetch(watched, { headers: as(credential) });
    await answered.body?.cancel();
    return answered.status;
  });
  const holdsTables = (file: string) => {
    const db = new DatabaseSync(file, { readOnly: true });
    const held = (db.prepare("select count(*) as n from sqlite_master").get() as { readonly n: number }).n > 0;
    db.close();
    return held;
  };
  const cellsOf = (kind: string) => readdirSync(localCells, { withFileTypes: true })
    .filter((entry) => entry.isDirectory() && entry.name.endsWith(`-${kind}`))
    .flatMap((entry) => readdirSync(path.join(localCells, entry.name)).filter((file) => /^[0-9a-f]{64}\.sqlite$/.test(file)).map((file) => path.join(localCells, entry.name, file)))
    .filter(holdsTables);
  const orgCells = () => cellsOf("OrgCell");
  const projectCells = () => cellsOf("ProjectCell");
  const before = orgCells();
  const projectsBefore = projectCells();
  const neverMade = Array.from({ length: 8 }, () => ids.make("OrgId"));
  const forged = [yield* status(watchOf(url, ...neverMade.map((made) => `${cellName({ kind: "org", org: made })}/identity/${outsider}`)), `session:${outsider}`)];
  for (const made of neverMade.slice(0, 2)) forged.push((yield* call(url, "billing_checkout", { org: made }, as(`session:${outsider}`))).status);
  expect([yield* status(watchOf(url, projectNotes), `session:${payer}`), forged, orgCells()]).toEqual([403, [403, 403, 403], before]);

  const invented = `${cellName({ kind: "project", org, project: ids.make("ProjectId") })}/notes/${notesKey}`;
  const seen = yield* openWatch(watchOf(url, invented), session).pipe(Effect.flatMap((next) => next()), Effect.scoped);
  expect([seen?.event, seen?.frame, projectCells()]).toEqual(["frame", { seq: 0, state: { notes: [] } }, projectsBefore]);
}));

test("Work as a team: a public page names itself when its link is shared, every other page stays out of search and names nobody, and an address that matches no page answers 404 with the app's Not found (spec/identity/index.md, \"Story: Work as a team\")", Effect.gen(function* () {
  const { control: origin } = yield* urls;
  yield* Effect.promise(async () => {
    const site = "https://slop.tech";
    const served = async (address: string) => {
      const response = await fetch(origin + address, { redirect: "error" });
      const html = await response.text();
      const meta = (name: string) => new RegExp(`<meta (?:name|property)="${name}" content="([^"]*)"`).exec(html)?.[1];
      return {
        address, html, status: response.status, type: response.headers.get("content-type"), cache: response.headers.get("cache-control"),
        title: /<title>([^<]*)<\/title>/.exec(html)?.[1], canonical: /<link rel="canonical" href="([^"]*)"/.exec(html)?.[1],
        description: meta("description"), robots: meta("robots"), image: meta("og:image"), card: meta("twitter:card"),
        shared: [meta("og:title"), meta("og:description"), meta("og:url")],
      };
    };

    const robots = await served("/robots.txt");
    expect([robots.status, robots.type]).toEqual([200, expect.stringContaining("text/plain")]);
    expect(robots.html).toBe(`User-agent: *\nAllow: /\n\nSitemap: ${site}/sitemap.xml\n`);
    const sitemap = await served("/sitemap.xml");
    expect([sitemap.status, sitemap.type]).toEqual([200, expect.stringContaining("xml")]);
    const listed = [...sitemap.html.matchAll(/<loc>([^<]*)<\/loc>/g)].map(([, address]) => address.replace(site, ""));
    expect(listed).toEqual(["/", "/pricing", "/pricing/usage", "/connect", "/examples", "/examples/feed", "/examples/cash", "/examples/operator"]);

    const pages = await Promise.all(listed.map(served));
    for (const page of pages) {
      expect(page).toMatchObject({ status: 200, canonical: site + page.address, image: `${site}/share.png`, card: "summary_large_image", robots: undefined });
      expect(page.shared).toEqual([page.title, page.description, page.canonical]);
    }
    expect(pages.slice(0, 2).map(({ title }) => title)).toEqual(["slop.tech", "Pricing · slop.tech"]);
    expect(new Set(pages.map(({ description }) => description)).size).toBe(pages.length);
    const image = await fetch(`${origin}/share.png`);
    const picture = Buffer.from(await image.arrayBuffer());
    expect([image.status, image.headers.get("content-type"), picture.readUInt32BE(16), picture.readUInt32BE(20)]).toEqual([200, "image/png", 1200, 630]);

    const workspace = "/acme/secret-project";
    const hidden = await Promise.all([
      "/signin?invite=secret-invitation", "/start", `/r/${"a".repeat(64)}`, `/approve/${ids.make("AskId")}`,
      "/acme", `/${ids.make("OrgId")}/billing`, workspace, `${workspace}/chat/${ids.make("ThreadId")}`, "/account/closed", "/staff",
    ].map(served));
    const missing = await Promise.all([
      `${workspace}/nothing/here`, "/favicon.ico", "/showcase/missing.jpg", "/r", "/auth", "/mcp/unknown",
      "/pricing/unknown", "/examples/unknown", "/signin/unknown", "/r/", "/approve", "/approve/", "/auth/", "/mcp/", "/api", "/api/", "/app.shell",
      "/assets/missing.js", "/fonts/missing.woff2", "/guest/missing.json", "/acme/setup.php", "/acme/setup.php/chat", "/acme/v1.0-beta", "/acme/v1.0-beta/chat",
    ].map(served));
    for (const [status, answers] of [[200, hidden], [404, missing]] as const) {
      for (const page of answers) {
        expect(page).toMatchObject({ status, type: expect.stringContaining("text/html"), title: "slop.tech", robots: "noindex", canonical: undefined, image: undefined, cache: "public, max-age=0, must-revalidate" });
        expect(page.html).toBe(hidden[0].html);
      }
    }
    const refused = await Promise.all([["POST", "/acme"], ["POST", "/auth"], ["POST", "/mcp/unknown"], ["GET", "/api/unknown"], ["GET", "/git/unknown"]].map(([method, address]) => fetch(origin + address, { method })));
    expect(refused.map(({ status }) => status)).toEqual(refused.map(() => 404));
    expect(await Promise.all(refused.map((response) => response.json()))).toEqual(refused.map(() => ({ error: "not found" })));
    const heads = await Promise.all(["/pricing", workspace, "/pricing/unknown"].map((address) => fetch(origin + address, { method: "HEAD" })));
    expect(heads.map(({ status }) => status)).toEqual([200, 200, 404]);

    await using browser = await chromium.launch();
    const page = await browser.newPage();
    for (const { address, title } of pages) {
      await page.goto(origin + address);
      await page.locator("#root > *").first().waitFor();
      expect([address, await page.title()]).toEqual([address, title]);
    }
    for (const { address } of missing.slice(0, 6)) {
      expect((await page.goto(origin + address))?.status()).toBe(404);
      await page.getByRole("heading", { name: "Not found", level: 1 }).waitFor();
      expect(page.url()).toBe(origin + address);
    }
    await page.goto(`${origin}${workspace}/chat`);
    await page.getByRole("heading", { name: "Sign in", level: 1 }).waitFor();
    expect((await page.reload())?.status()).toBe(200);
    await page.getByRole("heading", { name: "Sign in", level: 1 }).waitFor();
    expect(page.url()).toBe(`${origin}${workspace}/chat`);
    const canonical = page.locator('link[rel="canonical"]');
    await page.goto(origin);
    expect(await canonical.getAttribute("href")).toBe(`${site}/`);
    await page.getByRole("link", { name: "Pricing", exact: true }).click();
    await page.getByRole("heading", { name: "Pricing", level: 1 }).waitFor();
    expect(await canonical.count()).toBe(0);
  });
}));

test("Work runs only while the organization may pay for it: in workerd every cell keeps time by the endpoints' clock, so a clock twin moved a day ahead wakes a cell at that time, whether its alarm was set before or after the move (spec/system/index.md, \"Time passes a minute at a time, never past a lease a box is still awake on\")", Effect.gen(function* () {
  const { stub: url } = yield* urls;
  const day = 24 * 60 * 60 * 1000;
  const twin = (body?: unknown) => Effect.promise(() =>
    fetch(endpoints.clock.replace(/\/clock$/, "/__twin/clock"), body === undefined ? {} : { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) }).then((r) => r.json() as Promise<{ readonly now: number }>));
  const lastNote = (prefix: string) => Effect.gen(function* () {
    const next = yield* openWatch(watchOf(url, projectNotes), session);
    const last = yield* next().pipe(
      Effect.map((event) => event?.frame?.state.notes.at(-1) ?? ""),
      Effect.repeat({ until: (note) => note.startsWith(prefix) }),
    );
    return Number(last.slice(prefix.length));
  }).pipe(Effect.scoped);

  const before = yield* twin();
  const due = before.now + 60 * 60 * 1000;
  yield* call(url, "notes_add", { org, project, text: `wake at ${due}` });
  const moved = yield* twin({ advance: day });
  const woke = yield* lastNote("woke at ").pipe(Effect.timeout("20 seconds"));
  expect([woke >= moved.now, moved.now - Date.now() > day - 60_000]).toEqual([true, true]);

  yield* call(url, "notes_add", { org, project, text: "when" });
  expect(yield* lastNote("at ")).toBeGreaterThanOrEqual(moved.now);
}));

test.provider("Work as a team: a deploy with a tool whose needs names no permission is refused while Alchemy plans it, before any Worker is uploaded (spec/identity/index.md, \"Each role may do what its row of the permission table says, and nothing else\")", (scratch) => Effect.gen(function* () {
  const main = yield* stubMain;
  const planned = yield* Effect.exit(scratch.plan(Cloudflare.Worker("ControlMisnamed", { main }, controlWorker([...stubAreas, misnamed], stubCredentials))));
  expect(Exit.isFailure(planned)).toBe(true);
  if (Exit.isFailure(planned)) expect(String(Cause.squash(planned.cause))).toMatch(/misnamed_build needs "build"/);
}));
