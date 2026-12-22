// 点検（間違いさがし）の試験：数量が狂う元を、一覧で知らせて、その場で直せる（2026-12-23 から）
// 使い方：node test/check.mjs   （部品 jsdom は dxf-takeoff の試験と同じ %LOCALAPPDATA%\dxf-takeoff）
import {ok, near, finish, sleep} from './_kit.mjs'; import {app} from './_dom.mjs';
const {S, Z, d, w, errs, wall}=await app(); ok(typeof Z.checkItems==='function','点検がある'); if (typeof Z.checkItems!=='function') finish();
const L=o=>({sys:'a2k',h:2700,...o}), run=()=>Z.checkItems(), has=(re,lv)=>run().filter(x=>re.test(x.title+x.detail) && (!lv||x.lv===lv)); const set=(...ms)=>{ S.meas={1:ms.filter(m=>m.page===1),2:ms.filter(m=>m.page===2)}; };
const good=()=>[wall([[0,0],[5000,0]],L({openings:[{mark:'SD-1',s:500,w:900,h:2000,sill:0}]})), wall([[0,3000],[5000,3000]],L())];
set(...good()); ok(run().length===0, `正しく測れていれば、何も出ない（${run().map(x=>x.title).join('・')}）`);
// 縮尺
{ const sc=S.scales[1]; delete S.scales[1]; ok(has(/縮尺が決まっていません/,'bad').length===1, '縮尺が決まっていないページ'); S.scales[1]=sc;
  S.isPdf=true; S.W=2384; S.H=1684; const k=25.4/72; S.scales[1]={mmPerUnit:k*200,N:200,label:'1/200'}; S.detect[1]={uu:1,cands:[],pick:null,main:{eff:300,N:300,c:25,n:25},zones:[]}; let r=has(/合っていません/,'bad'); ok(r.length===1 && /1\/300/.test(r[0].detail+r[0].title) && r[0].fix, `縮尺が寸法と食い違う「${r[0]&&r[0].title}｜${r[0]&&r[0].detail}」`); if (r[0]&&r[0].fix){ r[0].fix.fn(); await sleep(30); } ok(near(S.scales[1].mmPerUnit/k,300,.01) && !has(/合っていません/).length, 'その場で 1/300 に直せる');
  S.detect={}; ok(has(/寸法で確かめていない|まだ確かめて/).length===1, 'まだ寸法で確かめていないページ'); S.isPdf=false; S.scales[1]=sc; S.detect={}; S.W=S.H=20000; }
// 壁の設定
set(wall([[0,0],[5000,0]],L({h:0}))); ok(has(/高さ/,'bad').length===1,'高さのない壁（数量に入らない）'); set(wall([[0,0],[5000,0]],L({sys:''}))); ok(has(/壁仕様/).length===1,'仕様のない壁（ボードが数えられない）'); set(wall([[0,0],[5000,0]],L({h:5200}))); ok(has(/目安|超え/).length===1,'高さが目安を超える壁');
set(wall([[0,0],[60,0]],L())); ok(has(/短い/).length===1,'とても短い壁');
// 二重
{ const a=good(); set(...a, wall([[0,20],[4900,20]],L())); const r=has(/重なって/,'bad'); ok(r.length===1, `ほとんど同じ場所の壁（二重）「${r[0]&&r[0].title}｜${r[0]&&r[0].detail}」`); set(wall([[0,0],[5000,0]],L()), wall([[5000,0],[9000,0]],L())); ok(!has(/重なって/).length, '続きの壁（端がつながっているだけ）は、重なりにしない'); set(wall([[0,0],[5000,0]],L()), wall([[0,300],[5000,300]],L())); ok(!has(/重なって/).length, '300 離れた平行な壁は、重なりにしない'); set(wall([[0,0],[5000,0]],L()), wall([[2500,-2000],[2500,2000]],L())); ok(!has(/重なって/).length, '交差する壁は、重なりにしない'); }
// 開口
{ const o=(q)=>[{mark:'SD-1',s:500,w:900,h:2000,sill:0,...q}]; set(wall([[0,0],[5000,0]],L({openings:o({auto:true})}))); const r=has(/開口.*未確認|未確認.*開口/); ok(r.length===1 && r[0].fix, '記号から自動で入れた開口（未確認）'); r[0]&&r[0].fix&&r[0].fix.fn(); await sleep(20); ok(!has(/未確認/).length && S.meas[1][0].wall.openings[0].auto===false, '「確認済みにする」で消える');
  set(wall([[0,0],[5000,0]],L({openings:[...o(),...o({s:700})]}))); ok(has(/開口が重なって/).length===1,'重なった開口'); set(wall([[0,0],[1000,0]],L({openings:o()}))); ok(has(/はみ出/).length===1,'壁の端からはみ出した開口'); set(wall([[0,0],[5000,0]],L({openings:o({h:2900})}))); ok(has(/壁より高い|高さを超える/).length===1,'壁より高い開口'); }
// 計測の漏れ・天井
{ const ln={...wall([[0,0],[3000,0]],{}),wall:undefined}; delete ln.wall; set(...good(), ln, {...ln,id:999}); const r=has(/壁の設定がない線/); ok(r.length===1 && /2/.test(r[0].title), '壁の設定がない線（壁を測っている図面で）'); set(ln); ok(!has(/壁の設定がない線/).length, '壁が1つもない図面では言わない'); }
{ const ar=(id,p,o={})=>({id,kind:'area',page:1,name:'室'+id,inc:true,color:'#2ca02c',pts:p.map(([x,y])=>({x,y})),...o}); const q=[[0,0],[4000,0],[4000,3000],[0,3000]]; set(ar(501,q,{ceil:{on:true,ch:2500}}), ar(502,q.map(([x,y])=>[x+100,y+50]),{ceil:{on:true,ch:2500}})); ok(has(/面積が重なって|天井.*重なって/).length===1,'ほとんど同じ場所の面積（二重）'); set(ar(501,q,{ceil:{on:true,ch:2500}}), ar(502,q.map(([x,y])=>[x+4000,y]),{ceil:{on:true,ch:2500}})); ok(!has(/重なって/).length,'となり合う面積は、重なりにしない'); set(ar(501,q)); ok(has(/天井高|CH/).length===1,'CH の分からない天井'); }
// 合計に含めない
{ const a=good(); a[1].inc=false; set(...a); ok(has(/合計に入れていない/,'info').length===1,'合計に入れていない計測（参考）'); const Q=Z.qtySum('all'); ok(Q.walls.length===1, `「合計に含める」を外した壁は、数量のまとめにも入らない（${Q.walls.length}本）`); const T=Z.takeoffWork(null); ok(T.info.walls===1, '積算への書き出しにも入らない'); }
// 画面
{ S.meas={1:[wall([[0,0],[5000,0]],L({h:0}))],2:[wall([[0,0],[5000,0]],L({sys:''}),2)]}; Z.refreshList(); Z.openCheck(); await sleep(60); const dlg=d.querySelector('#dlg').textContent; ok(/点検/.test(dlg) && /高さ/.test(dlg) && /P2/.test(dlg), '全ページぶんを1つの一覧で出す'); const b=d.querySelector('#dlg [data-go]'); ok(!!b,'「見る」がある'); b&&b.click(); await sleep(60); ok(!d.querySelector('#modal').classList.contains('show') && S.sel!=null, '押すと、その計測を選んで図面へ'); await sleep(1500); ok(/2/.test((d.querySelector('#bCheck')||{}).textContent||''), `ボタンに件数が出る（${(d.querySelector('#bCheck')||{}).textContent}）`); }
ok(!errs.length,'エラーが出ない '+errs.slice(0,2).join(' / ')); finish();
