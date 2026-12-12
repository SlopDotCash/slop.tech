// spec/web/index.md, "Story: Choose what I see"
import { Button, Disclosure } from "@repo/ui"
import { Link } from "../../Link.tsx"
import { to } from "../../routes.ts"
import type { Viewer } from "../../session.vibe"

const answers: ReadonlyArray<readonly [string, string]> = [
  ["What are credits?", "One credit has $1 face value. Paid subscriptions and top-ups grant 1.5 credits per dollar. Surplus Normal and High charge 2.5 times actual provider cost; compute charges cost times 1.80. Failed and stopped attempts still pay for usage. Direct edits, Undo and sharing have no usage charge."],
  ["What happens when credits run out?", "Paid work stops. Add credits from Billing. Purchased credits carry over. Everything you made stays readable, shareable and downloadable. A pending provider receipt must settle before more paid work."],
  ["How do I change one part of my design?", "On Design, switch to Comment, click the part and say what you want. Your comments wait in the chat until you press Send. To fix a word or remove something, choose Edit text or Delete: both are instant and free."],
  ["What is a story?", "A story is one thing a person does in your app, written as steps. Change a story and the design follows. Delete something from the design and the step that needed it goes too."],
  ["Can I get back something I changed?", "Yes. Undo at the top of a project takes back the last change. Version history, in the project's menu, lists every change and can bring any of them back."],
  ["How do I work with other people?", "In People, make a team and add people by email. Adding people is free, and a team has no seats."],
  ["How do I cancel?", "In Plan and billing, press Cancel plan and confirm. Your plan runs to the end of the month you paid for, and nothing you made is deleted."],
]

export function Help({ viewer }: { readonly viewer: Viewer }) {
  return (
    <div className="mx-auto flex w-full max-w-2xl flex-col gap-6">
      <h1 className="text-2xl font-semibold tracking-tight">Help</h1>
      <div className="flex flex-col divide-y divide-border rounded-xl border border-border bg-card">
        {answers.map(([question, answer]) => (
          <Disclosure key={question} summary={question} className="p-4">
            <p className="pt-2 text-muted-foreground">{answer}</p>
          </Disclosure>
        ))}
      </div>
      <section aria-labelledby="ask" className="flex flex-col gap-3 rounded-xl border border-border bg-card p-4">
        <h2 id="ask" className="text-lg font-semibold tracking-tight">Ask a person</h2>
        <p className="text-muted-foreground">Write to us from {viewer.email} and a person replies within one working day.</p>
        <div><Button asChild variant="outline"><a href={`mailto:help@slop.tech?subject=${encodeURIComponent("A question about slop.tech")}`}>Write to us</a></Button></div>
      </section>
      <p className="text-sm text-muted-foreground"><Link to={to.place("privacy")}>What we keep about your work</Link></p>
    </div>
  )
}
