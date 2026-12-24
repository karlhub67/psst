// The share picture for a Confession or Ultimate Gift: a gift box or a card with the link's QR code carved into the middle of it.
// Built as plain SVG text (no images, no filters on the QR itself) so it looks the same on screen and in the downloaded PNG,
// and so the code keeps full contrast and stays easy to scan.
import { qrMatrix } from "./qr";

export type QrStyle = "gift" | "card";

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c] as string);

/** One <path> for all dark modules (horizontal runs are merged to keep it small). */
function modulesPath(grid: boolean[][], x0: number, y0: number, cell: number, dx = 0, dy = 0): string {
  let d = "";
  grid.forEach((row, y) => {
    let x = 0;
    while (x < row.length) {
      if (!row[x]) { x++; continue; }
      let end = x;
      while (end < row.length && row[end]) end++;
      d += `M${(x0 + x * cell + dx).toFixed(2)} ${(y0 + y * cell + dy).toFixed(2)}h${((end - x) * cell).toFixed(2)}v${cell.toFixed(2)}h${(-(end - x) * cell).toFixed(2)}z`;
      x = end;
    }
  });
  return d;
}

/** SVG markup, 400 wide and 460 tall. `link` is the full address the QR code opens. */
export function qrArtSvg(link: string, style: QrStyle, caption = "Scan to open"): string {
  const grid = qrMatrix(link, "Q");
  const n = grid.length;
  const plate = 214;                       // the carved plate, centered in the box or card
  const quiet = 4;                         // light border around the code, in modules (the standard minimum)
  const cell = (plate - 20) / (n + quiet * 2);
  const qrSize = cell * n;
  const px = 200 - plate / 2, py = (style === "gift" ? 298 : 235) - plate / 2;
  const qx = 200 - qrSize / 2, qy = py + plate / 2 - qrSize / 2;
  const dark = modulesPath(grid, qx, qy, cell);
  const lift = modulesPath(grid, qx, qy, cell, cell * 0.16, cell * 0.16); // pale edge on the lower right of each dark module = carved look

  const plateSvg = `
    <rect x="${px - 5}" y="${py - 5}" width="${plate + 10}" height="${plate + 10}" rx="26" fill="url(#rim)"/>
    <rect x="${px}" y="${py}" width="${plate}" height="${plate}" rx="20" fill="#fffaf3"/>
    <clipPath id="pl"><rect x="${px}" y="${py}" width="${plate}" height="${plate}" rx="20"/></clipPath>
    <g clip-path="url(#pl)"><rect x="${px}" y="${py}" width="${plate}" height="8" fill="#3b2a3f" opacity=".16"/><rect x="${px}" y="${py}" width="8" height="${plate}" fill="#3b2a3f" opacity=".12"/></g>
    <path d="${lift}" fill="#ffffff"/>
    <path d="${dark}" fill="#2a1a2e"/>`;

  const art = style === "gift" ? `
    <ellipse cx="200" cy="440" rx="150" ry="10" fill="#3b2a3f" opacity=".12"/>
    <rect x="46" y="160" width="308" height="276" rx="20" fill="url(#box)"/>
    <rect x="46" y="160" width="308" height="276" rx="20" fill="none" stroke="#a52d68" stroke-opacity=".35" stroke-width="2"/>
    <rect x="168" y="160" width="64" height="276" fill="url(#ribbon)"/>
    <rect x="30" y="112" width="340" height="62" rx="16" fill="url(#lid)"/>
    <rect x="168" y="112" width="64" height="62" fill="url(#ribbon)"/>
    <path d="M200 112c-18-52-82-58-82-24 0 24 56 28 82 24z" fill="url(#ribbon)"/>
    <path d="M200 112c18-52 82-58 82-24 0 24-56 28-82 24z" fill="url(#ribbon)"/>
    <circle cx="200" cy="108" r="15" fill="#d94f8d"/>
    <circle cx="195" cy="103" r="5" fill="#fff" opacity=".45"/>
    ${plateSvg}
    <text x="200" y="474" text-anchor="middle" font-family="Georgia, 'Times New Roman', serif" font-style="italic" font-size="17" fill="#a52d68">Powered by Psst!</text>` : `
    <ellipse cx="200" cy="448" rx="130" ry="9" fill="#3b2a3f" opacity=".12"/>
    <rect x="62" y="28" width="276" height="414" rx="20" fill="#fffaf3" stroke="#e8a9c6" stroke-width="3"/>
    <rect x="76" y="42" width="248" height="386" rx="14" fill="none" stroke="#d94f8d" stroke-opacity=".45" stroke-width="1.5" stroke-dasharray="4 5"/>
    <g transform="translate(0 -44)"><path d="M200 96c-14-24-48-14-48 10 0 22 30 38 48 52 18-14 48-30 48-52 0-24-34-34-48-10z" fill="#d94f8d"/>
    <path d="M178 94c4-6 12-8 16-4" stroke="#fff" stroke-opacity=".6" stroke-width="3" fill="none" stroke-linecap="round"/></g>
    ${plateSvg}
    <text x="200" y="388" text-anchor="middle" font-family="Georgia, 'Times New Roman', serif" font-style="italic" font-size="19" fill="#a52d68">${esc(caption)}</text>
    <text x="200" y="412" text-anchor="middle" font-family="Georgia, 'Times New Roman', serif" font-size="15" fill="#a52d68" opacity=".8">Powered by Psst!</text>`;

  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 400 490" width="400" height="490" role="img" aria-label="${esc(caption)}: QR code carved into a ${style === "gift" ? "gift box" : "card"}">
  <defs>
    <linearGradient id="box" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#f7b2cd"/><stop offset="1" stop-color="#e9739f"/></linearGradient>
    <linearGradient id="lid" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fbc4da"/><stop offset="1" stop-color="#ee86ae"/></linearGradient>
    <linearGradient id="ribbon" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#b78ee8"/><stop offset=".5" stop-color="#d6bdf6"/><stop offset="1" stop-color="#9b73d6"/></linearGradient>
    <linearGradient id="rim" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#3b2a3f" stop-opacity=".45"/><stop offset=".55" stop-color="#3b2a3f" stop-opacity=".12"/><stop offset="1" stop-color="#ffffff" stop-opacity=".9"/></linearGradient>
  </defs>
  <rect width="400" height="490" fill="#fff5f9"/>
  ${art}
</svg>`;
}

/** The same picture as a PNG file (2x), ready to save or share. */
export async function qrArtPng(svg: string): Promise<Blob> {
  const url = URL.createObjectURL(new Blob([svg], { type: "image/svg+xml;charset=utf-8" }));
  try {
    const img = await new Promise<HTMLImageElement>((ok, no) => {
      const i = new Image();
      i.onload = () => ok(i);
      i.onerror = () => no(new Error("Couldn't make the picture."));
      i.src = url;
    });
    const c = document.createElement("canvas");
    c.width = 1000; c.height = 1225;
    const ctx = c.getContext("2d");
    if (!ctx) throw new Error("This browser can't make pictures.");
    ctx.drawImage(img, 0, 0, c.width, c.height);
    const blob = await new Promise<Blob | null>((ok) => c.toBlob(ok, "image/png"));
    if (!blob) throw new Error("Couldn't make the picture.");
    return blob;
  } finally { URL.revokeObjectURL(url); }
}
