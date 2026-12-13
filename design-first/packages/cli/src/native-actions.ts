// spec/builds/index.md, "GitHub native execution keeps its authority and costs no Slop credits"
import { createPrivateKey, createPublicKey, sign } from "node:crypto";
import { mkdir, readFile, writeFile, appendFile, rm } from "node:fs/promises";
import { join } from "node:path";
import { Schema } from "effect";
import { GitHubNativeOperation, GitHubNativeReceipt, githubNativeArchive, type GitHubNativeOperation as Operation } from "@repo/native";
import { channels, digest, host, packageClient, packages, request, selectProfile, submit, tool, verifySubmission, type Settings } from "./native-host.ts";

export function signNativeReceipt(receipt: typeof GitHubNativeReceipt.Type, privateKey: string) {
  const checked = Schema.decodeUnknownSync(GitHubNativeReceipt)(receipt);
  const key = createPrivateKey(privateKey);
  const publicKey = createPublicKey(key).export({ format: "jwk" });
  if (publicKey.crv !== "Ed25519" || !publicKey.x || Buffer.from(publicKey.x, "base64url").toString("base64") !== checked.operation.binding.publisherKey) {
    throw new Error("Publisher receipt key differs from the approved binding");
  }
  const payload = JSON.stringify(checked);
  return { payload, signature: sign(null, Buffer.from(payload), key).toString("base64") };
}

function controlOrigin(operation: Operation, env: NodeJS.ProcessEnv) {
  const client = URL.parse(operation.client.url);
  if (!client || client.protocol !== "https:" || client.username || client.password || client.pathname !== "/api/v1/native/client" ||
      client.origin !== env.SLOP_NATIVE_CONTROL_ORIGIN) throw new Error("Invalid native control authority");
  return client.origin;
}

export function workflowOperation(raw: string, env: NodeJS.ProcessEnv) {
  const decoded = Schema.decodeUnknownOption(Schema.fromJsonString(GitHubNativeOperation))(raw);
  if (decoded._tag === "None") throw new Error("Invalid native workflow operation");
  const operation = decoded.value;
  controlOrigin(operation, env);
  if (env.GITHUB_ACTIONS !== "true" || env.GITHUB_EVENT_NAME !== "workflow_dispatch" || env.GITHUB_RUN_ATTEMPT !== "1" ||
      env.GITHUB_REPOSITORY?.toLowerCase() !== operation.binding.githubRepo.toLowerCase() || Number(env.GITHUB_REPOSITORY_ID) !== operation.binding.repositoryId ||
      env.GITHUB_SHA !== operation.workflowSha || (!operation.release && operation.workflowSha !== operation.build.ref) || operation.build.platform !== host ||
      !/^[1-9][0-9]*$/.test(env.GITHUB_RUN_ID ?? "") || !Number.isSafeInteger(Number(env.GITHUB_RUN_ID)) ||
      env.SLOP_NATIVE_ENVIRONMENT !== operation.binding.environment || !/^[a-f0-9]{40}$/.test(env.SLOP_NATIVE_TOOLS_SHA ?? "") ||
      operation.createdAt > Date.now() + 60_000) throw new Error("GitHub native execution does not match its authority");
  return operation;
}

export async function checkedWorkflow(operationId: string) {
  const event = Schema.fromJsonString(Schema.Struct({ inputs: Schema.Struct({ operation: Schema.NonEmptyString }) }));
  const parsed = Schema.decodeUnknownOption(event)(await readFile(process.env.GITHUB_EVENT_PATH ?? "", "utf8"));
  if (parsed._tag === "None") throw new Error("Missing GitHub native dispatch input");
  const operation = workflowOperation(parsed.value.inputs.operation, process.env);
  if (operation.id !== operationId) throw new Error("Unexpected native workflow operation");
  const head = await tool("git", ["rev-parse", "--verify", "HEAD"], process.cwd(), AbortSignal.timeout(30_000));
  if (head.stdout.trim() !== process.env.SLOP_NATIVE_TOOLS_SHA) throw new Error("Publisher tools checkout differs from the configured commit");
  return operation;
}

export async function authorizeWorkflow(operation: Operation, stage: "prepare" | "execute", env: NodeJS.ProcessEnv, send: typeof fetch = fetch) {
  const endpoint = controlOrigin(operation, env) + "/api/v1/native/authorize";
  const issuer = URL.parse(env.ACTIONS_ID_TOKEN_REQUEST_URL ?? "");
  const token = env.ACTIONS_ID_TOKEN_REQUEST_TOKEN;
  if (!issuer || issuer.protocol !== "https:" || !issuer.hostname.endsWith(".actions.githubusercontent.com") ||
      issuer.username || issuer.password || !token) throw new Error("GitHub OIDC is unavailable");
  issuer.searchParams.set("audience", endpoint + "/" + operation.id + "/" + stage);
  const response = await send(issuer, {
    redirect: "error", signal: AbortSignal.timeout(30_000), headers: { authorization: "Bearer " + token },
  });
  if (!response.ok) throw new Error("GitHub OIDC token request failed");
  const jwt = Schema.decodeUnknownOption(Schema.Struct({ value: Schema.NonEmptyString }))(await response.json());
  if (jwt._tag === "None") throw new Error("Missing GitHub OIDC token");
  const approved = await send(endpoint, {
    method: "POST", redirect: "error", signal: AbortSignal.timeout(30_000),
    headers: { authorization: "Bearer " + jwt.value.value, "content-type": "application/json" },
    body: JSON.stringify({ operation, runId: Number(env.GITHUB_RUN_ID), stage }),
  });
  if (approved.status !== 204) throw new Error("Slop did not authorize this native operation");
}

async function githubArtifact(op: Operation, token: string) {
  const approved = op.release;
  if (!approved || !token) throw new Error("Missing approved store artifact");
  const base = "https://api.github.com/repos/" + op.binding.githubRepo;
  const get = async (path: string) => {
    const response = await fetch(base + path, { redirect: "manual", signal: AbortSignal.timeout(30_000), headers: {
      authorization: "Bearer " + token, accept: "application/vnd.github+json", "x-github-api-version": "2026-03-10",
    } });
    if (!response.ok && response.status !== 302) throw new Error("GitHub artifact access failed");
    return response;
  };
  const run = Schema.decodeUnknownSync(Schema.Struct({ id: Schema.Number, head_sha: Schema.String, workflow_id: Schema.Number,
    run_attempt: Schema.Number, conclusion: Schema.String, display_title: Schema.String,
    repository: Schema.Struct({ id: Schema.Number }), head_repository: Schema.Struct({ id: Schema.Number }),
  }))(await (await get("/actions/runs/" + approved.runId)).json());
  if (run.id !== approved.runId || run.head_sha !== op.build.ref || run.workflow_id !== op.binding.nativeWorkflowId ||
      run.repository.id !== op.binding.repositoryId || run.head_repository.id !== op.binding.repositoryId ||
      run.run_attempt !== 1 || run.conclusion !== "success" || run.display_title !== approved.jobId) throw new Error("Store artifact source differs");
  const metadata = Schema.decodeUnknownSync(Schema.Struct({ id: Schema.Number, name: Schema.String, expired: Schema.Boolean,
    workflow_run: Schema.Struct({ id: Schema.Number, head_sha: Schema.String, repository_id: Schema.Number, head_repository_id: Schema.Number }),
  }))(await (await get("/actions/artifacts/" + approved.artifactId)).json());
  if (metadata.id !== approved.artifactId || metadata.name !== "native-package-" + approved.jobId + "-" + approved.name || metadata.expired ||
      metadata.workflow_run.id !== approved.runId || metadata.workflow_run.head_sha !== op.build.ref ||
      metadata.workflow_run.repository_id !== op.binding.repositoryId || metadata.workflow_run.head_repository_id !== op.binding.repositoryId) throw new Error("Store artifact provenance differs");
  let response = await get("/actions/artifacts/" + approved.artifactId + "/zip");
  if (response.status === 302) {
    const url = new URL(response.headers.get("location") ?? "");
    if (url.protocol !== "https:" || url.username || url.password ||
        !(url.hostname.endsWith(".blob.core.windows.net") || url.hostname.endsWith(".githubusercontent.com"))) throw new Error("Untrusted GitHub artifact URL");
    response = await fetch(url, { redirect: "error", signal: AbortSignal.timeout(60_000) });
  }
  if (!response.ok) throw new Error("Store artifact download failed");
  return githubNativeArchive.stream(response, { name: approved.name, size: approved.size, sha256: approved.sha256, url: "" });
}

export async function executeNativeWorkflow(config: Settings, operationId: string) {
  const op = await checkedWorkflow(operationId);
  const profile = selectProfile(config, op.build);
  const signingKey = process.env.SLOP_NATIVE_RECEIPT_KEY ?? "";
  const runId = Number(process.env.GITHUB_RUN_ID);
  const output = join(config.directory, op.id);
  await mkdir(output, { recursive: true, mode: 0o700 });
  const lock = join(output, "execution.json");
  await writeFile(lock, JSON.stringify(op), { flag: "wx", mode: 0o600 });
  const initial = { operation: op, runId, attempt: 1 as const, sequence: 1, issuedAt: Date.now(), artifacts: [], status: "submitted" as const };
  const authorize = async () => {
    await authorizeWorkflow(op, "execute", process.env);
    signNativeReceipt(initial, signingKey);
  };
  let result: typeof GitHubNativeReceipt.Type;
  if (op.release) {
    if (op.build.unsigned || channels[op.release.track] !== op.build.target || !op.release.name.endsWith(packages[op.build.target][1])) throw new Error("Unapproved store package or platform");
    const path = join(output, op.release.name);
    const stream = await githubArtifact(op, process.env.GH_TOKEN ?? "");
    const { pipeline } = await import("node:stream/promises");
    const { createWriteStream } = await import("node:fs");
    try { await pipeline(stream.body, createWriteStream(path, { flags: "wx", mode: 0o600 })); }
    catch (error) { await rm(path, { force: true }); throw error; }
    const input = { ...op.build, ...op.release, signingSecrets: { BUILD_NUMBER: String(op.build.build) } };
    verifySubmission(input, profile);
    await authorize();
    const revision = await submit(input, profile, path, AbortSignal.timeout(30 * 60_000), op.release.promote ? { revision: op.release.revision } : undefined);
    result = { ...initial, issuedAt: Date.now(), revision };
  } else {
    const response = await fetch(op.client.url, { redirect: "error", signal: AbortSignal.timeout(60_000) });
    if (!response.ok) throw new Error("Checked client download failed");
    const client = await response.text();
    if (client.length > 56 * 1024 * 1024 || digest(client) !== op.client.sha256) throw new Error("Checked client digest differs");
    const files = Schema.decodeUnknownSync(Schema.fromJsonString(request.fields.files))(client);
    await authorize();
    const artifacts = await packageClient({ ...op.build, files }, profile, output, AbortSignal.timeout(60 * 60_000));
    result = { ...initial, issuedAt: Date.now(), status: "succeeded", artifacts: artifacts.map((file) => ({ ...file, url: "" })) };
  }
  const receipt = join(output, "receipt.json");
  await writeFile(receipt, JSON.stringify(signNativeReceipt(result, signingKey)), { flag: "wx", mode: 0o600 });
  if (process.env.GITHUB_OUTPUT) {
    const preview = result.artifacts.find((file) => file.name.endsWith(packages[op.build.target][0]));
    const store = result.artifacts.find((file) => file.name.endsWith(packages[op.build.target][1]));
    const values = { operation: op.id, receipt, preview: preview ? join(output, preview.name) : "", store: store ? join(output, store.name) : "",
      preview_name: preview?.name ?? "", store_name: store?.name ?? "" };
    if (Object.values(values).some((value) => /[\r\n]/.test(value))) throw new Error("Invalid workflow output path");
    await appendFile(process.env.GITHUB_OUTPUT, Object.entries(values).map(([key, value]) => key + "=" + value + "\n").join(""));
  }
  return { id: op.id, status: result.status, receipt };
}

export async function reportStoreStatus(config: Settings, file: string) {
  const receipt = Schema.decodeUnknownSync(Schema.fromJsonString(GitHubNativeReceipt))(await readFile(file, "utf8"));
  selectProfile(config, receipt.operation.build);
  if (!receipt.operation.release || !["in_review", "released", "rejected"].includes(receipt.status) || receipt.sequence <= 1 ||
      Math.abs(Date.now() - receipt.issuedAt) > 300_000) throw new Error("A fresh, store-verified release status is required");
  const snap = receipt.operation.release.track === "SnapCandidate" || receipt.operation.release.track === "SnapStore";
  if ((receipt.revision && !snap) || (receipt.operation.release.track === "SnapCandidate" && receipt.status === "released" && !receipt.revision)) throw new Error("Confirm the Snap store revision");
  const envelope = signNativeReceipt(receipt, process.env.SLOP_NATIVE_RECEIPT_KEY ?? "");
  const origin = new URL(receipt.operation.client.url);
  if (origin.protocol !== "https:" || origin.username || origin.password || origin.pathname !== "/api/v1/native/client") throw new Error("Untrusted receipt destination");
  const response = await fetch(origin.origin + "/api/v1/native/receipts/" + receipt.operation.id, {
    method: "POST", redirect: "error", headers: { "content-type": "application/json" }, body: JSON.stringify(envelope), signal: AbortSignal.timeout(30_000),
  });
  if (response.status !== 204) throw new Error("Release receipt was not acknowledged");
  return { id: receipt.operation.id, status: receipt.status, sequence: receipt.sequence };
}
