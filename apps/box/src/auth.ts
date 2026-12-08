import type { ContainerId, OrgId, ProjectId } from "@vc/kit";
import { verifyRunToken, type RunTokenClaims } from "@vc/containers";

export interface ExpectedRunScope {
  readonly org: OrgId;
  readonly project: ProjectId;
  readonly container: ContainerId;
}

export type RunAuthOutcome =
  | { readonly ok: true; readonly claims: RunTokenClaims }
  | { readonly ok: false; readonly status: 401 | 403; readonly error: string };

/** @throws {never} */
export function extractBearerToken(authorization: string | undefined): string | undefined {
  if (authorization === undefined || authorization === "") return undefined;
  if (!authorization.toLowerCase().startsWith("bearer ")) return undefined;
  const token = authorization.slice(7).trim();
  return token === "" ? undefined : token;
}

export async function authorizeRunRequest(
  authorization: string | undefined,
  expected: ExpectedRunScope,
  secret: string,
  now: number,
): Promise<RunAuthOutcome> {
  const token = extractBearerToken(authorization);
  if (token === undefined) {
    return { ok: false, status: 401, error: "missing_run_token" };
  }
  const verified = await verifyRunToken(token, secret, now);
  if (!verified.valid) {
    return {
      ok: false,
      status: 401,
      error: verified.reason === "expired" ? "run_token_expired" : "invalid_run_token",
    };
  }
  const { claims } = verified;
  if (claims.org !== expected.org || claims.project !== expected.project || claims.container !== expected.container) {
    return { ok: false, status: 403, error: "run_token_scope_mismatch" };
  }
  return { ok: true, claims };
}
