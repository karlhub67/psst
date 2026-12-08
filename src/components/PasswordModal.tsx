import { useEffect, useState, type FormEvent } from "react";
import { api, ApiError } from "../lib/api";
import { navigate } from "../lib/router";
import { Button, Modal, TextField } from "./ui";

type Meta = { passwordRequired: boolean; locked: boolean; attemptsLeft: number; password: { type: string; hint: string } | null };

/**
 * "Enter password" popup for a gift that has a password, opened from search or random.
 * The password is only ever checked by the server (/unlock). The gift opens after the server says yes; this popup can't skip that,
 * because the server also refuses to hand over the gift's content to a device that hasn't unlocked it.
 */
export default function PasswordModal({ giftRef, onClose }: { giftRef: string; onClose: () => void }) {
  const base = `/api/ref/${encodeURIComponent(giftRef)}`;
  const [meta, setMeta] = useState<Meta | null>(null);
  const [answer, setAnswer] = useState("");
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  const [left, setLeft] = useState<number | null>(null);
  const [locked, setLocked] = useState(false);

  useEffect(() => {
    let off = false;
    api<Meta>(`${base}/meta`)
      .then((m) => {
        if (off) return;
        if (!m.passwordRequired && !m.locked) { onClose(); navigate(`/gift/${giftRef}`); return; } // no password (or already unlocked on this device)
        setMeta(m); setLeft(m.attemptsLeft); setLocked(m.locked);
      })
      .catch((e) => { if (!off) setErr(e instanceof ApiError ? e.message : "Couldn't open that gift."); });
    return () => { off = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [base]);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (!answer.trim() || busy || locked) return;
    setErr(""); setBusy(true);
    try {
      const r = await api<{ ok: boolean; locked: boolean; attemptsLeft: number }>(`${base}/unlock`, { method: "POST", body: { answer } });
      if (r.ok) { onClose(); navigate(`/gift/${giftRef}`); return; }
      if (r.locked) { setLocked(true); setErr("Too many wrong tries. This gift is locked for you."); return; }
      setLeft(r.attemptsLeft); setAnswer("");
      setErr(`Wrong password. ${r.attemptsLeft} ${r.attemptsLeft === 1 ? "try" : "tries"} left.`);
    } catch (x) { setErr(x instanceof ApiError ? x.message : "Couldn't check that. Try again."); }
    finally { setBusy(false); }
  };

  return (
    <Modal title="Enter password" onClose={onClose}>
      {!meta && !err && <p className="text-ink/70">Loading…</p>}
      {meta && (
        <form onSubmit={submit} className="space-y-3" noValidate>
          {meta.password && !locked && (
            <div className="space-y-2">
              <p className="text-ink/75"><span className="font-semibold">{meta.password.type}</span></p>
              <p className="rounded-2xl bg-lilac-100 px-4 py-2 text-sm">{meta.password.hint}</p>
            </div>
          )}
          {!locked && <TextField label="Password" name="gift_unlock_answer" autoComplete="new-password" value={answer} onChange={(e) => setAnswer(e.target.value)} maxLength={80} error={err} autoFocus />}
          {locked && <p role="alert" className="text-sm font-medium text-red-700">{err || "Too many wrong tries. This gift is locked for you."}</p>}
          <div className="flex items-center gap-3">
            {!locked && <Button type="submit" disabled={busy || !answer.trim()}>{busy ? "Checking…" : "Open"}</Button>}
            <Button variant="ghost" onClick={onClose}>{locked ? "Close" : "Cancel"}</Button>
            {!locked && left !== null && <span className="ml-auto text-xs text-ink/60">{left} {left === 1 ? "try" : "tries"} left</span>}
          </div>
        </form>
      )}
      {!meta && err && (
        <>
          <p role="alert" className="text-sm font-medium text-red-700">{err}</p>
          <Button variant="ghost" onClick={onClose}>Close</Button>
        </>
      )}
    </Modal>
  );
}
