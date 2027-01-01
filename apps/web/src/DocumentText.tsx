// spec/prd/index.md, "Story: Edit the PRD and keep the specs in step"; spec/projects/index.md, "Story: Start a project from a prompt"
import styles from "./Document.module.css"
import { Fragment, type ReactNode } from "react"
import { Lexer, type Token, type Tokens, type MarkedToken } from "marked"

interface DocumentProps {
  readonly body: string
  readonly link?: (href: string, label: ReactNode) => ReactNode
}

export function DocumentText({ body, link }: DocumentProps) {
  function blocks(tokens: Token[]): ReactNode {
    const nested = (children: Token[] = []) => blocks(children)
    let offset = 0
    let child = 0
    return (tokens as MarkedToken[]).map((t) => {
      const key = offset
      offset += t.raw.length
      if ("task" in t) return nested(t.tokens)
      switch (t.type) {
        case "space":
          return null
        case "hr":
          return <hr key={key} />
        case "strong":
          return <strong key={key}>{nested(t.tokens)}</strong>
        case "em":
          return <i key={key}>{nested(t.tokens)}</i>
        case "del":
          return <del key={key}>{nested(t.tokens)}</del>
        case "br":
          return <br key={key} />
        case "heading": {
          const H = t.depth === 1 ? "h1" : t.depth === 2 ? "h2" : t.depth === 3 ? "h3" : "h4"
          return <H key={key}>{nested(t.tokens)}</H>
        }
        case "text":
          return t.tokens ? <Fragment key={key}>{nested(t.tokens)}</Fragment> : t.text
        case "paragraph":
          return <p key={key}>{nested(t.tokens)}</p>
        case "blockquote":
          return <blockquote key={key}>{nested(t.tokens)}</blockquote>
        case "codespan":
          return <code key={key}>{t.text}</code>
        case "code":
          return <pre key={key}>{t.text}</pre>
        case "link": {
          const label = nested(t.tokens)
          return <Fragment key={key}>{link ? link(t.href, label) : label}</Fragment>
        }
        case "list": {
          const children = t.items.map((li: Tokens.ListItem) => <li key={child++}>{nested(li.tokens)}</li>)
          return t.ordered ? (
            <ol key={key} start={t.start === "" ? 1 : t.start}>
              {children}
            </ol>
          ) : (
            <ul key={key}>{children}</ul>
          )
        }
        case "table": {
          const head: Tokens.TableCell[] = t.header
          return (
            <div className={styles.table} key={key}>
              <table>
                <thead>
                  <tr>
                    {head.map((c) => (
                      <th key={child++}>{nested(c.tokens)}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {t.rows.map((r: Tokens.TableCell[]) => (
                    <tr key={child++}>
                      {r.map((c, j) => (
                        <td key={child++} data-title={head[j].text}>
                          {nested(c.tokens)}
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )
        }
        case "def":
          return null
        case "image":
          return t.text
        case "checkbox":
          return t.checked ? "✓ " : "□ "
        case "escape":
          return t.text
        case "html":
          return t.raw
      }
    })
  }
  return (
    <div className={styles.copy + (link ? "" : " wrap-anywhere [&_h1]:text-2xl [&_h2]:text-xl [&_h3]:text-lg [&_:is(h1,h2,h3,h4)]:mt-4 [&_:is(h1,h2,h3,h4)]:font-semibold")}>
      {blocks(Lexer.lex(body))}
    </div>
  )
}
