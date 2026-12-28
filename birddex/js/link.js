/* The phone-to-glasses link, shared by both pages. The phone encrypts each message (AES-GCM) and
   posts it to a random ntfy.sh topic; the glasses fetch and decrypt it. The key travels only in the
   glasses link's #fragment, which browsers never send to a server. */
(() => {
"use strict";
const HOST = window.BIRDDEX_RELAY || "https://ntfy.sh";
const MAX = 4000;                       // ntfy.sh turns anything over 4,096 bytes into an attachment
const b64 = u => btoa(Array.from(u, c => String.fromCharCode(c)).join("")).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
const raw = s => Uint8Array.from(atob(s.replace(/-/g, "+").replace(/_/g, "/")), c => c.charCodeAt(0));
const rnd = n => b64(crypto.getRandomValues(new Uint8Array(n)));
const pipe = async (bytes, t) => new Uint8Array(await new Response(new Blob([bytes]).stream().pipeThrough(t)).arrayBuffer());
const aes = (k, use) => crypto.subtle.importKey("raw", raw(k), "AES-GCM", false, [use]);

async function seal(k, o) {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const zip = await pipe(new TextEncoder().encode(JSON.stringify(o)), new CompressionStream("gzip"));
  const ct = new Uint8Array(await crypto.subtle.encrypt({ name: "AES-GCM", iv }, await aes(k, "encrypt"), zip));
  const all = new Uint8Array(12 + ct.length); all.set(iv); all.set(ct, 12);
  return b64(all);
}
async function open(k, text) {
  const all = raw(text);
  const zip = await crypto.subtle.decrypt({ name: "AES-GCM", iv: all.slice(0, 12) }, await aes(k, "decrypt"), all.slice(12));
  return JSON.parse(new TextDecoder().decode(await pipe(zip, new DecompressionStream("gzip"))));
}
const valid = l => !!l && /^[\w-]{12,64}$/.test(l.t || "") && /^[\w-]{43}$/.test(l.k || "");
window.BirdLink = {
  HOST, MAX, seal, open, valid,
  create: () => ({ t: "bird-" + rnd(18), k: rnd(32) }),
  fromHash() { const h = new URLSearchParams(location.hash.slice(1)); return { t: h.get("t"), k: h.get("k") }; },
  // Plain text body and no custom headers, so the browser needs no CORS preflight
  async send(l, sealed) {
    const r = await fetch(HOST + "/" + l.t, { method: "POST", body: sealed });
    if (!r.ok) throw Object.assign(new Error("relay " + r.status), { status: r.status });
  },
};
})();
