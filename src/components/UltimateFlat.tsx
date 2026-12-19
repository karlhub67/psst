import { useEffect, useState, type ReactNode } from "react";
import { loadMedia } from "../lib/media";
import type { ViewMedia, ViewPage } from "../lib/ultimate";
import { Button } from "./ui";

function Media({ refId, m }: { refId: string; m: ViewMedia }) {
  const [url, setUrl] = useState(m.url ?? "");
  const [err, setErr] = useState(false);
  const [tries, setTries] = useState(0);
  useEffect(() => {
    if (url) return;
    let off = false;
    loadMedia(refId, m).then((u) => { if (!off) setUrl(u); }).catch(() => { if (!off) setErr(true); });
    return () => { off = true; };
  }, [url, refId, m.id, tries]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!url) return err ? <Button variant="outline" onClick={() => { setErr(false); setTries(tries + 1); }}>Tap to retry</Button> : <p className="text-sm text-ink/60">Loading…</p>;
  if (m.k === "video") return <video src={url} controls playsInline preload="metadata" className="max-h-[70dvh] w-full rounded-2xl bg-black" />;
  if (m.k === "audio") return <audio src={url} controls preload="metadata" className="w-full" />;
  return <img src={url} alt="" className="mx-auto max-h-[70dvh] rounded-2xl shadow-lg" />;
}

/** The plain version of an Ultimate Gift for a browser that can't draw the 3D box: the pages one under the other. */
export default function UltimateFlat({ refId, title, intro, pages, end, actions }: {
  refId: string; title: string; intro: string; pages: ViewPage[]; end?: { title: string; text: string } | null; actions: ReactNode;
}) {
  return (
    <div className="mx-auto max-w-md space-y-6 px-4 py-10 text-center">
      <h1 className="font-display text-3xl text-blush-700">{title || "Something special for you"}</h1>
      {intro && <p className="whitespace-pre-wrap break-words text-lg">{intro}</p>}
      {pages.map((pg, i) => (
        <section key={i} className="space-y-3 rounded-3xl bg-white/70 p-4">
          {pg.media.map((m) => <Media key={m.id} refId={refId} m={m} />)}
          {pg.text && <p className="whitespace-pre-wrap break-words text-lg">{pg.text}</p>}
        </section>
      ))}
      <div>
        <p className="font-display text-2xl text-blush-700">{end?.title?.trim() || "That's everything"}</p>
        <p className="mt-1 whitespace-pre-wrap text-sm text-ink/80">{end?.text?.trim() || "Made with love on Psst!"}</p>
      </div>
      {actions}
    </div>
  );
}
