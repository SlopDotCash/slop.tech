// spec/projects/index.md, "Story: Keep my work mine"; spec/checks/index.md, "Story: Check every change"
import { createHash } from "node:crypto";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { expect, it } from "vitest";
import { diffShapes, extractShape, type CapturedExchange } from "vibestack/emulate";
import { githubHarness, githubPermissions } from "./github-harness.ts";
import { run } from "../src/boat.vibe";

const repo = "/github/repos/acme/app";
const workflowPath = ".github/workflows/slop.yml";
const workflowText = "name: Slop\nrun-name: Slop checks ${{ inputs.request }}\non:\n  workflow_dispatch:\n    inputs:\n      sha:\n        required: true\n      request:\n        required: true\n      branch:\n        required: true\njobs:\n  check:\n    runs-on: ubuntu-latest\n    steps:\n      - run: echo checked\n";

async function seedWorkflow(h: Awaited<ReturnType<typeof githubHarness>>) {
  const committed = await h.json(`${repo}/contents/${workflowPath}`, { message: "Add trusted workflow", content: Buffer.from(workflowText).toString("base64") }, h.auth, "PUT");
  expect(committed.status).toBe(201);
  const { commit } = await committed.json() as { commit: { sha: string } };
  const seeded = await h.json("/__control/github/workflow", { owner: "acme", repo: "app", path: workflowPath, name: "Slop", inputs: ["sha", "request", "branch"], required: ["sha", "request", "branch"] });
  expect(seeded.status).toBe(201);
  const { id } = await seeded.json() as { id: number };
  return { id, sha: commit.sha };
}

it('Check every change: trusted main dispatch preserves provenance, failures and attempts; artifacts are real expiring ZIPs (spec/checks/index.md, "Story: Check every change")', async () => {
  const h = await githubHarness();
  const dir = await mkdtemp(join(tmpdir(), "github-artifact-"));
  try {
    const { id, sha } = await seedWorkflow(h);
    const ref = await h.request(`${repo}/git/ref/heads/main`, { headers: h.auth });
    expect(ref.status).toBe(200);
    expect(await ref.json()).toMatchObject({ ref: "refs/heads/main", object: { sha, type: "commit" } });
    for (const key of [id, "slop.yml"]) {
      const found = await h.request(`${repo}/actions/workflows/${key}`, { headers: h.auth });
      expect(found.status).toBe(200);
      expect(await found.json()).toMatchObject({ id, path: workflowPath, state: "active" });
    }
    const inputs = { sha: "a".repeat(40), request: "check-42", branch: "thread/topic" };
    const dispatch = (refName = "main", headers = h.auth) => h.json(`${repo}/actions/workflows/${id}/dispatches`, { ref: refName, inputs, return_run_details: true }, { ...headers, "x-github-api-version": "2026-03-10" });
    const readOnly = await h.mint({ permissions: { actions: "read" } });
    const environment = repo + "/environments/store";
    expect((await h.request(environment, { headers: readOnly })).status).toBe(404);
    expect((await h.json(environment, {}, readOnly, "PUT")).status).toBe(403);
    const protection = { reviewers: [{ type: "Team", id: 42 }], prevent_self_review: true };
    expect((await h.json(environment, protection, h.auth, "PUT")).status).toBe(200);
    expect(await (await h.request(environment, { headers: readOnly })).json()).toMatchObject({
      name: "store", protection_rules: [{ type: "required_reviewers", prevent_self_review: true, reviewers: [{ type: "Team", reviewer: { id: 42 } }] }],
    });
    expect(await (await h.request(repo + "/environments", { headers: readOnly })).json()).toMatchObject({ total_count: 1 });
    expect((await dispatch("main", readOnly)).status).toBe(403);
    expect((await dispatch("missing")).status).toBe(422);
    expect((await h.json(`${repo}/actions/workflows/${id}/dispatches`, { ref: "main", inputs: { bad: "input" } }, h.auth)).status).toBe(422);
    const dispatched = await dispatch();
    expect(dispatched.status).toBe(200);
    const { workflow_run_id: runId, run_url: runUrl } = await dispatched.json() as { workflow_run_id: number; run_url: string };
    expect(runUrl).toContain(`/actions/runs/${runId}`);
    const runs = await h.request(`${repo}/actions/workflows/${id}/runs?event=workflow_dispatch&head_sha=${sha}`, { headers: readOnly });
    expect(await runs.json()).toMatchObject({ total_count: 1, workflow_runs: [{ id: runId, display_title: "Slop checks check-42" }] });
    expect(await (await h.request(runUrl, { headers: h.auth })).json()).toMatchObject({ id: runId, head_sha: sha, head_branch: "main", status: "queued", conclusion: null, run_attempt: 1, event: "workflow_dispatch" });
    const later = await h.json(`${repo}/contents/new.txt`, { message: "Advance main", content: Buffer.from("later").toString("base64") }, h.auth, "PUT");
    expect(later.status).toBe(201);
    expect(await (await h.request(runUrl, { headers: h.auth })).json()).toMatchObject({ head_sha: sha });
    expect((await h.json("/__control/github/workflow-run", { id: runId, run_attempt: 1, status: "completed", conclusion: "failure" })).status).toBe(200);
    expect(await (await h.request(runUrl, { headers: h.auth })).json()).toMatchObject({ status: "completed", conclusion: "failure" });
    expect((await h.json(`${repo}/actions/runs/${runId}/rerun`, {}, h.auth)).status).toBe(201);
    expect((await h.json("/__control/github/workflow-run", { id: runId, run_attempt: 1, status: "completed", conclusion: "success" })).status).toBe(409);
    const receipt = JSON.stringify({ sha: inputs.sha, request: inputs.request, branch: inputs.branch });
    const artifact = await h.json("/__control/github/artifact", { run_id: runId, run_attempt: 2, name: "slop-result", files: { "receipt.json": receipt, "web/index.html": "<h1>built</h1>", "native/app.bin": { base64: "AP8K" } } });
    expect(artifact.status).toBe(201);
    const meta = await artifact.json() as { id: number; digest: string; size_in_bytes: number; archive_download_url: string };
    expect((await h.json("/__control/github/artifact", { run_id: runId, run_attempt: 1, name: "stale", files: { "receipt.json": receipt } })).status).toBe(409);
    expect((await h.json("/__control/github/workflow-run", { id: runId, run_attempt: 2, status: "completed", conclusion: "success" })).status).toBe(200);
    const listed = await h.request(`${repo}/actions/runs/${runId}/artifacts`, { headers: readOnly });
    expect(await listed.json()).toMatchObject({ total_count: 1, artifacts: [{ id: meta.id, name: "slop-result", workflow_run: { id: runId, head_sha: sha, head_branch: "main" } }] });
    expect((await h.request(meta.archive_download_url)).status).toBe(401);
    const redirect = await h.request(meta.archive_download_url, { headers: readOnly });
    expect(redirect.status).toBe(302);
    const location = redirect.headers.get("location")!;
    const archive = await h.request(location);
    expect(archive.headers.get("content-type")).toContain("application/zip");
    const bytes = Buffer.from(await archive.arrayBuffer());
    expect(bytes.length).toBe(meta.size_in_bytes);
    expect(`sha256:${createHash("sha256").update(bytes).digest("hex")}`).toBe(meta.digest);
    await writeFile(join(dir, "result.zip"), bytes);
    await promisify(execFile)("unzip", ["-q", "result.zip", "-d", "unpacked"], { cwd: dir });
    expect(await readFile(join(dir, "unpacked/receipt.json"), "utf8")).toBe(receipt);
    expect(await readFile(join(dir, "unpacked/web/index.html"), "utf8")).toBe("<h1>built</h1>");
    expect([...await readFile(join(dir, "unpacked/native/app.bin"))]).toEqual([0, 255, 10]);
    h.advance(60_001);
    expect((await h.request(location)).status).toBe(410);
    h.advance(90 * 86_400_000);
    const fresh = await h.mint();
    expect((await h.request(meta.archive_download_url, { headers: fresh })).status).toBe(410);
    expect(await (await h.request(`${repo}/actions/artifacts/${meta.id}`, { headers: fresh })).json()).toMatchObject({ expired: true });
  } finally {
    await h.close();
    await rm(dir, { recursive: true, force: true });
  }
});

it('Keep my work mine: OAuth discovers only selected installations and repository removal revokes scoped tokens (spec/projects/index.md, "Story: Keep my work mine")', async () => {
  const h = await githubHarness();
  try {
    const scoped = await h.mint({ repositories: ["app"], permissions: { contents: "read", actions: "read" } });
    const repository = await (await h.request(repo, { headers: h.auth })).json() as { id: number };
    const idScoped = await h.mint({ repository_ids: [repository.id], permissions: { contents: "read" } });
    expect((await h.request(repo, { headers: idScoped })).status).toBe(200);
    expect((await h.json("/github/app/installations/7001/access_tokens", { repository_ids: [99999] }, h.appHeaders())).status).toBe(422);
    await h.json("/__control/github/repo", { owner: "acme", name: "hidden", auto_init: true });
    expect((await h.request("/github/repos/acme/hidden", { headers: scoped })).status).toBe(404);
    expect((await h.json("/github/app/installations/7001/access_tokens", { repositories: ["hidden"] }, h.appHeaders())).status).toBe(422);
    expect((await h.json("/github/app/installations/7001/access_tokens", { permissions: { actions: "admin" } }, h.appHeaders())).status).toBe(422);
    expect((await h.json("/__control/github/oauth", { client_id: "local-app", client_secret: "local-secret", redirect_uri: "http://localhost/callback", login: "builder", installations: [7001, 7002, 7003], admin_installations: [7003], setup_installation: 7001 })).status).toBe(201);
    expect((await h.request("/github/login/oauth/authorize?client_id=local-app&redirect_uri=https://example.test/callback")).status).toBe(400);
    const setup = await h.request("/github/apps/app-4242/installations/new?state=state-1&installation_id=999&redirect_uri=https://example.test/callback");
    expect(setup.status).toBe(302);
    const callback = new URL(setup.headers.get("location")!);
    expect(callback.origin + callback.pathname).toBe("http://localhost/callback");
    expect(Object.fromEntries(callback.searchParams)).toEqual({ state: "state-1", installation_id: "7001", setup_action: "install" });
    const authorize = await h.request("/github/login/oauth/authorize?client_id=local-app&state=" + callback.searchParams.get("state"));
    expect(authorize.status).toBe(302);
    const location = new URL(authorize.headers.get("location")!);
    expect(location.searchParams.get("state")).toBe("state-1");
    const body = { client_id: "local-app", client_secret: "local-secret", code: location.searchParams.get("code") };
    const token = await h.json("/github/login/oauth/access_token", body);
    const user = { authorization: `Bearer ${(await token.json() as { access_token: string }).access_token}` };
    expect(await (await h.json("/github/login/oauth/access_token", body)).json()).toMatchObject({ error: "bad_verification_code" });
    expect(await (await h.request("/github/user/installations", { headers: user })).json()).toMatchObject({ total_count: 1, installations: [{ id: 7001, permissions: githubPermissions, repository_selection: "selected" }] });
    expect(await (await h.request("/github/user/installations/7001/repositories", { headers: user })).json()).toMatchObject({ total_count: 1, repositories: [{ name: "app" }] });
    expect((await h.request("/github/user/installations/7002/repositories", { headers: user })).status).toBe(404);
    expect(await (await h.request(repo, { headers: user })).json()).toMatchObject({ id: repository.id, permissions: { admin: false } });
    expect((await h.request("/github/repos/acme/hidden", { headers: user })).status).toBe(404);
    expect(await (await h.request(repo + "/branches", { headers: user })).json()).toMatchObject([{ name: "main" }]);
    expect((await h.request(repo + "/installation", { headers: user })).status).toBe(401);
    expect(await (await h.request(repo + "/installation", { headers: h.appHeaders() })).json()).toMatchObject({ id: 7001, app_id: 4242 });
    expect((await h.json(repo, { default_branch: "main" }, scoped, "PATCH")).status).toBe(403);
    expect((await h.json(repo, { default_branch: "missing" }, h.auth, "PATCH")).status).toBe(422);
    expect(await (await h.json(repo, { default_branch: "main" }, h.auth, "PATCH")).json()).toMatchObject({ default_branch: "main" });
    const initial = { name: "source", private: true, auto_init: false };
    expect((await h.json("/github/user/repos", initial, user)).status).toBe(403);
    await h.json("/__control/github/installation", { id: 7002, app_id: 4242, account: { type: "User", login: "builder" }, repository_selection: "all", permissions: githubPermissions });
    await h.json("/__control/github/installation", { id: 7003, app_id: 4242, account: { type: "Organization", login: "ocean" }, repository_selection: "all", permissions: githubPermissions });
    for (const [account, path] of [["builder", "/user/repos"], ["ocean", "/orgs/ocean/repos"]] as const) {
      const created = await h.json("/github" + path, initial, user);
      expect(created.status).toBe(201);
      expect(await created.json()).toMatchObject({ full_name: account + "/source", private: true, permissions: { admin: true } });
      const createdPath = "/github/repos/" + account + "/source";
      expect(await (await h.request(createdPath + "/branches", { headers: user })).json()).toEqual([]);
      expect(await (await h.request(createdPath + "/tags?per_page=1", { headers: user })).json()).toEqual([]);
      expect(await (await h.request(createdPath, { headers: user })).json()).toMatchObject({ permissions: { admin: true } });
      expect((await h.json("/github" + path, initial, user)).status).toBe(422);
    }
    await h.json("/__control/github/installation", { id: 7001, app_id: 4242, repository_selection: "selected", repositories: [], permissions: githubPermissions, emit_webhook: true });
    expect((await h.request(repo, { headers: scoped })).status).toBe(404);
    expect((await h.request(repo, { headers: user })).status).toBe(404);
    expect((await h.request(repo + "/installation", { headers: h.appHeaders() })).status).toBe(404);
    expect(await (await h.request("/github/user/installations/7001/repositories", { headers: user })).json()).toMatchObject({ total_count: 0 });
    const removed = await (await h.request("/__control/github/webhooks")).json() as { deliveries: Array<{ event: string; payload: unknown }> };
    expect(removed.deliveries.at(-1)).toMatchObject({ event: "installation_repositories", payload: { action: "removed", repositories_removed: [{ name: "app" }] } });
    await h.json("/__control/github/installation", { id: 7001, app_id: 4242, suspended: true });
    expect((await h.request("/github/apps/app-4242/installations/new?state=stale")).status).toBe(403);
    h.advance(28_800_001);
    expect((await h.request("/github/user/installations", { headers: user })).status).toBe(401);
  } finally { await h.close(); }
});

it('Keep my work mine: authenticated releases retain exact bytes and failed push deliveries replay their original revision (spec/projects/index.md, "Story: Keep my work mine")', async () => {
  const h = await githubHarness();
  try {
    const { sha } = await seedWorkflow(h);
    const deliveries = await (await h.request("/__control/github/webhooks")).json() as { deliveries: Array<{ deliveryId: string; signature: string; payload: { after: string }; delivered: boolean }> };
    const original = deliveries.deliveries[0];
    expect(original.delivered).toBe(false);
    expect(original.payload.after).toBe(sha);
    await h.json(`${repo}/contents/other.txt`, { message: "Advance main", content: Buffer.from("next").toString("base64") }, h.auth, "PUT");
    const replay = await h.json("/__control/github/webhook-replay", { delivery_id: original.deliveryId });
    expect(await replay.json()).toMatchObject({ deliveryId: original.deliveryId, signature: original.signature, payload: { after: sha } });
    const created = await h.json(`${repo}/releases`, { tag_name: "v1.0.0", target_commitish: sha, name: "First release" }, h.auth);
    expect(created.status).toBe(201);
    const { id } = await created.json() as { id: number };
    const uploaded = await h.request(`${repo}/releases/${id}/assets?name=app.bin`, { method: "POST", headers: { ...h.auth, "content-type": "application/octet-stream" }, body: new Uint8Array([0, 255, 10, 13, 42]) });
    expect(uploaded.status).toBe(201);
    const asset = await uploaded.json() as { url: string; digest: string };
    expect((await h.request(`${repo}/releases/latest`)).status).toBe(401);
    expect(await (await h.request(`${repo}/releases/tags/v1.0.0`, { headers: h.auth })).json()).toMatchObject({ id, assets: [{ name: "app.bin", size: 5 }] });
    const noContents = await h.mint({ permissions: { actions: "read" } });
    expect((await h.request(asset.url, { headers: noContents })).status).toBe(403);
    const downloaded = await h.request(asset.url, { headers: { ...h.auth, accept: "application/octet-stream" } });
    expect([...new Uint8Array(await downloaded.arrayBuffer())]).toEqual([0, 255, 10, 13, 42]);
    const refs = await h.request(`${repo}/git/ref/tags/v1.0.0`, { headers: h.auth });
    expect(await (await h.request(repo + "/tags", { headers: h.auth })).json()).toMatchObject([{ name: "v1.0.0", commit: { sha } }]);
    expect(await (await h.request(repo + "/tags?per_page=1&page=2", { headers: h.auth })).json()).toEqual([]);
    expect(await refs.json()).toMatchObject({ object: { sha } });
  } finally { await h.close(); }
});


it('Keep my work mine: both recorded GitHub exchanges replay against the real handler (spec/projects/index.md, "Story: Keep my work mine")', async () => {
  const h = await githubHarness();
  try {
    for (const name of ["get-repo-git-ref-main", "get-repo-bad-credentials"]) {
      const capture = JSON.parse(await readFile(new URL(`../../../emulators/captures/github/${name}.json`, import.meta.url), "utf8")) as CapturedExchange;
      const path = new URL(capture.request.url).pathname.replace("/lalalune/vibecloud", "/acme/app");
      const response = await h.request(`/github${path}`, { headers: name.includes("bad-credentials") ? { authorization: "Bearer invalid" } : h.auth });
      const actual = { status: response.status, contentType: response.headers.get("content-type") ?? "", body: extractShape(await response.json()) };
      expect(diffShapes({ status: capture.response.status, contentType: capture.response.contentType, body: extractShape(capture.response.body) }, actual, { allowExtraKeys: true }).issues).toEqual([]);
    }
  } finally { await h.close(); }
});

it('Keep my work mine: permission downgrades and suspension apply to already issued installation tokens (spec/projects/index.md, "Story: Keep my work mine")', async () => {
  const h = await githubHarness();
  try {
    await h.json("/__control/github/installation", { id: 7001, app_id: 4242, repository_selection: "selected", repositories: ["app"], permissions: { contents: "read", actions: "read" } });
    expect((await h.json(`${repo}/contents/no.txt`, { message: "must be refused", content: "bm8=" }, h.auth, "PUT")).status).toBe(403);
    expect((await h.request(`${repo}/git/ref/heads/main`, { headers: h.auth })).status).toBe(200);
    await h.json("/__control/github/installation", { id: 7001, app_id: 4242, repository_selection: "selected", repositories: ["app"], permissions: {} });
    expect((await h.request(`${repo}/git/ref/heads/main`, { headers: h.auth })).status).toBe(403);
    await h.json("/__control/github/installation", { id: 7001, app_id: 4242, repository_selection: "selected", repositories: ["app"], suspended: true });
    expect((await h.request(repo, { headers: h.auth })).status).toBe(401);
    expect((await h.json("/github/app/installations/7001/access_tokens", {}, h.appHeaders())).status).toBe(403);
  } finally { await h.close(); }
});

it('Keep my work mine: real Git smart HTTP receives a main push and serves a fetchable pack (spec/projects/index.md, "Story: Keep my work mine")', async () => {
  const h = await githubHarness();
  const dir = await mkdtemp(join(tmpdir(), "github-smart-git-"));
  const execute = promisify(execFile);
  const git = async (args: string[]) => (await execute("git", args, { cwd: dir })).stdout.trim();
  const packet = (line: string) => Buffer.from((Buffer.byteLength(line) + 4).toString(16).padStart(4, "0") + line);
  try {
    await h.json("/__control/github/repo", { owner: "acme", name: "git-app" });
    await h.json("/__control/github/installation", { id: 7001, app_id: 4242, repository_selection: "selected", repositories: ["app", "git-app"], permissions: githubPermissions });
    await git(["init", "-b", "main"]);
    await git(["config", "user.name", "Builder"]);
    await git(["config", "user.email", "builder@example.test"]);
    await writeFile(join(dir, "README.txt"), "real smart Git\n");
    await git(["add", "README.txt"]);
    await git(["commit", "-m", "First push"]);
    const sha = await git(["rev-parse", "HEAD"]);
    const packed = await run("git", ["pack-objects", "--all", "--stdout"], { cwd: dir });
    expect(packed.code).toBe(0);
    const body = Buffer.concat([packet(`${"0".repeat(40)} ${sha} refs/heads/main\0report-status\n`), Buffer.from("0000"), packed.stdout]);
    const pushed = await h.request("/github/git/acme/git-app.git/git-receive-pack", { method: "POST", headers: { ...h.auth, "content-type": "application/x-git-receive-pack-request" }, body });
    expect(pushed.status).toBe(200);
    expect(await pushed.text()).toContain("ok refs/heads/main");
    const resolved = await h.request("/github/repos/acme/git-app/git/ref/heads/main", { headers: h.auth });
    expect(await resolved.json()).toMatchObject({ ref: "refs/heads/main", object: { sha } });
    const hooks = await (await h.request("/__control/github/webhooks")).json() as { deliveries: Array<{ event: string; payload: unknown }> };
    expect(hooks.deliveries.at(-1)).toMatchObject({ event: "push", payload: { ref: "refs/heads/main", after: sha, installation: { id: 7001 } } });
    const advert = await h.request("/github/git/acme/git-app.git/info/refs?service=git-upload-pack", { headers: h.auth });
    expect(await advert.text()).toContain(sha);
    const fetched = await h.request("/github/git/acme/git-app.git/git-upload-pack", { method: "POST", headers: { ...h.auth, "content-type": "application/x-git-upload-pack-request" }, body: Buffer.concat([packet(`want ${sha}\n`), Buffer.from("0000"), packet("done\n")]) });
    expect(fetched.status).toBe(200);
    const wire = Buffer.from(await fetched.arrayBuffer());
    const packOffset = wire.indexOf("PACK");
    expect(packOffset).toBeGreaterThanOrEqual(0);
    await git(["init", "--bare", "copy.git"]);
    await writeFile(join(dir, "fetch.pack"), wire.subarray(packOffset));
    const packName = (await git(["index-pack", "fetch.pack"]));
    await writeFile(join(dir, "copy.git/objects/pack", `pack-${packName}.pack`), wire.subarray(packOffset));
    await writeFile(join(dir, "copy.git/objects/pack", `pack-${packName}.idx`), await readFile(join(dir, "fetch.idx")));
    expect(await git(["--git-dir", "copy.git", "show", `${sha}:README.txt`])).toBe("real smart Git");
  } finally {
    await h.close();
    await rm(dir, { recursive: true, force: true });
  }
});
