import { useCallback, useEffect, useRef, useState } from "react";
import { api, ApiError, ago, useSession } from "../lib/api";
import { useKeyboardInset } from "../lib/keyboard";
import { navigate } from "../lib/router";
import { shareOrCopy } from "../lib/share";
import Avatar from "./Avatar";
import { Comments, REASONS, openProfile } from "./Feed";
import { EditStoryModal } from "./EditModals";
import OwnerMenu from "./OwnerMenu";
import { PullIndicator, usePullToRefresh } from "./PullRefresh";
import { ArrowUpIcon, BookIcon, CommentIcon, FlagIcon, HeartOutlineIcon, ShareIcon } from "./icons";
import StoryPager, { useSwipe, type PagerHandle } from "./StoryPager";
import { Button, HeartIcon, Modal } from "./ui";

export type Story = {
  id: string; title: string; time: number; edited: boolean; pages: string[]; hearts: number; comments: number; hearted: boolean; mine: boolean;
  author: { username: string; nickname: string };
};
const errText = (e: unknown) => (e instanceof ApiError || e instanceof Error ? e.message : "Something went wrong.");

/** Comments in a sheet that slides up from the bottom. It rides above the on-screen keyboard. */
function CommentsSheet({ storyId, onCount, onClose }: { storyId: string; onCount: (n: number) => void; onClose: () => void }) {
  const inset = useKeyboardInset();
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);
  return (
    <div data-noswipe className="a-fade fixed inset-0 z-50 bg-ink/40" onClick={onClose}>
      <div role="dialog" aria-modal="true" aria-label="Comments" onClick={(e) => e.stopPropagation()} style={{ bottom: inset }}
        className="a-sheet absolute inset-x-0 mx-auto flex max-h-[72dvh] w-full max-w-xl flex-col rounded-t-3xl bg-white shadow-2xl">
        <div className="flex shrink-0 items-center justify-between px-5 pb-1 pt-4">
          <h2 className="font-display text-xl text-blush-700">Comments</h2>
          <button type="button" onClick={onClose} className="press min-h-11 rounded-full px-4 text-sm font-semibold text-blush-700 hover:bg-blush-100">Close</button>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-5 pb-6"><Comments base={`/api/stories/${storyId}`} onCount={onCount} /></div>
      </div>
    </div>
  );
}

/** One full-screen story: title and author on top, the pages in the middle, like / comment / share down the right side. */
function StoryView({ story, first, onDeleted }: { story: Story; first: boolean; onDeleted: (id: string) => void }) {
  const { me } = useSession();
  const [hearts, setHearts] = useState(story.hearts);
  const [hearted, setHearted] = useState(story.hearted);
  const [pop, setPop] = useState(0);
  const [count, setCount] = useState(story.comments);
  const [sheet, setSheet] = useState(false);
  const [modal, setModal] = useState<"" | "report" | "delete" | "edit">("");
  const [cur, setCur] = useState({ title: story.title, pages: story.pages, edited: story.edited });
  const [note, setNote] = useState("");
  const toast = (t: string) => { setNote(t); window.setTimeout(() => setNote(""), 2200); };
  // Swiping sideways anywhere on the story (not only on the paper) turns the page; tapping the left or right side does too.
  const pager = useRef<PagerHandle>(null);
  const swipe = useSwipe((d) => pager.current?.go(d));

  const heart = async () => {
    if (!me) return navigate("/login");
    const was = hearted;
    setHearted(!was); setHearts((n) => n + (was ? -1 : 1)); setPop((n) => n + 1);
    try { const r = await api<{ hearted: boolean; hearts: number }>(`/api/stories/${story.id}/heart`, { method: "POST" }); setHearted(r.hearted); setHearts(r.hearts); }
    catch (e) { setHearted(was); setHearts(story.hearts); toast(errText(e)); }
  };
  const share = async () => {
    // A direct link: opening it loads this story first, and the reader can swipe on to the others.
    const r = await shareOrCopy({ title: cur.title, url: `${window.location.origin}/story/${story.id}` });
    if (r === "copied") toast("Link copied"); else if (r === "failed") toast("Couldn't copy the link");
  };
  const del = async () => { setModal(""); try { await api(`/api/stories/${story.id}`, { method: "DELETE" }); onDeleted(story.id); } catch (e) { toast(errText(e)); } };
  const report = async (reason: string) => { setModal(""); try { await api(`/api/stories/${story.id}/report`, { method: "POST", body: { reason } }); toast("Reported. Thanks."); } catch (e) { toast(errText(e)); } };

  const btn = "press grid h-12 w-12 place-items-center rounded-full border border-blush-100 bg-white/95 text-ink/70 shadow-md shadow-blush-300/30";
  return (
    <>
    <section {...swipe} className="relative h-full snap-start snap-always select-none [touch-action:pan-y]" aria-label={`Story: ${cur.title}`}>
      <div className="absolute inset-0 flex flex-col px-3 pb-28 pt-2">
        <div className="flex shrink-0 items-start gap-2 pb-2">
          <button type="button" onClick={() => openProfile(story.author.username, me?.username)} aria-label={`Open ${story.author.nickname}'s profile`} className="press mt-0.5 shrink-0 rounded-full"><Avatar seed={story.author.username} className="h-10 w-10" /></button>
          <div className="min-w-0 flex-1 leading-tight">
            <h2 className="break-words font-display text-lg font-bold text-blush-700">{cur.title}</h2>
            <p className="truncate text-xs text-ink/60"><button type="button" onClick={() => openProfile(story.author.username, me?.username)} className="font-semibold text-ink/80">{story.author.nickname}</button>{cur.edited && <span className="text-ink/50"> - Edited</span>} @{story.author.username} · {ago(story.time)}</p>
          </div>
          {story.mine
            ? <OwnerMenu label="Story options" onEdit={() => setModal("edit")} onDelete={() => setModal("delete")} />
            : me && <button type="button" onClick={() => setModal("report")} aria-label="Report story" className="press grid h-10 w-10 shrink-0 place-items-center rounded-full text-ink/40 hover:text-blush-700"><FlagIcon className="h-5 w-5" /></button>}
        </div>
        <div className="relative min-h-0 flex-1"><StoryPager pages={cur.pages} gutter={56} label={`Pages of ${cur.title}`} swipe={false} pagerRef={pager} /></div>
      </div>

      <div className="absolute bottom-32 right-2 z-10 flex flex-col items-center gap-3">
        <button type="button" onClick={heart} aria-pressed={hearted} aria-label={hearted ? "Remove like" : "Like"} className={`${btn} ${hearted ? "text-blush-500" : ""}`}>
          <span key={pop} className={pop ? "a-heart-pop" : ""}>{hearted ? <HeartIcon className="h-6 w-6" /> : <HeartOutlineIcon className="h-6 w-6" />}</span>
        </button>
        <span className="-mt-2 h-4 text-xs font-bold text-ink/70">{hearts > 0 ? hearts : ""}</span>
        <button type="button" onClick={() => setSheet(true)} aria-label="Comments" className={btn}><CommentIcon className="h-6 w-6" /></button>
        <span className="-mt-2 h-4 text-xs font-bold text-ink/70">{count > 0 ? count : ""}</span>
        <button type="button" onClick={share} aria-label="Share link" className={btn}><ShareIcon className="h-6 w-6" /></button>
      </div>

      {first && <p aria-hidden="true" className="a-nudge pointer-events-none absolute bottom-[6.5rem] left-1/2 flex -translate-x-1/2 items-center gap-1 text-xs font-semibold text-ink/50"><ArrowUpIcon className="h-4 w-4" />more stories</p>}
      {note && <p role="status" className="a-fade absolute left-1/2 top-16 z-10 -translate-x-1/2 rounded-full bg-ink/85 px-4 py-2 text-xs font-semibold text-white">{note}</p>}
    </section>

    {/* Popups sit beside the story, not inside it, so touches on them never turn its pages. */}
    {sheet && <CommentsSheet storyId={story.id} onCount={setCount} onClose={() => setSheet(false)} />}
      {modal === "report" && (
        <Modal title="Report" onClose={() => setModal("")}>
          <div className="flex flex-col gap-2">{REASONS.map((r) => <Button key={r} variant="outline" onClick={() => report(r)}>{r}</Button>)}</div>
        </Modal>
      )}
      {modal === "edit" && <EditStoryModal id={story.id} title={cur.title} pages={cur.pages} onClose={() => setModal("")} onSaved={setCur} />}
      {modal === "delete" && (
        <Modal title="Delete this story?" onClose={() => setModal("")}>
          <p>All of its pages, likes and comments will be removed.</p>
          <div className="flex gap-3"><Button variant="danger" onClick={del}>Delete</Button><Button variant="ghost" onClick={() => setModal("")}>Cancel</Button></div>
        </Modal>
      )}
    </>
  );
}

/**
 * The Story tab: one story at a time, full screen. Swipe up/down moves between stories (CSS scroll-snap, so it is native and smooth);
 * swiping sideways turns the pages (StoryPager). `startId` is a story opened from a shared /story/:id link: it comes first, and the
 * rest of the stories follow.
 */
export default function StoryReader({ startId }: { startId?: string }) {
  const [items, setItems] = useState<Story[] | null>(null);
  const [next, setNext] = useState<number | null>(null);
  const [err, setErr] = useState("");
  const [active, setActive] = useState(0);
  const scroller = useRef<HTMLDivElement>(null);
  const loadingMore = useRef(false);

  useEffect(() => {
    let off = false;
    (async () => {
      let first: Story | null = null;
      if (startId) {
        try { first = (await api<{ item: Story | null }>(`/api/stories/${encodeURIComponent(startId)}`)).item; }
        catch (e) { if (!off) setErr(e instanceof ApiError && e.status === 404 ? "That story isn't available." : errText(e)); }
      }
      try {
        const r = await api<{ items: Story[]; next: number | null }>("/api/stories");
        if (off) return;
        setItems(first ? [first, ...r.items.filter((s) => s.id !== first!.id)] : r.items);
        setNext(r.next);
      } catch (e) { if (!off) { setErr(errText(e)); setItems(first ? [first] : []); } }
    })();
    return () => { off = true; };
  }, [startId]);

  const loadMore = useCallback(async () => {
    if (next === null || loadingMore.current) return;
    loadingMore.current = true;
    try {
      const r = await api<{ items: Story[]; next: number | null }>(`/api/stories?before=${next}`);
      setItems((x) => { const have = new Set((x ?? []).map((s) => s.id)); return [...(x ?? []), ...r.items.filter((s) => !have.has(s.id))]; });
      setNext(r.next);
    } catch (e) { setErr(errText(e)); } finally { loadingMore.current = false; }
  }, [next]);

  // Pull down on the first story to load the newest ones.
  const refresh = useCallback(async () => {
    const r = await api<{ items: Story[]; next: number | null }>("/api/stories");
    setItems(r.items); setNext(r.next); setErr(""); setActive(0);
    scroller.current?.scrollTo({ top: 0 });
  }, []);
  const { pull, busy } = usePullToRefresh(refresh, { scroller, enabled: !!items && items.length > 0 });

  const onScroll = () => {
    const el = scroller.current;
    if (!el || !el.clientHeight) return;
    const i = Math.round(el.scrollTop / el.clientHeight);
    setActive(i);
    if (items && i >= items.length - 2) void loadMore();
  };

  if (items === null) return <div className="grid h-full place-items-center"><HeartIcon className="a-twinkle h-10 w-10 text-blush-300" /></div>;
  if (items.length === 0)
    return (
      <div className="grid h-full place-items-center px-6 pb-24 text-center">
        <div>
          <BookIcon className="mx-auto h-14 w-14 text-blush-300" />
          <h2 className="mt-3 font-display text-2xl text-blush-700">No stories yet</h2>
          <p className="mt-1 text-sm text-ink/70">{err || "Be the first to write one."}</p>
          <div className="mt-4"><Button onClick={() => navigate("/send?m=post&k=story")}>Write a story</Button></div>
        </div>
      </div>
    );
  return (
    <div className="relative h-full">
    <PullIndicator overlay pull={pull} busy={busy} />
    <div ref={scroller} onScroll={onScroll} className="relative h-full snap-y snap-mandatory overflow-y-auto overscroll-contain [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
      {err && <p role="alert" className="absolute inset-x-0 top-0 z-10 bg-red-50 px-4 py-2 text-center text-xs font-medium text-red-700">{err}</p>}
      {items.map((s, i) =>
        Math.abs(i - active) <= 1
          ? <StoryView key={s.id} story={s} first={i === 0 && active === 0} onDeleted={(id) => setItems((x) => (x ?? []).filter((y) => y.id !== id))} />
          : <section key={s.id} className="h-full snap-start snap-always" aria-hidden="true" />)}
      {next === null && items.length > 1 && active === items.length - 1 && <p className="sr-only">That's all the stories for now.</p>}
    </div>
    </div>
  );
}
