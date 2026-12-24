import { useEffect, useState, type ReactNode } from "react";
import { installFocusScroll } from "../lib/keyboard";
import { Link, navigate, usePath, useSearch } from "../lib/router";
import BottomNav from "./BottomNav";
import SearchBox from "./SearchBox";
import { CloseIcon, GearIcon, SearchIcon } from "./icons";
import { Logo, Tagline } from "./ui";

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

  const iconBtn = "press grid h-11 w-11 place-items-center rounded-full text-blush-700 transition hover:bg-blush-100";
  return (
    <div className={`flex flex-col ${reader ? "h-dvh overflow-hidden" : "min-h-dvh"}`}>
      {/* The logo, search and settings live on Home only. */}
      {home && (
        <header className="sticky top-0 z-40 border-b border-blush-100/80 bg-cream/85 backdrop-blur-md">
          <div className="mx-auto flex max-w-xl items-center justify-between gap-2 px-4 pt-2">
            <Link to="/" aria-label="Home" className="a-slide-r press -ml-1 block rounded-2xl px-1 py-0.5">
              <Logo className="text-[2.15rem]" />
              <Tagline className="mt-0.5 hidden min-[360px]:block" />
            </Link>
            <div className="a-slide-r flex items-center gap-1">
              <button type="button" onClick={() => setSearching((s) => !s)} aria-label={searching ? "Close search" : "Search"} aria-expanded={searching} className={`${iconBtn} ${searching ? "bg-blush-100" : ""}`}>
                {searching ? <CloseIcon /> : <SearchIcon />}
              </button>
              <Link to="/settings" aria-label="Settings" className={iconBtn}><GearIcon /></Link>
            </div>
          </div>
          {/* FYP and Story: a soft lavender track with a white pill that glides to the current tab. */}
          <div role="tablist" aria-label="Home" className="relative mx-auto my-2 grid w-56 grid-cols-2 rounded-full bg-lilac-100/80 p-1">
            <span aria-hidden="true" className={`absolute inset-y-1 left-1 w-[calc(50%-0.25rem)] rounded-full bg-white shadow-sm transition-transform duration-300 ease-out ${tab === "story" ? "translate-x-full" : ""}`} />
            {([["fyp", "FYP"], ["story", "Story"]] as const).map(([id, label]) => (
              <button key={id} type="button" role="tab" aria-selected={tab === id} onClick={() => navigate(id === "story" ? "/?tab=story" : "/", { replace: true })}
                className={`relative z-10 min-h-9 rounded-full text-sm font-semibold transition-colors duration-200 ${tab === id ? "text-blush-700" : "text-ink/70 hover:text-blush-700"}`}>
                {label}
              </button>
            ))}
          </div>
          {searching && (
            <div className="a-slide mx-auto max-w-xl px-4 pb-3">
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
