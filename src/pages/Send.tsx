import { useEffect, useState, useSyncExternalStore, type ReactNode } from "react";
import { GiftArt, designs, designKind, designName, type DesignId } from "../components/gifts";
import LetterWithSong from "../components/Letter";
import { GiftIcon, GlobeIcon, LinkIcon, LockIcon, MusicIcon, UserTagIcon } from "../components/icons";
import { Button, ButtonLink, Card, SelectField, TextArea, TextField, Toggle } from "../components/ui";
import { categories } from "../lib/sample";
import { api } from "../lib/api";
import { clearDraft, loadDraft, saveDraft } from "../lib/draft";
import { fmtTime, MAX_SONG_SECONDS, parseTime, songError, spotifyId, tokenize, validSocialUrl } from "../lib/validate";

type Delivery = "link" | "user" | "search";
type Form = {
  name: string; birthday: string; facebook: string; instagram: string; tiktok: string;
  hobbies: string; description: string;
  title: string; category: string; hint: string; message: string;
  design: DesignId; delivery: Delivery; username: string; agree: boolean;
  pwType: string; pwHint: string; pwAnswer: string; // optional card password
  songUrl: string; songStart: string; songEnd: string; songTitle: string; // optional song (cards only)
};
const empty: Form = {
  name: "", birthday: "", facebook: "", instagram: "", tiktok: "", hobbies: "", description: "",
  title: "", category: categories[0], hint: "", message: "", design: "pink-box", delivery: "link", username: "", agree: false,
  pwType: "", pwHint: "", pwAnswer: "",
  songUrl: "", songStart: "0:00", songEnd: "0:30", songTitle: "",
};
const stepNames = ["Recipient", "Details", "Gift", "Message", "Send"];
const MAX_MSG = 1500;

function validate(step: number, f: Form, usePw: boolean): Record<string, string> {
  const e: Record<string, string> = {};
  if (step === 0) {
    if (!f.name.trim()) e.name = "Enter the recipient's name.";
    if (!validSocialUrl(f.facebook, "facebook")) e.facebook = "Use an https://facebook.com link.";
    if (!validSocialUrl(f.instagram, "instagram")) e.instagram = "Use an https://instagram.com link.";
    if (!validSocialUrl(f.tiktok, "tiktok")) e.tiktok = "Use an https://tiktok.com link.";
  }
  if (step === 3) {
    const se = designKind(f.design) === "envelope" ? songError(f.songUrl, f.songStart, f.songEnd) : "";
    if (se) e.song = se;
    if (!f.message.trim()) e.message = "Write your message.";
    if (f.message.length > MAX_MSG) e.message = `Keep it under ${MAX_MSG} characters.`;
    if (usePw) {
      if (!f.pwType.trim()) e.pwType = "Say what kind of password it is.";
      if (!f.pwHint.trim()) e.pwHint = "Add a hint so they can work it out.";
      if (!/[\p{L}\p{N}]/u.test(f.pwAnswer)) e.pwAnswer = "The answer needs at least one letter or number.";
    }
  }
  if (step === 4) {
    if (f.delivery === "user" && !/^[a-z0-9_]{3,20}$/.test(f.username)) e.username = "Enter their exact username.";
    if (f.delivery === "search" && tokenize(f.description + " " + f.hobbies + " " + f.name).filter((t) => t.length >= 3).length === 0)
      e.delivery = "Add a 3+ letter keyword (name, hobbies or description).";
    if (!f.agree) e.agree = "Please confirm.";
  }
  return e;
}

const clipSecs = (f: Form) => { const a = parseTime(f.songStart), b = parseTime(f.songEnd); return Number.isNaN(a) || Number.isNaN(b) ? 0 : b - a; };

function TimeField({ label, value, onChange }: { label: string; value: string; onChange: (v: string) => void }) {
  const secs = parseTime(value);
  const bump = (d: number) => onChange(fmtTime(Math.max(0, (Number.isNaN(secs) ? 0 : secs) + d)));
  return (
    <div>
      <p className="text-sm font-semibold">{label}</p>
      <div className="mt-1 flex items-center gap-1">
        <button type="button" onClick={() => bump(-5)} aria-label={`${label} 5 seconds earlier`} className="press grid h-11 w-11 shrink-0 place-items-center rounded-full border-2 border-blush-100 bg-white text-lg font-bold text-blush-700">−</button>
        <input value={value} onChange={(e) => onChange(e.target.value)} inputMode="numeric" aria-label={label} maxLength={6}
          className="block min-h-11 w-full min-w-0 rounded-2xl border-2 border-blush-100 bg-white px-2 text-center text-base focus-visible:border-blush-500 focus-visible:outline-none" />
        <button type="button" onClick={() => bump(5)} aria-label={`${label} 5 seconds later`} className="press grid h-11 w-11 shrink-0 place-items-center rounded-full border-2 border-blush-100 bg-white text-lg font-bold text-blush-700">+</button>
      </div>
    </div>
  );
}

const wideQuery = "(min-width: 768px)";
const useWide = () => useSyncExternalStore((cb) => { const m = window.matchMedia(wideQuery); m.addEventListener("change", cb); return () => m.removeEventListener("change", cb); }, () => window.matchMedia(wideQuery).matches, () => false);

export default function Send() {
  // A half-written gift comes back where you left it (kept on this device; the password answer is never saved).
  const [saved] = useState(() => loadDraft<Partial<Form>>());
  const [restored, setRestored] = useState(!!saved);
  const [step, setStep] = useState(() => (saved && saved.step >= 0 && saved.step <= 4 ? saved.step : 0));
  const [f, setF] = useState<Form>(() => ({ ...empty, ...(saved?.f ?? {}), pwAnswer: "", agree: false, delivery: (["link", "user", "search"] as Delivery[]).includes(saved?.f?.delivery as Delivery) ? (saved?.f?.delivery as Delivery) : "link" }));
  const [errs, setErrs] = useState<Record<string, string>>({});
  const [done, setDone] = useState<null | { recipientPath: string | null; senderPath: string; claimCode: string | null }>(null);
  const [busy, setBusy] = useState(false);
  const [sendErr, setSendErr] = useState("");
  const [usePw, setUsePw] = useState(() => !!saved?.usePw);
  useEffect(() => {
    if (done) return;
    const { pwAnswer: _a, agree: _g, ...keep } = f;
    const blank = !Object.entries(keep).some(([k, v]) => typeof v === "string" && v.trim() && v !== (empty as Record<string, unknown>)[k]);
    if (blank && step === 0) clearDraft(); else saveDraft(keep, step, usePw);
  }, [f, step, usePw, done]);
  const startOver = () => { clearDraft(); setF(empty); setUsePw(false); setStep(0); setErrs({}); setRestored(false); };
  const set = <K extends keyof Form>(k: K, v: Form[K]) => setF((p) => ({ ...p, [k]: v }));
  const wide = useWide();
  const sid = designKind(f.design) === "envelope" ? spotifyId(f.songUrl) : "";
  // Spotify's public oEmbed gives the song's name, so the letter can show it.
  useEffect(() => {
    if (!sid) return;
    let off = false;
    fetch(`https://open.spotify.com/oembed?url=${encodeURIComponent("https://open.spotify.com/track/" + sid)}`)
      .then((x) => x.json())
      .then((j: { title?: unknown }) => { if (!off && typeof j.title === "string") setF((p) => ({ ...p, songTitle: (j.title as string).slice(0, 80) })); })
      .catch(() => undefined);
    return () => { off = true; };
  }, [sid]);
  const clip = sid && !songError(f.songUrl, f.songStart, f.songEnd) ? { id: sid, start: parseTime(f.songStart), end: parseTime(f.songEnd), title: f.songTitle } : null;
  const letter = <LetterWithSong preview data={{ title: f.title, message: f.message, hint: f.hint, category: f.category }} song={clip} />;

  const next = async () => {
    const e = validate(step, f, usePw);
    setErrs(e);
    if (Object.keys(e).length) return;
    if (step !== 4) { setStep(step + 1); return; }
    setBusy(true); setSendErr("");
    try {
      const { pwType, pwHint, pwAnswer, songUrl: _u, songStart: _s, songEnd: _e, songTitle: _t, ...rest } = f;
      const sid = designKind(f.design) === "envelope" ? spotifyId(f.songUrl) : "";
      const song = sid ? { id: sid, start: parseTime(f.songStart), end: parseTime(f.songEnd), title: f.songTitle } : undefined;
      setDone(await api("/api/gifts", { method: "POST", body: { ...rest, ...(usePw ? { pwType, pwHint, pwAnswer } : {}), ...(song ? { song } : {}) } }));
      clearDraft();
    } catch (x) { setSendErr(x instanceof Error ? x.message : "Something went wrong."); }
    finally { setBusy(false); }
  };
  const back = () => { setErrs({}); setStep(Math.max(0, step - 1)); };

  if (done) {
    const full = (p: string) => window.location.origin + p;
    const copy = (t: string) => { void navigator.clipboard?.writeText(t).catch(() => undefined); };
    const rows: { label: string; value: string; note: string }[] = [];
    if (done.recipientPath) rows.push({ label: "Link for the recipient", value: full(done.recipientPath), note: "Share this." });
    rows.push({ label: "Your link (replies)", value: full(done.senderPath), note: "Save it. We can't recover it." });
    if (done.claimCode) rows.push({ label: "Claim code", value: done.claimCode, note: "Tell them this code." });
    return (
      <div className="mx-auto max-w-lg px-4 py-12 text-center">
        <Card>
          <GiftArt design={f.design} className="a-float mx-auto h-40 w-40" />
          <h1 className="mt-2 font-display text-3xl text-blush-700">Wrapped!</h1>
          {!done.recipientPath && <p className="mt-2 text-sm text-ink/75">Sent to their inbox.</p>}
          {usePw && <p className="mt-2 text-sm text-ink/75">Tell them the password answer.</p>}
          <div className="mt-4 space-y-4 text-left">
            {rows.map((r) => (
              <div key={r.label} className="rounded-2xl bg-lilac-100 p-3">
                <p className="text-sm font-semibold">{r.label}</p>
                <p className="mt-1 break-all font-mono text-xs">{r.value}</p>
                <p className="mt-1 text-xs text-ink/70">{r.note}</p>
                <Button variant="outline" className="mt-2 min-h-9 px-4 py-1" onClick={() => copy(r.value)}>Copy</Button>
              </div>
            ))}
          </div>
          <div className="mt-5 flex flex-col gap-3 sm:flex-row sm:justify-center">
            <ButtonLink to={done.senderPath}>My page</ButtonLink>
            <Button variant="outline" onClick={() => { startOver(); setDone(null); }}>Another</Button>
          </div>
        </Card>
      </div>
    );
  }

  return (
    <div className="mx-auto grid max-w-5xl gap-8 px-4 py-8 md:grid-cols-[1fr_20rem]">
      <div>
        <h1 className="flex items-center gap-2 font-display text-3xl text-blush-700"><GiftIcon className="h-8 w-8" />Send a secret</h1>
        {restored && (
          <div role="status" className="a-slide mt-3 flex items-center justify-between gap-3 rounded-2xl bg-lilac-100 px-4 py-2 text-sm">
            <span>Draft restored</span>
            <button type="button" onClick={startOver} className="font-semibold text-blush-700 underline">Start over</button>
          </div>
        )}
        <ol className="mt-5 flex justify-between gap-1" aria-label="Progress">
          {stepNames.map((s, i) => (
            <li key={s} aria-current={i === step ? "step" : undefined} className="flex flex-1 flex-col items-center gap-1 text-center text-xs">
              <span className={`grid h-8 w-8 place-items-center rounded-full border-2 font-bold ${i <= step ? "border-blush-500 bg-blush-500 text-white" : "border-blush-300 bg-white text-blush-700"}`}>{i + 1}</span>
              <span className={i === step ? "font-semibold" : "text-ink/60"}>{s}</span>
            </li>
          ))}
        </ol>

        <Card className="mt-6">
          <div className="space-y-4" aria-live="polite">
            {step === 0 && (<>
              <h2 className="font-display text-2xl">Who is it for?</h2>
              <TextField label="Their name" value={f.name} onChange={(e) => set("name", e.target.value)} error={errs.name} placeholder="e.g. Maria Santos" maxLength={80} required />
              <TextField label="Birthday" optional type="date" value={f.birthday} onChange={(e) => set("birthday", e.target.value)} />
              <TextField label="Facebook" optional value={f.facebook} onChange={(e) => set("facebook", e.target.value)} error={errs.facebook} inputMode="url" placeholder="https://facebook.com/…" />
              <TextField label="Instagram" optional value={f.instagram} onChange={(e) => set("instagram", e.target.value)} error={errs.instagram} inputMode="url" placeholder="https://instagram.com/…" />
              <TextField label="TikTok" optional value={f.tiktok} onChange={(e) => set("tiktok", e.target.value)} error={errs.tiktok} inputMode="url" placeholder="https://tiktok.com/@…" />
            </>)}
            {step === 1 && (<>
              <h2 className="font-display text-2xl">About them</h2>
              <TextField label="Hobbies" optional value={f.hobbies} onChange={(e) => set("hobbies", e.target.value)} placeholder="e.g. Music, basketball, anime" maxLength={120} />
              <TextField label="Keywords" optional value={f.description} onChange={(e) => set("description", e.target.value)} placeholder="e.g. BSIT, Section 1A, Nickname" maxLength={120} />
            </>)}
            {step === 2 && (<>
              <h2 className="font-display text-2xl">Pick a gift</h2>
              <div role="radiogroup" aria-label="Gift design" className="grid grid-cols-2 gap-3 sm:grid-cols-3">
                {designs.map((d) => (
                  <label key={d.id} className={`cursor-pointer rounded-2xl border-2 p-2 text-center has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-blush-700 ${f.design === d.id ? "border-blush-500 bg-blush-50" : "border-blush-100"}`}>
                    <input type="radio" name="design" className="sr-only" checked={f.design === d.id} onChange={() => set("design", d.id)} />
                    <GiftArt design={d.id} className="mx-auto h-24 w-24" />
                    <span className="text-xs font-medium">{d.name}</span>
                  </label>
                ))}
              </div>
            </>)}
            {step === 3 && (<>
              <h2 className="font-display text-2xl">Your message</h2>
              <TextField label="Title" optional value={f.title} onChange={(e) => set("title", e.target.value)} maxLength={60} />
              <SelectField label="Category" optional value={f.category} onChange={(e) => set("category", e.target.value)}>
                {categories.map((c) => <option key={c}>{c}</option>)}
              </SelectField>
              <TextArea label="Message" value={f.message} onChange={(e) => set("message", e.target.value)} error={errs.message} maxLength={MAX_MSG + 200}
                hint={`${f.message.length}/${MAX_MSG} characters`} placeholder="Write from the heart…" />
              <TextField label="Clue" optional value={f.hint} onChange={(e) => set("hint", e.target.value)} maxLength={120} placeholder="e.g. We sit near each other in class" />
              {designKind(f.design) === "envelope" && (
                <div className="space-y-3 rounded-2xl border-2 border-blush-100 p-3">
                  <p className="flex items-center gap-2 text-sm font-semibold"><MusicIcon className="h-5 w-5 text-blush-500" />Song <span className="font-normal text-ink/60">(optional)</span></p>
                  <TextField label="Spotify link" value={f.songUrl} onChange={(e) => set("songUrl", e.target.value)} inputMode="url" autoCapitalize="none" autoComplete="off" spellCheck={false} placeholder="https://open.spotify.com/track/…" error={errs.song} />
                  {spotifyId(f.songUrl) && (
                    <div className="grid gap-3 sm:grid-cols-2">
                      <TimeField label="Start" value={f.songStart} onChange={(v) => { set("songStart", v); const a = parseTime(v), b = parseTime(f.songEnd); if (!Number.isNaN(a) && (Number.isNaN(b) || b <= a || b - a > MAX_SONG_SECONDS)) set("songEnd", fmtTime(a + 30)); }} />
                      <TimeField label="End" value={f.songEnd} onChange={(v) => set("songEnd", v)} />
                      <p className="-mt-1 text-xs text-ink/60 sm:col-span-2">{clipSecs(f) > 0 ? `${clipSecs(f)}s` : ""} · max 1 min</p>
                    </div>
                  )}
                </div>
              )}
              <div className="rounded-2xl border-2 border-blush-100 p-3">
                <Toggle label="Password" checked={usePw} onChange={setUsePw} />
                {usePw && (
                  <div className="mt-3 space-y-3">
                    <TextField label="Type" value={f.pwType} onChange={(e) => set("pwType", e.target.value)} error={errs.pwType} maxLength={40} placeholder='e.g. "Your birthday!" or "Hobbies"' />
                    <TextField label="Hint" value={f.pwHint} onChange={(e) => set("pwHint", e.target.value)} error={errs.pwHint} maxLength={120} placeholder="e.g. You always do this every morning" />
                    <TextField label="Answer" value={f.pwAnswer} onChange={(e) => set("pwAnswer", e.target.value)} error={errs.pwAnswer} maxLength={80} autoComplete="off" hint="Not case sensitive" />
                  </div>
                )}
              </div>
            </>)}
            {step === 4 && (<>
              <h2 className="font-display text-2xl">Send</h2>
              <div className="rounded-2xl bg-blush-50 p-4 text-center">
                <GiftArt design={f.design} className="mx-auto h-24 w-24" />
                <p className="text-xs text-ink/60">{designName(f.design)} for <strong>{f.name || "…"}</strong> · {f.category}</p>
                {f.title && <p className="mt-1 font-display text-lg">{f.title}</p>}
                <p className="mt-2 whitespace-pre-wrap font-script text-sm">{f.message.slice(0, 220)}{f.message.length > 220 ? "…" : ""}</p>
                {f.hint && <p className="mt-2 text-xs italic text-ink/70">{f.hint}</p>}
                {usePw && <p className="mt-2 inline-flex items-center gap-1 text-xs font-medium text-blush-700"><LockIcon className="h-4 w-4" /> Password: {f.pwType}</p>}
              </div>
              <fieldset>
                <legend className="sr-only">Who can open it</legend>
                <div className="grid grid-cols-3 gap-2">
                  {([
                    ["search", "Public", "Anyone can find it", <GlobeIcon key="g" className="h-8 w-8" />],
                    ["user", "Private", "One person", <UserTagIcon key="u" className="h-8 w-8" />],
                    ["link", "Link only", "Only the link", <LinkIcon key="l" className="h-8 w-8" />],
                  ] as [Delivery, string, string, ReactNode][]).map(([v, t, d, icon]) => (
                    <label key={v} className={`press flex cursor-pointer flex-col items-center gap-1 rounded-2xl border-2 p-3 text-center has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-blush-700 ${f.delivery === v ? "border-blush-500 bg-blush-50 text-blush-700" : "border-blush-100 text-ink/70"}`}>
                      <input type="radio" name="delivery" className="sr-only" checked={f.delivery === v} onChange={() => set("delivery", v)} />
                      {icon}
                      <span className="text-sm font-bold">{t}</span>
                      <span className="text-[11px] leading-tight">{d}</span>
                    </label>
                  ))}
                </div>
                {errs.delivery && <p role="alert" className="mt-2 text-xs font-medium text-red-700">{errs.delivery}</p>}
              </fieldset>
              {f.delivery === "user" && <TextField label="Their username" value={f.username} onChange={(e) => set("username", e.target.value.toLowerCase().replace(/[^a-z0-9_]/g, "").slice(0, 20))} error={errs.username} autoCapitalize="none" autoComplete="off" spellCheck={false} />}
              <div>
                <label className="flex items-start gap-3 text-sm">
                  <input type="checkbox" checked={f.agree} onChange={(e) => set("agree", e.target.checked)} className="mt-1 h-5 w-5 accent-blush-500" />
                  <span>Nothing harmful in it.</span>
                </label>
                {errs.agree && <p role="alert" className="mt-1 text-xs font-medium text-red-700">{errs.agree}</p>}
              </div>
            </>)}
          </div>
          <div className="mt-6 flex justify-between gap-3">
            <Button variant="ghost" onClick={back} disabled={step === 0}>Back</Button>
            <Button onClick={next} disabled={busy}>{busy ? "…" : step === 4 ? "Send" : "Next"}</Button>
          </div>
        </Card>
        {!wide && step === 3 && <div className="a-fade mt-6">{letter}</div>}
        <div className="mt-4">{sendErr && <p role="alert" className="text-sm font-medium text-red-700">{sendErr}</p>}</div>
      </div>

      {wide && (
        <aside className="sticky top-4 self-start text-center">
          {step === 3 ? letter : <GiftArt design={f.design} className="a-float mx-auto h-48 w-48 drop-shadow-lg" />}
        </aside>
      )}
    </div>
  );
}
