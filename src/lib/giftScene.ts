// @ts-nocheck  (a self-contained three.js renderer ported from the gift-opening HTML; the public API below is typed)
import * as T from "three";

/** Colours of one gift design. The same box is drawn in every design, just wrapped in different colours. */
export type GiftPalette = {
  paper: string;      // outside of the box and lid
  inner: number;      // inside of the box and lid
  tape: string;       // the two straps
  tapeEdge: string;   // the stripes on the strap edges
  bow: number;        // bow loops and knot
  bowTail: number;    // bow ribbon and tails
};

/** A file's address: a link, or a function that fetches it when it is needed (files of a sent gift are downloaded on demand). */
export type Src = string | (() => Promise<string>);

/** What comes out of the box, in order. */
export type SceneItem =
  | { type: "letter"; kicker?: string; title?: string; text?: string; lines?: string[]; hint?: string }
  | { type: "photo"; src?: Src; caption?: string }
  | { type: "video"; src: Src; caption?: string }
  | { type: "voice"; src?: Src; title?: string }
  | { type: "song"; cover?: string; title?: string };

export type SceneUI = {
  step: number;            // 0..2 = taps still needed, 3 = box open
  hint: string;
  revealed: boolean;       // an item is floating and can be used
  busy: boolean;
  readMode: boolean;
  waiting: boolean;        // lid is open but the gift's content has not arrived yet
  idx: number;
  count: number;
  last: boolean;           // the last item is showing
  showPrev: boolean;       // there is an earlier item to go back to
  showNext: boolean;
  showReplay: boolean;     // only once the last item is showing
};

export type SceneOpts = {
  palette: GiftPalette;
  fontFamily: string;                 // CSS font-family used on letters and photos, e.g. '"Kaushan Script", cursive'
  onUI: (s: SceneUI) => void;
  onStart: () => void;                // the first tap on the box (a good moment to ask the server to open the gift)
  onOpened?: () => void;              // only for an empty item list (Ultimate Gift): the box is open, carry on
  onSongTap: () => void;              // the person tapped the record player: start / stop the real song
  onSongStop: () => void;             // the scene needs the song stopped (item dropped, replay)
  onVideoTap?: (load: () => Promise<string>) => void; // the person tapped a video: the page plays it
};

export type GiftScene = {
  setItems(items: SceneItem[]): Promise<void>;
  setSongPlaying(on: boolean): void;
  setSongHint(text: string | null): void;
  next(): void;
  prev(): void;
  advance(): void;
  closeRead(): void;
  reset(): void;
  dispose(): void;
};

export function createGiftScene(stage: HTMLElement, canvas: HTMLCanvasElement, opts: SceneOpts): GiftScene {
  var PAL = opts.palette, FAM = opts.fontFamily;
  var renderer = new T.WebGLRenderer({ canvas: canvas, antialias: true, alpha: true }); // throws when WebGL is missing
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = T.PCFSoftShadowMap;
  var disposed = false, raf = 0;

  /* ---------- helpers ---------- */
  function clamp01(x) { return x < 0 ? 0 : x > 1 ? 1 : x; }
  function lerp(a, b, t) { return a + (b - a) * t; }
  function smooth(t) { t = clamp01(t); return t * t * (3 - 2 * t); }
  function easeOutCubic(t) { return 1 - Math.pow(1 - t, 3); }
  function easeOutBack(t, s) { s = s || 1.6; var c = t - 1; return 1 + c * c * ((s + 1) * c + s); }
  function rnd(a, b) { return a + Math.random() * (b - a); }

  /* ---------- scene, camera, lights ---------- */
  var scene = new T.Scene();
  var camera = new T.PerspectiveCamera(36, 1, 1, 60);
  var target = new T.Vector3(0, 2.3, 0);
  var camElev = 0.4, camDist = 10.2, px = 0, py = 0, pxS = 0, pyS = 0;
  scene.add(new T.HemisphereLight(0xfff4f8, 0xe3d2f3, 0.7));
  var sun = new T.DirectionalLight(0xffffff, 0.62);
  sun.position.set(3.5, 8, 5.5); sun.castShadow = true; sun.shadow.mapSize.set(1024, 1024);
  sun.shadow.camera.left = -5; sun.shadow.camera.right = 5; sun.shadow.camera.top = 5; sun.shadow.camera.bottom = -5;
  sun.shadow.camera.near = 1; sun.shadow.camera.far = 25; sun.shadow.bias = -0.0008;
  scene.add(sun);

  /* ---------- textures ---------- */
  var maxAniso = renderer.capabilities.getMaxAnisotropy();
  function mkCanvas(w, h) { var c = document.createElement("canvas"); c.width = w; c.height = h; return c; }
  function paperTex(base, size) {
    var c = mkCanvas(size, size), g = c.getContext("2d"), i, x, y, a;
    g.fillStyle = base; g.fillRect(0, 0, size, size);
    for (i = 0; i < 700; i++) {
      x = rnd(0, size); y = rnd(0, size); a = rnd(0, Math.PI * 2);
      g.strokeStyle = Math.random() < .55 ? "rgba(255,255,255,.22)" : "rgba(190,90,125,.11)"; g.lineWidth = rnd(.6, 1.3);
      g.beginPath(); g.moveTo(x, y);
      g.quadraticCurveTo(x + Math.cos(a) * 6, y + Math.sin(a) * 6, x + Math.cos(a + .6) * rnd(8, 18), y + Math.sin(a + .6) * rnd(8, 18)); g.stroke();
    }
    for (i = 0; i < 260; i++) { g.fillStyle = Math.random() < .5 ? "rgba(255,255,255,.25)" : "rgba(180,80,115,.10)"; g.fillRect(rnd(0, size), rnd(0, size), rnd(.8, 1.8), rnd(.8, 1.8)); }
    var t = new T.CanvasTexture(c); t.wrapS = t.wrapT = T.RepeatWrapping; t.anisotropy = maxAniso; return t;
  }
  function tapeTex() {
    var c = mkCanvas(64, 64), g = c.getContext("2d");
    g.fillStyle = PAL.tape; g.fillRect(0, 0, 64, 64);
    var hl = g.createLinearGradient(0, 0, 64, 0);
    hl.addColorStop(0, "rgba(255,255,255,0)"); hl.addColorStop(.5, "rgba(255,255,255,.35)"); hl.addColorStop(1, "rgba(255,255,255,0)");
    g.fillStyle = hl; g.fillRect(0, 0, 64, 64);
    g.fillStyle = PAL.tapeEdge; g.fillRect(0, 0, 7, 64); g.fillRect(57, 0, 7, 64);
    g.fillStyle = "rgba(255,255,255,.35)"; g.fillRect(7, 0, 1.5, 64); g.fillRect(55.5, 0, 1.5, 64);
    var t = new T.CanvasTexture(c); t.wrapS = t.wrapT = T.RepeatWrapping; t.anisotropy = maxAniso; return t;
  }
  function radialTex(stops, size) {
    var c = mkCanvas(size, size), g = c.getContext("2d");
    var gr = g.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
    for (var i = 0; i < stops.length; i++) gr.addColorStop(stops[i][0], stops[i][1]);
    g.fillStyle = gr; g.fillRect(0, 0, size, size); return new T.CanvasTexture(c);
  }
  function starTex() {
    var c = mkCanvas(64, 64), g = c.getContext("2d");
    var gr = g.createRadialGradient(32, 32, 0, 32, 32, 30);
    gr.addColorStop(0, "rgba(255,255,255,1)"); gr.addColorStop(.25, "rgba(255,255,255,.55)"); gr.addColorStop(1, "rgba(255,255,255,0)");
    g.fillStyle = gr; g.fillRect(0, 0, 64, 64); g.fillStyle = "#fff";
    g.beginPath(); g.moveTo(32, 2); g.quadraticCurveTo(34, 30, 62, 32); g.quadraticCurveTo(34, 34, 32, 62); g.quadraticCurveTo(30, 34, 2, 32); g.quadraticCurveTo(30, 30, 32, 2); g.fill();
    return new T.CanvasTexture(c);
  }
  function drawHeart(g, x, y, s, col) {
    g.save(); g.translate(x, y); g.scale(s, s);
    g.beginPath(); g.moveTo(0, -0.3);
    g.bezierCurveTo(0, -0.9, -1, -0.9, -1, -0.2); g.bezierCurveTo(-1, 0.3, -0.3, 0.6, 0, 1);
    g.bezierCurveTo(0.3, 0.6, 1, 0.3, 1, -0.2); g.bezierCurveTo(1, -0.9, 0, -0.9, 0, -0.3);
    g.closePath(); g.fillStyle = col; g.fill(); g.restore();
  }
  function drawFlower(g, x, y, r) {
    g.save(); g.translate(x, y);
    for (var i = 0; i < 6; i++) { g.rotate(Math.PI / 3); g.beginPath(); g.ellipse(r * .62, 0, r * .5, r * .28, 0, 0, Math.PI * 2); g.fillStyle = i % 2 ? "#f7b2cd" : "#f9c5d9"; g.fill(); }
    g.beginPath(); g.arc(0, 0, r * .26, 0, Math.PI * 2); g.fillStyle = "#f2c96b"; g.fill(); g.restore();
  }
  function drawNote(g, x, y, s, col) { // a little eighth note, centred on x,y
    g.save(); g.translate(x, y); g.scale(s, s); g.fillStyle = col; g.strokeStyle = col; g.lineWidth = 0.16; g.lineCap = "round";
    g.beginPath(); g.ellipse(-0.3, 0.55, 0.3, 0.22, -0.35, 0, Math.PI * 2); g.fill();
    g.beginPath(); g.moveTo(-0.02, 0.5); g.lineTo(-0.02, -0.7); g.quadraticCurveTo(0.1, -0.35, 0.5, -0.2); g.stroke(); g.restore();
  }
  function ink(g, text, x, y, maxW, lw) { // fill + a thin outline in the same colour: a heavier brush stroke
    g.fillText(text, x, y, maxW); g.save(); g.strokeStyle = g.fillStyle; g.lineWidth = lw; g.lineJoin = "round"; g.strokeText(text, x, y, maxW); g.restore();
  }
  function pill(g, cx, cy, w, h, col) {
    var r = h / 2, x = cx - w / 2, y = cy - h / 2;
    g.beginPath(); g.moveTo(x + r, y); g.lineTo(x + w - r, y); g.arc(x + w - r, y + r, r, -Math.PI / 2, Math.PI / 2);
    g.lineTo(x + r, y + h); g.arc(x + r, y + r, r, Math.PI / 2, Math.PI * 1.5); g.closePath(); g.fillStyle = col; g.fill();
  }

  /* ---------- letters: word wrap + pages ---------- */
  var LW = 1.3, mctx = mkCanvas(8, 8).getContext("2d");
  var TXT_W = 380, PW = 560, PH = 741;
  function wrapText(text, size, maxW) {
    maxW = maxW || TXT_W;
    mctx.font = size + "px " + FAM;
    var out = [], paras = String(text).replace(/\r/g, "").split("\n");
    paras.forEach(function (p) {
      if (!p.trim()) { out.push(""); return; }
      var words = p.split(/\s+/), line = "";
      words.forEach(function (w) {
        while (mctx.measureText(w).width > maxW) { // a very long word: break it
          var k = w.length; while (k > 1 && mctx.measureText(w.slice(0, k)).width > maxW) k--;
          if (line) { out.push(line); line = ""; }
          out.push(w.slice(0, k)); w = w.slice(k);
        }
        var test = line ? line + " " + w : w;
        if (line && mctx.measureText(test).width > maxW) { out.push(line); line = w; } else line = test;
      });
      if (line) out.push(line);
    });
    return out;
  }
  // A photo's words go under the picture on the same card. The picture shrinks a little (and then the writing) to make room;
  // whatever still doesn't fit comes out as a letter right after the photo. The card is never taller than a letter.
  function captionLayout(text) {
    var t = String(text || "").trim();
    if (!t) return { H: 700, side: 480, size: 38, lh: 44, lines: [], rest: "" };
    var sizes = [36, 32, 30, 28, 26, 24], i, size, lh, lines, need, side;
    for (i = 0; i < sizes.length; i++) {
      size = sizes[i]; lh = Math.round(size * 1.3); lines = wrapText(t, size, 460); need = lines.length * lh;
      side = Math.min(480, PH - 138 - need);
      if (side >= (size >= 30 ? 400 : 340)) return { H: Math.max(700, 40 + side + 34 + size + (lines.length - 1) * lh + 70), side: side, size: size, lh: lh, lines: lines, rest: "" };
    }
    size = 26; lh = 34; side = 340; lines = wrapText(t, size, 460);
    var cap = Math.max(1, Math.floor((PH - 138 - side) / lh)), rest = lines.slice(cap).map(function (l) { return l || "\n"; }).join(" ").replace(/ ?\n ?/g, "\n").trim();
    lines = lines.slice(0, cap);
    return { H: Math.max(700, 40 + side + 34 + size + (lines.length - 1) * lh + 70), side: side, size: size, lh: lh, lines: lines, rest: rest };
  }
  function titleLines(title) {
    if (!title) return { size: 0, lines: [] };
    for (var s = 74; s >= 44; s -= 4) { mctx.font = s + "px " + FAM; if (mctx.measureText(title).width <= 430) return { size: s, lines: [title] }; }
    var parts = wrapText2(title, 40, 430); return { size: 40, lines: parts.slice(0, 2) };
  }
  function wrapText2(text, size, maxW) {
    mctx.font = size + "px " + FAM; var words = text.split(/\s+/), out = [], line = "";
    words.forEach(function (w) { var t = line ? line + " " + w : w; if (line && mctx.measureText(t).width > maxW) { out.push(line); line = w; } else line = t; });
    if (line) out.push(line); return out;
  }
  // Turns one letter into one or more pages that each fit on the paper.
  function layoutLetter(cfg) {
    var hasText = cfg.text != null && String(cfg.text).trim() !== "";
    var hd = titleLines(cfg.title || ""), extra = hd.lines.length > 1 ? 44 : 0;
    var firstTop = (hd.lines.length ? 345 : 250) + extra, bottom = cfg.hint ? 598 : 640, restTop = 160;
    var size, lines, lh, pages = [];
    if (!hasText) { // a few short lines, as typed in the demo
      pages.push({ size: 40, lh: 52, lines: (cfg.lines || []).slice(0, 7) });
    } else {
      var fitted = false;
      for (size = 40; size >= 28; size -= 2) {
        lines = wrapText(cfg.text, size); lh = size * 1.32;
        if (lines.length * lh <= bottom - firstTop) { pages.push({ size: size, lh: lh, lines: lines }); fitted = true; break; }
      }
      if (!fitted) {
        size = 30; lh = size * 1.32; lines = wrapText(cfg.text, size);
        var capFirst = Math.max(3, Math.floor((bottom - firstTop) / lh)), capRest = Math.max(4, Math.floor((640 - restTop) / lh)), at = 0;
        pages.push({ size: size, lh: lh, lines: lines.slice(0, capFirst) }); at = capFirst;
        while (at < lines.length) { pages.push({ size: size, lh: lh, lines: lines.slice(at, at + capRest) }); at += capRest; }
      }
    }
    return pages.map(function (p, i) {
      return { kicker: cfg.kicker, head: i === 0 ? hd : null, extra: extra, hint: i === 0 ? cfg.hint : "", size: p.size, lh: p.lh, lines: p.lines, page: i, pages: pages.length, top: i === 0 ? firstTop : restTop };
    });
  }
  function letterTex(pg) {
    var S = 2, c = mkCanvas(PW * S, PH * S), g = c.getContext("2d");
    g.scale(S, S);
    var W = PW, H = PH;
    g.fillStyle = "#fcf7ea"; g.fillRect(0, 0, W, H);
    var v = g.createRadialGradient(W / 2, H / 2, H * .22, W / 2, H / 2, H * .78);
    v.addColorStop(0, "rgba(255,255,255,0)"); v.addColorStop(1, "rgba(240,195,212,.38)"); g.fillStyle = v; g.fillRect(0, 0, W, H);
    g.strokeStyle = "#f0a9c6"; g.lineWidth = 3; g.strokeRect(24, 24, W - 48, H - 48);
    g.strokeStyle = "rgba(240,169,198,.7)"; g.lineWidth = 1.2; g.setLineDash([5, 6]); g.strokeRect(36, 36, W - 72, H - 72); g.setLineDash([]);
    drawFlower(g, 62, 62, 26); drawFlower(g, W - 62, 62, 26); drawFlower(g, 62, H - 62, 26); drawFlower(g, W - 62, H - 62, 26);
    g.textAlign = "center"; g.textBaseline = "alphabetic";
    if (pg.head) {
      drawHeart(g, W / 2, 120, 15, "#d94f8d");
      g.fillStyle = "#8a6a80"; g.font = "22px " + FAM;
      if ("letterSpacing" in g) g.letterSpacing = "4px";
      g.fillText(pg.kicker || "A LITTLE NOTE", W / 2 + 2, 172);
      if ("letterSpacing" in g) g.letterSpacing = "0px";
      var dy = 300;
      if (pg.head.lines.length) {
        g.fillStyle = "#a52d68"; g.font = pg.head.size + "px " + FAM;
        pg.head.lines.forEach(function (ln, i) { ink(g, ln, W / 2, 262 + i * 44, 460, 1.6); });
        dy = 300 + pg.extra;
      } else dy = 205;
      g.strokeStyle = "#f7b2cd"; g.lineWidth = 2;
      g.beginPath(); g.moveTo(150, dy); g.lineTo(250, dy); g.moveTo(310, dy); g.lineTo(410, dy); g.stroke();
      drawHeart(g, W / 2, dy, 9, "#f7b2cd");
    } else {
      drawHeart(g, W / 2, 110, 12, "#f7b2cd");
    }
    g.fillStyle = "#5a2a49"; g.font = pg.size + "px " + FAM;
    for (var i = 0; i < pg.lines.length; i++) ink(g, pg.lines[i], W / 2, pg.top + pg.size + i * pg.lh, TXT_W + 20, 0.9);
    if (pg.hint) {
      g.font = "24px " + FAM; var hw = Math.min(440, g.measureText(pg.hint).width + 44);
      pill(g, W / 2, 628, hw, 40, "#efe7fb"); g.fillStyle = "#5a2a49"; g.fillText(pg.hint, W / 2, 637, 400);
    }
    drawHeart(g, W / 2, 678, 15, "#d94f8d");
    var t = new T.CanvasTexture(c); t.anisotropy = maxAniso; return t;
  }

  // a polaroid (photo or video poster): a soft placeholder until the real picture has loaded
  function resolveSrc(src) { return Promise.resolve(typeof src === "function" ? src() : src); }
  function drawCover(g, el, w, h, x0, side) { var s = Math.max(side / w, side / h), dw = w * s, dh = h * s; g.drawImage(el, x0 + (side - dw) / 2, 40 + (side - dh) / 2, dw, dh); }
  function photoTex(cfg, isVideo, lay) {
    var W = 560, H = lay.H, side = lay.side, x0 = (W - side) / 2, k = side / 480;
    var c = mkCanvas(W, H), g = c.getContext("2d"), t = new T.CanvasTexture(c), started = false;
    t.anisotropy = maxAniso;
    function badge() { // a play button on top of a video
      var cy = 40 + side / 2;
      g.save(); g.fillStyle = "rgba(255,255,255,.9)"; g.beginPath(); g.arc(W / 2, cy, 62, 0, Math.PI * 2); g.fill();
      g.fillStyle = "#d94f8d"; g.beginPath(); g.moveTo(W / 2 - 18, cy - 32); g.lineTo(W / 2 + 32, cy); g.lineTo(W / 2 - 18, cy + 32); g.closePath(); g.fill(); g.restore();
    }
    function frame(drawPic) {
      g.fillStyle = "#fffdf8"; g.fillRect(0, 0, W, H);
      g.strokeStyle = "#f0a9c6"; g.lineWidth = 3; g.strokeRect(6, 6, W - 12, H - 12);
      g.save(); g.beginPath(); g.rect(x0, 40, side, side); g.clip(); drawPic(); g.restore();
      g.strokeStyle = "rgba(90,42,73,.15)"; g.lineWidth = 2; g.strokeRect(x0, 40, side, side);
      if (isVideo) badge();
      g.textAlign = "center"; g.fillStyle = "#5a2a49"; g.font = lay.size + "px " + FAM;
      for (var i = 0; i < lay.lines.length; i++) ink(g, lay.lines[i], W / 2, 40 + side + 34 + lay.size + i * lay.lh, 470, 1); // the words under the picture
      drawHeart(g, W / 2, H - 44, 13, "#d94f8d");
      t.needsUpdate = true;
    }
    frame(function () {
      g.save(); g.translate(x0 - 40 * k, 40 - 40 * k); g.scale(k, k); // the placeholder is drawn for a 480 square; scale it to this one
      var gr = g.createLinearGradient(0, 40, 0, 520);
      if (isVideo) { gr.addColorStop(0, "#4a3a56"); gr.addColorStop(1, "#2b2033"); } else { gr.addColorStop(0, "#f9c5d9"); gr.addColorStop(1, "#d9c6f0"); }
      g.fillStyle = gr; g.fillRect(40, 40, 480, 480);
      if (!cfg.src) { // the demo picture
        g.fillStyle = "rgba(255,240,170,.95)"; g.beginPath(); g.arc(390, 170, 50, 0, Math.PI * 2); g.fill();
        g.fillStyle = "#e9a9c6"; g.beginPath(); g.moveTo(40, 520); g.lineTo(190, 300); g.lineTo(320, 470); g.lineTo(400, 380); g.lineTo(520, 520); g.fill();
        g.fillStyle = "#c9a8ea"; g.beginPath(); g.moveTo(40, 520); g.lineTo(130, 420); g.lineTo(250, 520); g.fill();
      }
      if (!isVideo) drawHeart(g, 280, 280, 22, "rgba(255,255,255,.85)");
      g.restore();
    });
    function begin() { // fetch and draw the real picture (once)
      if (started || !cfg.src) return; started = true;
      resolveSrc(cfg.src).then(function (url) {
        if (disposed) return;
        if (isVideo) {
          var v = document.createElement("video"); v.muted = true; v.playsInline = true; v.preload = "auto"; v.crossOrigin = "anonymous";
          v.onloadeddata = function () { try { v.currentTime = Math.min(0.1, (v.duration || 1) / 2); } catch (e) { /* keep the placeholder */ } };
          v.onseeked = function () { if (disposed) return; frame(function () { drawCover(g, v, v.videoWidth || 480, v.videoHeight || 480, x0, side); }); v.removeAttribute("src"); v.load(); };
          v.src = url;
        } else {
          var im = new Image(); im.crossOrigin = "anonymous"; im.referrerPolicy = "no-referrer";
          im.onload = function () { if (!disposed) frame(function () { drawCover(g, im, im.width, im.height, x0, side); }); };
          im.src = url;
        }
      }).catch(function () { /* the placeholder stays */ });
    }
    if (typeof cfg.src === "string" && !isVideo) begin();
    t.userData = { begin: begin };
    return t;
  }

  /* ---------- dimensions ---------- */
  var HW = 1.0, HB = 1.25, HL = 0.4, LHW = 1.04, HT = HB + HL, WALL = 0.08, YAW = 0.5;

  /* ---------- the gift ---------- */
  var gift = new T.Group(); gift.rotation.y = YAW; scene.add(gift);
  var outerMat = new T.MeshStandardMaterial({ map: paperTex(PAL.paper, 256), roughness: .92, metalness: 0 });
  var innerMat = new T.MeshStandardMaterial({ color: PAL.inner, roughness: 1 });
  function wall(w, h, d, x, y, z, innerFace) {
    var mats = [outerMat, outerMat, outerMat, outerMat, outerMat, outerMat];
    if (innerFace !== undefined) mats[innerFace] = innerMat;
    var m = new T.Mesh(new T.BoxGeometry(w, h, d), mats);
    m.position.set(x, y, z); m.castShadow = true; m.receiveShadow = true; gift.add(m); return m;
  }
  wall(2 * HW, HB, WALL, 0, HB / 2, HW - WALL / 2, 5);
  wall(2 * HW, HB, WALL, 0, HB / 2, -HW + WALL / 2, 4);
  wall(WALL, HB, 2 * HW - 2 * WALL, -HW + WALL / 2, HB / 2, 0, 0);
  wall(WALL, HB, 2 * HW - 2 * WALL, HW - WALL / 2, HB / 2, 0, 1);
  wall(2 * HW, WALL, 2 * HW, 0, WALL / 2, 0, 2);
  (function () { // crinkled tissue paper
    var s = 2 * HW - 2 * WALL - 0.03, geo = new T.PlaneGeometry(s, s, 14, 14);
    geo.rotateX(-Math.PI / 2);
    var p = geo.attributes.position;
    for (var i = 0; i < p.count; i++) p.setY(i, rnd(-0.045, 0.045));
    geo.computeVertexNormals();
    var m = new T.Mesh(geo, new T.MeshStandardMaterial({ color: 0xfff1f6, roughness: 1, flatShading: true, side: T.DoubleSide }));
    m.position.y = HB - 0.36; m.receiveShadow = true; gift.add(m);
  })();
  var lidPivot = new T.Group(); lidPivot.position.set(0, HB, -LHW); gift.add(lidPivot);
  var lid = new T.Mesh(new T.BoxGeometry(2 * LHW, HL, 2 * LHW), [outerMat, outerMat, outerMat, new T.MeshStandardMaterial({ color: PAL.inner, roughness: 1 }), outerMat, outerMat]);
  lid.position.set(0, HL / 2, LHW); lid.castShadow = true; lid.receiveShadow = true; lidPivot.add(lid);
  var proxy = new T.Mesh(new T.BoxGeometry(2.6, 3.0, 2.6), new T.MeshBasicMaterial({ visible: false }));
  proxy.position.y = 1.4; gift.add(proxy);

  /* ---------- tapes ---------- */
  var tapeMap = tapeTex(), SW = 0.17;
  function buildPath(e) {
    var P = [[HW + e, 0.03], [HW + e, HB - 0.05], [LHW + e, HB + 0.05], [LHW + e, HT + e], [-LHW - e, HT + e], [-LHW - e, HB + 0.05], [-HW - e, HB - 0.05], [-HW - e, 0.03]];
    var it, i;
    for (it = 0; it < 2; it++) {
      var Q = [P[0]];
      for (i = 0; i < P.length - 1; i++) {
        var a = P[i], b = P[i + 1];
        Q.push([.75 * a[0] + .25 * b[0], .75 * a[1] + .25 * b[1]]); Q.push([.25 * a[0] + .75 * b[0], .25 * a[1] + .75 * b[1]]);
      }
      Q.push(P[P.length - 1]); P = Q;
    }
    var cum = [0];
    for (i = 1; i < P.length; i++) cum.push(cum[i - 1] + Math.hypot(P[i][0] - P[i - 1][0], P[i][1] - P[i - 1][1]));
    var L = cum[cum.length - 1], n = Math.max(8, Math.round(L / 0.05)) + 1, ds = L / (n - 1), u = [], v = [], j = 0, k;
    for (k = 0; k < n; k++) {
      var s = Math.min(k * ds, L);
      while (j < cum.length - 2 && cum[j + 1] < s) j++;
      var seg = (cum[j + 1] - cum[j]) || 1, t = (s - cum[j]) / seg;
      u.push(P[j][0] + (P[j + 1][0] - P[j][0]) * t); v.push(P[j][1] + (P[j + 1][1] - P[j][1]) * t);
    }
    var tu = [], tv = [], nu = [], nv = [];
    for (k = 0; k < n; k++) {
      var a0 = Math.max(k - 1, 0), b0 = Math.min(k + 1, n - 1), dx = u[b0] - u[a0], dy = v[b0] - v[a0], l = Math.hypot(dx, dy) || 1;
      tu.push(dx / l); tv.push(dy / l); nu.push(dy / l); nv.push(-dx / l);
    }
    return { n: n, ds: ds, L: L, u: u, v: v, tu: tu, tv: tv, nu: nu, nv: nv };
  }
  function phi(tau) { return 1.11 * Math.log(1 + 3.2 * tau); }
  function Strap(kind, eps) {
    var self = this;
    this.kind = kind; this.path = buildPath(eps); this.L = this.path.L;
    this.group = new T.Group(); gift.add(this.group);
    var n = this.path.n, i;
    this.pos = new Float32Array(n * 2 * 3);
    var uv = new Float32Array(n * 2 * 2), idx = [];
    for (i = 0; i < n; i++) { uv[i * 4] = 0; uv[i * 4 + 1] = i * this.path.ds * 1.6; uv[i * 4 + 2] = 1; uv[i * 4 + 3] = i * this.path.ds * 1.6; }
    for (i = 0; i < n - 1; i++) { var a = 2 * i, b = a + 1, c = a + 2, d = a + 3; idx.push(a, c, b, b, c, d); }
    this.geo = new T.BufferGeometry();
    this.posAttr = new T.BufferAttribute(this.pos, 3); this.posAttr.setUsage(T.DynamicDrawUsage);
    this.geo.setAttribute("position", this.posAttr); this.geo.setAttribute("uv", new T.BufferAttribute(uv, 2)); this.geo.setIndex(idx);
    this.front = new T.MeshStandardMaterial({ map: tapeMap, roughness: .55, metalness: 0, side: T.FrontSide });
    this.back = new T.MeshStandardMaterial({ color: 0xf1e8fb, roughness: .8, side: T.BackSide });
    [this.front, this.back].forEach(function (mat) {
      var m = new T.Mesh(self.geo, mat); m.frustumCulled = false; m.raycast = function () {}; m.renderOrder = 1; self.group.add(m);
    });
    this.frontPos = new T.Vector3(); this.setF(0, 0);
  }
  Strap.prototype.map = function (u, v, a) { return this.kind === "A" ? [a, v, u] : [u, v, -a]; };
  Strap.prototype.dir = function (a, b) { return this.kind === "A" ? [0, b, a] : [a, b, 0]; };
  Strap.prototype.axis = function () { return this.kind === "A" ? [1, 0, 0] : [0, 0, -1]; };
  Strap.prototype.put = function (i, cu, cv, nu, nv, tw) {
    var c = this.map(cu, cv, 0), ax = this.axis(), n3 = this.dir(nu, nv), co = Math.cos(tw), si = Math.sin(tw), p = this.pos, o = i * 6;
    for (var q = 0; q < 3; q++) { var side = ax[q] * co + n3[q] * si; p[o + q] = c[q] + side * SW; p[o + 3 + q] = c[q] - side * SW; }
  };
  Strap.prototype.setF = function (f, time) {
    var P = this.path, n = P.n, ds = P.ds, i;
    f = Math.max(0, Math.min(P.L, f));
    var m = Math.ceil(f / ds - 1e-6); if (m < 0) m = 0; if (m > n) m = n;
    for (i = m; i < n; i++) this.put(i, P.u[i], P.v[i], P.nu[i], P.nv[i], 0);
    var fi = Math.min(Math.floor(f / ds), n - 2), fr = (f - fi * ds) / ds;
    var Pu = lerp(P.u[fi], P.u[fi + 1], fr), Pv = lerp(P.v[fi], P.v[fi + 1], fr);
    var Tu = lerp(P.tu[fi], P.tu[fi + 1], fr), Tv = lerp(P.tv[fi], P.tv[fi + 1], fr);
    var tl = Math.hypot(Tu, Tv) || 1; Tu /= tl; Tv /= tl;
    var Nu = Tv, Nv = -Tu, cu = Pu, cv = Pv, tprev = 0;
    for (i = m - 1; i >= 0; i--) {
      var tau = f - i * ds, mid = (tau + tprev) / 2, ph = phi(mid), co = Math.cos(ph), si = Math.sin(ph);
      var du = -co * Tu + si * Nu, dv = -co * Tv + si * Nv;
      cu += du * (tau - tprev); cv += dv * (tau - tprev); tprev = tau;
      this.put(i, cu, cv, -dv, du, 0.9 * smooth(tau / 0.7) * Math.sin(tau * 2.6 + time * 6));
    }
    this.posAttr.needsUpdate = true; this.geo.computeVertexNormals();
    var fp = this.map(Pu, Pv, 0); this.frontPos.set(fp[0], fp[1], fp[2]);
  };
  Strap.prototype.reset = function () {
    this.group.visible = true; this.group.position.set(0, 0, 0); this.group.rotation.set(0, 0, 0);
    setFade([this.front, this.back], 1); this.setF(0, 0);
  };
  function setFade(mats, o) {
    mats.forEach(function (m) { var t = o < 1; if (m.transparent !== t) { m.transparent = t; m.needsUpdate = true; } m.opacity = o; });
  }
  var strapA = new Strap("A", 0.03), strapB = new Strap("B", 0.05);

  /* ---------- the bow ---------- */
  var bow = new T.Group(), BOW_Y = HT + 0.07, bowMats = [];
  bow.position.set(0, BOW_Y, 0); gift.add(bow);
  function bowMat(color, extra) { var m = new T.MeshStandardMaterial(Object.assign({ color: color, roughness: .6 }, extra || {})); bowMats.push(m); return m; }
  (function () {
    var main = bowMat(PAL.bow), ribbon = bowMat(PAL.bowTail, { side: T.DoubleSide });
    var knot = new T.Mesh(new T.SphereGeometry(0.15, 20, 14), main); knot.scale.set(1.1, .85, 1); knot.position.y = 0.12; knot.castShadow = true; bow.add(knot);
    [-1, 1].forEach(function (sd) {
      var loop = new T.Group();
      var ring = new T.Mesh(new T.TorusGeometry(0.27, 0.07, 10, 28), main); ring.scale.set(1, 1, .6); ring.castShadow = true; loop.add(ring);
      var web = new T.Mesh(new T.CircleGeometry(0.27, 24), ribbon); web.position.z = -0.005; loop.add(web);
      loop.position.set(sd * 0.34, 0.3, 0); loop.rotation.z = -sd * 0.38; loop.rotation.y = sd * -0.25; bow.add(loop);
      var sh = new T.Shape(); sh.moveTo(0, 0); sh.lineTo(0.17, 0); sh.lineTo(0.17, -0.55); sh.lineTo(0.085, -0.46); sh.lineTo(0, -0.55); sh.lineTo(0, 0);
      var tail = new T.Mesh(new T.ShapeGeometry(sh), ribbon);
      tail.rotation.x = -Math.PI / 2; tail.rotation.z = sd * 0.5; tail.position.set(sd * 0.06 - 0.085 + sd * 0.04, 0.015, 0.12); bow.add(tail);
    });
  })();

  /* ---------- ground, glow ---------- */
  var ground = new T.Mesh(new T.PlaneGeometry(14, 14), new T.ShadowMaterial({ opacity: 0.16 }));
  ground.rotation.x = -Math.PI / 2; ground.receiveShadow = true; scene.add(ground);
  var blob = new T.Mesh(new T.PlaneGeometry(5, 5),
    new T.MeshBasicMaterial({ map: radialTex([[0, "rgba(120,50,90,.32)"], [.55, "rgba(120,50,90,.12)"], [1, "rgba(120,50,90,0)"]], 128), transparent: true, depthWrite: false }));
  blob.rotation.x = -Math.PI / 2; blob.position.y = 0.004; scene.add(blob);
  var glow = new T.Sprite(new T.SpriteMaterial({
    map: radialTex([[0, "rgba(255,238,170,.95)"], [.4, "rgba(255,214,235,.45)"], [1, "rgba(255,214,235,0)"]], 256), transparent: true, depthWrite: false, opacity: 0
  }));
  glow.scale.set(8, 8, 1); glow.position.set(0, 3.3, -1.8); scene.add(glow);

  /* ---------- sparkles ---------- */
  var MAXP = 260;
  var P = { pos: new Float32Array(MAXP * 3), vel: new Float32Array(MAXP * 3), col: new Float32Array(MAXP * 3),
            size: new Float32Array(MAXP), alpha: new Float32Array(MAXP), life: new Float32Array(MAXP), max: new Float32Array(MAXP), base: new Float32Array(MAXP) };
  var pGeo = new T.BufferGeometry();
  pGeo.setAttribute("position", new T.BufferAttribute(P.pos, 3)); pGeo.setAttribute("aCol", new T.BufferAttribute(P.col, 3));
  pGeo.setAttribute("aSize", new T.BufferAttribute(P.size, 1)); pGeo.setAttribute("aAlpha", new T.BufferAttribute(P.alpha, 1));
  var pMat = new T.ShaderMaterial({
    uniforms: { uMap: { value: starTex() }, uK: { value: 600 } },
    vertexShader: "attribute float aSize; attribute float aAlpha; attribute vec3 aCol; uniform float uK; varying float vA; varying vec3 vC;" +
      "void main(){ vA=aAlpha; vC=aCol; vec4 mv=modelViewMatrix*vec4(position,1.0); gl_PointSize=aSize*uK/(-mv.z); gl_Position=projectionMatrix*mv; }",
    fragmentShader: "uniform sampler2D uMap; varying float vA; varying vec3 vC; void main(){ vec4 t=texture2D(uMap,gl_PointCoord); gl_FragColor=vec4(vC,t.a*vA); }",
    transparent: true, depthWrite: false
  });
  var points = new T.Points(pGeo, pMat); points.frustumCulled = false; points.renderOrder = 5; scene.add(points);
  var palette = [[1, .78, .86], [.97, .55, .75], [.85, .78, .98], [1, .9, .55], [1, 1, 1]], pNext = 0, pGrav = 2.2;
  function emit(x, y, z, n, speed, up) {
    for (var k = 0; k < n; k++) {
      var i = pNext; pNext = (pNext + 1) % MAXP;
      var a = rnd(0, Math.PI * 2), sp = rnd(.3, 1) * speed, c = palette[(Math.random() * palette.length) | 0];
      P.pos[i * 3] = x; P.pos[i * 3 + 1] = y; P.pos[i * 3 + 2] = z;
      P.vel[i * 3] = Math.cos(a) * sp; P.vel[i * 3 + 1] = rnd(.4, 1) * up; P.vel[i * 3 + 2] = Math.sin(a) * sp;
      P.col[i * 3] = c[0]; P.col[i * 3 + 1] = c[1]; P.col[i * 3 + 2] = c[2];
      P.max[i] = P.life[i] = rnd(.7, 1.5); P.base[i] = rnd(.16, .32); P.size[i] = P.base[i]; P.alpha[i] = 1;
    }
  }
  function updateParticles(dt) {
    for (var i = 0; i < MAXP; i++) {
      if (P.life[i] <= 0) { P.alpha[i] = 0; P.size[i] = 0; continue; }
      P.life[i] -= dt; P.vel[i * 3 + 1] -= pGrav * dt;
      var d = Math.exp(-1.4 * dt); P.vel[i * 3] *= d; P.vel[i * 3 + 2] *= d;
      P.pos[i * 3] += P.vel[i * 3] * dt; P.pos[i * 3 + 1] += P.vel[i * 3 + 1] * dt; P.pos[i * 3 + 2] += P.vel[i * 3 + 2] * dt;
      var r = clamp01(P.life[i] / P.max[i]); P.alpha[i] = Math.min(1, r * 2.2); P.size[i] = P.base[i] * (.45 + .55 * r);
    }
    pGeo.attributes.position.needsUpdate = true; pGeo.attributes.aAlpha.needsUpdate = true; pGeo.attributes.aSize.needsUpdate = true; pGeo.attributes.aCol.needsUpdate = true;
  }
  function clearParticles() { for (var i = 0; i < MAXP; i++) { P.life[i] = 0; P.alpha[i] = 0; P.size[i] = 0; } }
  clearParticles();

  /* ---------- tiny animation runner ---------- */
  var now = 0, anims = [];
  function anim(dur, fn, done, delay) { anims.push({ t0: now + (delay || 0), dur: dur, fn: fn, done: done }); }
  function runAnims() {
    var cur = anims; anims = []; // anims started by callbacks land in the fresh array
    for (var i = 0; i < cur.length; i++) {
      var a = cur[i], p = (now - a.t0) / a.dur;
      if (p < 0) { anims.push(a); continue; }
      if (p >= 1) { a.fn(1); if (a.done) a.done(); } else { a.fn(p); anims.push(a); }
    }
  }

  /* ---------- state ---------- */
  var step = 0, busy = false, revealed = false, readMode = false, rb = 0, idleAmp = 1, wobAmp = 0, wobT0 = -10;
  var idx = 0, groundCount = 0, worldTmp = new T.Vector3(), waiting = false, started = false, itemsReady = false, songHint = null;
  var HINTS = ["Tap the gift to rip the first tape", "Nice! Tap again to rip the second tape", "One more tap to open the lid"];
  var items = [];
  function emitUI() {
    if (disposed) return;
    var it = items[idx], hint;
    if (readMode) hint = "Tap anywhere to close";
    else if (step < 3) hint = HINTS[step];
    else if (waiting || !it) hint = "Opening your gift…";
    else hint = (it.type === "song" && songHint) ? songHint : (it.playing ? it.hintOn : it.hint);
    opts.onUI({
      step: step, hint: hint, revealed: revealed, busy: busy, readMode: readMode, waiting: waiting, idx: idx, count: items.length,
      last: revealed && items.length > 0 && idx === items.length - 1,
      showPrev: revealed && !busy && !readMode && idx > 0,
      showNext: revealed && !busy && !readMode && idx < items.length - 1,
      showReplay: revealed && !busy && !readMode && items.length > 0 && idx === items.length - 1
    });
  }
  var updateUI = emitUI, syncButtons = emitUI;
  function kick(a) { wobAmp = a; wobT0 = now; }

  /* ---------- the things inside the gift ---------- */
  var GROUND_X = 1.8, GROUND_Z = 0.5;
  function mkItem(cfg, g, o) {
    g.rotation.order = "YXZ"; g.visible = false; scene.add(g);
    var it = { cfg: cfg, type: cfg.type, group: g, state: "hidden", slot: null, playing: false, readable: false, tap: function () {}, stop: function () {}, update: function () {}, reset: function () {}, prepare: function () {} };
    for (var k in o) it[k] = o[k];
    return it;
  }
  function shadows(g) { g.traverse(function (m) { if (m.isMesh) m.castShadow = true; }); }
  function std(color, rough, extra) { return new T.MeshStandardMaterial(Object.assign({ color: color, roughness: rough == null ? .6 : rough }, extra || {})); }
  function rbox(w, h, d, r, bev) {
    var s = new T.Shape(), x = -w / 2, y = -h / 2;
    s.moveTo(x + r, y); s.lineTo(x + w - r, y); s.quadraticCurveTo(x + w, y, x + w, y + r); s.lineTo(x + w, y + h - r);
    s.quadraticCurveTo(x + w, y + h, x + w - r, y + h); s.lineTo(x + r, y + h); s.quadraticCurveTo(x, y + h, x, y + h - r); s.lineTo(x, y + r); s.quadraticCurveTo(x, y, x + r, y);
    var g = new T.ExtrudeGeometry(s, { depth: d, bevelEnabled: true, bevelThickness: bev, bevelSize: bev, bevelSegments: 3, curveSegments: 6 });
    g.translate(0, 0, -d / 2); return g;
  }
  function triangle(r) { var s = new T.Shape(); s.moveTo(r, 0); s.lineTo(-r * .6, r * .85); s.lineTo(-r * .6, -r * .85); s.lineTo(r, 0); return new T.ShapeGeometry(s); }

  // letters, photos and videos: a flat card
  function cardItem(cfg, hint, lay) {
    var isPhoto = cfg.type === "photo", isVideo = cfg.type === "video", pic = isPhoto || isVideo;
    var h = pic ? LW * lay.H / 560 : LW * 741 / 560, tex = pic ? photoTex(cfg, isVideo, lay) : letterTex(cfg);
    var g = new T.Group();
    g.add(new T.Mesh(new T.PlaneGeometry(LW, h), new T.MeshStandardMaterial({ map: tex, roughness: .95, emissive: 0xffffff, emissiveMap: tex, emissiveIntensity: .32 })));
    g.add(new T.Mesh(new T.PlaneGeometry(LW, h), new T.MeshStandardMaterial({ color: 0xfcf3e3, roughness: 1, side: T.BackSide })));
    var it = mkItem(cfg, g, { w: LW, h: h, readable: !isVideo, hint: hint, hintOn: hint, sy: HB - 0.25, r0x: -Math.PI / 2, s0: .97, fl: { y: 3.55, z: .9, rx: -.4, s: 1.9 }, gr: { x: -Math.PI / 2, gy: .02, s: .55 } });
    if (tex.userData && tex.userData.begin) it.prepare = tex.userData.begin;
    it.tap = isVideo ? function () { if (opts.onVideoTap) opts.onVideoTap(function () { return resolveSrc(cfg.src); }); } : function () { setRead(true); };
    return it;
  }

  // voice: a little tape recorder. Tap it and the voice plays by itself.
  function voiceItem(cfg) {
    var g = new T.Group(), body = new T.Mesh(rbox(1.5, .98, .3, .16, .04), std(0xcdb8f0, .5));
    g.add(body);
    function add(geo, mat, x, y, z) { var m = new T.Mesh(geo, mat); m.position.set(x, y, z); g.add(m); return m; }
    add(rbox(1.18, .44, .02, .08, .01), std(0x3b2a3f, .5), 0, .18, .195);
    add(new T.BoxGeometry(.6, .03, .01), std(0x8a5a45, .8), 0, .02, .215);
    var glass = add(new T.PlaneGeometry(1.18, .44), new T.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: .1, depthWrite: false }), 0, .18, .245);
    glass.raycast = function () {};
    var reels = [];
    [-.3, .3].forEach(function (x) {
      var r = new T.Group(); r.position.set(x, .18, .225);
      var disc = new T.CylinderGeometry(.17, .17, .03, 24); disc.rotateX(Math.PI / 2);
      r.add(new T.Mesh(disc, std(0xf3e8fb, .5)));
      for (var k = 0; k < 3; k++) { var sp = new T.Mesh(new T.BoxGeometry(.26, .04, .02), std(0x3b2a3f, .6)); sp.rotation.z = k * Math.PI / 3; sp.position.z = .02; r.add(sp); }
      g.add(r); reels.push(r);
    });
    for (var i = 0; i < 5; i++) add(new T.BoxGeometry(.5, .028, .02), std(0x8e78b8, .7), -.38, -.14 - i * .06, .2);
    var btnGeo = new T.CylinderGeometry(.17, .17, .05, 28); btnGeo.rotateX(Math.PI / 2);
    add(btnGeo, std(0xe56ba3, .45), .4, -.26, .205);
    var tri = add(triangle(.08), new T.MeshBasicMaterial({ color: 0xffffff }), .41, -.26, .235);
    var bars = new T.Group(); bars.position.set(.4, -.26, .235); bars.visible = false; g.add(bars);
    [-.035, .035].forEach(function (x) { var b = new T.Mesh(new T.BoxGeometry(.04, .13, .01), new T.MeshBasicMaterial({ color: 0xffffff })); b.position.x = x; bars.add(b); });
    var lightMat = std(0xff7aa8, .4, { emissive: 0xff2d6a, emissiveIntensity: 0 });
    add(new T.SphereGeometry(.035, 12, 10), lightMat, .62, .4, .2);
    var rings = [];
    for (var j = 0; j < 3; j++) {
      var rm = new T.MeshBasicMaterial({ color: 0xf06aa6, transparent: true, opacity: 0, depthWrite: false, side: T.DoubleSide });
      var ring = new T.Mesh(new T.RingGeometry(.5, .54, 48), rm); ring.position.z = .3; ring.raycast = function () {}; g.add(ring); rings.push(ring);
    }
    shadows(g);
    var audio = null, sim = 0, spin = 0, t = 0, url = typeof cfg.src === "string" ? cfg.src : "", fetching = false, wantPlay = false;
    var it = mkItem(cfg, g, { w: 1.5, h: .98, hint: "Tap the recorder to hear it", hintOn: "Playing… tap again to stop", sy: HB - .05, r0x: 0, s0: .45, fl: { y: 3.4, z: .9, rx: -.12, s: 1.55 }, gr: { x: 0, gy: .26, s: .5 } });
    function setPlaying(on) { it.playing = on; tri.visible = !on; bars.visible = on; }
    it.prepare = function () { // fetch the recording ahead of the tap, so the tap itself can start the sound
      if (url || fetching || typeof cfg.src !== "function") return; fetching = true;
      resolveSrc(cfg.src).then(function (u) { url = u; fetching = false; if (wantPlay && !disposed) { wantPlay = false; play(); } }).catch(function () { fetching = false; if (wantPlay) { wantPlay = false; it.stop(); if (items[idx] === it) updateUI(); } });
    };
    function play() {
      if (!audio) { audio = new Audio(url); audio.onended = function () { it.stop(); if (items[idx] === it && revealed) updateUI(); }; }
      audio.currentTime = 0;
      var pr = audio.play();
      if (pr && pr.catch) pr.catch(function () { it.stop(); if (items[idx] === it) updateUI(); });
    }
    it.stop = function () { wantPlay = false; clearTimeout(sim); if (audio) { try { audio.pause(); audio.currentTime = 0; } catch (e) {} } setPlaying(false); };
    it.tap = function () {
      if (it.playing) { it.stop(); return; }
      setPlaying(true);
      if (cfg.src) {
        if (url) play(); else { wantPlay = true; it.prepare(); } // still downloading: it starts when it arrives
      } else sim = setTimeout(function () { it.stop(); if (items[idx] === it && revealed) updateUI(); }, 5000);
    };
    it.reset = function () { it.stop(); spin = 0; reels.forEach(function (r) { r.rotation.z = 0; }); };
    it.update = function (dt) {
      spin += ((it.playing ? 1 : 0) - spin) * Math.min(1, dt * 5); t += dt * spin;
      reels.forEach(function (r) { r.rotation.z -= dt * 5 * spin; });
      lightMat.emissiveIntensity = spin * (.6 + .4 * Math.sin(now * 8));
      rings.forEach(function (r, k) { var p = (t * .8 + k / 3) % 1; r.scale.setScalar(1 + p * 1.1); r.material.opacity = spin * .5 * (1 - p); });
      if (it.playing && Math.random() < dt * 5) emit(g.position.x + rnd(-.9, .9), g.position.y + rnd(-.3, .8), g.position.z + .4, 1, .3, .8);
    };
    return it;
  }

  // song: a record player with a spinning disc. The record's label shows the song's own cover. Sound comes from the page (SongHost).
  function songItem(cfg) {
    var g = new T.Group(), base = rbox(1.7, 1.6, .2, .12, .03);
    base.rotateX(-Math.PI / 2);
    g.add(new T.Mesh(base, std(0xf0c4d8, .55)));
    function add(parent, geo, mat, x, y, z) { var m = new T.Mesh(geo, mat); m.position.set(x, y, z); parent.add(m); return m; }
    add(g, new T.CylinderGeometry(.7, .7, .02, 48), std(0xe6dcf6, .6), 0, .14, 0);
    var disc = new T.Group(); disc.position.y = .17; g.add(disc);
    add(disc, new T.CylinderGeometry(.62, .62, .03, 64), std(0x2b2033, .3, { metalness: .2 }), 0, 0, 0);
    [.4, .46, .52, .575].forEach(function (r) {
      var rg = new T.Mesh(new T.RingGeometry(r, r + .008, 64), new T.MeshBasicMaterial({ color: 0x4a3a56 })); rg.rotation.x = -Math.PI / 2; rg.position.y = .0155; disc.add(rg);
    });
    var sh = new T.Mesh(new T.CircleGeometry(.6, 32, 0, .9), new T.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: .1, depthWrite: false }));
    sh.rotation.x = -Math.PI / 2; sh.position.y = .0158; disc.add(sh);
    // the label: the song's cover (a note on pink until the cover has loaded, or if it can't load)
    var lc = mkCanvas(256, 256), lg = lc.getContext("2d"), labTex = new T.CanvasTexture(lc);
    labTex.anisotropy = maxAniso;
    function labelBase() {
      var lgr = lg.createRadialGradient(128, 128, 10, 128, 128, 128); lgr.addColorStop(0, "#f9c5d9"); lgr.addColorStop(1, "#e56ba3");
      lg.fillStyle = lgr; lg.fillRect(0, 0, 256, 256);
      lg.strokeStyle = "rgba(255,255,255,.7)"; lg.lineWidth = 6; lg.setLineDash([10, 10]); lg.beginPath(); lg.arc(128, 128, 112, 0, Math.PI * 2); lg.stroke(); lg.setLineDash([]);
      drawNote(lg, 128, 128, 66, "#ffffff");
    }
    labelBase(); labTex.needsUpdate = true;
    if (cfg.cover) {
      var im = new Image(); im.crossOrigin = "anonymous"; im.referrerPolicy = "no-referrer";
      im.onload = function () {
        if (disposed) return;
        try {
          lg.save(); lg.beginPath(); lg.arc(128, 128, 128, 0, Math.PI * 2); lg.clip();
          var s = Math.max(256 / im.width, 256 / im.height), w = im.width * s, h = im.height * s;
          lg.drawImage(im, (256 - w) / 2, (256 - h) / 2, w, h); lg.restore();
          lg.strokeStyle = "rgba(255,255,255,.55)"; lg.lineWidth = 5; lg.beginPath(); lg.arc(128, 128, 124, 0, Math.PI * 2); lg.stroke();
          labTex.needsUpdate = true;
        } catch (e) { /* a picture the browser won't let us draw: keep the note */ }
      };
      im.src = cfg.cover;
    }
    var lab = new T.Mesh(new T.CircleGeometry(.36, 48), new T.MeshBasicMaterial({ map: labTex }));
    lab.rotation.x = -Math.PI / 2; lab.position.y = .0165; disc.add(lab);
    add(disc, new T.CylinderGeometry(.03, .03, .06, 12), std(0xffffff, .3), 0, .03, 0);
    // play button
    var btnGeo = new T.CylinderGeometry(.17, .17, .05, 28);
    add(g, btnGeo, std(0xe56ba3, .45), .6, .155, .62);
    var tri = add(g, triangle(.08), new T.MeshBasicMaterial({ color: 0xffffff, side: T.DoubleSide }), .61, .183, .62); tri.rotation.x = -Math.PI / 2;
    var bars = new T.Group(); bars.position.set(.6, .183, .62); bars.visible = false; g.add(bars);
    [-.035, .035].forEach(function (x) { add(bars, new T.BoxGeometry(.04, .01, .13), new T.MeshBasicMaterial({ color: 0xffffff }), x, 0, 0); });
    // tonearm
    var arm = new T.Group(); arm.position.set(.72, .2, -.62); g.add(arm);
    add(g, new T.CylinderGeometry(.07, .07, .1, 16), std(0xcdb8f0, .4), .72, .17, -.62);
    add(arm, new T.BoxGeometry(.03, .03, .95), std(0xd9d2e6, .3, { metalness: .3 }), 0, 0, .475);
    add(arm, new T.BoxGeometry(.1, .04, .14), std(0xe56ba3, .5), 0, 0, .95);
    shadows(g);
    var spin = 0, armA = 0;
    var it = mkItem(cfg, g, { w: 1.7, h: 1.6, hint: "Tap the record player to hear the song", hintOn: "Playing… tap to pause", sy: HB - .05, r0x: 0, s0: .45, fl: { y: 3.3, z: .9, rx: .95, s: 1.35 }, gr: { x: 0, gy: .06, s: .5 } });
    function setPlaying(on) { it.playing = on; tri.visible = !on; bars.visible = on; }
    it.setPlaying = setPlaying;
    it.stop = function () { var was = it.playing; setPlaying(false); if (was) opts.onSongStop(); };
    it.tap = function () { opts.onSongTap(); };
    it.reset = function () { it.stop(); spin = 0; armA = 0; disc.rotation.y = 0; arm.rotation.y = 0; };
    it.update = function (dt) {
      spin += ((it.playing ? 1 : 0) - spin) * Math.min(1, dt * 2.5);
      armA += ((it.playing ? -.5 : 0) - armA) * Math.min(1, dt * 3);
      disc.rotation.y -= dt * 3.6 * spin; arm.rotation.y = armA;
      if (it.playing && Math.random() < dt * 6) emit(g.position.x + rnd(-.9, .9), g.position.y + rnd(0, .8), g.position.z + rnd(0, .6), 1, .3, .9);
    };
    return it;
  }

  function buildItems(list) {
    var letters = 0;
    list.forEach(function (cfg) {
      if (cfg.type === "photo" || cfg.type === "video") {
        var lay = captionLayout(cfg.caption);
        items.push(cardItem(cfg, cfg.type === "photo" ? "A photo for you. Tap it to look closer" : "A video for you. Tap it to watch", lay));
        if (lay.rest) layoutLetter({ type: "letter", kicker: "CONTINUED", title: "", text: lay.rest }).forEach(function (pg) {
          items.push(cardItem(Object.assign({ type: "letter" }, pg), "Tap the page to read it"));
        });
      }
      else if (cfg.type === "voice") items.push(voiceItem(cfg));
      else if (cfg.type === "song") items.push(songItem(cfg));
      else {
        layoutLetter(cfg).forEach(function (pg) {
          items.push(cardItem(Object.assign({ type: "letter" }, pg), pg.page > 0 ? "Tap the page to read it" : letters++ ? "Another letter. Tap it to read" : "A letter for you. Tap it to read"));
        });
      }
    });
  }
  function disposeItems() {
    items.forEach(function (it) {
      it.stop(); scene.remove(it.group);
      it.group.traverse(function (o) {
        if (o.geometry) o.geometry.dispose();
        if (o.material) { var ms = Array.isArray(o.material) ? o.material : [o.material]; ms.forEach(function (m) { if (m.map) m.map.dispose(); m.dispose(); }); }
      });
    });
    items = [];
  }

  /* ---------- showing and dropping the items ---------- */
  function showItem(i, delay) {
    var it = items[i];
    if (!it) return;
    idx = i; rb = 0; readMode = false; revealed = false; busy = true; waiting = false; it.state = "rising";
    it.prepare(); if (items[i + 1]) items[i + 1].prepare(); // start fetching this one and the next one
    it.group.position.set(0, it.sy, 0); it.group.rotation.set(it.r0x, YAW, 0); it.group.scale.setScalar(it.s0);
    if (!delay) emit(0, HB + .25, .1, 30, 1.2, 2.6);
    updateUI();
    anim(1.8, function (p) {
      var ey = easeOutBack(p, 0.9), er = smooth((p - .15) / .85), es = smooth((p - .2) / .8), f = it.fl;
      it.group.visible = true;
      it.group.position.set(0, lerp(it.sy, f.y, ey), lerp(0, f.z, easeOutCubic(p)));
      it.group.rotation.set(lerp(it.r0x, f.rx, er), lerp(YAW, 0, er), 0);
      it.group.scale.setScalar(lerp(it.s0, f.s, es));
      glow.material.opacity = 0.6 * smooth(p * 1.6);
      if (p > .1 && p < .7) emit(it.group.position.x, it.group.position.y - .6, it.group.position.z, 1, .8, 1.2);
    }, function () {
      it.state = "float"; revealed = true; busy = false; updateUI();
    }, delay || 0);
  }
  function dropCurrent(then) {
    var it = items[idx];
    if (it.slot === null) it.slot = groundCount++; // an item keeps its own place on the ground, so going back and forth never piles it up twice
    var k = it.slot, side = k % 2 ? 1 : -1, layer = Math.floor(k / 2);
    busy = true; revealed = false; readMode = false; it.stop(); it.state = "dropping"; updateUI();
    var lay = Math.min(layer, 8); // a long gift makes a pile that stops growing
    var gx = side * GROUND_X - side * lay * .1, gz = GROUND_Z + lay * .15, gy = it.gr.gy + lay * .05, yaw = -side * .35 + (layer % 2 ? .15 : -.1);
    var p0 = it.group.position.clone(), q0 = it.group.quaternion.clone(), s0 = it.group.scale.x;
    var qg = new T.Quaternion().setFromEuler(new T.Euler(it.gr.x, yaw, 0, "YXZ"));
    anim(.85, function (p) {
      var ex = easeOutCubic(p);
      it.group.position.set(lerp(p0.x, gx, ex), lerp(p0.y, gy, p * p) + Math.sin(p * Math.PI) * .6, lerp(p0.z, gz, ex));
      it.group.quaternion.slerpQuaternions(q0, qg, smooth(p));
      it.group.scale.setScalar(lerp(s0, it.gr.s, smooth(p)));
      glow.material.opacity = 0.5 * (1 - p);
    }, function () {
      it.state = "ground"; emit(gx, .1, gz, 10, 1, 1.2);
      if (then) then();
    });
  }
  function nextItem() {
    if (!revealed || busy || idx >= items.length - 1) return;
    dropCurrent(function () { showItem(idx + 1, 0); });
  }
  function prevItem() {
    if (!revealed || busy || idx <= 0) return;
    dropCurrent(function () { showItem(idx - 1, 0); });
  }

  /* ---------- opening the box ---------- */
  function ripTape(strap, isBow) {
    busy = true; kick(0.06); updateUI();
    var bowSent = false;
    anim(1.05, function (p) {
      var f = strap.L * smooth(p);
      strap.setF(f, now); gift.updateMatrixWorld(true);
      worldTmp.copy(strap.frontPos); gift.localToWorld(worldTmp);
      if (p > .05 && p < .98) emit(worldTmp.x, worldTmp.y, worldTmp.z, 1, .6, .7);
      if (isBow && !bowSent && f > strap.L * 0.48) { bowSent = true; flyBow(); }
    }, function () { busy = false; step++; updateUI(); releaseTape(strap); });
  }
  function releaseTape(strap) {
    anim(0.85, function (p) {
      var e = p * p;
      strap.group.position.set(0.5 * e, 3.2 * e, 1.8 * e); strap.group.rotation.set(0.6 * e, 0.4 * e, 1.1 * e);
      setFade([strap.front, strap.back], 1 - smooth((p - .15) / .85));
    }, function () { strap.group.visible = false; });
  }
  function flyBow() {
    anim(1.0, function (p) {
      bow.position.set(1.1 * p, BOW_Y + 3.4 * p - 3.0 * p * p, 0.9 * p); bow.rotation.set(3.5 * p, 1.2 * p, 5 * p);
      var s = 1 - 0.25 * p; bow.scale.set(s, s, s); setFade(bowMats, 1 - smooth((p - .45) / .55));
    }, function () { bow.visible = false; });
    emit(gift.position.x, HT + .2, 0, 14, 1.4, 1.6);
  }
  function openBox() {
    busy = true; step = 3; kick(0.05); updateUI();
    anim(1.05, function (p) { lidPivot.rotation.x = -1.95 * easeOutBack(p, 1.3); });
    emit(0, HB + .25, .1, 70, 1.5, 3.6);
    anim(0.01, function () {}, function () { idleAmp = 0; });
    anim(0.01, function () {}, function () { // after the lid: show the first item, wait for the content, or (nothing inside) hand over
      if (!itemsReady) { waiting = true; busy = false; updateUI(); return; }
      finishOpening();
    }, 0.4);
  }
  function finishOpening() {
    if (items.length) showItem(0, 0);
    else { busy = true; waiting = false; anim(0.9, function (p) { glow.material.opacity = 0.9 * smooth(p); }, function () { if (!disposed && opts.onOpened) opts.onOpened(); }); }
  }

  function setRead(on) {
    if (readMode === on) return;
    readMode = on; updateUI();
  }
  function advance() {
    if (readMode) { setRead(false); return; }
    if (busy) return;
    if (step < 3 && !started) { started = true; opts.onStart(); }
    if (step === 0) ripTape(strapA, false);
    else if (step === 1) ripTape(strapB, true);
    else if (step === 2) openBox();
    else if (revealed && items[idx]) { items[idx].tap(); updateUI(); }
  }
  function reset() {
    anims = []; busy = false; step = 0; revealed = false; readMode = false; rb = 0; idleAmp = 1; idx = 0; groundCount = 0; waiting = false; started = false; songHint = null;
    items.forEach(function (it) { it.reset(); it.state = "hidden"; it.slot = null; it.group.visible = false; });
    strapA.reset(); strapB.reset();
    bow.visible = true; bow.position.set(0, BOW_Y, 0); bow.rotation.set(0, 0, 0); bow.scale.set(1, 1, 1); setFade(bowMats, 1);
    lidPivot.rotation.x = 0; glow.material.opacity = 0; clearParticles();
    updateUI();
  }

  /* ---------- input ---------- */
  var ray = new T.Raycaster(), mouse = new T.Vector2();
  function pick(ev, objs) {
    var r = canvas.getBoundingClientRect();
    mouse.set(((ev.clientX - r.left) / r.width) * 2 - 1, -((ev.clientY - r.top) / r.height) * 2 + 1);
    ray.setFromCamera(mouse, camera);
    return ray.intersectObjects(objs, true);
  }
  function onDown(ev) {
    if (readMode) { setRead(false); return; }
    if (step >= 3) { if (revealed && items[idx] && pick(ev, [items[idx].group]).length) { items[idx].tap(); updateUI(); } return; }
    if (pick(ev, [gift]).length) advance(); else kick(0.02);
  }
  function onMove(ev) {
    var r = canvas.getBoundingClientRect();
    px = ((ev.clientX - r.left) / r.width) * 2 - 1; py = ((ev.clientY - r.top) / r.height) * 2 - 1;
    var hit = readMode ? true : step >= 3 ? (revealed && items[idx] && pick(ev, [items[idx].group]).length > 0) : pick(ev, [gift]).length > 0;
    canvas.style.cursor = hit ? "pointer" : "default";
  }
  function onKey(ev) {
    if (ev.key === "Enter" || ev.key === " ") { ev.preventDefault(); advance(); }
    else if (ev.key === "ArrowRight" || ev.key === "n") { if (readMode) setRead(false); nextItem(); }
    else if (ev.key === "ArrowLeft" || ev.key === "p") { if (readMode) setRead(false); prevItem(); }
    else if (ev.key === "Escape") setRead(false);
  }
  canvas.addEventListener("pointerdown", onDown);
  canvas.addEventListener("pointermove", onMove);
  canvas.addEventListener("keydown", onKey);

  /* ---------- size ---------- */
  function resize() {
    var w = stage.clientWidth || 1, h = stage.clientHeight || 1;
    renderer.setSize(w, h, false); camera.aspect = w / h;
    var t = Math.tan(T.MathUtils.degToRad(camera.fov / 2));
    camDist = Math.max(3.4 / t, 2.2 / (t * camera.aspect));
    camera.updateProjectionMatrix();
    pMat.uniforms.uK.value = (h * renderer.getPixelRatio()) / (2 * t);
  }
  var ro = null;
  if (window.ResizeObserver) { ro = new ResizeObserver(resize); ro.observe(stage); } else window.addEventListener("resize", resize);
  resize();

  /* ---------- main loop ---------- */
  var last = performance.now() / 1000, floatT = 0;
  var baseQ = new T.Quaternion(), baseE = new T.Euler(0, 0, 0, "YXZ");
  var readPos = new T.Vector3(), basePos = new T.Vector3(), fwd = new T.Vector3();

  function frame() {
    if (disposed) return;
    raf = requestAnimationFrame(frame);
    var t = performance.now() / 1000, dt = Math.min(.05, t - last); last = t; now += dt; floatT += dt;
    runAnims();

    var wd = now - wobT0, w = wobAmp * Math.exp(-6 * wd) * Math.sin(wd * 28);
    gift.position.y = idleAmp * 0.05 * Math.sin(now * 1.7);
    gift.rotation.y = YAW + idleAmp * 0.06 * Math.sin(now * 0.6);
    gift.rotation.z = w; gift.rotation.x = w * 0.6;
    blob.scale.setScalar(1 - gift.position.y * 0.6);

    // the item that is floating: gentle bob, and the zoom in to read a letter or photo
    var it = items[idx];
    if (it && revealed && it.state === "float") {
      var f = it.fl;
      rb += ((readMode && it.readable ? 1 : 0) - rb) * Math.min(1, dt * 7);
      baseE.set(f.rx + 0.03 * Math.sin(floatT * 1.3), 0, 0.02 * Math.sin(floatT * 0.9)); baseQ.setFromEuler(baseE);
      basePos.set(0, f.y + 0.07 * Math.sin(floatT * 1.5), f.z);
      it.group.scale.setScalar(f.s);
      if (it.readable) {
        var tt = Math.tan(T.MathUtils.degToRad(camera.fov / 2));
        var dRead = Math.max((it.h * f.s) / (0.86 * 2 * tt), (it.w * f.s) / (0.92 * 2 * tt * camera.aspect));
        camera.getWorldDirection(fwd); readPos.copy(camera.position).addScaledVector(fwd, dRead);
        it.group.position.lerpVectors(basePos, readPos, rb);
        it.group.quaternion.slerpQuaternions(baseQ, camera.quaternion, rb);
      } else { it.group.position.copy(basePos); it.group.quaternion.copy(baseQ); }
      glow.material.opacity = (0.5 + 0.1 * Math.sin(floatT * 1.2)) * (1 - 0.6 * rb);
      if (!readMode && Math.random() < dt * 5) emit(rnd(-1.4, 1.4), rnd(2.2, 5), rnd(0, 1.2), 1, .2, .25);
    }
    for (var i = 0; i < items.length; i++) items[i].update(dt);

    pxS += (px - pxS) * Math.min(1, dt * 3); pyS += (py - pyS) * Math.min(1, dt * 3);
    var az = pxS * 0.14, el = camElev + pyS * 0.04;
    camera.position.set(target.x + Math.sin(az) * camDist * Math.cos(el), target.y + Math.sin(el) * camDist, target.z + Math.cos(az) * camDist * Math.cos(el));
    camera.lookAt(target);

    updateParticles(dt);
    renderer.render(scene, camera);
  }

  reset();
  frame();

  /* ---------- what the page can do ---------- */
  return {
    async setItems(list) {
      try { await Promise.all([document.fonts.load("40px " + FAM), document.fonts.load("22px " + FAM)]); } catch (e) { /* draw with the fallback font */ }
      if (disposed) return;
      disposeItems();
      buildItems(list || []);
      itemsReady = true;
      if (waiting) finishOpening(); // the lid was already open and waiting for this
      else updateUI();
    },
    setSongPlaying(on) {
      for (var i = 0; i < items.length; i++) if (items[i].type === "song") items[i].setPlaying(on);
      updateUI();
    },
    setSongHint(text) { if (songHint !== text) { songHint = text; updateUI(); } },
    next() { if (readMode) setRead(false); nextItem(); },
    prev() { if (readMode) setRead(false); prevItem(); },
    advance: advance,
    closeRead() { setRead(false); },
    reset: reset,
    dispose() {
      disposed = true; cancelAnimationFrame(raf);
      canvas.removeEventListener("pointerdown", onDown); canvas.removeEventListener("pointermove", onMove); canvas.removeEventListener("keydown", onKey);
      if (ro) ro.disconnect(); else window.removeEventListener("resize", resize);
      disposeItems();
      scene.traverse(function (o) {
        if (o.geometry) o.geometry.dispose();
        if (o.material) { var ms = Array.isArray(o.material) ? o.material : [o.material]; ms.forEach(function (m) { if (m.map) m.map.dispose(); m.dispose(); }); }
      });
      renderer.dispose();
      try { renderer.forceContextLoss(); } catch (e) { /* already gone */ }
    }
  };
}
