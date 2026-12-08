import { useEffect, useState, type FormEvent } from "react";
import ClaimModal from "../components/Claim";
import { GiftArt, designs, type DesignId } from "../components/gifts";
import { FunnelIcon } from "../components/icons";
import { Button, Modal, Notice, SelectField, TextField } from "../components/ui";
import { api, ApiError } from "../lib/api";
import { navigate, useSearch } from "../lib/router";
import { categories } from "../lib/sample";
import { tokenize } from "../lib/validate";

type Result = { design: DesignId };
type State = { status: "idle" | "loading" | "done" | "error"; results: Result[]; error: string };
const FILTERS = ["topic", "category", "design", "platform", "handle"] as const;
const PLATFORMS = [["facebook", "Facebook"], ["instagram", "Instagram"], ["tiktok", "TikTok"]] as const;

/** /search?q=...&topic=...&category=...&design=...&platform=...&handle=...  Everything is kept in the URL. */
export default function Search() {
  const search = useSearch();
  const params = new URLSearchParams(search);
  const q = (params.get("q") ?? "").trim();
  const [st, setSt] = useState<State>({ status: "idle", results: [], error: "" });
  const [filtering, setFiltering] = useState(false);
  const [claim, setClaim] = useState(false);
  const active = FILTERS.filter((k) => k !== "platform" && params.get(k)).length;

  useEffect(() => {
    const p = new URLSearchParams(search);
    const term = (p.get("q") ?? "").trim();
    if (!tokenize(term).some((t) => t.length >= 3)) {
      setSt({ status: "error", results: [], error: term ? "Type at least 3 letters of a name or keyword." : "Type a name or keyword in the search box." });
      return;
    }
    const qs = new URLSearchParams({ q: term });
    for (const k of FILTERS) { const v = p.get(k); if (v) qs.set(k, v); }
    let off = false;
    setSt({ status: "loading", results: [], error: "" });
    api<{ results: Result[] }>(`/api/search?${qs}`)
      .then((r) => { if (!off) setSt({ status: "done", results: r.results, error: "" }); })
      .catch((e) => { if (!off) setSt({ status: "error", results: [], error: e instanceof ApiError ? e.message : "Search failed. Try again." }); });
    return () => { off = true; };
  }, [search]);

  const apply = (filters: Record<string, string>) => {
    const p = new URLSearchParams();
    p.set("q", q);
    for (const [k, v] of Object.entries(filters)) if (v.trim()) p.set(k, v.trim());
    navigate(`/search?${p}`);
  };

  return (
    <div className="mx-auto max-w-2xl px-4 py-6">
      <div className="flex items-center justify-between gap-3">
        <div className="min-w-0">
          <h1 className="font-display text-3xl text-blush-700">Search</h1>
          {q && <p className="truncate text-sm text-ink/70">Results for “{q}”</p>}
        </div>
        <button type="button" onClick={() => setFiltering(true)} aria-label={active ? `Filters (${active} on)` : "Filters"}
          className="press relative grid h-12 w-12 shrink-0 place-items-center rounded-full border-2 border-blush-300 bg-white text-blush-700 hover:bg-blush-100">
          <FunnelIcon />
          {active > 0 && <span className="absolute -right-1 -top-1 grid h-5 min-w-5 place-items-center rounded-full bg-blush-500 px-1 text-xs font-bold text-white">{active}</span>}
        </button>
      </div>

      <div className="mt-5 space-y-3" aria-live="polite">
        {st.status === "loading" && (
          <div role="status" className="a-fade flex items-center justify-center gap-3 rounded-3xl bg-white/70 p-8 text-ink/70">
            <span className="h-5 w-5 animate-spin rounded-full border-2 border-blush-300 border-t-blush-500" aria-hidden="true" /> Searching…
          </div>
        )}
        {st.status === "error" && <p role="alert" className="rounded-2xl bg-red-50 p-4 text-sm font-medium text-red-700">{st.error}</p>}
        {st.status === "done" && st.results.length === 0 && (
          <div className="a-fade rounded-3xl border border-dashed border-blush-300 bg-white/70 p-8 text-center">
            <h2 className="font-display text-2xl text-blush-700">No results found</h2>
            <p className="mt-2 text-sm text-ink/70">Try fewer words or a different spelling{active ? ", or clear your filters" : ""}. Senders choose whether their gift can be found.</p>
            {active > 0 && <Button className="mt-4" variant="outline" onClick={() => apply({})}>Clear filters</Button>}
          </div>
        )}
        {st.status === "done" && st.results.map((r, i) => (
          <div key={i} className="a-fade flex items-center gap-4 rounded-3xl border border-blush-100 bg-white p-4 shadow-sm">
            <GiftArt design={r.design} className="h-16 w-16 shrink-0" />
            <p className="min-w-0 flex-1 font-semibold">A mystery message was found!</p>
            <Button onClick={() => setClaim(true)}>Open</Button>
          </div>
        ))}
        {st.status === "done" && st.results.length > 0 && <p className="text-center text-xs text-ink/60">Showing up to 10 results.</p>}
        <Notice>Search results never show the sender, the message, or any private details.</Notice>
      </div>

      {filtering && <FilterModal params={params} onClose={() => setFiltering(false)} onSave={(f) => { setFiltering(false); apply(f); }} />}
      {claim && <ClaimModal onClose={() => setClaim(false)} />}
    </div>
  );
}

function FilterModal({ params, onClose, onSave }: { params: URLSearchParams; onClose: () => void; onSave: (f: Record<string, string>) => void }) {
  const init = () => ({ topic: params.get("topic") ?? "", category: params.get("category") ?? "", design: params.get("design") ?? "", platform: params.get("platform") ?? "facebook", handle: params.get("handle") ?? "" });
  const [f, setF] = useState(init);
  const set = (k: keyof typeof f, v: string) => setF((p) => ({ ...p, [k]: v }));
  const submit = (e: FormEvent) => {
    e.preventDefault();
    // A platform without a handle means nothing, so it isn't sent.
    onSave({ topic: f.topic, category: f.category, design: f.design, handle: f.handle, platform: f.handle.trim() ? f.platform : "" });
  };
  return (
    <Modal title="Make your search more accurate" onClose={onClose}>
      <form onSubmit={submit} className="space-y-4" noValidate>
        <TextField label="Hobbies / topics" optional value={f.topic} onChange={(e) => set("topic", e.target.value)} maxLength={60} placeholder="e.g. music, anime" />
        <SelectField label="Category" optional value={f.category} onChange={(e) => set("category", e.target.value)}>
          <option value="">Any category</option>
          {categories.map((c) => <option key={c}>{c}</option>)}
        </SelectField>
        <SelectField label="Design" optional value={f.design} onChange={(e) => set("design", e.target.value)}>
          <option value="">Any design</option>
          {designs.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
        </SelectField>
        <fieldset className="min-w-0 space-y-2">
          <legend className="text-sm font-semibold">Social media handle <span className="font-normal text-ink/60">(optional)</span></legend>
          <div className="flex gap-2">
            <label className="sr-only" htmlFor="f-platform">Platform</label>
            <select id="f-platform" value={f.platform} onChange={(e) => set("platform", e.target.value)} className="min-h-11 rounded-2xl border-2 border-blush-100 bg-white px-3 text-base focus-visible:border-blush-500 focus-visible:outline-none">
              {PLATFORMS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
            </select>
            <label className="sr-only" htmlFor="f-handle">Handle</label>
            <input id="f-handle" value={f.handle} onChange={(e) => set("handle", e.target.value)} maxLength={200} autoComplete="off" placeholder="@name or profile link"
              className="min-h-11 min-w-0 flex-1 rounded-2xl border-2 border-blush-100 bg-white px-4 text-base focus-visible:border-blush-500 focus-visible:outline-none" />
          </div>
          <p className="text-xs text-ink/60">Must match exactly. It only narrows a name search, and is never shown or stored in plain text.</p>
        </fieldset>
        <div className="flex gap-3">
          <Button type="submit">Save</Button>
          <Button variant="outline" onClick={() => setF({ topic: "", category: "", design: "", platform: "facebook", handle: "" })}>Clear</Button>
        </div>
      </form>
    </Modal>
  );
}
