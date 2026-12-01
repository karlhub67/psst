import { useEffect, useRef, useState, type FormEvent } from "react";
import { Button, Modal, Notice, SelectField } from "../components/ui";
import { Link } from "../lib/router";

type Msg = { id: number; from: "me" | "them" | "system"; text: string; time: string; reaction?: string; deleted?: boolean };
const now = () => new Date().toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
const seed: Msg[] = [
  { id: 1, from: "them", text: "I just wanted to say… you make my days brighter. 💗", time: "8:24 PM" },
  { id: 2, from: "me", text: "Aww, thank you!", time: "8:27 PM" },
  { id: 3, from: "them", text: "You're so kind!", time: "8:29 PM" },
];
type Action = "" | "end" | "block" | "report";

export default function Chat() {
  const [msgs, setMsgs] = useState<Msg[]>(seed);
  const [text, setText] = useState("");
  const [menu, setMenu] = useState(false);
  const [action, setAction] = useState<Action>("");
  const [reason, setReason] = useState("Harassment or threats");
  const [closed, setClosed] = useState(false);
  const endRef = useRef<HTMLDivElement>(null);
  const nextId = useRef(10);
  useEffect(() => { endRef.current?.scrollIntoView({ block: "end" }); }, [msgs]);

  const add = (m: Omit<Msg, "id" | "time">) => setMsgs((p) => [...p, { ...m, id: nextId.current++, time: now() }]);
  const send = (e: FormEvent) => {
    e.preventDefault();
    const t = text.trim();
    if (!t || closed) return;
    add({ from: "me", text: t });
    setText("");
  };
  const confirmAction = () => {
    if (action === "end") add({ from: "system", text: "Conversation ended (preview)." });
    if (action === "block") add({ from: "system", text: "Sender blocked (preview)." });
    if (action === "report") add({ from: "system", text: `Report submitted: ${reason} (preview, nothing was sent).` });
    if (action !== "report") setClosed(true);
    setAction("");
    setMenu(false);
  };
  const react = (id: number) => setMsgs((p) => p.map((m) => (m.id === id ? { ...m, reaction: m.reaction ? undefined : "❤️" } : m)));
  const del = (id: number) => setMsgs((p) => p.map((m) => (m.id === id ? { ...m, deleted: true, reaction: undefined } : m)));

  return (
    <div className="mx-auto flex h-[calc(100dvh-7rem)] max-w-2xl flex-col px-2 py-3 sm:px-4">
      <header className="flex items-center gap-3 rounded-2xl bg-white/80 p-3 shadow">
        <Link to="/chats" aria-label="Back to conversations" className="grid h-11 w-11 place-items-center rounded-full hover:bg-blush-100">←</Link>
        <span className="grid h-10 w-10 place-items-center rounded-full bg-lilac-100" aria-hidden="true">🎁</span>
        <div className="flex-1">
          <p className="font-semibold">Anonymous Sender</p>
          <p className="text-xs text-ink/60">Identities stay hidden unless the sender chooses to reveal.</p>
        </div>
        <div className="relative">
          <button type="button" aria-label="Conversation options" aria-expanded={menu} onClick={() => setMenu((m) => !m)} className="grid h-11 w-11 place-items-center rounded-full hover:bg-blush-100">⋯</button>
          {menu && (
            <div className="absolute right-0 z-10 mt-1 w-48 rounded-2xl border border-blush-100 bg-white p-1 shadow-xl">
              {([["end", "End conversation"], ["block", "Block sender"], ["report", "Report"]] as [Action, string][]).map(([a, l]) => (
                <button key={a} type="button" className="block min-h-11 w-full rounded-xl px-3 text-left text-sm hover:bg-blush-100" onClick={() => { setAction(a); setMenu(false); }}>{l}</button>
              ))}
            </div>
          )}
        </div>
      </header>

      <div className="flex-1 space-y-3 overflow-y-auto py-4" role="log" aria-live="polite" aria-label="Messages">
        {msgs.map((m) =>
          m.from === "system" ? (
            <p key={m.id} className="text-center text-xs text-ink/60">{m.text}</p>
          ) : (
            <div key={m.id} className={`flex flex-col ${m.from === "me" ? "items-end" : "items-start"}`}>
              <div className={`max-w-[80%] rounded-3xl px-4 py-2 text-sm ${m.from === "me" ? "bg-white shadow" : "bg-blush-100"} ${m.deleted ? "italic text-ink/50" : ""}`}>
                {m.deleted ? "Message deleted" : m.text}{m.reaction && <span className="ml-1">{m.reaction}</span>}
              </div>
              <div className="mt-0.5 flex items-center gap-1 text-xs text-ink/50">
                {m.time}
                {!m.deleted && !closed && <button type="button" aria-label="React to message" className="min-h-8 rounded-full px-2 hover:bg-blush-100" onClick={() => react(m.id)}>♡</button>}
                {m.from === "me" && !m.deleted && <button type="button" aria-label="Delete my message" className="min-h-8 rounded-full px-2 hover:bg-blush-100" onClick={() => del(m.id)}>Delete</button>}
              </div>
            </div>
          ),
        )}
        <div ref={endRef} />
      </div>

      <form onSubmit={send} className="flex gap-2">
        <label htmlFor="chat-input" className="sr-only">Type a message</label>
        <input id="chat-input" value={text} onChange={(e) => setText(e.target.value)} disabled={closed} maxLength={1000} autoComplete="off"
          placeholder={closed ? "This conversation is closed" : "Type a message…"}
          className="min-h-11 flex-1 rounded-full border-2 border-blush-100 bg-white px-4 text-base focus-visible:border-blush-500 focus-visible:outline-none disabled:opacity-60" />
        <Button type="submit" disabled={closed || !text.trim()}>Send</Button>
      </form>
      <p className="mt-2 text-center text-xs text-ink/50">Preview: messages stay on this page only.</p>

      {action && (
        <Modal title={action === "end" ? "End this conversation?" : action === "block" ? "Block this sender?" : "Report this conversation"} onClose={() => setAction("")}>
          {action === "report" ? (
            <SelectField label="Reason" value={reason} onChange={(e) => setReason(e.target.value)}>
              {["Harassment or threats", "Doxxing or blackmail", "Impersonation", "Sexual content or minors", "Spam or malicious links", "Other"].map((r) => <option key={r}>{r}</option>)}
            </SelectField>
          ) : (
            <p>{action === "end" ? "Neither side will be able to send more messages." : "They won't be able to message you again."}</p>
          )}
          <Notice>Preview only: nothing is actually {action === "report" ? "reported" : action === "block" ? "blocked" : "ended"} yet.</Notice>
          <div className="flex gap-3">
            <Button onClick={confirmAction}>Confirm</Button>
            <Button variant="ghost" onClick={() => setAction("")}>Cancel</Button>
          </div>
        </Modal>
      )}
    </div>
  );
}
