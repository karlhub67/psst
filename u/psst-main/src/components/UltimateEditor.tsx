import { useEffect, useRef, useState, type Dispatch, type SetStateAction } from "react";
import { checkFile, discardUpload, kindOf, MAX_RECORD_SECONDS, mb, recorderMime, shrinkImage, uploadMedia, LIMITS, type MediaKind } from "../lib/media";
import { DEFAULT_END_TEXT, DEFAULT_END_TITLE, LAYOUTS, MAX_COVER_TEXT, MAX_COVER_TITLE, MAX_END_TEXT, MAX_END_TITLE, MAX_PAGES, MAX_PAGE_MEDIA, MAX_PAGE_TEXT, MAX_TOTAL_MEDIA, newPage, totalMedia, uid, type Cover, type DraftMedia, type DraftPage, type Ending, type LayoutId } from "../lib/ultimate";
import { ArrowDownIcon, ArrowUpIcon, CloseIcon, ImageIcon, MicIcon, MusicIcon, PlusIcon, StopIcon, TrashIcon, VideoIcon } from "./icons";
import { THEMES } from "./UltimateViewer";

const fieldCls = "mt-1 block w-full rounded-2xl border-2 border-blush-100 bg-white px-4 py-2 text-base text-ink placeholder:text-ink/40 focus-visible:border-blush-500 focus-visible:outline-none";

/** The row of 12 color dots. */
function ColorPicker({ name, label, value, onChange }: { name: string; label: string; value: number; onChange: (v: number) => void }) {
  return (
    <div className="mt-3 flex flex-wrap items-center gap-2" role="radiogroup" aria-label={label}>
      <span className="text-xs text-ink/60">Color</span>
      {THEMES.map((t, ti) => (
        <label key={t.name} className="cursor-pointer has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-blush-700">
          <input type="radio" className="sr-only" name={name} checked={value === ti} onChange={() => onChange(ti)} />
          <span title={t.name} className={`block h-6 w-6 rounded-full border border-black/10 ${value === ti ? "ring-2 ring-blush-700 ring-offset-2" : ""}`} style={{ background: t.bg }} />
          <span className="sr-only">{t.name}</span>
        </label>
      ))}
    </div>
  );
}
import { Button } from "./ui";

type Accept = "image/*" | "video/mp4,video/webm,video/quicktime,video/*" | "audio/*";

function Chip({ m, onRemove }: { m: DraftMedia; onRemove: () => void }) {
  const busy = !m.id && !m.error;
  return (
    <li className="relative flex items-center gap-2 rounded-2xl border-2 border-blush-100 bg-blush-50 p-1.5 pr-8">
      <span className="grid h-12 w-12 shrink-0 place-items-center overflow-hidden rounded-xl bg-white text-blush-700">
        {m.k === "image" ? <img src={m.url} alt="" className="h-full w-full object-cover" /> : m.k === "video" ? <VideoIcon className="h-6 w-6" /> : <MusicIcon className="h-6 w-6" />}
      </span>
      <span className="min-w-0 text-xs">
        <span className="block truncate font-semibold">{m.name}</span>
        {m.error ? <span role="alert" className="block text-red-700">{m.error}</span>
          : busy ? <span className="block text-ink/70">Uploading… {Math.round(m.progress * 100)}%</span>
          : <span className="block text-ink/60">{mb(m.size)} MB · ready</span>}
        {busy && <span className="mt-1 block h-1 overflow-hidden rounded-full bg-blush-100"><span className="block h-full bg-blush-500 transition-[width]" style={{ width: `${m.progress * 100}%` }} /></span>}
      </span>
      <button type="button" onClick={onRemove} aria-label={`Remove ${m.name}`} className="absolute right-1 top-1 grid h-7 w-7 place-items-center rounded-full text-ink/60 hover:bg-white"><CloseIcon className="h-4 w-4" /></button>
    </li>
  );
}

/**
 * The pages of an Ultimate Gift: add, reorder and delete pages; each page has text and up to 4 photos, videos or voice notes.
 * Files start uploading as soon as they are added (photos are shrunk first), so sending the gift at the end is quick.
 */
export default function UltimateEditor({ pages, setPages, cover, setCover, end, setEnd, error }: {
  pages: DraftPage[]; setPages: Dispatch<SetStateAction<DraftPage[]>>; cover: Cover; setCover: (c: Cover) => void; end: Ending; setEnd: (e: Ending) => void; error?: string;
}) {
  const [note, setNote] = useState("");
  const [rec, setRec] = useState<{ page: string; secs: number } | null>(null);
  const input = useRef<HTMLInputElement>(null);
  const target = useRef("");
  const recorder = useRef<MediaRecorder | null>(null);
  const stream = useRef<MediaStream | null>(null);
  const timer = useRef(0);
  const pagesRef = useRef(pages);
  pagesRef.current = pages;

  useEffect(() => () => { // leaving the page: stop the microphone
    window.clearInterval(timer.current);
    if (recorder.current && recorder.current.state !== "inactive") { recorder.current.onstop = null; recorder.current.stop(); }
    stream.current?.getTracks().forEach((t) => t.stop());
  }, []);

  const patchMedia = (page: string, key: string, patch: Partial<DraftMedia>) =>
    setPages((ps) => ps.map((p) => (p.key === page ? { ...p, media: p.media.map((m) => (m.key === key ? { ...m, ...patch } : m)) } : p)));
  const patchPage = (key: string, patch: Partial<DraftPage>) => setPages((ps) => ps.map((p) => (p.key === key ? { ...p, ...patch } : p)));

  const addFile = async (pageKey: string, file: Blob & { name?: string }, name: string) => {
    setNote("");
    const page = pagesRef.current.find((p) => p.key === pageKey);
    if (!page) return;
    if (page.media.length >= MAX_PAGE_MEDIA) { setNote(`A page can have up to ${MAX_PAGE_MEDIA} photos, videos or voice notes.`); return; }
    if (totalMedia(pagesRef.current) >= MAX_TOTAL_MEDIA) { setNote(`An Ultimate Gift can have up to ${MAX_TOTAL_MEDIA} photos, videos and voice notes in total.`); return; }
    let blob: Blob = file;
    let kind: MediaKind;
    try {
      kind = kindOf(file);
      if (kind === "image") blob = await shrinkImage(file as File); else checkFile(file, kind);
    } catch (e) { setNote(e instanceof Error ? e.message : "Couldn't add that file."); return; }
    const key = uid();
    const item: DraftMedia = { key, k: kind, mime: (blob.type || "").split(";")[0], size: blob.size, chunks: 0, url: URL.createObjectURL(blob), name, id: "", progress: 0, error: "" };
    setPages((ps) => ps.map((p) => (p.key === pageKey ? { ...p, media: [...p.media, item] } : p)));
    try {
      const up = await uploadMedia(blob, kind, (x) => patchMedia(pageKey, key, { progress: x }));
      patchMedia(pageKey, key, { id: up.id, chunks: up.chunks, progress: 1 });
    } catch (e) { patchMedia(pageKey, key, { error: e instanceof Error ? e.message : "Upload failed." }); }
  };

  const pick = (pageKey: string, accept: Accept) => {
    target.current = pageKey;
    if (input.current) { input.current.accept = accept; input.current.value = ""; input.current.click(); }
  };
  const onFiles = async (files: FileList | null) => {
    const list = Array.from(files ?? []);
    for (const f of list) await addFile(target.current, f, f.name || "File");
  };

  const dropMedia = (m: DraftMedia) => { URL.revokeObjectURL(m.url); if (m.id) void discardUpload(m.id); };
  const removeMedia = (pageKey: string, m: DraftMedia) => { dropMedia(m); setPages((ps) => ps.map((p) => (p.key === pageKey ? { ...p, media: p.media.filter((x) => x.key !== m.key) } : p))); };
  const removePage = (p: DraftPage) => { p.media.forEach(dropMedia); setPages((ps) => ps.filter((x) => x.key !== p.key)); };
  const move = (i: number, d: -1 | 1) => setPages((ps) => { const j = i + d; if (j < 0 || j >= ps.length) return ps; const c = ps.slice(); [c[i], c[j]] = [c[j], c[i]]; return c; });

  const stopRec = () => { if (recorder.current && recorder.current.state !== "inactive") recorder.current.stop(); };
  const startRec = async (pageKey: string) => {
    setNote("");
    const mime = recorderMime();
    if (!mime) { setNote("This browser can't record sound. Upload a voice file instead."); return; }
    try {
      const s = await navigator.mediaDevices.getUserMedia({ audio: true });
      stream.current = s;
      const r = new MediaRecorder(s, { mimeType: mime, audioBitsPerSecond: 32_000 });
      const parts: Blob[] = [];
      r.ondataavailable = (e) => { if (e.data.size) parts.push(e.data); };
      r.onstop = () => {
        window.clearInterval(timer.current);
        s.getTracks().forEach((t) => t.stop());
        setRec(null);
        if (parts.length) void addFile(pageKey, new Blob(parts, { type: mime.split(";")[0] }), "Voice note");
      };
      recorder.current = r;
      r.start(1000);
      setRec({ page: pageKey, secs: 0 });
      let secs = 0;
      timer.current = window.setInterval(() => { secs++; setRec({ page: pageKey, secs }); if (secs >= MAX_RECORD_SECONDS) stopRec(); }, 1000);
    } catch { setNote("Couldn't use the microphone. Allow it in your browser, or upload a voice file."); }
  };

  return (
    <div className="space-y-4">
      <input ref={input} type="file" multiple className="sr-only" tabIndex={-1} aria-hidden="true" onChange={(e) => { void onFiles(e.target.files); }} />
      <p className="text-sm text-ink/70">Each page fills the screen. Scrolling down opens the next one. Photos up to {mb(LIMITS.image)} MB (shrunk for you), voice notes up to {MAX_RECORD_SECONDS}s, videos up to {mb(LIMITS.video)} MB.</p>
      {(error || note) && <p role="alert" className="rounded-2xl bg-red-50 px-3 py-2 text-sm font-medium text-red-700">{note || error}</p>}

      <section className="rounded-3xl border-2 border-blush-200 bg-blush-50/60 p-3" aria-label="First page">
        <h3 className="font-display text-lg text-blush-700">First page <span className="text-sm font-normal text-ink/60">(the cover)</span></h3>
        <label className="mt-2 block text-sm font-semibold" htmlFor="cover-title">Title</label>
        <input id="cover-title" value={cover.title} onChange={(e) => setCover({ ...cover, title: e.target.value })} maxLength={MAX_COVER_TITLE} autoComplete="off" placeholder="e.g. Happy birthday, Maria" className={fieldCls} />
        <label className="mt-2 block text-sm font-semibold" htmlFor="cover-text">Words <span className="font-normal text-ink/60">(optional)</span></label>
        <textarea id="cover-text" value={cover.text} onChange={(e) => setCover({ ...cover, text: e.target.value })} maxLength={MAX_COVER_TEXT} rows={2} placeholder="A short hello under the title" className={`${fieldCls} resize-none`} />
        <ColorPicker name="theme-cover" label="First page color" value={cover.theme} onChange={(v) => setCover({ ...cover, theme: v })} />
      </section>

      {pages.map((p, i) => {
        const recordingHere = rec?.page === p.key;
        return (
          <section key={p.key} className="rounded-3xl border-2 border-blush-100 bg-white p-3" aria-label={`Page ${i + 1}`}>
            <div className="flex items-center justify-between gap-2">
              <h3 className="font-display text-lg text-blush-700">Page {i + 1}</h3>
              <div className="flex items-center gap-1">
                <button type="button" onClick={() => move(i, -1)} disabled={i === 0} aria-label={`Move page ${i + 1} up`} className="grid h-9 w-9 place-items-center rounded-full text-blush-700 hover:bg-blush-100 disabled:opacity-30"><ArrowUpIcon className="h-5 w-5" /></button>
                <button type="button" onClick={() => move(i, 1)} disabled={i === pages.length - 1} aria-label={`Move page ${i + 1} down`} className="grid h-9 w-9 place-items-center rounded-full text-blush-700 hover:bg-blush-100 disabled:opacity-30"><ArrowDownIcon className="h-5 w-5" /></button>
                <button type="button" onClick={() => removePage(p)} disabled={pages.length <= 2} aria-label={`Delete page ${i + 1}`} className="grid h-9 w-9 place-items-center rounded-full text-red-700 hover:bg-red-50 disabled:opacity-30"><TrashIcon className="h-5 w-5" /></button>
              </div>
            </div>
            <label className="mt-2 block text-sm font-semibold" htmlFor={`pt-${p.key}`}>Words <span className="font-normal text-ink/60">(optional if the page has a file)</span></label>
            <textarea id={`pt-${p.key}`} value={p.text} onChange={(e) => patchPage(p.key, { text: e.target.value })} maxLength={MAX_PAGE_TEXT + 100} rows={3}
              placeholder="Write something for this page…" className="mt-1 block w-full rounded-2xl border-2 border-blush-100 bg-white px-4 py-2 text-base text-ink placeholder:text-ink/40 focus-visible:border-blush-500 focus-visible:outline-none" />
            <p className={`mt-1 text-right text-xs ${p.text.length > MAX_PAGE_TEXT ? "font-semibold text-red-700" : "text-ink/60"}`}>{p.text.length}/{MAX_PAGE_TEXT}</p>

            {p.media.length > 0 && <ul className="mt-2 space-y-2">{p.media.map((m) => <Chip key={m.key} m={m} onRemove={() => removeMedia(p.key, m)} />)}</ul>}

            <div className="mt-3 flex flex-wrap gap-2">
              <Button variant="outline" className="min-h-10 px-4 py-1.5" onClick={() => pick(p.key, "image/*")}><ImageIcon className="h-5 w-5" />Photo</Button>
              <Button variant="outline" className="min-h-10 px-4 py-1.5" onClick={() => pick(p.key, "video/mp4,video/webm,video/quicktime,video/*")}><VideoIcon className="h-5 w-5" />Video</Button>
              {recordingHere
                ? <Button variant="danger" className="min-h-10 px-4 py-1.5" onClick={stopRec}><StopIcon className="h-5 w-5" />Stop {rec?.secs ?? 0}s</Button>
                : <Button variant="outline" className="min-h-10 px-4 py-1.5" disabled={!!rec} onClick={() => { void startRec(p.key); }}><MicIcon className="h-5 w-5" />Record</Button>}
              <Button variant="ghost" className="min-h-10 px-3 py-1.5 text-xs" onClick={() => pick(p.key, "audio/*")}>Upload voice file</Button>
            </div>

            {p.media.some((m) => m.k !== "audio") && (
              <div className="mt-3">
                <p className="text-xs text-ink/60">Photo style</p>
                <div role="radiogroup" aria-label={`Page ${i + 1} photo style`} className="mt-1 flex gap-2 overflow-x-auto pb-1">
                  {LAYOUTS.map((l) => (
                    <label key={l.id} className={`press shrink-0 cursor-pointer rounded-2xl border-2 px-3 py-1.5 text-center has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-blush-700 ${p.layout === l.id ? "border-blush-500 bg-blush-100" : "border-blush-100 bg-white"}`}>
                      <input type="radio" className="sr-only" name={`layout-${p.key}`} checked={p.layout === l.id} onChange={() => patchPage(p.key, { layout: l.id as LayoutId, ...(l.theme !== undefined ? { theme: l.theme } : {}) })} />
                      <span className="block text-sm font-semibold text-blush-700">{l.name}</span>
                      <span className="block text-[11px] text-ink/60">{l.hint}</span>
                    </label>
                  ))}
                </div>
              </div>
            )}
            <ColorPicker name={`theme-${p.key}`} label={`Page ${i + 1} color`} value={p.theme} onChange={(v) => patchPage(p.key, { theme: v })} />
          </section>
        );
      })}

      <Button variant="outline" className="w-full" disabled={pages.length >= MAX_PAGES} onClick={() => setPages((ps) => [...ps, newPage(ps.length)])}><PlusIcon className="h-5 w-5" />Add a page ({pages.length}/{MAX_PAGES})</Button>

      <section className="rounded-3xl border-2 border-blush-200 bg-blush-50/60 p-3" aria-label="Last page">
        <h3 className="font-display text-lg text-blush-700">Last page <span className="text-sm font-normal text-ink/60">(the ending)</span></h3>
        <label className="mt-2 block text-sm font-semibold" htmlFor="end-title">Title</label>
        <input id="end-title" value={end.title} onChange={(e) => setEnd({ ...end, title: e.target.value })} maxLength={MAX_END_TITLE} autoComplete="off" placeholder={DEFAULT_END_TITLE} className={fieldCls} />
        <label className="mt-2 block text-sm font-semibold" htmlFor="end-text">Words</label>
        <textarea id="end-text" value={end.text} onChange={(e) => setEnd({ ...end, text: e.target.value })} maxLength={MAX_END_TEXT} rows={2} placeholder={DEFAULT_END_TEXT} className={`${fieldCls} resize-none`} />
        <ColorPicker name="theme-end" label="Last page color" value={end.theme} onChange={(v) => setEnd({ ...end, theme: v })} />
      </section>
    </div>
  );
}
