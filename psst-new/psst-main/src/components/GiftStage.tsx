import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import type { GiftPalette, GiftScene, SceneItem, SceneUI } from "../lib/giftScene";
import type { DesignId } from "./gifts";
import { SongHost, type SongClip, type SongControl, type SongState } from "./Song";

const FONT = '"Kaushan Script", "Segoe Script", "Bradley Hand", "Brush Script MT", cursive';

/** The same 3D box in every design, wrapped in that design's colours. */
const palettes: Record<DesignId, GiftPalette> = {
  "pink-box": { paper: "#f6b4c6", inner: 0xe88fab, tape: "#d9c8f3", tapeEdge: "#d4558c", bow: 0xe56ba3, bowTail: 0xd9c6f0 },
  "purple-box": { paper: "#cdb7f0", inner: 0xb49be0, tape: "#f8c9dd", tapeEdge: "#8c63c9", bow: 0x8f6ad0, bowTail: 0xf5d3e6 },
  "mystery-package": { paper: "#a9c4ea", inner: 0x86a7d9, tape: "#f1e9c9", tapeEdge: "#5a7fc0", bow: 0x5f87cf, bowTail: 0xf3ecd2 },
  "white-envelope": { paper: "#f4efe9", inner: 0xe3dad0, tape: "#d9c8f3", tapeEdge: "#a99ac9", bow: 0xb9a6e0, bowTail: 0xf1e8fb },
  "heart-envelope": { paper: "#f6b4c6", inner: 0xe88fab, tape: "#fde7f0", tapeEdge: "#d94f8d", bow: 0xd94f8d, bowTail: 0xfde7f0 },
  "rose-letter": { paper: "#e98aa3", inner: 0xd2688a, tape: "#f9d6df", tapeEdge: "#b83a64", bow: 0xc2406c, bowTail: 0xf9d6df },
};

/** The received gift (and the sender's preview), in 3D: tap the box three times (two tapes, then the lid) and what is inside comes out one by one.
 *  `items` is null until the gift's content has arrived from the server; the box waits with its lid open.
 *  Draws the buttons under the scene and, once the last item is out, the `actions` (reply, guess, react).
 *  Calls `onFail` if the browser can't do WebGL, so the page can fall back to a flat version. */
export default function GiftStage({ design, items, song: songClip, onStart, onFail, heading, actions, error, inApp, resetKey, onClose, closeLabel = "Close" }: {
  design: DesignId; items: SceneItem[] | null; song: SongClip | null; onStart: () => void; onFail: () => void;
  heading: string; actions?: ReactNode; error?: string; inApp?: boolean; resetKey?: number; onClose?: () => void; closeLabel?: string;
}) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const wrap = useRef<HTMLDivElement>(null);
  const scene = useRef<GiftScene | null>(null);
  const control = useRef<SongControl | null>(null);
  const cb = useRef({ onStart, onFail });
  cb.current = { onStart, onFail };
  const [video, setVideo] = useState<{ url: string; err: boolean } | null>(null);
  const [ui, setUi] = useState<SceneUI | null>(null);
  const [song, setSong] = useState<SongState>({ playing: false, ready: false, blocked: false, preview: false, waiting: false });
  const [sceneUp, setSceneUp] = useState(false);

  useEffect(() => {
    let off = false;
    let made: GiftScene | null = null;
    void import("../lib/giftScene").then(({ createGiftScene }) => {
      if (off || !canvas.current || !wrap.current) return;
      try {
        made = createGiftScene(wrap.current, canvas.current, {
          palette: palettes[design] ?? palettes["pink-box"], fontFamily: FONT,
          onUI: (s) => setUi(s),
          onStart: () => cb.current.onStart(),
          onSongTap: () => control.current?.tap(),
          onSongStop: () => control.current?.stop(),
          onVideoTap: (load) => {
            control.current?.stop();
            setVideo({ url: "", err: false });
            load().then((url) => setVideo({ url, err: false })).catch(() => setVideo({ url: "", err: true }));
          },
        });
        scene.current = made; setSceneUp(true);
      } catch { cb.current.onFail(); }
    }).catch(() => cb.current.onFail());
    return () => { off = true; made?.dispose(); scene.current = null; setSceneUp(false); };
  }, [design]);

  // The gift's content arrives from the server (after the first tap), or is there from the start (the preview): put it in the box.
  useEffect(() => {
    if (!sceneUp || !items) return;
    void scene.current?.setItems(items);
  }, [sceneUp, items]);

  // The record player on screen follows the real player.
  useEffect(() => { scene.current?.setSongPlaying(song.playing); }, [song.playing, sceneUp]);
  useEffect(() => {
    scene.current?.setSongHint(
      song.waiting ? "Getting the song ready…"
        : song.preview && song.playing ? "Spotify is playing a short preview. Log in to Spotify to hear the part picked for you."
        : null);
  }, [song.waiting, song.preview, song.playing, sceneUp]);

  useEffect(() => { if (resetKey) { control.current?.stop(); scene.current?.reset(); } }, [resetKey]);

  const onSongState = useCallback((s: SongState) => setSong(s), []);
  const step = ui?.step ?? 0;
  const mid = !!ui && step >= 3;

  return (
    <div ref={wrap} className="fixed inset-0 z-20 overflow-hidden">
      <canvas ref={canvas} tabIndex={0} aria-label="A gift box. Tap it three times to open it."
        className="gift-canvas block h-full w-full touch-manipulation select-none outline-none" />
      {songClip && <SongHost key={`${songClip.id}-${songClip.start}-${songClip.end}`} song={songClip} control={control} onState={onSongState} />}
      {onClose && (
        <button type="button" onClick={onClose} className="press absolute left-3 top-[max(0.75rem,env(safe-area-inset-top))] z-10 rounded-full bg-white/85 px-4 py-2 text-sm text-blush-700 shadow-md backdrop-blur">{closeLabel}</button>
      )}

      <div className={`pointer-events-none absolute inset-x-0 top-0 px-4 text-center ${inApp ? "pt-16" : "pt-8"} transition-opacity duration-300 ${step === 0 ? "opacity-100" : "opacity-0"}`}>
        <h1 className="font-display text-3xl text-blush-700">{heading}</h1>
      </div>

      <div className="pointer-events-none absolute inset-x-0 bottom-0 flex flex-col items-center gap-2.5 px-4 pb-[max(1.1rem,env(safe-area-inset-bottom))]">
        {error && <p role="alert" className="pointer-events-auto rounded-2xl bg-white/90 px-4 py-2 text-center text-sm font-medium text-red-700">{error}</p>}
        {actions && ui?.last && !ui.readMode && <div className="a-pop pointer-events-auto max-h-[45dvh] w-full max-w-sm overflow-y-auto">{actions}</div>}
        {ui && (
          <p key={ui.hint} aria-live="polite" className="a-fade m-0 rounded-full border-[1.5px] border-blush-300 bg-white/80 px-5 py-2.5 text-center text-base text-ink backdrop-blur">{ui.hint}</p>
        )}
        {!ui?.readMode && (
          <div className="flex gap-2" aria-hidden="true">
            {[0, 1, 2].map((i) => <i key={i} className={`h-2.5 w-2.5 rounded-full transition-all duration-300 ${i < step ? "scale-125 bg-blush-500" : "bg-blush-300"}`} />)}
          </div>
        )}
        {mid && !ui?.readMode && (
          <div className="flex items-center gap-2.5">
            {/* < goes back to the item before, > goes on to the next one. Replay only shows up once the last one is out. The gift's size is never shown, so it stays a surprise. */}
            <button type="button" aria-label="Previous" disabled={!ui?.showPrev} onClick={() => scene.current?.prev()}
              className={`press pointer-events-auto grid h-12 w-12 place-items-center rounded-full border-[1.5px] border-blush-300 bg-white/85 text-2xl font-semibold leading-none text-blush-700 ${ui?.showPrev ? "" : "invisible"}`}>&lt;</button>
            {ui?.showReplay && (
              <button type="button" onClick={() => { control.current?.stop(); scene.current?.reset(); }}
                className="press pointer-events-auto rounded-full border-[1.5px] border-blush-300 bg-white/85 px-6 py-2.5 text-base text-ink">Replay</button>
            )}
            <button type="button" aria-label="Next" disabled={!ui?.showNext} onClick={() => scene.current?.next()}
              className={`press pointer-events-auto grid h-12 w-12 place-items-center rounded-full bg-blush-500 text-2xl font-semibold leading-none text-white shadow-lg shadow-blush-500/35 ${ui?.showNext ? "" : "invisible"}`}>&gt;</button>
          </div>
        )}
      </div>
      {video && (
        <div role="dialog" aria-modal="true" aria-label="Video" className="absolute inset-0 z-30 grid place-items-center bg-black/80 p-4">
          {video.url
            ? <video src={video.url} controls autoPlay playsInline className="max-h-full max-w-full rounded-2xl bg-black" />
            : <p className="rounded-2xl bg-white/90 px-4 py-2 text-sm text-ink">{video.err ? "Couldn't load the video." : "Loading the video…"}</p>}
          <button type="button" onClick={() => setVideo(null)} className="press absolute right-3 top-[max(0.75rem,env(safe-area-inset-top))] rounded-full bg-white px-4 py-2 text-sm text-blush-700">Close</button>
        </div>
      )}
    </div>
  );
}
