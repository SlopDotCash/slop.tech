import { type Permit, restFetch } from "./rest.ts";

export type RepoHost = {
  readonly apiUrl: string;
  readonly accountId: string;
  readonly namespace: string;
  readonly token: string;
  readonly permit: Permit;
};

export type RepoRef = { readonly org: string; readonly project: string };

export type Pushed = { readonly id: string; readonly org: string; readonly project: string; readonly thread: string; readonly sha: string; readonly via: "edge" | "direct" };

type Command = { readonly old: string; readonly sha: string; readonly ref: string };

const zero = "0".repeat(40);
const decoder = new TextDecoder();

const concat = (chunks: ReadonlyArray<Uint8Array>) => {
  const out = new Uint8Array(chunks.reduce((sum, chunk) => sum + chunk.byteLength, 0));
  chunks.reduce((at, chunk) => (out.set(chunk, at), at + chunk.byteLength), 0);
  return out;
};

const pktLines = (bytes: Uint8Array) => {
  const lines: Uint8Array[] = [];
  let at = 0;
  while (at + 4 <= bytes.byteLength) {
    const size = Number.parseInt(decoder.decode(bytes.subarray(at, at + 4)), 16);
    if (Number.isNaN(size)) return { lines, flushed: false };
    if (size === 0) return { lines, flushed: true };
    if (size < 4 || at + size > bytes.byteLength) return { lines, flushed: false };
    lines.push(bytes.subarray(at + 4, at + size));
    at += size;
  }
  return { lines, flushed: false };
};

const shallowLine = /^shallow [0-9a-f]{40}$/;
const commandLine = /^([0-9a-f]{40}) ([0-9a-f]{40}) (\S+)$/;

type Commands = { readonly commands: ReadonlyArray<Command>; readonly reported: boolean };

const reports = new Set(["report-status", "report-status-v2"]);

const commandsOf = (lines: ReadonlyArray<Uint8Array>): Commands | undefined => {
  const commands: Command[] = [];
  let reported = false;
  for (const line of lines) {
    const text = decoder.decode(line).replace(/\n$/, "");
    if (commands.length === 0 && shallowLine.test(text)) continue;
    const [command = "", capabilities, ...more] = text.split("\0");
    const parsed = commandLine.exec(command);
    if (parsed === null || more.length > 0 || (capabilities !== undefined && commands.length > 0)) return undefined;
    if (commands.length === 0) reported = (capabilities ?? "").split(" ").some((capability) => reports.has(capability));
    commands.push({ old: parsed[1]!, sha: parsed[2]!, ref: parsed[3]! });
  }
  return { commands, reported };
};

const reportOf = (body: Uint8Array) => {
  const { lines } = pktLines(body);
  const sideband = lines.length > 0 && lines[0]![0]! <= 3;
  const report = sideband ? pktLines(concat(lines.filter((line) => line[0] === 1).map((line) => line.subarray(1)))).lines : lines;
  const text = report.map((line) => decoder.decode(line).trim());
  return { unpacked: text.includes("unpack ok"), statuses: text.filter((line) => line.startsWith("ok ") || line.startsWith("ng ")) };
};

const namesARefTwice = (commands: ReadonlyArray<Command>) => new Set(commands.map((command) => command.ref)).size !== commands.length;

export const repoName = ({ org, project }: RepoRef) => `${org}--${project}`;
export const pushId = ({ org, project }: RepoRef, ref: string, sha: string) => `repo:${org}/${project}:${ref}:${sha}`;
const pushedOf = (repo: RepoRef, ref: string, sha: string, via: Pushed["via"]): Pushed => ({ id: pushId(repo, ref, sha), org: repo.org, project: repo.project, thread: threadOf(ref), sha, via });
const threadOf = (ref: string) => ref.replace(/^refs\/heads\//, "");

export class PushTooLarge extends Error {
  constructor(readonly limit: number) {
    super(`this push is larger than the ${limit} bytes the git edge accepts; push with a repository token from the repoToken tool instead`);
  }
}

export class RepoMissing extends Error {
  constructor(readonly repo: RepoRef) {
    super(`there is no repository for ${repo.org}/${repo.project}`);
  }
}

const reposUrl = (host: RepoHost, repo: RepoRef) => `${host.apiUrl}/client/v4/accounts/${encodeURIComponent(host.accountId)}/artifacts/namespaces/${encodeURIComponent(host.namespace)}/repos/${encodeURIComponent(repoName(repo))}`;

async function artifacts<T>(host: RepoHost, repo: RepoRef, path: string, init: RequestInit = {}) {
  const response = await restFetch(host.permit, `${reposUrl(host, repo)}${path}`, { ...init, headers: { authorization: `Bearer ${host.token}`, "content-type": "application/json" } });
  if (response.status === 404) throw new RepoMissing(repo);
  const envelope = (await response.json()) as { readonly success: boolean; readonly result: T };
  if (!envelope.success) throw new Error(`artifacts refused ${init.method ?? "GET"} ${path || "/"} for ${repoName(repo)}: ${response.status}`);
  return envelope.result;
}

type Scope = "read" | "write";
type RepoToken = { readonly plaintext: string; readonly expiresAt: string };

const edgeTokenTtl = 300;
const edgeTokenMargin = 60_000;
const remotes = new Map<string, string>();
const edgeTokens = new Map<string, RepoToken>();
const directTokenTtl = 600;
const directTokenLeft = 300_000;
const directTokens = new Map<string, Map<string, RepoToken>>();

const forget = (host: RepoHost, repo: RepoRef) => {
  remotes.delete(reposUrl(host, repo));
  directTokens.delete(reposUrl(host, repo));
  for (const scope of ["read", "write"] as const) edgeTokens.delete(`${reposUrl(host, repo)} ${scope}`);
};

async function remoteOf(host: RepoHost, repo: RepoRef) {
  const known = remotes.get(reposUrl(host, repo));
  if (known !== undefined) return known;
  const { remote } = await artifacts<{ readonly remote: string }>(host, repo, "");
  remotes.set(reposUrl(host, repo), remote);
  return remote;
}

async function minted(host: RepoHost, repo: RepoRef, scope: Scope, ttl: number) {
  try {
    return await artifacts<RepoToken>(host, repo, "/tokens", { method: "POST", body: JSON.stringify({ scope, ttl }) });
  } catch (error) {
    if (error instanceof RepoMissing) forget(host, repo);
    throw error;
  }
}

async function edgeUpstreamOf(host: RepoHost, repo: RepoRef, scope: Scope) {
  const remote = await remoteOf(host, repo);
  const key = `${reposUrl(host, repo)} ${scope}`;
  const held = edgeTokens.get(key);
  if (held !== undefined && Date.parse(held.expiresAt) - Date.now() > edgeTokenMargin) return { remote, token: held };
  const token = await minted(host, repo, scope, edgeTokenTtl);
  edgeTokens.set(key, token);
  return { remote, token };
}

const basic = (token: string) => `Basic ${btoa(`x:${token}`)}`;

const refusedUpstream = (host: RepoHost, repo: RepoRef, response: Response) => {
  if (response.status === 401 || response.status === 403 || response.status === 404) forget(host, repo);
  return response;
};

type Metered = "complete" | "cut" | "tooLarge";
const maxDiscardBytes = 4 * 1024 * 1024;

type Head = { readonly reader: ReadableStreamDefaultReader<Uint8Array>; readonly chunks: ReadonlyArray<Uint8Array>; readonly commands: Commands | undefined };

async function headOf(source: ReadableStream<Uint8Array>): Promise<Head> {
  const reader = source.getReader();
  const chunks: Uint8Array[] = [];
  let seen = 0;
  while (seen < 65_536) {
    const next = await reader.read().catch(() => undefined);
    if (next === undefined || next.done) break;
    chunks.push(next.value);
    seen += next.value.byteLength;
    const { lines, flushed } = pktLines(concat(chunks));
    if (flushed) return { reader, chunks, commands: commandsOf(lines) };
  }
  return { reader, chunks, commands: undefined };
}

function meter({ reader, chunks }: Head, limit: number) {
  const ahead = [...chunks];
  const verdict = Promise.withResolvers<Metered>();
  const upstream = new AbortController();
  let seen = 0;
  const stream = new ReadableStream<Uint8Array>({
    async pull(controller) {
      let next: ReadableStreamReadResult<Uint8Array>;
      try {
        const buffered = ahead.shift();
        next = buffered === undefined ? await reader.read() : { done: false, value: buffered };
      } catch (error) {
        verdict.resolve("cut");
        return controller.error(error);
      }
      if (next.done) {
        verdict.resolve("complete");
        return controller.close();
      }
      const chunk = next.value;
      seen += chunk.byteLength;
      if (seen > limit) {
        const refused = new PushTooLarge(limit);
        await drainBounded(reader, maxDiscardBytes - seen);
        verdict.resolve("tooLarge");
        upstream.abort(refused);
        return controller.error(refused);
      }
      controller.enqueue(chunk);
    },
    cancel(reason) {
      verdict.resolve("cut");
      return reader.cancel(reason);
    },
  });
  return { stream, signal: upstream.signal, verdict: verdict.promise };
}

const refusalOf = (read: Commands | undefined) =>
  read === undefined
    ? "the git edge reads only shallow lines and plain ref updates before the pack, in its first 64 KiB; push without a push certificate, or with a repository token from the repoToken tool"
    : read.commands.length > 0 && !read.reported
      ? "the git edge records a push from git's report of it; ask for report-status or report-status-v2 on the first command, as git push does"
      : namesARefTwice(read.commands)
        ? "this push names a ref more than once; name each ref once"
        : undefined;

const badPush = (why: string) => new Response(`${why}\n`, { status: 400, headers: { "content-type": "text/plain" } });

const tooLarge = (limit: number) => new Response(`${new PushTooLarge(limit).message}\n`, { status: 413, headers: { "content-type": "text/plain", connection: "close" } });

async function drainBounded(reader: Head["reader"], maxBytes: number) {
  let seen = 0;
  try {
    while (seen < maxBytes) {
      const next = await reader.read();
      if (next.done) break;
      seen += next.value.byteLength;
    }
  } catch {
    return;
  } finally {
    await reader.cancel().catch(() => undefined);
  }
}

export type GitProxy = {
  readonly request: Request;
  readonly host: RepoHost;
  readonly repo: RepoRef;
  readonly route: GitRoute;
  readonly limit: number;
  readonly deliver: (pushed: Pushed) => Promise<unknown>;
  readonly waitUntil: (work: Promise<unknown>) => void;
};

type GitService = "git-upload-pack" | "git-receive-pack";
export type GitRoute = { readonly service: GitService; readonly advertise: boolean };

const services: ReadonlyArray<GitService> = ["git-upload-pack", "git-receive-pack"];

export const gitRouteOf = (request: Request, rest: string): GitRoute | undefined => {
  if (request.method === "GET" && rest === "/info/refs") {
    const asked = new URL(request.url).searchParams.get("service");
    const service = services.find((name) => name === asked);
    return service === undefined ? undefined : { service, advertise: true };
  }
  const service = request.method === "POST" ? services.find((name) => rest === `/${name}`) : undefined;
  return service === undefined ? undefined : { service, advertise: false };
};

export const isPush = (route: GitRoute) => route.service === "git-receive-pack";

const upstreamPathOf = (route: GitRoute) => (route.advertise ? `/info/refs?service=${route.service}` : `/${route.service}`);

export async function proxyGit({ request, host, repo, route, limit, deliver, waitUntil }: GitProxy) {
  const pushing = isPush(route);
  const declared = Number(request.headers.get("content-length") ?? "0");
  if (pushing && declared > limit) {
    if (request.body) await drainBounded(request.body.getReader(), Math.min(declared, maxDiscardBytes));
    return tooLarge(limit);
  }
  const head = pushing && !route.advertise ? await headOf(request.body ?? new Blob().stream()) : undefined;
  const refused = head === undefined ? undefined : refusalOf(head.commands);
  if (head && refused !== undefined) {
    await head.reader.cancel().catch(() => undefined);
    return badPush(refused);
  }
  const { remote, token } = await edgeUpstreamOf(host, repo, pushing ? "write" : "read");
  const headers = new Headers({ authorization: basic(token.plaintext) });
  for (const name of ["content-type", "accept", "git-protocol", "content-encoding", "user-agent"]) {
    const value = request.headers.get(name);
    if (value !== null) headers.set(name, value);
  }
  const target = `${remote}${upstreamPathOf(route)}`;
  if (!head) return refusedUpstream(host, repo, await fetch(target, { method: request.method, headers, body: route.advertise ? undefined : request.body }));
  const metered = meter(head, limit);
  const sent = fetch(target, { method: "POST", headers, body: metered.stream, signal: metered.signal }).catch((error: unknown) => {
    if (metered.signal.aborted) return "tooLarge" as const;
    throw error;
  });
  const overflowed = metered.verdict.then((verdict) => (verdict === "tooLarge" ? ("tooLarge" as const) : new Promise<never>(() => undefined)));
  const exchange = Promise.race([sent, overflowed]).then(async (upstream) => {
    if (upstream === "tooLarge") return { response: tooLarge(limit), delivered: Promise.resolve() };
    if (!upstream.ok || !upstream.body) return { response: refusedUpstream(host, repo, upstream), delivered: Promise.resolve() };
    if ((await metered.verdict) === "tooLarge") {
      await upstream.body.cancel().catch(() => undefined);
      return { response: tooLarge(limit), delivered: Promise.resolve() };
    }
    const [toPusher, toLedger] = upstream.body.tee();
    const delivered = deliverReported(toLedger, head.commands?.commands ?? [], (command) => deliver(pushedOf(repo, command.ref, command.sha, "edge")));
    return { response: new Response(toPusher.pipeThrough(new TransformStream<Uint8Array, Uint8Array>({ flush: () => delivered })), { status: upstream.status, headers: upstream.headers }), delivered };
  });
  waitUntil(exchange.then(({ delivered }) => delivered));
  return (await exchange).response;
}

async function deliverReported(report: ReadableStream<Uint8Array>, commands: ReadonlyArray<Command>, deliver: (command: Command) => Promise<unknown>) {
  const { unpacked, statuses } = reportOf(new Uint8Array(await new Response(report).arrayBuffer()));
  if (!unpacked) return;
  for (const command of commands.filter((command, at) => command.sha !== zero && statuses[at] === `ok ${command.ref}`)) await deliver(command);
}

export async function repoToken(host: RepoHost, repo: RepoRef, holder: string) {
  const remote = await remoteOf(host, repo);
  const holders = directTokens.get(reposUrl(host, repo)) ?? new Map<string, RepoToken>();
  const held = holders.get(holder);
  const token = held !== undefined && Date.parse(held.expiresAt) - Date.now() > directTokenLeft ? held : await minted(host, repo, "write", directTokenTtl);
  directTokens.set(reposUrl(host, repo), holders.set(holder, token));
  return { remote, token: token.plaintext, expiresAt: token.expiresAt };
}

export async function confirmPushed(host: RepoHost, repo: RepoRef, ref: string, sha: string): Promise<Pushed | undefined> {
  const { remote, token } = await edgeUpstreamOf(host, repo, "read");
  const response = refusedUpstream(host, repo, await fetch(`${remote}/info/refs?service=git-upload-pack`, { headers: { authorization: basic(token.plaintext) } }));
  const advertisement = new Uint8Array(await response.arrayBuffer());
  const service = pktLines(advertisement);
  const serviceBytes = service.lines.reduce((sum, line) => sum + line.byteLength + 4, 0) + 4;
  const { lines } = pktLines(advertisement.subarray(serviceBytes));
  const advertised = new Map(
    lines.flatMap((line) => {
      const [objectId, name] = decoder.decode(line).split("\0")[0]!.trim().split(" ");
      return objectId && name ? [[name, objectId] as const] : [];
    }),
  );
  return advertised.get(ref) === sha ? pushedOf(repo, ref, sha, "direct") : undefined;
}
