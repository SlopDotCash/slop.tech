// spec/prd/index.md, "Story: Follow a link both ways"; spec/projects/index.md, "Story: Start a project from a prompt"
import { cleanStoryTitle as clean } from "./source-revision.ts"
import { Lexer } from "marked"

export const slug = (s: string) =>
  clean(s)
    .toLowerCase()
    .replace(/[^\p{L}\p{N} -]/gu, "")
    .replace(/[ -]+/g, "-")
    .replace(/^-+|-+$/g, "")

interface PlanStory {
  readonly id: string
  readonly title: string
  body: string
}

interface PlanSection extends PlanStory {
  introduction: string
  readonly proposals: PlanStory[]
}

function anchor(title: string, used: Set<string>) {
  const name = Array.from(slug(title)).slice(0, 80).join("") || "untitled"
  let key = name
  for (let n = 2; used.has(key); n++) key = name + "-" + n
  used.add(key)
  return key
}

export function storyIndex(sections: readonly PlanSection[]) {
  const entries = sections.flatMap((section) => section.proposals.map((story) => ({ section, story })))
  const stories = Map.groupBy(entries, ({ story }) => story.title)
  return (title: string) => {
    const named = stories.get(clean(title))
    return named?.length === 1 ? named[0] : undefined
  }
}

export function storyForChecks(requirements: string | undefined, checks: readonly { readonly story: string }[]) {
  if (!requirements || !checks.length) return undefined
  const resolve = storyIndex(outline(requirements))
  const first = resolve(checks[0].story)
  return first && checks.every(check => resolve(check.story) === first) ? first : undefined
}

export function outline(text: string) {
  const sections: PlanSection[] = []
  const headings = new Set<string>()
  const stories = new Set<string>()
  for (const token of Lexer.lex(text)) {
    const heading = token.type === "heading" && typeof token.text === "string" && typeof token.depth === "number"
      ? { text: token.text, depth: token.depth }
      : undefined
    if (!sections.length && token.type === "space") continue
    if (!sections.length || (heading && heading.depth <= 2)) {
      const title = heading && heading.depth <= 2 ? clean(heading.text) : "Brief"
      sections.push({ id: "plan-" + anchor(title, headings), title, body: "", introduction: "", proposals: [] })
      stories.clear()
      if (heading && heading.depth <= 2) continue
    }
    const section = sections.at(-1)
    if (!section) continue
    section.body += token.raw
    if (heading?.depth === 3) {
      section.proposals.push({ id: anchor(heading.text, stories), title: clean(heading.text), body: "" })
    } else {
      const story = section.proposals.at(-1)
      if (story) story.body += token.raw
      else section.introduction += token.raw
    }
  }
  return sections
}
