import { useEffect, useRef, useState } from "react";
import { api, useSession } from "../lib/api";
import { navigate } from "../lib/router";
import { postTextError } from "../lib/validate";
import { msg } from "./Feed";
import { ArrowDownIcon, ArrowUpIcon, PlusIcon, TrashIcon } from "./icons";
import StoryPager from "./StoryPager";
import { Button, Card, TextArea, TextField } from "./ui";

export const MAX_TITLE = 80;
export const MAX_PAGE = 800;
export const MAX_PAGES = 30;
const KEY = "psst:story-draft:v1"; // kept on this device only, so a long story isn't lost if you leave the page

type PageDraft = { id: number; text: string };
let uid = 1;
const blank = (): PageDraft => ({ id: uid++, text: "" });

function loadDraft(): { title: string; pages: PageDraft[] } {
  try {
    const d = JSON.parse(localStorage.getItem(KEY) || "null") as { title?: unknown; pages?: unknown; t?: number } | null;
    if (d && typeof d.title === "string" && Array.isArray(d.pages) && d.pages.length && d.pages.length <= MAX_PAGES && typeof d.t === "number" && Date.now() - d.t < 30 * 86400000)
      return { title: d.title.slice(0, MAX_TITLE), pages: d.pages.map((x) => ({ id: uid++, text: String(x).slice(0, MAX_PAGE) })) };
  } catch { /* no usable draft */ }
  return { title: "", pages: [blank()] };
}

/** Why this story can't be published yet, or "". The server checks everything again. */
export function storyError(title: string, pages: string[]): string {
  if (!title.trim()) return "Give your story a title.";
  const t = postTextError(title); if (t) return `Title: ${t}`;
  if (pages.length < 1) return "Add at least one page.";
  for (let i = 0; i < pages.length; i++) {
    if (!pages[i].trim()) return `Page ${i + 1} is empty.`;
    const e = postTextError(pages[i]); if (e) return `Page ${i + 1}: ${e}`;
  }
  return "";
}

/** Write a story: a title and 1 to 30 pages of text (up to 800 characters each). Add, delete and reorder pages, preview, then publish. */
export default function StoryEditor() {
  const { me, loaded } = useSession();
  const [init] = useState(loadDraft);
  const [title, setTitle] = useState(init.title);
  const [pages, setPages] = useState<PageDraft[]>(init.pages);
  const [preview, setPreview] = useState(false);
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  const last = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const empty = !title.trim() && pages.length === 1 && !pages[0].text.trim();
    try { if (empty) localStorage.removeItem(KEY); else localStorage.setItem(KEY, JSON.stringify({ title, pages: pages.map((p) => p.text), t: Date.now() })); } catch { /* storage unavailable */ }
  }, [title, pages]);

  if (!loaded) return null;
  if (!me)
    return (
      <Card className="text-center">
        <h2 className="font-display text-2xl text-blush-700">Log in to write a story</h2>
        <div className="mt-4"><Button onClick={() => navigate("/login")}>Log In</Button></div>
      </Card>
    );

  const texts = pages.map((p) => p.text);
  const setText = (id: number, text: string) => setPages((x) => x.map((p) => (p.id === id ? { ...p, text } : p)));
  const add = () => { if (pages.length >= MAX_PAGES) return; setPages((x) => [...x, blank()]); window.setTimeout(() => last.current?.scrollIntoView({ block: "center", behavior: "smooth" }), 50); };
  const remove = (id: number) => setPages((x) => (x.length > 1 ? x.filter((p) => p.id !== id) : x));
  const move = (i: number, d: -1 | 1) => setPages((x) => { const j = i + d; if (j < 0 || j >= x.length) return x; const y = [...x]; [y[i], y[j]] = [y[j], y[i]]; return y; });

  const showPreview = () => { const e = storyError(title, texts); setErr(e); if (!e) { setPreview(true); window.scrollTo(0, 0); } };
  const publish = async () => {
    const e = storyError(title, texts);
    if (e) { setErr(e); setPreview(false); return; }
    setBusy(true); setErr("");
    try {
      const r = await api<{ id: string }>("/api/stories", { method: "POST", body: { title: title.trim(), pages: texts.map((t) => t.trim()) } });
      try { localStorage.removeItem(KEY); } catch { /* ignore */ }
      navigate(`/story/${r.id}`);
    } catch (x) { setErr(msg(x)); setPreview(false); }
    finally { setBusy(false); }
  };

  if (preview)
    return (
      <div className="space-y-3">
        <div className="text-center">
          <p className="text-xs font-semibold uppercase tracking-wide text-ink/50">Preview</p>
          <h2 className="font-display text-2xl font-bold text-blush-700">{title.trim()}</h2>
          <p className="text-xs text-ink/60">Swipe or tap the sides to turn the pages</p>
        </div>
        <div className="mx-auto h-[min(60dvh,32rem)] max-w-sm"><StoryPager pages={texts.map((t) => t.trim())} label="Preview of your story" /></div>
        {err && <p role="alert" className="text-center text-sm font-medium text-red-700">{err}</p>}
        <div className="flex justify-between gap-3">
          <Button variant="outline" onClick={() => setPreview(false)} disabled={busy}>Back to editing</Button>
          <Button onClick={publish} disabled={busy}>{busy ? "Publishing…" : "Publish"}</Button>
        </div>
      </div>
    );

  return (
    <div className="space-y-4">
      <Card className="space-y-4">
        <TextField label="Title" value={title} onChange={(e) => setTitle(e.target.value)} maxLength={MAX_TITLE} placeholder="Name your story" hint={`${title.length}/${MAX_TITLE}`} />
      </Card>
      {pages.map((p, i) => (
        <Card key={p.id} className="space-y-2 !p-4" >
          <div ref={i === pages.length - 1 ? last : undefined} className="flex items-center gap-1">
            <h3 className="flex-1 text-sm font-bold text-blush-700">Page {i + 1} <span className="font-normal text-ink/50">of {pages.length}</span></h3>
            <button type="button" onClick={() => move(i, -1)} disabled={i === 0} aria-label={`Move page ${i + 1} up`} className="press grid h-10 w-10 place-items-center rounded-full text-blush-700 hover:bg-blush-100 disabled:opacity-30"><ArrowUpIcon className="h-5 w-5" /></button>
            <button type="button" onClick={() => move(i, 1)} disabled={i === pages.length - 1} aria-label={`Move page ${i + 1} down`} className="press grid h-10 w-10 place-items-center rounded-full text-blush-700 hover:bg-blush-100 disabled:opacity-30"><ArrowDownIcon className="h-5 w-5" /></button>
            <button type="button" onClick={() => remove(p.id)} disabled={pages.length === 1} aria-label={`Delete page ${i + 1}`} className="press grid h-10 w-10 place-items-center rounded-full text-ink/50 hover:text-red-700 disabled:opacity-30"><TrashIcon className="h-5 w-5" /></button>
          </div>
          <TextArea label={`Page ${i + 1} text`} value={p.text} onChange={(e) => setText(p.id, e.target.value)} maxLength={MAX_PAGE} rows={6} placeholder={i === 0 ? "Once upon a time…" : "Keep going…"}
            hint={`${p.text.length}/${MAX_PAGE} characters`} wrapperClass="[&>label]:sr-only" />
        </Card>
      ))}
      <div className="flex items-center justify-between gap-3">
        <Button variant="outline" onClick={add} disabled={pages.length >= MAX_PAGES}><PlusIcon className="h-5 w-5" />Add page</Button>
        <span className="text-xs text-ink/60">{pages.length}/{MAX_PAGES} pages</span>
      </div>
      {err && <p role="alert" className="text-sm font-medium text-red-700">{err}</p>}
      <div className="flex justify-end"><Button onClick={showPreview}>Preview</Button></div>
    </div>
  );
}
