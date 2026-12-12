export const themes = ["System", "Light", "Dark"] as const

export type Theme = (typeof themes)[number]

const themeKey = "slop.theme"

const isTheme = (value: string | null): value is Theme => themes.some((theme) => theme === value)

export const readTheme = (storage: Storage): Theme => {
  const kept = storage.getItem(themeKey)
  return isTheme(kept) ? kept : "System"
}

export const applyTheme = (theme: Theme) => {
  const root = document.documentElement
  root.classList.toggle("dark", theme === "Dark")
  root.classList.toggle("light", theme === "Light")
}

export const chooseTheme = (storage: Storage, theme: Theme) => {
  storage.setItem(themeKey, theme)
  applyTheme(theme)
}
