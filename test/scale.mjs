// 縮尺の試験：図面枠の表記より、図面の寸法（数字と寸法線の長さ）を信じる。部分詳細図・縮小印刷・手入力の誤り（2026-12-23 から）
// 使い方：node test/scale.mjs   （部品 ws は dxf-takeoff の試験と同じ %LOCALAPPDATA%\dxf-takeoff。CHROME で場所を変えられる）
import {ok, near, finish, sleep, chrome, drawing, page} from './_kit.mjs';
const PT=72/25.4, V=[3640,2730,910,1820,4550,1365,2275,455];
const grid=N=>d=>{ d.dims(60,60,V,N); d.dims(40,90,[2700,1800,3600,900],N,{vert:true}); };
const title=t=>d=>d.text(t,d.W-90,d.H-14,3.5);
const P=(...f)=>page(async d=>{ for (const x of f) await x(d); });
const doc=await drawing([
  P(grid(50), title('A1:1/50')),                                     // 1 表記と寸法が合う
  P(grid(75), title('A1:1/50')),                                     // 2 表記は 1/50、図は 1/75
  P(d=>{ d.dims(60,60,[...V,1500,3100,2400],103.1); d.dims(40,90,[2700,1800,3600,900],103.1,{vert:true}); }, title('A1:1/100')),  // 3 用紙に合わせて縮小印刷（1/103.1）
  P(d=>{ d.dims(60,60,[600,600,600,600,600,600],3.33,{comma:false}); }),   // 4 同じ数字ばかり（部材の記号の寸法）→ 縮尺と決めない
  P(grid(20), title('A1:1/20'), d=>{ d.dims(520,420,[600,450,300,250],10); d.line(500,440,640,440); d.text('S=1/10',540,470,3); }),   // 5 部分詳細図 1/10
  P(d=>{ for (let i=0;i<14;i++) d.line(100+i*20,100,100+i*20,300); }),  // 6 縮尺も寸法もない
  P(d=>{ d.dims(60,60,V,50,{end:'dot',comma:false}); d.dims(40,90,[2700,1800,3600,900],50,{vert:true,end:'dot'}); }), // 7 表記なし・黒丸の寸法 → 寸法だけで 1/50
  P(d=>{ d.dims(60,60,V.map(v=>v/10),10,{comma:false}); d.dims(40,90,[270,180,360,90],10,{vert:true,comma:false}); }, title('A1:1/100')),   // 8 寸法が cm の図面（1/100 の表記・364＝3.64m）
  P(grid(20), d=>{ d.text('S=1/10',540,470,3); }),   // 9 図面枠の表記はなく、詳細図の注記だけがある
  P(d=>{ d.text('S=1/2',100,100); d.text('S=1/2',300,100); d.dims(100,200,[600,450],50); }),     // 10 注記だけ・確かめる寸法が足りない
]);
const B=await chrome(); await B.go(); await B.open('縮尺の試験.pdf',doc);
const get=n=>B.ev(n=>{ const s=window.__S.scales[n], d=window.__S.detect[n]; return {k:s?s.mmPerUnit/(25.4/72):null, label:s&&s.label, badge:document.querySelector('#bScale').textContent, cls:document.querySelector('#bScale').className, bar:[...document.querySelectorAll('#nbar .nt')].map(x=>x.textContent).join('｜')}; },n);
const act=t=>B.ev(t=>{ const b=[...document.querySelectorAll('#nbar button')].find(b=>b.textContent.includes(t)); if (b) b.click(); return !!b; },t);
// ---- 自動の判定 ----
await B.page(1); let r=await get(1); ok(near(r.k,50,.05) && !r.bar && /✓/.test(r.badge), `表記 1/50 と寸法が合う → 1/50・確かめ済みの印（${r.badge}）`);
await B.page(2); r=await get(2); ok(near(r.k,75,.1), `図面枠は 1/50 でも、寸法が 1/75 → 1/75 にする（${r.k&&r.k.toFixed(2)}）`);
ok(/A1:1\/50/.test(r.bar) && /1\/75/.test(r.bar), `食い違いを、消えない帯で知らせる「${r.bar}」`);
await act('確認した'); await sleep(80); ok(!(await get(2)).bar, '「確認した」で消える'); await B.page(1); await B.page(2); ok(!(await get(2)).bar, 'ページを移って戻っても、もう出ない');
await B.page(3); r=await get(3); ok(near(r.k,103.1,.25), `縮小印刷の PDF（1/100 の図が 1/103.1）→ ${r.k&&r.k.toFixed(2)}`);
await B.page(4); r=await get(4); ok(r.k===null, `同じ数字ばかりの寸法では、縮尺を決めない（${r.label}）`);
await B.page(7); r=await get(7); ok(near(r.k,50,.05), `表記がなくても、黒丸の寸法線から 1/50（${r.k&&r.k.toFixed(2)}）`);
await B.page(8); r=await get(8); ok(near(r.k,100,.1) && !r.bar && /✓/.test(r.badge), `寸法が cm で書かれた図面は、表記どおり 1/100（${r.k&&r.k.toFixed(1)}・${r.badge}）`);
await B.page(9); r=await get(9); ok(near(r.k,20,.05) && !r.bar, `詳細図の注記（S=1/10）しかない図は、寸法どおり 1/20 にして、食い違いとは言わない（${r.k&&r.k.toFixed(1)}${r.bar}）`);
await B.page(10); r=await get(10); ok(near(r.k,2,.01) && !/✓/.test(r.badge) && /未照合|\?|？/.test(r.badge), `注記だけのページは「未照合」と分かる（${r.badge}）`);
// ---- 部分詳細図 ----
await B.page(5); r=await get(5); ok(near(r.k,20,.05), '主な縮尺は 1/20');
const line=async(x1,y1,x2,y2)=>{ await B.ev(()=>{ window.__zk.setTool('dist'); window.__S.snapOn=false; }); for (const [x,y] of [[x1,y1],[x2,y2]]){ const p=await B.at(x*PT,y*PT); await B.click(p.x,p.y); } return B.ev(()=>{ const L=window.__S.meas[window.__S.page]||[], m=L[L.length-1]; if (!m) return null; const h=document.querySelector('#list .mi:last-child, #list > :last-child'); return {n:L.length, sc:m.sc||null, txt:h&&h.textContent}; }); };
let q=await line(520,424,580,424); ok(q && q.sc && q.sc.N===10 && /60\d(\.\d)? mm|59\d(\.\d)? mm|600/.test(q.txt), `部分詳細図（1/10）の中を測ると 1/10 で計算（60mm → 600）「${q&&q.txt}」`);
q=await line(60,64,120,64); ok(q && !q.sc && /1,(19|20)\d/.test(q.txt), `外は 1/20 のまま（60mm → 1,200）「${q&&q.txt}」`);
ok(await B.ev(()=>/1,(79|80)\d/.test(document.querySelector('#tot').textContent)), '長さの合計は、それぞれの縮尺で直した長さの和（1,800）');
await B.ev(()=>{ const S=window.__S; S.sel=S.meas[5][0].id; document.querySelector('#uDec').onchange(); }); ok(await B.ev(()=>{ const s=document.querySelector('#props #pScl'); if (!s) return false; s.value=''; s.onchange(); return !window.__S.meas[5][0].sc; }), '計測ごとに、縮尺（ページと同じ／1/10 …）を選べる');
// ---- 縮尺が決まっていないとき ----
await B.page(6); r=await get(6); ok(r.k===null && !r.bar, '縮尺も寸法もないページ：測るまでは何も出さない');
q=await line(100,100,200,100); r=await get(6); ok(/紙面/.test(q.txt), `実際の長さに見えないよう「紙面」と付ける「${q.txt}」`); ok(/縮尺が決まっていません/.test(r.bar), `帯で知らせる「${r.bar}」`);
// ---- 手入力の誤り ----
await B.page(1); await B.ev(()=>{ const S=window.__S; S.scales[1]={mmPerUnit:25.4/72*100,N:100,label:'1/100'}; }); await B.page(6); await B.page(1); r=await get(1);
ok(/1\/100/.test(r.bar) && /1\/50/.test(r.bar) && /2\.00 倍/.test(r.bar) && near(r.k,100,.01), `手で 1/100 にすると「${r.bar}」。勝手には直さない`);
ok(/⚠|食い違い/.test(r.badge), `縮尺のボタンにも印（${r.badge}）`);
ok(await act('1/50 に直す'), '「直す」がある'); await sleep(80); r=await get(1); ok(near(r.k,50,.05) && !r.bar, '押すと 1/50');
// ---- 縮尺の画面 ----
await B.ev("document.querySelector('#bScale').click();1"); await sleep(100);
ok(await B.ev(()=>/寸法 ?\d+\/\d+件/.test(document.querySelector('#dlg').textContent)), '縮尺の画面に、寸法で確かめた件数が出る');
await B.ev(()=>{ document.querySelector('#dlg [data-tab=ratio]').click(); }); ok(await B.ev(()=>{ const a=document.querySelector('#fRange'); return !!a && a.value==='page'; }), '縮尺の指定は、標準で「このページだけ」（全ページをうっかり書き換えない）');
await B.ev(()=>{ document.querySelector('#fN').value='30'; document.querySelector('#bOk').click(); }); await sleep(100); r=await get(1); const r2=await get(2); ok(near(r.k,30,.01) && near(r2.k,75,.1), 'このページだけ 1/30・ほかのページはそのまま');
await B.ev("window.__zk.undo&&window.__zk.undo();1");
// ---- 前の版が表記で決めた縮尺（1/50）で測ってあった図面を、新しい版で開く ----
await B.page(2); const k0=await B.ev(()=>{ const S=window.__S, k=25.4/72; S.scales[2]={mmPerUnit:k*50,N:50,paper:'',label:'1/50（自動）',auto:true,src:'図面枠「A1:1/50」（このページの用紙）'}; S.meas[2]=[{id:900,kind:'dist',page:2,name:'前の計測',inc:true,color:'#e6194b',pts:[{x:100,y:300},{x:100+1000/(50*k),y:300}]}]; delete S.detect[2]; return 1; });
await B.page(1); await B.page(2); r=await get(2); ok(near(r.k,75,.1) && /1件の長さ・面積も変わりました/.test(r.bar), `前の版の縮尺で測ってあったページは、直して知らせる「${r.bar}」`);
ok(await act('元に戻す'), '元に戻せる'); await sleep(120); r=await get(2); ok(near(r.k,50,.01), `戻すと 1/50（${r.label}）`);
// ---- 開いていないページの縮尺も、計測があれば裏で確かめて直す ----
{ const d2=await drawing([P(grid(50), title('A1:1/50')), P(grid(75), title('A1:1/50'))]); await B.open('裏で確かめる.pdf',d2); await B.until('!!window.__S.markInfo',10000); await sleep(600); await B.ev(()=>{ const S=window.__S, k=25.4/72; S.scales[2]={mmPerUnit:k*50,N:50,paper:'',label:'1/50（自動）',auto:true,src:'図面枠「A1:1/50」'}; S.meas[2]=[{id:901,kind:'dist',page:2,name:'前の計測',inc:true,color:'#e6194b',pts:[{x:100,y:300},{x:400,y:300}]}]; window.__zk.save(); }); await sleep(900); await B.open('別の図面.pdf',doc); await B.open('裏で確かめる.pdf',d2);
  const okk=await B.until("window.__S.detect[2] && window.__S.scales[2] && Math.abs(window.__S.scales[2].mmPerUnit/(25.4/72)-75)<.2",20000); ok(okk && await B.ev("window.__S.page")===1, `1ページを開いたまま、計測のある2ページの縮尺を 1/75 に直す`); await sleep(100); ok(/P2/.test(await B.ev("[...document.querySelectorAll('#nbar .nt')].map(x=>x.textContent).join()")), `直したことを知らせる「${await B.ev("[...document.querySelectorAll('#nbar .nt')].map(x=>x.textContent).join()")}」`); }
ok(!B.errs.length, 'エラーが出ない '+B.errs.slice(0,2).join(' / ')); ok(!B.out.filter(u=>!/accounts\.google|cloudflareaccess/.test(u)).length, '外へ通信しない '+B.out.slice(0,3).join(' '));
await B.close(); finish();
