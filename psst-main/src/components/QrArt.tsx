import { useMemo, useState } from "react";
import { qrArtPng, qrArtSvg, type QrStyle } from "../lib/qrArt";
import { Button } from "./ui";

/** The share picture for a Confession or Ultimate Gift: a gift box or a card with the link's QR code carved into the middle. */
export default function QrArt({ link, defaultStyle }: { link: string; defaultStyle: QrStyle }) {
  const [style, setStyle] = useState<QrStyle>(defaultStyle);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const svg = useMemo(() => {
    try { return qrArtSvg(link, style, style === "gift" ? "Scan to open your gift" : "Scan to open your card"); } catch { return ""; }
  }, [link, style]);
  if (!svg) return <p className="text-sm text-ink/70">This link is too long for a QR code. Share the link instead.</p>;

  const save = async () => {
    setBusy(true); setErr("");
    try {
      const png = await qrArtPng(svg);
      const a = document.createElement("a");
      a.href = URL.createObjectURL(png);
      a.download = `psst-${style}-qr.png`;
      document.body.appendChild(a); a.click(); a.remove();
      setTimeout(() => URL.revokeObjectURL(a.href), 4000);
    } catch (e) { setErr(e instanceof Error ? e.message : "Couldn't save the picture."); }
    finally { setBusy(false); }
  };

  return (
    <div className="text-center">
      <div role="radiogroup" aria-label="QR style" className="mx-auto mb-3 inline-flex rounded-full bg-blush-100 p-1 text-sm font-semibold">
        {(["gift", "card"] as QrStyle[]).map((s) => (
          <label key={s} className={`press cursor-pointer rounded-full px-4 py-1.5 has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-blush-700 ${style === s ? "bg-blush-500 text-white" : "text-blush-700"}`}>
            <input type="radio" name="qrstyle" className="sr-only" checked={style === s} onChange={() => setStyle(s)} />
            {s === "gift" ? "Gift" : "Card"}
          </label>
        ))}
      </div>
      {/* The markup is built here from our own numbers (the QR grid and a fixed caption), never from anything a person typed. */}
      <div className="mx-auto w-full max-w-[18rem] [&>svg]:h-auto [&>svg]:w-full" dangerouslySetInnerHTML={{ __html: svg }} />
      <Button variant="outline" className="mt-3" onClick={save} disabled={busy}>{busy ? "…" : "Download picture"}</Button>
      {err && <p role="alert" className="mt-2 text-xs font-medium text-red-700">{err}</p>}
    </div>
  );
}
