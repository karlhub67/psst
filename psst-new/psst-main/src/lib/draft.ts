// The gift being written is kept on this device only (localStorage), so leaving the page doesn't lose it.
// The password answer and the "I agree" tick are never saved. It is cleared when the gift is sent and when you log out.
// An Ultimate Gift has its own draft (`x` holds its pages; the files themselves are in draftMedia.ts).
import { clearBlobs } from "./draftMedia";

export type DraftKind = "gift" | "ultimate";
const KEYS: Record<DraftKind, string> = { gift: "psst:draft:v1", ultimate: "psst:draft:ultimate:v1" };
const MAX_AGE = 30 * 24 * 3600 * 1000;

export type Draft<F, X = unknown> = { f: F; step: number; usePw: boolean; t: number; x?: X };

export function loadDraft<F, X = unknown>(kind: DraftKind = "gift"): Draft<F, X> | null {
  try {
    const d = JSON.parse(localStorage.getItem(KEYS[kind]) || "null") as Draft<F, X> | null;
    if (!d || typeof d !== "object" || typeof d.t !== "number" || Date.now() - d.t > MAX_AGE || !d.f) return null;
    return d;
  } catch { return null; }
}
export function saveDraft<F, X = unknown>(f: F, step: number, usePw: boolean, kind: DraftKind = "gift", x?: X): void {
  try { localStorage.setItem(KEYS[kind], JSON.stringify({ f, step, usePw, t: Date.now(), ...(x !== undefined ? { x } : {}) })); } catch { /* storage unavailable: nothing to do */ }
}
/** Forgets one draft, or both (and the stored files) when no kind is given. */
export function clearDraft(kind?: DraftKind): void {
  try { for (const k of kind ? [kind] : (["gift", "ultimate"] as DraftKind[])) localStorage.removeItem(KEYS[k]); } catch { /* ignore */ }
  if (!kind || kind === "ultimate") void clearBlobs();
}
