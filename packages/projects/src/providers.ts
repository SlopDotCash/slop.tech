import { Context, Effect, Layer } from "effect";
import { RepoRefused, dropRepo, makeRepo, repoStoreOf } from "@vc/kit";
import type { Endpoints, RepoAt, RepoStore } from "@vc/kit";

export interface ProjectsProviderShape {
  readonly createArtifactsRepo: (repo: RepoAt) => Effect.Effect<void, { readonly retryable: boolean }>;
  readonly deleteArtifactsRepo: (repo: RepoAt) => Effect.Effect<void, { readonly retryable: boolean }>;
}

export class ProjectsProvider extends Context.Service<ProjectsProvider, ProjectsProviderShape>()("@vc/projects/ProjectsProvider") {}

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
