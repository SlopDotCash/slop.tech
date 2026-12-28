import { hash } from "node:crypto";
import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import * as Cloudflare from "@alchemy.run/cloudflare";
import type * as D1 from "@alchemy.run/cloudflare/D1";
import * as Effect from "effect/Effect";
import * as Schema from "effect/Schema";
import { type HashedAssetDirectory, verifyDeploymentEndpoints } from "vibestack/alchemy";
import { areas } from "../src/areas.vibe";
import { productionControlWorker } from "../src/production.vibe";
import { controlCrons } from "../src/scheduled.vibe";
import { prebuild } from "./build.ts";
export { validApplicationGrants } from "@vc/hosting";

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
  const examples = ["cash", "feed", "operator"];
  const browserDocuments = ["/signin", "/pricing", ...examples.map((project) => `/examples/${project}`)];
  const documents = new Map(["/", ...browserDocuments].map((address) => {
    const file = address === "/" ? "index.html" : address === "/signin" ? "app.shell.html" : `${address}.html`;
    const html = readFileSync(path.join(root, file), "utf8");
    const shell = html.slice(0, html.lastIndexOf("</body>"));
    if (!shell || !html.includes("</body>")) throw new Error(`The web build has no complete application shell in ${file}.`);
    return [address, { html, shell }] as const;
  }));
  const walkthrough = ["chat", "plan", "build", "design", "publish"];
  const packs = examples.flatMap((project) => ["workspace", "app", "prototype", "components"].map((kind) => `${project}/${kind}.pack`));
  packs.push("cash/states.pack");
  const manifest = Schema.decodeUnknownSync(Schema.fromJsonString(Schema.Record(Schema.String, Schema.String)))(
    readFileSync(path.join(root, "guest", "manifest.json"), "utf8"),
  );
  if (Object.keys(manifest).length !== packs.length) throw new Error("The guest manifest does not match the Studio examples.");
  for (const pack of packs) {
    if (manifest[pack] !== hash("sha256", readFileSync(path.join(root, "guest", pack)))) {
      throw new Error(`The guest manifest does not match ${pack}`);
    }
  }
  const assetsToCheck = [
    ...paths.map((file) => ({ path: file, mime: file.endsWith(".js") ? /javascript/ : /text\/css/ })),
    { path: "/guest/manifest.json", mime: /application\/json/ },
    ...packs.map((file) => ({ path: `/guest/${file}`, mime: undefined })),
    ...walkthrough.map((step) => ({ path: `/showcase/${step}.mp4`, mime: /video\/mp4/ })),
    ...[...walkthrough, ...examples].map((name) => ({ path: `/showcase/${name}.jpg`, mime: /image\/jpeg/ })),
    ...["alpha", "eliza"].map((name) => ({ path: `/showcase/${name}.webp`, mime: /image\/webp/ })),
    { path: "/manifest.webmanifest", mime: /application\/(?:manifest\+)?json/ },
    { path: "/icon.svg", mime: /image\/svg\+xml/ },
    { path: "/sw.js", mime: /javascript/ },
    { path: "/robots.txt", mime: /text\/plain/ },
    { path: "/sitemap.xml", mime: /application\/xml|text\/xml/ },
    { path: "/share.png", mime: /image\/png/ },
  ];
  const resources = new Set(assetsToCheck.map((file) => file.path));
  return verifyDeploymentEndpoints(url, [
    { path: "/api/v1/health", expectedCommitSha: revision, expectJson: (body) => typeof body === "object" && body !== null && "ok" in body && body.ok === true },
    { path: "/", bodyIncludes: ['id="root"', ...linked] },
    { path: "/signin", expectedHeaders: { "content-type": "text/html" }, bodyIncludes: linked },
    { path: "/examples/unknown", expectedStatus: 404, expectedHeaders: { "content-type": "text/html" }, bodyIncludes: linked },
    ...browserDocuments.map((path) => ({
      path, headers: { accept: "text/html" }, expectedHeaders: { "content-type": "text/html" }, bodyIncludes: [documents.get(path)?.shell ?? "", "</body>"],
    })),
    { path: "/auth/get-session", expectedHeaders: { "cache-control": "no-store" }, expectJson: (session) => session === null },
    { path: "/auth/ok", expectJson: (body) => typeof body === "object" && body !== null && "ok" in body && body.ok === true },
    ...assetsToCheck.map(({ path, mime }) => (mime ? { path, expectedHeaders: { "content-type": mime } } : { path })),
  ], {
    assetHash: assets.hash,
    maxAttempts: 9,
    fetch: async (input, init) => {
      const response = await fetch(input, { ...init, redirect: "error" });
      const pathname = new URL(response.url).pathname;
      const document = documents.get(pathname);
      if (!document && !resources.has(pathname)) return response;
      if (response.status === 404) {
        await response.body?.cancel();
        throw new Error(`Missing release asset at ${pathname}`);
      }
      if (!response.ok) return response;
      const bytes = await response.arrayBuffer();
      const browser = document && new Headers(init?.headers).get("accept") === "text/html";
      const expected = document ? Buffer.from(browser ? document.shell : document.html) : readFileSync(path.join(root, pathname));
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
        ...(options?.port !== undefined ? { dev: { port: options.port, strictPort: true } } : {}),
        ...(hasEnv ? { env: env as never } : {}),
        ...(assets
          ? {
              assets: {
                directory: assets.directory,
                hash: assets.hash,
                runWorkerFirst: ["/api/*", "/mcp", "/auth/*", "/hooks/*", "/.well-known/*", "/git/*", "/app.shell"],
              },
            }
          : {}),
      },
      productionControlWorker(areas),
    );
  });
