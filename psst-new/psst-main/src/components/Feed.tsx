import { useCallback, useEffect, useState } from "react";
import { api, ApiError, ago, useSession } from "../lib/api";
import { navigate } from "../lib/router";
import { postTextError } from "../lib/validate";
import Avatar from "./Avatar";
import { shareOrCopy } from "../lib/share";
import { CommentIcon, FlagIcon, HeartOutlineIcon, ShareIcon, TrashIcon } from "./icons";
import { EditPostModal } from "./EditModals";
import OwnerMenu from "./OwnerMenu";
import { PullIndicator, usePullToRefresh } from "./PullRefresh";
import { Button, HeartIcon, Modal } from "./ui";

type Author = { username: string; nickname: string };
export type Post = { id: string; kind: "text" | "note"; caption: string; body: string; time: number; edited: boolean; hearts: number; comments: number; hearted: boolean; mine: boolean; author: Author };
type Comment = { id: string; body: string; time: number; author: Author; mine: boolean; canDelete: boolean };
export const REASONS = ["Harassment or threats", "Doxxing or blackmail", "Impersonation", "Sexual content or minors", "Spam or malicious links", "Other"];
export const msg = (e: unknown) => (e instanceof ApiError || e instanceof Error ? e.message : "Something went wrong.");

/** Opens someone's profile: your own goes to your Profile tab, anyone else's to /u/<username>. */
export function openProfile(username: string, myUsername?: string) {
  navigate(myUsername && myUsername.toLowerCase() === username.toLowerCase() ? "/profile" : `/u/${username}`);
}

/** Avatar, nickname and @handle. Tapping it opens the profile. "Edited" goes next to the nickname only, not the @handle. */
export function Who({ a, time, edited = false }: { a: Author; time: number; edited?: boolean }) {
  const { me } = useSession();
  return (
    <button type="button" onClick={() => openProfile(a.username, me?.username)} aria-label={`Open ${a.nickname}'s profile`} className="press group flex min-w-0 items-center gap-3 rounded-2xl text-left">
      <Avatar seed={a.username} className="h-11 w-11" />
      <div className="min-w-0 leading-tight">
        <p className="truncate text-[0.95rem] font-semibold text-ink transition-colors group-hover:text-blush-700">{a.nickname}{edited && <span className="font-normal text-ink/60"> - Edited</span>}</p>
        <p className="truncate text-xs text-ink/70">@{a.username} <span aria-hidden="true">·</span> {ago(time)}</p>
      </div>
    </button>
  );
}

/** Comment list + box for anything with /comments under `base` (a feed post, or a story). */
export function Comments({ base, onCount }: { base: string; onCount: (n: number) => void }) {
  const { me } = useSession();
  const [items, setItems] = useState<Comment[] | null>(null);
  const [text, setText] = useState("");
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  const load = useCallback(async () => {
    try { const r = await api<{ items: Comment[] }>(`${base}/comments`); setItems(r.items); onCount(r.items.length); } catch (e) { setErr(msg(e)); setItems([]); }
  }, [base, onCount]);
  useEffect(() => { void load(); }, [load]);
  const send = async () => {
    const bad = postTextError(text);
    if (bad) return setErr(bad);
    setBusy(true); setErr("");
    try { await api(`${base}/comments`, { method: "POST", body: { text: text.trim() } }); setText(""); await load(); }
    catch (e) { setErr(msg(e)); } finally { setBusy(false); }
  };
  const del = async (id: string) => { try { await api(`${base}/comments/${id}`, { method: "DELETE" }); await load(); } catch (e) { setErr(msg(e)); } };
  return (
    <div className="a-slide mt-3 space-y-3 border-t border-blush-100 pt-4">
      {items === null && <p className="text-xs text-ink/60">…</p>}
      {items?.map((c) => (
        <div key={c.id} className="flex gap-2">
          <Avatar seed={c.author.username} className="h-8 w-8" />
          <div className="min-w-0 flex-1 rounded-2xl rounded-tl-md bg-lilac-100/60 px-3.5 py-2">
            <p className="truncate text-xs font-semibold">{c.author.nickname} <span className="font-normal text-ink/60">@{c.author.username} · {ago(c.time)}</span></p>
            <p className="mt-0.5 whitespace-pre-wrap break-words text-sm">{c.body}</p>
          </div>
          {c.canDelete && <button type="button" onClick={() => del(c.id)} aria-label="Delete comment" className="press grid h-8 w-8 shrink-0 place-items-center rounded-full text-ink/50 hover:text-red-700"><TrashIcon className="h-4 w-4" /></button>}
        </div>
      ))}
      {me ? (
        <div className="flex gap-2">
          <input value={text} onChange={(e) => setText(e.target.value)} maxLength={200} aria-label="Comment" name="fld_comment_text" autoComplete="off" placeholder="Comment…" onKeyDown={(e) => e.key === "Enter" && text.trim() && !busy && void send()}
            className="block min-h-11 min-w-0 flex-1 rounded-full border border-blush-300/70 bg-white px-4 text-base transition placeholder:text-ink/50 focus-visible:border-blush-500 focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-blush-100" />
          <Button onClick={send} disabled={busy || !text.trim()}>Send</Button>
        </div>
      ) : <button type="button" onClick={() => navigate("/login")} className="text-sm font-semibold text-blush-700 underline">Log in to comment</button>}
      {err && <p role="alert" className="text-xs font-medium text-red-700">{err}</p>}
    </div>
  );
}

export function PostCard({ p, onDeleted }: { p: Post; onDeleted: (id: string) => void }) {
  const { me } = useSession();
  const [hearts, setHearts] = useState(p.hearts);
  const [hearted, setHearted] = useState(p.hearted);
  const [pop, setPop] = useState(0);
  const [count, setCount] = useState(p.comments);
  const [open, setOpen] = useState(false);
  const [report, setReport] = useState(false);
  const [modal, setModal] = useState<"" | "edit" | "delete">("");
  const [cur, setCur] = useState({ body: p.body, caption: p.caption, edited: p.edited });
  const [note, setNote] = useState("");
  const toast = (t: string) => { setNote(t); window.setTimeout(() => setNote(""), 2500); };
  const heart = async () => {
    if (!me) return navigate("/login");
    const was = hearted;
    setHearted(!was); setHearts((n) => n + (was ? -1 : 1)); setPop((n) => n + 1);
    try { const r = await api<{ hearted: boolean; hearts: number }>(`/api/posts/${p.id}/heart`, { method: "POST" }); setHearted(r.hearted); setHearts(r.hearts); }
    catch (e) { setHearted(was); setHearts(p.hearts); toast(msg(e)); }
  };
  const del = async () => { setModal(""); try { await api(`/api/posts/${p.id}`, { method: "DELETE" }); onDeleted(p.id); } catch (e) { toast(msg(e)); } };
  const sendReport = async (reason: string) => {
    setReport(false);
    try { await api(`/api/posts/${p.id}/report`, { method: "POST", body: { reason } }); toast("Reported. Thanks."); } catch (e) { toast(msg(e)); }
  };
  // Posts have no page of their own, so sharing sends the text with the site link (or copies both).
  const share = async () => {
    const r = await shareOrCopy({ title: "Psst!", text: `${cur.caption ? cur.caption + ": " : ""}${cur.body}`.slice(0, 200), url: window.location.origin });
    if (r === "copied") toast("Copied."); else if (r === "failed") toast("Couldn't share.");
  };
  const act = "press flex min-h-11 items-center gap-1.5 rounded-full px-3 text-sm font-medium transition-colors hover:bg-blush-100 hover:text-blush-700";
  // Notes sit on a soft pink or soft lavender card, chosen from the post id so each one keeps its colour.
  const noteTone = [...p.id].reduce((n, c) => n + c.charCodeAt(0), 0) % 2 ? "bg-lilac-100" : "bg-blush-100";
  return (
    <article className="a-rise rounded-3xl border border-blush-100 bg-white p-5 shadow-card transition duration-300 hover:-translate-y-0.5 hover:shadow-lift">
      <div className="flex items-center justify-between gap-2">
        <Who a={p.author} time={p.time} edited={cur.edited} />
        {p.mine
          ? <OwnerMenu label="Post options" onEdit={() => setModal("edit")} onDelete={() => setModal("delete")} />
          : me && <button type="button" onClick={() => setReport(true)} aria-label="Report post" className="press grid h-10 w-10 place-items-center rounded-full text-ink/50 hover:text-blush-700"><FlagIcon className="h-5 w-5" /></button>}
      </div>
      {cur.caption && <p className="mt-4 break-words font-display text-lg font-semibold leading-snug text-ink">{cur.caption}</p>}
      {p.kind === "note"
        ? <p className={`mt-3 whitespace-pre-wrap break-words rounded-2xl ${noteTone} px-5 py-5 text-center font-display text-xl italic leading-relaxed text-blush-700`}>{cur.body}</p>
        : <p className={`${cur.caption ? "mt-1.5" : "mt-4"} whitespace-pre-wrap break-words text-[1.0625rem] leading-relaxed text-ink`}>{cur.body}</p>}
      <div className="mt-4 flex items-center gap-0.5 border-t border-blush-100/80 pt-2 text-ink/70">
        <button type="button" onClick={heart} aria-pressed={hearted} aria-label={hearted ? "Remove heart" : "Heart"} className={`${act} ${hearted ? "text-blush-700" : ""}`}>
          <span key={pop} className={pop ? "a-heart-pop" : ""}>{hearted ? <HeartIcon className="h-6 w-6" /> : <HeartOutlineIcon className="h-6 w-6" />}</span>{hearts > 0 && hearts}
        </button>
        <button type="button" onClick={() => setOpen((o) => !o)} aria-expanded={open} aria-label="Comments" className={act}><CommentIcon className="h-6 w-6" />{count > 0 && count}</button>
        <button type="button" onClick={share} aria-label="Share" className={act}><ShareIcon className="h-6 w-6" /></button>
        {note && <span role="status" className="ml-auto text-xs text-ink/70">{note}</span>}
      </div>
      {open && <Comments base={`/api/posts/${p.id}`} onCount={setCount} />}
      {modal === "edit" && <EditPostModal id={p.id} kind={p.kind} body={cur.body} caption={cur.caption} onClose={() => setModal("")} onSaved={setCur} />}
      {modal === "delete" && (
        <Modal title="Delete this post?" onClose={() => setModal("")}>
          <p>Its hearts and comments will be removed too.</p>
          <div className="flex gap-3"><Button variant="danger" onClick={del}>Delete</Button><Button variant="ghost" onClick={() => setModal("")}>Cancel</Button></div>
        </Modal>
      )}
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
  const { pull, busy } = usePullToRefresh(load); // pull down at the top to get the newest posts
  const loadMore = async () => {
    if (next === null) return;
    setMore(true);
    try { const r = await api<{ items: Post[]; next: number | null }>(`/api/feed?before=${next}`); setItems((x) => [...(x ?? []), ...r.items]); setNext(r.next); }
    catch (e) { setErr(msg(e)); } finally { setMore(false); }
  };
  return (
    <>
    <PullIndicator pull={pull} busy={busy} />
    <div className="mx-auto max-w-xl space-y-4 px-4 py-5">
      {err && <p role="alert" className="text-center text-sm text-red-700">{err}</p>}
      {items === null && <div className="grid h-40 place-items-center"><HeartIcon className="a-twinkle h-10 w-10 text-blush-300" /></div>}
      {items?.map((p) => <PostCard key={`${p.id}:${p.edited ? 1 : 0}`} p={p} onDeleted={(id) => setItems((x) => (x ?? []).filter((i) => i.id !== id))} />)}
      {items && items.length === 0 && !err && <div className="grid h-48 place-items-center text-center text-blush-300"><div><HeartIcon className="mx-auto h-16 w-16" /><p className="mt-2 text-sm text-ink/70">Nothing here yet. Post from the + Create tab.</p></div></div>}
      {next !== null && <div className="text-center"><Button variant="outline" onClick={loadMore} disabled={more}>{more ? "…" : "More"}</Button></div>}
    </div>
    </>
  );
}
