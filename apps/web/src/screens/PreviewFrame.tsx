// spec/hosting/index.md, "Story: Preview every change"; spec/review/index.md, "Story: Share a prototype with a client"
import { previewAddress } from "@vc/kit"

interface PreviewFrameProps {
  readonly url: string
  readonly title: string
  readonly className: string
}

export function PreviewFrame({ url, title, className }: PreviewFrameProps) {
  const isolated = previewAddress(url, globalThis.location.hostname)?.dedicated
  return <iframe title={title} src={url} className={className} sandbox={isolated ? "allow-scripts allow-forms allow-same-origin" : "allow-scripts allow-forms"} referrerPolicy="no-referrer" />
}
