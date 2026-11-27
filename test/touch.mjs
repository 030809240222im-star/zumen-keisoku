// 計測中のスクロール・拡大縮小（指・トラックパッド・マウス）の試験。本物の Chrome に指の操作を送って確かめる
// 使い方：node test/touch.mjs   （部品 ws は dxf-takeoff の試験と同じ %LOCALAPPDATA%\dxf-takeoff）
import fs from 'node:fs'; import path from 'node:path'; import http from 'node:http'; import os from 'node:os'; import {spawn} from 'node:child_process'; import {createRequire} from 'node:module'; import {fileURLToPath} from 'node:url';
const ROOT=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..'); const sleep=ms=>new Promise(r=>setTimeout(r,ms));
const WebSocket=createRequire(path.join(process.env.DXF_TAKEOFF_DEPS||path.join(process.env.LOCALAPPDATA||'','dxf-takeoff'),'package.json'))('ws');
let bad=0; const ok=(c,m)=>{ console.log((c?'OK  ':'NG  ')+m); if(!c) bad++; };
const TY={'.html':'text/html; charset=utf-8','.js':'text/javascript','.json':'application/json','.png':'image/png'};
const srv=http.createServer((q,r)=>{ let p=decodeURIComponent(new URL(q.url,'http://x').pathname); if (p==='/') p='/index.html'; if (p==='/sw.js'){ r.writeHead(404); return r.end(); } fs.readFile(path.join(ROOT,p),(e,b)=>{ if (e){ r.writeHead(404); return r.end(); } r.writeHead(200,{'Content-Type':TY[path.extname(p)]||'application/octet-stream'}); r.end(b); }); });
await new Promise(r=>srv.listen(0,'127.0.0.1',r));
const TMP=fs.mkdtempSync(path.join(os.tmpdir(),'ztouch-')), DBG=9100+Math.floor(Math.random()*700), BROWSER=process.env.CHROME||'C:/Program Files/Google/Chrome/Application/chrome.exe';
const br=spawn(BROWSER,['--headless=new',`--remote-debugging-port=${DBG}`,`--user-data-dir=${TMP}`,'--no-first-run','about:blank'],{stdio:'ignore'});
let tg; for (let i=0;i<80&&!tg;i++){ await sleep(200); try{ tg=(await (await fetch(`http://127.0.0.1:${DBG}/json/list`)).json()).find(x=>x.type==='page'); }catch(e){} }
const ws=new WebSocket(tg.webSocketDebuggerUrl,{maxPayload:1e9}); await new Promise(r=>ws.on('open',r)); let n=0; const P=new Map(), ex=[];
ws.on('message',m=>{ const j=JSON.parse(m); if (j.id&&P.has(j.id)){ P.get(j.id)(j); P.delete(j.id); } else if (j.method==='Runtime.exceptionThrown') ex.push((j.params.exceptionDetails.exception||{}).description||j.params.exceptionDetails.text); });
const send=(method,params={})=>new Promise(r=>{ const id=++n; P.set(id,r); ws.send(JSON.stringify({id,method,params})); });
const ev=async e=>{ const r=await send('Runtime.evaluate',{expression:e,awaitPromise:true,returnByValue:true}); return r.result&&r.result.result? r.result.result.value : undefined; };
for (const x of ['Page','Runtime']) await send(x+'.enable');
await send('Emulation.setDeviceMetricsOverride',{width:1200,height:850,deviceScaleFactor:1,mobile:false}); await send('Emulation.setTouchEmulationEnabled',{enabled:true,maxTouchPoints:5});
await send('Page.navigate',{url:'http://127.0.0.1:'+srv.address().port+'/'}); for (let i=0;i<60 && !(await ev('!!window.__zk'));i++) await sleep(200); await sleep(500);
// 図面の代わり（何も描かない白い紙）
await ev(`(()=>{ const S=__S; S.W=3000; S.H=2000; S.nPages=1; S.page=1; S.isPdf=false; S.name='試験'; S.meas={1:[]}; S.zoom=0.4; S.px=50; S.py=50; document.querySelector('#drop').style.display='none'; __zk.setTool('dist'); __zk.zoomAt(1,0,0); return 1; })()`);
const box=JSON.parse(await ev(`JSON.stringify((r=>({x:r.left,y:r.top,w:r.width,h:r.height}))(document.querySelector('#ov').getBoundingClientRect()))`));
const C=(dx,dy)=>({x:box.x+box.w/2+dx, y:box.y+box.h/2+dy});
const view=async()=>JSON.parse(await ev('JSON.stringify({px:__S.px,py:__S.py,z:__S.zoom,d:__S.draft?__S.draft.pts.length:0,m:(__S.meas[1]||[]).length})'));
const touch=async(type,pts)=>{ await send('Input.dispatchTouchEvent',{type, touchPoints:pts.map((p,i)=>({x:p.x,y:p.y,id:p.id??i,radiusX:2,radiusY:2,force:1}))}); await sleep(30); };

ok(await ev('__zk.FP.on===true') && /指でスクロール/.test(await ev("document.querySelector('#tFinger').textContent")), '標準は「指でスクロール」（ボタンがある）');
// 指1本でなぞる → スクロール（点は置かない）
let v0=await view(); const a=C(0,0); await touch('touchStart',[a]); for (let k=1;k<=8;k++) await touch('touchMove',[{x:a.x+k*15,y:a.y+k*8}]); await touch('touchEnd',[]); await sleep(100);
let v1=await view(); ok(Math.abs(v1.px-v0.px-120)<3 && Math.abs(v1.py-v0.py-64)<3 && v1.d===0 && v1.z===v0.z, `計測中に指1本でなぞるとスクロール（${(v1.px-v0.px).toFixed(0)}, ${(v1.py-v0.py).toFixed(0)}）し、点は置かない`);
// 叩く → 点
await touch('touchStart',[C(-100,-50)]); await touch('touchEnd',[]); await sleep(120); let v2=await view(); ok(v2.d===1, '指で叩くと点を置く');
await touch('touchStart',[C(100,60)]); await touch('touchEnd',[]); await sleep(120); let v3=await view(); ok(v3.m===1 && v3.d===0, 'もう一度叩くと距離が測れる');
// 2本指：拡大縮小と移動を同時に
v0=await view(); const p1=C(-100,0), p2=C(100,0); await touch('touchStart',[{...p1,id:1},{...p2,id:2}]);
for (let k=1;k<=6;k++) await touch('touchMove',[{x:p1.x-k*12,y:p1.y-k*10,id:1},{x:p2.x+k*12,y:p2.y-k*10,id:2}]);
let v4=await view(); ok(v4.z>v0.z*1.3 && Math.abs(v4.py-v0.py)>20, `2本指で拡大縮小と移動を同時に（倍率 ${(v4.z/v0.z).toFixed(2)}倍・上下 ${(v4.py-v0.py).toFixed(0)}）`);
// 片方の指を離して、残りの指でスクロールを続ける（指の出来事をページの中で作って確かめる）
await touch('touchEnd',[]); await sleep(100);
const rel=JSON.parse(await ev(`(()=>{ const ov=document.querySelector('#ov'), r=ov.getBoundingClientRect(); ov.setPointerCapture=()=>{}; const cx=r.left+r.width/2, cy=r.top+r.height/2;
  const pe=(type,id,x,y)=>ov.dispatchEvent(new PointerEvent(type,{pointerId:id,pointerType:'touch',isPrimary:id===11,clientX:x,clientY:y,button:type==='pointermove'?-1:0,buttons:type==='pointerup'?0:1,bubbles:true,cancelable:true}));
  pe('pointerdown',11,cx-100,cy); pe('pointerdown',12,cx+100,cy); pe('pointermove',11,cx-130,cy-20); pe('pointermove',12,cx+130,cy-20);
  const a={px:__S.px,py:__S.py,z:__S.zoom}; pe('pointerup',12,cx+130,cy-20); const b={px:__S.px,z:__S.zoom};
  for (let k=1;k<=6;k++) pe('pointermove',11,cx-130-k*10,cy-20); const c={px:__S.px,z:__S.zoom,d:__S.draft?__S.draft.pts.length:0}; pe('pointerup',11,cx-190,cy-20);
  return JSON.stringify({a,b,c,d:__S.draft?__S.draft.pts.length:0,m:(__S.meas[1]||[]).length}); })()`));
ok(Math.abs(rel.c.px-rel.b.px+60)<2 && rel.c.z===rel.b.z && rel.d===0 && rel.m===1, `2本指から1本離しても、残りの指でスクロールを続ける（${(rel.c.px-rel.b.px).toFixed(0)}）。拡大縮小はしない・点は置かない`);
// トラックパッド：2本指のスクロール（横の動きを含む・小さい値）→ 移動、つまむ（Ctrl）→ 拡大縮小。マウスのホイール → 拡大縮小
const wheel=async(dx,dy,mod=0)=>{ const p=C(0,0); await send('Input.dispatchMouseEvent',{type:'mouseWheel',x:p.x,y:p.y,deltaX:dx,deltaY:dy,modifiers:mod}); await sleep(60); };
await sleep(500); v0=await view(); await wheel(12,9.5); await wheel(10,8.5); let v7=await view(); ok(v7.z===v0.z && v7.px<v0.px && v7.py<v0.py, `トラックパッドの2本指は移動（${(v7.px-v0.px).toFixed(0)}, ${(v7.py-v0.py).toFixed(0)}）`);
await wheel(0,-8.5,2); let v8=await view(); ok(v8.z>v7.z, 'トラックパッドでつまむ（Ctrl）と拡大縮小');
await sleep(600); await wheel(0,-120); let v9=await view(); ok(v9.z>v8.z, 'マウスのホイールは拡大縮小（今までどおり）');
// 「指で点合わせ」に切り替える → 今までどおり、なぞって点の位置を合わせる
await ev("document.querySelector('#tFinger').click(); 1"); ok(await ev('__zk.FP.on===false') && /指で点合わせ/.test(await ev("document.querySelector('#tFinger').textContent")), 'ボタンで「指で点合わせ」に切り替えられる');
v0=await view(); const b=C(0,0); await touch('touchStart',[b]); for (let k=1;k<=5;k++) await touch('touchMove',[{x:b.x+k*10,y:b.y}]); await touch('touchEnd',[]); await sleep(120);
let v10=await view(); ok(v10.px===v0.px && v10.d===1, '「指で点合わせ」：なぞってもスクロールせず、離した所に点を置く');
await ev("document.querySelector('#tFinger').click(); 1");
ok(!ex.length, '例外が出ない'+(ex.length? '（'+String(ex[0]).slice(0,160)+'）' : ''));
ws.close(); br.kill(); srv.close(); await sleep(500); try{ fs.rmSync(TMP,{recursive:true,force:true}); }catch(e){}
console.log(bad? `\n${bad}件 不合格` : '\nすべて合格'); process.exit(bad?1:0);
