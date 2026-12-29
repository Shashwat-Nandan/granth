// Everything a reader saves: small items keyed by
//   p:<book>        reading place   { c, o, f, at }
//   l:<book>        shelf entry     { s: 'want' | 'done' | '', at, meta? }
//   k:<book>:<id>   highlight/bookmark
//   settings        type and theme
// Items live in this browser first and sync to an account when there is one.
// The newest write of each item wins, and a deletion is a write of null.
const ITEMS = 'granth:items', DIRTY = 'granth:dirty';
const load = (k, d) => { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch { return d; } };
const items = new Map(Object.entries(load(ITEMS, {})));
const dirty = new Set(load(DIRTY, []));
const listeners = new Set();
let remote = null, timer, pushing = Promise.resolve();

const persist = () => {
  try { localStorage.setItem(ITEMS, JSON.stringify(Object.fromEntries(items))); localStorage.setItem(DIRTY, JSON.stringify([...dirty])); } catch { /* private window or full: keep going in memory */ }
};
/** Books opened from a file without an account stay on this device, and so do their notes. */
const syncs = k => !/^[plk]:my-/.test(k);

export const get = k => items.get(k)?.v ?? null;
export function set(k, v) {
  items.set(k, { v, t: Math.max(Date.now(), (items.get(k)?.t || 0) + 1) });
  if (syncs(k)) dirty.add(k);
  persist();
  clearTimeout(timer);
  timer = setTimeout(push, 1200);
}
export const list = prefix => [...items].filter(([k, i]) => k.startsWith(prefix) && i.v !== null).map(([k, i]) => ({ k, id: k.slice(prefix.length), ...i.v }));
export const onChange = f => listeners.add(f);

export function push(leaving = false) {
  clearTimeout(timer);
  if (!remote || !dirty.size) return pushing;
  return pushing = pushing.catch(() => {}).then(async () => {
    while (dirty.size && remote) {
      const batch = [...dirty].slice(0, leaving ? 60 : 500).map(k => ({ k, ...items.get(k) }));
      await remote.push(batch, leaving);
      for (const i of batch) if (items.get(i.k)?.t === i.t) dirty.delete(i.k); // changed again meanwhile? keep it
      persist();
    }
  });
}
export async function pull() {
  if (!remote) return;
  let changed = false;
  for (const { k, v, t } of await remote.pull()) if (!(items.get(k)?.t >= t)) { items.set(k, { v, t }); dirty.delete(k); changed = true; }
  if (changed) { persist(); listeners.forEach(f => f()); }
}
const sync = () => pull().then(() => push()).catch(() => { /* offline: the next focus tries again */ });
export async function connect(r) { remote = r; await sync(); }
export function forget() {
  remote = null; items.clear(); dirty.clear();
  try { localStorage.removeItem(ITEMS); localStorage.removeItem(DIRTY); } catch { /* nothing stored */ }
}
addEventListener('visibilitychange', () => { document.visibilityState === 'hidden' ? push(true).catch(() => {}) : sync(); });
addEventListener('online', sync);

/** The Granth server, for a signed-in reader. */
export function serverRemote(api) {
  let seq = 0;
  return {
    async pull() { const r = await api(`api/items?since=${seq}`); seq = r.seq; return r.items; },
    push: (batch, leaving) => api('api/items', { body: { items: batch }, keepalive: leaving }),
  };
}

// Books opened from a file without an account
const idb = () => new Promise((ok, no) => {
  const r = indexedDB.open('granth', 1);
  r.onupgradeneeded = () => r.result.createObjectStore('books');
  r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error);
});
const tx = async (mode, f) => { const db = await idb(); return new Promise((ok, no) => { const t = db.transaction('books', mode), r = f(t.objectStore('books')); t.oncomplete = () => { ok(r.result); db.close(); }; t.onerror = t.onabort = () => no(t.error); }); };
export const device = { get: id => tx('readonly', s => s.get(id)), put: (id, b) => tx('readwrite', s => s.put(b, id)), drop: id => tx('readwrite', s => s.delete(id)) };
