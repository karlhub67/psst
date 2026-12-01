import { useState, type ReactNode } from "react";
import { GiftArt } from "../components/gifts";
import { Button, ButtonLink, Card, Modal, Notice, TextArea, TextField, Toggle } from "../components/ui";
import { Link, navigate, usePath } from "../lib/router";
import { archiveSample, chatsSample, inboxSample, sentSample } from "../lib/sample";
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
  return (
    <div className="mx-auto grid max-w-6xl gap-6 px-4 py-8 md:grid-cols-[14rem_1fr]">
      <nav aria-label="Dashboard" className="flex gap-1 overflow-x-auto md:flex-col">
        <div className="mb-3 hidden items-center gap-3 md:flex">
          <span className="grid h-11 w-11 place-items-center rounded-full bg-blush-500 font-bold text-white">M</span>
          <span><span className="block text-sm font-semibold">Mia</span><span className="text-xs text-ink/60">@miaaa (sample)</span></span>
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
        <div className="mt-6"><Notice>Sample data. Real messages arrive once the backend is built.</Notice></div>
      </section>
    </div>
  );
}

function Empty({ text }: { text: string }) {
  return <p className="rounded-2xl border border-dashed border-blush-300 p-6 text-center text-sm text-ink/70">{text}</p>;
}

export function Inbox() {
  const [filter, setFilter] = useState<"all" | "unread" | "opened">("all");
  const [q, setQ] = useState("");
  const items = inboxSample.filter((i) =>
    (filter === "all" || (filter === "unread" ? i.unread : !i.unread)) &&
    (i.title + " " + i.preview).toLowerCase().includes(q.trim().toLowerCase()));
  const unread = inboxSample.filter((i) => i.unread).length;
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
      {items.length === 0 && <Empty text="No messages match." />}
      {items.map((i) => (
        <Link key={i.id} to="/gift/demo" className="block">
          <Card className="flex items-center gap-4 hover:border-blush-300">
            <GiftArt design={i.design} className="h-14 w-14 shrink-0" />
            <div className="min-w-0 flex-1">
              <p className="font-semibold">{i.title}{i.unread && <span className="ml-2 rounded-full bg-blush-500 px-2 py-0.5 text-xs text-white">New</span>}</p>
              <p className="truncate text-sm text-ink/70">{i.preview}</p>
            </div>
            <span className="text-xs text-ink/60">{i.time}</span>
          </Card>
        </Link>
      ))}
    </Shell>
  );
}

export function Sent() {
  return (
    <Shell title="My Sent Gifts">
      {sentSample.map((s) => (
        <Card key={s.id} className="flex items-center gap-4">
          <GiftArt design={s.design} className="h-14 w-14 shrink-0" />
          <div className="flex-1">
            <p className="font-semibold">To {s.to}</p>
            <p className="text-sm text-ink/70">{s.status} · {s.replies} {s.replies === 1 ? "reply" : "replies"} · {s.via}</p>
          </div>
          <span className="text-xs text-ink/60">{s.time}</span>
        </Card>
      ))}
      <ButtonLink to="/send">Send another secret</ButtonLink>
    </Shell>
  );
}

export function Chats() {
  return (
    <Shell title="My Conversations">
      {chatsSample.length === 0 && <Empty text="No conversations yet." />}
      {chatsSample.map((c) => (
        <Link key={c.id} to="/chat/demo" className="block">
          <Card className="flex items-center gap-4 hover:border-blush-300">
            <span className="grid h-12 w-12 place-items-center rounded-full bg-lilac-100 text-lg" aria-hidden="true">🎁</span>
            <div className="min-w-0 flex-1">
              <p className="font-semibold">{c.name}</p>
              <p className="truncate text-sm text-ink/70">{c.last}</p>
            </div>
            <div className="text-right text-xs text-ink/60">{c.time}{c.unread > 0 && <span className="mt-1 block rounded-full bg-blush-500 px-2 py-0.5 text-white">{c.unread}</span>}</div>
          </Card>
        </Link>
      ))}
    </Shell>
  );
}

export function Archive() {
  return (
    <Shell title="My Archive">
      {archiveSample.map((a) => (
        <Card key={a.id} className="flex items-center gap-4">
          <GiftArt design={a.design} className="h-14 w-14 shrink-0" />
          <div className="flex-1"><p className="font-semibold">{a.title}</p><p className="text-sm text-ink/70">{a.preview}</p></div>
          <span className="text-xs text-ink/60">{a.time}</span>
        </Card>
      ))}
    </Shell>
  );
}

export function Profile() {
  const [p, setP] = useState({ name: "Mia", bio: "Just a girl who loves music.", instagram: "https://instagram.com/miaaa", tiktok: "", showLinks: true });
  const [draft, setDraft] = useState(p);
  const [editing, setEditing] = useState(false);
  const [errs, setErrs] = useState<Record<string, string>>({});
  const save = () => {
    const e: Record<string, string> = {};
    if (!draft.name.trim()) e.name = "Display name is required.";
    if (!validSocialUrl(draft.instagram, "instagram")) e.instagram = "Use an https://instagram.com link.";
    if (!validSocialUrl(draft.tiktok, "tiktok")) e.tiktok = "Use an https://tiktok.com link.";
    setErrs(e);
    if (!Object.keys(e).length) { setP(draft); setEditing(false); }
  };
  return (
    <Shell title="My Profile">
      {!editing ? (
        <Card>
          <p className="font-display text-2xl">{p.name}</p>
          <p className="text-sm text-ink/70">@miaaa</p>
          <p className="mt-2 text-sm">{p.bio}</p>
          <p className="mt-2 text-xs text-ink/60">{p.showLinks ? "Social links are visible on your profile." : "Social links are hidden."}</p>
          <Button className="mt-4" variant="outline" onClick={() => { setDraft(p); setEditing(true); }}>Edit profile</Button>
        </Card>
      ) : (
        <Card className="space-y-4">
          <TextField label="Display name" value={draft.name} onChange={(e) => setDraft({ ...draft, name: e.target.value })} error={errs.name} maxLength={40} />
          <TextArea label="Bio" optional value={draft.bio} onChange={(e) => setDraft({ ...draft, bio: e.target.value })} maxLength={160} />
          <TextField label="Instagram URL" optional value={draft.instagram} onChange={(e) => setDraft({ ...draft, instagram: e.target.value })} error={errs.instagram} />
          <TextField label="TikTok URL" optional value={draft.tiktok} onChange={(e) => setDraft({ ...draft, tiktok: e.target.value })} error={errs.tiktok} />
          <Toggle label="Show social links on my profile" checked={draft.showLinks} onChange={(v) => setDraft({ ...draft, showLinks: v })} />
          <div className="flex gap-3"><Button onClick={save}>Save</Button><Button variant="ghost" onClick={() => setEditing(false)}>Cancel</Button></div>
        </Card>
      )}
    </Shell>
  );
}

export function Settings() {
  const [modal, setModal] = useState<"" | "recovery" | "delete">("");
  const [confirm, setConfirm] = useState("");
  const [deleted, setDeleted] = useState(false);
  const [hideLinks, setHideLinks] = useState(false);
  return (
    <Shell title="Settings">
      <Card>
        <h2 className="font-semibold">Privacy</h2>
        <Toggle label="Hide my social links from everyone" checked={hideLinks} onChange={setHideLinks} />
        <p className="mt-2 text-xs text-ink/60">Message retention: inactive messages and conversations are planned to be deleted after 180 days. You can also delete messages yourself.</p>
      </Card>
      <Card>
        <h2 className="font-semibold">Account recovery</h2>
        <p className="mt-1 text-sm text-ink/70">There is no email recovery. Your recovery code is the backup if you lose your password.</p>
        <Button className="mt-3" variant="outline" onClick={() => setModal("recovery")}>Make a new recovery code</Button>
      </Card>
      <Card className="flex flex-wrap gap-3">
        <Button variant="outline" onClick={() => navigate("/")}>Log out</Button>
        <Button variant="danger" onClick={() => { setConfirm(""); setModal("delete"); }}>Delete my account</Button>
        {deleted && <p role="status" className="w-full text-sm text-blush-700">Preview only: nothing was deleted.</p>}
      </Card>
      {modal === "recovery" && (
        <Modal title="New recovery code" onClose={() => setModal("")}>
          <p>Real codes are shown once and replace your old one. This is a sample:</p>
          <p className="rounded-2xl bg-lilac-100 p-3 text-center font-mono">DEMO-0000-0000-0000</p>
          <Button onClick={() => setModal("")}>Done</Button>
        </Modal>
      )}
      {modal === "delete" && (
        <Modal title="Delete your account?" onClose={() => setModal("")}>
          <p>This would permanently delete your account and message history. Type <strong>DELETE</strong> to confirm.</p>
          <TextField label="Confirmation" value={confirm} onChange={(e) => setConfirm(e.target.value)} autoComplete="off" />
          <div className="flex gap-3">
            <Button variant="danger" disabled={confirm !== "DELETE"} onClick={() => { setDeleted(true); setModal(""); }}>Delete account</Button>
            <Button variant="ghost" onClick={() => setModal("")}>Cancel</Button>
          </div>
        </Modal>
      )}
    </Shell>
  );
}
