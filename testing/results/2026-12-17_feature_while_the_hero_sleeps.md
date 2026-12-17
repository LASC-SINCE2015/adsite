# 確認結果: 作品「勇者が寝たあとで」の追加（feature_while_the_hero_sleeps）

- 確認日: 2026-12-17
- 環境: Cloudflare Pages のプレビュー（このブランチ）と、Chromium 系のブラウザ
- 画面幅: 600px 前後のみ（PC 幅・スマートフォンの実機では確認していない）

## 結果

| 確認したこと | 結果 |
|---|---|
| トップの作品カードが 5 件になり、「勇者が寝たあとで」が先頭に「制作中」の目印付きで出る | OK |
| タグに「対戦」が増える | OK |
| 紹介ページ `/works/while-the-hero-sleeps` が開き、サムネイル・説明・見どころ・遊び方・作品の情報が出る | OK |
| 「遊ぶ」のリンク先が公開版のゲーム（GitHub Pages） | OK |
| ほかの作品の紹介ページの「ほかの作品」に、勇者が寝たあとでが加わる | OK（生成された HTML で確認） |
| サイトマップに紹介ページが加わる | OK |

## 確認していないこと

- 作品ごとの共有画像（`site/assets/images/ogp/while-the-hero-sleeps.png`）は作っていない。作業した環境に Edge / Chrome がないため。紹介ページはサイト共通の画像を使う。手元で `node tools/make_ogp_images.mjs` と `node tools/build_work_pages.mjs` を実行すれば作れる。
- いいねボタンは押していない。
