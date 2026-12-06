import { useEffect, useState, type ReactNode } from "react";
import { api, clearMe, useSession } from "../lib/api";
import { Link, navigate, usePath } from "../lib/router";
import HeaderSearch from "./HeaderSearch";
import { ButtonLink, Logo } from "./ui";

const nav = [
  { to: "/", label: "Home" },
  { to: "/inbox", label: "My Inbox" },
  { to: "/send", label: "Send a Secret" },
];
const footerLinks = [
  { to: "/terms", label: "Terms of Service" },
  { to: "/privacy", label: "Privacy Policy" },
  { to: "/guidelines", label: "Community Guidelines" },
  { to: "/cookies", label: "Cookie / Session Notice" },
  { to: "/reporting", label: "Content Reporting" },
];

export default function Layout({ children }: { children: ReactNode }) {
  const path = usePath();
  const [open, setOpen] = useState(false);
  const { me } = useSession();
  const logout = async () => { try { await api("/api/auth/logout", { method: "POST" }); } catch { /* ignore */ } clearMe(); navigate("/"); };
  useEffect(() => setOpen(false), [path]);
  const active = (to: string) => (to === "/" ? path === "/" : path === to || path.startsWith(to + "/"));

  return (
    <div className="flex min-h-dvh flex-col">
      <header className="sticky top-0 z-40 border-b border-blush-100 bg-cream/90 backdrop-blur">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-x-4 gap-y-2 px-4 py-2">
          <Link to="/" aria-label="Psst! home"><Logo /></Link>
          <nav aria-label="Main" className="hidden items-center gap-1 md:flex">
            {nav.map((n) => (
              <Link key={n.to} to={n.to} aria-current={active(n.to) ? "page" : undefined}
                className={`rounded-full px-4 py-2 text-sm font-medium hover:bg-blush-100 ${active(n.to) ? "bg-blush-100 text-blush-700" : ""}`}>
                {n.label}
              </Link>
            ))}
          </nav>
          <HeaderSearch />
          <div className="hidden items-center gap-2 md:flex">
            {me ? (<>
              <Link to="/profile" className="px-2 text-sm font-medium text-blush-700">@{me.username}</Link>
              <button type="button" onClick={logout} className="min-h-11 rounded-full px-4 text-sm font-semibold text-blush-700 hover:bg-blush-100">Log out</button>
            </>) : (<>
              <ButtonLink to="/login" variant="ghost">Log In</ButtonLink>
              <ButtonLink to="/register">Register</ButtonLink>
            </>)}
          </div>
          <button type="button" className="grid h-11 w-11 place-items-center rounded-full hover:bg-blush-100 md:hidden"
            aria-expanded={open} aria-controls="mobile-nav" aria-label="Menu" onClick={() => setOpen((o) => !o)}>
            <span aria-hidden="true" className="text-2xl">{open ? "✕" : "☰"}</span>
          </button>
        </div>
        {open && (
          <nav id="mobile-nav" aria-label="Mobile" className="flex flex-col gap-1 border-t border-blush-100 bg-cream px-4 py-3 md:hidden">
            {[...nav, ...(me ? [] : [{ to: "/login", label: "Log In" }, { to: "/register", label: "Register" }])].map((n) => (
              <Link key={n.to} to={n.to} aria-current={active(n.to) ? "page" : undefined}
                className={`rounded-2xl px-4 py-3 font-medium ${active(n.to) ? "bg-blush-100 text-blush-700" : ""}`}>
                {n.label}
              </Link>
            ))}
            {me && <button type="button" onClick={logout} className="rounded-2xl px-4 py-3 text-left font-medium">Log out</button>}
          </nav>
        )}
      </header>
      <main className="flex-1">{children}</main>
      <footer className="border-t border-blush-100 bg-white/60">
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
    </div>
  );
}
