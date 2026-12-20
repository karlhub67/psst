import { useEffect, useState } from "react";
import { api, ApiError, useSession } from "../lib/api";
import { navigate } from "../lib/router";
import Avatar from "./Avatar";
import { openProfile } from "./Feed";
import { Button, Modal } from "./ui";

export type Person = { username: string; nickname: string; followers: number; following: boolean; isMe: boolean };
const errText = (e: unknown) => (e instanceof ApiError || e instanceof Error ? e.message : "Something went wrong.");

/** Follow / Following. Logged-out visitors are sent to log in first and come back here afterwards. */
export function FollowButton({ username, following, onChange, className = "" }: { username: string; following: boolean; onChange: (following: boolean, followers: number) => void; className?: string }) {
  const { me } = useSession();
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const tap = async () => {
    if (!me) { navigate(`/login?next=${encodeURIComponent(window.location.pathname + window.location.search)}`); return; }
    setBusy(true); setErr("");
    try {
      const r = await api<{ iFollow: boolean; followers: number }>(`/api/users/${encodeURIComponent(username)}/follow`, { method: following ? "DELETE" : "POST" });
      onChange(r.iFollow, r.followers);
    } catch (e) { setErr(errText(e)); } finally { setBusy(false); }
  };
  return (
    <span className="inline-flex flex-col items-center">
      <Button variant={following ? "outline" : "primary"} className={`min-h-10 px-5 py-1.5 ${className}`} onClick={tap} disabled={busy} aria-pressed={following}>{busy ? "…" : following ? "Following" : "Follow"}</Button>
      {err && <span role="alert" className="mt-1 max-w-[12rem] text-center text-xs font-medium text-red-700">{err}</span>}
    </span>
  );
}

/** The People tab of Search: people whose username or nickname matches, 10 at a time. Tap one to see their profile. */
export default function PeopleResults({ q }: { q: string }) {
  const [items, setItems] = useState<Person[]>([]);
  const [status, setStatus] = useState<"loading" | "done" | "error">("loading");
  const [error, setError] = useState("");
  const [more, setMore] = useState(false);
  const [page, setPage] = useState(0);
  const [loadingMore, setLoadingMore] = useState(false);
  const { me } = useSession();

  useEffect(() => {
    if (Array.from(q.replace(/^@+/, "")).length < 2) { setStatus("error"); setError(q ? "Type at least 2 letters." : "Type a name or username in the search box."); setItems([]); return; }
    let off = false;
    setStatus("loading"); setError(""); setItems([]); setPage(0);
    api<{ items: Person[]; more: boolean }>(`/api/users/search?q=${encodeURIComponent(q)}`)
      .then((r) => { if (!off) { setItems(r.items); setMore(r.more); setStatus("done"); } })
      .catch((e) => { if (!off) { setError(errText(e)); setStatus("error"); } });
    return () => { off = true; };
  }, [q, me?.id]);

  const loadMore = async () => {
    setLoadingMore(true);
    try {
      const r = await api<{ items: Person[]; more: boolean }>(`/api/users/search?q=${encodeURIComponent(q)}&page=${page + 1}`);
      setItems((x) => [...x, ...r.items.filter((n) => !x.some((o) => o.username === n.username))]);
      setMore(r.more); setPage(page + 1);
    } catch (e) { setError(errText(e)); } finally { setLoadingMore(false); }
  };
  const update = (u: string, following: boolean, followers: number) => setItems((x) => x.map((p) => (p.username === u ? { ...p, following, followers } : p)));

  return (
    <div className="mt-5 space-y-3" aria-live="polite">
      {status === "loading" && (
        <div role="status" className="a-fade flex items-center justify-center gap-3 rounded-3xl bg-white/70 p-8 text-ink/70">
          <span className="h-5 w-5 animate-spin rounded-full border-2 border-blush-300 border-t-blush-500" aria-hidden="true" /> Searching…
        </div>
      )}
      {status === "error" && <p role="alert" className="rounded-2xl bg-red-50 p-4 text-sm font-medium text-red-700">{error}</p>}
      {status === "done" && items.length === 0 && (
        <div className="a-fade rounded-3xl border border-dashed border-blush-300 bg-white/70 p-8 text-center">
          <h2 className="font-display text-2xl text-blush-700">No people found</h2>
          <p className="mt-2 text-sm text-ink/70">Try a different spelling, or part of their username.</p>
        </div>
      )}
      {items.map((p) => (
        <div key={p.username} className="a-fade flex items-center gap-3 rounded-3xl border border-blush-100 bg-white p-3 shadow-sm">
          <button type="button" onClick={() => openProfile(p.username, me?.username)} className="press flex min-w-0 flex-1 items-center gap-3 rounded-2xl text-left" aria-label={`Open ${p.nickname}'s profile`}>
            <Avatar seed={p.username} className="h-12 w-12" />
            <span className="min-w-0 leading-tight">
              <span className="block truncate font-semibold">{p.nickname}</span>
              <span className="block truncate text-xs text-ink/60">@{p.username} · {p.followers} {p.followers === 1 ? "follower" : "followers"}</span>
            </span>
          </button>
          {p.isMe ? <span className="rounded-full bg-lilac-100 px-3 py-1 text-xs font-semibold text-lilac-500">You</span>
            : <FollowButton username={p.username} following={p.following} onChange={(f, n) => update(p.username, f, n)} />}
        </div>
      ))}
      {status === "done" && more && <div className="text-center"><Button variant="outline" onClick={loadMore} disabled={loadingMore}>{loadingMore ? "…" : "Show more"}</Button></div>}
    </div>
  );
}

/** Who follows someone, or who they follow. Opens from the Followers / Following numbers on a profile. */
export function FollowListModal({ username, kind, onClose }: { username: string; kind: "followers" | "following"; onClose: () => void }) {
  const { me } = useSession();
  const [items, setItems] = useState<{ username: string; nickname: string }[] | null>(null);
  const [more, setMore] = useState(false);
  const [page, setPage] = useState(0);
  const [err, setErr] = useState("");
  useEffect(() => {
    let off = false;
    api<{ items: { username: string; nickname: string }[]; more: boolean }>(`/api/users/${encodeURIComponent(username)}/follows?kind=${kind}`)
      .then((r) => { if (!off) { setItems(r.items); setMore(r.more); } })
      .catch((e) => { if (!off) { setErr(errText(e)); setItems([]); } });
    return () => { off = true; };
  }, [username, kind]);
  const loadMore = async () => {
    try {
      const r = await api<{ items: { username: string; nickname: string }[]; more: boolean }>(`/api/users/${encodeURIComponent(username)}/follows?kind=${kind}&page=${page + 1}`);
      setItems((x) => [...(x ?? []), ...r.items]); setMore(r.more); setPage(page + 1);
    } catch (e) { setErr(errText(e)); }
  };
  return (
    <Modal title={kind === "followers" ? "Followers" : "Following"} onClose={onClose}>
      {items === null && <p className="text-ink/60">…</p>}
      {items && items.length === 0 && !err && <p className="text-ink/70">{kind === "followers" ? "No followers yet." : "Not following anyone yet."}</p>}
      <ul className="space-y-1">
        {items?.map((p) => (
          <li key={p.username}>
            <button type="button" onClick={() => { onClose(); openProfile(p.username, me?.username); }} className="press flex w-full items-center gap-3 rounded-2xl p-2 text-left hover:bg-blush-50">
              <Avatar seed={p.username} className="h-10 w-10" />
              <span className="min-w-0 leading-tight"><span className="block truncate font-semibold">{p.nickname}</span><span className="block truncate text-xs text-ink/60">@{p.username}</span></span>
            </button>
          </li>
        ))}
      </ul>
      {more && <Button variant="outline" onClick={loadMore}>More</Button>}
      {err && <p role="alert" className="text-xs font-medium text-red-700">{err}</p>}
      <Button variant="ghost" onClick={onClose}>Close</Button>
    </Modal>
  );
}
