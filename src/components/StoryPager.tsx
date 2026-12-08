import { useEffect, useRef, useState, type KeyboardEvent, type PointerEvent } from "react";

const EDGE = 24;      // px from the screen edge where a swipe belongs to the browser's back gesture, so we leave it alone
const SWIPE_MIN = 40; // px of sideways movement that counts as a swipe

/** One page of the story: book-style text on paper. Long pages get smaller type and can scroll inside the page. */
function PageSheet({ text, n, total, className = "" }: { text: string; n: number; total: number; className?: string }) {
  const size = text.length <= 220 ? "text-xl leading-9" : text.length <= 450 ? "text-lg leading-8" : "text-[15px] leading-6";
  return (
    <div className={`absolute inset-0 flex flex-col rounded-3xl border border-blush-100 bg-gradient-to-br from-white to-blush-50 p-5 shadow-lg shadow-blush-300/30 ${className}`}
      style={{ transformOrigin: "left center", backfaceVisibility: "hidden" }}>
      <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
        <p className={`whitespace-pre-wrap break-words font-display text-ink ${size}`}>{text}</p>
      </div>
      <p className="mt-2 shrink-0 text-center text-xs font-semibold tracking-wide text-ink/50" aria-label={`Page ${n} of ${total}`}>{n}/{total}</p>
    </div>
  );
}

/**
 * The pages of one story. Swipe left/right (or tap the left/right side of the page, or use the arrow keys) to turn pages,
 * with a page-turn animation. Only horizontal movement is handled here (touch-action: pan-y), so vertical swipes still scroll
 * the story list. A swipe that starts within 24px of the screen edge is left to the browser (its back gesture).
 */
export default function StoryPager({ pages, gutter = 0, label = "Story pages" }: { pages: string[]; gutter?: number; label?: string }) {
  const [i, setI] = useState(0);
  const [leave, setLeave] = useState<{ i: number; dir: 1 | -1 } | null>(null);
  const timer = useRef(0);
  const down = useRef<{ x: number; y: number; t: number; edge: boolean } | null>(null);
  const idx = Math.min(i, pages.length - 1);
  useEffect(() => () => window.clearTimeout(timer.current), []);

  const go = (to: number) => {
    if (to < 0 || to >= pages.length || to === idx) return;
    setLeave({ i: idx, dir: to > idx ? 1 : -1 });
    setI(to);
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => setLeave(null), 380);
  };
  const onDown = (e: PointerEvent<HTMLDivElement>) => {
    if ((e.target as HTMLElement).closest("button, a, input, textarea, select")) { down.current = null; return; }
    down.current = { x: e.clientX, y: e.clientY, t: Date.now(), edge: e.clientX < EDGE || e.clientX > window.innerWidth - EDGE };
  };
  const onUp = (e: PointerEvent<HTMLDivElement>) => {
    const s = down.current; down.current = null;
    if (!s) return;
    const dx = e.clientX - s.x, dy = e.clientY - s.y;
    if (Math.abs(dx) >= SWIPE_MIN && Math.abs(dx) > Math.abs(dy) * 1.4) { if (!s.edge) go(idx + (dx < 0 ? 1 : -1)); return; }
    if (Math.abs(dx) < 10 && Math.abs(dy) < 10 && Date.now() - s.t < 400) { // a tap: the left or right side turns the page
      const r = e.currentTarget.getBoundingClientRect();
      const rel = (e.clientX - r.left) / r.width;
      if (rel < 0.3) go(idx - 1); else if (rel > 0.7) go(idx + 1);
    }
  };
  const onKey = (e: KeyboardEvent<HTMLDivElement>) => {
    if (e.key === "ArrowRight") { e.preventDefault(); go(idx + 1); }
    if (e.key === "ArrowLeft") { e.preventDefault(); go(idx - 1); }
  };

  return (
    <div role="group" aria-roledescription="carousel" aria-label={label} tabIndex={0} onKeyDown={onKey}
      onPointerDown={onDown} onPointerUp={onUp} onPointerCancel={() => { down.current = null; }}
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
