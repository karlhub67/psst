import Avatar from "../components/Avatar";
import Gate from "../components/Gate";
import { listTime, useLoad } from "../lib/api";
import { Link } from "../lib/router";

type ChatItem = { id: string; name: string; blocked: boolean; last: string; time: number; unread: number };

export default function Messages() {
  return <Gate title="Messages">{() => <List />}</Gate>;
}

function List() {
  const r = useLoad<{ items: ChatItem[] }>("/api/chats", 15000);
  const items = r.data?.items ?? [];
  return (
    <div className="mx-auto max-w-2xl px-2 py-5 sm:px-4">
      <h1 className="px-2 font-display text-3xl text-blush-700">Messages</h1>
      {r.loading && <p className="px-2 pt-4 text-sm text-ink/70">Loading…</p>}
      {!r.data && r.error && <p role="alert" className="px-2 pt-4 text-sm font-medium text-red-700">{r.error}</p>}
      {r.data && items.length === 0 && <p className="mx-2 mt-4 rounded-2xl border border-dashed border-blush-300 p-6 text-center text-sm text-ink/70">No conversations yet. Replies to your secrets and gifts you've answered show up here.</p>}
      <ul className="mt-2">
        {items.map((c) => {
          const unread = c.unread > 0;
          return (
            <li key={c.id}>
              <Link to={`/chat/${c.id}`} className="press flex items-center gap-3 rounded-3xl px-2 py-3 hover:bg-blush-100/70">
                <Avatar seed={c.id} className="h-14 w-14" />
                <span className="min-w-0 flex-1">
                  <span className={`block truncate ${unread ? "font-bold" : "font-medium"}`}>{c.name}</span>
                  <span className={`block truncate text-sm ${unread ? "font-semibold text-ink" : "text-ink/60"}`}>{c.last}</span>
                </span>
                <span className="flex flex-col items-end gap-1.5 text-xs text-ink/60">
                  <span className={unread ? "font-semibold text-ink" : ""}>{listTime(c.time)}</span>
                  {unread ? <span role="img" aria-label={`${c.unread} unread`} className="badge-list grid h-5 min-w-5 place-items-center rounded-full bg-red-500 px-1 text-[11px] font-bold leading-none text-white">{c.unread > 9 ? "9+" : c.unread}</span> : <span className="h-5" />}
                </span>
              </Link>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
