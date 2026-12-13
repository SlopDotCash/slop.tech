import { Context, Effect, Layer } from "effect";
import { RepoRefused, dropRepo, makeRepo, repoStoreOf } from "@vc/kit";
import type { Endpoints, RepoAt, RepoStore } from "@vc/kit";

export interface ProjectsProviderShape {
  readonly createArtifactsRepo: (repo: RepoAt) => Effect.Effect<void, { readonly retryable: boolean }>;
  readonly deleteArtifactsRepo: (repo: RepoAt) => Effect.Effect<void, { readonly retryable: boolean }>;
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

export function makeProjectsProviderLayer(secrets: Readonly<Record<string, string>>, endpoints: Endpoints): Layer.Layer<ProjectsProvider> {
  const wiring = repoStoreOf(secrets, endpoints);
  const inStore = (work: (store: RepoStore) => Promise<void>): Effect.Effect<void, { readonly retryable: boolean }> =>
    wiring.kind === "unwired"
      ? Effect.fail({ retryable: false })
      : Effect.tryPromise({ try: () => work(wiring.store), catch: (cause) => ({ retryable: cause instanceof RepoRefused ? cause.retryable : true }) });
  return Layer.succeed(ProjectsProvider, {
    createArtifactsRepo: (repo) => inStore((store) => makeRepo(store, repo)),
    deleteArtifactsRepo: (repo) => inStore((store) => dropRepo(store, repo)),
  });
}
