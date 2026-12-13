// spec/design/index.md, "Story: Change the design and its stories together"; spec/chat/index.md, "Story: Design by chatting"
import type { Asked, Helper, Script } from "./chatTwin.ts"

const style = "<style>body{font-family:system-ui,sans-serif;margin:0;padding:2rem}main{display:flex;flex-direction:column;gap:1rem;max-width:32rem}button{font:inherit;padding:.6rem 1rem;border-radius:.5rem}</style>"

export function sampleDesign(prompt: string) {
  const title = prompt.length > 40 ? `${prompt.slice(0, 40).trim()}…` : prompt
  return {
    screens: [
      {
        name: "Home",
        html: `${style}<main data-el="main"><h1 data-el="title">${title.replaceAll("<", "")}</h1><p data-el="intro">Everything you need, in one place.</p><button data-el="start" data-to="Sign up">Sign up</button></main>`,
      },
      {
        name: "Sign up",
        html: `${style}<main data-el="main"><h1 data-el="title">Create your account</h1><label data-el="email">Email <input type="email"></label><button data-el="join" data-to="Home">Join</button></main>`,
      },
    ],
    stories: [
      {
        title: "Join",
        purpose: "As a visitor I want to sign up so that I can come back",
        behind: false,
        steps: [
          { text: "Open the sign up page", screen: "Home", elements: ["start"] },
          { text: "Enter an email and join", screen: "Sign up", elements: ["email", "join"] },
        ],
      },
    ],
    removed: [],
    comments: [],
    summary: "made the first screens",
  }
}

const screenOfElement = (asked: Asked, element: number | undefined) => asked.doc.elements.find((e) => e.id === element)?.screen

const noted = (asked: Asked, screen: number | undefined, summary: string): Script => {
  const at = screen ?? asked.design.screens[0]?.id
  const said = `<p data-el="said-${asked.turn.id}">${asked.turn.text.replaceAll("<", "")}</p>`
  return { kind: "change", change: { ...asked.design, summary, screens: asked.design.screens.map((s) => (s.id === at ? { ...s, html: s.html.includes("</main>") ? s.html.replace("</main>", `${said}</main>`) : `${s.html}${said}` } : s)) } }
}

const followed = (asked: Asked): Script => {
  const story = asked.design.stories.find((s) => s.id === asked.turn.story)
  if (story === undefined) return noted(asked, undefined, "changed the design")
  return { kind: "change", change: { ...asked.design, summary: `updated the design for "${story.title}"`, stories: asked.design.stories.map((s) => (s.id === story.id ? { ...s, behind: false } : s)) } }
}

export const sampleHelper: Helper = (asked) => {
  if (asked.doc.screens.length === 0) return asked.turn.text === "" ? { kind: "question", reply: "Say what you want to make." } : { kind: "change", change: sampleDesign(asked.turn.text) }
  if (asked.turn.cause !== "Message") return followed(asked)
  if (asked.comments.length > 0) return noted(asked, screenOfElement(asked, asked.comments[0]?.element), "made the changes the comments asked for")
  return asked.turn.text === "" ? { kind: "question", reply: "Say what to change." } : noted(asked, undefined, `added "${asked.turn.text.slice(0, 40)}"`)
}
