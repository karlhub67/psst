import { useEffect, useRef, useState } from "react";
import { loadMedia, type MediaInfo } from "../lib/media";
import { CloseIcon, MicIcon } from "./icons";

/** `url` is set for files that are still on the sender's device (the preview in the editor); gifts that were sent load their parts from the server. */
export type ViewMedia = MediaInfo & { url?: string };
export type ViewPage = { text: string; theme: number; media: ViewMedia[] };

// Page backgrounds (8 themes). Inline styles because the colors are picked at run time.
export const THEMES: { bg: string; fg: string; name: string }[] = [
  { bg: "linear-gradient(160deg,#d94f8d,#7f5fc4)", fg: "#fff", name: "Berry" },
  { bg: "linear-gradient(160deg,#ff9a76,#d94f8d)", fg: "#fff", name: "Sunset" },
  { bg: "linear-gradient(160deg,#7f5fc4,#3b2a3f)", fg: "#fff", name: "Night" },
  { bg: "linear-gradient(160deg,#f7b2cd,#cdb7f0)", fg: "#3b2a3f", name: "Cotton" },
  { bg: "linear-gradient(160deg,#fde7f0,#fff5f9)", fg: "#a52d68", name: "Blush" },
  { bg: "linear-gradient(160deg,#4cc9a7,#2f6f9f)", fg: "#fff", name: "Lagoon" },
  { bg: "linear-gradient(160deg,#ffd166,#ef476f)", fg: "#3b2a3f", name: "Mango" },
  { bg: "linear-gradient(160deg,#2b2d42,#8d99ae)", fg: "#fff", name: "Slate" },
];

function Media({ refId, m, near, many }: { refId: string; m: ViewMedia; near: boolean; many: boolean }) {
  const [url, setUrl] = useState(m.url ?? "");
  const [p, setP] = useState(0);
  const [err, setErr] = useState("");
  const [tries, setTries] = useState(0);
  useEffect(() => {
    if (url || !near) return;
    let off = false;
    setErr("");
    loadMedia(refId, m, (x) => { if (!off) setP(x); }).then((u) => { if (!off) setUrl(u); }).catch((e: Error) => { if (!off) setErr(e.message || "Couldn't load this."); });
    return () => { off = true; };
  }, [near, url, refId, m.id, tries]);

  if (!url) {
    return (
      <div className="grid h-40 w-full max-w-xs place-items-center rounded-3xl bg-white/15 text-sm backdrop-blur">
        {err ? <button type="button" className="rounded-full bg-white/25 px-4 py-2 font-semibold" onClick={() => setTries((t) => t + 1)}>Tap to retry</button>
          : <span aria-live="polite">{near ? `Loading… ${Math.round(p * 100)}%` : ""}</span>}
      </div>
    );
  }
  if (m.k === "image") return <img src={url} alt="" draggable={false} className={`w-auto max-w-full rounded-3xl object-contain shadow-2xl ${many ? "max-h-[26dvh]" : "max-h-[50dvh]"}`} />;
  if (m.k === "video") return <video src={url} controls playsInline preload="metadata" className={`w-auto max-w-full rounded-3xl bg-black shadow-2xl ${many ? "max-h-[28dvh]" : "max-h-[52dvh]"}`} />;
  return (
    <div className="flex w-full max-w-xs items-center gap-3 rounded-3xl bg-white/20 p-3 shadow-xl backdrop-blur">
      <span className="grid h-11 w-11 shrink-0 place-items-center rounded-full bg-white/30"><MicIcon className="h-6 w-6" /></span>
      <audio src={url} controls preload="metadata" className="h-10 min-w-0 flex-1" />
    </div>
  );
}

/**
 * The Ultimate Gift, read like Spotify Wrapped: one full-screen page at a time. Scrolling down snaps to the next page and loads it.
 * Photos, videos and voice notes download only when their page is on screen or next up.
 */
export default function UltimateViewer({ refId, title, intro, pages, onClose, closeLabel = "Close" }: {
  refId: string; title: string; intro?: string; pages: ViewPage[]; onClose?: () => void; closeLabel?: string;
}) {
  const root = useRef<HTMLDivElement>(null);
  const [active, setActive] = useState(0);
  const total = pages.length + 2; // intro + pages + ending

  useEffect(() => {
    const el = root.current;
    if (!el) return;
    const io = new IntersectionObserver((entries) => {
      for (const e of entries) if (e.isIntersecting) setActive(Number((e.target as HTMLElement).dataset.i));
    }, { root: el, threshold: 0.6 });
    el.querySelectorAll("[data-i]").forEach((n) => io.observe(n));
    return () => io.disconnect();
  }, [pages.length]);

  useEffect(() => { // lock the page behind
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => { document.body.style.overflow = prev; };
  }, []);

  const go = (i: number) => root.current?.querySelector(`[data-i="${i}"]`)?.scrollIntoView({ behavior: "smooth" });
  const slide = "relative flex h-dvh w-full snap-start snap-always flex-col items-center justify-center px-6 text-center";
  const theme = (i: number) => THEMES[((i % THEMES.length) + THEMES.length) % THEMES.length];

  return (
    <div className="fixed inset-0 z-[70] bg-ink" role="dialog" aria-modal="true" aria-label={title || "Ultimate Gift"}>
      <div className="pointer-events-none absolute inset-x-0 top-0 z-10 px-3 pt-[max(0.6rem,env(safe-area-inset-top))]">
        <div className="h-1.5 overflow-hidden rounded-full bg-black/25 shadow-sm" role="progressbar" aria-valuemin={1} aria-valuemax={total} aria-valuenow={active + 1} aria-label="Progress">
          <div className="h-full rounded-full bg-white transition-[width] duration-300" style={{ width: `${((active + 1) / total) * 100}%` }} />
        </div>
        <p className="mt-1 flex justify-end"><span className="rounded-full bg-black/30 px-2 py-0.5 text-[11px] font-semibold text-white">{active + 1} / {total}</span></p>
      </div>
      {onClose && (
        <button type="button" onClick={onClose} aria-label={closeLabel} className="absolute left-3 top-[max(2rem,calc(env(safe-area-inset-top)+1.4rem))] z-20 grid h-10 w-10 place-items-center rounded-full bg-black/35 text-white backdrop-blur">
          <CloseIcon className="h-5 w-5" />
        </button>
      )}

      <div ref={root} className="h-dvh snap-y snap-mandatory overflow-y-auto overscroll-contain scroll-smooth" tabIndex={0}>
        <section data-i={0} className={slide} style={{ background: theme(0).bg, color: theme(0).fg }}>
          <div className={`transition-all duration-700 ${active === 0 ? "translate-y-0 opacity-100" : "translate-y-6 opacity-0"}`}>
            <p className="text-sm font-semibold uppercase tracking-widest opacity-80">An Ultimate Gift</p>
            <h2 className="mt-4 font-display text-4xl leading-tight">{title || "Something special for you"}</h2>
            {intro && <p className="mx-auto mt-4 max-w-sm whitespace-pre-wrap font-script text-lg opacity-95">{intro}</p>}
            <p className="mt-6 text-xs opacity-80">{pages.length} {pages.length === 1 ? "page" : "pages"}</p>
          </div>
          <button type="button" onClick={() => go(1)} className="a-float absolute bottom-[max(1.5rem,env(safe-area-inset-bottom))] rounded-full bg-white/25 px-5 py-2 text-sm font-semibold backdrop-blur">Scroll down ↓</button>
        </section>

        {pages.map((pg, idx) => {
          const i = idx + 1;
          const t = theme(pg.theme);
          const near = Math.abs(active - i) <= 1; // this page, the one before and the one after
          const on = active === i;
          const many = pg.media.length > 1;
          return (
            <section key={i} data-i={i} className={slide} style={{ background: t.bg, color: t.fg }}>
              <div className={`flex max-h-full w-full max-w-md flex-col items-center gap-4 overflow-y-auto py-16 transition-all duration-700 ${on ? "translate-y-0 opacity-100" : "translate-y-8 opacity-0"}`}>
                {pg.media.map((m) => <Media key={m.id} refId={refId} m={m} near={near} many={many} />)}
                {pg.text && <p className={`whitespace-pre-wrap font-display leading-snug ${pg.text.length > 260 ? "text-lg" : pg.text.length > 110 ? "text-2xl" : "text-3xl"}`}>{pg.text}</p>}
              </div>
              {i < total - 1 && on && <span aria-hidden="true" className="a-float absolute bottom-[max(1rem,env(safe-area-inset-bottom))] text-xs font-semibold opacity-70">↓</span>}
            </section>
          );
        })}

        <section data-i={total - 1} className={slide} style={{ background: theme(pages.length + 1).bg, color: theme(pages.length + 1).fg }}>
          <div className={`transition-all duration-700 ${active === total - 1 ? "translate-y-0 opacity-100" : "translate-y-6 opacity-0"}`}>
            <p className="font-display text-4xl">That's everything</p>
            <p className="mt-3 text-sm opacity-85">Made with love on Psst!</p>
            <div className="mt-6 flex flex-col items-center gap-3">
              <button type="button" onClick={() => go(0)} className="rounded-full bg-white/25 px-6 py-2.5 text-sm font-semibold backdrop-blur">Watch again</button>
              {onClose && <button type="button" onClick={onClose} className="rounded-full bg-white px-6 py-2.5 text-sm font-semibold text-blush-700">{closeLabel}</button>}
            </div>
          </div>
        </section>
      </div>
    </div>
  );
}
