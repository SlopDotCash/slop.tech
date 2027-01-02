import { Schema } from "effect";
import { SourceRevisionSchema } from "./source-revision.ts";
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
    source: Schema.optional(Schema.NullOr(Schema.String)),
    read_only: Schema.optional(Schema.Boolean),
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

/** @throws {never} */
export function publicGitHubRepo(value: string): string | undefined {
  const match = /^(?:https:\/\/github\.com\/)?([a-z0-9](?:[a-z0-9-]{0,37}[a-z0-9])?)\/([a-z0-9._-]{1,104})\/?$/i.exec(value.trim());
  const owner = match?.[1];
  const name = match?.[2]?.replace(/\.git$/i, "");
  if (!owner || owner.includes("--") || !name || name.length > 100 || /^\.+$|\.git$/i.test(name)) return undefined;
  return `https://github.com/${owner}/${name}`;
}

const decoder = new TextDecoder();
const commit = Schema.is(SourceRevisionSchema.fields.sha);

/** @throws {never} */
export function advertisedCommit(bytes: Uint8Array, ref: string): string | undefined {
  let at = 0;
  while (at + 4 <= bytes.byteLength) {
    const length = decoder.decode(bytes.subarray(at, at + 4));
    if (!/^[0-9a-f]{4}$/i.test(length)) return undefined;
    const size = Number.parseInt(length, 16);
    if (size === 0) {
      at += 4;
      continue;
    }
    if (size < 4 || at + size > bytes.byteLength) return undefined;
    const [head = ""] = decoder.decode(bytes.subarray(at + 4, at + size)).trim().split("\0");
    const [sha, name] = head.split(" ");
    if (name === ref && commit(sha) && !/^0+$/.test(sha)) return sha;
    at += size;
  }
  return undefined;
}
