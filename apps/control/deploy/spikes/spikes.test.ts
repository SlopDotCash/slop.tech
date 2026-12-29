import path from "node:path";
import { randomBytes } from "node:crypto";
import { providers } from "@alchemy.run/cloudflare/Providers";
import * as Test from "@alchemy.run/test/Vitest";
import * as Alchemy from "alchemy";
import * as Context from "effect/Context";
import * as Effect from "effect/Effect";
import * as Exit from "effect/Exit";
import * as Layer from "effect/Layer";
import * as Redacted from "effect/Redacted";
import * as Scope from "effect/Scope";
import { writeFileSync } from "node:fs";
import { expect } from "vitest";
import { resolveStage } from "vibestack/alchemy";
import { reservedSlugs, type Endpoints } from "@vc/kit";
import { client, clientAddress, deviceToken, eventually, invitedAs, type Jar, memberWithAgent, pkce, pktLine, postInTwoParts, removeSpikeResource, signUpWithPasskey, storedWith, withPassword, workTree } from "./journey.ts";
import { freshSecrets, liveTargets, spikeStack, type SpikeTargets } from "./stack.ts";
import { Authenticator } from "./webauthn.ts";
import { tenant } from "./tenant.ts";
import { signInLimits } from "../../src/auth.vibe";

const baseStage = resolveStage({ mode: "test", cwd: path.resolve(import.meta.dirname, "../..") }).stage;
const stage = `${baseStage}-spikes-${process.pid}`;
const accountId = "acct-spike";
const artifactsNamespace = "vc-repos";
const deployerToken = randomBytes(24).toString("hex");
const reposToken = randomBytes(24).toString("hex");
const pushBodyLimit = 1024 * 1024;
const cloudflareWindow = 5 * 60_000;
const cloudflareCalls = 150;
const cloudflareShare = 60;
const twinScope = Effect.runSync(Scope.make());
const twinsModuleId: string = "@vc/twins";
const { Twins, startTwins } = (await import(twinsModuleId)) as {
  readonly Twins: Context.Service<unknown, { readonly endpoints: Endpoints }>;
  readonly startTwins: (which: ReadonlyArray<string>) => Layer.Layer<unknown, unknown, never>;
};
const twinEndpoints: Endpoints = await Effect.runPromise(
  Effect.map(Effect.orDie(Layer.buildWithScope(startTwins(["artifacts", "cloudflare"]), twinScope)), (ctx) => Context.get(ctx, Twins).endpoints),
);
const clockEndpoints: Endpoints = await Effect.runPromise(
  Effect.map(Effect.orDie(Layer.buildWithScope(startTwins(["clock"]), twinScope)), (ctx) => Context.get(ctx, Twins).endpoints),
);
const twinOrigin = twinEndpoints.artifacts.replace(/\/artifacts$/, "");
const clockUrl = clockEndpoints.clock;
const clockOrigin = clockUrl.replace(/\/clock$/, "");
const postControl = async (route: string, body: unknown = {}) =>
  (await fetch(`${twinOrigin}/__control/${route}`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) })).json();

await postControl("cloudflare/tokens", { token: deployerToken, accounts: [accountId] });
await postControl("artifacts/tokens", { token: reposToken, accounts: [accountId] });
await postControl("cloudflare/script", { requireAssetsBinding: true, strictMigrations: true });
await fetch(`${twinEndpoints.cloudflare}/client/v4/accounts/${accountId}/workers/dispatch/namespaces`, {
  method: "POST",
  headers: { authorization: `Bearer ${deployerToken}`, "content-type": "application/json" },
  body: JSON.stringify({ name: "previews-test" }),
});
await fetch(`${twinEndpoints.artifacts}/client/v4/accounts/${accountId}/artifacts/namespaces`, {
  method: "POST",
  headers: { authorization: `Bearer ${reposToken}`, "content-type": "application/json" },
  body: JSON.stringify({ namespace: artifactsNamespace }),
});
await fetch(`${twinOrigin}/__control/cloudflare/calls`, { method: "DELETE" });
await fetch(`${twinOrigin}/__control/artifacts/calls`, { method: "DELETE" });

type RecordedCloudflareCall = { readonly method: string; readonly path: string; readonly status: number };
type RecordedArtifactsCalls = {
  readonly git: ReadonlyArray<{ readonly method: string; readonly path: string; readonly bytes: number; readonly status: number }>;
  readonly rest: ReadonlyArray<{ readonly method: string; readonly path: string }>;
};
type InspectedScript = {
  readonly namespace: string;
  readonly script: string;
  readonly etag: string;
  readonly classes: ReadonlyArray<string>;
  readonly migrationTag: string | undefined;
  readonly bindings: ReadonlyArray<{ readonly type: string; readonly name: string; readonly class_name?: string }>;
  readonly assets: Record<string, Buffer>;
  readonly tags: ReadonlyArray<string>;
};

const cloudflare = {
  calls: async () => (await (await fetch(`${twinOrigin}/__control/cloudflare/calls`)).json()) as ReadonlyArray<RecordedCloudflareCall>,
  script: async (namespace: string, name: string): Promise<InspectedScript | undefined> => {
    const response = await fetch(`${twinOrigin}/__control/cloudflare/script?account=${encodeURIComponent(accountId)}&namespace=${encodeURIComponent(namespace)}&name=${encodeURIComponent(name)}`);
    if (response.status !== 200) return undefined;
    const body = (await response.json()) as Omit<InspectedScript, "assets"> & { readonly assets: Record<string, string> };
    return {
      ...body,
      assets: Object.fromEntries(Object.entries(body.assets).map(([file, encoded]) => [file, Buffer.from(encoded, "base64")])),
    };
  },
};

const artifacts = {
  calls: async () => ((await (await fetch(`${twinOrigin}/__control/artifacts/calls`)).json()) as RecordedArtifactsCalls).git,
  restCalls: async () => ((await (await fetch(`${twinOrigin}/__control/artifacts/calls`)).json()) as RecordedArtifactsCalls).rest,
  refsOf: async (name: string) =>
    ((await (await fetch(`${twinOrigin}/__control/artifacts/refs?account=${encodeURIComponent(accountId)}&namespace=${encodeURIComponent(artifactsNamespace)}&repo=${encodeURIComponent(name)}`)).json()) as { readonly refs: string }).refs,
  throttle: async (retryAfterSeconds: number | undefined) => {
    await postControl("artifacts/throttle", { retryAfterSeconds: retryAfterSeconds ?? null });
  },
  holdNextReceivePack: async () => {
    await postControl("artifacts/hold-receive-pack");
    return async () => {
      await postControl("artifacts/release-receive-pack");
    };
  },
  answeredNextReceivePack: async (): Promise<{ readonly wait: Promise<void> }> => {
    await postControl("artifacts/answered-receive-pack");
    return { wait: fetch(`${twinOrigin}/__control/artifacts/answered-receive-pack`).then(() => undefined) };
  },
};

const advanceClock = async (ms: number) =>
  (await fetch(`${clockOrigin}/__control/clock`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ advance: ms }) })).json();
const targets: SpikeTargets = { artifactsUrl: twinEndpoints.artifacts, artifactsNamespace, reposToken: Redacted.make(reposToken), cloudflareUrl: twinEndpoints.cloudflare, accountId, deployerToken: Redacted.make(deployerToken), previewsNamespace: "previews-test", pushBodyLimit, clockUrl, cloudflareWindows: [{ limit: cloudflareCalls, windowMs: cloudflareWindow }], cloudflareShare: [{ limit: cloudflareShare, windowMs: cloudflareWindow }] };
const secrets = freshSecrets();
const operator = Redacted.value(secrets.operatorToken);
const asOperator = { authorization: `Bearer ${operator}` };

const SpikeStack = Alchemy.Stack("ControlSpikes", { providers: providers(), state: Alchemy.localState() }, spikeStack(targets, secrets, false));
const { test, beforeAll, afterAll, deploy, destroy } = Test.make({ providers: providers(), dev: true, sidecar: false, stage });
const stack = beforeAll(deploy(SpikeStack));
afterAll(destroy(SpikeStack));
afterAll(Scope.close(twinScope, Exit.void));

const workerUrl = (outputs: { readonly url?: string | undefined } | undefined) => {
  if (!outputs?.url) throw new Error("Missing local workerd URL");
  return outputs.url;
};

const journeyTimeout = 300_000;

const createRepo = async (name: string) =>
  (await fetch(`${targets.artifactsUrl}/client/v4/accounts/${accountId}/artifacts/namespaces/${artifactsNamespace}/repos`, { method: "POST", headers: { authorization: `Bearer ${reposToken}`, "content-type": "application/json" }, body: JSON.stringify({ name }) })).status;

test("Work as a team: a person signs up from a sign-in link that works once and is stored nowhere as it was sent, registers a passkey and signs back in with it, on D1 in workerd, adds or removes a passkey only with one presented in the last five minutes, no org takes a name the site's own pages use, and a member holds exactly one role, which an Admin can change but never widen into two (spec/identity/index.md, \"Each role may do what its row of the permission table says, and nothing else\"; spec/identity/index.md, \"Story: Work as a team\"; spec/approvals/index.md, \"Story: Step up for anything risky\")", Effect.gen(function* () {
  const url = workerUrl(yield* stack);
  yield* Effect.promise(async () => {
    const { call, jar, device, link } = await signUpWithPasskey(url, operator, "ada@example.com");
    const passkeysOf = async (held: Jar) => (await (await call("/auth/passkey/list-user-passkeys", { jar: held })).json()) as Array<{ id: string }>;
    const removeKey = async (held: Jar, id: string) => {
      const { session, user } = (await (await call("/auth/get-session", { jar: held })).json()) as { session: { id: string }; user: { id: string } };
      return call("/auth/passkey/delete-passkey", { jar: held, headers: { "x-slop-person": user.id, "x-slop-session": session.id }, json: { id } });
    };
    const [first] = await passkeysOf(jar);
    expect([(await call("/auth/passkey/generate-register-options", { jar })).status, (await removeKey(jar, first.id)).status]).toEqual([403, 403]);
    const token = new URL(link).searchParams.get("token") ?? "";
    expect(storedWith(token)).toEqual({ files: true, withSecret: 0 });
    const created = await call("/auth/organization/create", { jar, json: { name: "Acme", slug: "acme" } });
    expect(created.status).toBe(200);
    const acme = (await created.json()) as { id: string };
    const statusOf = async (route: string, json: unknown) => (await call(route, { jar, json })).status;
    const create = (slug: string) => statusOf("/auth/organization/create", { name: "Acme", slug });
    const update = (data: unknown) => statusOf("/auth/organization/update", { organizationId: acme.id, data });
    expect([await create("acme--x"), await create("-acme"), await create("acme-"), await create("Acme"), await update({ slug: "acme--x" }), await update({ slug: "acme-co" }), await update({ name: "Acme Co" }), await update({ name: "Acme Co", slug: "acme" })]).toEqual([400, 400, 400, 400, 400, 400, 200, 200]);
    const reserved: Array<number> = [];
    for (const slug of reservedSlugs) reserved.push(await create(slug));
    expect(reserved).toEqual(reservedSlugs.map(() => 400));
    expect(await (await call("/spike/mail?email=ada%40example.com", { headers: { authorization: `Bearer ${operator}` } })).json()).toBeNull();
    const owner = { call, jar, orgId: acme.id };
    const invite = (role: unknown) => statusOf("/auth/organization/invite-member", { email: "bo@example.com", role, organizationId: acme.id });
    expect([await invite(["admin", "billing"]), await invite("admin,billing")]).toEqual([400, 400]);
    const admin = await invitedAs(url, operator, owner, "bo@example.com", "admin");
    const members = (await (await call(`/auth/organization/list-members?organizationId=${acme.id}`, { jar })).json()) as { members: Array<{ id: string; role: string; user: { email: string } }> };
    const bo = members.members.find((member) => member.user.email === "bo@example.com");
    if (!bo) throw new Error("Missing member bo@example.com");
    const asAdmin = async (role: unknown) => (await admin.call("/auth/organization/update-member-role", { jar: admin.jar, json: { memberId: bo.id, role, organizationId: acme.id } })).status;
    expect([await asAdmin(["admin", "billing"]), await asAdmin("admin,billing"), await asAdmin("developer")]).toEqual([400, 400, 200]);
    const roles = (await (await call(`/auth/organization/list-members?organizationId=${acme.id}`, { jar })).json()) as typeof members;
    expect(roles.members.map((member) => member.role).sort()).toEqual(["developer", "owner"]);
    expect((await call("/auth/sign-out", { jar, json: {} })).status).toBe(200);
    const fresh: Jar = new Map();
    const loginOptions = (await (await call("/auth/passkey/generate-authenticate-options", { jar: fresh })).json()) as { challenge: string };
    expect((await call("/auth/passkey/verify-authentication", { jar: fresh, json: { response: device.assert(loginOptions) } })).status).toBe(200);
    const phone = new Authenticator(url);
    const phoneOptions = (await (await call("/auth/passkey/generate-register-options", { jar: fresh })).json()) as { challenge: string };
    expect((await call("/auth/passkey/verify-registration", { jar: fresh, json: { response: phone.register(phoneOptions), name: "iPhone" } })).status).toBe(200);
    const held = await passkeysOf(fresh);
    expect(held.length).toBe(2);
    const phoneKey = held.find((key) => key.id !== first.id);
    if (!phoneKey) throw new Error("Missing phone passkey");
    const changes = async (session: Jar) => [(await call("/auth/passkey/generate-register-options", { jar: session })).status, (await removeKey(session, phoneKey.id)).status];
    await advanceClock(4.5 * 60_000);
    expect((await call("/auth/passkey/generate-register-options", { jar: fresh })).status).toBe(200);
    await advanceClock(60_000);
    expect(await changes(fresh)).toEqual([403, 403]);
    const again: Jar = new Map();
    const againOptions = (await (await call("/auth/passkey/generate-authenticate-options", { jar: again })).json()) as { challenge: string };
    expect((await call("/auth/passkey/verify-authentication", { jar: again, json: { response: device.assert(againOptions) } })).status).toBe(200);
    expect((await call("/auth/passkey/delete-passkey", { jar: again, json: { id: phoneKey.id } })).status).toBe(403);
    expect((await removeKey(again, phoneKey.id)).status).toBe(200);
    expect((await removeKey(again, first.id)).status).toBe(409);
    expect((await passkeysOf(again)).map((key) => key.id)).toEqual([first.id]);
    const session = (await (await call("/auth/get-session", { jar: fresh })).json()) as { user: { email: string } };
    const orgs = (await (await call("/auth/organization/list", { jar: fresh })).json()) as Array<{ name: string; slug: string }>;
    expect({ email: session.user.email, orgs: orgs.map((org) => `${org.name} ${org.slug}`) }).toEqual({ email: "ada@example.com", orgs: ["Acme Co acme"] });
  });
}), { timeout: journeyTimeout });

test("Connect the agent I already use: an MCP client discovers, registers itself, gets a token for /mcp and has its notifications accepted; the CLI gets one by device code, which D1 never holds as it was issued (spec/handoff/index.md, \"Story: Connect the agent I already use\")", Effect.gen(function* () {
  const url = workerUrl(yield* stack);
  yield* Effect.promise(async () => {
    const { call, jar } = await signUpWithPasskey(url, operator, "grace@example.com");
    const resource = `${url}/mcp`;
    const listTools = { jsonrpc: "2.0", id: 1, method: "tools/list" };

    const challenge = await call("/mcp", { json: listTools });
    expect(challenge.status).toBe(401);
    const resourceMetadataUrl = challenge.headers.get("www-authenticate")?.match(/resource_metadata="([^"]+)"/)?.[1];
    if (!resourceMetadataUrl) throw new Error("Missing resource metadata URL");
    const resourceMetadata = (await (await call(resourceMetadataUrl)).json()) as { resource: string; authorization_servers: string[] };
    expect(resourceMetadata).toMatchObject({ resource, authorization_servers: [`${url}/auth`] });
    const issuer = new URL(resourceMetadata.authorization_servers[0]);
    const metadataResponse = await call(`/.well-known/oauth-authorization-server${issuer.pathname}`);
    expect(metadataResponse.status).toBe(200);
    const metadata = (await metadataResponse.json()) as { issuer: string; registration_endpoint: string; authorization_endpoint: string; token_endpoint: string; code_challenge_methods_supported: string[] };
    expect(metadata).toMatchObject({ issuer: issuer.href.replace(/\/$/, ""), code_challenge_methods_supported: expect.arrayContaining(["S256"]) });

    const redirectUri = "http://127.0.0.1:33418/callback";
    const registration = await call(metadata.registration_endpoint, { json: { client_name: "Claude Code", redirect_uris: [redirectUri], token_endpoint_auth_method: "none", grant_types: ["authorization_code", "refresh_token"], response_types: ["code"] } });
    expect(registration.status).toBe(201);
    const claude = (await registration.json()) as { client_id: string };

    const { verifier, challenge: codeChallenge } = pkce();
    const authorize = new URL(metadata.authorization_endpoint);
    for (const [name, value] of Object.entries({ response_type: "code", client_id: claude.client_id, redirect_uri: redirectUri, scope: "openid offline_access mcp", state: "s1", code_challenge: codeChallenge, code_challenge_method: "S256", resource })) authorize.searchParams.set(name, value);
    const toConsent = (await (await call(authorize.href, { jar })).json()) as { redirect: boolean; url: string };
    const consentPage = new URL(toConsent.url, url);
    expect(consentPage.pathname).toBe("/signin/consent");
    const consent = (await (await call("/auth/oauth2/consent", { jar, json: { accept: true, oauth_query: consentPage.search.slice(1) } })).json()) as { url: string };
    const code = new URL(consent.url).searchParams.get("code") ?? "";
    const tokenResponse = await call(metadata.token_endpoint, { form: { grant_type: "authorization_code", code, redirect_uri: redirectUri, client_id: claude.client_id, code_verifier: verifier, resource } });
    expect(tokenResponse.status).toBe(200);
    const claudeToken = (await tokenResponse.json()) as { access_token: string; token_type: string };
    const tools = await call("/mcp", { json: listTools, headers: { authorization: `Bearer ${claudeToken.access_token}` } });
    expect({ status: tools.status, body: await tools.json() }).toEqual({ status: 200, body: { jsonrpc: "2.0", id: 1, result: { tools: [] } } });

    const agentToken = await deviceToken(url, call, jar);
    expect((await call("/mcp", { json: listTools, headers: { authorization: `Bearer ${agentToken}` } })).status).toBe(200);
    const send = async (body: string) => {
      const answer = await call("/mcp", { method: "POST", body, headers: { authorization: `Bearer ${agentToken}`, "content-type": "application/json" } });
      return { status: answer.status, body: await answer.text() };
    };
    const accepted = await Promise.all([{ jsonrpc: "2.0", method: "notifications/initialized" }, { jsonrpc: "2.0", id: "s1", result: {} }].map((message) => send(JSON.stringify(message))));
    expect(accepted).toEqual([{ status: 202, body: "" }, { status: 202, body: "" }]);
    const malformed = await Promise.all(["{ not json", JSON.stringify({ jsonrpc: "2.0", id: 2 }), JSON.stringify({ id: 3, method: "tools/list" })].map(async (body) => {
      const answer = await send(body);
      return { status: answer.status, body: JSON.parse(answer.body) };
    }));
    expect(malformed).toMatchObject([-32700, -32600, -32600].map((code) => ({ status: 400, body: { jsonrpc: "2.0", id: null, error: { code } } })));
  });
}), { timeout: journeyTimeout });

test("Connect the agent I already use: one address may ask for only so many sign-in links, client registrations and device codes, and past that is refused with no link sent, while another address is still answered (spec/handoff/index.md, \"Story: Connect the agent I already use\"; spec/identity/index.md, \"Story: Work as a team\")", Effect.gen(function* () {
  const url = workerUrl(yield* stack);
  yield* Effect.promise(async () => {
    const flood = client(url, clientAddress());
    const other = client(url, clientAddress());
    const registration = { client_name: "flood", redirect_uris: ["http://127.0.0.1:33418/callback"], token_endpoint_auth_method: "none", grant_types: ["urn:ietf:params:oauth:grant-type:device_code"], response_types: [] };
    const askLink = (call: typeof flood, email: string) => call("/auth/sign-in/magic-link", { json: { email, callbackURL: "/" } });
    const register = (call: typeof flood) => call("/auth/oauth2/register", { json: registration });
    const statuses = async (times: number, send: () => Promise<Response>) => {
      const seen: Array<number> = [];
      for (let n = 0; n < times; n++) seen.push((await send()).status);
      return seen;
    };
    const letterFor = async (email: string) => (await other(`/spike/mail?email=${encodeURIComponent(email)}`, { headers: asOperator })).json();

    const links = signInLimits["/sign-in/magic-link"].max;
    expect(await statuses(links, () => askLink(flood, "victim@example.com"))).toEqual(Array(links).fill(200));
    expect([(await askLink(flood, "unsent@example.com")).status, await letterFor("unsent@example.com")]).toEqual([429, null]);
    expect((await askLink(other, "victim@example.com")).status).toBe(200);

    const clients = signInLimits["/oauth2/register"].max;
    const registered = (await (await register(other)).json()) as { client_id: string };
    expect(await statuses(clients, () => register(flood))).toEqual(Array(clients).fill(201));
    expect([(await register(flood)).status, (await register(other)).status]).toEqual([429, 201]);

    const codes = signInLimits["/device/code"].max;
    const askCode = (call: typeof flood) => call("/auth/device/code", { form: { client_id: registered.client_id, scope: "openid mcp", resource: `${url}/mcp` } });
    expect(await statuses(codes, () => askCode(flood))).toEqual(Array(codes).fill(200));
    expect([(await askCode(flood)).status, (await askCode(other)).status]).toEqual([429, 200]);
  });
}), { timeout: journeyTimeout });

test("Preview every change: the platform uploads a tenant Worker with assets of any size, byte for byte, and a Durable Object class to the dispatch namespace, and uploads it again on the next push; a Billing member's agent may not preview (spec/hosting/index.md, \"Story: Preview every change\")", Effect.gen(function* () {
  const url = workerUrl(yield* stack);
  yield* Effect.promise(async () => {
    const launch = { VC_SPIKE_PREVIEW: "1", VC_SPIKE_STAGE: "pr-42", CLOUDFLARE_ACCOUNT_ID: accountId, CLOUDFLARE_API_TOKEN: randomBytes(24).toString("hex"), ARTIFACTS_TOKEN: reposToken, CF_DEPLOYER_TOKEN: deployerToken };
    expect(liveTargets({})).toBeUndefined();
    for (const VC_SPIKE_STAGE of [undefined, "", "production", "staging"]) expect(() => liveTargets({ ...launch, VC_SPIKE_STAGE })).toThrow("VC_SPIKE_STAGE");
    expect(() => liveTargets({ ...launch, ARTIFACTS_TOKEN: " " })).toThrow("ARTIFACTS_TOKEN");
    for (const replacement of [{ ARTIFACTS_TOKEN: deployerToken }, { CLOUDFLARE_API_TOKEN: deployerToken }, { CLOUDFLARE_API_TOKEN: reposToken }]) {
      expect(() => liveTargets({ ...launch, ...replacement })).toThrow("separate tokens");
    }
    expect(liveTargets(launch)).toMatchObject({ stage: "pr-42", previewsNamespace: "previews-pr-42", artifactsNamespace: "vc-spike-pr-42" });
    const [hopper, outsider] = await Promise.all([memberWithAgent(url, operator, "hopper@example.com", "hooli"), memberWithAgent(url, operator, "mallory@example.com", "evilcorp")]);
    const biller = await invitedAs(url, operator, hopper, "bertha@example.com", "billing");
    const preview = (token: string | undefined, json: unknown) => hopper.call("/spike/preview", { json, headers: token ? { authorization: `Bearer ${token}` } : {} });

    expect((await preview(undefined, { org: "hooli", project: "shop", thread: "7" })).status).toBe(401);
    expect((await preview(outsider.token, { org: "hooli", project: "shop", thread: "7" })).status).toBe(404);
    expect((await preview(biller.token, { org: "hooli", project: "shop", thread: "7" })).status).toBe(403);
    expect((await Promise.all([{ org: "hooli", project: "../../x", thread: "7" }, { org: "hooli", project: "shop", thread: "7/../../x" }, { org: "hooli", project: "shop" }, { org: "hooli", project: "shop--x", thread: "7" }, { org: "hooli", project: "p".repeat(40), thread: "7".repeat(40) }].map(async (json) => (await preview(hopper.token, json)).status)))).toEqual([400, 400, 400, 400, 400]);

    const first = await preview(hopper.token, { org: "hooli", project: "shop", thread: "7" });
    expect({ status: first.status, body: await first.json() }).toMatchObject({ status: 200, body: { ok: true, result: { id: "hooli--shop--t7", has_assets: true } } });
    const uploaded = await cloudflare.script("previews-test", "hooli--shop--t7");
    expect({ classes: uploaded?.classes, migrationTag: uploaded?.migrationTag, bindings: uploaded?.bindings, assets: uploaded?.assets, tags: uploaded?.tags }).toEqual({
      classes: ["TenantState"],
      migrationTag: "v1",
      bindings: [{ type: "durable_object_namespace", name: "STATE", class_name: "TenantState" }, { type: "assets", name: "ASSETS" }],
      assets: Object.fromEntries(Object.entries(tenant.assets).map(([file, body]) => [file, Buffer.from(body)])),
      tags: ["org:hooli", "project:shop", "thread:7"],
    });
    expect((await preview(hopper.token, { org: "hooli", project: "shop", thread: "8" })).status).toBe(200);
    const again = await preview(hopper.token, { org: "hooli", project: "shop", thread: "7" });
    expect({ status: again.status, body: await again.json() }).toMatchObject({ status: 200, body: { ok: true, result: { id: "hooli--shop--t7" } } });
    expect((await cloudflare.script("previews-test", "hooli--shop--t7"))?.migrationTag).toBe("v1");
    const longest = await preview(hopper.token, { org: "hooli", project: "p".repeat(40), thread: "7".repeat(13) });
    expect({ status: longest.status, body: await longest.json() }).toMatchObject({ status: 200, body: { ok: true, result: { id: `hooli--${"p".repeat(40)}--t${"7".repeat(13)}` } } });
    expect((await cloudflare.calls()).map((recorded) => `${recorded.method} ${recorded.path.split("/").slice(-2).join("/")} ${recorded.status}`)).toEqual([
      "GET scripts/hooli--shop--t7 404",
      "POST hooli--shop--t7/assets-upload-session 200",
      "POST assets/upload 201",
      "PUT scripts/hooli--shop--t7 200",
      "GET scripts/hooli--shop--t8 404",
      "POST hooli--shop--t8/assets-upload-session 200",
      "PUT scripts/hooli--shop--t8 200",
      "GET scripts/hooli--shop--t7 200",
      "POST hooli--shop--t7/assets-upload-session 200",
      "PUT scripts/hooli--shop--t7 200",
      `GET scripts/hooli--${"p".repeat(40)}--t${"7".repeat(13)} 404`,
      `POST hooli--${"p".repeat(40)}--t${"7".repeat(13)}/assets-upload-session 200`,
      `PUT scripts/hooli--${"p".repeat(40)}--t${"7".repeat(13)} 200`,
    ]);
    const scriptUrl = `${targets.cloudflareUrl}/client/v4/accounts/${accountId}/workers/dispatch/namespaces/previews-test/scripts/hooli--shop--t7`;
    expect(await removeSpikeResource(scriptUrl, deployerToken)).toBe("accepted");
    expect(await cloudflare.script("previews-test", "hooli--shop--t7")).toBeUndefined();
    expect(await removeSpikeResource(scriptUrl, deployerToken)).toBe("HTTP 404");
  });
}), { timeout: journeyTimeout });

test("Start a project from a prompt: a member's push through the git edge reaches the repository and delivers repo.pushed once, even when the pusher hangs up before the report, or before Artifacts answers as far as local workerd can tell; a new thread branch at a commit already pushed is a push of its own; a push records only the commands its report answers ok, and one naming a ref twice, or carrying any line but a shallow or a plain ref update before its pack, such as a push certificate, or that does not ask for report-status, gets 400 before Artifacts sees it; a request to any path but info/refs and the two git services, such as git-receive-pack with a trailing or doubled slash or an encoded dash, gets 404 before Artifacts sees it; a push over the body limit gets 413 even when Artifacts answers before reading it, and takes the direct path; a Billing member's agent can clone it but not push, take a repository token or report a push; a token granted without the agent scope can neither push nor take a repository token; another org's agent can neither read nor write it, nor take the org's slug, which is never renamed or freed; members' clones reuse the edge's Artifacts token and a member's repository token is reused while it has 5 minutes left, instead of calling Cloudflare each time; once Cloudflare answers 429, every call waits out its Retry-After with 503 and Cloudflare sees none until then; one org, or one person across their orgs, may spend only its share of the account's Cloudflare calls in a window, so another org's calls still go through, and once the account's calls for the window are spent, whatever needs one more gets 503 with Retry-After and Cloudflare sees none, and a call held back by several allowances at once names the one that frees last, with its Retry-After (spec/projects/index.md, \"Story: Start a project from a prompt\")", Effect.gen(function* () {
  const url = workerUrl(yield* stack);
  yield* Effect.promise(async () => {
    const [owner, other] = await Promise.all([memberWithAgent(url, operator, "margaret@example.com", "globex"), memberWithAgent(url, operator, "linus@example.com", "initech")]);
    const [developer, biller] = await Promise.all([invitedAs(url, operator, owner, "dennis@example.com", "developer"), invitedAs(url, operator, owner, "bill@example.com", "billing")]);
    const call = client(url);
    const as = (token: string) => ({ authorization: `Bearer ${token}` });
    expect([await createRepo("globex--shop"), await createRepo("initech--shop"), await createRepo("globex--x--y")]).toEqual([200, 200, 200]);

    await workTree(async ({ dir, git, pack }) => {
      const edge = (org: string) => `${url}/git/${org}/shop.git`;
      writeFileSync(path.join(dir, "README.md"), "shop\n");
      await git("add", ".");
      await git("commit", "--quiet", "-m", "first");
      const first = (await git("rev-parse", "HEAD")).stdout.trim();

      expect((await git("ls-remote", edge("globex"))).status).not.toBe(0);
      expect(await git("push", withPassword(edge("globex"), owner.token), "HEAD:refs/heads/t1")).toMatchObject({ status: 0 });
      expect(await artifacts.refsOf("globex--shop")).toBe(`refs/heads/t1 ${first}`);

      const identityOnly = await deviceToken(url, owner.call, owner.jar, "openid profile");
      const unscoped = [
        (await git("push", withPassword(edge("globex"), identityOnly), "HEAD:refs/heads/t8")).status === 0,
        (await call("/spike/repo-token", { json: { org: "globex", project: "shop" }, headers: as(identityOnly) })).status,
      ];
      expect(unscoped).toEqual([false, 403]);
      expect(await artifacts.refsOf("globex--shop")).toBe(`refs/heads/t1 ${first}`);

      const freeing = [
        await owner.call("/auth/organization/update", { jar: owner.jar, json: { organizationId: owner.orgId, data: { slug: "globex-co" } } }),
        await owner.call("/auth/organization/delete", { jar: owner.jar, json: { organizationId: owner.orgId } }),
        await other.call("/auth/organization/create", { jar: other.jar, json: { name: "globex", slug: "globex" } }),
      ];
      expect(freeing.map((response) => response.status)).toEqual([400, 404, 400]);

      const intruding = [
        await git("ls-remote", withPassword(edge("globex"), other.token)),
        await git("push", withPassword(edge("globex"), other.token), "HEAD:refs/heads/t9"),
        await git("ls-remote", withPassword(`${url}/git/globex/x--y.git`, owner.token)),
        await git("push", withPassword(`${url}/git/globex/x--y.git`, owner.token), "HEAD:refs/heads/t9"),
      ];
      expect(intruding.map((result) => ({ status: result.status === 0, notFound: result.stderr.includes("not found") || result.stderr.includes("404") }))).toEqual(Array(4).fill({ status: false, notFound: true }));
      expect(await artifacts.refsOf("globex--x--y")).toBe("");
      expect(await artifacts.refsOf("globex--shop")).toBe(`refs/heads/t1 ${first}`);
      expect(await git("push", withPassword(edge("initech"), other.token), "HEAD:refs/heads/t1")).toMatchObject({ status: 0 });

      const billing = [await git("ls-remote", withPassword(edge("globex"), biller.token)), await git("push", withPassword(edge("globex"), biller.token), "HEAD:refs/heads/t9")];
      expect(billing.map((result) => ({ status: result.status === 0, refs: result.stdout.trim(), forbidden: result.stderr.includes("403") }))).toEqual([{ status: true, refs: `${first}\trefs/heads/t1`, forbidden: false }, { status: false, refs: "", forbidden: true }]);
      const restBeforeClones = (await artifacts.restCalls()).length;
      const clones = await Promise.all([owner, developer, biller].map(async (member) => (await git("ls-remote", withPassword(edge("globex"), member.token))).stdout.trim()));
      expect({ clones, rest: (await artifacts.restCalls()).length - restBeforeClones }).toEqual({ clones: Array(3).fill(`${first}\trefs/heads/t1`), rest: 0 });
      expect(await git("push", withPassword(edge("globex"), developer.token), "HEAD:refs/heads/t7")).toMatchObject({ status: 0 });
      expect(await artifacts.refsOf("globex--shop")).toBe([`refs/heads/t1 ${first}`, `refs/heads/t7 ${first}`].join("\n"));

      const commit = async (file: string, body: string | Buffer) => {
        writeFileSync(path.join(dir, file), body);
        await git("add", ".");
        await git("commit", "--quiet", "-m", file);
        return (await git("rev-parse", "HEAD")).stdout.trim();
      };
      const ledger = async () => (await (await call("/spike/pushes", { headers: asOperator })).json()) as Array<{ readonly thread: string; readonly sha: string }>;
      const mid = await commit("mid.bin", randomBytes(pushBodyLimit / 2));
      expect(await git("push", withPassword(edge("globex"), owner.token), "HEAD:refs/heads/t3")).toMatchObject({ status: 0 });
      expect((await ledger()).map((pushed) => pushed.sha)).toContain(mid);

      const hungUp = await commit("hung-up.txt", "the pusher hangs up before the report\n");
      const receivePack = await fetch(`${edge("globex")}/git-receive-pack`, {
        method: "POST",
        headers: { ...as(owner.token), "content-type": "application/x-git-receive-pack-request" },
        body: Buffer.concat([pktLine(`${"0".repeat(40)} ${hungUp} refs/heads/t4\0report-status side-band-64k\n`), Buffer.from("0000"), pack([hungUp, `^${mid}`])]),
      });
      expect(receivePack.status).toBe(200);
      await receivePack.body?.cancel();
      await eventually(async () => expect((await ledger()).map((pushed) => pushed.sha)).toContain(hungUp));

      const unanswered = await commit("unanswered.txt", "the pusher hangs up before Artifacts answers\n");
      const answer = await artifacts.holdNextReceivePack();
      const hangUp = new AbortController();
      const abandoned = fetch(`${edge("globex")}/git-receive-pack`, {
        method: "POST",
        headers: { ...as(owner.token), "content-type": "application/x-git-receive-pack-request" },
        body: Buffer.concat([pktLine(`${"0".repeat(40)} ${unanswered} refs/heads/t5\0report-status side-band-64k\n`), Buffer.from("0000"), pack([unanswered, `^${hungUp}`])]),
        signal: hangUp.signal,
      }).then(() => "answered", () => "hung up");
      await eventually(async () => expect(await artifacts.refsOf("globex--shop")).toContain(`refs/heads/t5 ${unanswered}`));
      hangUp.abort();
      expect(await abandoned).toBe("hung up");
      await answer();
      await eventually(async () => expect((await ledger()).map((pushed) => pushed.sha)).toContain(unanswered));

      const twice = await commit("twice.txt", "one push names refs/heads/t10 twice\n");
      const rawPush = (commands: ReadonlyArray<string>, revs: ReadonlyArray<string>) =>
        fetch(`${edge("globex")}/git-receive-pack`, {
          method: "POST",
          headers: { ...as(owner.token), "content-type": "application/x-git-receive-pack-request" },
          body: Buffer.concat([...commands.map((command, at) => pktLine(at === 0 ? `${command}\0report-status side-band-64k\n` : `${command}\n`)), Buffer.from("0000"), pack(revs)]),
        });
      const receivePacks = async () => (await artifacts.calls()).filter((sent) => sent.path.endsWith("/git-receive-pack")).length;
      const upstreamBefore = await receivePacks();
      const namedTwice = await rawPush([`${"0".repeat(40)} ${unanswered} refs/heads/t10`, `${"0".repeat(40)} ${twice} refs/heads/t10`], [twice, `^${hungUp}`]);
      expect({ status: namedTwice.status, upstream: (await receivePacks()) - upstreamBefore, refs: (await artifacts.refsOf("globex--shop")).includes("refs/heads/t10") }).toEqual({ status: 400, upstream: 0, refs: false });
      const halfRefused = await rawPush([`${twice} ${twice} refs/heads/t1`, `${"0".repeat(40)} ${twice} refs/heads/t10`], [twice, `^${unanswered}`]);
      const halfReport = Buffer.from(await halfRefused.arrayBuffer()).toString();
      expect({ status: halfRefused.status, refused: halfReport.includes("ng refs/heads/t1 "), accepted: halfReport.includes("ok refs/heads/t10") }).toEqual({ status: 200, refused: true, accepted: true });
      expect((await ledger()).filter((pushed) => pushed.sha === twice || pushed.sha === unanswered).map((pushed) => `${pushed.thread} ${pushed.sha}`)).toEqual([`t5 ${unanswered}`, `t10 ${twice}`]);
      const certified = await commit("certified.txt", "a push certificate hides its real command from the edge\n");
      const forged = "f".repeat(40);
      const beforeCert = await receivePacks();
      const withCert = await fetch(`${edge("globex")}/git-receive-pack`, {
        method: "POST",
        headers: { ...as(owner.token), "content-type": "application/x-git-receive-pack-request" },
        body: Buffer.concat([
          pktLine("push-cert\0report-status side-band-64k\n"),
          pktLine(`${twice} ${forged} refs/heads/t10\n`),
          pktLine("\n"),
          pktLine(`${twice} \0`),
          pktLine(`${certified} refs/heads/t10\n`),
          pktLine("push-cert-end\n"),
          Buffer.from("0000"),
          pack([certified, `^${twice}`]),
        ]),
      });
      await withCert.arrayBuffer();
      expect({ status: withCert.status, upstream: (await receivePacks()) - beforeCert, t10: (await artifacts.refsOf("globex--shop")).includes(`refs/heads/t10 ${twice}`), forged: (await ledger()).some((pushed) => pushed.sha === forged || pushed.sha === certified) }).toEqual({ status: 400, upstream: 0, t10: true, forged: false });

      const unreported = await commit("unreported.txt", "a push that asks for no report would move a ref the ledger never hears of\n");
      const beforeUnreported = await receivePacks();
      const unreportedPushes = await Promise.all(
        [["t12", "\0agent=x"], ["t13", ""], ["t14", "\0ofs-delta side-band-64k"]].map(async ([thread, capabilities]) => {
          const response = await fetch(`${edge("globex")}/git-receive-pack`, {
            method: "POST",
            headers: { ...as(owner.token), "content-type": "application/x-git-receive-pack-request" },
            body: Buffer.concat([pktLine(`${"0".repeat(40)} ${unreported} refs/heads/${thread}${capabilities}\n`), Buffer.from("0000"), pack([unreported, `^${twice}`])]),
          });
          await response.arrayBuffer();
          return response.status;
        }),
      );
      const currentRefs = await artifacts.refsOf("globex--shop");
      expect({ statuses: unreportedPushes, upstream: (await receivePacks()) - beforeUnreported, refs: ["t12", "t13", "t14"].filter((thread) => currentRefs.includes(`refs/heads/${thread}`)), ledger: (await ledger()).some((pushed) => pushed.sha === unreported) }).toEqual({ statuses: [400, 400, 400], upstream: 0, refs: [], ledger: false });

      const aliased = await commit("aliased.txt", "a push sent to a path git-receive-pack only resembles\n");
      const beforeAliases = (await artifacts.calls()).length;
      const aliasBody = () => Buffer.concat([pktLine(`${"0".repeat(40)} ${aliased} refs/heads/t11\0report-status\n`), pktLine(`${"0".repeat(40)} ${aliased} refs/heads/t11\n`), Buffer.from("0000"), pack([aliased, `^${twice}`])]);
      const aliases = await Promise.all([
        ...["/git-receive-pack/", "//git-receive-pack", "/git%2Dreceive-pack"].map((rest) =>
          fetch(`${edge("globex")}${rest}?service=git-receive-pack`, { method: "POST", headers: { ...as(developer.token), "content-type": "application/x-git-receive-pack-request" }, body: aliasBody() }),
        ),
        ...["/info/refs/", "//info/refs", "/info%2Frefs", "/git-receive-pack"].map((rest) => fetch(`${edge("globex")}${rest}?service=git-receive-pack`, { headers: as(developer.token) })),
      ]);
      await Promise.all(aliases.map((response) => response.arrayBuffer()));
      expect({ statuses: aliases.map((response) => response.status), upstream: (await artifacts.calls()).length - beforeAliases, t11: (await artifacts.refsOf("globex--shop")).includes("refs/heads/t11"), ledger: (await ledger()).some((pushed) => pushed.sha === aliased) }).toEqual({ statuses: Array(7).fill(404), upstream: 0, t11: false, ledger: false });

      const big = await commit("big.bin", randomBytes(2 * pushBodyLimit));
      const overLimit = Buffer.concat([pktLine(`${"0".repeat(40)} ${big} refs/heads/t6\0report-status side-band-64k\n`), Buffer.from("0000"), pack([big, `^${unanswered}`])]);
      expect(overLimit.byteLength).toBeGreaterThan(pushBodyLimit);
      const { wait: answeredBeforeTheRest } = await artifacts.answeredNextReceivePack();
      expect(await postInTwoParts(`${edge("globex")}/git-receive-pack`, { ...as(owner.token), "content-type": "application/x-git-receive-pack-request" }, overLimit, 65_536, answeredBeforeTheRest)).toBe(413);
      const refused = await git("-c", `http.postBuffer=${8 * pushBodyLimit}`, "push", withPassword(edge("globex"), owner.token), "HEAD:refs/heads/t2");
      expect(refused.status).not.toBe(0);
      expect(refused.stderr).toContain("413");
      expect(await artifacts.refsOf("globex--shop")).toBe([`refs/heads/t1 ${first}`, `refs/heads/t10 ${twice}`, `refs/heads/t3 ${mid}`, `refs/heads/t4 ${hungUp}`, `refs/heads/t5 ${unanswered}`, `refs/heads/t7 ${first}`].join("\n"));

      const repoToken = (token: string, json: unknown) => call("/spike/repo-token", { json, headers: as(token) });
      expect((await Promise.all([repoToken(other.token, { org: "globex", project: "shop" }), repoToken(biller.token, { org: "globex", project: "shop" }), repoToken(owner.token, { org: "globex", project: "nothing" }), repoToken(owner.token, { org: "..", project: "shop" }), repoToken(owner.token, { org: "globex", project: "x--y" }), repoToken(owner.token, { org: "globex-", project: "-x--y" })])).map((response) => response.status)).toEqual([404, 403, 404, 400, 400, 400]);
      const direct = (await (await repoToken(owner.token, { org: "globex", project: "shop" })).json()) as { remote: string; token: string };
      expect((await git("push", withPassword(direct.remote, direct.token), "HEAD:refs/heads/t2")).status).toBe(0);

      const report = { org: "globex", project: "shop", ref: "refs/heads/t2", sha: big };
      const reported = await Promise.all([report, report].map(async (json) => (await call("/spike/pushed", { json, headers: as(owner.token) })).json()));
      expect(reported.map((answer) => (answer as { delivered: boolean }).delivered).sort()).toEqual([false, true]);
      expect(await (await call("/spike/pushed", { json: { org: "globex", project: "shop", ref: "refs/heads/t7", sha: first }, headers: as(developer.token) })).json()).toEqual({ delivered: false });
      const statuses = await Promise.all([
        call("/spike/pushed", { json: { ...report, sha: first }, headers: as(owner.token) }),
        call("/spike/pushed", { json: report, headers: as(other.token) }),
        call("/spike/pushed", { json: report, headers: as(biller.token) }),
        call("/spike/pushed", { json: report }),
        ...["x:not-a-token", "abcde", "abc==", "x"].map((credential) => call("/spike/pushed", { json: report, headers: { authorization: `Basic ${credential === "x:not-a-token" ? btoa(credential) : credential}` } })),
        call("/spike/pushes"),
        call("/spike/mail?email=margaret%40example.com"),
        call("/spike/pushes", { headers: as(owner.token) }),
      ]);
      expect(statuses.map((response) => response.status)).toEqual([409, 404, 403, 401, 401, 401, 401, 401, 401, 401, 401]);

      expect(await (await call("/spike/pushes", { headers: asOperator })).json()).toEqual([
        { id: `repo:globex/shop:refs/heads/t1:${first}`, org: "globex", project: "shop", thread: "t1", sha: first, via: "edge" },
        { id: `repo:initech/shop:refs/heads/t1:${first}`, org: "initech", project: "shop", thread: "t1", sha: first, via: "edge" },
        { id: `repo:globex/shop:refs/heads/t7:${first}`, org: "globex", project: "shop", thread: "t7", sha: first, via: "edge" },
        { id: `repo:globex/shop:refs/heads/t3:${mid}`, org: "globex", project: "shop", thread: "t3", sha: mid, via: "edge" },
        { id: `repo:globex/shop:refs/heads/t4:${hungUp}`, org: "globex", project: "shop", thread: "t4", sha: hungUp, via: "edge" },
        { id: `repo:globex/shop:refs/heads/t5:${unanswered}`, org: "globex", project: "shop", thread: "t5", sha: unanswered, via: "edge" },
        { id: `repo:globex/shop:refs/heads/t10:${twice}`, org: "globex", project: "shop", thread: "t10", sha: twice, via: "edge" },
        { id: `repo:globex/shop:refs/heads/t2:${big}`, org: "globex", project: "shop", thread: "t2", sha: big, via: "direct" },
      ]);

      const restSoFar = async () => (await artifacts.restCalls()).length + (await cloudflare.calls()).length;
      const confirmFirst = () => call("/spike/pushed", { json: { org: "globex", project: "shop", ref: "refs/heads/t1", sha: first }, headers: as(owner.token) });
      const developerToken = () => repoToken(developer.token, { org: "globex", project: "shop" });
      const preview = (token: string, org: string) => call("/spike/preview", { json: { org, project: "shop", thread: "t1" }, headers: as(token) });
      let ghosts = 0;
      const cloneMissing = (token: string, org: string) => call(`/git/${org}/ghost-${ghosts++}.git/info/refs?service=git-upload-pack`, { headers: { authorization: `Basic ${btoa(`x:${token}`)}` } });
      const allowanceOf = async (response: Response) => ((await response.json()) as { readonly allowance?: string }).allowance;
      const spendAs = async (token: string, org: string, before?: number, left = cloudflareCalls): Promise<{ readonly status: number; readonly allowance: string | undefined; readonly spent: number }> => {
        const start = before ?? (await restSoFar());
        const answered = await cloneMissing(token, org);
        if (answered.status !== 404 || left === 0) return { status: answered.status, allowance: await allowanceOf(answered), spent: (await restSoFar()) - start };
        await answered.arrayBuffer();
        return spendAs(token, org, start, left - 1);
      };

      const thirdOwner = await memberWithAgent(url, operator, "ken@example.com", "umbrella");
      expect((await owner.call("/auth/organization/create", { jar: owner.jar, json: { name: "globex-labs", slug: "globex-labs" } })).status).toBe(200);
      expect((await confirmFirst()).status).toBe(200);
      await artifacts.throttle(30);
      const restBeforeThrottle = await restSoFar();
      const throttled = await cloneMissing(owner.token, "globex");
      const heldBack = await Promise.all([developerToken(), preview(owner.token, "globex"), confirmFirst()]);
      await artifacts.throttle(undefined);
      expect({ status: throttled.status, retryAfter: throttled.headers.get("retry-after"), then: heldBack.map((response) => response.status), rest: (await restSoFar()) - restBeforeThrottle }).toEqual({ status: 503, retryAfter: "30", then: [503, 503, 200], rest: 1 });
      await advanceClock(30_000);
      const restBeforeTokens = await restSoFar();
      const tokens = [await developerToken(), await developerToken(), await developerToken()];
      const held = await Promise.all(tokens.map(async (response) => ((await response.json()) as { readonly token: string }).token));
      expect({ tokens: new Set(held).size, rest: (await restSoFar()) - restBeforeTokens }).toEqual({ tokens: 1, rest: 1 });

      const clockNow = async () => ((await (await fetch(`${clockUrl}/now`)).json()) as { readonly now: number }).now;
      const now = await clockNow();
      await advanceClock(cloudflareWindow - (now % cloudflareWindow));
      const restAtWindow = await restSoFar();
      const ownerInGlobex = await spendAs(owner.token, "globex");
      const orgWindowEnd = now - (now % cloudflareWindow) + 2 * cloudflareWindow;
      const secondsLeftAt = (at: number) => Math.ceil((orgWindowEnd - at) / 1000);
      const waitOf = async (response: Response) => ({ status: response.status, allowance: await allowanceOf(response), retryAfter: Number(response.headers.get("retry-after")) });
      await artifacts.throttle(30);
      const restBeforeHold = await restSoFar();
      const holding = await cloneMissing(other.token, "initech");
      const heldFrom = await clockNow();
      const spentOrgBehindHold = await cloneMissing(developer.token, "globex");
      const heldTo = await clockNow();
      await artifacts.throttle(undefined);
      const behindHold = await waitOf(spentOrgBehindHold);
      expect({ holding: await waitOf(holding), behindHold: { status: behindHold.status, allowance: behindHold.allowance, untilOrgWindowEnds: behindHold.retryAfter >= secondsLeftAt(heldTo) && behindHold.retryAfter <= secondsLeftAt(heldFrom) }, rest: (await restSoFar()) - restBeforeHold }).toEqual({
        holding: { status: 503, allowance: "account", retryAfter: 30 },
        behindHold: { status: 503, allowance: "org", untilOrgWindowEnds: true },
        rest: 1,
      });
      await advanceClock(30_000);
      const developerInGlobex = await spendAs(developer.token, "globex");
      const ownerInAnotherOrg = await spendAs(owner.token, "globex-labs");
      const otherOrgToken = (await repoToken(other.token, { org: "initech", project: "shop" })).status;
      const otherOrg = await spendAs(other.token, "initech");
      const thirdOrg = await spendAs(thirdOwner.token, "umbrella");
      expect({ ownerInGlobex, developerInGlobex, ownerInAnotherOrg, otherOrgToken, otherOrg, thirdOrg, rest: (await restSoFar()) - restAtWindow }).toEqual({
        ownerInGlobex: { status: 503, allowance: "org", spent: cloudflareShare },
        developerInGlobex: { status: 503, allowance: "org", spent: 0 },
        ownerInAnotherOrg: { status: 503, allowance: "person", spent: 0 },
        otherOrgToken: 200,
        otherOrg: { status: 503, allowance: "org", spent: cloudflareShare - 2 },
        thirdOrg: { status: 503, allowance: "account", spent: cloudflareCalls - 2 * cloudflareShare },
        rest: cloudflareCalls,
      });

      const restAfterSpent = await restSoFar();
      const afterSpent = await Promise.all([repoToken(thirdOwner.token, { org: "umbrella", project: "shop" }), preview(thirdOwner.token, "umbrella"), confirmFirst(), developerToken()]);
      const retryAfter = Number(afterSpent[0].headers.get("retry-after"));
      expect({ then: afterSpent.map((response) => response.status), allowances: await Promise.all(afterSpent.slice(0, 2).map(allowanceOf)), waits: retryAfter >= 1 && retryAfter <= 300, rest: (await restSoFar()) - restAfterSpent }).toEqual({ then: [503, 503, 200, 200], allowances: ["account", "account"], waits: true, rest: 0 });
    });
  });
}), { timeout: journeyTimeout });
