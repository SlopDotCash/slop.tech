// spec/chat/index.md, "Story: Attach files to a prompt or message"
import { AttachmentChips } from "../../AttachmentChips.tsx"
import type { PromptAttachment } from "../../attachments.ts"

export function Said({ text, attachments = [] }: { readonly text: string | undefined; readonly attachments?: ReadonlyArray<PromptAttachment> }) {
  const said = text?.trim() ? text : undefined
  if (!said && attachments.length === 0) return null
  return (
    <div aria-label="Your prompt" className="flex max-w-[85%] flex-col gap-2 self-end rounded-lg bg-muted px-4 py-2.5">
      {said ? <p className="whitespace-pre-wrap">{said}</p> : null}
      <AttachmentChips attachments={attachments} variant="sent" />
    </div>
  )
}
