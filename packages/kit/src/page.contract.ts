// spec/design/index.md, "A change names what it keeps by id and gives what is new a placeholder, which the design turns into the next ids"; spec/design/index.md, "Deleting an element removes it and every element inside it, and its screen gets the page without them"
import { Schema } from "effect"
import { contract } from "vibestack/testing"
import { sanitise, scan, stamp, without } from "./page.ts"

const Piece = Schema.Literals([
  "<div>", "</div>", "<span>", "</span>", "<p>", "</p>", "<li>", "</li>", "<button>", "</button>", "<a href=\"#\">", "</a>",
  "<br>", "<hr>", "<ul>", "</ul>", "<img>", "<input/>", "<b/>", "words", " ", "</i>", "<svg>", "</svg>", "<path d=\"M0 0\"/>",
  "<script>steal()</script>", "<iframe>", "</iframe>", "<style>p{}</style>", "<textarea>a<b</textarea>", "<!-- note -->",
  "<animate attributeName=\"href\" values=\"javascript:steal()\"/>", "<a href=\"javascript:steal()\">", "<b onclick=\"steal()\">",
])

const Pieces = Schema.Array(Piece)

function drawn(pieces: ReadonlyArray<typeof Piece.Type>): string {
  let n = 0
  return pieces.map((piece) => {
    if (!/^<[a-z]/.test(piece) || /^<(script|iframe|style|textarea|animate)/.test(piece)) return piece
    n += 1
    return piece.replace(/^<([a-z]+)/, `<$1 data-el="t${n}"`)
  }).join("")
}

function tokens(html: string): ReadonlyArray<string> {
  return scan(html).map((f) => f.token)
}

function keptAfterDelete(html: string, at: number): ReadonlyArray<string> {
  const found = scan(html)
  return found.filter((f, i) => i !== at && !f.inside.includes(at)).map((f) => f.token)
}

export const sanitising = contract({
  input: Pieces,
  run: (pieces: ReadonlyArray<typeof Piece.Type>) => sanitise(drawn(pieces)),
  invariant: (_pieces, clean) => sanitise(clean) === clean && !/<script|<iframe|<animate|javascript:|onclick/i.test(clean),
})

function deletesAsScanned(html: string): boolean {
  return scan(html).every((f, at) => {
    const left = without(html, f.token)
    return left !== undefined && tokens(left).join(",") === keptAfterDelete(html, at).join(",")
  })
}

export const deleting = contract({
  input: Pieces,
  run: drawn,
  invariant: (_pieces, html) => deletesAsScanned(html) && deletesAsScanned(sanitise(html)),
})

export const stamping = contract({
  input: Pieces,
  run: (pieces: ReadonlyArray<typeof Piece.Type>) => sanitise(drawn(pieces)),
  invariant: (_pieces, clean) => {
    const ids = scan(clean).map((_f, i) => i + 1)
    const stamped = stamp(clean, ids)
    return tokens(stamped).join(",") === ids.join(",") && scan(stamped).map((f) => f.inside.join(",")).join(";") === scan(clean).map((f) => f.inside.join(",")).join(";")
  },
})
