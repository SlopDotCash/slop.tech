import assert from "node:assert/strict"

export const testBindings = { SLOP_ENVIRONMENT: "staging" }

export default async function check(request, { page }) {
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
}
