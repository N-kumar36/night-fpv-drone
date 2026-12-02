// Settings for your portrait. All positions are fractions of the photo:
// x: 0 = left edge, 1 = right edge   y: 0 = top, 1 = bottom.
//
// Easiest way to fill these in: open index.html, choose your photo, press C and click
// your eyes and chin. The page prints the numbers for you to paste here.
// Press D any time to see these shapes drawn over your photo.
//
// Your photo itself is NOT stored here. `node tools/embed-photo.js photo/pic.webp --reset`
// writes it to my-portrait.js.
window.PORTRAIT_SETTINGS = {
  // Eye centres and sizes, used for blinking and eyes that follow the cursor.
  eyes: [
    { x: 0.458, y: 0.258, w: 0.064, h: 0.028 },
    { x: 0.572, y: 0.285, w: 0.064, h: 0.028 }
  ],
  // Rough face oval (centre and half-size). Dark areas outside it are treated as hair.
  face: { x: 0.512, y: 0.305, w: 0.145, h: 0.145 },
  // Which way the wind blows the hair: x 1 = to the right, -1 = to the left; y -0.1 = slightly up.
  wind: { x: 1, y: -0.1 },
  // Clothing area so the outfit breathes instead of blowing like hair.
  body: [
    [[0.02, 0.46], [0.95, 0.46], [0.98, 1.0], [0.02, 1.0]]
  ],
  // Hand resting on chin + fluffy scrunchie region.
  hand: [
    [0.51, 0.42], [0.89, 0.44], [0.89, 0.65], [0.50, 0.57]
  ],
  fingers: [
    [[0.64, 0.47], [0.57, 0.44], [0.54, 0.49]],
    [[0.65, 0.50], [0.59, 0.48], [0.55, 0.55]]
  ],
  // Softly dissolve complex indoor backgrounds & top ceiling glares into the night sky.
  backdrop: {
    mode: "portrait-vignette",
    cx: 0.51,
    cy: 0.32,
    rx: 0.36,
    ry: 0.29
  },
  // Visible subject bounds for responsive framing on desktop and mobile.
  subject: { cx: 0.50, w: 0.78, top: 0.07 },
  // Sexy / flirty lines displayed as drone formations in the sky.
  skyLines: [
    "Even the stars get jealous when you look up.",
    "Careful — one smile from you and the whole sky forgets how to breathe.",
    "The night is cool, yet you're the only heat in the air.",
    "If gravity fails tonight, blame the way you look right there.",
    "Every constellation up here is just trying to spell your name.",
    "Too dangerous for a quiet night — too gorgeous to look away."
  ]
};

window.PORTRAIT_SRC = "";   // filled in by my-portrait.js
