export function Said({ text }: { readonly text: string }) {
  const said = text.trim()
  if (!said) return null
  return <p aria-label="Your prompt" className="max-w-[85%] self-end rounded-lg bg-muted px-4 py-2.5 wrap-anywhere whitespace-pre-wrap">{said}</p>
}
