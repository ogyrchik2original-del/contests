'use strict';
/* Ошибки компиляции по-человечески: строка кода, место и объяснение на русском. Понимает вывод gcc (онлайн) и clang (офлайн). */
const CE = (() => {
  const clean = s => String(s || '').replace(/\x1b\[[0-9;]*[A-Za-z]/g, '').replace(/\x1b\]8;;.*?(?:\x07|\x1b\\)/g, '').replace(/\r/g, '');
  const ty = s => s.replace(/std::(?:__1::|__2::|__cxx11::)?/g, '').replace(/\b__\d::/g, '').replace(/\b(?:class|struct) (?=\w)/g, '').replace(/__gnu_cxx::__normal_iterator<[^,<>]*, *(vector<[^<>]*(?:<[^<>]*>)?[^<>]*>) *>/g, '$1::iterator')
    .replace(/basic_string<char(?:, *char_traits<char>, *allocator<char> *)?>/g, 'string').replace(/, *allocator<[^<>]*(?:<[^<>]*>)?[^<>]*> *(?=>)/g, '')
    .replace(/long long int/g, 'long long').replace(/ \{aka .*?\}/g, '').replace(/ \(aka .*?\)/g, '').replace(/__wrap_iter<[^<>]*>/g, 'итератор').replace(/main\(\)::/g, '');
  const LIBS = 'Опечатка в имени, забыл объявить, или переменная живёт в другом блоке { }.';
  // [шаблон, объяснение, подсказка]
  const RULES = [
    [/^'(.+?)' was not declared in this scope/, m => 'Имя «' + m[1] + '» не объявлено', LIBS],
    [/^use of undeclared identifier '(.+?)'/, m => 'Имя «' + m[1] + '» не объявлено', LIBS],
    [/^unknown type name '(.+?)'|^'(.+?)' does not name a type/, m => 'Нет такого типа: «' + (m[1] || m[2]) + '»', 'Опечатка в типе, либо код стоит вне функции (проверь, не лишняя ли } выше).'],
    [/^no matching function for call to '([\w:]+).*?\((.*)\)'/, m => 'Функция ' + ty(m[1]) + ' не принимает такие аргументы: (' + ty(m[2]) + ')', 'Проверь, сколько аргументов попало внутрь скобок и какого они типа.'],
    [/^no matching function for call to '(.+?)'/, m => 'Функция ' + ty(m[1]) + ' не принимает такие аргументы', 'Проверь, сколько аргументов попало внутрь скобок и какого они типа.'],
    [/^too (few|many) arguments to function/, m => (m[1] === 'few' ? 'Мало' : 'Слишком много') + ' аргументов у функции', 'Сверь вызов с объявлением функции.'],
    [/^expected '?(.+?)'? before (.+?)(?: token)?$/, m => 'Перед ' + (m[2] === 'end of line' ? 'концом строки' : m[2].replace(/'/g, '«').replace(/«$/, '»')) + (m[1] === 'primary-expression' ? ' не хватает значения' : m[1] === 'unqualified-id' ? ' код не на своём месте' : ' ожидалось «' + m[1].replace(/' or '|' and '/g, '» или «') + '»'),
      m => m[1] === ';' ? 'Забыта точка с запятой.' : 'Обычно это лишняя или пропущенная скобка чуть раньше в этой же строке.'],
    [/^expected '(.+?)' after/, m => 'Пропущено «' + m[1] + '»', ''],
    [/^expected '(.+?)'(?: at end of input)?$/, m => 'Не хватает «' + m[1] + '»', 'Посчитай открывающие и закрывающие скобки.'],
    [/^expected expression/, () => 'Здесь должно быть значение или выражение', 'Обычно это лишняя или пропущенная скобка чуть раньше.'],
    [/^(?:expected declaration|expected unqualified-id|extraneous closing brace)/, () => 'Код стоит вне функции', 'Скорее всего, выше лишняя }.'],
    [/^no match for 'operator(.+?)'(?: \(operand types? (?:are|is) (.+)\))?/, m => 'Операция ' + m[1] + ' не работает с такими типами' + (m[2] ? ': ' + ty(m[2]).replace(/' and '/, ' и ').replace(/'/g, '') : ''), m => /^(<<|>>)/.test(m[1]) ? 'cin и cout работают с числами, символами и строками. Вектор или пару вводи и выводи по одному элементу.' : /^[<>]=?$/.test(m[1]) ? 'Если это своя структура (sort, set, map), ей нужен operator<.' : 'Проверь типы слева и справа.'],
    [/^invalid operands (?:of types|to binary expression) \(?'(.+?)' and '(.+?)'/, m => 'Между ' + ty(m[1]) + ' и ' + ty(m[2]) + ' такая операция невозможна', 'Проверь типы слева и справа. Для sort, set и map своей структуре нужен operator<.'],
    [/^no viable overloaded '(.+?)'/, m => 'Операция ' + m[1] + ' не работает с такими типами', 'Проверь типы слева и справа.'],
    [/^member reference base type '(.+?)' is not/, m => 'У переменной типа ' + ty(m[1]) + ' нет методов', 'Проверь, ту ли переменную ты взял.'],
    [/^(?:cannot convert|no viable conversion from|could not convert) '(.+?)'.*? to '(.+?)'/, m => 'Нельзя превратить ' + ty(m[1]) + ' в ' + ty(m[2]), ''],
    [/^conversion from '(.+?)' to non-scalar type '(.+?)'/, m => 'Нельзя превратить ' + ty(m[1]) + ' в ' + ty(m[2]), ''],
    [/^invalid conversion from '(.+?)' to '(.+?)'/, m => 'Нельзя превратить ' + ty(m[1]) + ' в ' + ty(m[2]), ''],
    [/^'(.+?)' has no member named '(.+?)'|^no member named '(.+?)' in '(.+?)'/, m => 'У ' + ty(m[1] || m[4]) + ' нет «' + (m[2] || m[3]) + '»', 'Проверь тип переменной и название метода.'],
    [/^request for member '(.+?)' in '(.+?)', which is of (?:non-class|pointer) type '(.+?)'/, m => '«' + m[2] + '» имеет тип ' + ty(m[3]) + ', у него нет «' + m[1] + '»', ''],
    [/^(?:redeclaration of|redefinition of|conflicting declaration) '(.+?)'/, m => 'Имя «' + ty(m[1]) + '» уже занято: объявлено второй раз', ''],
    [/^invalid types '(.+?)\[.*\]' for array subscript|^subscripted value is not/, m => 'Квадратные скобки стоят не у массива' + (m[1] ? ' (тип ' + ty(m[1]) + ')' : ''), 'Возможно, лишняя пара [ ].'],
    [/^reference to '(.+?)' is ambiguous/, m => 'Имя «' + m[1] + '» уже есть в стандартной библиотеке', 'Переименуй свою переменную или функцию.'],
    [/^call of overloaded '(.+?)' is ambiguous|^call to '(.+?)' is ambiguous/, m => 'Непонятно, какую версию ' + ty(m[1] || m[2]) + ' вызвать', 'Приведи аргументы к одному типу.'],
    [/^assignment of read-only|^cannot assign to/, () => 'Это значение нельзя менять', 'Оно объявлено как const.'],
    [/^lvalue required/, () => 'Слева от = должна стоять переменная', 'Для сравнения нужно ==.'],
    [/exceptions disabled/, () => 'Офлайн-компилятор не умеет try / catch / throw', 'Перепиши без исключений или проверь с интернетом.'],
    [/^missing terminating/, () => 'Не закрыта кавычка', ''],
  ];
  function explain(msg, near) {
    msg = msg.replace(/ \(aka '.*?'\)/g, '');
    for (const [re, t, h] of RULES) { const m = re.exec(msg); if (m) {
      let hint = typeof h === 'function' ? h(m) : h;
      if (/^no matching function/.test(msg)) {
        const fn = (/'?(?:std::)?(\w+)/.exec(msg.replace(/^no matching function for call to /, '')) || [])[1];
        const all = [...near.matchAll(/candidate expects (?:at (?:least|most) )?(\d+) arguments?, (\d+) provided|requires (?:at (?:least|most) )?(\d+) arguments?, but (\d+) (?:was|were) provided/g)].map(x => [+(x[1] || x[3]), +(x[2] || x[4])]);
        const low = Math.min(...all.map(x => x[0]));
        if (/^(max|min)$/.test(fn) && (/deduced conflicting|conflicting types/.test(near) || (all.length && all[0][1] === 2))) hint = 'У ' + fn + ' оба аргумента должны быть одного типа. С твоим #define int long long обычные числа остаются int: пиши ' + fn + '(a, 1ll).';
        else if (all.length && all[0][1] < low) hint = 'Нужно аргументов: ' + low + ', а внутри скобок оказалось ' + all[0][1] + '. Проверь, где закрывается скобка.';
      }
      let text = t(m); if (/^Нужно аргументов/.test(hint) || text.length > 110) text = text.replace(/: \(.*\)$/, '');
      return { text, hint };
    } }
    return { text: ty(msg), hint: '' };
  }
  function parse(raw, code) {
    const src = String(code || '').split('\n');
    const L = clean(raw).replace(/[‘’]/g, "'").split('\n'), out = [];
    const own = /^(?:<source>|.*?example\.cpp|test\.cc):(\d+):(\d+): /;
    for (let i = 0; i < L.length; i++) {
      const m = /^(.+?):(\d+):(\d+): (?:fatal )?error: (.+)$/.exec(L[i]);
      if (m) {
        let msg = m[4];               // clang переносит длинные сообщения: склеиваем до строки с кодом
        for (let q = i + 1; q < L.length && q < i + 6 && /^ {6}\S/.test(L[q]) && /^(?:test\.cc|\/?include\/)/.test(m[1]); q++) {
          if ((src[m[2] - 1] || '').includes(L[q].trim())) break; msg += ' ' + L[q].trim();
        }
        let j = i + 1; while (j < L.length && !/: (?:fatal )?error: /.test(L[j])) j++;
        const near = L.slice(i, j).join('\n'); let line = +m[2], col = +m[3], lib = false;
        if (/^no type named 'type' in|enable_if/.test(msg) && out.length) continue;      // эхо предыдущей ошибки
        if (!own.test(L[i])) {      // ошибка внутри библиотеки: ищем строку пользователя, из-за которой она возникла
          lib = true; line = 0; col = 0;
          let b = i - 1; while (b >= 0 && !/: (?:fatal )?error: /.test(L[b])) b--;
          const u = L.slice(b + 1, j).map(s => own.exec(s)).filter(Boolean).pop(); if (u) { line = +u[1]; col = +u[2]; }
        }
        out.push(Object.assign({ line, col, lib, clang: /^test\.cc/.test(m[1]) }, explain(msg, near)));
        continue;
      }
      const u = /undefined (?:reference to|symbol:) [`']?(.+?)'?$/.exec(L[i]);
      if (u) out.push({ line: 0, col: 0, text: u[1] === 'main' ? 'Нет функции main' : 'Функция ' + ty(u[1]) + ' объявлена, но её тела нет', hint: '' });
    }
    const seen = new Set();
    return out.filter(e => { const k = e.line + e.text; if (seen.has(k)) return false; seen.add(k); return true; });
  }
  // номер колонки компилятора -> индекс символа в строке
  function index(s, col, clang) {
    let w = 1, i = 0;
    for (; i < s.length && w < col; i++) w += s[i] === '\t' && !clang ? 8 - (w - 1) % 8 : clang ? new TextEncoder().encode(s[i]).length : 1;
    return i;
  }
  function html(raw, code) {
    const errs = parse(raw, code), src = String(code || '').split('\n'), full = clean(raw).trim();
    const more = '<details class="cefull"><summary>Полный текст компилятора</summary><pre>' + esc(full) + '</pre></details>';
    const head = '<span class="chip CE">CE</span> ошибка компиляции';
    if (!errs.length) return '<div class="ce">' + head + '<pre>' + esc(full) + '</pre></div>';
    const card = e => {
      let c = ''; const s = src[e.line - 1];
      if (e.line && s !== undefined) {
        let i = index(s, e.col, e.clang); if (s[i] === '(') while (i && /\w/.test(s[i - 1])) i--;
        const t = (/^(\w+|[^\w\s]+)/.exec(s.slice(i)) || [' '])[0], cut = s.length - s.trimStart().length;
        c = '<pre class="cesrc">' + esc(s.slice(Math.min(cut, i), i)) + '<mark>' + esc(t) + '</mark>' + esc(s.slice(i + t.length)) + '</pre>';
      }
      return '<div class="ceit">' + (e.line ? '<button class="celn" data-line="' + e.line + '" data-col="' + (s === undefined ? 0 : index(s, e.col, e.clang)) + '">строка ' + e.line + '</button> ' : '') + '<b>' + esc(e.text) + '</b>' + c + (e.hint ? '<div class="cehint">' + esc(e.hint) + '</div>' : '') + '</div>';
    };
    const rest = errs.length - 1;
    return '<div class="ce">' + head + card(errs[0]) + (rest > 0 ? '<details class="cefull"><summary>Ещё ошибок: ' + rest + ' (часто пропадают после исправления первой)</summary>' + errs.slice(1, 9).map(card).join('') + '</details>' : '') + more + '</div>';
  }
  return { html, parse, clean };
})();
