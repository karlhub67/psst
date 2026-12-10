import { useEffect, useRef, useState } from "react";
import { clipProgress, clipStep, msUntilEnd, needSeekOnPlay } from "../lib/clip";
import { fmtTime } from "../lib/validate";
import { MusicIcon, PauseIcon, PlayIcon } from "./icons";

export type SongClip = { id: string; start: number; end: number; title: string; cover?: string; src?: "youtube" };

type PlaybackData = { position: number; isPaused: boolean; duration: number };
type Controller = { play(): void; pause(): void; restart?(): void; seek(s: number): void; destroy(): void; addListener(ev: string, cb: (e: { data: PlaybackData }) => void): void };
type Api = { createController(el: HTMLElement, opts: { uri: string; width: number | string; height: number | string; startAt?: number }, cb: (c: Controller) => void): void };

let apiReady: Promise<Api> | null = null;
/** Loads Spotify's iFrame API once. Call it early (like inside the tap that opens a gift) so the player is ready sooner. */
export function spotifyApi(): Promise<Api> {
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

/**
 * Plays only the chosen part of a song (seconds `start` to `end`), with a hidden Spotify player.
 *  - Every Play starts over (restart), then jumps to `start`. (The embed remembers where it stopped, which is how the old version
 *    carried on from the end of the song. See lib/clip.ts.)
 *  - It stops at `end` three ways: from Spotify's position updates, from a timer started when Play is pressed (this one does not
 *    depend on anything Spotify reports), and when it stops it DESTROYS the player, so the audio cannot go on even if Spotify
 *    ignores pause(). The next Play builds a fresh player.
 *  - autoPlay: tries to start by itself as soon as the player is ready. If the browser blocks that, `blocked` turns on and the
 *    card shows a "Tap to play song" button.
 *  - Add ?songdebug=1 to the address to see what Spotify reports under the player.
 */
function useClip(song: SongClip, autoPlay: boolean, enabled = true) {
  const host = useRef<HTMLDivElement>(null);
  const ctl = useRef<Controller | null>(null);
  const needSeek = useRef(true);
  const lastSeek = useRef(0);
  const lastPos = useRef<number | null>(null);
  const started = useRef(false);
  const endTimer = useRef(0);
  const hardStop = useRef(0);
  const seekTimers = useRef<number[]>([]);
  const beginRef = useRef<(c: Controller) => void>(() => undefined);
  const stopRef = useRef<() => void>(() => undefined);
  const [gen, setGen] = useState(0); // bumped when a clip ends: that destroys the player and builds a fresh one
  const [playing, setPlaying] = useState(false);
  const [pos, setPos] = useState(song.start);
  const [ready, setReady] = useState(false);
  const [blocked, setBlocked] = useState(false);
  const [preview, setPreview] = useState(false);
  const preferPreview = useRef(false); // Spotify is giving a 30 s preview: positions don't match the song, so don't keep jumping around
  const [dbg, setDbg] = useState("");
  const debug = typeof window !== "undefined" && /songdebug/.test(window.location.search);
  useEffect(() => {
    if (!enabled) return;
    let off = false;
    const clip = { start: song.start, end: song.end };
    const el = document.createElement("div");
    host.current?.appendChild(el);
    needSeek.current = true; started.current = false; lastPos.current = null;
    setReady(false); setPlaying(false); setPos(song.start);
    const note = (t: string) => { if (debug) setDbg(t); };
    const stop = () => {
      window.clearTimeout(endTimer.current); window.clearTimeout(hardStop.current);
      try { ctl.current?.pause(); } catch { /* may not exist for tracks: destroying the player below is what really stops it */ }
      setPlaying(false); setPos(song.start);
      if (!off) setGen((g) => g + 1); // cleanup below destroys this player
    };
    stopRef.current = stop;
    // Backup that doesn't depend on Spotify: stop after the clip's length (plus a few seconds for loading and the jump to the start).
    const armHard = (ms: number) => { window.clearTimeout(hardStop.current); hardStop.current = window.setTimeout(stop, ms + 4000); };
    const begin = (c: Controller) => {
      needSeek.current = needSeekOnPlay(clip, lastPos.current);
      try {
        if (needSeek.current) {
          armHard((song.end - song.start) * 1000);
          try { c.restart?.(); } catch { /* not supported: play() below still works */ }
        } else armHard(msUntilEnd(clip, lastPos.current ?? song.start));
        c.play();
        // Spotify can be slow to report positions (or skip reports while the page is in the background). Don't wait for them:
        // while we still haven't seen playback near the start, tell it to jump to the start a few more times.
        seekTimers.current.forEach((t) => window.clearTimeout(t));
        seekTimers.current = needSeek.current ? [700, 1600, 3000, 5000].map((ms) => window.setTimeout(() => {
          if (!off && needSeek.current && !preferPreview.current) { try { c.seek(song.start); } catch { /* ignore */ } }
        }, ms)) : [];
      } catch { setBlocked(true); }
    };
    beginRef.current = begin;
    spotifyApi().then((api) => {
      if (off) return;
      api.createController(el, { uri: `spotify:track:${song.id}`, width: 300, height: 80, startAt: song.start }, (c) => {
        if (off) { c.destroy(); return; }
        ctl.current = c; setReady(true);
        c.addListener("playback_update", (e) => {
          // Spotify reports milliseconds. (If a duration under ~25 minutes ever arrives in seconds, treat it as seconds.)
          const k = e.data.duration > 0 && e.data.duration < 1500 ? 1 : 1000;
          const ev = { position: e.data.position / k, paused: e.data.isPaused, duration: e.data.duration / k };
          const step = clipStep(clip, { needSeek: needSeek.current }, ev);
          note(`${ev.paused ? "paused" : "playing"} ${ev.position.toFixed(1)}s of ${ev.duration.toFixed(0)}s | clip ${song.start}-${song.end} | ${step.action}${step.preview ? " | PREVIEW" : ""}`);
          needSeek.current = step.needSeek;
          preferPreview.current = step.preview && song.start >= ev.duration - 1;
          setPreview(step.preview);
          if (ev.paused) { setPlaying(false); if (ev.position >= song.start && ev.position < song.end) lastPos.current = ev.position; return; } // (the backup timer keeps running: Spotify sends pauses while loading)
          started.current = true; setBlocked(false);
          if (step.action === "seek") {
            if (Date.now() - lastSeek.current > 1200) { lastSeek.current = Date.now(); try { c.seek(song.start); } catch { /* ignore */ } }
            return;
          }
          if (step.action === "stop") { stop(); return; }
          setPlaying(true); lastPos.current = ev.position;
          setPos(Math.min(Math.max(ev.position, song.start), song.end));
          window.clearTimeout(endTimer.current);
          endTimer.current = window.setTimeout(stop, msUntilEnd(clip, ev.position) + 150);
        });
        if (autoPlay && gen === 0) {
          // The embed's own iframe may still be loading when the controller exists, so try again when it says it is ready.
          c.addListener("ready", () => { if (!off && !started.current) begin(c); });
          begin(c);
          // No playback after a few seconds means the browser refused to autoplay: show the "Tap to play song" button.
          window.setTimeout(() => { if (!off && !started.current) setBlocked(true); }, 4000);
        }
      });
    }).catch(() => { if (autoPlay) setBlocked(true); });
    return () => {
      off = true; window.clearTimeout(endTimer.current); window.clearTimeout(hardStop.current);
      seekTimers.current.forEach((t) => window.clearTimeout(t)); seekTimers.current = [];
      try { ctl.current?.destroy(); } catch { /* already gone */ }
      ctl.current = null; el.remove(); // removing the player's frame ends any sound it was making
    };
  }, [song.id, song.start, song.end, autoPlay, gen, debug, enabled]);
  const toggle = () => {
    const c = ctl.current;
    if (!c) return;
    setBlocked(false);
    if (playing) {
      window.clearTimeout(endTimer.current); window.clearTimeout(hardStop.current);
      try { c.pause(); } catch { stopRef.current(); } // no pause() for this player: end the clip instead
      return;
    }
    beginRef.current(c);
  };
  return { host, ready, playing, pos, toggle, blocked, preview, dbg };
}

type YTPlayer = { playVideo(): void; pauseVideo(): void; seekTo(s: number, allowSeekAhead: boolean): void; getCurrentTime(): number; destroy(): void };
type YTApi = { Player: new (el: HTMLElement, opts: unknown) => YTPlayer };
let ytApiReady: Promise<YTApi> | null = null;
/** Loads YouTube's iFrame API once. */
export function youtubeApi(): Promise<YTApi> {
  if (!ytApiReady) {
    ytApiReady = new Promise((resolve, reject) => {
      const w = window as unknown as { YT?: YTApi; onYouTubeIframeAPIReady?: () => void };
      if (w.YT?.Player) { resolve(w.YT); return; }
      const prev = w.onYouTubeIframeAPIReady;
      w.onYouTubeIframeAPIReady = () => { prev?.(); resolve(w.YT as YTApi); };
      const sc = document.createElement("script");
      sc.src = "https://www.youtube.com/iframe_api";
      sc.async = true;
      sc.onerror = () => { ytApiReady = null; reject(new Error("blocked")); };
      document.body.appendChild(sc);
    });
  }
  return ytApiReady;
}

/**
 * Plays only the chosen part of a YouTube video (seconds `start` to `end`) with a hidden YouTube player.
 * Unlike Spotify's embed this needs no login: every Play jumps to `start` (or resumes if paused inside the clip), and a 4-times-a-second
 * check stops it at `end`. YouTube may show an ad before the video, which this page can't control.
 */
function useYouTubeClip(song: SongClip, autoPlay: boolean, enabled: boolean) {
  const host = useRef<HTMLDivElement>(null);
  const ctl = useRef<YTPlayer | null>(null);
  const [ready, setReady] = useState(false);
  const [playing, setPlaying] = useState(false);
  const [pos, setPos] = useState(song.start);
  const [blocked, setBlocked] = useState(false);
  useEffect(() => {
    if (!enabled) return;
    let off = false, poll = 0, began = false;
    const el = document.createElement("div");
    host.current?.appendChild(el);
    setReady(false); setPlaying(false); setPos(song.start); setBlocked(false);
    const stopPoll = () => { window.clearInterval(poll); poll = 0; };
    const finish = () => {
      stopPoll();
      try { ctl.current?.pauseVideo(); ctl.current?.seekTo(song.start, true); ctl.current?.pauseVideo(); } catch { /* ignore */ }
      setPlaying(false); setPos(song.start);
    };
    const startPoll = () => {
      stopPoll();
      poll = window.setInterval(() => {
        let t = 0;
        try { t = ctl.current?.getCurrentTime() ?? 0; } catch { return; }
        if (t >= song.end) { finish(); return; }
        if (t >= song.start) setPos(t);
      }, 250);
    };
    youtubeApi().then((api) => {
      if (off) return;
      const p: YTPlayer = new api.Player(el, {
        width: 200, height: 200, videoId: song.id,
        playerVars: { start: Math.floor(song.start), playsinline: 1, controls: 0, rel: 0, modestbranding: 1, disablekb: 1, fs: 0, iv_load_policy: 3 },
        events: {
          onReady: () => {
            if (off) return;
            ctl.current = p; setReady(true);
            if (autoPlay) {
              try { p.playVideo(); } catch { /* the Play button below still works */ }
              // Nothing playing after a few seconds means the browser refused to autoplay: show the "Tap to play song" button.
              window.setTimeout(() => { if (!off && !began) setBlocked(true); }, 4000);
            }
          },
          onStateChange: (e: { data: number }) => {
            if (off) return;
            if (e.data === 1) { began = true; setBlocked(false); setPlaying(true); startPoll(); }  // playing
            else if (e.data === 2) { setPlaying(false); stopPoll(); }                              // paused
            else if (e.data === 0) { finish(); }                                                  // ended
          },
        },
      });
    }).catch(() => { if (autoPlay) setBlocked(true); });
    return () => {
      off = true; stopPoll();
      try { ctl.current?.destroy(); } catch { /* already gone */ }
      ctl.current = null; el.remove();
    };
  }, [song.id, song.start, song.end, autoPlay, enabled]);
  const toggle = () => {
    const c = ctl.current;
    if (!c) return;
    setBlocked(false);
    try {
      if (playing) { c.pauseVideo(); return; }
      if (!(pos > song.start + 0.5 && pos < song.end - 1)) c.seekTo(song.start, true); // not paused inside the clip: begin at the start
      c.playVideo();
    } catch { setBlocked(true); }
  };
  return { host, ready, playing, pos, toggle, blocked, preview: false, dbg: "" };
}

const WAVE = "M0 12 Q4 2 8 12 T16 12 T24 12 T32 12 T40 12 T48 12 T56 12 T64 12 T72 12 T80 12 T88 12 T96 12";

/** The song card: a small "Spotify" link on top, then the music ribbon (note icon, wave, play button) and a thin progress line. */
export default function SongBar({ song, className = "", autoPlay = false, compact = false, hold = false }: { song: SongClip; className?: string; autoPlay?: boolean; compact?: boolean; hold?: boolean }) {
  const isYt = song.src === "youtube";
  const sp = useClip(song, autoPlay, !isYt);
  const yt = useYouTubeClip(song, autoPlay, isYt);
  const { host, ready, playing, pos, toggle, blocked, preview, dbg } = isYt ? yt : sp;
  const frac = clipProgress(song, pos);
  const cover = song.cover || (isYt ? `https://i.ytimg.com/vi/${song.id}/mqdefault.jpg` : undefined);
  const [coverBad, setCoverBad] = useState(false);

  // `hold` pauses the song while something else makes sound (a video or voice note in an Ultimate Gift) and carries on when it stops.
  const resume = useRef(false);
  const toggleRef = useRef(toggle);
  toggleRef.current = toggle;
  const playingRef = useRef(playing);
  playingRef.current = playing;
  useEffect(() => {
    if (hold) { if (playingRef.current) { resume.current = true; toggleRef.current(); } }
    else if (resume.current) { resume.current = false; toggleRef.current(); }
  }, [hold]);

  const hiddenPlayer = <div ref={host} aria-hidden="true" className={`pointer-events-none fixed -left-[400px] top-0 overflow-hidden opacity-0 ${isYt ? "h-[200px] w-[200px]" : "h-20 w-[300px]"}`} />;
  if (compact) {
    // A slim pill: cover, title, play / pause. Used over the pages of an Ultimate Gift.
    return (
      <div className={`flex h-10 max-w-full items-center gap-2 rounded-full bg-black/40 p-1 pr-1 text-white shadow-lg backdrop-blur ${className}`}>
        <span className="grid h-8 w-8 shrink-0 place-items-center overflow-hidden rounded-full bg-white/20">
          {cover && !coverBad
            ? <img src={cover} alt="" draggable={false} referrerPolicy="no-referrer" onError={() => setCoverBad(true)} className={`h-full w-full object-cover ${playing ? "a-spin" : ""}`} />
            : <MusicIcon className="h-4 w-4" />}
        </span>
        <span className="min-w-0 flex-1 truncate text-xs font-semibold">{blocked && !playing ? "Tap to play song" : song.title || "Our song"}</span>
        <button type="button" onClick={toggle} disabled={!ready} aria-label={playing ? "Pause the song" : "Play the song"}
          className={`press grid h-8 w-8 shrink-0 place-items-center rounded-full bg-white text-blush-700 disabled:opacity-50 ${blocked && !playing ? "a-pulse" : ""}`}>
          {playing ? <PauseIcon className="h-4 w-4" /> : <PlayIcon className="h-4 w-4" />}
        </button>
        {hiddenPlayer}
      </div>
    );
  }
  return (
    <div className={`w-full ${className}`}>
      {blocked && !playing && (
        <button type="button" onClick={toggle} className="press mb-2 flex min-h-11 w-full items-center justify-center gap-2 rounded-full bg-blush-500 px-4 text-sm font-bold text-white shadow-md shadow-blush-500/40">
          <PlayIcon className="h-5 w-5" />Tap to play song
        </button>
      )}
      <div className="mb-1.5 flex justify-end">
        <a href={isYt ? `https://www.youtube.com/watch?v=${song.id}` : `https://open.spotify.com/track/${song.id}`} target="_blank" rel="noopener noreferrer"
          className="press inline-flex min-h-9 items-center gap-1.5 rounded-full border border-blush-300 bg-white/80 px-3 text-xs font-bold text-blush-700 hover:bg-blush-100">
          <MusicIcon className="h-4 w-4" />{isYt ? "YouTube" : "Spotify"}
        </a>
      </div>
      <div className="rounded-full border-2 border-blush-300 bg-gradient-to-r from-blush-100 via-blush-50 to-lilac-100 p-1.5 shadow-md shadow-blush-300/30">
        <div className="flex items-center gap-2">
          {/* The song's own cover picture (from Spotify) sits where the plain note icon used to be. */}
          <span className="grid h-12 w-12 shrink-0 place-items-center overflow-hidden rounded-2xl border-2 border-blush-300 bg-blush-100 text-blush-500">
            {cover && !coverBad
              ? <img src={cover} alt="" draggable={false} referrerPolicy="no-referrer" onError={() => setCoverBad(true)} className="h-full w-full object-cover" />
              : <MusicIcon className="h-6 w-6" />}
          </span>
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
      <p className="mt-1 text-center text-[11px] text-ink/50">{preview ? "Preview" : `${fmtTime(song.start)} – ${fmtTime(song.end)}`}</p>
      {dbg && <p className="mt-1 break-all rounded bg-ink/90 p-1 text-center font-mono text-[10px] text-white">{dbg}</p>}
      {preview && <p role="note" className="mt-1 text-center text-[11px] text-ink/60">Spotify is playing a short preview of its own choice. Log in to Spotify in this browser to hear the part picked for you.</p>}
      {/* The player itself stays out of sight; it only makes the sound. */}
      {hiddenPlayer}
    </div>
  );
}
