'use strict';
/* ================= тестер: запуск кода ================= */
const PYODIDE_BASE = 'https://cdn.jsdelivr.net/pyodide/v0.26.4/full/';
const CE_API = 'https://godbolt.org/api';
const CE_FALLBACK_ID = 'g132';

// Python-обёртка: подставляет stdin, ловит stdout/stderr, возвращает JSON-строку
const PY_RUNNER = `
import sys, io, json, traceback
_out, _err = io.StringIO(), io.StringIO()
_o, _e, _i = sys.stdout, sys.stderr, sys.stdin
sys.stdout, sys.stderr, sys.stdin = _out, _err, io.StringIO(__inp)
_ok = True
try:
    exec(compile(__src, 'main.py', 'exec'), {'__name__': '__main__'})
except SystemExit:
    pass
except BaseException:
    _ok = False
    traceback.print_exc()
finally:
    sys.stdout, sys.stderr, sys.stdin = _o, _e, _i
json.dumps({'out': _out.getvalue(), 'err': _err.getvalue(), 'ok': _ok})
`;

const Runner = {
  _py: null, _pyLoading: null,
  mode(){ return LS.get('vc.runner', 'auto'); },           // auto | online | offline
  hasCppOffline(){ return !!(window.VC_COMPILER && window.VC_COMPILER.installed()); },

  /* ---------- C++ через Compiler Explorer ---------- */
  async ceCompilerId(){
    const cached = LS.get('vc.ceId', null);
    if (cached && Date.now() - cached.t < 7 * 24 * 3600 * 1000) return cached.id;
    const res = await fetch(CE_API + '/compilers/c++?fields=id,name', { headers: { Accept: 'application/json' } });
    if (!res.ok) throw new Error('compilers ' + res.status);
    const list = await res.json();
    let best = null;
    for (const c of list) {
      const m = /^x86-64 gcc (\d+)\.(\d+)/.exec(c.name || '');
      if (!m || !/^g\d+$/.test(c.id)) continue;
      const v = +m[1] * 100 + +m[2];
      if (!best || v > best.v) best = { id: c.id, v };
    }
    const id = best ? best.id : CE_FALLBACK_ID;
    LS.set('vc.ceId', { id, t: Date.now() });
    return id;
  },
  parseCE(j, t0){
    const txt = arr => (arr || []).map(x => (x && x.text !== undefined ? x.text : String(x))).join('\n');
    const ms = Date.now() - t0;
    if (j.stderr) j.stderr = j.stderr.map(x => ({ text: CE.clean(x && x.text !== undefined ? x.text : x) }));
    const b = j.buildResult || {};
    if (b.code !== undefined && b.code !== 0) {
      return { kind: 'CE', stdout: '', stderr: '', message: (txt(b.stderr) || txt(b.stdout) || 'Ошибка компиляции'), ms };
    }
    if (j.didExecute === false) {
      return { kind: 'ERR', stdout: '', stderr: txt(j.stderr), message: 'Программа не была запущена', ms };
    }
    if (j.timedOut) return { kind: 'TL', stdout: txt(j.stdout), stderr: txt(j.stderr), message: 'Превышено время выполнения', ms };
    const code = j.code;
    if (/\[Truncated\]\s*$/.test(txt(j.stdout))) return { kind: 'ERR', stdout: '', stderr: '', message: 'Сервис обрезал слишком длинный вывод. Это не ошибка решения: проверь этот тест позже или другим способом.', ms };
    return { kind: code === 0 || code === undefined ? 'OK' : 'RE', stdout: txt(j.stdout), stderr: txt(j.stderr),
             message: code ? 'Код возврата ' + code : '', ms };
  },
  async runCppOnline(code, stdin, onStatus){
    const t0 = Date.now();
    if (navigator.onLine === false) return { kind: 'ERR', message: 'Нет интернета: проверка C++ онлайн работает только при подключении к сети.' };
    onStatus && onStatus('Компилирую и запускаю…');
    let id;
    try { id = await this.ceCompilerId(); } catch (e) { id = CE_FALLBACK_ID; }
    const body = {
      source: code, lang: 'c++',
      options: {
        userArguments: '-O2 -std=c++17',
        executeParameters: { args: [], stdin: stdin || '' },
        compilerOptions: { executorRequest: true },
        filters: { execute: true }
      }
    };
    let res;
    try {
      res = await fetch(CE_API + '/compiler/' + id + '/compile', {
        method: 'POST', headers: { 'Content-Type': 'application/json', Accept: 'application/json' }, body: JSON.stringify(body)
      });
    } catch (e) { return { kind: 'ERR', message: 'Нет связи с сервисом компиляции. Проверь интернет.' }; }
    if (res.status === 429) return { kind: 'ERR', message: 'Сервис просит подождать (слишком много запросов). Попробуй через минуту.' };
    if (!res.ok) return { kind: 'ERR', message: 'Сервис компиляции ответил ошибкой ' + res.status };
    let j;
    try { j = await res.json(); } catch (e) { return { kind: 'ERR', message: 'Непонятный ответ сервиса компиляции' }; }
    return this.parseCE(j, t0);
  },
  async runCpp(code, stdin, onStatus){
    const mode = this.mode();
    if (this.hasCppOffline() && mode !== 'online') {
      // long double в офлайн-компиляторе считается с точностью double, поэтому в «Авто» такой код идёт онлайн
      const risky = /long\s+double|__float128/.test(code);
      if (mode === 'auto' && risky && navigator.onLine !== false) {
        const r = await this.runCppOnline(code, stdin, onStatus);
        if (r.kind !== 'ERR') return r;
      }
      const t0 = Date.now();
      let res = null;
      try {
        const r = await window.VC_COMPILER.run(code, stdin);
        if (r.compileError) res = { kind: 'CE', message: r.compileError + (/exceptions disabled/.test(r.compileError) ? '\n\nПодсказка: в офлайн-компиляторе нет try/catch/throw. Перепиши без исключений (или включи режим «Авто» с интернетом).' : ''), ms: Date.now() - t0 };
        else if (r.ok === false && /Превышено время/.test(r.stderr || '')) res = { kind: 'TL', stdout: '', stderr: '', message: r.stderr, ms: Date.now() - t0 };
        else res = { kind: r.ok === false ? 'RE' : 'OK', stdout: r.stdout || '', stderr: r.stderr || '', message: '', ms: Date.now() - t0 };
      } catch (e) {
        if (mode === 'offline') return { kind: 'ERR', message: 'Ошибка офлайн-компилятора: ' + e };
      }
      if (res) {
        // в «Авто» подозрительные результаты офлайна перепроверяем онлайн (если есть сеть)
        const doubt = res.kind === 'CE' || (res.kind === 'RE' && /Maximum call stack|unreachable|memory/i.test(res.stderr || ''));
        if (mode === 'auto' && doubt && navigator.onLine !== false) {
          const r = await this.runCppOnline(code, stdin, onStatus);
          if (r.kind !== 'ERR') return r;
        }
        return res;
      }
    }
    if (mode === 'offline') return { kind: 'ERR', message: 'Офлайн-компилятор C++ не подключён. Переключи режим на «Авто» в профиле.' };
    return this.runCppOnline(code, stdin, onStatus);
  },

  /* ---------- Python через Pyodide ---------- */
  async pyLoad(onStatus){
    if (this._py) return this._py;
    if (!this._pyLoading) {
      this._pyLoading = (async () => {
        const base = window.VC_PYODIDE_URL || PYODIDE_BASE;
        onStatus && onStatus('Загружаю Python (один раз, около 10 МБ)…');
        if (!window.loadPyodide) {
          await new Promise((res, rej) => {
            const s = document.createElement('script');
            s.src = base + 'pyodide.js'; s.onload = res;
            s.onerror = () => rej(new Error('Не удалось загрузить Python. При первом запуске нужен интернет.'));
            document.head.appendChild(s);
          });
        }
        this._py = await window.loadPyodide({ indexURL: base });
        return this._py;
      })().catch(e => { this._pyLoading = null; throw e; });
    }
    return this._pyLoading;
  },
  async runPy(code, stdin, onStatus){
    const t0 = Date.now();
    let py;
    try { py = await this.pyLoad(onStatus); } catch (e) { return { kind: 'ERR', message: String(e.message || e) }; }
    onStatus && onStatus('Запускаю…');
    try {
      py.globals.set('__src', code); py.globals.set('__inp', stdin || '');
      const j = JSON.parse(py.runPython(PY_RUNNER));
      return { kind: j.ok ? 'OK' : 'RE', stdout: j.out, stderr: j.err, message: j.ok ? '' : 'Ошибка выполнения', ms: Date.now() - t0 };
    } catch (e) { return { kind: 'RE', stdout: '', stderr: String(e), message: 'Ошибка выполнения', ms: Date.now() - t0 }; }
  },

  run(lang, code, stdin, onStatus){
    return lang === 'py' ? this.runPy(code, stdin, onStatus) : this.runCpp(code, stdin, onStatus);
  },

  /* ---------- проверка по тестам ---------- */
  same(a, b){
    const ta = String(a || '').trim().split(/\s+/).filter(Boolean), tb = String(b || '').trim().split(/\s+/).filter(Boolean);
    return ta.length === tb.length && ta.every((x, i) => x === tb[i]);
  },
  // tests: [{in, out}]; возвращает {verdicts:[...], details:[...], stopped:'CE'|'ERR'|null, message}
  async check(lang, code, tests, onProgress){
    const verdicts = [], details = [];
    let stopped = null, message = '';
    for (let i = 0; i < tests.length; i++) {
      onProgress && onProgress(i, tests.length);
      const r = await this.run(lang, code, tests[i].in);
      if (r.kind === 'CE') { stopped = 'CE'; message = r.message; break; }
      if (r.kind === 'ERR') { stopped = 'ERR'; message = r.message; break; }
      let v = r.kind;
      if (v === 'OK') v = this.same(r.stdout, tests[i].out) ? 'OK' : 'WA';
      verdicts.push(v);
      details.push({ i, got: r.stdout, expected: tests[i].out, input: tests[i].in, stderr: r.stderr || r.message || '' });
    }
    return { verdicts, details, stopped, message };
  }
};
