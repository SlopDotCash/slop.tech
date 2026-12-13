// spec/projects/index.md, "Story: Keep my work mine"; spec/checks/index.md, "Story: Check every change"
import assert from "node:assert/strict";
import { githubHarness, githubPermissions, jwtFor } from "./github-harness.ts";

interface OracleServer {
  readonly app: { fetch(request: Request): Promise<Response> };
  readonly store: unknown;
  readonly webhooks: { clear(): void };
}
interface OracleCore {
  createServer(plugin: unknown, options: { baseUrl: string; appKeyResolver(id: number): unknown }): OracleServer;
}
interface OracleGithub {
  readonly githubPlugin: { seed(store: unknown, base: string): void };
  seedFromConfig(store: unknown, base: string, config: unknown): void;
  createAppKeyResolver(store: unknown): (id: number) => unknown;
  getGitHubStore(store: unknown): {
    repos: { all(): Array<{ id: number; name: string }> };
    workflows: { insert(value: unknown): { id: number } };
  };
}

export async function githubParity() {
  const coreName = "@emulators/core";
  const githubName = "@emulators/github";
  const core = await import(coreName) as OracleCore;
  const upstream = await import(githubName) as OracleGithub;
  const h = await githubHarness();
  const base = "http://localhost";
  let resolver: (id: number) => unknown = () => null;
  const oracle = core.createServer(upstream.githubPlugin, { baseUrl: base, appKeyResolver: (id) => resolver(id) });
  const steps: Array<{ label: string; twin: number; oracle: number }> = [];
  try {
    upstream.githubPlugin.seed(oracle.store, base);
    upstream.seedFromConfig(oracle.store, base, {
      strict_scopes: true,
      users: [{ login: "acme" }],
      repos: [{ owner: "acme", name: "app", private: true, auto_init: true, default_branch: "main" }, { owner: "acme", name: "hidden", private: true, auto_init: true }],
      apps: [{ app_id: 4242, slug: "parity", name: "Parity", private_key: h.privatePem, permissions: githubPermissions, installations: [{ installation_id: 7001, account: "acme", repository_selection: "selected", repositories: ["app"], permissions: githubPermissions }] }],
    });
    resolver = upstream.createAppKeyResolver(oracle.store);
    const ask = (path: string, init: RequestInit = {}) => oracle.app.fetch(new Request(`${base}${path}`, init));
    const issue = await ask("/app/installations/7001/access_tokens", { method: "POST", headers: { authorization: `Bearer ${jwtFor(h.privatePem, Date.now())}`, "content-type": "application/json" }, body: "{}" });
    assert.equal(issue.status, 201);
    const { token } = await issue.json() as { token: string };
    const auth = { authorization: `Bearer ${token}` };
    await h.json("/__control/github/repo", { owner: "acme", name: "hidden", auto_init: true });
    const pair = async (label: string, path: string, expected: number, method = "GET", body?: unknown, authenticated = true, oracleStatus = expected) => {
      const init = { method, headers: { ...(authenticated ? auth : { authorization: "Bearer invalid" }), "content-type": "application/json" }, ...(body === undefined ? {} : { body: JSON.stringify(body) }) };
      const actual = await h.request(`/github${path}`, { ...init, headers: { ...init.headers, ...(authenticated ? h.auth : {}) } });
      const independent = await ask(path, init);
      steps.push({ label, twin: actual.status, oracle: independent.status });
      assert.equal(actual.status, expected, `${label}: custom twin`);
      assert.equal(independent.status, oracleStatus, `${label}: Vercel oracle`);
      return [actual, independent] as const;
    };
    await pair("unknown bearer is rejected", "/repos/acme/app", 401, "GET", undefined, false);
    await pair("unselected private repository is denied", "/repos/acme/hidden", 404, "GET", undefined, true, 403);
    const refs = await pair("segmented main ref resolves", "/repos/acme/app/git/ref/heads/main", 200);
    for (const ref of refs) {
      const body = await ref.json() as { ref: string; object: { type: string; sha: string } };
      assert.equal(body.ref, "refs/heads/main");
      assert.equal(body.object.type, "commit");
      assert.match(body.object.sha, /^[a-f0-9]{40}$/);
    }
    await pair("missing branch is hidden", "/repos/acme/app/git/ref/heads/missing", 404);
    const installRepos = await pair("installation lists its selected repository", "/installation/repositories", 200, "GET", undefined, true, 404);
    assert.deepEqual((await installRepos[0].json() as { repositories: Array<{ name: string }> }).repositories.map((r) => r.name), ["app"]);
    const content = Buffer.from("name: Slop\non: workflow_dispatch\njobs: {}\n").toString("base64");
    await pair("commit a workflow through the contents API", "/repos/acme/app/contents/.github/workflows/slop.yml", 201, "PUT", { message: "Add workflow", content });
    await h.json("/__control/github/workflow", { owner: "acme", repo: "app", path: ".github/workflows/slop.yml", name: "Slop", inputs: ["sha", "request", "branch"] });
    const store = upstream.getGitHubStore(oracle.store);
    const repo = store.repos.all().find((r) => r.name === "app");
    assert.ok(repo);
    store.workflows.insert({ repo_id: repo.id, node_id: "W_PARITY", name: "Slop", path: ".github/workflows/slop.yml", state: "active" });
    const workflows = await pair("workflow filename lookup", "/repos/acme/app/actions/workflows/slop.yml", 200);
    for (const response of workflows) assert.deepEqual(Object.fromEntries(Object.entries(await response.json() as Record<string, unknown>).filter(([key]) => ["name", "path", "state"].includes(key))), { name: "Slop", path: ".github/workflows/slop.yml", state: "active" });
    await pair("legacy dispatch", "/repos/acme/app/actions/workflows/slop.yml/dispatches", 204, "POST", { ref: "main", inputs: { sha: "a".repeat(40), request: "parity-1", branch: "topic" } });
    const runs = await pair("dispatch creates a queued run", "/repos/acme/app/actions/runs", 200);
    for (const [index, response] of runs.entries()) {
      const body = await response.json() as { total_count: number; workflow_runs: Array<{ id: number; status: string; head_branch: string; head_sha: string }> };
      assert.equal(body.total_count, 1);
      const run = body.workflow_runs[0];
      assert.equal(run.status, "queued");
      assert.equal(run.head_branch, "main");
      assert.match(run.head_sha, /^[a-f0-9]{40}$/);
      const request = index === 0 ? (path: string) => h.request(`/github${path}`, { headers: h.auth }) : (path: string) => ask(path, { headers: auth });
      const details = await request(`/repos/acme/app/actions/runs/${run.id}`);
      assert.equal(details.status, 200);
      const artifacts = await request(`/repos/acme/app/actions/runs/${run.id}/artifacts`);
      assert.equal(artifacts.status, 200);
      assert.deepEqual(await artifacts.json(), { total_count: 0, artifacts: [] });
    }
    await pair("release creation", "/repos/acme/app/releases", 201, "POST", { tag_name: "v1", name: "First release" });
    await pair("authenticated release lookup", "/repos/acme/app/releases/tags/v1", 200);
    await pair("release refuses invalid bearer", "/repos/acme/app/releases/latest", 401, "GET", undefined, false);
    return {
      matchesContracts: true,
      agrees: steps.every(({ twin, oracle }) => twin === oracle),
      oracle: "@emulators/github@0.15.0",
      steps,
      boundaries: ["Vercel 0.15.0 does not implement GET /installation/repositories. The twin returns only repositories authorized for the installation.", "GitHub documents 404 for inaccessible private resources. The Vercel emulator returns 403 on an unselected repository.", "GitHub 2026-03-10 dispatch returns 200 with workflow_run_id; Vercel 0.15.0 implements legacy 204.", "Artifact bytes, expiring redirects, replay and smart Git are covered by the custom twin journeys; Vercel parity does not establish real CI execution."],
    };
  } finally {
    oracle.webhooks.clear();
    await h.close();
  }
}
