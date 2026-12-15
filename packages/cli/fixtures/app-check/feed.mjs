import assert from "node:assert/strict"

export const testBindings = { DEPLOYMENT_ENV: "localnet", SMS_MODE: "loopback", EMAIL_MODE: "loopback", GAME_START: "paused" }

const json = value => ({ method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(value) })

async function join(send, username) {
  const email = username + "@example.org"
  const start = await send("/api/auth/email/start", json({ email }))
  const token = start.devToken ?? (await send("/api/auth/dev/loopback-email-link?email=" + encodeURIComponent(email))).token
  const { pendingToken } = await send("/api/auth/email/verify", json({ token }))
  await send("/api/auth/email/onboard", json({ pendingToken, username, accepted18Plus: true, acceptedTerms: true }))
}

export default async function check(request, { page, open }) {
  assert.equal((await request("/api/posts", json({ content: "Before sign-in" }))).status, 401)
  const member = browser => (path, init) => browser.evaluate(async ([address, options]) => {
    const response = await globalThis.fetch(address, options)
    if (!response.ok) throw new Error("Member request failed")
    return response.json()
  }, [path, init])
  const writer = member(page)
  const other = await open()
  const neighbor = member(other)
  const session = request.session()
  const reader = async (path, init) => {
    const response = await session(path, init)
    assert.ok(response.ok)
    assert.equal(response.headers.has("set-cookie"), false)
    return response.json()
  }
  await join(writer, "writer518")
  await join(reader, "reader912")
  await join(neighbor, "neighbor314")
  await page.reload()
  const composer = page.getByPlaceholder("What's happening?")
  const content = "First post from the private application"
  await composer.fill(content)
  const events = await session("/api/events", { headers: { accept: "text/event-stream" } })
  assert.equal(events.status, 200)
  const watch = events.body.getReader()
  const decoder = new globalThis.TextDecoder()
  const frame = async () => decoder.decode((await watch.read()).value, { stream: true })
  const reply = "Reply from a different account"
  try {
    assert.match(await frame(), /: connected/)
    await page.locator("form").filter({ has: composer }).getByRole("button", { name: "Post", exact: true }).click()
    await page.getByText(content, { exact: true }).first().waitFor()
    const feed = await reader("/api/feed?includeReplies=true")
    const post = feed.items.find(item => item.content === content)
    assert.ok(post)
    let observed = ""
    for (let count = 0; count < 10 && !observed.includes(post.id); count++) observed += await frame()
    assert.ok(observed.includes("post.created") && observed.includes(post.id))
    await reader("/api/posts", json({ replyToPostId: post.id, content: reply }))
    const fresh = await writer("/api/feed?includeReplies=true")
    assert.ok(fresh.items.some(item => item.content === reply))
  } finally {
    await watch.cancel()
  }
  await other.reload()
  await other.getByText(content, { exact: true }).first().waitFor()
  const received = await neighbor("/api/feed?includeReplies=true")
  assert.ok(received.items.some(item => item.content === reply))
  const original = received.items.find(item => item.content === content)
  assert.ok(original)
  const path = "/api/posts/" + encodeURIComponent(original.id)
  assert.equal((await session(path, { method: "DELETE" })).status, 403)
  const like = path + "/like"
  assert.equal((await request(like, json({}))).status, 401)
  const expected = { postId: original.id, liked: true, likeCount: 1 }
  assert.deepEqual(await neighbor(like, json({})), expected)
  assert.deepEqual(await neighbor(like, json({})), expected)
  await other.reload()
  const reacted = (await neighbor(path)).post
  const authored = (await writer(path)).post
  assert.equal(reacted.content, content)
  assert.deepEqual([reacted.likedByViewer, reacted.likeCount], [true, 1])
  assert.deepEqual([authored.likedByViewer, authored.likeCount], [false, 1])
  const visitors = await Promise.all(Array.from({ length: 12 }, async () => {
    const response = await request(path)
    assert.equal(response.status, 200)
    return (await response.json()).post
  }))
  for (const visitor of visitors) {
    assert.equal(visitor.content, content)
    assert.deepEqual([visitor.likedByViewer, visitor.likeCount], [false, 1])
  }
  assert.deepEqual(await neighbor(like, { method: "DELETE" }), { postId: original.id, liked: false, likeCount: 0 })
  const removed = (await neighbor(path)).post
  assert.deepEqual([removed.likedByViewer, removed.likeCount], [false, 0])
  assert.equal((await writer(path)).post.likeCount, 0)
  await page.reload()
  await page.getByText(content, { exact: true }).first().click()
  await page.waitForURL(url => url.pathname.startsWith("/post/"))
  await page.reload()
  await page.getByText(reply, { exact: true }).first().waitFor()
  await page.getByText("Markets", { exact: true }).first().click()
  await page.waitForURL(url => url.pathname === "/markets")
  await page.reload()
  await page.getByText("Markets", { exact: true }).first().waitFor()
  const markets = await writer("/api/markets")
  assert.ok(Array.isArray(markets.predictions) && Array.isArray(markets.perps))
  assert.ok(Array.isArray(markets.positions.predictionPositions) && Array.isArray(markets.positions.perpPositions))
  assert.equal(markets.positions.accountId, original.authorId)
  const another = await neighbor("/api/markets")
  assert.ok(another.positions.accountId && another.positions.accountId !== original.authorId)
  const visitor = await request("/api/markets")
  assert.equal(visitor.status, 200)
  const publicMarkets = await visitor.json()
  assert.ok(Array.isArray(publicMarkets.predictions) && Array.isArray(publicMarkets.perps))
  assert.equal(Object.hasOwn(publicMarkets, "positions"), false)
}
