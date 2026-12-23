import { type Permit, restFetch } from "./rest.ts";

export type PreviewTarget = {
  readonly apiUrl: string;
  readonly accountId: string;
  readonly token: string;
  readonly namespace: string;
  readonly permit: Permit;
};

export type TenantBundle = {
  readonly mainModule: string;
  readonly code: string;
  readonly durableObjects: ReadonlyArray<{ readonly binding: string; readonly className: string }>;
  readonly migrations: ReadonlyArray<Migration>;
  readonly assets: Readonly<Record<string, string>>;
};

export type Migration = { readonly tag: string; readonly new_sqlite_classes?: ReadonlyArray<string>; readonly deleted_classes?: ReadonlyArray<string> };

type CloudflareEnvelope<T> = { readonly success: boolean; readonly errors: ReadonlyArray<{ readonly code: number; readonly message: string }>; readonly result: T };

export class CloudflareRefused extends Error {
  constructor(readonly step: string, readonly status: number, readonly errors: ReadonlyArray<{ readonly code: number; readonly message: string }>) {
    super(`${step}: ${status} ${errors.map((error) => `${error.code} ${error.message}`).join("; ")}`);
  }
}

const call = async <T>(step: string, response: Response): Promise<T> => {
  const envelope = (await response.json()) as CloudflareEnvelope<T>;
  if (!response.ok || !envelope.success) throw new CloudflareRefused(step, response.status, envelope.errors);
  return envelope.result;
};

const hex = (bytes: ArrayBuffer) => [...new Uint8Array(bytes)].map((byte) => byte.toString(16).padStart(2, "0")).join("");
const base64 = (text: string) => {
  const bytes = new TextEncoder().encode(text);
  const binary: string[] = [];
  for (let at = 0; at < bytes.byteLength; at += 32_768) binary.push(String.fromCharCode(...bytes.subarray(at, at + 32_768)));
  return btoa(binary.join(""));
};
const hashOf = async (file: string, body: string) => hex(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(`${base64(body)}${file.slice(file.lastIndexOf("."))}`))).slice(0, 32);
const typeOf = (file: string) => (file.endsWith(".html") ? "text/html" : file.endsWith(".js") ? "text/javascript" : file.endsWith(".css") ? "text/css" : "application/octet-stream");

export const scriptName = /^[a-z0-9][a-z0-9_-]{0,62}$/;

export const previewScriptOf = (org: string, project: string, thread: string) => {
  const script = `${org}--${project}--t${thread}`;
  return scriptName.test(script) ? script : undefined;
};

const migrationsAfter = (bundle: TenantBundle, current: string | undefined) => {
  const at = current === undefined ? 0 : bundle.migrations.findIndex((migration) => migration.tag === current) + 1;
  if (at === 0 && current !== undefined) throw new CloudflareRefused("migrations", 409, [{ code: 0, message: `the script is at migration ${current}, which this bundle does not list` }]);
  const pending = bundle.migrations.slice(at);
  const last = pending.at(-1);
  if (!last) return undefined;
  return { ...(current === undefined ? {} : { old_tag: current }), new_tag: last.tag, steps: pending.map(({ tag: _tag, ...step }) => step) };
};

export async function uploadPreview(target: PreviewTarget, script: string, bundle: TenantBundle, tags: ReadonlyArray<string>) {
  if (!scriptName.test(script)) throw new CloudflareRefused("script-name", 400, [{ code: 0, message: `${JSON.stringify(script)} is not a Worker script name` }]);
  const scriptUrl = `${target.apiUrl}/client/v4/accounts/${encodeURIComponent(target.accountId)}/workers/dispatch/namespaces/${encodeURIComponent(target.namespace)}/scripts/${script}`;
  const deployer = { authorization: `Bearer ${target.token}` };
  const existing = await restFetch(target.permit, scriptUrl, { headers: deployer });
  const current = existing.status === 404 ? undefined : (await call<{ readonly script: { readonly migration_tag?: string } }>("script-get", existing)).script.migration_tag;
  const migrations = migrationsAfter(bundle, current);
  const files = await Promise.all(Object.entries(bundle.assets).map(async ([file, body]) => ({ file, body, hash: await hashOf(file, body), size: new TextEncoder().encode(body).byteLength })));
  const session = await call<{ readonly jwt: string; readonly buckets?: ReadonlyArray<ReadonlyArray<string>> }>(
    "assets-upload-session",
    await restFetch(target.permit, `${scriptUrl}/assets-upload-session`, {
      method: "POST",
      headers: { ...deployer, "content-type": "application/json" },
      body: JSON.stringify({ manifest: Object.fromEntries(files.map(({ file, hash, size }) => [file, { hash, size }])) }),
    }),
  );
  let completion = session.jwt;
  for (const bucket of session.buckets ?? []) {
    const form = new FormData();
    for (const hash of bucket) {
      const asset = files.find((file) => file.hash === hash);
      if (!asset) throw new CloudflareRefused("assets-upload", 400, [{ code: 0, message: `bucket names unknown hash ${hash}` }]);
      form.append(hash, new File([base64(asset.body)], hash, { type: typeOf(asset.file) }));
    }
    const uploaded = await call<{ readonly jwt?: string }>(
      "assets-upload",
      await restFetch(target.permit, `${target.apiUrl}/client/v4/accounts/${encodeURIComponent(target.accountId)}/workers/assets/upload?base64=true`, { method: "POST", headers: { authorization: `Bearer ${session.jwt}` }, body: form }),
    );
    completion = uploaded.jwt ?? completion;
  }
  const metadata = {
    main_module: bundle.mainModule,
    compatibility_date: "2026-11-01",
    bindings: [
      ...bundle.durableObjects.map(({ binding, className }) => ({ type: "durable_object_namespace", name: binding, class_name: className })),
      { type: "assets", name: "ASSETS" },
    ],
    ...(migrations ? { migrations } : {}),
    assets: { jwt: completion, config: { html_handling: "auto-trailing-slash", not_found_handling: "single-page-application" } },
    tags,
  };
  const form = new FormData();
  form.append("metadata", new Blob([JSON.stringify(metadata)], { type: "application/json" }));
  form.append(bundle.mainModule, new File([bundle.code], bundle.mainModule, { type: "application/javascript+module" }));
  return call<{ readonly id: string; readonly etag: string; readonly has_assets: boolean }>("script-upload", await restFetch(target.permit, scriptUrl, { method: "PUT", headers: deployer, body: form }));
}
