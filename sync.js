'use strict';
/* Синхронизация между устройствами через приватный Gist на GitHub.
   Токен (только право gist) хранится в браузере этого устройства. Синхронизируются посылки, черновики кода,
   результаты проверки, таймеры, прочитанные материалы и дни занятий. Скачанные контесты и настройки вида не трогаются. */
const Sync = (() => {
  const DESC = 'Офлайн-контесты: синхронизация';
  const FILE = 'vc-sync.json';
  const SKIP = /^vc\.(sync\.|catalog$|matIdx$|ceId$|runner$|asked$|purged|theme$|fs$)/;
  const MT = 'vc.sync.mt';
  let applying = false, timer = null, busy = false;

  const mtGet = () => { try { return JSON.parse(localStorage.getItem(MT) || '{}'); } catch (e) { return {}; } };
  const mtSave = m => { try { localStorage.setItem(MT, JSON.stringify(m)); } catch (e) {} };
  const syncable = k => k.startsWith('vc.') && !SKIP.test(k);

  // помечаем время правки каждого ключа
  const origSet = LS.set.bind(LS);
  LS.set = (k, v) => {
    origSet(k, v);
    if (!applying && syncable(k)) { const m = mtGet(); m[k] = Date.now(); mtSave(m); schedule(); }
  };

  const cfg = () => ({ token: LS.get('vc.sync.token', ''), gist: LS.get('vc.sync.gist', ''), last: LS.get('vc.sync.last', 0), err: LS.get('vc.sync.err', '') });
  const on = () => !!LS.get('vc.sync.token', '');
  function schedule() { if (!on()) return; clearTimeout(timer); timer = setTimeout(() => run().catch(() => {}), 15000); }

  let retryT = null, tries = 0;
  function retry() { if (tries >= 5) return; clearTimeout(retryT); retryT = setTimeout(() => { tries++; run().then(() => { tries = 0; }).catch(() => {}); }, 20000 * (tries + 1)); }
  window.addEventListener('online', () => { if (on()) { tries = 0; run().catch(() => {}); } });

  async function api(path, opt) {
    const c = cfg();
    let res;
    try {
      res = await fetch('https://api.github.com' + path, Object.assign({}, opt, {
        headers: Object.assign({ Accept: 'application/vnd.github+json', Authorization: 'Bearer ' + c.token }, (opt && opt.headers) || {})
      }));
    } catch (e) {
      const err = new Error(navigator.onLine === false ? 'Нет интернета. Токен сохранён, синхронизация повторится сама, когда сеть появится.' : 'Не удалось связаться с GitHub (api.github.com): сеть моргнула, включён VPN или блокировщик. Токен в порядке, попробую снова автоматически.');
      err.net = true; throw err;
    }
    if (res.status === 401) throw new Error('Токен не подошёл (401). Проверь, что скопировал его целиком.');
    if (res.status === 403 || res.status === 429) throw new Error('GitHub просит подождать или у токена нет права gist (' + res.status + ').');
    if (res.status === 404) throw new Error('Не найдено (404). Проверь токен и право gist.');
    if (!res.ok) throw new Error('GitHub ответил ошибкой ' + res.status);
    return res.json();
  }
  async function readFile(g) {
    const f = g.files && g.files[FILE];
    if (!f) return { v: 1, keys: {} };
    let text = f.content;
    if (f.truncated || text === undefined) { const r = await fetch(f.raw_url); text = await r.text(); }
    try { const d = JSON.parse(text); return d && d.keys ? d : { v: 1, keys: {} }; } catch (e) { return { v: 1, keys: {} }; }
  }
  async function findGist() {
    const c = cfg();
    if (c.gist) { try { return await api('/gists/' + c.gist); } catch (e) { if (!/404/.test(e.message)) throw e; } }
    for (let page = 1; page <= 3; page++) {
      const list = await api('/gists?per_page=100&page=' + page);
      const g = list.find(x => x.description === DESC && x.files && x.files[FILE]);
      if (g) return await api('/gists/' + g.id);
      if (list.length < 100) break;
    }
    return null;
  }

  // слияние значений одного ключа; возвращает строку JSON
  function mergeVal(k, a, b, ta, tb) {
    // a — локальное (строка), b — удалённое (строка)
    try {
      const A = JSON.parse(a), B = JSON.parse(b);
      if (/\.subs$/.test(k) && Array.isArray(A) && Array.isArray(B)) {
        const seen = new Map();
        A.concat(B).forEach(r => seen.set(r.pid + '|' + r.t, r));
        const out = [...seen.values()].sort((x, y) => x.t - y.t); out.forEach((r, i) => { r.n = i + 1; });
        return JSON.stringify(out);
      }
      if (/\.local$/.test(k) && A && B && typeof A === 'object') {
        const out = Object.assign({}, B); Object.keys(A).forEach(p => { if (!out[p] || (A[p].t || 0) >= (out[p].t || 0)) out[p] = A[p]; });
        return JSON.stringify(out);
      }
      if (k === 'vc.days' && Array.isArray(A) && Array.isArray(B)) return JSON.stringify([...new Set(A.concat(B))].sort().slice(-400));
      if (k === 'vc.read' && A && B && typeof A === 'object') return JSON.stringify(Object.assign({}, B, A));
    } catch (e) {}
    return ta >= tb ? a : b;
  }

  async function run() {
    if (busy || !on()) return { changed: false };
    busy = true;
    try {
      const g = await findGist();
      const remote = g ? await readFile(g) : { v: 1, keys: {} };
      const mt = mtGet(), merged = {}; let changedLocal = false, changedRemote = !g;
      const keys = new Set(Object.keys(remote.keys));
      for (let i = 0; i < localStorage.length; i++) { const k = localStorage.key(i); if (syncable(k)) keys.add(k); }
      applying = true;
      keys.forEach(k => {
        const lv = localStorage.getItem(k), lt = lv === null ? 0 : (mt[k] || 1);
        const r = remote.keys[k], rv = r ? r.v : null, rt = r ? r.t : 0;
        let val, t;
        if (lv === null) { val = rv; t = rt; }
        else if (rv === null) { val = lv; t = lt; }
        else if (lv === rv) { val = lv; t = Math.max(lt, rt); }
        else { val = mergeVal(k, lv, rv, lt, rt); t = Math.max(lt, rt); }
        merged[k] = { v: val, t };
        if (val !== lv) { try { localStorage.setItem(k, val); } catch (e) {} changedLocal = true; }
        if (!r || r.v !== val) changedRemote = true;
        mt[k] = t;
      });
      applying = false;
      mtSave(mt);
      if (changedRemote) {
        const body = { description: DESC, public: false, files: { [FILE]: { content: JSON.stringify({ v: 1, keys: merged }) } } };
        const saved = g ? await api('/gists/' + g.id, { method: 'PATCH', body: JSON.stringify(body), headers: { 'Content-Type': 'application/json' } })
                        : await api('/gists', { method: 'POST', body: JSON.stringify(body), headers: { 'Content-Type': 'application/json' } });
        origSet('vc.sync.gist', saved.id);
      } else if (g) origSet('vc.sync.gist', g.id);
      origSet('vc.sync.last', Date.now()); origSet('vc.sync.err', '');
      return { changed: changedLocal };
    } catch (e) {
      applying = false; origSet('vc.sync.err', e.message || String(e)); if (e.net) retry(); throw e;
    } finally { busy = false; }
  }

  return { on, cfg, run, schedule,
    connect(token) { origSet('vc.sync.token', token.trim()); origSet('vc.sync.gist', ''); origSet('vc.sync.err', ''); },
    disconnect() { ['vc.sync.token', 'vc.sync.gist', 'vc.sync.last', 'vc.sync.err'].forEach(k => LS.del(k)); }
  };
})();
