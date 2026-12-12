import { tmpdir } from "node:os";
import { join } from "node:path";
import { Effect, type Scope } from "effect";
import { ids } from "@vc/kit";
import { startBoxDaemon, type BoxDaemonConfig, type BoxDaemonHandle } from "./daemon.ts";

/** @throws {never} */
export function defaultWorkspaceDir(container: string): string {
  return join(tmpdir(), `vc-workspace-${container}`);
}

/** @throws {never} */
export function configFromEnv(env: Readonly<Record<string, string | undefined>>): BoxDaemonConfig {
  const org = ids.parse("OrgId", env.VC_ORG_ID) ?? ids.make("OrgId");
  const project = ids.parse("ProjectId", env.VC_PROJECT_ID) ?? ids.make("ProjectId");
  const container = ids.parse("ContainerId", env.VC_CONTAINER_ID) ?? ids.make("ContainerId");
  const parsedPort = env.VC_PORT !== undefined ? Number(env.VC_PORT) : 0;
  const port = Number.isFinite(parsedPort) && parsedPort >= 0 ? parsedPort : 0;

  return {
    org,
    project,
    container,
    runTokenSecret: env.VC_BOX_SIGNING_MATERIAL ?? env.VC_RUN_SIGNING_MATERIAL ?? "",
    workspaceDir: env.VC_WORKSPACE_DIR ?? defaultWorkspaceDir(container),
    controlUrl: env.VC_CONTROL_URL,
    cacheUrl: env.VC_CACHE_URL,
    cacheToken: env.VC_CACHE_AUTH,
    cacheTrustedPublicKey: env.VC_CACHE_TRUSTED_PUBLIC_KEY,
    boatUrl: env.BOAT_API_URL,
    sandboxId: env.VC_SANDBOX_ID,
    boatApiKey: env.BOAT_API_KEY,
    host: env.VC_HOST ?? "127.0.0.1",
    port,
  };
}

export function runBoxDaemon(config: BoxDaemonConfig): Effect.Effect<BoxDaemonHandle, Error, Scope.Scope> {
  return Effect.acquireRelease(
    Effect.tryPromise({
      try: () => startBoxDaemon(config),
      catch: (err) => (err instanceof Error ? err : new Error(String(err))),
    }),
    (handle) => Effect.promise(() => handle.close()),
  );
}
