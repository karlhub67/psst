import type { ReactNode } from "react";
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
  const active = (it: (typeof items)[number]) =>
    it.to === "/" ? path === "/" : [it.to, ...(it.also ?? [])].some((p) => path === p || path.startsWith(p + "/"));
  return (
    <nav aria-label="Main" className={`pointer-events-none fixed inset-x-0 bottom-0 z-40 flex justify-center px-4 pb-[max(1rem,env(safe-area-inset-bottom))] transition duration-200 ${hidden ? "translate-y-24 opacity-0" : ""}`}>
      <ul className="pointer-events-auto flex items-center gap-1 rounded-full bg-blush-700 p-2 shadow-xl shadow-blush-700/30 ring-1 ring-white/20">
        {items.map((it) => {
          const on = active(it);
          return (
            <li key={it.to}>
              <Link to={it.to} aria-label={it.label} aria-current={on ? "page" : undefined} tabIndex={hidden ? -1 : undefined}
                className={`press grid h-12 w-12 place-items-center rounded-full transition focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white ${on ? "bg-blush-300 text-blush-700 shadow-inner" : "text-blush-100/80 hover:bg-white/10 hover:text-white"}`}>
                {it.icon}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
