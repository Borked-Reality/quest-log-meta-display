/* BirdAR on the glasses alone: the glasses' own microphone, BirdNET running in this page, and the
   collection kept here. Reports to hud.js with the same messages the phone sends ("now" and "dex").
   Loaded on the first pinch, so the page itself stays light. */
import { detector } from "./birdnet/detector.js";
import { v3 } from "./birdnet/v3-service.js";

const Birds = window.Birds, Spectrum = window.Spectrum;
const SAVE = "birddex.v1", PLACE = "birddex-place", LOCALS = "birddex-local", SCORES = "birddex-geo", TRYING = "birddex-trying";
const CATCH = 0.5, AGAIN_S = 600, LOCAL = 0.03;      // as in listen.js
const ROWS = 48;                                     // pitches in the live picture; Spectrum.ROWS is half of it
const now = () => Math.floor(Date.now() / 1000);
const read = (k, d) => { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch { return d; } };
const write = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); return true; } catch { return false; } };
const credit = c => (c ? [c.author, c.license].filter(Boolean).join(", ").slice(0, 80) : "");

let mine = read(SAVE, {}), local = read(LOCALS, []), walk = new Map(), run = null, columns = [];
let tell = () => {}, show = () => {};
const record = (sci, x = mine[sci]) => [sci, x.name, x.rar ?? -1, x.n || 0, x.num || 0, x.first || 0, x.by || ""];
const tally = () => [local.filter(b => mine[b.sci]).length, local.length];

/* What the Sound check screen shows. */
export const facts = { rate: 0, filter: null, top: 0, ms: 0, checks: 0 };

const WHY = {
  NotFoundError: ["Microphone is off for this app", "In the Meta AI app, turn on Developer Mode with a verified developer account. Then reopen BirdAR."],
  NotAllowedError: ["Microphone not allowed", "Allow it under Permissions in the app menu, then pinch to try again."],
  NotReadableError: ["Microphone is busy", "End your call or recording, then pinch to try again."],
};

/* ---------------- birds ---------------- */
function sendDex() {
  tell({ k: "dex", at: Date.now() / 1000, i: 0, n: 1, d: tally(),
    e: [...Object.entries(mine).sort((a, b) => a[1].num - b[1].num).map(([sci]) => record(sci)), ...local.filter(b => !mine[b.sci]).map(b => record(b.sci, b))] });
}
function sendNow(on) {
  const list = [...walk.entries()].sort((a, b) => b[1].last - a[1].last).slice(0, 5), top = list[0];
  tell({ k: "now", at: Date.now() / 1000, on, d: tally(), s: top && top[1].call ? [top[0], top[1].call] : null,
    b: list.map(([sci, w]) => [record(sci, mine[sci] || w), w.conf * 100, w.last, w.isNew]) });
}
v3.onStart = () => write(TRYING, 1);                 // left behind if starting the model closes the app
detector.onResult = ({ detections, ms }) => {
  if (!facts.checks++) localStorage.removeItem(TRYING);
  facts.ms = ms;
  let isNew = false, any = false;
  for (const d of detections) {
    if (!detector.isBird(d.index)) continue;
    any = true;
    const sci = d.scientificName, t = now(), rar = Birds.rarity(d.geoscore), old = walk.get(sci);
    const w = { name: d.commonNameI18n, rar, by: credit(d.photoCredit), conf: d.confidence, best: old?.best || 0, last: t, call: old?.call || "", isNew: old?.isNew || false, counted: old?.counted || 0 };
    if (d.confidence > w.best || !w.call) { w.call = Spectrum.print(columns); w.best = d.confidence; }
    walk.set(sci, w);
    if (d.confidence < CATCH) continue;
    let m = mine[sci];
    if (!m) { m = mine[sci] = { name: w.name, rar, n: 1, num: Object.keys(mine).length + 1, first: t, last: t, by: w.by }; w.isNew = isNew = true; w.counted = t; }
    if (rar >= 0) m.rar = rar;
    if (t - w.counted > AGAIN_S) { m.n++; w.counted = t; }
    m.last = t;
    if (!write(SAVE, mine)) show("note", "Storage is full");
  }
  if (any) sendNow(true);
  if (isNew) sendDex();
};
v3.onDead = () => stop(["Not enough memory", "Your glasses couldn't keep bird recognition running. Pinch to try again."]);

/* ---------------- place ---------------- */
/* Which birds are likely here this week. The location model runs once per place and week, then
   leaves memory before the bird model loads. Without a location every US and Canada bird counts. */
async function locate(me) {
  let p = null;
  try {
    p = await new Promise((ok, no) => {
      setTimeout(no, 25000);                         // also when the question is left unanswered
      navigator.geolocation.getCurrentPosition(g => ok([+g.coords.latitude.toFixed(1), +g.coords.longitude.toFixed(1)]), no, { timeout: 20000, maximumAge: 36e5 });
    });
    write(PLACE, p);
  } catch { p = read(PLACE, null); }
  if (!p || run !== me) return;
  const d = new Date(), key = [...p, d.getMonth(), Math.min(3, Math.floor((d.getDate() - 1) / 7))].join(), had = read(SCORES, null);
  if (had?.key === key) { detector.geo = { scores: Float32Array.from(had.s, x => x ?? NaN), neutral: had.neutral }; return; }
  await detector.setLocation(p[0], p[1]);
  detector.dropGeo();
  write(SCORES, { key, neutral: detector.geo.neutral, s: Array.from(detector.geo.scores, x => (Number.isNaN(x) ? null : +x.toFixed(4))) });
  local = detector.species().filter(s => detector.isBird(s.index) && s.geoscore >= LOCAL).sort((a, b) => b.geoscore - a.geoscore)
    .map(s => ({ sci: s.scientificName, name: s.commonNameI18n, rar: Birds.rarity(s.geoscore), by: credit(s.photoCredit) }));
  for (const b of local) if (mine[b.sci]) mine[b.sci].rar = b.rar;
  write(LOCALS, local); write(SAVE, mine);
}

/* ---------------- listening ---------------- */
detector.birdsOnly = true;
detector.rate = 0.5;                                 // a check every 2 seconds; it slows itself down if the glasses can't keep up
detector.onStatus = s => {
  if (run && s.state === "loading") show("load", "Getting bird songs", s.total ? s.loaded / s.total : 0, `${Math.round(s.loaded / 1e6)} of ${Math.round(s.total / 1e6)} MB, only once`);
};

/* `canvas`: where the live picture goes. `onTell` gets messages, `onShow(kind, ...)` the state:
   "ask", "load", "on", "off" (with [title, text] when something went wrong), "note". */
export async function start(canvas, onTell, onShow) {
  if (run) return;
  tell = onTell; show = onShow;
  const me = run = {};
  show("ask");
  try {
    const ctx = me.ctx = new AudioContext();
    ctx.resume();
    const stream = await navigator.mediaDevices.getUserMedia({ audio: { channelCount: 1, echoCancellation: false, noiseSuppression: false, autoGainControl: false } });
    me.stream = stream;
    if (run !== me) return close(me);
    const track = stream.getAudioTracks()[0], set = track.getSettings?.() || {};
    track.onended = () => run === me && stop(["Microphone stopped", "Pinch to listen again."]);
    Object.assign(facts, { rate: ctx.sampleRate, filter: set.noiseSuppression ?? null, top: 0, ms: 0, checks: 0 });
    await ctx.audioWorklet.addModule(new URL("./birdnet/audio-processor.js", import.meta.url));
    if (run !== me) return close(me);
    const src = ctx.createMediaStreamSource(stream), node = new AudioWorkletNode(ctx, "audio-processor");
    src.connect(node); node.connect(ctx.destination);   // silent, but keeps the worklet running
    // The picture moves as soon as the microphone is open, while the models still load
    const roll = Spectrum.scroller(canvas, 3);
    let heard = 0;
    columns = []; walk = new Map();
    node.port.onmessage = e => {
      if (run !== me) return;
      const v = Spectrum.levels(e.data, ctx.sampleRate, ROWS);
      columns.push(Float32Array.from({ length: Spectrum.ROWS }, (_, i) => Math.max(v[2 * i], v[2 * i + 1])));
      if (columns.length > Spectrum.COLS) columns.shift();
      // Highest pitch that stands out and isn't just a faint trace next to the loudest one
      const raw = v.slice(), floor = Math.max(...raw) - 25, rise = roll(v);
      if (++heard > 25) for (let r = ROWS - 1; r >= 0; r--) if (rise[r] > 9 && raw[r] > floor) { facts.top = Math.max(facts.top, Spectrum.LOW + (Spectrum.HIGH - Spectrum.LOW) * (r + 1) / ROWS); break; }
      detector.push(e.data);
    };
    show("load", "Finding your local birds", 0, "");
    await locate(me).catch(e => console.error("location:", e));
    if (run !== me) return;
    sendDex();
    show("load", "Getting bird songs", 0, "");
    await detector.load();
    if (run !== me) return;
    detector.start(ctx.sampleRate);
    sendNow(true); show("on");
  } catch (e) {
    if (run !== me) return close(me);
    console.error(e);
    stop(WHY[e?.name] || ["Couldn't start listening", (navigator.onLine ? String(e?.message || e).slice(0, 120) : "No signal. The first start needs internet.") + " Pinch to try again."]);
  }
}
function close(me) { me.stream?.getTracks().forEach(t => t.stop()); me.ctx?.close().catch(() => {}); }
export function stop(why) {
  if (!run) return;
  const me = run; run = null;
  close(me); detector.stop();
  if (walk.size) sendNow(false);
  show("off", why);
}
// Meta's rule: the microphone is only on while the page is showing
document.addEventListener("visibilitychange", () => { if (document.hidden) stop(["Paused", "BirdAR can't listen while the display is off. Pinch to go on."]); });
addEventListener("pagehide", () => { stop(); localStorage.removeItem(TRYING); });
