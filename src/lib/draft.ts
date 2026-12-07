// The gift being written is kept on this device only (localStorage), so leaving the page doesn't lose it.
// The password answer and the "I agree" tick are never saved. It is cleared when the gift is sent and when you log out.
const KEY = "psst:draft:v1";
const MAX_AGE = 30 * 24 * 3600 * 1000;

export type Draft<F> = { f: F; step: number; usePw: boolean; t: number };

export function loadDraft<F>(): Draft<F> | null {
  try {
    const d = JSON.parse(localStorage.getItem(KEY) || "null") as Draft<F> | null;
    if (!d || typeof d !== "object" || typeof d.t !== "number" || Date.now() - d.t > MAX_AGE || !d.f) return null;
    return d;
  } catch { return null; }
}
export function saveDraft<F>(f: F, step: number, usePw: boolean): void {
  try { localStorage.setItem(KEY, JSON.stringify({ f, step, usePw, t: Date.now() })); } catch { /* storage unavailable: nothing to do */ }
}
export function clearDraft(): void {
  try { localStorage.removeItem(KEY); } catch { /* ignore */ }
}
