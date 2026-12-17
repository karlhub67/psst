import { useEffect, useRef, useState, type MutableRefObject } from "react";
import { clipStep, msUntilEnd, needSeekOnPlay } from "../lib/clip";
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

export type SongControl = { tap(): void; stop(): void };
export type SongState = { playing: boolean; ready: boolean; blocked: boolean; preview: boolean; waiting: boolean };

/** The sound of the 3D record player. It draws nothing (the player itself stays out of sight); the gift scene shows the record and
 *  sends taps here through `control`. A tap before the player is ready is remembered and plays as soon as it is. */
export function SongHost({ song, control, onState }: { song: SongClip; control: MutableRefObject<SongControl | null>; onState: (s: SongState) => void }) {
  const isYt = song.src === "youtube";
  const sp = useClip(song, false, !isYt);
  const yt = useYouTubeClip(song, false, isYt);
  const p = isYt ? yt : sp;
  const pr = useRef(p);
  pr.current = p;
  const want = useRef(false);
  const [waiting, setWaiting] = useState(false);
  useEffect(() => {
    control.current = {
      tap() {
        const c = pr.current;
        if (c.playing) { c.toggle(); return; }
        if (!c.ready) { want.current = true; setWaiting(true); return; }
        c.toggle();
      },
      stop() { want.current = false; setWaiting(false); if (pr.current.playing) pr.current.toggle(); },
    };
    return () => { control.current = null; };
  }, [control]);
  useEffect(() => {
    if (p.ready && want.current) { want.current = false; setWaiting(false); p.toggle(); }
  }, [p.ready]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    onState({ playing: p.playing, ready: p.ready, blocked: p.blocked, preview: p.preview, waiting });
  }, [p.playing, p.ready, p.blocked, p.preview, waiting]); // eslint-disable-line react-hooks/exhaustive-deps
  return <div ref={p.host} aria-hidden="true" className={`pointer-events-none fixed -left-[400px] top-0 overflow-hidden opacity-0 ${isYt ? "h-[200px] w-[200px]" : "h-20 w-[300px]"}`} />;
}

/** A slim pill: cover, title, play / pause. Used over the pages of an Ultimate Gift and in the sender's preview.
 *  (The received gift uses the 3D record player instead.) */
export default function SongBar({ song, className = "", autoPlay = false, hold = false }: { song: SongClip; className?: string; autoPlay?: boolean; hold?: boolean }) {
  const isYt = song.src === "youtube";
  const sp = useClip(song, autoPlay, !isYt);
  const yt = useYouTubeClip(song, autoPlay, isYt);
  const { host, ready, playing, toggle, blocked } = isYt ? yt : sp;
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
      <div ref={host} aria-hidden="true" className={`pointer-events-none fixed -left-[400px] top-0 overflow-hidden opacity-0 ${isYt ? "h-[200px] w-[200px]" : "h-20 w-[300px]"}`} />
    </div>
  );
}
