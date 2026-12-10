import { designKind, GiftArt, SEAL, tint, type DesignId } from "./gifts";

/** The opening scene (about 2.4 seconds). Box: shake, bow and lid float away, box sinks, letter rises.
 *  Card: the seal peels off, the envelope opens into the card, the letter rises. */
export default function Unwrap({ design, noLetter = false }: { design: DesignId; noLetter?: boolean }) {
  const filter = tint[design] || undefined;
  const letter = noLetter ? null : (
    <img src="/art/letter.webp" alt="" draggable={false} className="u-letter absolute left-1/2 top-[8%] w-[46%] -translate-x-1/2 rounded-md shadow-xl" />
  );
  if (designKind(design) === "box") {
    return (
      <div className="relative mx-auto aspect-[560/535] w-64 sm:w-72" aria-hidden="true">
        <div className="u-glow absolute inset-x-[15%] top-[35%] h-[30%] rounded-full bg-amber-200 blur-2xl" />
        {letter}
        <div className="u-shake absolute inset-0">
          {/* The bow and lid are the top part of the picture, the box is the rest. */}
          <img src="/art/box.webp" alt="" draggable={false} className="u-box absolute inset-0 h-full w-full" style={{ filter, clipPath: "inset(46% 0 0 0)" }} />
          <img src="/art/box.webp" alt="" draggable={false} className="u-lid absolute inset-0 h-full w-full" style={{ filter, clipPath: "inset(0 0 54% 0)" }} />
        </div>
      </div>
    );
  }
  return (
    <div className="relative mx-auto aspect-[560/443] w-72 sm:w-80" aria-hidden="true">
      <img src="/art/card-open.webp" alt="" draggable={false} className="u-card absolute inset-0 h-full w-full" />
      {letter}
      <div className="u-env absolute inset-0">
        <GiftArt design={design} seal={false} className="h-full w-full" />
        <img src="/art/seal.webp" alt="" draggable={false} className="u-seal absolute drop-shadow-lg" style={{ filter, left: `${SEAL.left}%`, top: `${SEAL.top}%`, width: `${SEAL.width}%`, height: `${SEAL.height}%` }} />
      </div>
    </div>
  );
}
