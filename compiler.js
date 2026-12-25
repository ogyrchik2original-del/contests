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

  const C = window.VC_COMPILER = {
    get run() { return installed() ? run : undefined; },
    installed,
    async install(onProgress) {
      const c = await caches.open(CACHE);
      let done = 0;
      for (const f of FILES) {
        if (!(await c.match(BASE + f))) {
          const r = await fetch(BASE + f, { cache: 'no-store' });
          if (!r.ok) throw new Error('не скачался ' + f + ' (' + r.status + ')');
          await c.put(BASE + f, r);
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
