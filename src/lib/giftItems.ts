import type { SceneItem, Src } from "./giftScene";
import type { SongClip } from "../components/Song";
import { loadMedia } from "./media";
import type { ViewMedia, ViewPage } from "./ultimate";

/** A cover picture for the record label: Spotify gives one, YouTube's thumbnail is built from the video id. */
export const coverOf = (s: SongClip) => s.cover || (s.src === "youtube" ? `https://i.ytimg.com/vi/${s.id}/mqdefault.jpg` : "");

const songItem = (song: SongClip | null): SceneItem[] => (song ? [{ type: "song", cover: coverOf(song), title: song.title }] : []);

export type GiftContent = { title: string; message: string; hint: string; category: string; song: SongClip | null };

/** What comes out of the box for an ordinary gift: the letter (split over pages if it is long), then the song's record player. */
export function giftItems(c: GiftContent): SceneItem[] {
  return [{ type: "letter", kicker: (c.category || "").toUpperCase(), title: c.title.trim(), text: c.message, hint: c.hint.trim() }, ...songItem(c.song)];
}

/**
 * What comes out of the box for an Ultimate Gift, in the order the sender made it:
 * the cover note, then for every page its photos, videos and voice notes and then its words, then the song, then the ending note.
 * `src` says where a file comes from: the sender's own device for the preview, the server for a sent gift (downloaded when it is about to come out).
 */
export function ultimateItems(c: GiftContent & { pages: ViewPage[]; end?: { title: string; text: string } | null }, src: (m: ViewMedia) => Src): SceneItem[] {
  const out: SceneItem[] = [{ type: "letter", kicker: "AN ULTIMATE GIFT", title: c.title.trim() || "Something special for you", text: c.message, hint: c.hint.trim() }];
  c.pages.forEach((pg, i) => {
    const media: SceneItem[] = pg.media.map((m) => {
      if (m.k === "image") return { type: "photo", src: src(m) } as SceneItem;
      if (m.k === "video") return { type: "video", src: src(m) } as SceneItem;
      return { type: "voice", src: src(m), title: "Voice note" } as SceneItem;
    });
    const text = pg.text.trim();
    // The words a sender put on a page with photos are written under the photo (the last one of the page), not on a separate letter.
    let at = -1;
    media.forEach((it, j) => { if (it.type === "photo") at = j; });
    if (text && at >= 0) (media[at] as { caption?: string }).caption = text;
    out.push(...media);
    if (text && at < 0) out.push({ type: "letter", kicker: `PAGE ${i + 1}`, title: "", text: pg.text });
  });
  out.push(...songItem(c.song));
  out.push({ type: "letter", kicker: "THE END", title: c.end?.title?.trim() || "That's everything", text: c.end?.text?.trim() || "Made with love on Psst!" });
  return out;
}

/** Files of a sent gift are fetched from the server when they are about to come out of the box. */
export const serverSrc = (ref: string) => (m: ViewMedia): Src => () => loadMedia(ref, m);
/** Files of a gift that is still being made are played straight from this device. */
export const localSrc = (m: ViewMedia): Src => m.url ?? "";
