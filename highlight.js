'use strict';
/* Подсветка синтаксиса: C++ и Python. highlight(code, lang) -> HTML-строка */
const HL = (() => {
  const S = s => new Set(s.split(/\s+/).filter(Boolean));
  const CPP_KW = S('alignas alignof and asm break case catch class const constexpr continue default delete do else enum explicit export extern for friend goto if inline namespace new noexcept not operator or private protected public register return sizeof static struct switch template this throw try typedef typename union using virtual volatile while override final');
  const CPP_TY = S('int long short char bool float double void signed unsigned string vector pair map set multiset multimap unordered_map unordered_set deque queue stack priority_queue array bitset tuple size_t auto wchar_t vi vpii pii vvi vb vvpii mt19937 mt19937_64 istream ostream iterator');
  const CPP_CONST = S('true false nullptr NULL');
  const CPP_MAC = S('sz mp all pb pf ff ss UNIQ FOR INF eps pi alh ALH');
  const CPP_STD = S('cin cout cerr endl printf scanf puts getchar putchar sort reverse swap min max abs gcd lcm lower_bound upper_bound unique accumulate iota fill memset memcpy sqrt pow floor ceil acos sin cos tan atan2 log exp make_pair make_tuple tie get push_back pop_back emplace_back insert erase find count begin end size empty front back top push pop clear resize assign bitset to_string stoi stoll stod binary_search next_permutation prev_permutation max_element min_element nth_element rotate shuffle ios_base sync_with_stdio setprecision fixed numeric_limits move');
  const PY_KW = S('and as assert async await break class continue def del elif else except finally for from global if import in is lambda nonlocal not or pass raise return try while with yield self');
  const PY_CONST = S('True False None');
  const PY_BI = S('print input range len int str float list dict set tuple sorted sum min max abs enumerate zip map filter open reversed any all bool chr ord divmod pow round isinstance iter next bin hex oct');
  const CPP_RE = /(\/\/[^\n]*|\/\*[\s\S]*?(?:\*\/|$))|(^[ \t]*#[^\n]*)|("(?:[^"\\\n]|\\.)*"?|'(?:[^'\\\n]|\\.)*'?)|(\b0[xX][0-9a-fA-F]+|\b\d[\d']*(?:\.\d+)?(?:[eE][+-]?\d+)?[uUlLfF]*\b|\.\d+)|([A-Za-z_]\w*)|([()\[\]{}])|([-+*\/%=<>!&|^~?:;,.]+)/gm;
  const PY_RE = /(#[^\n]*)|([rRbBfFuU]{0,2}(?:"""[\s\S]*?(?:"""|$)|'''[\s\S]*?(?:'''|$)|"(?:[^"\\\n]|\\.)*"?|'(?:[^'\\\n]|\\.)*'?))|(@[A-Za-z_]\w*)|(\b0[xXbBoO][0-9a-fA-F_]+|\b\d[\d_]*(?:\.\d+)?(?:[eE][+-]?\d+)?j?\b|\.\d+)|([A-Za-z_]\w*)|([()\[\]{}])|([-+*\/%=<>!&|^~:;,.@]+)/g;
  const e = s => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  const sp = (c, t) => '<span class="tk-' + c + '">' + e(t) + '</span>';

  function run(code, lang) {
    const py = lang === 'py', re = py ? PY_RE : CPP_RE;
    re.lastIndex = 0;
    let out = '', last = 0, depth = 0, prev = '', prevSig = '', m;
    while ((m = re.exec(code))) {
      if (m.index > last) out += e(code.slice(last, m.index));
      last = re.lastIndex;
      const t = m[0];
      if (!t) { re.lastIndex++; continue; }
      let cls = null;
      if (m[1] !== undefined) cls = py ? 'c' : 'c';
      else if (py) {
        if (m[2] !== undefined) cls = 's';
        else if (m[3] !== undefined) cls = 'p';
        else if (m[4] !== undefined) cls = 'n';
        else if (m[5] !== undefined) cls = idClass(t, code, last, prevSig, true);
        else if (m[6] !== undefined) cls = bracket(t);
        else cls = 'o';
      } else {
        if (m[2] !== undefined) cls = 'p';
        else if (m[3] !== undefined) cls = 's';
        else if (m[4] !== undefined) cls = 'n';
        else if (m[5] !== undefined) cls = idClass(t, code, last, prevSig, false);
        else if (m[6] !== undefined) cls = bracket(t);
        else cls = 'o';
      }
      out += cls ? sp(cls, t) : e(t);
      if (cls !== 'c') prevSig = t;
    }
    if (last < code.length) out += e(code.slice(last));
    return out;

    function bracket(t) {
      if (t === '(' || t === '[' || t === '{') { const c = 'b' + (depth % 4); depth++; return c; }
      depth = Math.max(0, depth - 1); return 'b' + (depth % 4);
    }
  }
  function idClass(w, code, end, prevSig, py) {
    let k = end; while (k < code.length && (code[k] === ' ' || code[k] === '\t')) k++;
    const call = code[k] === '(';
    if (py) {
      if (PY_KW.has(w)) return 'k';
      if (PY_CONST.has(w)) return 'v';
      if (prevSig === 'def') return 'f';
      if (prevSig === 'class') return 't';
      if (prevSig === '.') return call ? 'f' : null;
      if (PY_BI.has(w) && call) return 'f';
      if (call) return 'f';
      return null;
    }
    if (CPP_KW.has(w)) return 'k';
    if (CPP_CONST.has(w)) return 'v';
    if (prevSig === 'struct' || prevSig === 'class' || prevSig === 'enum') return 't';
    if (CPP_TY.has(w)) return 't';
    if (CPP_MAC.has(w)) return 'm';
    if (prevSig === '.' || prevSig === '->') return call ? 'f' : (w === 'ff' || w === 'ss' ? 'm' : null);
    if (/^[A-Z][A-Z0-9_]+$/.test(w)) return 'm';
    if (CPP_STD.has(w)) return call || w === 'cin' || w === 'cout' || w === 'cerr' || w === 'endl' ? 'f' : null;
    if (call) return 'f';
    return null;
  }
  return run;
})();
function highlight(code, lang) { return HL(code, lang || 'cpp'); }
