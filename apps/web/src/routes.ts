import type { Shelf } from "../gen/web.ts"

export const tabs = [
  ["design", "Design"],
  ["stories", "Stories"],
  ["app", "App"],
] as const

export type Tab = (typeof tabs)[number][0]

export type Pane = Tab | "history"

export type Route =
  | { readonly kind: "home" }
  | { readonly kind: "signin" }
  | { readonly kind: "projects"; readonly shelf: Shelf }
  | { readonly kind: "project"; readonly project: string; readonly pane: Pane }
  | { readonly kind: "notFound" }

export const to = {
  home: "/",
  signin: "/signin",
  projects: "/projects",
  deleted: "/projects/deleted",
  tab: (project: string, pane: Pane) => `/p/${encodeURIComponent(project)}/${pane}`,
} as const

const decodeSegment = (segment: string) => {
  try {
    return decodeURIComponent(segment)
  } catch {
    return segment
  }
}

const isPane = (segment: string | undefined): segment is Pane => segment === "history" || tabs.some(([tab]) => tab === segment)

export function match(pathname: string): Route {
  const segments = pathname.split("/").filter(Boolean).map(decodeSegment)
  const [first, second, third, ...rest] = segments
  if (segments.length === 0) return { kind: "home" }
  if (first === "signin" && second === undefined) return { kind: "signin" }
  if (first === "projects" && (second === undefined || (second === "deleted" && third === undefined))) {
    return { kind: "projects", shelf: second === "deleted" ? "DeletedProjects" : "MyProjects" }
  }
  if (first === "p" && second !== undefined && isPane(third) && rest.length === 0) return { kind: "project", project: second, pane: third }
  return { kind: "notFound" }
}

export function canonical(pathname: string): string | undefined {
  const segments = pathname.split("/").filter(Boolean)
  if (segments.length === 2 && segments[0] === "p") return to.tab(decodeSegment(segments[1] ?? ""), "design")
  return undefined
}

export const paneTitle = (pane: Pane): string => pane === "history" ? "Version history" : tabs.find(([tab]) => tab === pane)?.[1] ?? "Project"

export function titleOf(route: Route): string {
  if (route.kind === "signin") return "Sign in"
  if (route.kind === "projects") return route.shelf === "DeletedProjects" ? "Deleted projects" : "Projects"
  if (route.kind === "project") return paneTitle(route.pane)
  if (route.kind === "notFound") return "Not found"
  return ""
}
