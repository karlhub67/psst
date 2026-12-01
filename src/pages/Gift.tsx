import { useEffect, useState } from "react";
import { GiftArt, designKind, type DesignId } from "../components/gifts";
import { Button, Card, HeartIcon, Notice, Sparkle, TextField } from "../components/ui";
import { navigate } from "../lib/router";

const DESIGN: DesignId = "pink-box";
const reactions = ["❤️", "😊", "🥹", "😳", "🎉"];
type Phase = "closed" | "opening" | "open";

export default function Gift() {
  const [phase, setPhase] = useState<Phase>("closed");
  const [panel, setPanel] = useState<"" | "guess" | "react">("");
  const [guess, setGuess] = useState("");
  const [msg, setMsg] = useState("");
  const kind = designKind(DESIGN);

  useEffect(() => {
    if (phase !== "opening") return;
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const t = window.setTimeout(() => setPhase("open"), reduce ? 0 : 1500);
    return () => window.clearTimeout(t);
  }, [phase]);

  if (phase !== "open")
    return (
      <div className="relative mx-auto grid min-h-[70dvh] max-w-md place-items-center overflow-hidden px-4 py-10 text-center">
        <div>
          <Sparkle className="mx-auto h-6 w-6 text-amber-300" />
          <h1 className="mt-2 font-display text-3xl text-blush-700">Someone has a secret for you…</h1>
          <button type="button" disabled={phase === "opening"} onClick={() => setPhase("opening")}
            className="mt-6 rounded-3xl p-2 focus-visible:outline-2 focus-visible:outline-blush-700" aria-label="Open the gift">
            <GiftArt design={DESIGN} className={`mx-auto h-56 w-56 drop-shadow-2xl ${phase === "opening" ? (kind === "box" ? "a-shake a-box-burst" : "a-env-lift") : "a-float"}`} />
          </button>
          <p className="mt-4 text-sm text-ink/70">{phase === "opening" ? "Opening…" : "Tap the gift to open it"}</p>
          {phase === "opening" && <Hearts />}
          <div className="mt-6"><Notice>Sample gift. Real gifts open from a private link or an inbox.</Notice></div>
        </div>
      </div>
    );

  return (
    <div className="relative mx-auto max-w-xl overflow-hidden px-4 py-10">
      <Hearts />
      <article className="a-letter rounded-3xl border border-blush-100 bg-cream p-6 text-center shadow-xl sm:p-10">
        <HeartIcon className="mx-auto h-8 w-8 text-blush-500" />
        <p className="mt-3 text-xs uppercase tracking-widest text-ink/60">Just Because</p>
        <div className="mt-4 space-y-3 font-script text-xl leading-relaxed">
          <p>Hey there!</p>
          <p>I just wanted to say… you make my days brighter. Never forget that.</p>
          <p className="text-right text-base">- A Secret Admirer</p>
        </div>
        <p className="mt-5 rounded-2xl bg-lilac-100 px-4 py-2 text-sm"><strong>Clue:</strong> We sometimes talk about music.</p>
      </article>

      <div className="mt-6 grid gap-3 sm:grid-cols-2">
        <Button onClick={() => navigate("/chat/demo")}>Reply Anonymously</Button>
        <Button variant="outline" onClick={() => setPanel(panel === "guess" ? "" : "guess")} aria-expanded={panel === "guess"}>Guess Who?</Button>
        <Button variant="outline" onClick={() => setPanel(panel === "react" ? "" : "react")} aria-expanded={panel === "react"}>Send a Reaction</Button>
        <Button variant="ghost" disabled title="Available only if the sender chooses to reveal themselves">Reveal Me (sender's choice)</Button>
      </div>

      {panel === "guess" && (
        <Card className="mt-4">
          <TextField label="Who do you think it is?" value={guess} onChange={(e) => setGuess(e.target.value)} maxLength={60} />
          <Button className="mt-3" disabled={!guess.trim()} onClick={() => { setMsg(`Guess "${guess.trim()}" noted (preview only, nothing was sent).`); setPanel(""); setGuess(""); }}>Submit guess</Button>
        </Card>
      )}
      {panel === "react" && (
        <Card className="mt-4">
          <div className="flex justify-center gap-2">
            {reactions.map((r) => (
              <button key={r} type="button" aria-label={`React ${r}`} className="grid h-12 w-12 place-items-center rounded-full text-2xl hover:bg-blush-100 focus-visible:outline-2 focus-visible:outline-blush-700"
                onClick={() => { setMsg(`Reaction ${r} chosen (preview only, nothing was sent).`); setPanel(""); }}>{r}</button>
            ))}
          </div>
        </Card>
      )}
      {msg && <p role="status" className="mt-4 text-center text-sm text-blush-700">{msg}</p>}
      <p className="mt-6 text-center text-xs text-ink/60">Something wrong? You can report or block from the conversation.</p>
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
