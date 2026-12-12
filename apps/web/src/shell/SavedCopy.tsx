// spec/web/index.md, "Story: Choose what I see"; spec/web/index.md, "Story: Share a project and open what is shared"; spec/builds/index.md, "Story: Download the app's code"
import { useCallback } from "react"
import type { Copy } from "./copies.ts"

export function SavedCopy({ copy }: { readonly copy: Copy }) {
  const save = useCallback((link: HTMLAnchorElement | null) => {
    if (link === null) return
    const url = URL.createObjectURL(copy.blob)
    link.href = url
    link.click()
    return () => URL.revokeObjectURL(url)
  }, [copy])
  return <a ref={save} download={copy.name} hidden />
}
