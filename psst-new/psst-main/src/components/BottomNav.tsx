import type { ReactNode } from "react";
import { useLoad, useSession } from "../lib/api";
import { Link, usePath } from "../lib/router";
import { ChatIcon, GiftIcon, HomeIcon, InboxIcon, UserIcon } from "./icons";

const items: { to: string; label: string; icon: ReactNode; also?: string[] }[] = [
  { to: "/", label: "Home", icon: <HomeIcon /> },
  { to: "/profile", label: "Profile", icon: <UserIcon /> },
  { to: "/send", label: "Create", icon: <GiftIcon />, also: ["/create"] },
  { to: "/inbox", label: "Inbox", icon: <InboxIcon />, also: ["/sent", "/archive"] },
  { to: "/messages", label: "Messages", icon: <ChatIcon />, also: ["/chats", "/chat"] },
];

/** Floating pill fixed to the bottom of every page: five round icon buttons, the current one in a lighter circle. */
export default function BottomNav({ hidden = false }: { hidden?: boolean }) {
  const path = usePath();
  const { me } = useSession();
  // Unread messages and gifts waiting to be opened. Looked up again on every page change and every 15 seconds.
  const counts = useLoad<{ messages: number; inbox: number }>(me ? `/api/unread?p=${encodeURIComponent(path)}` : null, 15000);
  const badge = (to: string) => (!me || !counts.data ? 0 : to === "/messages" ? counts.data.messages : to === "/inbox" ? counts.data.inbox : 0);
  const active = (it: (typeof items)[number]) =>
    it.to === "/" ? path === "/" : [it.to, ...(it.also ?? [])].some((p) => path === p || path.startsWith(p + "/"));
  return (
    <nav aria-label="Main" className={`pointer-events-none fixed inset-x-0 bottom-0 z-40 flex justify-center px-4 pb-[max(1rem,env(safe-area-inset-bottom))] transition duration-200 ${hidden ? "translate-y-24 opacity-0" : ""}`}>
      <ul className="pointer-events-auto flex items-center gap-1 rounded-full bg-blush-700/95 p-1.5 shadow-lift shadow-blush-700/40 ring-1 ring-white/15 backdrop-blur-md">
        {items.map((it) => {
          const on = active(it);
          const n = badge(it.to);
          return (
            <li key={it.to}>
              <Link to={it.to} aria-label={n > 0 ? `${it.label}, ${n} new` : it.label} aria-current={on ? "page" : undefined} tabIndex={hidden ? -1 : undefined}
                className={`press relative grid h-12 w-12 place-items-center rounded-full transition duration-200 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white ${on ? "scale-105 bg-blush-100 text-blush-700 shadow-sm" : `text-blush-100/80 hover:bg-white/10 hover:text-white ${it.to === "/send" ? "ring-1 ring-inset ring-white/35" : ""}`}`}>
                {it.icon}
                {n > 0 && <span aria-hidden="true" className="badge-nav absolute -right-1 -top-1 grid h-5 min-w-5 place-items-center rounded-full bg-red-500 px-1 text-[11px] font-bold leading-none text-white ring-2 ring-blush-700">{n > 9 ? "9+" : n}</span>}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
