// 壁の数量（簡易な数え方）の試験：スタッドの列の数・ふかし壁・ノンスタッド・敷目板・吸音材・振れ止め（2026-12-23 から。根拠は吉野 耐火遮音システム 2026年5月版）
// 使い方：node test/walls.mjs   （部品 jsdom は dxf-takeoff の試験と同じ %LOCALAPPDATA%\dxf-takeoff）
import {ok, near, finish, sleep} from './_kit.mjs'; import {app} from './_dom.mjs';
const {S, Z, d, w, errs, wall}=await app(); const L=6060, H=2700;
const mat=(sys,o={})=>{ const c=Z.computeWall(wall([[0,0],[L,0]],{sys,h:H,...o})), m=Z.wallMat? Z.wallMat(c) : []; return {c, m, q:(n,s)=>m.filter(x=>x.name.includes(n)&&(!s||String(x.spec).includes(s))).reduce((a,x)=>a+x.q,0), area:n=>m.filter(x=>x.name.includes(n)).reduce((a,x)=>a+(x.area||0),0), tsv:Z.quantities(c,{}).tsv}; };
const A=L*H/1e6, row=(t,n)=>{ const l=t.split('\n').find(x=>x.split('\t')[1]===n||x.split('\t')[1].startsWith(n)); return l? +l.split('\t')[3] : 0; };
ok(!!Z.wallMat, '試験用に wallMat が出ている');
// ---- 列の数（共通×2・×3・×4）----
{ const one=mat('f-swa').c.studs.length; for (const [sys,n,p] of [['a2k-w2',2,606],['swa-w2',2,606],['dr65',2,455],['dr75',3,455],['dr80',4,455]]){ const r=mat(sys), reg=r.c.studs.filter(s=>['reg','end','corner'].includes(s.kind)).length;
    ok(r.q('スタッド（通し）')===reg*n, `${r.c.sys.name}（${r.c.arr}・@${p}）：スタッドは 1列 ${reg}本 × ${n}列 ＝ ${reg*n}本（${r.q('スタッド（通し）')}）`);
    ok(row(r.tsv,'スタッド（通し）')===reg*n, `割付図の数量表も同じ（${row(r.tsv,'スタッド（通し）')}本）`); } }
{ const r=mat('a2k-w2',{openings:[{mark:'SD',s:2000,w:900,h:2000,sill:0}]}); ok(r.q('開口補強')===4 && row(r.tsv,'開口補強')===4, `開口補強の縦枠も2列ぶん（${r.q('開口補強')}本）`); }
// まぐさ・窓台も列の数だけ（積算 v85 と同じ）。ドア 900（まぐさ 1本）＋窓 1800（まぐさ・窓台の2本）＝ 1列 4.5m。搬入の重さ（開口補強材）も同じ
{ const ops=()=>[{mark:'SD',s:1000,w:900,h:2000,sill:0},{mark:'AW',s:3000,w:1800,h:900,sill:900}], T=[['f-swa',1],['a2k-w2',2],['dr75',3],['dr80',4]], e=[], kg={};
  for (const [sys,n] of T){ const r=mat(sys,{openings:ops()}), a=r.q('まぐさ'), b=row(r.tsv,'開口 まぐさ'); if (!near(a,4.5*n,.001)||!near(b,4.5*n,.006)) e.push(`${sys} ${n}列：${a}m・割付図の表 ${b}m（正しくは ${4.5*n}m）`);
    const Q={rows:[],ceils:[],walls:[wall([[0,0],[L,0]],{sys,h:H,openings:ops()})]}, c=r.c, z=parseInt(c.st.stud), br={100:4.1,90:3.33,75:3.28,65:2.35}[z], jm=c.studs.filter(s=>s.kind==='jamb').reduce((x,s)=>x+s.parts.reduce((y,[p,q])=>y+q-p,0),0)/1000, want=(jm+4.5)*n*br, got=(Z.haulPlan(Q,{bd:4,lgs:8}).lgs.find(x=>x.name==='開口補強材')||{}).kg||0; kg[sys]=got; if (!near(got,want,.01)) e.push(`${sys}：搬入の開口補強材 ${got.toFixed(1)}kg（正しくは ${want.toFixed(1)}kg）`); }
  ok(!e.length, e.length? 'まぐさ・窓台が列の数だけになっていない：'+e.join('、') : `まぐさ・窓台は列の数だけ（1列 4.5m・2列 9m・3列 13.5m・4列 18m）。搬入の開口補強材も（WⅡ ${kg['a2k-w2'].toFixed(1)}kg）`); }
{ const r=mat('a2k-w2'); S.meas[1]=[{...wall([[0,0],[L,0]],{sys:'a2k-w2',h:H})}]; S.sel=S.meas[1][0].id; Z.refreshProps(); const t=d.querySelector('#props').textContent; const n=r.c.studs.length*2; ok(new RegExp(`スタッド${n} 本`).test(t.replace(/\s+/g,m=>m[0]===' '?' ':'')) , `右の欄の「スタッド」も ${n} 本`); }
// ---- ドリーミィ：ふかし壁のボード ----
for (const [sys,f] of [['dr65',2],['dr75',3],['dr80',4]]){ const r=mat(sys); ok(near(r.area('スーパーハード'),A*f,.05) && near(r.area('タイプZ 21'),A*f,.05), `${r.c.sys.name}：ボードは ${f}面ぶん（${r.area('スーパーハード').toFixed(1)}㎡／壁 ${A.toFixed(1)}㎡）`); }
// ---- A60（ノンスタッド・21mm×3枚・片面）----
{ const r=mat('f-a60'); ok(r.c.layers.length===3 && r.c.layers.every(k=>/タイプZ 21/.test(r.c.boards[k].board.n)), `A60：タイプZ 21mm の3枚張り（層 ${r.c.layers.join('・')}）`);
  ok(near(r.area('タイプZ 21'),A*3,.05) && r.q('タイプZ 21')>=Math.ceil(A*3/(0.606*1.82)), `A60：ボードが数えられる（${r.q('タイプZ 21')}枚・${r.area('タイプZ 21').toFixed(1)}㎡）`);
  ok(r.q('ランナー')>0 && r.q('スタッド')===0 && r.q('振れ止め')===0, `A60：ランナーだけ（${r.q('ランナー')}）。スタッド・振れ止めはない`);
  const js=r.c.layers.map(k=>new Set(r.c.boards[k].list.flatMap(p=>[p.x,p.x+p.w]).filter(x=>x>1&&x<L-1).map(Math.round))); let mn=1e9; for (let i=0;i<2;i++) for (const a of js[i]) for (const b of js[i+1]) mn=Math.min(mn,Math.abs(a-b)); ok(mn>=100, `A60：各層の縦目地は100以上ずれる（最小 ${mn}）`); }
// ---- 2026-12-23 に足した一般壁：捨て貼り・上貼りのボードと面の数 ----
for (const [sys,L2] of [['gen-91',[['タイガーボード 9.5',1],['タイガーボード 12.5',1]]],['gen-92',[['タイガーボード 9.5',2],['タイガーボード 12.5',2]]],['gen-hc2',[['ハイクリンボード 12.5',2]]],['gen-wp2',[['防水ボード 12.5',2]]]]){ const r=mat(sys);
  ok(L2.every(([n,k])=>near(r.area(n),A*k,.05)) && r.c.layers.length===L2.reduce((a,x)=>a+x[1],0), `${r.c.sys.name}：${L2.map(([n,k])=>n+' '+(A*k).toFixed(1)+'㎡').join('・')}（@${r.c.pitch}）`); }
ok(/下張/.test(mat('gen-92').c.layers.find(k=>/9\.5/.test(mat('gen-92').c.boards[k].board.n))||''), '9.5 が捨て貼り、12.5 が上貼り');
// ---- 敷目板・吸音材 ----（敷目板は 45×1,820。中間は片側・壁の両端は両側＝積算と同じ）
{ const r=mat('a2k-sk'), n=(r.c.studs.length+2)*Math.ceil(H/1820); ok(r.q('敷目板')===n && n===46, `敷目板タイプ：45×1,820 が ${n}枚（スタッド ${r.c.studs.length}本＋両端2）×${Math.ceil(H/1820)}枚（${r.q('敷目板')}）`); ok(mat('a2k').q('敷目板')===0, '敷目板のない壁種では数えない'); }
{ const g=s=>mat(s).q('吸音材'); ok(near(g('a2k'),A,.05) && near(g('a2k-60'),A*2,.05) && near(g('a2k-sk-60'),A*2,.05) && g('s12t')===0 && g('f-s12')===0, `吸音材：WⅠ ${g('a2k').toFixed(1)}㎡・WⅠ-60 は2枚 ${g('a2k-60').toFixed(1)}㎡・敷目板タイプ-60 も2枚 ${g('a2k-sk-60').toFixed(1)}㎡・吸音材なしの壁種は 0`); }
// ---- スタッド・ランナーの形：カタログの高さの表（P.50 と各壁種のページ）。敷目板タイプ（-60 を除く）は表が無く「100形で5.0mまで」とだけあるので、共通間柱の表（積算と同じ）----
{ const A2=[[3500,65,75],[3900,75,90],[4400,90,100]], S2=[[3300,65,75],[3700,75,90],[4200,90,100]], J=[[4000,65,65],[4500,90,90],[5000,100,100]], X=[[5000,100,100]];
  const T={a2k:A2,'swa-t':A2,'a2k-60':[[3500,65,100],[3900,75,100],[4400,90,100]],'a2k-sk':J,'a2k-sk-60':X,'a2k-w2':[[3500,65,65],[3900,75,75],[4400,90,90],[4500,100,100]],s12w:S2,s12t:S2,'s12w-sk':J,hwz:S2,'hwz-sk':J,hwzt:S2,dr65:X,dr75:X,dr80:X,sw1:J,sw90:[[4500,90,90],[5000,100,100]],'f-s12':J,'f-swa':J,'gen-2':J};
  for (const [sys,rows] of Object.entries(T)){ let lo=2400; const e=[]; for (const [hi,st,ru] of rows){ for (const h of [lo,hi]){ const c=Z.computeWall(wall([[0,0],[L,0]],{sys,h})).st||{}; if (parseInt(c.stud)!==st || parseInt(c.runner)!==ru) e.push(`H${h} ${c.stud||'なし'}・${c.runner||'なし'}（カタログ ${st}形・${ru}形）`); } lo=hi+10; } ok(!e.length, `${sys}：スタッドの形 ${e.length? e.slice(0,3).join('、') : rows.map(([h,a,b])=>`〜${h/1000}m ${a}形${a!==b?'／ランナー'+b+'形':''}`).join('・')}`); } }
// ---- 吸音材の枚数（P.11 の -60 は2枚、ふかし壁のあるドリーミィは空気層ごとに1枚＝75 は2枚・80 は3枚）----
for (const [sys,n] of [['a2k',1],['a2k-60',2],['a2k-sk-60',2],['a2k-w2',1],['swa-w2',0],['dr65',1],['dr75',2],['dr80',3]]){ const r=mat(sys), q=r.q('吸音材'); ok(near(q,r.c.net/1e6*n,.01), `${sys}：吸音材 ${n}枚ぶん（${q.toFixed(1)}㎡／壁 ${(r.c.net/1e6).toFixed(1)}㎡）`); }
{ const r=mat('a2k-60'), x=r.m.find(y=>y.name==='ランナースペーサー'); ok(x && x.spec==='35mm', `A-2000・WⅠ-60：ランナースペーサーは 35mm用（${x?x.spec:'なし'}）`); }
// ---- 振れ止め：積算（dxf-takeoff）と同じ決まり＝1200ごと・上端から400以内は省く・開口の所は引く・千鳥の壁は数えない ----
{ const dan=h=>Z.computeWall(wall([[0,0],[L,0]],{sys:'f-s12',h})).sway.length, T=[[1100,0],[1599,0],[1600,1],[2400,1],[2700,1],[2799,1],[2800,2],[3000,2],[3999,2],[4000,3],[5200,4]]; ok(T.every(([h,n])=>dan(h)===n), `段の数：${T.map(([h])=>h+'→'+dan(h)).join('・')}`);
  const len=(o)=>Z.lgsBars(Z.computeWall(wall([[0,0],[L,0]],{sys:'f-s12',h:3000,...o})),1,true).find(x=>/振れ止め/.test(x.name)).len; ok(near(len({}),L*2,1), `H3000：2段 × 長さ（${len({})}）`); ok(near(len({openings:[{mark:'SD',s:2000,w:900,h:2000,sill:0}]}),L*2-900,1), `ドアの所は、1200 の段だけ引く（${len({openings:[{mark:'SD',s:2000,w:900,h:2000,sill:0}]})}）`);
  ok(mat('a2k').q('振れ止め')===0 && mat('f-s12').q('振れ止め')>0 && mat('a2k-w2').q('振れ止め')>0, '千鳥の壁は、標準では振れ止めを数えない（カタログに記載がなく、積算も数えない）'); if (Z.LGSL) Z.LGSL.chi=true; ok(mat('a2k').q('振れ止め')>0, '選べば、千鳥の壁も数えられる'); if (Z.LGSL) Z.LGSL.chi=false;
  ok(/data-lgsl-chi/.test(Z.quantities(mat('a2k').c,{}).html), '数量表で選べる'); const r=mat('a2k'); ok(r.q('ランナースペーサー')===r.c.studs.length*2 && mat('f-s12').q('ランナースペーサー')===0, `千鳥の壁：ランナースペーサーはスタッド1本に2個（${r.q('ランナースペーサー')}個）`); }
// ---- 積算へ書き出したとき：積算の画面で確かめる壁種（下地が2列以上・高さの表より大きいスタッド）を知らせる ----
{ const keep=Z&&S.meas; S.meas={1:[wall([[0,0],[L,0]],{sys:'a2k-w2',h:H}), wall([[0,2000],[L,2000]],{sys:'sw90',h:H}), wall([[0,4000],[L,4000]],{sys:'f-s12',h:H}), wall([[0,6000],[L,6000]],{sys:'s12w',h:3500}), wall([[0,8000],[L,8000]],{sys:'gen-22',h:4200})]};
  const t=(Z.takeoffWork(null).info.lgs||[]).join('、'); ok(/WⅡ[^、]*65形[^、]*2列/.test(t) && /Sウォール・90[^、]*90形/.test(t) && /S12・WⅠ[^、]*75形/.test(t), `確かめる壁種：${t}`); ok(!/S12（耐火）|一般壁/.test(t), '標準のとおりの壁種は出さない'); S.meas=keep; }
// ---- 1枚張りの一般壁：ボードの欄は1つで、選んだ物が効く ----
{ const m=wall([[0,0],[L,0]],{sys:'gen-2',h:H}); S.meas[1]=[m]; S.sel=m.id; Z.refreshProps(); const p=d.querySelector('#props'); ok(!p.querySelector('#pUpB') && !!p.querySelector('#pLowB'), '1枚張り：ボードの欄は1つ'); ok(!/上張/.test(p.querySelector('.spec,.sysc,.card')? p.querySelector('.spec,.sysc,.card').textContent : p.textContent.split('スタッド間隔')[0]), '1枚張り：壁種の説明に「上張」と書かない');
  const s=p.querySelector('#pLowB'); s.value='WP12'; s.onchange({target:s}); await sleep(50); const c=Z.computeWall(m); ok(c.layers.every(k=>/防水ボード 12.5/.test(c.boards[k].board.n)), `選んだボードが数量に出る（${c.boards[c.layers[0]].board.n}）`); }
ok(!errs.length,'エラーが出ない '+errs.slice(0,2).join(' / ')); finish();
