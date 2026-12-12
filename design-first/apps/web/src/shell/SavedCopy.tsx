// spec/web/index.md, "Story: Choose what I see"; spec/web/index.md, "Story: Share a project and open what is shared"
import { useCallback, useMemo } from "react"

export function SaveBlob({ file, name }: { readonly file: Blob; readonly name: string }) {
  const save = useCallback((link: HTMLAnchorElement | null) => {
    if (link === null) return
    const url = URL.createObjectURL(file)
    link.href = url
    link.click()
    return () => URL.revokeObjectURL(url)
  }, [file])
  return <a ref={save} download={name} hidden />
}

export function SavedCopy({ copy, name }: { readonly copy: { readonly value: unknown }; readonly name: string }) {
  const file = useMemo(() => new Blob([JSON.stringify(copy.value, null, 2)], { type: "application/json" }), [copy])
  return <SaveBlob file={file} name={`${name}.json`} />
}
