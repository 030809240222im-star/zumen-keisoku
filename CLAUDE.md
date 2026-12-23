# 図面計測ツール — 開発メモ（Claude Code / VS Code 用）

## 概要
PDF・画像の図面上で、距離・連続線・面積・円弧（R切替点ごとの区間計測）を計測し、
吉野石膏の壁仕様にもとづく壁面積集計・ボード割付図（展開図①②③…）を作る単一ページのWebアプリ。
利用者は日本の建設関係者。UIの文言はすべて日本語で、専門用語は現場で使う言い方に合わせる。

## ファイル
- `index.html` … アプリ本体（HTML・CSS・JavaScript をこの1ファイルに収めている）。**ここが正本**。
- `cmaps-ja.json` … 日本語PDFの文字を読むための CMap（base64）。通常は触らない。
- `lib/` … pdf.js 3.11.174（`pdf.min.js`・`pdf.worker.min.js`）、pdf-lib 1.17.1、日本語以外の CMap（`cmaps/`）。npm の公式パッケージから取り出し、CDN と同じ中身であることを確かめた物。**外の CDN からは読まない**（Claude 上など lib/ が無いときだけ、改ざん検査 SRI 付きで CDN を使う）。版を変えるときは `index.html` の `LIBS` の `sri` を作り直す（`test/security.mjs` が一致を確かめる）。
- `sw.js` … オフライン起動用 Service Worker。**index.html を変えたら `VER` の番号を1つ上げる**（例 zumen-v21 → zumen-v22）。
- `manifest.webmanifest` / `icon-*.png` / `apple-touch-icon.png` … ホーム画面追加（PWA）用。
- `admin.html` … 利用者（メールアドレス）の管理の画面。Cloudflare Pages の `/admin`。データは必ず `textContent` で出す（innerHTML に入れない）。
- `functions/` … Cloudflare Pages Functions。
  - `_middleware.js`：すべての要求で Access のログインの証明（JWT）を確かめる。設定が無ければ 503、証明が無ければ 403。管理の画面・API は管理者だけ。配ってよいファイル（`functions/_lib/http.js` の `ALLOW`）以外は 404。
  - `api/admin/members.js`：利用者の登録・削除（Access のグループを書き換える）。
- `_headers` … 安全のためのヘッダー（`functions/_lib/http.js` と同じ中身にする）。
- `tools/setup-cloudflare.mjs` … Cloudflare の初期設定の台本。`docs/公開と利用者の管理.md` … 管理者向けの手順書。

## index.html の中の構成（検索の目印）
- 状態は `S`（ページ・計測 `S.meas[page]`・ズームなど）。保存は `save()` → IndexedDB 自動保存（`autosave` 部分）。
- 外部ライブラリ: `LIBS`（pdf.js は `<head>` の `lib/pdf.min.js`、無ければ `ensurePdfjs()` が CDN から。pdf-lib は書き出し時に `loadPdfLib()`）。
- 主な区画（コメントで区切ってある）:
  - `円弧・円` / `連続曲線` … 円弧計測、ふくらみ(bulge)表現、R切替点ごとの区間（`curveRun`, `runSegs`）
  - `WALLS` / `W_ROWS` … 吉野石膏の壁仕様データ（アクリア・-S生活音対策は基本壁種の `opt`）
  - `computeWall` / `optimizeLayer` … 壁面積・スタッド・ボード割付（ロス最小の張り方向・定尺）
  - `壁の一括設定・集計・展開図` … `openWallBatch`, `openDevView`, `sheetSVG`
  - `matchDims`・`detectScale`・`scaleCheck` … 縮尺の判定と確かめ。`checkItems` … 点検。`openRevise` … 改訂図。`exportWorkPdf` … 作業PDF。`excelSheets` … Excel
  - `Cloudflare Access` … ログイン中の表示（`accessCheck`）、ログアウトとこの端末のデータを消す（`openAccount`・`eraseDeviceData`）、ログインが切れたときの画面（`accessLocked`）
  - `---------- wiring ----------` 以降 … ボタン等のイベント登録
- `STANDALONE`（`window.claude` が無い）ときはブラウザ標準のダウンロードで保存し、AI・クラウド同期は出さない。
  Claude 上（アーティファクト）でも同じコードが動くので、両方で壊れないようにする。

## 安全の決まり
- HTML に入れる文字は必ず `esc()` を通す（`'` も直す）。PDF の文字・ファイル名・メモ・付箋はすべて外から来た物として扱う。
- 公開先の CSP は `tools/fbbuild.mjs` の `csp()`（通信は自分と、ログイン・名簿のための Google の3か所だけ）。外のサイトへの通信・外のスクリプトを足すと、公開先で止まる。足すときは試験を一緒に直し、ユーザーに確かめる。
- PDF は `PDF_OPTS`（`isEvalSupported:false`・`enableXfa:false`）で開く。PDF の中の名前（CMap など）を URL に使うときは文字を絞る。
- トークンなどの秘密の値はリポジトリに書かない（Cloudflare Pages の環境変数に入れる）。

## メモリの決まり（iPad・iPhone で落ちないように。2026-11-24 から）
- PDF の重い仕事（`page.render`・`getTextContent` など）は、直接呼ばず `pdfJob(優先度, …)` の列に入れて1つずつ行う（ページ 10・書き出し 9・高精細 8・縮尺 6・縮小画像 3・記号 2）。`pdfJob` の中で別の `pdfJob` を待たない（止まる）。
- 描くときは `pdfRender`。スナップ用の線は描画と同じ命令から取る（`GeoHarvest`）。`getOperatorList()` でもう1組作らない（予備だけ）。
- `LOWMEM`（iPad・iPhone・メモリ4GB以下）では、命令の多いページ（`OP_HEAVY` 超）は描き終えた命令を捨て（`_zkHeavy`）、読み取りも待たせる（`hookStream`・`OP_BACKLOG`）。pdf.js の中の作り（`_intentStates`・`renderTasks`・`_transport.messageHandler`）を使うので、pdf.js の版を変えたら `test/ipad.mjs` を流す。
- PDF の中身の写しは持たない（`S.pdfFile`。書き出しは `readPdfBytes()`）。使い終わった canvas は `freeCanvas`。
- 開く途中で落ちた図面は次に軽い表示（`S.safe`）。印は `GUARD`・`CRASHED`。落ちる原因を直したら `CRASH_VER` を上げると、印を無効にできる。

## 区画の控え（動かすたびに描き直さない。2026-11-25 から）
- ページは1回だけ細かく描き（`TILE_LONG`）、512px の区画（PNG）に分けて IndexedDB `zumen-tiles` に置く。線・索引（`packGeo`）・縮尺の判定・記号も一緒に置き、2回目からは PDF を読み解かない（`loadTiles`・`tget`）。
- 見分けは **PDF の中身の SHA-256**（`S.hash`）。ファイル名を番号に使わない（改訂図と混ざる）。番号と持ち主は作業の始めに固定する（途中で図面が替わる）。パスワード付きの PDF は置かない。
- **描き方・線の取り方・縮尺や記号の判定を変えたら `TILE_VER` を上げる**（上げないと、古い結果が出続ける）。
- 図面を消す所では `tilesDropFile`、端末のデータを消す所では `tilesErase` を必ず呼ぶ。上限は `TILE_BYTES`（古い順に消す）。画像は Blob でなくデータ列で置く（プライベートブラウズの Safari のため）。
- 動かす処理は `viewChanged` → `flushView`（1コマに1回）。線の多い図面（`S.heavy`）は、古い端末では「ここを鮮明に」（`renderHi(true)`）のときだけ描き直す。
- 描きかけの表示（`onTick`）は Safari で描画を極端に遅くする。回数を増やさない。
- **古い iPad（iPadOS 15〜16.3）でも開くように書く**：後読みの正規表現 `(?<!…)`・`(?<=…)`、`static {}`、正規表現の `v` は、1か所でもあるとアプリ全体が読めなくなる（2026-12-23 に1度、公開直後に直した）。`test/ipad.mjs` の始めで調べる。新しい機能（`CompressionStream` など）は、有るかを確かめてから使う。
- 図面を開く処理は1件ずつ（`openLock`・`openSeq`）。開き替えた後に前の図面の続きを書かない。

## 割付の条件とキワのカット寸法（2026-11-26 から）
- LGS（`arr`・`pitch`・`base`・`lgsFirst`）、捨て貼り＝下張（`orientLow`・`layLow`・`firstLow`・`vLow`・`jtLow`・`lenLow`）、上貼り＝上張（同 `…Up`）、端（`fin`・`gapS/E/T/B`）を壁ごとに選ぶ。値は `normLay` で決まった物だけ残す。欄は `layPanel`（展開図・割付図で共通）。
- 選んだ層だけ `optimizeLayer` の `pick` の道を通る。上貼りの「目地ずらし」（`jOffX`・`jOffY`）は、捨て貼りの1本目の目地からその寸法だけずらす。
- **端の標準は「取り合いの壁厚を引く」**（`finOf`。2026-11-26 ユーザーの決定。壁芯までは `fin:'core'`）。`autoTrim` はページの壁が変わったときだけ計算し直す（`pageSig`。描き直しのたびに全部の壁を見ない）。張る範囲（`boards[k].fs`）だけが変わり、壁面積・積算への書き出しは壁芯のまま。
- 枚数の見積もり（`estimateSheets`）：定尺の半分より大きい切り物は同じ向きに詰めて数える（2026-11-26 から。1枚から取れる物を2枚と数えない）。
- キワの寸法は `cutList`（開口で分かれる所は分け、切り欠きを付ける）。足すと張る面積に合うことを試験で確かめる。
- 重ねた割付図（層の名前 `A重ね`・`B重ね`、`isOv`）：捨て貼り＝破線・上貼り＝実線。目地ずらしの寸法は `jointOffsets`（上貼りの目地ごとに、重なる段で一番近い捨て貼りの目地まで。板の幅より遠い物は書かない。100 未満は赤）。割付図のタブと、展開図の A面・B面のページに出る。
- 画面の言葉は「捨て貼り・上貼り」、内部の番号は `A下張`・`A上張` のまま（`sideName` で直す）。A面は始点→終点を見て左側で、標準の図は裏（B面側）から見た向き（`LV.front` で正面から）。

## 天井：面積から LGS とボードの数量（2026-11-26 から）
- 面積・矩形・円を測ると、その範囲を天井として数える（`ceilCalc`。面積ごとの設定は `m.ceil`、共通は `S.ceilDef`＝この端末の localStorage `pdfmeasure:ceildef`。値は `normCeil` で決まった物だけ残す）。
- **決まりは材料積算（dxf-takeoff）の「天井の積算」（`ceLines`）と同じ**：関包スチール「天井標準使用数量」（100㎡あたり）×面積、ボードは面積÷1枚の面積（ボード倍率1）、ビス・ステープルは目安。面積は 0.001㎡ に丸めてから数える（作業データと同じ）。`test/ceiling.mjs` が積算と同じ数になるかを比べるので、積算の決まりが変わったらこちらも直す。
- 天井の仕上材 `CEIL_FIN`（ジプトーン・ソーラトンは箱で発注、システム天井は在来の下地を数えない）と一般壁 `gen-91`・`gen-92`・`gen-hc2`・`gen-wp2` は、積算 v87 の `FIN`・`GBR95_*`・`GBRHC_rp1`・`GBRS_rp1` と同じ（2026-12-23）。片方を変えたらもう片方も。
- 吊りボルトの長さ＝階高−CH−スラブ厚 を切り上げ（最小300）。CH は手入力か、囲みの中の図面の文字（`chFromText`。CH=2,400 など）。分からなければ 1,000。
- 積算へ書き出すと、数える面積は作業データの `summary.rooms` になる（階高は `settings.slab` に1つだけ）。積算は張り方・ボードを読まないので、標準と違うときは断りを出す。積算は壁のない作業データを開けないので、壁がないときは書き出さずに案内する。

## 数量のまとめ（2026-11-27 から）
- 「📋 数量」（`openQtySum`）：壁と天井の下地材・ボード材・副資材を、材料・規格ごとに「壁・天井・合計」で出す。
- **積算と同じ決まり（2026-11-27 ユーザーの決定）**：Firebase の公開先では、材料積算の画面（`dxf-takeoff/app/material-estimate.html`。置き場は `takeoffRoot`＝`DXF_TAKEOFF_ROOT`、無ければこのフォルダの外側へ4つまで順に `dxf-takeoff` を探す）を `tools/fbbuild.mjs`（`takeoffEngine`・`appHtml`）がアプリ本体に組み込み（`window.TAKEOFF_ENGINE`）、見えない枠（`tkEngine`）で動かして、作業データ（`takeoffWork`）を読ませて数える（`qtyEngine`）。スペーサー・発注の長さ・開口補強・副資材・倍率（`TKC`）まで積算と同じ。
- **dxf-takeoff は非公開**なので、積算のコードを git・hosting（誰でも見える所）に置かない（`fbbuild.mjs` が紛れ込みを止める）。枠の中の保存は枠の中だけ（localStorage を差し替え）。
- 積算が入っていないとき（GitHub Pages・手元）は簡易な数え方（`qtySum`：壁は割付図の数量＋スペーサー、天井は `ceilCalc`）。積算は壁のない作業データを開けないので、天井だけのときも簡易な数え方。
- `test/quantity.mjs`：組み込んだ積算で数えた数が積算そのものと同じか（jsdom と本物の Chrome・公開先と同じ CSP）、保存が混ざらないか、外へ通信しないか。

## LGS の定尺の本数と一般壁（2026-12-18 から）
- **スタッドは本数だけ、ランナー・振れ止め（胴縁）は定尺の本数**（ユーザーの決定）：合計の長さ÷定尺（3000／4000 を選ぶ）を切り上げ（`lgsBars`）。長さの合計（m）の行は出さない。定尺は `LGSL`（この端末の localStorage `pdfmeasure:lgslen`、標準 4000）。選ぶ欄は割付図の数量表と「📋 数量」（`lgsLenUI`・`bindLgsLen`）。数量のまとめは壁をまたいで長さを足してから切り上げる（壁ごとに切り上げない）。
- 積算（dxf-takeoff）が組み込まれている公開先の「📋 数量」は積算の決まりのまま（定尺の欄は隠す）。
- 一般壁 4種（`gen-1` 12.5 片面・`gen-2` 12.5 両面・`gen-11` 12.5+12.5 片面・`gen-22` 12.5+12.5 両面）：タイガーボード 12.5mm、1枚張り@303・2枚張り@455、認定なし（`fire` 空）。`W_ROWS` の19番目は1面の枚数。1枚張りの層の名前は `A張`（画面は「A面 ボード」）。積算では普通せっこうボードの壁種（`GBR_k1p1`・`GBR_rp1`・`GBR_k1p2`・`GBR_rp2`）で数える（`DXF_SPEC`。2026-12-23 から）。
- `test/lgslen.mjs`：定尺の本数・一般壁・画面。

## 線分タップ（2026-11-27 から）
- 道具「線分」（`trace`・J）：図面の線（`S.geo`）をタップすると、その直線（`trRun`：同じ直線上で切れた線はつなぐ）を測り、両端を入隅・出隅・曲がり・突き当たり・切れ目・分かれ（`trEnd`）で示す。長押し・ダブルクリックは曲がり角をたどる（`trChain`。一周で面積）。結果は普通の距離・連続線・面積（`m.tr` に両端の様子）。
- 入隅・出隅は、近くの平行な線（壁のもう片方の面、`trBody`）の側で決める。許す誤差は図面の座標（pt）で `TRT`。マウスを乗せたときの表示は線ごとに控える（`trPreview`）。
- 寸法線・ハッチは無視する：図面を読むとき線ごとに太さ・色を覚え（`GeoHarvest` の `att`→`g.att`。控えにも入れるので形を変えたら `TILE_VER` を上げる）、タップした線と違うペンの線は無いもの（`trPen`）。同じペンでも、寸法の止め（線を斜めに横切る短い線）・矢印の付いた線（`trIsDim`、その線1本で見る）は、角で迷うときだけ除き、直線をつなぐときもつながない。角にちょうど反対向きの線だけなら突き当たり。
- `test/trace.mjs`：作り物の図面（壁厚120の部屋・T字・L字・開口・細い線・寸法の止め付きの引出線）で確かめる。

## 計測中のスクロール・拡大縮小（2026-11-27 から）
- 指（`FP`、ボタン「指でスクロール／指で点合わせ」、localStorage `pdfmeasure:fingerpan`）：叩く＝点、なぞる＝スクロール、長押し＝ルーペで位置合わせ（線分の道具は長押し＝たどる）。2本指は拡大縮小と移動を同時に、1本離しても残りの指でスクロールを続ける。
- ホイール（`WH`）：トラックパッドの2本指＝移動、つまむ（Ctrl）＝拡大縮小、マウスのホイール＝拡大縮小、Shift＝横移動。
- `test/touch.mjs`：本物の Chrome に指・ホイールの操作を送って確かめる。

## 縮尺の確かめ・部分詳細図（2026-12-23 から）
- **縮尺は、図面枠の表記より図面の寸法を信じる**：`matchDims`（寸法の数字と、寸法線の止め＝引出線・斜線・黒丸・線の端の間隔の比）→ `dimPeaks`（いちばん多い比。1つの寸法は1票）→ `detectScale` の `strong`（4件以上・違う数字が3種以上・照合できた寸法の35%以上。きりの悪い縮尺は10件・5種以上）。表記と食い違うときは寸法の縮尺を採り、`res.conflict` で知らせる（実際の図面で、枠が 1/200・図が 1/300 のページがあった）。寸法が表記のちょうど10倍・1000倍なら、単位（cm・m）の違いとみなす。
- 確かめた結果は `res.main`（{eff,N,c,n}）。`scaleCheck(pg)`＝ok／bad／na／none。縮尺のボタン（✓寸法◯件と一致・⚠・？未照合）、消えない帯（`scaleNotice`）、点検が同じ関数を見る。手で決めた縮尺は勝手に直さない（帯で「直す」を出す。`s.keep`＝このまま使う、`s.seen`＝食い違いを確認した）。計測のあるページは、開かなくても裏で照合する（`verifyScales`。LOWMEM は控えがあるページだけ）。
- **部分詳細図**：`dimZones`・`noteZones` で範囲（紫の点線）を見つけ、中を測った計測には `m.sc={k,N}`（1単位の実寸・分母）を付ける（`tagZone`）。`mmPer(x)`・`scaleOf(x)` は **ページ番号か計測** を受け取る。計測の長さ・面積を出す所では、必ず `m` を渡す（`m.page` を渡すと部分詳細図の縮尺が抜ける）。
- 縮尺がないときの数値には「紙面」を付ける。縮尺の指定は標準で「このページだけ」（`#fRange`）。

## お知らせの帯（2026-12-23 から）
- 見落とすと数量が変わるものは `toast` でなく `notice(id,{lv,pg,text,acts,close})`（消えない帯。文字は textContent）。`pg` を付けるとそのページだけに出る。図面を開き替えると、`upd`（更新）・`news`（変わった点）以外は消える。
- 版の日付は `APP_VER`、変わった点は `NEWS`。利用者に見える変更をしたら、両方を直す。

## 操作の決まり（2026-12-23 から）
- 「選択」：選んである計測だけが動く。選んでいない物の上をなぞると図面が動く（点はマウスならそのままつかめる）。当たり判定は 点 → 近い線 → 小さい面（`hitMeas`）。
- 「やり直し」は、動かし始めたときに控える（`dragTo`）。選んだだけで `pushUndo` しない。作図の取りやめは `dropDraft`（「元に戻す」で続きに戻る）。`S.draft=null` を直接書かない。
- 計測の絵は控えから写す（`OVC`）：マウスを動かすだけのときは `drawOv(true)`、中身が変わったときは引数なしの `drawOv()`。
- 「合計に含める」を外した計測（`m.inc===false`）は、合計・数量・集計・書き出しのどれにも入れない。
- 入力欄のある所を `innerHTML` で作り直すときは、先に `leaveField('#入れ物')`（入れかけの値を入れてから作り直す。抜かずに作り直すと、途中で change・blur が割り込んで止まる）。裏の仕事が終わったときの書き直しは `refreshLater(…)`（横の欄に打っている間は待つ）。

## 壁の数量の直し（簡易な数え方。2026-12-23 から。根拠は吉野 耐火遮音システム 2026年5月版）
- 下地の列の数は `c.rows`（共通×2・×3・×4）。スタッド・開口補強・まぐさ・窓台（`beamLen`）・スペーサー・ランナー・振れ止めに掛ける（開口まわりは積算 v85 も同じ）。ドリーミィ75・80 のふかし壁は `FUKASHI`（その面の `boards[k].mul`。`sheets`・`used` は掛けた後の数）。平詳表記は `coreRows`。
- A60（スタッドなし）もボードを割り付ける（各層の目地は100以上ずらす）。敷目板（45×1,820。中間は片側・壁の両端は両側）と千鳥のランナースペーサー（スタッド1本に2個）は積算と同じ数え方、吸音材は壁の面積×枚数（`wallExtra`）。枚数は `ins` の「×n」（ドリーミィ75 は2枚・80 は3枚＝空気層ごとに1枚）。重なった開口は `opUnion` で1回だけ引く。
- スタッド・ランナーの形は `HT`（カタログ P50 と各壁種のページ）。敷目板タイプは高さの表が無く「100形で5.0mまで」とだけあるので、共通間柱の表①で選ぶ（積算と同じ）。WⅠ-60 のランナーはいつも100形、敷目板タイプ-60 はスタッドも100形。
- 振れ止めは積算（`fsDan`）と同じ：1200ごと・上端から400以内の段は省く・開口を横切る段は開口の幅を引く（`swayLen`）。千鳥の壁は標準では数えない（カタログの千鳥の壁種に記載がなく、積算も数えない。`LGSL.chi` で数えられる）。
- **積算の壁種の決まりが、カタログと違うものは知らせる**（`tkDiff`：下地の列の数・スタッドの形・ボードの面の数。画面・CSV・Excel に同じ文）。数は積算のまま変えない（2026-11-27 のユーザーの決定）。積算 v83 までは、A-2000・WⅡ の列・ドリーミィ75 のボード・スタッドの形などが違っていた。**積算 v84（2026-12-23、ユーザーの決定）でカタログにそろえた**（dxf-takeoff の `YK`・試験 `yspec`）ので、今は何も出ない。`test/quantity.mjs` が、開口のない壁で両方の数が同じことを全壁種で確かめる。どちらかの壁種の表を変えたら、もう片方も変える。積算が入っていない所から書き出すときは、確かめる壁種を `info.lgs` で出す。
- 搬入の目安（`haulPlan`）：1枚・1m の重さと台車の枚数は、利用者の積算表（PB搬入車・LGS搬入車）の値。

## 作業データの検証（2026-12-23 から）
- 端末の保存・作業PDF・同期のどれから読んでも、`cleanState` が知っている項目だけを決まった形で写す（`cleanMeas`・`cleanWall`・`cleanAnn`）。**計測・壁・書き込みに項目を足したら、ここにも足す**（足さないと、開き直したときに消える）。`test/state.mjs` が「正しいデータは何も失わない」ことを確かめる。
- 名前で表を引くときは `own(表, 名前)`（`constructor` などで誤動作しない）。

## 点検・Excel・作業PDF・改訂図（2026-12-23 から）
- 点検（`checkItems`）：lv は bad（数量が狂う）・warn・info。`at` は場所、`fix` はその場で直す操作。
- Excel（`excelSheets`→`xlsxBytes`）：外の部品を使わず自分で書く（`zipBytes`）。文字は inlineStr で入れる（「=」で始まっても式にしない）。表のコピーは `tsvOf`。
- 作業PDF（`exportWorkPdf`）：計測の絵は1つの画層（`WORK_LAYER`、ページの `ZumenOv`）、作業データは添付（`WORK_FILE`）。開くとき（`readWork`）は `cleanState` を通し、画層を隠して描く（`_transport._zkOcp`）。書き出し直すときは `stripWork` で前の物を除く。「見るだけの PDF」には作業データを入れない。pdf.js の版を変えたら `test/work.mjs` を流す。
- 改訂図（`openRevise`・`RV`）：ページの対応は図面の文字（珍しい文字ほど重い）、図のずれは同じ文字の位置（`rvAlign`）、違いは2枚を描いて比べる（`rvCompare`。端末の中だけ）。変更にかかった計測は `m.chk`（動かすと消える）。PDF の仕事は `rvJob`（`pdfJob` の優先度4。譲ったらやり直す）。

## 動作確認
- VS Code の Live Server で `index.html` を開く（右下の「Go Live」→ http://127.0.0.1:5500/ ）。
- 確認の基本: PDFを開く → 縮尺が自動で入る → 距離/連続線/面積/円弧を計測 → 🧱壁の一括設定 → 展開図 → 書き出し。
- スマホ表示は ブラウザの開発者ツールのデバイス表示（iPhone）でも確認する。
- 試験（どれも「すべて合格」が出ればよい。部品の jsdom・ws は dxf-takeoff の試験と同じ `%LOCALAPPDATA%\dxf-takeoff`）：
  - `node test/link.mjs`：積算へ書き出した作業データを dxf-takeoff の材料積算（`takeoffRoot` が探す物）で開き、同じ壁の面積が両方で同じかと、天井高＋100・画面の操作を確かめる。壁の計算・書き出し・壁の設定欄を変えたら流す。
  - `node test/layout.mjs`：割付の条件・キワのカット寸法・端の寸法・展開図の画面。割付・展開図を変えたら流す。
  - `node test/ceiling.mjs`：面積から天井の数量・CH の読み取り・設定欄と集計の画面、積算（dxf-takeoff）と同じ数になるか。天井の計算・積算への書き出しを変えたら流す。
  - `node test/quantity.mjs`：数量のまとめが積算と同じ数か（本物の Chrome も使う）。数量のまとめ・積算への書き出し・fbbuild を変えたとき、積算（dxf-takeoff）を直したときに流す。
  - `node test/lgslen.mjs`：ランナー・振れ止めの定尺の本数と一般壁。LGS の数量・壁仕様を変えたら流す。
  - `node test/scale.mjs`：縮尺（表記と寸法の食い違い・部分詳細図・縮小印刷・cm の図面・手入力の誤り・裏での照合）。縮尺・寸法の読み取りを変えたら流す。
  - `node test/walls.mjs`：壁の数量（列の数・ふかし壁・A60・敷目板・吸音材・振れ止め・書き出しの知らせ）。壁仕様・数量を変えたら流す。
  - `node test/ux.mjs`：選ぶ・動かす・戻す・作図の取りやめ・速さ。操作を変えたら流す。
  - `node test/state.mjs`：作業データの検証。計測・壁・書き込みの項目を足したら流す。
  - `node test/check.mjs`・`node test/excel.mjs`・`node test/work.mjs`・`node test/revise.mjs`：点検・Excel と搬入・作業PDF・改訂図。
  - 新しい試験の部品は `test/_kit.mjs`（本物の Chrome・作り物の図面）と `test/_dom.mjs`（計算だけ）。`APP_ROOT=前の版の場所` で前の版に流せる（直す前に落ちることを確かめる）。`CSP=1` で公開先と同じ CSP の下で動く。**本物の図面・現場名は試験に入れない**（リポジトリは公開）。
  - Linux で動かすとき：文字コードを UTF-8 にする（`LC_ALL=C.UTF-8`。日本語のファイル名を Chrome に渡せず、図面が開かない）。root なら Chrome に `--no-sandbox`。
  - `node test/trace.mjs`：線分タップ（直線・両端・たどる・画面）。線分タップ・図面の線の読み取りを変えたら流す。
  - `node test/touch.mjs`：計測中の指・トラックパッド・ホイール（本物の Chrome）。指・ホイールの扱いを変えたら流す。
  - `node test/security.mjs`：ログインの証明・入口・利用者の管理 API・管理の画面・初期設定の台本（にせの Cloudflare）・アプリの安全の直し。functions/・admin.html・tools/・ライブラリ・ログイン関係を変えたら流す。
  - `node tools/fbbuild.mjs && node test/firebase.mjs`：Firebase のエミュレータと Chrome で、決まり・登録・名簿・外す・電波なし。firebase/・名簿・ログインを変えたら流す（Java が要る）。
  - `node test/ipad.mjs`：iPad の条件で、線の多い図面を開く・拡大・ページ移動・区画の控え（一致・取り違え・開き直し）・落ちた後の軽い表示。`ENGINE=webkit` でも流す（Chrome だけでは Safari の遅さに気付けない）。PDF の読み込み・描画・線の読み取り・縮小画像を変えたら流す。
  - `node test/browser.mjs`：本物の Chrome（headless）で、公開先と同じ CSP の下で PDF を開けるか・外への通信が止まるか・管理の画面が動くか。ライブラリ・CSP・PDF の読み込みを変えたら流す。
  - `node test/deploy.mjs`：公開の道具が、積算の見つからないときに何も出さずに止まるか・フォルダを移しても積算を見つけるか（写しの中で、にせの公開先・ログインなし・通信なしで動かす。本番には出ない）。`tools/fbbuild.mjs`・`tools/fbdeploy.mjs` を変えたら流す。
  - 画面が指だけの端末（マウスなしの Windows など）で流すと、`test/work.mjs` は保存が「共有」の画面に回って落ちる（アプリの不具合ではない）。`test/check.mjs` は作り物の壁が 353m あるので、終わるまで10分ほどかかることがある。

## dxf-takeoff の積算とのつなぎ（2026-11-24 から）
- 数量の決まりは dxf-takeoff に合わせる（ユーザーの決定）。このアプリからは「積算へ書き出し」で壁の長さ・高さ・ボード高さ・開口・壁種を作業データ（`format:'dxf-takeoff/作業データ'`）で渡し、材料の数・割増（ボード倍率・下地倍率）は積算で数える（`takeoffWork`）。
- 壁は開口の所で切って渡す（積算は壁片が開口をまたぐと開口を引かない）。窓の下（腰）は開口の上の面積にまとめる。壁種は `DXF_SPEC` で積算の仕様名（A2000WI など）に対応させる。
- 壁の `ceil`（天井高）を入れると、ボードは天井高＋100 まで、LGS は高さ H まで（dxf-takeoff の天井までの壁と同じ）。入れていない壁は今までどおり。

## 公開（Firebase。2026-11-24 から）
- 正式な公開先は Firebase（プロジェクト zumen-keisoku、<https://zumen-keisoku.web.app> → firebaseapp.com に移る）。**名簿（Firestore の members/<メール>）の人だけ**。公開は `node tools/fbdeploy.mjs`（push では出ない）。確認だけは `--check`。**積算（dxf-takeoff）が見つからないときは、何も出さずに止まる**（`needEngine`。2026-12-24 から。前は、積算の入っていない版がエラーなしで出て、「数量のまとめ」だけが簡易な数え方に変わった）。初めの「組み込む物：積算 vNN（場所）」で、入れる積算の版を見る。
- 作り：`firebase/src/index.html`・`shell.js`（ログイン画面。誰でも見える）→ 名簿を確かめ → アプリ本体（`index.html`）を Firestore の `app/current`・`parts` から受け取り、`document.write` で入れ替える。**アプリ本体を hosting に置かない**（`fbbuild.mjs` が紛れ込みを止める）。
- アプリ側は `window.zumenAuth`（shell.js の `api()`）で 名簿・ログアウト・確かめ直し（`ZA`・`openRoster`）。
- 決まりは `firebase/firestore.rules.tpl`。持ち主のメールは `firebase/local.json`（git に入れない）から入れる。**リポジトリは公開なので、メール・鍵を書かない**（接続の設定は hosting の `/__/firebase/init.json` から読む）。
- ログインの部品は `firebase/fb/`（Firebase JS SDK 10.14.1。npm の公式の物、読み込み先だけ書き換え）。
- `functions/`・`admin.html`・`_headers`・`tools/setup-cloudflare.mjs` は前の案（Cloudflare）の物で、使っていない。
- GitHub Pages（github.io）は登録なしで誰でも開ける。ユーザーが Firebase 版を確かめたら、止めてリポジトリを非公開にする（ユーザーの決定。合図を待つ）。`main` に push すると GitHub Pages には出る。
- 計測データは各利用者の端末内（IndexedDB）にだけ保存される。サーバーに送る処理は加えない。
