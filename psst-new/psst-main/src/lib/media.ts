// Photos, videos and voice notes for an Ultimate Gift.
// Files are cut into ~384 KB parts, sent one by one, and stored in D1 as base64 (see worker/lib/api.ts). The browser joins them again to play them.
import { api } from "./api";

export type MediaKind = "image" | "video" | "audio";
export type MediaInfo = { id: string; k: MediaKind; mime: string; size: number; chunks: number };

export const LIMITS = { image: 1_500_000, audio: 3_000_000, video: 15_000_000 } as const;
export const MAX_RECORD_SECONDS = 90;

const VIDEO_TYPES = ["video/mp4", "video/webm", "video/quicktime"];
const AUDIO_TYPES = ["audio/webm", "audio/ogg", "audio/mp4", "audio/mpeg", "audio/wav", "audio/x-m4a", "audio/aac"];

export const mb = (n: number) => (n / 1_000_000).toFixed(n >= 10_000_000 ? 0 : 1);

/** Works out what a picked file is. Throws a friendly message when it isn't something we can send. */
export function kindOf(file: Blob & { name?: string }): MediaKind {
  const t = (file.type || "").split(";")[0].toLowerCase();
  if (t.startsWith("image/")) return "image";
  if (VIDEO_TYPES.includes(t)) return "video";
  if (AUDIO_TYPES.includes(t) || t.startsWith("audio/")) return "audio";
  throw new Error("Pick a photo, an MP4/WebM/MOV video, or a voice note.");
}

/** Shrinks a photo to a JPEG that fits the limit (long side 1280 px at first, smaller if needed). Keeps the aspect ratio. */
export async function shrinkImage(file: File): Promise<Blob> {
  if (file.size > 40_000_000) throw new Error("That photo is too big. Pick a smaller one.");
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((ok, no) => {
      const i = new Image();
      i.onload = () => ok(i);
      i.onerror = () => no(new Error("Couldn't read that photo. Try a JPEG or PNG."));
      i.src = url;
    });
    const iw = img.naturalWidth, ih = img.naturalHeight;
    if (!iw || !ih) throw new Error("Couldn't read that photo.");
    for (const side of [1280, 1024, 800, 600]) {
      const scale = Math.min(1, side / Math.max(iw, ih));
      const c = document.createElement("canvas");
      c.width = Math.max(1, Math.round(iw * scale)); c.height = Math.max(1, Math.round(ih * scale));
      const ctx = c.getContext("2d");
      if (!ctx) throw new Error("This browser can't resize photos.");
      ctx.fillStyle = "#fff"; // transparent PNGs get a white background instead of black
      ctx.fillRect(0, 0, c.width, c.height);
      ctx.drawImage(img, 0, 0, c.width, c.height);
      for (const q of [0.82, 0.7, 0.55]) {
        const blob = await new Promise<Blob | null>((ok) => c.toBlob(ok, "image/jpeg", q));
        if (blob && blob.size <= LIMITS.image) return blob;
      }
    }
    throw new Error("Couldn't make that photo small enough. Try another one.");
  } finally { URL.revokeObjectURL(url); }
}

/** Checks a video or voice file against the limits before any upload starts. */
export function checkFile(file: Blob, kind: MediaKind): void {
  if (file.size < 1) throw new Error("That file looks empty.");
  if (file.size > LIMITS[kind]) throw new Error(`That ${kind === "audio" ? "voice note" : kind} is ${mb(file.size)} MB. The limit is ${mb(LIMITS[kind])} MB.${kind === "video" ? " Trim it or record a shorter clip." : ""}`);
}

function toBase64(blob: Blob): Promise<string> {
  return new Promise((ok, no) => {
    const r = new FileReader();
    r.onerror = () => no(new Error("Couldn't read that file."));
    r.onload = () => { const s = String(r.result); ok(s.slice(s.indexOf(",") + 1)); };
    r.readAsDataURL(blob);
  });
}
async function fromBase64(b64: string): Promise<Uint8Array<ArrayBuffer>> {
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

/** Sends a file to the server in parts. Returns its id. `onProgress` gets 0..1. */
export async function uploadMedia(blob: Blob, kind: MediaKind, onProgress: (p: number) => void): Promise<{ id: string; chunks: number }> {
  checkFile(blob, kind);
  const mime = (blob.type || "").split(";")[0].toLowerCase() || (kind === "image" ? "image/jpeg" : kind === "video" ? "video/mp4" : "audio/webm");
  const init = await api<{ id: string; chunks: number; chunkSize: number }>("/api/media", { method: "POST", body: { kind, mime, size: blob.size } });
  try {
    for (let n = 0; n < init.chunks; n++) {
      const part = blob.slice(n * init.chunkSize, (n + 1) * init.chunkSize);
      const d = await toBase64(part);
      let tries = 0;
      for (;;) {
        try { await api(`/api/media/${init.id}/chunk/${n}`, { method: "POST", body: { d } }); break; }
        catch (e) { if (++tries >= 3 || (e as { status?: number }).status !== 0) throw e; await new Promise((r) => setTimeout(r, 800 * tries)); } // retry only network drops
      }
      onProgress((n + 1) / init.chunks);
    }
  } catch (e) {
    api(`/api/media/${init.id}`, { method: "DELETE" }).catch(() => undefined);
    throw e;
  }
  return { id: init.id, chunks: init.chunks };
}

export async function discardUpload(id: string): Promise<void> {
  await api(`/api/media/${id}`, { method: "DELETE" }).catch(() => undefined);
}

// Downloaded files, kept for this visit so scrolling back is instant.
const urls = new Map<string, Promise<string>>();
/** Downloads every part of a file of a gift and returns a blob: URL the <img>/<video>/<audio> can use. */
export function loadMedia(ref: string, m: MediaInfo, onProgress?: (p: number) => void): Promise<string> {
  const key = `${ref}:${m.id}`;
  let p = urls.get(key);
  if (!p) {
    p = (async () => {
      const parts: Uint8Array<ArrayBuffer>[] = [];
      for (let n = 0; n < m.chunks; n++) {
        const r = await api<{ d: string }>(`/api/ref/${encodeURIComponent(ref)}/media?id=${encodeURIComponent(m.id)}&n=${n}`);
        parts.push(await fromBase64(r.d));
        onProgress?.((n + 1) / m.chunks);
      }
      return URL.createObjectURL(new Blob(parts, { type: m.mime }));
    })();
    p.catch(() => urls.delete(key)); // let a failed download be tried again
    urls.set(key, p);
  }
  return p;
}

/** The best voice-note format this browser can record, or "" when it can't record at all. */
export function recorderMime(): string {
  if (typeof MediaRecorder === "undefined" || !navigator.mediaDevices?.getUserMedia) return "";
  for (const t of ["audio/webm;codecs=opus", "audio/webm", "audio/mp4", "audio/ogg;codecs=opus"]) if (MediaRecorder.isTypeSupported(t)) return t;
  return "audio/webm";
}
