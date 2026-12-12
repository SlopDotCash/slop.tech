export interface Sent { readonly method: string; readonly headers: Record<string, string>; readonly body?: string }

export interface Received { readonly status: number; readonly text: string; readonly headers: Record<string, string> }

const kept = ["www-authenticate", "mcp-session-id", "allow", "content-type", "set-cookie", "cache-control"];

/** @throws {never} */
async function firstEvents(body: ReadableStream<Uint8Array> | null, events: number): Promise<string> {
  if (body === null) return "";
  const reader = body.getReader();
  const decoder = new TextDecoder();
  let text = "";
  while (text.split("\n\n").length <= events) {
    const { done, value } = await reader.read();
    if (done) return text;
    text += decoder.decode(value, { stream: true });
  }
  await reader.cancel();
  return text;
}

/** @throws {never} */
export async function sendTo(handler: (request: Request) => Promise<Response>, url: string, sent: Sent, events = 0): Promise<Received> {
  const response = await handler(new Request(url, sent));
  const streamed = response.headers.get("content-type") === "text/event-stream";
  const text = streamed ? await firstEvents(response.body, events) : await response.text();
  const headers = Object.fromEntries(kept.flatMap((name) => {
    const value = response.headers.get(name);
    return value === null ? [] : [[name, value]];
  }));
  return { status: response.status, text, headers };
}

export interface Opened {
  readonly status: number;
  readonly next: () => Promise<string | undefined>;
  readonly close: () => Promise<void>;
}

/** @throws {never} */
export async function openEvents(handler: (request: Request) => Promise<Response>, url: string, sent: Sent): Promise<Opened> {
  const response = await handler(new Request(url, sent));
  const reader: ReadableStreamDefaultReader<Uint8Array> | undefined = response.body?.getReader();
  const decoder = new TextDecoder();
  let buffered = "";
  return {
    status: response.status,
    next: async () => {
      while (!buffered.includes("\n\n")) {
        const read = await reader?.read();
        if (read === undefined || read.done) return undefined;
        buffered += decoder.decode(read.value, { stream: true });
      }
      const end = buffered.indexOf("\n\n") + 2;
      const event = buffered.slice(0, end);
      buffered = buffered.slice(end);
      return event;
    },
    close: async () => {
      await reader?.cancel();
    },
  };
}

export interface Sse { readonly sub: string; readonly frame?: { readonly state: unknown } }

/** @throws {SyntaxError} */
export function sseEvents(text: string): ReadonlyArray<readonly [string, Sse]> {
  return text.split("\n\n").filter((event) => event !== "").map((event) => {
    const [name = "", data = ""] = event.split("\n").map((line) => line.replace(/^(event|data): /, ""));
    return [name, JSON.parse(data) as Sse] as const;
  });
}

/** @throws {never} */
export async function hmacOf(secret: string, body: Uint8Array | string): Promise<string> {
  const bytes = typeof body === "string" ? new TextEncoder().encode(body) : new Uint8Array(body);
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const signed = await crypto.subtle.sign("HMAC", key, bytes);
  return [...new Uint8Array(signed)].map((byte) => byte.toString(16).padStart(2, "0")).join("");
}
