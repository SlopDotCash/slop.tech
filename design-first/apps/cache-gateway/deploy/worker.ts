import {
  handleFetch,
  handleScheduled,
  type CacheGatewayEnv,
  type D1DatabaseLike,
  type ExecutionContextLike,
  type ScheduledEventLike,
} from "../src/index.ts";

function wrapD1ForWorkerd(db: D1DatabaseLike): D1DatabaseLike {
  return {
    prepare: (query) => db.prepare(query),
    async exec(sql: string): Promise<unknown> {
      const statements = sql
        .split(";")
        .map((chunk) => chunk.replace(/\s+/g, " ").trim())
        .filter((chunk) => chunk.length > 0);
      let last: unknown = undefined;
      for (const stmt of statements) {
        last = await db.prepare(stmt).run();
      }
      return last;
    },
  };
}

const adaptedEnvs = new WeakMap<CacheGatewayEnv, CacheGatewayEnv>();

function adaptEnv(env: CacheGatewayEnv): CacheGatewayEnv {
  const cached = adaptedEnvs.get(env);
  if (cached !== undefined) return cached;
  const adapted = env.CACHE_DB === undefined ? env : { ...env, CACHE_DB: wrapD1ForWorkerd(env.CACHE_DB) };
  adaptedEnvs.set(env, adapted);
  return adapted;
}

export default {
  fetch(request: Request, env: CacheGatewayEnv, ctx?: ExecutionContextLike): Promise<Response> {
    return handleFetch(request, adaptEnv(env), ctx);
  },
  scheduled(event: ScheduledEventLike, env: CacheGatewayEnv, ctx?: ExecutionContextLike): Promise<void> {
    return handleScheduled(event, adaptEnv(env), ctx);
  },
};
