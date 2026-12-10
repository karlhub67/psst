import { useState } from "react";
import { api, ApiError } from "../lib/api";
import { postTextError } from "../lib/validate";
import { PlusIcon, TrashIcon } from "./icons";
import { MAX_PAGE, MAX_PAGES, MAX_TITLE, storyError } from "./StoryEditor";
import { MAX_POST } from "./PostComposer";
import { Button, Modal } from "./ui";

const msg = (e: unknown) => (e instanceof ApiError || e instanceof Error ? e.message : "Something went wrong.");
const field = "mt-1 block w-full rounded-2xl border-2 border-blush-100 bg-white px-4 py-2 text-base text-ink placeholder:text-ink/40 focus-visible:border-blush-500 focus-visible:outline-none";

export type PostEdit = { body: string; caption: string; edited: boolean };
export function EditPostModal({ id, kind, body: b0, caption: c0, onClose, onSaved }: { id: string; kind: "text" | "note"; body: string; caption: string; onClose: () => void; onSaved: (e: PostEdit) => void }) {
  const [body, setBody] = useState(b0);
  const [caption, setCaption] = useState(c0);
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  const save = async () => {
    const bad = postTextError(body) || postTextError(caption);
    if (bad) return setErr(bad);
    if (body.trim().length < 2) return setErr("Write a little more.");
    setBusy(true); setErr("");
    try {
      const r = await api<{ body: string; caption: string; edited: boolean }>(`/api/posts/${id}`, { method: "PATCH", body: { body: body.trim(), caption: caption.trim() } });
      onSaved({ body: r.body, caption: r.caption, edited: r.edited });
      onClose();
    } catch (e) { setErr(msg(e)); } finally { setBusy(false); }
  };
  return (
    <Modal title="Edit post" onClose={onClose}>
      <label className="block font-semibold" htmlFor="edit-body">Post
        <textarea id="edit-body" value={body} onChange={(e) => setBody(e.target.value)} maxLength={MAX_POST} rows={kind === "note" ? 6 : 4} className={`${field} resize-none`} />
      </label>
      {(kind === "note" || c0) && (
        <label className="block font-semibold" htmlFor="edit-caption">Caption <span className="font-normal text-ink/60">(optional)</span>
          <input id="edit-caption" value={caption} onChange={(e) => setCaption(e.target.value)} maxLength={100} autoComplete="off" className={field} />
        </label>
      )}
      <p className="text-right text-xs text-ink/50">{body.length}/{MAX_POST}</p>
      {err && <p role="alert" className="text-xs font-medium text-red-700">{err}</p>}
      <div className="flex gap-3"><Button onClick={save} disabled={busy}>{busy ? "…" : "Save"}</Button><Button variant="ghost" onClick={onClose}>Cancel</Button></div>
    </Modal>
  );
}

export type StoryEdit = { title: string; pages: string[]; edited: boolean };
export function EditStoryModal({ id, title: t0, pages: p0, onClose, onSaved }: { id: string; title: string; pages: string[]; onClose: () => void; onSaved: (e: StoryEdit) => void }) {
  const [title, setTitle] = useState(t0);
  const [pages, setPages] = useState(p0);
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  const save = async () => {
    const bad = storyError(title, pages);
    if (bad) return setErr(bad);
    setBusy(true); setErr("");
    try {
      const r = await api<{ edited: boolean }>(`/api/stories/${id}`, { method: "PATCH", body: { title: title.trim(), pages: pages.map((p) => p.trim()) } });
      onSaved({ title: title.trim(), pages: pages.map((p) => p.trim()), edited: r.edited });
      onClose();
    } catch (e) { setErr(msg(e)); } finally { setBusy(false); }
  };
  return (
    <Modal title="Edit story" onClose={onClose}>
      <label className="block font-semibold" htmlFor="edit-title">Title
        <input id="edit-title" value={title} onChange={(e) => setTitle(e.target.value)} maxLength={MAX_TITLE} autoComplete="off" className={field} />
      </label>
      {pages.map((p, i) => (
        <div key={i}>
          <div className="flex items-center justify-between">
            <label className="font-semibold" htmlFor={`edit-page-${i}`}>Page {i + 1}</label>
            <button type="button" onClick={() => setPages((x) => x.filter((_, j) => j !== i))} disabled={pages.length <= 1} aria-label={`Delete page ${i + 1}`} className="press grid h-9 w-9 place-items-center rounded-full text-red-700 hover:bg-red-50 disabled:opacity-30"><TrashIcon className="h-4 w-4" /></button>
          </div>
          <textarea id={`edit-page-${i}`} value={p} onChange={(e) => setPages((x) => x.map((v, j) => (j === i ? e.target.value : v)))} maxLength={MAX_PAGE} rows={4} className={`${field} resize-none`} />
          <p className="text-right text-xs text-ink/50">{p.length}/{MAX_PAGE}</p>
        </div>
      ))}
      <Button variant="outline" disabled={pages.length >= MAX_PAGES} onClick={() => setPages((x) => [...x, ""])}><PlusIcon className="h-4 w-4" />Add a page</Button>
      {err && <p role="alert" className="text-xs font-medium text-red-700">{err}</p>}
      <div className="flex gap-3"><Button onClick={save} disabled={busy}>{busy ? "…" : "Save"}</Button><Button variant="ghost" onClick={onClose}>Cancel</Button></div>
    </Modal>
  );
}
