const HOSTS = {
  facebook: ["facebook.com", "fb.com"],
  instagram: ["instagram.com"],
  tiktok: ["tiktok.com"],
} as const;

export type SocialSite = keyof typeof HOSTS;

/** Empty is valid (fields are optional). Otherwise must be an https URL on the right domain. */
export function validSocialUrl(value: string, site: SocialSite): boolean {
  const v = value.trim();
  if (!v) return true;
  try {
    const u = new URL(v);
    if (u.protocol !== "https:") return false;
    const host = u.hostname.toLowerCase();
    return HOSTS[site].some((d) => host === d || host.endsWith("." + d));
  } catch {
    return false;
  }
}

/** Same rules as the server: lower-case, accents removed (José -> jose), punctuation and extra spaces ignored. */
export function tokenize(input: string): string[] {
  const folded = input.normalize("NFKD").replace(/[\u0300-\u036f]/g, "").toLowerCase()
    .replace(/[ßæœøđłðþı]/g, (c) => ({ "ß": "ss", "æ": "ae", "œ": "oe", "ø": "o", "đ": "d", "ł": "l", "ð": "d", "þ": "th", "ı": "i" })[c] ?? c);
  return Array.from(new Set(folded.split(/[^\p{L}\p{N}]+/u).filter(Boolean)));
}

/** Username while typing: lower case, letters and numbers only, at most 20. */
export const cleanUsername = (raw: string) => raw.toLowerCase().replace(/[^a-z0-9]/g, "").slice(0, 20);
export const usernameError = (v: string) => (/^[a-z][a-z0-9]{7,19}$/.test(v) ? "" : "8-20 lowercase letters or numbers, starting with a letter.");
/** Quick check so people get feedback before sending; the server repeats it (and also checks for disturbing words). */
export function nicknameError(raw: string): string {
  const v = raw.trim().replace(/\s+/g, " ");
  const n = Array.from(v).length;
  if (n < 8 || n > 20) return "8-20 characters.";
  if (!/^[\p{L}\p{N}][\p{L}\p{N} ._'-]*$/u.test(v)) return "Letters, numbers, spaces and . _ ' - only.";
  return "";
}
/** Same idea for posts: spot links, handles and phone numbers early. The server is the real check. */
export function postTextError(raw: string): string {
  if (/(?:https?|ftp|data|javascript|mailto|tel):|\bwww\s*\./i.test(raw) || /\b[a-z0-9][a-z0-9-]*\.(?:com|net|org|io|ph|ly|gg|xyz|info|biz|ru|cn|app|dev|link|site|online|shop|store|vip)\b/i.test(raw)) return "Links aren't allowed.";
  if (/@\s*[a-z0-9_.]{2,}/i.test(raw)) return "Emails, @handles and mentions aren't allowed.";
  if (/(?:\+?\d[\s().\-_]?){9,}/.test(raw)) return "Please don't share phone numbers.";
  return "";
}

export const MAX_SONG_SECONDS = 45;
/** Spotify track id from a pasted link (open.spotify.com/track/..., /intl-xx/track/..., or spotify:track:...). Empty if it isn't one. */
export function spotifyId(raw: string): string {
  const t = raw.trim();
  const m = t.match(/^spotify:track:([A-Za-z0-9]{22})$/) || t.match(/^https:\/\/open\.spotify\.com\/(?:intl-[a-z-]+\/)?track\/([A-Za-z0-9]{22})(?:[/?#].*)?$/);
  return m ? m[1] : "";
}
/** YouTube video id from a pasted link (youtu.be/..., youtube.com/watch?v=..., /shorts/..., /embed/..., /live/...). Empty if it isn't one. */
export function youtubeId(raw: string): string {
  const t = raw.trim();
  let u: URL;
  try { u = new URL(t); } catch { return ""; }
  if (u.protocol !== "https:") return "";
  const host = u.hostname.replace(/^(?:www|m|music)\./, "");
  const ok = (v: string | null | undefined) => (v && /^[A-Za-z0-9_-]{11}$/.test(v) ? v : "");
  if (host === "youtu.be") return ok(u.pathname.split("/")[1]);
  if (host === "youtube.com" || host === "youtube-nocookie.com") {
    const parts = u.pathname.split("/").filter(Boolean);
    if (parts[0] === "watch") return ok(u.searchParams.get("v"));
    if (["shorts", "embed", "live", "v"].includes(parts[0])) return ok(parts[1]);
  }
  return "";
}
/** Which service a pasted song link is from, and its id. */
export type SongSource = { src: "spotify" | "youtube"; id: string };
export function songSource(raw: string): SongSource | null {
  const sp = spotifyId(raw); if (sp) return { src: "spotify", id: sp };
  const yt = youtubeId(raw); if (yt) return { src: "youtube", id: yt };
  return null;
}
/** "1:30", "90" or "1.30" to seconds. NaN if it isn't a time. */
export function parseTime(raw: string): number {
  const t = raw.trim();
  const m = t.match(/^(\d{1,3})[:.](\d{1,2})$/);
  if (m && Number(m[2]) < 60) return Number(m[1]) * 60 + Number(m[2]);
  return /^\d{1,5}$/.test(t) ? Number(t) : NaN;
}
export const fmtTime = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, "0")}`;
/** Error text for the song section, or "" when it's fine (or empty). */
export function songError(url: string, start: string, end: string): string {
  if (!url.trim()) return "";
  if (!songSource(url)) return "Paste a Spotify or YouTube song link.";
  const a = parseTime(start), b = parseTime(end);
  if (Number.isNaN(a) || Number.isNaN(b)) return "Use times like 1:30.";
  if (b <= a) return "End must be after start.";
  if (b - a > MAX_SONG_SECONDS) return "Max 45 seconds.";
  return "";
}
