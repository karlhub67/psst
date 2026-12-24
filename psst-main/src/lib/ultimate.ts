import { getBlob, pruneBlobs, } from "./draftMedia";
import type { MediaInfo, MediaKind } from "./media";

// Limits (the server enforces the same ones).
export const MIN_PAGES = 2;
export const MAX_PAGES = 200;
export const MAX_PAGE_TEXT = 600;
export const MAX_PAGE_MEDIA = 4;
export const MAX_TOTAL_MEDIA = 40;

/** `url` is set for files that are still on the sender's device (the preview); gifts that were sent load their parts from the server. */
export type ViewMedia = MediaInfo & { url?: string };
export type ViewPage = { text: string; theme: number; layout?: string; media: ViewMedia[] };

/** A photo, video or voice note on a page while the gift is still being made. `id` appears once it has finished uploading. */
export type DraftMedia = { key: string; k: MediaKind; mime: string; size: number; chunks: number; url: string; name: string; id: string; progress: number; error: string;
  blob?: Blob;  // the file itself, kept in this browser too (see draftMedia.ts) so it can be uploaded again if the draft is restored late
  up: number;   // when the upload began (the server forgets unused uploads after a day)
};
export type LayoutId = "classic" | "polaroid" | "booth" | "romantic" | "scrapbook";
/** How a page arranges its photos. `theme` is the page color picked along with it (the person can change it afterwards). */
export const LAYOUTS: { id: LayoutId; name: string; hint: string; theme?: number }[] = [
  { id: "classic", name: "Classic", hint: "Simple and clean" },
  { id: "polaroid", name: "Polaroid", hint: "Stacked instant photos", theme: 8 },
  { id: "booth", name: "Photo booth", hint: "A photo strip", theme: 11 },
  { id: "romantic", name: "Romantic", hint: "Hearts", theme: 9 },
  { id: "scrapbook", name: "Scrapbook", hint: "Taped, tilted photos", theme: 4 },
];
export type DraftPage = { key: string; text: string; theme: number; layout: LayoutId; media: DraftMedia[] };
/** The first and last page of the gift. The first page's title and words are the gift's title and message. */
export type Cover = { title: string; text: string; theme: number };
export type Ending = { title: string; text: string; theme: number };
export const MAX_COVER_TITLE = 60;
export const MAX_COVER_TEXT = 240;
export const MAX_END_TITLE = 60;
export const MAX_END_TEXT = 200;
export const DEFAULT_END_TITLE = "That's everything";
export const DEFAULT_END_TEXT = "Made with love on Psst!";

export const uid = () => Math.random().toString(36).slice(2, 10) + Date.now().toString(36).slice(-4);
export const newPage = (i: number): DraftPage => ({ key: uid(), text: "", theme: i % 8, layout: "classic", media: [] });

export const isUploading = (pages: DraftPage[]) => pages.some((p) => p.media.some((m) => !m.id && !m.error));
export const totalMedia = (pages: DraftPage[]) => pages.reduce((n, p) => n + p.media.length, 0);

/** What the preview shows: files are played from this device, no download. */
export const toViewPages = (pages: DraftPage[]): ViewPage[] =>
  pages.map((p) => ({ text: p.text, theme: p.theme, layout: p.layout, media: p.media.filter((m) => !m.error).map((m) => ({ id: m.key, k: m.k, mime: m.mime, size: m.size, chunks: m.chunks, url: m.url })) }));

/** The error to show above the pages, or "" when everything is ready to send. */
export function pagesError(pages: DraftPage[]): string {
  if (pages.length < MIN_PAGES) return `Add at least ${MIN_PAGES} pages.`;
  if (isUploading(pages)) return "Wait for the uploads to finish.";
  for (let i = 0; i < pages.length; i++) {
    const p = pages[i];
    if (p.media.some((m) => m.error)) return `Page ${i + 1} has a file that didn't upload. Remove it or add it again.`;
    if (!p.text.trim() && p.media.length === 0) return `Page ${i + 1} is empty.`;
    if (p.text.length > MAX_PAGE_TEXT) return `Page ${i + 1} is too long (up to ${MAX_PAGE_TEXT} characters).`;
  }
  return "";
}

/** The pages as the server wants them. */
export const toPayload = (pages: DraftPage[]) => pages.map((p) => ({ text: p.text.trim(), theme: p.theme, layout: p.layout, media: p.media.map((m) => m.id) }));

// ---- the draft: pages are saved as text and settings; the files are in draftMedia.ts ----
export type SavedMedia = { key: string; k: MediaKind; mime: string; size: number; chunks: number; name: string; id: string; up: number };
export type SavedPage = { key: string; text: string; theme: number; layout: LayoutId; media: SavedMedia[] };
export type UltimateExtra = { pages: SavedPage[]; coverTheme: number; end: { title: string; text: string; theme: number } };

const UPLOAD_KEEP_MS = 20 * 3600 * 1000; // the server forgets an unused upload after 24 hours

export const toSavedPages = (pages: DraftPage[]): SavedPage[] =>
  pages.map((p) => ({ key: p.key, text: p.text, theme: p.theme, layout: p.layout, media: p.media.filter((m) => !m.error).map((m) => ({ key: m.key, k: m.k, mime: m.mime, size: m.size, chunks: m.chunks, name: m.name, id: m.id, up: m.up })) }));

const str = (v: unknown, max: number) => (typeof v === "string" ? v.slice(0, max) : "");
const num = (v: unknown, d: number) => (typeof v === "number" && Number.isFinite(v) ? v : d);

/** Puts a saved draft's pages back. Each file comes back from this browser's storage; one that went missing is dropped (and counted in `lost`).
 *  A file that was uploaded recently keeps its server id; an older one is sent again (the editor does that for every file without an id). */
export async function restorePages(saved: unknown): Promise<{ pages: DraftPage[]; lost: number }> {
  const list = Array.isArray(saved) ? (saved as unknown[]).slice(0, MAX_PAGES) : [];
  const pages: DraftPage[] = [];
  const keep = new Set<string>();
  let lost = 0;
  for (const raw of list) {
    const o = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
    const media: DraftMedia[] = [];
    for (const rm of (Array.isArray(o.media) ? o.media : []).slice(0, MAX_PAGE_MEDIA)) {
      const m = (rm && typeof rm === "object" ? rm : {}) as Record<string, unknown>;
      const key = str(m.key, 40), k = m.k === "image" || m.k === "video" || m.k === "audio" ? m.k : null;
      if (!key || !k) continue;
      const blob = await getBlob(key);
      if (!blob) { lost++; continue; }
      const id = str(m.id, 60), up = num(m.up, 0), fresh = !!id && Date.now() - up < UPLOAD_KEEP_MS;
      keep.add(key);
      media.push({ key, k, mime: str(m.mime, 80), size: blob.size, chunks: fresh ? num(m.chunks, 0) : 0, url: URL.createObjectURL(blob), name: str(m.name, 120) || "File", id: fresh ? id : "", progress: fresh ? 1 : 0, error: "", blob, up: fresh ? up : Date.now() });
    }
    const layout = (LAYOUTS.some((l) => l.id === o.layout) ? o.layout : "classic") as LayoutId;
    pages.push({ key: str(o.key, 40) || uid(), text: str(o.text, MAX_PAGE_TEXT + 100), theme: num(o.theme, pages.length % 8), layout, media });
  }
  void pruneBlobs(keep);
  while (pages.length < MIN_PAGES) pages.push(newPage(pages.length));
  return { pages, lost };
}
