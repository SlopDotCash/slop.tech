// spec/checks/index.md, "Story: Check every change"
import { Option, Schema } from "effect";
import { fetchWithoutRedirect } from "./fetch.platform.ts";

export async function downloadManifest(config: { readonly apiUrl: string; readonly apiKey: string }, sandbox: string, manifestPath: string): Promise<string> {
  const base = config.apiUrl.replace(/\/+$/, "")
  const signed = await fetchWithoutRedirect(`${base}/sandboxes/${encodeURIComponent(sandbox)}/files/download-url`, {
    method: "POST",
    headers: {
      authorization: `Bearer ${config.apiKey}`,
      "content-type": "application/json",
    },
    body: JSON.stringify({ path: manifestPath, ttlSeconds: 60 }),
  })
  const Download = Schema.Struct({ url: Schema.String, method: Schema.Literal("GET"), path: Schema.Literal(manifestPath) })
  const url = signed.ok ? Schema.decodeUnknownOption(Download)(await signed.json()) : Option.none()
  if (Option.isNone(url)) throw new Error("Boat did not authorize the artifact download")
  const target = new URL(url.value.url)
  if (target.protocol !== "https:" && !(target.protocol === "http:" && new URL(base).origin === target.origin)) {
    throw new Error("Invalid Boat artifact URL")
  }
  if (target.username || target.password) throw new Error("Invalid Boat artifact credentials")
  const artifact = await fetchWithoutRedirect(target)
  if (!artifact.ok || artifact.body === null) throw new Error("Boat artifact download failed")
  const reader = artifact.body.getReader()
  const decoder = new TextDecoder("utf-8", { fatal: true })
  let size = 0
  let text = ""
  try {
    for (;;) {
      const chunk = await reader.read()
      if (chunk.done) return text + decoder.decode()
      const bytes: unknown = chunk.value
      if (!(bytes instanceof Uint8Array)) throw new Error("Boat artifact stream did not return bytes")
      size += bytes.byteLength
      if (size > 12 * 1024 * 1024) throw new Error("Boat artifact manifest is too large")
      text += decoder.decode(bytes, { stream: true })
    }
  } finally {
    await reader.cancel().catch(() => undefined)
  }
}
