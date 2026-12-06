import { useEffect, useState, type FormEvent } from "react";
import { GiftArt, designKind, type DesignId } from "../components/gifts";
import { LockIcon } from "../components/icons";
import { Button, Card, HeartIcon, Sparkle, TextField } from "../components/ui";
import { api, ApiError, useLoad } from "../lib/api";
import { navigate } from "../lib/router";

const reactions = ["❤️", "😊", "🥹", "😳", "🎉"];
type Phase = "closed" | "opening" | "open";
type Meta = {
  role: "recipient" | "sender"; design: DesignId; category: string; status: string; closed: boolean;
  passwordRequired: boolean; password: { type: string; hint: string } | null; locked: boolean; attemptsLeft: number;
};
type Opened = { title: string; message: string; hint: string; category: string; design: DesignId };

export default function Gift({ giftRef }: { giftRef: string }) {
  const base = `/api/ref/${encodeURIComponent(giftRef)}`;
  const meta = useLoad<Meta>(`${base}/meta`);
  const [phase, setPhase] = useState<Phase>("closed");
  const [panel, setPanel] = useState<"" | "guess" | "react">("");
  const [guess, setGuess] = useState("");
  const [msg, setMsg] = useState("");
  const [err, setErr] = useState("");
  const [content, setContent] = useState<Opened | null>(null);
  const [unlocked, setUnlocked] = useState(false);
  const [lockedNow, setLockedNow] = useState(false);

  useEffect(() => {
    if (meta.data?.role === "sender") navigate(`/chat/${giftRef}`);
  }, [meta.data, giftRef]);

  useEffect(() => {
    if (phase !== "opening" || !content) return;
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const t = window.setTimeout(() => setPhase("open"), reduce ? 0 : 1500);
    return () => window.clearTimeout(t);
  }, [phase, content]);

  const openIt = async () => {
    setErr(""); setPhase("opening");
    try { setContent(await api<Opened>(`${base}/open`, { method: "POST" })); }
    catch (e) {
      setPhase("closed"); setErr(e instanceof ApiError ? e.message : "Couldn't open the gift.");
      if (e instanceof ApiError && e.status === 423) setLockedNow(true);
    }
  };
  const post = async (body: { text: string; kind: "guess" | "reaction" }, done: string) => {
    setErr("");
    try { await api(`${base}/messages`, { method: "POST", body }); setMsg(done); setPanel(""); setGuess(""); }
    catch (e) { setErr(e instanceof ApiError ? e.message : "Couldn't send that."); }
  };

  if (meta.loading)
    return <p className="px-4 py-20 text-center text-ink/70">Loading…</p>;
  if (!meta.data)
    return (
      <div className="mx-auto max-w-md px-4 py-20 text-center">
        <h1 className="font-display text-3xl text-blush-700">Gift not found</h1>
        <p className="mt-2 text-sm text-ink/70">{meta.error || "Check the link or ask the sender for a new one."}</p>
      </div>
    );

  if (meta.data.role === "recipient" && (lockedNow || meta.data.locked))
    return (
      <div className="mx-auto max-w-md px-4 py-16 text-center">
        <GiftArt design={meta.data.design} className="mx-auto h-32 w-32 opacity-60 grayscale" />
        <h1 className="mt-3 inline-flex items-center gap-2 font-display text-3xl text-blush-700"><LockIcon className="h-7 w-7" /> This card is locked</h1>
        <p className="mt-2 text-sm text-ink/70">There were too many wrong password tries. It can't be opened from here anymore, and the sender can see it was locked.</p>
      </div>
    );
  if (meta.data.passwordRequired && meta.data.password && !unlocked)
    return <PasswordScreen base={base} design={meta.data.design} password={meta.data.password} attemptsLeft={meta.data.attemptsLeft} onUnlocked={() => setUnlocked(true)} onLocked={() => setLockedNow(true)} />;

  const design = (content?.design ?? meta.data.design) as DesignId;
  const kind = designKind(design);

  if (phase !== "open" || !content)
    return (
      <div className="relative mx-auto grid min-h-[70dvh] max-w-md place-items-center overflow-hidden px-4 py-10 text-center">
        <div>
          <Sparkle className="mx-auto h-6 w-6 text-amber-300" />
          <h1 className="mt-2 font-display text-3xl text-blush-700">Someone has a secret for you…</h1>
          <button type="button" disabled={phase === "opening"} onClick={openIt}
            className="mt-6 rounded-3xl p-2 focus-visible:outline-2 focus-visible:outline-blush-700" aria-label="Open the gift">
            <GiftArt design={design} className={`mx-auto h-56 w-56 drop-shadow-2xl ${phase === "opening" ? (kind === "box" ? "a-shake a-box-burst" : "a-env-lift") : "a-float"}`} />
          </button>
          <p className="mt-4 text-sm text-ink/70">{phase === "opening" ? "Opening…" : "Tap the gift to open it"}</p>
          {phase === "opening" && <Hearts />}
          {err && <p role="alert" className="mt-4 text-sm font-medium text-red-700">{err}</p>}
        </div>
      </div>
    );

  return (
    <div className="relative mx-auto max-w-xl overflow-hidden px-4 py-10">
      <Hearts />
      <article className="a-letter rounded-3xl border border-blush-100 bg-cream p-6 text-center shadow-xl sm:p-10">
        <HeartIcon className="mx-auto h-8 w-8 text-blush-500" />
        <p className="mt-3 text-xs uppercase tracking-widest text-ink/60">{content.category}</p>
        {content.title && <h1 className="mt-2 font-display text-2xl">{content.title}</h1>}
        <p className="mt-4 whitespace-pre-wrap font-script text-xl leading-relaxed">{content.message}</p>
        {content.hint && <p className="mt-5 rounded-2xl bg-lilac-100 px-4 py-2 text-sm"><strong>Clue:</strong> {content.hint}</p>}
      </article>

      <div className="mt-6 grid gap-3 sm:grid-cols-2">
        <Button onClick={() => navigate(`/chat/${giftRef}`)}>Reply Anonymously</Button>
        <Button variant="outline" onClick={() => setPanel(panel === "guess" ? "" : "guess")} aria-expanded={panel === "guess"}>Guess Who?</Button>
        <Button variant="outline" onClick={() => setPanel(panel === "react" ? "" : "react")} aria-expanded={panel === "react"}>Send a Reaction</Button>
        <Button variant="ghost" disabled title="Available only if the sender chooses to reveal themselves">Reveal Me (sender's choice)</Button>
      </div>

      {panel === "guess" && (
        <Card className="mt-4">
          <TextField label="Who do you think it is?" value={guess} onChange={(e) => setGuess(e.target.value)} maxLength={60} />
          <Button className="mt-3" disabled={!guess.trim()} onClick={() => post({ text: guess.trim(), kind: "guess" }, `Your guess "${guess.trim()}" was sent.`)}>Submit guess</Button>
        </Card>
      )}
      {panel === "react" && (
        <Card className="mt-4">
          <div className="flex justify-center gap-2">
            {reactions.map((r) => (
              <button key={r} type="button" aria-label={`React ${r}`} className="grid h-12 w-12 place-items-center rounded-full text-2xl hover:bg-blush-100 focus-visible:outline-2 focus-visible:outline-blush-700"
                onClick={() => post({ text: r, kind: "reaction" }, `Reaction ${r} sent.`)}>{r}</button>
            ))}
          </div>
        </Card>
      )}
      {err && <p role="alert" className="mt-4 text-center text-sm font-medium text-red-700">{err}</p>}
      {msg && <p role="status" className="mt-4 text-center text-sm text-blush-700">{msg}</p>}
      <p className="mt-6 text-center text-xs text-ink/60">Something wrong? You can report or block from the conversation.</p>
    </div>
  );
}

function PasswordScreen({ base, design, password, attemptsLeft, onUnlocked, onLocked }: {
  base: string; design: DesignId; password: { type: string; hint: string }; attemptsLeft: number; onUnlocked: () => void; onLocked: () => void;
}) {
  const [answer, setAnswer] = useState("");
  const [left, setLeft] = useState(attemptsLeft);
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (!answer.trim() || busy) return;
    setErr(""); setBusy(true);
    try {
      const r = await api<{ ok: boolean; locked: boolean; attemptsLeft: number }>(`${base}/unlock`, { method: "POST", body: { answer } });
      if (r.ok) { onUnlocked(); return; }
      if (r.locked) { onLocked(); return; }
      setLeft(r.attemptsLeft); setAnswer("");
      setErr(`That's not it. ${r.attemptsLeft} ${r.attemptsLeft === 1 ? "try" : "tries"} left.`);
    } catch (x) { setErr(x instanceof ApiError ? x.message : "Couldn't check that. Try again."); }
    finally { setBusy(false); }
  };
  return (
    <div className="mx-auto max-w-md px-4 py-10 text-center">
      <GiftArt design={design} className="a-float mx-auto h-36 w-36" />
      <h1 className="mt-3 inline-flex items-center gap-2 font-display text-3xl text-blush-700"><LockIcon className="h-7 w-7" /> This card has a password</h1>
      <Card className="mt-5 space-y-4 text-left">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wide text-ink/60">Password type</p>
          <p className="text-lg font-semibold">{password.type}</p>
        </div>
        <div>
          <p className="text-xs font-semibold uppercase tracking-wide text-ink/60">Hint</p>
          <p className="rounded-2xl bg-lilac-100 px-4 py-2 text-sm">{password.hint}</p>
        </div>
        <form onSubmit={submit} className="space-y-3" noValidate>
          <TextField label="Your answer" value={answer} onChange={(e) => setAnswer(e.target.value)} error={err} autoComplete="off" maxLength={80}
            hint="Capitals, spaces and punctuation don't matter. Dates can be written any way." />
          <Button type="submit" disabled={busy || !answer.trim()} className="w-full">{busy ? "Checking…" : "Open the card"}</Button>
        </form>
        <p className="text-center text-xs text-ink/60">{left} {left === 1 ? "try" : "tries"} left. After 5 wrong answers the card locks.</p>
      </Card>
    </div>
  );
}

function Hearts() {
  return (
    <div className="pointer-events-none absolute inset-0 overflow-hidden" aria-hidden="true">
      {Array.from({ length: 12 }, (_, i) => (
        <span key={i} className="a-heart absolute bottom-10 text-blush-300 opacity-0" style={{ left: `${6 + i * 8}%`, animationDelay: `${(i % 6) * 0.25}s` }}>
          <HeartIcon className={i % 2 ? "h-5 w-5" : "h-7 w-7"} />
        </span>
      ))}
    </div>
  );
}
