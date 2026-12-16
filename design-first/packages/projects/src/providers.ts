import { Context, Effect, Layer, Schema } from "effect";
import { RepoRefused, boatOf, bundleStoreOf, dropRepo, ids, makeRepo, repoName, repoStoreOf, sendS3 } from "@vc/kit";
import type { BundleStore, Endpoints, RepoAt, RepoStore } from "@vc/kit";

type Setup = (repo: RepoAt) => Effect.Effect<void, { readonly retryable: boolean }>;

export interface ProjectsProviderShape {
  readonly createArtifactsRepo: Setup;
  readonly ensureCacheNamespace: Setup;
  readonly preparePreviewEnvironment: Setup;
  readonly prepareFirstContainer: Setup;
  readonly deleteArtifactsRepo: Setup;
}

export class ProjectsProvider extends Context.Service<ProjectsProvider, ProjectsProviderShape>()("@vc/projects/ProjectsProvider") {}

// spec/projects/index.md, "Story: Use GitHub as the source of truth"
export async function signedArtifactEvent(headers: Headers, body: Uint8Array, secret: string, now: number): Promise<unknown> {
  const signature = /^t=(\d+),\s*v1=([a-f0-9]{64})$/.exec(headers.get("x-artifacts-signature") ?? "");
  if (!signature || !signature[2] || secret === "") return undefined;
  const seconds = Number(signature[1]);
  if (!Number.isSafeInteger(seconds) || seconds <= 0 || Math.abs(Math.floor(now / 1000) - seconds) > 300) return undefined;
  const encoder = new TextEncoder();
  const prefix = encoder.encode(signature[1] + ".");
  const signed = new Uint8Array(prefix.length + body.length);
  signed.set(prefix);
  signed.set(body, prefix.length);
  const mac = new Uint8Array(32);
  for (let i = 0; i < mac.length; i++) mac[i] = parseInt(signature[2].slice(i * 2, i * 2 + 2), 16);
  const key = await crypto.subtle.importKey("raw", encoder.encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["verify"]);
  if (!(await crypto.subtle.verify("HMAC", key, mac, signed))) return undefined;
  return JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(body));
}

// spec/projects/index.md, "The repository, cache namespace, preview environment and first container are provisioned one after another, and the project is active once all four are there"
const repository = Schema.is(Schema.Struct({
  success: Schema.Literal(true),
  result: Schema.Struct({
    name: Schema.NonEmptyString, id: Schema.NonEmptyString, default_branch: Schema.Literal("main"),
    remote: Schema.NonEmptyString, read_only: Schema.optionalKey(Schema.Literal(false)),
  }),
}));
const dispatchSpace = Schema.is(Schema.Struct({
  success: Schema.Literal(true),
  result: Schema.Struct({ namespace_name: Schema.NonEmptyString, namespace_id: Schema.NonEmptyString }),
}));
const capacity = Schema.is(Schema.Struct({
  ok: Schema.Literal(true), type: Schema.Literal("limits.info"), canStart: Schema.Literal(true),
  checkoutRequired: Schema.optionalKey(Schema.Literal(false)),
}));

async function confirm(url: string, token: string, valid: (value: unknown) => boolean, namespace?: string) {
  if (!token || !/^https:\/\/|^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?\//.test(url)) throw new Error("Setup unavailable");
  const response = await fetch(url, {
    headers: { authorization: `Bearer ${token}`, ...(namespace ? { "x-vibestack-namespace": namespace } : {}) },
    redirect: "error",
  });
  if (response.status !== 200 || !valid(await response.json())) throw new Error("Setup unconfirmed");
}

async function checkCache(store: BundleStore, repo: RepoAt) {
  if (!ids.parse("OrgId", repo.org) || !ids.parse("ProjectId", repo.project)) throw new Error("Invalid cache owner");
  const key = `${repo.org}/setup/${repo.project}-${ids.make("RunId")}`;
  const value = ids.make("RunId");
  if ("storage" in store) {
    const path = "cache/" + key;
    try {
      await store.storage.put(path, value);
      const read = await store.storage.get(path);
      if (!read || await read.text() !== value) throw new Error("Cache read failed");
    } finally {
      await store.storage.delete(path);
    }
    return;
  }
  const url = `${store.bucket}/${key}`;
  const request = async (method: string, body?: string) => {
    const response = await sendS3(store, method, url, body);
    if (!response.ok) throw new Error("Cache request failed");
    return response;
  };
  try {
    await request("PUT", value);
    const read = await request("GET");
    if (await read.text() !== value) throw new Error("Cache read failed");
  } finally {
    await request("DELETE");
  }
}

export function makeProjectsProviderLayer(secrets: Readonly<Record<string, string>>, endpoints: Endpoints): Layer.Layer<ProjectsProvider> {
  const wiring = repoStoreOf(secrets, endpoints);
  const cache = bundleStoreOf(secrets, endpoints);
  const boat = boatOf(secrets, endpoints.boat);
  const account = secrets.CLOUDFLARE_ACCOUNT_ID;
  const name = secrets.CLOUDFLARE_DISPATCH_NAMESPACE;
  const unavailable = { retryable: false };
  const inStore = (work: (store: RepoStore) => Promise<void>): Effect.Effect<void, { readonly retryable: boolean }> =>
    wiring.kind === "unwired"
      ? Effect.fail({ retryable: false })
      : Effect.tryPromise({ try: () => work(wiring.store), catch: (cause) => ({ retryable: cause instanceof RepoRefused ? cause.retryable : true }) });
  return Layer.succeed(ProjectsProvider, {
    createArtifactsRepo: (repo) => inStore(async (store) => {
      await makeRepo(store, repo);
      const url = `${store.apiUrl}/client/v4/accounts/${encodeURIComponent(store.accountId)}/artifacts/namespaces/${encodeURIComponent(store.namespace)}/repos/${encodeURIComponent(repoName(repo))}`;
      const api = new URL(store.apiUrl);
      const origin = api.hostname === "api.cloudflare.com" ? `https://${store.accountId.toLowerCase()}.artifacts.cloudflare.net` : api.origin;
      await confirm(url, store.token, (body) => {
        if (!repository(body) || body.result.name !== repoName(repo)) return false;
        const remote = URL.parse(body.result.remote);
        return !!remote && remote.origin === origin && !remote.username && !remote.password && !remote.search && !remote.hash;
      });
    }),
    ensureCacheNamespace: (repo) => cache.kind === "wired"
      ? Effect.tryPromise({ try: () => checkCache(cache.store, repo), catch: () => unavailable })
      : Effect.fail(unavailable),
    preparePreviewEnvironment: () => account && name
      ? Effect.tryPromise({
          try: () => confirm(`${endpoints.cloudflare.replace(/\/+$/, "")}/client/v4/accounts/${encodeURIComponent(account)}/workers/dispatch/namespaces/${encodeURIComponent(name)}`,
            secrets.CLOUDFLARE_API_TOKEN ?? "", (body) => dispatchSpace(body) && body.result.namespace_name === name, secrets.TWIN_NAMESPACE),
          catch: () => unavailable,
        })
      : Effect.fail(unavailable),
    prepareFirstContainer: () => boat
      ? Effect.tryPromise({ try: () => confirm(boat.url + "/limits", boat.apiKey, capacity, boat.namespace), catch: () => unavailable })
      : Effect.fail(unavailable),
    deleteArtifactsRepo: (repo) => inStore((store) => dropRepo(store, repo)),
  });
}
