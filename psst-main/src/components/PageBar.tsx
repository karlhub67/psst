import type { ReactNode } from "react";
import { navigate } from "../lib/router";
import { BackIcon } from "./icons";

/** Top bar for pages that don't have the Home header: a back arrow, a title, and an optional action on the right. */
export default function PageBar({ title, to, children }: { title?: string; to?: string; children?: ReactNode }) {
  const back = () => (to ? navigate(to) : window.history.length > 1 ? window.history.back() : navigate("/"));
  return (
    <div className="sticky top-0 z-30 flex items-center gap-2 border-b border-blush-100/80 bg-cream/85 px-3 py-2 backdrop-blur-md">
      <button type="button" onClick={back} aria-label="Back" className="press grid h-11 w-11 shrink-0 place-items-center rounded-full text-blush-700 hover:bg-blush-100"><BackIcon /></button>
      {title && <h1 className="min-w-0 flex-1 truncate font-display text-2xl font-semibold text-blush-700">{title}</h1>}
      {children}
    </div>
  );
}
