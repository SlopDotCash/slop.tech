// spec/builds/index.md, "GitHub native execution keeps its authority and costs no Slop credits"
import * as Cloudflare from "@alchemy.run/cloudflare";
import * as Effect from "effect/Effect";
import * as HttpServerRequest from "effect/http/HttpServerRequest";
import * as HttpServerResponse from "effect/http/HttpServerResponse";
import { ids } from "@vc/kit";
import { controlWorker } from "../src/durable.vibe";
import { publishGitHubFixture, stubAreas, stubCredentials } from "../test/stub.vibe";

const stub = Effect.gen(function* () {
  const worker = yield* controlWorker(stubAreas, stubCredentials);
  const env = yield* Effect.serviceOption(Cloudflare.Workers.WorkerEnvironment);
  const fetch = Effect.gen(function* () {
    const request = yield* HttpServerRequest.HttpServerRequest;
    if (request.method !== "POST" || request.url !== "/native-archive") return yield* worker.fetch;
    const source = request.source;
    const org = ids.parse("OrgId", request.headers["x-org"]);
    const project = ids.parse("ProjectId", request.headers["x-project"]);
    if (!(source instanceof Request) || env._tag === "None" || !org || !project) return HttpServerResponse.empty({ status: 400 });
    const uploaded = yield* Effect.result(Effect.tryPromise(() =>
      publishGitHubFixture(env.value.STORAGE, { org, project }, new Response(source.body), request.headers["x-sha256"], Number(request.headers["x-size"])),
    ));
    return HttpServerResponse.empty({ status: uploaded._tag === "Success" ? 204 : 422 });
  });
  return { fetch };
});

export default Cloudflare.Worker("ControlStub", { main: import.meta.url }, stub);
