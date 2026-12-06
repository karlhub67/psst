import type { ReactNode } from "react";
import type { Me } from "../lib/api";
import { useSession } from "../lib/api";
import { ButtonLink } from "./ui";

/** Pages that need an account show this prompt to guests (same rule as before: sending is open, inboxes need a login). */
export default function Gate({ title, children }: { title: string; children: (me: Me) => ReactNode }) {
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
  return <>{children(me)}</>;
}
