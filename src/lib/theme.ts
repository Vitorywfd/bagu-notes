export type ThemeMode = "light" | "dark";

const THEME_KEY = "bagu-notes-theme-v1";

export function loadInitialTheme(): ThemeMode {
  try {
    const saved = localStorage.getItem(THEME_KEY);
    if (saved === "dark" || saved === "light") {
      return saved;
    }
  } catch {
    // Ignore storage access failures.
  }

  if (typeof window !== "undefined" && typeof window.matchMedia === "function") {
    return window.matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light";
  }

  return "light";
}

export function applyTheme(theme: ThemeMode) {
  if (typeof document !== "undefined") {
    document.documentElement.dataset.theme = theme;
    const meta = document.querySelector<HTMLMetaElement>('meta[name="theme-color"]');
    if (meta) {
      meta.content = theme === "dark" ? "#0b1416" : "#0f766e";
    }
  }

  try {
    localStorage.setItem(THEME_KEY, theme);
  } catch {
    // Ignore storage access failures.
  }
}
