import { useState, type FormEvent } from "react";
import { Button, ButtonLink, Card, Notice, TextField, Toggle } from "../components/ui";
import { Link, navigate } from "../lib/router";
import { validSocialUrl } from "../lib/validate";

export default function Auth({ mode }: { mode: "login" | "register" }) {
  return (
    <div className="mx-auto max-w-lg px-4 py-10">
      <div role="tablist" aria-label="Account" className="mb-4 grid grid-cols-2 rounded-full bg-blush-100 p-1 text-center text-sm font-semibold">
        <Link to="/login" role="tab" aria-selected={mode === "login"} className={`rounded-full py-2.5 ${mode === "login" ? "bg-white text-blush-700 shadow" : ""}`}>Log In</Link>
        <Link to="/register" role="tab" aria-selected={mode === "register"} className={`rounded-full py-2.5 ${mode === "register" ? "bg-white text-blush-700 shadow" : ""}`}>Sign Up</Link>
      </div>
      {mode === "login" ? <Login /> : <Register />}
    </div>
  );
}

function Login() {
  const [err, setErr] = useState("");
  const submit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const d = new FormData(e.currentTarget);
    if (!String(d.get("u")).trim() || !String(d.get("p"))) return setErr("Enter your username and password.");
    navigate("/inbox");
  };
  return (
    <Card>
      <h1 className="font-display text-3xl text-blush-700">Welcome back</h1>
      <p className="text-sm text-ink/70">Log in to see your inbox and conversations.</p>
      <form onSubmit={submit} className="mt-5 space-y-4" noValidate>
        <TextField label="Username" name="u" autoComplete="username" />
        <TextField label="Password" name="p" type="password" autoComplete="current-password" error={err} />
        <Button type="submit" className="w-full">Log In (preview)</Button>
      </form>
      <p className="mt-4 text-sm">Lost your password? Use your recovery code (available once accounts are live). <Link to="/register" className="font-semibold text-blush-700 underline">Create an account</Link></p>
    </Card>
  );
}

function Register() {
  const [f, setF] = useState({ username: "", displayName: "", password: "", facebook: "", instagram: "", tiktok: "", age: false, showLinks: true });
  const [errs, setErrs] = useState<Record<string, string>>({});
  const [done, setDone] = useState(false);
  const set = (k: keyof typeof f, v: string | boolean) => setF((p) => ({ ...p, [k]: v }));

  const submit = (e: FormEvent) => {
    e.preventDefault();
    const x: Record<string, string> = {};
    if (!/^[a-zA-Z0-9_]{3,20}$/.test(f.username)) x.username = "3-20 letters, numbers, or underscores.";
    if (!f.displayName.trim() || f.displayName.length > 40) x.displayName = "Enter a display name (up to 40 characters).";
    if (f.password.length < 10) x.password = "Use at least 10 characters.";
    if (!validSocialUrl(f.facebook, "facebook")) x.facebook = "Use an https://facebook.com link.";
    if (!validSocialUrl(f.instagram, "instagram")) x.instagram = "Use an https://instagram.com link.";
    if (!validSocialUrl(f.tiktok, "tiktok")) x.tiktok = "Use an https://tiktok.com link.";
    if (!f.age) x.age = "You must confirm you are 18 or older.";
    setErrs(x);
    if (!Object.keys(x).length) setDone(true);
  };

  if (done)
    return (
      <Card>
        <h1 className="font-display text-3xl text-blush-700">Save your recovery code</h1>
        <p className="mt-2 text-sm">There is no email recovery. Once accounts are live, a one-time recovery code will be shown here exactly once. If you lose both your password and your recovery code, you may lose access.</p>
        <p className="my-4 rounded-2xl bg-lilac-100 p-4 text-center font-mono text-lg tracking-wider" aria-label="Sample recovery code">DEMO-0000-0000-0000</p>
        <Notice tone="warn">Preview only. No account was created and this is not a real code.</Notice>
        <div className="mt-4"><ButtonLink to="/inbox" className="w-full">Continue to sample inbox</ButtonLink></div>
      </Card>
    );

  return (
    <Card>
      <h1 className="font-display text-3xl text-blush-700">Create your account</h1>
      <p className="text-sm text-ink/70">Make a little space for your secrets. Accounts are optional; guests can still send gifts.</p>
      <form onSubmit={submit} className="mt-5 space-y-4" noValidate>
        <TextField label="Username" value={f.username} onChange={(e) => set("username", e.target.value)} error={errs.username} autoComplete="username" />
        <TextField label="Display name" value={f.displayName} onChange={(e) => set("displayName", e.target.value)} error={errs.displayName} maxLength={40} />
        <TextField label="Password" type="password" value={f.password} onChange={(e) => set("password", e.target.value)} error={errs.password} autoComplete="new-password" hint="At least 10 characters." />
        <fieldset className="space-y-3 rounded-2xl border border-blush-100 p-4">
          <legend className="px-1 text-sm font-semibold">Social profiles <span className="font-normal text-ink/60">(optional)</span></legend>
          <p className="text-xs text-ink/70">Adding your social media profiles may help someone recognize the right person when sending you a confession. These links are for identification and display only; Psst! never messages or scrapes these accounts.</p>
          <TextField label="Facebook profile URL" optional value={f.facebook} onChange={(e) => set("facebook", e.target.value)} error={errs.facebook} inputMode="url" placeholder="https://facebook.com/…" />
          <TextField label="Instagram profile URL" optional value={f.instagram} onChange={(e) => set("instagram", e.target.value)} error={errs.instagram} inputMode="url" placeholder="https://instagram.com/…" />
          <TextField label="TikTok profile URL" optional value={f.tiktok} onChange={(e) => set("tiktok", e.target.value)} error={errs.tiktok} inputMode="url" placeholder="https://tiktok.com/@…" />
          <Toggle label="Show these links on my profile" checked={f.showLinks} onChange={(v) => set("showLinks", v)} />
        </fieldset>
        <div>
          <label className="flex items-start gap-3 text-sm">
            <input type="checkbox" checked={f.age} onChange={(e) => set("age", e.target.checked)} className="mt-1 h-5 w-5 accent-blush-500" />
            <span>I am 18 or older and agree to the <Link to="/terms" className="underline">Terms</Link>, <Link to="/privacy" className="underline">Privacy Policy</Link> and <Link to="/guidelines" className="underline">Community Guidelines</Link>.</span>
          </label>
          {errs.age && <p role="alert" className="mt-1 text-xs font-medium text-red-700">{errs.age}</p>}
        </div>
        <Button type="submit" className="w-full">Create Account (preview)</Button>
      </form>
      <p className="mt-4 text-sm">Already have an account? <Link to="/login" className="font-semibold text-blush-700 underline">Log in</Link></p>
    </Card>
  );
}
