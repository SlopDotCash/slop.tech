// spec/chat/index.md, "Story: Talk to one chat per project"
import type { ApiChecks } from "@vc/kit"
import { Option, Schema } from "effect"
import { offerFormJourney } from "../gen/chat.ts"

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

type Checks = typeof ApiChecks.Type

/** @throws {never} */
export function formContract(fresh: boolean, shared: boolean, checks: Checks = []) {
  const read = checks.find(item => item.method === "GET" && item.status === 200)
  const saved = checks.find(item => item.method === "POST" && item.status < 300)
  const refused = checks.find(item => item.method === "POST" && (item.status === 400 || item.status === 422))
  const concrete = checks.every(item => !item.path.includes(":")) && saved?.path === refused?.path
  if (offerFormJourney(fresh, shared, concrete, checks.length, !!read, !!saved, !!refused) && read && saved && refused) {
    return { read, saved, refused }
  }
}

export type FormContract = NonNullable<ReturnType<typeof formContract>> & { readonly single: boolean }

/** @throws {never} */
export function formJourney(contract: FormContract, input: unknown) {
  const form = Option.getOrUndefined(Schema.decodeUnknownOption(Schema.toCodecJson(Journey), strict)(input))
  if (!form || (contract.single && form.additional) || !form.first.trim() || !form.second.trim() || form.first.trim() === form.second.trim()) return
  const fields = [{ selector: form.selector, first: form.first, second: form.second, field: form.field, action: "fill" }, ...(form.additional ?? [])]
  if (new Set(fields.map(item => item.field)).size !== fields.length || new Set(fields.map(item => item.selector)).size !== fields.length) return
  const { read, saved, refused } = contract
  const order = [form.first.trim(), form.second.trim()]
  if (form.order === "newest") order.reverse()
  const sorted = form.order !== "unspecified"
  return `import assert from "node:assert/strict"

export default async function check(request, site) {
  const fields = ${JSON.stringify(fields)}
  const expected = ${JSON.stringify(order)}
  const page = site.page

  async function save(which) {
    for (const item of fields) {
      const control = page.locator(item.selector)
      if (item.action === "fill") await control.fill(item[which])
      else await control.selectOption(item[which])
    }
    const [response] = await Promise.all([
      page.waitForResponse(r => r.request().method() === "POST" && new URL(r.url()).pathname === ${JSON.stringify(saved.path)}),
      page.locator(${JSON.stringify(form.button)}).click()
    ])
    assert.equal(response.status(), ${saved.status})
    await page.getByText(fields[0][which].trim(), { exact: true }).waitFor()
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
    return lists[0].map(row => row[${JSON.stringify(form.display)}])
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
  assert.deepEqual(${sorted ? "submitted, expected" : "submitted.sort(), [...expected].sort()"})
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
  await visible(other)
}
`
}
