import { useEffect, useRef, useState, type RefObject } from "react";
import { HeartIcon } from "./ui";

/**
 * Pull down at the top of a list to refresh it, like other social apps. Works with the page itself or with a scrolling element.
 * `enabled` turns it on once the scrolling element exists. While active, the browser's own pull-to-reload is switched off so the two don't fight.
 */
export function usePullToRefresh(onRefresh: () => Promise<unknown>, opts: { scroller?: RefObject<HTMLElement | null>; enabled?: boolean } = {}) {
  const { scroller, enabled = true } = opts;
  const [pull, setPull] = useState(0);
  const [busy, setBusy] = useState(false);
  const cb = useRef(onRefresh);
  cb.current = onRefresh;
  const busyRef = useRef(false);

  useEffect(() => {
    if (!enabled) return;
    const el = scroller?.current ?? null;
    if (scroller && !el) return;
    const target: HTMLElement | Window = el ?? window;
    const atTop = () => (el ? el.scrollTop <= 0 : window.scrollY <= 0);
    let startY: number | null = null;
    let dist = 0;
    const onStart = (e: Event) => {
      const t = e as TouchEvent;
      if (busyRef.current || t.touches.length !== 1 || !atTop()) { startY = null; return; }
      startY = t.touches[0].clientY; dist = 0;
    };
    const onMove = (e: Event) => {
      if (startY === null) return;
      const d = (e as TouchEvent).touches[0].clientY - startY;
      if (d <= 0 || !atTop()) { dist = 0; setPull(0); if (d <= 0) return; startY = null; return; }
      dist = Math.min(110, d * 0.5);
      setPull(dist);
    };
    const onEnd = () => {
      if (startY === null) return;
      startY = null;
      if (dist >= 60) {
        busyRef.current = true; setBusy(true); setPull(56);
        void cb.current().catch(() => undefined).finally(() => { busyRef.current = false; setBusy(false); setPull(0); });
      } else setPull(0);
      dist = 0;
    };
    target.addEventListener("touchstart", onStart, { passive: true });
    target.addEventListener("touchmove", onMove, { passive: true });
    target.addEventListener("touchend", onEnd);
    target.addEventListener("touchcancel", onEnd);
    const root = document.documentElement;
    const prev = root.style.overscrollBehaviorY;
    root.style.overscrollBehaviorY = "contain";
    return () => {
      target.removeEventListener("touchstart", onStart);
      target.removeEventListener("touchmove", onMove);
      target.removeEventListener("touchend", onEnd);
      target.removeEventListener("touchcancel", onEnd);
      root.style.overscrollBehaviorY = prev;
    };
  }, [scroller, enabled]);

  return { pull, busy };
}

/** The little heart that grows while you pull and beats while it refreshes. Takes up `pull` pixels at the top of the list. */
export function PullIndicator({ pull, busy, overlay = false }: { pull: number; busy: boolean; overlay?: boolean }) {
  const grow = Math.min(1, pull / 60);
  const heart = (
    <span style={{ opacity: grow, transform: `scale(${0.6 + grow * 0.4})` }} className="mb-1 block">
      <HeartIcon className={`h-7 w-7 text-blush-500 ${busy ? "a-twinkle" : ""}`} />
    </span>
  );
  if (overlay) {
    return (
      <div className="pointer-events-none absolute inset-x-0 top-0 z-20 grid place-items-center" style={{ transform: `translateY(${Math.max(0, pull - 28)}px)`, opacity: pull > 4 ? 1 : 0 }}>
        {heart}{busy && <span role="status" className="sr-only">Refreshing…</span>}
      </div>
    );
  }
  return (
    <div className="pointer-events-none flex items-end justify-center overflow-hidden" style={{ height: pull, transition: pull === 0 || busy ? "height .2s ease-out" : "none" }}>
      {heart}{busy && <span role="status" className="sr-only">Refreshing…</span>}
    </div>
  );
}
