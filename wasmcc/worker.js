/* Офлайн-компилятор C++ (clang 8 в WebAssembly, проект binji/wasm-clang, Apache-2.0). Работает в воркере. */
self.importScripts('shared.js');
const CACHE = 'vc-wasmcc-v1';
let api = null, readyP = null;
let outBuf = '', errBuf = '', outLen = 0;
const LIMIT = 8 * 1024 * 1024;

const STDCXX = [
  'algorithm','array','bitset','cassert','cctype','cfloat','chrono','climits','cmath','complex','cstdint','cstdio','cstdlib','cstring','ctime',
  'deque','forward_list','fstream','functional','iomanip','ios','iostream','iterator','limits','list','map','memory','numeric','optional','queue',
  'random','ratio','set','sstream','stack','string','string_view','tuple','type_traits','unordered_map','unordered_set','utility','valarray','variant','vector','span','bit','cinttypes','cwchar'
].map(h => '#include <' + h + '>').join('\n');
const SHIM = STDCXX + '\n';

async function readBuffer(name) {
  const c = await caches.open(CACHE);
  let r = await c.match(name);
  if (!r) r = await fetch(name);
  return r.arrayBuffer();
}
function init() {
  if (readyP) return readyP;
  readyP = (async () => {
    api = new API({
      readBuffer,
      compileStreaming: async n => WebAssembly.compile(await readBuffer(n)),
      hostWrite() {},
    });
    await api.ready;
    api.memfs.sink = (fd, s) => {
      if (fd === 2) { errBuf += s; }
      else { outLen += s.length; if (outLen <= LIMIT) outBuf += s; }
    };
    api.memfs.addDirectory('include/c++/v1/bits');
    api.memfs.addFile('include/c++/v1/bits/stdc++.h', SHIM);
  })();
  return readyP;
}
const strip = s => s.replace(/\x1b\[[0-9;]*m/g, '');

async function compile(code) {
  await init();
  errBuf = ''; outBuf = ''; outLen = 0;
  const m = api.memfs;
  m.addFile('test.cc', code);
  try {
    const clang = await api.getModule('clang');
    await api.run(clang, 'clang', '-cc1', '-emit-obj', ...api.clangCommonArgs, '-std=c++17', '-O2', '-o', 'test.o', '-x', 'c++', 'test.cc');
  } catch (e) {
    return { ok: false, error: strip(errBuf) || String(e) };
  }
  try {
    await api.link('test.o', 'test.wasm');
  } catch (e) {
    return { ok: false, error: 'Ошибка линковки:\n' + strip(errBuf || String(e)) };
  }
  const bytes = m.getFileContents('test.wasm').slice();
  return { ok: true, wasm: bytes, warn: strip(errBuf) };
}

async function runWasm(wasm, stdin) {
  await init();
  errBuf = ''; outBuf = ''; outLen = 0;
  const m = api.memfs;
  m.setStdinStr(stdin);
  let ok = true, msg = '';
  try {
    const mod = await WebAssembly.compile(wasm);
    await api.run(mod, 'test.wasm');
  } catch (e) {
    if (e && e.code === 0) { /* exit 0 */ }
    else { ok = false; msg = (e && e.code !== undefined) ? 'код возврата ' + e.code : String((e && e.message) || e); }
  }
  return { ok, stdout: outBuf, stderr: errBuf, message: msg, truncated: outLen > LIMIT };
}

self.onmessage = async ev => {
  const d = ev.data;
  try {
    let res;
    if (d.op === 'init') { await init(); res = { ok: true }; }
    else if (d.op === 'compile') res = await compile(d.code);
    else if (d.op === 'run') res = await runWasm(d.wasm, d.stdin);
    self.postMessage({ id: d.id, res });
  } catch (e) {
    self.postMessage({ id: d.id, err: String((e && e.message) || e) });
  }
};
