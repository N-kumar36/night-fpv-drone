/*
 * Night Drone Light Show — Animated ASCII Portrait
 * ------------------------------------------------
 * Viewed from the ground looking up at a night sky event: glowing drones
 * launch from a silhouetted hillside, arrange themselves into crisp flirty
 * sky letters (morphing dynamically between messages), and fly into place
 * to form a living, breathing ASCII portrait suspended in the night sky.
 *
 * Plain JavaScript, no libraries, no build step. MIT licensed.
 */
(() => {
  "use strict";

  // ---------- Settings ----------
  const RAMP = " .':,;clodxkO0KXNWM";
  const BG_RAMP = " .,:;~-";
  const STAR_GLYPHS = [".", "·", "*", "+", "✦"];
  const SCRAMBLE = "!<>-_\\/[]{}=+*^?#%@$&01";
  const FONT = "'Courier New', ui-monospace, Menlo, monospace";
  const SKY_FONT = "system-ui, -apple-system, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif";
  const CHAR_ASPECT = 0.66;
  const CHAR_SIZE = 5.4;
  const GROUND_BLAST_T = 0.45;
  const SHELL_LAUNCH_T = 0.52;
  const SKY_BLAST_T = 2.05;
  const LAUNCH_SECONDS = 1.65;
  const SKY_WRITE_START = 2.12;
  const SKY_MORPH_DUR = 1.45;
  const PORTRAIT_FORM_START = 2.45;
  const PORTRAIT_FORM_DUR = 2.35;
  const SKY_SETTLE_START = 2.65;
  const SKY_SETTLE_DUR = 1.85;
  const LINE_INTERVAL = 11.5;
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
  let theme = localStorage.getItem("ascii-theme") || "dark";
  let visionMode = localStorage.getItem("ascii-vision") || "starlight";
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
  let debug = false;

  const mouse = { x: 0, y: 0, sx: 0, sy: 0, active: false, presence: 0 };
  const gaze = { x: 0, y: 0 };
  const ripples = [];
  const sparks = [];
  const keysDown = new Set();
  const viewerLook = { x: 0, y: 0, vx: 0, vy: 0 };
  const soundBtn = document.getElementById("sound-btn");
  let audioCtx = null;
  let noiseBuf = null;
  let soundMuted = localStorage.getItem("ascii-muted") === "1";
  const sfxFired = { fuse: false, ground: false, launch: false, blast: false };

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
    y: hash(i, 29, 7) * 0.82,
    glyph: STAR_GLYPHS[i % STAR_GLYPHS.length],
    size: 8.5 + (i % 5) * 2.1,
    phase: (i * 1.37) % 6.283,
    speed: 0.9 + (i % 7) * 0.35,
    hue: i % 5 === 0 ? "warm" : i % 3 === 0 ? "cool" : "pure"
  }));
  const dust = Array.from({ length: 80 }, () => ({
    x: Math.random(), y: Math.random() * 0.88, s: 0.2 + Math.random() * 0.8, p: Math.random() * 6.28,
  }));

  const DRONE_COLORS = ["#9be7ff", "#ffb3d9", "#ffe29a", "#ffffff"];
  const showDrones = Array.from({ length: 28 }, (_, i) => ({
    groundX: 0.14 + hash(i, 1, 9) * 0.72,
    delay: hash(i, 2, 5) * 0.55,
    targetX: i < 14 ? (0.08 + hash(i, 3, 7) * 0.16) : (0.76 + hash(i, 3, 7) * 0.16),
    targetY: 0.22 + hash(i, 4, 2) * 0.54,
    orbitR: 0.04 + hash(i, 5, 1) * 0.07,
    orbitSpeed: (i % 2 === 0 ? 1 : -1) * (0.3 + hash(i, 6, 3) * 0.32),
    phase: hash(i, 7, 4) * 6.283,
    color: DRONE_COLORS[i % DRONE_COLORS.length],
    trail: []
  }));

  const textState = {
    lineIdx: -1,
    morphStart: SKY_WRITE_START,
    morphDur: SKY_MORPH_DUR,
    rowsText: [],
    fontSize: 22,
    lineH: 30,
    centerY: 90,
    drones: []
  };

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

  // ---------- Procedural Web Audio Sky-Shot Sound Engine ----------
  function updateSoundBtn() {
    if (!soundBtn) return;
    soundBtn.hidden = !showHud;
    if (soundMuted) soundBtn.textContent = "🔇 Muted (M)";
    else if (!audioCtx || audioCtx.state !== "running") soundBtn.textContent = "🔊 Play with Sound";
    else soundBtn.textContent = "🔊 Sound On (M)";
  }

  function ensureAudio() {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return null;
    if (!audioCtx) {
      audioCtx = new AC();
      const len = Math.floor(audioCtx.sampleRate * 2.2);
      noiseBuf = audioCtx.createBuffer(1, len, audioCtx.sampleRate);
      const data = noiseBuf.getChannelData(0);
      for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
    }
    if (audioCtx.state === "suspended") {
      audioCtx.resume().then(updateSoundBtn).catch(() => {});
    }
    updateSoundBtn();
    return audioCtx;
  }

  function makeNoise(startAt, dur) {
    const src = audioCtx.createBufferSource();
    src.buffer = noiseBuf;
    src.start(startAt);
    src.stop(startAt + dur + 0.05);
    return src;
  }

  function playFuse(dur = 0.44) {
    if (!audioCtx || audioCtx.state !== "running" || soundMuted) return;
    const now = audioCtx.currentTime;
    const src = makeNoise(now, dur);
    const hp = audioCtx.createBiquadFilter();
    hp.type = "highpass";
    hp.frequency.setValueAtTime(3600, now);
    const g = audioCtx.createGain();
    g.gain.setValueAtTime(0.02, now);
    g.gain.linearRampToValueAtTime(0.11, now + dur * 0.85);
    g.gain.exponentialRampToValueAtTime(0.001, now + dur);
    src.connect(hp).connect(g).connect(audioCtx.destination);
  }

  function playGroundBlast() {
    if (!audioCtx || audioCtx.state !== "running" || soundMuted) return;
    const now = audioCtx.currentTime;
    const osc = audioCtx.createOscillator();
    osc.type = "sine";
    osc.frequency.setValueAtTime(145, now);
    osc.frequency.exponentialRampToValueAtTime(36, now + 0.36);
    const og = audioCtx.createGain();
    og.gain.setValueAtTime(0.45, now);
    og.gain.exponentialRampToValueAtTime(0.001, now + 0.38);
    osc.connect(og).connect(audioCtx.destination);
    osc.start(now); osc.stop(now + 0.4);

    const n = makeNoise(now, 0.36);
    const lp = audioCtx.createBiquadFilter();
    lp.type = "lowpass";
    lp.frequency.setValueAtTime(950, now);
    lp.frequency.exponentialRampToValueAtTime(120, now + 0.34);
    const ng = audioCtx.createGain();
    ng.gain.setValueAtTime(0.36, now);
    ng.gain.exponentialRampToValueAtTime(0.001, now + 0.36);
    n.connect(lp).connect(ng).connect(audioCtx.destination);
  }

  function playSkyThrow() {
    if (!audioCtx || audioCtx.state !== "running" || soundMuted) return;
    const now = audioCtx.currentTime;
    const dur = 1.48;
    const n = makeNoise(now, dur);
    const bp = audioCtx.createBiquadFilter();
    bp.type = "bandpass";
    bp.Q.value = 3.0;
    bp.frequency.setValueAtTime(480, now);
    bp.frequency.exponentialRampToValueAtTime(2200, now + dur * 0.55);
    bp.frequency.exponentialRampToValueAtTime(860, now + dur);
    const ng = audioCtx.createGain();
    ng.gain.setValueAtTime(0.02, now);
    ng.gain.linearRampToValueAtTime(0.22, now + 0.25);
    ng.gain.exponentialRampToValueAtTime(0.02, now + dur);
    n.connect(bp).connect(ng).connect(audioCtx.destination);

    // Subtle rising rocket whistle harmonic.
    const w = audioCtx.createOscillator();
    w.type = "sine";
    w.frequency.setValueAtTime(1020, now);
    w.frequency.exponentialRampToValueAtTime(2050, now + dur * 0.55);
    w.frequency.exponentialRampToValueAtTime(1480, now + dur);
    const wg = audioCtx.createGain();
    wg.gain.setValueAtTime(0.002, now);
    wg.gain.linearRampToValueAtTime(0.036, now + 0.3);
    wg.gain.exponentialRampToValueAtTime(0.001, now + dur);
    w.connect(wg).connect(audioCtx.destination);
    w.start(now); w.stop(now + dur + 0.02);
  }

  function playSkyBlast() {
    if (!audioCtx || audioCtx.state !== "running" || soundMuted) return;
    const now = audioCtx.currentTime;
    // Deep aerial boom.
    const sub = audioCtx.createOscillator();
    sub.type = "sine";
    sub.frequency.setValueAtTime(112, now);
    sub.frequency.exponentialRampToValueAtTime(22, now + 0.85);
    const sg = audioCtx.createGain();
    sg.gain.setValueAtTime(0.55, now);
    sg.gain.exponentialRampToValueAtTime(0.001, now + 0.9);
    sub.connect(sg).connect(audioCtx.destination);
    sub.start(now); sub.stop(now + 0.92);

    // Full-sky echoing explosion roar.
    const roar = makeNoise(now, 1.55);
    const lp = audioCtx.createBiquadFilter();
    lp.type = "lowpass";
    lp.frequency.setValueAtTime(3400, now);
    lp.frequency.exponentialRampToValueAtTime(140, now + 1.45);
    const rg = audioCtx.createGain();
    rg.gain.setValueAtTime(0.52, now);
    rg.gain.exponentialRampToValueAtTime(0.001, now + 1.55);
    roar.connect(lp).connect(rg).connect(audioCtx.destination);

    // Sparkling aerial crackle tail across the embers.
    for (let i = 0; i < 14; i++) {
      const delay = 0.14 + hash(i, 9, 4) * 1.15;
      const snap = makeNoise(now + delay, 0.05);
      const bp = audioCtx.createBiquadFilter();
      bp.type = "bandpass";
      bp.Q.value = 4.5;
      bp.frequency.value = 2800 + hash(i, 3, 7) * 3400;
      const pg = audioCtx.createGain();
      pg.gain.setValueAtTime(0.09 * (1 - delay / 1.5), now + delay);
      pg.gain.exponentialRampToValueAtTime(0.001, now + delay + 0.045);
      snap.connect(bp).connect(pg).connect(audioCtx.destination);
    }
  }

  function playClickSpark() {
    if (!audioCtx || audioCtx.state !== "running" || soundMuted) return;
    const now = audioCtx.currentTime;
    const osc = audioCtx.createOscillator();
    osc.type = "triangle";
    osc.frequency.setValueAtTime(920, now);
    osc.frequency.exponentialRampToValueAtTime(480, now + 0.18);
    const g = audioCtx.createGain();
    g.gain.setValueAtTime(0.06, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.19);
    osc.connect(g).connect(audioCtx.destination);
    osc.start(now); osc.stop(now + 0.2);
  }

  function playMorphWhoosh() {
    if (!audioCtx || audioCtx.state !== "running" || soundMuted) return;
    const now = audioCtx.currentTime;
    const n = makeNoise(now, 0.75);
    const bp = audioCtx.createBiquadFilter();
    bp.type = "bandpass";
    bp.Q.value = 2.4;
    bp.frequency.setValueAtTime(650, now);
    bp.frequency.exponentialRampToValueAtTime(1450, now + 0.35);
    bp.frequency.exponentialRampToValueAtTime(520, now + 0.75);
    const g = audioCtx.createGain();
    g.gain.setValueAtTime(0.005, now);
    g.gain.linearRampToValueAtTime(0.06, now + 0.25);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.75);
    n.connect(bp).connect(g).connect(audioCtx.destination);
  }

  function syncSkyShotAudio(t) {
    if (!audioCtx || audioCtx.state !== "running" || soundMuted) return;
    if (!sfxFired.fuse && t >= 0.02 && t < GROUND_BLAST_T) { sfxFired.fuse = true; playFuse(GROUND_BLAST_T - t); }
    if (!sfxFired.ground && t >= GROUND_BLAST_T && t < GROUND_BLAST_T + 0.35) { sfxFired.ground = true; playGroundBlast(); }
    if (!sfxFired.launch && t >= SHELL_LAUNCH_T && t < SKY_BLAST_T - 0.3) { sfxFired.launch = true; playSkyThrow(); }
    if (!sfxFired.blast && t >= SKY_BLAST_T && t < SKY_BLAST_T + 0.45) { sfxFired.blast = true; playSkyBlast(); }
  }

  function replayShow() {
    startTime = performance.now();
    lastAutoStep = 0;
    sfxFired.fuse = sfxFired.ground = sfxFired.launch = sfxFired.blast = false;
    for (const d of showDrones) d.trail.length = 0;
    arrangeTextDrones(lineOffset, 0, true);
  }

  function spawnClickSparks(x, y, tNow) {
    for (let i = 0; i < 14; i++) {
      const ang = (i / 14) * Math.PI * 2 + hash(i, tNow) * 0.4;
      const spd = 45 + hash(i, 9, tNow) * 95;
      sparks.push({
        x, y,
        vx: Math.cos(ang) * spd,
        vy: Math.sin(ang) * spd - 18,
        t: tNow,
        life: 0.7 + hash(i, 3) * 0.45,
        color: DRONE_COLORS[i % DRONE_COLORS.length]
      });
    }
  }

  // Sample the sky message on a spacious grid so each glowing drone dot reads crisply without blobbing.
  function arrangeTextDrones(lineIdx, tNow, fromGround) {
    const S = stage;
    if (!S.w || !S.h) return;
    const lines = getSkyLines();
    const text = lines[((lineIdx % lines.length) + lines.length) % lines.length];
    const compact = S.w < S.h;
    const fontSize = compact
      ? clamp(S.w * 0.056, 22, 28)
      : clamp(Math.min(S.w * 0.03, S.h * 0.044), 24, 38);
    const maxW = S.w * 0.88;
    const lineH = fontSize * 1.42;

    const off = document.createElement("canvas");
    const octx = off.getContext("2d", { willReadFrequently: true });
    octx.font = `600 ${fontSize}px ${SKY_FONT}`;

    const words = text.split(" ");
    const rowsText = [];
    let current = "";
    for (const w of words) {
      const test = current ? `${current} ${w}` : w;
      if (octx.measureText(test).width > maxW && current) { rowsText.push(current); current = w; }
      else current = test;
    }
    if (current) rowsText.push(current);

    const pad = 12;
    const boxW = Math.ceil(Math.min(S.w * 0.94, Math.max(...rowsText.map((r) => octx.measureText(r).width)) + pad * 2));
    const boxH = Math.ceil(rowsText.length * lineH + pad * 2);
    off.width = Math.max(1, boxW);
    off.height = Math.max(1, boxH);

    octx.font = `600 ${fontSize}px ${SKY_FONT}`;
    octx.textAlign = "center";
    octx.textBaseline = "middle";
    octx.fillStyle = "#ffffff";
    rowsText.forEach((line, li) => {
      const ly = boxH * 0.5 + (li - (rowsText.length - 1) * 0.5) * lineH;
      octx.fillText(line, boxW * 0.5, ly);
    });

    const data = octx.getImageData(0, 0, boxW, boxH).data;
    // Fine grid so individual drone points outline every letter cleanly on mobile and desktop.
    const step = compact ? 1.85 : clamp(fontSize / 12.5, 1.9, 2.5);
    const centerY = S.h * (compact ? 0.115 : 0.12);
    const originX = S.w * 0.5 - boxW * 0.5;
    const originY = centerY - boxH * 0.5;
    const targets = [];

    for (let y = 1; y < boxH - 1; y += step) {
      for (let x = 1; x < boxW - 1; x += step) {
        const ix = Math.round(x), iy = Math.round(y);
        if (data[(iy * boxW + ix) * 4 + 3] > 125) {
          targets.push({ tx: originX + x, ty: originY + y, u: x / boxW });
        }
      }
    }

    const prev = textState.drones;
    const nextDrones = [];
    const groundY = S.h * 0.93;

    for (let i = 0; i < targets.length; i++) {
      const tgt = targets[i];
      const seed = hash(i, lineIdx + 1, 13);
      let sx, sy;
      if (!fromGround && prev.length) {
        const pick = prev[Math.floor((i / targets.length) * prev.length)];
        sx = pick.x;
        sy = pick.y;
      } else {
        // Burst directly outward from the sky-blast epicenter!
        sx = S.w * 0.5 + (hash(i, 7, 3) - 0.5) * 24;
        sy = centerY + (hash(i, 9, 2) - 0.5) * 24;
      }
      nextDrones.push({
        sx, sy,
        tx: tgt.tx, ty: tgt.ty,
        x: sx, y: sy,
        px: sx, py: sy,
        dx: sx, dy: sy,
        u: tgt.u,
        delay: fromGround ? seed * 0.28 : tgt.u * 0.32 + seed * 0.18,
        seed,
        color: DRONE_COLORS[i % DRONE_COLORS.length],
        boost: 0
      });
    }

    textState.lineIdx = lineIdx;
    textState.rowsText = rowsText;
    textState.fontSize = fontSize;
    textState.lineH = lineH;
    textState.centerY = centerY;
    textState.morphStart = fromGround ? SKY_WRITE_START : tNow;
    textState.morphDur = fromGround ? SKY_MORPH_DUR : 1.25;
    textState.drones = nextDrones;
  }

  function nextSkyLine(tNow) {
    lineOffset += 1;
    const autoStep = Math.floor(Math.max(0, tNow) / LINE_INTERVAL);
    arrangeTextDrones(autoStep + lineOffset, tNow, false);
    playMorphWhoosh();
  }

  // ---------- Layout: sky portrait rising above the ground horizon ----------
  function build() {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const W = window.innerWidth, H = window.innerHeight;
    canvas.width = W * dpr; canvas.height = H * dpr;
    canvas.style.width = W + "px"; canvas.style.height = H + "px";
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    stage = { x: 0, y: 0, w: W, h: H };

    const tNow = (performance.now() - startTime) / 1000;
    const currentIdx = Math.floor(Math.max(0, tNow) / LINE_INTERVAL) + lineOffset;
    arrangeTextDrones(currentIdx, tNow, tNow < 0.5);

    if (!image) return;

    const imgAspect = image.width / image.height;
    // Quick 72x72 pre-scan detects transparent PNG cutouts and the real subject bounds automatically.
    const probeW = 72, probeH = 72;
    const probe = document.createElement("canvas");
    probe.width = probeW; probe.height = probeH;
    const pctx = probe.getContext("2d", { willReadFrequently: true });
    pctx.drawImage(image, 0, 0, probeW, probeH);
    const ppx = pctx.getImageData(0, 0, probeW, probeH).data;
    let borderAlpha0 = 0, borderTotal = 0, minX = 1, maxX = 0, minY = 1, maxY = 0;
    for (let r = 0; r < probeH; r++) {
      for (let c = 0; c < probeW; c++) {
        const a = ppx[(r * probeW + c) * 4 + 3];
        if (r === 0 || r === probeH - 1 || c === 0 || c === probeW - 1) {
          borderTotal++;
          if (a < 200) borderAlpha0++;
        }
        if (a >= 200) {
          minX = Math.min(minX, c / probeW); maxX = Math.max(maxX, (c + 1) / probeW);
          minY = Math.min(minY, r / probeH); maxY = Math.max(maxY, (r + 1) / probeH);
        }
      }
    }
    const hasAlphaBackdrop = borderAlpha0 > borderTotal * 0.25;
    const subj = (hasAlphaBackdrop && maxX > minX)
      ? { cx: (minX + maxX) * 0.5, w: Math.max(0.32, maxX - minX), top: minY }
      : (settings.subject || { cx: 0.5, w: 0.85, top: 0 });

    const groundY = stage.h * (W < H ? 0.90 : 0.89);
    const portraitH = W >= H
      ? Math.min(groundY * 0.86, (stage.w * 0.68) / (imgAspect * subj.w))
      : Math.min(groundY * 0.84, (stage.w * 0.90) / (imgAspect * subj.w));
    const charTarget = W < H ? clamp(portraitH / 138, 4.4, 5.6) : CHAR_SIZE;
    rows = clamp(Math.round(portraitH / charTarget), 64, 175);
    cols = Math.round((rows * imgAspect) / CHAR_ASPECT);
    cellH = portraitH / rows; cellW = cellH * CHAR_ASPECT;
    offsetX = stage.x + stage.w * 0.5 - subj.cx * cols * cellW;
    offsetY = stage.y + groundY - rows * cellH + stage.h * 0.045;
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

    const bd = settings.backdrop && typeof settings.backdrop === "object" ? settings.backdrop : null;
    // Never apply color-key studio-cutout heuristics onto an image that already has an alpha cutout.
    const studioMode = !hasAlphaBackdrop && bd && bd.mode === "studio-cutout";
    const vignetteMode = !hasAlphaBackdrop && !studioMode && bd && bd.mode === "portrait-vignette";
    const topShelfY = bd?.topShelfY ?? 0.228;
    const crownXMin = bd?.crownXMin ?? 0.33;
    const crownXMax = bd?.crownXMax ?? 0.53;
    const crownTopY = bd?.crownTopY ?? 0.172;

    // Only treat near-white border pixels as a backdrop if the top/side borders actually look like a white backdrop.
    let whiteEdge = 0, topSideTotal = 0;
    if (!hasAlphaBackdrop && !vignetteMode) {
      for (let c = 0; c < cols; c++) {
        const j = c * 4, sat = Math.max(px[j], px[j + 1], px[j + 2]) - Math.min(px[j], px[j + 1], px[j + 2]);
        topSideTotal++; if (lumAt(c, 0) > 0.8 && sat < 30) whiteEdge++;
      }
      for (let r = 0; r < rows; r++) {
        for (const c of [0, cols - 1]) {
          const j = (r * cols + c) * 4, sat = Math.max(px[j], px[j + 1], px[j + 2]) - Math.min(px[j], px[j + 1], px[j + 2]);
          topSideTotal++; if (lumAt(c, r) > 0.8 && sat < 30) whiteEdge++;
        }
      }
    }
    const hasWhiteBackdrop = !hasAlphaBackdrop && !vignetteMode && whiteEdge > topSideTotal * 0.25;

    const isBackdrop = (c, r) => {
      const j = (r * cols + c) * 4;
      const R = px[j], G = px[j + 1], B = px[j + 2], A = px[j + 3];
      if (A < 200) return true;
      if (hasAlphaBackdrop || vignetteMode) return false;
      const sat = Math.max(R, G, B) - Math.min(R, G, B);
      const lum = lumAt(c, r);
      if (hasWhiteBackdrop && lum > 0.8 && sat < 30) return true;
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
    for (let c = 0; c < cols; c++) {
      stack.push(c, 0);
      if (!hasWhiteBackdrop) stack.push(c, rows - 1);
    }
    for (let r = 0; r < rows; r++) stack.push(0, r, cols - 1, r);
    while (stack.length) {
      const r = stack.pop(), c = stack.pop();
      if (c < 0 || r < 0 || c >= cols || r >= rows || bgMask[r * cols + c] || !isBackdrop(c, r)) continue;
      bgMask[r * cols + c] = 1;
      stack.push(c + 1, r, c - 1, r, c, r + 1, c, r - 1);
    }
    const bgAt = (c, r) => c < 0 || r < 0 || c >= cols || r >= rows ? r < rows : bgMask[r * cols + c];
    const localMean = (c, r) => {
      let sum = 0, n = 0;
      for (let y = r - 2; y <= r + 2; y++) {
        for (let x = c - 4; x <= c + 4; x++) {
          if (x < 0 || y < 0 || x >= cols || y >= rows || bgMask[y * cols + x]) continue;
          sum += lumAt(x, y); n++;
        }
      }
      return n ? sum / n : lumAt(c, r);
    };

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
        if (hasAlphaBackdrop ? bgAt(c, r) : (bgAt(c, r) || bgAt(c - 1, r) || bgAt(c + 1, r) || bgAt(c, r - 1) || bgAt(c, r + 1))) continue;
        const R = px[i], G = px[i + 1], B = px[i + 2];
        const base = lumAt(c, r);
        const detail = base - localMean(c, r);
        const inHand = hand && pointInPoly(c / cols, r / rows, hand);
        const fd = Math.hypot((c - fcx) / (face.w * cols), (r - fcy) / (face.h * rows));
        const faceLift = fd < 1.05 ? (1 - fd / 1.05) * 0.06 : 0;
        const lum = clamp(base + detail * 0.78 + faceLift, 0, 1);

        const cell = { c, r, R, G, B, lum };
        const onBody = (settings.body || []).some((poly) => pointInPoly(c / cols, r / rows, poly));
        cell.hair = fd > 1 && lum < 0.33 && !onBody ? clamp((fd - 1) * 1.4, 0, 1) * smooth(fcy - face.h * rows, rows * 0.7, r) : 0;
        cell.body = r / rows;
        cell.seed = hash(r, c, 7);
        // Portrait cells burst outward from the sky-blast epicenter and assemble into the image.
        cell.delay = PORTRAIT_FORM_START + clamp(fd / 3.2, 0, 1) * (PORTRAIT_FORM_DUR - 0.85) + cell.seed * 0.35;
        cell.launchDx = stage.w * 0.5 - (offsetX + c * cellW) + (hash(c, r, 19) - 0.5) * 46;
        cell.launchDy = stage.h * 0.34 - (offsetY + r * cellH) + (hash(r, c, 23) - 0.5) * 46;
        cell.swirl = (hash(c, r, 31) - 0.5) * 55;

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

    const FEATHER = (hasAlphaBackdrop || studioMode) ? clamp(Math.round(rows * 0.02), 1, 3) : clamp(Math.round(rows * 0.06), 4, 10);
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

    // Dissolve complex backgrounds (like indoor selfies) smoothly around the head & shoulders
    // so there is never a hard rectangular box or corner light flare in the sky.
    const useVignette = !hasAlphaBackdrop && !studioMode && (vignetteMode || !hasWhiteBackdrop);
    const vcx = bd?.cx ?? face.x;
    const vcy = bd?.cy ?? Math.max(0.24, face.y);
    const vrx = bd?.rx ?? 0.36;
    const vry = bd?.ry ?? 0.29;

    for (const k of cells) {
      let f = smooth(0, FEATHER, dist[k.r * cols + k.c]);
      if (useVignette) {
        const nx = k.c / cols, ny = k.r / rows;
        const shoulderY = vcy + vry * 0.58;
        let vf;
        if (ny < shoulderY) {
          const ed = Math.hypot((nx - vcx) / vrx, (ny - vcy) / vry);
          vf = 1 - smooth(0.68, 1.24, ed);
        } else {
          const rxNow = vrx + smooth(shoulderY - 0.06, 0.76, ny) * 0.24;
          vf = 1 - smooth(0.76, 1.15, Math.abs(nx - vcx) / rxNow);
        }
        vf *= smooth(0.01, 0.09, ny);
        f = Math.min(f, vf);
      }
      k.fade = f;
      if (k.hair) {
        const loose = f < 0.9;
        const active = hash(k.strand, 4) > 0.75 || (loose && hash(k.strand, 5) > 0.4);
        k.sAmp = active ? (0.6 + hash(k.strand, 3) * 0.9) * (0.3 + 0.7 * k.windSide) : 0.08;
      }
    }

    if (useVignette) {
      cells = cells.filter((k) => {
        if (k.fade >= 0.04) return true;
        grid[k.r][k.c] = null;
        return false;
      });
    }

    // Normalize contrast purely over the visible subject core so background glares never crush facial tones.
    const core = cells.filter((k) => k.fade > 0.35 && !k.hand);
    const sorted = (core.length ? core : cells).map((k) => k.lum).sort((a, b) => a - b);
    const lo = sorted[Math.floor(sorted.length * 0.03)] || 0, hi = sorted[Math.floor(sorted.length * 0.97)] || 1;
    for (const k of cells) if (!k.hand) k.lum = clamp((k.lum - lo) / (hi - lo || 1), 0, 1);

    // Refresh backdrop skip mask after vignette trimming.
    bg.skip.fill(0);
    for (let r = 0; r < bg.rows; r++) for (let c = 0; c < bg.cols; c++) {
      const gc = Math.floor((stage.x + (c + 0.5) * bg.w - offsetX) / cellW);
      const gr = Math.floor((stage.y + (r + 0.5) * bg.h - offsetY) / cellH);
      if (grid[gr] && grid[gr][gc]) bg.skip[r * bg.cols + c] = 1;
    }

    if (!useVignette) addFlyaways(studioMode || hasAlphaBackdrop);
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
        const seed = hash(r, c, 7);
        cells.push({
          c, r, R: R / n, G: G / n, B: B / n, lum: 0.3, wisp: ch,
          fade: clamp(cover * 2.2, 0.25, 0.85),
          hair: 1, strand, body: r / rows,
          sPhase: hash(strand, 1) * 6.283, sSpeed: 0.6 + hash(strand, 2) * 0.8,
          sAmp: (0.7 + hash(strand, 3) * 0.8) * (0.4 + 0.6 * smooth(face.x - 0.05, face.x + 0.3, c / cols)),
          delay: PORTRAIT_FORM_START + PORTRAIT_FORM_DUR * 0.62 + seed * 0.4,
          launchDx: (hash(c, r, 19) - 0.5) * stage.w * 0.24,
          launchDy: (stage.h * 0.93 - (offsetY + r * cellH)) * 0.65,
          swirl: (hash(c, r, 31) - 0.5) * 55,
          seed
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
      const n = clamp(((theme === "dark" ? lum : 1 - lum) - 0.03) / 0.94, 0, 1);
      const ink = (0.14 + 0.86 * Math.pow(n, 0.90)) * (0.52 + 0.48 * cell.fade);
      cell.ink = ink;
      cell.ch = cell.wisp || RAMP[clamp(Math.round(ink * (RAMP.length - 1)), 1, RAMP.length - 1)];

      if (nvg) {
        const rr = (35 + ink * 145) | 0;
        const gg = (115 + ink * 140) | 0;
        const bb = (65 + ink * 110) | 0;
        cell.color = `rgb(${rr},${gg},${bb})`;
      } else {
        const grey = (R + G + B) / 3, sat = 1.2;
        let r = grey + (R - grey) * sat, g = grey + (G - grey) * sat, b = grey + (B - grey) * sat;
        const m = Math.max(r, g, b, 1);
        const value = theme === "dark" ? 112 + ink * 143 : 115 - ink * 105;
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
      return { cells: list, cx, cy, rx, ry };
    });
  }

  function stepLook(motion) {
    const fx = (keysDown.has("arrowright") ? 1 : 0) - (keysDown.has("arrowleft") ? 1 : 0);
    const fy = (keysDown.has("arrowdown") ? 1 : 0) - (keysDown.has("arrowup") ? 1 : 0);
    viewerLook.vx = viewerLook.vx * 0.88 + fx * 1.1 * motion;
    viewerLook.vy = viewerLook.vy * 0.88 + fy * 0.9 * motion;
    viewerLook.x = clamp(viewerLook.x * 0.985 + viewerLook.vx, -90, 90);
    viewerLook.y = clamp(viewerLook.y * 0.985 + viewerLook.vy, -50, 50);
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

    const autoStep = Math.floor(Math.max(0, t) / LINE_INTERVAL);
    if (autoStep > lastAutoStep) {
      lastAutoStep = autoStep;
      arrangeTextDrones(autoStep + lineOffset, t, false);
    } else if (!textState.drones.length) {
      arrangeTextDrones(autoStep + lineOffset, t, true);
    }

    ctx.fillStyle = nvg ? "#010904" : dark ? "#02040b" : "#eef3f8";
    ctx.fillRect(0, 0, W, H);
    ctx.save();
    ctx.beginPath(); ctx.rect(S.x, S.y, S.w, S.h); ctx.clip();

    mouse.sx += (mouse.x - mouse.sx) * 0.14;
    mouse.sy += (mouse.y - mouse.sy) * 0.14;
    mouse.presence += ((mouse.active ? 1 : 0) - mouse.presence) * 0.06;
    stepLook(motion);

    const ptrNx = W > 0 ? clamp((mouse.sx - W / 2) / (W / 2), -1, 1) * mouse.presence : 0;
    const ptrNy = H > 0 ? clamp((mouse.sy - H / 2) / (H / 2), -1, 1) * mouse.presence : 0;

    // Act 1 (0..0.52s): Aim at the ground fuse & blast.
    // Act 2 (0.52..2.05s): Track the single sky-shot shell thrown up into the night sky.
    // Act 3 (2.05..4.5s): Sky blast detonates at (W/2, 0.36H) -> sky text & portrait emerge!
    const calibOff = (calib && !calib.done) || motion === 0;
    const upTrack = calibOff ? 1 : easeInOut((t - SHELL_LAUNCH_T) / (SKY_BLAST_T - SHELL_LAUNCH_T));
    const settle = calibOff ? 1 : easeInOut((t - SKY_SETTLE_START) / SKY_SETTLE_DUR);
    const skyPanY = S.h * 0.24 * upTrack * (1 - settle);
    const groundDropY = calibOff ? 0 : (-S.h * 0.22 * (1 - upTrack) + S.h * 0.26 * upTrack * (1 - settle));
    const skyZoom = 1 + 0.12 * (1 - settle) * motion;
    const gShake = (!calibOff && t > GROUND_BLAST_T && t < GROUND_BLAST_T + 0.45)
      ? Math.exp(-(t - GROUND_BLAST_T) * 9) * 3.5 * Math.sin(t * 55) * motion : 0;
    const sShake = (!calibOff && t > SKY_BLAST_T && t < SKY_BLAST_T + 0.65)
      ? Math.exp(-(t - SKY_BLAST_T) * 6.5) * 5.5 * Math.sin(t * 62) * motion : 0;
    const camX = (Math.sin(t * 0.18) * 6 - ptrNx * 14 - viewerLook.x * 0.65) * motion + gShake + sShake;
    const camY = (Math.cos(t * 0.15) * 4 - ptrNy * 9 - viewerLook.y * 0.5) * motion - Math.abs(sShake) * 0.6;

    ctx.save();
    if (skyZoom !== 1) {
      ctx.translate(S.w * 0.5, S.h * 0.42);
      ctx.scale(skyZoom, skyZoom);
      ctx.translate(-S.w * 0.5, -S.h * 0.42);
    }

    drawSky(t, motion, dark, nvg, camX, camY, skyPanY, groundDropY);
    drawBackdrop(t, motion, dark, nvg, camX, camY + skyPanY * 0.45);

    for (let i = ripples.length - 1; i >= 0; i--) if (t - ripples[i].t > 2.5) ripples.splice(i, 1);

    if (!calibOff) syncSkyShotAudio(t);
    drawDroneTextShow(t, motion, dark, nvg, camX, camY + skyPanY * 1.9);

    if (cells.length) drawPortrait(t, motion, dark, nvg, camX, camY + groundDropY * 0.35);
    if (motion > 0) drawAmbientDrones(t, dark, nvg, camX, camY, skyPanY);
    if (!calibOff) drawSkyShot(t, dark, nvg, camX, camY, skyPanY, groundDropY);
    drawSparks(t, dark, nvg);
    ctx.restore();

    if (dark) drawBloom(W, H);
    drawGround(t, dark, nvg, camX, camY + groundDropY);
    if (showHud) drawEventHud(dark, nvg);
    drawLens(t, dark, nvg);
    ctx.restore();
  }

  // ---------- Portrait Drone Matrix (flies up from ground & shimmers smoothly) ----------
  function drawPortrait(t, motion, dark, nvg, camX, camY) {
    const face = settings.face || { x: 0.5, y: 0.35 };
    const fx = offsetX + face.x * cols * cellW;
    const fy = offsetY + face.y * rows * cellH;
    const zoom = 1 + motion * 0.02 * (0.5 - 0.5 * Math.cos(t * 0.16));
    const breathe = Math.sin(t * 1.25) * motion;
    const skyFloatX = camX * 0.65 + Math.sin(t * 0.55) * 1.8 * motion;
    const skyFloatY = camY * 0.65 + Math.cos(t * 0.48) * 2.4 * motion;

    ctx.save();
    ctx.translate(fx + skyFloatX, fy + skyFloatY);
    ctx.scale(zoom, zoom);
    ctx.translate(-fx, -fy);

    const toWorld = (sx, sy) => [(sx - fx - skyFloatX) / zoom + fx, (sy - fy - skyFloatY) / zoom + fy];
    const [mx, my] = toWorld(mouse.sx, mouse.sy);
    const R = mouseRadius / zoom, pres = mouse.presence;

    if (pres > 0.01) {
      const spot = ctx.createRadialGradient(mx, my, 0, mx, my, R * 1.3);
      spot.addColorStop(0, nvg ? `rgba(140,255,180,${0.12 * pres})` : dark ? `rgba(255,225,245,${0.1 * pres})` : `rgba(255,255,255,${0.45 * pres})`);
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
    const wind = settings.wind || { x: 1, y: 0 };
    const chestX = offsetX + cols * cellW * 0.5;
    const rippleWorld = ripples.map((rp) => { const [x, y] = toWorld(rp.x, rp.y); return { x, y, age: t - rp.t }; });

    // Periodic gentle starlight shimmer sweep across the sky portrait every ~6s.
    const sweepCycle = t % 6.2;
    const sweepPos = sweepCycle < 1.8 ? sweepCycle / 1.8 : -1;

    ctx.font = `500 ${cellH * 1.24}px ${FONT}`;
    ctx.textBaseline = "middle";
    let lastStyle = "";
    const glowing = [];

    for (const cell of cells) {
      const p = (t - cell.delay) / 1.05;
      if (p <= 0) continue;
      let ch = cell.ch, color = cell.color, alpha = cell.fade;
      let glow = 0;

      let x = offsetX + cell.c * cellW;
      let y = offsetY + (cell.r + 0.5) * cellH;

      // Drones fly upward from the ground hillside into their exact portrait slot.
      if (p < 1) {
        const e = easeOut(p);
        alpha *= smooth(0, 0.35, p);
        x += (1 - e) * cell.launchDx + Math.sin((1 - e) * Math.PI) * cell.swirl;
        y += (1 - e) * cell.launchDy;
        ch = SCRAMBLE[(Math.floor(t * 28 + cell.seed * 100)) % SCRAMBLE.length];
        glow = (1 - e) * 0.9;
      }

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
        const src = grid[cell.r - Math.round(gaze.y * 0.5)]?.[cell.c - Math.round(gaze.x * 1.2)];
        if (src && src.eye && Math.abs(cell.eye.u) < 0.85) { ch = src.ch; color = src.color; }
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

      if (p >= 1 && sweepPos >= 0) {
        const diag = (cell.c / cols * 0.5 + cell.r / rows * 0.5);
        const band = 1 - Math.abs(diag - sweepPos) / 0.09;
        if (band > 0) glow = Math.max(glow, band * 0.35 * motion);
      }

      if (p >= 1 && hash(cell.c, cell.r, Math.floor(t * 4)) > 0.995) glow = Math.max(glow, 0.65);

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
      ctx.beginPath();
      ctx.ellipse(offsetX + face.x * cols * cellW, offsetY + face.y * rows * cellH, face.w * cols * cellW, face.h * rows * cellH, 0, 0, 6.29);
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
  }

  // ---------- Night Sky & Event Searchlights ----------
  function drawSky(t, motion, dark, nvg, camX, camY, skyPanY, groundDropY) {
    const S = stage;
    const grad = ctx.createLinearGradient(0, S.y, 0, S.y + S.h);
    if (nvg) {
      grad.addColorStop(0, "#010904");
      grad.addColorStop(0.55, "#031b0c");
      grad.addColorStop(0.88, "#072914");
      grad.addColorStop(1, "#020b05");
    } else if (dark) {
      grad.addColorStop(0, "#02040b");
      grad.addColorStop(0.38, "#070d22");
      grad.addColorStop(0.76, "#18132e");
      grad.addColorStop(0.92, "#241932");
      grad.addColorStop(1, "#05060c");
    } else {
      grad.addColorStop(0, "#d2e2f4");
      grad.addColorStop(0.55, "#edf2f7");
      grad.addColorStop(0.9, "#f8e5dd");
      grad.addColorStop(1, "#dce1e8");
    }
    ctx.fillStyle = grad;
    ctx.fillRect(S.x, S.y, S.w, S.h);

    const haloX = S.w * 0.5 + camX * 0.25, haloY = S.h * 0.14 + camY * 0.25 + skyPanY;
    const halo = ctx.createRadialGradient(haloX, haloY, 0, haloX, haloY, Math.max(S.w, S.h) * 0.45);
    halo.addColorStop(0, nvg ? "rgba(80, 255, 140, 0.14)" : dark ? "rgba(255, 130, 185, 0.14)" : "rgba(255, 190, 170, 0.28)");
    halo.addColorStop(0.45, nvg ? "rgba(30, 180, 110, 0.06)" : dark ? "rgba(110, 150, 255, 0.08)" : "rgba(180, 205, 240, 0.15)");
    halo.addColorStop(1, "rgba(0,0,0,0)");
    ctx.fillStyle = halo;
    ctx.fillRect(S.x, S.y, S.w, S.h);

    // Sweeping celestial aurora / twilight gradient bands across the sky air.
    if (dark) {
      const a1x = S.w * (0.3 + Math.sin(t * 0.12) * 0.08) + camX * 0.2;
      const a1y = S.h * 0.22 + skyPanY * 0.7;
      const aur1 = ctx.createRadialGradient(a1x, a1y, 0, a1x, a1y, S.w * 0.55);
      aur1.addColorStop(0, nvg ? "rgba(65, 255, 155, 0.08)" : "rgba(95, 175, 255, 0.08)");
      aur1.addColorStop(1, "rgba(0,0,0,0)");
      ctx.fillStyle = aur1;
      ctx.fillRect(S.x, S.y, S.w, S.h);

      const a2x = S.w * (0.72 + Math.cos(t * 0.1) * 0.08) + camX * 0.2;
      const a2y = S.h * 0.18 + skyPanY * 0.8;
      const aur2 = ctx.createRadialGradient(a2x, a2y, 0, a2x, a2y, S.w * 0.48);
      aur2.addColorStop(0, nvg ? "rgba(120, 255, 170, 0.07)" : "rgba(255, 115, 185, 0.07)");
      aur2.addColorStop(1, "rgba(0,0,0,0)");
      ctx.fillStyle = aur2;
      ctx.fillRect(S.x, S.y, S.w, S.h);
    }

    const starPx = camX * 0.14, starPy = camY * 0.14 + skyPanY * 0.45;
    ctx.textBaseline = "middle";
    ctx.textAlign = "center";
    for (const st of stars) {
      const twinkle = 0.28 + 0.72 * (0.5 + 0.5 * Math.sin(t * st.speed * motion + st.phase));
      const sx = ((st.x * S.w + starPx) % S.w + S.w) % S.w;
      const sy = ((st.y * S.h + starPy * 0.6) % S.h + S.h) % S.h;
      ctx.font = `${st.size}px ${FONT}`;
      ctx.globalAlpha = twinkle * (dark ? 0.85 : 0.36);
      ctx.fillStyle = nvg
        ? "#8effb4"
        : dark
          ? (st.hue === "warm" ? "#ffd6e0" : st.hue === "cool" ? "#bfe2ff" : "#ffffff")
          : "#4a4358";
      ctx.fillText(st.glyph, sx, sy);
    }

    const beamBaseY = S.h * 0.92 + groundDropY;
    const beams = [
      { bx: S.w * 0.24, tx: S.w * 0.40 + camX * 0.3, w: S.w * 0.13 },
      { bx: S.w * 0.76, tx: S.w * 0.60 + camX * 0.3, w: S.w * 0.13 }
    ];
    const bAlpha = smooth(SKY_BLAST_T, SKY_BLAST_T + 1.8, t) * (dark ? 0.042 : 0.07);
    if (bAlpha > 0.002) {
      for (let i = 0; i < beams.length; i++) {
        const b = beams[i];
        const sway = Math.sin(t * 0.28 + i * 2.1) * S.w * 0.04;
        const bGrad = ctx.createLinearGradient(b.bx, beamBaseY, b.tx + sway, S.h * 0.12);
        bGrad.addColorStop(0, nvg ? `rgba(110, 255, 165, ${bAlpha * 1.4})` : dark ? `rgba(170, 205, 255, ${bAlpha * 1.3})` : `rgba(255, 255, 255, ${bAlpha})`);
        bGrad.addColorStop(1, "rgba(0,0,0,0)");
        ctx.fillStyle = bGrad;
        ctx.beginPath();
        ctx.moveTo(b.bx - 14, beamBaseY);
        ctx.lineTo(b.bx + 14, beamBaseY);
        ctx.lineTo(b.tx + sway + b.w, S.h * 0.06);
        ctx.lineTo(b.tx + sway - b.w, S.h * 0.06);
        ctx.closePath();
        ctx.fill();
      }
    }

    // Shooting stars (including an opening grand sky-shot streak at t ≈ 0.55s).
    const drawMeteor = (prog, seedIdx) => {
      const startX = S.w * (0.14 + hash(seedIdx, 1) * 0.58) + starPx;
      const startY = S.h * (0.04 + hash(seedIdx, 2) * 0.18) + starPy;
      const dx = (hash(seedIdx, 3) > 0.5 ? 1 : -1) * 280, dy = 98, len = 145;
      const hx = startX + dx * prog, hy = startY + dy * prog;
      const tx = hx - (dx / 280) * len * (1 - prog * 0.3);
      const ty = hy - (dy / 280) * len * (1 - prog * 0.3);
      const sGrad = ctx.createLinearGradient(tx, ty, hx, hy);
      sGrad.addColorStop(0, "rgba(255,255,255,0)");
      sGrad.addColorStop(1, nvg
        ? `rgba(160, 255, 195, ${0.88 * Math.sin(prog * Math.PI)})`
        : dark
          ? `rgba(255, 225, 240, ${0.88 * Math.sin(prog * Math.PI)})`
          : `rgba(80, 60, 100, ${0.45 * Math.sin(prog * Math.PI)})`);
      ctx.save();
      ctx.strokeStyle = sGrad;
      ctx.lineWidth = 1.6;
      ctx.beginPath(); ctx.moveTo(tx, ty); ctx.lineTo(hx, hy); ctx.stroke();
      ctx.restore();
    };
    if (t > 0.5 && t < 1.55) drawMeteor((t - 0.5) / 1.05, 77);
    const cycle = 5.4;
    const idx = Math.floor(t / cycle);
    const local = t - idx * cycle;
    if (local > 0.4 && local < 1.35) drawMeteor((local - 0.4) / 0.95, idx);
    ctx.textAlign = "left";
    ctx.globalAlpha = 1;
  }

  // ---------- Crisp Drone-Arranged Sky Text ----------
  function drawDroneTextShow(t, motion, dark, nvg, camX, camY) {
    const drones = textState.drones;
    if (!drones.length) return;

    const px = camX * 0.42, py = camY * 0.52;
    const sweepT = (t % 6.2) < 1.6 ? (t % 6.2) / 1.6 : -1;
    const settled = calib && !calib.done ? 1 : smooth(0.55, 1.0, (t - textState.morphStart) / textState.morphDur);

    ctx.save();
    // Grand expanding starlight ring pulse right as the sky message locks into formation.
    const ringT = (t - textState.morphStart - textState.morphDur * 0.8) / 1.35;
    if (ringT > 0 && ringT < 1 && !(calib && !calib.done)) {
      const rx = stage.w * (0.14 + easeOut(ringT) * 0.34);
      const ry = rx * 0.24;
      ctx.strokeStyle = nvg ? "rgba(130, 255, 175, 0.4)" : dark ? "rgba(255, 195, 230, 0.38)" : "rgba(70, 50, 90, 0.22)";
      ctx.globalAlpha = Math.sin(ringT * Math.PI) * 0.65;
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.ellipse(stage.w * 0.5 + px, textState.centerY + py, rx, ry, 0, 0, Math.PI * 2);
      ctx.stroke();
    }
    // Crisp luminous core fades in smoothly once the drones lock into letter formation.
    if (settled > 0.01 && textState.rowsText.length) {
      ctx.save();
      ctx.font = `600 ${textState.fontSize}px ${SKY_FONT}`;
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.shadowColor = nvg ? "rgba(110, 255, 165, 0.7)" : dark ? "rgba(255, 170, 215, 0.6)" : "rgba(70, 50, 90, 0.2)";
      ctx.shadowBlur = dark ? 10 : 4;
      ctx.fillStyle = nvg ? "#cbffdd" : dark ? "#fff3f8" : "#221a29";
      ctx.globalAlpha = settled * (dark ? 0.56 : 0.78);
      textState.rowsText.forEach((line, li) => {
        const ly = textState.centerY + (li - (textState.rowsText.length - 1) * 0.5) * textState.lineH + py;
        ctx.fillText(line, stage.w * 0.5 + px, ly);
      });
      ctx.restore();
    }

    let movingAny = false;
    for (let i = 0; i < drones.length; i++) {
      const d = drones[i];
      const localT = calib && !calib.done ? 1 : clamp((t - textState.morphStart - d.delay) / (textState.morphDur * 0.72), 0, 1);
      const u = easeInOut(localT);
      d.px = d.x;
      d.py = d.y;

      const swirl = Math.sin(u * Math.PI) * (d.seed > 0.5 ? 1 : -1) * 26;
      const hoverX = Math.sin(t * 2.1 * motion + d.seed * 6.28) * 0.22 * u * motion;
      const hoverY = Math.cos(t * 1.8 * motion + d.seed * 9.42) * 0.22 * u * motion;
      d.x = d.sx + (d.tx - d.sx) * u + swirl;
      d.y = d.sy + (d.ty - d.sy) * u - Math.sin(u * Math.PI) * 16;

      d.dx = d.x + px + hoverX;
      d.dy = d.y + py + hoverY;

      let boost = 0;
      if (mouse.presence > 0.05) {
        const md = Math.hypot(d.dx - mouse.sx, d.dy - mouse.sy);
        if (md < 105) boost = (1 - md / 105) * 0.65 * mouse.presence;
      }
      for (const rp of ripples) {
        const rad = (t - rp.t) * 420;
        const rd = Math.hypot(d.dx - rp.x, d.dy - rp.y);
        const band = 1 - Math.abs(rd - rad) / 48;
        if (band > 0) boost = Math.max(boost, band * (1 - (t - rp.t) / 2.5));
      }
      if (sweepT >= 0 && u >= 1) {
        const sb = 1 - Math.abs(d.u - sweepT) / 0.12;
        if (sb > 0) boost = Math.max(boost, sb * 0.45);
      }
      d.boost = boost;

      if (u > 0.01 && u < 0.99) {
        movingAny = true;
        ctx.strokeStyle = nvg ? "rgba(130, 255, 175, 0.35)" : d.color;
        ctx.globalAlpha = (1 - u) * 0.45;
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(d.px + px, d.py + py);
        ctx.lineTo(d.dx, d.dy);
        ctx.stroke();
      }
    }

    const activeDrones = t >= textState.morphStart || (calib && !calib.done);
    if (activeDrones) {
      // Tight colored LED halos around each drone node on top of the letter strokes.
      for (let i = 0; i < drones.length; i++) {
        const d = drones[i];
        const twinkle = 0.72 + 0.28 * Math.sin(t * 4.5 * motion + d.seed * 12);
        ctx.fillStyle = nvg ? "#74ffaa" : dark ? d.color : "#3c2f4d";
        ctx.globalAlpha = (0.14 + d.boost * 0.35) * twinkle * (dark ? 1 : 0.36);
        const hr = 1.5 + d.boost * 1.6;
        ctx.fillRect(d.dx - hr, d.dy - hr, hr * 2, hr * 2);
      }

      // Crisp bright drone cores batched in one draw call.
      ctx.fillStyle = nvg ? "#e2ffec" : dark ? "#fff8fc" : "#1c1526";
      ctx.globalAlpha = dark ? 0.92 : 0.85;
      ctx.beginPath();
      for (let i = 0; i < drones.length; i++) {
        const d = drones[i];
        const r = movingAny ? 1.1 : 0.82 + d.boost * 0.65;
        ctx.moveTo(d.dx + r, d.dy);
        ctx.arc(d.dx, d.dy, r, 0, Math.PI * 2);
      }
      ctx.fill();
    }
    ctx.restore();
  }

  // ---------- Single Sky-Shot Grenade: Ground Blast -> Throw to Sky -> Sky Blast ----------
  function drawSkyShot(t, dark, nvg, camX, camY, skyPanY, groundDropY) {
    if (t > SKY_BLAST_T + 1.85) return;
    const S = stage;
    const baseY = S.h * (S.w < S.h ? 0.905 : 0.895) + camY * 0.95 + groundDropY;
    const nearY = baseY + S.h * 0.028;
    const gx = S.w * 0.5 + camX * 0.75;
    const gy = nearY + Math.sin(0.5 * 3.1 + 2.1) * S.h * 0.014 + Math.cos(0.5 * 13.0) * S.h * 0.004 - 4;
    const bx = S.w * 0.5 + camX * 0.42;
    const by = S.h * 0.12 + skyPanY + camY * 0.52;

    const shellPos = (atT) => {
      const u = easeOut(clamp((atT - SHELL_LAUNCH_T) / (SKY_BLAST_T - SHELL_LAUNCH_T), 0, 1));
      const curve = Math.sin(u * Math.PI) * S.w * 0.032;
      return [gx + (bx - gx) * u + curve, gy + (by - gy) * u];
    };

    ctx.save();
    // 1. Sizzling fuse on the ground before detonation.
    if (t < GROUND_BLAST_T + 0.08) {
      const fPulse = 0.6 + 0.4 * Math.sin(t * 48);
      ctx.fillStyle = nvg ? "#baffcf" : "#ffd88a";
      ctx.globalAlpha = fPulse;
      ctx.beginPath(); ctx.arc(gx, gy, 3.2 + fPulse * 2, 0, Math.PI * 2); ctx.fill();
      for (let i = 0; i < 8; i++) {
        const ang = -Math.PI * hash(i, Math.floor(t * 24), 5);
        const r = 6 + hash(i, Math.floor(t * 30), 2) * 18;
        ctx.globalAlpha = 0.75;
        ctx.beginPath(); ctx.arc(gx + Math.cos(ang) * r, gy + Math.sin(ang) * r, 1.3, 0, Math.PI * 2); ctx.fill();
      }
    }

    // 2. Ground blast flash, shockwave, and fountain of embers.
    if (t >= GROUND_BLAST_T && t < GROUND_BLAST_T + 0.85) {
      const age = t - GROUND_BLAST_T;
      const u = age / 0.85;
      const gR = 24 + easeOut(u) * 145;
      const gFlash = ctx.createRadialGradient(gx, gy, 0, gx, gy, gR);
      gFlash.addColorStop(0, nvg ? `rgba(195,255,215,${(1 - u) * 0.9})` : `rgba(255,245,210,${(1 - u) * 0.95})`);
      gFlash.addColorStop(0.35, nvg ? `rgba(80,255,140,${(1 - u) * 0.55})` : `rgba(255,145,55,${(1 - u) * 0.65})`);
      gFlash.addColorStop(1, "rgba(0,0,0,0)");
      ctx.fillStyle = gFlash;
      ctx.fillRect(gx - gR, gy - gR, gR * 2, gR * 2);

      ctx.strokeStyle = nvg ? "rgba(150,255,190,0.65)" : "rgba(255,205,130,0.75)";
      ctx.globalAlpha = (1 - u) * 0.8;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.ellipse(gx, gy, gR * 0.9, gR * 0.34, 0, 0, Math.PI * 2);
      ctx.stroke();

      for (let i = 0; i < 32; i++) {
        const ang = -Math.PI * (0.08 + hash(i, 4, 1) * 0.84);
        const spd = 110 + hash(i, 7, 2) * 230;
        const ex = gx + Math.cos(ang) * spd * age;
        const ey = gy + Math.sin(ang) * spd * age + 260 * age * age;
        ctx.fillStyle = nvg ? "#9bffbe" : (i % 2 === 0 ? "#ffd27d" : "#ff8d4a");
        ctx.globalAlpha = (1 - u) * 0.92;
        ctx.beginPath(); ctx.arc(ex, ey, 1.8 * (1 - u * 0.5), 0, Math.PI * 2); ctx.fill();
      }
    }

    // 3. Single blazing sky-shot shell thrown up to the sky apex.
    if (t >= SHELL_LAUNCH_T && t <= SKY_BLAST_T) {
      const [sx, sy] = shellPos(t);
      // Blazing comet tail sampled along recent flight path.
      for (let k = 1; k <= 14; k++) {
        const dt = k * 0.016;
        if (t - dt < SHELL_LAUNCH_T) break;
        const [tx, ty] = shellPos(t - dt);
        const [px, py] = shellPos(t - dt + 0.016);
        const a = 1 - k / 15;
        ctx.strokeStyle = nvg ? `rgba(145,255,180,${a * 0.85})` : `rgba(255,195,120,${a * 0.9})`;
        ctx.lineWidth = 3.6 * a;
        ctx.beginPath(); ctx.moveTo(tx, ty); ctx.lineTo(px, py); ctx.stroke();
      }
      // Shedding embers along the ascent.
      for (let i = 0; i < 16; i++) {
        const lag = (i / 16) * 0.28;
        if (t - lag < SHELL_LAUNCH_T) continue;
        const [ex, ey] = shellPos(t - lag);
        const driftX = (hash(i, 11) - 0.5) * 24 * (lag / 0.28);
        const driftY = lag * 55;
        ctx.fillStyle = nvg ? "#9bffbe" : "#ffe19e";
        ctx.globalAlpha = (1 - lag / 0.28) * 0.85;
        ctx.beginPath(); ctx.arc(ex + driftX, ey + driftY, 1.4, 0, Math.PI * 2); ctx.fill();
      }
      // Bright glowing shell core.
      const coreGlow = ctx.createRadialGradient(sx, sy, 0, sx, sy, 20);
      coreGlow.addColorStop(0, "#ffffff");
      coreGlow.addColorStop(0.35, nvg ? "rgba(130,255,175,0.8)" : "rgba(255,205,130,0.85)");
      coreGlow.addColorStop(1, "rgba(0,0,0,0)");
      ctx.fillStyle = coreGlow;
      ctx.globalAlpha = 1;
      ctx.fillRect(sx - 20, sy - 20, 40, 40);
    }

    // 4. Huge Sky Blast at apex: flash, concentric shockwaves, and 96 radial firework embers.
    if (t >= SKY_BLAST_T) {
      const age = t - SKY_BLAST_T;
      const u = clamp(age / 1.5, 0, 1);
      if (u < 0.55) {
        const fu = u / 0.55;
        const bR = Math.min(S.w, S.h) * (0.14 + easeOut(fu) * 0.42);
        const sFlash = ctx.createRadialGradient(bx, by, 0, bx, by, bR);
        sFlash.addColorStop(0, nvg ? `rgba(220,255,230,${(1 - fu) * 0.95})` : `rgba(255,250,240,${(1 - fu) * 0.95})`);
        sFlash.addColorStop(0.28, nvg ? `rgba(95,255,155,${(1 - fu) * 0.55})` : `rgba(255,155,210,${(1 - fu) * 0.55})`);
        sFlash.addColorStop(0.65, nvg ? `rgba(40,180,105,${(1 - fu) * 0.2})` : `rgba(120,195,255,${(1 - fu) * 0.22})`);
        sFlash.addColorStop(1, "rgba(0,0,0,0)");
        ctx.fillStyle = sFlash;
        ctx.fillRect(bx - bR, by - bR, bR * 2, bR * 2);
      }

      // Double expanding aerial shockwave rings.
      for (let ring = 0; ring < 2; ring++) {
        const ru = clamp((age - ring * 0.09) / 0.85, 0, 1);
        if (ru <= 0 || ru >= 1) continue;
        const rr = Math.min(S.w, S.h) * (0.06 + easeOut(ru) * (0.38 + ring * 0.12));
        ctx.strokeStyle = nvg ? "#9bffbe" : (ring === 0 ? "#fff4dc" : "#ffb5df");
        ctx.globalAlpha = (1 - ru) * 0.7;
        ctx.lineWidth = 2.2 * (1 - ru);
        ctx.beginPath(); ctx.arc(bx, by, rr, 0, Math.PI * 2); ctx.stroke();
      }

      // 96 radial firework embers bursting across the night sky.
      for (let i = 0; i < 96; i++) {
        const ang = (i / 96) * Math.PI * 2 + hash(i, 5, 1) * 0.22;
        const tier = i % 3 === 0 ? 1.0 : i % 3 === 1 ? 0.72 : 0.45;
        const spd = (150 + hash(i, 8, 3) * 260) * tier * (S.w < 600 ? 0.68 : 1.0);
        const drag = 1 - Math.exp(-age * 2.2);
        const dist = (spd / 2.2) * drag;
        const ex = bx + Math.cos(ang) * dist;
        const ey = by + Math.sin(ang) * dist + 72 * age * age;
        const prevAge = Math.max(0, age - 0.055);
        const pDist = (spd / 2.2) * (1 - Math.exp(-prevAge * 2.2));
        const px = bx + Math.cos(ang) * pDist;
        const py = by + Math.sin(ang) * pDist + 72 * prevAge * prevAge;

        const col = nvg ? "#9bffbe" : DRONE_COLORS[i % DRONE_COLORS.length];
        ctx.strokeStyle = col;
        ctx.globalAlpha = (1 - u) * 0.85;
        ctx.lineWidth = 1.6 * (1 - u * 0.4);
        ctx.beginPath(); ctx.moveTo(px, py); ctx.lineTo(ex, ey); ctx.stroke();

        ctx.fillStyle = "#ffffff";
        ctx.globalAlpha = (1 - u) * 0.95;
        ctx.beginPath(); ctx.arc(ex, ey, 1.4 * (1 - u * 0.4), 0, Math.PI * 2); ctx.fill();
      }
    }
    ctx.restore();
  }

  // ---------- Perimeter Show Drones (orbiting gently after the sky blast) ----------
  function drawAmbientDrones(t, dark, nvg, camX, camY, skyPanY) {
    const S = stage;

    for (let i = 0; i < showDrones.length; i++) {
      const d = showDrones[i];
      const launchAt = SKY_BLAST_T + 0.15 + d.delay * 0.8;
      const u = easeInOut((t - launchAt) / LAUNCH_SECONDS);
      if (u <= 0) continue;

      const gx = S.w * 0.5 + (hash(i, 1, 9) - 0.5) * 32 + camX * 0.42;
      const gy = S.h * 0.12 + skyPanY + camY * 0.52;
      const tx = S.w * d.targetX + Math.cos(t * d.orbitSpeed + d.phase) * S.w * d.orbitR + camX * 0.65;
      const ty = S.h * d.targetY + Math.sin(t * d.orbitSpeed * 0.8 + d.phase) * S.h * (d.orbitR * 0.65) + camY * 0.65;

      const arc = Math.sin(u * Math.PI) * (i % 2 === 0 ? 1 : -1) * S.w * 0.06;
      const dx = gx + (tx - gx) * u + arc;
      const dy = gy + (ty - gy) * u;

      if (t < launchAt + LAUNCH_SECONDS + 1.0) {
        d.trail.push({ x: dx, y: dy });
        if (d.trail.length > 16) d.trail.shift();
      } else if (d.trail.length) {
        d.trail.shift();
      }

      if (d.trail.length > 1) {
        for (let k = 1; k < d.trail.length; k++) {
          const a = k / d.trail.length;
          ctx.strokeStyle = nvg ? `rgba(130, 255, 175, ${a * 0.4})` : d.color;
          ctx.globalAlpha = a * 0.35;
          ctx.lineWidth = 1.1;
          ctx.beginPath();
          ctx.moveTo(d.trail[k - 1].x, d.trail[k - 1].y);
          ctx.lineTo(d.trail[k].x, d.trail[k].y);
          ctx.stroke();
        }
      }

      const pulse = 0.55 + 0.45 * Math.sin(t * 7 + d.phase);
      const visAlpha = (u < 1 ? 0.95 : 0.6) * pulse * (dark ? 1 : 0.55);
      ctx.globalAlpha = visAlpha;
      ctx.fillStyle = nvg ? "#9bffbe" : d.color;
      ctx.beginPath();
      ctx.arc(dx, dy, u < 1 ? 2.4 : 1.7, 0, Math.PI * 2);
      ctx.fill();
      ctx.globalAlpha = visAlpha * 0.28;
      ctx.beginPath();
      ctx.arc(dx, dy, u < 1 ? 7.5 : 5.5, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
  }

  // ---------- Interactive Sky Sparks on Click / Tap ----------
  function drawSparks(t, dark, nvg) {
    for (let i = sparks.length - 1; i >= 0; i--) {
      const sp = sparks[i];
      const age = t - sp.t;
      if (age > sp.life || age < 0) { sparks.splice(i, 1); continue; }
      const u = age / sp.life;
      const sx = sp.x + sp.vx * age;
      const sy = sp.y + sp.vy * age + 38 * age * age;
      ctx.fillStyle = nvg ? "#9bffbe" : dark ? sp.color : "#3c2f4d";
      ctx.globalAlpha = (1 - u) * 0.9;
      ctx.beginPath();
      ctx.arc(sx, sy, 1.6 * (1 - u * 0.5), 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
  }

  function drawBackdrop(t, motion, dark, nvg, camX, camY) {
    const S = stage;
    const px = camX * 0.28, py = camY * 0.28;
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
        ctx.globalAlpha = fade * clamp((level - 0.3) * (dark ? 0.42 : 0.28), 0, 0.2);
        ctx.fillText(BG_RAMP[clamp(Math.floor(level * BG_RAMP.length), 1, BG_RAMP.length - 1)], S.x + c * bg.w + px, S.y + r * bg.h + py);
      }
    }
    ctx.globalAlpha = 1;

    ctx.fillStyle = nvg ? "rgba(145, 255, 185, 0.38)" : dark ? "rgba(255, 225, 240, 0.35)" : "rgba(0,0,0,0.18)";
    for (const d of dust) {
      const x = S.x + (((d.x + t * 0.004 * d.s) % 1) * S.w + camX * 0.45 + S.w) % S.w;
      const y = S.y + (((d.y - t * 0.006 * d.s + 1) % 1) * S.h + Math.sin(t * 0.5 + d.p) * 8 + camY * 0.45 + S.h) % S.h;
      ctx.fillRect(x, y, d.s * 1.8, d.s * 1.8);
    }
  }

  // ---------- Foreground Ground Silhouette ----------
  function drawGround(t, dark, nvg, camX, camY) {
    const S = stage;
    const baseY = S.h * (S.w < S.h ? 0.905 : 0.895) + camY * 0.95;
    const pxFar = camX * 0.9;
    const pxNear = camX * 1.25;

    ctx.save();
    ctx.fillStyle = nvg ? "#021208" : dark ? "#070914" : "#8994a8";
    ctx.beginPath();
    ctx.moveTo(-40, S.h + 20);
    for (let i = 0; i <= 24; i++) {
      const u = i / 24;
      const x = u * (S.w + 80) - 40 + pxFar * 0.5;
      const hill = Math.sin(u * 4.2 + 0.6) * S.h * 0.018 + Math.cos(u * 9.5) * S.h * 0.006;
      ctx.lineTo(x, baseY + hill);
    }
    ctx.lineTo(S.w + 40, S.h + 20);
    ctx.closePath();
    ctx.fill();

    for (let i = 0; i < 12; i++) {
      const u = 0.08 + (i / 11) * 0.84;
      const lx = u * S.w + pxFar * 0.5;
      const ly = baseY + Math.sin(u * 4.2 + 0.6) * S.h * 0.018 + Math.cos(u * 9.5) * S.h * 0.006 + 4;
      const tw = 0.55 + 0.45 * Math.sin(t * 2.2 + i * 1.7);
      ctx.fillStyle = nvg ? `rgba(140, 255, 180, ${0.55 * tw})` : `rgba(255, 190, 120, ${0.65 * tw})`;
      ctx.beginPath(); ctx.arc(lx, ly, 1.8, 0, Math.PI * 2); ctx.fill();
    }

    const nearY = baseY + S.h * 0.028;
    const ridgeY = (u) => nearY + Math.sin(u * 3.1 + 2.1) * S.h * 0.014 + Math.cos(u * 13.0) * S.h * 0.004;
    ctx.fillStyle = nvg ? "#010803" : dark ? "#020308" : "#242a38";
    ctx.beginPath();
    ctx.moveTo(-40, S.h + 20);
    for (let i = 0; i <= 28; i++) {
      const u = i / 28;
      ctx.lineTo(u * (S.w + 80) - 40 + pxNear * 0.6, ridgeY(u));
    }
    ctx.lineTo(S.w + 40, S.h + 20);
    ctx.closePath();
    ctx.fill();

    const trees = [0.04, 0.09, 0.14, 0.86, 0.91, 0.96];
    for (let i = 0; i < trees.length; i++) {
      const u = trees[i];
      const tx = u * S.w + pxNear * 0.6;
      const ty = ridgeY(u);
      const h = (18 + (i % 3) * 9) * (S.w < 540 ? 0.85 : 1.15);
      ctx.beginPath();
      ctx.moveTo(tx, ty - h);
      ctx.lineTo(tx - h * 0.36, ty + 8);
      ctx.lineTo(tx + h * 0.36, ty + 8);
      ctx.closePath();
      ctx.fill();
    }

    const spectators = [0.45, 0.475, 0.53];
    for (let i = 0; i < spectators.length; i++) {
      const u = spectators[i];
      const sx = u * S.w + pxNear * 0.6;
      const sy = ridgeY(u);
      const sh = i === 1 ? 11 : 13;
      ctx.beginPath();
      ctx.arc(sx, sy - sh, 2.1, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillRect(sx - 2.2, sy - sh + 2.5, 4.4, sh);
    }
    ctx.restore();
  }

  function drawEventHud(dark, nvg) {
    const S = stage;
    const compact = S.w < 680;
    ctx.save();
    ctx.font = `${compact ? 9 : 10}px ${FONT}`;
    ctx.fillStyle = nvg ? "rgba(155, 255, 190, 0.58)" : dark ? "rgba(255, 230, 242, 0.52)" : "rgba(240, 244, 250, 0.72)";
    ctx.textAlign = "center";
    ctx.textBaseline = "bottom";
    if (compact) {
      ctx.fillText("Tap sky / L: morph text  ·  M: mute  ·  N: night-vision", S.w / 2, S.h - 20);
      ctx.fillText("R: replay shot  ·  T: theme  ·  H: hide", S.w / 2, S.h - 7);
    } else {
      ctx.fillText("Move mouse / Arrows: look around  ·  Click sky / L: morph text  ·  R: replay shot  ·  M: mute  ·  N: night-vision  ·  T: theme  ·  H: hide", S.w / 2, S.h - 10);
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
    ctx.globalAlpha = isNvg() ? 0.48 : 0.28;
    ctx.filter = "blur(3.5px)";
    ctx.drawImage(bloom, 0, 0, W, H);
    ctx.restore();
  }

  function drawLens(t, dark, nvg) {
    const S = stage, cx = S.x + S.w / 2, cy = S.y + S.h / 2;
    const vig = ctx.createRadialGradient(cx, cy, S.h * 0.45, cx, cy, S.w * 0.72);
    vig.addColorStop(0, "rgba(0,0,0,0)");
    vig.addColorStop(1, nvg ? "rgba(0,12,4,0.58)" : dark ? "rgba(0,0,0,0.5)" : "rgba(0,0,0,0.16)");
    ctx.fillStyle = vig;
    ctx.fillRect(S.x, S.y, S.w, S.h);

    if (grain) {
      ctx.save();
      ctx.globalAlpha = nvg ? 0.07 : dark ? 0.04 : 0.045;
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
      sfxFired.fuse = sfxFired.ground = sfxFired.launch = sfxFired.blast = false;
      for (const d of showDrones) d.trail.length = 0;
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
      showToast("Photo loaded. Press <b>C</b> and click your eyes and chin to switch on eye-tracking.");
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
    const ew = r3(dx * 0.48), eh = r3(dx * 0.48 * aspect * 0.34);
    const eyesSet = [{ x: r3(lx), y: r3(ly), w: ew, h: eh }, { x: r3(rx), y: r3(ry), w: ew, h: eh }];
    const faceSet = { x: r3((lx + rx) / 2), y: r3(eyeY + (chinY - eyeY) * 0.25), w: r3(dx), h: r3((chinY - eyeY) * 0.83) };
    settings = Object.assign({}, settings, { eyes: eyesSet, face: faceSet });
    calib = null;
    build();
    const code = `eyes: [\n    ${JSON.stringify(eyesSet[0])},\n    ${JSON.stringify(eyesSet[1])}\n  ],\n  face: ${JSON.stringify(faceSet)},`
      .replace(/"(\w+)":/g, "$1: ").replace(/,(?=\w)/g, ", ");
    if (navigator.clipboard) navigator.clipboard.writeText(code).catch(() => {});
    showToast(`Done! Eye-tracking is on. To keep these, paste into the settings in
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
    if (e.target.closest && e.target.closest("#welcome, #toast pre, #sound-btn")) return;
    ensureAudio();
    if (calib && calib.done) { calib = null; showToast(""); return; }
    if (calib) { calibClick(e.clientX, e.clientY); return; }
    setMouse(e.clientX, e.clientY);
    const nowT = (performance.now() - startTime) / 1000;
    if (e.clientY < stage.h * 0.24) nextSkyLine(nowT);
    ripples.push({ x: e.clientX, y: e.clientY, t: nowT });
    spawnClickSparks(e.clientX, e.clientY, nowT);
    playClickSpark();
  });
  window.addEventListener("keydown", (e) => {
    const k = e.key.toLowerCase();
    keysDown.add(k);
    ensureAudio();
    if (k === "t") { theme = theme === "dark" ? "paper" : "dark"; localStorage.setItem("ascii-theme", theme); applyTheme(); }
    if (k === "m") {
      soundMuted = !soundMuted;
      localStorage.setItem("ascii-muted", soundMuted ? "1" : "0");
      updateSoundBtn();
    }
    if (k === "n") {
      visionMode = visionMode === "starlight" ? "nvg" : "starlight";
      localStorage.setItem("ascii-vision", visionMode);
      if (theme !== "dark") { theme = "dark"; localStorage.setItem("ascii-theme", theme); }
      applyTheme();
    }
    if (k === "l") nextSkyLine((performance.now() - startTime) / 1000);
    if (k === "h") { showHud = !showHud; updateSoundBtn(); }
    if (k === "s") {
      const dpr = canvas.width / window.innerWidth;
      const out = document.createElement("canvas");
      out.width = Math.round(stage.w * dpr); out.height = Math.round(stage.h * dpr);
      out.getContext("2d").drawImage(canvas, stage.x * dpr, stage.y * dpr, out.width, out.height, 0, 0, out.width, out.height);
      const a = document.createElement("a");
      a.download = "night-drone-show-portrait.png"; a.href = out.toDataURL("image/png"); a.click();
    }
    if (k === "r") replayShow();
    if (k === "d") debug = !debug;
    if (k === "c") startCalib();
    if (k === "escape" && calib) { calib = null; showToast(""); }
  });
  if (soundBtn) {
    soundBtn.addEventListener("click", () => {
      const wasReady = audioCtx && audioCtx.state === "running";
      ensureAudio();
      if (!wasReady) {
        soundMuted = false;
        localStorage.setItem("ascii-muted", "0");
        if (audioCtx && audioCtx.state === "suspended") {
          audioCtx.resume().then(() => { updateSoundBtn(); replayShow(); }).catch(() => {});
        } else {
          updateSoundBtn();
          replayShow();
        }
      } else {
        soundMuted = !soundMuted;
        localStorage.setItem("ascii-muted", soundMuted ? "1" : "0");
        updateSoundBtn();
      }
    });
  }
  window.addEventListener("keyup", (e) => keysDown.delete(e.key.toLowerCase()));
  let resizeTimer;
  window.addEventListener("resize", () => { clearTimeout(resizeTimer); resizeTimer = setTimeout(build, 150); });

  updateSoundBtn();
  build();
  if (window.PORTRAIT_SRC) load(window.PORTRAIT_SRC);
  else load("photo/pic.webp", null, () => load("photo/img.png", null, () => { if (welcome) welcome.hidden = false; }));
  requestAnimationFrame(frame);
})();
