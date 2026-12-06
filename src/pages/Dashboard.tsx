import { useState, type ReactNode } from "react";
import { GiftArt, type DesignId } from "../components/gifts";
import { Button, ButtonLink, Card, Modal, TextArea, TextField, Toggle } from "../components/ui";
import { ago, api, ApiError, clearMe, refreshMe, useLoad, useSession } from "../lib/api";
import { Link, navigate, usePath } from "../lib/router";
import { validSocialUrl } from "../lib/validate";

const tabs = [
  { to: "/inbox", label: "My Inbox" },
  { to: "/sent", label: "My Sent Gifts" },
  { to: "/chats", label: "My Conversations" },
  { to: "/archive", label: "My Archive" },
  { to: "/profile", label: "My Profile" },
  { to: "/settings", label: "Settings" },
];

function Shell({ title, children }: { title: string; children: ReactNode }) {
  const path = usePath();
  const { me, loaded } = useSession();
  if (!loaded) return <p className="px-4 py-20 text-center text-ink/70">Loading…</p>;
  if (!me)
    return (
      <div className="mx-auto max-w-md px-4 py-16 text-center">
        <h1 className="font-display text-3xl text-blush-700">{title}</h1>
        <p className="mt-2 text-sm text-ink/70">Log in to see this page. Accounts are optional for sending gifts, but you need one for an inbox.</p>
        <div className="mt-5 flex justify-center gap-3"><ButtonLink to="/login">Log In</ButtonLink><ButtonLink to="/register" variant="outline">Register</ButtonLink></div>
      </div>
    );
  return (
    <div className="mx-auto grid max-w-6xl gap-6 px-4 py-8 md:grid-cols-[14rem_1fr]">
      <nav aria-label="Dashboard" className="flex gap-1 overflow-x-auto md:flex-col">
        <div className="mb-3 hidden items-center gap-3 md:flex">
          <span className="grid h-11 w-11 place-items-center rounded-full bg-blush-500 font-bold text-white">{me.displayName.slice(0, 1).toUpperCase()}</span>
          <span><span className="block text-sm font-semibold">{me.displayName}</span><span className="text-xs text-ink/60">@{me.username}</span></span>
        </div>
        {tabs.map((t) => (
          <Link key={t.to} to={t.to} aria-current={path === t.to ? "page" : undefined}
            className={`whitespace-nowrap rounded-full px-4 py-2.5 text-sm font-medium hover:bg-blush-100 ${path === t.to ? "bg-blush-100 text-blush-700" : ""}`}>
            {t.label}
          </Link>
        ))}
      </nav>
      <section>
        <h1 className="font-display text-3xl text-blush-700">{title}</h1>
        <div className="mt-4 space-y-3">{children}</div>
      </section>
    </div>
  );
}

function Empty({ text }: { text: string }) {
  return <p className="rounded-2xl border border-dashed border-blush-300 p-6 text-center text-sm text-ink/70">{text}</p>;
}

function Status({ loading, error }: { loading: boolean; error: string }) {
  if (loading) return <p className="text-sm text-ink/70">Loading…</p>;
  if (error) return <p role="alert" className="text-sm font-medium text-red-700">{error}</p>;
  return null;
}

type InboxItem = { id: string; design: DesignId; unread: boolean; title: string; preview: string; time: number };
export function Inbox() {
  const [filter, setFilter] = useState<"all" | "unread" | "opened">("all");
  const [q, setQ] = useState("");
  const { me } = useSession();
  const r = useLoad<{ items: InboxItem[] }>(me ? "/api/inbox" : null);
  const all = r.data?.items ?? [];
  const items = all.filter((i) =>
    (filter === "all" || (filter === "unread" ? i.unread : !i.unread)) &&
    (i.title + " " + i.preview).toLowerCase().includes(q.trim().toLowerCase()));
  const unread = all.filter((i) => i.unread).length;
  return (
    <Shell title="My Inbox">
      <div className="flex flex-wrap items-end gap-3">
        <div role="group" aria-label="Filter" className="flex gap-1">
          {(["all", "unread", "opened"] as const).map((f) => (
            <Button key={f} variant={filter === f ? "primary" : "outline"} aria-pressed={filter === f} onClick={() => setFilter(f)}>
              {f[0].toUpperCase() + f.slice(1)}{f === "unread" ? ` (${unread})` : ""}
            </Button>
          ))}
        </div>
        <TextField wrapperClass="flex-1 min-w-48" label="Search my messages" value={q} onChange={(e) => setQ(e.target.value)} />
      </div>
      <Status loading={r.loading} error={r.data ? "" : r.error} />
      {!r.loading && r.data && items.length === 0 && <Empty text={all.length ? "No messages match." : "Nothing here yet. Gifts sent to your username show up here."} />}
      {items.map((i) => (
        <Link key={i.id} to={`/gift/${i.id}`} className="block">
          <Card className="flex items-center gap-4 hover:border-blush-300">
            <GiftArt design={i.design} className="h-14 w-14 shrink-0" />
            <div className="min-w-0 flex-1">
              <p className="font-semibold">{i.title}{i.unread && <span className="ml-2 rounded-full bg-blush-500 px-2 py-0.5 text-xs text-white">New</span>}</p>
              <p className="truncate text-sm text-ink/70">{i.preview}</p>
            </div>
            <span className="text-xs text-ink/60">{ago(i.time)}</span>
          </Card>
        </Link>
      ))}
    </Shell>
  );
}

type SentItem = { id: string; to: string; status: string; replies: number; time: number; design: DesignId; via: string };
export function Sent() {
  const { me } = useSession();
  const r = useLoad<{ items: SentItem[] }>(me ? "/api/sent" : null);
  const items = r.data?.items ?? [];
  return (
    <Shell title="My Sent Gifts">
      <Status loading={r.loading} error={r.data ? "" : r.error} />
      {!r.loading && r.data && items.length === 0 && <Empty text="You haven't sent a gift from this account yet." />}
      {items.map((s) => (
        <Link key={s.id} to={`/chat/${s.id}`} className="block">
          <Card className="flex items-center gap-4 hover:border-blush-300">
            <GiftArt design={s.design} className="h-14 w-14 shrink-0" />
            <div className="flex-1">
              <p className="font-semibold">To {s.to}</p>
              <p className="text-sm text-ink/70">{s.status} · {s.replies} {s.replies === 1 ? "reply" : "replies"} · {s.via}</p>
            </div>
            <span className="text-xs text-ink/60">{ago(s.time)}</span>
          </Card>
        </Link>
      ))}
      <ButtonLink to="/send">Send another secret</ButtonLink>
    </Shell>
  );
}

type ChatItem = { id: string; name: string; last: string; time: number; unread: number };
export function Chats() {
  const { me } = useSession();
  const r = useLoad<{ items: ChatItem[] }>(me ? "/api/chats" : null, 15000);
  const items = r.data?.items ?? [];
  return (
    <Shell title="My Conversations">
      <Status loading={r.loading} error={r.data ? "" : r.error} />
      {!r.loading && r.data && items.length === 0 && <Empty text="No conversations yet." />}
      {items.map((c) => (
        <Link key={c.id} to={`/chat/${c.id}`} className="block">
          <Card className="flex items-center gap-4 hover:border-blush-300">
            <span className="grid h-12 w-12 place-items-center rounded-full bg-lilac-100 text-lg" aria-hidden="true">🎁</span>
            <div className="min-w-0 flex-1">
              <p className="font-semibold">{c.name}</p>
              <p className="truncate text-sm text-ink/70">{c.last}</p>
            </div>
            <div className="text-right text-xs text-ink/60">{ago(c.time)}{c.unread > 0 && <span className="mt-1 block rounded-full bg-blush-500 px-2 py-0.5 text-white">{c.unread}</span>}</div>
          </Card>
        </Link>
      ))}
    </Shell>
  );
}

export function Archive() {
  return (
    <Shell title="My Archive">
      <Empty text="The archive isn't available yet. Your messages stay in your inbox and conversations." />
    </Shell>
  );
}

export function Profile() {
  const { me } = useSession();
  const [draft, setDraft] = useState({ displayName: "", bio: "", facebook: "", instagram: "", tiktok: "", showLinks: true });
  const [editing, setEditing] = useState(false);
  const [errs, setErrs] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const start = () => { if (!me) return; setDraft({ displayName: me.displayName, bio: me.bio, facebook: me.facebook, instagram: me.instagram, tiktok: me.tiktok, showLinks: me.showLinks }); setErrs({}); setEditing(true); };
  const save = async () => {
    const e: Record<string, string> = {};
    if (!draft.displayName.trim()) e.displayName = "Display name is required.";
    if (!validSocialUrl(draft.facebook, "facebook")) e.facebook = "Use an https://facebook.com link.";
    if (!validSocialUrl(draft.instagram, "instagram")) e.instagram = "Use an https://instagram.com link.";
    if (!validSocialUrl(draft.tiktok, "tiktok")) e.tiktok = "Use an https://tiktok.com link.";
    setErrs(e);
    if (Object.keys(e).length) return;
    setBusy(true);
    try { await api("/api/me", { method: "PATCH", body: draft }); await refreshMe(); setEditing(false); }
    catch (x) { setErrs({ form: x instanceof ApiError ? x.message : "Couldn't save." }); }
    finally { setBusy(false); }
  };
  return (
    <Shell title="My Profile">
      {me && !editing && (
        <Card>
          <p className="font-display text-2xl">{me.displayName}</p>
          <p className="text-sm text-ink/70">@{me.username}</p>
          {me.bio && <p className="mt-2 text-sm">{me.bio}</p>}
          <p className="mt-2 text-xs text-ink/60">{me.showLinks ? "Social links are visible on your profile." : "Social links are hidden."}</p>
          <Button className="mt-4" variant="outline" onClick={start}>Edit profile</Button>
        </Card>
      )}
      {me && editing && (
        <Card className="space-y-4">
          <TextField label="Display name" value={draft.displayName} onChange={(e) => setDraft({ ...draft, displayName: e.target.value })} error={errs.displayName} maxLength={40} />
          <TextArea label="Bio" optional value={draft.bio} onChange={(e) => setDraft({ ...draft, bio: e.target.value })} maxLength={160} />
          <TextField label="Facebook URL" optional value={draft.facebook} onChange={(e) => setDraft({ ...draft, facebook: e.target.value })} error={errs.facebook} />
          <TextField label="Instagram URL" optional value={draft.instagram} onChange={(e) => setDraft({ ...draft, instagram: e.target.value })} error={errs.instagram} />
          <TextField label="TikTok URL" optional value={draft.tiktok} onChange={(e) => setDraft({ ...draft, tiktok: e.target.value })} error={errs.tiktok} />
          <Toggle label="Show social links on my profile" checked={draft.showLinks} onChange={(v) => setDraft({ ...draft, showLinks: v })} />
          {errs.form && <p role="alert" className="text-sm font-medium text-red-700">{errs.form}</p>}
          <div className="flex gap-3"><Button onClick={save} disabled={busy}>{busy ? "Saving…" : "Save"}</Button><Button variant="ghost" onClick={() => setEditing(false)}>Cancel</Button></div>
        </Card>
      )}
    </Shell>
  );
}

export function Settings() {
  const { me } = useSession();
  const [modal, setModal] = useState<"" | "recovery" | "delete">("");
  const [confirm, setConfirm] = useState("");
  const [pw, setPw] = useState("");
  const [code, setCode] = useState("");
  const [err, setErr] = useState("");
  const logout = async () => { try { await api("/api/auth/logout", { method: "POST" }); } catch { /* ignore */ } clearMe(); navigate("/"); };
  const newCode = async () => {
    setErr("");
    try { setCode((await api<{ recoveryCode: string }>("/api/me/recovery", { method: "POST", body: { password: pw } })).recoveryCode); setPw(""); }
    catch (x) { setErr(x instanceof ApiError ? x.message : "Something went wrong."); }
  };
  const del = async () => {
    setErr("");
    try { await api("/api/me", { method: "DELETE", body: { confirm } }); clearMe(); navigate("/"); }
    catch (x) { setErr(x instanceof ApiError ? x.message : "Something went wrong."); }
  };
  const toggleLinks = async (v: boolean) => {
    if (!me) return;
    try { await api("/api/me", { method: "PATCH", body: { displayName: me.displayName, bio: me.bio, facebook: me.facebook, instagram: me.instagram, tiktok: me.tiktok, showLinks: !v } }); await refreshMe(); }
    catch { /* ignore */ }
  };
  const close = () => { setModal(""); setCode(""); setPw(""); setConfirm(""); setErr(""); };
  return (
    <Shell title="Settings">
      <Card>
        <h2 className="font-semibold">Privacy</h2>
        <Toggle label="Hide my social links from everyone" checked={me ? !me.showLinks : false} onChange={toggleLinks} />
        <p className="mt-2 text-xs text-ink/60">Message retention: automatic deletion after 180 days is planned but not built yet. You can delete messages yourself.</p>
      </Card>
      <Card>
        <h2 className="font-semibold">Account recovery</h2>
        <p className="mt-1 text-sm text-ink/70">There is no email recovery. Your recovery code is the backup if you lose your password.</p>
        <Button className="mt-3" variant="outline" onClick={() => setModal("recovery")}>Make a new recovery code</Button>
      </Card>
      <Card className="flex flex-wrap gap-3">
        <Button variant="outline" onClick={logout}>Log out</Button>
        <Button variant="danger" onClick={() => setModal("delete")}>Delete my account</Button>
      </Card>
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
    </Shell>
  );
}
