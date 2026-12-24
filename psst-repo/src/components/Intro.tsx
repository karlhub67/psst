import { useEffect, useRef, useState } from "react";

type W = Window & { __psstAudio?: AudioContext };

/** Call inside a tap: browsers only allow full screen and sound from one. */
export function armIntro() {
  void document.documentElement.requestFullscreen?.().catch(() => undefined);
  try { const w = window as W; w.__psstAudio ??= new AudioContext(); void w.__psstAudio.resume(); } catch { /* no sound */ }
}
export function leaveFullscreen() {
  if (document.fullscreenElement) void document.exitFullscreen().catch(() => undefined);
}

/** Full-screen animation with no controls. onReveal: it ended, show the gift underneath. onDone: the fade is over. */
export default function Intro({ armed, onReveal, onDone }: { armed: boolean; onReveal: () => void; onDone: () => void }) {
  const [go, setGo] = useState(armed);
  const [ready, setReady] = useState(false);
  const [leaving, setLeaving] = useState(false);
  const frame = useRef<HTMLIFrameElement>(null);
  useEffect(() => {
    const on = (e: MessageEvent) => {
      if (e.source !== frame.current?.contentWindow) return;
      if (e.data?.psstIntro === "ready") setReady(true);
      if (e.data?.psstIntro === "end") setLeaving(true);
    };
    window.addEventListener("message", on);
    return () => window.removeEventListener("message", on);
  }, []);
  // If it can't load (old phone, bad network), don't keep anyone away from their gift.
  useEffect(() => {
    if (!go || ready) return;
    const t = window.setTimeout(() => setLeaving(true), 30000);
    return () => window.clearTimeout(t);
  }, [go, ready]);
  useEffect(() => {
    if (!leaving) return;
    onReveal();
    const t = window.setTimeout(() => { leaveFullscreen(); void (window as W).__psstAudio?.close(); delete (window as W).__psstAudio; onDone(); }, 1500);
    return () => window.clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [leaving]);
  return (
    <div className={`fixed inset-0 z-[100] bg-[#0b1233] transition-opacity duration-[1500ms] ${leaving ? "pointer-events-none opacity-0" : "opacity-100"}`}>
      {go ? (
        <iframe ref={frame} src="/anim/christmas.html#intro" title="Animation" allow="autoplay" className="h-full w-full border-0" />
      ) : (
        <button type="button" onClick={() => { armIntro(); setGo(true); }} className="h-full w-full text-xl font-semibold text-white">Tap to open</button>
      )}
    </div>
  );
}
