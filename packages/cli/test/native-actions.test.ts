// spec/builds/index.md, "GitHub native execution keeps its authority and costs no Slop credits"
import { generateKeyPairSync, verify } from "node:crypto";
import { expect, it } from "vitest";
import type { GitHubNativeOperation as Operation } from "@repo/native";
import { signNativeReceipt, workflowOperation } from "../src/native-actions.ts";
import { host } from "../src/native-host.ts";

it('Bind publisher signing to the real workflow context (spec/builds/index.md, "GitHub native execution keeps its authority and costs no Slop credits")', () => {
  const keys = generateKeyPairSync("ed25519");
  const publicKey = keys.publicKey.export({ format: "jwk" });
  const operation: Operation = {
    id: "gha-" + "b".repeat(64), binding: { githubRepo: "publisher/app", githubCI: true, installationId: "11", repositoryId: 12,
      nativeWorkflowId: 13, mirrorAuthority: { epoch: "one" }, environment: "native-publisher", publisherKey: Buffer.from(publicKey.x!, "base64url").toString("base64") },
    build: { org: "org_a", project: "prj_a", target: host === "macos" ? "ios" : host === "windows" ? "windows" : "android",
      platform: host === "macos" ? "macos" : host === "windows" ? "windows" : "linux", appId: "com.test.app", version: "1.0.0",
      clientReference: "approved-target", build: 2, ref: "a".repeat(40), unsigned: false },
    workflowSha: "a".repeat(40), client: { url: "https://checked.example/client", sha256: "c".repeat(64) }, createdAt: Date.now(),
  };
  const env = { GITHUB_ACTIONS: "true", GITHUB_EVENT_NAME: "workflow_dispatch", GITHUB_RUN_ATTEMPT: "1", GITHUB_REPOSITORY: "publisher/app",
    GITHUB_REPOSITORY_ID: "12", GITHUB_SHA: operation.build.ref, GITHUB_RUN_ID: "100", SLOP_NATIVE_ENVIRONMENT: "native-publisher" };
  expect(workflowOperation(JSON.stringify(operation), env)).toEqual(operation);
  expect(workflowOperation(JSON.stringify(operation), { ...env, GITHUB_REPOSITORY: "Publisher/App" })).toEqual(operation);
  for (const [key, value] of [["GITHUB_RUN_ATTEMPT", "2"], ["GITHUB_SHA", "f".repeat(40)], ["GITHUB_REPOSITORY_ID", "99"],
    ["GITHUB_REPOSITORY", "attacker/fork"], ["SLOP_NATIVE_ENVIRONMENT", "unprotected"], ["GITHUB_ACTIONS", "false"]]) {
    expect(() => workflowOperation(JSON.stringify(operation), { ...env, [key]: value })).toThrow("authority");
  }
  const receipt = { operation, runId: 100, attempt: 1 as const, sequence: 1, issuedAt: Date.now(), status: "succeeded" as const, artifacts: [] };
  const privateKey = keys.privateKey.export({ format: "pem", type: "pkcs8" }).toString();
  const signed = signNativeReceipt(receipt, privateKey);
  expect(verify(null, Buffer.from(signed.payload), keys.publicKey, Buffer.from(signed.signature, "base64"))).toBe(true);
  expect(JSON.parse(signed.payload)).toEqual(receipt);
  const other = generateKeyPairSync("ed25519").privateKey.export({ format: "pem", type: "pkcs8" }).toString();
  expect(() => signNativeReceipt(receipt, other)).toThrow("differs");
  expect(JSON.stringify(signed)).not.toContain(privateKey);
});
