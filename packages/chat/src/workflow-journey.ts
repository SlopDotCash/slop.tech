// spec/chat/index.md, "Story: Talk to one chat per project"

/** @throws {never} */
export function workflowJourney(config: string) {
  return `import assert from "node:assert/strict"

const plan = ${config}

export default async function check(request, site) {
  const send = (client, route, body, id) => client(route.path.replace(/:[A-Za-z]\\w*/, String(id)), {
    method: route.method, ...(body ? { headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) } : {})
  })
  async function expect(client, route, status, body, id) {
    const result = await send(client, route, body, id)
    assert.equal(result.status, status, route.method + " " + route.path)
    return result
  }
  async function rows(collection) {
    const response = await expect(request, collection.list, 200)
    const result = await response.json()
    assert.ok(Array.isArray(result))
    return result
  }
  const identity = name => ({ [plan.nameField]: name })
  async function member(name) {
    const client = request.session()
    await expect(client, plan.join, plan.join.status, identity(name))
    const current = await expect(client, plan.session, 200)
    assert.equal((await current.json()).name, name)
    return { client, name }
  }
  function values(collection, text) {
    return Object.fromEntries(collection.fields.map(({key}, i) => [key, i ? text + " field " + i : text]))
  }
  const initial = await Promise.all(plan.collections.map(rows))
  await expect(request, plan.session, 401)
  await expect(request, plan.join, 400, identity("   "))
  const owner = await member("Nina")
  const visitors = [await member("Max"), await member("Eli")]
  await expect(request, plan.join, 409, identity(owner.name))
  for (const [i, collection] of plan.collections.entries()) {
    const fields = values(collection, "First contribution")
    await expect(request, collection.create, 401, fields)
    for (const { key } of collection.fields) {
      await expect(owner.client, collection.create, 400, { ...fields, [key]: "   " })
      await expect(owner.client, collection.create, 400, { ...fields, [key]: 42 })
    }
    assert.deepEqual(await rows(collection), initial[i])
    const paths = collection.paths.length ? collection.paths : [[]]
    for (const [index, path] of paths.entries()) {
      const payload = values(collection, "Request " + (index + 1))
      const result = await expect(owner.client, collection.create, collection.create.status, {
        ...payload, owner: "Max", userId: 2, assignee: "Eli", status: "Forged"
      })
      const saved = await result.json()
      const id = saved.id
      assert.ok(Number.isSafeInteger(id))
      const expected = { ...payload, id, owner: owner.name, assignee: null, status: collection.initial }
      assert.deepEqual(saved, expected)
      const read = async () => (await rows(collection)).find(row => row.id === id)
      assert.deepEqual(await read(), expected)
      let winner
      for (const stepIndex of path) {
        const step = collection.transitions[stepIndex]
        assert.equal(expected.status, step.from)
        await expect(request, step, 401, {}, id)
        await expect(owner.client, step, 404, {}, Number.MAX_SAFE_INTEGER)
        const wrong = step.actor === "owner" ? visitors[0] : owner
        await expect(wrong.client, step, 403, { owner: wrong.name, userId: 1 }, id)
        assert.deepEqual(await read(), expected)
        if (step.actor === "claim") {
          const attempts = await Promise.all(visitors.map(person => send(person.client, step, {}, id)))
          assert.deepEqual(attempts.map(response => response.status).sort(), [step.status, 409])
          winner = visitors[attempts.findIndex(response => response.status === step.status)]
          expected.assignee = winner.name
        } else {
          const actor = step.actor === "owner" ? owner : winner
          assert.ok(actor)
          if (step.actor === "assignee") await expect(visitors.find(person => person !== winner).client, step, 403, {}, id)
          await expect(actor.client, step, step.status, {}, id)
        }
        expected.status = step.to
        assert.deepEqual(await read(), expected)
        const previous = step.actor === "owner" ? owner : winner
        await expect(previous.client, step, 409, {}, id)
        assert.deepEqual(await read(), expected)
      }
    }
  }
  if (plan.leave) {
    await expect(owner.client, plan.leave, 204)
    await expect(owner.client, plan.session, 401)
    await expect(owner.client, plan.leave, 401)
    assert.equal((await (await expect(visitors[0].client, plan.session, 200)).json()).name, "Max")
  }

  async function join(page, name) {
    await page.locator("#join").fill(name)
    await page.locator("#join-button").click()
    await page.locator("[data-account]").waitFor()
    assert.equal(await page.locator("[data-account]").textContent(), name)
  }
  const page = site.page
  await join(page, "Ari")
  await page.reload()
  await page.locator("[data-account]").waitFor()
  assert.equal(await page.locator("[data-account]").textContent(), "Ari")
  const visitor = await site.open()
  for (const [i, collection] of plan.collections.entries()) {
    const paths = [...collection.paths].sort((a, b) => b.length - a.length)
    const seen = new Set()
    for (const [n, path] of (paths.length ? paths : [[]]).entries()) {
      if (path.length && path.every(index => seen.has(index))) continue
      const text = "Community item " + (i + 1) + "-" + (n + 1)
      const payload = values(collection, text)
      const row = browser => browser.locator("li").filter({ has: browser.getByRole("heading", { name: text, exact: true }) })
      for (const [j, field] of collection.fields.entries()) await page.locator("#field-" + i + "-" + j).fill(payload[field.key])
      await page.locator("#save-" + i).click()
      await row(page).waitFor()
      await visitor.reload()
      await row(visitor).waitFor()
      assert.equal(await row(visitor).locator("[data-owner]").textContent(), "Ari")
      assert.equal(await row(visitor).locator("[data-status]").textContent(), collection.initial)
      if (!i && !n) {
        assert.equal(await row(visitor).getByRole("button").count(), 0)
        await join(visitor, "Rue")
      }
      let assigned = false
      for (const index of path) {
        const step = collection.transitions[index]
        const actor = step.actor === "owner" ? page : visitor
        const other = actor === page ? visitor : page
        const control = browser => row(browser).locator("[data-step='" + index + "']")
        assert.equal(await control(other).count(), 0)
        assert.equal(await control(actor).textContent(), step.button)
        await control(actor).click()
        await row(actor).locator("[data-status]").filter({hasText: step.to}).waitFor()
        await control(actor).waitFor({state: "detached"})
        await other.reload()
        await row(other).waitFor()
        assert.equal(await row(other).locator("[data-status]").textContent(), step.to)
        assert.equal(await row(other).locator("[data-owner]").textContent(), "Ari")
        assigned ||= step.actor === "claim"
        if (assigned) assert.equal(await row(other).locator("[data-assignee]").textContent(), "Rue")
        seen.add(index)
      }
      await page.reload()
      await row(page).waitFor()
      assert.equal(await row(page).locator("[data-status]").textContent(), path.length ? collection.transitions[path.at(-1)].to : collection.initial)
    }
  }
  if (plan.leave) {
    await page.locator("#leave").click()
    await page.locator("#join").waitFor()
    await page.reload()
    await page.locator("#join").fill("New visitor")
    await page.locator("#join-button:enabled").waitFor()
    assert.equal(await page.locator("[data-account]").count(), 0)
    await visitor.reload()
    await visitor.locator("[data-account]").waitFor()
    assert.equal(await visitor.locator("[data-account]").textContent(), "Rue")
  }
}
`
}
