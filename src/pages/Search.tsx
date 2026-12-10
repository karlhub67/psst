import { useEffect, useState, type FormEvent } from "react";
import { GiftArt, designKind, designs, type DesignId } from "../components/gifts";
import PasswordModal from "../components/PasswordModal";
import PageBar from "../components/PageBar";
import PeopleResults from "../components/PeopleList";
import SearchBox from "../components/SearchBox";
import { FunnelIcon, LockIcon } from "../components/icons";
import { Button, Modal, SelectField, TextField, Toggle } from "../components/ui";
import { api, ApiError, useSession } from "../lib/api";
import { navigate, useSearch } from "../lib/router";
import { categories } from "../lib/sample";
import { tokenize } from "../lib/validate";

type Result = { design: DesignId; name: string; locked: boolean; ref: string; kind?: "card" | "ultimate" };
type Found = { results: Result[]; more: boolean; page: number };
type State = { status: "idle" | "loading" | "done" | "error"; results: Result[]; error: string; more: boolean; page: number; loadingMore: boolean };
const FILTERS = ["topic", "category", "design", "platform", "handle", "connected"] as const;
const PLATFORMS = [["facebook", "Facebook"], ["instagram", "Instagram"], ["tiktok", "TikTok"]] as const;

/** /search?q=...&topic=...&category=...&design=...&platform=...&handle=...&connected=1  Everything is kept in the URL. */
export default function Search() {
  const search = useSearch();
  const params = new URLSearchParams(search);
  const q = (params.get("q") ?? "").trim();
  const tab: "gift" | "people" = params.get("tab") === "people" ? "people" : "gift"; // Gift and People, like the FYP / Story tabs on Home
  const [st, setSt] = useState<State>({ status: "idle", results: [], error: "", more: false, page: 0, loadingMore: false });
  const [filtering, setFiltering] = useState(false);
  const [pw, setPw] = useState<string | null>(null); // reference of the password gift being opened
  const [rnd, setRnd] = useState<{ busy: boolean; error: string }>({ busy: false, error: "" });
  const active = FILTERS.filter((k) => k !== "platform" && params.get(k)).length;

  const query = (page: number) => {
    const p = new URLSearchParams(search);
    const qs = new URLSearchParams({ q: (p.get("q") ?? "").trim() });
    for (const k of FILTERS) { const v = p.get(k); if (v) qs.set(k, v); }
    if (page > 0) qs.set("page", String(page));
    return qs;
  };
  useEffect(() => {
    const p = new URLSearchParams(search);
    if (p.get("tab") === "people") return; // the People tab does its own searching
    const term = (p.get("q") ?? "").trim();
    if (!tokenize(term).some((t) => t.length >= 3)) {
      setSt({ status: "error", results: [], error: term ? "Type at least 3 letters of a name or keyword." : "Type a name or keyword in the search box.", more: false, page: 0, loadingMore: false });
      return;
    }
    let off = false;
    setSt({ status: "loading", results: [], error: "", more: false, page: 0, loadingMore: false });
    api<Found>(`/api/search?${query(0)}`)
      .then((r) => { if (!off) setSt({ status: "done", results: r.results, error: "", more: r.more, page: 0, loadingMore: false }); })
      .catch((e) => { if (!off) setSt({ status: "error", results: [], error: e instanceof ApiError ? e.message : "Search failed. Try again.", more: false, page: 0, loadingMore: false }); });
    return () => { off = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [search]);

  const loadMore = async () => {
    if (st.loadingMore) return;
    const next = st.page + 1;
    setSt((x) => ({ ...x, loadingMore: true }));
    try {
      const r = await api<Found>(`/api/search?${query(next)}`);
      setSt((x) => ({ ...x, results: [...x.results, ...r.results.filter((n) => !x.results.some((o) => o.ref.split(".")[1] === n.ref.split(".")[1]))], more: r.more, page: next, loadingMore: false }));
    } catch (e) { setSt((x) => ({ ...x, loadingMore: false, error: e instanceof ApiError ? e.message : "Couldn't load more." })); }
  };

  /** Public gifts always have a password, so tapping one asks for it first (the server checks it). */
  const openResult = (ref: string, locked: boolean) => { if (locked) setPw(ref); else navigate(`/gift/${ref}`); };

  const random = async () => {
    setRnd({ busy: true, error: "" });
    try { const r = await api<{ ref: string; locked: boolean }>("/api/random"); setRnd({ busy: false, error: "" }); openResult(r.ref, r.locked); }
    catch (e) { setRnd({ busy: false, error: e instanceof ApiError ? e.message : "Couldn't pick one. Try again." }); }
  };

  const switchTab = (t: "gift" | "people") => navigate(`/search?${new URLSearchParams(t === "people" ? { q, tab: "people" } : { q })}`, { replace: true });

  const apply = (filters: Record<string, string>) => {
    const p = new URLSearchParams();
    p.set("q", q);
    for (const [k, v] of Object.entries(filters)) if (v.trim()) p.set(k, v.trim());
    navigate(`/search?${p}`);
  };

  return (
    <>
    <PageBar to="/">
      <SearchBox className="min-w-0 flex-1" />
      {tab === "gift" && <button type="button" onClick={() => setFiltering(true)} aria-label={active ? `Filters (${active} on)` : "Filters"}
        className="press relative grid h-11 w-11 shrink-0 place-items-center rounded-full border-2 border-blush-300 bg-white text-blush-700 hover:bg-blush-100">
        <FunnelIcon />
        {active > 0 && <span className="absolute -right-1 -top-1 grid h-5 min-w-5 place-items-center rounded-full bg-blush-500 px-1 text-xs font-bold text-white">{active}</span>}
      </button>}
    </PageBar>
    <div className="mx-auto max-w-2xl px-4 py-4">
      {/* Same look as the FYP / Story tabs: the current one is bold with a bar under it. */}
      <div role="tablist" aria-label="Search" className="flex justify-center gap-10">
        {([["gift", "Gift"], ["people", "People"]] as const).map(([id, label]) => (
          <button key={id} type="button" role="tab" aria-selected={tab === id} onClick={() => switchTab(id)}
            className={`press relative min-h-10 px-1 text-base font-bold ${tab === id ? "text-ink" : "text-ink/45"}`}>
            {label}
            <span className={`absolute inset-x-0 bottom-0 mx-auto h-0.5 rounded-full bg-blush-500 transition-all ${tab === id ? "w-6" : "w-0"}`} />
          </button>
        ))}
      </div>
      {tab === "people" && <PeopleResults q={q} />}
      {tab === "gift" && <div className="mt-5 space-y-3" aria-live="polite">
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
        {st.status === "done" && st.results.map((r) => (
          <div key={r.ref.split(".")[1]} className="a-fade flex items-center gap-3 rounded-3xl border border-blush-100 bg-white p-4 shadow-sm">
            <GiftArt design={r.design} className="h-16 w-16 shrink-0" />
            <div className="min-w-0 flex-1">
              <p className="break-words font-semibold leading-snug">Message for {r.name}</p>
              <p className="mt-0.5 flex items-center gap-1 text-xs text-ink/60">
                {r.kind === "ultimate" ? "Ultimate Gift" : designKind(r.design) === "envelope" ? "Confession card" : "Gift"}{r.locked && <><span aria-hidden="true">·</span><LockIcon className="h-3.5 w-3.5" />Password</>}
              </p>
            </div>
            <Button onClick={() => openResult(r.ref, r.locked)}>Open</Button>
          </div>
        ))}
        {st.status === "done" && st.results.length > 0 && <p className="text-center text-xs text-ink/60">Showing up to 10 results at a time.</p>}
        {st.status === "done" && st.more && (
          <div className="text-center"><Button variant="outline" onClick={loadMore} disabled={st.loadingMore}>{st.loadingMore ? "…" : "Show more"}</Button></div>
        )}
        {st.status === "done" && st.error && <p role="alert" className="text-center text-xs font-medium text-red-700">{st.error}</p>}
        <div className="pt-2 text-center">
          <Button variant="ghost" onClick={random} disabled={rnd.busy}>{rnd.busy ? "…" : "Open a random gift"}</Button>
          {rnd.error && <p role="alert" className="mt-1 text-xs font-medium text-red-700">{rnd.error}</p>}
        </div>

      </div>}

      {filtering && <FilterModal params={params} onClose={() => setFiltering(false)} onSave={(f) => { setFiltering(false); apply(f); }} />}
      {pw && <PasswordModal giftRef={pw} onClose={() => setPw(null)} />}
    </div>
    </>
  );
}

function FilterModal({ params, onClose, onSave }: { params: URLSearchParams; onClose: () => void; onSave: (f: Record<string, string>) => void }) {
  const init = () => ({ topic: params.get("topic") ?? "", category: params.get("category") ?? "", design: params.get("design") ?? "", platform: params.get("platform") ?? "facebook", handle: params.get("handle") ?? "", connected: params.get("connected") === "1" });
  const [f, setF] = useState(init);
  const { me } = useSession();
  const set = (k: "topic" | "category" | "design" | "platform" | "handle", v: string) => setF((p) => ({ ...p, [k]: v }));
  const submit = (e: FormEvent) => {
    e.preventDefault();
    // A platform without a handle means nothing, so it isn't sent.
    onSave({ topic: f.topic, category: f.category, design: f.design, handle: f.handle, platform: f.handle.trim() ? f.platform : "", connected: f.connected && me ? "1" : "" });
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
            <input id="f-handle" name="fld_social_ref" value={f.handle} onChange={(e) => set("handle", e.target.value)} maxLength={200} autoComplete="off" placeholder="@name or profile link"
              className="min-h-11 min-w-0 flex-1 rounded-2xl border-2 border-blush-100 bg-white px-4 text-base focus-visible:border-blush-500 focus-visible:outline-none" />
          </div>
          <p className="text-xs text-ink/60">Must match exactly. It only narrows a name search, and is never shown or stored in plain text.</p>
        </fieldset>
        <div className="rounded-2xl border-2 border-blush-100 px-3">
          <Toggle label="Only people connected to me" checked={f.connected && !!me} onChange={(v) => setF((p) => ({ ...p, connected: v }))}
            hint={me ? "Hides messages for someone else with the same name. Matches your nickname and the social links on your profile." : "Log in to use this."} />
        </div>
        <div className="flex gap-3">
          <Button type="submit">Save</Button>
          <Button variant="outline" onClick={() => setF({ topic: "", category: "", design: "", platform: "facebook", handle: "", connected: false })}>Clear</Button>
        </div>
      </form>
    </Modal>
  );
}
