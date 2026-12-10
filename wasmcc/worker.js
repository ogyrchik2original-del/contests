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


const STUBS = `
typedef unsigned __int128 u128;
static int isnan_(u128 x){ u128 e=(x>>112)&0x7fff; u128 m=x&(((u128)1<<112)-1); return e==0x7fff && m!=0; }
static int cmp_(long double a_, long double b_, int nanret){
  u128 a, b; __builtin_memcpy(&a,&a_,16); __builtin_memcpy(&b,&b_,16);
  if (isnan_(a)||isnan_(b)) return nanret;
  int sa=(int)(a>>127), sb=(int)(b>>127);
  u128 ma=a&~((u128)1<<127), mb=b&~((u128)1<<127);
  if (ma==0 && mb==0) return 0;
  if (sa!=sb) return sa? -1 : 1;
  if (ma==mb) return 0;
  int r = ma<mb ? -1 : 1;
  return sa ? -r : r;
}
extern "C" {
int __lttf2(long double a,long double b){return cmp_(a,b,1);}
int __letf2(long double a,long double b){return cmp_(a,b,1);}
int __gttf2(long double a,long double b){return cmp_(a,b,-1);}
int __getf2(long double a,long double b){return cmp_(a,b,-1);}
int __eqtf2(long double a,long double b){return cmp_(a,b,1);}
int __netf2(long double a,long double b){return cmp_(a,b,1);}
int __unordtf2(long double a,long double b){return isnan_(*(u128*)&a)||isnan_(*(u128*)&b);}
}
`;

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
    api.memfs.addFile('stubs.cc', STUBS);
    const clang = await api.getModule('clang');
    await api.run(clang, 'clang', '-cc1', '-emit-obj', ...api.clangCommonArgs, '-std=c++17', '-O1', '-o', 'stubs.o', '-x', 'c++', 'stubs.cc');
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
    const lld = await api.getModule('lld');
    const L = 'lib/wasm32-wasi';
    await api.run(lld, 'wasm-ld', '--no-threads', '--export-dynamic', '-z', 'stack-size=1048576', '-L' + L, L + '/crt1.o', 'test.o', 'stubs.o', '-lc', '-lc++', '-lc++abi', '-lcanvas', '-o', 'test.wasm');
  } catch (e) {
    return { ok: false, error: '[w3] Ошибка линковки:\n' + strip(errBuf || String(e)) };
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
