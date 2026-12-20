import { useEffect, useMemo, useState, useSyncExternalStore, type ReactNode } from "react";
import { GiftArt, designs, designKind, designName, type DesignId } from "../components/gifts";
import QrArt from "../components/QrArt";
import UltimateEditor from "../components/UltimateEditor";
import GiftStage from "../components/GiftStage";
import LetterWithSong from "../components/Letter";
import { GiftIcon, GlobeIcon, LinkIcon, LockIcon, UserTagIcon } from "../components/icons";
import SongSection, { clipOf, emptySong, type SongFields } from "../components/SongSection";
import { Button, ButtonLink, Card, SelectField, TextArea, TextField, Toggle } from "../components/ui";
import { categories } from "../lib/sample";
import { api } from "../lib/api";
import { clearDraft, loadDraft, saveDraft, type DraftKind } from "../lib/draft";
import { localSrc, ultimateItems } from "../lib/giftItems";
import { discardUpload } from "../lib/media";
import { songError, tokenize, validSocialUrl } from "../lib/validate";
import { isUploading, newPage, pagesError, restorePages, toPayload, toSavedPages, toViewPages, type DraftPage, type UltimateExtra } from "../lib/ultimate";

type Delivery = "link" | "user" | "search";
type Form = {
  name: string; birthday: string; facebook: string; instagram: string; tiktok: string;
  hobbies: string; description: string;
  title: string; category: string; hint: string; message: string;
  design: DesignId; delivery: Delivery; username: string; agree: boolean;
  pwType: string; pwHint: string; pwAnswer: string; // optional card password
} & SongFields; // optional song, for every gift and card design
const empty: Form = {
  name: "", birthday: "", facebook: "", instagram: "", tiktok: "", hobbies: "", description: "",
  title: "", category: categories[0], hint: "", message: "", design: "pink-box", delivery: "link", username: "", agree: false,
  pwType: "", pwHint: "", pwAnswer: "",
  ...emptySong,
};
const stepNames = ["Recipient", "Details", "Gift", "Message", "Send"];
const MAX_MSG = 1500;

function validate(step: number, f: Form, pwOn: boolean, ultimate: boolean, pages: DraftPage[]): Record<string, string> {
  const e: Record<string, string> = {};
  if (step === 0) {
    if (!f.name.trim()) e.name = "Enter the recipient's name.";
    if (!validSocialUrl(f.facebook, "facebook")) e.facebook = "Use an https://facebook.com link.";
    if (!validSocialUrl(f.instagram, "instagram")) e.instagram = "Use an https://instagram.com link.";
    if (!validSocialUrl(f.tiktok, "tiktok")) e.tiktok = "Use an https://tiktok.com link.";
  }
  if (step === 3) {
    const se = songError(f.songUrl, f.songStart, f.songEnd);
    if (se) e.song = se;
    if (ultimate) {
      const pe = pagesError(pages);
      if (pe) e.pages = pe;
    } else {
      if (!f.message.trim()) e.message = "Write your message.";
      if (f.message.length > MAX_MSG) e.message = `Keep it under ${MAX_MSG} characters.`;
    }
  }
  if (step === 4) {
    // Public gifts always need a password (anyone can find them). Private and link-only gifts can have one if the sender wants.
    if (pwOn) {
      if (!f.pwType.trim()) e.pwType = "Say what kind of password it is.";
      if (!f.pwHint.trim()) e.pwHint = "Add a hint so they can work it out.";
      if (!/[\p{L}\p{N}]/u.test(f.pwAnswer)) e.pwAnswer = "The answer needs at least one letter or number.";
    }
    if (f.delivery === "user" && !/^[a-z0-9_]{3,20}$/.test(f.username)) e.username = "Enter their exact username.";
    if (f.delivery === "search" && tokenize(f.description + " " + f.hobbies + " " + f.name).filter((t) => t.length >= 3).length === 0)
      e.delivery = "Add a 3+ letter keyword (name, hobbies or description).";
    if (!f.agree) e.agree = "Please confirm.";
  }
  return e;
}

const wideQuery = "(min-width: 768px)";
const useWide = () => useSyncExternalStore((cb) => { const m = window.matchMedia(wideQuery); m.addEventListener("change", cb); return () => m.removeEventListener("change", cb); }, () => window.matchMedia(wideQuery).matches, () => false);

export default function Send({ ultimate = false }: { ultimate?: boolean }) {
  // A half-written gift comes back where you left it (kept on this device; the password answer is never saved).
  // An Ultimate Gift has its own draft too: its words and settings are kept here, and its photos, videos and voice notes in this browser's storage (see draftMedia.ts).
  const kind: DraftKind = ultimate ? "ultimate" : "gift";
  const [saved] = useState(() => loadDraft<Partial<Form>, UltimateExtra>(kind));
  const [restored, setRestored] = useState(!!saved);
  const [step, setStep] = useState(() => (saved && saved.step >= 0 && saved.step <= 4 ? saved.step : 0));
  const [f, setF] = useState<Form>(() => ({ ...empty, ...(saved?.f ?? {}), pwAnswer: "", agree: false, delivery: (["link", "user", "search"] as Delivery[]).includes(saved?.f?.delivery as Delivery) ? (saved?.f?.delivery as Delivery) : "link" }));
  const [errs, setErrs] = useState<Record<string, string>>({});
  const [done, setDone] = useState<null | { recipientPath: string | null; senderPath: string }>(null);
  const [pages, setPages] = useState<DraftPage[]>(() => [newPage(0), newPage(1)]);
  const [preview, setPreview] = useState(false);
  const [coverTheme, setCoverTheme] = useState(() => (typeof saved?.x?.coverTheme === "number" ? saved.x.coverTheme : 0)); // Ultimate Gift: the first page's title and words are the gift's title and message
  const [end, setEnd] = useState(() => ({ title: String(saved?.x?.end?.title ?? "").slice(0, 60), text: String(saved?.x?.end?.text ?? "").slice(0, 200), theme: typeof saved?.x?.end?.theme === "number" ? saved.x.end.theme : 3 })); // Ultimate Gift: the last page
  const [loaded, setLoaded] = useState(!(ultimate && saved?.x)); // false while a saved Ultimate Gift's files are coming back from this browser's storage
  const [lost, setLost] = useState(0);
  useEffect(() => {
    if (!ultimate || !saved?.x) return;
    let off = false;
    void restorePages(saved.x.pages).then((r) => { if (off) return; setPages(r.pages); setLost(r.lost); setLoaded(true); });
    return () => { off = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const [busy, setBusy] = useState(false);
  const [sendErr, setSendErr] = useState("");
  const [usePw, setUsePw] = useState(() => !!saved?.usePw);
  const pwOn = f.delivery === "search" || usePw;
  useEffect(() => {
    if (done || !loaded) return;
    const { pwAnswer: _a, agree: _g, ...keep } = f;
    const blank = !Object.entries(keep).some(([k, v]) => typeof v === "string" && v.trim() && v !== (empty as Record<string, unknown>)[k]);
    const pagesBlank = !ultimate || pages.every((p) => !p.text.trim() && p.media.length === 0);
    if (blank && pagesBlank && step === 0) clearDraft(kind);
    else saveDraft(keep, step, usePw, kind, ultimate ? ({ pages: toSavedPages(pages), coverTheme, end } satisfies UltimateExtra) : undefined);
  }, [f, step, usePw, done, ultimate, kind, loaded, pages, coverTheme, end]);
  const startOver = () => {
    if (ultimate) pages.forEach((p) => p.media.forEach((m) => { URL.revokeObjectURL(m.url); if (m.id) void discardUpload(m.id); }));
    clearDraft(kind); setPages([newPage(0), newPage(1)]); setCoverTheme(0); setEnd({ title: "", text: "", theme: 3 }); setLost(0); setF(empty); setUsePw(false); setStep(0); setErrs({}); setRestored(false);
  };
  const set = <K extends keyof Form>(k: K, v: Form[K]) => setF((p) => ({ ...p, [k]: v }));
  const wide = useWide();
  const clip = clipOf(f);
  const letter = ultimate ? null : <LetterWithSong preview data={{ title: f.title, message: f.message, hint: f.hint, category: f.category }} song={clip} />;

  // What the preview's gift box holds: fixed when the preview opens (the editor is behind it, so nothing changes meanwhile).
  const previewItems = useMemo(
    () => (preview ? ultimateItems({ title: f.title, message: f.message, hint: f.hint, category: f.category, song: clip, pages: toViewPages(pages), end }, localSrc) : null),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [preview]);

  const next = async () => {
    const e = validate(step, f, pwOn, ultimate, pages);
    setErrs(e);
    if (Object.keys(e).length) return;
    if (step !== 4) { setStep(step + 1); return; }
    setBusy(true); setSendErr("");
    try {
      const { pwType, pwHint, pwAnswer, songUrl: _u, songStart: _s, songEnd: _e, songTitle: _t, songCover: _c, ...rest } = f;
      const song = clip ?? undefined;
      setDone(await api("/api/gifts", { method: "POST", body: { ...rest, ...(ultimate ? { kind: "ultimate", pages: toPayload(pages), cover: { theme: coverTheme }, end: { title: end.title.trim(), text: end.text.trim(), theme: end.theme } } : {}), ...(pwOn ? { pwType, pwHint, pwAnswer } : {}), ...(song ? { song } : {}) } }));
      clearDraft(kind);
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
    return (
      <div className="mx-auto max-w-lg px-4 py-12 text-center">
        <Card>
          <GiftArt design={f.design} className="a-float mx-auto h-40 w-40" />
          <h1 className="mt-2 font-display text-3xl text-blush-700">Wrapped!</h1>
          {!done.recipientPath && <p className="mt-2 text-sm text-ink/75">Sent to their inbox.</p>}
          {pwOn && <p className="mt-2 text-sm text-ink/75">Tell them the password answer.</p>}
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
          {done.recipientPath && (
            <div className="mt-5 rounded-2xl bg-blush-50 p-3">
              <p className="mb-2 text-sm font-semibold">QR code</p>
              <QrArt link={full(done.recipientPath)} defaultStyle={designKind(f.design) === "box" ? "gift" : "card"} />
              {pwOn && <p className="mt-2 text-xs text-ink/70">Whoever scans it still needs the password.</p>}
            </div>
          )}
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
        <h1 className="flex items-center gap-2 font-display text-3xl text-blush-700"><GiftIcon className="h-8 w-8" />{ultimate ? "Ultimate Gift" : "Send a secret"}</h1>
        {restored && (
          <div role="status" className="a-slide mt-3 flex items-center justify-between gap-3 rounded-2xl bg-lilac-100 px-4 py-2 text-sm">
            <span>Draft restored{lost > 0 ? `. ${lost} ${lost === 1 ? "file" : "files"} couldn't be brought back, so add ${lost === 1 ? "it" : "them"} again.` : ""}</span>
            <button type="button" onClick={startOver} className="font-semibold text-blush-700 underline">Start over</button>
          </div>
        )}
        <ol className="mt-5 flex justify-between gap-1" aria-label="Progress">
          {stepNames.map((s, i) => (
            <li key={s} aria-current={i === step ? "step" : undefined} className="flex flex-1 flex-col items-center gap-1 text-center text-xs">
              <span className={`grid h-8 w-8 place-items-center rounded-full border-2 font-bold ${i <= step ? "border-blush-700 bg-blush-700 text-white" : "border-blush-300 bg-white text-blush-700"}`}>{i + 1}</span>
              <span className={i === step ? "font-semibold" : "text-ink/70"}>{s}</span>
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
              <h2 className="font-display text-2xl">{ultimate ? "Your pages" : "Your message"}</h2>
              {!ultimate && <TextField label="Title" optional value={f.title} onChange={(e) => set("title", e.target.value)} maxLength={60} />}
              <SelectField label="Category" optional value={f.category} onChange={(e) => set("category", e.target.value)}>
                {categories.map((c) => <option key={c}>{c}</option>)}
              </SelectField>
              {ultimate ? (<>
                <TextField label="Clue" optional value={f.hint} onChange={(e) => set("hint", e.target.value)} maxLength={120} placeholder="e.g. We sit near each other in class" />
                <UltimateEditor pages={pages} setPages={setPages} error={errs.pages}
                  cover={{ title: f.title, text: f.message, theme: coverTheme }} setCover={(c) => { set("title", c.title); set("message", c.text); setCoverTheme(c.theme); }}
                  end={end} setEnd={setEnd} />
                <SongSection value={f} onChange={(patch) => setF((p) => ({ ...p, ...patch }))} error={errs.song} />
                <Button variant="outline" className="w-full" onClick={() => setPreview(true)} disabled={pages.every((p) => !p.text.trim() && p.media.length === 0)}>Preview it</Button>
              </>) : (<>
              <TextArea label="Message" value={f.message} onChange={(e) => set("message", e.target.value)} error={errs.message} maxLength={MAX_MSG + 200}
                hint={`${f.message.length}/${MAX_MSG} characters`} placeholder="Write from the heart…" />
              <TextField label="Clue" optional value={f.hint} onChange={(e) => set("hint", e.target.value)} maxLength={120} placeholder="e.g. We sit near each other in class" />
              <SongSection value={f} onChange={(patch) => setF((p) => ({ ...p, ...patch }))} error={errs.song} />
              </>)}
            </>)}
            {step === 4 && (<>
              <h2 className="font-display text-2xl">Send</h2>
              <div className="rounded-2xl bg-blush-50 p-4 text-center">
                <GiftArt design={f.design} className="mx-auto h-24 w-24" />
                <p className="text-xs text-ink/70">{designName(f.design)} for <strong>{f.name || "…"}</strong> · {f.category}</p>
                {f.title && <p className="mt-1 font-display text-lg">{f.title}</p>}
                {ultimate
                  ? <p className="mt-2 text-sm text-ink/80">{pages.length} pages · {(() => { const n = pages.reduce((c, p) => c + p.media.length, 0); return `${n} ${n === 1 ? "file" : "files"}`; })()}</p>
                  : <p className="mt-2 whitespace-pre-wrap font-script text-sm">{f.message.slice(0, 220)}{f.message.length > 220 ? "…" : ""}</p>}
                {f.hint && <p className="mt-2 text-xs italic text-ink/70">{f.hint}</p>}
                {pwOn && f.pwType && <p className="mt-2 inline-flex items-center gap-1 text-xs font-medium text-blush-700"><LockIcon className="h-4 w-4" /> Password: {f.pwType}</p>}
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
              <div className="rounded-2xl border-2 border-blush-100 p-3">
                {f.delivery === "search" ? (
                  <div>
                    <p className="flex items-center gap-1 text-sm font-semibold"><LockIcon className="h-4 w-4" />Password (required)</p>
                    <p className="mt-1 text-xs text-ink/70">Anyone can find a public gift, so only people who know the answer can open it.</p>
                  </div>
                ) : <Toggle label="Password" checked={usePw} onChange={setUsePw} hint="Optional. Not needed for private or link-only gifts." />}
                {pwOn && (
                  <div className="mt-3 space-y-3">
                    <TextField label="Type" value={f.pwType} onChange={(e) => set("pwType", e.target.value)} error={errs.pwType} maxLength={40} placeholder='e.g. "Your birthday!" or "Hobbies"' />
                    <TextField label="Hint" value={f.pwHint} onChange={(e) => set("pwHint", e.target.value)} error={errs.pwHint} maxLength={120} placeholder="e.g. You always do this every morning" />
                    <TextField label="Answer" name="gift_secret_answer" value={f.pwAnswer} onChange={(e) => set("pwAnswer", e.target.value)} error={errs.pwAnswer} maxLength={80} autoComplete="new-password" hint="Not case sensitive" />
                  </div>
                )}
              </div>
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
            <Button onClick={next} disabled={busy || (ultimate && step === 3 && isUploading(pages))}>{busy ? "…" : step === 4 ? "Send" : ultimate && step === 3 && isUploading(pages) ? "Uploading…" : "Next"}</Button>
          </div>
        </Card>
        {!wide && step === 3 && letter && <div className="a-fade mt-6">{letter}</div>}
        {preview && (
          <div className="fixed inset-0 z-[70]" style={{ background: "var(--color-cream)" }}>
            <GiftStage design={f.design} heading="Preview" song={clip} closeLabel="Back to editing" onClose={() => setPreview(false)} onStart={() => undefined} onFail={() => setPreview(false)}
              items={previewItems} />
          </div>
        )}
        <div className="mt-4">{sendErr && <p role="alert" className="text-sm font-medium text-red-700">{sendErr}</p>}</div>
      </div>

      {wide && (
        <aside className="sticky top-4 self-start text-center">
          {step === 3 && letter ? letter : <GiftArt design={f.design} className="a-float mx-auto h-48 w-48 drop-shadow-lg" />}
        </aside>
      )}
    </div>
  );
}
