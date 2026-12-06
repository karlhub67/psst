import { useEffect, useState, type FormEvent } from "react";
import { api, ApiError } from "../lib/api";
import { navigate, usePath } from "../lib/router";
import { tokenize } from "../lib/validate";
import { categories } from "../lib/sample";
import { GiftArt, designs, type DesignId } from "./gifts";
import { Button, Card, Notice, SelectField, TextField } from "./ui";

const MIN_LEN = 3;
export const SEARCH_INPUT_ID = "header-search";

/** Scrolls to the top and puts the cursor in the header search box (used by the Home page button). */
export function focusSearch() {
  window.scrollTo({ top: 0, behavior: "smooth" });
  document.getElementById(SEARCH_INPUT_ID)?.focus();
}

type Result = { design: DesignId };

export default function HeaderSearch() {
  const path = usePath();
  const [q, setQ] = useState("");
  const [category, setCategory] = useState("");
  const [design, setDesign] = useState("");
  const [topic, setTopic] = useState("");
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const [results, setResults] = useState<Result[] | null>(null);
  const [term, setTerm] = useState("");
  const [claiming, setClaiming] = useState(false);
  const [code, setCode] = useState("");
  const [codeErr, setCodeErr] = useState("");

  const close = () => setOpen(false);
  useEffect(close, [path]);
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && close();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open]);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setOpen(true); setClaiming(false); setCodeErr("");
    if (!tokenize(q).some((t) => Array.from(t).length >= MIN_LEN)) {
      setErr(`Type at least ${MIN_LEN} letters of a name or keyword.`); setResults(null); return;
    }
    const params = new URLSearchParams({ q: q.trim() });
    if (category) params.set("category", category);
    if (design) params.set("design", design);
    if (topic.trim()) params.set("topic", topic.trim());
    setErr(""); setBusy(true);
    try {
      const r = await api<{ results: Result[] }>(`/api/search?${params}`);
      setTerm(q.trim()); setResults(r.results);
    } catch (x) { setErr(x instanceof ApiError ? x.message : "Search failed."); setResults(null); }
    finally { setBusy(false); }
  };

  const claim = async (e: FormEvent) => {
    e.preventDefault();
    setCodeErr("");
    try {
      const r = await api<{ ref: string }>("/api/claim", { method: "POST", body: { code } });
      setOpen(false); setCode("");
      navigate(`/gift/${r.ref}`);
    } catch (x) { setCodeErr(x instanceof ApiError ? x.message : "Couldn't check that code."); }
  };

  return (
    <>
      <form role="search" onSubmit={submit} noValidate className="order-last flex w-full items-center gap-2 lg:order-none lg:w-72 lg:shrink-0">
        <label htmlFor={SEARCH_INPUT_ID} className="sr-only">Search for a gift by name or keyword</label>
        <input id={SEARCH_INPUT_ID} type="search" value={q} onChange={(e) => setQ(e.target.value)} maxLength={100} autoComplete="off"
          placeholder="Search a name or keyword"
          className="block min-h-11 min-w-0 flex-1 rounded-full border-2 border-blush-100 bg-white px-4 py-2 text-base text-ink placeholder:text-ink/40 focus-visible:border-blush-500 focus-visible:outline-none" />
        <Button type="submit" className="px-3!" disabled={busy} aria-label={busy ? "Searching" : "Search"}>
          <svg viewBox="0 0 24 24" className="h-5 w-5" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round">
            <circle cx="11" cy="11" r="7" /><path d="M20 20l-4-4" />
          </svg>
        </Button>
      </form>

      {open && (
        <div className="absolute inset-x-0 top-full border-b border-blush-100 bg-cream shadow-lg shadow-blush-300/20" aria-live="polite">
          <div className="mx-auto max-h-[75dvh] max-w-2xl overflow-y-auto px-4 py-4">
            <div className="flex items-start justify-between gap-3">
              <p className="text-sm font-semibold">
                {busy ? "Searching…" : results ? (results.length === 0 ? "No mystery gifts found" : `${results.length} mystery ${results.length === 1 ? "gift" : "gifts"} found`) : "Search"}
              </p>
              <button type="button" onClick={close} aria-label="Close search results" className="grid h-9 w-9 shrink-0 place-items-center rounded-full hover:bg-blush-100">✕</button>
            </div>

            <form onSubmit={submit} noValidate>
              <details className="mt-2 rounded-2xl border border-blush-100 bg-white/70 px-4 py-2" open={!!(category || design || topic)}>
                <summary className="min-h-9 cursor-pointer py-1 text-sm font-semibold text-blush-700">Narrow results (optional)</summary>
                <div className="grid gap-3 pb-2 sm:grid-cols-3">
                  <SelectField label="Category" value={category} onChange={(e) => setCategory(e.target.value)}>
                    <option value="">Any</option>
                    {categories.map((c) => <option key={c}>{c}</option>)}
                  </SelectField>
                  <SelectField label="Design" value={design} onChange={(e) => setDesign(e.target.value)}>
                    <option value="">Any</option>
                    {designs.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
                  </SelectField>
                  <TextField label="Hobby or topic" value={topic} onChange={(e) => setTopic(e.target.value)} maxLength={100} placeholder="e.g. music" />
                </div>
                <Button type="submit" variant="outline" disabled={busy}>Apply</Button>
              </details>
            </form>

            {err && <p role="alert" className="mt-3 text-sm font-medium text-red-700">{err}</p>}

            {results && results.length === 0 && (
              <p className="mt-3 text-center text-sm text-ink/70">Nothing found for “{term}”. Senders choose whether their gift can be found.</p>
            )}
            {results && results.length > 0 && (
              <ul className="mt-3 space-y-3">
                {results.map((r, i) => (
                  <li key={i}>
                    <Card className="flex items-center gap-4">
                      <GiftArt design={r.design} className="h-16 w-16 shrink-0" />
                      <p className="flex-1 font-semibold">A mystery message was found!</p>
                      <Button onClick={() => setClaiming(true)}>Open</Button>
                    </Card>
                  </li>
                ))}
              </ul>
            )}
            {results && results.length >= 10 && <p className="mt-2 text-center text-xs text-ink/60">Showing up to 10. Add more of the name or a keyword to narrow it down.</p>}

            {claiming && (
              <Card className="mt-4">
                <h2 className="font-display text-2xl">Prove it's yours</h2>
                <p className="mt-1 text-sm text-ink/75">A keyword match isn't proof this letter is meant for you. To open it, use one of these:</p>
                <ul className="mt-3 list-disc space-y-1 pl-5 text-sm">
                  <li>The private link the sender gave you.</li>
                  <li>A claim code from the sender (enter below).</li>
                  <li>The Psst! account the gift was sent to.</li>
                </ul>
                <form onSubmit={claim} className="mt-4 flex flex-col gap-3 sm:flex-row sm:items-start" noValidate>
                  <TextField wrapperClass="flex-1" label="Claim code" value={code} onChange={(e) => setCode(e.target.value)} error={codeErr} autoComplete="off" />
                  <Button type="submit" className="sm:mt-6">Claim</Button>
                </form>
              </Card>
            )}
            <div className="mt-4"><Notice>Search results never show the sender, the message, or any private details.</Notice></div>
          </div>
        </div>
      )}
    </>
  );
}
