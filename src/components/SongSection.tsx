import { useEffect } from "react";
import { fmtTime, MAX_SONG_SECONDS, parseTime, songError, songSource } from "../lib/validate";
import type { SongClip } from "./Song";
import { MusicIcon } from "./icons";
import { TextField } from "./ui";

/** The song fields of a gift or card form. Same fields, same rules and same player for every design. */
export type SongFields = { songUrl: string; songStart: string; songEnd: string; songTitle: string; songCover: string };
export const emptySong: SongFields = { songUrl: "", songStart: "0:00", songEnd: "0:30", songTitle: "", songCover: "" };

/** The clip to send and play, or null when there is no song or the fields aren't valid yet. */
export function clipOf(f: SongFields): SongClip | null {
  const so = songSource(f.songUrl);
  if (!so || songError(f.songUrl, f.songStart, f.songEnd)) return null;
  const id = so.id;
  return { id, ...(so.src === "youtube" ? { src: "youtube" as const } : {}), start: parseTime(f.songStart), end: parseTime(f.songEnd), title: f.songTitle, ...(f.songCover ? { cover: f.songCover } : {}) };
}

function TimeField({ label, name, value, onChange }: { label: string; name: string; value: string; onChange: (v: string) => void }) {
  const secs = parseTime(value);
  const bump = (d: number) => onChange(fmtTime(Math.max(0, (Number.isNaN(secs) ? 0 : secs) + d)));
  return (
    <div>
      <p className="text-sm font-semibold">{label}</p>
      <div className="mt-1 flex items-center gap-1">
        <button type="button" onClick={() => bump(-5)} aria-label={`${label} 5 seconds earlier`} className="press grid h-11 w-11 shrink-0 place-items-center rounded-full border-2 border-blush-100 bg-white text-lg font-bold text-blush-700">−</button>
        <input value={value} onChange={(e) => onChange(e.target.value)} inputMode="numeric" aria-label={label} maxLength={6} name={name} autoComplete="off" autoCorrect="off" spellCheck={false}
          className="block min-h-11 w-full min-w-0 rounded-2xl border-2 border-blush-100 bg-white px-2 text-center text-base focus-visible:border-blush-500 focus-visible:outline-none" />
        <button type="button" onClick={() => bump(5)} aria-label={`${label} 5 seconds later`} className="press grid h-11 w-11 shrink-0 place-items-center rounded-full border-2 border-blush-100 bg-white text-lg font-bold text-blush-700">+</button>
      </div>
    </div>
  );
}

export default function SongSection({ value: f, onChange, error }: { value: SongFields; onChange: (patch: Partial<SongFields>) => void; error?: string }) {
  const so = songSource(f.songUrl);
  const sid = so?.id ?? "";
  const isYt = so?.src === "youtube";
  // The public oEmbed of Spotify / YouTube gives the song's name (and Spotify's also its cover), so the letter can show them.
  useEffect(() => {
    if (!sid) return;
    let off = false;
    const oe = isYt
      ? `https://www.youtube.com/oembed?format=json&url=${encodeURIComponent("https://www.youtube.com/watch?v=" + sid)}`
      : `https://open.spotify.com/oembed?url=${encodeURIComponent("https://open.spotify.com/track/" + sid)}`;
    fetch(oe)
      .then((x) => x.json())
      .then((j: { title?: unknown; thumbnail_url?: unknown }) => {
        if (off) return;
        const patch: Partial<SongFields> = {};
        if (typeof j.title === "string") patch.songTitle = j.title.slice(0, 80);
        patch.songCover = !isYt && typeof j.thumbnail_url === "string" && j.thumbnail_url.length <= 300 ? j.thumbnail_url : "";
        onChange(patch);
      })
      .catch(() => undefined);
    return () => { off = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sid, isYt]);
  const a = parseTime(f.songStart), b = parseTime(f.songEnd);
  const secs = Number.isNaN(a) || Number.isNaN(b) ? 0 : b - a;
  const live = sid ? songError(f.songUrl, f.songStart, f.songEnd) : "";
  return (
    <div className="space-y-3 rounded-2xl border-2 border-blush-100 p-3">
      <p className="flex items-center gap-2 text-sm font-semibold"><MusicIcon className="h-5 w-5 text-blush-500" />Song <span className="font-normal text-ink/60">(optional)</span></p>
      {/* type="text" + inputMode="url" (not type="url") and a neutral name keep the browser from offering saved logins or cards here. */}
      <TextField label="Spotify or YouTube link" name="song_link" type="text" value={f.songUrl} onChange={(e) => onChange({ songUrl: e.target.value })} inputMode="url" autoCapitalize="none" autoComplete="off" autoCorrect="off" spellCheck={false}
        placeholder="Paste a Spotify or YouTube link" error={error && !sid ? error : f.songUrl.trim() && !sid ? "Paste a Spotify or YouTube song link." : ""} />
      {sid && (
        <div className="grid gap-3 sm:grid-cols-2">
          <TimeField label="Start" name="song_start" value={f.songStart} onChange={(v) => {
            const patch: Partial<SongFields> = { songStart: v };
            const s = parseTime(v), e = parseTime(f.songEnd);
            if (!Number.isNaN(s) && (Number.isNaN(e) || e <= s || e - s > MAX_SONG_SECONDS)) patch.songEnd = fmtTime(s + 30);
            onChange(patch);
          }} />
          <TimeField label="End" name="song_end" value={f.songEnd} onChange={(v) => onChange({ songEnd: v })} />
          <p className={`-mt-1 text-xs sm:col-span-2 ${live || error ? "font-medium text-red-700" : "text-ink/60"}`} role={live || error ? "alert" : undefined}>
            {live || error || `${secs > 0 ? `${secs}s` : ""} · max 45s`}
          </p>
          <p className="-mt-1 text-xs text-ink/60 sm:col-span-2">{isYt
            ? "YouTube plays your exact start and end for everyone, but YouTube may show a short ad first."
            : "Heads up: Spotify only plays your exact start and end for people who are logged in to Spotify. Everyone else hears a 30-second preview that Spotify chooses. Want the exact part for everyone? Paste a YouTube link instead."}</p>
        </div>
      )}
    </div>
  );
}
