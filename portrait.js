// Settings for your portrait. All positions are fractions of the photo:
// x: 0 = left edge, 1 = right edge   y: 0 = top, 1 = bottom.
//
// Easiest way to fill these in: open index.html, choose your photo, press C and click
// your eyes and chin. The page prints the numbers for you to paste here.
// Press D any time to see these shapes drawn over your photo.
//
// Your photo itself is NOT stored here. `node tools/embed-photo.js photo/img.webp`
// writes it to my-portrait.js.
window.PORTRAIT_SETTINGS = {
  // Eye centres and sizes, used for blinking and eyes that follow the cursor.
  eyes: [
    { x: 0.395, y: 0.326, w: 0.054, h: 0.028 },
    { x: 0.464, y: 0.314, w: 0.054, h: 0.028 }
  ],
  // Rough face oval (centre and half-size). Dark areas outside it are treated as hair.
  face: { x: 0.432, y: 0.352, w: 0.092, h: 0.115 },
  // Which way the wind blows the hair: x 1 = to the right, -1 = to the left; y -0.15 = slightly up.
  wind: { x: 1, y: -0.15 },
  // Clothing area so the outfit breathes instead of blowing like hair.
  body: [
    [[0.16, 0.45], [0.68, 0.45], [0.72, 1.0], [0.16, 1.0]]
  ],
  // Folded hands region and finger glints.
  hand: [
    [0.30, 0.85], [0.38, 0.77], [0.51, 0.84], [0.49, 0.96], [0.31, 0.94]
  ],
  fingers: [
    [[0.39, 0.82], [0.36, 0.86], [0.33, 0.90]],
    [[0.42, 0.83], [0.39, 0.88], [0.36, 0.92]],
    [[0.45, 0.85], [0.43, 0.89], [0.40, 0.93]],
    [[0.43, 0.90], [0.46, 0.92], [0.49, 0.94]]
  ],
  // Isolate the portrait cleanly from studio walls & upper decor so the open sky shines behind.
  backdrop: {
    mode: "studio-cutout",
    topShelfY: 0.228,
    crownXMin: 0.33,
    crownXMax: 0.53,
    crownTopY: 0.172
  },
  // Visible subject bounds (after background removal) so mobile & portrait screens frame her full-width.
  subject: { cx: 0.44, w: 0.56, top: 0.18 },
  // Sexy / flirty lines displayed in the sky above the portrait.
  skyLines: [
    "Even the stars get jealous when you look up.",
    "Careful — one smile from you and the whole sky forgets how to breathe.",
    "The night is cool, yet you're the only heat in the air.",
    "If gravity fails tonight, blame the way you look right there.",
    "Every constellation up here is just trying to spell your name.",
    "Too dangerous for a quiet night — too gorgeous to look away."
  ]
};

window.PORTRAIT_SRC = "";   // filled in by my-portrait.js (or fallback to photo/img.webp)
