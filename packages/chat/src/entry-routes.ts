// spec/chat/index.md, "Story: Talk to one chat per project"
import type { entryBindings } from "./planned-services.ts"

export type EntryLinks = Pick<NonNullable<ReturnType<typeof entryBindings>>, "reply" | "mark" | "remove">
type Actions = EntryLinks | undefined

const replies = `CREATE TABLE replies (id INTEGER PRIMARY KEY AUTOINCREMENT, entry INTEGER NOT NULL REFERENCES records(id), member INTEGER NOT NULL REFERENCES members(id), text TEXT NOT NULL);
CREATE INDEX replies_by_entry ON replies(entry, id);
`
const marks = `CREATE TABLE marks (entry INTEGER NOT NULL REFERENCES records(id), member INTEGER NOT NULL REFERENCES members(id), PRIMARY KEY(entry, member));
`

/** @throws {never} */
export function entryStorage(actions: Actions) {
  return (actions?.reply ? replies : "") + (actions?.mark ? marks : "")
}

/** @throws {never} */
export function entryProjection(actions: Actions) {
  const comments = "(SELECT json_group_array(json_object('id', id, 'author', author, 'text', text)) FROM (SELECT c.id, u.name AS author, c.text FROM replies c JOIN members u ON c.member = u.id WHERE c.entry = r.id ORDER BY c.id)) AS replies"
  const totals = "(SELECT COUNT(*) FROM marks WHERE entry = r.id) AS count, EXISTS (SELECT 1 FROM marks WHERE entry = r.id AND member = ?) AS marked"
  return {
    columns: (actions?.reply ? ", " + comments : "") + (actions?.mark ? ", " + totals : ""),
    values: (actions?.reply ? ", replies: JSON.parse(row.replies)" : "") + (actions?.mark ? ", count: row.count, marked: row.marked === 1" : ""),
  }
}

const respond = `  onEntry(plan.links.reply, async ({ body, userId, one, json }, id) => {
    const value = text(body, "text", 500, plan.links.reply.maximum)
    if (!value) return json({ error: "Write a reply first." }, 400)
    const saved = await one("INSERT INTO replies(entry, member, text) VALUES (?, ?, ?) RETURNING id", id, userId, value)
    return json(saved, plan.links.reply.status)
  })
`
const mark = `  onEntry(plan.links.mark, async ({ userId, run, empty }, id) => {
    await run("INSERT INTO marks(entry, member) VALUES (?, ?) ON CONFLICT(entry, member) DO NOTHING", id, userId)
    return empty()
  })
`
const remove = `  onEntry(plan.links.remove, async ({ userId, run, empty }, id) => {
    await run("DELETE FROM marks WHERE entry = ? AND member = ?", id, userId)
    return empty()
  })
`

/** @throws {never} */
export function entryHandlers(actions: Actions) {
  if (!actions) return ""
  return `  function onEntry(route, apply) {
    register(route, true, async context => {
      const id = context.params.id
      if (!/^[1-9][0-9]*$/.test(id) || !Number.isSafeInteger(Number(id)) ||
        !await context.one("SELECT id FROM records WHERE id = ? AND collection = ?", id, key)) {
        return context.json({ error: "That entry is missing." }, 404)
      }
      return apply(context, id)
    })
  }
${actions.reply ? respond : ""}${actions.mark ? mark : ""}${actions.remove ? remove : ""}`
}
