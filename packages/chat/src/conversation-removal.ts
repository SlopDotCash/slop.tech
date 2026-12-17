// spec/chat/index.md, "Story: Talk to one chat per project"
const anchor = '<span className="whitespace-pre-wrap">{item.text}</span>'
const button = `{member && member === item.author && actions.reply && <button type="button" disabled={locked}
          className={link + " ml-1 min-h-11 px-2 hover:text-red-800"} data-remove-reply=""
          onClick={() => { if (actions.reply) void save({
            method: "DELETE", path: actions.reply.path.replace(":id", String(row.id)) + "/" + item.id,
            missing: "This reply is already gone."
          }) }}>Delete</button>}`

const checks = `  {
    const collection = plan.collections[0]
    const author = await member("Beck")
    const writer = await member("Tess")
    const create = async text => (await expect(author.client, collection.create, 201, { text })).json()
    const parent = await create("Q")
    const second = await create("R")
    const comments = id => plan.links.reply.path.replace(":id", String(id))
    const target = (id, item) => comments(id) + "/" + item
    const add = async text => (await expect(writer.client, plan.links.reply, 201, { text }, parent.id)).json()
    const kept = await add("K")
    const chosen = await add("L")
    const read = async () => (await rows(collection)).find(row => row.id === parent.id)
    const before = await read()
    const remove = (client, id = parent.id, item = chosen.id) => client(target(id, item), { method: "DELETE" })
    assert.equal((await remove(request.session())).status, 401)
    assert.equal((await remove(author.client)).status, 403)
    assert.equal((await remove(writer.client, second.id)).status, 404)
    assert.deepEqual(await read(), before)
    const both = await Promise.all([remove(writer.client), remove(writer.client)])
    assert.deepEqual(both.map(result => result.status).sort(), [204, 404])
    assert.equal((await remove(writer.client)).status, 404)
    assert.deepEqual(await read(), { ...before, replies: [{ id: kept.id, text: "K", author: writer.name }] })
    const next = await add("M")
    assert.notEqual(next.id, chosen.id)
    assert.equal((await remove(writer.client)).status, 404)
    assert.equal((await read()).replies.at(-1).id, next.id)
    const writerPage = await site.open()
    const reader = await site.open()
    const item = (view, text) => view.locator("[data-reply]").filter({ has: view.getByText(text, { exact: true }) })
    const control = view => view.getByRole("button", { name: "Delete", exact: true })
    await item(reader, "K").waitFor()
    assert.equal(await control(reader).count(), 0)
    await join(writerPage, "Ivy")
    await writerPage.setViewportSize({ width: 320, height: 720 })
    await item(writerPage, "K").waitFor()
    assert.equal(await control(writerPage).count(), 0)
    const thread = writerPage.locator("li").filter({ has: item(writerPage, "K") })
    await thread.locator("[data-response]").fill("Z")
    await thread.locator("[data-respond]").click()
    const button = control(item(writerPage, "Z"))
    await button.waitFor()
    assert.equal(await control(writerPage).count(), 1)
    const pending = await writerPage.context().newPage()
    await pending.goto(writerPage.url())
    const stale = control(item(pending, "Z"))
    await stale.waitFor()
    await reader.reload()
    await item(reader, "Z").waitFor()
    assert.equal(await control(reader).count(), 0)
    await button.press("Enter")
    await item(writerPage, "Z").waitFor({ state: "detached" })
    await item(writerPage, "M").waitFor()
    await stale.click()
    await pending.getByText("This reply is already gone.", { exact: true }).waitFor()
    await pending.close()
    await reader.reload()
    await item(reader, "M").waitFor()
    assert.equal(await item(reader, "Z").count(), 0)
    assert.equal((await read()).replies.length, 2)
  }
`

/** @throws {never} */
export function responseChanges(screen: string, journey: string) {
  const end = journey.lastIndexOf("}")
  const route = "type Route = { method: string, path: string"
  const notice = '"That entry is missing. Choose another."'
  if (!screen.includes(anchor) || !screen.includes(route) || !screen.includes(notice) || end < 0) return
  return {
    page: screen.replace(route, route + ", missing?: string")
      .replace(notice, "(route.missing ?? " + notice + ")")
      .replace(anchor, anchor + "\n        " + button),
    check: journey.slice(0, end) + checks + journey.slice(end),
  }
}
