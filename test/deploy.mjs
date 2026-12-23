// 公開の道具の試験：積算（dxf-takeoff）が見つからないときは、何も出さずに止まる。フォルダを移しても積算を見つける（2026-12-24 から）
// 使い方：node test/deploy.mjs   （本番には出ない。写しの中で、にせの公開先・ログインなし・通信なしで動かす）
import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path'; import {spawnSync} from 'node:child_process'; import {fileURLToPath, pathToFileURL} from 'node:url';
const ROOT=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
let bad=0; const ok=(c,m)=>{ console.log((c?'OK  ':'NG  ')+m); if(!c) bad++; };
const T=fs.mkdtempSync(path.join(os.tmpdir(),'zdep-')), mk=(...p)=>{ const d=path.join(T,...p); fs.mkdirSync(d,{recursive:true}); return d; };
const EST='<h1>発注・見積 <small class="mu">v999</small></h1><script>const S={};\n// 起動：\n</scr'+'ipt>';
const put=(...p)=>{ fs.writeFileSync(path.join(mk(...p,'app'),'material-estimate.html'),EST); return path.join(T,...p); };

// ---- 積算の置き場を探す ----
{ const {takeoffRoot:find}=await import('../tools/fbbuild.mjs'); ok(typeof find==='function','積算の置き場を探す所がある');
  if (find){ const a=put('前の並び','dxf-takeoff'), b=put('移した後','dxf-takeoff'), e=put('指定','dxf-takeoff');
    ok(find(mk('前の並び','デスクトップ','zumen-keisoku'),'')===a, '前の並び（2つ外側）で見つかる');
    ok(find(mk('移した後','デスクトップ','その他','zumen-keisoku'),'')===b, 'もう1つ深いフォルダに移しても見つかる');
    ok(find(mk('前の並び','デスクトップ','zumen-keisoku'),e)===e, 'DXF_TAKEOFF_ROOT を決めてあれば、そちらを使う');
    ok(!fs.existsSync(path.join(find(mk('無い','デスクトップ','zumen-keisoku'),''),'app','material-estimate.html')), '近くに無ければ、見つからない'); } }

// ---- 公開の道具（写しの中で動かす。通信はすべて止めて、回数を数える） ----
const W=mk('公開','写し'); fs.cpSync(ROOT,W,{recursive:true,filter:f=>!/[\\/](\.git|node_modules|\.firebase)([\\/]|$)|[\\/]firebase[\\/](out|local\.json)([\\/]|$)/.test(f.slice(ROOT.length))});
fs.writeFileSync(path.join(W,'firebase','local.json'),JSON.stringify({owner:'test@example.com',project:'demo-zumen-test'}));
const NET=path.join(T,'net.log'), STOP=path.join(T,'stop.mjs'), OUT=path.join(W,'firebase','out'), HOME=mk('家');
fs.writeFileSync(STOP,`import fs from 'node:fs'; globalThis.fetch=async u=>{ fs.appendFileSync(${JSON.stringify(NET)},String(u)+'\\n'); throw new Error('試験なので通信しない'); };`);
const run=(root,...a)=>{ fs.rmSync(NET,{force:true}); fs.rmSync(OUT,{recursive:true,force:true});
  const r=spawnSync(process.execPath,['--import',pathToFileURL(STOP).href,path.join(W,'tools','fbdeploy.mjs'),...a],{encoding:'utf8',timeout:120000,env:{...process.env,DXF_TAKEOFF_ROOT:root,HOME,USERPROFILE:HOME,XDG_CONFIG_HOME:HOME}});
  return {code:r.status, txt:(r.stdout||'')+(r.stderr||''), net:fs.existsSync(NET)? fs.readFileSync(NET,'utf8').trim().split('\n').length : 0, built:fs.existsSync(OUT)}; };
const line=(r,re)=>(r.txt.split('\n').find(l=>re.test(l))||'').trim().replace(T,'…').slice(0,150);
{ const r=run(mk('空')); ok(r.code===1 && /積算が見つからない/.test(r.txt) && /公開しません/.test(r.txt), `積算が無いと、公開せずに止まる「${line(r,/止まりました/)}」`); ok(r.net===0 && !r.built, `その前に、何も書かず・通信もしない（通信 ${r.net}回・組み立て ${r.built?'した':'していない'}）`); ok(!/を出した|を置いた/.test(r.txt), '「出した」と言わない'); }
{ const r=run(put('ある','dxf-takeoff')); ok(!/積算が見つからない/.test(r.txt) && /積算 v999/.test(r.txt), `積算があれば先へ進み、どの積算を入れるかを出す「${line(r,/積算 v/)}」`); ok(r.built, '組み立てまで進む（この試験ではログインが無いので、その先で止まる）'); }
{ const r=run(mk('空'),'--check'); ok(/NG\s+積算が見つかる/.test(r.txt), `確かめだけ（--check）でも、積算が無いことを知らせる「${line(r,/積算/)}」`); }
fs.rmSync(T,{recursive:true,force:true}); console.log(bad? `\n不合格 ${bad}件` : '\nすべて合格'); process.exit(bad?1:0);
