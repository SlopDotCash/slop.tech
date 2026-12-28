// spec/web/index.md, "Story: Choose what I see"; spec/web/index.md, "Story: Share a project and open what is shared"; spec/builds/index.md, "Story: Download the app's code"
import { useCallback, useRef } from "react"
import type { Copy } from "./copies.ts"

export function SaveBlob({ file, name, onSaved }: { readonly file: Blob; readonly name: string; readonly onSaved?: () => void }) {
  const savedRef = useRef<Blob | undefined>(undefined)
  const save = useCallback((link: HTMLAnchorElement | null) => {
    if (link === null || savedRef.current === file) return
    savedRef.current = file
    const url = URL.createObjectURL(file)
    link.href = url
    link.click()
    onSaved?.()
    return () => URL.revokeObjectURL(url)
  }, [file, onSaved])
  return <a ref={save} download={name} hidden />
}

export function SavedCopy({ copy }: { readonly copy: Copy }) {
  return <SaveBlob file={copy.blob} name={copy.name} />
}
