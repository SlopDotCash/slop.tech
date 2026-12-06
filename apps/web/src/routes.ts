import type { Shelf } from "../gen/web.ts"

export const tabs = [
  ["design", "Design"],
  ["stories", "Stories"],
  ["app", "App"],
] as const

export type Tab = (typeof tabs)[number][0]

export type Route =
  | { readonly kind: "home" }
  | { readonly kind: "signin" }
  | { readonly kind: "projects"; readonly shelf: Shelf }
  | { readonly kind: "project"; readonly project: string; readonly tab: Tab }
  | { readonly kind: "notFound" }

export const to = {
  home: "/",
  signin: "/signin",
  projects: "/projects",
  deleted: "/projects/deleted",
  tab: (project: string, tab: Tab) => `/p/${encodeURIComponent(project)}/${tab}`,
} as const

const decodeSegment = (segment: string) => {
  try {
    return decodeURIComponent(segment)
  } catch {
    return segment
  }
}

const isTab = (segment: string | undefined): segment is Tab => tabs.some(([tab]) => tab === segment)

export function match(pathname: string): Route {
  const segments = pathname.split("/").filter(Boolean).map(decodeSegment)
  const [first, second, third, ...rest] = segments
  if (segments.length === 0) return { kind: "home" }
  if (first === "signin" && second === undefined) return { kind: "signin" }
  if (first === "projects" && (second === undefined || (second === "deleted" && third === undefined))) {
    return { kind: "projects", shelf: second === "deleted" ? "DeletedProjects" : "MyProjects" }
  }
  if (first === "p" && second !== undefined && isTab(third) && rest.length === 0) return { kind: "project", project: second, tab: third }
  return { kind: "notFound" }
}

export function canonical(pathname: string): string | undefined {
  const segments = pathname.split("/").filter(Boolean)
  if (segments.length === 2 && segments[0] === "p") return to.tab(decodeSegment(segments[1] ?? ""), "design")
  return undefined
}

export function titleOf(route: Route): string {
  if (route.kind === "signin") return "Sign in"
  if (route.kind === "projects") return route.shelf === "DeletedProjects" ? "Deleted projects" : "Projects"
  if (route.kind === "project") return tabs.find(([tab]) => tab === route.tab)?.[1] ?? "Project"
  if (route.kind === "notFound") return "Not found"
  return ""
}
