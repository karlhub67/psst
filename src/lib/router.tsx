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

export function navigate(to: string, opts: { replace?: boolean } = {}) {
  if (to !== window.location.pathname + window.location.search) {
    window.history[opts.replace ? "replaceState" : "pushState"]({}, "", to);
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
