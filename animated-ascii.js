/*
 * Night FPV Drone — Animated ASCII Portrait
 * -----------------------------------------
 * A Night FPV drone flies across a starry sky to write flirty lines in light,
 * then dives and sweeps a night-scanner beam down to materialize an animated
 * ASCII portrait out of the dark. Includes FPV goggles OSD, horizon banking,
 * WASD/Arrow/Mouse flight control, and a Night-Vision (NVG) toggle.
 *
 * Plain JavaScript, no libraries, no build step. MIT licensed.
 */
(() => {
  "use strict";

  // ---------- Settings ----------
  const RAMP = "  .:-~=+*?!7%8@0";
  const BG_RAMP = " .,:;~-";
  const STAR_GLYPHS = [".", "·", "*", "+", "✦"];
  const SCRAMBLE = "!<>-_\\/[]{}=+*^?#%@$&01";
  const FONT = "'Courier New', ui-monospace, Menlo, monospace";
  const SKY_FONT = "'Palatino Linotype', 'Book Antiqua', Palatino, Georgia, serif";
  const CHAR_ASPECT = 0.6;
  const CHAR_SIZE = 8.5;
  const SKY_WRITE_START = 0.25;
  const SKY_WRITE_DUR = 1.65;
  const SCAN_START = 1.85;
  const SCAN_DUR = 2.45;
  const DRONE_FLY_SECONDS = 5.0;
  const LINE_INTERVAL = 8.5;
  const DEFAULT_SKY_LINES = [
    "Even the stars get jealous when you look up.",
    "Careful — one smile from you and the whole sky forgets how to breathe.",
    "The night is cool, yet you're the only heat in the air.",
    "If gravity fails tonight, blame the way you look right there.",
    "Every constellation up here is just trying to spell your name.",
    "Too dangerous for a quiet night — too gorgeous to look away."
  ];
  const reduceMotion = matchMedia("(prefers-reduced-motion: reduce)").matches;

  const canvas = document.getElementById("portrait");
  const ctx = canvas.getContext("2d");

  let settings = window.PORTRAIT_SETTINGS || {};
  let theme = localStorage.getItem("ascii-theme") || "dark";      // "dark" | "paper"
  let visionMode = localStorage.getItem("ascii-vision") || "starlight"; // "starlight" | "nvg"
  let showHud = true;
  let image = null;
  let cells = [];
  let grid = [];
  let eyes = [];
  let cols = 0, rows = 0, cellW = 0, cellH = 0, offsetX = 0, offsetY = 0;
  let stage = { x: 0, y: 0, w: 0, h: 0 };
  let bg = { cols: 0, rows: 0, w: 0, h: 0, skip: null };
  let mouseRadius = 180;
  let grain = null;
  let startTime = performance.now();
  let lineOffset = 0;
  let lastAutoStep = 0;
  let lineWriteAt = SKY_WRITE_START;
  let lineWriteDur = SKY_WRITE_DUR;
  let debug = false;

  const mouse = { x: 0, y: 0, sx: 0, sy: 0, active: false, presence: 0 };
  const gaze = { x: 0, y: 0 };
  const ripples = [];
  const droneTrail = [];
  const keysDown = new Set();
  const fpvPilot = { x: 0, y: 0, vx: 0, vy: 0, bank: 0 };

  const hash = (a, b, c = 0) => {
    const s = Math.sin(a * 127.1 + b * 311.7 + c * 74.7) * 43758.5453;
    return s - Math.floor(s);
  };
  const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
  const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
  const easeOut = (x) => 1 - Math.pow(1 - clamp(x, 0, 1), 3);
  const easeInOut = (x) => { const t = clamp(x, 0, 1); return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2; };

  const stars = Array.from({ length: 145 }, (_, i) => ({
    x: hash(i, 11, 3),
    y: hash(i, 29, 7) * 0.78,
    glyph: STAR_GLYPHS[i % STAR_GLYPHS.length],
    size: 8.5 + (i % 5) * 2.1,
    phase: (i * 1.37) % 6.283,
    speed: 0.9 + (i % 7) * 0.35,
    hue: i % 5 === 0 ? "warm" : i % 3 === 0 ? "cool" : "pure"
  }));
  const dust = Array.from({ length: 90 }, () => ({
    x: Math.random(), y: Math.random(), s: 0.2 + Math.random() * 0.8, p: Math.random() * 6.28,
  }));

  const pointInPoly = (x, y, poly) => {
    let inside = false;
    for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
      const [xi, yi] = poly[i], [xj, yj] = poly[j];
      if ((yi > y) !== (yj > y) && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
    }
    return inside;
  };

  function getSkyLines() {
    return Array.isArray(settings.skyLines) && settings.skyLines.length ? settings.skyLines : DEFAULT_SKY_LINES;
  }

  function isNvg() {
    return theme === "dark" && visionMode === "nvg";
  }

  function triggerLineWrite(tNow, dur = 1.25) {
    lineWriteAt = tNow;
    lineWriteDur = dur;
    droneTrail.length = 0;
  }

  function nextSkyLine(tNow) {
    lineOffset += 1;
    triggerLineWrite(tNow, 1.25);
  }

  // ---------- Layout: portrait framed below the open sky ----------
  function build() {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const W = window.innerWidth, H = window.innerHeight;
    canvas.width = W * dpr; canvas.height = H * dpr;
    canvas.style.width = W + "px"; canvas.style.height = H + "px";
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    stage = { x: 0, y: 0, w: W, h: H };
    if (!image) return;

    const imgAspect = image.width / image.height;
    const subj = settings.subject || { cx: 0.5, w: 0.85, top: 0 };
    const portraitH = W >= H
      ? Math.min(stage.h * 0.86, (stage.w * 0.72) / (imgAspect * subj.w))
      : Math.min(stage.h * 0.84, (stage.w * 0.90) / (imgAspect * subj.w));
    const charTarget = W < H ? clamp(portraitH / 98, 5.6, 8.2) : CHAR_SIZE;
    rows = clamp(Math.round(portraitH / charTarget), 48, 132);
    cols = Math.round((rows * imgAspect) / CHAR_ASPECT);
    cellH = portraitH / rows; cellW = cellH * CHAR_ASPECT;
    offsetX = stage.x + stage.w * 0.5 - subj.cx * cols * cellW;
    offsetY = stage.y + stage.h - rows * cellH + stage.h * 0.015;
    mouseRadius = Math.max(100, stage.h * 0.16);

    const off = document.createElement("canvas");
    off.width = cols; off.height = rows;
    const octx = off.getContext("2d", { willReadFrequently: true });
    octx.imageSmoothingQuality = "high";
    octx.drawImage(image, 0, 0, cols, rows);
    const px = octx.getImageData(0, 0, cols, rows).data;
    const lumAt = (c, r) => {
      const j = (clamp(r, 0, rows - 1) * cols + clamp(c, 0, cols - 1)) * 4;
      return (0.299 * px[j] + 0.587 * px[j + 1] + 0.114 * px[j + 2]) / 255;
    };
    const localMean = (c, r) => {
      let sum = 0, n = 0;
      for (let y = r - 2; y <= r + 2; y++) for (let x = c - 4; x <= c + 4; x++) { sum += lumAt(x, y); n++; }
      return sum / n;
    };

    const bd = settings.backdrop && typeof settings.backdrop === "object" ? settings.backdrop : null;
    const studioMode = bd && bd.mode === "studio-cutout";
    const topShelfY = bd?.topShelfY ?? 0.228;
    const crownXMin = bd?.crownXMin ?? 0.33;
    const crownXMax = bd?.crownXMax ?? 0.53;
    const crownTopY = bd?.crownTopY ?? 0.172;

    const isBackdrop = (c, r) => {
      const j = (r * cols + c) * 4;
      const R = px[j], G = px[j + 1], B = px[j + 2], A = px[j + 3];
      if (A < 200) return true;
      const sat = Math.max(R, G, B) - Math.min(R, G, B);
      const lum = lumAt(c, r);
      if (lum > 0.8 && sat < 30) return true;
      if (!studioMode) return false;

      const nx = c / cols, ny = r / rows;
      if (ny < crownTopY) return true;
      if (ny < topShelfY) {
        if (nx < crownXMin || nx > crownXMax) return true;
        return lum > 0.46 || (sat > 55 && lum > 0.26);
      }
      if (ny < topShelfY + 0.014 && (nx < crownXMin || nx > crownXMax)) return true;
      if (R > 105 && (R - G) > 52 && (R - B) > 72) return true;
      if ((nx < 0.05 || nx > 0.60) && ny > 0.48 && R > 110 && (R - G) > 28 && (R - B) > 55 && B < 75) return true;
      return false;
    };

    const bgMask = new Uint8Array(cols * rows);
    const stack = [];
    for (let c = 0; c < cols; c++) stack.push(c, 0, c, rows - 1);
    for (let r = 0; r < rows; r++) stack.push(0, r, cols - 1, r);
    while (stack.length) {
      const r = stack.pop(), c = stack.pop();
      if (c < 0 || r < 0 || c >= cols || r >= rows || bgMask[r * cols + c] || !isBackdrop(c, r)) continue;
      bgMask[r * cols + c] = 1;
      stack.push(c + 1, r, c - 1, r, c, r + 1, c, r - 1);
    }
    const bgAt = (c, r) => c < 0 || r < 0 || c >= cols || r >= rows ? r < rows : bgMask[r * cols + c];

    const hand = settings.hand && settings.hand.length > 2 ? settings.hand : null;
    const fingers = (settings.fingers || []).map((line) => line.map(([x, y]) => [x * cols, y * rows]));
    const distToLine = (c, r, pts) => {
      let best = 1e9, bestU = 0, total = 0, run = 0;
      for (let i = 1; i < pts.length; i++) total += Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]);
      for (let i = 1; i < pts.length; i++) {
        const [ax, ay] = pts[i - 1], [bx, by] = pts[i];
        const dx = bx - ax, dy = by - ay, len2 = dx * dx + dy * dy, len = Math.sqrt(len2);
        const k = clamp(((c - ax) * dx + (r - ay) * dy) / len2, 0, 1);
        const d = Math.hypot((ax + dx * k - c) * CHAR_ASPECT, ay + dy * k - r);
        if (d < best) { best = d; bestU = (run + k * len) / total; }
        run += len;
      }
      return [best, bestU];
    };

    const face = settings.face || { x: 0.5, y: 0.35, w: 0.22, h: 0.28 };
    const fcx = face.x * cols, fcy = face.y * rows;
    cells = []; grid = Array.from({ length: rows }, () => new Array(cols).fill(null));

    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        const i = (r * cols + c) * 4;
        if (bgAt(c, r) || bgAt(c - 1, r) || bgAt(c + 1, r) || bgAt(c, r - 1) || bgAt(c, r + 1)) continue;
        const R = px[i], G = px[i + 1], B = px[i + 2];
        const base = lumAt(c, r);
        const detail = base - localMean(c, r);
        const inHand = hand && pointInPoly(c / cols, r / rows, hand);
        const lum = clamp(base + detail * 1.6, 0, 1);

        const cell = { c, r, R, G, B, lum };
        const fd = Math.hypot((c - fcx) / (face.w * cols), (r - fcy) / (face.h * rows));
        const onBody = (settings.body || []).some((poly) => pointInPoly(c / cols, r / rows, poly));
        cell.hair = fd > 1 && lum < 0.33 && !onBody ? clamp((fd - 1) * 1.4, 0, 1) * smooth(fcy - face.h * rows, rows * 0.7, r) : 0;
        cell.body = r / rows;
        // Materialize in sync with the Night FPV drone's downward laser scan beam.
        cell.delay = SCAN_START + (r / rows) * (SCAN_DUR - 0.55) + clamp(fd / 4.2, 0, 0.3) + hash(c, r) * 0.22;
        cell.seed = hash(r, c, 7);
        if (inHand && fingers.length) {
          let d1 = 1e9, d2 = 1e9, best = -1, along = 0;
          fingers.forEach((line, fi) => {
            const [d, u] = distToLine(c, r, line);
            if (d < d1) { d2 = d1; d1 = d; best = fi; along = u; } else if (d < d2) d2 = d;
          });
          if (d1 < 2.2) {
            cell.finger = best;
            cell.along = along;
            cell.crease = d2 - d1 < 0.6;
            cell.core = d1 < 0.7;
          }
        }
        if (cell.hair) {
          const strand = Math.floor((c + Math.sin(r * 0.08) * 2.5) / 1.5);
          cell.sPhase = hash(strand, 1) * 6.283;
          cell.sSpeed = 0.6 + hash(strand, 2) * 0.8;
          cell.strand = strand;
          cell.windSide = smooth(face.x - 0.05, face.x + 0.3, c / cols);
        }
        cells.push(cell);
        grid[r][c] = cell;
      }
    }

    bg.h = cellH * 2; bg.w = bg.h * CHAR_ASPECT;
    bg.cols = Math.ceil(stage.w / bg.w); bg.rows = Math.ceil(stage.h / bg.h);
    bg.skip = new Uint8Array(bg.cols * bg.rows);
    for (let r = 0; r < bg.rows; r++) for (let c = 0; c < bg.cols; c++) {
      const gc = Math.floor((stage.x + (c + 0.5) * bg.w - offsetX) / cellW);
      const gr = Math.floor((stage.y + (r + 0.5) * bg.h - offsetY) / cellH);
      if (grid[gr] && grid[gr][gc]) bg.skip[r * bg.cols + c] = 1;
    }

    const sorted = cells.map((k) => k.lum).sort((a, b) => a - b);
    const lo = sorted[Math.floor(sorted.length * 0.03)] || 0, hi = sorted[Math.floor(sorted.length * 0.97)] || 1;
    for (const k of cells) if (!k.hand) k.lum = clamp((k.lum - lo) / (hi - lo || 1), 0, 1);

    const FEATHER = studioMode ? clamp(Math.round(rows * 0.022), 1, 3) : Math.round(56 / cellH);
    const dist = new Float32Array(cols * rows).fill(FEATHER);
    const queue = [];
    for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
      const i = r * cols + c;
      if (bgMask[i]) { dist[i] = 0; queue.push(i); }
      else {
        const edge = Math.min(c + 1, cols - c, r + 1, rows - r);
        if (edge < FEATHER) { dist[i] = edge; queue.push(i); }
      }
    }
    for (let q = 0; q < queue.length; q++) {
      const i = queue[q], c = i % cols, r = (i / cols) | 0, d = dist[i] + 1;
      if (d >= FEATHER) continue;
      for (const j of [c > 0 ? i - 1 : -1, c < cols - 1 ? i + 1 : -1, r > 0 ? i - cols : -1, r < rows - 1 ? i + cols : -1]) {
        if (j >= 0 && dist[j] > d) { dist[j] = d; queue.push(j); }
      }
    }
    for (const k of cells) {
      const f = smooth(0, FEATHER, dist[k.r * cols + k.c]);
      k.fade = f;
      if (k.hair) {
        const loose = f < 0.9;
        const active = hash(k.strand, 4) > 0.75 || (loose && hash(k.strand, 5) > 0.4);
        k.sAmp = active ? (0.6 + hash(k.strand, 3) * 0.9) * (0.3 + 0.7 * k.windSide) : 0.08;
      }
    }

    addFlyaways(studioMode);
    applyTheme();
    buildEyes();
  }

  function addFlyaways(studioMode) {
    const SUB = 4, w = cols * SUB, h = rows * SUB;
    const hi = document.createElement("canvas");
    hi.width = w; hi.height = h;
    const hctx = hi.getContext("2d", { willReadFrequently: true });
    hctx.drawImage(image, 0, 0, w, h);
    const d = hctx.getImageData(0, 0, w, h).data;
    const dark = new Uint8Array(w * h);
    for (let i = 0; i < w * h; i++) {
      const j = i * 4;
      if (d[j + 3] < 128) continue;
      const R = d[j], G = d[j + 1], B = d[j + 2];
      const lum = (0.299 * R + 0.587 * G + 0.114 * B) / 255;
      const sat = Math.max(R, G, B) - Math.min(R, G, B);
      if (studioMode ? (lum < 0.28 && sat < 45) : (lum < 0.8)) dark[i] = 1;
    }
    const face = settings.face || { x: 0.5, y: 0.35 };
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        if (grid[r][c]) continue;
        if (studioMode && (r / rows > 0.55 || Math.abs(c / cols - face.x) > 0.22)) continue;
        let touching = false, nearPortrait = false;
        for (let y = r - 1; y <= r + 1 && !touching; y++) for (let x = c - 1; x <= c + 1; x++) if (grid[y]?.[x]) { touching = true; break; }
        if (touching) continue;
        for (let y = r - 3; y <= r + 3 && !nearPortrait; y++) for (let x = c - 3; x <= c + 3; x++) if (grid[y]?.[x]) { nearPortrait = true; break; }
        if (studioMode && !nearPortrait) continue;

        let n = 0, R = 0, G = 0, B = 0;
        for (let y = r * SUB; y < (r + 1) * SUB; y++) for (let x = c * SUB; x < (c + 1) * SUB; x++) {
          const i = y * w + x;
          if (dark[i]) { n++; R += d[i * 4]; G += d[i * 4 + 1]; B += d[i * 4 + 2]; }
        }
        const cover = n / (SUB * SUB);
        if (cover < 0.06 || cover > 0.55) continue;
        let m = 0, sx = 0, sy = 0, sxx = 0, syy = 0, sxy = 0;
        for (let y = (r - 1) * SUB; y < (r + 2) * SUB; y++) for (let x = (c - 1) * SUB; x < (c + 2) * SUB; x++) {
          if (x < 0 || y < 0 || x >= w || y >= h || !dark[y * w + x]) continue;
          const X = x * CHAR_ASPECT, Y = y;
          m++; sx += X; sy += Y; sxx += X * X; syy += Y * Y; sxy += X * Y;
        }
        const mx = sx / m, my = sy / m;
        const cxx = sxx / m - mx * mx, cyy = syy / m - my * my, cxy = sxy / m - mx * my;
        const angle = 0.5 * Math.atan2(2 * cxy, cxx - cyy);
        const spread = Math.sqrt((cxx - cyy) ** 2 + 4 * cxy * cxy) / (cxx + cyy + 1e-6);
        let ch = "~";
        if (spread > 0.35) {
          const a = ((angle % Math.PI) + Math.PI) % Math.PI;
          ch = a < Math.PI / 8 || a > (7 * Math.PI) / 8 ? "-" : a < (3 * Math.PI) / 8 ? "\\" : a < (5 * Math.PI) / 8 ? "|" : "/";
        }
        const strand = Math.floor((c + Math.sin(r * 0.08) * 2.5) / 1.5);
        cells.push({
          c, r, R: R / n, G: G / n, B: B / n, lum: 0.3, wisp: ch,
          fade: clamp(cover * 2.2, 0.25, 0.85),
          hair: 1, strand, body: r / rows,
          sPhase: hash(strand, 1) * 6.283, sSpeed: 0.6 + hash(strand, 2) * 0.8,
          sAmp: (0.7 + hash(strand, 3) * 0.8) * (0.4 + 0.6 * smooth(face.x - 0.05, face.x + 0.3, c / cols)),
          delay: SCAN_START + (r / rows) * (SCAN_DUR - 0.55) + 0.25 + hash(c, r) * 0.22, seed: hash(r, c, 7),
        });
      }
    }
  }

  function applyTheme() {
    document.body.dataset.theme = theme;
    document.body.dataset.vision = visionMode;
    const nvg = isNvg();
    for (const cell of cells) {
      const { lum, R, G, B } = cell;
      const n = clamp(((theme === "dark" ? lum : 1 - lum) - 0.04) / 0.92, 0, 1);
      const ink = (0.2 + 0.8 * Math.pow(n, 0.85)) * (0.45 + 0.55 * cell.fade);
      cell.ink = ink;
      cell.ch = cell.wisp || RAMP[clamp(Math.round(ink * (RAMP.length - 1)), 0, RAMP.length - 1)];

      if (nvg) {
        const rr = (35 + ink * 145) | 0;
        const gg = (115 + ink * 140) | 0;
        const bb = (65 + ink * 110) | 0;
        cell.color = `rgb(${rr},${gg},${bb})`;
      } else {
        const grey = (R + G + B) / 3, sat = 1.35;
        let r = grey + (R - grey) * sat, g = grey + (G - grey) * sat, b = grey + (B - grey) * sat;
        const m = Math.max(r, g, b, 1);
        const value = theme === "dark" ? 120 + ink * 135 : 110 - ink * 100;
        r = clamp((r / m) * value, 0, 255) | 0; g = clamp((g / m) * value, 0, 255) | 0; b = clamp((b / m) * value, 0, 255) | 0;
        cell.color = `rgb(${r},${g},${b})`;
      }
    }
    grain = document.createElement("canvas");
    grain.width = grain.height = 160;
    const g = grain.getContext("2d");
    const img = g.createImageData(160, 160);
    for (let i = 0; i < img.data.length; i += 4) {
      const v = Math.random() * 255;
      img.data[i] = img.data[i + 1] = img.data[i + 2] = v; img.data[i + 3] = 255;
    }
    g.putImageData(img, 0, 0);
    grain = ctx.createPattern(grain, "repeat");
  }

  function buildEyes() {
    eyes = (settings.eyes || []).map((e) => {
      const cx = e.x * cols, cy = e.y * rows, rx = (e.w * cols) / 2, ry = Math.max((e.h * rows) / 2, 1.5);
      const list = [];
      for (let r = Math.floor(cy - ry); r <= Math.ceil(cy + ry); r++) {
        for (let c = Math.floor(cx - rx); c <= Math.ceil(cx + rx); c++) {
          const cell = grid[r] && grid[r][c];
          if (!cell) continue;
          const u = (c - cx) / rx, v = (r - cy) / ry;
          if (u * u + v * v <= 1) { cell.eye = { u, v }; list.push(cell); }
        }
      }
      const lid = grid[Math.round(cy - ry - 1.5)]?.[Math.round(cx)] || list[0];
      for (const cell of list) cell.eye.lid = lid;
      return { cells: list, cx, cy, rx, ry };
    });
  }

  function blinkAmount(t) {
    const period = 4.2;
    const n = Math.floor(t / period);
    const local = t - n * period - hash(n, 3) * 1.5;
    const one = (x) => (x > 0 && x < 0.22 ? Math.sin((x / 0.22) * Math.PI) : 0);
    return Math.max(one(local), hash(n, 9) > 0.7 ? one(local - 0.3) : 0);
  }

  // ---------- Update pilot keyboard steering (Arrow keys) ----------
  function stepPilot(motion) {
    const fx = (keysDown.has("arrowright") ? 1 : 0) - (keysDown.has("arrowleft") ? 1 : 0);
    const fy = (keysDown.has("arrowdown") ? 1 : 0) - (keysDown.has("arrowup") ? 1 : 0);
    fpvPilot.vx = fpvPilot.vx * 0.9 + fx * 1.4 * motion;
    fpvPilot.vy = fpvPilot.vy * 0.9 + fy * 1.1 * motion;
    fpvPilot.x = clamp(fpvPilot.x * 0.985 + fpvPilot.vx, -140, 140);
    fpvPilot.y = clamp(fpvPilot.y * 0.985 + fpvPilot.vy, -90, 90);
    fpvPilot.bank += (fx * 0.045 - fpvPilot.bank) * 0.12;
  }

  // ---------- Draw one frame ----------
  function frame(now) {
    requestAnimationFrame(frame);
    const W = window.innerWidth, H = window.innerHeight;
    const t = (now - startTime) / 1000;
    const motion = calib && !calib.done ? 0 : reduceMotion ? 0.2 : 1;
    const dark = theme === "dark";
    const nvg = isNvg();
    const S = stage;

    // Auto-advance flirty sky lines and send the Night FPV drone across to write each new line.
    const autoStep = Math.floor(Math.max(0, t) / LINE_INTERVAL);
    if (autoStep > lastAutoStep) {
      lastAutoStep = autoStep;
      triggerLineWrite(t, 1.35);
    }

    ctx.fillStyle = nvg ? "#010904" : dark ? "#02040b" : "#eef3f8";
    ctx.fillRect(0, 0, W, H);
    ctx.save();
    ctx.beginPath(); ctx.rect(S.x, S.y, S.w, S.h); ctx.clip();

    mouse.sx += (mouse.x - mouse.sx) * 0.14;
    mouse.sy += (mouse.y - mouse.sy) * 0.14;
    mouse.presence += ((mouse.active ? 1 : 0) - mouse.presence) * 0.06;
    stepPilot(motion);

    const ptrNx = W > 0 ? clamp((mouse.sx - W / 2) / (W / 2), -1, 1) * mouse.presence : 0;
    const ptrNy = H > 0 ? clamp((mouse.sy - H / 2) / (H / 2), -1, 1) * mouse.presence : 0;

    // Night FPV Flight Physics:
    // High-altitude fast dive into hover + dynamic acro banking + subtle dive prop-wash shake.
    const fly = calib && !calib.done ? 1 : easeInOut(t / DRONE_FLY_SECONDS);
    const diveSpeed = Math.sin(fly * Math.PI) * (1 - fly * 0.4);
    const hover = smooth(DRONE_FLY_SECONDS * 0.65, DRONE_FLY_SECONDS + 2.0, t);
    const propShakeX = Math.sin(t * 53) * 1.4 * diveSpeed * motion;
    const propShakeY = Math.cos(t * 61) * 1.1 * diveSpeed * motion;
    const droneDiveY = S.h * 0.22 * (1 - fly) * motion;
    const droneArcX = Math.sin((1 - fly) * Math.PI * 0.85) * S.w * 0.065 * motion;
    const hoverX = (Math.sin(t * 0.24) * 9 + Math.cos(t * 0.14) * 5) * hover * motion;
    const hoverY = (Math.cos(t * 0.2) * 6 + Math.sin(t * 0.33) * 3) * hover * motion;

    const camX = droneArcX + hoverX + propShakeX - ptrNx * 22 * motion - fpvPilot.x;
    const camY = droneDiveY + hoverY + propShakeY - ptrNy * 13 * motion - fpvPilot.y;
    const roll = (-Math.sin((1 - fly) * Math.PI) * 0.052 + Math.sin(t * 0.21) * 0.009 * hover - ptrNx * 0.018 - fpvPilot.bank) * motion;

    drawSky(t, motion, dark, nvg, camX, camY, diveSpeed);
    drawBackdrop(t, motion, dark, nvg, camX, camY);
    const skyTextInfo = drawSkyLine(t, motion, dark, nvg, camX, camY);

    if (!cells.length) {
      if (showHud) drawDroneHud(t, fly, roll, diveSpeed, dark, nvg);
      ctx.restore();
      return;
    }

    const face = settings.face || { x: 0.5, y: 0.35 };
    const eyeY = eyes.length ? eyes[0].cy / rows : face.y;
    const intro = easeOut(t / (SCAN_START + SCAN_DUR));
    const fx = offsetX + face.x * cols * cellW;
    const fy = offsetY + (eyeY + (face.y - eyeY) * intro) * rows * cellH;
    const zoom = (1 + (1 - fly) * 0.26 * motion) *
                 (1 + motion * 0.032 * hover * (0.5 - 0.5 * Math.cos(t * 0.17)));
    const breathe = Math.sin(t * 1.25) * motion;

    ctx.save();
    ctx.translate(fx + camX, fy + camY);
    ctx.rotate(roll);
    ctx.scale(zoom, zoom);
    ctx.translate(-fx, -fy);

    const cosR = Math.cos(-roll), sinR = Math.sin(-roll);
    const toWorld = (sx, sy) => {
      const dx = sx - (fx + camX), dy = sy - (fy + camY);
      return [(dx * cosR - dy * sinR) / zoom + fx, (dx * sinR + dy * cosR) / zoom + fy];
    };
    const [mx, my] = toWorld(mouse.sx, mouse.sy);
    const R = mouseRadius / zoom, pres = mouse.presence;

    if (pres > 0.01) {
      const spot = ctx.createRadialGradient(mx, my, 0, mx, my, R * 1.3);
      spot.addColorStop(0, nvg ? `rgba(140,255,180,${0.14 * pres})` : dark ? `rgba(255,225,245,${0.12 * pres})` : `rgba(255,255,255,${0.5 * pres})`);
      spot.addColorStop(1, "rgba(0,0,0,0)");
      ctx.fillStyle = spot;
      ctx.fillRect(mx - R * 1.3, my - R * 1.3, R * 2.6, R * 2.6);
    }

    const eyeMidX = offsetX + (eyes.length ? eyes.reduce((s, e) => s + e.cx, 0) / eyes.length : 0) * cellW;
    const eyeMidY = offsetY + (eyes.length ? eyes[0].cy : 0) * cellH;
    const wanderX = Math.sin(t * 0.4) * 0.4, wanderY = Math.sin(t * 0.3) * 0.2;
    const targetX = wanderX + (clamp((mx - eyeMidX) / 300, -1, 1) - wanderX) * pres;
    const targetY = wanderY + (clamp((my - eyeMidY) / 300, -1, 1) - wanderY) * pres;
    gaze.x += (targetX - gaze.x) * 0.08; gaze.y += (targetY - gaze.y) * 0.08;
    const blink = blinkAmount(t);
    const wind = settings.wind || { x: 1, y: 0 };
    const chestX = offsetX + cols * cellW * 0.5;

    for (let i = ripples.length - 1; i >= 0; i--) if (t - ripples[i].t > 2.5) ripples.splice(i, 1);
    const rippleWorld = ripples.map((rp) => { const [x, y] = toWorld(rp.x, rp.y); return { x, y, age: t - rp.t }; });

    ctx.font = `bold ${cellH * 1.1}px ${FONT}`;
    ctx.textBaseline = "top";
    let lastStyle = "";
    const glowing = [];

    for (const cell of cells) {
      const p = (t - cell.delay) / 0.65;
      if (p <= 0) continue;
      let ch = cell.ch, color = cell.color, alpha = cell.fade;
      let glow = 0;
      if (p < 1) {
        alpha *= p;
        ch = SCRAMBLE[(Math.floor(t * 34 + cell.seed * 100)) % SCRAMBLE.length];
        glow = (1 - p) * 0.75; // laser-creation edge ignites brightly
      }

      let x = offsetX + cell.c * cellW;
      let y = offsetY + cell.r * cellH;

      const lower = smooth(0.45, 1, cell.body);
      y -= breathe * 3.0 * lower;
      x += (x - chestX) * 0.006 * breathe * lower + Math.sin(t * 0.55) * 1.6 * lower * motion;

      if (cell.hair) {
        const w = cell.hair * motion * cell.sAmp;
        const sp = cell.sSpeed, ph = cell.sPhase;
        const gust = Math.pow(0.5 + 0.5 * Math.sin(t * sp + ph - cell.r * 0.09), 2);
        const flutter = Math.sin(t * sp * 3.1 + cell.r * 0.35 + ph * 2) * 0.25;
        x += (wind.x * gust * 2.4 + flutter) * w * cellW;
        y += (wind.y * gust * 2.4) * w * cellH * 0.6;
      }

      if (cell.finger !== undefined && p >= 1) {
        if (cell.crease) { ch = ":"; alpha *= 0.5; }
        else {
          if (cell.core) ch = "@";
          const wave = (t * 0.7 - cell.finger * 0.18) % 2.5;
          const glint = 1 - Math.abs(wave * 1.6 - cell.along) * 4;
          glow = Math.max(glow, cell.core ? 0.25 : 0.1, glint > 0 ? glint * 0.9 : 0);
        }
      }

      if (cell.eye && p >= 1) {
        const src = grid[cell.r - Math.round(gaze.y)]?.[cell.c - Math.round(gaze.x * 2)];
        if (src && src.eye && Math.abs(cell.eye.u) < 0.85) { ch = src.ch; color = src.color; }
        const lidLine = -1 + 2.2 * blink;
        if (cell.eye.v < lidLine - 0.35) { ch = cell.eye.lid.ch; color = cell.eye.lid.color; }
        else if (cell.eye.v < lidLine + 0.35 && blink > 0.05) { ch = "-"; color = dark ? "#2a2a2a" : "#111"; }
      }

      if (pres > 0.01) {
        const dx = x - mx, dy = y - my, d2 = dx * dx + dy * dy;
        if (d2 < R * R) {
          const d = Math.sqrt(d2) || 1;
          const f = Math.pow(1 - d2 / (R * R), 2) * pres;
          const wave = Math.sin(d * 0.09 - t * 6);
          const push = wave * f * 4.5 * motion;
          x += (dx / d) * push; y += (dy / d) * push;
          glow = Math.max(glow, Math.max(0, wave) * f * 0.6);
        }
      }

      for (const rp of rippleWorld) {
        const radius = rp.age * 420;
        const rdx = x - rp.x, rdy = y - rp.y, rd = Math.hypot(rdx, rdy);
        const band = 1 - Math.abs(rd - radius) / 50;
        if (band > 0) {
          const k = band * band * (1 - rp.age / 2.5);
          x += (rdx / (rd || 1)) * k * 10; y += (rdy / (rd || 1)) * k * 10;
          glow = Math.max(glow, k);
        }
      }

      if (p >= 1 && hash(cell.c, cell.r, Math.floor(t * 4)) > 0.996) glow = Math.max(glow, 0.6);

      if (ch === " ") continue;
      if (color + alpha !== lastStyle) {
        ctx.fillStyle = color; ctx.globalAlpha = alpha; lastStyle = color + alpha;
      }
      ctx.fillText(ch, x, y);
      if (glow > 0.03) glowing.push(ch, x, y, glow * cell.fade);
    }

    ctx.fillStyle = nvg ? "#c9ffdc" : dark ? "#ffffff" : "#000000";
    for (let i = 0; i < glowing.length; i += 4) {
      ctx.globalAlpha = Math.min(1, glowing[i + 3] * 0.8);
      ctx.fillText(glowing[i], glowing[i + 1], glowing[i + 2]);
    }
    ctx.globalAlpha = 1;

    if (debug) {
      ctx.globalAlpha = 0.4;
      ctx.drawImage(image, offsetX, offsetY, cols * cellW, rows * cellH);
      ctx.globalAlpha = 1;
      ctx.strokeStyle = "lime"; ctx.lineWidth = 1;
      const f = settings.face || {};
      ctx.beginPath();
      ctx.ellipse(offsetX + f.x * cols * cellW, offsetY + f.y * rows * cellH, f.w * cols * cellW, f.h * rows * cellH, 0, 0, 6.29);
      for (const e of eyes) { ctx.moveTo(offsetX + (e.cx + e.rx) * cellW, offsetY + e.cy * cellH); ctx.ellipse(offsetX + e.cx * cellW, offsetY + e.cy * cellH, e.rx * cellW, e.ry * cellH, 0, 0, 6.29); }
      for (const poly of settings.body || []) {
        poly.forEach(([hx, hy], i) => ctx[i ? "lineTo" : "moveTo"](offsetX + hx * cols * cellW, offsetY + hy * rows * cellH));
        ctx.closePath();
      }
      for (const line of settings.fingers || []) {
        line.forEach(([hx, hy], i) => ctx[i ? "lineTo" : "moveTo"](offsetX + hx * cols * cellW, offsetY + hy * rows * cellH));
      }
      if (settings.hand) {
        settings.hand.forEach(([hx, hy], i) => ctx[i ? "lineTo" : "moveTo"](offsetX + hx * cols * cellW, offsetY + hy * rows * cellH));
        ctx.closePath();
      }
      ctx.stroke();
    }
    ctx.restore();

    // Animated Night FPV Drone light-craft creating the sky text & scanning the portrait.
    if (motion > 0) drawFpvCreatorDrone(t, skyTextInfo, dark, nvg, camX, camY);

    if (dark) drawBloom(W, H);
    if (showHud) drawDroneHud(t, fly, roll, diveSpeed, dark, nvg);
    drawLens(t, dark, nvg);
    ctx.restore();
  }

  // ---------- Deep Night Sky + Stars + Speed Streaks ----------
  function drawSky(t, motion, dark, nvg, camX, camY, diveSpeed) {
    const S = stage;
    const grad = ctx.createLinearGradient(0, S.y, 0, S.y + S.h);
    if (nvg) {
      grad.addColorStop(0, "#010904");
      grad.addColorStop(0.45, "#03190b");
      grad.addColorStop(1, "#020e06");
    } else if (dark) {
      grad.addColorStop(0, "#02040b");
      grad.addColorStop(0.32, "#070c20");
      grad.addColorStop(0.68, "#141028");
      grad.addColorStop(1, "#090710");
    } else {
      grad.addColorStop(0, "#dce8f5");
      grad.addColorStop(0.4, "#edf1f7");
      grad.addColorStop(1, "#f7e8e3");
    }
    ctx.fillStyle = grad;
    ctx.fillRect(S.x, S.y, S.w, S.h);

    const px = camX * 0.22, py = camY * 0.25;
    const haloX = S.w * 0.5 + px, haloY = S.h * 0.14 + py;
    const halo = ctx.createRadialGradient(haloX, haloY, 0, haloX, haloY, Math.max(S.w, S.h) * 0.42);
    halo.addColorStop(0, nvg ? "rgba(80, 255, 140, 0.14)" : dark ? "rgba(255, 130, 175, 0.14)" : "rgba(255, 190, 170, 0.35)");
    halo.addColorStop(0.45, nvg ? "rgba(30, 180, 110, 0.06)" : dark ? "rgba(110, 145, 255, 0.08)" : "rgba(180, 205, 240, 0.18)");
    halo.addColorStop(1, "rgba(0,0,0,0)");
    ctx.fillStyle = halo;
    ctx.fillRect(S.x, S.y, S.w, S.h);

    const starPx = camX * 0.14, starPy = camY * 0.14;
    ctx.textBaseline = "middle";
    ctx.textAlign = "center";
    for (const st of stars) {
      const twinkle = 0.28 + 0.72 * (0.5 + 0.5 * Math.sin(t * st.speed * motion + st.phase));
      const sx = ((st.x * S.w + starPx) % S.w + S.w) % S.w;
      const sy = st.y * S.h + starPy * 0.6;
      if (sy < -10 || sy > S.h) continue;
      ctx.font = `${st.size}px ${FONT}`;
      ctx.globalAlpha = twinkle * (dark ? 0.85 : 0.38);
      ctx.fillStyle = nvg
        ? "#8effb4"
        : dark
          ? (st.hue === "warm" ? "#ffd6e0" : st.hue === "cool" ? "#bfe2ff" : "#ffffff")
          : "#4a4358";
      ctx.fillText(st.glyph, sx, sy);
    }

    // Subtle FPV wind/speed streaks during the high-speed dive.
    if (diveSpeed > 0.08 && motion > 0) {
      ctx.save();
      ctx.strokeStyle = nvg ? "rgba(140, 255, 180, 0.16)" : dark ? "rgba(185, 215, 255, 0.14)" : "rgba(60, 70, 90, 0.12)";
      ctx.lineWidth = 1;
      for (let i = 0; i < 18; i++) {
        const ang = (i / 18) * Math.PI * 2 + 0.2;
        const r0 = Math.min(S.w, S.h) * (0.28 + hash(i, 4) * 0.24);
        const r1 = r0 + 40 + diveSpeed * 90;
        const cx = S.w * 0.5 + camX * 0.2, cy = S.h * 0.45 + camY * 0.2;
        ctx.globalAlpha = diveSpeed * 0.6;
        ctx.beginPath();
        ctx.moveTo(cx + Math.cos(ang) * r0, cy + Math.sin(ang) * r0);
        ctx.lineTo(cx + Math.cos(ang) * r1, cy + Math.sin(ang) * r1);
        ctx.stroke();
      }
      ctx.restore();
    }

    // Shooting star streaking across the upper sky.
    const cycle = 5.4;
    const idx = Math.floor(t / cycle);
    const local = t - idx * cycle;
    if (local > 0.4 && local < 1.35) {
      const prog = (local - 0.4) / 0.95;
      const startX = S.w * (0.15 + hash(idx, 1) * 0.55) + starPx;
      const startY = S.h * (0.04 + hash(idx, 2) * 0.16) + starPy;
      const dx = (hash(idx, 3) > 0.5 ? 1 : -1) * 260, dy = 95, len = 135;
      const hx = startX + dx * prog, hy = startY + dy * prog;
      const tx = hx - (dx / 260) * len * (1 - prog * 0.3);
      const ty = hy - (dy / 260) * len * (1 - prog * 0.3);
      const sGrad = ctx.createLinearGradient(tx, ty, hx, hy);
      sGrad.addColorStop(0, "rgba(255,255,255,0)");
      sGrad.addColorStop(1, nvg
        ? `rgba(160, 255, 195, ${0.85 * Math.sin(prog * Math.PI)})`
        : dark
          ? `rgba(255, 225, 240, ${0.85 * Math.sin(prog * Math.PI)})`
          : `rgba(80, 60, 100, ${0.45 * Math.sin(prog * Math.PI)})`);
      ctx.save();
      ctx.strokeStyle = sGrad;
      ctx.lineWidth = 1.6;
      ctx.beginPath(); ctx.moveTo(tx, ty); ctx.lineTo(hx, hy); ctx.stroke();
      ctx.restore();
    }
    ctx.textAlign = "left";
    ctx.globalAlpha = 1;
  }

  // ---------- Sky Flirty Text (created letter-by-letter by the Night FPV Drone) ----------
  function drawSkyLine(t, motion, dark, nvg, camX, camY) {
    const S = stage;
    const lines = getSkyLines();
    const elapsed = Math.max(0, t);
    const autoStep = Math.floor(elapsed / LINE_INTERVAL);
    const idx = (autoStep + lineOffset) % lines.length;
    const text = lines[idx];

    const writeProg = calib && !calib.done ? 1 : clamp((t - lineWriteAt) / lineWriteDur, 0, 1);
    const fadeOut = 1 - smooth(LINE_INTERVAL - 0.9, LINE_INTERVAL, elapsed - autoStep * LINE_INTERVAL);
    const alpha = clamp(smooth(0, 0.12, writeProg) * fadeOut, 0, 1);

    const y = S.h * 0.125 + camY * 0.52;
    const x = S.w * 0.5 + camX * 0.34;
    const fontSize = S.w < S.h
      ? clamp(S.w * 0.044, 17, 26)
      : clamp(Math.min(S.w * 0.025, S.h * 0.034), 16, 30);

    ctx.save();
    ctx.font = `italic 500 ${fontSize}px ${SKY_FONT}`;
    const maxW = S.w * 0.82;
    const words = text.split(" ");
    const rowsText = [];
    let current = "";
    for (const w of words) {
      const test = current ? `${current} ${w}` : w;
      if (ctx.measureText(test).width > maxW && current) { rowsText.push(current); current = w; }
      else current = test;
    }
    if (current) rowsText.push(current);

    const lineH = fontSize * 1.38;
    const startY = y - ((rowsText.length - 1) * lineH) / 2;
    const totalChars = rowsText.reduce((s, r) => s + r.length, 0);
    const revealedCount = Math.floor(writeProg * totalChars);
    let maxLineW = 0;
    for (const line of rowsText) maxLineW = Math.max(maxLineW, ctx.measureText(line).width);

    // Track the active writing tip (used to steer the Night FPV Drone across the text!).
    let tipX = x + maxLineW * 0.5, tipY = startY;
    let remaining = revealedCount;

    if (alpha > 0.01) {
      ctx.textAlign = "left";
      ctx.textBaseline = "middle";
      ctx.shadowColor = nvg ? "rgba(80, 255, 145, 0.78)" : dark ? "rgba(255, 150, 200, 0.72)" : "rgba(120, 70, 110, 0.25)";
      ctx.shadowBlur = dark ? 18 : 6;
      ctx.fillStyle = nvg ? "#d4ffe3" : dark ? "#fff3f8" : "#221a29";
      ctx.globalAlpha = alpha * (0.9 + 0.1 * Math.sin(t * 2.1 * motion));

      rowsText.forEach((line, li) => {
        const lw = ctx.measureText(line).width;
        const lx = x - lw * 0.5;
        const ly = startY + li * lineH;
        const take = clamp(remaining, 0, line.length);
        remaining -= line.length;
        if (take > 0) {
          const shown = line.slice(0, take);
          ctx.fillText(shown, lx, ly);
          if (take <= line.length && writeProg < 1) {
            tipX = lx + ctx.measureText(shown).width;
            tipY = ly;
          }
          // Brief scrambling sparkle on the newest character being forged by the drone.
          if (writeProg < 1 && take > 0 && take < line.length) {
            const spark = SCRAMBLE[Math.floor(t * 45) % SCRAMBLE.length];
            ctx.fillStyle = nvg ? "#8bffb4" : "#ffd0e8";
            ctx.fillText(spark, lx + ctx.measureText(shown).width + 2, ly);
            ctx.fillStyle = nvg ? "#d4ffe3" : dark ? "#fff3f8" : "#221a29";
          }
        } else if (li === 0 && writeProg < 1) {
          tipX = lx; tipY = ly;
        }
      });

      if (writeProg > 0.75) {
        const ornAlpha = smooth(0.75, 1, writeProg) * alpha;
        ctx.shadowBlur = 0;
        ctx.textAlign = "center";
        ctx.font = `${Math.max(11, fontSize * 0.48)}px ${FONT}`;
        ctx.fillStyle = nvg ? "rgba(145, 255, 185, 0.78)" : dark ? "rgba(255, 205, 228, 0.72)" : "rgba(70, 50, 90, 0.55)";
        ctx.globalAlpha = ornAlpha * 0.75;
        const halfSpan = Math.min(S.w * 0.46, maxLineW * 0.5 + 32);
        ctx.fillText("✦  ·  *", x - halfSpan, startY);
        ctx.fillText("*  ·  ✦", x + halfSpan, startY);

        const subY = startY + rowsText.length * lineH * 0.5 + 18;
        const lineGrad = ctx.createLinearGradient(x - 110, subY, x + 110, subY);
        lineGrad.addColorStop(0, "rgba(255,255,255,0)");
        lineGrad.addColorStop(0.5, nvg ? "rgba(130,255,175,0.5)" : dark ? "rgba(255,190,220,0.45)" : "rgba(60,40,80,0.3)");
        lineGrad.addColorStop(1, "rgba(255,255,255,0)");
        ctx.strokeStyle = lineGrad;
        ctx.lineWidth = 1;
        ctx.beginPath(); ctx.moveTo(x - 110, subY); ctx.lineTo(x + 110, subY); ctx.stroke();
      }
    }
    ctx.restore();

    return {
      writing: writeProg < 1,
      writeProg,
      startX: x - maxLineW * 0.55,
      endX: x + maxLineW * 0.55,
      tipX,
      tipY: tipY - 14,
      skyY: startY
    };
  }

  // ---------- Animated Night FPV Drone (writes sky text + laser-scans portrait) ----------
  function drawFpvCreatorDrone(t, skyInfo, dark, nvg, camX, camY) {
    const S = stage;
    const scanning = t >= SCAN_START - 0.15 && t <= SCAN_START + SCAN_DUR + 0.45;
    const writing = skyInfo.writing;

    let dx = 0, dy = 0, bank = 0, visible = false;
    let scanTargetY = null;

    if (writing) {
      visible = true;
      dx = skyInfo.tipX + 6;
      dy = skyInfo.tipY - 18 + Math.sin(t * 9) * 2.5;
      bank = 0.22 + Math.sin(t * 7) * 0.05;
    } else if (scanning) {
      visible = true;
      const sp = clamp((t - SCAN_START) / SCAN_DUR, 0, 1);
      // Drone swoops in a graceful night patrol arc above/beside the portrait while scanning down.
      const sweep = Math.sin(sp * Math.PI * 2.4);
      dx = S.w * 0.5 + sweep * Math.min(S.w * 0.26, 230) + camX * 0.6;
      dy = offsetY + sp * rows * cellH * 0.42 - 36 + camY * 0.6;
      bank = Math.cos(sp * Math.PI * 2.4) * 0.26;
      scanTargetY = offsetY + sp * rows * cellH + camY;
    } else {
      // Fade trail gently when parked off-frame.
      if (droneTrail.length) droneTrail.shift();
      return;
    }

    if (visible) {
      droneTrail.push({ x: dx, y: dy });
      if (droneTrail.length > 24) droneTrail.shift();
    }

    ctx.save();
    // Neon FPV contrail behind the drone.
    if (droneTrail.length > 1) {
      for (let i = 1; i < droneTrail.length; i++) {
        const a = i / droneTrail.length;
        ctx.strokeStyle = nvg ? `rgba(110, 255, 165, ${a * 0.6})` : `rgba(255, 130, 195, ${a * 0.65})`;
        ctx.lineWidth = 1.2 + a * 2.2;
        ctx.beginPath();
        ctx.moveTo(droneTrail[i - 1].x, droneTrail[i - 1].y);
        ctx.lineTo(droneTrail[i].x, droneTrail[i].y);
        ctx.stroke();
      }
    }

    // Laser beam writing the sky text OR volumetric LiDAR scan curtain creating the portrait.
    if (writing) {
      const bGrad = ctx.createLinearGradient(dx, dy, skyInfo.tipX, skyInfo.tipY + 14);
      bGrad.addColorStop(0, nvg ? "rgba(150,255,190,0.8)" : "rgba(255,190,225,0.85)");
      bGrad.addColorStop(1, "rgba(255,255,255,0.1)");
      ctx.strokeStyle = bGrad;
      ctx.lineWidth = 1.5;
      ctx.beginPath(); ctx.moveTo(dx, dy + 4); ctx.lineTo(skyInfo.tipX, skyInfo.tipY + 14); ctx.stroke();
    } else if (scanTargetY !== null) {
      const subj = settings.subject || { cx: 0.5, w: 0.9 };
      const lx0 = offsetX + (subj.cx - subj.w * 0.55) * cols * cellW + camX;
      const lx1 = offsetX + (subj.cx + subj.w * 0.55) * cols * cellW + camX;
      const fan = ctx.createLinearGradient(dx, dy, dx, scanTargetY);
      fan.addColorStop(0, nvg ? "rgba(120,255,170,0.22)" : "rgba(130,210,255,0.2)");
      fan.addColorStop(1, nvg ? "rgba(120,255,170,0.03)" : "rgba(255,150,205,0.04)");
      ctx.fillStyle = fan;
      ctx.beginPath();
      ctx.moveTo(dx, dy + 4);
      ctx.lineTo(lx0, scanTargetY);
      ctx.lineTo(lx1, scanTargetY);
      ctx.closePath();
      ctx.fill();

      // Active glowing scan line across the portrait width.
      const lineGrad = ctx.createLinearGradient(lx0, scanTargetY, lx1, scanTargetY);
      lineGrad.addColorStop(0, "rgba(255,255,255,0)");
      lineGrad.addColorStop(0.5, nvg ? "rgba(150,255,190,0.85)" : "rgba(190,235,255,0.85)");
      lineGrad.addColorStop(1, "rgba(255,255,255,0)");
      ctx.strokeStyle = lineGrad;
      ctx.lineWidth = 1.6;
      ctx.beginPath(); ctx.moveTo(lx0, scanTargetY); ctx.lineTo(lx1, scanTargetY); ctx.stroke();
    }

    // Night FPV Quadcopter silhouette + spinning props + red/green/cyan nav LEDs.
    ctx.translate(dx, dy);
    ctx.rotate(bank);
    const arm = 14;
    ctx.strokeStyle = dark ? "#cfd8ef" : "#242838";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(-arm, -arm * 0.42); ctx.lineTo(arm, arm * 0.42);
    ctx.moveTo(-arm, arm * 0.42); ctx.lineTo(arm, -arm * 0.42);
    ctx.stroke();

    // Central FPV chassis & camera pod.
    ctx.fillStyle = nvg ? "#9bffbe" : "#ffffff";
    ctx.beginPath(); ctx.ellipse(0, 0, 6.5, 3.2, 0, 0, Math.PI * 2); ctx.fill();

    // Spinning rotor discs + port (red) / starboard (green/cyan) strobes.
    const motors = [[-arm, -arm * 0.42], [arm, -arm * 0.42], [-arm, arm * 0.42], [arm, arm * 0.42]];
    const spin = t * 28;
    for (let m = 0; m < motors.length; m++) {
      const [mx, my] = motors[m];
      ctx.strokeStyle = nvg ? "rgba(160,255,195,0.55)" : "rgba(200,230,255,0.55)";
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.arc(mx, my, 6.5, spin + m, spin + m + Math.PI * 1.45);
      ctx.stroke();

      // Nav LEDs: left red, right cyan/emerald.
      const strobe = 0.55 + 0.45 * Math.sin(t * 16 + m);
      ctx.fillStyle = mx < 0 ? `rgba(255, 70, 95, ${strobe})` : `rgba(90, 255, 200, ${strobe})`;
      ctx.beginPath(); ctx.arc(mx, my, 2.1, 0, Math.PI * 2); ctx.fill();
    }
    ctx.restore();
  }

  function drawBackdrop(t, motion, dark, nvg, camX, camY) {
    const S = stage;
    const px = camX * 0.35, py = camY * 0.35;
    ctx.font = `${bg.h * 0.95}px ${FONT}`;
    ctx.textBaseline = "top";
    ctx.fillStyle = nvg ? "rgb(110, 220, 150)" : dark ? "rgb(195,205,230)" : "rgb(90,95,115)";
    const tm = t * motion;
    const fade = smooth(0, 1.5, t);
    for (let r = 0; r < bg.rows; r++) {
      for (let c = 0; c < bg.cols; c++) {
        if (bg.skip[r * bg.cols + c]) continue;
        const n = Math.sin(c * 0.09 + tm * 0.35) + Math.sin(r * 0.15 - tm * 0.25 + c * 0.03) +
                  Math.sin((c + r) * 0.05 + tm * 0.2);
        const v = (n + 3) / 6;
        const u = c / bg.cols, w = r / bg.rows;
        const beam = Math.exp(-Math.pow((u - 0.28 - w * 0.4) * 1.85, 2)) * (1 - w * 0.45);
        const level = v * (0.28 + beam * 0.55);
        if (level < 0.3) continue;
        ctx.globalAlpha = fade * clamp((level - 0.3) * (dark ? 0.45 : 0.3), 0, 0.22);
        ctx.fillText(BG_RAMP[clamp(Math.floor(level * BG_RAMP.length), 1, BG_RAMP.length - 1)], S.x + c * bg.w + px, S.y + r * bg.h + py);
      }
    }
    ctx.globalAlpha = 1;

    ctx.fillStyle = nvg ? "rgba(145, 255, 185, 0.38)" : dark ? "rgba(255, 225, 240, 0.35)" : "rgba(0,0,0,0.18)";
    for (const d of dust) {
      const x = S.x + (((d.x + t * 0.004 * d.s) % 1) * S.w + camX * 0.5 + S.w) % S.w;
      const y = S.y + (((d.y - t * 0.006 * d.s + 1) % 1) * S.h + Math.sin(t * 0.5 + d.p) * 8 + camY * 0.5 + S.h) % S.h;
      ctx.fillRect(x, y, d.s * 1.8, d.s * 1.8);
    }
  }

  // ---------- Authentic Night FPV Goggles OSD ----------
  function drawDroneHud(t, fly, roll, diveSpeed, dark, nvg) {
    const S = stage;
    const compact = S.w < 680;
    const m = compact ? 12 : 20;
    const tick = compact ? 10 : 14;
    const stroke = nvg ? "rgba(130, 255, 175, 0.28)" : dark ? "rgba(255, 225, 240, 0.24)" : "rgba(30, 25, 45, 0.24)";
    const textCol = nvg ? "rgba(155, 255, 190, 0.68)" : dark ? "rgba(255, 230, 242, 0.56)" : "rgba(30, 25, 45, 0.55)";

    ctx.save();
    // Subtle Night-Vision / FPV camera sensor scanlines.
    if (dark) {
      ctx.fillStyle = nvg ? "rgba(0, 255, 110, 0.035)" : "rgba(255, 255, 255, 0.018)";
      for (let y = 0; y < S.h; y += 4) ctx.fillRect(0, y, S.w, 1);
    }

    // Outer corner brackets.
    ctx.strokeStyle = stroke;
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(m, m + tick); ctx.lineTo(m, m); ctx.lineTo(m + tick, m);
    ctx.moveTo(S.w - m - tick, m); ctx.lineTo(S.w - m, m); ctx.lineTo(S.w - m, m + tick);
    ctx.moveTo(m, S.h - m - tick); ctx.lineTo(m, S.h - m); ctx.lineTo(m + tick, S.h - m);
    ctx.moveTo(S.w - m - tick, S.h - m); ctx.lineTo(S.w - m, S.h - m); ctx.lineTo(S.w - m, S.h - m - tick);
    ctx.stroke();

    // Tilting Artificial Horizon bars on the left/right periphery (never blocks the face).
    ctx.save();
    ctx.translate(S.w * 0.5, S.h * 0.5);
    ctx.rotate(-roll);
    ctx.strokeStyle = nvg ? "rgba(130, 255, 175, 0.22)" : dark ? "rgba(255, 225, 240, 0.16)" : "rgba(30, 25, 45, 0.16)";
    const span = Math.min(S.w * 0.42, 340);
    ctx.beginPath();
    ctx.moveTo(-span, 0); ctx.lineTo(-span + 24, 0);
    ctx.moveTo(span - 24, 0); ctx.lineTo(span, 0);
    ctx.moveTo(-span + 8, -28); ctx.lineTo(-span + 20, -28);
    ctx.moveTo(span - 20, -28); ctx.lineTo(span - 8, -28);
    ctx.moveTo(-span + 8, 28); ctx.lineTo(-span + 20, 28);
    ctx.moveTo(span - 20, 28); ctx.lineTo(span - 8, 28);
    ctx.stroke();
    ctx.restore();

    // Telemetry top-left & top-right (compact on phones so text never collides).
    const alt = (152 - fly * 116 + Math.sin(t * 0.4) * 1.2 - fpvPilot.y * 0.15).toFixed(1);
    const spd = Math.round(14 + diveSpeed * 74 + Math.hypot(fpvPilot.vx, fpvPilot.vy) * 12);
    const hdg = Math.round(((360 + (fpvPilot.x * 0.25 + Math.sin(t * 0.15) * 6)) % 360));
    const blinkRec = Math.sin(t * 3.5) > -0.3 ? "●" : "○";
    const modeLabel = compact ? (nvg ? "FPV // NVG" : "NIGHT FPV") : (nvg ? "NIGHT FPV // NVG" : "NIGHT FPV // STARLIGHT");

    ctx.font = `${compact ? 9 : 10}px ${FONT}`;
    ctx.fillStyle = textCol;
    ctx.textBaseline = "top";
    ctx.textAlign = "left";
    ctx.fillText(compact ? `${blinkRec} ${modeLabel}` : `${blinkRec} ${modeLabel}   HDG ${String(hdg).padStart(3, "0")}°`, m + tick + 4, m + 2);

    ctx.textAlign = "right";
    ctx.fillText(compact ? `ALT ${alt}m · ${spd}km/h · 99%` : `ALT ${alt}m  ·  SPD ${spd} km/h  ·  4S 16.4V  ·  LQ 99%`, S.w - m - tick - 4, m + 2);

    // Bottom control bar (2 clean lines on narrow screens so nothing clips).
    ctx.textAlign = "center";
    ctx.textBaseline = "bottom";
    ctx.globalAlpha = 0.72;
    if (compact) {
      ctx.fillText("Tap sky / L: next line  ·  N: night-vision", S.w / 2, S.h - m - 13);
      ctx.fillText("Drag: fly FPV  ·  R: replay  ·  H: HUD", S.w / 2, S.h - m);
    } else {
      ctx.fillText("Arrows / Mouse: fly FPV  ·  Click sky / L: next line  ·  N: night-vision  ·  R: replay  ·  T: theme  ·  H: HUD", S.w / 2, S.h - 14);
    }
    ctx.restore();
  }

  const bloom = document.createElement("canvas");
  const bctx = bloom.getContext("2d");
  function drawBloom(W, H) {
    const bw = Math.ceil(W / 3), bh = Math.ceil(H / 3);
    if (bloom.width !== bw || bloom.height !== bh) { bloom.width = bw; bloom.height = bh; }
    bctx.drawImage(canvas, 0, 0, bloom.width, bloom.height);
    ctx.save();
    ctx.globalCompositeOperation = "lighter";
    ctx.globalAlpha = isNvg() ? 0.68 : 0.55;
    ctx.filter = "blur(5px)";
    ctx.drawImage(bloom, 0, 0, W, H);
    ctx.restore();
  }

  function drawLens(t, dark, nvg) {
    const S = stage, cx = S.x + S.w / 2, cy = S.y + S.h / 2;
    const vig = ctx.createRadialGradient(cx, cy, S.h * 0.42, cx, cy, S.w * 0.68);
    vig.addColorStop(0, "rgba(0,0,0,0)");
    vig.addColorStop(1, nvg ? "rgba(0,12,4,0.68)" : dark ? "rgba(0,0,0,0.6)" : "rgba(0,0,0,0.2)");
    ctx.fillStyle = vig;
    ctx.fillRect(S.x, S.y, S.w, S.h);

    if (grain) {
      ctx.save();
      ctx.globalAlpha = nvg ? 0.08 : dark ? 0.045 : 0.05;
      ctx.globalCompositeOperation = "overlay";
      ctx.translate(Math.random() * 160, Math.random() * 160);
      ctx.fillStyle = grain;
      ctx.fillRect(S.x - 160, S.y - 160, S.w + 160, S.h + 160);
      ctx.restore();
    }

    const fadeIn = 1 - smooth(0, 0.9, t);
    if (fadeIn > 0) { ctx.fillStyle = `rgba(0,0,0,${fadeIn})`; ctx.fillRect(S.x, S.y, S.w, S.h); }
  }

  // ---------- Loading photos ----------
  function load(src, newSettings, onError) {
    const img = new Image();
    img.onload = () => {
      image = img;
      if (newSettings) settings = newSettings;
      startTime = performance.now();
      lastAutoStep = 0;
      triggerLineWrite(SKY_WRITE_START, SKY_WRITE_DUR);
      if (welcome) welcome.hidden = true;
      build();
    };
    if (onError) img.onerror = onError;
    img.src = src;
  }

  const welcome = document.getElementById("welcome");
  const toast = document.getElementById("toast");
  const showToast = (html) => { toast.innerHTML = html; toast.hidden = !html; };

  function loadFile(file) {
    if (!file || !file.type.startsWith("image/")) return;
    const reader = new FileReader();
    reader.onload = () => {
      const base = window.PORTRAIT_SETTINGS || {};
      load(reader.result, { face: base.face || { x: 0.5, y: 0.42, w: 0.18, h: 0.28 }, wind: base.wind, skyLines: base.skyLines });
      showToast("Photo loaded. Press <b>C</b> and click your eyes and chin to switch on blinking and eye-tracking.");
      setTimeout(() => { if (!calib) showToast(""); }, 8000);
    };
    reader.readAsDataURL(file);
  }
  window.addEventListener("dragover", (e) => e.preventDefault());
  window.addEventListener("drop", (e) => { e.preventDefault(); loadFile(e.dataTransfer.files[0]); });
  const picker = document.getElementById("picker");
  if (picker) picker.addEventListener("change", () => loadFile(picker.files[0]));

  // ---------- Set-up mode (press C): click left eye, right eye, chin ----------
  let calib = null;
  const CALIB_STEPS = ["the centre of the eye on the <b>left</b> of the screen",
                       "the centre of the eye on the <b>right</b> of the screen",
                       "the <b>bottom of the chin</b>"];
  function startCalib() {
    if (!image) return;
    calib = { pts: [] };
    startTime = performance.now() - 60000;
    showToast(`Set-up 1/3: click ${CALIB_STEPS[0]}. <i>(Esc to cancel)</i>`);
  }
  function calibClick(x, y) {
    calib.pts.push([(x - offsetX) / (cols * cellW), (y - offsetY) / (rows * cellH)]);
    const n = calib.pts.length;
    if (n < 3) { showToast(`Set-up ${n + 1}/3: click ${CALIB_STEPS[n]}.`); return; }
    const [[lx, ly], [rx, ry], [, chinY]] = calib.pts;
    const dx = Math.abs(rx - lx), eyeY = (ly + ry) / 2, aspect = image.width / image.height;
    const r3 = (v) => Math.round(v * 1000) / 1000;
    const ew = r3(dx * 0.45), eh = r3(dx * 0.45 * aspect * 0.42);
    const eyesSet = [{ x: r3(lx), y: r3(ly), w: ew, h: eh }, { x: r3(rx), y: r3(ry), w: ew, h: eh }];
    const faceSet = { x: r3((lx + rx) / 2), y: r3(eyeY + (chinY - eyeY) * 0.25), w: r3(dx), h: r3((chinY - eyeY) * 0.83) };
    settings = Object.assign({}, settings, { eyes: eyesSet, face: faceSet });
    calib = null;
    build();
    const code = `eyes: [\n    ${JSON.stringify(eyesSet[0])},\n    ${JSON.stringify(eyesSet[1])}\n  ],\n  face: ${JSON.stringify(faceSet)},`
      .replace(/"(\w+)":/g, "$1: ").replace(/,(?=\w)/g, ", ");
    if (navigator.clipboard) navigator.clipboard.writeText(code).catch(() => {});
    showToast(`Done! Blinking and eye-tracking are on. To keep these, paste into the settings in
      <b>my-portrait.js</b> (or portrait.js), replacing the eyes/face lines:<pre>${code}</pre>
      <i>Press D to check the green shapes. Click anywhere to close.</i>`);
    calib = { done: true };
  }

  // ---------- Interaction ----------
  const setMouse = (x, y) => {
    if (!mouse.active && mouse.presence < 0.05) { mouse.sx = x; mouse.sy = y; }
    mouse.x = x; mouse.y = y; mouse.active = true;
  };
  window.addEventListener("pointermove", (e) => setMouse(e.clientX, e.clientY));
  document.addEventListener("pointerleave", () => { mouse.active = false; });
  window.addEventListener("blur", () => { mouse.active = false; keysDown.clear(); });
  window.addEventListener("pointerdown", (e) => {
    if (e.target.closest && e.target.closest("#welcome, #toast pre")) return;
    if (calib && calib.done) { calib = null; showToast(""); return; }
    if (calib) { calibClick(e.clientX, e.clientY); return; }
    setMouse(e.clientX, e.clientY);
    const nowT = (performance.now() - startTime) / 1000;
    if (e.clientY < stage.h * 0.24) nextSkyLine(nowT);
    ripples.push({ x: e.clientX, y: e.clientY, t: nowT });
  });
  window.addEventListener("keydown", (e) => {
    const k = e.key.toLowerCase();
    keysDown.add(k);
    if (k === "t") { theme = theme === "dark" ? "paper" : "dark"; localStorage.setItem("ascii-theme", theme); applyTheme(); }
    if (k === "n") {
      visionMode = visionMode === "starlight" ? "nvg" : "starlight";
      localStorage.setItem("ascii-vision", visionMode);
      if (theme !== "dark") { theme = "dark"; localStorage.setItem("ascii-theme", theme); }
      applyTheme();
    }
    if (k === "l") nextSkyLine((performance.now() - startTime) / 1000);
    if (k === "h") showHud = !showHud;
    if (k === "s") {
      const dpr = canvas.width / window.innerWidth;
      const out = document.createElement("canvas");
      out.width = Math.round(stage.w * dpr); out.height = Math.round(stage.h * dpr);
      out.getContext("2d").drawImage(canvas, stage.x * dpr, stage.y * dpr, out.width, out.height, 0, 0, out.width, out.height);
      const a = document.createElement("a");
      a.download = "night-fpv-ascii-portrait.png"; a.href = out.toDataURL("image/png"); a.click();
    }
    if (k === "r") {
      startTime = performance.now();
      lastAutoStep = 0;
      triggerLineWrite(SKY_WRITE_START, SKY_WRITE_DUR);
    }
    if (k === "d") debug = !debug;
    if (k === "c") startCalib();
    if (k === "escape" && calib) { calib = null; showToast(""); }
  });
  window.addEventListener("keyup", (e) => keysDown.delete(e.key.toLowerCase()));
  let resizeTimer;
  window.addEventListener("resize", () => { clearTimeout(resizeTimer); resizeTimer = setTimeout(build, 150); });

  build();
  if (window.PORTRAIT_SRC) load(window.PORTRAIT_SRC);
  else load("photo/img.webp", null, () => { if (welcome) welcome.hidden = false; });
  requestAnimationFrame(frame);
})();
