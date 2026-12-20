export type DesignId =
  | "pink-box" | "purple-box" | "white-envelope" | "heart-envelope" | "rose-letter" | "mystery-package";

export const designs: { id: DesignId; name: string; kind: "box" | "envelope" }[] = [
  { id: "pink-box", name: "Pink gift box", kind: "box" },
  { id: "purple-box", name: "Purple gift box", kind: "box" },
  { id: "white-envelope", name: "White envelope", kind: "envelope" },
  { id: "heart-envelope", name: "Heart envelope", kind: "envelope" },
  { id: "rose-letter", name: "Rose letter", kind: "envelope" },
  { id: "mystery-package", name: "Mystery package", kind: "box" },
];

export const designKind = (id: DesignId) => designs.find((d) => d.id === id)!.kind;
export const designName = (id: DesignId) => designs.find((d) => d.id === id)!.name;

// One drawing per kind (public/art), tinted for the other designs.
export const tint: Record<DesignId, string> = {
  "pink-box": "",
  "purple-box": "hue-rotate(-52deg) saturate(.95)",
  "mystery-package": "hue-rotate(-115deg) saturate(.9) brightness(.97)",
  "heart-envelope": "",
  "white-envelope": "saturate(.18) brightness(1.1)",
  "rose-letter": "hue-rotate(-28deg) saturate(1.25)",
};
/** Where the seal sits on the envelope drawing, in percent of the drawing. */
export const SEAL = { left: 35.94, top: 35.55, width: 29.64, height: 34.76 };

export function GiftArt({ design, className = "", seal = true }: { design: DesignId; className?: string; seal?: boolean }) {
  const kind = designKind(design);
  return (
    <span role="img" aria-label={designName(design)} className={`inline-flex items-center justify-center ${className}`}>
      {kind === "box" ? (
        <img src="/art/box.webp" alt="" draggable={false} className="max-h-full max-w-full object-contain" style={{ filter: tint[design] || undefined }} />
      ) : (
        <span className="relative block w-full max-w-full" style={{ aspectRatio: "560 / 443", filter: tint[design] || undefined }}>
          <img src="/art/envelope.webp" alt="" draggable={false} className="absolute inset-0 h-full w-full" />
          {seal && <img src="/art/seal.webp" alt="" draggable={false} className="absolute" style={{ left: `${SEAL.left}%`, top: `${SEAL.top}%`, width: `${SEAL.width}%`, height: `${SEAL.height}%` }} />}
        </span>
      )}
    </span>
  );
}
