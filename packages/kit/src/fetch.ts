// spec/projects/index.md, "Story: Keep my work mine"; spec/checks/index.md, "Story: Check every change"
const redirectStatuses = new Set([301, 302, 303, 307, 308]);

export async function fetchWithoutRedirect(input: URL | string, init?: RequestInit, fetcher: typeof globalThis.fetch = globalThis.fetch): Promise<Response> {
  const response = await fetcher(input, { ...init, redirect: "manual" });
  if (!redirectStatuses.has(response.status)) return response;
  await response.body?.cancel().catch(() => undefined);
  throw new TypeError("Upstream redirected a request");
}
