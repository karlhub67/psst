import type { ReactNode } from "react";
import { HeartIcon } from "./ui";
import SongBar, { type SongClip } from "./Song";

export type LetterData = { title: string; message: string; hint: string; category: string };

/** The letter on its floral paper. Sizes follow the paper's width, so a small live preview looks exactly like the full letter. */
export function LetterPaper({ data, preview = false, className = "" }: { data: LetterData; preview?: boolean; className?: string }) {
  const empty = preview && !data.message.trim() && !data.title.trim();
  return (
    <div className={`relative mx-auto w-full overflow-hidden rounded-[2.2%] shadow-xl shadow-blush-300/40 ${className}`}
      style={{ aspectRatio: "560 / 741", containerType: "inline-size", background: "url(/art/letter.webp) center / 100% 100% no-repeat, #fcf7ea" }}>
      <div className="absolute flex flex-col items-center text-center" style={{ inset: "12% 13% 11% 13%" }}>
        <HeartIcon className="h-[6cqw] w-[6cqw] shrink-0 text-blush-500" />
        <p className="mt-[1.5cqw] shrink-0 uppercase tracking-[.3em] text-ink/50" style={{ fontSize: "3cqw" }}>{data.category}</p>
        {data.title.trim() && <h2 className="mt-[2cqw] shrink-0 font-display italic leading-tight text-blush-700" style={{ fontSize: "7.5cqw" }}>{data.title}</h2>}
        <div className="mt-[2.5cqw] flex shrink-0 items-center gap-[2cqw] text-blush-300" aria-hidden="true">
          <span className="h-px w-[12cqw] bg-current" /><span style={{ fontSize: "3.4cqw" }}>♥</span><span className="h-px w-[12cqw] bg-current" />
        </div>
        <div className="mt-[3cqw] min-h-0 w-full flex-1 overflow-y-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
          {empty
            ? <p className="font-script text-ink/30" style={{ fontSize: "5.6cqw", lineHeight: 1.6 }}>Your message shows up here as you type…</p>
            : <p className="whitespace-pre-wrap break-words font-script text-[#5a2a49]" style={{ fontSize: "5.6cqw", lineHeight: 1.65 }}>{data.message}</p>}
        </div>
        {data.hint.trim() && <p className="mt-[2cqw] max-w-full shrink-0 truncate rounded-full bg-lilac-100 px-[4cqw] py-[1.2cqw] text-ink/80" style={{ fontSize: "3.6cqw" }}>{data.hint}</p>}
      </div>
    </div>
  );
}

/** Letter with the song under it (portrait). On a wide, landscape screen the song moves to the side, bottom-aligned like the card art. */
export default function LetterWithSong({ data, song, preview = false, autoPlay = false, fit = false, actions, children }: {
  data: LetterData; song?: SongClip | null; preview?: boolean; autoPlay?: boolean;
  /** Keep the letter short enough that the buttons under it show without scrolling (the received gift page). */
  fit?: boolean;
  /** Buttons shown right under the letter, above the song. */
  actions?: ReactNode; children?: ReactNode;
}) {
  // The letter is as wide as the screen allows, but never taller than ~42% of the screen height.
  const letter = <LetterPaper data={data} preview={preview} className="landscape:md:max-w-sm" />;
  return (
    <div className="mx-auto flex w-full max-w-md flex-col items-center gap-3 landscape:md:max-w-3xl landscape:md:flex-row landscape:md:items-end">
      {fit ? <div className="w-full" style={{ maxWidth: "calc(42dvh * 0.756)" }}>{letter}</div> : letter}
      {(song || children || actions) && (
        <div className="w-full max-w-sm landscape:md:flex-1">
          {actions}
          {song && <SongBar key={`${song.id}-${song.start}-${song.end}`} song={song} autoPlay={autoPlay} className={actions ? "mt-3" : ""} />}
          {children}
        </div>
      )}
    </div>
  );
}
