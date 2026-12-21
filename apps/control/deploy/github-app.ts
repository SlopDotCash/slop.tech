import { createPrivateKey } from "node:crypto";
import * as Option from "effect/Option";
import * as Redacted from "effect/Redacted";
import * as Schema from "effect/Schema";

const pkcs8 = Schema.makeFilter((pem: string) => {
  if (!pem.startsWith("-----BEGIN PRIVATE KEY-----")) return false;
  try {
    return createPrivateKey(pem).asymmetricKeyType === "rsa";
  } catch {
    return false;
  }
});

const GitHubApp = Schema.fromJsonString(Schema.Struct({
  GITHUB_APP_ID: Schema.String.check(Schema.isPattern(/^[1-9][0-9]*$/)),
  GITHUB_APP_PRIVATE_KEY: Schema.String.check(pkcs8),
  GITHUB_APP_CLIENT_ID: Schema.String.check(Schema.isPattern(/^\S+$/)),
  GITHUB_APP_CLIENT_SECRET: Schema.String.check(Schema.isPattern(/^\S+$/)),
  GITHUB_WEBHOOK_SECRET: Schema.String.check(Schema.isPattern(/^\S{16,}$/)),
}));

export function githubAppConfig(raw: string | undefined): Record<string, Redacted.Redacted<string>> {
  const text = raw?.trim();
  if (!text) return {};
  const app = Schema.decodeUnknownOption(GitHubApp, { onExcessProperty: "error" })(text);
  if (Option.isNone(app)) {
    throw new Error("SLOP_GITHUB_APP must be a JSON object with GITHUB_APP_ID, a PKCS#8 GITHUB_APP_PRIVATE_KEY, GITHUB_APP_CLIENT_ID, GITHUB_APP_CLIENT_SECRET and GITHUB_WEBHOOK_SECRET.");
  }
  return Object.fromEntries(Object.entries(app.value).map(([name, value]) => [name, Redacted.make(value)]));
}
