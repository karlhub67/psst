import { useState } from "react";
import { navigate } from "../lib/router";
import { GiftIcon, UserIcon } from "./icons";
import { Button, Logo, Sparkle, Tagline } from "./ui";

const KEY = "psst:welcomed";
export const seenWelcome = () => { try { return localStorage.getItem(KEY) === "1"; } catch { return false; } };
const markSeen = () => { try { localStorage.setItem(KEY, "1"); } catch { /* ignore */ } };

/** First screen for new, logged-out visitors. Browsing closes it like an iris toward the logo; Home is already underneath. */
export default function Welcome({ onDone }: { onDone: () => void }) {
  const [leaving, setLeaving] = useState(false);
  const go = (to?: string) => {
    markSeen();
    if (to) { navigate(to); onDone(); return; }
    setLeaving(true);
    window.setTimeout(onDone, 480);
  };
  return (
    <div className={`fixed inset-0 z-[60] grid place-items-center overflow-y-auto bg-gradient-to-b from-blush-100 via-cream to-lilac-100 p-6 ${leaving ? "a-iris-out" : "a-fade"}`} role="dialog" aria-label="Welcome">
      <Sparkle className="absolute left-8 top-14 h-6 w-6 text-blush-300" />
      <Sparkle className="absolute right-10 top-28 h-4 w-4 text-lilac-300" delay={0.6} />
      <Sparkle className="absolute bottom-24 left-12 h-5 w-5 text-blush-300" delay={1.1} />
      <div className="a-rise w-full max-w-xs text-center">
        <div className="mx-auto grid h-28 w-28 place-items-center rounded-full bg-white/80 text-blush-500 shadow-lift"><GiftIcon className="h-14 w-14" /></div>
        <div className="mt-5"><Logo className="text-7xl" /><Tagline className="mt-2" /></div>
        <div className="mt-10 space-y-3">
          <Button className="w-full" onClick={() => go("/login")}><UserIcon className="h-5 w-5" />Log in</Button>
          <Button variant="outline" className="w-full" onClick={() => go("/register")}>Sign up</Button>
          <button type="button" onClick={() => go()} className="press min-h-11 w-full text-sm font-semibold text-blush-700 underline-offset-4 hover:underline">Browse without account</button>
        </div>
      </div>
    </div>
  );
}
