/* Офлайн-компилятор C++: clang в WebAssembly. Скачивается один раз (~19 МБ) по кнопке в профиле. */
(function () {
  const CACHE = 'vc-wasmcc-v1', KEY = 'vcx.cc';
  const FILES = ['clang', 'lld', 'memfs', 'sysroot.tar', 'shared4.js', 'worker4.js'];
  const BASE = 'wasmcc/';
  let worker = null, seq = 0, pending = {}, last = { code: null, wasm: null };

  function installed() { try { return localStorage.getItem(KEY) === '1'; } catch (e) { return false; } }
  function spawn() {
    worker = new Worker(BASE + 'worker4.js');
    worker.onmessage = ev => { const p = pending[ev.data.id]; if (p) { delete pending[ev.data.id]; clearTimeout(p.t); ev.data.err ? p.rej(new Error(ev.data.err)) : p.res(ev.data.res); } };
    worker.onerror = e => { for (const k in pending) { pending[k].rej(new Error('воркер: ' + (e.message || 'ошибка'))); clearTimeout(pending[k].t); } pending = {}; kill(); };
  }
  function kill() { if (worker) { try { worker.terminate(); } catch (e) {} worker = null; } }
  function call(msg, ms) {
    if (!worker) spawn();
    return new Promise((res, rej) => {
      const id = ++seq;
      const t = ms ? setTimeout(() => { delete pending[id]; kill(); rej(new Error('TL')); }, ms) : null;
      pending[id] = { res, rej, t };
      worker.postMessage(Object.assign({ id }, msg));
    });
  }

  /* Файлы сжаты gzip и нарезаны на части по 512 КБ (wasmcc/p/<sha256>.bin). Каждая скачанная часть сразу ложится в кэш,
     поэтому после обрыва докачиваются только недостающие. Источники: свой сайт, затем зеркала с веткой compiler-parts. */
  const PARTS = {"clang":[["c54245f18b571aecbe9f3fc978587092",524288],["5416a3191fa8ab48c1b3882ce7525b65",524288],["10e77c6e6de5e762b6ac70c4aa5b2500",524288],["c3e555e2f93d039d5c1ea09cd1f4ad69",524288],["0220f4b405b9723d97ab634576c01301",524288],["66de7b8dd4f0fd009026f205d77cb30d",524288],["e3b72fac703a37ec814474887cfbac42",524288],["744c81e07e18366cffdf19a7ed3e8096",524288],["f9d16daa53babf915f3ae424d432a0e2",524288],["f002d4deb2ce36fa99a34da69804882a",524288],["88201b1c1ea47ce744eaa6191d06a61a",524288],["e6d11cbc84543299486bc6aa112d0605",524288],["02ac224a1374c32351a249dad48f3747",524288],["803afa41e94ef112322181dd2268041f",524288],["3196f5d2195a6c055558aa6b2f242d0c",524288],["31ba6048ece7c42ec556faa8a115664f",524288],["84844d294004311f421c9a221e88fcf8",524288],["21c0d13e0f61a0669de9e43e932f3c8e",524288],["f140651f4f16624fd5e88561222ba986",524288],["5656bb5007b1d331ab9433d627dbde44",524288],["7794dbe412c07f9a4dde0cf0ee128fa1",50652]],"lld":[["7d01e529131410b61097e43cc5e74f14",524288],["f9103de899577ca32521049a4fecfe7b",524288],["bb24b0668d917e9e94a630652164f35b",524288],["98a8e499a68c9bcfdf17e067c01642d9",524288],["d695efb31a7f385eeb10fda636804d92",524288],["df586b7f593e7f3e9fbe29fd3c4d8f61",524288],["5944bffbfc6afe1810a7cc4972d76dae",524288],["cfef3afbebd107bf3203a967e32e387d",524288],["884aab2d6ed165475b6ee307a47ab6fb",524288],["49810a55295b3c012a3b2200015ff60e",524288],["630cd5b805e0f9a7a94d61db52b5f667",524288],["cdb2c8607ea3daa9a6d57b794f24a3be",524288],["a7518a53b5d3b79f671b13d28714620a",426479]],"memfs":[["02e85c71d9d09b21752582243b25a213",18876]],"sysroot.tar":[["c19340b16cc989d01c4b6bcfd38eb00b",524288],["1fb67a63af3fbc910412531aa77b7ee8",524288],["c92723b7d88d937378359dbe680aabb8",524288],["baa59a00a3154b51e9e04d4647a1aaca",243441]],"shared4.js":[["69c7e721d96ca936211704deb634979a",6333]],"worker4.js":[["90b253869424dd3dc724251dad0184e0",2624]]};
  const REF = 'ogyrchik2original-del/contests@f87616f2f05037396ecf9f2377a6e6063a8412e6/';
  const SRC = [['github.io', BASE + 'p/'], ['gcore.jsdelivr', 'https://gcore.jsdelivr.net/gh/' + REF], ['fastly.jsdelivr', 'https://fastly.jsdelivr.net/gh/' + REF],
    ['cdn.jsdelivr', 'https://cdn.jsdelivr.net/gh/' + REF], ['raw.github', 'https://raw.githubusercontent.com/' + REF.replace('@', '/')]];
  let best = 0;                                  // источник, который сработал последним
  const partKey = h => BASE + 'p/' + h + '.bin';
  // ждём не общее время, а тишину: медленная, но живая загрузка не обрывается
  async function grab(url, size, hash, idle, outer) {
    const ac = new AbortController(); let t, quiet = false;
    const arm = () => { clearTimeout(t); t = setTimeout(() => { quiet = true; ac.abort(); }, idle || 12000); };
    if (outer) outer.push(ac);
    arm();
    try {
      const res = await fetch(url, { cache: 'no-store', signal: ac.signal });
      if (!res.ok) throw new Error('HTTP ' + res.status);
      arm();
      const b = new Uint8Array(size); let n = 0;
      if (res.body && res.body.getReader) {
        const rd = res.body.getReader();
        for (;;) { const x = await rd.read(); if (x.done) break; arm(); if (n + x.value.length > size) throw new Error('файл повреждён'); b.set(x.value, n); n += x.value.length; }
      } else { const a = new Uint8Array(await res.arrayBuffer()); n = a.length; if (n === size) b.set(a); }
      const d = [...new Uint8Array(await crypto.subtle.digest('SHA-256', b))].map(x => x.toString(16).padStart(2, '0')).join('');
      if (n !== size || !d.startsWith(hash)) throw new Error('файл повреждён');
      return b;
    } catch (e) { throw new Error(quiet ? 'сервер молчит' : e.message); }
    finally { clearTimeout(t); }
  }
  // самый маленький кусочек просим сразу у всех источников: кто первый ответил, с того и качаем
  function probe() {
    const p = Object.values(PARTS).flat().reduce((a, x) => x[1] < a[1] ? x : a), acs = [];
    return new Promise((res, rej) => {
      const errs = []; let left = SRC.length;
      SRC.forEach((s, i) => grab(s[1] + p[0] + '.bin', p[1], p[0], 20000, acs).then(() => { best = i; res(s[0]); acs.forEach((a, k) => { if (k !== i) a.abort(); }); },
        e => { errs.push(s[0] + ' — ' + e.message); if (!--left) rej(new Error('ни один сервер не отвечает, нужна другая сеть или VPN. ' + errs.join('; '))); }));
    });
  }
  async function getPart(c, [hash, size]) {
    if (await c.match(partKey(hash))) return;
    const errs = {};
    for (let round = 0; round < 2; round++) {
      const from = best;
      for (let k = 0; k < SRC.length; k++) {
        const i = (from + k) % SRC.length;
        let b;
        try { b = await grab(SRC[i][1] + hash + '.bin', size, hash); } catch (e) { errs[SRC[i][0]] = e.message; continue; }
        best = i; await c.put(partKey(hash), new Response(b)); return;
      }
      await new Promise(r => setTimeout(r, 1500));
    }
    throw new Error(Object.keys(errs).map(k => k + ' — ' + errs[k]).join('; '));
  }

  const C = window.VC_COMPILER = {
    get run() { return installed() ? run : undefined; },
    installed,
    async install(onProgress) {
      if (!window.DecompressionStream) throw new Error('браузер слишком старый, обнови его');
      const c = await caches.open(CACHE), need = [];
      for (const f of FILES) if (!(await c.match(BASE + f))) need.push(f);
      const queue = need.flatMap(f => PARTS[f]), total = queue.reduce((a, p) => a + p[1], 0) / 1048576;
      let got = 0, fail = null;
      if (total) { await probe(); if (onProgress) onProgress(0, total); }
      const lane = async () => {
        while (queue.length && !fail) {
          const p = queue.shift();
          try { await getPart(c, p); } catch (e) { fail = fail || e; return; }
          got += p[1] / 1048576; if (onProgress) onProgress(got, total);
        }
      };
      await Promise.all([lane(), lane(), lane()]);
      if (fail) throw new Error('скачано ' + got.toFixed(1) + ' из ' + total.toFixed(1) + ' МБ, дальше не идёт. Скачанное сохранено, нажми ещё раз. Причины: ' + fail.message);
      for (const f of need) {
        const bs = []; for (const p of PARTS[f]) bs.push(await (await c.match(partKey(p[0]))).blob());
        const raw = await new Response(new Blob(bs).stream().pipeThrough(new DecompressionStream('gzip'))).blob();
        await c.put(BASE + f, new Response(raw, { headers: { 'Content-Type': /\.js$/.test(f) ? 'application/javascript' : 'application/octet-stream' } }));
        for (const p of PARTS[f]) await c.delete(partKey(p[0]));
      }
      kill();
      await call({ op: 'init' }, 120000);      // проверяем, что всё запускается
      try { localStorage.setItem(KEY, '1'); } catch (e) {}
    },
    async remove() {
      kill(); last = { code: null, wasm: null };
      await caches.delete(CACHE);
      try { localStorage.removeItem(KEY); } catch (e) {}
    },
    tl: 10000,
  };

  // если кэш компилятора пропал (очистка браузера, старая версия), честно сбрасываем отметку «скачан»
  (async () => {
    if (!installed() || !window.caches) return;
    try {
      const c = await caches.open(CACHE);
      for (const f of FILES) if (!(await c.match(BASE + f))) { localStorage.removeItem(KEY); return; }
    } catch (e) {}
  })();

  let chain = Promise.resolve();
  function run(code, stdin) { const p = chain.then(() => run1(code, stdin)); chain = p.catch(() => {}); return p; }
  async function run1(code, stdin) {
    if (last.code !== code) {
      const r = await call({ op: 'compile', code }, 120000);
      if (!r.ok) return { compileError: r.error || 'Ошибка компиляции' };
      last = { code, wasm: r.wasm };
    }
    try {
      const r = await call({ op: 'run', wasm: last.wasm.slice(), stdin: stdin || '' }, C.tl);
      return { ok: r.ok, stdout: r.stdout, stderr: r.stderr + (r.ok ? '' : (r.stderr ? '\n' : '') + r.message) };
    } catch (e) {
      if (String(e.message) === 'TL') return { ok: false, stdout: '', stderr: 'Превышено время (' + (C.tl / 1000) + ' с)' };
      throw e;
    }
  }
})();
