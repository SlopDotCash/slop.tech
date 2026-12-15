import assert from "node:assert/strict"
import { createHash, randomBytes } from "node:crypto"

const token = () => randomBytes(32).toString("base64url")
export const testWorkers = {
  SLOP_IDENTITY: {
    entry: "apps/backend/dist/identity.js", database: "IDENTITY_DB",
    bindings: {
      SLOP_ENVIRONMENT: "staging", GITHUB_APP_CLIENT_ID: "local-client", GITHUB_APP_CLIENT_SECRET: token(),
      IDENTITY_STATE_KEY: token(), IDENTITY_ASSERTION_KEY: token(),
    },
  },
}

const assertion = "slop_assert_v1_" + token()
const secondAssertion = "slop_assert_v1_" + token()
const issuedAt = Math.floor(Date.now() / 1000) * 1000
export const testRows = [assertion, secondAssertion].map(ticket => ({
  table: "identity_assertions",
  values: {
    token_hash: createHash("sha256").update(ticket).digest("hex"),
    github_actor_id: "2101", github_login: "account-one", github_node_id: "U_first",
    audience: "slop-points-web", created_at: new Date(issuedAt).toISOString(), expires_at: new Date(issuedAt + 90_000).toISOString(),
  },
}))

export const testBindings = { SLOP_ENVIRONMENT: "staging" }

export default async function check(request, { page, open }) {
  const session = request.session()
  const challenge = "/api/v1/points/wallet-sign-in/challenge"
  const init = { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ address: "0x" + "42".repeat(20) }) }
  const first = await page.evaluate(async ([url, options]) => (await globalThis.fetch(url, options)).json(), [challenge, init])
  await page.getByText("Maintainer", { exact: true }).first().click()
  await page.reload()
  await page.getByText("Contributor", { exact: true }).first().waitFor()
  const another = await session(challenge, init)
  assert.equal(another.status, 200)
  const second = await another.json()
  for (const result of [first, second]) {
    assert.ok(typeof result.challengeId === "string" && result.challengeId)
    assert.ok(result.expiresAt)
  }
  assert.notEqual(first.challengeId, second.challengeId)
  const headers = { accept: "application/json" }
  const projects = await session("/api/v1/projects", { headers })
  assert.equal(projects.status, 200)
  assert.ok(Array.isArray((await projects.json()).projects))
  const people = await session("/api/v1/points/people", { headers })
  assert.equal(people.status, 200)
  assert.ok(Array.isArray((await people.json()).people))
  assert.equal((await session("/api/v1/points/wallet-sign-in/setting", { headers })).status, 401)
  await page.getByText("Log in", { exact: true }).first().click()
  await page.waitForURL(url => url.pathname === "/login")
  await page.getByText("Continue with GitHub", { exact: true }).first().waitFor()
  const account = await open()
  const call = (tab, path, body, expected) => tab.evaluate(async ({ path, body, expected }) => {
    const response = await globalThis.fetch("/api/v1/" + path, {
      method: body ? "POST" : "GET",
      headers: { accept: "application/json", ...(body && { "content-type": "application/json" }),
        ...(expected && { "x-slop-expected-github-id": expected }) },
      body: JSON.stringify(body),
    })
    return [response.status, await response.json()]
  }, { path, body, expected })
  const join = { assertion, public: true }
  const [joined, member] = await call(account, "points/join", join)
  assert.deepEqual([joined, member.actor?.login], [200, "account-one"])
  const [denied, reason] = await call(page, "points/join", join)
  assert.deepEqual([denied, reason.error], [401, "identity_expired"])
  assert.deepEqual(await call(page, "points/me"), [200, null])
  const [blocked, changed] = await call(account, "notifications/email", undefined, "2102")
  assert.deepEqual([blocked, changed.error], [403, "actor_changed"])
  assert.equal((await call(account, "notifications/email", undefined, "2101"))[0], 200)
  await account.goto(new globalThis.URL("/account", account.url()).href)
  const settings = account.locator("#wallet-sign-in")
  await settings.getByRole("button", { name: "Turn off", exact: true }).click()
  await settings.getByRole("button", { name: "Turn on", exact: true }).waitFor()
  await account.reload()
  await settings.getByRole("button", { name: "Turn on", exact: true }).waitFor()
  assert.deepEqual(await call(account, "points/wallet-sign-in/setting"), [200, { enabled: false, signedInWith: "github" }])
  assert.equal((await call(account, "points/me"))[1].actor.login, "account-one")
  const [signedIn, sameMember] = await call(page, "points/join", { assertion: secondAssertion, public: true })
  assert.deepEqual([signedIn, sameMember.actor?.login], [200, "account-one"])
  assert.deepEqual(await call(page, "points/wallet-sign-in/setting"), [200, { enabled: false, signedInWith: "github" }])
  assert.deepEqual(await call(page, "points/signout", {}), [200, { signedOut: true }])
  assert.deepEqual(await call(account, "points/signout", {}), [200, { signedOut: true }])
  assert.deepEqual(await call(account, "points/me"), [200, null])
  assert.equal((await call(account, "points/wallet-sign-in/setting"))[0], 401)
}
