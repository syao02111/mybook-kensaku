// 端末の中（localStorage）への保存

const KEY = 'mybook_v1';
const empty = () => ({ v: 1, works: {}, settings: {} });
const uniqSorted = (a) => [...new Set(a)].sort((x, y) => x - y);

function isValid(d) {
  return d && d.v === 1 && typeof d.works === 'object' && typeof d.settings === 'object';
}

export function createStore(storage) {
  let data = load();

  function load() {
    const raw = storage.getItem(KEY);
    if (!raw) return empty();
    try {
      const d = JSON.parse(raw);
      if (isValid(d)) return d;
    } catch { /* 下で退避する */ }
    storage.setItem('mybook_broken', raw);
    return empty();
  }
  const save = () => storage.setItem(KEY, JSON.stringify(data));
  const must = (key) => {
    const w = data.works[key];
    if (!w) throw new Error(`作品がありません: ${key}`);
    return w;
  };

  return {
    listWorks: () => Object.values(data.works),
    getWork: (key) => data.works[key] ?? null,
    hasWork: (key) => key in data.works,
    saveWork(work) {
      const prev = data.works[work.key];
      data.works[work.key] = { ...work, owned: prev?.owned ?? [], addedAt: prev?.addedAt ?? Date.now(), updatedAt: Date.now() };
      save();
    },
    removeWork(key) { delete data.works[key]; save(); },
    setOwned(key, nos) { must(key).owned = uniqSorted(nos); save(); },
    toggleOwned(key, no) {
      const w = must(key);
      w.owned = w.owned.includes(no) ? w.owned.filter((n) => n !== no) : uniqSorted([...w.owned, no]);
      save();
    },
    ownedUpTo(key, n) {
      const w = must(key);
      w.owned = uniqSorted([...w.owned, ...Array.from({ length: Math.max(0, n) }, (_, i) => i + 1)]);
      save();
    },
    totals() {
      const t = { manga: 0, novel: 0 };
      for (const w of Object.values(data.works)) {
        if (w.kind in t) t[w.kind] += w.owned.length;
        else if (w.kind === 'wait') t.wait = (t.wait ?? 0) + w.owned.length; // 取り込みの確認待ち
      }
      return t;
    },
    getSetting: (k, def) => (k in data.settings ? data.settings[k] : def),
    setSetting(k, v) { data.settings[k] = v; save(); },
    exportJSON() {
      data.settings.lastExport = Date.now();
      save();
      return JSON.stringify(data, null, 1);
    },
    importJSON(text) {
      const d = JSON.parse(text);
      if (!isValid(d)) throw new Error('Mybook検索の記録ファイルではありません');
      data = d;
      save();
    },
  };
}

/** 発売済みで、まだ持っていない一番若い巻 */
export function nextToBuy(work, owned) {
  const have = new Set(owned);
  const v = work.volumes.find((x) => x.released && !have.has(x.no));
  return v ? v.no : null;
}
