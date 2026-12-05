# 価格調査の中継（Cloudflare Workers・合言葉つき）

公開サイト（GitHub Pages）では `server.js` を動かせないので、価格調査の WONDER 中継をここで Cloudflare Workers に置きます。
無料プランで足ります（1 日 10 万リクエスト。価格調査 1 回はカード 1 種あたり 1〜5 リクエスト）。

この中継は合言葉を知っている人しか使えず、不特定多数には公開しません（WONDER の利用規約で、利用者の入力をその都度送って結果を加工して提示するプログラムの公開には管理者の事前承諾が要るため）。合言葉は使う人にだけ伝えてください。

HTML の解析は `../lib/wonder.js` を `server.js` と共有しているので、WONDER のページ構造が変わったときはそのファイルだけ直します。

## 初回の手順

このフォルダで実行します。

1. 依存を入れる（wrangler だけ）

   ```sh
   npm install
   ```

2. Cloudflare にログインする（ブラウザが開くので「許可」を押す）

   ```sh
   npm run login
   ```

3. 合言葉を登録する。長めのランダムな文字列を使う（例の作り方: `openssl rand -base64 32`）。
   入力した値は Cloudflare にだけ保存され、このリポジトリには残らない。

   ```sh
   npm run secret
   ```

4. デプロイする。表示された `https://edh-price-relay.<サブドメイン>.workers.dev` が中継の URL

   ```sh
   npm run deploy
   ```

5. 公開サイトの価格調査タブを開き、「合言葉つきの中継を使う」に URL と合言葉を入れる。保存はブラウザの localStorage だけ。
   `js/price-search-ui.js` の `PRICE_PUBLIC_RELAY` に中継の URL を書いておくと、利用者は合言葉だけ入れれば済む。

## 動作確認

デプロイ直後に、Cloudflare から WONDER に到達できるかを 1 回だけ確かめる（`<URL>` と `<合言葉>` を置き換える）。

```sh
curl -s -H 'X-Price-Token: <合言葉>' '<URL>/api/search?card=%E7%A8%B2%E5%A6%BB' | head -c 300
```

`"total":` と `"rows":[` が返れば通っている。`unauthorized` なら合言葉が違う。

## 設定

- `wrangler.jsonc` の `ALLOWED_ORIGINS`: 中継を使ってよいページの発信元。公開サイトと、手元の `npm start` の画面（`http://127.0.0.1:8765` と `http://localhost:8765`）を入れている。公開サイトの URL を変えたらここも変える。ここに無い発信元からは、合言葉が合っていても「中継に接続できません」になる（ブラウザが CORS で止めるため）
- 合言葉を変えるとき: もう一度 `npm run secret` を実行する。古い合言葉はその場で無効になる
- 手元で中継だけ動かすとき: `.dev.vars.example` を `.dev.vars` にコピーして合言葉を書き、`npm run dev`（`http://127.0.0.1:8787`）。`.dev.vars` の `ALLOWED_ORIGINS` で手元の画面（`npm start`）からの利用を許可する
- ログを見る: `npm run tail`

## 守っていること

- 合言葉が合わない要求は何もしないで 401 を返す
- 利用の量は `wrangler.jsonc` の `ratelimits` で IP ごと（1 分 40 件。合言葉の検査より前に見る）と全体（1 分 300 件。合言葉が合った要求だけ）に抑える
- 通信相手は WONDER と、売り場リンクのリダイレクト先（link.cloud-strix.com）だけ
- WONDER への問い合わせは 2 秒以上の間隔、同じ検索は 10 分キャッシュ。どちらも同じインスタンスの中でだけ効く（Cloudflare が要求ごとに別のインスタンスを使うこともある。Cache API は `*.workers.dev` では何もしないので、キャッシュはメモリに持つ）。WONDER の `robots.txt` は検索ページのクロールを禁止しているので、人が操作したときだけ使う個人利用の前提は変えない
