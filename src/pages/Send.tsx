import { useState } from "react";
import { GiftArt, designs, designName, type DesignId } from "../components/gifts";
import { LockIcon } from "../components/icons";
import { Button, ButtonLink, Card, Notice, SelectField, TextArea, TextField, Toggle } from "../components/ui";
import { categories } from "../lib/sample";
import { api } from "../lib/api";
import { Link } from "../lib/router";
import { tokenize, validSocialUrl } from "../lib/validate";

type Delivery = "link" | "user" | "search";
type Form = {
  name: string; birthday: string; facebook: string; instagram: string; tiktok: string;
  hobbies: string; description: string;
  title: string; category: string; hint: string; message: string;
  design: DesignId; delivery: Delivery; username: string; agree: boolean;
  pwType: string; pwHint: string; pwAnswer: string; // optional card password
};
const empty: Form = {
  name: "", birthday: "", facebook: "", instagram: "", tiktok: "", hobbies: "", description: "",
  title: "", category: categories[0], hint: "", message: "", design: "pink-box", delivery: "link", username: "", agree: false,
  pwType: "", pwHint: "", pwAnswer: "",
};
const stepNames = ["Recipient", "Details", "Message", "Gift", "Preview"];
const MAX_MSG = 1500;

function validate(step: number, f: Form, usePw: boolean): Record<string, string> {
  const e: Record<string, string> = {};
  if (step === 0) {
    if (!f.name.trim()) e.name = "Enter the recipient's name.";
    if (!validSocialUrl(f.facebook, "facebook")) e.facebook = "Use an https://facebook.com link.";
    if (!validSocialUrl(f.instagram, "instagram")) e.instagram = "Use an https://instagram.com link.";
    if (!validSocialUrl(f.tiktok, "tiktok")) e.tiktok = "Use an https://tiktok.com link.";
  }
  if (step === 2) {
    if (!f.message.trim()) e.message = "Write your message.";
    if (f.message.length > MAX_MSG) e.message = `Keep it under ${MAX_MSG} characters.`;
    if (usePw) {
      if (!f.pwType.trim()) e.pwType = "Say what kind of password it is.";
      if (!f.pwHint.trim()) e.pwHint = "Add a hint so they can work it out.";
      if (!/[\p{L}\p{N}]/u.test(f.pwAnswer)) e.pwAnswer = "The answer needs at least one letter or number.";
    }
  }
  if (step === 4) {
    if (f.delivery === "user" && !/^[a-zA-Z0-9_]{3,20}$/.test(f.username)) e.username = "Enter their Psst! username.";
    if (f.delivery === "search" && tokenize(f.description + " " + f.hobbies + " " + f.name).filter((t) => t.length >= 3).length === 0)
      e.delivery = "Searchable gifts need at least one keyword of 3+ letters in the name, hobbies, or description.";
    if (!f.agree) e.agree = "Please confirm your message follows the guidelines.";
  }
  return e;
}

export default function Send() {
  const [step, setStep] = useState(0);
  const [f, setF] = useState<Form>(empty);
  const [errs, setErrs] = useState<Record<string, string>>({});
  const [done, setDone] = useState<null | { recipientPath: string | null; senderPath: string; claimCode: string | null }>(null);
  const [busy, setBusy] = useState(false);
  const [sendErr, setSendErr] = useState("");
  const [usePw, setUsePw] = useState(false);
  const set = <K extends keyof Form>(k: K, v: Form[K]) => setF((p) => ({ ...p, [k]: v }));

  const next = async () => {
    const e = validate(step, f, usePw);
    setErrs(e);
    if (Object.keys(e).length) return;
    if (step !== 4) { setStep(step + 1); return; }
    setBusy(true); setSendErr("");
    try {
      const { pwType, pwHint, pwAnswer, ...rest } = f;
      setDone(await api("/api/gifts", { method: "POST", body: usePw ? { ...rest, pwType, pwHint, pwAnswer } : rest }));
    } catch (x) { setSendErr(x instanceof Error ? x.message : "Something went wrong."); }
    finally { setBusy(false); }
  };
  const back = () => { setErrs({}); setStep(Math.max(0, step - 1)); };

  if (done) {
    const full = (p: string) => window.location.origin + p;
    const copy = (t: string) => { void navigator.clipboard?.writeText(t).catch(() => undefined); };
    const rows: { label: string; value: string; note: string }[] = [];
    if (done.recipientPath) rows.push({ label: "Link for the recipient", value: full(done.recipientPath), note: "Share this with them. Anyone with it can open the gift." });
    rows.push({ label: "Your private link (to see replies)", value: full(done.senderPath), note: "Save this. It's the only way to read replies if you're not logged in. We can't recover it." });
    if (done.claimCode) rows.push({ label: "Claim code", value: done.claimCode, note: "Tell the recipient this code. They need it to open a gift they find by searching." });
    return (
      <div className="mx-auto max-w-lg px-4 py-12 text-center">
        <Card>
          <GiftArt design={f.design} className="a-float mx-auto h-40 w-40" />
          <h1 className="mt-2 font-display text-3xl text-blush-700">Your gift is wrapped!</h1>
          {!done.recipientPath && <p className="mt-2 text-sm text-ink/75">It was delivered to their Psst! inbox.</p>}
          {usePw && <p className="mt-2 text-sm text-ink/75">Remember to tell them the answer to the password hint. We can't show it again.</p>}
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
            <ButtonLink to={done.senderPath}>Open my private page</ButtonLink>
            <Button variant="outline" onClick={() => { setF(empty); setUsePw(false); setStep(0); setDone(null); }}>Wrap another</Button>
          </div>
        </Card>
      </div>
    );
  }

  return (
    <div className="mx-auto grid max-w-5xl gap-8 px-4 py-8 md:grid-cols-[1fr_16rem]">
      <div>
        <h1 className="font-display text-3xl text-blush-700">Send a Secret Gift</h1>
        <p className="text-sm text-ink/70">Someone might have a surprise waiting for them…</p>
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
              <h2 className="font-display text-2xl">1. Who is this for?</h2>
              <TextField label="Recipient's name" value={f.name} onChange={(e) => set("name", e.target.value)} error={errs.name} placeholder="e.g. Maria Santos" maxLength={80} required />
              <TextField label="Recipient's birthday" optional type="date" value={f.birthday} onChange={(e) => set("birthday", e.target.value)} />
              <TextField label="Facebook profile link" optional value={f.facebook} onChange={(e) => set("facebook", e.target.value)} error={errs.facebook} inputMode="url" placeholder="https://facebook.com/…" />
              <TextField label="Instagram profile link" optional value={f.instagram} onChange={(e) => set("instagram", e.target.value)} error={errs.instagram} inputMode="url" placeholder="https://instagram.com/…" />
              <TextField label="TikTok profile link" optional value={f.tiktok} onChange={(e) => set("tiktok", e.target.value)} error={errs.tiktok} inputMode="url" placeholder="https://tiktok.com/@…" />
            </>)}
            {step === 1 && (<>
              <h2 className="font-display text-2xl">2. Tell us a little about them</h2>
              <TextField label="Hobbies / interests" optional value={f.hobbies} onChange={(e) => set("hobbies", e.target.value)} placeholder="e.g. Music, basketball, anime" maxLength={120} />
              <TextField label="Other description / search keywords" optional value={f.description} onChange={(e) => set("description", e.target.value)} placeholder="e.g. BSIT, Section 1A, Nickname" maxLength={120}
                hint="Only used for private matching if you choose searchable delivery. The full description is never shown publicly." />
            </>)}
            {step === 2 && (<>
              <h2 className="font-display text-2xl">3. Your message</h2>
              <TextField label="Short title" optional value={f.title} onChange={(e) => set("title", e.target.value)} maxLength={60} />
              <SelectField label="Category" optional value={f.category} onChange={(e) => set("category", e.target.value)}>
                {categories.map((c) => <option key={c}>{c}</option>)}
              </SelectField>
              <TextArea label="Your confession or message" value={f.message} onChange={(e) => set("message", e.target.value)} error={errs.message} maxLength={MAX_MSG + 200}
                hint={`${f.message.length}/${MAX_MSG} characters`} placeholder="Write from the heart…" />
              <TextField label="Anonymous hint" optional value={f.hint} onChange={(e) => set("hint", e.target.value)} maxLength={120} placeholder="e.g. We sit near each other in class" />
              <div className="rounded-2xl border-2 border-blush-100 p-3">
                <Toggle label="Protect this card with a password (optional)" checked={usePw} onChange={setUsePw}
                  hint="They'll need to answer before the card opens. After 5 wrong tries it locks for them." />
                {usePw && (
                  <div className="mt-3 space-y-3">
                    <TextField label="Password type" value={f.pwType} onChange={(e) => set("pwType", e.target.value)} error={errs.pwType} maxLength={40} placeholder='e.g. "Your birthday!" or "Hobbies"' />
                    <TextField label="Hint" value={f.pwHint} onChange={(e) => set("pwHint", e.target.value)} error={errs.pwHint} maxLength={120} placeholder="e.g. You always do this every morning" />
                    <TextField label="Answer" value={f.pwAnswer} onChange={(e) => set("pwAnswer", e.target.value)} error={errs.pwAnswer} maxLength={80} autoComplete="off"
                      hint="Capitals, spaces and punctuation don't matter. Dates match in any format (January 9 2000 = 01/09/2000). The answer is never stored or shown, only a scrambled version." />
                  </div>
                )}
              </div>
            </>)}
            {step === 3 && (<>
              <h2 className="font-display text-2xl">4. Choose a gift design</h2>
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
            {step === 4 && (<>
              <h2 className="font-display text-2xl">5. Preview and delivery</h2>
              <div className="rounded-2xl bg-blush-50 p-4 text-center">
                <GiftArt design={f.design} className="mx-auto h-24 w-24" />
                <p className="text-xs text-ink/60">{designName(f.design)} for <strong>{f.name || "…"}</strong> · {f.category}</p>
                {f.title && <p className="mt-1 font-display text-lg">{f.title}</p>}
                <p className="mt-2 whitespace-pre-wrap font-script text-sm">{f.message.slice(0, 220)}{f.message.length > 220 ? "…" : ""}</p>
                {f.hint && <p className="mt-2 text-xs italic text-ink/70">Hint: {f.hint}</p>}
                {usePw && <p className="mt-2 inline-flex items-center gap-1 text-xs font-medium text-blush-700"><LockIcon className="h-4 w-4" /> Password: {f.pwType}</p>}
              </div>
              <fieldset className="space-y-2">
                <legend className="text-sm font-semibold">How should it be delivered?</legend>
                {([
                  ["link", "Private gift link (default)", "You get a link to share manually. Only people with the link can open it."],
                  ["user", "A registered Psst! user", "Deliver it straight into their inbox."],
                  ["search", "Searchable mystery gift (opt-in)", "They can discover a generic gift card by searching your keywords, but still need a link, claim code, or account to open it."],
                ] as [Delivery, string, string][]).map(([v, t, d]) => (
                  <label key={v} className={`flex cursor-pointer gap-3 rounded-2xl border-2 p-3 ${f.delivery === v ? "border-blush-500 bg-blush-50" : "border-blush-100"}`}>
                    <input type="radio" name="delivery" checked={f.delivery === v} onChange={() => set("delivery", v)} className="mt-1 h-5 w-5 accent-blush-500" />
                    <span><span className="block text-sm font-semibold">{t}</span><span className="block text-xs text-ink/70">{d}</span></span>
                  </label>
                ))}
                {errs.delivery && <p role="alert" className="text-xs font-medium text-red-700">{errs.delivery}</p>}
              </fieldset>
              {f.delivery === "user" && <TextField label="Their Psst! username" value={f.username} onChange={(e) => set("username", e.target.value)} error={errs.username} />}
              <div>
                <label className="flex items-start gap-3 text-sm">
                  <input type="checkbox" checked={f.agree} onChange={(e) => set("agree", e.target.checked)} className="mt-1 h-5 w-5 accent-blush-500" />
                  <span>This message follows the <Link to="/guidelines" className="underline">Community Guidelines</Link>. It has no threats, harassment, or other harmful content.</span>
                </label>
                {errs.agree && <p role="alert" className="mt-1 text-xs font-medium text-red-700">{errs.agree}</p>}
              </div>
            </>)}
          </div>
          <div className="mt-6 flex justify-between gap-3">
            <Button variant="ghost" onClick={back} disabled={step === 0}>Back</Button>
            <Button onClick={next} disabled={busy}>{busy ? "Wrapping…" : step === 4 ? "Wrap my gift" : "Next →"}</Button>
          </div>
        </Card>
        <div className="mt-4 space-y-3">{sendErr && <p role="alert" className="text-sm font-medium text-red-700">{sendErr}</p>}<Notice>Messages are encrypted on the server. Never include threats or private details about someone.</Notice></div>
      </div>

      <aside className="hidden text-center md:block" aria-hidden="true">
        <GiftArt design={f.design} className="a-float mx-auto h-48 w-48 drop-shadow-lg" />
        <p className="mt-3 font-script text-ink/70">Shhh… it's a secret!</p>
      </aside>
    </div>
  );
}
