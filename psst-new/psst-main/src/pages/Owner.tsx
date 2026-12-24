import { useCallback, useEffect, useState } from "react";
import QrArt from "../components/QrArt";
import PageBar from "../components/PageBar";
import { designs, type DesignId } from "../components/gifts";
import { Button, Card, Notice, SelectField, TextArea, TextField } from "../components/ui";
import { api, ApiError, useSession } from "../lib/api";
import { categories } from "../lib/sample";

type Row = { id: string; kind: string; design: string; category: string; delivery: string; status: string; createdAt: number; title: string; preview: string };
type Detail = {
  intro: string; newPath?: string;
  id: string; kind: string; design: DesignId; category: string; delivery: string; status: string; createdAt: number;
  title: string; message: string; hint: string; pages: { text: string; files: number }[] | null; end: { title: string; text: string } | null;
};

const when = (ms: number) => new Date(ms).toLocaleString([], { month: "short", day: "numeric", year: "numeric", hour: "numeric", minute: "2-digit" });

/** The owner's page: every gift ever sent, newest first, and a form to fix the words of any of them. Only the owner account sees it. */
export default function Owner() {
  const { me, loaded } = useSession();
  const [rows, setRows] = useState<Row[]>([]);
  const [next, setNext] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const [open, setOpen] = useState<string | null>(null);

  const load = useCallback(async (offset: number) => {
    setBusy(true); setErr("");
    try {
      const r = await api<{ items: Row[]; next: number | null }>(`/api/owner/gifts?offset=${offset}`);
      setRows((p) => (offset ? [...p, ...r.items] : r.items)); setNext(r.next);
    } catch (e) { setErr(e instanceof ApiError ? e.message : "Couldn't load the gifts."); }
    finally { setBusy(false); }
  }, []);
  useEffect(() => { if (me?.isOwner) void load(0); }, [me?.isOwner, load]);

  if (!loaded) return <p className="px-4 py-20 text-center text-ink/70">Loading…</p>;
  if (!me?.isOwner)
    return (<><PageBar to="/" /><div className="mx-auto max-w-md px-4 py-20 text-center"><h1 className="font-display text-4xl text-blush-700">Nothing here</h1><p className="mt-2 text-ink/70">This page doesn't exist.</p></div></>);

  if (open)
    return (
      <>
        <PageBar title="Edit gift" to="/owner" />
        <GiftEditor key={open} id={open} onBack={() => setOpen(null)} onSaved={(d) => setRows((p) => p.map((r) => (r.id === d.id ? { ...r, title: d.title, preview: d.message.slice(0, 90), category: d.category, design: d.design } : r)))} />
      </>
    );

  return (
    <>
      <PageBar title="All gifts" to="/settings" />
      <div className="mx-auto max-w-xl space-y-3 px-4 py-4">
        {err && <p role="alert" className="text-sm font-medium text-red-700">{err}</p>}
        {rows.map((r) => (
          <button key={r.id} type="button" onClick={() => setOpen(r.id)} className="press block w-full text-left">
            <Card className="!p-4">
              <p className="flex items-center justify-between gap-2 text-xs text-ink/70"><span>{r.kind === "ultimate" ? "Ultimate Gift" : r.category}</span><span>{when(r.createdAt)}</span></p>
              <p className="mt-1 truncate font-semibold">{r.title || "(no title)"}</p>
              <p className="truncate text-sm text-ink/80">{r.preview || "(no message)"}</p>
            </Card>
          </button>
        ))}
        {!busy && !err && rows.length === 0 && <p className="py-10 text-center text-sm text-ink/70">No gifts yet.</p>}
        {next !== null && <Button variant="outline" className="w-full" disabled={busy} onClick={() => void load(next)}>{busy ? "Loading…" : "Load more"}</Button>}
      </div>
    </>
  );
}

function GiftEditor({ id, onBack, onSaved }: { id: string; onBack: () => void; onSaved: (d: Detail) => void }) {
  const [d, setD] = useState<Detail | null>(null);
  const [f, setF] = useState<{ title: string; message: string; hint: string; category: string; design: string; intro: string; pages: string[]; endTitle: string; endText: string } | null>(null);
  const [err, setErr] = useState("");
  const [msg, setMsg] = useState("");
  const [busy, setBusy] = useState(false);
  const [link, setLink] = useState("");

  const fill = (x: Detail) => { setD(x); setF({ title: x.title, message: x.message, hint: x.hint, category: x.category, design: x.design, intro: x.intro, pages: (x.pages ?? []).map((p) => p.text), endTitle: x.end?.title ?? "", endText: x.end?.text ?? "" }); };
  useEffect(() => {
    let off = false;
    api<Detail>(`/api/owner/gifts/${encodeURIComponent(id)}`).then((x) => { if (!off) fill(x); }).catch((e) => { if (!off) setErr(e instanceof ApiError ? e.message : "Couldn't load this gift."); });
    return () => { off = true; };
  }, [id]);

  if (!d || !f) return <div className="mx-auto max-w-xl px-4 py-10 text-center text-sm text-ink/70">{err ? <p role="alert" className="font-medium text-red-700">{err}</p> : "Loading…"}</div>;
  const ultimate = d.kind === "ultimate";
  const set = (k: keyof typeof f, v: string) => setF((p) => (p ? { ...p, [k]: v } : p));
  const setPage = (i: number, v: string) => setF((p) => (p ? { ...p, pages: p.pages.map((t, j) => (j === i ? v : t)) } : p));

  const save = async () => {
    setBusy(true); setErr(""); setMsg("");
    try {
      const body: Record<string, unknown> = { title: f.title, message: f.message, hint: f.hint, category: f.category, design: f.design, intro: f.intro };
      if (ultimate) { body.pages = f.pages; body.endTitle = f.endTitle; body.endText = f.endText; }
      const x = await api<Detail>(`/api/owner/gifts/${encodeURIComponent(id)}`, { method: "PATCH", body });
      fill(x); onSaved(x); setLink(x.newPath ? window.location.origin + x.newPath : ""); setMsg("Saved. Here is the new link and QR code.");
    } catch (e) { setErr(e instanceof ApiError ? e.message : "Couldn't save."); }
    finally { setBusy(false); }
  };

  return (
    <div className="mx-auto max-w-xl space-y-4 px-4 py-4">
      <Notice>{ultimate ? "Ultimate Gift" : "Gift"} · {when(d.createdAt)} · {d.status === "opened" ? "opened" : "not opened yet"}. Photos, videos, voice notes and the song can't be changed here.</Notice>
      <Card className="space-y-4">
        <TextField label="Title" value={f.title} maxLength={60} onChange={(e) => set("title", e.target.value)} />
        <TextArea label={ultimate ? "Opening message" : "Message"} value={f.message} maxLength={1500} onChange={(e) => set("message", e.target.value)} />
        <TextField label="Hint" optional value={f.hint} maxLength={120} onChange={(e) => set("hint", e.target.value)} />
        <SelectField label="Category" value={f.category} onChange={(e) => set("category", e.target.value)}>
          {categories.map((c) => <option key={c} value={c}>{c}</option>)}
        </SelectField>
        <SelectField label="Design" value={f.design} onChange={(e) => set("design", e.target.value)}>
          {designs.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}
        </SelectField>
        <SelectField label="Animation before the gift" value={f.intro} onChange={(e) => set("intro", e.target.value)}>
          <option value="">None</option>
          <option value="christmas">Merry Christmas</option>
        </SelectField>
      </Card>
      {ultimate && (
        <Card className="space-y-4">
          {f.pages.map((t, i) => (
            <TextArea key={i} label={`Page ${i + 1}${d.pages?.[i]?.files ? ` (${d.pages[i].files} file${d.pages[i].files === 1 ? "" : "s"})` : ""}`} value={t} maxLength={600} onChange={(e) => setPage(i, e.target.value)} />
          ))}
          <TextField label="Last page title" optional value={f.endTitle} maxLength={60} onChange={(e) => set("endTitle", e.target.value)} />
          <TextField label="Last page words" optional value={f.endText} maxLength={200} onChange={(e) => set("endText", e.target.value)} />
        </Card>
      )}
      {err && <p role="alert" className="text-sm font-medium text-red-700">{err}</p>}
      {msg && <p role="status" className="text-sm text-blush-700">{msg}</p>}
      {link && (
        <Card className="space-y-3 text-center">
          <p className="break-all text-sm">{link}</p>
          <Button variant="outline" onClick={() => void navigator.clipboard.writeText(link)}>Copy link</Button>
          <QrArt key={link} link={link} defaultStyle="gift" />
        </Card>
      )}
      <div className="flex gap-3">
        <Button disabled={busy} onClick={() => void save()}>{busy ? "Saving…" : "Save changes"}</Button>
        <Button variant="ghost" onClick={onBack}>Back to list</Button>
      </div>
    </div>
  );
}
