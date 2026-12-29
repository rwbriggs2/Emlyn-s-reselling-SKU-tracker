// Storage for the app: everything stays in this browser, in IndexedDB.
// index.html only talks to the small API at the bottom (window.claude.use),
// so this file can later be swapped for one that talks to an online database.
(() => {
  const NAME = 'resale-sku-tracker';
  const open = new Promise((ok, no) => {
    const r = indexedDB.open(NAME, 1);
    r.onupgradeneeded = () => { r.result.createObjectStore('docs'); r.result.createObjectStore('photos'); };
    r.onsuccess = () => ok(r.result);
    r.onerror = () => no(r.error);
  });
  // Run fn inside one transaction and resolve once it is safely written.
  const tx = async (stores, mode, fn) => {
    const d = await open;
    return new Promise((ok, no) => {
      const t = d.transaction(stores, mode); let out;
      t.oncomplete = () => ok(out && 'result' in out ? out.result : out);
      t.onerror = t.onabort = () => no(t.error?.name === 'QuotaExceededError' ? { code: 'quota_exceeded', message: 'Storage is full' } : t.error);
      out = fn(...[].concat(stores).map(s => t.objectStore(s)));
    });
  };
  const plain = x => x && typeof x === 'object' && !Array.isArray(x);
  const merge = (a, b) => { const o = { ...a }; for (const k in b) o[k] = plain(b[k]) && plain(a?.[k]) ? merge(a[k], b[k]) : b[k]; return o; };
  const snap = (path, v) => ({ id: path.split('/').pop(), exists: v !== undefined, data: () => v, metadata: { fromCache: false } });

  const subs = [];
  const list = async c => {
    const range = IDBKeyRange.bound(c + '/', c + '/\uffff'), d = await open;
    return new Promise((ok, no) => {
      const t = d.transaction('docs'), s = t.objectStore('docs'), k = s.getAllKeys(range), v = s.getAll(range);
      t.oncomplete = () => ok({ docs: k.result.map((p, i) => snap(p, v.result[i])), metadata: { fromCache: false } });
      t.onerror = () => no(t.error);
    });
  };
  const tell = async c => { const s = await list(c); subs.filter(x => x.c === c).forEach(x => x.f(s)); };
  const others = 'BroadcastChannel' in self ? new BroadcastChannel(NAME) : null; // keeps two open tabs in step
  if (others) others.onmessage = e => tell(e.data);
  const changed = async path => { const c = path.split('/')[0]; await tell(c); others?.postMessage(c); };

  const doc = path => ({
    id: path.split('/').pop(), path,
    get: async () => snap(path, await tx('docs', 'readonly', s => s.get(path))),
    set: async v => { await tx('docs', 'readwrite', s => { s.put(v, path); }); await changed(path); },
    update: async v => {
      await tx('docs', 'readwrite', s => {
        const r = s.get(path);
        r.onsuccess = () => { if (r.result === undefined) s.transaction.abort(); else s.put(merge(r.result, v), path); };
      });
      await changed(path);
    },
    delete: async () => { await tx('docs', 'readwrite', s => { s.delete(path); }); await changed(path); },
  });
  const newId = () => [...crypto.getRandomValues(new Uint8Array(12))].map(b => b.toString(16).padStart(2, '0')).join('');
  const db = {
    doc,
    collection: c => ({
      doc: id => doc(c + '/' + (id || newId())),
      onSnapshot: (f, err) => { subs.push({ c, f }); list(c).then(f, err); },
    }),
  };

  const urls = {};
  const loadPhotos = async () => {
    const d = await open;
    await new Promise((ok, no) => {
      const r = d.transaction('photos').objectStore('photos').openCursor();
      r.onsuccess = () => { const c = r.result; if (!c) return ok(); urls[c.key] ||= URL.createObjectURL(c.value); c.continue(); };
      r.onerror = () => no(r.error);
    });
  };
  const assets = {
    upload: async blob => { const id = newId(); await tx('photos', 'readwrite', s => { s.put(blob, id); }); urls[id] = URL.createObjectURL(blob); return { id }; },
    delete: async id => { await tx('photos', 'readwrite', s => { s.delete(id); }); if (urls[id]) URL.revokeObjectURL(urls[id]); delete urls[id]; },
  };

  // Phones get the share sheet (Save to Files, email, and so on). Computers get a normal download.
  const downloads = {
    save: async ({ filename, data }) => {
      const file = new File([data], filename, { type: data.type });
      if (matchMedia('(pointer: coarse)').matches && navigator.canShare?.({ files: [file] })) {
        try { return await navigator.share({ files: [file] }); } catch (e) { if (e.name === 'AbortError') throw e; }
      }
      const a = document.createElement('a'); a.href = URL.createObjectURL(data); a.download = filename;
      document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 60000);
    },
  };

  const toData = b => new Promise((ok, no) => { const r = new FileReader(); r.onload = () => ok(r.result); r.onerror = () => no(r.error); r.readAsDataURL(b); });
  const toBlob = u => { const [h, b] = u.split(','); return new Blob([Uint8Array.from(atob(b), c => c.charCodeAt(0))], { type: h.slice(5).split(';')[0] }); };
  const all = async store => {
    const d = await open;
    return new Promise((ok, no) => { const t = d.transaction(store), s = t.objectStore(store), k = s.getAllKeys(), v = s.getAll(); t.oncomplete = () => ok(k.result.map((x, i) => [x, v.result[i]])); t.onerror = () => no(t.error); });
  };
  const backup = {
    make: async () => {
      const photos = {}; for (const [id, b] of await all('photos')) photos[id] = await toData(b);
      return new Blob([JSON.stringify({ app: NAME, version: 1, savedAt: new Date().toISOString(), docs: Object.fromEntries(await all('docs')), photos })], { type: 'application/json' });
    },
    read: text => {
      const b = JSON.parse(text);
      if (b?.app !== NAME || !plain(b.docs) || !plain(b.photos)) throw Error('Not a backup');
      for (const [k, v] of Object.entries(b.docs)) if (!/^(items|orders|expenses|cats|counters)\/[\w.-]+$/.test(k) || !plain(v)) throw Error('Damaged backup');
      for (const [k, v] of Object.entries(b.photos)) if (!/^[\w-]+$/.test(k) || !/^data:image\/(jpeg|png|webp);base64,/.test(v)) throw Error('Damaged backup');
      return b;
    },
    restore: async b => {
      const photos = Object.entries(b.photos).map(([k, v]) => [k, toBlob(v)]);
      await tx(['docs', 'photos'], 'readwrite', (d, p) => { d.clear(); p.clear(); for (const k in b.docs) d.put(b.docs[k], k); for (const [k, v] of photos) p.put(v, k); });
      for (const k in urls) { URL.revokeObjectURL(urls[k]); delete urls[k]; }
      await loadPhotos();
      for (const c of ['items', 'orders', 'expenses', 'cats']) await changed(c + '/');
    },
  };

  let ready;
  const start = () => ready ||= open.then(loadPhotos).then(() => { navigator.storage?.persist?.().catch(() => {}); return true; }, e => { console.error(e); return false; });
  window.photoUrl = id => urls[id] || '';
  window.claude = { use: async n => (await start()) ? { db, assets, downloads, backup }[n] || null : null };
})();
