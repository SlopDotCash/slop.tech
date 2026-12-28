// spec/chat/index.md, "Story: Talk to one chat per project"

const boundaryChecks = `  const boundary = maximum => "x".repeat(maximum - 1) + "🌱"
  async function checkLimit(input, button, maximum) {
    const counter = input.locator("..").locator("[data-remaining]")
    const value = boundary(maximum)
    await input.fill(value + "x")
    assert.equal(await counter.textContent(), "1 over")
    assert.ok(await button.isDisabled())
    await input.press("Enter")
    assert.equal(await input.inputValue(), value + "x")
    await input.fill(value)
    assert.equal(await counter.textContent(), "0 left")
    assert.ok(await button.isEnabled())
  }
`

const entryServiceChecks = (modeled: boolean) => `  const { reply, mark, remove } = plan.links
  const stream = plan.collections[0]
${modeled ? '  await expect(owner.client, stream.create, stream.create.status, values(stream, "Original item"))\n' : ""}  const second = await (await expect(visitors[1].client, stream.create, stream.create.status, ${modeled ? 'values(stream, "Second author")' : '{ text: "Second author" }'})).json()
  const [newest, target] = await rows(stream)
  assert.deepEqual(newest, second)
  assert.equal(newest.owner, visitors[1].name)
  assert.equal(target.owner, owner.name)
  const id = target.id
  const another = visitors[0]
  const forged = { userId: 1, member: 1, author: owner.name, entry: newest.id, text: "Example" }
  for (const action of [reply, mark, remove].filter(Boolean)) {
    await expect(request, action, 401, forged, id)
    await expect(another.client, action, 404, forged, Number.MAX_SAFE_INTEGER)
    await expect(another.client, action, 404, forged, "01")
  }
  if (reply) {
    for (const text of ["  ", null, "a".repeat(501)]) await expect(another.client, reply, 400, { text }, id)
    const responses = []
    const total = 2 + extra(reply)
    for (let n = 0; n < total; n++) {
      const current = n % 2 ? owner : another
      const text = "A reply " + n
      const saved = await (await expect(current.client, reply, 201, { ...forged, text: " " + text + " " }, id)).json()
      assert.ok(Number.isSafeInteger(saved.id))
      responses.push({ id: saved.id, author: current.name, text })
    }
    assert.deepEqual((await rows(stream))[1].replies, responses)
${modeled ? `    assert.deepEqual((await rows(stream))[1], { ...target, replies: responses })
    await checkReports()
` : ""}    if (reply.maximum) {
      const text = boundary(reply.maximum)
      await expect(another.client, reply, 400, { text: text + "x" }, id)
      assert.deepEqual((await rows(stream))[1].replies, responses)
      await expect(another.client, reply, 201, { text }, id)
      assert.equal((await rows(stream))[1].replies.at(-1).text, text)
    }
  }
  if (mark) {
    async function checked(client, count, marked) {
      const result = await (await expect(client, stream.list, 200)).json()
      assert.deepEqual(result[0], newest)
      assert.equal(result[1].id, id)
      assert.equal(result[1].count, count)
      assert.equal(result[1].marked, marked)
    }
    const apply = () => expect(another.client, mark, 204, forged, id)
    await Promise.all([apply(), apply()])
    const again = extra(mark)
    for (let n = 0; n < again; n++) await apply()
    await checked(request, 1, false)
    await checked(another.client, 1, true)
    await checked(owner.client, 1, false)
    await expect(owner.client, mark, 204, {}, id)
    await checked(another.client, 2, true)
    if (remove) {
      const count = 2 + extra(remove)
      for (let n = 0; n < count; n++) await expect(another.client, remove, 204, forged, id)
      await checked(another.client, 1, false)
      await checked(owner.client, 1, true)
      await checked(request, 1, false)
    }
  }
  assert.deepEqual((await rows(stream))[0], newest)
`
const holdClaim = (steps: boolean) => `          const pattern = step.path.split("/")
          const claim = url => {
            const parts = url.pathname.split("/")
            return parts.length === pattern.length && pattern.every((part, i) => part.startsWith(":") || part === parts[i])
          }
          await delayed.route(claim, async route => {
            await resumeClaim.promise
            await route.fallback()
          })
${steps ? '          if (step.note) await row(delayed).locator("[data-note]").fill("Too late")\n' : ""}          await Promise.all([
            delayed.waitForRequest(request => request.method() === step.method && claim(new URL(request.url())), { timeout: 10000 }),
            control(delayed).click(),
          ])
`

const checkConflict = `          const result = delayed.waitForResponse(response => response.request().method() === step.method, { timeout: 10000 })
          resumeClaim.resolve()
          assert.equal((await result).status(), 409)
`

const entryBrowserChecks = (live: boolean) => `      await fitsPhone()
      if (reply) {
${live ? `        const draft = row(page).locator("[data-response]")
        await draft.fill("Q")
` : ""}        const pending = row(visitor).locator("[data-response]")
        await pending.fill("  ")
        assert.ok(await row(visitor).locator("[data-respond]").isDisabled())
        await pending.fill("Welcome aboard")
        await row(visitor).locator("[data-respond]").click()
        await row(visitor).locator("[data-reply]").waitFor()
        assert.equal(await pending.inputValue(), "")
        await fitsPhone()
${live ? `        await row(page).getByText("Welcome aboard", { exact: true }).waitFor({ timeout: 10000 })
        assert.equal(await draft.inputValue(), "Q")
` : ""}        await page.reload()
        const response = row(page).locator("[data-reply]")
        await response.waitFor()
        assert.equal(await response.locator("strong").textContent(), "Rue")
        assert.equal(await response.locator("span").textContent(), "Welcome aboard")
        if (reply.maximum) {
          const value = boundary(reply.maximum)
          const submit = row(visitor).locator("[data-respond]")
          await checkLimit(pending, submit, reply.maximum)
          await submit.click()
          await row(visitor).getByText(value, { exact: true }).waitFor()
          await page.reload()
          await row(page).getByText(value, { exact: true }).waitFor()
          await fitsPhone()
        }
      }
      if (mark) {
        const choice = browser => row(browser).locator("[data-mark]")
        const state = async (browser, count, pressed) => {
          await row(browser).locator("[data-mark][aria-pressed='" + pressed + "']").waitFor()
          assert.equal(await row(browser).locator("[data-count]").textContent(), String(count))
          assert.equal(await choice(browser).locator("[data-count]").textContent(), String(count))
        }
        await state(visitor, 0, false)
        await choice(visitor).click()
        await state(visitor, 1, true)
${live ? `        await row(page).locator("[data-count]").filter({ hasText: /^1$/ }).waitFor({ timeout: 10000 })
        await state(page, 1, false)
` : ""}        await page.reload()
        await state(page, 1, false)
        await choice(page).click()
        await state(page, 2, true)
${live ? `        await row(visitor).locator("[data-count]").filter({ hasText: /^2$/ }).waitFor({ timeout: 10000 })
        await state(visitor, 2, true)
` : ""}        await visitor.reload()
        await state(visitor, 2, true)
        await fitsPhone()
        if (remove) {
          await choice(visitor).click()
          await state(visitor, 1, false)
${live ? `          await row(page).locator("[data-count]").filter({ hasText: /^1$/ }).waitFor({ timeout: 10000 })
          await state(page, 1, true)
` : ""}          await page.reload()
          await state(page, 1, true)
        } else {
          assert.ok(await choice(visitor).isDisabled())
        }
      }
`
const fileServiceChecks = `  const { upload, read, deletion, directory } = plan.file
  async function transfer(client, route, status, body) {
    return verify(route, status, () => client(route.path, {
      method: route.method, headers: { "Content-Type": "application/octet-stream" }, body
    }), route === upload)
  }
  async function contents(client, data) {
    const response = await transfer(client, read, 200)
    assert.equal(response.headers.get("content-type"), "application/octet-stream")
    assert.deepEqual(new Uint8Array(await response.arrayBuffer()), data)
  }
  if (directory) {
    assert.deepEqual(await (await expect(request, directory, 200)).json(), [{ name: "Eli" }, { name: "Max" }, { name: "Nina" }])
  }
  const original = new Uint8Array([18, 0, 255, 123, 193])
  const next = new Uint8Array([80, 192, 173])
  const other = visitors[0].client
  for (const [client, bytes] of [[owner.client, original], [other, next]]) {
    await transfer(request, upload, 401, bytes)
    await transfer(request, read, 401)
    await transfer(client, read, 404)
    await transfer(client, upload, upload.status, bytes)
    await transfer(client, upload, 400, new Uint8Array())
    await transfer(client, upload, 413, new Uint8Array(8388609))
    await contents(client, bytes)
  }
  await contents(owner.client, original)
  await transfer(owner.client, upload, upload.status, next)
  await contents(owner.client, next)
  if (deletion) {
    await transfer(request, deletion, 401)
    const more = extra(deletion, 204)
    await transfer(owner.client, deletion, 204)
    for (let n = 0; n < more; n++) {
      await transfer(owner.client, upload, upload.status, next)
      await transfer(owner.client, deletion, 204)
    }
    await transfer(owner.client, deletion, 404)
    await transfer(owner.client, read, 404)
    await contents(other, next)
  }
`

const mixedChecks = `  await contents(other, next)
  await transfer(other, upload, upload.status, original)
  const discussion = await rows(stream)
  await contents(other, original)
  if (deletion) await transfer(other, deletion, 204)
  assert.deepEqual(await rows(stream), discussion)
`

const fileBrowserChecks = `  if (plan.file.directory) {
    await visitor.reload()
    await visitor.locator("#members").getByText("Ari", { exact: true }).waitFor()
    assert.deepEqual(await visitor.locator("#members li").allTextContents(), ["Ari", "Eli", "Max", "Nina", ...(plan.collections.length ? ["Rue"] : [])])
  }
  if (!plan.collections.length) await join(visitor, "Rue")
  async function empty(browser) {
    await browser.locator("#file-state").filter({ hasText: "No file yet." }).waitFor()
    assert.equal(await browser.locator("#download").count(), 0)
  }
  async function submit(bytes) {
    await page.locator("#file").setInputFiles({ name: "personal.bin", mimeType: "application/octet-stream", buffer: Buffer.from(bytes) })
    await page.locator("#save-file").click()
    await page.locator("#file-state[data-size='" + bytes.length + "']").waitFor()
    await page.locator("#download").waitFor()
  }
  async function download(bytes) {
    const saved = page.waitForEvent("download")
    await page.locator("#download").click()
    const chunks = []
    for await (const chunk of await (await saved).createReadStream()) chunks.push(chunk)
    assert.deepEqual(new Uint8Array(Buffer.concat(chunks)), bytes)
  }
  await empty(page)
  await submit(original)
  await page.reload()
  await page.locator("#file-state[data-size='" + original.length + "']").waitFor()
  await page.locator("#download").waitFor()
  await download(original)
  await visitor.reload()
  await empty(visitor)
  await submit(next)
  await download(next)
  if (plan.file.deletion) {
    await page.locator("#remove-file").click()
    await empty(page)
    await page.reload()
    await empty(page)
  }
`

const firstVisit = `  async function join(page, name) {
    await page.locator("#join").fill(name)
    await finishJoining(page, name)
  }
  async function finishJoining(page, name) {
    await page.locator("#join-button").click()
    await page.locator("[data-account]").waitFor()
    assert.equal(await page.locator("[data-account]").textContent(), name)
  }
  const page = site.page
  const visiting = url => url.pathname === plan.session.path
  const firstRead = Promise.withResolvers()
  const holdSession = async route => {
    await firstRead.promise
    return route.fallback()
  }
  await page.route(visiting, holdSession)
  try {
    await Promise.all([page.waitForRequest(r => visiting(new URL(r.url()))), page.reload()])
    await page.locator("#join").fill("Ari")
    assert.ok(await page.locator("#join-button").isDisabled())
  } finally {
    firstRead.resolve()
  }
  await page.locator("#join-button:enabled").waitFor()
  await page.unroute(visiting, holdSession)
  assert.equal(await page.locator("#join").inputValue(), "Ari")
  await finishJoining(page, "Ari")
  await page.reload()
  await page.locator("[data-account]").waitFor()
  assert.equal(await page.locator("[data-account]").textContent(), "Ari")
`

const checkReports = (steps: boolean) => `  async function checkReports() {
    for (const report of plan.reports) {
      const source = plan.collections.find(item => item.list.path === report.source)
      const sums = new Map()
      for (const row of await rows(source)) {
        const value = report.operation === "count" ? 1 : row[report.field]
${steps ? `        if (report.accepted && row.status !== report.accepted) continue
        const actor = report.accepted ? row.assignee : row.owner
        assert.ok(actor)
        sums.set(actor, (sums.get(actor) ?? 0) + value)` : "        sums.set(row.owner, (sums.get(row.owner) ?? 0) + value)"}
      }
      const expected = [...sums].map(([name, total]) => ({ name, total }))
        .sort((a, b) => b.total - a.total || (a.name < b.name ? -1 : 1))
      assert.deepEqual(await (await expect(request, report.read, 200)).json(), expected)
    }
  }
  await checkReports()
`

const recordChecks = `    const upper = { ...fields }
    for (const { key, range } of collection.fields) if (range) upper[key] = range[1]
    const create = async (person, body) => (await expect(person.client, collection.create, collection.create.status, body)).json()
    const first = await create(visitors[0], fields)
    const second = await create(visitors[0], upper)
    const third = await create(visitors[1], fields)
    const saved = await rows(collection)
    assert.deepEqual(saved.slice(0, 3), [third, second, first])
    assert.equal(first.owner, "Max")
    assert.equal(third.owner, "Eli")
    for (const { key } of collection.fields) {
      assert.equal(first[key], fields[key])
      assert.equal(second[key], upper[key])
      assert.equal(third[key], fields[key])
    }
    await checkReports()
    const remove = collection.removal
    if (remove) {
      await expect(request, remove, 401, undefined, second.id)
      await expect(owner.client, remove, 403, undefined, second.id)
      await expect(owner.client, remove, 404, undefined, Number.MAX_SAFE_INTEGER)
      assert.deepEqual(await rows(collection), saved)
      await checkReports()
      const drop = () => send(visitors[0].client, remove, undefined, second.id)
      const results = await Promise.all([drop(), drop()])
      assert.deepEqual(results.map(result => result.status).sort(), [204, 404])
      assert.deepEqual(await rows(collection), saved.filter(item => item.id !== second.id))
      await checkReports()
      await expect(visitors[0].client, remove, 204, undefined, first.id)
      const more = extra(remove)
      for (let n = 0; n < more; n++) {
        const next = await create(visitors[0], fields)
        await expect(visitors[0].client, remove, 204, undefined, next.id)
      }
      await expect(visitors[0].client, remove, 404, undefined, first.id)
      assert.deepEqual(await rows(collection), saved.filter(item => item.id !== first.id && item.id !== second.id))
      await checkReports()
    }
`

const badNumbers = `      if (range) {
        for (const bad of [null, String(range[0]), 1.5, range[0] - 1, range[1] + 1]) {
          await expect(owner.client, collection.create, 400, { ...fields, [key]: bad })
        }
        continue
      }
`

const numericControls = `        if (field.range) {
          const [low, high] = field.range
          const input = page.locator("#field-" + i + "-" + j)
          const submit = page.locator("#save-" + i)
          for (const number of [low - 1, 1.5, high + 1]) {
            await input.fill(String(number))
            assert.ok(await submit.isDisabled())
          }
          await input.fill(String(high))
          await page.locator("#save-" + i + ":enabled").waitFor()
          await input.fill(String(low))
          continue
        }
`

const liveCredit = `        for (const [j, report] of plan.reports.entries()) {
          if (report.source !== collection.list.path || report.accepted !== step.to) continue
          const credit = other.locator("[data-report='" + j + "'] li").filter({ has: other.getByText("Rue", { exact: true }) })
          const points = report.operation === "count" ? 1 : payload[report.field]
          assert.equal(await credit.locator("[data-total]").textContent({ timeout: 10000 }), String(points))
        }
`

const recordBrowserChecks = (steps: boolean) => `      assert.equal(await row(page).locator("[data-owner]").textContent(), "Ari")
      assert.equal(await row(visitor).locator("[data-remove]").count(), 0)
      const reportRows = async (browser, removed) => {
        for (const [index, report] of plan.reports.entries()) {
          if (report.source !== collection.list.path) continue
          const current = browser.locator("[data-report='" + index + "'] li").filter({ has: browser.getByText(${steps ? 'report.accepted ? "Rue" : ' : ""}"Ari", { exact: true }) })
          if (removed) assert.equal(await current.count(), 0)
          else assert.equal(await current.locator("[data-total]").textContent(), String(report.operation === "count" ? 1 : payload[report.field]))
        }
      }
      await reportRows(page, false)
      await reportRows(visitor, false)
      if (collection.removal) {
        await row(page).locator("[data-remove]").click()
        await row(page).waitFor({ state: "detached" })
        await reportRows(page, true)
        await visitor.reload()
        await visitor.locator("[data-account]").waitFor()
        assert.equal(await row(visitor).count(), 0)
        await reportRows(visitor, true)
        await checkReports()
      }
      await fitsPhone()`

const endSession = (personal: boolean) => `  if (plan.leave) {
    const sibling = await page.context().newPage()
    await sibling.goto(page.url())
    await sibling.locator("[data-account]").waitFor()
    assert.equal(await sibling.locator("[data-account]").textContent(), "Ari")
    if (plan.collections.length) await sibling.locator("#field-0-0").fill("An unfinished draft")
${personal ? `    await sibling.locator("#file:enabled").waitFor()
    await sibling.locator("#file").setInputFiles({ name: "draft.bin", mimeType: "application/octet-stream", buffer: Buffer.from(next) })
    await sibling.locator("#save-file:enabled").waitFor()
` : ""}    await page.locator("#leave").click()
    await sibling.locator("#join").waitFor()
    assert.equal(await sibling.locator("[data-account], #field-0-0, #download, #file").count(), 0)
    await page.locator("#join").waitFor()
    await page.reload()
    await page.locator("#join").fill("New visitor")
    await page.locator("#join-button:enabled").waitFor()
    assert.equal(await page.locator("[data-account]").count(), 0)
${personal ? '    assert.equal(await page.locator("#file, #download").count(), 0)\n' : ""}    await page.locator("#join-button").click()
    await page.locator("[data-account]").waitFor()
    await sibling.locator("[data-account]").waitFor()
    assert.equal(await sibling.locator("[data-account]").textContent(), "New visitor")
    if (plan.collections.length) assert.equal(await sibling.locator("#field-0-0").inputValue(), "")
${personal ? '    await empty(sibling)\n    await sibling.locator("#save-file:disabled").waitFor()\n' : ""}    await sibling.close()
    await visitor.reload()
    await visitor.locator("[data-account]").waitFor()
    assert.equal(await visitor.locator("[data-account]").textContent(), "Rue")
  }
`

/** @throws {never} */
export function workflowJourney(config: string, personal: boolean, repeats: Readonly<Record<string, number>>, linked = false, modeled: boolean | "steps" = false, live = false, collections = 1) {
  const steps = modeled === "steps"
  return `import assert from "node:assert/strict"

const plan = ${config}

export default async function check(request, site) {
  const repeats = new Map(Object.entries(${JSON.stringify(repeats)}))
  function extra(route, status = route.status) {
    const key = route.method + " " + route.path + " " + status
    const count = repeats.get(key) ?? 0
    repeats.delete(key)
    return count
  }
  async function verify(route, status, call, replace = false) {
    const more = replace || route.method === "GET" || status >= 400 ? extra(route, status) : 0
    for (let n = 0; ; n++) {
      const result = await call()
      assert.equal(result.status, status, route.method + " " + route.path)
      if (n === more) return result
      await result.arrayBuffer()
    }
  }
  const send = (client, route, body, id) => client(route.path.replace(/:[A-Za-z]\\w*/, String(id)), {
    method: route.method, ...(body ? { headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) } : {})
  })
  async function expect(client, route, status, body, id) {
    return verify(route, status, () => send(client, route, body, id))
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
${boundaryChecks}  function values(collection, text) {
    return Object.fromEntries(collection.fields.map(({key${modeled ? ", range" : ""}}, i) => [key, ${modeled ? "range ? range[0] : " : ""}i ? text + " field " + i : text]))
  }
  const initial = await Promise.all(plan.collections.map(rows))
  await expect(request, plan.session, 401)
  await expect(request, plan.join, 400, identity("   "))
  const owner = await member("Nina")
  const visitors = [await member("Max"), await member("Eli")]
  await expect(request, plan.join, 409, identity(owner.name))
${modeled ? checkReports(steps) : ""}${personal ? fileServiceChecks : ""}  for (const [i, collection] of plan.collections.entries()) {
    const fields = values(collection, "First contribution")
    await expect(request, collection.create, 401, fields)
    for (const { key${modeled ? ", range" : ""} } of collection.fields) {
${modeled ? badNumbers : ""}      await expect(owner.client, collection.create, 400, { ...fields, [key]: "   " })
      await expect(owner.client, collection.create, 400, { ...fields, [key]: 42 })
    }
    assert.deepEqual(await rows(collection), initial[i])
    for (const { key, maximum } of collection.fields) {
      if (!maximum) continue
      const text = boundary(maximum)
      const before = await rows(collection)
      await expect(owner.client, collection.create, 400, { ...fields, [key]: text + "x" })
      assert.deepEqual(await rows(collection), before)
      await expect(owner.client, collection.create, collection.create.status, { ...fields, [key]: text })
      assert.equal((await rows(collection))[0][key], text)
    }
    const paths = collection.paths.length ? [...collection.paths] : [[]]
    for (const path of collection.paths) {
      const action = collection.transitions[path.at(-1)]
      const more = extra(action)
      for (let n = 0; n < more; n++) paths.push(path)
    }
    const total = 1 + extra(collection.create)
    while (paths.length < total) paths.push([])
    for (const [index, path] of paths.entries()) {
      const payload = values(collection, "Request " + (index + 1))
      const result = await expect(owner.client, collection.create, collection.create.status, {
        ...payload, owner: "Max", userId: 2, assignee: "Eli", status: "Forged"
      })
      const saved = await result.json()
      const id = saved.id
      assert.ok(Number.isSafeInteger(id))
      const expected = { ...payload, id, owner: owner.name, assignee: null, status: collection.initial${steps ? ", notes: {}" : ""} }
${linked ? '      if (plan.links.reply) expected.replies = []\n      if (plan.links.mark) Object.assign(expected, { count: 0, marked: false })\n' : ""}      assert.deepEqual(saved, expected)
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
${steps ? `        const change = step.note ? { note: "Submitted work " + (stepIndex + 1) } : {}
        if (step.note) {
          const person = step.actor === "owner" ? owner : step.actor === "claim" ? visitors[0] : winner
          for (const value of [null, "   ", 27, "a".repeat(501)]) await expect(person.client, step, 400, {note: value}, id)
          assert.deepEqual(await read(), expected)
        }
        await checkReports()
` : ""}        if (step.actor === "claim") {
          const attempts = await Promise.all(visitors.map(person => send(person.client, step, ${steps ? "change" : "{}"}, id)))
          assert.deepEqual(attempts.map(response => response.status).sort(), [step.status, 409])
          winner = visitors[attempts.findIndex(response => response.status === step.status)]
          expected.assignee = winner.name
        } else {
          const actor = step.actor === "owner" ? owner : winner
          assert.ok(actor)
          if (step.actor === "assignee") await expect(visitors.find(person => person !== winner).client, step, 403, {}, id)
          await expect(actor.client, step, step.status, ${steps ? "change" : "{}"}, id)
        }
${steps ? "        if (step.note) expected.notes[stepIndex] = change.note\n        await checkReports()\n" : ""}        expected.status = step.to
        assert.deepEqual(await read(), expected)
        const previous = step.actor === "owner" ? owner : winner
        await expect(previous.client, step, 409, ${steps ? "change" : "{}"}, id)
${steps ? "        await checkReports()\n" : ""}        assert.deepEqual(await read(), expected)
      }
    }
${modeled ? recordChecks : ""}  }
${linked ? entryServiceChecks(!!modeled) : ""}${personal && linked ? mixedChecks : ""}  if (plan.leave) {
    await expect(owner.client, plan.leave, 204)
    await expect(owner.client, plan.session, 401)
${personal ? "    await transfer(owner.client, read, 401)\n" : ""}    await expect(owner.client, plan.leave, 401)
    assert.equal((await (await expect(visitors[0].client, plan.session, 200)).json()).name, "Max")
  }

${firstVisit}  const visitor = await site.open()
${linked || modeled ? `  await visitor.setViewportSize({ width: 360, height: 740 })
  const fitsPhone = async () => assert.ok(await visitor.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
` : ""}  for (const [i, collection] of plan.collections.entries()) {
    const paths = [...collection.paths].sort((a, b) => b.length - a.length)
    const seen = new Set()
    for (const [n, path] of (paths.length ? paths : [[]]).entries()) {
      if (path.length && path.every(index => seen.has(index))) continue
      const text = "Community item " + (i + 1) + "-" + (n + 1)
      const payload = values(collection, text)
      const row = browser => browser.locator("li").filter({ has: browser.getByRole("heading", { name: text, exact: true }) })
      for (const [j, field] of collection.fields.entries()) await page.locator("#field-" + i + "-" + j).fill(${modeled ? "String(payload[field.key])" : "payload[field.key]"})
      for (const [j, field] of collection.fields.entries()) {
${modeled ? numericControls : ""}        if (!field.maximum) continue
        const input = page.locator("#field-" + i + "-" + j)
        await checkLimit(input, page.locator("#save-" + i), field.maximum)
        await input.fill(payload[field.key])
      }
${live ? `      const waiting = visitor.locator(!i && !n ? "#join" : "#field-0-0")
      await visitor.getByRole("button", { name: "Refresh", exact: true, disabled: false }).waitFor()
      await waiting.fill("X")
` : ""}      await page.locator("#save-" + i).click()
      await row(page).waitFor()
${live ? `      await row(visitor).waitFor({ timeout: 10000 })
      assert.equal(await waiting.inputValue(), "X")
` : ""}      await visitor.reload()
      await row(visitor).waitFor()
      assert.equal(await row(visitor).locator("[data-owner]").textContent(), "Ari")
${modeled ? '      await fitsPhone()' : linked ? '      await fitsPhone()\n      assert.equal(await row(visitor).locator("[data-reply], [data-response]").count(), 0)\n      if (collection.transitions.length) assert.equal(await row(visitor).locator("[data-status]").textContent(), collection.initial)' : '      assert.equal(await row(visitor).locator("[data-status]").textContent(), collection.initial)'}
      if (!i && !n) {
        assert.equal(await row(visitor).getByRole("button").count(), 0)
        await join(visitor, "Rue")
      }
${linked ? entryBrowserChecks(live) : ""}      let assigned = false
      for (const index of path) {
        const step = collection.transitions[index]
        const actor = step.actor === "owner" ? page : visitor
        const other = actor === page ? visitor : page
        const control = browser => row(browser).locator("[data-step='" + index + "']")
        assert.equal(await control(other).count(), 0)
        assert.equal(await control(actor).textContent(), step.button)
${linked || steps ? `        const delayed = step.actor === "claim" ? await site.open() : null
${live ? "        const resumeClaim = Promise.withResolvers()\n" : ""}        if (delayed) {
          await delayed.setViewportSize({ width: 320, height: 720 })
          await join(delayed, ${collections > 1 ? '"Noor " + (i + 1)' : '"Noor"'})
          await control(delayed).waitFor()
${live ? holdClaim(steps) : ""}        }
` : ""}${steps ? `        if (step.note) {
          const field = row(actor).locator("[data-note='" + index + "']")
          assert.equal(await row(other).locator("[data-note]").count(), 0)
          await field.fill("   ")
          assert.ok(await control(actor).isDisabled())
          await field.fill("Ready to review " + index)
        }
` : ""}        await control(actor).click()
        await row(actor).locator("[data-status]").filter({hasText: step.to}).waitFor()
        await control(actor).waitFor({state: "detached"})
${linked || steps ? `        if (delayed) {
${live ? checkConflict : (steps ? '          if (step.note) await row(delayed).locator("[data-note]").fill("Too late")\n' : "") + "          await control(delayed).click()\n"}          const notice = row(delayed).getByRole("alert")
          await notice.waitFor()
          assert.equal(await notice.textContent(), "Rue already took this.")
          assert.equal(await row(delayed).locator("[data-assignee]").textContent(), "Rue")
          assert.equal(await control(delayed).count(), 0)
          assert.ok(await delayed.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
          await delayed.getByRole("button", { name: "Refresh", exact: true }).click()
          await notice.waitFor({state: "detached"})
          await delayed.close()
        }
` : ""}${live ? `        await row(other).locator("[data-status]").filter({ hasText: step.to }).waitFor({ timeout: 10000 })
${steps ? liveCredit : ""}` : ""}        await other.reload()
        await row(other).waitFor()
        assert.equal(await row(other).locator("[data-status]").textContent(), step.to)
        assert.equal(await row(other).locator("[data-owner]").textContent(), "Ari")
${steps ? `        if (step.note) for (const view of [actor, other]) {
          assert.equal(await row(view).locator("[data-saved-note='" + index + "']").textContent(), "Ready to review " + index)
        }
` : ""}        assigned ||= step.actor === "claim"
        if (assigned) assert.equal(await row(other).locator("[data-assignee]").textContent(), "Rue")
${linked ? `        for (const view of [actor, other]) {
          if (reply) {
            const replies = ["Welcome aboard"]
            if (reply.maximum) replies.push(boundary(reply.maximum))
            assert.deepEqual(await row(view).locator("[data-reply] span").allTextContents(), replies)
          }
          if (mark) {
            assert.equal(await row(view).locator("[data-count]").textContent(), remove ? "1" : "2")
            assert.equal(await row(view).locator("[data-mark]").getAttribute("aria-pressed"), String(view === page || !remove))
          }
        }
        await fitsPhone()
` : ""}        seen.add(index)
      }
      await page.reload()
      await row(page).waitFor()
${steps ? `      for (const step of path) if (collection.transitions[step].note) {
        assert.equal(await row(page).locator("[data-saved-note='" + step + "']").textContent(), "Ready to review " + step)
      }
` : ""}${modeled ? recordBrowserChecks(steps) : linked ? '      assert.equal(await row(page).locator("[data-owner]").textContent(), "Ari")\n      if (path.length) assert.equal(await row(page).locator("[data-status]").textContent(), collection.transitions[path.at(-1)].to)' : '      assert.equal(await row(page).locator("[data-status]").textContent(), path.length ? collection.transitions[path.at(-1)].to : collection.initial)'}
    }
  }
${personal ? fileBrowserChecks : ""}${endSession(personal)}  const registrations = Math.max(extra(plan.join), plan.leave ? extra(plan.leave) : 0)
  for (let n = 0; n < registrations; n++) {
    const next = await member("Guest " + n)
    if (plan.leave) {
      await expect(next.client, plan.leave, 204)
      await expect(next.client, plan.session, 401)
    }
  }
  assert.equal(repeats.size, 0)
}
`
}
