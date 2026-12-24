import { useSyncExternalStore, type AnchorHTMLAttributes, type MouseEvent, type ReactNode } from "react";

function subscribe(cb: () => void) {
  window.addEventListener("popstate", cb);
  window.addEventListener("psst:nav", cb);
  return () => {
    window.removeEventListener("popstate", cb);
    window.removeEventListener("psst:nav", cb);
  };
}

export function usePath(): string {
  const raw = useSyncExternalStore(subscribe, () => window.location.pathname, () => "/");
  return raw.replace(/\/+$/, "") || "/";
}

/** Returns the query string ("?q=carl" or ""), so pages can keep things like search filters in the URL. */
export function useSearch(): string {
  return useSyncExternalStore(subscribe, () => window.location.search, () => "");
}

/** True when this page was reached by tapping something inside the website (not by opening a link or typing the address). */
export function openedInApp(): boolean {
  return !!(window.history.state as { inApp?: boolean } | null)?.inApp;
}

/** Only same-site paths are allowed as a "go here after login" target (never another website). */
export function safeNext(raw: string | null): string {
  return raw && /^\/(?![/\\])/.test(raw) && !raw.startsWith("/login") && !raw.startsWith("/register") ? raw : "/";
}

export function navigate(to: string, opts: { replace?: boolean; inApp?: boolean } = {}) {
  if (to !== window.location.pathname + window.location.search) {
    window.history[opts.replace ? "replaceState" : "pushState"]({ inApp: opts.inApp ?? true }, "", to);
    window.dispatchEvent(new Event("psst:nav"));
  }
  window.scrollTo(0, 0);
}

type LinkProps = { to: string; children: ReactNode } & Omit<AnchorHTMLAttributes<HTMLAnchorElement>, "href">;

export function Link({ to, children, onClick, ...rest }: LinkProps) {
  const handle = (e: MouseEvent<HTMLAnchorElement>) => {
    onClick?.(e);
    if (e.defaultPrevented || e.metaKey || e.ctrlKey || e.shiftKey || e.button !== 0) return;
    e.preventDefault();
    navigate(to);
  };
  return (
    <a href={to} onClick={handle} {...rest}>
      {children}
    </a>
  );
}
