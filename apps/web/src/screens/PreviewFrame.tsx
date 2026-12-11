// spec/hosting/index.md, "Story: Preview every change"; spec/review/index.md, "Story: Share a prototype with a client"

interface PreviewFrameProps {
  readonly url: string
  readonly title: string
  readonly className: string
}

export function PreviewFrame({ url, title, className }: PreviewFrameProps) {
  return <iframe title={title} src={url} className={className} sandbox="allow-scripts allow-forms" referrerPolicy="no-referrer" />
}
