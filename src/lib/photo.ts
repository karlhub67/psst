/**
 * Turns a photo from the gallery into a small JPEG that fits the server's limits: centre-cropped to w x h and compressed
 * (quality goes down until the result is at most maxChars long). Returns a data URL. Nothing leaves the phone until it is saved.
 */
export async function toJpeg(file: File, w: number, h: number, maxChars: number): Promise<string> {
  if (!file.type.startsWith("image/")) throw new Error("Please pick a photo.");
  if (file.size > 30_000_000) throw new Error("That photo is too big. Pick a smaller one.");
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((ok, no) => {
      const i = new Image();
      i.onload = () => ok(i);
      i.onerror = () => no(new Error("Couldn't read that photo. Try a JPEG or PNG."));
      i.src = url;
    });
    const iw = img.naturalWidth, ih = img.naturalHeight;
    if (!iw || !ih) throw new Error("Couldn't read that photo.");
    const want = w / h;
    let sw = iw, sh = ih, sx = 0, sy = 0;
    if (iw / ih > want) { sw = ih * want; sx = (iw - sw) / 2; } else { sh = iw / want; sy = (ih - sh) / 2; }
    const c = document.createElement("canvas");
    c.width = w; c.height = h;
    const ctx = c.getContext("2d");
    if (!ctx) throw new Error("This browser can't resize photos.");
    ctx.fillStyle = "#fff"; // transparent PNGs get a white background instead of black
    ctx.fillRect(0, 0, w, h);
    ctx.drawImage(img, sx, sy, sw, sh, 0, 0, w, h);
    for (let q = 0.85; q >= 0.35; q -= 0.1) {
      const data = c.toDataURL("image/jpeg", q);
      if (data.length - 23 <= maxChars) return data;
    }
    throw new Error("That photo is too detailed to shrink. Pick another one.");
  } finally { URL.revokeObjectURL(url); }
}
