import { useEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { loadMedia, type MediaInfo } from "../lib/media";
import { DEFAULT_END_TEXT, DEFAULT_END_TITLE, type LayoutId } from "../lib/ultimate";
import { CloseIcon, MicIcon } from "./icons";
import SongBar, { type SongClip } from "./Song";

/** `url` is set for files that are still on the sender's device (the preview in the editor); gifts that were sent load their parts from the server. */
export type ViewMedia = MediaInfo & { url?: string };
export type ViewPage = { text: string; theme: number; layout?: string; media: ViewMedia[] };

// Page backgrounds (12 themes). Inline styles because the colors are picked at run time.
export const THEMES: { bg: string; fg: string; name: string }[] = [
  { bg: "linear-gradient(160deg,#d94f8d,#7f5fc4)", fg: "#fff", name: "Berry" },
  { bg: "linear-gradient(160deg,#ff9a76,#d94f8d)", fg: "#fff", name: "Sunset" },
  { bg: "linear-gradient(160deg,#7f5fc4,#3b2a3f)", fg: "#fff", name: "Night" },
  { bg: "linear-gradient(160deg,#f7b2cd,#cdb7f0)", fg: "#3b2a3f", name: "Cotton" },
  { bg: "linear-gradient(160deg,#fde7f0,#fff5f9)", fg: "#a52d68", name: "Blush" },
  { bg: "linear-gradient(160deg,#4cc9a7,#2f6f9f)", fg: "#fff", name: "Lagoon" },
  { bg: "linear-gradient(160deg,#ffd166,#ef476f)", fg: "#3b2a3f", name: "Mango" },
  { bg: "linear-gradient(160deg,#2b2d42,#8d99ae)", fg: "#fff", name: "Slate" },
  { bg: "linear-gradient(180deg,#161616,#050505)", fg: "#fff", name: "Noir" },
  { bg: "linear-gradient(160deg,#f9d5d3,#e8a0a8)", fg: "#5a2a3a", name: "Rose" },
  { bg: "linear-gradient(160deg,#0f2027,#2c5364)", fg: "#fff", name: "Ocean" },
  { bg: "linear-gradient(160deg,#e0c3fc,#8ec5fc)", fg: "#3b2a3f", name: "Lavender" },
];
export const theme = (i: number) => THEMES[((i % THEMES.length) + THEMES.length) % THEMES.length];

const SHOW_GAP = 700; // ms between one photo / video / voice note fading in and the next

const reducedMotion = () => typeof window !== "undefined" && !!window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;

/** Fades (and lifts) its content in when `on` turns true, after `i` steps. Switches off at once when the page is left, so it plays again next time. */
function Reveal({ on, i, className = "", style, children }: { on: boolean; i: number; className?: string; style?: CSSProperties; children: ReactNode }) {
  const delay = reducedMotion() ? 0 : 250 + i * SHOW_GAP;
  return (
    <div className={className} style={{
      ...style, opacity: on ? 1 : 0, transform: on ? "none" : "translateY(18px) scale(.96)",
      transition: on ? "opacity .9s ease, transform .9s cubic-bezier(.2,.8,.3,1)" : "none", transitionDelay: on ? `${delay}ms` : "0ms",
    }}>{children}</div>
  );
}

/** Types its text out letter by letter once `run` is true (after `delay` ms). The full text is always in place, so nothing jumps around. */
function Typewriter({ text, run, delay, className = "", style }: { text: string; run: boolean; delay: number; className?: string; style?: CSSProperties }) {
  const chars = useMemo(() => Array.from(text), [text]);
  const [n, setN] = useState(0);
  useEffect(() => {
    if (!run) { setN(0); return; }
    if (reducedMotion()) { setN(chars.length); return; }
    let i = 0, t = 0;
    const step = Math.max(1, Math.ceil(chars.length / 140)); // long texts take a few seconds at most
    const tick = () => { i = Math.min(chars.length, i + step); setN(i); if (i < chars.length) t = window.setTimeout(tick, 34); };
    t = window.setTimeout(tick, delay);
    return () => window.clearTimeout(t);
  }, [run, chars, delay]);
  return (
    <p className={className} style={style} aria-label={text}>
      <span aria-hidden="true">{chars.slice(0, n).join("")}</span><span aria-hidden="true" className="opacity-0">{chars.slice(n).join("")}</span>
    </p>
  );
}

function useMediaUrl(refId: string, m: ViewMedia, near: boolean) {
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
  return { url, p, err, retry: () => setTries((t) => t + 1) };
}

type Sound = { onPlay: (id: string) => void; onStop: (id: string) => void };

/** A photo or a video, filling the box it is put in (`fill`) or shown at its own shape inside it (`natural`). */
function Visual({ refId, m, near, active, mode, className = "", sound }: { refId: string; m: ViewMedia; near: boolean; active: boolean; mode: "fill" | "natural"; className?: string; sound: Sound }) {
  const { url, p, err, retry } = useMediaUrl(refId, m, near);
  const video = useRef<HTMLVideoElement>(null);
  useEffect(() => { if (!active) video.current?.pause(); }, [active]); // swiping away stops the video, so only the song goes on
  const size: CSSProperties = mode === "natural" ? { maxHeight: "100cqh", maxWidth: "100cqw" } : {};
  if (!url) {
    return (
      <div className={`grid place-items-center bg-white/15 text-xs ${mode === "fill" ? "h-full w-full" : "h-40 w-40"} ${className}`}>
        {err ? <button type="button" className="rounded-full bg-white/25 px-3 py-1.5 font-semibold" onClick={retry}>Tap to retry</button>
          : <span aria-live="polite">{near ? `${Math.round(p * 100)}%` : ""}</span>}
      </div>
    );
  }
  if (m.k === "video") {
    return <video ref={video} src={url} controls playsInline preload="metadata" onPlay={() => sound.onPlay(m.id)} onPause={() => sound.onStop(m.id)} onEnded={() => sound.onStop(m.id)}
      className={`bg-black ${mode === "fill" ? "h-full w-full object-contain" : ""} ${className}`} style={size} />;
  }
  return <img src={url} alt="" draggable={false} className={`${mode === "fill" ? "h-full w-full object-cover" : "object-contain"} ${className}`} style={size} />;
}

function Voice({ refId, m, near, active, sound }: { refId: string; m: ViewMedia; near: boolean; active: boolean; sound: Sound }) {
  const { url, p, err, retry } = useMediaUrl(refId, m, near);
  const audio = useRef<HTMLAudioElement>(null);
  useEffect(() => { if (!active) audio.current?.pause(); }, [active]);
  return (
    <div className="flex h-14 w-full shrink-0 items-center gap-3 rounded-full bg-white/20 px-2 shadow-xl backdrop-blur">
      <span className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-white/30"><MicIcon className="h-5 w-5" /></span>
      {url
        ? <audio ref={audio} src={url} controls preload="metadata" onPlay={() => sound.onPlay(m.id)} onPause={() => sound.onStop(m.id)} onEnded={() => sound.onStop(m.id)} className="h-10 min-w-0 flex-1" />
        : err ? <button type="button" className="flex-1 text-left text-xs font-semibold" onClick={retry}>Tap to retry</button>
        : <span className="flex-1 text-xs" aria-live="polite">{near ? `Loading… ${Math.round(p * 100)}%` : "Voice note"}</span>}
    </div>
  );
}

const ROT = [-3, 2.5, -2, 3];

/** The photos and videos of one page, arranged in the chosen style inside a box that is never bigger than the screen. Nothing here scrolls. */
function Arrange({ layout, items, wrap, visual }: {
  layout: LayoutId; items: ViewMedia[];
  wrap: (i: number, node: ReactNode, className?: string, style?: CSSProperties) => ReactNode;
  visual: (m: ViewMedia, mode: "fill" | "natural", className?: string) => ReactNode;
}) {
  const n = items.length;

  if (layout === "polaroid") {
    const overlap = 0.16;
    const h = `min(calc(100cqh / ${n - overlap * (n - 1)}), 100cqw)`; // frame height: the stack fits the box, and a frame never gets wider than it
    return (
      <div className="flex h-full w-full flex-col justify-center">
        {items.map((m, i) => wrap(i,
          <div style={{ height: "100%", aspectRatio: "0.86", transform: `rotate(${ROT[i % 4]}deg)`, background: "#f6f5f0", padding: "6% 6% 0", display: "flex", flexDirection: "column", boxShadow: "0 10px 24px rgba(0,0,0,.45)" }}>
            <div className="min-h-0 overflow-hidden bg-black" style={{ flex: "0 0 72%" }}>{visual(m, "fill")}</div>
          </div>, "shrink-0",
          { height: h, marginTop: i ? `calc(${h} * -${overlap})` : 0, alignSelf: n === 1 ? "center" : i % 2 ? "flex-end" : "flex-start", marginLeft: i % 2 ? 0 : "4cqw", marginRight: i % 2 ? "4cqw" : 0, zIndex: i }))}
      </div>
    );
  }

  if (layout === "booth") {
    const pad = "3cqmin", gap = "2cqmin", cap = "9cqmin";
    const p = `min(calc((100cqh - ${cap} - 2 * ${pad} - ${n - 1} * ${gap}) / ${n}), 70cqw)`;
    return (
      <div className="flex h-full w-full items-center justify-center">
        <div style={{ width: `calc(${p} + 2 * ${pad})`, padding: pad, background: "#fbf7ee", display: "flex", flexDirection: "column", alignItems: "center", gap, transform: "rotate(-1.5deg)", boxShadow: "0 12px 28px rgba(0,0,0,.35)" }}>
          {items.map((m, i) => wrap(i, <div style={{ width: p, height: p }} className="overflow-hidden bg-black">{visual(m, "fill")}</div>, "shrink-0"))}
          <div style={{ height: cap }} className="grid place-items-center text-[2.6cqmin] font-bold tracking-[0.35em] text-neutral-500">PHOTO BOOTH ♥</div>
        </div>
      </div>
    );
  }

  if (layout === "romantic") {
    const heart = (m: ViewMedia, i: number, size: string) => wrap(i,
      <div style={{ width: size, height: size, position: "relative", filter: "drop-shadow(0 8px 12px rgba(120,20,60,.35))" }}>
        <div style={{ position: "absolute", inset: 0, background: "#fff", clipPath: "url(#psst-heart)", WebkitClipPath: "url(#psst-heart)" }} />
        <div style={{ position: "absolute", inset: "4%", clipPath: "url(#psst-heart)", WebkitClipPath: "url(#psst-heart)", overflow: "hidden", background: "#000" }}>{visual(m, "fill")}</div>
      </div>, "shrink-0");
    return (
      <div className="relative h-full w-full">
        <span aria-hidden="true" className="a-float absolute left-[6%] top-[6%] text-2xl text-white/80">♥</span>
        <span aria-hidden="true" className="a-float absolute bottom-[8%] right-[8%] text-3xl text-white/70" style={{ animationDelay: "1.2s" }}>♥</span>
        <span aria-hidden="true" className="a-float absolute right-[14%] top-[30%] text-lg text-white/60" style={{ animationDelay: "2.4s" }}>♥</span>
        {n === 1 && <div className="flex h-full w-full items-center justify-center">{heart(items[0], 0, "min(92cqw, 92cqh)")}</div>}
        {n === 2 && <div className="flex h-full w-full flex-col justify-around">{items.map((m, i) => <div key={m.id} className="flex" style={{ justifyContent: i ? "flex-end" : "flex-start" }}>{heart(m, i, "min(66cqw, 46cqh)")}</div>)}</div>}
        {n === 3 && <div className="grid h-full w-full grid-cols-2 grid-rows-2 place-items-center">
          <div className="col-span-2 grid place-items-center">{heart(items[0], 0, "min(62cqw, 48cqh)")}</div>
          {items.slice(1).map((m, i) => <div key={m.id} className="grid place-items-center">{heart(m, i + 1, "min(46cqw, 44cqh)")}</div>)}
        </div>}
        {n >= 4 && <div className="grid h-full w-full grid-cols-2 grid-rows-2 place-items-center">{items.map((m, i) => <div key={m.id} className="grid place-items-center">{heart(m, i, "min(47cqw, 47cqh)")}</div>)}</div>}
      </div>
    );
  }

  if (layout === "scrapbook") {
    const card = (m: ViewMedia, i: number, size?: CSSProperties) => wrap(i,
      <div style={{ position: "relative", height: "100%", width: "100%", background: "#fff", padding: "3%", transform: `rotate(${ROT[i % 4] * 1.4}deg)`, boxShadow: "0 8px 18px rgba(0,0,0,.35)" }}>
        <span aria-hidden="true" style={{ position: "absolute", top: "-3%", left: "38%", width: "24%", height: "6%", background: "rgba(255,214,102,.85)", transform: "rotate(-4deg)" }} />
        <div className="h-full w-full overflow-hidden bg-black">{visual(m, "fill")}</div>
      </div>, "min-h-0 min-w-0", size);
    if (n === 1) return <div className="flex h-full w-full items-center justify-center"><div style={{ width: "min(88cqw, 88cqh)", height: "min(88cqw, 88cqh)" }}>{card(items[0], 0, { width: "100%", height: "100%" })}</div></div>;
    if (n === 2) return <div className="flex h-full w-full flex-col justify-around px-[4cqw]">{items.map((m, i) => <div key={m.id} style={{ height: "46%", width: "70%", alignSelf: i ? "flex-end" : "flex-start" }}>{card(m, i, { width: "100%", height: "100%" })}</div>)}</div>;
    return <div className="grid h-full w-full grid-cols-2 grid-rows-2 gap-[4cqw] p-[3cqw]">{items.map((m, i) => card(m, i, { width: "100%", height: "100%" }))}</div>;
  }

  // classic
  if (n === 1) return <div className="flex h-full w-full items-center justify-center">{wrap(0, visual(items[0], "natural", "rounded-3xl shadow-2xl"), "flex")}</div>;
  const tile = (m: ViewMedia, i: number, extra = "") => wrap(i, <div className="h-full w-full overflow-hidden rounded-2xl shadow-xl">{visual(m, "fill")}</div>, `min-h-0 min-w-0 ${extra}`, { width: "100%", height: "100%" });
  if (n === 2) return <div className="grid h-full w-full grid-rows-2 gap-3">{items.map((m, i) => tile(m, i))}</div>;
  if (n === 3) return <div className="grid h-full w-full grid-cols-2 gap-3" style={{ gridTemplateRows: "1.25fr 1fr" }}>{items.map((m, i) => tile(m, i, i === 0 ? "col-span-2" : ""))}</div>;
  return <div className="grid h-full w-full grid-cols-2 grid-rows-2 gap-3">{items.map((m, i) => tile(m, i))}</div>;
}

const textSize = (len: number, withMedia: boolean) => (withMedia
  ? len > 360 ? 12 : len > 240 ? 13 : len > 140 ? 15 : len > 70 ? 18 : 22
  : len > 420 ? 16 : len > 260 ? 19 : len > 110 ? 25 : 31);

/**
 * The Ultimate Gift, read like Spotify Wrapped: one full-screen page at a time. Scrolling down snaps to the next page and loads it.
 * Every page fits the screen (no scrolling inside a page). A page's photos, videos and voice notes fade in one by one, then its words type out.
 * The song (if any) plays on top; it pauses while a video or voice note plays and carries on afterwards.
 */
export default function UltimateViewer({ refId, title, intro, pages, coverTheme = 0, endTitle, endText, endTheme = 3, song, onClose, closeLabel = "Close" }: {
  refId: string; title: string; intro?: string; pages: ViewPage[]; coverTheme?: number; endTitle?: string; endText?: string; endTheme?: number;
  song?: SongClip | null; onClose?: () => void; closeLabel?: string;
}) {
  const root = useRef<HTMLDivElement>(null);
  const [active, setActive] = useState(0);
  const [playing, setPlaying] = useState<string[]>([]);
  const total = pages.length + 2; // cover + pages + ending
  const sound: Sound = {
    onPlay: (id) => setPlaying((p) => (p.includes(id) ? p : [...p, id])),
    onStop: (id) => setPlaying((p) => p.filter((x) => x !== id)),
  };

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
  const slide = "relative flex h-dvh w-full snap-start snap-always flex-col items-center justify-center overflow-hidden text-center";
  const pad = { paddingTop: "calc(env(safe-area-inset-top) + 5.25rem)", paddingBottom: "calc(env(safe-area-inset-bottom) + 2.25rem)" };
  const cover = theme(coverTheme), end = theme(endTheme);

  return (
    <div className="fixed inset-0 z-[70] bg-ink" role="dialog" aria-modal="true" aria-label={title || "Ultimate Gift"}>
      <svg width="0" height="0" aria-hidden="true" className="absolute"><defs><clipPath id="psst-heart" clipPathUnits="objectBoundingBox"><path d="M0.5,0.96 C0.1,0.64 0,0.46 0,0.29 C0,0.12 0.12,0 0.27,0 C0.37,0 0.46,0.06 0.5,0.15 C0.54,0.06 0.63,0 0.73,0 C0.88,0 1,0.12 1,0.29 C1,0.46 0.9,0.64 0.5,0.96Z" /></clipPath></defs></svg>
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
      {song && (
        <div className="pointer-events-none absolute inset-x-14 top-[max(2rem,calc(env(safe-area-inset-top)+1.4rem))] z-20 flex justify-center">
          <div className="pointer-events-auto max-w-full"><SongBar key={`${song.id}-${song.start}-${song.end}`} song={song} autoPlay compact hold={playing.length > 0} /></div>
        </div>
      )}

      <div ref={root} className="h-dvh snap-y snap-mandatory overflow-y-auto overscroll-contain scroll-smooth" tabIndex={0}>
        <section data-i={0} className={`${slide} px-6`} style={{ background: cover.bg, color: cover.fg }}>
          <div className="max-w-sm">
            <Reveal on={active === 0} i={0}><p className="text-sm font-semibold uppercase tracking-widest opacity-80">An Ultimate Gift</p></Reveal>
            <Reveal on={active === 0} i={1}><h2 className="mt-4 break-words font-display text-4xl leading-tight">{title || "Something special for you"}</h2></Reveal>
            {intro && <Typewriter text={intro} run={active === 0} delay={1900} className="mx-auto mt-4 whitespace-pre-wrap break-words font-script text-lg opacity-95" />}
            <Reveal on={active === 0} i={2}><p className="mt-6 text-xs opacity-80">{pages.length} {pages.length === 1 ? "page" : "pages"}</p></Reveal>
          </div>
          <button type="button" onClick={() => go(1)} className="a-float absolute bottom-[max(1.5rem,env(safe-area-inset-bottom))] rounded-full bg-white/25 px-5 py-2 text-sm font-semibold backdrop-blur">Scroll down ↓</button>
        </section>

        {pages.map((pg, idx) => {
          const i = idx + 1;
          const t = theme(pg.theme);
          const near = Math.abs(active - i) <= 1; // this page, the one before and the one after
          const on = active === i;
          const visuals = pg.media.filter((m) => m.k !== "audio");
          const voices = pg.media.filter((m) => m.k === "audio");
          const layout = (["polaroid", "booth", "romantic", "scrapbook"].includes(pg.layout ?? "") ? pg.layout : "classic") as LayoutId;
          const wrap = (k: number, node: ReactNode, className = "", style?: CSSProperties) => <Reveal key={k} on={on} i={k} className={className} style={style}>{node}</Reveal>;
          const visual = (m: ViewMedia, mode: "fill" | "natural", className = "") => <Visual refId={refId} m={m} near={near} active={on} mode={mode} className={className} sound={sound} />;
          const typeAt = (visuals.length + voices.length) * SHOW_GAP + 500;
          return (
            <section key={i} data-i={i} className={`${slide} px-5`} style={{ background: t.bg, color: t.fg }}>
              <div className="flex h-full w-full max-w-md flex-col items-center gap-3" style={pad}>
                {visuals.length > 0 && (
                  <div className="relative min-h-0 w-full flex-1" style={{ containerType: "size" }}>
                    <Arrange layout={layout} items={visuals} wrap={wrap} visual={visual} />
                  </div>
                )}
                {voices.map((m, k) => (
                  <Reveal key={m.id} on={on} i={visuals.length + k} className="w-full shrink-0"><Voice refId={refId} m={m} near={near} active={on} sound={sound} /></Reveal>
                ))}
                {pg.text && (
                  <div className={`flex shrink-0 items-center overflow-hidden ${visuals.length ? "max-h-[30%]" : "min-h-0 flex-1"}`}>
                    <Typewriter text={pg.text} run={on} delay={typeAt} className="whitespace-pre-wrap break-words font-display leading-snug" style={{ fontSize: textSize(pg.text.length, pg.media.length > 0) }} />
                  </div>
                )}
              </div>
              {i < total - 1 && on && <span aria-hidden="true" className="a-float absolute bottom-[max(0.6rem,env(safe-area-inset-bottom))] text-xs font-semibold opacity-70">↓</span>}
            </section>
          );
        })}

        <section data-i={total - 1} className={`${slide} px-6`} style={{ background: end.bg, color: end.fg }}>
          <div className="max-w-sm">
            <Reveal on={active === total - 1} i={0}><p className="break-words font-display text-4xl">{endTitle?.trim() || DEFAULT_END_TITLE}</p></Reveal>
            <Typewriter text={endText?.trim() || DEFAULT_END_TEXT} run={active === total - 1} delay={900} className="mt-3 whitespace-pre-wrap break-words text-sm opacity-90" />
            <Reveal on={active === total - 1} i={3} className="mt-6 flex flex-col items-center gap-3">
              <button type="button" onClick={() => go(0)} className="rounded-full bg-white/25 px-6 py-2.5 text-sm font-semibold backdrop-blur">Watch again</button>
              {onClose && <button type="button" onClick={onClose} className="rounded-full bg-white px-6 py-2.5 text-sm font-semibold text-blush-700">{closeLabel}</button>}
            </Reveal>
          </div>
        </section>
      </div>
    </div>
  );
}
