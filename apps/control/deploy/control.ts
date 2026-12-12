import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import * as Cloudflare from "@alchemy.run/cloudflare";
import type * as D1 from "@alchemy.run/cloudflare/D1";
import * as Effect from "effect/Effect";
import { type HashedAssetDirectory, verifyDeploymentEndpoints } from "vibestack/alchemy";
import { areas } from "../src/areas.vibe";
import { productionControlWorker } from "../src/production.vibe";
import { controlCrons } from "../src/scheduled.vibe";
import { prebuild } from "./build.ts";

export interface ControlDeployOptions extends Pick<Cloudflare.Workers.WorkerProps, "domain" | "routes"> {
  readonly db?: D1.Database;
  readonly env?: Record<string, unknown>;
  readonly crons?: ReadonlyArray<string>;
  readonly port?: number;
}

export async function verifyControl(url: string, assets: HashedAssetDirectory, revision?: string) {
  const root = assets.directory;
  const entry = readFileSync(path.join(root, "index.html"), "utf8");
  const files = readdirSync(path.join(root, "assets")).filter((name) => /\.(js|css)$/.test(name));
  const paths = files.map((name) => `/assets/${name}`);
  const linked = paths.filter((file) => entry.includes(file));
  if (!linked.some((file) => file.endsWith(".js"))) throw new Error("The web build has no application entry.");
  const assetsToCheck = [
    ...paths.map((file) => ({ path: file, mime: file.endsWith(".js") ? /javascript/ : /text\/css/ })),
    { path: "/manifest.webmanifest", mime: /application\/(?:manifest\+)?json/ },
    { path: "/icon.svg", mime: /image\/svg\+xml/ },
    { path: "/sw.js", mime: /javascript/ },
  ];
  const resources = new Set(assetsToCheck.map((file) => file.path));
  const shell = entry.slice(0, entry.lastIndexOf("</body>"));
  if (!shell || !entry.includes("</body>")) throw new Error("The web build has no complete application shell.");
  return verifyDeploymentEndpoints(url, [
    { path: "/api/v1/health", expectedCommitSha: revision, expectJson: (body) => typeof body === "object" && body !== null && "ok" in body && body.ok === true },
    { path: "/", bodyIncludes: ['id="root"', ...linked] },
    { path: "/signin", expectedHeaders: { "content-type": "text/html" }, bodyIncludes: linked },
    { path: "/signin", headers: { accept: "text/html" }, expectedHeaders: { "content-type": "text/html" }, bodyIncludes: [shell, "</body>"] },
    { path: "/auth/get-session", expectJson: (session) => session === null },
    ...assetsToCheck.map(({ path, mime }) => ({ path, expectedHeaders: { "content-type": mime } })),
  ], {
    assetHash: assets.hash,
    maxAttempts: 9,
    fetch: async (input, init) => {
      const response = await fetch(input, { ...init, redirect: "error" });
      const pathname = new URL(response.url).pathname;
      const document = pathname === "/" || pathname === "/signin";
      if (!document && !resources.has(pathname)) return response;
      if (response.status === 404) {
        await response.body?.cancel();
        throw new Error(`Missing release asset at ${pathname}`);
      }
      if (!response.ok) return response;
      const bytes = await response.arrayBuffer();
      const browser = document && new Headers(init?.headers).get("accept") === "text/html";
      const expected = document ? Buffer.from(browser ? shell : entry) : readFileSync(path.join(root, pathname));
      const actual = Buffer.from(bytes);
      if (!(browser ? actual.subarray(0, expected.length) : actual).equals(expected)) {
        throw new Error(`Deployed bundle does not match the build at ${pathname}`);
      }
      return new Response(document ? bytes : null, { status: response.status, headers: response.headers });
    },
  });
}

export const control = (assets?: HashedAssetDirectory, options?: ControlDeployOptions) =>
  Effect.flatMap(Effect.promise(() => prebuild("worker.ts")), (main) => {
    const env: Record<string, unknown> = { ...(options?.env ?? {}) };
    if (options?.db !== undefined) env.DB = options.db;
    const hasEnv = Object.keys(env).length > 0;
    return Cloudflare.Worker(
      "Control",
      {
        main,
        workersDev: true,
        ...(options?.domain !== undefined ? { domain: options.domain } : {}),
        ...(options?.routes ? { routes: options.routes } : {}),
        crons: [...(options?.crons ?? controlCrons)],
        ...(options?.port !== undefined ? { dev: { port: options.port } } : {}),
        ...(hasEnv ? { env: env as never } : {}),
        ...(assets
          ? {
              assets: {
                directory: assets.directory,
                hash: assets.hash,
                notFoundHandling: "single-page-application",
                runWorkerFirst: ["/api/*", "/mcp", "/auth/*", "/hooks/*", "/.well-known/*", "/git/*"],
              },
            }
          : {}),
      },
      productionControlWorker(areas),
    );
  });
