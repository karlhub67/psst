import { useEffect, useState, type ReactNode } from "react";
import { Link, usePath } from "../lib/router";
import BottomNav from "./BottomNav";
import HeaderSearch from "./HeaderSearch";
import { GearIcon } from "./icons";
import { Logo } from "./ui";

const footerLinks = [
  { to: "/terms", label: "Terms of Service" },
  { to: "/privacy", label: "Privacy Policy" },
  { to: "/guidelines", label: "Community Guidelines" },
  { to: "/cookies", label: "Cookie / Session Notice" },
  { to: "/reporting", label: "Content Reporting" },
];

export default function Layout({ children }: { children: ReactNode }) {
  const path = usePath();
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

  return (
    <div className="flex min-h-dvh flex-col">
      <header className="sticky top-0 z-40 border-b border-blush-100 bg-cream/90 backdrop-blur">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-x-4 gap-y-2 px-4 py-2">
          <Link to="/" aria-label="Psst! home"><Logo /></Link>
          <HeaderSearch />
          <Link to="/settings" aria-label="Settings" aria-current={path === "/settings" ? "page" : undefined}
            className={`press grid h-11 w-11 place-items-center rounded-full text-blush-700 hover:bg-blush-100 ${path === "/settings" ? "bg-blush-100" : ""}`}>
            <GearIcon />
          </Link>
        </div>
      </header>
      <main className="flex-1">
        {/* Keyed by page so every page change fades in. */}
        <div key={path} className="a-page">{children}</div>
      </main>
      <footer className="border-t border-blush-100 bg-white/60 pb-24">
        <div className="mx-auto flex max-w-6xl flex-col gap-4 px-4 py-8 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <Logo className="text-2xl" />
            <p className="mt-1 text-xs text-ink/60">Send a secret. Discover a surprise. Adults 18+ only.</p>
          </div>
          <nav aria-label="Legal" className="flex flex-wrap gap-x-4 gap-y-1 text-sm">
            {footerLinks.map((l) => (
              <Link key={l.to} to={l.to} className="py-1 text-blush-700 underline-offset-2 hover:underline">{l.label}</Link>
            ))}
          </nav>
        </div>
      </footer>
      <BottomNav hidden={typing} />
    </div>
  );
}
