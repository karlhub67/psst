import { useState, type FormEvent } from "react";
import PageBar from "../components/PageBar";
import { Button, ButtonLink, Card, Notice, TextField, Toggle } from "../components/ui";
import { api, refreshMe } from "../lib/api";
import { Link, navigate, safeNext, useSearch } from "../lib/router";
import { cleanUsername, nicknameError, usernameError, validSocialUrl } from "../lib/validate";

/** Where to go after logging in or registering: the page the person came from (like the button they tapped on a gift). */
function useAfterLogin() {
  const q = new URLSearchParams(useSearch());
  const next = safeNext(q.get("next"));
  const inApp = q.get("app") === "1";
  const keep = q.get("next") ? `?next=${encodeURIComponent(next)}${inApp ? "&app=1" : ""}` : "";
  return { next, keep, go: () => navigate(next, { replace: true, inApp }) };
}

export default function Auth({ mode }: { mode: "login" | "register" }) {
  const { keep, next } = useAfterLogin();
  return (
    <>
    <PageBar to={next === "/" ? "/" : undefined} />
    <div className="mx-auto max-w-lg px-4 py-4">
      <div role="tablist" aria-label="Account" className="mb-4 grid grid-cols-2 rounded-full bg-blush-100 p-1 text-center text-sm font-semibold">
        <Link to={`/login${keep}`} role="tab" aria-selected={mode === "login"} className={`rounded-full py-2.5 ${mode === "login" ? "bg-white text-blush-700 shadow" : ""}`}>Log In</Link>
        <Link to={`/register${keep}`} role="tab" aria-selected={mode === "register"} className={`rounded-full py-2.5 ${mode === "register" ? "bg-white text-blush-700 shadow" : ""}`}>Sign Up</Link>
      </div>
      {mode === "login" ? <Login /> : <Register />}
    </div>
    </>
  );
}

function Login() {
  const after = useAfterLogin();
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  const [recover, setRecover] = useState(false);
  const [newCode, setNewCode] = useState("");
  const [ticket, setTicket] = useState(""); // set when the account needs a second step: a code that was emailed
  const verify = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const code = String(new FormData(e.currentTarget).get("code") ?? "").trim();
    if (!/^\d{6}$/.test(code)) return setErr("Enter the 6-digit code.");
    setBusy(true); setErr("");
    try {
      await api("/api/auth/owner/verify", { method: "POST", body: { ticket, code } });
      await refreshMe();
      after.go();
    } catch (x) { setErr(x instanceof Error ? x.message : "Something went wrong."); }
    finally { setBusy(false); }
  };
  const submit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const d = new FormData(e.currentTarget);
    const u = String(d.get("u") ?? "").trim();
    const p = String(d.get("p") ?? "");
    if (!u || !p) return setErr(recover ? "Fill in every box." : "Enter your username and password.");
    setBusy(true); setErr("");
    try {
      if (recover) {
        const r = await api<{ recoveryCode: string }>("/api/auth/recover", { method: "POST", body: { username: u, code: String(d.get("c") ?? ""), password: p } });
        setNewCode(r.recoveryCode);
      } else {
        const r = await api<{ needCode?: boolean; ticket?: string }>("/api/auth/login", { method: "POST", body: { username: u, password: p } });
        if (r.needCode && r.ticket) { setTicket(r.ticket); return; }
      }
      await refreshMe();
      if (!recover) after.go();
    } catch (x) { setErr(x instanceof Error ? x.message : "Something went wrong."); }
    finally { setBusy(false); }
  };
  if (ticket)
    return (
      <Card>
        <h1 className="font-display text-3xl text-blush-700">Check your email</h1>
        <p className="mt-2 text-sm text-ink/70">Enter the 6-digit code we just sent you. It works for 10 minutes.</p>
        <form onSubmit={verify} className="mt-5 space-y-4" noValidate>
          <TextField label="Verification code" name="code" inputMode="numeric" autoComplete="one-time-code" maxLength={6} error={err} />
          <Button type="submit" className="w-full" disabled={busy}>{busy ? "Please wait…" : "Verify"}</Button>
        </form>
        <p className="mt-4 text-sm"><button type="button" onClick={() => { setTicket(""); setErr(""); }} className="font-semibold text-blush-700 underline">Back to log in</button></p>
      </Card>
    );
  if (newCode)
    return (
      <Card>
        <h1 className="font-display text-3xl text-blush-700">Password changed</h1>
        <p className="mt-2 text-sm">Your <strong>new</strong> recovery code. Shown once. Save it.</p>
        <p className="my-4 rounded-2xl bg-lilac-100 p-4 text-center font-mono text-lg tracking-wider">{newCode}</p>
        <ButtonLink to={after.next} className="w-full">Continue</ButtonLink>
      </Card>
    );
  return (
    <Card>
      <h1 className="font-display text-3xl text-blush-700">{recover ? "Use your recovery code" : "Welcome back"}</h1>
      {recover && <p className="text-sm text-ink/70">Pick a new password.</p>}
      <form onSubmit={submit} className="mt-5 space-y-4" noValidate>
        <TextField label="Username" name="u" autoComplete="username" />
        {recover && <TextField label="Recovery code" name="c" autoComplete="off" placeholder="XXXX-XXXX-XXXX-XXXX" />}
        <TextField label={recover ? "New password (10+ characters)" : "Password"} name="p" type="password" autoComplete={recover ? "new-password" : "current-password"} error={err} />
        <Button type="submit" className="w-full" disabled={busy}>{busy ? "Please wait…" : recover ? "Reset password" : "Log In"}</Button>
      </form>
      <p className="mt-4 text-sm">
        <button type="button" onClick={() => { setRecover(!recover); setErr(""); }} className="font-semibold text-blush-700 underline">{recover ? "Back to log in" : "Lost your password? Use your recovery code"}</button>
        {" · "}<Link to={`/register${after.keep}`} className="font-semibold text-blush-700 underline">Create an account</Link>
      </p>
    </Card>
  );
}

function Register() {
  const after = useAfterLogin();
  const [f, setF] = useState({ username: "", displayName: "", password: "", facebook: "", instagram: "", tiktok: "", age: false, showLinks: true });
  const [errs, setErrs] = useState<Record<string, string>>({});
  const [done, setDone] = useState("");
  const [busy, setBusy] = useState(false);
  const set = (k: keyof typeof f, v: string | boolean) => setF((p) => ({ ...p, [k]: v }));

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    const x: Record<string, string> = {};
    const ue = usernameError(f.username); if (ue) x.username = ue;
    const ne = nicknameError(f.displayName); if (ne) x.displayName = ne;
    if (f.password.length < 10) x.password = "Use at least 10 characters.";
    if (!validSocialUrl(f.facebook, "facebook")) x.facebook = "Use an https://facebook.com link.";
    if (!validSocialUrl(f.instagram, "instagram")) x.instagram = "Use an https://instagram.com link.";
    if (!validSocialUrl(f.tiktok, "tiktok")) x.tiktok = "Use an https://tiktok.com link.";
    if (!f.age) x.age = "You must confirm you are 18 or older.";
    setErrs(x);
    if (Object.keys(x).length) return;
    setBusy(true);
    try {
      const r = await api<{ recoveryCode: string }>("/api/auth/register", { method: "POST", body: { username: f.username, displayName: f.displayName, password: f.password, facebook: f.facebook, instagram: f.instagram, tiktok: f.tiktok, showLinks: f.showLinks, age: f.age } });
      await refreshMe();
      setDone(r.recoveryCode);
    } catch (err) { setErrs({ form: err instanceof Error ? err.message : "Something went wrong." }); }
    finally { setBusy(false); }
  };

  if (done)
    return (
      <Card>
        <h1 className="font-display text-3xl text-blush-700">Save your recovery code</h1>
        <p className="mt-2 text-sm">No email recovery. This code is shown once.</p>
        <p className="my-4 rounded-2xl bg-lilac-100 p-4 text-center font-mono text-lg tracking-wider" aria-label="Your recovery code">{done}</p>
        <Notice tone="warn">Screenshot it or write it down.</Notice>
        <div className="mt-4"><Button className="w-full" onClick={after.go}>I saved it</Button></div>
      </Card>
    );

  return (
    <Card>
      <h1 className="font-display text-3xl text-blush-700">Create your account</h1>
      
      <form onSubmit={submit} className="mt-5 space-y-4" noValidate>
        <TextField label="Username" value={f.username} onChange={(e) => set("username", cleanUsername(e.target.value))} error={errs.username} autoComplete="username" maxLength={20} autoCapitalize="none" spellCheck={false} hint="8-20 · a-z 0-9 · only yours" />
        <TextField label="Nickname" value={f.displayName} onChange={(e) => set("displayName", e.target.value)} error={errs.displayName} maxLength={20} hint="8-20 characters" />
        <TextField label="Password" type="password" value={f.password} onChange={(e) => set("password", e.target.value)} error={errs.password} autoComplete="new-password" hint="10+ characters" />
        <fieldset className="space-y-3 rounded-2xl border border-blush-100 p-4">
          <legend className="px-1 text-sm font-semibold">Social profiles <span className="font-normal text-ink/70">(optional)</span></legend>
                    <TextField label="Facebook profile URL" optional value={f.facebook} onChange={(e) => set("facebook", e.target.value)} error={errs.facebook} inputMode="url" placeholder="https://facebook.com/…" />
          <TextField label="Instagram profile URL" optional value={f.instagram} onChange={(e) => set("instagram", e.target.value)} error={errs.instagram} inputMode="url" placeholder="https://instagram.com/…" />
          <TextField label="TikTok profile URL" optional value={f.tiktok} onChange={(e) => set("tiktok", e.target.value)} error={errs.tiktok} inputMode="url" placeholder="https://tiktok.com/@…" />
          <Toggle label="Show these links on my profile" checked={f.showLinks} onChange={(v) => set("showLinks", v)} />
        </fieldset>
        <div>
          <label className="flex items-start gap-3 text-sm">
            <input type="checkbox" checked={f.age} onChange={(e) => set("age", e.target.checked)} className="mt-1 h-5 w-5 accent-blush-500" />
            <span>I'm 18+ and agree to the Terms (see Settings).</span>
          </label>
          {errs.age && <p role="alert" className="mt-1 text-xs font-medium text-red-700">{errs.age}</p>}
        </div>
        {errs.form && <p role="alert" className="text-sm font-medium text-red-700">{errs.form}</p>}
        <Button type="submit" className="w-full" disabled={busy}>{busy ? "Creating…" : "Create Account"}</Button>
      </form>
      <p className="mt-4 text-sm">Already have an account? <Link to={`/login${after.keep}`} className="font-semibold text-blush-700 underline">Log in</Link></p>
    </Card>
  );
}
