import { useEffect, useImperativeHandle, useRef, useState, type KeyboardEvent, type PointerEvent, type Ref } from "react";

const EDGE = 16;      // px from the screen edge where a swipe belongs to the browser's back gesture, so we leave it alone
const SWIPE_MIN = 30; // px of sideways movement that counts as a swipe
// Things that handle their own taps or drags: buttons, fields, and any popup or sheet.
const IGNORE = 'button, a, input, textarea, select, [role="dialog"], [data-noswipe]';

/**
 * Sideways-swipe and edge-tap detection, for any element. Spread the result on it: <section {...useSwipe(onSwipe)}>.
 * The element (and every scrolling area inside it) needs touch-action: pan-y, so the browser keeps vertical scrolling
 * and hands the sideways movement to us. A swipe that starts within 16px of the screen edge is left to the back gesture.
 */
export function useSwipe(onSwipe: (dir: 1 | -1) => void) {
  const down = useRef<{ x: number; y: number; t: number; edge: boolean } | null>(null);
  return {
    onPointerDown(e: PointerEvent<HTMLElement>) {
      if ((e.target as HTMLElement).closest(IGNORE)) { down.current = null; return; }
      down.current = { x: e.clientX, y: e.clientY, t: Date.now(), edge: e.clientX < EDGE || e.clientX > window.innerWidth - EDGE };
    },
    onPointerUp(e: PointerEvent<HTMLElement>) {
      const s = down.current; down.current = null;
      if (!s) return;
      const dx = e.clientX - s.x, dy = e.clientY - s.y;
      if (Math.abs(dx) >= SWIPE_MIN && Math.abs(dx) > Math.abs(dy) * 1.2) { if (!s.edge) onSwipe(dx < 0 ? 1 : -1); return; }
      if (Math.abs(dx) < 10 && Math.abs(dy) < 10 && Date.now() - s.t < 400) { // a tap: the left or right side turns the page
        const r = e.currentTarget.getBoundingClientRect();
        const rel = (e.clientX - r.left) / r.width;
        if (rel < 0.3) onSwipe(-1); else if (rel > 0.7) onSwipe(1);
      }
    },
    onPointerCancel() { down.current = null; },
  };
}

export type PagerHandle = { go(dir: 1 | -1): void };

/** One page of the story: book-style text on paper. Long pages get smaller type and can scroll inside the page. */
function PageSheet({ text, n, total, className = "" }: { text: string; n: number; total: number; className?: string }) {
  const size = text.length <= 220 ? "text-xl leading-9" : text.length <= 450 ? "text-lg leading-8" : "text-[15px] leading-6";
  return (
    <div className={`absolute inset-0 flex flex-col rounded-3xl border border-blush-100 bg-gradient-to-br from-white to-blush-50 p-5 shadow-lg shadow-blush-300/30 [touch-action:pan-y] ${className}`}
      style={{ transformOrigin: "left center", backfaceVisibility: "hidden" }}>
      {/* This scrolls only when the text is longer than the page. touch-action must be set here too: a scrolling area ignores its parents' setting. */}
      <div className="min-h-0 flex-1 overflow-y-auto [scrollbar-width:none] [touch-action:pan-y] [&::-webkit-scrollbar]:hidden">
        <p className={`whitespace-pre-wrap break-words font-display text-ink ${size}`}>{text}</p>
      </div>
      <p className="mt-2 shrink-0 text-center text-xs font-semibold tracking-wide text-ink/50" aria-label={`Page ${n} of ${total}`}>{n}/{total}</p>
    </div>
  );
}

/**
 * The pages of one story, with a page-turn animation. By default it turns pages when you swipe sideways on it or tap its left or
 * right side. The Story tab passes swipe={false} and drives it through `pagerRef` from the whole screen instead, so a swipe works
 * anywhere on the story, not just on the paper.
 */
export default function StoryPager({ pages, gutter = 0, label = "Story pages", swipe = true, pagerRef }: { pages: string[]; gutter?: number; label?: string; swipe?: boolean; pagerRef?: Ref<PagerHandle> }) {
  const [i, setI] = useState(0);
  const [leave, setLeave] = useState<{ i: number; dir: 1 | -1 } | null>(null);
  const timer = useRef(0);
  const idx = Math.min(i, pages.length - 1);
  useEffect(() => () => window.clearTimeout(timer.current), []);

  const go = (to: number) => {
    if (to < 0 || to >= pages.length || to === idx) return;
    setLeave({ i: idx, dir: to > idx ? 1 : -1 });
    setI(to);
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => setLeave(null), 380);
  };
  useImperativeHandle(pagerRef, () => ({ go: (d) => go(idx + d) }));
  const swipeProps = useSwipe((d) => go(idx + d));
  const onKey = (e: KeyboardEvent<HTMLDivElement>) => {
    if (e.key === "ArrowRight") { e.preventDefault(); go(idx + 1); }
    if (e.key === "ArrowLeft") { e.preventDefault(); go(idx - 1); }
  };

  return (
    <div role="group" aria-roledescription="carousel" aria-label={label} tabIndex={0} onKeyDown={onKey} {...(swipe ? swipeProps : {})}
      className="relative h-full select-none rounded-3xl focus-visible:outline-2 focus-visible:outline-blush-500 [touch-action:pan-y]" style={{ paddingRight: gutter }}>
      <div className="relative h-full" style={{ perspective: "1100px" }}>
        {/* The page being left turns away (going forward) or sits underneath while the new one turns back over it (going back). */}
        {leave && pages[leave.i] !== undefined && <PageSheet key={`p${leave.i}`} text={pages[leave.i]} n={leave.i + 1} total={pages.length} className={leave.dir === 1 ? "a-turn-away z-20" : "z-0"} />}
        <PageSheet key={`p${idx}`} text={pages[idx] ?? ""} n={idx + 1} total={pages.length} className={leave ? (leave.dir === 1 ? "z-0 a-fade" : "z-20 a-turn-back") : "z-10"} />
      </div>
      <span className="sr-only" aria-live="polite">Page {idx + 1} of {pages.length}</span>
    </div>
  );
}
