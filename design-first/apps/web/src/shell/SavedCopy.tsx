// spec/web/index.md, "Story: Choose what I see"; spec/web/index.md, "Story: Share a project and open what is shared"
import { useCallback } from "react"

export function SavedCopy({ copy, name }: { readonly copy: { readonly value: unknown }; readonly name: string }) {
  const save = useCallback((link: HTMLAnchorElement | null) => {
    if (link === null) return
    const url = URL.createObjectURL(new Blob([JSON.stringify(copy.value, null, 2)], { type: "application/json" }))
    link.href = url
    link.click()
    return () => URL.revokeObjectURL(url)
  }, [copy])
  return <a ref={save} download={`${name}.json`} hidden />
}
