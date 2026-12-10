# Mybook検索

持っている漫画と小説の巻数と、次の巻の発売日が分かる iPhone 向けのアプリです。

- 作品名で検索すると、漫画版と小説版を分けて表示します。現在の巻数と次巻の発売日、最新刊の表紙が出ます。
- 作品ページでは、表紙が10巻ずつ並びます。右上の丸を押すと「持っている」の印が付きます。
- 本棚、発売予定、ebookjapan の本棚の取り込み、記録の書き出しができます。
- 右上のボタン1つで、表紙の表示と非表示を切り替えられます。
- お試し版：URL の最後に `?demo=1` を付けると、偽のデータで動きを確かめられます。

## 使い始めるまでの手順（依頼者がすること）

### 1. GitHub に置き場所を作る
1. パソコンで https://github.com/new を開く。
2. 「Repository name」に `mybook-kensaku` と入れる。
3. 「Public」を選ぶ（無料で公開するために必要）。
4. 下の緑の「Create repository」を押す。

### 2. ファイルを上げる
Claude が行います。初回だけ、ブラウザに GitHub のログイン確認が出るので許可してください。

### 3. 公開する
1. GitHub の `mybook-kensaku` のページで、上の「Settings」を押す。
2. 左の「Pages」を押す。
3. 「Branch」で `main` を選び、「Save」を押す。
4. 数分たつと、`https://（あなたのGitHubの名前）.github.io/mybook-kensaku/` で開けるようになります。

### 4. 楽天の鍵をもらう
1. https://webservice.rakuten.co.jp/ を開き、楽天のアカウントでログインする。
2. 「+アプリID発行」を押す。
3. アプリの名前に `Mybook検索`、アプリの URL と「許可するサイト」に、手順3の URL を入れる。
4. 発行された `applicationId`（アプリID）と `accessKey` を Claude に伝える。
   Claude が `js/config.js` に入れて、上げ直します。

### 5. 友達に送る
1. 手順3の URL を友達に送る。
2. 友達は iPhone の Safari で開き、共有ボタン（四角から上向きの矢印）→「ホーム画面に追加」→「追加」を押す。

## 作り手向け

- テスト：`node --test "tests/*.test.js"`
- 手元で開く：`node tools/serve.mjs` を実行して、`http://localhost:5173/?demo=1` を開く。
- 鍵はページの中から見える。楽天の「許可するサイト」で、ほかのサイトからは使えないようにしてある。
- 設計書：`docs/superpowers/specs/2026-12-10-mybook-kensaku-design.md`
- 計画書：`docs/superpowers/plans/2026-12-10-mybook-kensaku.md`
