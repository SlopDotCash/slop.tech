// spec/design/index.md, "Story: Change the design and its stories together"; spec/chat/index.md, "Story: Design by chatting"
import type { Helper } from "./chatTwin.ts"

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

export const sampleHelper: Helper = ({ turn, doc }) =>
  doc.screens.length === 0 && turn.text !== ""
    ? { kind: "change", change: sampleDesign(turn.text) }
    : { kind: "question", reply: "This preview has no design helper, so nothing changed. Nothing was used." }
