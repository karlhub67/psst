import { useEffect, useState, type FormEvent } from "react";
import { navigate, usePath, useSearch } from "../lib/router";
import { SearchIcon } from "./icons";

const FILTER_KEYS = ["category", "design", "topic", "platform", "handle", "connected", "tab"];

/** Search field. Enter or the button opens the results page (/search?q=...). Filters are kept when searching again from the results page. */
export default function SearchBox({ autoFocus = false, onDone, className = "" }: { autoFocus?: boolean; onDone?: () => void; className?: string }) {
  const path = usePath();
  const search = useSearch();
  const [q, setQ] = useState(() => (path === "/search" ? new URLSearchParams(search).get("q") ?? "" : ""));
  useEffect(() => {
    if (path === "/search") setQ(new URLSearchParams(search).get("q") ?? "");
  }, [path, search]);

  const submit = (e: FormEvent) => {
    e.preventDefault();
    const params = new URLSearchParams();
    params.set("q", q.trim());
    if (path === "/search") {
      const cur = new URLSearchParams(search);
      for (const k of FILTER_KEYS) { const v = cur.get(k); if (v) params.set(k, v); }
    }
    (document.activeElement as HTMLElement | null)?.blur();
    onDone?.();
    navigate(`/search?${params}`);
  };

  return (
    <form role="search" onSubmit={submit} noValidate className={`flex items-center gap-2 ${className}`}>
      <label htmlFor="search-box" className="sr-only">Search</label>
      <input id="search-box" name="psst_lookup" type="search" enterKeyHint="search" value={q} onChange={(e) => setQ(e.target.value)} maxLength={100} autoComplete="off" autoCorrect="off" autoCapitalize="none" spellCheck={false} data-lpignore="true" data-1p-ignore autoFocus={autoFocus}
        placeholder="Search"
        className="block min-h-11 min-w-0 flex-1 rounded-full border border-blush-300/70 bg-white px-5 py-2 text-base text-ink transition placeholder:text-ink/50 focus-visible:border-blush-500 focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-blush-100" />
      <button type="submit" aria-label="Search" className="press grid h-11 w-11 shrink-0 place-items-center rounded-full bg-blush-700 text-white shadow-md shadow-blush-700/25"><SearchIcon /></button>
    </form>
  );
}
