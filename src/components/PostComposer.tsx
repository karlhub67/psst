import { useState } from "react";
import { api, useSession } from "../lib/api";
import { navigate } from "../lib/router";
import { postTextError } from "../lib/validate";
import Avatar from "./Avatar";
import { msg } from "./Feed";
import { NoteIcon, TextIcon } from "./icons";
import { Button } from "./ui";

export const MAX_POST = 500;

/** The Text / Note composer (it used to sit at the top of Home). The kind is chosen in the Create section; it keeps the optional caption and the 500-character limit. */
export default function PostComposer({ kind }: { kind: "text" | "note" }) {
  const { me, loaded } = useSession();
  const [body, setBody] = useState("");
  const [caption, setCaption] = useState("");
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  if (!loaded) return null;
  if (!me) {
    return (
      <button type="button" onClick={() => navigate("/login")} className="press flex w-full items-center gap-3 rounded-3xl border border-blush-100 bg-white/85 p-3 text-left shadow-sm">
        <Avatar seed="guest" className="h-11 w-11" />
        <span className="flex-1 rounded-full bg-blush-100/60 px-4 py-3 text-sm text-ink/50">Log in to post…</span>
      </button>
    );
  }
  const post = async () => {
    const bad = postTextError(body) || postTextError(caption);
    if (bad) return setErr(bad);
    setBusy(true); setErr("");
    try {
      await api("/api/posts", { method: "POST", body: { kind, body: body.trim(), caption: caption.trim() } });
      navigate("/"); // the new post is at the top of the FYP feed
    } catch (e) { setErr(msg(e)); }
    finally { setBusy(false); }
  };
  return (
    <div className="rounded-3xl border border-blush-100 bg-white/85 p-3 shadow-sm">
      <div className="flex items-center gap-3">
        <Avatar seed={me.username} className="h-11 w-11" />
        <p className="flex items-center gap-1.5 text-sm font-bold text-blush-700">{kind === "note" ? <NoteIcon className="h-4 w-4" /> : <TextIcon className="h-4 w-4" />}{kind === "note" ? "New note" : "New text post"}</p>
      </div>
      <textarea value={body} onChange={(e) => setBody(e.target.value)} maxLength={MAX_POST} rows={kind === "note" ? 5 : 4} aria-label="Post" name="fld_post_body" autoComplete="off"
        placeholder={kind === "note" ? "Share a note…" : "What's on your mind?"}
        className={`mt-3 block w-full resize-none rounded-2xl border-2 border-blush-100 px-4 py-3 text-base placeholder:text-ink/40 focus-visible:border-blush-500 focus-visible:outline-none ${kind === "note" ? "bg-lilac-100/60" : "bg-white"}`} />
      <input value={caption} onChange={(e) => setCaption(e.target.value)} maxLength={100} aria-label="Caption" name="fld_post_caption" autoComplete="off" placeholder="Caption (optional)"
        className="mt-2 block min-h-11 w-full rounded-full border-2 border-blush-100 bg-white px-4 text-base placeholder:text-ink/40 focus-visible:border-blush-500 focus-visible:outline-none" />
      {err && <p role="alert" className="mt-2 text-xs font-medium text-red-700">{err}</p>}
      <div className="mt-2 flex items-center justify-between">
        <span className="text-xs text-ink/50">{body.length}/{MAX_POST}</span>
        <Button onClick={post} disabled={busy || body.trim().length < 2}>{busy ? "…" : "Post"}</Button>
      </div>
    </div>
  );
}
