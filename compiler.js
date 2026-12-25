/* Офлайн-компилятор C++: clang в WebAssembly. Скачивается один раз (~60 МБ) по кнопке в профиле. */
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

  /* Скачивание устойчиво к обрывам: большие файлы кусками по 3 МБ с повторами; если основной сайт недоступен (в Китае github.io часто блокируют), пробуем зеркала jsDelivr */
  const GH = 'ogyrchik2original-del/contests@main/wasmcc/';
  const MIRRORS = ['https://gcore.jsdelivr.net/gh/' + GH, 'https://fastly.jsdelivr.net/gh/' + GH, 'https://cdn.jsdelivr.net/gh/' + GH];
  const BIG = /^(clang|lld|sysroot\.tar)$/, CHUNK = 3 * 1048576;
  const sleep = ms => new Promise(r => setTimeout(r, ms));
  async function chunked(url, tick) {
    const parts = []; let got = 0, total = 0;
    for (;;) {
      let r = null;
      for (let a = 0; a < 4 && !r; a++) {
        try {
          const res = await fetch(url, { headers: { Range: 'bytes=' + got + '-' + (got + CHUNK - 1) }, cache: 'no-store' });
          if (res.status === 206) {
            const m = /\/(\d+)\s*$/.exec(res.headers.get('Content-Range') || ''); total = m ? +m[1] : total;
            r = { b: await res.blob(), whole: false };
          } else if (res.ok) r = { b: await res.blob(), whole: true };
          else throw new Error('HTTP ' + res.status);
        } catch (e) { if (a === 3) throw e; await sleep(800 * (a + 1)); }
      }
      if (r.whole) { tick(r.b.size, r.b.size); return r.b; }
      parts.push(r.b); got += r.b.size; tick(got, total);
      if (!r.b.size || (total && got >= total)) return new Blob(parts);
    }
  }
  async function plain(url, tick) {
    let last;
    for (let a = 0; a < 3; a++) {
      try { const res = await fetch(url, { cache: 'no-store' }); if (!res.ok) throw new Error('HTTP ' + res.status); const b = await res.blob(); tick(b.size, b.size); return b; }
      catch (e) { last = e; await sleep(800 * (a + 1)); }
    }
    throw last;
  }
  async function getFile(f, tick) {
    const errs = [];
    try { return await (BIG.test(f) ? chunked(BASE + f, tick) : plain(BASE + f, tick)); } catch (e) { errs.push(e); }
    for (const m of MIRRORS) { try { return await plain(m + f, tick); } catch (e) { errs.push(e); } }
    throw errs[0] instanceof Error ? errs[0] : new Error('нет связи');
  }

  const C = window.VC_COMPILER = {
    get run() { return installed() ? run : undefined; },
    installed,
    async install(onProgress) {
      const c = await caches.open(CACHE);
      let done = 0;
      for (const f of FILES) {
        if (!(await c.match(BASE + f))) {
          let blob;
          try { blob = await getFile(f, (got, total) => { if (onProgress) onProgress(done, FILES.length, f + (total ? ' ' + Math.round(got / 1048576) + '/' + Math.round(total / 1048576) + ' МБ' : '')); }); }
          catch (e) { throw new Error('не удаётся скачать ' + f + ': ' + (e && e.message || e) + '. Уже скачанные файлы сохранены, просто нажми «Скачать» ещё раз (на другой сети или с VPN).'); }
          await c.put(BASE + f, new Response(blob, { headers: { 'Content-Type': /\.js$/.test(f) ? 'application/javascript' : 'application/octet-stream' } }));
        }
        done++; if (onProgress) onProgress(done, FILES.length, f);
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
