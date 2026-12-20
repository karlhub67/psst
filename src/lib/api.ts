import { useEffect, useState, useSyncExternalStore } from "react";

export class ApiError extends Error {
  status: number;
  constructor(message: string, status = 0) { super(message); this.status = status; }
}

export async function api<T>(path: string, opts: { method?: string; body?: unknown } = {}): Promise<T> {
  const method = opts.method ?? "GET";
  let res: Response;
  try {
    res = await fetch(path, {
      method,
      credentials: "same-origin",
      headers: method === "GET" ? undefined : { "content-type": "application/json" },
      body: method === "GET" ? undefined : JSON.stringify(opts.body ?? {}),
    });
  } catch {
    throw new ApiError("Can't reach the server. Check your connection and try again.");
  }
  let data: unknown = null;
  try { data = await res.json(); } catch { /* not JSON */ }
  if (!res.ok) {
    const msg = data && typeof data === "object" && "error" in data ? String((data as { error: unknown }).error) : "Something went wrong. Try again.";
    throw new ApiError(msg, res.status);
  }
  return data as T;
}

export function useLoad<T>(path: string | null, refreshMs = 0) {
  const [st, setSt] = useState<{ data: T | null; error: string; status: number; loading: boolean }>({ data: null, error: "", status: 0, loading: !!path });
  useEffect(() => {
    if (!path) return;
    let off = false;
    const run = () => api<T>(path)
      .then((d) => { if (!off) setSt({ data: d, error: "", status: 200, loading: false }); })
      .catch((e: ApiError) => { if (!off) setSt((p) => ({ data: p.data, error: e.message, status: e.status, loading: false })); });
    run();
    const t = refreshMs ? window.setInterval(run, refreshMs) : 0;
    return () => { off = true; if (t) window.clearInterval(t); };
  }, [path, refreshMs]);
  return st;
}

export type Me = { id: string; username: string; displayName: string; bio: string; gender: string; hobbies: string; facebook: string; instagram: string; tiktok: string; showLinks: boolean;
  /** Own profile photo and cover photo (URLs), or empty when none is set. Only the owner can load them. */
  avatar: string; cover: string;
  /** True only for the owner account (logged in with the emailed code). Unlocks the Owner page. */
  isOwner?: boolean };
type Session = { me: Me | null; loaded: boolean };
let session: Session = { me: null, loaded: false };
const subs = new Set<() => void>();
const setSession = (s: Session) => { session = s; subs.forEach((f) => f()); };

export async function refreshMe(): Promise<void> {
  try { setSession({ me: (await api<{ user: Me | null }>("/api/me")).user, loaded: true }); }
  catch { setSession({ me: null, loaded: true }); }
}
export const clearMe = () => setSession({ me: null, loaded: true });
export function useSession(): Session {
  return useSyncExternalStore((cb) => { subs.add(cb); return () => { subs.delete(cb); }; }, () => session, () => session);
}

export function ago(ms: number): string {
  const s = Math.max(0, Math.floor((Date.now() - ms) / 1000));
  if (s < 60) return "just now";
  if (s < 3600) return `${Math.floor(s / 60)}m ago`;
  if (s < 86400) return `${Math.floor(s / 3600)}h ago`;
  return `${Math.floor(s / 86400)}d ago`;
}

/** Chat-list time: clock time today, weekday this week, otherwise a short date. */
export function listTime(ms: number): string {
  const d = new Date(ms), now = new Date();
  const day = (x: Date) => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime();
  const diff = Math.round((day(now) - day(d)) / 86400000);
  if (diff <= 0) return d.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
  if (diff < 7) return d.toLocaleDateString([], { weekday: "short" });
  return d.toLocaleDateString([], { month: "short", day: "numeric" });
}
