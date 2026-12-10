/* Офлайн-компилятор C++ (clang 8 в WebAssembly, проект binji/wasm-clang, Apache-2.0). Работает в воркере. */
self.importScripts('shared4.js');
const CACHE = 'vc-wasmcc-v1';
let api = null, readyP = null;
let outBuf = '', errBuf = '', outLen = 0;
const LIMIT = 8 * 1024 * 1024;

const STDCXX = [
  'algorithm','array','bitset','cassert','cctype','cfloat','chrono','climits','cmath','complex','cstdint','cstdio','cstdlib','cstring','ctime',
  'deque','forward_list','fstream','functional','iomanip','ios','iostream','iterator','limits','list','map','memory','numeric','optional','queue',
  'random','ratio','set','sstream','stack','string','string_view','tuple','type_traits','unordered_map','unordered_set','utility','valarray','variant','vector','span','bit','cinttypes','cwchar'
].map(h => '#include <' + h + '>').join('\n');
const SHIM = STDCXX + `
template<class A, class B> constexpr typename std::common_type<A, B>::type __vc_gcd(A a, B b) { typename std::common_type<A, B>::type x = a < 0 ? -a : a, y = b < 0 ? -b : b; while (y) { auto t = x % y; x = y; y = t; } return x; }
#define __gcd(a, b) __vc_gcd(a, b)
`;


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

static double q2d(long double q){ u128 x; __builtin_memcpy(&x,&q,16); int sg=(int)(x>>127); int e=(int)((x>>112)&0x7fff); u128 m=x&(((u128)1<<112)-1); double r;
  if(e==0x7fff){ r = m? __builtin_nan("") : __builtin_inf(); }
  else if(e==0) r=0;
  else { int ex=e-16383; if(ex>1023) r=__builtin_inf(); else if(ex<-1022) r=0; else { unsigned long long bits=((unsigned long long)(ex+1023)<<52)|(unsigned long long)(m>>60); __builtin_memcpy(&r,&bits,8);} }
  return sg? -r : r; }
static long double d2q(double d){ unsigned long long b; __builtin_memcpy(&b,&d,8); int sg=(int)(b>>63); int e=(int)((b>>52)&0x7ff); unsigned long long m=b&((1ULL<<52)-1); u128 x;
  if(e==0x7ff) x=((u128)0x7fff<<112)|((u128)m<<60); else if(e==0) x=0; else x=((u128)(e-1023+16383)<<112)|((u128)m<<60);
  x|=((u128)sg)<<127; long double q; __builtin_memcpy(&q,&x,16); return q; }
extern "C" {
long double __addtf3(long double a,long double b){return d2q(q2d(a)+q2d(b));}
long double __subtf3(long double a,long double b){return d2q(q2d(a)-q2d(b));}
long double __multf3(long double a,long double b){return d2q(q2d(a)*q2d(b));}
long double __divtf3(long double a,long double b){return d2q(q2d(a)/q2d(b));}
double __trunctfdf2(long double a){return q2d(a);}
float __trunctfsf2(long double a){return (float)q2d(a);}
long double __extenddftf2(double a){return d2q(a);}
long double __extendsftf2(float a){return d2q((double)a);}
long double __floatsitf(int a){return d2q((double)a);}
long double __floatunsitf(unsigned a){return d2q((double)a);}
long double __floatditf(long long a){return d2q((double)a);}
long double __floatunditf(unsigned long long a){return d2q((double)a);}
int __fixtfsi(long double a){return (int)q2d(a);}
unsigned __fixunstfsi(long double a){return (unsigned)q2d(a);}
long long __fixtfdi(long double a){return (long long)q2d(a);}
unsigned long long __fixunstfdi(long double a){return (unsigned long long)q2d(a);}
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
    await api.run(lld, 'wasm-ld', '--no-threads', '--export-dynamic', '-z', 'stack-size=1048576', '-L' + L, L + '/crt1.o', 'test.o', 'stubs.o', '-lc-printscan-long-double', '-lc', '-lc++', '-lc++abi', '-lcanvas', '-o', 'test.wasm');
  } catch (e) {
    return { ok: false, error: '[w4] Ошибка линковки:\n' + strip(errBuf || String(e)) };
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
