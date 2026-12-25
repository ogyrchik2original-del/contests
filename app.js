'use strict';
/* ================= состояние и навигация ================= */
const app = document.getElementById('app');
const S = { tab:'home', csec:'olymp', ctag:'', cid:null, ct:'tasks', pid:null, sub:'stmt', mid:null, lang:'cpp',
            contests:[], catalog:null, matIdx:null, timerId:null, editor:null, sbEditor:null, lastCheck:null };

const IC = {
  home:'<path d="M3 11l9-8 9 8"/><path d="M5 10v10h14V10"/>',
  trophy:'<path d="M8 21h8M12 17v4M7 4h10v5a5 5 0 0 1-10 0V4z"/><path d="M17 5h3v2a3 3 0 0 1-3 3M7 5H4v2a3 3 0 0 0 3 3"/>',
  book:'<path d="M4 4h6a3 3 0 0 1 3 3v13a2 2 0 0 0-2-2H4zM20 4h-6a3 3 0 0 0-3 3v13a2 2 0 0 1 2-2h7z"/>',
  code:'<path d="M8 8l-5 4 5 4M16 8l5 4-5 4M14 5l-4 14"/>',
  user:'<circle cx="12" cy="8" r="4"/><path d="M4 21a8 8 0 0 1 16 0"/>',
  school:'<path d="M2 9l10-5 10 5-10 5z"/><path d="M6 11v5c0 1.5 3 3 6 3s6-1.5 6-3v-5M22 9v6"/>',
  dl:'<path d="M12 3v12M7 11l5 5 5-5M4 21h16"/>'
};
const ico = n => '<svg viewBox="0 0 24 24">' + IC[n] + '</svg>';
const NAV = [['home','Главная','home'],['contests','Контесты','trophy'],['materials','Теория','book'],['school','Школьное','school'],['sandbox','Песочница','code'],['profile','Профиль','user']];

function snap(){ return {tab:S.tab, csec:S.csec, cid:S.cid, ct:S.ct, pid:S.pid, mid:S.mid}; }
function go(patch, replace){
  Object.assign(S, patch);
  const st = snap();
  if (replace) history.replaceState(st, ''); else history.pushState(st, '');
  render();
}
window.addEventListener('popstate', e => {
  if (e.state) Object.assign(S, e.state); else Object.assign(S, {tab:'home', cid:null, mid:null});
  render();
});

/* ================= настройки и данные ================= */
const THEMES = [['light','Светлая','#4f6df5',0],['dark','Тёмная','#7b92ff',1],['newyear','Новогодняя','#ff6b6b',1],['forest','Лес','#15803d',0],['sunset','Закат','#ea580c',0],['space','Космос','#22d3ee',1]];
const settings = () => ({ theme:LS.get('vc.theme','light'), fs:LS.get('vc.fs',14), prefix:LS.get('vc.prefix',DEFAULT_PREFIX), name:LS.get('vc.name',''), fx:LS.get('vc.fx','on') });
function applySettings(){
  const st = settings();
  const th = THEMES.find(t => t[0] === st.theme) || THEMES[0];
  document.documentElement.dataset.theme = th[0];
  document.documentElement.dataset.mode = th[3] ? 'dark' : 'light';
  document.documentElement.style.setProperty('--fs', st.fs + 'px');
  document.documentElement.dataset.fx = st.fx === 'off' ? 'off' : 'on';
  const m = document.querySelector('meta[name=theme-color]'); if (m) m.content = th[0] === 'dark' ? '#4a3fb5' : th[2];
}
const ck = (c,k) => 'vc.' + c.id + '.' + k;
const contest = () => S.contests.find(c => c.id === S.cid);
const subs = c => LS.get(ck(c,'subs'), []);
const results = c => LS.get(ck(c,'results'), null);
const startTs = c => LS.get(ck(c,'start'), 0) || null;
const endTs = c => { const e = LS.get(ck(c,'end'), 0), s = startTs(c); return e && s && e >= s ? e : null; };   // 0 = нет (стирание тоже синхронизируется)
const localRes = c => LS.get(ck(c,'local'), {});
const today = () => { const d = new Date(); return d.getFullYear()+'-'+pad(d.getMonth()+1)+'-'+pad(d.getDate()); };
function mark(){ const d = LS.get('vc.days', []); const t = today(); if (d[d.length-1] !== t) { d.push(t); LS.set('vc.days', d.slice(-400)); } }
function streak(){
  const days = new Set(LS.get('vc.days', [])); let n = 0; const d = new Date();
  if (!days.has(today())) d.setDate(d.getDate() - 1);
  while (days.has(d.getFullYear()+'-'+pad(d.getMonth()+1)+'-'+pad(d.getDate()))) { n++; d.setDate(d.getDate() - 1); }
  return n;
}
function solvedCount(){
  let n = 0;
  S.contests.forEach(c => { const lr = localRes(c);
    c.problems.forEach(p => { const x = lr[p.id]; if (x && x.verdicts.length && x.verdicts.every(v => v === 'OK') && !x.stopped) n++; }); });
  return n;
}
const PURGE = ['demo', 'train-1'];
async function loadContests(){
  let list = await DB.all();
  if (!LS.get('vc.purged2', false)) {
    for (const id of PURGE) if (list.some(c => c.id === id)) {
      await DB.del(id);
      ['subs','results','start','end','local','lang'].forEach(k => LS.del('vc.' + id + '.' + k));
    }
    LS.set('vc.purged2', true); list = await DB.all();
  }
  list = list.filter(c => !PURGE.includes(c.id));
  list.sort((a,b) => (a.section === 'olymp' ? 0 : 1) - (b.section === 'olymp' ? 0 : 1) || (a.num || 0) - (b.num || 0) || String(a.title).localeCompare(String(b.title)));
  S.contests = list;
}
function validatePack(p){
  if (!p || typeof p !== 'object') throw new Error('Файл не похож на контест');
  if (!p.id || !p.title) throw new Error('Нет полей id и title');
  if (!Array.isArray(p.problems) || !p.problems.length) throw new Error('Нет списка задач problems');
  p.problems.forEach(q => { if (!q.id || !q.title) throw new Error('У каждой задачи нужны id и title'); });
}
async function importFile(file){
  try {
    const data = JSON.parse(await file.text());
    if (data.results && data.contest) {
      const c = S.contests.find(x => x.id === data.contest);
      if (!c) throw new Error('Контест ' + data.contest + ' не найден в приложении');
      LS.set(ck(c,'results'), data); toast('Результаты загружены'); go({tab:'contests', cid:c.id, ct:'results'}); return;
    }
    validatePack(data); await DB.put(data); await loadContests(); toast('Контест добавлен: ' + data.title); render();
  } catch (e) { toast('Ошибка: ' + e.message); }
}
async function fetchJSON(url){
  const r = await fetch(url, {cache:'no-cache'}); if (!r.ok) throw new Error(url + ' ' + r.status); return r.json();
}
async function loadCatalog(){
  try { S.catalog = await fetchJSON('catalog.json'); LS.set('vc.catalog', S.catalog); }
  catch (e) { S.catalog = LS.get('vc.catalog', null); S.catalogErr = !S.catalog; }
}
const MATS = { materials:{ url:'materials/index.json', key:'matIdx', ls:'vc.matIdx', title:'Теория',
    hello:'Выбери тему в списке слева. Всё, что ты открыл один раз, потом читается без интернета.' },
  school:{ url:'school/index.json', key:'schIdx', ls:'vc.schIdx', title:'Школьное',
    hello:'Школьные предметы: физика к региональному этапу и литература. Выбери раздел слева. Открытое один раз потом читается без интернета.' } };
async function loadMatIdx(){
  const T = MATS[S.tab] || MATS.materials;
  try { S[T.key] = await fetchJSON(T.url); LS.set(T.ls, S[T.key]); }
  catch (e) { S[T.key] = LS.get(T.ls, null); }
}

/* ================= каркас ================= */
function bar(title, opts){
  opts = opts || {};
  return '<div class="appbar">' + (opts.back ? '<button data-act="back">← Назад</button>' : '<div class="logo">&lt;/&gt;</div>') +
    '<h1>' + esc(title) + '</h1>' + (opts.extra || '') + '</div>';
}
function shell(title, body, opts){
  opts = opts || {};
  app.className = opts.nonav ? 'nonav' : '';
  app.innerHTML = bar(title, opts) + '<div class="main" id="main">' + body + '</div>' +
    (opts.nonav ? '' : '<nav class="bnav">' + NAV.map(n => '<button data-nav="' + n[0] + '" class="' + (S.tab === n[0] ? 'on' : '') + '">' + ico(n[2]) + '<span>' + n[1] + '</span></button>').join('') + '</nav>');
}
function render(){
  clearInterval(S.timerId); S.editor = null; S.sbEditor = null;
  applySettings();
  if (S.tab === 'contests' && S.cid) return renderContest();
  ({ home:renderHome, contests:renderContests, materials:renderMaterials, school:renderMaterials, sandbox:renderSandbox, profile:renderProfile }[S.tab] || renderHome)();
}
document.addEventListener('click', e => {
  const n = e.target.closest('[data-nav]');
  if (n) { go({tab:n.dataset.nav, cid:null, mid:null}); return; }
  const b = e.target.closest('[data-act="back"]');
  if (b) { if (history.length > 1) history.back(); else go({cid:null, mid:null}, true); }
});

/* ================= главная ================= */
const TIPS = [
  'Перед отправкой проверь: массивы хватает по размеру, а ответ помещается в int (у тебя это long long).',
  'Если задача про отрезки и запросы — сначала подумай про префиксные суммы, потом про дерево отрезков.',
  'Тест на минимальных данных (n = 1) ловит половину багов. Прогоняй его всегда.',
  'Граф с неотрицательными весами — Дейкстра. Веса только 0..k — 0-k BFS. Есть отрицательные — Форд—Беллман.',
  'Читаешь ограничения: n ≤ 10^5 значит нужно O(n log n), n ≤ 3000 допускает O(n²).',
  'Забыл обнулить массив между тестами — классика. Используй векторы внутри цикла по тестам.',
  'Не знаешь, с чего начать — напиши перебор. Он нужен и для проверки, и для частичных баллов.',
  'DSU со сжатием путей и объединением по размеру работает почти за O(1) на операцию.',
  'Бинарный поиск по ответу работает, когда «если можно за x, то можно и за x+1».',
  'Перед ДП ответь на три вопроса: что такое состояние, как переходить, с чего начинать.'
];
/* ===== скачать всё для офлайна: теория, школьное, контесты каталога ===== */
async function downloadEverything(setText){
  const r = { mat:0, sch:0, con:0, fail:0, skip:0 };
  const cached = async f => { try { return !!(window.caches && await caches.match(f)); } catch (e) { return false; } };
  const files = [];
  for (const k of ['materials', 'school']) {
    try { const idx = await fetchJSON(MATS[k].url); LS.set(MATS[k].ls, idx); S[MATS[k].key] = idx; idx.groups.forEach(g => g.items.forEach(i => files.push([k, i.file]))); }
    catch (e) { r.fail++; }
  }
  await loadCatalog();
  const have = id => S.contests.find(c => c.id === id);
  const pend = S.catalog ? S.catalog.contests.filter(x => { const h = have(x.id); return !h || (h.version || 1) < x.version; }) : [];
  const total = files.length + pend.length; let n = 0;
  for (const [k, f] of files) {
    setText('Скачиваю ' + (++n) + ' из ' + total + '…');
    if (await cached(f)) { r.skip++; continue; }
    try { const resp = await fetch(f, { cache:'no-cache' }); if (!resp.ok) throw new Error(resp.status); await resp.text(); r[k === 'school' ? 'sch' : 'mat']++; }
    catch (e) { r.fail++; }
  }
  for (const c of pend) {
    setText('Скачиваю ' + (++n) + ' из ' + total + ': ' + c.title + '…');
    try { const pack = await fetchJSON(c.file); validatePack(pack); Object.assign(pack, { version:c.version, section:c.section, tags:c.tags, level:c.level, num:c.num }); await DB.put(pack); r.con++; }
    catch (e) { r.fail++; }
  }
  await loadContests();
  return r;
}
/* ===== живые детали: конфетти, счётчики, прогресс чтения ===== */
const reduceMotion = () => window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;
function celebrate(){
  if (reduceMotion() || settings().fx === 'off') return;
  const cv = document.createElement('canvas'); cv.style.cssText = 'position:fixed;inset:0;width:100%;height:100%;pointer-events:none;z-index:200';
  const W = cv.width = innerWidth, Hh = cv.height = innerHeight; document.body.appendChild(cv);
  const g = cv.getContext('2d'), cs = getComputedStyle(document.documentElement);
  const cols = [cs.getPropertyValue('--accent'), cs.getPropertyValue('--accent2'), '#fbbf24', '#34d399', '#f472b6', '#60a5fa'].map(c => c.trim() || '#4f6df5');
  const P = Array.from({ length:140 }, () => ({ x:W / 2 + (Math.random() - .5) * 60, y:Hh * .65, vx:(Math.random() - .5) * 13, vy:-6 - Math.random() * 11, r:3 + Math.random() * 4, c:cols[Math.random() * cols.length | 0], a:Math.random() * 6.28, w:(Math.random() - .5) * .4 }));
  const t0 = performance.now();
  (function step(now){
    const t = now - t0; g.clearRect(0, 0, W, Hh);
    P.forEach(p => { p.vy += .32; p.vx *= .99; p.x += p.vx; p.y += p.vy; p.a += p.w; g.save(); g.globalAlpha = Math.max(0, 1 - t / 2300); g.translate(p.x, p.y); g.rotate(p.a); g.fillStyle = p.c; g.fillRect(-p.r, -p.r / 2, p.r * 2, p.r); g.restore(); });
    if (t < 2300) requestAnimationFrame(step); else cv.remove();
  })(t0);
}
function countUp(root){
  if (reduceMotion() || settings().fx === 'off') return;
  root.querySelectorAll('.num').forEach(el => {
    const to = +el.textContent; if (!(to > 0)) return;
    const t0 = performance.now(), D = 700;
    (function tick(now){ const k = Math.min(1, (now - t0) / D); el.textContent = Math.round(to * (1 - Math.pow(1 - k, 3))); if (k < 1 && el.isConnected) requestAnimationFrame(tick); else el.textContent = to; })(t0);
  });
}
function readProgress(){
  const sc = document.querySelector('.mt-body'), rd = document.querySelector('#rd'); if (!sc || !rd) return;
  let bar = document.querySelector('#rprog'); if (!bar) { bar = document.createElement('div'); bar.id = 'rprog'; bar.innerHTML = '<i></i>'; sc.prepend(bar); }
  const upd = () => { if (!bar.isConnected) return; const k = sc.scrollHeight - sc.clientHeight; bar.firstChild.style.width = (k > 0 ? Math.min(100, sc.scrollTop / k * 100) : 0) + '%'; };
  sc.onscroll = upd; upd();
}
function renderHome(){
  const st = settings(), hr = new Date().getHours();
  const hello = hr < 5 ? 'Доброй ночи' : hr < 12 ? 'Доброе утро' : hr < 18 ? 'Добрый день' : 'Добрый вечер';
  const tip = TIPS[Math.floor(Date.now() / 864e5) % TIPS.length];
  const allSubs = [];
  S.contests.forEach(c => subs(c).forEach(s => allSubs.push({c, s})));
  allSubs.sort((a,b) => b.s.t - a.s.t);
  const recent = allSubs.slice(0, 5);
  const lastC = S.contests.map(c => ({c, t:Math.max(0, ...subs(c).map(s => s.t))})).sort((a,b) => b.t - a.t)[0];
  const nContests = S.contests.length;
  const online = navigator.onLine;
  shell('Контесты', '<div class="page">' +
    '<div class="scene" aria-hidden="true"></div><div class="hero"><div class="hello">' + hello + (st.name ? ', ' + esc(st.name) : '') + '!</div>' +
    '<div class="sub">Готовься к олимпиадам по-настоящему: условия как на этапах ВсОШ, умный редактор, проверка на тестах и теория в одном месте.</div>' +
    '<button class="cta" data-go="' + (lastC && lastC.t ? 'resume' : 'contests') + '">' + (lastC && lastC.t ? 'Продолжить: ' + esc(lastC.c.title) : 'Выбрать контест') + '</button></div>' +
    '<div class="stats"><div class="stat"><b>' + (streak() > 0 ? '<span class="flame">🔥</span>' : '') + '<span class="num">' + streak() + '</span></b><span>дней подряд</span></div><div class="stat"><b><span class="num">' + solvedCount() + '</span></b><span>задач решено на все тесты</span></div>' +
    '<div class="stat"><b><span class="num">' + allSubs.length + '</span></b><span>посылок сохранено</span></div><div class="stat"><b><span class="num">' + nContests + '</span></b><span>контестов на устройстве</span></div></div>' +
    '<div class="card tip"><div class="ico">💡</div><div><b>Совет дня</b><div class="muted">' + esc(tip) + '</div></div></div>' +
    '<div class="sec">Разделы</div><div class="tiles">' +
    tile('contests','trophy','Контесты','Свои и из каталога, с таймером и проверкой') +
    tile('materials','book','Теория и шпаргалки','Конспекты к зачётам, частые ошибки, выбор структуры') +
    tile('school','school','Школьное','Физика к региону, литература: краткие содержания') +
    tile('sandbox','code','Песочница','Быстро запусти C++ или Python на своих данных') +
    tile('profile','user','Профиль','Имя, тема, префикс, резервная копия') + '</div>' +
    '<div class="card" style="margin-top:12px"><div class="row" style="align-items:center;gap:12px;flex-wrap:wrap"><button class="primary" id="dlEverything">⬇ Скачать всё для офлайна</button><span class="muted" id="dlEvSt" style="flex:1;min-width:160px">Теория, школьное и контесты из каталога. Уже скачанное пропускается.</span></div></div>' +
    '<div class="sec">Последние посылки</div><div class="card list">' +
    (recent.length ? recent.map(x => '<div class="it"><div class="grow"><b>' + esc(x.c.title) + '</b><div class="muted">задача ' + esc(x.s.pid) + ' · посылка №' + x.s.n + ' · ' + new Date(x.s.t).toLocaleString('ru-RU') + '</div></div>' +
      (x.s.local ? '<span class="badge' + (x.s.local.every(v => v === 'OK') ? ' ok' : '') + '">' + x.s.local.filter(v => v === 'OK').length + '/' + x.s.local.length + '</span>' : '') + '</div>').join('') : '<div class="empty">Пока пусто. Открой контест и реши первую задачу.</div>') + '</div>' +
    '<p class="muted" style="font-size:13px;margin-top:16px"><span class="badge' + (online ? ' ok' : '') + '">' + (online ? 'онлайн' : 'офлайн') + '</span> Приложение работает без интернета. Онлайн нужен только для проверки C++ и первой загрузки Python.</p></div>');
  countUp(app);
  const dlb = app.querySelector('#dlEverything');
  if (dlb) dlb.onclick = async () => {
    const st = app.querySelector('#dlEvSt'); dlb.disabled = true;
    try {
      const r = await downloadEverything(t => { st.textContent = t; });
      const parts = [];
      if (r.mat) parts.push('теория: ' + r.mat); if (r.sch) parts.push('школьное: ' + r.sch); if (r.con) parts.push('контестов: ' + r.con);
      st.textContent = (parts.length ? 'Скачано — ' + parts.join(', ') + '. ' : 'Новых файлов нет. ') + (r.skip ? 'Уже было: ' + r.skip + '. ' : '') + (r.fail ? 'Не удалось: ' + r.fail + '. Проверь интернет и нажми ещё раз.' : 'Теперь всё работает без интернета.');
    } catch (e) { st.textContent = 'Не получилось. Проверь интернет и повтори.'; }
    dlb.disabled = false;
  };
  app.querySelector('.main').addEventListener('click', e => {
    const t = e.target.closest('[data-go]'); if (!t) return;
    if (t.dataset.go === 'resume') go({tab:'contests', cid:lastC.c.id, ct:'tasks', pid:null});
    else go({tab:t.dataset.go, cid:null, mid:null});
  });
}
function tile(go_, ic, t, d){ return '<button class="tile" data-go="' + go_ + '"><div class="t-ico">' + ico(ic) + '</div><b>' + t + '</b><span>' + d + '</span></button>'; }

/* ================= контесты: список и каталог ================= */
const SECS = [['olymp','Олимпиадные'],['prac','Практика'],['my','Мои файлы']];
const TAGC = { 'Муницип':'t-m', 'Регион':'t-r', 'Тренировка':'t-p' };
function entries(){
  const have = id => S.contests.find(c => c.id === id);
  const list = [];
  const seen = new Set();
  if (S.catalog && S.catalog.contests) S.catalog.contests.forEach(x => { seen.add(x.id); list.push({ ...x, have:have(x.id) }); });
  S.contests.forEach(c => { if (!seen.has(c.id)) list.push({ id:c.id, title:c.title, desc:c.desc, section:c.section || 'my', tags:c.tags || [], level:c.level || 0, num:c.num || 0, problems:c.problems.length, duration:c.duration, version:c.version || 1, have:c, local:!!S.catalog && !S.catalog.contests.some(x => x.id === c.id) }); });
  return list;
}
function levelDots(n){ n = n || 0; return n ? '<span class="lvl" title="Сложность">' + '●'.repeat(n) + '<i>' + '●'.repeat(5 - n) + '</i></span>' : ''; }
/* ---- умный поиск по контестам: темы, словоформы, синонимы, «проще/сложнее» ---- */
const SQ_EXTRA = { 'train-graph':'графы граф', 'train-fl':'графы граф потоки паросочетания', 'train-tr':'деревья дерево графы', 'train-st':'строки строка', 'train-m':'математика', 'train-ds':'структуры данных', 'train-dp':'динамика дп динамическое программирование', 'olymp':'олимпиадный олимпиадные' };
const SQ_EXP = [
  [['граф'], ['bfs','dfs','дейкстр','кратчайш','остов','мост','сочленен','тополог','связност','паросоч','поток','двудольн']],
  [['дп','динамик'], ['дп','динамик','рюкзак','подмножеств','маск']],
  [['бинпоиск','бинарн','двоичн'], ['бинпоиск','бинарн']],
  [['математик','мат'], ['комбинатор','матриц','фурье','гранди','решето','остатк','модул']],
  [['структур'], ['фенвик','отрезк','снм','стек','дек','куч','sparse','bitset','декарт','set','map']],
  [['строк'], ['манакер','хэш','палиндром','суффикс','ахо','подстрок','бор']],
  [['дерев'], ['lca','эйлеров','hld','центроид','rerooting','поддерев']],
  [['поток'], ['паросоч','диниц','куна','mincost']],
];
const SQ_EASY = /^(проще|легче|легк|простенк|разминк|новичк|начальн)/, SQ_HARD = /^(сложн|трудн|тяжел|посложн)/;
const sqNorm = s => String(s || '').toLowerCase().replace(/ё/g, 'е');
const sqWords = s => sqNorm(s).split(/[^a-zа-я0-9]+/).filter(Boolean);
const sqStem = w => w.length <= 4 ? w : w.slice(0, Math.max(4, w.length - 2));
const sqHit = (words, pre) => words.some(h => pre.some(p => p.length <= 3 ? h === p : h.startsWith(p)));
function searchContests(list, q){
  const toks = sqWords(q); if (!toks.length) return { rows:list.map(x => ({ x, sc:0 })), order:'' };
  let order = ''; const need = [];
  toks.forEach(t => { if (SQ_EASY.test(t)) order = 'easy'; else if (SQ_HARD.test(t)) order = 'hard'; else need.push(t); });
  const fields = x => {
    const key = Object.keys(SQ_EXTRA).find(k => x.id.startsWith(k));
    return { E: sqWords(key ? SQ_EXTRA[key] : ''), A: sqWords((x.title || '') + ' ' + (x.tags || []).join(' ')), B: sqWords(x.desc || '') };
  };
  const rows = [];
  list.forEach(x => {
    const f = fields(x); let sum = 0, ok = true;
    for (const t of need) {
      const st = sqStem(t), exp = [];
      SQ_EXP.forEach(g => { if (g[0].some(k => st.startsWith(k) || k.startsWith(st) && st.length >= 4)) exp.push(...g[1]); });
      const d = sqHit(f.E, [st]) ? 4 : sqHit(f.A, [st]) ? 3 : sqHit(f.B, [st]) ? 2 : 0;
      const e = exp.length ? (sqHit(f.A, exp) ? 1.8 : sqHit(f.B, exp) ? 1.2 : 0) : 0;
      const v = Math.max(d, e); if (!v) { ok = false; break; } sum += v;
    }
    if (ok) rows.push({ x, sc:sum });
  });
  const tier = v => need.length && v.sc < need.length * 3 ? 1 : 0;
  rows.sort((a, b) => order === 'easy' ? tier(a) - tier(b) || (a.x.level || 0) - (b.x.level || 0) || b.sc - a.sc : order === 'hard' ? tier(a) - tier(b) || (b.x.level || 0) - (a.x.level || 0) || b.sc - a.sc : b.sc - a.sc || (a.x.level || 0) - (b.x.level || 0) || (a.x.num || 0) - (b.x.num || 0));
  return { rows, order };
}
const SQ_CHIPS = ['Графы','Деревья','ДП','Структуры данных','Строки','Потоки','Математика'];
async function renderContests(){
  shell('Контесты', '<div class="page"><div class="row" style="margin-bottom:12px"><div class="seg" id="sg">' + SECS.map(x => '<button data-c="' + x[0] + '" class="' + (S.csec === x[0] ? 'on' : '') + '">' + x[1] + '</button>').join('') + '</div></div><div id="tg"></div><div id="cl"><div class="empty">Загружаю…</div></div></div>');
  const main = app.querySelector('#main');
  main.onclick = e => { const c = e.target.closest('[data-c]'); if (c) { S.csec = c.dataset.c; S.q = ''; renderContests(); } };
  if (!S.catalog) await loadCatalog();
  if (S.tab !== 'contests' || S.cid) return;
  const all = entries().filter(x => S.csec === 'my' ? (x.local || x.section === 'my') : x.section === S.csec && !x.local);
  const tg = main.querySelector('#tg');
  const hasQ = S.csec !== 'olymp';
  tg.innerHTML = !hasQ ? '' : '<input id="qs" type="search" placeholder="Найти по теме: графы, ДП, строки, математика проще…" value="' + esc(S.q || '') + '" style="width:100%;margin:0 0 8px">' +
    '<div class="row" id="qc" style="flex-wrap:wrap;gap:6px;margin:0 0 14px">' + SQ_CHIPS.map(t => '<button class="ghost" data-q="' + esc(t) + '" style="padding:4px 10px;font-size:13px">' + esc(t) + '</button>').join('') + '</div>';
  const applyQ = () => {
    const nm = main.querySelector('#norm'), rs = main.querySelector('#res'); if (!hasQ || !nm || !rs) return;
    const q = (S.q || '').trim(); nm.style.display = q ? 'none' : ''; rs.style.display = q ? '' : 'none'; if (!q) return;
    const r = searchContests(entries().filter(x => x.section !== 'olymp'), q);
    rs.innerHTML = '<div class="muted" style="margin-bottom:10px">Найдено: ' + r.rows.length + ' (тренировки и мои файлы)' + (r.order === 'easy' ? ' · сначала простые' : r.order === 'hard' ? ' · сначала сложные' : '') + '</div>' +
      (r.rows.length ? '<div class="cards">' + r.rows.map(v => cardHTML(v.x)).join('') + '</div>' : '<div class="empty">Ничего не нашлось. Попробуй: графы, деревья, ДП, строки, математика. Можно добавить «проще» или «сложнее».</div>');
  };
  const qi = tg.querySelector('#qs');
  if (qi) { qi.oninput = () => { S.q = qi.value; applyQ(); }; tg.querySelector('#qc').onclick = e => { const b = e.target.closest('[data-q]'); if (b) { S.q = b.dataset.q; qi.value = S.q; applyQ(); } }; }
  const host = main.querySelector('#cl');
  const items = all.slice().sort((a,b) => (a.num || 0) - (b.num || 0));
  const pend = items.filter(x => { const h = x.have; return S.csec !== 'my' && (!h || (h.version || 1) < x.version); });
  host.innerHTML = '<div id="norm">' + (pend.length ? '<div class="row" style="margin-bottom:12px"><button class="primary" data-dlall>⬇ Скачать все (' + pend.length + ')</button><span class="muted" id="dlst"></span></div>' : '') + (S.csec === 'my' ? '<div class="row" style="margin-bottom:12px"><button data-imp>Загрузить файл контеста (.json)</button><input type="file" id="fi" accept=".json,application/json" style="display:none"></div>' : '') +
    '<div class="cards">' + items.map(cardHTML).join('') + '</div>' +
    (items.length ? '' : '<div class="empty">' + (S.csec === 'my' ? 'Здесь появятся контесты, загруженные файлом.' : S.catalog ? 'Здесь пока пусто.' : 'Каталог недоступен. Нужен интернет при первом открытии. Скачанные контесты работают без сети.') + '</div>') + '</div><div id="res" style="display:none"></div>';
  applyQ();
  const fi = host.querySelector('#fi');
  if (fi) fi.addEventListener('change', () => { if (fi.files[0]) importFile(fi.files[0]); fi.value = ''; });
  host.onclick = async e => {
    if (e.target.closest('[data-imp]')) { fi.click(); return; }
    const da = e.target.closest('[data-dlall]');
    if (da) {
      da.disabled = true; const st = host.querySelector('#dlst'); let done = 0, fail = 0;
      for (const x of pend) {
        st.textContent = 'Скачиваю ' + (done + fail + 1) + ' из ' + pend.length + ': ' + x.title + '…';
        try {
          const pack = await fetchJSON(S.catalog.contests.find(y => y.id === x.id).file); validatePack(pack);
          const c = S.catalog.contests.find(y => y.id === x.id);
          Object.assign(pack, { version:c.version, section:c.section, tags:c.tags, level:c.level, num:c.num });
          await DB.put(pack); done++;
        } catch (err) { fail++; }
      }
      await loadContests(); toast(fail ? 'Скачано ' + done + ', не удалось ' + fail + '. Проверь интернет и повтори.' : 'Скачано: ' + done); renderContests(); return;
    }
    const o = e.target.closest('[data-open]'), d = e.target.closest('[data-del]'), dl = e.target.closest('[data-dl]');
    if (o) go({cid:o.dataset.open, ct:'tasks', pid:null});
    if (d) {
      const c = S.contests.find(x => x.id === d.dataset.del);
      if (!confirm('Удалить «' + c.title + '» с этого устройства вместе с посылками?')) return;
      await DB.del(c.id); ['subs','results','start','end','local'].forEach(k => LS.del(ck(c,k)));
      await loadContests(); renderContests();
    }
    if (dl) {
      const x = S.catalog.contests.find(y => y.id === dl.dataset.dl);
      dl.disabled = true; dl.textContent = 'Скачиваю…';
      try {
        const pack = await fetchJSON(x.file); validatePack(pack);
        Object.assign(pack, { version:x.version, section:x.section, tags:x.tags, level:x.level, num:x.num });
        await DB.put(pack); await loadContests(); toast('Готово: ' + x.title); renderContests();
      } catch (err) { toast('Не удалось скачать: ' + err.message); dl.disabled = false; dl.textContent = 'Скачать'; }
    }
  };
}
function cardHTML(x){
  const h = x.have, ver = h ? (h.version || 1) : 0, st = !h ? 'new' : ver < x.version ? 'upd' : 'ok';
  let prog = '';
  if (h) {
    const lr = localRes(h), maxS = h.problems.reduce((a,p) => a + (+p.points || 0), 0);
    const got = h.problems.reduce((a,p) => a + (lr[p.id] ? (lr[p.id].score != null ? lr[p.id].score : (lr[p.id].verdicts.length && lr[p.id].verdicts.every(v => v === 'OK') && !lr[p.id].stopped ? (+p.points || 0) : 0)) : 0), 0);
    const ok = h.problems.filter(p => lr[p.id] && lr[p.id].verdicts.length && lr[p.id].verdicts.every(v => v === 'OK') && !lr[p.id].stopped).length;
    const r = results(h), off = r ? Object.values(r.results).reduce((a,y) => a + (+y.score || 0), 0) : null;
    prog = '<div class="progress"><i style="width:' + Math.round(100 * ok / h.problems.length) + '%"></i></div><div class="muted" style="margin-bottom:10px">решено полностью: ' + ok + '/' + h.problems.length + (maxS ? ' · баллы: ' + got + '/' + maxS : '') + ' · посылок: ' + subs(h).length + (off !== null ? ' · итог ' + off : '') + '</div>';
  }
  return '<div class="card cc"><div class="tagrow"><div class="tags">' + (x.tags || []).map(t => '<span class="tag ' + (TAGC[t] || '') + '">' + esc(t) + '</span>').join('') + '</div>' + levelDots(x.level) + '</div>' +
    '<h3>' + esc(x.title) + '</h3><div class="muted" style="margin-bottom:8px">' + esc(x.desc || '') + '</div>' +
    '<div class="muted" style="margin-bottom:8px;font-size:13px">' + x.problems + ' ' + plural(x.problems, 'задача', 'задачи', 'задач') + (x.duration && x.section !== 'prac' ? ' · ' + (x.duration % 60 ? x.duration + ' мин' : x.duration / 60 + ' ч') : '') + '</div>' + prog +
    '<div class="row">' + (st === 'ok' || (h && x.local) ? '<button class="primary" data-open="' + esc(x.id) + '">Открыть</button>' : '') +
    (st === 'new' ? '<button class="primary" data-dl="' + esc(x.id) + '">Скачать</button>' : '') +
    (st === 'upd' ? '<button class="primary" data-dl="' + esc(x.id) + '">Обновить</button><button data-open="' + esc(x.id) + '">Открыть</button>' : '') +
    (h ? '<button class="danger ghost" data-del="' + esc(x.id) + '" title="Удалить с устройства">Удалить</button>' : '') + '</div></div>';
}

/* ================= контест ================= */
function renderContest(){
  clearInterval(S.timerId);
  const c = contest(); if (!c) { S.cid = null; return render(); }
  if (!S.pid || !c.problems.some(p => p.id === S.pid)) S.pid = c.problems[0].id;
  shell(c.title, '<div class="cwrap"><div class="tabs" id="mt"><button data-tab="tasks">Задачи</button><button data-tab="subs">Посылки</button><button data-tab="results">Результаты</button></div><div class="cbody" id="cb"></div></div>',
    {back:true, nonav:true, extra:c.section === 'prac' ? '' : '<span class="timer" id="tm"></span><button data-act="finish" id="fnb" class="primary" style="display:none">■ Завершить</button><button data-act="start" id="stb"></button>'});
  app.querySelectorAll('#mt button').forEach(b => b.classList.toggle('on', b.dataset.tab === S.ct));
  app.querySelector('#mt').onclick = e => { const b = e.target.closest('[data-tab]'); if (b) { S.ct = b.dataset.tab; history.replaceState(snap(), ''); renderContest(); } };
  if (app.querySelector('#stb')) app.querySelector('#stb').onclick = () => {
    if (startTs(c)) { if (confirm('Сбросить таймер?')) { LS.set(ck(c,'end'), 0); LS.set(ck(c,'start'), 0); } } else { LS.set(ck(c,'end'), 0); LS.set(ck(c,'start'), Date.now()); }
    tick();
  };
  if (app.querySelector('#fnb')) app.querySelector('#fnb').onclick = () => {
    if (!startTs(c) || endTs(c)) return;
    if (!confirm('Завершить контест? Время остановится, откроются результаты. Код и посылки останутся.')) return;
    LS.set(ck(c,'end'), Date.now()); S.ct = 'results'; history.replaceState(snap(), ''); renderContest();
  };
  if (S.ct === 'tasks') renderTasks(c); else if (S.ct === 'subs') renderSubs(c); else renderResults(c);
  const tick = () => {
    const tm = app.querySelector('#tm'), b = app.querySelector('#stb'); if (!tm) return;
    const s = startTs(c), e = endTs(c), f = app.querySelector('#fnb');
    if (f) f.style.display = s && !e ? '' : 'none';
    if (!s) { tm.textContent = ''; tm.classList.remove('over'); b.textContent = '▶ Начать'; return; }
    b.textContent = '⟲ Сброс';
    if (e) { const sp = c.duration ? Math.min(e - s, c.duration * 60000) : e - s; tm.textContent = 'завершён · ' + fmtDur(sp); tm.classList.remove('over'); return; }
    if (c.duration) { const left = c.duration * 60000 - (Date.now() - s); tm.textContent = left > 0 ? fmtDur(left) : 'время вышло'; tm.classList.toggle('over', left <= 0); }
    else tm.textContent = fmtDur(Date.now() - s);
  };
  if (app.querySelector('#stb')) { tick(); S.timerId = setInterval(tick, 1000); }
}
const codeKey = (c,pid,lang) => ck(c, 'code.' + pid + (lang === 'py' ? '.py' : ''));
function initialCode(c,pid,lang){
  const saved = LS.get(codeKey(c,pid,lang), null);
  if (saved !== null) return saved;
  return lang === 'py' ? PY_TEMPLATE : settings().prefix + '\n' + MAIN_TEMPLATE;
}
function renderTasks(c){
  const cb = app.querySelector('#cb');
  const p = c.problems.find(x => x.id === S.pid), sb = subs(c), lang = LS.get(ck(c,'lang.' + p.id), 'cpp'), lr = localRes(c);
  cb.innerHTML = '<div class="cwrap"><div class="tabs ptabs" id="pt">' + c.problems.map(q => {
    const n = sb.filter(s => s.pid === q.id).length, l = lr[q.id], good = l && l.verdicts.length && l.verdicts.every(v => v === 'OK') && !l.stopped;
    return '<button data-pid="' + esc(q.id) + '" class="' + (q.id === S.pid ? 'on' : '') + '">' + esc(q.id) + '<span class="mk">' + (good ? '✓' : n ? '●' + n : '') + '</span></button>';
  }).join('') + '</div>' +
  '<div class="subtabs"><button data-sub="stmt" class="' + (S.sub === 'stmt' ? 'on' : '') + '">Условие</button><button data-sub="code" class="' + (S.sub === 'code' ? 'on' : '') + '">Код</button></div>' +
  '<div style="flex:1;min-height:0"><div class="split" data-sub="' + S.sub + '"><div class="pane stmt" id="stm">' + statementHTML(p) + '</div>' +
  '<div class="pane code"><div class="tools"><select id="lg"><option value="cpp">C++</option><option value="py">Python</option></select>' +
  (lang === 'cpp' ? '<button data-t="prefix">Префикс</button><button data-t="lib">Библиотека</button>' : '') +
  '<button data-t="run">▶ Примеры</button><button class="primary" data-t="check">✔ Проверить</button><button data-t="save">Сохранить посылку</button><button data-t="copy">Копировать</button><button data-t="reset">Сброс</button></div>' +
  '<div class="edwrap" id="ew"></div><div class="runout" id="ro" style="display:none"></div></div></div></div></div>';
  cb.querySelector('#lg').value = lang;
  cb.querySelector('#pt').onclick = e => { const b = e.target.closest('[data-pid]'); if (b) { S.pid = b.dataset.pid; renderTasks(c); } };
  cb.querySelector('.subtabs').onclick = e => { const b = e.target.closest('[data-sub]'); if (b) { S.sub = b.dataset.sub; renderTasks(c); } };
  cb.querySelector('#lg').onchange = e => { LS.set(ck(c,'lang.' + p.id), e.target.value); renderTasks(c); };
  S.lang = lang;
  const code = initialCode(c, p.id, lang);
  S.editor = createEditor(cb.querySelector('#ew'), { value:code, lang, onChange:v => LS.set(codeKey(c,p.id,lang), v) });
  if (LS.get(codeKey(c,p.id,lang), null) === null) S.editor.placeCaretAtMarker();
  cb.querySelector('#stm').addEventListener('click', e => {
    const b = e.target.closest('[data-copy]'); if (b) copyText(p.samples[+b.dataset.copy][b.dataset.k]);
  });
  cb.querySelector('.tools').addEventListener('click', e => {
    const b = e.target.closest('[data-t]'); if (!b) return;
    const t = b.dataset.t;
    if (t === 'save') saveSubmission(c, p, lang);
    else if (t === 'copy') copyText(S.editor.getValue());
    else if (t === 'reset') { if (confirm('Сбросить код этой задачи?')) { LS.del(codeKey(c,p.id,lang)); renderTasks(c); } }
    else if (t === 'lib') openLib();
    else if (t === 'prefix') { const v = S.editor.getValue(), px = settings().prefix; if (v.startsWith(px)) toast('Префикс уже на месте'); else S.editor.setValue(px + '\n' + v); }
    else if (t === 'run') runSamples(c, p, lang);
    else if (t === 'check') runCheck(c, p, lang);
  });
}
function showRun(html){ const ro = app.querySelector('#ro'); if (ro) { ro.style.display = 'block'; ro.innerHTML = html; } }
async function runSamples(c, p, lang){
  const code = S.editor.getValue(); let html = '';
  mark();
  for (let i = 0; i < (p.samples || []).length; i++) {
    showRun(html + '<div class="muted">Пример ' + (i+1) + '…</div>');
    const s = p.samples[i];
    const r = await Runner.run(lang, code, s.in, m => showRun(html + '<div class="muted">' + esc(m) + '</div>'));
    if (r.kind === 'CE') { html += '<div><span class="chip CE">CE</span> ошибка компиляции<pre>' + esc(r.message) + '</pre></div>'; break; }
    if (r.kind === 'ERR') { html += '<div><span class="chip CE">!</span> ' + esc(r.message) + '</div>'; break; }
    const ok = r.kind === 'OK' && Runner.same(r.stdout, s.out), v = r.kind === 'OK' ? (ok ? 'OK' : 'WA') : r.kind;
    html += '<div><span class="chip ' + v + '">' + v + '</span> Пример ' + (i+1) + (r.ms ? ' · ' + r.ms + ' мс' : '') +
      (ok ? '' : '<pre>ожидалось:\n' + esc(s.out) + '\nполучено:\n' + esc(r.stdout || '') + '</pre>') + (r.stderr ? '<pre>' + esc(r.stderr) + '</pre>' : '') + '</div>';
  }
  showRun(html || 'Нет примеров.');
}
function scoreOf(p, verdicts){
  if (!p.groups || !p.groups.length) return null;
  const tests = p.tests || [];
  const gs = p.groups.map((g, gi) => ({ pts:g.pts, desc:g.desc, ok:tests.every((t, i) => (t.g != null ? t.g : p.groups.length - 1) !== gi || verdicts[i] === 'OK') }));
  return { score:gs.reduce((a,g) => a + (g.ok ? g.pts : 0), 0), max:gs.reduce((a,g) => a + g.pts, 0), groups:gs };
}
async function runCheck(c, p, lang){
  const tests = (p.tests && p.tests.length) ? p.tests : (p.samples || []);
  if (!tests.length) { showRun('В этой задаче нет тестов для проверки.'); return; }
  const code = S.editor.getValue(); mark();
  const res = await Runner.check(lang, code, tests, (i, n) => showRun('<div class="muted">Тест ' + (i+1) + ' из ' + n + '…</div>'));
  let html = '';
  if (res.stopped === 'CE') html = '<div><span class="chip CE">CE</span> ошибка компиляции<pre>' + esc(res.message) + '</pre></div>';
  else if (res.stopped === 'ERR') html = '<div><span class="chip CE">!</span> ' + esc(res.message) + '</div>';
  else {
    const okN = res.verdicts.filter(v => v === 'OK').length;
    html = '<div><b>' + (okN === res.verdicts.length ? '<span class="v-ok">Все тесты пройдены</span>' : '<span class="v-bad">Пройдено ' + okN + ' из ' + res.verdicts.length + '</span>') + '</b></div><div>' +
      res.verdicts.map((v,i) => '<span class="chip ' + v + '" title="тест ' + (i+1) + '">' + v + '</span>').join('') + '</div>';
    const sc = scoreOf(p, res.verdicts);
    if (sc) html += '<div style="margin:6px 0"><b>Баллы: ' + sc.score + ' из ' + sc.max + '</b> ' + sc.groups.map(g => '<span class="badge' + (g.ok ? ' ok' : '') + '" title="' + esc(g.desc) + '">' + (g.ok ? '✓ ' : '✗ ') + g.pts + '</span>').join('') + '</div>';
    const bad = res.details.find((d,i) => res.verdicts[i] !== 'OK');
    if (bad) html += '<div style="margin-top:6px">Первый провал: тест ' + (bad.i+1) + (bad.input.length < 300 ? '<pre>вход:\n' + esc(bad.input) + '</pre>' : '') +
      '<pre>ожидалось:\n' + esc(bad.expected) + '\nполучено:\n' + esc(bad.got) + (bad.stderr ? '\n' + esc(bad.stderr) : '') + '</pre></div>';
  }
  showRun(html);
  const lr = localRes(c); const scr = res.stopped ? null : scoreOf(p, res.verdicts);
  lr[p.id] = { verdicts:res.verdicts, stopped:res.stopped, t:Date.now(), lang, score:scr ? scr.score : null, max:scr ? scr.max : null }; LS.set(ck(c,'local'), lr);
  S.lastCheck = { cid:c.id, pid:p.id, code, verdicts:res.verdicts, stopped:res.stopped };
  const mk = app.querySelector('#pt button.on .mk');
  if (mk && !res.stopped && res.verdicts.length && res.verdicts.every(v => v === 'OK')) { mk.textContent = '✓'; celebrate(); }
}
function saveSubmission(c, p, lang){
  const code = S.editor.getValue(), list = subs(c), s = startTs(c);
  const rec = { n:list.length + 1, pid:p.id, t:Date.now(), since:s ? Date.now() - s : null, code, lang };
  const lc = S.lastCheck;
  if (lc && lc.cid === c.id && lc.pid === p.id && lc.code === code && !lc.stopped) rec.local = lc.verdicts;
  list.push(rec); LS.set(ck(c,'subs'), list); mark();
  toast('Посылка №' + list.length + ' сохранена');
  const mk = app.querySelector('#pt button.on .mk'); if (mk && mk.textContent !== '✓') mk.textContent = '●' + list.filter(x => x.pid === p.id).length;
}
function renderSubs(c){
  const cb = app.querySelector('#cb'), list = subs(c).slice().reverse(), r = results(c);
  cb.innerHTML = '<div class="page"><div class="row" style="margin-bottom:12px"><button class="primary" data-s="forcheck">Для проверки (копировать)</button><button data-s="export">Скачать .json</button><button data-s="import">Загрузить результаты</button><input type="file" id="fr" accept=".json,application/json" style="display:none"></div>' +
    (list.length ? '<table class="tb"><tr><th>№</th><th>Когда</th><th>Задача</th><th>Статус</th><th></th></tr>' + list.map(s => {
      const res = r && r.results && r.results[s.pid] && (r.results[s.pid].submission === s.n || r.results[s.pid].submission == null && s.n === lastFor(c, s.pid)) ? r.results[s.pid] : null;
      const when = s.since != null ? fmtDur(s.since) : new Date(s.t).toLocaleString('ru-RU');
      let status = s.local ? '<span class="' + (s.local.every(v => v === 'OK') ? 'v-ok' : 'v-bad') + '">' + s.local.filter(v => v === 'OK').length + '/' + s.local.length + ' тестов</span>' : '<span class="v-wait">Сохранена</span>';
      if (res) status = res.score >= (+((c.problems.find(q => q.id === s.pid) || {}).points) || 1e9) ? '<span class="v-ok">Полное решение · ' + res.score + '</span>' : '<span class="v-bad">' + res.score + ' баллов</span>';
      return '<tr><td>' + s.n + '</td><td>' + when + '</td><td>' + esc(s.pid) + (s.lang === 'py' ? ' <span class="badge">Py</span>' : '') + '</td><td>' + status + '</td><td><button data-view="' + s.n + '">Код</button> <button data-cp="' + s.n + '">Копировать</button></td></tr>';
    }).join('') + '</table>' : '<div class="empty">Посылок пока нет.</div>') + '<div id="cv"></div></div>';
  const fr = cb.querySelector('#fr'); fr.addEventListener('change', () => { if (fr.files[0]) importFile(fr.files[0]); fr.value = ''; });
  cb.onclick = e => {
    const v = e.target.closest('[data-view]'), cp = e.target.closest('[data-cp]'), a = e.target.closest('[data-s]'), all = subs(c);
    if (v) { const s = all.find(x => x.n === +v.dataset.view); cb.querySelector('#cv').innerHTML = '<h3>Посылка №' + s.n + ' · задача ' + esc(s.pid) + '</h3><pre class="codeview">' + highlight(s.code, s.lang === 'py' ? 'py' : 'cpp') + '</pre>'; }
    if (cp) copyText(all.find(x => x.n === +cp.dataset.cp).code);
    if (a) {
      if (a.dataset.s === 'forcheck') copyText(forCheckText(c));
      if (a.dataset.s === 'export') download('submissions-' + c.id + '.json', JSON.stringify({contest:c.id, title:c.title, exportedAt:new Date().toISOString(), submissions:all}, null, 1));
      if (a.dataset.s === 'import') cb.querySelector('#fr').click();
    }
  };
}
const lastFor = (c,pid) => { const l = subs(c).filter(s => s.pid === pid); return l.length ? l[l.length-1].n : -1; };
function forCheckText(c){
  const last = {}; subs(c).forEach(s => { last[s.pid] = s; });
  let t = 'Проверь мои решения. Контест: ' + c.title + ' (id: ' + c.id + ')\n\n';
  c.problems.forEach(p => { const s = last[p.id]; if (!s) return;
    t += '### Задача ' + p.id + ' (' + p.title + '), посылка №' + s.n + '\n```' + (s.lang === 'py' ? 'python' : 'cpp') + '\n' + s.code.replace(/\s+$/, '') + '\n```\n\n'; });
  return t;
}
function renderResults(c){
  const cb = app.querySelector('#cb'), r = results(c), lr = localRes(c);
  const max = c.problems.reduce((a,p) => a + (+p.points || 0), 0);
  const s0 = startTs(c), e0 = endTs(c);
  const solved = c.problems.filter(p => { const x = lr[p.id]; return x && x.verdicts && x.verdicts.length && x.verdicts.every(v => v === 'OK') && !x.stopped; }).length;
  const loc = c.problems.reduce((t,p) => t + ((lr[p.id] && +lr[p.id].score) || 0), 0);
  let html = '<div class="page">' + (e0 && s0 ? '<div class="card"><b>Контест завершён</b><div class="muted" style="margin-top:6px">Время: ' + fmtDur(c.duration ? Math.min(e0 - s0, c.duration * 60000) : e0 - s0) + (c.duration ? ' из ' + (c.duration % 60 ? c.duration + ' мин' : c.duration / 60 + ' ч') : '') + ' · полностью решено: ' + solved + ' из ' + c.problems.length + ' · баллы по проверке в приложении: ' + loc + ' / ' + max + '</div></div>' : '') + '<div class="sec" style="margin-top:4px">Проверка в приложении</div><table class="tb"><tr><th>Задача</th><th>Название</th><th>Баллы</th><th>Тесты</th></tr>' +
    c.problems.map(p => { const x = lr[p.id];
      return '<tr><td>' + esc(p.id) + '</td><td>' + esc(p.title) + '</td><td>' + (x && x.score != null ? '<b>' + x.score + '</b> / ' + x.max : '') + '</td><td>' + (x ? (x.stopped ? '<span class="chip CE">' + esc(x.stopped) + '</span>' : x.verdicts.map((v,i) => '<span class="chip ' + v + '" title="тест ' + (i+1) + '">' + v + '</span>').join('')) : '<span class="muted">не проверялась</span>') + '</td></tr>'; }).join('') + '</table>';
  if (r) {
    let total = 0;
    html += '<div class="sec">Официальная проверка (из файла)</div><table class="tb"><tr><th>Задача</th><th>Название</th><th>Баллы</th><th>Тесты</th></tr>' + c.problems.map(p => {
      const x = r.results[p.id]; if (!x) return '<tr><td>' + esc(p.id) + '</td><td>' + esc(p.title) + '</td><td>—</td><td></td></tr>';
      total += +x.score || 0;
      return '<tr><td>' + esc(p.id) + '</td><td>' + esc(p.title) + '</td><td><b>' + (x.score || 0) + '</b> / ' + (x.max || p.points || '?') + '</td><td>' + (x.tests || []).map((v,i) => '<span class="chip ' + esc(v) + '" title="тест ' + (i+1) + '">' + esc(v) + '</span>').join('') + (x.comment ? '<div class="muted" style="margin-top:4px">' + esc(x.comment) + '</div>' : '') + '</td></tr>';
    }).join('') + '<tr><th colspan="2">Итого</th><th colspan="2">' + total + ' / ' + max + '</th></tr></table>';
  } else html += '<p class="muted" style="margin-top:14px">Если хочешь разбор от меня, отправь решения (вкладка «Посылки», «Для проверки») и загрузи файл результатов там же.</p>';
  cb.innerHTML = html + '</div>';
}

/* ================= модальные окна ================= */
function openLib(){
  if (!S.editor) return;
  const m = document.createElement('div'); m.className = 'modal';
  m.innerHTML = '<div class="box lib"><h3>Библиотека структур</h3><small>Нажми «Вставить»: код встанет перед <code>signed main</code>. Проверено на случайных тестах.</small>' +
    LIB.map((l,i) => '<div class="it"><div><b>' + l.name + '</b><br><small>' + esc(l.desc) + '</small></div><button class="primary" data-i="' + i + '">Вставить</button></div>').join('') +
    '<div class="row" style="margin-top:10px"><button data-x>Закрыть</button></div></div>';
  m.addEventListener('click', e => {
    if (e.target === m || e.target.hasAttribute('data-x')) { m.remove(); return; }
    const b = e.target.closest('[data-i]'); if (!b) return;
    const l = LIB[+b.dataset.i], ed = S.editor, v = ed.getValue();
    if (new RegExp('struct\\s+' + l.name + '\\b').test(v)) { toast(l.name + ' уже есть в коде'); return; }
    let idx = v.search(/signed\s+main/); if (idx < 0) idx = v.length;
    ed.insertAt(idx, l.code + '\n'); toast(l.name + ' вставлен'); m.remove();
  });
  document.body.appendChild(m);
}
function askName(first){
  const m = document.createElement('div'); m.className = 'modal';
  m.innerHTML = '<div class="box" style="max-width:420px"><h3>' + (first ? 'Привет! Как тебя зовут?' : 'Твоё имя') + '</h3><p class="muted">Имя нужно только для приветствия. Оно хранится на этом устройстве.</p><input type="text" id="nm" maxlength="30" placeholder="Например, Саша"><div class="row" style="margin-top:12px"><button class="primary" data-ok>Готово</button>' + (first ? '<button data-skip>Пропустить</button>' : '<button data-skip>Отмена</button>') + '</div></div>';
  m.querySelector('#nm').value = settings().name;
  const done = save => { if (save) LS.set('vc.name', m.querySelector('#nm').value.trim()); LS.set('vc.asked', true); m.remove(); render(); };
  m.addEventListener('click', e => { if (e.target.hasAttribute('data-ok')) done(true); if (e.target.hasAttribute('data-skip')) done(false); });
  m.querySelector('#nm').addEventListener('keydown', e => { if (e.key === 'Enter') done(true); });
  document.body.appendChild(m); setTimeout(() => m.querySelector('#nm').focus(), 50);
}

/* ================= теория ================= */
async function renderMaterials(){
  const T = MATS[S.tab] || MATS.materials;
  if (!S[T.key]) { shell(T.title, '<div class="page"><div class="empty">Загружаю…</div></div>'); }
  await loadMatIdx();
  const idx = S[T.key];
  if (!idx) { shell(T.title, '<div class="page"><div class="empty">Материалы пока недоступны. Открой раздел один раз с интернетом.</div></div>'); return; }
  const all = idx.groups.flatMap(g => g.items);
  let it = S.mid && all.find(i => i.id === S.mid);
  if (S.mid && !it) S.mid = null;
  const read = LS.get('vc.read', {});
  const open = LS.get('vc.mopen', {});
  // дерево: группа -> (подраздел) -> темы
  const tree = idx.groups.map((g, gi) => {
    const isOpen = open[g.title] !== false && (open[g.title] === true || gi === 0 || (it && g.items.includes(it)));
    let sub = null, items = '';
    g.items.forEach(i => {
      if (i.sub && i.sub !== sub) { sub = i.sub; items += '<div class="mt-sub">' + esc(sub) + '</div>'; }
      items += '<button class="mt-it' + (it && it.id === i.id ? ' on' : '') + '" data-m="' + esc(i.id) + '"><span class="mt-ck">' + (read[i.id] ? '✓' : '') + '</span>' + esc(i.title) + '</button>';
    });
    const done = g.items.filter(i => read[i.id]).length;
    return '<div class="mt-g' + (isOpen ? ' open' : '') + '"><button class="mt-gh" data-g="' + esc(g.title) + '"><span class="mt-arr">▸</span>' + esc(g.title) + '<span class="mt-cnt">' + done + '/' + g.items.length + '</span></button><div class="mt-list">' + items + '</div></div>';
  }).join('');
  const side = '<aside class="mt-side">' + tree + '<div class="mt-foot"><button data-all>⬇ Сохранить всё для офлайна</button><div class="muted" id="sv"></div></div></aside>';
  const body = '<section class="mt-body"><div class="reader" id="rd">' + (it ? '<div class="empty">Загружаю…</div>' :
    '<div class="mt-hello"><h1>' + T.title + '</h1><p class="muted">' + T.hello + '</p></div>') + '</div></section>';
  shell(it ? it.title : T.title, '<div class="mt" data-show="' + (it ? 'body' : 'side') + '">' + side + body + '</div>');
  const main = app.querySelector('#main');
  main.onclick = async e => {
    const g = e.target.closest('[data-g]');
    if (g) { const box = g.parentElement, o = LS.get('vc.mopen', {}); o[g.dataset.g] = !box.classList.contains('open'); LS.set('vc.mopen', o); box.classList.toggle('open'); return; }
    const b = e.target.closest('[data-m]');
    if (b) { go({ mid: b.dataset.m }); return; }
    if (e.target.closest('[data-tree]')) { go({ mid: null }); return; }
    if (e.target.closest('[data-all]')) {
      const files = all.map(i => i.file), sv = main.querySelector('#sv'); let n = 0;
      for (const f of files) { try { await fetch(f, {cache:'no-cache'}); } catch (err) {} sv.textContent = (++n) + ' из ' + files.length; }
      sv.textContent = 'Сохранено: теперь это работает без интернета.';
    }
    if (e.target.closest('[data-done]') && it) { const x = LS.get('vc.read', {}); x[it.id] = 1; LS.set('vc.read', x); toast('Отмечено'); renderMaterials(); }
  };
  if (!it) return;
  const rd = main.querySelector('#rd');
  const grp = idx.groups.find(g => g.items.includes(it)), pos = grp.items.indexOf(it);
  const prev = grp.items[pos - 1], next = grp.items[pos + 1];
  try {
    const r = await fetch(it.file, {cache:'no-cache'}); if (!r.ok) throw new Error(r.status);
    const html = await r.text();
    rd.innerHTML = '<button class="mt-back" data-tree>← Все темы</button><div class="mt-crumb">' + esc(grp.title) + (it.sub ? ' · ' + esc(it.sub) : '') + '</div><h1 class="mt-h1">' + esc(it.title) + '</h1>' + html +
      '<div class="mt-nav">' + (prev ? '<button data-m="' + esc(prev.id) + '">← ' + esc(prev.title) + '</button>' : '<span></span>') + (next ? '<button class="primary" data-m="' + esc(next.id) + '">' + esc(next.title) + ' →</button>' : '<span></span>') + '</div>' +
      '<div class="row" style="margin-top:14px"><button data-done>' + (read[it.id] ? '✓ Прочитано' : 'Отметить как прочитанное') + '</button></div>';
    readProgress();
    rd.querySelectorAll('.mbox.code pre').forEach(p => { p.innerHTML = highlight(p.textContent, 'cpp'); });
    const bodyEl = main.querySelector('.mt-body'); if (bodyEl) bodyEl.scrollTop = 0;
    const act = main.querySelector('.mt-it.on'); if (act && act.scrollIntoView) act.scrollIntoView({ block: 'nearest' });
  } catch (e) { rd.innerHTML = '<button class="mt-back" data-tree>← Все темы</button><div class="empty">Не удалось открыть. Нужен интернет при первом открытии.</div>'; }
}

/* ================= песочница ================= */
function renderSandbox(){
  const lang = LS.get('vc.sbx.lang', 'cpp');
  shell('Песочница', '<div class="page"><div class="row" style="margin-bottom:12px"><div class="seg"><button data-l="cpp" class="' + (lang==='cpp'?'on':'') + '">C++</button><button data-l="py" class="' + (lang==='py'?'on':'') + '">Python</button></div><span class="grow"></span><button class="primary" id="go">▶ Запустить</button></div>' +
    '<div class="sbx"><div class="card edcard" id="ew"></div><div><div class="field"><label>Ввод (stdin)</label><textarea class="stdin" id="si" placeholder="Сюда вставь входные данные"></textarea></div>' +
    '<div class="field"><label>Результат</label><div class="outbox" id="so"><span class="muted">Нажми «Запустить».</span></div></div></div></div></div>');
  const main = app.querySelector('#main');
  const key = 'vc.sbx.code.' + lang;
  const def = lang === 'py' ? PY_TEMPLATE : settings().prefix + '\n' + MAIN_TEMPLATE;
  const saved = LS.get(key, null);
  S.sbEditor = createEditor(main.querySelector('#ew'), { value:saved !== null ? saved : def, lang, onChange:v => LS.set(key, v) });
  if (saved === null) S.sbEditor.placeCaretAtMarker();
  main.querySelector('#si').value = LS.get('vc.sbx.in', '');
  main.querySelector('#si').addEventListener('input', e => LS.set('vc.sbx.in', e.target.value));
  main.querySelector('.seg').onclick = e => { const b = e.target.closest('[data-l]'); if (b) { LS.set('vc.sbx.lang', b.dataset.l); renderSandbox(); } };
  const go_ = main.querySelector('#go'), so = main.querySelector('#so');
  go_.onclick = async () => {
    go_.disabled = true; mark();
    so.innerHTML = '<span class="muted">Запускаю…</span>';
    const r = await Runner.run(lang, S.sbEditor.getValue(), main.querySelector('#si').value, m => { so.innerHTML = '<span class="muted">' + esc(m) + '</span>'; });
    let h = '';
    if (r.kind === 'CE') h = '<span class="chip CE">CE</span> ошибка компиляции<pre>' + esc(r.message) + '</pre>';
    else if (r.kind === 'ERR') h = '<span class="chip CE">!</span> ' + esc(r.message);
    else h = '<span class="chip ' + r.kind + '">' + r.kind + '</span>' + (r.ms ? ' ' + r.ms + ' мс' : '') + (r.message ? ' · ' + esc(r.message) : '') + '<pre>' + esc(r.stdout || '') + '</pre>' + (r.stderr ? '<div class="muted">stderr</div><pre>' + esc(r.stderr) + '</pre>' : '');
    so.innerHTML = h; go_.disabled = false;
  };
}

/* ================= профиль ================= */
function renderProfile(){
  const st = settings(), mode = Runner.mode();
  shell('Профиль', '<div class="page" style="max-width:760px"><div class="card"><div class="row"><div class="grow"><div class="muted">Имя</div><b style="font-size:20px">' + (st.name ? esc(st.name) : '—') + '</b></div><button data-p="name">Изменить</button></div></div>' +
    '<div class="sec">Вид</div><div class="card"><div class="themes">' + THEMES.map(t => '<button data-th="' + t[0] + '" class="' + (st.theme === t[0] ? 'on' : '') + '"><i class="dot" style="background:' + t[2] + '"></i>' + t[1] + '</button>').join('') + '</div><div class="row" style="margin-top:12px"><span class="grow"></span><span>Шрифт кода</span><button data-fs="-1">A−</button><b id="fsv">' + st.fs + '</b><button data-fs="1">A+</button></div><div class="row" style="margin-top:12px"><span class="grow">Эффекты (анимации, снег, конфетти)</span><button data-fx="1">' + (st.fx === 'off' ? 'Выкл' : 'Вкл') + '</button></div></div>' +
    '<div class="sec">Запуск кода</div><div class="card"><div class="muted" style="margin-bottom:8px">C++ проверяется через сервис Compiler Explorer (нужен интернет), Python работает прямо в приложении. Python нужно один раз скачать (около 10 МБ), дальше он работает без сети.</div>' +
    '<div class="row"><span>C++:</span><div class="seg"><button data-rm="auto" class="' + (mode==='auto'?'on':'') + '">Авто</button><button data-rm="online" class="' + (mode==='online'?'on':'') + '">Только онлайн</button><button data-rm="offline" class="' + (mode==='offline'?'on':'') + '">Только офлайн</button></div></div>' +
    '<div class="row" style="margin-top:10px"><button data-p="py">⬇ Скачать Python для офлайна</button><span class="muted" id="pys">' + (Runner._py ? 'готов' : '') + '</span></div>' +
    '<div class="row" style="margin-top:10px">' + (Runner.hasCppOffline() ? '<span>Офлайн-компилятор C++: <b style="color:var(--ok)">установлен</b></span><button data-p="ccdel">Удалить</button>' : '<button data-p="cc">⬇ Скачать офлайн-компилятор C++ (≈19 МБ)</button>') + '<span class="muted" id="ccs"></span></div>' +
    '<div class="muted" style="margin-top:6px;font-size:13px">Это clang 8 внутри браузера: после скачивания C++ проверяется без интернета. Он медленнее онлайн-сервиса, а лимит на тест — 10 секунд. Режим «Авто» сам берёт его, если он установлен.</div></div>' +
    '<div class="sec">Префикс кода</div><div class="card"><div class="muted">Вставляется в начало нового решения на C++.</div><textarea id="px" class="stdin" style="width:100%;min-height:200px;margin-top:8px;border:1px solid var(--line);border-radius:10px;padding:8px;background:var(--surface);font:12px/1.4 Consolas,Menlo,monospace"></textarea><div class="row" style="margin-top:8px"><button class="primary" data-p="sv">Сохранить</button><button data-p="rs">Стандартный</button></div></div>' +
    '<div class="sec">Синхронизация между устройствами</div><div class="card" id="syncc"></div>' +
    '<div class="sec">Резервная копия</div><div class="card"><div class="muted" style="margin-bottom:8px">Все данные лежат в этом браузере. Сохрани копию, если меняешь телефон или чистишь браузер.</div><div class="row"><button data-p="exp">Скачать копию</button><button data-p="imp">Загрузить копию</button><input type="file" id="bf" accept=".json" style="display:none"></div></div>' +
    '<p class="muted" style="margin-top:18px;font-size:13px">Офлайн-контесты · версия 2</p></div>');
  const main = app.querySelector('#main'); main.querySelector('#px').value = st.prefix;
  const bf = main.querySelector('#bf');
  const syncCard = () => {
    const box = main.querySelector('#syncc'); if (!box) return; const c = Sync.cfg();
    if (!Sync.on()) box.innerHTML = '<div class="muted" style="margin-bottom:8px">Посылки и черновики кода будут сохраняться в твой приватный Gist на GitHub и подтягиваться на других устройствах. Нужен токен GitHub с правом только <b>gist</b>: GitHub → Settings → Developer settings → Personal access tokens → Tokens (classic) → Generate new token → отметь галочку «gist». Вставь токен сюда и на втором устройстве тоже.</div><input id="stk" type="password" placeholder="ghp_…" autocomplete="off" style="width:100%;padding:10px;border:1px solid var(--line);border-radius:10px;background:var(--surface);color:inherit"><div class="row" style="margin-top:8px"><button class="primary" data-sy="on">Подключить</button></div><div class="muted" id="sys" style="margin-top:6px"></div>';
    else box.innerHTML = '<div class="row"><span class="badge ok">подключено</span><span class="muted">' + (c.last ? 'последняя синхронизация: ' + new Date(c.last).toLocaleString('ru-RU') : 'ещё не синхронизировалось') + '</span></div>' + (c.err ? '<div class="muted" style="color:#c0392b;margin-top:6px">' + esc(c.err) + '</div>' : '') + '<div class="row" style="margin-top:8px"><button class="primary" data-sy="now">Синхронизировать сейчас</button><button data-sy="off">Отключить</button></div><div class="muted" id="sys" style="margin-top:6px"></div>';
  };
  syncCard();
  bf.onchange = async () => {
    try { const d = JSON.parse(await bf.files[0].text()); if (d.format !== 'vc-backup-v1') throw new Error('Это не файл копии');
      Object.keys(d.ls).forEach(k => localStorage.setItem(k, d.ls[k]));
      for (const c of d.contests || []) await DB.put(c);
      await loadContests(); toast('Копия загружена'); render(); } catch (e) { toast('Ошибка: ' + e.message); }
  };
  main.onclick = async e => {
    const t = e.target.closest('button'); if (!t) return;
    if (t.dataset.th) { LS.set('vc.theme', t.dataset.th); render(); }
    if (t.dataset.fx) { LS.set('vc.fx', settings().fx === 'off' ? 'on' : 'off'); applySettings(); render(); }
    if (t.dataset.fs) { const v = Math.min(22, Math.max(11, settings().fs + +t.dataset.fs)); LS.set('vc.fs', v); main.querySelector('#fsv').textContent = v; applySettings(); }
    if (t.dataset.rm) { LS.set('vc.runner', t.dataset.rm); renderProfile(); }
    if (t.dataset.sy) {
      const y = t.dataset.sy, st = main.querySelector('#sys');
      if (y === 'off') { if (confirm('Отключить синхронизацию на этом устройстве? Данные в Gist останутся.')) { Sync.disconnect(); syncCard(); } return; }
      if (y === 'on') { const v = (main.querySelector('#stk').value || '').trim(); if (!v) { st.textContent = 'Вставь токен'; return; } Sync.connect(v); }
      st.textContent = 'Синхронизирую…';
      try { const r = await Sync.run(); await loadContests(); toast(r.changed ? 'Данные обновлены с другого устройства' : 'Всё синхронизировано'); }
      catch (err) { if (y === 'on') Sync.disconnect(); toast('Не получилось'); const s2 = main.querySelector('#sys'); syncCard(); const s3 = main.querySelector('#sys'); if (s3) { s3.style.color = '#c0392b'; s3.textContent = err.message; } return; }
      syncCard(); return;
    }
    const p = t.dataset.p;
    if (p === 'name') askName(false);
    if (p === 'sv') { LS.set('vc.prefix', main.querySelector('#px').value); toast('Префикс сохранён'); }
    if (p === 'rs') { LS.set('vc.prefix', DEFAULT_PREFIX); main.querySelector('#px').value = DEFAULT_PREFIX; }
    if (p === 'cc') {
      const s = main.querySelector('#ccs'); t.disabled = true; s.textContent = 'ищу доступный сервер, до 20 секунд…';
      try {
        if (!window.VC_COMPILER) throw new Error('приложение обновилось не полностью, закрой его и открой снова');
        if (!window.caches || !window.isSecureContext) throw new Error('браузер не даёт сохранять файлы. Открой сайт в обычной, не приватной вкладке');
        await window.VC_COMPILER.install((g, n) => { s.textContent = g < n ? 'скачано ' + g.toFixed(1) + ' из ' + n.toFixed(1) + ' МБ…' : 'распаковываю и проверяю, до минуты…'; });
        renderProfile();
      } catch (err) { t.disabled = false; s.textContent = 'не вышло: ' + (err && err.message || err); }
    }
    if (p === 'ccdel') { await window.VC_COMPILER.remove(); renderProfile(); }
    if (p === 'py') { const s = main.querySelector('#pys'); try { await Runner.pyLoad(m => { s.textContent = m; }); s.textContent = 'готов, работает без интернета'; } catch (err) { s.textContent = err.message; } }
    if (p === 'exp') {
      const ls = {}; for (let i = 0; i < localStorage.length; i++) { const k = localStorage.key(i); if (k.startsWith('vc.')) ls[k] = localStorage.getItem(k); }
      const cs = (await DB.all()).filter(c => !c.builtin);
      download('backup-contests-' + today() + '.json', JSON.stringify({format:'vc-backup-v1', ls, contests:cs}));
    }
    if (p === 'imp') bf.click();
  };
}

/* ================= запуск ================= */
(async function init(){
  applySettings();
  await loadContests();
  if (!history.state) history.replaceState(snap(), '');
  render();
  if (!LS.get('vc.asked', false)) askName(true);
  window.addEventListener('online', () => { if (S.tab === 'home') render(); });
  window.addEventListener('offline', () => { if (S.tab === 'home') render(); });
  const autoSync = async () => {
    if (!Sync.on() || navigator.onLine === false) return;
    try { const r = await Sync.run(); if (r.changed) { await loadContests(); if (document.querySelector('.ta')) toast('Данные обновились — перезайди в задачу'); else render(); } } catch (e) {}
  };
  autoSync();
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') autoSync(); });
  if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});
})();
