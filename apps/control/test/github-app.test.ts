// spec/projects/index.md, "A builder turns the mirror to their own GitHub on and off, and a mirrored project is reviewed there"
import { generateKeyPairSync } from "node:crypto";
import * as Redacted from "effect/Redacted";
import { expect, test } from "vitest";
import { githubAppConfig } from "../deploy/github-app.ts";

const citation = 'spec/projects/index.md, "A builder turns the mirror to their own GitHub on and off, and a mirrored project is reviewed there"';

test(`A deployment takes a whole GitHub App or none, and never repeats its secrets (${citation})`, () => {
  const { privateKey } = generateKeyPairSync("rsa", { modulusLength: 2048 });
  const app = {
    GITHUB_APP_ID: "123",
    GITHUB_APP_PRIVATE_KEY: privateKey.export({ type: "pkcs8", format: "pem" }).toString(),
    GITHUB_APP_CLIENT_ID: "Iv23fixture",
    GITHUB_APP_CLIENT_SECRET: "client-secret-fixture",
    GITHUB_WEBHOOK_SECRET: "webhook-secret-fixture",
  };
  expect(githubAppConfig(undefined)).toEqual({});
  expect(githubAppConfig("  ")).toEqual({});
  const taken = githubAppConfig(JSON.stringify(app));
  expect(JSON.stringify(taken)).not.toContain("secret-fixture");
  expect(Object.fromEntries(Object.entries(taken).map(([name, value]) => [name, Redacted.value(value)]))).toEqual(app);
  const refused = [
    "not json",
    JSON.stringify({ ...app, GITHUB_APP_PRIVATE_KEY: privateKey.export({ type: "pkcs1", format: "pem" }) }),
    JSON.stringify({ ...app, GITHUB_APP_PRIVATE_KEY: "-----BEGIN PRIVATE KEY-----\nAAAA\n-----END PRIVATE KEY-----" }),
    JSON.stringify({ ...app, AUTH_SECRET: "extra" }),
    ...Object.keys(app).map((name) => JSON.stringify({ ...app, [name]: "" })),
  ];
  for (const raw of refused) {
    let message = "";
    try { githubAppConfig(raw); } catch (error) { message = String(error); }
    expect(message).toContain("SLOP_GITHUB_APP must be");
    expect(message).not.toContain("secret-fixture");
  }
});
