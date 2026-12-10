import type { MediaKind } from "./media";
import type { ViewPage } from "../components/UltimateViewer";

// Limits (the server enforces the same ones).
export const MIN_PAGES = 2;
export const MAX_PAGES = 200;
export const MAX_PAGE_TEXT = 600;
export const MAX_PAGE_MEDIA = 4;
export const MAX_TOTAL_MEDIA = 40;

/** A photo, video or voice note on a page while the gift is still being made. `id` appears once it has finished uploading. */
export type DraftMedia = { key: string; k: MediaKind; mime: string; size: number; chunks: number; url: string; name: string; id: string; progress: number; error: string };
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
