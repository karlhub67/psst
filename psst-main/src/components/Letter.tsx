import { useEffect, useRef, useState, type ReactNode } from "react";
import { HeartIcon } from "./ui";
import SongBar, { type SongClip } from "./Song";

export type LetterData = { title: string; message: string; hint: string; category: string };

/** The letter on its floral paper. Sizes follow the paper's width, so a small live preview looks exactly like the full letter. */
export function LetterPaper({ data, preview = false, className = "" }: { data: LetterData; preview?: boolean; className?: string }) {
  const empty = preview && !data.message.trim() && !data.title.trim();
  return (
    <div className={`letter-paper relative mx-auto w-full overflow-hidden rounded-[2.2%] shadow-xl shadow-blush-300/40 ${className}`}
      style={{ aspectRatio: "560 / 741", containerType: "inline-size", background: "url(/art/letter.webp) center / 100% 100% no-repeat, #fcf7ea" }}>
      <div className="absolute flex flex-col items-center text-center" style={{ inset: "12% 13% 11% 13%" }}>
        <HeartIcon className="h-[6cqw] w-[6cqw] shrink-0 text-blush-500" />
        <p className="mt-[1.5cqw] shrink-0 uppercase tracking-[.3em] text-ink/60" style={{ fontSize: "3cqw" }}>{data.category}</p>
        {data.title.trim() && <h2 className="mt-[2cqw] shrink-0 font-display italic leading-tight text-blush-700" style={{ fontSize: "7.5cqw" }}>{data.title}</h2>}
        <div className="mt-[2.5cqw] flex shrink-0 items-center gap-[2cqw] text-blush-300" aria-hidden="true">
          <span className="h-px w-[12cqw] bg-current" /><span style={{ fontSize: "3.4cqw" }}>♥</span><span className="h-px w-[12cqw] bg-current" />
        </div>
        <div className="mt-[3cqw] min-h-0 w-full flex-1 overflow-y-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
          {empty
            ? <p className="font-script text-ink/30" style={{ fontSize: "5.6cqw", lineHeight: 1.6 }}>Your message shows up here as you type…</p>
            : <p className="whitespace-pre-wrap break-words font-script text-[#5a2a49]" style={{ fontSize: "5.6cqw", lineHeight: 1.65 }}>{data.message}</p>}
        </div>
        {data.hint.trim() && <p className="mt-[2cqw] max-w-full shrink-0 truncate rounded-full bg-lilac-100 px-[4cqw] py-[1.2cqw] text-ink/80" style={{ fontSize: "3.6cqw" }}>{data.hint}</p>}
      </div>
    </div>
  );
}

const PAPER_RATIO = 560 / 741; // the paper's width / height

/** Letter with the song under it (portrait). On a wide, landscape screen the song moves to the side, bottom-aligned like the card art.
 *  With `fit` (the received gift page) the letter is as big as fits above the buttons and song, and tapping it zooms it to fill the
 *  screen: the buttons and song fade out (the song keeps playing) and tapping anywhere brings everything back. */
export default function LetterWithSong({ data, song, preview = false, autoPlay = false, fit = false, actions, children }: {
  data: LetterData; song?: SongClip | null; preview?: boolean; autoPlay?: boolean;
  /** Letter fills the free height without pushing the buttons under it off the screen, and can be tapped to zoom (the received gift page). */
  fit?: boolean;
  /** Buttons shown right under the letter, above the song. */
  actions?: ReactNode; children?: ReactNode;
}) {
  const box = useRef<HTMLDivElement>(null);
  const [zoom, setZoom] = useState<{ x: number; y: number; s: number } | null>(null);
  const zoomed = zoom !== null;

  const zoomIn = () => {
    const paper = box.current?.firstElementChild as HTMLElement | null;
    if (!paper) return;
    const r = paper.getBoundingClientRect();
    const vw = window.innerWidth, vh = window.innerHeight;
    const top = 56, side = 12, bottom = 16; // top leaves room for the back button
    const w = Math.min(vw - side * 2, (vh - top - bottom) * PAPER_RATIO);
    const cx = vw / 2, cy = top + (vh - top - bottom) / 2;
    setZoom({ x: cx - (r.left + r.width / 2), y: cy - (r.top + r.height / 2), s: w / r.width });
  };

  // While zoomed: the page can't scroll, and a tap anywhere (or Esc, or turning the phone) goes back. The song is untouched.
  useEffect(() => {
    if (!zoomed) return;
    const back = () => setZoom(null);
    const key = (e: KeyboardEvent) => { if (e.key === "Escape") back(); };
    const html = document.documentElement, was = html.style.overflow;
    html.style.overflow = "hidden";
    const t = window.setTimeout(() => document.addEventListener("click", back), 0); // after the tap that zoomed in
    window.addEventListener("keydown", key);
    window.addEventListener("resize", back);
    return () => {
      window.clearTimeout(t);
      html.style.overflow = was;
      document.removeEventListener("click", back);
      window.removeEventListener("keydown", key);
      window.removeEventListener("resize", back);
    };
  }, [zoomed]);

  // The letter is as wide as the screen allows, but never taller than the screen minus what sits above and below it
  // (room for the buttons, the song and the page's padding), so everything shows without scrolling.
  const letter = <LetterPaper data={data} preview={preview} className="landscape:md:max-w-sm" />;
  return (
    <div className="mx-auto flex w-full max-w-md flex-col items-center gap-3 landscape:md:max-w-3xl landscape:md:flex-row landscape:md:items-end">
      {fit ? (
        <div ref={box} className={`relative z-10 w-full transition-transform duration-[400ms] ease-[cubic-bezier(.2,.8,.3,1)] motion-reduce:transition-none ${zoomed ? "cursor-zoom-out" : "cursor-zoom-in"}`}
          style={{ maxWidth: "max(12rem, calc((100dvh - 15rem) * 0.7557))", transform: zoom ? `translate(${zoom.x}px, ${zoom.y}px) scale(${zoom.s})` : undefined }}
          role="button" tabIndex={0} aria-label={zoomed ? "Shrink the letter" : "Zoom in on the letter"}
          onClick={() => { if (!zoomed) zoomIn(); }}
          onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); if (zoomed) setZoom(null); else zoomIn(); } }}>
          {letter}
        </div>
      ) : letter}
      {(song || children || actions) && (
        <div inert={zoomed} aria-hidden={zoomed || undefined}
          className={`w-full max-w-sm transition-opacity duration-300 landscape:md:flex-1 ${zoomed ? "pointer-events-none opacity-0" : ""}`}>
          {actions}
          {song && <SongBar key={`${song.id}-${song.start}-${song.end}`} song={song} autoPlay={autoPlay} className={`!bg-blush-500 mx-auto w-fit ${actions ? "mt-3" : ""}`} />}
          {children}
        </div>
      )}
    </div>
  );
}
