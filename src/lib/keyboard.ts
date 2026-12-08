import { useEffect, useState } from "react";

const TEXTY = /^(INPUT|TEXTAREA)$/;
const NOT_TEXT = ["checkbox", "radio", "button", "submit", "range", "file", "color"];
const isTextField = (t: EventTarget | null): t is HTMLInputElement | HTMLTextAreaElement =>
  !!t && TEXTY.test((t as HTMLElement).tagName ?? "") && !NOT_TEXT.includes((t as HTMLInputElement).type);

/**
 * Keeps the focused field visible above the on-screen keyboard. When a field gets focus, and again whenever the visual viewport
 * resizes (the keyboard opening or changing height), the field is scrolled to the middle of what is still visible.
 * Returns a cleanup function. Call once for the whole app.
 */
export function installFocusScroll(): () => void {
  let timer = 0;
  const reveal = () => {
    const el = document.activeElement;
    if (!isTextField(el)) return;
    // Fields inside a bottom sheet or a modal are already positioned by their container; centering still keeps them clear of the keyboard.
    el.scrollIntoView({ block: "center", inline: "nearest", behavior: "smooth" });
  };
  const later = () => { window.clearTimeout(timer); timer = window.setTimeout(reveal, 280); }; // after the keyboard has slid up
  const onIn = (e: FocusEvent) => { if (isTextField(e.target)) later(); };
  document.addEventListener("focusin", onIn);
  const vv = window.visualViewport;
  vv?.addEventListener("resize", later);
  return () => { window.clearTimeout(timer); document.removeEventListener("focusin", onIn); vv?.removeEventListener("resize", later); };
}

/**
 * How many pixels the on-screen keyboard covers at the bottom of the page (0 when it is closed). Android Chrome shrinks only the
 * visual viewport, so a bar fixed to the bottom ends up behind the keyboard; adding this to its `bottom` lifts it back up.
 */
export function useKeyboardInset(): number {
  const [inset, setInset] = useState(0);
  useEffect(() => {
    const vv = window.visualViewport;
    if (!vv) return;
    const update = () => setInset(Math.max(0, Math.round(window.innerHeight - vv.height - vv.offsetTop)));
    update();
    vv.addEventListener("resize", update);
    vv.addEventListener("scroll", update);
    return () => { vv.removeEventListener("resize", update); vv.removeEventListener("scroll", update); };
  }, []);
  return inset;
}
