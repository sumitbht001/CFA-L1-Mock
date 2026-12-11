/* IndexedDB storage: questions, per-question stats, attempts and a key/value store (settings, active session). */
(function (root, name, deps, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory.apply(null, deps.map(function (d) { return require('./' + d + '.js'); }));
  else { root.CFA = root.CFA || {}; root.CFA[name] = factory.apply(null, deps.map(function (d) { return root.CFA[d]; })); }
})(this, 'db', [], function () {
  'use strict';
  const VERSION = 1, STORES = { questions: 'id', qstats: 'id', attempts: 'id', kv: 'key' };
  let dbName = 'cfa-l1-mock', conn = null;

  function idb() { return (typeof indexedDB !== 'undefined') ? indexedDB : globalThis.indexedDB; }
  function req(r) { return new Promise((res, rej) => { r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); }); }

  function open(name) {
    if (name && name !== dbName) { close(); dbName = name; }
    if (conn) return conn;
    conn = new Promise((res, rej) => {
      const r = idb().open(dbName, VERSION);
      r.onupgradeneeded = () => { const d = r.result; for (const [s, key] of Object.entries(STORES)) if (!d.objectStoreNames.contains(s)) d.createObjectStore(s, { keyPath: key }); };
      r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); r.onblocked = () => rej(new Error('Database is open in another window'));
    });
    return conn;
  }
  function close() { if (conn) conn.then(d => d.close()).catch(() => {}); conn = null; }

  async function run(stores, mode, fn) {
    const d = await open();
    return new Promise((res, rej) => {
      const t = d.transaction(stores, mode); let out;
      t.oncomplete = () => res(out); t.onerror = () => rej(t.error); t.onabort = () => rej(t.error || new Error('Transaction aborted'));
      Promise.resolve(fn(t)).then(v => { out = v; }, e => { try { t.abort(); } catch (x) { /* ignore */ } rej(e); });
    });
  }
  const getAll = s => run([s], 'readonly', t => req(t.objectStore(s).getAll()));
  const get = (s, k) => run([s], 'readonly', t => req(t.objectStore(s).get(k)));
  const put = (s, v) => run([s], 'readwrite', t => { t.objectStore(s).put(v); });
  const putMany = (s, vs) => run([s], 'readwrite', t => { const os = t.objectStore(s); for (const v of vs) os.put(v); });
  const del = (s, k) => run([s], 'readwrite', t => { t.objectStore(s).delete(k); });
  const delMany = (s, ks) => run([s], 'readwrite', t => { const os = t.objectStore(s); for (const k of ks) os.delete(k); });
  const clear = s => run([s], 'readwrite', t => { t.objectStore(s).clear(); });
  const getKV = async k => { const r = await get('kv', k); return r ? r.value : undefined; };
  const setKV = (k, v) => put('kv', { key: k, value: v });
  const delKV = k => del('kv', k);

  /** Everything, for backups. */
  async function exportAll() {
    const names = Object.keys(STORES);
    return run(names, 'readonly', t => Promise.all(names.map(s => req(t.objectStore(s).getAll())))
      .then(lists => Object.fromEntries(names.map((s, i) => [s, lists[i]]))));
  }
  /** Replace every store with the given data in one transaction. */
  async function replaceAll(data) {
    const names = Object.keys(STORES);
    return run(names, 'readwrite', t => {
      for (const s of names) { const os = t.objectStore(s); os.clear(); for (const v of (data[s] || [])) os.put(v); }
    });
  }
  return { open, close, getAll, get, put, putMany, del, delMany, clear, getKV, setKV, delKV, exportAll, replaceAll, STORES };
});
