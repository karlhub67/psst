// Decision logic for playing only part of a Spotify song. Pure functions (no browser, no Spotify), so they can be tested with Node.
//
// Why this exists: the embed remembers where it stopped. After a clip ended, the old code paused and called seek(start) while
// paused. Spotify ignores a seek on a paused player, so the next Play carried on from the END of the clip. And the old
// "seek on play" check only looked for positions BEFORE the start, so a position after the start (like the end) was never fixed.
// Now every Play starts with "needSeek": the first playing update that is not near the start triggers seek(start), whichever side of it we are on.

export type Clip = { start: number; end: number };
export type ClipEvent = { position: number; paused: boolean; duration: number }; // all in seconds
export type ClipState = { needSeek: boolean };
export type ClipAction = "none" | "seek" | "stop";
export type ClipStep = { action: ClipAction; needSeek: boolean; preview: boolean };

/** How close to `start` counts as "started at the right place". */
export const NEAR_START = 1.5;
/** Spotify plays a 30-second preview, not the whole song, when nobody is logged in to Spotify in this browser. */
export const PREVIEW_MAX = 31;

export function isPreview(duration: number): boolean {
  return duration > 0 && duration <= PREVIEW_MAX;
}

export function clipStep(clip: Clip, st: ClipState, ev: ClipEvent): ClipStep {
  const preview = isPreview(ev.duration);
  if (ev.paused) return { action: "none", needSeek: st.needSeek, preview };
  const p = ev.position;
  if (st.needSeek) {
    // A preview is only ~30 s long: a start beyond it can't be reached, so don't fight the player.
    if (preview && clip.start >= ev.duration - 1) return { action: "none", needSeek: false, preview };
    if (p >= clip.start - NEAR_START && p <= clip.start + 4) return { action: "none", needSeek: false, preview };
    return { action: "seek", needSeek: true, preview };
  }
  if (p >= clip.end) return { action: "stop", needSeek: true, preview }; // next Play begins at the start again
  return { action: "none", needSeek: false, preview };
}

/** Milliseconds until the clip must stop if playback continues normally (a safety timer next to the position updates). */
export function msUntilEnd(clip: Clip, position: number): number {
  return Math.max(0, Math.round((clip.end - position) * 1000));
}

/** Pressing Play: resume if we paused inside the clip, otherwise start from the start. */
export function needSeekOnPlay(clip: Clip, lastPosition: number | null): boolean {
  if (lastPosition === null) return true;
  return !(lastPosition >= clip.start - NEAR_START && lastPosition < clip.end - 1);
}

/** 0..1 progress through the clip, for the thin bar. */
export function clipProgress(clip: Clip, position: number): number {
  return Math.max(0, Math.min(1, (position - clip.start) / Math.max(1, clip.end - clip.start)));
}
