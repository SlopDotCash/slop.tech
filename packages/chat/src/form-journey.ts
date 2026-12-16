// spec/chat/index.md, "Story: Talk to one chat per project"
import type { ApiChecks } from "@vc/kit"
import { Option, Schema } from "effect"
import { checkNextDraft, formRouteCount, offerClaimJourney, offerFormJourney } from "../gen/chat.ts"

const control = Schema.NonEmptyString.check(Schema.isMaxLength(160))
const key = Schema.String.check(Schema.isPattern(/^[A-Za-z_][A-Za-z0-9_]{0,63}$/))
const values = {
  selector: control.annotate({ description: "CSS selector for the control, e.g. #title, input[name=title] or textarea." }),
  first: control.annotate({ description: "First valid input, a short distinct phrase." }),
  second: control.annotate({ description: "Second valid input, a different phrase." }),
  field: key.annotate({ description: "JSON property in the POST request body." }),
}
const Single = Schema.Struct({
  ...values,
  button: control.annotate({ description: "CSS selector for the submit button, e.g. button[type=submit] or button." }),
  display: key.annotate({ description: "Property on each returned record containing that text." }),
  order: Schema.Literals(["newest", "oldest", "unspecified"]).annotate({ description: "Which record the plan shows first." }),
})
const Claim = Schema.Struct({
  ...values,
  button: control.annotate({ description: "Exact user-visible button name, without a selector." }),
  display: Single.fields.display,
})
const Journey = Schema.Struct({
  ...Single.fields,
  additional: Schema.optional(Schema.Array(Schema.Struct({
    ...values, action: Schema.Literals(["fill", "selectOption"]),
  })).check(Schema.isMaxLength(12))).annotate({ description: "Other required controls only. Omit for one input." }),
})

const strict = { onExcessProperty: "error" } as const
export const exercise = {
  name: "exercise",
  description: "Create server/check.mjs from the form. Submit two records, check order, reload, other browser, API read and rejected writes.",
  input_schema: Schema.toJsonSchemaDocument(Journey, strict).schema,
}

export const singleExercise = { ...exercise, input_schema: Schema.toJsonSchemaDocument(Single, strict).schema }

export const claimExercise = {
  name: exercise.name,
  description: "For one available place. Race two different applicants in separate browsers. Check validation, one winner, one conflict and persistence.",
  input_schema: Schema.toJsonSchemaDocument(Claim, strict).schema,
}

type Checks = typeof ApiChecks.Type

/** @throws {never} */
export function formContract(fresh: boolean, shared: boolean, checks: Checks = [], single = false) {
  const reads = checks.filter(item => item.method === "GET")
  const [read, other] = reads
  const count = formRouteCount(checks.length, reads.length, read?.path === other?.path && read?.status === other?.status, read?.story !== other?.story)
  if (read?.status !== 200) return
  const saved = checks.find(item => item.method === "POST" && item.status < 300)
  const refused = checks.find(item => item.method === "POST" && (item.status === 400 || item.status === 422))
  const concrete = checks.every(item => !item.path.includes(":")) && saved?.path === refused?.path
  const conflict = checks.find(item => item.method === "POST" && item.status === 409 && item.path === saved?.path)
  if (offerFormJourney(fresh, shared, concrete, count, true, !!saved, !!refused) && saved && refused) {
    return { read, saved, refused, single }
  }
  if (offerClaimJourney(fresh, shared, concrete, count, true, !!saved, !!refused, !!conflict, single) && saved && refused && conflict) {
    return { read, saved, refused, single, conflict }
  }
}

export type FormContract = NonNullable<ReturnType<typeof formContract>>

function claimJourney({ read, saved, refused, conflict }: FormContract, input: unknown) {
  const form = Option.getOrUndefined(Schema.decodeUnknownOption(Schema.toCodecJson(Claim), strict)(input))
  if (!conflict || !form || !form.button.trim() || !form.first.trim() || !form.second.trim() || form.first.trim() === form.second.trim()) return
  return `import assert from "node:assert/strict"

export default async function check(request, site) {
  const people = ${JSON.stringify([form.first.trim(), form.second.trim()])}
  const path = ${JSON.stringify(saved.path)}
  const field = ${JSON.stringify(form.field)}
  const display = ${JSON.stringify(form.display)}
  async function records() {
    const response = await request(${JSON.stringify(read.path)})
    assert.equal(response.status, ${read.status})
    const data = await response.json()
    const lists = Array.isArray(data) ? [data] : Object.values(data).filter(Array.isArray)
    assert.equal(lists.length, 1)
    return lists[0]
  }
  async function attempt(value) {
    return request(path, {
      method: "POST", headers: { "content-type": "application/json" },
      body: JSON.stringify({ [field]: value })
    })
  }
  assert.deepEqual(await records(), [])
  for (const value of [undefined, "", "   ", 42, null]) {
    const response = await attempt(value)
    assert.equal(response.status, ${refused.status})
  }
  assert.deepEqual(await records(), [])
  const other = await site.open()
  const pages = [site.page, other]
  await Promise.all(pages.map((page, index) => page.locator(${JSON.stringify(form.selector)}).fill(people[index])))
  async function submit(page) {
    const [response] = await Promise.all([
      page.waitForResponse(r => r.request().method() === "POST" && new URL(r.url()).pathname === path),
      page.getByRole("button", { name: ${JSON.stringify(form.button)}, exact: true }).click()
    ])
    return response.status()
  }
  const statuses = await Promise.all(pages.map(submit))
  assert.deepEqual([...statuses].sort(), [${saved.status}, ${conflict.status}])
  const accepted = statuses.indexOf(${saved.status})
  const winner = people[accepted]
  const loser = people[1 - accepted]
  async function visible(page) {
    await page.getByText(winner, { exact: true }).waitFor()
    assert.equal(await page.getByText(loser, { exact: true }).count(), 0)
  }
  await visible(pages[accepted])
  const before = await records()
  assert.deepEqual(before.map(item => item[display]), [winner])
  const later = await attempt(loser)
  assert.equal(later.status, ${conflict.status})
  assert.deepEqual(await records(), before)
  for (const page of pages) {
    await page.reload()
    await visible(page)
  }
}
`
}

/** @throws {never} */
export function formJourney(contract: FormContract, input: unknown) {
  if (contract.conflict) return claimJourney(contract, input)
  const form = Option.getOrUndefined(Schema.decodeUnknownOption(Schema.toCodecJson(Journey), strict)(input))
  if (!form || (contract.single && form.additional) || !form.first.trim() || !form.second.trim() || form.first.trim() === form.second.trim()) return
  const fields = [{ selector: form.selector, first: form.first, second: form.second, field: form.field, action: "fill" }, ...(form.additional ?? [])]
  if (new Set(fields.map(item => item.field)).size !== fields.length || new Set(fields.map(item => item.selector)).size !== fields.length) return
  const { read, saved, refused } = contract
  const order = [form.first.trim(), form.second.trim()]
  if (form.order === "newest") order.reverse()
  const sorted = form.order !== "unspecified"
  const holdDraft = checkNextDraft(contract.single, !!contract.conflict)
  const attempt = holdDraft ? `
    const target = url => url.pathname === ${JSON.stringify(saved.path)}
    const matches = request => request.method() === "POST" && target(new URL(request.url()))
    const button = page.locator(${JSON.stringify(form.button)})
    const input = page.locator(fields[0].selector)
    const pending = Promise.withResolvers()
    const hold = async route => {
      if (matches(route.request())) await pending.promise
      return route.fallback()
    }
    await page.route(target, hold)
    const received = page.waitForResponse(r => matches(r.request()))
    let editing
    try {
      await Promise.all([page.waitForRequest(matches), button.click()])
      guarded &&= await button.isHidden() || await button.isDisabled()
      editing = which === "first" && await input.isVisible() && await input.isEditable()
      if (editing) await input.fill(fields[0].second)
    } finally {
      pending.resolve()
    }
    const response = await received
    await page.unroute(target, hold)` : `
    const [response] = await Promise.all([
      page.waitForResponse(r => r.request().method() === "POST" && new URL(r.url()).pathname === ${JSON.stringify(saved.path)}),
      page.locator(${JSON.stringify(form.button)}).click()
    ])`
  const pendingChecks = holdDraft ? `
  assert.equal(guarded, true, "Block a second submit while saving")
  assert.equal(retained, true, "Keep typing during the save")` : ""
  return `import assert from "node:assert/strict"

export default async function check(request, site) {
  const fields = ${JSON.stringify(fields)}
  const expected = ${JSON.stringify(order)}
  const page = site.page${holdDraft ? "\n  let guarded = true, retained = true" : ""}

  async function save(which) {
    for (const item of fields) {
      const control = page.locator(item.selector)
      if (item.action === "fill") await control.fill(item[which])
      else await control.selectOption(item[which])
    }${attempt}
    assert.equal(response.status(), ${saved.status})
    await page.getByText(fields[0][which].trim(), { exact: true }).waitFor()${holdDraft ? "\n    if (editing) retained = await input.inputValue() === fields[0].second" : ""}
  }

  async function visible(reader) {
    const [one, two] = expected.map(text => reader.getByText(text, { exact: true }))
    await one.waitFor()
    await two.waitFor()${sorted ? '\n    assert.deepEqual((await one.or(two).allTextContents()).map(text => text.trim()), expected)' : ''}
  }

  async function records() {
    const response = await request(${JSON.stringify(read.path)})
    assert.equal(response.status, ${read.status})
    const data = await response.json()
    const lists = Array.isArray(data) ? [data] : Object.values(data).filter(Array.isArray)
    assert.equal(lists.length, 1)
    return lists[0].map(row => row[${JSON.stringify(form.display)}]).sort()
  }

  await save("first")
  await save("second")
  await visible(page)
  await page.reload()
  await visible(page)
  const other = await site.open()
  await visible(other)
  const before = await records()
  const submitted = before.filter(value => expected.includes(value))
  assert.deepEqual(submitted, [...expected].sort())
  const valid = Object.fromEntries(fields.map(item => [item.field, item.first]))
  for (const value of [undefined, "", "   ", 42, null]) {
    const response = await request(${JSON.stringify(refused.path)}, {
      method: "POST", headers: { "content-type": "application/json" },
      body: JSON.stringify({ ...valid, [fields[0].field]: value })
    })
    assert.equal(response.status, ${refused.status})
  }
  assert.deepEqual(await records(), before)
  await other.reload()
  await visible(other)${pendingChecks}
}
`
}
