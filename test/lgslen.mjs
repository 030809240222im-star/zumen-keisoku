// ランナー・振れ止め（胴縁）の定尺（3000／4000）の本数と、一般壁（12.5 片面・両面、12.5+12.5 片面・両面）の試験（2026-12-18 から）
// 使い方：node test/lgslen.mjs   （部品 jsdom は dxf-takeoff の試験と同じ %LOCALAPPDATA%\dxf-takeoff）
import fs from 'node:fs'; import path from 'node:path'; import {createRequire} from 'node:module'; import {fileURLToPath} from 'node:url';
const ROOT=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
const {JSDOM}=createRequire(path.join(process.env.DXF_TAKEOFF_DEPS||path.join(process.env.LOCALAPPDATA||'','dxf-takeoff'),'package.json'))('jsdom');
let bad=0; const ok=(c,m)=>{ console.log((c?'OK  ':'NG  ')+m); if(!c) bad++; }; const sleep=ms=>new Promise(r=>setTimeout(r,ms));
const errs=[]; const dom=new JSDOM(fs.readFileSync(path.join(ROOT,'index.html'),'utf8').replace(/<script src="https:[^"]+"><\/script>/g,''),{url:'http://127.0.0.1:5500/',runScripts:'dangerously',pretendToBeVisual:true,beforeParse(w){
  const ctx=new Proxy({}, {get:(t,k)=> k==='measureText'? ()=>({width:10}) : k==='getImageData'||k==='createImageData'? ()=>({data:new Uint8ClampedArray(4)}) : k==='canvas'? {width:1,height:1} : (k in t? t[k] : ()=>{}), set:(t,k,v)=>{ t[k]=v; return true; }});
  w.HTMLCanvasElement.prototype.getContext=()=>ctx; w.ResizeObserver=class{observe(){}}; w.matchMedia=()=>({matches:false,addEventListener(){},addListener(){}}); w.Element.prototype.scrollIntoView=()=>{}; w.indexedDB=undefined; w.fetch=()=>Promise.reject(new Error('x')); w.addEventListener('error',e=>errs.push(e.message)); }});
await sleep(300); const {__S:S, __zk:Z}=dom.window, d=dom.window.document;
S.W=20000; S.H=20000; S.nPages=1; S.page=1; S.isPdf=false; S.name='試験図面'; S.scales[1]={mmPerUnit:1,label:'1:1'}; S.meas={1:[]};
let id=1; const wall=(pts,w)=>({id:id++,page:1,kind:pts.length>2?'poly':'dist',name:'壁 '+id,pts:pts.map(([x,y])=>({x,y})),wall:{base:'start',openings:[],...w}});
const L=5460, one=w=>Z.computeWall(wall([[0,0],[L,0]],w)); const near=(a,b,t=1)=>Math.abs(a-b)<=t;
const rowX=(c,k,f)=>Z.cutList(c,k).parts.filter(f).sort((a,b)=>a.x-b.x).map(p=>Math.round(p.w));

// ---- 一般壁 4種 ----
const gen=[['gen-1',1,1,303],['gen-2',2,1,303],['gen-11',1,2,455],['gen-22',2,2,455]];
for (const [sys,sides,lay,pitch] of gen){ const c=one({sys,h:2700}); const per=k=>c.layers.filter(l=>l[0]===k).length;
  ok(c.sys && c.sys.sides===sides && c.sys.layersPerSide===lay && c.sys.pitch===pitch && per('A')===lay && per('B')===(sides===2? lay : 0), `${c.sys&&c.sys.name}：${sides===2?'両面':'片面'}${lay}枚張・@${pitch}（層 ${c.layers.join('・')}）`);
  ok(c.layers.every(k=>c.boards[k].board.n==='タイガーボード 12.5mm' && c.boards[k].sheets>0), `${c.sys.name}：タイガーボード 12.5mm の枚数が出る`); }
{ const c=one({sys:'gen-1',h:2700}); ok(c.layers[0]==='A張' && c.boards['A張'].offStud===0, '1枚張りの層は「A張」で、目地はスタッドの上'); }
// ---- 定尺の本数 ----
{ const c=one({sys:'gen-2',h:2700});   // L=5460、振れ止め 1段（1200）・2段目は 2400 < 2700-200
  const L0=Z.LGSL.runner; Z.LGSL.runner=4000; Z.LGSL.sway=4000;
  let b=Z.lgsBars(c,1); const r=b.find(x=>x.name.startsWith('ランナー')), s=b.find(x=>x.name.startsWith('振れ止め'));
  ok(r.q===Math.ceil(5460*2/4000) && r.q===3 && /L=4,000/.test(r.spec), `ランナー 5,460×2=10,920 ÷4,000 → ${r.q}本（${r.spec}）`);
  ok(s.q===Math.ceil(5460*c.sway.length/4000), `振れ止め ${c.sway.length}段 → ${s.q}本`);
  Z.LGSL.runner=3000; Z.LGSL.sway=3000; b=Z.lgsBars(c,1);
  ok(b[0].q===4 && /L=3,000/.test(b[0].spec), `定尺 3,000：ランナー 10,920÷3,000 → ${b[0].q}本`);
  const q=Z.quantities(c,{});
  ok(!/長さ合計/.test(q.tsv) && !/\tm$/m.test(q.tsv.split('\n').filter(l=>/スタッド|ランナー|振れ止め/.test(l)).join('\n')), '割付図の数量表：スタッド・ランナー・振れ止めに長さ（m）の行がない');
  ok(/ランナー（上下）\t.*L=3,000\t4\t本/.test(q.tsv), 'ランナーは本数（L=3,000・4本）');
  ok(q.html.includes('data-lgsl="runner"') && q.html.includes('data-lgsl="sway"'), '割付図の数量表に定尺の選択が出る');
  Z.LGSL.runner=L0; }
// ---- 数量のまとめ：壁をまたいで足してから切り上げ ----
{ S.meas={1:[wall([[0,0],[3000,0]],{sys:'gen-2',h:2700}), wall([[0,2000],[3000,2000]],{sys:'gen-2',h:2700})]}; Z.LGSL.runner=4000;
  const Q=Z.qtySum('all'), r=Q.rows.find(x=>x.name==='ランナー（上下）');
  ok(r && r.unit==='本' && Math.ceil(r.w-1e-9)===3, `2本の壁 3,000×2×2=12,000÷4,000 → 3本（壁ごとに切り上げると 4本）：${r&&r.w}`);
  ok(!Q.rows.some(x=>/長さ合計/.test(x.name)) && !Q.rows.some(x=>x.unit==='m' && /スタッド|ランナー|振れ止め/.test(x.name)), '数量のまとめに長さの合計の行がない');
  const csv=Z.qtyCsvRows(Q).map(x=>x.join(',')).join('\n'); ok(/ランナー（上下）,.*L=4,000.*,3,,3,本/.test(csv), 'CSV：ランナー 3本');
  Z.openQtySum(); await sleep(200); const sel=d.querySelector('#qsLen [data-lgsl="runner"]'); ok(!!sel, '数量のまとめに定尺の選択が出る');
  sel.value='3000'; sel.dispatchEvent(new dom.window.Event('change')); await sleep(200);
  ok(Z.LGSL.runner===3000 && /12,000|L=3,000/.test(d.querySelector('#qsBody').textContent) && JSON.parse(dom.window.localStorage.getItem('pdfmeasure:lgslen')).runner===3000, '選ぶと数え直し、この端末に覚える');
  const r2=Z.qtySum('all').rows.find(x=>x.name==='ランナー（上下）'); ok(Math.ceil(r2.w-1e-9)===4, '定尺 3,000：12,000÷3,000 → 4本'); }
// ---- 画面 ----
{ const m=S.meas[1][0]; Z.showElevation(m); await sleep(200); const sel=d.querySelector('#eqty [data-lgsl="sway"]'); ok(!!sel, '割付図に定尺の選択が出る');
  sel.value='4000'; sel.dispatchEvent(new dom.window.Event('change')); await sleep(100); ok(Z.LGSL.sway===4000 && d.querySelector('#eqty [data-lgsl="sway"]').value==='4000', '割付図で選ぶと効く'); }
ok(!errs.length, '画面の操作でエラーが出ない '+errs.join(' / '));
console.log(bad? `\n不合格 ${bad}件` : '\nすべて合格'); process.exit(bad?1:0);
