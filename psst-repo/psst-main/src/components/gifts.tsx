import type { ReactNode } from "react";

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

const HEART = "M0 -4 C-6 -12 -16 -4 0 8 C16 -4 6 -12 0 -4Z";

function Shadow() {
  return <ellipse cx="60" cy="112" rx="40" ry="5" fill="#3b2a3f" opacity=".12" />;
}

function Box({ body, lid, ribbon, children }: { body: string; lid: string; ribbon: string; children?: ReactNode }) {
  return (
    <>
      <Shadow />
      <rect x="22" y="56" width="76" height="50" rx="6" fill={body} />
      <rect x="15" y="42" width="90" height="20" rx="6" fill={lid} />
      <rect x="53" y="42" width="14" height="64" fill={ribbon} />
      <ellipse cx="46" cy="34" rx="14" ry="9" fill={ribbon} transform="rotate(-20 46 34)" />
      <ellipse cx="74" cy="34" rx="14" ry="9" fill={ribbon} transform="rotate(20 74 34)" />
      <circle cx="60" cy="38" r="6" fill={ribbon} />
      {children}
    </>
  );
}

function Envelope({ paper, edge, children }: { paper: string; edge: string; children?: ReactNode }) {
  return (
    <>
      <Shadow />
      <rect x="12" y="30" width="96" height="68" rx="8" fill={paper} stroke={edge} strokeWidth="2" />
      <path d="M12 36 L60 74 L108 36" fill="none" stroke={edge} strokeWidth="2" strokeLinejoin="round" />
      <path d="M12 96 L50 62 M108 96 L70 62" stroke={edge} strokeWidth="1.5" fill="none" />
      {children}
    </>
  );
}

function Seal({ fill }: { fill: string }) {
  return (
    <>
      <circle cx="60" cy="70" r="12" fill={fill} />
      <path d={HEART} transform="translate(60 70) scale(.6)" fill="#fff" />
    </>
  );
}

export function GiftArt({ design, className = "" }: { design: DesignId; className?: string }) {
  let art: ReactNode;
  switch (design) {
    case "pink-box": art = <Box body="#f7b2cd" lid="#fbc9dd" ribbon="#d94f8d" />; break;
    case "purple-box": art = <Box body="#cdb7f0" lid="#dccaf5" ribbon="#7f5fc4" />; break;
    case "white-envelope": art = <Envelope paper="#ffffff" edge="#e6cddb"><Seal fill="#d94f8d" /></Envelope>; break;
    case "heart-envelope": art = <Envelope paper="#fde7f0" edge="#f7b2cd"><Seal fill="#d94f8d" /></Envelope>; break;
    case "rose-letter":
      art = (
        <Envelope paper="#fffaf3" edge="#ecd2bf">
          <ellipse cx="48" cy="74" rx="8" ry="4" fill="#9fcfa8" transform="rotate(-25 48 74)" />
          <ellipse cx="72" cy="74" rx="8" ry="4" fill="#9fcfa8" transform="rotate(25 72 74)" />
          <circle cx="60" cy="68" r="11" fill="#d94f8d" />
          <circle cx="60" cy="68" r="7" fill="#ee8cb7" />
          <circle cx="60" cy="68" r="3.5" fill="#d94f8d" />
        </Envelope>
      );
      break;
    default:
      art = (
        <Box body="#7f5fc4" lid="#9b7bd6" ribbon="#fde7f0">
          <text x="60" y="94" textAnchor="middle" fontSize="26" fontWeight="700" fill="#fff">?</text>
        </Box>
      );
  }
  return (
    <svg viewBox="0 0 120 120" className={className} role="img" aria-label={designName(design)}>
      {art}
    </svg>
  );
}
