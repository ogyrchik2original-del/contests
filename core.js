'use strict';
/* ================= утилиты ================= */
const esc = s => String(s).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;');
const LS = {
  get(k,d){try{const v=localStorage.getItem(k);return v===null?d:JSON.parse(v);}catch(e){return d;}},
  set(k,v){try{localStorage.setItem(k,JSON.stringify(v));}catch(e){}},
  del(k){try{localStorage.removeItem(k);}catch(e){}}
};
function toast(msg){
  const t=document.createElement('div');t.className='toast';t.textContent=msg;document.body.appendChild(t);
  setTimeout(()=>t.remove(),2600);
}
function pad(n){return String(n).padStart(2,'0');}
function fmtDur(ms){ms=Math.max(0,Math.floor(ms/1000));return pad(Math.floor(ms/3600))+':'+pad(Math.floor(ms/60)%60)+':'+pad(ms%60);}
function download(name,text){
  const a=document.createElement('a');
  a.href=URL.createObjectURL(new Blob([text],{type:'application/json'}));a.download=name;
  document.body.appendChild(a);a.click();setTimeout(()=>{URL.revokeObjectURL(a.href);a.remove();},500);
}
async function copyText(text){
  try{await navigator.clipboard.writeText(text);toast('Скопировано');return;}catch(e){}
  const ta=document.createElement('textarea');ta.value=text;ta.style.position='fixed';ta.style.opacity='0';
  document.body.appendChild(ta);ta.select();
  let ok=false;try{ok=document.execCommand('copy');}catch(e){}
  ta.remove();
  if(ok) toast('Скопировано'); else showText('Скопируй вручную', text);
}
function showText(title, text){
  const m=document.createElement('div');m.className='modal';
  m.innerHTML='<div class="box"><h3>'+esc(title)+'</h3><textarea readonly></textarea><div class="row" style="margin-top:8px"><button class="primary" data-x>Закрыть</button></div></div>';
  m.querySelector('textarea').value=text;
  m.addEventListener('click',e=>{if(e.target===m||e.target.hasAttribute('data-x'))m.remove();});
  document.body.appendChild(m);
}

/* ================= хранилище контестов (IndexedDB) ================= */
const mem = new Map();
const DB = {
  _db:null,
  open(){
    if(this._db) return this._db;
    this._db=new Promise((res)=>{
      try{
        const r=indexedDB.open('vc-db',1);
        r.onupgradeneeded=()=>r.result.createObjectStore('contests',{keyPath:'id'});
        r.onsuccess=()=>res(r.result);
        r.onerror=()=>res(null);
      }catch(e){res(null);}
    });
    return this._db;
  },
  async all(){
    const db=await this.open();
    if(!db) return [...mem.values()];
    return new Promise(res=>{const q=db.transaction('contests').objectStore('contests').getAll();q.onsuccess=()=>res(q.result||[]);q.onerror=()=>res([]);});
  },
  async put(c){
    const db=await this.open();
    if(!db){mem.set(c.id,c);return;}
    return new Promise(res=>{const tx=db.transaction('contests','readwrite');tx.objectStore('contests').put(c);tx.oncomplete=()=>res();tx.onerror=()=>res();});
  },
  async del(id){
    const db=await this.open();
    if(!db){mem.delete(id);return;}
    return new Promise(res=>{const tx=db.transaction('contests','readwrite');tx.objectStore('contests').delete(id);tx.oncomplete=()=>res();tx.onerror=()=>res();});
  }
};

/* ================= разметка условия ================= */
function mathFmt(s){
  s=s.replace(/\\leq?\b/g,'≤').replace(/\\geq?\b/g,'≥').replace(/\\ne\b/g,'≠').replace(/\\cdot/g,'·').replace(/\\times/g,'×')
     .replace(/\\(?:ldots|dots)/g,'…').replace(/\\to\b/g,'→').replace(/\\%/g,'%').replace(/\\in\b/g,'∈').replace(/\\([{}])/g,'$1');
  s=s.replace(/_\{([^}]*)\}/g,'<sub>$1</sub>').replace(/\^\{([^}]*)\}/g,'<sup>$1</sup>');
  s=s.replace(/_(\w)/g,'<sub>$1</sub>').replace(/\^(\w)/g,'<sup>$1</sup>');
  return s;
}
function rich(t){
  if(!t) return '';
  // допускаем <code>..</code> в исходном тексте, остальное экранируем
  const codes=[];
  t=t.replace(/<code>([\s\S]*?)<\/code>/g,(m,a)=>{codes.push(a);return '\u0002'+(codes.length-1)+'\u0002';});
  t=t.replace(/`([^`]+)`/g,(m,a)=>{codes.push(a);return '\u0002'+(codes.length-1)+'\u0002';});
  t=esc(t);
  t=t.replace(/\$([^$]+)\$/g,(m,a)=>'<span class="tex">'+mathFmt(a)+'</span>');
  t=t.replace(/\u0002(\d+)\u0002/g,(m,i)=>'<code>'+esc(codes[+i])+'</code>');
  return t.split(/\n\s*\n/).map(p=>'<p>'+p.trim().replace(/\n/g,'<br>')+'</p>').join('');
}
function plural(n,a,b,c){n=Math.abs(n)%100;const k=n%10;return n>10&&n<20?c:k===1?a:k>=2&&k<=4?b:c;}
function statementHTML(p){
  let h='<div class="ptitle">'+esc(p.id)+'. '+esc(p.title)+'</div>';
  h+='<div class="plimits">ограничение по времени на тест: <b>'+esc(p.timeLimit||'1 секунда')+'</b> · ограничение по памяти на тест: <b>'+esc(p.memoryLimit||'256 мегабайт')+'</b><br>ввод: <b>'+esc(p.input||'стандартный ввод')+'</b> · вывод: <b>'+esc(p.output||'стандартный вывод')+'</b>'+(p.points?' · баллы: <b>'+esc(p.points)+'</b>':'')+'</div>';
  h+=rich(p.legend);
  if(p.inputSpec) h+='<div class="sect">Входные данные</div>'+rich(p.inputSpec);
  if(p.outputSpec) h+='<div class="sect">Выходные данные</div>'+rich(p.outputSpec);
  if(p.scoring) h+='<div class="sect">Система оценивания</div>'+rich(p.scoring);
  else if(p.groups&&p.groups.length) h+='<div class="sect">Система оценки</div>'+rich(p.groups.map(g=>'Решения, правильно работающие '+g.desc+', будут оцениваться в '+g.pts+' '+plural(g.pts,'балл','балла','баллов')+'.').join('\n\n'));
  if(p.samples&&p.samples.length){
    h+='<div class="sect">'+(p.samples.length>1?'Примеры':'Пример')+'</div>';
    p.samples.forEach((s,i)=>{
      h+='<div class="sample"><div class="in"><div class="ttl"><span>Входные данные</span><button data-copy="'+i+'" data-k="in">Копировать</button></div><pre>'+esc(s.in)+'</pre></div>'+
         '<div class="out"><div class="ttl"><span>Выходные данные</span><button data-copy="'+i+'" data-k="out">Копировать</button></div><pre>'+esc(s.out)+'</pre></div></div>';
    });
  }
  if(p.note) h+='<div class="sect">Примечание</div><div class="note">'+rich(p.note)+'</div>';
  return h;
}

/* ================= стиль-линтер (под твой префикс) ================= */
function lintCode(code){
  const out=[];
  const hasDef=/#define\s+int\s+long\s+long/.test(code);
  const lines=code.split('\n');
  lines.forEach((raw,i)=>{
    if(/^\s*(#|using\s|const\s)/.test(raw)) return;
    const line=raw.replace(/\/\/.*$/,'').replace(/"(?:[^"\\]|\\.)*"/g,'""');
    const add=(m)=>out.push({line:i+1,msg:m});
    if(/\bpush_back\b/.test(line)) add('push_back → pb');
    if(/\bpush_front\b/.test(line)) add('push_front → pf');
    if(/\.first\b/.test(line)) add('.first → .ff');
    if(/\.second\b/.test(line)) add('.second → .ss');
    if(/\bmake_pair\b/.test(line)) add('make_pair → mp');
    if(/\bvector\s*<\s*vector\s*<\s*int\s*>\s*>/.test(line)) add('vector<vector<int>> → vvi');
    else if(/\bvector\s*<\s*int\s*>/.test(line)) add('vector<int> → vi');
    if(/\bvector\s*<\s*pair\s*<\s*int\s*,\s*int\s*>\s*>/.test(line)) add('vector<pair<int, int>> → vpii');
    else if(/\bpair\s*<\s*int\s*,\s*int\s*>/.test(line)) add('pair<int, int> → pii');
    if(/\.size\s*\(\s*\)/.test(line)) add('.size() → sz(x)');
    if(/(\w+)\.begin\(\)\s*,\s*\1\.end\(\)/.test(line)) add('x.begin(), x.end() → all(x)');
    if(/\bfor\s*\(\s*int\s+(\w+)\s*=\s*[^;]+;\s*\1\s*<\s*[^;]+;\s*(?:\1\+\+|\+\+\1)\s*\)/.test(line)) add('цикл for → FOR(i, a, b)');
    if(hasDef){
      if(/\bint\s+main\b/.test(line)) add('int main → signed main (у тебя #define int long long)');
      if(/\blong\s+long\b/.test(line)) add('long long → int (у тебя #define int long long)');
    }
  });
  return out;
}

/* ================= редактор ================= */
function createEditor(host, opts){
  host.innerHTML='<div class="ed"><pre class="gut">1</pre><div class="cw"><pre class="hl" aria-hidden="true"><code></code></pre><textarea class="ta" spellcheck="false" autocapitalize="off" autocomplete="off" autocorrect="off" wrap="off"></textarea></div></div>'+
    '<div class="sugbar"></div><div class="qkeys"></div>'+
    '<details class="lint"><summary>Стиль: <b>0</b> замечаний</summary><div class="lintlist"></div></details>';
  const ta=host.querySelector('.ta'), hlc=host.querySelector('.hl code'), gut=host.querySelector('.gut'), sug=host.querySelector('.sugbar'),
        qk=host.querySelector('.qkeys'), lint=host.querySelector('.lint'), lintlist=host.querySelector('.lintlist');
  ta.value=(opts.value||'').replace(/[ \t]{40,}(?=\n|$)/g,'');   // длинные хвосты пробелов уводят экран вправо, и код будто пропадает
  const lang=opts.lang||'cpp';
  if(lang==='py') lint.style.display='none';
  const SN=lang==='py'?PY_SNIPS:SNIPS, WD=lang==='py'?PY_WORDS:WORDS;
  let curSug=[];

  let inIns=false;
  function ins(text){
    ta.focus(); inIns=true;
    let ok=false;
    try{ok=document.execCommand('insertText',false,text);}catch(e){}
    if(!ok){const s=ta.selectionStart,e=ta.selectionEnd;ta.setRangeText(text,s,e,'end');ta.dispatchEvent(new Event('input',{bubbles:true}));}
    inIns=false;
  }
  function lineNums(){
    const n=ta.value.split('\n').length;
    if(gut._n!==n){let s='';for(let i=1;i<=n;i++)s+=i+'\n';gut.textContent=s.slice(0,-1);gut._n=n;}
  }
  function curWord(){
    const s=ta.selectionStart;
    if(s!==ta.selectionEnd) return null;
    const m=/[A-Za-z_][A-Za-z0-9_]*$/.exec(ta.value.slice(Math.max(0,s-40),s));
    return m?{w:m[0],start:s-m[0].length,pos:s}:null;
  }
  function candidates(w){
    const out=[],seen=new Set();
    const add=(name,text,snip)=>{if(!seen.has(name)){seen.add(name);out.push({name,text,snip});}};
    const lw=w.toLowerCase();
    const test=(n,ci)=>ci?n.toLowerCase().startsWith(lw):n.startsWith(w);
    for(const ci of [false,true]){
      SN.forEach(s=>{if(test(s.name,ci)) add(s.name,s.text,true);});
      WD.forEach(n=>{if(n!==w&&test(n,ci)) add(n,n,false);});
      if(out.length>=8) break;
    }
    if(out.length<8){
      const ids=new Set(ta.value.match(/[A-Za-z_]\w{2,}/g)||[]);
      ids.forEach(n=>{if(n!==w&&n.toLowerCase().startsWith(lw)&&out.length<8) add(n,n,false);});
    }
    return out.slice(0,8);
  }
  function renderSug(){
    const cw=curWord();
    curSug=[];
    if(cw&&(cw.w.length>=2||/^[A-Z]$/.test(cw.w))) curSug=candidates(cw.w);
    if(!curSug.length){sug.innerHTML='<span class="hint">Подсказки появятся, когда начнёшь печатать (FOR, pb, DSU, main...)</span>';return;}
    sug.innerHTML=curSug.map((c,i)=>'<button class="sug'+(c.snip?' snip':'')+'" data-i="'+i+'">'+esc(c.name)+'</button>').join('');
  }
  function accept(c){
    const cw=curWord(); if(!cw) return;
    const ls=ta.value.lastIndexOf('\n',cw.start-1)+1;
    const indent=ta.value.slice(ls,cw.start).match(/^\s*/)[0];
    let text=c.text; const idx=text.indexOf(CARET);
    let caretOff=-1;
    if(idx>=0){caretOff=text.slice(0,idx).replace(/\n/g,'\n'+indent).length;text=text.replace(CARET,'');}
    text=text.replace(/\n/g,'\n'+indent);
    ta.setSelectionRange(cw.start,cw.pos);
    ins(text);
    if(caretOff>=0){const p=cw.start+caretOff;ta.setSelectionRange(p,p);}
    renderSug();
  }
  const esc2=t=>t.replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;');
  function paint(){ try{ hlc.innerHTML=highlight(ta.value,lang)+'\n'; }catch(e){ hlc.innerHTML=esc2(ta.value)+'\n'; } }
  function sync(){ const x=Math.max(0,ta.scrollLeft),y=Math.max(0,ta.scrollTop); hlc.style.transform='translate('+(-x)+'px,'+(-y)+'px)'; gut.scrollTop=y; }
  // страховка: текст в textarea прозрачный, его показывает подсветка; если слой разошёлся с текстом или сдвинулся (прокрутка/клавиатура на телефоне), чиним сразу
  function verify(){
    if(hlc.textContent!==ta.value+'\n') paint();
    lineNums(); sync();
  }
  const later=()=>{ requestAnimationFrame(()=>{ verify(); requestAnimationFrame(verify); }); };
  function changed(){
    lineNums(); paint(); sync(); renderSug();
    clearTimeout(changed._t);
    changed._t=setTimeout(()=>{
      const L=lang==='py'?[]:lintCode(ta.value);
      lint.classList.toggle('bad',L.length>0);
      lint.querySelector('summary').innerHTML='Стиль: <b>'+L.length+'</b> '+(L.length===1?'замечание':'замечаний');
      lintlist.innerHTML=L.length?L.slice(0,60).map(x=>'<div>строка '+x.line+': '+esc(x.msg)+'</div>').join(''):'<div>Всё в твоём стиле.</div>';
      if(opts.onChange) opts.onChange(ta.value);
    },250);
  }
  ta.addEventListener('input',()=>{ changed(); later(); });
  ta.addEventListener('focus',later); ta.addEventListener('keyup',later); ta.addEventListener('blur',later);
  window.addEventListener('resize',later); if(window.visualViewport) window.visualViewport.addEventListener('resize',later);
  ta.addEventListener('click',renderSug);
  ta.addEventListener('keyup',e=>{if(e.key.startsWith('Arrow'))renderSug();});
  ta.addEventListener('scroll',sync);
  ta.addEventListener('keydown',e=>{
    if(e.key==='Tab'&&!e.shiftKey){
      e.preventDefault(); if(e.repeat) return;
      if(curSug.length&&curWord()) accept(curSug[0]); else ins('    ');
    }
  });
  ta.addEventListener('beforeinput',e=>{
    if(e.isComposing||inIns) return;
    const v=ta.value,s=ta.selectionStart,en=ta.selectionEnd;
    if(e.inputType==='insertText'&&e.data&&e.data.length===1){
      const ch=e.data,next=v[en]||'',prev=v[s-1]||'';
      const pairs={'(':')','[':']','{':'}','"':'"',"'":"'"};
      if(')]}"\''.includes(ch)&&s===en&&next===ch){e.preventDefault();ta.setSelectionRange(s+1,s+1);return;}
      if(pairs[ch]){
        if(s!==en){e.preventDefault();ins(ch+v.slice(s,en)+pairs[ch]);return;}
        const okNext=next===''||/\s|[)\]};,]/.test(next);
        const quoteAfterWord=(ch==='"'||ch==="'")&&/\w/.test(prev);
        if(okNext&&!quoteAfterWord){e.preventDefault();ins(ch+pairs[ch]);ta.setSelectionRange(s+1,s+1);return;}
      }
    }
    if(e.inputType==='insertLineBreak'||e.inputType==='insertParagraph'){
      e.preventDefault();
      const ls=v.lastIndexOf('\n',s-1)+1;
      const indent=v.slice(ls,s).match(/^\s*/)[0].slice(0,40);
      // хвостовые пробелы вокруг курсора убираем вместе с Enter
      let a=s,z=en; while(a>ls&&/[ \t]/.test(v[a-1])) a--; while(/[ \t]/.test(v[z]||'')) z++;
      const tail=v[z]===undefined||v[z]==='\n';
      if(a<s||(tail&&z>en)){
        ta.setSelectionRange(a,tail?z:en); const opn=v[a-1]==='{'||(lang==='py'&&v[a-1]===':');
        ins('\n'+indent+(opn?'    ':'')); ta.scrollLeft=0; return;
      }
      setTimeout(()=>{ta.scrollLeft=0;},0);
      if(lang==='py'&&v[s-1]===':'){ins('\n'+indent+'    ');}
      else if(v[s-1]==='{'){
        if(v[en]==='}'){ins('\n'+indent+'    \n'+indent);const p=s+1+indent.length+4;ta.setSelectionRange(p,p);}
        else ins('\n'+indent+'    ');
      } else ins('\n'+indent);
    }
  });
  // подсказки и быстрые клавиши: pointerdown, чтобы не терять фокус textarea
  const press=(el,fn)=>{
    el.addEventListener('mousedown',e=>e.preventDefault());
    el.addEventListener('pointerdown',e=>{e.preventDefault();fn(e);});
  };
  sug.addEventListener('mousedown',e=>e.preventDefault());
  sug.addEventListener('pointerdown',e=>{
    const b=e.target.closest('.sug'); if(!b) return;
    e.preventDefault(); accept(curSug[+b.dataset.i]);
  });
  const KEYS=['Tab','{','}','(',')','[',']','<','>',';','&','|','!','=','+','-','*','/','%','"',"'",',',':','#','_','\\'];
  KEYS.forEach(k=>{
    const b=document.createElement('button');b.textContent=k==='Tab'?'⇥':k;b.title=k;
    press(b,()=>{
      if(k==='Tab'){ if(curSug.length&&curWord()) accept(curSug[0]); else ins('    '); return; }
      const s=ta.selectionStart,en=ta.selectionEnd,v=ta.value,next=v[en]||'';
      if(')]}"\''.includes(k)&&s===en&&next===k){ta.setSelectionRange(s+1,s+1);return;}
      const pairs={'(':')','[':']','{':'}','"':'"',"'":"'"};
      if(pairs[k]&&s===en&&(next===''||/\s|[)\]};,]/.test(next))){ins(k+pairs[k]);ta.setSelectionRange(s+1,s+1);return;}
      ins(k);
    });
    qk.appendChild(b);
  });
  lineNums(); renderSug(); changed();
  return {
    el:ta,
    getValue:()=>ta.value,
    setValue(v){ta.value=v;changed();},
    focus:()=>ta.focus(),
    gotoLine(n,col){
      const L=ta.value.split('\n'); let p=0; for(let i=0;i<n-1&&i<L.length;i++) p+=L[i].length+1;
      p=Math.min(ta.value.length,p+(col||0)); ta.focus(); ta.setSelectionRange(p,p);
      ta.scrollTop=Math.max(0,(n-1)*20-ta.clientHeight/3); ta.scrollLeft=0; sync();
    },
    insertAt(idx,text){ta.focus();ta.setSelectionRange(idx,idx);ins(text);},
    placeCaretAtMarker(){const i=ta.value.indexOf(CARET);if(i>=0){ta.setRangeText('',i,i+1,'start');ta.setSelectionRange(i,i);ta.dispatchEvent(new Event('input',{bubbles:true}));}}
  };
}

