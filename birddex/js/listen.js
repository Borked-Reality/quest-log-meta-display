/* Birddex on the phone: listens, names birds with BirdNET, keeps the collection, feeds the glasses. */
import { detector } from './birdnet/detector.js';
import { v3 } from './birdnet/v3-service.js';
import { sessions } from './store.js';

const $ = id => document.getElementById(id);
const esc = s => String(s ?? "").replace(/[&<>"']/g, c => "&#" + c.charCodeAt(0) + ";");
const L = window.BirdLink, Birds = window.Birds;
const SAVE = "birddex.v1", LINK = "birddex-link", PLACE = "birddex-place";
const CATCH = 0.5;               // how sure BirdNET must be before a bird goes in the Birddex
const AGAIN_S = 600;             // hearing the same bird after this long counts as another time
const LOCAL = 0.03;              // the location model's score from which a bird counts as local
const SEND_GAP = 4000, REPEAT_GAP = 90000;
const DAY_MAX = 230, DAY_REPEAT = 170;   // ntfy.sh allows 250 messages a day; the last ones are kept for new birds
const now = () => Math.floor(Date.now() / 1000);
const read = (k, d) => { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch { return d; } };
const write = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); return true; } catch { return false; } };

/* The collection: { scientific name: { name, rar, n: times, num, first, last, by: photo credit } } */
let mine = read(SAVE, {}), local = read("birddex-local", []), walk = new Map();
let link = read(LINK, null);
if (!L.valid(link)) { link = L.create(); write(LINK, link); }

const record = (sci, x = mine[sci]) => [sci, x.name, x.rar ?? -1, x.n || 0, x.num || 0, x.first || 0, x.by || ""];
const credit = c => (c ? [c.author, c.license].filter(Boolean).join(", ").slice(0, 80) : "");
const tally = () => [local.filter(b => mine[b.sci]).length, local.length];

/* ---------------- screen ---------------- */
const status = t => { $("status").textContent = t; };
const pic = (sci, name, got, size) => `<span class="p">${Birds.svg(name, size, got)}<img class="${got ? "" : "lost"}" src="${esc(Birds.photo(sci))}" alt="" loading="lazy" onerror="this.remove()"></span>`;
const dots = r => Birds.dot(r ?? -1);
/* One bird in a list, as a button that opens `act`. */
const row = (sci, name, rar, sub, act, got = true) => `<li data-sci="${esc(sci)}"><button data-open="${esc(act)}">${pic(sci, name, got, 70)}
  <span class="t"><b>${esc(name)}${dots(rar)}</b><span class="small">${esc(sub)}</span></span>${mine[sci] ? `<span class="got" aria-label="In your Birddex">✓</span>` : ""}</button></li>`;
let walkHtml = "";
function drawWalk() {
  const html = [...walk.entries()].sort((a, b) => b[1].start - a[1].start).map(([sci, w]) =>
    row(sci, w.name, w.rar, [mine[sci]?.num ? "No. " + mine[sci].num : "Not sure enough to add yet", Math.round(w.conf * 100) + "% sure"].join(" · "), "bird:" + sci)).join("");
  if (html !== walkHtml) $("walk").innerHTML = walkHtml = html;   // only on a change, so photos don't flicker
  glow();
}
/* Light up the birds singing right now. */
function glow() { for (const li of $("walk").children) li.classList.toggle("now", !!run && now() - (walk.get(li.dataset.sci)?.last || 0) < 4); }
function drawDex() {
  const [a, b] = tally(), all = Object.keys(mine).length;
  $("tally").textContent = b ? `${a} of ${b} local birds` : all ? `${all} found` : "";
  $("dexnote").textContent = b ? `${b} birds are likely near you this week. Dimmed ones are still out there.` : "Birds you hear are collected here.";
  const here = new Set(local.map(x => x.sci));
  const list = [...Object.entries(mine).sort((x, y) => x[1].num - y[1].num).map(([sci, m]) => ({ sci, name: m.name, got: m })), ...local.filter(x => !mine[x.sci])];
  $("dex").innerHTML = list.map(x => `<li><button class="${x.got ? "" : "not"}" data-open="bird:${esc(x.sci)}">${pic(x.sci, x.name, !!x.got, 80)}${esc(x.name)}<small>${x.got ? "No. " + x.got.num + (here.size && !here.has(x.sci) ? " · visitor" : "") : ""}</small></button></li>`).join("");
  drawExplore();
}
function drawExplore() {
  const q = $("find").value.trim().toLowerCase(), todo = $("todo").getAttribute("aria-pressed") === "true";
  let list = local.filter(x => (!todo || !mine[x.sci]) && (!q || (x.name + " " + x.sci).toLowerCase().includes(q)));
  if ($("sort").value === "name") list = [...list].sort((a, b) => a.name.localeCompare(b.name));
  $("near").textContent = local.length ? "Update my location" : "Find birds near me";
  $("explorenote").textContent = !local.length ? "See which birds are likely near you right now. This loads about 10 MB once." : list.length ? `${list.length} birds likely near you this week` : "No local bird matches that.";
  $("explore").innerHTML = list.map(x => row(x.sci, x.name, x.rar, Birds.RARITY[x.rar] || "", "bird:" + x.sci)).join("");
}
for (const [id, ev] of [["find", "input"], ["sort", "change"]]) $(id).addEventListener(ev, drawExplore);
$("todo").onclick = () => { $("todo").setAttribute("aria-pressed", $("todo").getAttribute("aria-pressed") !== "true"); drawExplore(); };
$("near").onclick = async () => {
  $("near").disabled = true; $("explorenote").textContent = "Finding birds near you…";
  try { if (await locate()) sendDex(); else $("explorenote").textContent = "Birddex needs your location for this. Allow it for this page, then try again."; }
  catch (e) { console.error(e); $("explorenote").textContent = "Couldn't load the local bird list. Check your signal and try again."; }
  $("near").disabled = false;
};
const TITLES = { sound: "Sound ID", explore: "Explore birds", dex: "Your Birddex", glasses: "Glasses" };
function view(v) {
  for (const k in TITLES) $("v-" + k).hidden = k !== v;
  for (const b of document.querySelectorAll("nav button")) b.dataset.v === v ? b.setAttribute("aria-current", "page") : b.removeAttribute("aria-current");
  $("title").textContent = TITLES[v]; scrollTo(0, 0);
}
document.querySelector("nav").onclick = e => { const b = e.target.closest("[data-v]"); if (b) view(b.dataset.v); };

/* ---------------- bird pages and recordings ---------------- */
let audioUrl = "", years = null, sheetId = 0;
document.addEventListener("click", e => {
  const o = e.target.closest?.("[data-open]")?.dataset.open;
  if (!o) return;
  const k = o.indexOf(":"), id = o.slice(k + 1);
  o.startsWith("bird") ? birdPage(id) : sessionPage(+id);
});
function sheet(html) {
  $("body").innerHTML = html;
  if (!$("sheet").open) { $("sheet").showModal(); history.pushState({ sheet: 1 }, ""); }
  $("sheet").scrollTop = 0;
  return ++sheetId;
}
// The phone's Back button closes the page, like in an app
$("sheet").addEventListener("close", () => { sheetId++; $("body").innerHTML = ""; if (audioUrl) URL.revokeObjectURL(audioUrl); audioUrl = ""; if (history.state?.sheet) history.back(); });
addEventListener("popstate", () => { if ($("sheet").open) $("sheet").close(); });
$("shut").onclick = () => $("sheet").close();

const when = s => new Date(s * 1000).toLocaleDateString([], { month: "short", day: "numeric", year: "numeric" });
const clock = s => Math.floor(s / 60) + ":" + String(Math.floor(s % 60)).padStart(2, "0");
/* A short description from Wikipedia, by scientific name (it redirects to the bird's article). */
async function about(sci) {
  if (detector.about) return detector.about(sci);
  const r = await fetch("https://en.wikipedia.org/api/rest_v1/page/summary/" + encodeURIComponent(sci.replace(/ /g, "_")));
  if (!r.ok) throw new Error(r.status);
  const j = await r.json();
  return { text: j.extract, url: j.content_urls?.mobile?.page || "https://en.wikipedia.org/" };
}
async function birdPage(sci) {
  const m = mine[sci], w = walk.get(sci), l = local.find(x => x.sci === sci), name = (m || w || l)?.name || sci, rar = l?.rar ?? w?.rar ?? m?.rar ?? -1, by = m?.by || l?.by;
  const id = sheet(`${pic(sci, name, true, 260).replace('class="p"', 'class="p hero"')}<h2>${esc(name)}</h2><p><i>${esc(sci)}</i></p>
    <p>${esc(Birds.RARITY[rar] || "Not expected here this week")}${dots(rar)}</p>
    <p>${m ? `No. ${m.num} in your Birddex. First heard ${when(m.first)}. Heard ${m.n || 1} time${m.n > 1 ? "s" : ""}.` : "Not in your Birddex yet."}</p>
    <p class="row">${m ? `<button id="nope">Not this bird</button>` : w ? `<button id="yep" class="main">This is my bird</button>` : ""}</p>
    ${w?.call ? `<h3>The call you heard</h3><canvas id="callpic" width="640" height="180"></canvas>` : ""}
    <h3>Through the year</h3><div id="year"><p class="small">Loading…</p></div>
    <h3>About</h3><div id="about"><p class="small">Loading…</p></div>
    <p><a href="https://xeno-canto.org/species/${encodeURIComponent(sci.replace(/ /g, "-"))}" target="_blank" rel="noopener">Compare with other recordings on xeno-canto</a></p>
    ${by ? `<p class="small">Photo: ${esc(by)}</p>` : ""}`);
  if (w?.call) Spectrum.paint($("callpic"), w.call);
  if ($("nope")) $("nope").onclick = () => {
    delete mine[sci]; walk.delete(sci); skip.add(sci);
    Object.values(mine).sort((a, b) => a.num - b.num).forEach((x, i) => { x.num = i + 1; });
    write(SAVE, mine); drawWalk(); drawDex(); sendDex(); $("sheet").close();
  };
  if ($("yep")) $("yep").onclick = () => { collect(sci, w, by); drawWalk(); drawDex(); queueNow(true); birdPage(sci); };
  about(sci).then(a => { if (id === sheetId) $("about").innerHTML = `<p>${esc(a.text)}</p><p class="small">${a.from ? esc(a.from) : `<a href="${esc(a.url)}" target="_blank" rel="noopener">From Wikipedia</a>, CC BY-SA`}</p>`; })
    .catch(() => { if (id === sheetId) $("about").innerHTML = `<p class="small">Couldn't load the description. Check your signal.</p>`; });
  const place = read(PLACE, null);
  try {
    if (!place) throw 0;
    if (!years || years.at !== place.join()) years = { at: place.join(), get: await detector.year(...place) };
    const y = years.get(l?.idx ?? w?.idx ?? detector.species().find(x => x.scientificName === sci)?.index);
    if (id !== sheetId) return;
    if (!y) throw 0;
    const top = Math.max(.1, ...y), d = new Date(), wk = d.getMonth() * 4 + Math.min(3, Math.floor((d.getDate() - 1) / 7));
    $("year").innerHTML = `<div class="year" role="img" aria-label="How likely this bird is near you in each week of the year">${y.map((v, i) => `<i class="${i === wk ? "on" : ""}" style="height:${Math.round(v / top * 100)}%"></i>`).join("")}</div><div class="months">${[..."JFMAMJJASOND"].map(x => `<span>${x}</span>`).join("")}</div><p class="small">How likely it is near you each week. Red is this week.</p>`;
  } catch { if (id === sheetId) $("year").innerHTML = `<p class="small">Allow location in Explore to see this.</p>`; }
}
async function drawSessions() {
  let all = [];
  try { all = await sessions.all(); } catch { $("pastnote").textContent = "This browser won't let Birddex save recordings. Your Birddex still works."; }
  $("sessions").innerHTML = all.map(s => `<li><button data-open="session:${s.id}"><span class="t"><b>${esc(new Date(s.id).toLocaleString([], { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" }))}</b>
    <span class="small">${clock(s.secs)} · ${s.birds.length ? s.birds.map(b => esc(b.name)).join(", ") : "No birds"}</span></span></button></li>`).join("");
}
async function sessionPage(sid) {
  const s = (await sessions.all()).find(x => x.id === sid);
  if (!s) return;
  const id = sheet(`<h2 class="under">${esc(new Date(s.id).toLocaleString([], { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" }))}</h2>
    <p class="small">${clock(s.secs)}, ${(s.blob.size / 1e6).toFixed(1)} MB on this phone. Tap a bird to jump to its call.</p><audio id="tape" controls></audio>
    <ul class="list">${s.birds.map((b, i) => `<li data-i="${i}"><button data-i="${i}">${pic(b.sci, b.name, true, 70)}<span class="t"><b>${esc(b.name)}${dots(b.rar)}</b><span class="small">${Math.round(b.conf * 100)}% sure · ${b.at.slice(0, 4).map(clock).join(", ")}${b.at.length > 4 ? "…" : ""}</span></span></button></li>`).join("") || "<li>No birds in this one.</li>"}</ul>
    <p class="row"><button id="erase">Delete recording</button></p>`);
  const t = $("tape"); audioUrl = URL.createObjectURL(s.blob);
  // Browser recordings carry no length: jump to the end once so the slider and seeking work
  t.onloadedmetadata = () => { if (t.duration === Infinity) { t.ontimeupdate = () => { t.ontimeupdate = light; t.currentTime = 0; }; t.currentTime = 1e7; } else t.ontimeupdate = light; };
  const items = [...$("body").querySelectorAll("li[data-i]")];
  const light = () => { if (id === sheetId) for (const li of items) li.classList.toggle("now", s.birds[li.dataset.i].at.some(a => t.currentTime >= a && t.currentTime < a + 4)); };
  t.src = audioUrl;
  for (const li of items) li.onclick = () => {
    const at = s.birds[li.dataset.i].at, next = at.find(a => a > t.currentTime + .5 && !t.paused) ?? at[0];   // tap again for the next call
    t.currentTime = next; t.play().catch(() => {});
  };
  let sure = false;
  $("erase").onclick = async () => {
    if (!sure) { sure = true; $("erase").textContent = "Tap again to delete"; return; }
    await sessions.drop(s.id).catch(() => {}); $("sheet").close(); drawSessions();
  };
}

/* ---------------- birds ---------------- */
const skip = new Set();          // "Not this bird" on this walk
function collect(sci, w, by) {
  const m = mine[sci] = { name: w.name, rar: w.rar, n: 1, num: Object.keys(mine).length + 1, first: now(), last: now(), by: by || "" };
  w.isNew = true; w.lastCount = now();
  if (!write(SAVE, mine)) status("Couldn't save. Your phone's storage for this page is full or blocked.");
  return m;
}
detector.onResult = ({ detections }) => {
  let isNew = false, fresh = false;
  for (const d of detections) {
    if (!detector.isBird(d.index) || skip.has(d.scientificName)) continue;
    const sci = d.scientificName, t = now(), rar = Birds.rarity(d.geoscore), before = walk.get(sci);
    if (!before) fresh = true;
    const w = { name: d.commonNameI18n, idx: d.index, at: before?.at || [], rar, conf: Math.max(before?.conf || 0, d.confidence), start: before?.start || Date.now(), last: t, call: before?.call || "", callConf: before?.callConf || 0, isNew: before?.isNew || false, lastCount: before?.lastCount || 0 };
    // Keep the sound picture of its clearest call. The model answers about 3 seconds behind the sound.
    if (d.confidence > w.callConf || !w.call) { w.call = Spectrum.print(columns); w.callConf = d.confidence; }
    if (!before || t - before.last > 6) w.at.push(Math.max(0, (Date.now() - run.t0) / 1000 - 4));   // a new call: where it is in the recording
    walk.set(sci, w);
    if (d.confidence < CATCH) continue;
    let m = mine[sci];
    if (!m) {
      m = collect(sci, w, credit(d.photoCredit)); isNew = true;
      navigator.vibrate?.([60, 60, 120]);
    }
    if (rar >= 0) m.rar = rar;
    if (t - w.lastCount > AGAIN_S) { m.n++; w.lastCount = t; }
    m.last = t;
    if (!write(SAVE, mine)) status("Couldn't save. Your phone's storage for this page is full or blocked.");
    $("darkname").textContent = w.name;
  }
  drawWalk();
  if (!detections.length) return;
  if (isNew) drawDex();
  queueNow(isNew || fresh);
};
detector.onRateLowered = () => { $("mic").textContent = "Your phone is checking less often so it can keep up."; };
v3.onDead = () => { stop("Your phone ran out of memory for bird recognition. Close other apps and tabs, then start again."); };

/* ---------------- glasses ---------------- */
let sending = false, lastSent = 0, want = 0, timer = 0, relay = "";
function budget(max) {
  const d = new Date().toDateString(), c = read("birddex-sent", {});
  if (c.d !== d) { c.d = d; c.n = 0; }
  if (c.n >= max) return false;
  c.n++; write("birddex-sent", c);
  return true;
}
async function post(o, max = DAY_MAX) {
  const body = await L.seal(link.k, o);
  if (body.length > L.MAX) return "big";
  if (!budget(max)) return "spent";
  await L.send(link, body);
  return "ok";
}
/* What the glasses show now. `soon`: a bird that is new on this walk; repeats wait for REPEAT_GAP. */
function queueNow(soon) {
  want = Math.max(want, soon ? 2 : 1);
  if (sending) return;
  clearTimeout(timer);
  timer = setTimeout(sendNow, Math.max(0, lastSent + (want === 2 ? SEND_GAP : REPEAT_GAP) - Date.now()));
}
async function sendNow() {
  const level = want; want = 0; sending = true; lastSent = Date.now();
  const b = [...walk.entries()].sort((x, y) => (y[1].isNew - x[1].isNew) || y[1].last - x[1].last).slice(0, 6)
    .map(([sci, w]) => [mine[sci] ? record(sci) : [sci, w.name, w.rar, 0, 0, 0, ""], Math.round(w.conf * 100), w.last, w.isNew]);
  // The sound picture of the bird the glasses will show on top
  const top = b.length ? (b[0][3] ? b[0] : b.reduce((x, y) => (y[2] > x[2] ? y : x)))[0][0] : "", call = walk.get(top)?.call || "";
  const max = level === 2 ? DAY_MAX : DAY_REPEAT, o = { k: "now", at: Date.now() / 1000, on: !!run, b, d: tally() };
  try {
    let r = await post(call ? { ...o, s: [top, call] } : o, max);
    if (r === "big") r = await post(o, max);
    if (r === "ok") for (const x of b) if (x[3]) { const w = walk.get(x[0][0]); if (w) w.isNew = false; }
    relay = r === "spent" ? "Today's message limit to the glasses is used up. Birds still count here." : "";
  } catch (e) {
    relay = e.status === 429 ? "The message service asked us to slow down. Birds still count here." : "Can't reach the glasses link. Check your signal. Birds still count here.";
    want = Math.max(want, level); lastSent = Date.now() + 15000;
  }
  sending = false; drawLink();
  if (want) queueNow(want === 2);
}
let dexRun = 0;
async function sendDex() {
  const id = ++dexRun, at = Date.now() / 1000, here = new Set(local.map(x => x.sci));
  const e = [...Object.keys(mine).map(s => record(s)).sort((a, b) => a[4] - b[4]), ...local.filter(x => !mine[x.sci]).map(x => [x.sci, x.name, x.rar, 0, 0, 0, x.by])].slice(0, Math.max(here.size, 200));
  // As few messages as fit the size limit
  const parts = [];
  const split = async list => {
    const o = { k: "dex", at, i: 99, n: 99, e: list, d: tally() };
    if (list.length > 1 && (await L.seal(link.k, o)).length > L.MAX) { const h = list.length >> 1; await split(list.slice(0, h)); await split(list.slice(h)); } else parts.push(o);
  };
  if (!e.length) return;
  try {
    await split(e);
    for (let i = 0; i < parts.length; i++) {
      if (id !== dexRun) return;                    // a newer list is on its way
      await post({ ...parts[i], i, n: parts.length });
    }
  } catch { relay = "Couldn't send your Birddex to the glasses. It will try again next time you start."; drawLink(); }
}
function drawLink() { $("linkstate").textContent = relay || "Add Birddex once, then open it from the apps on your glasses whenever you listen."; }
const glassesUrl = () => new URL("./", location.href).href.split("#")[0] + `#t=${link.t}&k=${link.k}`;
$("add").href = "fb-viewapp://web_app_deep_link?appName=Birddex&appUrl=" + encodeURIComponent(glassesUrl());
$("copy").onclick = async () => {
  try { await navigator.clipboard.writeText(glassesUrl()); $("copy").textContent = "Copied"; } catch { $("copy").textContent = "Couldn't copy"; }
  setTimeout(() => { $("copy").textContent = "Copy glasses link"; }, 2500);
};

$("ping").onclick = async () => {
  $("ping").disabled = true; relay = "Sending…"; drawLink();
  try { relay = await post({ k: "hi", at: Date.now() / 1000 }) === "ok" ? "Sent. With Birddex open on your glasses, you should see \"Phone connected\" there." : "Today's message limit to the glasses is used up. Try again tomorrow."; }
  catch (e) { relay = e.status === 429 ? "The message service is busy. Try again in a minute." : "Couldn't reach ntfy.sh, which carries birds to your glasses. Check your signal, then try again. Birds still count here."; }
  $("ping").disabled = false; drawLink();
};

/* ---------------- place ---------------- */
async function locate() {
  let p = null;
  try {
    p = await new Promise((ok, no) => navigator.geolocation.getCurrentPosition(g => ok([+g.coords.latitude.toFixed(2), +g.coords.longitude.toFixed(2)]), no, { timeout: 15000, maximumAge: 6e5 }));
    write(PLACE, p);
  } catch { p = read(PLACE, null); }
  if (!p) return false;
  await detector.setLocation(p[0], p[1]);
  local = detector.species().filter(s => detector.isBird(s.index) && s.geoscore >= LOCAL).sort((a, b) => b.geoscore - a.geoscore)
    .map(s => ({ idx: s.index, sci: s.scientificName, name: s.commonNameI18n, rar: Birds.rarity(s.geoscore), by: credit(s.photoCredit) }));
  for (const b of local) if (mine[b.sci]) mine[b.sci].rar = b.rar;
  write(SAVE, mine); write("birddex-local", local); drawDex();
  return true;
}

/* ---------------- listening ---------------- */
let run = null, lock = null;
detector.onStatus = s => {
  $("load").hidden = s.state !== "loading";
  if (s.state === "loading") {
    $("load").value = s.total ? 100 * s.loaded / s.total : 0;
    status(`Downloading ${s.part === "geo" ? "the local bird list" : "bird songs"}: ${Math.round(s.loaded / 1e6)} of ${Math.round(s.total / 1e6)} MB. Only needed once, so use Wi-Fi.`);
  } else if (s.state === "error") status("Couldn't load bird recognition. " + s.message);
};
const RAW = { channelCount: 1, echoCancellation: false, noiseSuppression: false, autoGainControl: false };
const HEADSET = /bluetooth|airpod|ray-?ban|meta|headset|hands-?free|buds/i;
/* Glasses paired as a headset can take over as the phone's mic, and that mic filters out birds. */
async function openMic() {
  let stream = await navigator.mediaDevices.getUserMedia({ audio: RAW });
  const label = stream.getAudioTracks()[0].label;
  if (HEADSET.test(label)) {
    const other = (await navigator.mediaDevices.enumerateDevices()).find(d => d.kind === "audioinput" && d.label && !HEADSET.test(d.label) && d.deviceId !== "default");
    if (other) {
      stream.getTracks().forEach(t => t.stop());
      stream = await navigator.mediaDevices.getUserMedia({ audio: { ...RAW, deviceId: { exact: other.deviceId } } });
    }
  }
  return stream;
}
async function start() {
  const me = run = { on: false };
  $("go").textContent = "Stop"; status("Getting the microphone ready…");
  // Created inside the tap, or iPhones keep it silent
  const ctx = me.ctx = new AudioContext();
  ctx.resume();
  try {
    me.stream = detector.sample ? detector.sample(ctx) : await openMic();   // the preview brings its own sound
    if (run !== me) return close(me);
    status("Loading bird recognition…");
    await detector.load();
    if (run !== me) return close(me);
    await ctx.audioWorklet.addModule(new URL("./birdnet/audio-processor.js", import.meta.url));
    const src = ctx.createMediaStreamSource(me.stream), node = new AudioWorkletNode(ctx, "audio-processor");
    src.connect(node);
    node.connect(ctx.destination);                 // silent, but keeps the worklet running
    detector.start(ctx.sampleRate);
    node.port.onmessage = e => { if (run !== me) return; me.hear?.(e.data); detector.push(e.data); };
    const track = me.stream.getAudioTracks()[0];
    track.onended = () => run === me && stop("The microphone was taken away. Tap start to listen again.");
    const label = detector.sample ? "made-up songs, not your mic" : track.label;
    $("mic").textContent = HEADSET.test(label) ? `Using ${label}. This may miss birds. Switch to your phone's own mic if you can.` : label ? `Using ${label}` : "";
  } catch (e) {
    if (run !== me) return close(me);
    console.error(e);
    return stop(e.name === "NotAllowedError" ? "Birddex needs your microphone to hear birds. Allow it for this page, then start again." : "Couldn't start listening. " + (e.message || ""));
  }
  me.on = true; me.t0 = Date.now(); walk = new Map(); walkHtml = ""; skip.clear(); drawWalk();
  $("past").hidden = true; tapeOn(me);
  status("Listening. Keep this page open and the screen on.");
  $("pocket").hidden = false;
  keepAwake(); level(me);
  locate().catch(e => console.error("location:", e)).finally(() => { if (run === me) { sendDex(); queueNow(true); } });
  me.place = setInterval(() => locate().catch(() => {}), 20 * 6e4);
}
function close(r) { if (r.tape && r.tape.state !== "inactive") r.tape.stop(); clearInterval(r.place); clearInterval(r.glow); r.stream?.getTracks().forEach(t => t.stop()); r.ctx?.close().catch(() => {}); }
function stop(why) {
  const r = run; run = null;
  if (r) close(r);
  detector.stop(); lock?.release().catch(() => {}); lock = null;
  $("go").textContent = "Start listening"; $("pocket").hidden = true; $("dark").hidden = true; $("load").hidden = true;
  status(why || "Stopped. Your Birddex is saved on this phone.");
  $("past").hidden = false;
  if (r?.on) { queueNow(true); keepSession(r); }
}
/* The recording for this session, saved when it ends. Listening works without it. */
function tapeOn(me) {
  try {
    const type = ["audio/webm;codecs=opus", "audio/mp4"].find(t => MediaRecorder.isTypeSupported(t));
    me.tape = new MediaRecorder(me.stream, { ...(type && { mimeType: type }), audioBitsPerSecond: 96000 });
    me.bits = []; me.tape.ondataavailable = e => e.data.size && me.bits.push(e.data);
    me.taped = new Promise(ok => { me.tape.onstop = ok; });
    me.tape.start(5000);
  } catch (e) { console.warn("recording:", e); me.tape = null; }
}
async function keepSession(r) {
  if (!r.tape) return;
  const birds = [...walk.entries()].map(([sci, w]) => ({ sci, name: w.name, rar: w.rar, conf: w.conf, at: w.at })).sort((a, b) => a.at[0] - b.at[0]), secs = (Date.now() - r.t0) / 1000;
  await r.taped;
  if (secs < 5 || !r.bits.length) return;
  try { await sessions.put({ id: r.t0, secs, blob: new Blob(r.bits, { type: r.tape.mimeType }), birds }); await drawSessions(); }
  catch { $("pastnote").textContent = "Couldn't save that recording. Your phone may be out of space. The birds are still in your Birddex."; }
}
async function keepAwake() { try { lock = await navigator.wakeLock.request("screen"); } catch { $("mic").textContent = "Your phone may lock the screen. That stops the listening, so set a longer screen timeout."; } }
document.addEventListener("visibilitychange", () => {
  if (document.hidden || !run?.on) return;
  keepAwake(); run.ctx.resume();
  if (run.stream.getAudioTracks()[0].readyState !== "live") stop("Listening stopped while the page was in the background. Tap start again.");
});
/* The scrolling sound picture, newest on the right. Also keeps the last few seconds for the glasses. */
let columns = [];
function level(me) {
  const c = $("level"), g = c.getContext("2d"), W = 4, R = 96, usual = new Float32Array(R), h = c.height / R;
  let top = 20, warm = 0;
  g.clearRect(0, 0, c.width, c.height); columns = [];
  me.hear = pcm => {                                       // about 23 times a second
    columns.push(Spectrum.levels(pcm, me.ctx.sampleRate, Spectrum.ROWS));
    if (columns.length > Spectrum.COLS) columns.shift();
    if (document.hidden || !$("dark").hidden) return;      // pocket mode: nothing to draw, save battery
    const v = Spectrum.levels(pcm, me.ctx.sampleRate, R);
    g.drawImage(c, -W, 0);
    // Brightness follows how far a sound rises above what is usual at its pitch, scaled to the loudest recent sound
    let peak = 0;
    for (let r = 0; r < R; r++) {
      if (!warm) usual[r] = v[r];
      usual[r] += Math.min(6, v[r] - usual[r]) * (warm < 20 ? .2 : .03);
      v[r] -= usual[r] + 3; if (v[r] > peak) peak = v[r];
    }
    warm++; top = Math.max(18, peak, top * .99);
    for (let r = 0; r < R; r++) {
      const [a, b, d] = Spectrum.SHADES[Math.min(15, Math.max(0, Math.round(v[r] / top * 15)))];
      g.fillStyle = `rgb(${a},${b},${d})`;
      g.fillRect(c.width - W, c.height - (r + 1) * h, W, h + 1);
    }
  };
  me.glow = setInterval(glow, 1000);
}
$("go").onclick = () => (run ? stop() : start());
$("go").disabled = false;

/* Pocket mode: a black page that ignores touches until held */
$("pocket").onclick = () => { $("darkname").textContent = "Listening…"; $("dark").hidden = false; };
let hold = 0;
$("dark").addEventListener("pointerdown", () => { hold = setTimeout(() => { $("dark").hidden = true; }, 1000); });
for (const e of ["pointerup", "pointercancel", "pointerleave"]) $("dark").addEventListener(e, () => clearTimeout(hold));
$("dark").addEventListener("contextmenu", e => e.preventDefault());

navigator.storage?.persist?.().catch(() => {});
drawDex(); drawLink(); drawSessions();
window.BirddexPhone = { detector, state: () => ({ mine, local, walk: [...walk], link }), locate, sendDex };   // for the tests and for debugging
