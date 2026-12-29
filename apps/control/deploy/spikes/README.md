# W1 spikes: answers

slop.tech is the hosted platform where people build and ship apps from their
own coding agent or the web, hiding repository, containers, cache, checks,
hosting, builds and billing. These spikes answer whether three pieces of that
platform work on Cloudflare before the R1 areas build on them.

`pnpm --filter @vc/control test:deploy` runs `spikes.test.ts`. It boots
`worker.ts` in local workerd with a local D1 and a SQLite Durable Object, next
to two twins in the test process (`twins.ts`): Cloudflare's WfP upload API and
Artifacts over real `git http-backend` bare repositories. The journeys share
their sign-up, device-code and git helpers through `journey.ts`, so each one
runs alone.

The spike Worker gets a fresh random `AUTH_SECRET` and `SPIKE_OPERATOR_TOKEN`
on every deploy. `/spike/mail` (the magic-link outbox) and `/spike/pushes`
(the ledger) answer only that operator token, so a public `workers.dev` host
never hands out sign-in links or push history. The outbox keeps each link
sealed with AES-GCM under a key derived from that token, so D1 never holds a
link that signs anyone in.

| Question | Answer | Where it was run |
|---|---|---|
| Better Auth on D1: passkeys | **Yes** | local workerd |
| Better Auth on D1: device authorization | **Yes** | local workerd |
| Better Auth on D1: MCP OAuth with DCR and metadata | **Yes** | local workerd |
| WfP multipart upload with assets and a DO class, from a Worker | **Yes**, against the twin | local workerd, twin |
| Git push through the edge proxy to Artifacts, body limit | **Yes**, against the twin | local workerd, twin |
| One real WfP upload in `preview` | **Not run**: no credentials; `live.test.ts` runs it | live account |
| One real Artifacts push in `preview` | **Not run**: no credentials; `live.test.ts` runs it | live account |

## Chosen paths and fallbacks

- **Auth: Better Auth.** The WorkOS AuthKit fallback is not needed.
- **Large pushes: the direct-token path,** as designed. A push over the
  edge's limit gets a 413. The pusher then asks for a repository token,
  pushes straight to Artifacts and reports `repo.pushed` itself.

## Better Auth on D1 (`src/auth.vibe`)

- **Packages.** Better Auth 1.7 moved the OAuth provider out of
  `better-auth`. `mcp()` comes from `@better-auth/mcp`. The device grant that
  issues audience-bound tokens, `oauthDeviceAuthorization()`, comes from
  `@better-auth/oauth-provider`. Both are dependencies of `@vc/control` at
  catalog `1.7.29`, added here with the integrator's leave, and in
  `pnpm-lock.yaml`, so a `--frozen-lockfile` install has them.
- **D1.** Better Auth's Kysely adapter takes the D1 binding as it is.
  `getMigrations(auth.options).runMigrations()` creates every table in D1.
- **Passkeys.** A person signs in by emailed link, registers a passkey in the
  same session, signs out and signs back in with the passkey alone. The
  journey uses a software P-256 authenticator with `none` attestation. The
  default is registration in a fresh session: signing up with a passkey and
  no prior session needs `registration.requireSession: false` and a
  `resolveUser`, which W2-IDENTITY decides. Once an account holds a passkey,
  adding or removing one needs a session signed in with a passkey in the
  last five minutes, by the clock `makeAuth` is given (the clock twin in the
  journey, which moves it 4.5 and then 5.5 minutes on).
- **Sign-in limits.** Better Auth turns its limiter on only when
  `NODE_ENV` is `production` and keeps counts in isolate memory, so
  `makeAuth` turns it on itself, keeps the counts in D1 and keys them by
  `cf-connecting-ip`. `signInLimits` caps each address at 5 sign-in links
  per 10 minutes, 10 client registrations per hour and 10 device codes per
  10 minutes; past that it answers 429 before any handler runs. One person
  can still be sent links from many addresses: a cap per email is
  W2-IDENTITY's, with the mail it wires.
- **Organizations.** An organization is created and listed after the passkey
  sign-in. Its name can change; its slug cannot, and it cannot be deleted
  (see "Slugs are never freed" below).
- **MCP OAuth.** The path an MCP client follows works end to end:
  1. `POST /mcp` with no token gets a 401 whose `WWW-Authenticate` names
     `/.well-known/oauth-protected-resource/mcp`.
  2. That metadata (RFC 9728) names the issuer `<origin>/auth`.
  3. `/.well-known/oauth-authorization-server/auth` (RFC 8414) gives the
     endpoints.
  4. Dynamic client registration at `/auth/oauth2/register` answers 201 for a
     public PKCE client.
  5. Authorize, then consent, then the token exchange with
     `resource=<origin>/mcp`, gives a token that `/mcp` accepts.
  6. The stub `/mcp` behind that token follows the Streamable HTTP
     transport for what it is sent: a JSON-RPC notification (no `id`, such
     as `notifications/initialized`) or a response gets 202 with no body, a
     request gets its answer, a body that is not JSON gets `-32700`, and
     anything else, including a message without `jsonrpc: "2.0"`, gets
     `-32600`. The tools themselves are W1-CONTROL's.
- **Device code.** The `vibecloud` client registers for the device grant.
  `/auth/device/code` gives a `user_code` and
  `verification_uri_complete = <origin>/signin?user_code=…`. The confirm page
  must first claim the code with `GET /auth/device?user_code=…` while signed
  in, then approve. The token is an EdDSA `at+jwt` whose `aud` is
  `<origin>/mcp`. `requireMcpAuth` verifies it locally against the JWKS in D1.
  The same token authenticates git pushes in the push journey.
- **Device codes are sealed.** Better Auth 1.7.29's device plugin writes
  each `device_code` to D1 as issued, with no option to hash it, and the
  code alone with the public client id redeems the person's tokens once
  they approve. `src/auth.vibe` adds a plugin that wraps the adapter so
  the `deviceCode` model stores and looks up the code's HMAC under
  `AUTH_SECRET` instead. The device journeys read every local D1 file for
  each code after approval: before the fix one file held it, now none does.
- **Facts to carry into W2:**
  - The authorize endpoint answers a fetch with `{ redirect, url }` JSON, not
    a 302. The sign-in page follows `url`.
  - The confirm page's parameter is `user_code`, not the `code` in
    design.md.
  - Client ID Metadata Documents were not spiked. They need `@better-auth/cimd`
    and a `fetchClientMetadataResource` for Workers that keeps its SSRF
    boundary.
  - Social providers were not spiked. W2-IDENTITY does them with the oauth
    twin.
  - Dynamic registration is open to anyone, as MCP expects. Its default
    scopes and resources are pinned to the agent scopes and `/mcp`.

## WfP upload with assets and a DO class (`preview.ts`)

- **Flow.** The upload runs from inside the Worker, as the PlatformCell will:
  1. `POST …/dispatch/namespaces/<ns>/scripts/<script>/assets-upload-session`
     with the manifest. Hashes are 32 hex characters, sizes in bytes.
  2. Each bucket goes to `POST …/workers/assets/upload?base64=true` as a
     multipart form, with the session JWT as the bearer.
  3. `PUT …/dispatch/namespaces/<ns>/scripts/<script>` sends the `metadata`
     part and the module part (`application/javascript+module`). The
     metadata carries a `durable_object_namespace` binding, a
     `new_sqlite_classes` migration, an `assets` binding, the completion JWT
     and tags.
- **What the twin checks.** It refuses:
  - a DO binding whose class is not exported and migrated;
  - an assets JWT that is not a completion token for that script;
  - a missing module part.
- **Repeat uploads.** Hosting uploads the same `<org>--<project>--t<thread>` script
  on every push. The upload first reads the script
  (`GET …/dispatch/namespaces/<ns>/scripts/<script>`, as wrangler does) and
  sends only the migrations after its `migration_tag`, with that tag as
  `old_tag`; a script already at `v1` gets no migrations. The twin keeps each
  script's tag and migrated classes and refuses, as Cloudflare does, an
  `old_tag` that is not the current tag and a class created twice. A second
  upload with the same assets gets no buckets and skips the asset upload.
  The tenant bundle (`tenant.ts`) carries a 200 KB asset, so the base64
  encoding is proved past the size where spreading every byte into
  `String.fromCharCode` overflows the stack. The twin decodes what it is
  sent, and the journey compares every asset's bytes with the bundle's.
- **Names.** The script is `<org>--<project>--t<thread>`. A slug (org,
  project or thread) is 1 to 40 lowercase letters, digits and single hyphens,
  starting and ending with a letter or digit, so it never contains `--` and
  the name splits back into its parts one way only. `src/auth.vibe` refuses
  any other org slug when an organization is created, and the edge refuses
  one in a path or body with 400 (404 on the git routes). A name over
  Cloudflare's 63 characters is a 400 before any upload, not a 502.
  `uploadPreview` still refuses any other script name before it builds a URL
  with the deployer token. Hosting should use the project id.
- **Not proved until a real run:**
  - whether Cloudflare accepts our SHA-256-based asset hashes (wrangler uses
    BLAKE3);
  - that Durable Object classes and migrations are accepted for user Workers
    in a dispatch namespace on this account's plan;
  - that the dispatch script read returns `script.migration_tag`.

## Git edge, body limit and the direct path (`git.ts`)

- **Principal.** The edge takes an OAuth access token as the bearer, or as
  the password of Basic auth, which is what `git` sends. With neither, or
  with Basic auth that is not base64, it answers 401 with a Basic challenge.
- **Names.** The repository is `<org>--<project>`. Because no slug contains
  `--` or starts or ends with `-`, a repository name splits into one org and
  one project: the journey creates `globex--x--y` and a member of `globex`
  cannot reach it as project `x--y`.
- **Slugs are never freed.** Tenancy and the repository and preview names
  all come from the org's slug, so a slug that came free would hand the old
  org's repositories and previews to whoever created an org with it next.
  `src/auth.vibe` therefore refuses a slug in `/organization/update` unless
  it is the org's stored slug, so a client that sends the whole org back with
  a new name is not refused. It also turns off `/organization/delete`, which
  answers 404. The journey has the owner of `globex` try both, and another person try
  to create `globex`, before it checks that person's agent is still refused.
  When W2-IDENTITY adds deleting an org, the slug has to stay taken by a
  tombstone, or the repositories and previews must be named by the org and
  project ids instead.
- **Tenancy.** The token's `sub` must be a member of the org in the path,
  read from Better Auth's `member` and `organization` tables in D1. Anyone
  else gets 404, the same answer as a project with no repository, on the git
  routes, `repo-token`, `pushed` and `preview`.
- **Roles.** `src/auth.vibe` names Better Auth's member roles after
  identity's seated roles (`owner`, `admin`, `developer`, `billing`), and the
  edge maps them to identity's `Role` and asks identity's generated
  `may(role, needs)`. Any seated member may clone (`ls-remote`, fetch).
  Pushing (either `git-receive-pack` route), a repository token and a pushed
  report need `Build`; a preview needs `Preview`. A seated member without
  the permission gets 403: the journeys have a Billing member's agent clone
  `globex/shop` and be refused the rest, and a Developer's agent push. Any
  other stored role, Better Auth's default `member` included, is no seat.
  W2 reads the role from identity's OrgCell instead, and adds the run tokens
  scoped to one project.
- **Routes.** The edge serves git's four smart-HTTP routes and nothing else:
  `GET /info/refs?service=` either service, `POST /git-upload-pack` and
  `POST /git-receive-pack`, matched exactly. Any other path gets 404 before
  a token is minted. The route decides the permission, the token's scope,
  whether the push checks run, and the path sent upstream, which the edge
  builds from the route rather than copying the request's path and query.
  Before this, a `?service=git-receive-pack` on any path minted a write
  token, while the push checks ran only on the exact path; Artifacts drops
  empty segments and decodes the rest, so `/git-receive-pack/`,
  `//git-receive-pack` and `/git%2Dreceive-pack` reached receive-pack with
  no command check, no meter on a chunked body and no `repo.pushed`. The
  journey sends a Developer's push to each of those, and four look-alike
  `info/refs` requests, and gets 404 with nothing upstream.
- **Upstream.** Upstream it uses an Artifacts token minted for that
  repository and scope (read for fetches, write for `git-receive-pack`), and
  the `remote` the repository record names, not a URL built by hand. The
  edge keeps both in isolate memory: the remote until Artifacts answers 401,
  403 or 404 for the repository, and the token, minted for 5 minutes, until
  it has a minute left. The token never leaves the edge, which checks the
  member before every use. Before this, each git request cost two REST calls
  (read the repository, mint a token) and left a token behind, so 600 clones
  by any seated member spent the account's whole Cloudflare allowance. The
  journey has three members clone in a row with no REST call. The direct
  path's token, which the pusher holds, is minted for 10 minutes per member
  and repository and handed back to that member again while it has 5
  minutes left, so asking for it again costs no REST call; the journey asks
  three times and Artifacts sees one mint.
- **Cloudflare calls.** Cloudflare allows an account 1,200 REST calls per 5
  minutes and blocks every call for 5 minutes past that, so every call the
  spike makes (Artifacts repositories and tokens, the WfP upload) first takes
  a permit from a SQLite DO that counts them in fixed windows aligned to the
  platform clock, as the PlatformCell's `cloudflare` bucket does. Each call
  counts three times: against the account, against the org it is for, and
  against the person who asked. An org, and a person across all their orgs,
  may spend 120 calls per window (a tenth of the account's), so a member
  who clones repositories that do not exist, under name after name, spends
  their own share and not every org's. When any of the three is spent the
  request gets 503 with `Retry-After` until that window ends, and a body
  naming which allowance (`account`, `org` or `person`) ran out. When
  Cloudflare answers 429, the DO holds every later call for the account
  until the `Retry-After` Cloudflare sent (5 minutes when it sends none),
  so nothing else reaches Cloudflare in that time either: another caller
  on the account (an Alchemy deploy, a meter query) can spend the allowance
  without the DO's count. The journey runs with 150 calls per window and a
  share of 60, on the clock twin. The Artifacts twin answers 429 with
  `Retry-After: 30`; the clone that met it, a member's repository token and
  a preview then get 503 with `Retry-After: 30` and Artifacts sees only the
  first call, while a pushed report the edge's held token covers still
  answers, and once the clock moves 30 seconds the token is minted. In a
  fresh window an Owner spends globex's 60 on clones of missing
  repositories; globex's Developer then gets 503 for `org` and the Owner,
  in a second org, for `person`, both with no call upstream; initech's
  member still takes a repository token, then spends initech's share, and a
  third org spends the last 30. Cloudflare sees exactly 150 calls in that
  window. After that a repository token and a preview that need a call get
  503 for `account` with no call upstream, while a pushed report and a
  repository token the edge already holds still answer. Someone who signs
  up under ten email addresses still gets ten shares, the whole allowance:
  the sign-in limit (5 links per network address per 10 minutes) slows
  that, and nothing in the spike stops it. W2-PROJECTS takes these permits
  from the PlatformCell itself.
- **Push detection.**
  - The edge reads the receive-pack commands from the first pkt-lines of the
    request before anything goes upstream. A push whose commands name the
    same ref twice gets 400 there: `git receive-pack` accepts the first and
    answers `ng` to the second, so a ledger keyed by ref alone would record
    a sha the ref never held.
  - Every pkt-line before the flush must be `shallow <sha>` (before the
    commands) or a plain `<old> <new> <ref>`, with a NUL and capabilities on
    the first command alone; anything else, or no flush in the first 64 KiB,
    gets 400 there too. A `push-cert` line is the case that matters:
    receive-pack accepts one unasked, ignores the certificate header and
    joins a line ending in NUL to the next, so a header line the edge would
    read as a command could record a sha git never received while the real
    command, split in two, hides from the duplicate check. The journey sends
    exactly that push and gets 400 with nothing upstream.
  - The first command must ask for `report-status` or `report-status-v2`.
    `git receive-pack` moves the refs of a push that asks for neither and
    answers with no report, so the edge would have nothing to pair with its
    commands and the ref would hold a sha no `repo.pushed` named. `git push`
    always asks; a push that does not gets 400 before upstream. The journey
    sends three (capabilities `agent=x`, none at all, and
    `ofs-delta side-band-64k`) and gets 400 with nothing upstream and no ref
    moved.
  - It reads `report-status` (inside side-band-64k) from the response. Each
    command has one `ok` or `ng` line, in the order the commands were sent;
    the edge pairs them by position and delivers a command only when its
    own line is `ok` for its ref.
  - The journey sends one raw receive-pack naming `t10` twice (400, no
    receive-pack reaches the twin, no ref moves) and one with a stale `t1`
    before a new `t10` (`ng` then `ok`), and asserts the ledger holds `t10`
    alone.
  - For each command reported `ok`, it delivers
    `repo.pushed {org, project, thread, sha}` to a SQLite DO under the id
    `repo:<org>/<project>:<ref>:<sha>`. `INSERT OR IGNORE` makes the
    delivery happen once. The id carries the org because a project slug is
    unique only within its org: the same commit pushed to `globex/shop` and
    `initech/shop` is two pushes. It carries the ref because a new thread
    branch made at a commit already pushed (`git push origin HEAD:t7`) is a
    push of its own that its thread's run must see; a ref name never holds
    `:`, so the id splits one way. W2-PROJECTS should key it by project id.
  - The whole receive-pack exchange runs under `waitUntil`, from the
    upstream request through reading the report to the delivery, so a pusher
    that hangs up after sending the pack cannot cancel it, whether Artifacts
    has answered yet or not. The edge tees the upstream response: one branch
    goes to the pusher, the other is read to the end and delivers. The
    pusher's branch ends only after the delivery, so a finished `git push`
    means the push was recorded.
  - The journey hangs up both ways with a raw receive-pack: once by
    cancelling the response at its headers, and once before any headers,
    while the twin holds its answer until the ref has moved. Each time it
    waits for the ledger. The second case cannot fail in local workerd
    (see "Not proved until a real run"), so the journey's title claims it
    only as far as local workerd can tell.
  - The commands are read from the request's first 64 KiB, however the
    runtime chunks the body.
- **Body limit.**
  - A `Content-Length` over the limit gets 413 before any upstream call.
  - Above `http.postBuffer` (1 MiB), `git` sends chunked bodies, so the edge
    meters the stream. At the limit it aborts the upstream request and
    answers 413.
  - `git http-backend` writes its response headers before it reads the
    push, so an upstream 200 says nothing about the size. The edge holds
    the upstream answer until it has metered the request body to its end,
    and answers 413 if the body went over, whichever came first.
  - The journey proves this with a raw receive-pack: it sends the first
    64 KiB, waits until the twin's `git http-backend` has answered 200,
    then sends the rest. The edge answers 413. An edge that returned the
    first upstream answer gave 200 there every time, and gave an
    over-limit `git push` a 200 and a cut-off stream (`curl 18 transfer
    closed with outstanding read data remaining`) about one run in five.
  - The truncated pack never moves a ref; the journey asserts this.
  - On Cloudflare the platform itself rejects bodies over the plan limit
    (100 MB Free and Pro, 200 MB Business, 500 MB Enterprise) before the
    Worker runs. The edge's own limit must stay at or under it.
- **Direct path.**
  1. `repoToken` returns the Artifacts remote and a 10-minute write token.
  2. After pushing directly, the pusher reports the ref and sha.
  3. The edge confirms through `info/refs` that the ref points at that sha
     before it delivers.
  - A doubled report delivers once, a forged sha gets 409, and a report with
    no token gets 401.
- **Not proved until a real run:**
  - Artifacts' git auth scheme (Basic `x:<token>` is assumed);
  - the REST paths for repositories and tokens (the twin follows the Worker
    binding's shapes; production should mint tokens through the `Artifacts`
    binding);
  - whether Artifacts has a pack size limit of its own;
  - that a hang-up cancels the request's other work. Local workerd does not
    cancel it: the edge without `waitUntil` over the upstream request also
    passed the before-headers case, even with three seconds between the
    hang-up and the twin's answer. The journey proves the delivery in that
    window, not that `waitUntil` is what saves it. Cloudflare documents that
    a disconnect cancels everything not under `waitUntil`, and that
    `waitUntil` work gets 30 seconds after the response. A push whose
    unpacking outlasts that is not delivered by the edge; W2-PROJECTS should
    reconcile edge pushes the way the direct path does, through
    `info/refs`.

## Building a Worker that imports `.vibe`

Under `@alchemy.run/test` with `dev: true`, a `build.input.plugins` entry that
compiles `.vibe` never ran. The same plugin works in plain rolldown, so the
local provider drops function-valued build options. Rolldown's `resolve.alias`
does not match relative specifiers either. The spike therefore compiles the
Worker's local modules before Alchemy bundles them. `stack.ts` runs
`vibelang/emit` for `.vibe` files and `typescript` for `.ts` files into
`.cache/spikes`, and uses the result as `main`.

For `tsc` to type a `.vibe` import from `deploy/`, `deploy/tsconfig.json`
needs `allowArbitraryExtensions` and `rootDirs` over `..` and
`../.vibe/declarations`, as `apps/control/tsconfig.json` has. That file is
W1-CONTROL's. This branch carries W1-CONTROL's own version of it byte for
byte (which also adds `packages/kit`), so the two branches merge cleanly
and the hunk disappears once W1-CONTROL merges first. Until then it needs
the integrator's leave, which covers only `apps/control/package.json`, the
catalog and the lockfile.

No file this slice owns can stand in for it. That config includes
`./**/*.ts`, so it types every spike file with its own options. With
`impl`'s version of the file, `tsc -p deploy/tsconfig.json` fails with
TS2307 on `worker.ts`'s import of `../../src/auth.vibe`. A pattern module
`declare module "*/src/auth.vibe"` in `deploy/spikes/` has three forms:

- `export * from "../../.vibe/declarations/src/auth"` fails `tsc` (TS2305):
  an ambient module may not re-export a relative path.
- Members typed `typeof import("../../.vibe/declarations/src/auth.d.vibe.ts")`
  pass `tsc`, and the lint refuses each with
  `@typescript-eslint/consistent-type-imports` and
  `boundaries/no-unknown-dependencies`.
- Members written by hand pass both, but `Auth` is inferred from Better
  Auth's options inside `auth.vibe`. A copy would only narrow it, so a change
  to `auth.vibe` would no longer fail the `deploy/` typecheck. That weakens
  the check.

## Real-credential runs: not run

`live.test.ts` deploys the same Worker to the live account in a `preview`
stage, with a `previews-<stage>` dispatch namespace, signs a person up, pushes
one commit through the git edge to a new Artifacts repository, uploads one
preview twice, requests deletion of the script and repository, and destroys
the stack. The test checks both deletion responses even if one request fails.

Run `pnpm --filter @vc/control test:deploy deploy/spikes/live.test.ts` with
the following settings. The root `pnpm test:deploy` uses Turborepo's strict
environment and skips this live test. An explicit `VC_SPIKE_PREVIEW=1`
requires a valid preview stage and three distinct tokens before deployment.

- `VC_SPIKE_PREVIEW=1` and `VC_SPIKE_STAGE=pr-<n>`;
- `CLOUDFLARE_ACCOUNT_ID` and `CLOUDFLARE_API_TOKEN`, which Alchemy alone
  uses to deploy the stack;
- `CF_DEPLOYER_TOKEN` (Workers Scripts Edit on the previews namespace) and
  `ARTIFACTS_TOKEN` (Artifacts write on the spike namespace), each its own
  token. The public spike Worker holds these two. Only Alchemy receives the
  deployment token (design.md section 11).
- A dedicated Artifacts namespace named `vc-spike-pr-<n>` or set with
  `VC_SPIKE_ARTIFACTS_NAMESPACE`. The test creates the repository in that
  namespace.

It has not run here:

- No `CLOUDFLARE_API_TOKEN` or Alchemy profile exists in `~/vibestack/**/.env`
  or `~/.env*`.
- Wrangler's OAuth login has `workers_scripts:write` and `artifacts:write`
  scopes, but its access token expired on 2026-12-03, and Alchemy does not
  read Wrangler's token.
