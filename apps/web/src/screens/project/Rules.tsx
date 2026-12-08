// spec/web/index.md, "With Advanced mode off, no advanced page is reached, from a menu or from an address typed by hand"
import { EmptyState } from "@repo/ui"
import type { Shown } from "../../design.vibe"

export function RulesPane({ shown }: { readonly shown: Shown }) {
  const stories = shown.view.doc.stories
  return (
    <div data-advanced className="flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto p-4">
      <h2 className="text-lg font-semibold tracking-tight">Rules</h2>
      {stories.length === 0 ? <EmptyState title="No stories yet, so no rules" /> : stories.map((story) => (
        <section key={story.id} aria-label={story.title} className="flex flex-col gap-1 rounded-xl border border-border bg-card p-4">
          <h3 className="font-semibold tracking-tight">{story.title}</h3>
          <p className="text-sm text-muted-foreground">No rules yet. They are written when the app is created.</p>
        </section>
      ))}
    </div>
  )
}
