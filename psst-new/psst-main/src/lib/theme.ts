// Dark mode: pure black and white. Saved in this browser only. index.html applies it before the page paints, so there is no pink flash.
const KEY = "psst-theme";
export type Theme = "light" | "mono";

export function getTheme(): Theme {
  try { return localStorage.getItem(KEY) === "mono" ? "mono" : "light"; } catch { return "light"; }
}

export function applyTheme(t: Theme = getTheme()): void {
  document.documentElement.dataset.theme = t;
  document.querySelector('meta[name="theme-color"]')?.setAttribute("content", t === "mono" ? "#000000" : "#fde7f0");
}

export function setTheme(t: Theme): void {
  try { localStorage.setItem(KEY, t); } catch { /* private mode: it just won't be remembered */ }
  applyTheme(t);
}
