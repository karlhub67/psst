import { useCallback, useEffect, useState } from "react";
import { api, ApiError, ago, useSession } from "../lib/api";
import { navigate } from "../lib/router";
import { postTextError } from "../lib/validate";
import Avatar from "./Avatar";
import { CommentIcon, FlagIcon, HeartOutlineIcon, NoteIcon, TextIcon, TrashIcon } from "./icons";
import { Button, HeartIcon, Modal } from "./ui";

type Author = { username: string; nickname: string };
type Post = { id: string; kind: "text" | "note"; caption: string; body: string; time: number; hearts: number; comments: number; hearted: boolean; mine: boolean; author: Author };
type Comment = { id: string; body: string; time: number; author: Author; mine: boolean; canDelete: boolean };
const REASONS = ["Harassment or threats", "Doxxing or blackmail", "Impersonation", "Sexual content or minors", "Spam or malicious links", "Other"];
const msg = (e: unknown) => (e instanceof ApiError || e instanceof Error ? e.message : "Something went wrong.");

function Who({ a, time }: { a: Author; time: number }) {
  return (
    <div className="flex min-w-0 items-center gap-3">
      <Avatar seed={a.username} className="h-11 w-11" />
      <div className="min-w-0 leading-tight">
        <p className="truncate text-sm font-bold">{a.nickname}</p>
        <p className="truncate text-xs text-ink/60">@{a.username} · {ago(time)}</p>
      </div>
    </div>
  );
}

function Composer({ onPosted }: { onPosted: () => void }) {
  const { me, loaded } = useSession();
  const [kind, setKind] = useState<"text" | "note">("text");
  const [body, setBody] = useState("");
  const [caption, setCaption] = useState("");
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  if (!loaded) return null;
  if (!me) {
    return (
      <button type="button" onClick={() => navigate("/login")} className="press flex w-full items-center gap-3 rounded-3xl border border-blush-100 bg-white/85 p-3 text-left shadow-sm">
        <Avatar seed="guest" className="h-11 w-11" />
        <span className="flex-1 rounded-full bg-blush-100/60 px-4 py-3 text-sm text-ink/50">Log in to post…</span>
      </button>
    );
  }
  const post = async () => {
    const bad = postTextError(body) || postTextError(caption);
    if (bad) return setErr(bad);
    setBusy(true); setErr("");
    try {
      await api("/api/posts", { method: "POST", body: { kind, body: body.trim(), caption: caption.trim() } });
      setBody(""); setCaption(""); onPosted();
    } catch (e) { setErr(msg(e)); }
    finally { setBusy(false); }
  };
  const tab = (k: "text" | "note", label: string, icon: React.ReactNode) => (
    <button type="button" onClick={() => setKind(k)} aria-pressed={kind === k}
      className={`press flex min-h-9 items-center gap-1.5 rounded-full px-3 text-sm font-semibold ${kind === k ? "bg-blush-500 text-white" : "text-blush-700 hover:bg-blush-100"}`}>{icon}{label}</button>
  );
  return (
    <div className="rounded-3xl border border-blush-100 bg-white/85 p-3 shadow-sm">
      <div className="flex items-center gap-3">
        <Avatar seed={me.username} className="h-11 w-11" />
        <div className="flex gap-1">{tab("text", "Text", <TextIcon className="h-4 w-4" />)}{tab("note", "Note", <NoteIcon className="h-4 w-4" />)}</div>
      </div>
      <textarea value={body} onChange={(e) => setBody(e.target.value)} maxLength={500} rows={kind === "note" ? 4 : 3} aria-label="Post"
        placeholder={kind === "note" ? "Share a note…" : "What's on your mind?"}
        className={`mt-3 block w-full resize-none rounded-2xl border-2 border-blush-100 px-4 py-3 text-base placeholder:text-ink/40 focus-visible:border-blush-500 focus-visible:outline-none ${kind === "note" ? "bg-lilac-100/60" : "bg-white"}`} />
      <input value={caption} onChange={(e) => setCaption(e.target.value)} maxLength={100} aria-label="Caption" placeholder="Caption (optional)"
        className="mt-2 block min-h-11 w-full rounded-full border-2 border-blush-100 bg-white px-4 text-base placeholder:text-ink/40 focus-visible:border-blush-500 focus-visible:outline-none" />
      {err && <p role="alert" className="mt-2 text-xs font-medium text-red-700">{err}</p>}
      <div className="mt-2 flex items-center justify-between">
        <span className="text-xs text-ink/50">{body.length}/500</span>
        <Button onClick={post} disabled={busy || body.trim().length < 2}>{busy ? "…" : "Post"}</Button>
      </div>
    </div>
  );
}

function Comments({ post, onCount }: { post: Post; onCount: (n: number) => void }) {
  const { me } = useSession();
  const [items, setItems] = useState<Comment[] | null>(null);
  const [text, setText] = useState("");
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  const load = useCallback(async () => {
    try { const r = await api<{ items: Comment[] }>(`/api/posts/${post.id}/comments`); setItems(r.items); onCount(r.items.length); } catch (e) { setErr(msg(e)); setItems([]); }
  }, [post.id, onCount]);
  useEffect(() => { void load(); }, [load]);
  const send = async () => {
    const bad = postTextError(text);
    if (bad) return setErr(bad);
    setBusy(true); setErr("");
    try { await api(`/api/posts/${post.id}/comments`, { method: "POST", body: { text: text.trim() } }); setText(""); await load(); }
    catch (e) { setErr(msg(e)); } finally { setBusy(false); }
  };
  const del = async (id: string) => { try { await api(`/api/posts/${post.id}/comments/${id}`, { method: "DELETE" }); await load(); } catch (e) { setErr(msg(e)); } };
  return (
    <div className="a-slide mt-3 space-y-3 border-t border-blush-100 pt-3">
      {items === null && <p className="text-xs text-ink/50">…</p>}
      {items?.map((c) => (
        <div key={c.id} className="flex gap-2">
          <Avatar seed={c.author.username} className="h-8 w-8" />
          <div className="min-w-0 flex-1 rounded-2xl bg-blush-100/50 px-3 py-2">
            <p className="truncate text-xs font-bold">{c.author.nickname} <span className="font-normal text-ink/50">@{c.author.username} · {ago(c.time)}</span></p>
            <p className="mt-0.5 whitespace-pre-wrap break-words text-sm">{c.body}</p>
          </div>
          {c.canDelete && <button type="button" onClick={() => del(c.id)} aria-label="Delete comment" className="press grid h-8 w-8 shrink-0 place-items-center rounded-full text-ink/40 hover:text-red-700"><TrashIcon className="h-4 w-4" /></button>}
        </div>
      ))}
      {me ? (
        <div className="flex gap-2">
          <input value={text} onChange={(e) => setText(e.target.value)} maxLength={200} aria-label="Comment" placeholder="Comment…" onKeyDown={(e) => e.key === "Enter" && text.trim() && !busy && void send()}
            className="block min-h-11 min-w-0 flex-1 rounded-full border-2 border-blush-100 bg-white px-4 text-base placeholder:text-ink/40 focus-visible:border-blush-500 focus-visible:outline-none" />
          <Button onClick={send} disabled={busy || !text.trim()}>Send</Button>
        </div>
      ) : <button type="button" onClick={() => navigate("/login")} className="text-sm font-semibold text-blush-700 underline">Log in to comment</button>}
      {err && <p role="alert" className="text-xs font-medium text-red-700">{err}</p>}
    </div>
  );
}

function PostCard({ p, onDeleted }: { p: Post; onDeleted: (id: string) => void }) {
  const { me } = useSession();
  const [hearts, setHearts] = useState(p.hearts);
  const [hearted, setHearted] = useState(p.hearted);
  const [pop, setPop] = useState(0);
  const [count, setCount] = useState(p.comments);
  const [open, setOpen] = useState(false);
  const [report, setReport] = useState(false);
  const [note, setNote] = useState("");
  const toast = (t: string) => { setNote(t); window.setTimeout(() => setNote(""), 2500); };
  const heart = async () => {
    if (!me) return navigate("/login");
    const was = hearted;
    setHearted(!was); setHearts((n) => n + (was ? -1 : 1)); setPop((n) => n + 1);
    try { const r = await api<{ hearted: boolean; hearts: number }>(`/api/posts/${p.id}/heart`, { method: "POST" }); setHearted(r.hearted); setHearts(r.hearts); }
    catch (e) { setHearted(was); setHearts(p.hearts); toast(msg(e)); }
  };
  const del = async () => { try { await api(`/api/posts/${p.id}`, { method: "DELETE" }); onDeleted(p.id); } catch (e) { toast(msg(e)); } };
  const sendReport = async (reason: string) => {
    setReport(false);
    try { await api(`/api/posts/${p.id}/report`, { method: "POST", body: { reason } }); toast("Reported. Thanks."); } catch (e) { toast(msg(e)); }
  };
  const act = "press flex min-h-11 items-center gap-1.5 rounded-full px-3 text-sm font-semibold hover:bg-blush-100";
  return (
    <article className="a-rise rounded-3xl border border-blush-100 bg-white/90 p-4 shadow-sm">
      <div className="flex items-center justify-between gap-2">
        <Who a={p.author} time={p.time} />
        {p.mine
          ? <button type="button" onClick={del} aria-label="Delete post" className="press grid h-10 w-10 place-items-center rounded-full text-ink/40 hover:text-red-700"><TrashIcon className="h-5 w-5" /></button>
          : me && <button type="button" onClick={() => setReport(true)} aria-label="Report post" className="press grid h-10 w-10 place-items-center rounded-full text-ink/40 hover:text-blush-700"><FlagIcon className="h-5 w-5" /></button>}
      </div>
      {p.caption && <p className="mt-3 break-words text-base font-semibold">{p.caption}</p>}
      {p.kind === "note"
        ? <p className="mt-3 whitespace-pre-wrap break-words rounded-2xl bg-gradient-to-br from-lilac-100 to-blush-100 p-5 text-center font-display text-xl italic leading-snug text-blush-700">{p.body}</p>
        : <p className={`${p.caption ? "mt-1" : "mt-3"} whitespace-pre-wrap break-words text-base`}>{p.body}</p>}
      <div className="mt-3 flex items-center gap-1 border-t border-blush-100 pt-2">
        <button type="button" onClick={heart} aria-pressed={hearted} aria-label={hearted ? "Remove heart" : "Heart"} className={`${act} ${hearted ? "text-blush-500" : "text-ink/60"}`}>
          <span key={pop} className={pop ? "a-heart-pop" : ""}>{hearted ? <HeartIcon className="h-6 w-6" /> : <HeartOutlineIcon className="h-6 w-6" />}</span>{hearts > 0 && hearts}
        </button>
        <button type="button" onClick={() => setOpen((o) => !o)} aria-expanded={open} aria-label="Comments" className={`${act} text-ink/60`}><CommentIcon className="h-6 w-6" />{count > 0 && count}</button>
        {note && <span role="status" className="ml-auto text-xs text-ink/60">{note}</span>}
      </div>
      {open && <Comments post={p} onCount={setCount} />}
      {report && (
        <Modal title="Report" onClose={() => setReport(false)}>
          <div className="flex flex-col gap-2">{REASONS.map((r) => <Button key={r} variant="outline" onClick={() => sendReport(r)}>{r}</Button>)}</div>
        </Modal>
      )}
    </article>
  );
}

export default function Feed() {
  const [items, setItems] = useState<Post[] | null>(null);
  const [next, setNext] = useState<number | null>(null);
  const [err, setErr] = useState("");
  const [more, setMore] = useState(false);
  const load = useCallback(async () => {
    try { const r = await api<{ items: Post[]; next: number | null }>("/api/feed"); setItems(r.items); setNext(r.next); setErr(""); }
    catch (e) { setErr(msg(e)); setItems((x) => x ?? []); }
  }, []);
  useEffect(() => { void load(); }, [load]);
  const loadMore = async () => {
    if (next === null) return;
    setMore(true);
    try { const r = await api<{ items: Post[]; next: number | null }>(`/api/feed?before=${next}`); setItems((x) => [...(x ?? []), ...r.items]); setNext(r.next); }
    catch (e) { setErr(msg(e)); } finally { setMore(false); }
  };
  return (
    <div className="mx-auto max-w-xl space-y-3 px-4 py-4">
      <Composer onPosted={load} />
      {err && <p role="alert" className="text-center text-sm text-red-700">{err}</p>}
      {items === null && <div className="grid h-40 place-items-center"><HeartIcon className="a-twinkle h-10 w-10 text-blush-300" /></div>}
      {items?.map((p) => <PostCard key={p.id} p={p} onDeleted={(id) => setItems((x) => (x ?? []).filter((i) => i.id !== id))} />)}
      {items && items.length === 0 && !err && <div className="grid h-48 place-items-center text-blush-300"><HeartIcon className="h-16 w-16" /></div>}
      {next !== null && <div className="text-center"><Button variant="outline" onClick={loadMore} disabled={more}>{more ? "…" : "More"}</Button></div>}
    </div>
  );
}
