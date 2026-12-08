import { useEffect, useState, type ReactNode } from "react";
import { installFocusScroll } from "../lib/keyboard";
import { Link, navigate, usePath, useSearch } from "../lib/router";
import BottomNav from "./BottomNav";
import SearchBox from "./SearchBox";
import { CloseIcon, GearIcon, SearchIcon } from "./icons";
import { Logo } from "./ui";

export default function Layout({ children }: { children: ReactNode }) {
  const path = usePath();
  const search = useSearch();
  const onStory = path.startsWith("/story/"); // a shared story link opens the Story tab on that story
  const home = path === "/" || onStory;
  const tab: "fyp" | "story" = onStory || (path === "/" && new URLSearchParams(search).get("tab") === "story") ? "story" : "fyp";
  const reader = home && tab === "story"; // the Story tab fills the screen under the header and scrolls on its own
  const clean = path.startsWith("/gift/"); // a gift link opens a clean page: no header, no bottom bar
  const [searching, setSearching] = useState(false);
  useEffect(() => { setSearching(false); }, [path]);
  useEffect(() => installFocusScroll(), []);
  // On phones the on-screen keyboard pushes fixed bars up over the page, so the bottom bar slides away while typing.
  const [typing, setTyping] = useState(false);
  useEffect(() => {
    const coarse = window.matchMedia("(pointer: coarse)");
    const onIn = (e: FocusEvent) => {
      const t = e.target as HTMLInputElement | null;
      setTyping(!!t && coarse.matches && /^(INPUT|TEXTAREA)$/.test(t.tagName) && !["checkbox", "radio", "button", "submit"].includes(t.type));
    };
    const onOut = () => setTyping(false);
    document.addEventListener("focusin", onIn);
    document.addEventListener("focusout", onOut);
    return () => { document.removeEventListener("focusin", onIn); document.removeEventListener("focusout", onOut); };
  }, []);

  const iconBtn = "press grid h-11 w-11 place-items-center rounded-full text-blush-700 hover:bg-blush-100";
  return (
    <div className={`flex flex-col ${reader ? "h-dvh overflow-hidden" : "min-h-dvh"}`}>
      {/* The logo, search and settings live on Home only. */}
      {home && (
        <header className="sticky top-0 z-40 border-b border-blush-100 bg-cream/90 backdrop-blur">
          <div className="mx-auto flex max-w-2xl items-center justify-between gap-2 px-4 py-2">
            <Link to="/" aria-label="Home" className="a-slide-r"><Logo /></Link>
            <div className="a-slide-r flex items-center gap-1">
              <button type="button" onClick={() => setSearching((s) => !s)} aria-label={searching ? "Close search" : "Search"} aria-expanded={searching} className={`${iconBtn} ${searching ? "bg-blush-100" : ""}`}>
                {searching ? <CloseIcon /> : <SearchIcon />}
              </button>
              <Link to="/settings" aria-label="Settings" className={iconBtn}><GearIcon /></Link>
            </div>
          </div>
          {/* TikTok-style tabs: the current one is bold with a bar under it. */}
          <div role="tablist" aria-label="Home" className="mx-auto flex max-w-2xl justify-center gap-10 px-4">
            {([["fyp", "FYP"], ["story", "Story"]] as const).map(([id, label]) => (
              <button key={id} type="button" role="tab" aria-selected={tab === id} onClick={() => navigate(id === "story" ? "/?tab=story" : "/", { replace: true })}
                className={`press relative min-h-10 px-1 text-base font-bold ${tab === id ? "text-ink" : "text-ink/45"}`}>
                {label}
                <span className={`absolute inset-x-0 bottom-0 mx-auto h-0.5 rounded-full bg-blush-500 transition-all ${tab === id ? "w-6" : "w-0"}`} />
              </button>
            ))}
          </div>
          {searching && (
            <div className="a-slide mx-auto max-w-2xl px-4 pb-3">
              <SearchBox autoFocus onDone={() => setSearching(false)} />
            </div>
          )}
        </header>
      )}
      <main className={`flex-1 ${reader ? "min-h-0" : clean ? "" : "pb-28"}`}>
        {/* Keyed by page so every page change fades in. */}
        <div key={path} className={`a-page ${reader ? "h-full" : ""}`}>{children}</div>
      </main>
      {!clean && <BottomNav hidden={typing} />}
    </div>
  );
}
