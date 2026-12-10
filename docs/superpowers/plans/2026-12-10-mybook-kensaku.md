# Mybook検索 計画書

> **担当の作業者へ：** 必ず superpowers:executing-plans を使って、作業を1つずつ進めること。各手順は `- [ ]` のチェック欄で管理する。

**目的：** 友達が iPhone で使う、漫画と小説の巻数管理アプリ（PWA）を GitHub Pages に置ける形で作る。

**作り：** 組み立て作業の要らない、素の HTML・CSS・JavaScript（ES モジュール）で作る。判断を含む処理（巻番号の読み取り、発売日の読み取り、漫画か小説かの見分け、作品ごとのまとめ、本棚の文字の取り込み、順番待ち）は `js/lib/` に分け、Node の標準テスト（`node --test`）で確かめる。画面は `js/app.js` が受け持つ。

**道具：** Node 24（テスト用のみ）、楽天ウェブサービス新窓口（`openapi.rakuten.co.jp`、`access-control-allow-origin: *` を確認済み）、Service Worker。

**設計書：** `docs/superpowers/specs/2026-12-10-mybook-kensaku-design.md`

## 全体の決まり

- 白背景。漫画＝朱 `#D9472B`、小説＝藍 `#1F3A5F`、文字＝`#222`。
- 記録は端末の localStorage に保存する。サーバーは置かない。
- 楽天の呼び出しは 1.1 秒に1回まで。同じ問い合わせは 24 時間取り置く。
- 楽天の鍵（`applicationId`・`accessKey`）は `js/config.js` に書く。未設定のときは、画面に「鍵が未設定」と出す。
- 1ページに10巻。表紙の表示・非表示の設定は覚えておく。
- 画面の言葉はすべて日本語にする。

## 気をつけるところ

1. 題名に巻番号が無い本（1巻だけの作品）→ 1巻として扱う。
2. 発売日が「2025年03月上旬」「2025年頃」のようにあいまいな時 → そのまま表示し、並び順ではその月の最後の日として扱う。
3. 楽天がエラーを返した・回線が切れた時 → 赤い一言を出し、取り置いた情報があればそれを出す。
4. 取り込みの文字に巻番号が無い・題名が変 → 読み取れた行だけを確認画面に出す。読み取れなかった行の数も見せる。
5. 端末に保存された記録が壊れている時 → 初期の状態に戻す。壊れた中身は `mybook_broken` に退避する。

---

### 作業1：巻番号と発売日の読み取り
**ファイル：** `js/lib/volume.js`、`js/lib/date.js`、`tests/volume.test.js`、`tests/date.test.js`

**受け渡し：**
- `parseVolume(title) -> number|null`：「(27)」「27巻」「２７」「第3巻」「（1）」に対応する。
- `baseTitle(title) -> string`：巻番号と、「（ドラゴンコミックス）」のような括弧書きを外した題名を返す。
- `parseSalesDate(s) -> {iso: 'YYYY-MM-DD', label: string, exact: boolean}|null`

**テスト：**
- `parseVolume('転生したらスライムだった件（27）')===27`
- `parseVolume('転生したらスライムだった件 ２巻')===2`
- `parseVolume('本好きの下剋上 第三部「領主の養女1」')===1`
- `baseTitle('転生したらスライムだった件（27）')==='転生したらスライムだった件'`
- `parseSalesDate('2025年03月08日')` → `{iso:'2025-03-08', exact:true}`
- `parseSalesDate('2025年03月上旬')` → `iso:'2025-03-31', exact:false`
- `parseSalesDate('')===null`

### 作業2：漫画か小説かの見分けと、作品ごとのまとめ
**ファイル：** `js/lib/kind.js`、`js/lib/series.js`、テスト2つ

**受け渡し：**
- `kindOf({booksGenreId, size, koboGenreId}) -> 'manga'|'novel'|null`
  - `001001` で始まるか、size が「コミック」なら漫画。
  - `001017`（ライトノベル）・`001004`（小説）で始まるか、size が「文庫」なら小説。
- `groupWorks(items, today) -> Work[]`
  - `Work = {key, title, kind, volumes: Volume[], latest, next}`
  - `Volume = {no, title, cover, salesDate, released, url, isbn}`
  - 作品の目印は `kind + ':' + baseTitle`。分冊版（題名に「分冊」「単話」）は除く。同じ巻が重なった時は、表紙のある方を残す。
  - `latest` は発売済みのうち一番大きい巻。`next` はまだ発売前で一番小さい巻。

**テスト：** 漫画と小説の同じ名前の作品が、別々の作品に分かれること。予約中の28巻が `next` になること。分冊版が除かれること。

### 作業3：保存と取り込み、順番待ち
**ファイル：** `js/lib/store.js`、`js/lib/importText.js`、`js/lib/queue.js`、テスト3つ

**受け渡し：**
- `createStore(storage)`
  - `{getWork(key), saveWork(work), setOwned(key, nos), toggleOwned(key, no), ownedUpTo(key, n), listWorks(), totals() -> {manga, novel}, getSetting(k, def), setSetting(k, v), exportJSON(), importJSON(text)}`
  - 保存の鍵は `mybook_v1`。
- `nextToBuy(work, owned) -> number|null`
- `parseShelfText(text) -> {entries: [{title, volumes: number[]}], skipped: number}`
  - 1行ごとに `parseVolume` と `baseTitle` で読み取る。同じ題名はまとめる。
- `createQueue({intervalMs, now, sleep})` → `{add(fn) -> Promise}`
  - 順番に1つずつ実行し、前の実行から `intervalMs` 以上あける。

**テスト：**
- 壊れた JSON を読んでも初期の状態に戻ること。
- 書き出したものを読み込むと、元と同じになること。
- 「転スラ（3）」と「転スラ（4）」の2行が、1件の `[3,4]` にまとまること。
- 順番待ちが前の実行から間をあけること（偽の時計で確かめる）。

### 作業4：楽天への問い合わせ
**ファイル：** `js/api.js`、`js/config.js`

**受け渡し：**
- `searchBooks(keyword, page) -> items[]`：楽天ブックス書籍検索 `/services/api/BooksBook/Search/20170404`。`sort=-releaseDate`、`hits=30`。
- `searchEbooks(keyword) -> items[]`：Kobo `/services/api/Kobo/EbookSearch/20170426`。
- `fetchWork(title, kind) -> Work`：題名で全ページを取り、`groupWorks` でまとめる。電子の発売日を巻番号で突き合わせて `ebookDate` に入れる。
- すべて `queue` を通す。結果は localStorage に `cache:` を付けて 24 時間取り置く。

**確かめ方：** 鍵が入ったあと、本物の「転スラ」で漫画と小説が分かれて出ること。

### 作業5：画面
**ファイル：** `index.html`、`css/style.css`、`js/app.js`

- 下のタブ：本棚／検索／発売予定／設定。
- 検索結果のカード：最新刊の表紙、〔漫画〕〔小説〕の札、一文「◯◯（漫画）の現在の巻数は◯巻で、次巻◯巻は◯月◯日です。」、持っている数。「本棚に入れる」ボタンを付ける。
- 作品ページ：表紙を3列に並べ、10巻ずつページを分ける。表紙の表示・非表示ボタン、「◯巻まで持っている」入力、巻を押すと詳しい情報（紙と電子の日付、持っているかの切り替え、ebookjapan で開く `https://ebookjapan.yahoo.co.jp/search/?keyword=<題名+巻>`）。
- 本棚：〔すべて／漫画／小説〕の切り替え、合計の冊数、次に買う巻、新刊の印（電子の日付で判断）。
- 発売予定：次巻を日付順に並べる。
- 設定：本棚の文字の取り込み（読み取り → 確認 → 反映、進み具合の表示）、書き出しと読み込み、2週間ごとの書き出しのすすめ。
- 初めて開いた時、ホーム画面のアプリとして開いていなければ（`navigator.standalone` が無ければ）、「ホーム画面に追加」の案内を出す。

**確かめ方：** 鍵の代わりに偽の楽天データを返す `?demo=1` で、幅 390px の画面を開き、全部のタブの写真を撮る。

### 作業6：アプリとして入れられる形にして、置き場所の準備
**ファイル：** `manifest.webmanifest`、`sw.js`、`icons/`（案2 の 180・192・512px の PNG）、`README.md`

- Service Worker は、アプリ本体を取り置く。楽天への問い合わせは取り置かない。
- git の保管庫を作り、記録する。GitHub に上げるのは、依頼者の確認を取ってから。
