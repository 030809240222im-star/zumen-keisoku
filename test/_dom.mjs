// 計算だけの試験の共通の部品：jsdom でアプリを読み込む（画面は描かない）
import fs from 'node:fs'; import path from 'node:path'; import {createRequire} from 'node:module'; import {ROOT, sleep} from './_kit.mjs';
export async function app({storage={}}={}){
  const {JSDOM}=createRequire(path.join(process.env.DXF_TAKEOFF_DEPS||path.join(process.env.LOCALAPPDATA||'','dxf-takeoff'),'package.json'))('jsdom'); const errs=[];
  const dom=new JSDOM(fs.readFileSync(path.join(ROOT,'index.html'),'utf8').replace(/<script src="[^"]+"><\/script>/g,''),{url:'http://127.0.0.1:5500/',runScripts:'dangerously',pretendToBeVisual:true,beforeParse(w){
    const ctx=new Proxy({}, {get:(t,k)=> k==='measureText'? ()=>({width:10}) : k==='getImageData'||k==='createImageData'? ()=>({data:new Uint8ClampedArray(4)}) : k==='canvas'? {width:1,height:1} : (k in t? t[k] : ()=>{}), set:(t,k,v)=>{ t[k]=v; return true; }});
    w.HTMLCanvasElement.prototype.getContext=()=>ctx; w.ResizeObserver=class{observe(){}}; w.matchMedia=()=>({matches:false,addEventListener(){},addListener(){}}); w.Element.prototype.scrollIntoView=()=>{}; w.indexedDB=undefined; w.TextEncoder=TextEncoder; w.TextDecoder=TextDecoder; w.fetch=()=>Promise.reject(new Error('x'));
    for (const k in storage) w.localStorage.setItem(k, storage[k]); w.addEventListener('error',e=>errs.push(String(e.error&&e.error.stack||e.message))); w.addEventListener('unhandledrejection',e=>errs.push(String(e.reason))); }});
  await sleep(250); const {__S:S, __zk:Z}=dom.window; S.W=20000; S.H=20000; S.nPages=3; S.page=1; S.isPdf=false; S.name='試験図面'; S.scales={1:{mmPerUnit:1,label:'1:1'},2:{mmPerUnit:1,label:'1:1'}}; S.meas={1:[]};
  let id=1; const wall=(pts,w,pg=1)=>({id:id++,page:pg,kind:pts.length>2?'poly':'dist',name:'壁 '+id,inc:true,color:'#e6194b',pts:pts.map(([x,y])=>({x,y})),wall:{base:'start',openings:[],...w}});
  return {dom, w:dom.window, d:dom.window.document, S, Z, errs, wall};
}
