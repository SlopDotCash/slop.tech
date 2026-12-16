// spec/hosting/index.md, "Story: Preview every change"; spec/review/index.md, "Story: Share a prototype with a client"
import { previewAddress } from "@vc/kit"
import { useState } from "react"

interface PreviewFrameProps {
  readonly url: string
  readonly title: string
  readonly className: string
}

function EmbeddedPreview({ url, title, className, address }: PreviewFrameProps & { readonly address: ReturnType<typeof previewAddress> }) {
  const [entry] = useState(url)
  return <iframe title={title} src={address?.kind === "preview" ? entry : url} className={className} sandbox={address?.dedicated ? "allow-scripts allow-forms allow-same-origin allow-downloads" : "allow-scripts allow-forms"} referrerPolicy="no-referrer" />
}

export function PreviewFrame(props: PreviewFrameProps) {
  const address = previewAddress(props.url, globalThis.location.hostname)
  const key = address?.kind === "preview" ? `${new URL(props.url).host}/${address.token.slice(0, 32)}/${address.sha}` : undefined
  return <EmbeddedPreview key={key} {...props} address={address} />
}
