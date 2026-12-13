// spec/builds/index.md, "GitHub native execution keeps its authority and costs no Slop credits"
import { generateKeyPairSync, verify } from "node:crypto";
import { expect, it } from "vitest";
import type { GitHubNativeOperation as Operation } from "@repo/native";
import { authorizeWorkflow, signNativeReceipt, workflowOperation } from "../src/native-actions.ts";
import { host, packages } from "../src/native-host.ts";

it('Bind publisher signing to the real workflow context (spec/builds/index.md, "GitHub native execution keeps its authority and costs no Slop credits")', async () => {
  const keys = generateKeyPairSync("ed25519");
  const publicKey = keys.publicKey.export({ format: "jwk" });
  const operation: Operation = {
    id: "gha-" + "b".repeat(64), binding: { githubRepo: "publisher/app", githubCI: true, installationId: "11", repositoryId: 12,
      nativeWorkflowId: 13, mirrorAuthority: { epoch: "one" }, environment: "native-publisher", publisherKey: Buffer.from(publicKey.x!, "base64url").toString("base64") },
    build: { org: "org_a", project: "prj_a", target: host === "macos" ? "ios" : host === "windows" ? "windows" : "android",
      platform: host === "macos" ? "macos" : host === "windows" ? "windows" : "linux", appId: "com.test.app", version: "1.0.0",
      clientReference: "approved-target", build: 2, ref: "a".repeat(40), unsigned: false },
    workflowSha: "a".repeat(40), client: { url: "https://checked.example/api/v1/native/client?grant=checked", sha256: "c".repeat(64) }, createdAt: Date.now(),
  };
  const env = { GITHUB_ACTIONS: "true", GITHUB_EVENT_NAME: "workflow_dispatch", GITHUB_RUN_ATTEMPT: "1", GITHUB_REPOSITORY: "publisher/app",
    SLOP_NATIVE_TOOLS_SHA: "e".repeat(40), SLOP_NATIVE_CONTROL_ORIGIN: "https://checked.example",
    ACTIONS_ID_TOKEN_REQUEST_URL: "https://issuer.actions.githubusercontent.com/idtoken?api-version=2.0", ACTIONS_ID_TOKEN_REQUEST_TOKEN: "runner",
    GITHUB_REPOSITORY_ID: "12", GITHUB_SHA: operation.build.ref, GITHUB_RUN_ID: "100", SLOP_NATIVE_ENVIRONMENT: "native-publisher" };
  expect(workflowOperation(JSON.stringify(operation), env)).toEqual(operation);
  expect(workflowOperation(JSON.stringify(operation), { ...env, GITHUB_REPOSITORY: "Publisher/App" })).toEqual(operation);
  for (const [key, value] of [["GITHUB_RUN_ATTEMPT", "2"], ["GITHUB_SHA", "f".repeat(40)], ["GITHUB_REPOSITORY_ID", "99"],
    ["SLOP_NATIVE_CONTROL_ORIGIN", "https://attacker.example"], ["SLOP_NATIVE_TOOLS_SHA", "main"],
    ["GITHUB_REPOSITORY", "attacker/fork"], ["SLOP_NATIVE_ENVIRONMENT", "unprotected"], ["GITHUB_ACTIONS", "false"]]) {
    expect(() => workflowOperation(JSON.stringify(operation), { ...env, [key]: value })).toThrow("authority");
  }
  const dispatch = { ...operation, workflowSha: "d".repeat(40) };
  const dispatchEnv = { ...env, GITHUB_SHA: dispatch.workflowSha };
  expect(() => workflowOperation(JSON.stringify(dispatch), dispatchEnv)).toThrow("authority");
  const track = host === "macos" ? "AppStore" : host === "windows" ? "MicrosoftStore" : "GooglePlay";
  const release: Operation = { ...dispatch, release: { jobId: operation.id, name: "app" + packages[operation.build.target][1], sha256: "a".repeat(64), size: 10,
    artifactId: 50, track, idempotencyKey: "release-once", runId: 39, promote: false } };
  expect(workflowOperation(JSON.stringify(release), dispatchEnv)).toEqual(release);
  const url = env.SLOP_NATIVE_CONTROL_ORIGIN + "/api/v1/native/authorize";
  const grants = new Set<string>();
  const send: typeof fetch = async (input, init) => {
    const request = new Request(input, init);
    expect(request.redirect).toBe("error");
    if (request.method === "GET") {
      const issuer = new URL(request.url);
      const audience = issuer.searchParams.get("audience");
      issuer.searchParams.delete("audience");
      expect(issuer.href).toBe(env.ACTIONS_ID_TOKEN_REQUEST_URL);
      expect(request.headers.get("authorization")).toBe("Bearer runner");
      return Response.json({ value: audience });
    }
    expect(request.url).toBe(url);
    const stage = grants.size === 0 ? "prepare" : "execute";
    expect(await request.json()).toEqual({ operation: release, runId: 100, stage });
    expect(request.headers.get("authorization")).toBe("Bearer " + url + "/" + release.id + "/" + stage);
    if (grants.has(stage)) return new Response(null, { status: 409 });
    grants.add(stage);
    return new Response(null, { status: 204 });
  };
  await authorizeWorkflow(release, "prepare", dispatchEnv, send);
  await authorizeWorkflow(release, "execute", dispatchEnv, send);
  await expect(authorizeWorkflow(release, "execute", dispatchEnv, send)).rejects.toThrow("did not authorize");
  await expect(authorizeWorkflow(release, "execute", { ...dispatchEnv, ACTIONS_ID_TOKEN_REQUEST_URL: "https://attacker.example" }, send)).rejects.toThrow("OIDC");
  await expect(authorizeWorkflow(release, "execute", { ...dispatchEnv, SLOP_NATIVE_CONTROL_ORIGIN: "https://attacker.example" }, send)).rejects.toThrow("authority");
  const receipt = { operation, runId: 100, attempt: 1 as const, sequence: 1, issuedAt: Date.now(), status: "succeeded" as const, artifacts: [] };
  const privateKey = keys.privateKey.export({ format: "pem", type: "pkcs8" }).toString();
  const signed = signNativeReceipt(receipt, privateKey);
  expect(verify(null, Buffer.from(signed.payload), keys.publicKey, Buffer.from(signed.signature, "base64"))).toBe(true);
  expect(JSON.parse(signed.payload)).toEqual(receipt);
  const other = generateKeyPairSync("ed25519").privateKey.export({ format: "pem", type: "pkcs8" }).toString();
  expect(() => signNativeReceipt(receipt, other)).toThrow("differs");
  expect(JSON.stringify(signed)).not.toContain(privateKey);
});
