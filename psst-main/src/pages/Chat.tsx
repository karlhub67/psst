import { useEffect, useRef, useState, type FormEvent } from "react";
import Avatar from "../components/Avatar";
import { BackIcon, DotsIcon, LockIcon, SendArrowIcon } from "../components/icons";
import { Button, Modal, SelectField } from "../components/ui";
import { api, ApiError, useLoad } from "../lib/api";
import { Link } from "../lib/router";

type ApiMsg = { id: number; from: "me" | "them"; kind: string; text: string; reaction: string | null; deleted: boolean; time: number };
type Thread = { role: "recipient" | "sender"; closed: boolean; opened: boolean; partner: string; blocked?: boolean; pwLocked?: number; messages: ApiMsg[] };
type Action = "" | "end" | "block" | "report";
const fmt = (ms: number) => new Date(ms).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });

export default function Chat({ giftRef }: { giftRef: string }) {
  const base = `/api/ref/${encodeURIComponent(giftRef)}`;
  const [tick, setTick] = useState(0);
  const t = useLoad<Thread>(`${base}/thread?x=${tick}`, 6000);
  const [text, setText] = useState("");
  const [menu, setMenu] = useState(false);
  const [action, setAction] = useState<Action>("");
  const [reason, setReason] = useState("Harassment or threats");
  const [note, setNote] = useState("");
  const [err, setErr] = useState("");
  const [localClosed, setLocalClosed] = useState(false);
  const endRef = useRef<HTMLDivElement>(null);
  const msgs = t.data?.messages ?? [];
  const closed = localClosed || !!t.data?.closed || (t.data?.role === "recipient" && !t.data.opened);
  useEffect(() => { endRef.current?.scrollIntoView({ block: "end" }); }, [msgs.length]);

  const run = async (fn: () => Promise<unknown>) => {
    setErr("");
    try { await fn(); setTick((n) => n + 1); }
    catch (e) { setErr(e instanceof ApiError ? e.message : "Something went wrong."); }
  };
  const send = (e: FormEvent) => {
    e.preventDefault();
    const v = text.trim();
    if (!v || closed) return;
    setText("");
    void run(() => api(`${base}/messages`, { method: "POST", body: { text: v } }));
  };
  const confirmAction = () => {
    const a = action;
    setAction(""); setMenu(false);
    void run(async () => {
      if (a === "report") { await api(`${base}/report`, { method: "POST", body: { reason } }); setNote("Thanks, your report was sent for review."); return; }
      await api(`${base}/${a}`, { method: "POST" });
      setLocalClosed(true);
      setNote(a === "end" ? "Conversation ended." : "Blocked. No more messages can be sent.");
    });
  };
  const react = (id: number) => void run(() => api(`${base}/messages/${id}/react`, { method: "POST" }));
  const del = (id: number) => void run(() => api(`${base}/messages/${id}/delete`, { method: "POST" }));

  if (!t.data && !t.loading)
    return (
      <div className="px-4 py-20 text-center text-ink/70">
        <p>{t.error || "This conversation isn't available."}</p>
        {(t.status === 403 || t.status === 423) && /^(r_|c\.|g_)/.test(giftRef) && <div className="mt-4"><Link to={`/gift/${giftRef}`} className="font-semibold text-blush-700 underline">Go to the card</Link></div>}
      </div>
    );
  if (!t.data) return <p className="px-4 py-20 text-center text-ink/70">Loading…</p>;
  const back = t.data.role === "recipient" && /^(r_|c\.)/.test(giftRef) ? `/gift/${giftRef}` : "/messages";

  return (
    <div className="mx-auto flex h-[calc(100dvh-12rem)] min-h-96 max-w-2xl flex-col px-2 py-3 sm:px-4">
      <header className="flex items-center gap-2 rounded-3xl bg-white/90 p-2 shadow">
        <Link to={back} aria-label="Back" className="press grid h-11 w-11 shrink-0 place-items-center rounded-full text-blush-700 hover:bg-blush-100"><BackIcon /></Link>
        <Avatar seed={t.data.partner} className="h-10 w-10" />
        <div className="min-w-0 flex-1">
          <p className="truncate font-semibold leading-tight">{t.data.partner}</p>
          <p className="truncate text-xs text-ink/70">Identities stay hidden unless the sender chooses to reveal.</p>
        </div>
        <div className="relative">
          <button type="button" aria-label="Conversation options" aria-expanded={menu} onClick={() => setMenu((m) => !m)} className="grid h-11 w-11 place-items-center rounded-full text-blush-700 hover:bg-blush-100"><DotsIcon /></button>
          {menu && (
            <div className="a-pop absolute right-0 z-10 mt-1 w-48 rounded-2xl border border-blush-100 bg-white p-1 shadow-xl">
              {([["end", "End conversation"], ["block", "Block sender"], ["report", "Report"]] as [Action, string][]).map(([a, l]) => (
                <button key={a} type="button" className="block min-h-11 w-full rounded-xl px-3 text-left text-sm hover:bg-blush-100" onClick={() => { setAction(a); setMenu(false); }}>{l}</button>
              ))}
            </div>
          )}
        </div>
      </header>
      {!!t.data.pwLocked && (
        <p className="mt-2 flex items-center gap-2 rounded-2xl bg-lilac-100 px-3 py-2 text-xs"><LockIcon className="h-4 w-4 shrink-0" />
          The card password was locked after too many wrong tries ({t.data.pwLocked} {t.data.pwLocked === 1 ? "receiver" : "receivers"}).</p>
      )}

      <div className="flex-1 space-y-2 overflow-y-auto py-4" role="log" aria-live="polite" aria-label="Messages">
        {msgs.length === 0 && <p className="text-center text-xs text-ink/70">No messages yet. Say something kind.</p>}
        {msgs.map((m) => (
          <div key={m.id} className={`flex flex-col ${m.from === "me" ? "items-end" : "items-start"}`}>
            <div className={`max-w-[80%] rounded-3xl px-4 py-2 text-sm ${m.from === "me" ? "rounded-br-md bg-blush-700 text-white" : "rounded-bl-md bg-blush-100"} ${m.deleted ? "italic opacity-70" : ""}`}>
              {m.deleted ? "Message deleted" : m.kind === "guess" ? `Guess: ${m.text}` : m.text}{m.reaction && <span className="ml-1">{m.reaction}</span>}
            </div>
            <div className="mt-0.5 flex items-center gap-1 text-xs text-ink/60">
              {fmt(m.time)}
              {!m.deleted && !closed && <button type="button" aria-label="React to message" className="min-h-8 rounded-full px-2 hover:bg-blush-100" onClick={() => react(m.id)}>♡</button>}
              {m.from === "me" && !m.deleted && <button type="button" aria-label="Delete my message" className="min-h-8 rounded-full px-2 hover:bg-blush-100" onClick={() => del(m.id)}>Delete</button>}
            </div>
          </div>
        ))}
        {note && <p role="status" className="text-center text-xs text-ink/70">{note}</p>}
        {err && <p role="alert" className="text-center text-xs font-medium text-red-700">{err}</p>}
        <div ref={endRef} />
      </div>

      <form onSubmit={send} className="flex items-center gap-2 rounded-full bg-white p-1.5 shadow">
        <label htmlFor="chat-input" className="sr-only">Type a message</label>
        <input id="chat-input" name="fld_chat_msg" value={text} onChange={(e) => setText(e.target.value)} disabled={closed} maxLength={1000} autoComplete="off"
          placeholder={closed ? (t.data.closed || localClosed ? "This conversation is closed" : "Open the gift first") : "Type a message…"}
          className="min-h-11 min-w-0 flex-1 bg-transparent px-4 text-base focus-visible:outline-none disabled:opacity-60" />
        <button type="submit" aria-label="Send" disabled={closed || !text.trim()}
          className="grid h-11 w-11 shrink-0 place-items-center rounded-full bg-blush-700 text-white shadow-md shadow-blush-700/25 hover:brightness-110 disabled:opacity-40"><SendArrowIcon /></button>
      </form>

      {action && (
        <Modal title={action === "end" ? "End this conversation?" : action === "block" ? "Block this sender?" : "Report this conversation"} onClose={() => setAction("")}>
          {action === "report" ? (
            <SelectField label="Reason" value={reason} onChange={(e) => setReason(e.target.value)}>
              {["Harassment or threats", "Doxxing or blackmail", "Impersonation", "Sexual content or minors", "Spam or malicious links", "Other"].map((r) => <option key={r}>{r}</option>)}
            </SelectField>
          ) : (
            <p>{action === "end" ? "Neither side will be able to send more messages." : "They won't be able to message you again."}</p>
          )}
          <div className="flex gap-3">
            <Button onClick={confirmAction}>Confirm</Button>
            <Button variant="ghost" onClick={() => setAction("")}>Cancel</Button>
          </div>
        </Modal>
      )}
    </div>
  );
}
