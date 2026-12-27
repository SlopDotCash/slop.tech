// spec/web/index.md, "Story: Choose what I see"
import { Button } from "@repo/ui"
import { Link } from "../../Link.tsx"
import { to } from "../../routes.ts"
import type { Viewer } from "../../session.vibe"

const sections: ReadonlyArray<readonly [string, string]> = [
  ["What we keep", "Every message you send in a project, the design and stories that went to the model with it, and everything the model sent back, with how long it took and what it used. The same for every call made while your app is being built, and a record of each build."],
  ["Why", "To explain a result when you ask why it came out as it did, to repair failures, to measure what a plan really costs, and to make slop.tech better."],
  ["Where it travels", "Each project message passes through surplusintelligence.ai, a marketplace that sends it on to a trusted model provider, asking for your content to be kept from whoever sells the capacity. We do not promise that no provider keeps anything: the marketplace does not offer that promise today."],
  ["When you ask for help", "Cloudflare emails your question and account address to help@slop.tech so a person can reply. A delivery receipt links your account and submission ID to a fingerprint of your question and its delivery status. It expires after 24 hours and helps prevent duplicate emails. Leave passwords and payment details out of your question."],
  ["Who can read it", "You read your own conversations and versions. Our staff read records only to help you, or to look into a failure or abuse. Each reading is itself recorded, and you can see the list in Settings. Records are never sold."],
  ["What is masked", "Anything that looks like a card number or a secret key is masked in the copy we store."],
  ["How long we keep it", "Records are kept while their project exists. Our own system records are kept for 30 days."],
  ["How to delete it", "Delete a project and its records go when its 30 days in Deleted end. Delete your account, in Settings, and your projects go with all their records. What you sent in a project someone else owns, a team's or one shared with you to edit, is part of that project's conversation, so it stays with that project, with its records, until its owner deletes it."],
  ["Your app's own users", "The emails and anything the people using your app save live only in that app, the preview's apart from the published app's. They are deleted with the project, and each of those people can delete themselves and everything they saved. You and the people who edit your app see, download and remove them from See what your app keeps. To limit sign-in emails, we keep a scrambled code for each email and network that asked, never the email or address itself, for two days."],
  ["Your name on your app", "The bar at the foot of every public page of your app names you as its maker by the name on your account, the one on your sign-in profile, so anyone who opens your app sees it. If we have no name for you, the bar leaves you off and never shows your email."],
  ["What we never hold", "Card numbers stay with Stripe. There is no password: you sign in with GitHub, Google, a passkey or a link by email."],
]

export function Privacy({ viewer }: { readonly viewer: Viewer | undefined }) {
  return (
    <div className="mx-auto flex w-full max-w-2xl flex-col gap-8">
      <h1 className="text-3xl font-semibold tracking-tight">Privacy</h1>
      {sections.map(([head, text]) => (
        <section key={head} className="flex flex-col gap-2">
          <h2 className="text-lg font-semibold tracking-tight">{head}</h2>
          <p className="text-muted-foreground">{text}</p>
        </section>
      ))}
      {viewer === undefined ? null : (
        <div className="flex flex-wrap gap-2">
          <Button asChild size="sm" variant="outline"><Link to={to.projects}>Projects</Link></Button>
          <Button asChild size="sm" variant="outline"><Link to={to.place("settings")}>Settings</Link></Button>
        </div>
      )}
    </div>
  )
}
