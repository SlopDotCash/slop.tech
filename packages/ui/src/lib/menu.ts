export function focusMenuItem(menu: HTMLElement, key: string) {
  if (!["ArrowDown", "ArrowUp", "Home", "End"].includes(key)) return false;
  const items = [...menu.querySelectorAll<HTMLElement>('[role="menuitem"]:not(:disabled), [role="menuitemcheckbox"]:not(:disabled)')];
  if (items.length === 0) return false;
  const active = items.findIndex((item) => item === menu.ownerDocument.activeElement);
  let next = 0;
  if (key === "End") next = items.length - 1;
  if (key === "ArrowDown") next = (active + 1) % items.length;
  if (key === "ArrowUp") next = active <= 0 ? items.length - 1 : active - 1;
  items[next]?.focus();
  return true;
}
