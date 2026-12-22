// 新しい試験の共通の部品：本物の Chrome を動かす（_chrome）・作り物の図面を作る（_draw）。本物の図面は使わない（リポジトリは公開なので）
import fs from 'node:fs'; import path from 'node:path'; import http from 'node:http'; import os from 'node:os'; import vm from 'node:vm'; import {spawn} from 'node:child_process'; import {createRequire} from 'node:module'; import {fileURLToPath} from 'node:url';
export const ROOT=process.env.APP_ROOT? path.resolve(process.env.APP_ROOT) : path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
const REPO=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
export const sleep=ms=>new Promise(r=>setTimeout(r,ms));
const req=createRequire(path.join(process.env.DXF_TAKEOFF_DEPS||path.join(process.env.LOCALAPPDATA||'','dxf-takeoff'),'package.json'));
let bad=0; export const ok=(c,m)=>{ console.log((c?'OK  ':'NG  ')+m); if(!c) bad++; return !!c; };
export const near=(a,b,t=1)=>Math.abs(a-b)<=t;
export const finish=()=>{ console.log(bad? `\n不合格 ${bad}件` : '\nすべて合格'); process.exit(bad?1:0); };

// ---- pdf-lib（アプリに付いている物）で、作り物の図面を作る ----
export const PDFLib=(()=>{ const m={exports:{}}, g={module:m,exports:m.exports,setTimeout,clearTimeout,console,Uint8Array,TextEncoder,TextDecoder}; g.self=g.window=g; vm.runInThisContext('(function(module,exports,self,window){'+fs.readFileSync(path.join(REPO,'lib','pdf-lib.min.js'),'utf8')+'\n})',{filename:'pdf-lib'})(m,m.exports,g,g); return Object.keys(m.exports).length? m.exports : g.PDFLib; })();
const PT=72/25.4;
// 紙の上の mm（左上が原点）で描く。scale＝縮尺の分母
export async function drawing(pages, {size=[841,594]}={}){
  const {PDFDocument,StandardFonts,rgb,degrees}=PDFLib; const pdf=await PDFDocument.create(), font=await pdf.embedFont(StandardFonts.Helvetica);
  for (const fn of pages){ const [W,H]=fn.size||size; const p=pdf.addPage([W*PT,H*PT]); const Y=y=>(H-y)*PT;
    const d={ W,H,p,
      line(x1,y1,x2,y2,w=0.18){ p.drawLine({start:{x:x1*PT,y:Y(y1)},end:{x:x2*PT,y:Y(y2)},thickness:w*PT,color:rgb(0,0,0)}); },
      text(s,x,y,h=2.5,rot=0){ p.drawText(String(s),{x:x*PT,y:Y(y),size:h*PT,font,rotate:degrees(rot)}); },
      dot(x,y,r=0.5){ p.drawCircle({x:x*PT,y:Y(y),size:r*PT,color:rgb(0,0,0)}); },
      rect(x,y,w,h,lw=0.18){ d.line(x,y,x+w,y,lw); d.line(x+w,y,x+w,y+h,lw); d.line(x+w,y+h,x,y+h,lw); d.line(x,y+h,x,y,lw); },
      // 続きの寸法線（1本の長い線＋止め）。vals は実寸 mm、N は縮尺
      dims(x,y,vals,N,{h=2.5,comma=true,end='tick',vert=false}={}){ const tot=vals.reduce((a,b)=>a+b,0)/N; let a=0; const P=(t,o)=> vert? [x+o,y+t] : [x+t,y+o];
        d.line(...P(0,0),...P(tot,0)); const mark=t=>{ if (end==='dot') d.dot(...P(t,0)); else d.line(...P(t-0.9,0.9),...P(t+0.9,-0.9)); d.line(...P(t,-2),...P(t,6)); };
        mark(0); for (const v of vals){ const w=v/N, s=comma? v.toLocaleString('en-US') : String(v), tw=font.widthOfTextAtSize(s,h*PT)/PT; if (vert) d.text(s,x-0.8,y+a+w/2+tw/2,h,90); else d.text(s,x+a+w/2-tw/2,y-0.8,h); a+=w; mark(a); } } };
    await fn(d); }
  return Buffer.from(await pdf.save());
}
export const page=(fn,size)=>{ if (size) fn.size=size; return fn; };

// ---- 本物の Chrome ----
const TY={'.html':'text/html; charset=utf-8','.js':'text/javascript','.json':'application/json','.png':'image/png','.webmanifest':'application/manifest+json'};
// CSP=1 で流すと、公開先（Firebase）と同じ安全の設定（CSP）の下で動かす
let _csp=null; if (process.env.CSP){ const m=await import('../tools/fbbuild.mjs'); _csp=m.csp(); }
export async function chrome({csp=_csp, width=1360, height=850, dsf=1, mobile=false, sw=false, accept=true}={}){
  const srv=http.createServer((q,r)=>{ let p=decodeURIComponent(new URL(q.url,'http://x').pathname); if (p==='/') p='/index.html'; if (p==='/sw.js' && !sw){ r.writeHead(404); return r.end(); }
    fs.readFile(path.join(ROOT,p),(e,b)=>{ if (e){ r.writeHead(404); return r.end(); } const h={'content-type':TY[path.extname(p)]||'application/octet-stream','cache-control':'no-store'}; if (csp) h['content-security-policy']=csp; r.writeHead(200,h); r.end(b); }); });
  await new Promise(r=>srv.listen(0,'127.0.0.1',r)); const url=`http://127.0.0.1:${srv.address().port}/`;
  const TMP=fs.mkdtempSync(path.join(os.tmpdir(),'zkit-')), DL=path.join(TMP,'dl'); fs.mkdirSync(DL);
  const DBG=9800+Math.floor(Math.random()*20000), BROWSER=process.env.CHROME||'C:/Program Files/Google/Chrome/Application/chrome.exe';
  const br=spawn(BROWSER,['--headless=new',`--remote-debugging-port=${DBG}`,`--user-data-dir=${path.join(TMP,'p')}`,'--no-first-run','--lang=ja','about:blank'],{stdio:'ignore'});
  let tg; for (let i=0;i<100&&!tg;i++){ await sleep(200); try{ tg=(await (await fetch(`http://127.0.0.1:${DBG}/json/list`)).json()).find(x=>x.type==='page'); }catch(e){} }
  const ws=new (req('ws'))(tg.webSocketDebuggerUrl,{maxPayload:1e9}); await new Promise(r=>ws.on('open',r)); let n=0; const P=new Map(), B={errs:[], out:[], url, TMP, DL};
  ws.on('message',m=>{ const j=JSON.parse(m); if (j.id&&P.has(j.id)){ P.get(j.id)(j); P.delete(j.id); } else if (j.method==='Runtime.exceptionThrown') B.errs.push((j.params.exceptionDetails.exception||{}).description||j.params.exceptionDetails.text); else if (j.method==='Page.javascriptDialogOpening'){ B.dialog=j.params.message; B.send('Page.handleJavaScriptDialog',{accept:B.accept!==false}); }
    else if (j.method==='Network.requestWillBeSent'){ const u=j.params.request.url; if (!u.startsWith(url) && !/^(data|blob|about|chrome)/.test(u)) B.out.push(u); } });
  B.accept=accept;
  B.send=(method,params={})=>new Promise(r=>{ const id=++n; P.set(id,r); ws.send(JSON.stringify({id,method,params})); });
  // 式か関数を、ページの中で動かす
  B.ev=async (e,...a)=>{ const x=typeof e==='function'? `(${e})(${a.map(v=>JSON.stringify(v)??'undefined').join(',')})` : e; const r=await B.send('Runtime.evaluate',{expression:x,awaitPromise:true,returnByValue:true,userGesture:true}); if (r.result&&r.result.exceptionDetails){ const d=r.result.exceptionDetails; throw new Error('ページの中の例外：'+((d.exception||{}).description||d.text)+'\n'+String(x).slice(0,300)); } return r.result&&r.result.result? r.result.result.value : undefined; };
  B.until=async (e,ms=20000)=>{ const t=Date.now(); for(;;){ let v; try{ v=await B.ev(e); }catch(x){} if (v) return v; if (Date.now()-t>ms) return false; await sleep(80); } };
  B.metrics=(o)=>B.send('Emulation.setDeviceMetricsOverride',{width,height,deviceScaleFactor:dsf,mobile,...o});
  for (const x of ['Page','Runtime','Network','DOM']) await B.send(x+'.enable'); await B.metrics({}); if (mobile) await B.send('Emulation.setTouchEmulationEnabled',{enabled:true,maxTouchPoints:5});
  await B.send('Browser.setDownloadBehavior',{behavior:'allow',downloadPath:DL});
  B.go=async()=>{ await B.send('Page.navigate',{url}); if (!await B.until('!!window.__zk',20000)) throw new Error('アプリが開かない'); await sleep(250); };
  B.reload=async()=>{ await B.ev('window.__zk=null;1'); await B.send('Page.reload'); await B.until('!!window.__zk',20000); await sleep(250); };
  let fk=0; B.setFile=async (sel,name,bytes)=>{ const dir=path.join(TMP,'f'+(++fk)); fs.mkdirSync(dir); const f=path.join(dir,name); fs.writeFileSync(f,bytes); const {result}=await B.send('Runtime.evaluate',{expression:`document.querySelector(${JSON.stringify(sel)})`}); await B.send('DOM.setFileInputFiles',{files:[f],objectId:result.result.objectId}); };
  B.open=async (name,bytes)=>{ const k=await B.ev('window.__openN=(window.__openN||0)+1'); await B.ev(()=>{ window.__S.geo=null; window.__S.W=0; }); await B.setFile('#file',name,bytes); if (!await B.until("window.__S.W>0 && document.querySelector('#busy').style.display==='none'",60000)) throw new Error('PDF が開かない'); await B.until('!!window.__S.geo && !!window.__S.detect[window.__S.page]',30000); return k; };
  B.page=async (p)=>{ await B.ev(`window.__zk.gotoPage(${p})`); await B.until(`window.__S.page===${p} && !!window.__S.detect[${p}]`,30000); await sleep(120); };
  B.box=()=>B.ev(()=>{ const r=document.querySelector('#ov').getBoundingClientRect(); return {x:r.left,y:r.top,w:r.width,h:r.height}; });
  // 図面の座標（pt）→ 画面。マウスの操作
  B.at=async (x,y)=>B.ev((x,y)=>{ const r=document.querySelector('#ov').getBoundingClientRect(), S=window.__S, p=window.__zk.w2s? window.__zk.w2s({x,y}) : {x:x*S.zoom+S.px,y:y*S.zoom+S.py}; return {x:r.left+p.x,y:r.top+p.y}; },x,y);
  B.mouse=(type,x,y,o={})=>B.send('Input.dispatchMouseEvent',{type,x,y,button:type==='mouseMoved'&&!o.buttons?'none':'left',buttons:type==='mousePressed'||o.buttons?1:0,clickCount:o.count||1,modifiers:o.mod||0});
  B.click=async (x,y,o={})=>{ await B.mouse('mouseMoved',x,y); for (let c=1;c<=(o.count||1);c++){ await B.mouse('mousePressed',x,y,{...o,count:c}); await B.mouse('mouseReleased',x,y,{...o,count:c}); } await sleep(40); };
  B.drag=async (x1,y1,x2,y2,k=8)=>{ await B.mouse('mouseMoved',x1,y1); await B.mouse('mousePressed',x1,y1); for (let i=1;i<=k;i++) await B.mouse('mouseMoved',x1+(x2-x1)*i/k,y1+(y2-y1)*i/k,{buttons:1}); await B.mouse('mouseReleased',x2,y2); await sleep(60); };
  B.key=async (key,mod=0)=>{ const code=key.length===1? 'Key'+key.toUpperCase() : key, vk={Escape:27,Enter:13,Delete:46,Backspace:8}[key]||key.toUpperCase().charCodeAt(0); await B.send('Input.dispatchKeyEvent',{type:'rawKeyDown',key,code,windowsVirtualKeyCode:vk,modifiers:mod}); await B.send('Input.dispatchKeyEvent',{type:'keyUp',key,code,windowsVirtualKeyCode:vk,modifiers:mod}); await sleep(50); };
  B.shot=async (f)=>{ const r=await B.send('Page.captureScreenshot',{format:'png'}); fs.writeFileSync(f,Buffer.from(r.result.data,'base64')); };
  B.download=async (ms=20000)=>{ const t=Date.now(); for(;;){ const f=fs.readdirSync(DL).filter(x=>!x.endsWith('.crdownload')); if (f.length){ const p=path.join(DL,f[0]); await sleep(120); const b=fs.readFileSync(p); fs.rmSync(p); return {name:f[0],bytes:b}; } if (Date.now()-t>ms) return null; await sleep(100); } };
  B.close=async()=>{ try{ ws.close(); }catch(e){} br.kill(); srv.close(); await sleep(400); try{ fs.rmSync(TMP,{recursive:true,force:true}); }catch(e){} };
  return B;
}
