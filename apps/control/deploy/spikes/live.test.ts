import { writeFileSync } from "node:fs";
import path from "node:path";
import { providers } from "@alchemy.run/cloudflare/Providers";
import * as Test from "@alchemy.run/test/Vitest";
import * as Alchemy from "alchemy";
import * as Effect from "effect/Effect";
import * as Redacted from "effect/Redacted";
import { expect, test as plainTest } from "vitest";
import { pushId } from "./git.ts";
import { memberWithAgent, removeSpikeResource, withPassword, workTree } from "./journey.ts";
import { freshSecrets, liveTargets, spikeStack } from "./stack.ts";

const title = "Preview every change and Start a project from a prompt, on the live account in the preview stage: one WfP upload uploaded twice and one push through the git edge to Artifacts (spec/hosting/index.md, \"Story: Preview every change\"; spec/projects/index.md, \"Story: Start a project from a prompt\")";
const targets = liveTargets(process.env);

if (!targets) {
  // spec/hosting/index.md, "Story: Preview every change"; spec/projects/index.md, "Story: Start a project from a prompt"
  plainTest.skip(title);
} else {
  const secrets = freshSecrets();
  const operator = Redacted.value(secrets.operatorToken);
  const reposToken = Redacted.value(targets.reposToken);
  const deployer = Redacted.value(targets.deployerToken);
  const SpikeStack = Alchemy.Stack("ControlSpikesLive", { providers: providers(), state: Alchemy.localState() }, spikeStack(targets, secrets, true));
  const { test, beforeAll, afterAll, deploy, destroy } = Test.make({ providers: providers(), dev: false, stage: targets.stage });
  const stack = beforeAll(deploy(SpikeStack), { timeout: 600_000 });
  afterAll(destroy(SpikeStack), { timeout: 600_000 });

  const reposUrl = `${targets.artifactsUrl}/client/v4/accounts/${encodeURIComponent(targets.accountId)}/artifacts/namespaces/${encodeURIComponent(targets.artifactsNamespace)}/repos`;
  const scriptUrl = `${targets.cloudflareUrl}/client/v4/accounts/${encodeURIComponent(targets.accountId)}/workers/dispatch/namespaces/${targets.previewsNamespace}/scripts/spike--app--t1`;

  // spec/hosting/index.md, "Story: Preview every change"; spec/projects/index.md, "Story: Start a project from a prompt"
  test(title, Effect.gen(function* () {
    const url = (yield* stack)?.url;
    if (!url) throw new Error("Missing the preview Worker URL");
    yield* Effect.promise(async () => {
      const person = await memberWithAgent(url, operator, `spike-${targets.stage}@example.com`, "spike");
      const created = await fetch(reposUrl, { method: "POST", headers: { authorization: `Bearer ${reposToken}`, "content-type": "application/json" }, body: JSON.stringify({ name: "spike--app" }) });
      expect(created.status).toBe(201);
      try {
        expect((await created.json() as { success?: boolean }).success).toBe(true);
        await workTree(async ({ dir, git }) => {
          writeFileSync(path.join(dir, "README.md"), "app\n");
          await git("add", ".");
          await git("commit", "--quiet", "-m", "first");
          const sha = (await git("rev-parse", "HEAD")).stdout.trim();
          expect(await git("push", withPassword(`${url}/git/spike/app.git`, person.token), "HEAD:refs/heads/t1")).toMatchObject({ status: 0 });
          expect(await (await fetch(`${url}/spike/pushes`, { headers: { authorization: `Bearer ${operator}` } })).json()).toEqual([{ id: pushId({ org: "spike", project: "app" }, "refs/heads/t1", sha), org: "spike", project: "app", thread: "t1", sha, via: "edge" }]);
        });
        const upload = async () => (await person.call("/spike/preview", { json: { org: "spike", project: "app", thread: "1" }, headers: { authorization: `Bearer ${person.token}` } })).json();
        expect([await upload(), await upload()]).toMatchObject([{ ok: true, result: { id: "spike--app--t1", has_assets: true } }, { ok: true, result: { id: "spike--app--t1" } }]);
      } finally {
        const [script, repo] = await Promise.all([removeSpikeResource(scriptUrl, deployer), removeSpikeResource(`${reposUrl}/spike--app`, reposToken)]);
        expect.soft({ script, repo }, "Live preview cleanup").toEqual({ script: "accepted", repo: "accepted" });
      }
    });
  }), { timeout: 600_000 });
}
