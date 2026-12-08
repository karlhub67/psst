import { useEffect } from "react";
import { fmtTime, MAX_SONG_SECONDS, parseTime, songError, spotifyId } from "../lib/validate";
import type { SongClip } from "./Song";
import { MusicIcon } from "./icons";
import { TextField } from "./ui";

/** The song fields of a gift or card form. Same fields, same rules and same player for every design. */
export type SongFields = { songUrl: string; songStart: string; songEnd: string; songTitle: string; songCover: string };
export const emptySong: SongFields = { songUrl: "", songStart: "0:00", songEnd: "0:30", songTitle: "", songCover: "" };

/** The clip to send and play, or null when there is no song or the fields aren't valid yet. */
export function clipOf(f: SongFields): SongClip | null {
  const id = spotifyId(f.songUrl);
  if (!id || songError(f.songUrl, f.songStart, f.songEnd)) return null;
  return { id, start: parseTime(f.songStart), end: parseTime(f.songEnd), title: f.songTitle, ...(f.songCover ? { cover: f.songCover } : {}) };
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
  const sid = spotifyId(f.songUrl);
  // Spotify's public oEmbed gives the song's name, so the letter can show it.
  useEffect(() => {
    if (!sid) return;
    let off = false;
    fetch(`https://open.spotify.com/oembed?url=${encodeURIComponent("https://open.spotify.com/track/" + sid)}`)
      .then((x) => x.json())
      .then((j: { title?: unknown; thumbnail_url?: unknown }) => {
        if (off) return;
        const patch: Partial<SongFields> = {};
        if (typeof j.title === "string") patch.songTitle = j.title.slice(0, 80);
        patch.songCover = typeof j.thumbnail_url === "string" && j.thumbnail_url.length <= 300 ? j.thumbnail_url : "";
        onChange(patch);
      })
      .catch(() => undefined);
    return () => { off = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sid]);
  const a = parseTime(f.songStart), b = parseTime(f.songEnd);
  const secs = Number.isNaN(a) || Number.isNaN(b) ? 0 : b - a;
  const live = sid ? songError(f.songUrl, f.songStart, f.songEnd) : "";
  return (
    <div className="space-y-3 rounded-2xl border-2 border-blush-100 p-3">
      <p className="flex items-center gap-2 text-sm font-semibold"><MusicIcon className="h-5 w-5 text-blush-500" />Song <span className="font-normal text-ink/60">(optional)</span></p>
      {/* type="text" + inputMode="url" (not type="url") and a neutral name keep the browser from offering saved logins or cards here. */}
      <TextField label="Spotify link" name="song_link" type="text" value={f.songUrl} onChange={(e) => onChange({ songUrl: e.target.value })} inputMode="url" autoCapitalize="none" autoComplete="off" autoCorrect="off" spellCheck={false}
        placeholder="https://open.spotify.com/track/…" error={error && !sid ? error : f.songUrl.trim() && !sid ? "Paste a Spotify song link." : ""} />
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
            {live || error || `${secs > 0 ? `${secs}s` : ""} · max 1 min`}
          </p>
        </div>
      )}
    </div>
  );
}
