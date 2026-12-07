import { useEffect, useState, type FormEvent } from "react";
import { navigate, usePath, useSearch } from "../lib/router";
import { SearchIcon } from "./icons";
import { Button } from "./ui";

export const SEARCH_INPUT_ID = "header-search";
const FILTER_KEYS = ["category", "design", "topic", "platform", "handle"];

/** Scrolls to the top and puts the cursor in the header search box (used by the Home page button). */
export function focusSearch() {
  window.scrollTo({ top: 0, behavior: "smooth" });
  document.getElementById(SEARCH_INPUT_ID)?.focus();
}

/** The header search box. Enter or the button opens the results page (/search?q=...). Results never show up here. */
export default function HeaderSearch() {
  const path = usePath();
  const search = useSearch();
  const [q, setQ] = useState("");

  // On the results page the box mirrors the URL (so back/forward and "Save" in the filters stay in sync).
  useEffect(() => {
    if (path === "/search") setQ(new URLSearchParams(search).get("q") ?? "");
  }, [path, search]);

  const submit = (e: FormEvent) => {
    e.preventDefault();
    const params = new URLSearchParams();
    params.set("q", q.trim());
    // Keep the filters when searching again from the results page.
    if (path === "/search") {
      const cur = new URLSearchParams(search);
      for (const k of FILTER_KEYS) { const v = cur.get(k); if (v) params.set(k, v); }
    }
    (document.activeElement as HTMLElement | null)?.blur();
    navigate(`/search?${params}`);
  };

  return (
    <form role="search" onSubmit={submit} noValidate className="order-last flex w-full items-center gap-2 lg:order-none lg:w-72 lg:shrink-0">
      <label htmlFor={SEARCH_INPUT_ID} className="sr-only">Search for a gift by name or keyword</label>
      <input id={SEARCH_INPUT_ID} type="search" enterKeyHint="search" value={q} onChange={(e) => setQ(e.target.value)} maxLength={100} autoComplete="off"
        placeholder="Search a name or keyword"
        className="block min-h-11 min-w-0 flex-1 rounded-full border-2 border-blush-100 bg-white px-4 py-2 text-base text-ink placeholder:text-ink/40 focus-visible:border-blush-500 focus-visible:outline-none" />
      <Button type="submit" className="px-3!" aria-label="Search"><SearchIcon /></Button>
    </form>
  );
}
