import { useEffect, useMemo, useRef, useState, type FormEvent, type ReactNode } from "react";
import GiftStage from "../components/GiftStage";
import Intro, { armIntro, leaveFullscreen } from "../components/Intro";
import { GiftArt, type DesignId } from "../components/gifts";
import LetterWithSong from "../components/Letter";
import { spotifyApi, type SongClip } from "../components/Song";
import Unwrap from "../components/Unwrap";
import UltimateFlat from "../components/UltimateFlat";
import { BackIcon, ChatIcon, LockIcon, SmileIcon } from "../components/icons";
import { Button, Card, HeartIcon, Sparkle, TextField } from "../components/ui";
import { api, ApiError, useLoad, useSession } from "../lib/api";
import { giftItems, serverSrc, ultimateItems } from "../lib/giftItems";
import { navigate, openedInApp, useSearch } from "../lib/router";
import type { ViewPage } from "../lib/ultimate";

const reactions = ["❤️", "😊", "🥹", "😳", "🎉"];
type Phase = "closed" | "opening" | "open";
type Meta = {
  intro?: string;
  role: "recipient" | "sender"; /** true when the logged-in sender opened their own recipient link */ owner?: boolean; design: DesignId; category: string; status: string; closed: boolean;
  passwordRequired: boolean; password: { type: string; hint: string } | null; locked: boolean; attemptsLeft: number;
};
type Opened = { title: string; message: string; hint: string; category: string; design: DesignId; song: SongClip | null; kind?: string; pages?: ViewPage[]; cover?: { theme: number } | null; end?: { title: string; text: string; theme: number } | null };

/** A gift opened from inside the website (inbox, search...) has a back button. A gift opened from a shared link does not. */
export default function Gift({ giftRef }: { giftRef: string }) {
  const inApp = openedInApp();
  return (
    <>
      {inApp && (
        <button type="button" aria-label="Back" onClick={() => (window.history.length > 1 ? window.history.back() : navigate("/"))}
          className="press fixed left-2 top-2 z-30 grid h-11 w-11 place-items-center rounded-full bg-white/85 text-blush-700 shadow-md backdrop-blur hover:bg-blush-100"><BackIcon /></button>
      )}
      <GiftPage giftRef={giftRef} inApp={inApp} />
    </>
  );
}

function GiftPage({ giftRef, inApp }: { giftRef: string; inApp: boolean }) {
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
  const [flat, setFlat] = useState(false); // the browser can't draw the 3D gift: use the flat version
  const [resetKey, setResetKey] = useState(0); // bumped when opening failed, so the 3D box closes again
  const { me, loaded } = useSession();
  const want = new URLSearchParams(useSearch()).get("do"); // set when someone comes back from logging in: what they tapped before
  const autoDone = useRef(false);
  const armed = useRef(false); // the password tap already allowed full screen and sound
  const [intro, setIntro] = useState<"play" | "reveal" | "done">("play");
  const isUltimate = content?.kind === "ultimate";
  // What comes out of the 3D box (null until the gift has been opened and its content has arrived).
  const items = useMemo(() => {
    if (!content) return null;
    const c = { title: content.title, message: content.message, hint: content.hint, category: content.category, song: content.song };
    return content.kind === "ultimate" ? ultimateItems({ ...c, pages: content.pages ?? [], end: content.end }, serverSrc(giftRef)) : giftItems(c);
  }, [content, giftRef]);
  const pendingPanel = useRef<"" | "guess" | "react">("");

  /** Messages, guesses and reactions need an account. Guests are sent to log in / register and then come back to what they tapped. */
  const needLogin = (what: "reply" | "guess" | "react") => {
    const q = new URLSearchParams({ next: `/gift/${giftRef}?do=${what}` });
    if (inApp) q.set("app", "1");
    navigate(`/login?${q.toString()}`);
  };
  const tap = (what: "reply" | "guess" | "react") => {
    if (!loaded || meta.data?.owner) return;
    if (!me) return needLogin(what);
    if (what === "reply") navigate(`/chat/${giftRef}`);
    else setPanel(panel === what ? "" : what);
  };

  useEffect(() => {
    if (meta.data?.role === "sender") navigate(`/chat/${giftRef}`);
  }, [meta.data, giftRef]);

  useEffect(() => {
    if (!flat || phase !== "opening" || !content) return;
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const t = window.setTimeout(() => setPhase("open"), reduce ? 0 : 2700);
    return () => window.clearTimeout(t);
  }, [phase, content, flat]);

  const openIt = async () => {
    if (content || phase === "opening") return;
    setErr(""); setPhase("opening");
    void spotifyApi().catch(() => undefined); // start loading Spotify's player inside the tap, so the song can start as soon as the gift opens
    try { setContent(await api<Opened>(`${base}/open`, { method: "POST" })); }
    catch (e) {
      setPhase("closed"); setResetKey((k) => k + 1); setErr(e instanceof ApiError ? e.message : "Couldn't open the gift.");
      if (e instanceof ApiError && e.status === 423) setLockedNow(true);
    }
  };
  const post = async (body: { text: string; kind: "guess" | "reaction" }, done: string) => {
    setErr("");
    try { await api(`${base}/messages`, { method: "POST", body }); setMsg(done); setPanel(""); setGuess(""); }
    catch (e) {
      if (e instanceof ApiError && e.status === 401) { needLogin(body.kind === "reaction" ? "react" : "guess"); return; }
      setErr(e instanceof ApiError ? e.message : "Couldn't send that.");
    }
  };

  // Back from logging in: open the gift again and carry on with the button that was tapped.
  useEffect(() => {
    if (!want || !loaded || !me || autoDone.current || !meta.data || meta.data.role !== "recipient") return;
    if (lockedNow || meta.data.locked || (meta.data.passwordRequired && !unlocked && !!meta.data.password)) return;
    autoDone.current = true;
    navigate(`/gift/${giftRef}`, { replace: true, inApp });
    if (want === "reply") { navigate(`/chat/${giftRef}`, { replace: true, inApp }); return; }
    pendingPanel.current = want === "guess" || want === "react" ? want : "";
    if (!flat) { setPanel(pendingPanel.current); pendingPanel.current = ""; } // the 3D gift shows these buttons once its last item is out
    void openIt();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [want, loaded, me, meta.data, unlocked, lockedNow]);
  useEffect(() => {
    if (phase === "open" && pendingPanel.current) { setPanel(pendingPanel.current); pendingPanel.current = ""; }
  }, [phase]);

  if (meta.loading)
    return <p className="px-4 py-20 text-center text-ink/70">Loading…</p>;
  if (!meta.data)
    return (
      <div className="mx-auto max-w-md px-4 py-20 text-center">
        <GiftArt design="pink-box" className="mx-auto h-28 w-28 opacity-50 grayscale" />
        <p className="mt-3 text-sm text-ink/70">{meta.error || "Not found."}</p>
      </div>
    );

  if (meta.data.role === "recipient" && (lockedNow || meta.data.locked))
    return (
      <div className="mx-auto max-w-md px-4 py-16 text-center">
        <GiftArt design={meta.data.design} className="mx-auto h-32 w-32 opacity-60 grayscale" />
        <h1 className="mt-3 inline-flex items-center gap-2 font-display text-3xl text-blush-700"><LockIcon className="h-7 w-7" /> Locked</h1>
      </div>
    );
  if (meta.data.passwordRequired && meta.data.password && !unlocked)
    return <PasswordScreen base={base} design={meta.data.design} password={meta.data.password} attemptsLeft={meta.data.attemptsLeft} animated={!!meta.data.intro} onUnlocked={() => { armed.current = true; setUnlocked(true); }} onLocked={() => setLockedNow(true)} />;

  const design = (content?.design ?? meta.data.design) as DesignId;

  const showLetter = phase === "open" && !!content;
  // Buttons (and the guess / reaction boxes they open) sit right under the letter (or the Ultimate Gift's title), so nobody has to scroll to find them.
  const actions = (
              <>
    {meta.data.owner ? (
      <p role="note" className="mx-auto max-w-xs rounded-2xl border border-blush-300 bg-white/70 px-4 py-3 text-center text-sm text-ink/80">This is your own gift, so replying is turned off. Send the link to the person it's for.</p>
    ) : (
    <div className="flex justify-center gap-3">
      <button type="button" onClick={() => tap("reply")} aria-label="Reply" className="press grid h-14 w-14 place-items-center rounded-full bg-blush-700 text-white shadow-lg shadow-blush-700/25"><ChatIcon className="h-7 w-7" /></button>
      <button type="button" onClick={() => tap("guess")} aria-expanded={panel === "guess"} aria-label="Guess who" className="press grid h-14 w-14 place-items-center rounded-full border-2 border-blush-300 bg-white text-2xl font-bold text-blush-700">?</button>
      <button type="button" onClick={() => tap("react")} aria-expanded={panel === "react"} aria-label="React" className="press grid h-14 w-14 place-items-center rounded-full border-2 border-blush-300 bg-white text-blush-700"><SmileIcon className="h-7 w-7" /></button>
    </div>
    )}
      {panel === "guess" && (
        <Card className="mt-4">
          <TextField label="Who is it?" value={guess} onChange={(e) => setGuess(e.target.value)} maxLength={60} />
          <Button className="mt-3" disabled={!guess.trim()} onClick={() => post({ text: guess.trim(), kind: "guess" }, `Your guess "${guess.trim()}" was sent.`)}>Send</Button>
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
    </>
  );
  const animated = meta.data.role === "recipient" && !!meta.data.intro;
  const withIntro = (gift: ReactNode) => !animated ? gift : (
    <>
      {intro !== "done" && <Intro armed={armed.current} onReveal={() => setIntro("reveal")} onDone={() => setIntro("done")} />}
      {intro !== "play" && <div className="a-intro-in">{gift}</div>}
    </>
  );
  if (!flat)
    return withIntro(
      <GiftStage design={design} items={items} song={content?.song ?? null} heading="A secret for you" actions={actions} error={err} inApp={inApp} resetKey={resetKey}
        onStart={() => void openIt()} onFail={() => setFlat(true)} />
    );
  return withIntro(
    <>
      {!showLetter && (
        <div className={`relative mx-auto grid min-h-[70dvh] max-w-md place-items-center overflow-hidden px-4 pb-10 text-center ${inApp ? "pt-16" : "pt-10"}`}>
          <div>
            <Sparkle className="mx-auto h-6 w-6 text-amber-300" />
            <h1 className="mt-2 font-display text-3xl text-blush-700">A secret for you</h1>
            {phase === "opening" && content ? (
              <div className="mt-6"><Unwrap design={design} noLetter={content.kind === "ultimate"} /></div>
            ) : (
              <button type="button" disabled={phase === "opening"} onClick={openIt}
                className="mt-6 rounded-3xl p-2 focus-visible:outline-2 focus-visible:outline-blush-700" aria-label="Open the gift">
                <GiftArt design={design} className={`h-56 w-56 drop-shadow-2xl ${phase === "opening" ? "a-shake" : "a-float"}`} />
              </button>
            )}
            <p className="mt-4 text-sm text-ink/70">{phase === "opening" ? "…" : "Tap to open"}</p>
            {phase === "opening" && <Hearts />}
            {err && <p role="alert" className="mt-4 text-sm font-medium text-red-700">{err}</p>}
          </div>
        </div>
      )}

      {/* The letter (and its song player) is created as soon as the gift's content arrives, while the unwrap animation is still
          playing, but kept out of sight until it ends. It is the same element before and after, so the song that started playing
          from the opening tap keeps playing. */}
      {content && !isUltimate && (
        <div inert={!showLetter} aria-hidden={!showLetter}
          className={showLetter ? `relative mx-auto max-w-xl overflow-x-clip px-4 pb-6 ${inApp ? "pt-14" : "pt-4"}` : "pointer-events-none fixed -left-[9999px] top-0 w-[360px] opacity-0"}>
          {showLetter && <Hearts />}
          <div className={showLetter ? "a-letter" : ""}>
            <LetterWithSong data={content} song={content.song} autoPlay fit actions={actions} />
          </div>

        </div>
      )}

      {content && isUltimate && showLetter && (
        <UltimateFlat refId={giftRef} title={content.title} intro={content.message} pages={content.pages ?? []} end={content.end} actions={actions} />
      )}
    </>
  );
}

function PasswordScreen({ base, design, password, attemptsLeft, animated, onUnlocked, onLocked }: {
  base: string; design: DesignId; password: { type: string; hint: string }; attemptsLeft: number; animated: boolean; onUnlocked: () => void; onLocked: () => void;
}) {
  const [answer, setAnswer] = useState("");
  const [left, setLeft] = useState(attemptsLeft);
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (!answer.trim() || busy) return;
    setErr(""); setBusy(true);
    if (animated) armIntro();
    try {
      const r = await api<{ ok: boolean; locked: boolean; attemptsLeft: number }>(`${base}/unlock`, { method: "POST", body: { answer } });
      if (r.ok) { onUnlocked(); return; }
      if (animated) leaveFullscreen();
      if (r.locked) { onLocked(); return; }
      setLeft(r.attemptsLeft); setAnswer("");
      setErr(`Wrong password. ${r.attemptsLeft} ${r.attemptsLeft === 1 ? "try" : "tries"} left.`);
    } catch (x) { if (animated) leaveFullscreen(); setErr(x instanceof ApiError ? x.message : "Couldn't check that. Try again."); }
    finally { setBusy(false); }
  };
  return (
    <div className="mx-auto max-w-md px-4 py-10 text-center">
      <GiftArt design={design} className="a-float mx-auto h-36 w-36" />
      <h1 className="mt-3 inline-flex items-center gap-2 font-display text-3xl text-blush-700"><LockIcon className="h-7 w-7" /> Enter password</h1>
      <Card className="mt-5 space-y-4 text-left">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wide text-ink/70">Type</p>
          <p className="text-lg font-semibold">{password.type}</p>
        </div>
        <div>
          <p className="text-xs font-semibold uppercase tracking-wide text-ink/70">Hint</p>
          <p className="rounded-2xl bg-lilac-100 px-4 py-2 text-sm">{password.hint}</p>
        </div>
        <form onSubmit={submit} className="space-y-3" noValidate>
          <TextField label="Answer" name="gift_unlock_answer" value={answer} onChange={(e) => setAnswer(e.target.value)} error={err} autoComplete="new-password" maxLength={80} />
          <Button type="submit" disabled={busy || !answer.trim()} className="w-full">{busy ? "…" : "Open"}</Button>
        </form>
        <p className="text-center text-xs text-ink/70">{left} {left === 1 ? "try" : "tries"} left</p>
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
