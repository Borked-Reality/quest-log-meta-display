/* Sound pictures: time runs left to right, pitch bottom to top, louder is brighter.
   A "print" is one bird call as text, COLS x ROWS cells of 0-15, small enough to send to the glasses. */
(() => {
"use strict";
const COLS = 64, ROWS = 24, LOW = 1000, HIGH = 10000;    // Hz: most birdsong
const HEX = "0123456789abcdef";
// Black (see-through on the glasses) to green to yellow to white
const STOPS = [[0, 0, 0], [16, 92, 70], [70, 214, 140], [255, 225, 90], [255, 255, 255]];
const SHADES = Array.from({ length: 16 }, (_, i) => { const x = i / 15 * 4, k = Math.min(3, Math.floor(x)); return STOPS[k].map((v, j) => Math.round(v + (STOPS[k + 1][j] - v) * (x - k))); });
const N = 1024, WIN = Float32Array.from({ length: N }, (_, i) => .5 - .5 * Math.cos(2 * Math.PI * i / N));
const COS = Float32Array.from({ length: N / 2 }, (_, i) => Math.cos(2 * Math.PI * i / N)), SIN = Float32Array.from({ length: N / 2 }, (_, i) => -Math.sin(2 * Math.PI * i / N));
const re = new Float32Array(N), im = new Float32Array(N);
function fft() {
  for (let i = 1, j = 0; i < N; i++) { let b = N >> 1; for (; j & b; b >>= 1) j ^= b; j ^= b; if (i < j) { const t = re[i]; re[i] = re[j]; re[j] = t; } }   // the input is real, so im is all zero here
  for (let len = 2; len <= N; len <<= 1) for (let i = 0, h = len >> 1, st = N / len; i < N; i += len) for (let k = 0; k < h; k++) {
    const c = COS[k * st], s = SIN[k * st], a = i + k, b = a + h, x = re[b] * c - im[b] * s, y = re[b] * s + im[b] * c;
    re[b] = re[a] - x; im[b] = im[a] - y; re[a] += x; im[a] += y;
  }
}
/* Loudness (dB) at `rows` pitches from LOW to HIGH over a whole piece of sound, so no short call slips between samples. */
function levels(pcm, rate, rows) {
  const power = new Float32Array(N / 2), out = new Float32Array(rows), bin = rate / N;
  let n = 0;
  for (let at = 0; at + N <= pcm.length; at += N / 2, n++) {
    for (let i = 0; i < N; i++) { re[i] = pcm[at + i] * WIN[i]; im[i] = 0; }
    fft();
    for (let i = 0; i < N / 2; i++) power[i] += re[i] * re[i] + im[i] * im[i];
  }
  for (let r = 0; r < rows; r++) {
    const a = Math.floor((LOW + (HIGH - LOW) * r / rows) / bin), b = Math.max(a + 1, Math.floor((LOW + (HIGH - LOW) * (r + 1) / rows) / bin));
    let top = 0;
    for (let i = a; i < b && i < power.length; i++) if (power[i] > top) top = power[i];
    out[r] = 10 * Math.log10(top / (n || 1) + 1e-9);
  }
  return out;
}
/* The last COLS columns as a print. Each pitch's usual level is taken off, so steady wind and traffic fade. */
function print(columns) {
  const c = columns.slice(-COLS), cells = c.map(() => new Float32Array(ROWS));
  if (!c.length) return "";
  let top = 18;                                           // quiet noise is not blown up to full brightness
  for (let r = 0; r < ROWS; r++) {
    const mid = c.map(x => x[r]).sort((a, b) => a - b)[Math.floor(c.length * .65)];
    c.forEach((x, i) => { cells[i][r] = Math.max(0, x[r] - mid - 4); if (cells[i][r] > top) top = cells[i][r]; });
  }
  return "0".repeat((COLS - c.length) * ROWS) + cells.map(x => Array.from(x, v => HEX[Math.round(v / top * 15)]).join("")).join("");
}
const small = document.createElement("canvas"); small.width = COLS; small.height = ROWS;
/* Draw a print on a canvas, revealed up to `part` (0 to 1). */
function paint(canvas, text, part = 1) {
  const s = small.getContext("2d"), img = s.createImageData(COLS, ROWS);
  for (let c = 0; c < COLS * part; c++) for (let r = 0; r < ROWS; r++) {
    const [R, G, B] = SHADES[parseInt(text[c * ROWS + r], 16) || 0];
    img.data.set([R, G, B, 255], ((ROWS - 1 - r) * COLS + c) * 4);
  }
  s.putImageData(img, 0, 0);
  const g = canvas.getContext("2d");
  g.imageSmoothingEnabled = true; g.imageSmoothingQuality = "high";
  g.drawImage(small, 0, 0, canvas.width, canvas.height);
  if (part < 1) { g.fillStyle = "#fff"; g.fillRect(part * canvas.width - 2, 0, 3, canvas.height); }
}
/* The scrolling sound picture, newest on the right: returns a function that adds one column of levels.
   Brightness follows how far a sound rises above what is usual at its pitch, scaled to the loudest recent
   sound. The function returns that rise for each pitch. */
function scroller(c, step) {
  const g = c.getContext("2d");
  let usual = null, top = 20, warm = 0;
  g.clearRect(0, 0, c.width, c.height);
  return v => {
    const R = v.length, h = c.height / R;
    usual = usual || Float32Array.from(v);
    g.drawImage(c, -step, 0);
    let peak = 0;
    for (let r = 0; r < R; r++) {
      usual[r] += Math.min(6, v[r] - usual[r]) * (warm < 20 ? .2 : .03);
      v[r] -= usual[r] + 3; if (v[r] > peak) peak = v[r];
    }
    warm++; top = Math.max(18, peak, top * .99);
    for (let r = 0; r < R; r++) {
      const [a, b, d] = SHADES[Math.min(15, Math.max(0, Math.round(v[r] / top * 15)))];
      g.fillStyle = `rgb(${a},${b},${d})`;
      g.fillRect(c.width - step, c.height - (r + 1) * h, step, h + 1);
    }
    return v;
  };
}
window.Spectrum = { COLS, ROWS, LOW, HIGH, SHADES, levels, print, paint, scroller, ok: t => typeof t === "string" && t.length === COLS * ROWS && /^[0-9a-f]+$/.test(t) };
})();
