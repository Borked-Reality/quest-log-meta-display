/* BirdAR on the glasses. Pinch to listen with the glasses' own microphone (own.js). A linked phone can
   listen instead; both report with the same messages.
   A bird record is [scientific name, name, rarity 0-3 or -1, times heard, dex number (0: not found),
   first heard (unix seconds), photo credit]. */
(() => {
"use strict";
const KEEP = "birddex-link", DEX = "birddex-hud-dex", OWN = "birddex-own";
const HEARD_S = 120;               // a bird stays on the live screen this long
const NEW_MS = 9000;               // how long the "New bird" banner stays
const HERE = document.currentScript.src;
const $ = id => document.getElementById(id);
const esc = s => String(s ?? "").replace(/[&<>"']/g, c => "&#" + c.charCodeAt(0) + ";");
const DEMO = new URLSearchParams(location.search).has("demo") || document.documentElement.hasAttribute("data-demo");
const L = window.BirdLink;
const now = () => Date.now() / 1000;

const save = (k, v) => { try { localStorage.setItem(k, v); } catch { /* full or blocked: keep going */ } };
const kept = k => { try { return localStorage.getItem(k); } catch { return null; } };

/* Listening on the glasses: "" (off), "ask", "load" or "on". `own` stays set once it has worked, and a linked
   phone is ignored until the wearer switches back on the Sound check screen. */
let own = kept(OWN) === "1", mic = "", load = ["", 0, ""], trouble = null, note = "", mod = null;
const scope = document.createElement("canvas"); scope.width = 512; scope.height = 144; scope.className = "call";
const scopeBox = `<div id="scope"></div>`;

let link = null, live = null, dex = { at: 0, e: [], d: [0, 0] };
let screen = "live", at = 0, problem = "", fresh = null;   // fresh: { sci, until } while a new bird is celebrated
const found = r => r[4] > 0;
const tier = r => (r[2] >= 0 ? "r" + Math.min(3, r[2]) : "");

const ago = t => { const s = Math.max(0, now() - t); return s < 15 ? "now" : s < 60 ? "under 1m ago" : s < 3600 ? Math.floor(s / 60) + "m ago" : s < 86400 ? Math.floor(s / 3600) + "h ago" : Math.floor(s / 86400) + "d ago"; };
const day = t => new Date(t * 1000).toLocaleDateString([], { month: "short", day: "numeric", year: "numeric" });
// The drawing shows until the photo loads, and stays if there is none.
const pic = (r, size) => Birds.svg(r[1], size, found(r)) + `<img class="${found(r) ? "" : "lost"}" src="${esc(Birds.photo(r[0]))}" alt="" onerror="this.remove()">`;
const numbered = r => "No. " + String(r[4]).padStart(3, "0");
const heard = () => (live ? live.b.filter(b => now() - b[2] < HEARD_S).sort((a, b) => b[2] - a[2] || b[1] - a[1]) : []);

/* ---- screens ---- */
function lead() {
  const list = heard();
  if (!list.length) return "";
  const star = fresh && list.find(b => b[0][0] === fresh.sci);
  const top = star || list[0], r = top[0], rest = list.filter(b => b !== top).slice(0, 2);
  if (!star) return `${mic ? scopeBox : call.text ? `<canvas id="call" class="call" width="512" height="132"></canvas>` : ""}<div class="heard">${list.slice(0, call.text ? 3 : 4).map((b, i) =>
    `<div class="${tier(b[0])} ${i ? "" : "top"} ${now() - b[2] < 12 ? "sing" : ""}"><i class="mini">${pic(b[0], 100)}</i><div><b class="clip1">${esc(b[0][1])}${Birds.dot(b[0][2])}</b><em>${found(b[0]) ? esc(Birds.RARITY[b[0][2]] || numbered(b[0])) : "Maybe"}</em></div><span>${ago(b[2])}</span></div>`).join("")}</div>`;
  return `<div class="${tier(r)} ${star ? "new" : ""}"><div class="lead"><div class="pic">${pic(r, 170)}</div><div>
    ${star ? `<div class="no flag">New bird!</div>` : ""}<div class="no">${found(r) ? numbered(r) : "Maybe"}</div>
    <p class="rare">${esc(Birds.RARITY[r[2]] || "")}</p>
    <div class="meter"><i><u style="width:${Math.round(top[1])}%"></u></i>${Math.round(top[1])}% sure</div></div></div><h1 class="name clip1 ${r[1].length > 19 ? "long" : ""}">${esc(r[1])}</h1>
    ${call.text ? `<canvas id="call" class="call" width="512" height="110"></canvas>` : ""}</div>`;
}
const say = (art, h, p) => `<div class="idle">${art}<h1>${h}</h1><p>${p}</p></div>`;
const wave = `<div class="wave">${Array.from({ length: 13 }, (_, i) => `<i style="--i:${i * 1.7 % 7}"></i>`).join("")}</div>`;
function home() {
  if (mic === "ask") return say(Birds.svg("Owl", 160), "Allow the microphone", "BirdAR listens for birds. The sound stays on your glasses.");
  if (mic === "load") return `${scopeBox}<div class="idle"><h1>${esc(load[0])}…</h1><div class="bar"><u style="width:${Math.round(load[1] * 100)}%"></u></div><p>${esc(load[2]) || "&nbsp;"}</p></div>`;
  if (trouble) return say(Birds.svg("Owl", 160), esc(trouble[0]), esc(trouble[1]));
  const up = lead();
  if (up) return up;
  if (mic) return `${scopeBox}<div class="idle"><h1>Listening…</h1><p>${dex.d[1] ? `${dex.d[0]} of ${dex.d[1]} local birds found` : "Birds show up here when they sing."}</p></div>`;
  if (!DEMO && (own || !link)) return say(Birds.svg("Robin", 170), "Hear the birds", "Pinch to listen with your glasses.");
  if (!live || !live.on || now() - live.at > 900) return say(Birds.svg("Robin", 170), "Hear the birds", "Pinch to listen with your glasses, or start it on your phone.");
  return say(wave, "Listening…", dex.d[1] ? `${dex.d[0]} of ${dex.d[1]} local birds found` : "Birds show up here when they sing.");
}
const PER = 6;
function grid() {
  if (!dex.e.length) return say(Birds.svg("Owl", 160), "No birds yet", "Start listening to load the birds near you.");
  const p = Math.floor(at / PER) * PER;
  return `<div class="tally"><h1>My birds</h1><span>${dex.d[0]} of ${dex.d[1]} local birds found</span></div><div class="grid">${dex.e.slice(p, p + PER).map((r, i) =>
    `<div class="cell ${found(r) ? "" : "lostc"} ${p + i === at ? "on" : ""}"><div class="p">${pic(r, 104)}</div><span class="clip2">${esc(r[1])}</span></div>`).join("")}</div>`;
}
function detail() {
  const r = dex.e[at];
  return `<div class="${tier(r)}"><div class="lead"><div class="pic">${pic(r, 170)}</div><div><div class="no">${found(r) ? numbered(r) : "Not found yet"}</div>
    <p class="rare">${esc(Birds.RARITY[r[2]] || "No local data")}</p></div></div><h1 class="name clip1 ${r[1].length > 19 ? "long" : ""}">${esc(r[1])}</h1><p class="sci clip1"><i>${esc(r[0])}</i></p>
    <div class="also">
    ${found(r) ? `<div>First heard<span>${day(r[5])}</span></div><div>Times heard<span>${r[3]}</span></div>` : "<div>Listen out for this one.</div>"}${r[6] ? `<p class="credit clip1">Photo: ${esc(r[6])}</p>` : ""}</div></div>`;
}

/* What the glasses' microphone and the recognition are doing. */
function check() {
  const f = mod && mod.facts, line = (a, b) => `<div>${a}<span>${b}</span></div>`;
  return `<div class="tally"><h1>Sound check</h1></div>${mic === "on" || mic === "load" ? scopeBox : ""}<div class="also">${!f || !f.rate ? "<p>Pinch on the main screen to listen first.</p>" :
    line("Microphone", mic ? "On" : "Off") + line("Its noise filter", f.filter == null ? "Unknown" : f.filter ? "On" : "Off") +
    line("Highest sound heard", f.top ? (f.top / 1000).toFixed(1) + " kHz" : "None yet") +
    line("Sound checks", f.checks ? `${f.checks}, ${(f.ms / 1000).toFixed(1)} s each` : "Not started")}<p class="credit">Most birds sing between 2 and 8 kHz.</p></div>`;
}

/* The sound picture of the last bird: sweeps in once when it arrives, then stays. */
let call = { text: "", from: 0 }, sweep = 0;
function drawCall() {
  clearTimeout(sweep);
  const c = $("call");
  if (!c || !call.text) return;
  const part = Math.min(1, (Date.now() - call.from) / 2600);
  Spectrum.paint(c, call.text, part);
  if (part < 1) sweep = setTimeout(drawCall, 50);
}

let drawn = "", hello = 0;
function draw() {
  if (fresh && Date.now() > fresh.until) fresh = null;
  if (at >= dex.e.length) at = 0;
  if (screen === "detail" && !dex.e.length) screen = "live";
  $("clock").textContent = new Date().toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
  const f = $("fresh");
  f.classList.toggle("old", !!problem);
  f.textContent = problem || note || (Date.now() - hello < 10000 ? "Phone connected" : "") || (mic === "on" || mic === "load" ? "● Mic on" : screen === "live" && live && live.on && dex.d[1] ? `${dex.d[0]} of ${dex.d[1]} found` : "");
  const html = screen === "live" ? home() : screen === "dex" ? grid() : screen === "check" ? check() : detail();
  if (html !== drawn) { $("view").innerHTML = html; drawn = html; $("scope")?.append(scope); }   // leave running animations alone
  drawCall();
  const hint = screen === "live" ? [DEMO ? "" : "◀ Check", DEMO ? "" : mic ? "Pinch: stop" : "Pinch: listen", "My birds ▶"] : screen === "check" ? [link && own ? "Pinch: use phone instead" : "", "Back ▶"] : screen === "dex" ? ["Pinch: open", dex.e.length ? `${at + 1} of ${dex.e.length}` : ""] : ["Middle pinch: back", "◀ ▶"];
  $("hints").innerHTML = hint.map(h => `<span>${h}</span>`).join("");
}

/* ---- wristband: swipes are arrow keys, index pinch is Enter, middle pinch is Escape ---- */
function key(k) {
  const n = dex.e.length, go = d => { at = Math.min(Math.max(0, n - 1), Math.max(0, at + d)); };
  if (screen === "live") {
    if (k === "Enter" && !DEMO) listen();
    else if (k === "ArrowLeft" && !DEMO) screen = "check";
    else if (k === "ArrowRight" || k === "Enter") screen = "dex";
    else return false;                                                // Back on the live screen exits the app
  } else if (screen === "check") {
    if (k === "Enter" && link && own) { mod?.stop(); trouble = null; own = false; save(OWN, "0"); dex = { at: 0, e: [], d: [0, 0] }; live = null; connect(); }
    else if (k !== "ArrowRight" && k !== "Escape") return false;
    screen = "live";
  } else if (k === "Escape") screen = screen === "detail" ? "dex" : "live";
  else if (screen === "dex") {
    if (k === "ArrowLeft" && at === 0) screen = "live";
    else if (k === "ArrowLeft") go(-1);
    else if (k === "ArrowRight") go(1);
    else if (k === "ArrowUp") go(-3);
    else if (k === "ArrowDown") go(3);
    else if (k === "Enter" && n) screen = "detail";
    else return false;
  } else if (k === "ArrowLeft" || k === "ArrowUp") go(-1);
  else if (k === "ArrowRight" || k === "ArrowDown") go(1);
  else return false;
  draw();
  return true;
}
addEventListener("keydown", e => { if (key(e.key)) e.preventDefault(); });

/* ---- listening on the glasses ---- */
async function listen() {
  if (mic) { if (mod) mod.stop(); return; }
  mic = "ask"; trouble = null; note = "";
  try {
    mod = mod || await import(new URL("own.js", HERE).href);
    if (document.hidden) { mic = ""; return; }
    await mod.start(scope, m => { if (own) { take(m, false); draw(); } }, (kind, ...x) => {
      if (kind === "note") note = x[0];
      else {
        mic = kind === "off" ? "" : kind;
        if (kind === "off") trouble = x[0] || null;
        if (kind === "load") {
          load = x;
          if (!own) { own = true; save(OWN, "1"); drop(); dex = { at: 0, e: [], d: [0, 0] }; live = null; call = { text: "", from: 0 }; }   // the microphone works
        }
      }
      draw();
    });
  } catch (e) { console.error(e); mic = ""; trouble = ["Couldn't load listening", "Check your signal, then pinch to try again."]; draw(); }
}

/* ---- messages from the phone, or from own.js ---- */
let parts = null;
function take(m, replay) {
  if (m.k === "now") {
    if (live && m.at < live.at) return;
    live = m; dex.d = m.d;
    if (m.s && Spectrum.ok(m.s[1])) { if (m.s[1] !== call.text) call = { text: m.s[1], from: replay ? 0 : Date.now() }; } else call = { text: "", from: 0 };
    for (const b of m.b) {
      const i = dex.e.findIndex(r => r[0] === b[0][0]);
      if (i >= 0) dex.e[i] = b[0]; else dex.e.unshift(b[0]);
      if (b[3] && !replay && now() - b[2] < HEARD_S && !(fresh && fresh.sci === b[0][0])) { fresh = { sci: b[0][0], until: Date.now() + NEW_MS }; if (screen !== "check") screen = "live"; }
    }
  } else if (m.k === "dex") {
    if (m.at < dex.at) return;
    if (!parts || parts.at !== m.at) parts = { at: m.at, got: [] };
    parts.got[m.i] = m.e;
    if (parts.got.filter(Boolean).length < m.n) return;
    dex = { at: m.at, e: parts.got.flat(), d: m.d }; parts = null;
  } else if (m.k === "hi") { if (!replay) hello = Date.now(); return; }
  else return;
  save(DEX, JSON.stringify(dex));
}

let es = null, since = "12h", seen = new Set(), retry = 0;
async function receive(line, replay) {
  if (line.event !== "message" || seen.has(line.id)) return;
  seen.add(line.id); since = line.id;
  try { take(await L.open(link.k, line.message), replay); } catch { /* not ours, or damaged */ }
}
async function connect() {
  if (DEMO || own || !link || es || document.hidden) return;
  const mine = es = { close() {} };
  try {
    // Catch up first, so old birds are not announced as new
    const r = await fetch(`${L.HOST}/${link.t}/json?poll=1&since=${since}`);
    if (!r.ok) throw new Error(r.status);
    for (const l of (await r.text()).split("\n")) if (l) await receive(JSON.parse(l), true);
    if (es !== mine) return;
    es = new EventSource(`${L.HOST}/${link.t}/sse?since=${since}`);
    es.onopen = () => { problem = ""; retry = 0; draw(); };
    es.onmessage = async e => { await receive(JSON.parse(e.data), false); draw(); };
    es.onerror = () => { drop(); again(); };
    draw();
  } catch { if (es === mine) { es = null; again(); } }
}
function drop() { es?.close(); es = null; }
function again() {
  problem = navigator.onLine ? "Reconnecting…" : "No signal"; draw();
  retry = Math.min(6, retry + 1);
  setTimeout(connect, 1000 * 2 ** retry);
}
document.addEventListener("visibilitychange", () => { if (document.hidden) drop(); else { draw(); connect(); } });
addEventListener("online", () => connect());
addEventListener("hashchange", () => location.reload());
setInterval(() => { if (!document.hidden) draw(); }, 1000);

/* ---- start ---- */
if (DEMO) {
  const BY = { "Turdus migratorius": "John D Reynolds, CC BY-NC", "Cardinalis cardinalis": "Laura Keene, CC BY-NC", "Poecile atricapillus": "Kent Ross, CC BY-NC",
    "Cyanocitta cristata": "Judy Gallagher, CC BY", "Zenaida macroura": "Donna Pomeroy, CC BY-NC", "Spinus tristis": "Chris Fisher, CC BY-NC", "Dryocopus pileatus": "Joshlaymon, CC BY-SA",
    "Anas platyrhynchos": "anonymous (iNaturalist), CC BY-SA", "Buteo jamaicensis": "Liam Huber, CC BY-NC", "Archilochus colubris": "Kent Ross, CC BY-NC", "Ardea herodias": "Dan Roach, CC BY-NC",
    "Bubo virginianus": "Paul G. Johnson, CC BY-NC-SA", "Larus delawarensis": "Craig K. Hunt, CC BY-NC", "Falco peregrinus": "nautiboy, CC BY-NC", "Passerina cyanea": "Gareth Rasberry, CC BY-SA" };
  const t = now(), B = (sci, name, rar, n, num, days) => [sci, name, rar, n, num, num ? t - days * 86400 : 0, BY[sci]];
  const e = [B("Turdus migratorius", "American Robin", 0, 14, 1, 40), B("Cardinalis cardinalis", "Northern Cardinal", 0, 9, 2, 40), B("Poecile atricapillus", "Black-capped Chickadee", 0, 11, 3, 33),
    B("Cyanocitta cristata", "Blue Jay", 0, 0, 0), B("Zenaida macroura", "Mourning Dove", 0, 4, 4, 21), B("Spinus tristis", "American Goldfinch", 1, 2, 5, 12), B("Dryocopus pileatus", "Pileated Woodpecker", 1, 0, 0),
    B("Anas platyrhynchos", "Mallard", 1, 3, 6, 9), B("Buteo jamaicensis", "Red-tailed Hawk", 1, 0, 0), B("Archilochus colubris", "Ruby-throated Hummingbird", 2, 0, 0), B("Ardea herodias", "Great Blue Heron", 2, 1, 7, 5), B("Bubo virginianus", "Great Horned Owl", 2, 0, 0),
    B("Larus delawarensis", "Ring-billed Gull", 2, 0, 0), B("Falco peregrinus", "Peregrine Falcon", 3, 0, 0), B("Passerina cyanea", "Indigo Bunting", 3, 0, 0)];
  dex = { at: t, e, d: [7, 15] };
  live = { k: "now", at: t, on: true, b: [], d: dex.d };
  const order = [1, 0, 3, 5, 11, 2, 9, 6, 8, 13]; let step = 0;
  // Made-up calls for the preview: a few notes per bird, always the same for the same bird
  const song = sci => {
    let x = [...sci].reduce((a, c) => a * 31 + c.charCodeAt(0) | 0, 7);
    const rnd = () => ((x = Math.imul(x ^ x >>> 15, 2246822519) + 1 | 0) >>> 0) / 4294967296, g = Array.from({ length: 64 }, () => new Uint8Array(24));
    const kinds = Array.from({ length: 2 }, () => ({ f: 5 + rnd() * 11, up: (rnd() - .5) * 9, len: 3 + rnd() * 6, wob: rnd() * 2 }));
    for (let t = 3 + rnd() * 4, i = 0; t < 56; i++) {
      const k = kinds[i % 5 > 2 ? 1 : 0];
      for (let c = 0; c < k.len; c++) for (let r = 0; r < 24; r++) for (const [m, loud] of [[1, 15], [2, 5]]) {
        const d = Math.abs(r - (k.f + k.up * c / k.len + Math.sin(c * 1.9) * k.wob) * m), q = g[Math.min(63, Math.floor(t + c))];
        q[r] = Math.max(q[r], Math.round(loud * Math.max(0, 1 - d / 1.7) * Math.sin(Math.PI * (c + .7) / (k.len + .6))));
      }
      t += k.len + 1.5 + rnd() * 3;
    }
    return g.map(q => Array.from(q, v => (v || (rnd() < .06 ? 1 : 0)).toString(16)).join("")).join("");
  };
  window.BirddexDemo = {
    key,
    hear() {
      const sci = e0[order[step++ % order.length]], r = dex.e.find(x => x[0] === sci).slice(), isNew = !r[4];
      if (isNew) { r[4] = ++dex.d[0]; r[5] = now(); }
      r[3]++;
      take({ k: "now", at: now(), on: true, d: dex.d, s: [sci, song(sci)], b: [[r, 62 + (step * 13) % 36, now(), isNew], ...live.b.filter(b => b[0][0] !== r[0]).map(b => [b[0], b[1], b[2], false])].slice(0, 5) });
      draw();
    },
  };
  const e0 = e.map(r => r[0]);
  if (!document.documentElement.hasAttribute("data-demo")) { setTimeout(BirddexDemo.hear, 2500); setInterval(BirddexDemo.hear, 12000); }
} else {
  link = L.fromHash();
  try { if (L.valid(link)) localStorage.setItem(KEEP, JSON.stringify(link)); else link = JSON.parse(localStorage.getItem(KEEP)); } catch { /* keep the link from the address */ }
  if (!L.valid(link)) link = null;
  try { const d = JSON.parse(localStorage.getItem(DEX)); if ((link || own) && d && d.e) dex = d; } catch { /* start empty */ }
}
if (kept("birddex-trying")) {
  try { localStorage.removeItem("birddex-trying"); } catch { /* blocked */ }
  trouble = ["BirdAR closed last time", "It stopped while starting bird recognition, so your glasses may be short on memory. Pinch to try again."];
}
draw(); connect();
})();
