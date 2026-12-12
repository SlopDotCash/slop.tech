import { DurableObject } from "cloudflare:workers";
import { requireMcpAuth } from "@better-auth/mcp";
import { runPromise } from "effect/Effect";
import { agentAuthorized } from "../../src/agent-connections.auth.vibe";
import { agentScope, ensureAuthSchema, isSlug, makeAuth, mcpResource, memberRoles, type Auth } from "../../src/auth.vibe";
import { systemClock, twinClock } from "../../src/clock.vibe";
import { may, seated, type Permission, type Role } from "../../gen/identity.ts";
import { confirmPushed, gitRouteOf, isPush, proxyGit, RepoMissing, repoToken, type Pushed, type RepoHost, type RepoRef } from "./git.ts";
import { previewScriptOf, uploadPreview } from "./preview.ts";
import { deferred, RestDeferred, type Allowance, type Deferral, type Permit, type PermitWindow } from "./rest.ts";
import { tenant } from "./tenant.ts";
import type { SpikeEnv } from "./stack.ts";

const pushedTable = "CREATE TABLE IF NOT EXISTS pushed (id TEXT PRIMARY KEY, org TEXT, project TEXT, thread TEXT, sha TEXT, via TEXT)";

export class PushLedger extends DurableObject {
  record(pushed: Pushed) {
    this.ctx.storage.sql.exec(pushedTable);
    const inserted = this.ctx.storage.sql.exec("INSERT OR IGNORE INTO pushed (id, org, project, thread, sha, via) VALUES (?, ?, ?, ?, ?, ?)", pushed.id, pushed.org, pushed.project, pushed.thread, pushed.sha, pushed.via).rowsWritten;
    return { delivered: inserted > 0 };
  }

  list() {
    this.ctx.storage.sql.exec(pushedTable);
    return this.ctx.storage.sql.exec<Pushed>("SELECT id, org, project, thread, sha, via FROM pushed ORDER BY rowid").toArray();
  }
}

export type PermitAsk = { readonly allowance: Allowance; readonly key: string; readonly windows: ReadonlyArray<PermitWindow> };

const permitTables = [
  "CREATE TABLE IF NOT EXISTS permit_counts (key TEXT, window_ms INTEGER, start INTEGER, used INTEGER, PRIMARY KEY (key, window_ms, start))",
  "CREATE TABLE IF NOT EXISTS permit_holds (key TEXT PRIMARY KEY, until INTEGER)",
];

export class CloudflarePermits extends DurableObject {
  private opened(now: number) {
    const sql = this.ctx.storage.sql;
    for (const statement of permitTables) sql.exec(statement);
    sql.exec("DELETE FROM permit_counts WHERE start + window_ms <= ?", now);
    sql.exec("DELETE FROM permit_holds WHERE until <= ?", now);
    return sql;
  }

  take(now: number, asks: ReadonlyArray<PermitAsk>): { readonly deferral: Deferral | undefined } {
    const sql = this.opened(now);
    const counted = asks.flatMap(({ allowance, key, windows }) => windows.map(({ limit, windowMs }) => ({ allowance, key, limit, windowMs, start: now - (now % windowMs) })));
    const usedIn = ({ key, windowMs, start }: (typeof counted)[number]) => sql.exec<{ used: number }>("SELECT used FROM permit_counts WHERE key = ? AND window_ms = ? AND start = ?", key, windowMs, start).toArray()[0]?.used ?? 0;
    const blocked = [
      ...asks.flatMap(({ allowance, key }) => sql.exec<{ until: number }>("SELECT until FROM permit_holds WHERE key = ?", key).toArray().map(({ until }) => ({ allowance, until }))),
      ...counted.filter((window) => usedIn(window) >= window.limit).map(({ allowance, start, windowMs }) => ({ allowance, until: start + windowMs })),
    ];
    const latest = blocked.reduce<(typeof blocked)[number] | undefined>((last, block) => (last === undefined || block.until > last.until ? block : last), undefined);
    if (latest !== undefined) return { deferral: { allowance: latest.allowance, until: latest.until, waitMs: latest.until - now } };
    for (const { key, windowMs, start } of counted) sql.exec("INSERT INTO permit_counts (key, window_ms, start, used) VALUES (?, ?, ?, 1) ON CONFLICT (key, window_ms, start) DO UPDATE SET used = used + 1", key, windowMs, start);
    return { deferral: undefined };
  }

  hold(now: number, ask: Omit<PermitAsk, "windows">, waitMs: number): Deferral {
    const sql = this.opened(now);
    const until = sql.exec<{ until: number }>("INSERT INTO permit_holds (key, until) VALUES (?, ?) ON CONFLICT (key) DO UPDATE SET until = max(until, excluded.until) RETURNING until", ask.key, now + waitMs).one().until;
    return { allowance: ask.allowance, until, waitMs: until - now };
  }
}

let ready: Promise<Auth> | undefined;

const clockOf = (env: SpikeEnv) => (env.CLOCK_URL === "" ? systemClock : twinClock(env.CLOCK_URL));

const mailKey = async (env: SpikeEnv) =>
  crypto.subtle.importKey("raw", await crypto.subtle.digest("SHA-256", new TextEncoder().encode(`spike mail ${env.SPIKE_OPERATOR_TOKEN}`)), "AES-GCM", false, ["encrypt", "decrypt"]);

const seal = async (env: SpikeEnv, text: string) => {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const sealed = new Uint8Array(await crypto.subtle.encrypt({ name: "AES-GCM", iv }, await mailKey(env), new TextEncoder().encode(text)));
  return btoa(String.fromCharCode(...iv, ...sealed));
};

const unseal = async (env: SpikeEnv, sealed: string) => {
  const bytes = Uint8Array.from(atob(sealed), (char) => char.charCodeAt(0));
  return new TextDecoder().decode(await crypto.subtle.decrypt({ name: "AES-GCM", iv: bytes.slice(0, 12) }, await mailKey(env), bytes.slice(12)));
};

const authFor = (env: SpikeEnv, origin: string) =>
  (ready ??= runPromise(
    makeAuth({
      database: env.DB,
      origin,
      secret: env.AUTH_SECRET,
      clock: clockOf(env),
      sendMagicLink: async ({ email, url }) => {
        await env.DB.batch([env.DB.prepare("DELETE FROM spike_letters WHERE email = ?").bind(email), env.DB.prepare("INSERT INTO spike_letters (email, sealed) VALUES (?, ?)").bind(email, await seal(env, url))]);
      },
    }),
  ).then(async (auth) => {
    await env.DB.batch([env.DB.prepare("DROP TABLE IF EXISTS spike_mail"), env.DB.prepare("CREATE TABLE IF NOT EXISTS spike_letters (email TEXT, sealed TEXT)")]);
    await ensureAuthSchema(auth, env.DB);
    return auth;
  }).catch((error: unknown) => {
    ready = undefined;
    throw error;
  }));

type Spender = { readonly org: string; readonly subject: string };

const windowsOf = (json: string) => JSON.parse(json) as ReadonlyArray<PermitWindow>;

const cloudflarePermit = (env: SpikeEnv, { org, subject }: Spender): Permit => {
  const permits = env.PERMITS.get(env.PERMITS.idFromName("cloudflare"));
  const account = { allowance: "account", key: "account", windows: windowsOf(env.CF_REST_WINDOWS) } as const;
  const share = windowsOf(env.CF_REST_SHARE);
  const asks: ReadonlyArray<PermitAsk> = [account, { allowance: "org", key: `org:${org}`, windows: share }, { allowance: "person", key: `person:${subject}`, windows: share }];
  const now = () => runPromise(clockOf(env).now);
  return {
    take: async () => {
      const { deferral } = await permits.take(await now(), asks);
      if (deferral !== undefined) throw new RestDeferred(deferral);
    },
    refused: async (waitMs) => new RestDeferred(await permits.hold(await now(), account, waitMs)),
  };
};

const repoHost = (env: SpikeEnv, spender: Spender): RepoHost => ({ apiUrl: env.ARTIFACTS_URL, accountId: env.CF_ACCOUNT_ID, namespace: env.ARTIFACTS_NAMESPACE, token: env.ARTIFACTS_TOKEN, permit: cloudflarePermit(env, spender) });
const ledger = (env: SpikeEnv) => env.PUSHES.get(env.PUSHES.idFromName("project"));

const digest = async (text: string) => [...new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text)))].join(",");
const sameSecret = async (given: string, expected: string) => (await digest(given)) === (await digest(expected));
const isOperator = (env: SpikeEnv, request: Request) => sameSecret(request.headers.get("authorization") ?? "", `Bearer ${env.SPIKE_OPERATOR_TOKEN}`);

const decodeBase64 = (text: string) => {
  try {
    return atob(text);
  } catch {
    return undefined;
  }
};

const credentialOf = (request: Request) => {
  const header = request.headers.get("authorization") ?? "";
  if (header.startsWith("Bearer ")) return header.slice(7) || undefined;
  if (!header.startsWith("Basic ")) return undefined;
  const decoded = decodeBase64(header.slice(6));
  return decoded?.split(":").slice(1).join(":") || undefined;
};

const signIn = () => new Response("sign in with a slop.tech token\n", { status: 401, headers: { "www-authenticate": 'Basic realm="slop.tech"' } });

const approvedAgent = (auth: Auth, origin: string, handler: (subject: string, scope: unknown) => Promise<Response>) =>
  requireMcpAuth(auth, async (_verified, claims) => {
    const { sub, client_id, azp, slop_grant, scope } = claims;
    if (!sub || !await agentAuthorized(auth.options.database, sub, client_id ?? azp, slop_grant)) return signIn();
    return handler(sub, scope);
  }, { resource: mcpResource(origin), requiredScopes: [agentScope] });

const asAgent = (auth: Auth, origin: string, request: Request, handler: (subject: string) => Promise<Response>) => {
  const token = credentialOf(request);
  if (!token) return Promise.resolve(signIn());
  const bearer = new Request(request.url, { method: "GET", headers: { authorization: `Bearer ${token}` } });
  return approvedAgent(auth, origin, handler)(bearer);
};

const identityRoles: ReadonlyMap<string, Role> = new Map(Object.entries(memberRoles));

const rolesIn = async (env: SpikeEnv, subject: string, org: string) => {
  const member = await env.DB.prepare("SELECT m.role AS role FROM member m JOIN organization o ON o.id = m.organizationId WHERE o.slug = ? AND m.userId = ?").bind(org, subject).first<{ role: string }>();
  const role = identityRoles.get(member?.role ?? "");
  return role === undefined ? [] : [role];
};

const noSuchProject = (repo: RepoRef) => Response.json({ error: `there is no project ${repo.org}/${repo.project} you can use` }, { status: 404 });
const notPermitted = (repo: RepoRef, needs: Permission) => Response.json({ error: `your role in ${repo.org} may not ${needs} in ${repo.project}` }, { status: 403 });

// spec/projects/index.md, "A member can clone the repository from the moment it is set up until the project is purged"; spec/identity/index.md, "Each role may do what its row of the permission table says, and nothing else"
const forMember = async (env: SpikeEnv, subject: string, repo: RepoRef, needs: Permission, handler: () => Promise<Response>) => {
  const roles = (await rolesIn(env, subject, repo.org)).filter(seated);
  if (roles.length === 0) return noSuchProject(repo);
  if (!roles.some((role) => may(role, needs))) return notPermitted(repo, needs);
  return handler().catch((error: unknown) => {
    if (error instanceof RepoMissing) return noSuchProject(repo);
    if (error instanceof RestDeferred) return deferred(error);
    throw error;
  });
};

const gitRoute = /^\/git\/([^/]+)\/([^/]+)\.git(\/.*)$/;

const repoRequestOf = async (request: Request) => {
  const body: unknown = await request.clone().json().catch(() => undefined);
  if (typeof body !== "object" || body === null) return undefined;
  const { org, project, ref, sha, thread } = body as Record<string, unknown>;
  if (typeof org !== "string" || typeof project !== "string" || !isSlug(org) || !isSlug(project)) return undefined;
  return { org, project, ref: typeof ref === "string" ? ref : "", sha: typeof sha === "string" ? sha : "", thread: typeof thread === "string" && isSlug(thread) ? thread : undefined };
};

const rpcRefusal = (code: number, message: string) => Response.json({ jsonrpc: "2.0", id: null, error: { code, message } }, { status: 400 });

const answerMcp = async (request: Request, subject: unknown, scope: unknown) => {
  const message: unknown = await request.json().catch(() => undefined);
  if (message === undefined) return rpcRefusal(-32700, "the body is not JSON");
  const fields: Record<string, unknown> = typeof message === "object" && message !== null && !Array.isArray(message) ? (message as Record<string, unknown>) : {};
  const { jsonrpc, id, method } = fields;
  const identified = typeof id === "number" || typeof id === "string";
  const notification = typeof method === "string" && !("id" in fields);
  const reply = typeof method !== "string" && identified && ("result" in fields || "error" in fields);
  if (jsonrpc === "2.0" && (notification || reply)) return new Response(null, { status: 202 });
  if (jsonrpc !== "2.0" || typeof method !== "string" || !identified) return rpcRefusal(-32600, "send a JSON-RPC 2.0 request, notification or response");
  return Response.json({ jsonrpc: "2.0", id, result: method === "tools/list" ? { tools: [] } : { subject, scope } });
};

const badRequest = () => Response.json({ error: "name an org and a project" }, { status: 400 });

export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);
    const auth = await authFor(env, url.origin);
    if (url.pathname.startsWith("/auth/") || url.pathname.startsWith("/.well-known/")) return auth.handler(request);
    if (url.pathname === "/mcp") {
      return approvedAgent(auth, url.origin, (subject, scope) => answerMcp(request, subject, scope))(request);
    }
    if (url.pathname === "/spike/mail" || url.pathname === "/spike/pushes") {
      if (!(await isOperator(env, request))) return Response.json({ error: "operator only" }, { status: 401 });
      if (url.pathname === "/spike/pushes") return Response.json(await ledger(env).list());
      const email = url.searchParams.get("email");
      const [mail] = await env.DB.batch<{ sealed: string }>([env.DB.prepare("SELECT sealed FROM spike_letters WHERE email = ? ORDER BY rowid DESC LIMIT 1").bind(email), env.DB.prepare("DELETE FROM spike_letters WHERE email = ?").bind(email)]);
      const letter = mail?.results[0];
      return Response.json(letter ? { url: await unseal(env, letter.sealed) } : null);
    }
    const git = url.pathname.match(gitRoute);
    const route = git ? gitRouteOf(request, git[3]!) : undefined;
    if (git && route && isSlug(git[1]!) && isSlug(git[2]!)) {
      const repo: RepoRef = { org: git[1]!, project: git[2]! };
      return asAgent(auth, url.origin, request, (subject) => forMember(env, subject, repo, isPush(route) ? "Build" : "Clone", () => proxyGit({ request, host: repoHost(env, { org: repo.org, subject }), repo, route, limit: Number(env.PUSH_BODY_LIMIT), deliver: (pushed) => ledger(env).record(pushed), waitUntil: (work) => ctx.waitUntil(work) })));
    }
    if (url.pathname === "/spike/repo-token" && request.method === "POST") {
      return asAgent(auth, url.origin, request, async (subject) => {
        const repo = await repoRequestOf(request);
        return repo ? forMember(env, subject, repo, "Build", async () => Response.json(await repoToken(repoHost(env, { org: repo.org, subject }), repo, subject))) : badRequest();
      });
    }
    if (url.pathname === "/spike/pushed" && request.method === "POST") {
      return asAgent(auth, url.origin, request, async (subject) => {
        const body = await repoRequestOf(request);
        if (!body) return badRequest();
        return forMember(env, subject, body, "Build", async () => {
          const pushed = await confirmPushed(repoHost(env, { org: body.org, subject }), body, body.ref, body.sha);
          return pushed ? Response.json(await ledger(env).record(pushed)) : Response.json({ error: "that ref does not point at that commit" }, { status: 409 });
        });
      });
    }
    if (url.pathname === "/spike/preview" && request.method === "POST") {
      return asAgent(auth, url.origin, request, async (subject) => {
        const body = await repoRequestOf(request);
        if (!body?.thread) return Response.json({ error: "name an org, a project and a thread" }, { status: 400 });
        const { org, project, thread } = body;
        const script = previewScriptOf(org, project, thread);
        if (!script) return Response.json({ error: "the org, project and thread names together are too long for a preview" }, { status: 400 });
        return forMember(env, subject, body, "Preview", async () => {
          const target = { apiUrl: env.CF_API_URL, accountId: env.CF_ACCOUNT_ID, token: env.CF_DEPLOYER_TOKEN, namespace: env.PREVIEWS_NAMESPACE, permit: cloudflarePermit(env, { org, subject }) };
          const uploaded = await uploadPreview(target, script, tenant, [`org:${org}`, `project:${project}`, `thread:${thread}`]).then(
            (result) => ({ ok: true, result }),
            (error: unknown) => {
              if (error instanceof RestDeferred) throw error;
              return { ok: false, error: String(error) };
            },
          );
          return Response.json(uploaded, { status: uploaded.ok ? 200 : 502 });
        });
      });
    }
    return Response.json({ error: "not found" }, { status: 404 });
  },
} satisfies ExportedHandler<SpikeEnv>;
