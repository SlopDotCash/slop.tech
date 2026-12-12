// spec/projects/index.md, "Story: Start a project from a prompt"
import { styles } from "./appearance.ts"
import type { ReactNode } from "react"
import { DocumentText } from "../../DocumentText.tsx"
import { useLibrary } from "./library.ts"
type Go = (path: string, hash?: string) => void
export function Text({ body, path, go }: { body: string; path: string; go: Go }) {
  const { file, item } = useLibrary()
  function link(href: string, label: ReactNode) {
    const next = URL.parse(href, file(path))
    if (!next || !["https:", "http:"].includes(next.protocol)) return label
    const dest = next.href.split("#")[0].slice(file("").length)
    const target = dest.endsWith("/") ? dest + "index.md" : dest
    if (next.href.startsWith(file("")) && Object.hasOwn(item.contents, target))
      return (
        <button className={styles.jump} onClick={() => go(target, next.hash.slice(1))}>
          {label}
        </button>
      )
    return <a href={next.href} target="_blank" rel="noreferrer">{label}</a>
  }
  return <DocumentText body={body} link={link} />
}
