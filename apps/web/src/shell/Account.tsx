// spec/identity/index.md, "Story: Work as a team"; spec/identity/index.md, "Story: Sign in and stay signed in"
import { Link } from "../Link.tsx"
import { Menu, MenuButton, MenuLink } from "./Menu.tsx"
import { to, useSignOut, useStaffAccess, type Where } from "./where.ts"

export type Self = Pick<Where, "runtime" | "viewer" | "route">

export function AccountItems({ where, item }: { readonly where: Self; readonly item: string }) {
  const { busy, leave } = useSignOut(where)
  const staff = useStaffAccess(where)
  return (
    <>
      <Link to={to.account()} className={item} aria-current={where.route.place === "account" ? "page" : undefined}>Your account</Link>
      {staff.kind === "value" && staff.value ? <Link to={to.staff()} className={item} aria-current={where.route.place === "staff" ? "page" : undefined}>Staff console</Link> : null}
      <button type="button" className={item} disabled={busy} onClick={() => void leave()}>Sign out</button>
    </>
  )
}

export function Avatar({ name }: { readonly name: string }) {
  const initials = name.split(/\s+/).map((part) => part[0] ?? "").slice(0, 2).join("").toUpperCase()
  return <span aria-hidden className="inline-flex size-6 shrink-0 items-center justify-center rounded-full bg-accent text-xs font-semibold text-accent-foreground">{initials}</span>
}

export function YourAccount({ where }: { readonly where: Self }) {
  const { busy, leave } = useSignOut(where)
  const staff = useStaffAccess(where)
  return (
    <Menu label={`${where.viewer.name}, your account`} side="right" buttonClassName="rounded-full p-0.5" button={<Avatar name={where.viewer.name} />}>
      <MenuLink to={to.account()}>Your account</MenuLink>
      {staff.kind === "value" && staff.value ? <MenuLink to={to.staff()}>Staff console</MenuLink> : null}
      <MenuButton disabled={busy} onClick={() => void leave()}>Sign out</MenuButton>
    </Menu>
  )
}

export function AccountMenu({ where }: { readonly where: Self }) {
  return (
    <div className="hidden md:flex">
      <YourAccount where={where} />
    </div>
  )
}
