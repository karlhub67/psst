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

export type StageContent = { title: string; message: string; hint: string; category: string; song: SongClip | null };

/** A cover picture for the record label: Spotify gives one, YouTube's thumbnail is built from the video id. */
const coverOf = (s: SongClip) => s.cover || (s.src === "youtube" ? `https://i.ytimg.com/vi/${s.id}/mqdefault.jpg` : "");

/** What comes out of the box for an ordinary gift: the letter (split over pages if it is long), then the song's record player. */
export function itemsOf(c: StageContent): SceneItem[] {
  const out: SceneItem[] = [{ type: "letter", kicker: (c.category || "").toUpperCase(), title: c.title.trim(), text: c.message, hint: c.hint.trim() }];
  if (c.song) out.push({ type: "song", cover: coverOf(c.song), title: c.song.title });
  return out;
}

/** The received gift, in 3D: tap the box three times (two tapes, then the lid), the letter and the song come out one by one.
 *  Draws the buttons under the scene and, once the last item is out, the `actions` (reply, guess, react).
 *  Calls `onFail` if the browser can't do WebGL, so the page can fall back to the flat version. */
export default function GiftStage({ design, content, ultimate, onStart, onOpened, onFail, heading, actions, error, inApp, resetKey }: {
  design: DesignId; content: StageContent | null; ultimate: boolean; onStart: () => void; onOpened: () => void; onFail: () => void;
  heading: string; actions: ReactNode; error: string; inApp: boolean; resetKey: number;
}) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const wrap = useRef<HTMLDivElement>(null);
  const scene = useRef<GiftScene | null>(null);
  const control = useRef<SongControl | null>(null);
  const cb = useRef({ onStart, onOpened, onFail });
  cb.current = { onStart, onOpened, onFail };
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
          onOpened: () => cb.current.onOpened(),
          onSongTap: () => control.current?.tap(),
          onSongStop: () => control.current?.stop(),
        });
        scene.current = made; setSceneUp(true);
      } catch { cb.current.onFail(); }
    }).catch(() => cb.current.onFail());
    return () => { off = true; made?.dispose(); scene.current = null; setSceneUp(false); };
  }, [design]);

  // The gift's content arrives from the server (after the first tap): put it in the box.
  useEffect(() => {
    if (!sceneUp || !content) return;
    void scene.current?.setItems(ultimate ? [] : itemsOf(content));
  }, [sceneUp, content, ultimate]);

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
      {content?.song && !ultimate && <SongHost key={`${content.song.id}-${content.song.start}-${content.song.end}`} song={content.song} control={control} onState={onSongState} />}

      <div className={`pointer-events-none absolute inset-x-0 top-0 px-4 text-center ${inApp ? "pt-16" : "pt-8"} transition-opacity duration-300 ${step === 0 ? "opacity-100" : "opacity-0"}`}>
        <h1 className="font-display text-3xl text-blush-700">{heading}</h1>
      </div>

      <div className="pointer-events-none absolute inset-x-0 bottom-0 flex flex-col items-center gap-2.5 px-4 pb-[max(1.1rem,env(safe-area-inset-bottom))]">
        {error && <p role="alert" className="pointer-events-auto rounded-2xl bg-white/90 px-4 py-2 text-center text-sm font-medium text-red-700">{error}</p>}
        {ui?.last && !ui.readMode && <div className="a-pop pointer-events-auto max-h-[45dvh] w-full max-w-sm overflow-y-auto">{actions}</div>}
        {ui && (
          <p key={ui.hint} aria-live="polite" className="a-fade m-0 rounded-full border-[1.5px] border-blush-300 bg-white/80 px-5 py-2.5 text-center text-base text-ink backdrop-blur">{ui.hint}</p>
        )}
        {!ui?.readMode && (
          <div className="flex gap-2" aria-hidden="true">
            {[0, 1, 2].map((i) => <i key={i} className={`h-2.5 w-2.5 rounded-full transition-all duration-300 ${i < step ? "scale-125 bg-blush-500" : "bg-blush-300"}`} />)}
          </div>
        )}
        <div className="flex gap-2.5">
          {mid && ui?.showReplay && (
            <button type="button" onClick={() => { control.current?.stop(); scene.current?.reset(); }}
              className="press pointer-events-auto rounded-full border-[1.5px] border-blush-300 bg-white/80 px-6 py-2.5 text-base text-ink">Replay</button>
          )}
          {mid && ui?.showNext && (
            <button type="button" onClick={() => scene.current?.next()}
              className="press pointer-events-auto rounded-full bg-blush-500 px-6 py-2.5 text-base text-white shadow-lg shadow-blush-500/35">Next</button>
          )}
        </div>
      </div>
    </div>
  );
}
