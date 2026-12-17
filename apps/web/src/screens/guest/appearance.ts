// spec/projects/index.md, "Story: Start a project from a prompt"
import documentStyles from "../../Document.module.css"
import layout from "./guest.module.css"

const column = "flex min-h-0 min-w-0 flex-1 flex-col"
const scroll = "overflow-auto overscroll-contain scroll-p-6"
const row = "flex items-center"
const muted = "text-sm text-muted-foreground"
const tabs =
  "flex items-center max-md:justify-between [&>*]:flex [&>*]:min-h-11 [&>*]:items-center [&>*]:justify-center [&>*]:px-3 [&>*]:text-sm [&>*]:font-semibold [&>*]:text-muted-foreground [&>*:hover]:text-primary [&>[aria-current]]:text-foreground [&>[aria-current]]:shadow-[inset_0_-2px_var(--primary)] [&>[aria-pressed=true]]:text-foreground [&>[aria-pressed=true]]:shadow-[inset_0_-2px_var(--primary)]"
const solid =
  "inline-flex min-h-11 items-center justify-center gap-2 rounded-lg bg-primary px-4 font-semibold text-primary-foreground hover:bg-primary/90"
const controls = "flex flex-wrap items-center gap-x-4 gap-y-2 text-sm font-medium text-primary"

export const styles = {
  guest:
    column +
    " h-dvh overflow-hidden bg-background text-foreground [&_button:enabled]:cursor-pointer [&_select]:min-w-0 [&_select]:cursor-pointer [&_option]:bg-card [&_h1]:text-4xl [&_h1]:font-bold [&_h1]:tracking-tight [&_h2]:text-2xl [&_h2]:font-bold [&_h3]:text-xl [&_h3]:font-bold [&_small]:text-muted-foreground [&_iframe]:size-full [&_iframe]:shrink-0 [&_iframe]:border-0",
  mast: "grid shrink-0 grid-cols-[1fr_auto] items-center border-b border-border px-3 md:h-16 md:grid-cols-[1fr_auto_1fr] lg:px-6",
  identity:
    row + " min-h-13 gap-2.5 font-bold [&>span]:text-muted-foreground [&>a]:flex [&>a]:min-h-11 [&>a]:items-center",
  nav:
    tabs +
    " row-start-2 col-span-full max-md:[&>*]:flex-1 max-md:[&>*]:px-0 md:col-auto md:row-auto lg:gap-1.5 lg:[&>*]:px-4 lg:[&>*]:text-[15px]",
  back: row + " " + muted + " min-h-11 justify-self-end gap-2 font-semibold hover:text-primary",
  body: column,
  design: column,
  toolbar: row + " shrink-0 justify-between gap-3 px-4 py-1 max-md:flex-wrap max-md:gap-1 max-md:px-3",
  switch: tabs + " max-md:w-full",
  control:
    row +
    " justify-between gap-2 text-sm font-semibold lg:gap-4 max-md:w-full [&>select]:min-h-9 [&>select]:rounded-lg [&>select]:border [&>select]:border-border [&>select]:bg-card [&>select]:p-1.5 max-md:[&>select]:flex-1 max-md:[&>select]:text-base [&>a]:flex [&>a]:min-h-11 [&>a]:items-center [&>a]:gap-2 [&>a:hover]:text-primary",
  startAt: "hidden font-medium text-muted-foreground lg:inline",
  device: "hidden size-10 items-center justify-center hover:text-primary md:flex",
  fit: "min-h-11 min-w-11 lg:hidden",
  pop: "min-w-9 justify-center",
  viewport: "relative mx-2 flex flex-1 overflow-auto rounded-xl border border-border bg-card md:mx-4",
  desktop: layout.desktop,
  feed: layout.feed,
  markets: layout.markets,
  chats: layout.chats,
  feedFit: "min-h-11 min-w-11 md:hidden",
  phone: "mx-auto w-full max-w-[390px]",
  full: layout.full,
  disclaimer:
    row +
    " min-h-10 shrink-0 justify-between gap-2 px-3 text-xs text-muted-foreground md:px-6 md:text-[13px] [&>a]:flex [&>a]:min-h-9 [&>a]:shrink-0 [&>a]:items-center [&>a]:gap-2 [&>a:hover]:text-primary",
  split: column + " md:grid md:grid-cols-[minmax(306px,26%)_minmax(0,1fr)]",
  mobileBar:
    row +
    " h-12 shrink-0 justify-between gap-3 bg-card px-4 text-sm md:hidden [&>span]:truncate [&>span]:text-muted-foreground [&>button]:flex [&>button]:min-h-11 [&>button]:shrink-0 [&>button]:items-center [&>button]:gap-1.5 [&>button]:text-primary",
  rail:
    column +
    " pt-1 md:border-r md:border-border md:pt-4 [&>div:first-child]:justify-between [&>div:first-child]:px-2 [&>div>button]:px-1.5",
  filter: "mx-4 my-4 block",
  list: scroll + " min-h-0 px-3 pb-10",
  choices:
    "[&>a]:block [&>a]:rounded-lg [&>a]:px-3 [&>a]:py-3 [&>a]:text-[15px] [&>a]:font-medium [&>a]:wrap-anywhere [&>a:hover]:bg-card [&>a:hover]:text-primary [&>a[aria-current]]:bg-card [&>a[aria-current]]:text-primary [&_small]:block [&_small]:text-[13px]",
  code: "font-mono text-[13px]!",
  empty: muted + " m-3",
  paper: column + " " + scroll,
  reader:
    documentStyles.reader + " mx-auto w-full max-w-[926px] px-4 pt-1 pb-32 wrap-anywhere md:px-6 md:pt-5 lg:px-12 lg:pt-10",
  source:
    row +
    " " +
    muted +
    " mb-4 min-h-11 justify-between gap-4 md:mb-6 [&_a]:inline-flex [&_a]:items-center [&_a]:gap-1.5 [&_a:hover]:text-primary",
  jump: "inline text-left text-primary hover:underline",
  out: "inline-flex max-w-full items-center gap-1.5 font-medium wrap-anywhere hover:text-primary",
  tools:
    controls +
    " mt-3.5 mb-5 [&_a]:inline-flex [&_a]:min-h-10 [&_a]:items-center [&_a]:gap-2 [&_a[aria-current]]:rounded-lg [&_a[aria-current]]:bg-primary [&_a[aria-current]]:px-4 [&_a[aria-current]]:text-primary-foreground",
  models:
    controls + " my-5 gap-2 [&_a]:rounded-md [&_a]:bg-card [&_a]:px-2.5 [&_a]:py-2 [&_a]:font-mono [&_a]:text-[13px]",
  solid,
  components:
    "border-t border-border max-md:[&>aside]:flex-none max-md:[&>aside>div]:hidden max-md:[&>aside>label]:hidden [&>aside]:pt-0 [&>aside_div_a]:flex [&>aside_div_a]:items-center [&>aside_div_a]:justify-between",
  picker: "mx-3 my-1.5 rounded-lg border border-input bg-card p-2.5 md:hidden",
  parts:
    column +
    " " +
    scroll +
    " relative block p-4 md:flex md:px-[5%] md:py-9 [&>header]:flex [&>header]:items-center [&>header]:justify-between [&>header]:gap-3 [&>header]:wrap-anywhere [&>iframe]:min-h-80 [&>iframe]:rounded-lg [&>iframe]:border [&>iframe]:border-border max-md:[&>iframe]:h-[430px] md:[&>iframe]:flex-[1_0_min(42vh,560px)] [&>p]:mt-3 [&>section_h3]:mt-7 [&>section_h3]:mb-3 [&>section_a]:text-primary",
  note: muted + " mb-4 [&>a]:text-primary",
  palette:
    "mb-7 flex max-w-md overflow-hidden rounded-lg border border-border [&>div]:flex [&>div]:flex-1 [&>div]:gap-1 [&>div]:p-3 [&_span]:aspect-square [&_span]:flex-1 [&_span]:rounded",
  thread:
    column +
    " mx-auto w-full max-w-[850px] [&>form]:px-3 [&>form]:pt-3 [&>form]:pb-4 [&>form]:text-center md:[&>form]:px-6 md:[&>form]:pb-7",
  messages: scroll + " flex-1 px-4 py-7 md:px-6 md:py-[clamp(36px,9vh,96px)]",
  response: "grid grid-cols-[28px_minmax(0,1fr)] gap-2 md:gap-4 [&_h2]:mb-3 [&_p]:max-w-[590px] [&_p]:text-[17px]",
  questions:
    "[&_button]:block [&_button]:min-h-12 [&_button]:text-left [&_button]:text-muted-foreground [&_button:hover]:text-primary",
  bubble: "my-8 ml-auto w-fit max-w-[85%] rounded-xl bg-card px-4 py-3 wrap-anywhere",
  entry:
    row +
    " mb-2 gap-3 rounded-xl border border-input bg-card p-2.5 focus-within:ring-2 focus-within:ring-ring md:p-3 [&>button]:flex [&>button]:size-11 [&>button]:shrink-0 [&>button]:items-center [&>button]:justify-center [&>button]:rounded-lg [&>button]:bg-primary [&>button]:text-primary-foreground [&>button:disabled]:opacity-50",
  status: "max-w-[866px] [&>p]:my-4 [&>p]:leading-relaxed [&>a]:text-primary [&>p_a]:text-primary",
  facts:
    "[&>*]:flex [&>*]:items-baseline [&>*]:justify-between [&>*]:gap-4 [&>*]:border-b [&>*]:border-border [&>*]:py-3 [&>a:hover]:text-primary [&_b]:text-right [&_b]:font-semibold",
  caution: "text-warn",
}
