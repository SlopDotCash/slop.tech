// spec/projects/index.md, "Story: Keep my work mine"; spec/checks/index.md, "Story: Check every change"
import { generateKeyPairSync, sign } from "node:crypto";
import { Effect, Exit, Scope } from "effect";
import { HttpServerRequest, HttpServerResponse } from "effect/http";
import { github } from "../src/github.vibe";

export const githubPermissions = { contents: "write", workflows: "write", actions: "write", metadata: "read", administration: "write" };

export function jwtFor(privateKey: string, now: number): string {
  const head = Buffer.from(JSON.stringify({ alg: "RS256", typ: "JWT" })).toString("base64url");
  const body = Buffer.from(JSON.stringify({ iss: 4242, iat: Math.floor(now / 1000) - 30, exp: Math.floor(now / 1000) + 300 })).toString("base64url");
  return `${head}.${body}.${sign("RSA-SHA256", Buffer.from(`${head}.${body}`), privateKey).toString("base64url")}`;
}

export async function githubHarness() {
  const scope = Scope.makeUnsafe();
  let now = Date.now();
  const running = await Effect.runPromise(github.start({ namespace: "github-journey", now: Effect.sync(() => now), webhookUrl: () => Effect.succeed(undefined) }).pipe(Scope.provide(scope)));
  const request = async (path: string, init: RequestInit = {}): Promise<Response> => {
    const url = new URL(path, "http://localhost");
    const req = HttpServerRequest.fromWeb(new Request(url, init));
    const action = url.pathname.startsWith("/__control/github/")
      ? running.control!(req, url.pathname.slice("/__control/github/".length))
      : running.answer(req, url.pathname.replace(/^\/github/, ""));
    return HttpServerResponse.toWeb(await Effect.runPromise(action.pipe(Scope.provide(scope))));
  };
  const json = (path: string, body: unknown, headers: Record<string, string> = {}, method = "POST") => request(path, { method, headers: { "content-type": "application/json", ...headers }, body: JSON.stringify(body) });
  const { publicKey, privateKey } = generateKeyPairSync("rsa", { modulusLength: 2048 });
  const privatePem = privateKey.export({ type: "pkcs8", format: "pem" }).toString();
  const publicPem = publicKey.export({ type: "spki", format: "pem" }).toString();
  await json("/__control/github/app", { id: 4242, public_key: publicPem, installations: [{ id: 7001, account: { login: "acme", type: "User" }, repository_selection: "selected", repositories: ["app"], permissions: githubPermissions }] });
  await json("/__control/github/repo", { owner: "acme", owner_type: "User", name: "app", auto_init: true });
  const appHeaders = () => ({ authorization: `Bearer ${jwtFor(privatePem, now)}` });
  const mint = async (body: unknown = {}) => {
    const response = await json("/github/app/installations/7001/access_tokens", body, appHeaders());
    const result = await response.json() as { token: string };
    if (response.status !== 201) throw new Error(`Token mint failed: ${JSON.stringify(result)}`);
    return { authorization: `Bearer ${result.token}` };
  };
  const auth = await mint();
  const close = () => Effect.runPromise(Scope.close(scope, Exit.void));
  return { request, json, auth, mint, appHeaders, privatePem, publicPem, advance: (milliseconds: number) => { now += milliseconds; }, close };
}
