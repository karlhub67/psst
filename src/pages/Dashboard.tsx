import { useState, type ReactNode } from "react";
import PasswordModal from "../components/PasswordModal";
import Gate from "../components/Gate";
import { GiftArt, type DesignId } from "../components/gifts";
import { CloseIcon, LockIcon } from "../components/icons";
import { Button, ButtonLink, Card, TextField } from "../components/ui";
import { ago, api, useLoad, useSession } from "../lib/api";
import { Link, navigate, usePath } from "../lib/router";

const tabs = [
  { to: "/inbox", label: "My Inbox" },
  { to: "/sent", label: "My Sent Gifts" },
  { to: "/archive", label: "My Archive" },
];

function Shell({ title, children }: { title: string; children: ReactNode }) {
  const path = usePath();
  return (
    <Gate title={title}>
      {(me) => (
        <div className="mx-auto grid max-w-6xl gap-6 px-4 py-8 md:grid-cols-[14rem_1fr]">
          <nav aria-label="Dashboard" className="flex gap-1 overflow-x-auto md:flex-col">
            <div className="mb-3 hidden items-center gap-3 md:flex">
              <span className="grid h-11 w-11 place-items-center rounded-full bg-blush-500 font-bold text-white">{me.displayName.slice(0, 1).toUpperCase()}</span>
              <span><span className="block text-sm font-semibold">{me.displayName}</span><span className="text-xs text-ink/60">@{me.username}</span></span>
            </div>
            {tabs.map((t) => (
              <Link key={t.to} to={t.to} aria-current={path === t.to ? "page" : undefined}
                className={`press whitespace-nowrap rounded-full px-4 py-2.5 text-sm font-medium hover:bg-blush-100 ${path === t.to ? "bg-blush-100 text-blush-700" : ""}`}>
                {t.label}
              </Link>
            ))}
          </nav>
          <section>
            <h1 className="font-display text-3xl text-blush-700">{title}</h1>
            <div className="mt-4 space-y-3">{children}</div>
          </section>
        </div>
      )}
    </Gate>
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

type MaybeItem = { key: string; design: DesignId; locked: boolean; ref: string };
/** Searchable gifts whose recipient name matches this account's display name. Design only: no sender, name or message. */
function MaybeForYou() {
  const r = useLoad<{ items: MaybeItem[] }>("/api/maybe");
  const [gone, setGone] = useState<string[]>([]);
  const [pw, setPw] = useState<string | null>(null);
  const items = (r.data?.items ?? []).filter((i) => !gone.includes(i.key));
  if (items.length === 0) return null;
  const dismiss = (key: string) => {
    setGone((g) => [...g, key]);
    void api("/api/maybe/dismiss", { method: "POST", body: { key } }).catch(() => setGone((g) => g.filter((k) => k !== key)));
  };
  return (
    <section aria-labelledby="maybe-h" className="rounded-3xl bg-lilac-100/70 p-3 sm:p-4">
      <h2 id="maybe-h" className="font-display text-xl text-blush-700">Maybe for you</h2>
      <ul className="mt-2 space-y-2">
        {items.map((i) => (
          <li key={i.key} className="a-fade flex items-center gap-3 rounded-2xl bg-white p-3 shadow-sm">
            <GiftArt design={i.design} className="h-14 w-14 shrink-0" />
            <div className="min-w-0 flex-1">
              <p className="font-semibold">A card might be for you</p>
              <p className="text-xs text-ink/60">{i.locked ? "It has a password." : "Tap Open to see it."}</p>
            </div>
            <Button className="min-h-10 px-4 py-1.5" onClick={() => (i.locked ? setPw(i.ref) : navigate(`/gift/${i.ref}`))}>Open</Button>
            <button type="button" aria-label="Dismiss this card" onClick={() => dismiss(i.key)} className="grid h-10 w-10 shrink-0 place-items-center rounded-full text-ink/60 hover:bg-blush-100"><CloseIcon className="h-5 w-5" /></button>
          </li>
        ))}
      </ul>
      {pw && <PasswordModal giftRef={pw} onClose={() => setPw(null)} />}
    </section>
  );
}

type InboxItem = { id: string; design: DesignId; unread: boolean; protected?: boolean; title: string; preview: string; time: number };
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
      <MaybeForYou />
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
              <p className="font-semibold">{i.title}{i.protected && <LockIcon className="ml-1.5 inline h-4 w-4 align-[-2px] text-blush-700" />}{i.unread && <span className="ml-2 rounded-full bg-blush-500 px-2 py-0.5 text-xs text-white">New</span>}</p>
              <p className="truncate text-sm text-ink/70">{i.preview}</p>
            </div>
            <span className="text-xs text-ink/60">{ago(i.time)}</span>
          </Card>
        </Link>
      ))}
    </Shell>
  );
}

type SentItem = { id: string; to: string; status: string; locked?: number; protected?: boolean; replies: number; time: number; design: DesignId; via: string };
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
              <p className="font-semibold">To {s.to}{s.protected && <LockIcon className="ml-1.5 inline h-4 w-4 align-[-2px] text-blush-700" />}</p>
              <p className={`text-sm ${s.locked ? "font-medium text-red-700" : "text-ink/70"}`}>{s.status} · {s.replies} {s.replies === 1 ? "reply" : "replies"} · {s.via}</p>
            </div>
            <span className="text-xs text-ink/60">{ago(s.time)}</span>
          </Card>
        </Link>
      ))}
      <ButtonLink to="/send?m=gift">Send another secret</ButtonLink>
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
