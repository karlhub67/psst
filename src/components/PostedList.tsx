import { useCallback, useEffect, useState } from "react";
import { api, ApiError, ago } from "../lib/api";
import { navigate } from "../lib/router";
import { EditStoryModal } from "./EditModals";
import { PostCard, type Post } from "./Feed";
import { BookIcon, CommentIcon, HeartOutlineIcon } from "./icons";
import OwnerMenu from "./OwnerMenu";
import type { Story } from "./StoryReader";
import { Button, Modal } from "./ui";

type Item = ({ type: "post" } & Post) | ({ type: "story" } & Story);
const errText = (e: unknown) => (e instanceof ApiError || e instanceof Error ? e.message : "Something went wrong.");

/** A story in a list: its title and the start of the first page. Tapping Read opens it in the Story reader. */
function StoryCard({ s, onDeleted }: { s: Story; onDeleted: (id: string) => void }) {
  const [cur, setCur] = useState({ title: s.title, pages: s.pages, edited: s.edited });
  const [modal, setModal] = useState<"" | "edit" | "delete">("");
  const [err, setErr] = useState("");
  const del = async () => { setModal(""); try { await api(`/api/stories/${s.id}`, { method: "DELETE" }); onDeleted(s.id); } catch (e) { setErr(errText(e)); } };
  const first = cur.pages[0] ?? "";
  return (
    <article className="a-rise rounded-3xl border border-blush-100 bg-white/90 p-4 shadow-sm">
      <div className="flex items-start gap-3">
        <span className="grid h-11 w-11 shrink-0 place-items-center rounded-2xl bg-lilac-100 text-lilac-500"><BookIcon className="h-6 w-6" /></span>
        <div className="min-w-0 flex-1 leading-tight">
          <h3 className="break-words font-display text-lg font-bold text-blush-700">{cur.title}</h3>
          <p className="text-xs text-ink/60">Story · {cur.pages.length} {cur.pages.length === 1 ? "page" : "pages"} · {ago(s.time)}{cur.edited && " · Edited"}</p>
        </div>
        {s.mine && <OwnerMenu label="Story options" onEdit={() => setModal("edit")} onDelete={() => setModal("delete")} />}
      </div>
      <p className="mt-3 line-clamp-3 whitespace-pre-wrap break-words font-display text-base text-ink/80">{first}</p>
      <div className="mt-3 flex items-center gap-4 border-t border-blush-100 pt-2 text-sm font-semibold text-ink/60">
        <span className="flex items-center gap-1.5"><HeartOutlineIcon className="h-5 w-5" />{s.hearts}</span>
        <span className="flex items-center gap-1.5"><CommentIcon className="h-5 w-5" />{s.comments}</span>
        <Button className="ml-auto min-h-10 px-5 py-1.5" onClick={() => navigate(`/story/${s.id}`)}>Read</Button>
      </div>
      {err && <p role="alert" className="mt-2 text-xs font-medium text-red-700">{err}</p>}
      {modal === "edit" && <EditStoryModal id={s.id} title={cur.title} pages={cur.pages} onClose={() => setModal("")} onSaved={setCur} />}
      {modal === "delete" && (
        <Modal title="Delete this story?" onClose={() => setModal("")}>
          <p>All of its pages, likes and comments will be removed.</p>
          <div className="flex gap-3"><Button variant="danger" onClick={del}>Delete</Button><Button variant="ghost" onClick={() => setModal("")}>Cancel</Button></div>
        </Modal>
      )}
    </article>
  );
}

/** The "Posted" section of a profile: everything the person posted (text posts, notes and stories), newest first. */
export default function PostedList({ username }: { username: string }) {
  const [items, setItems] = useState<Item[] | null>(null);
  const [next, setNext] = useState<number | null>(null);
  const [err, setErr] = useState("");
  const [more, setMore] = useState(false);
  const base = `/api/users/${encodeURIComponent(username)}/posts`;
  const load = useCallback(async () => {
    try { const r = await api<{ items: Item[]; next: number | null }>(base); setItems(r.items); setNext(r.next); setErr(""); }
    catch (e) { setErr(errText(e)); setItems([]); }
  }, [base]);
  useEffect(() => { setItems(null); void load(); }, [load]);
  const loadMore = async () => {
    if (next === null) return;
    setMore(true);
    try { const r = await api<{ items: Item[]; next: number | null }>(`${base}?before=${next}`); setItems((x) => [...(x ?? []), ...r.items]); setNext(r.next); }
    catch (e) { setErr(errText(e)); } finally { setMore(false); }
  };
  const gone = (id: string) => setItems((x) => (x ?? []).filter((i) => i.id !== id));

  if (items === null) return <p className="text-sm text-ink/70">Loading…</p>;
  return (
    <div className="space-y-3">
      {err && <p role="alert" className="text-sm font-medium text-red-700">{err}</p>}
      {items.length === 0 && !err && <p className="rounded-2xl border border-dashed border-blush-300 p-6 text-center text-sm text-ink/70">Nothing posted yet.</p>}
      {items.map((i) => (i.type === "post"
        ? <PostCard key={`p${i.id}:${i.edited ? 1 : 0}`} p={i} onDeleted={gone} />
        : <StoryCard key={`s${i.id}`} s={i} onDeleted={gone} />))}
      {next !== null && <div className="text-center"><Button variant="outline" onClick={loadMore} disabled={more}>{more ? "…" : "More"}</Button></div>}
    </div>
  );
}
