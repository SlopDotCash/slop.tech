import { Schema } from "effect";
import type { OrgId, ProjectId } from "./kit.ts";

type ArtifactsRepo = { readonly org: OrgId; readonly project: ProjectId };

/** @throws {never} */
export function artifactsRepoName({ org, project }: ArtifactsRepo): string {
  return `${org}--${project}`;
}

export const ArtifactsRepoReply = Schema.Struct({
  success: Schema.Literal(true),
  result: Schema.Struct({
    id: Schema.NonEmptyString,
    name: Schema.NonEmptyString,
    remote: Schema.NonEmptyString,
    default_branch: Schema.NonEmptyString,
  }),
});

export const ArtifactsTokenReply = Schema.Struct({
  success: Schema.Literal(true),
  result: Schema.Struct({
    id: Schema.NonEmptyString,
    plaintext: Schema.NonEmptyString,
    scope: Schema.Literals(["read", "write"]),
    expires_at: Schema.NonEmptyString,
  }),
});
