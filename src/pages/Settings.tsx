import { useState, type ReactNode } from "react";
import PageBar from "../components/PageBar";
import { Button, ButtonLink, Card, Modal, TextField, Toggle } from "../components/ui";
import { api, ApiError, clearMe, refreshMe, useSession } from "../lib/api";
import { clearDraft } from "../lib/draft";
import { getTheme, setTheme } from "../lib/theme";
import { Link, navigate } from "../lib/router";

const legal = [
  { to: "/terms", label: "Terms of Service" },
  { to: "/privacy", label: "Privacy Policy" },
  { to: "/guidelines", label: "Community Guidelines" },
  { to: "/cookies", label: "Cookie / Session Notice" },
  { to: "/reporting", label: "Content Reporting" },
];
const shortcuts = [
  { to: "/", label: "Home" },
  { to: "/send?m=gift", label: "Send a Secret" },
  { to: "/inbox", label: "My Inbox" },
  { to: "/sent", label: "My Sent Gifts" },
  { to: "/archive", label: "My Archive" },
];

function Section({ title, children }: { title: string; children: ReactNode }) {
  return <Card><h2 className="font-semibold">{title}</h2><div className="mt-2">{children}</div></Card>;
}
const LinkList = ({ items }: { items: { to: string; label: string }[] }) => (
  <ul className="-my-1 divide-y divide-blush-100">
    {items.map((l) => (
      <li key={l.to}><Link to={l.to} className="press flex min-h-11 items-center justify-between py-2 text-sm hover:text-blush-700">{l.label}<span aria-hidden="true" className="text-blush-300">›</span></Link></li>
    ))}
  </ul>
);

/** Everything the old menu button had, plus account and privacy controls. Works for guests too. */
export default function Settings() {
  const { me, loaded } = useSession();
  const [modal, setModal] = useState<"" | "recovery" | "delete">("");
  const [confirm, setConfirm] = useState("");
  const [pw, setPw] = useState("");
  const [code, setCode] = useState("");
  const [err, setErr] = useState("");
  const [mono, setMono] = useState(() => getTheme() === "mono");
  const logout = async () => { try { await api("/api/auth/logout", { method: "POST" }); } catch { /* ignore */ } clearDraft(); clearMe(); navigate("/"); };
  const newCode = async () => {
    setErr("");
    try { setCode((await api<{ recoveryCode: string }>("/api/me/recovery", { method: "POST", body: { password: pw } })).recoveryCode); setPw(""); }
    catch (x) { setErr(x instanceof ApiError ? x.message : "Something went wrong."); }
  };
  const del = async () => {
    setErr("");
    try { await api("/api/me", { method: "DELETE", body: { confirm } }); clearDraft(); clearMe(); navigate("/"); }
    catch (x) { setErr(x instanceof ApiError ? x.message : "Something went wrong."); }
  };
  const toggleLinks = async (v: boolean) => {
    try { await api("/api/me", { method: "PATCH", body: { showLinks: !v } }); await refreshMe(); } catch { /* ignore */ }
  };
  const close = () => { setModal(""); setCode(""); setPw(""); setConfirm(""); setErr(""); };

  return (
    <>
    <PageBar title="Settings" to="/" />
    <div className="mx-auto max-w-xl space-y-3 px-4 py-4">

      <Section title="Account">
        {!loaded ? <p className="text-sm text-ink/70">Loading…</p> : me ? (
          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className="text-sm">Logged in as <strong>@{me.username}</strong></p>
            <Button variant="outline" onClick={logout}>Log out</Button>
          </div>
        ) : (
          <>
            <p className="text-sm text-ink/70">Browsing as a guest.</p>
            <div className="mt-3 flex flex-wrap gap-3"><ButtonLink to="/login">Log In</ButtonLink><ButtonLink to="/register" variant="outline">Register</ButtonLink></div>
            <p className="mt-3 text-sm"><Link to="/send?m=gift" className="font-semibold text-blush-700 underline">Continue as guest</Link></p>
          </>
        )}
      </Section>

      <Section title="Appearance">
        <Toggle label="Dark mode" hint="Pure black and white" checked={mono} onChange={(v) => { setMono(v); setTheme(v ? "mono" : "light"); }} />
      </Section>

      <Section title="Go to"><LinkList items={shortcuts} /></Section>

      {me?.isOwner && <Section title="Owner"><LinkList items={[{ to: "/owner", label: "All gifts (view and edit)" }]} /></Section>}

      {me && (
        <>
          <Section title="Privacy">
            <Toggle label="Hide my social links from everyone" checked={!me.showLinks} onChange={toggleLinks} />
            <p className="mt-2 text-xs text-ink/70">You can delete your messages yourself.</p>
          </Section>
          <Section title="Account recovery">
            <p className="text-sm text-ink/70">Your backup if you lose your password.</p>
            <Button className="mt-3" variant="outline" onClick={() => setModal("recovery")}>Make a new recovery code</Button>
          </Section>
        </>
      )}

      <Section title="Terms and policies"><LinkList items={legal} /></Section>

      {me && !me.isOwner && <Section title="Danger zone"><Button variant="danger" onClick={() => setModal("delete")}>Delete my account</Button></Section>}

      {modal === "recovery" && (
        <Modal title="New recovery code" onClose={close}>
          {code ? (<>
            <p>Save this now. It replaces your old code and is shown only once.</p>
            <p className="rounded-2xl bg-lilac-100 p-3 text-center font-mono">{code}</p>
            <Button onClick={close}>Done</Button>
          </>) : (<>
            <p>Enter your password to make a new code.</p>
            <TextField label="Password" type="password" value={pw} onChange={(e) => setPw(e.target.value)} error={err} autoComplete="current-password" />
            <Button onClick={newCode} disabled={!pw}>Make new code</Button>
          </>)}
        </Modal>
      )}
      {modal === "delete" && (
        <Modal title="Delete your account?" onClose={close}>
          <p>This permanently deletes your account. Gifts you sent stay, but are no longer linked to you. Type <strong>DELETE</strong> to confirm.</p>
          <TextField label="Confirmation" value={confirm} onChange={(e) => setConfirm(e.target.value)} autoComplete="off" error={err} />
          <div className="flex gap-3">
            <Button variant="danger" disabled={confirm !== "DELETE"} onClick={del}>Delete account</Button>
            <Button variant="ghost" onClick={close}>Cancel</Button>
          </div>
        </Modal>
      )}
    </div>
    </>
  );
}
