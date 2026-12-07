import { useEffect, useRef, useState } from "react";
import { fmtTime } from "../lib/validate";
import { MusicIcon, PauseIcon, PlayIcon } from "./icons";

export type SongClip = { id: string; start: number; end: number; title: string };

type Controller = { play(): void; pause(): void; seek(s: number): void; destroy(): void; addListener(ev: string, cb: (e: { data: { position: number; isPaused: boolean; duration: number } }) => void): void };
type Api = { createController(el: HTMLElement, opts: { uri: string; width: number | string; height: number | string }, cb: (c: Controller) => void): void };

let apiReady: Promise<Api> | null = null;
function spotifyApi(): Promise<Api> {
  if (!apiReady) {
    apiReady = new Promise((resolve, reject) => {
      (window as unknown as { onSpotifyIframeApiReady: (a: Api) => void }).onSpotifyIframeApiReady = resolve;
      const s = document.createElement("script");
      s.src = "https://open.spotify.com/embed/iframe-api/v1";
      s.async = true;
      s.onerror = () => { apiReady = null; reject(new Error("blocked")); };
      document.body.appendChild(s);
    });
  }
  return apiReady;
}

/** Plays only the chosen part of a song. The hidden Spotify player starts at `start` and is paused at `end`. */
function useClip(song: SongClip) {
  const host = useRef<HTMLDivElement>(null);
  const ctl = useRef<Controller | null>(null);
  const seeked = useRef(false);
  const [playing, setPlaying] = useState(false);
  const [pos, setPos] = useState(song.start);
  const [ready, setReady] = useState(false);
  useEffect(() => {
    let off = false;
    const el = document.createElement("div");
    host.current?.appendChild(el);
    spotifyApi().then((api) => {
      if (off) return;
      api.createController(el, { uri: `spotify:track:${song.id}`, width: 300, height: 80 }, (c) => {
        if (off) { c.destroy(); return; }
        ctl.current = c; setReady(true);
        c.addListener("playback_update", (e) => {
          const p = e.data.position / 1000;
          if (!e.data.isPaused && !seeked.current && p < song.start - 1) { seeked.current = true; c.seek(song.start); return; }
          if (!e.data.isPaused && p >= song.start - 1) seeked.current = true;
          setPlaying(!e.data.isPaused);
          if (p >= song.start - 1) setPos(Math.min(p, song.end));
          if (!e.data.isPaused && p >= song.end) { c.pause(); c.seek(song.start); seeked.current = false; setPos(song.start); setPlaying(false); }
        });
      });
    }).catch(() => undefined);
    return () => { off = true; try { ctl.current?.destroy(); } catch { /* already gone */ } ctl.current = null; };
  }, [song.id, song.start, song.end]);
  const toggle = () => {
    const c = ctl.current;
    if (!c) return;
    if (playing) { c.pause(); return; }
    seeked.current = false;
    c.play();
  };
  return { host, ready, playing, pos, toggle };
}

const WAVE = "M0 12 Q4 2 8 12 T16 12 T24 12 T32 12 T40 12 T48 12 T56 12 T64 12 T72 12 T80 12 T88 12 T96 12";

/** The song card: a small "Spotify" link on top, then the music ribbon (note icon, wave, play button) and a thin progress line. */
export default function SongBar({ song, className = "" }: { song: SongClip; className?: string }) {
  const { host, ready, playing, pos, toggle } = useClip(song);
  const frac = Math.max(0, Math.min(1, (pos - song.start) / Math.max(1, song.end - song.start)));
  return (
    <div className={`w-full ${className}`}>
      <div className="mb-1.5 flex justify-end">
        <a href={`https://open.spotify.com/track/${song.id}`} target="_blank" rel="noopener noreferrer"
          className="press inline-flex min-h-9 items-center gap-1.5 rounded-full border border-blush-300 bg-white/80 px-3 text-xs font-bold text-blush-700 hover:bg-blush-100">
          <MusicIcon className="h-4 w-4" />Spotify
        </a>
      </div>
      <div className="rounded-full border-2 border-blush-300 bg-gradient-to-r from-blush-100 via-blush-50 to-lilac-100 p-1.5 shadow-md shadow-blush-300/30">
        <div className="flex items-center gap-2">
          <span className="grid h-12 w-12 shrink-0 place-items-center rounded-2xl border-2 border-blush-300 bg-blush-100 text-blush-500"><MusicIcon className="h-6 w-6" /></span>
          <div className="min-w-0 flex-1">
            <p className="truncate text-xs font-bold text-ink/80">{song.title || "Our song"}</p>
            <svg viewBox="0 0 96 24" preserveAspectRatio="none" className="mt-0.5 h-5 w-full text-blush-500" aria-hidden="true">
              <path d={WAVE} fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" className={playing ? "u-wave" : ""} />
            </svg>
          </div>
          <button type="button" onClick={toggle} disabled={!ready} aria-label={playing ? "Pause" : "Play the song"}
            className="press grid h-12 w-12 shrink-0 place-items-center rounded-full bg-blush-500 text-white shadow-md shadow-blush-500/40 disabled:opacity-50">
            {playing ? <PauseIcon className="h-6 w-6" /> : <PlayIcon className="h-6 w-6" />}
          </button>
        </div>
      </div>
      <div className="mx-4 mt-1.5 h-1 overflow-hidden rounded-full bg-blush-100"><div className="h-full rounded-full bg-blush-500 transition-[width] duration-300" style={{ width: `${frac * 100}%` }} /></div>
      <p className="mt-1 text-center text-[11px] text-ink/50">{fmtTime(song.start)} – {fmtTime(song.end)}</p>
      {/* The player itself stays out of sight; it only makes the sound. */}
      <div ref={host} aria-hidden="true" className="pointer-events-none fixed -left-[400px] top-0 h-20 w-[300px] overflow-hidden opacity-0" />
    </div>
  );
}
