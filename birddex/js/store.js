/* Saved recordings, kept in this browser only (IndexedDB).
   A session: { id: start time, secs, blob, birds: [{ sci, name, rar, conf, at: [seconds into the recording] }] } */
const open = () => new Promise((ok, no) => {
  const r = indexedDB.open("birddex", 1);
  r.onupgradeneeded = () => r.result.createObjectStore("sessions", { keyPath: "id" });
  r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error);
});
async function use(mode, fn) {
  const db = await open();
  try {
    return await new Promise((ok, no) => {
      const t = db.transaction("sessions", mode), q = fn(t.objectStore("sessions"));
      t.oncomplete = () => ok(q.result); t.onerror = t.onabort = () => no(t.error || q.error);
    });
  } finally { db.close(); }
}
export const sessions = {
  all: async () => (await use("readonly", s => s.getAll())).sort((a, b) => b.id - a.id),
  put: x => use("readwrite", s => s.put(x)),
  drop: id => use("readwrite", s => s.delete(id)),
};
