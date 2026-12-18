# 確認結果: 一覧の API で GitHub の鍵を使う（feature_repo_list_token）

- 確認日: 2026-12-18
- 環境: 手元の Node.js で `functions/api/repos.js` を直接呼んだ。GitHub の応答は仮のもの

## 結果

| 確認したこと | 結果 |
|---|---|
| `GITHUB_TOKEN` がないときは、認証なしで問い合わせる | OK |
| `GITHUB_TOKEN` があるときは、`Authorization: Bearer` を付けて問い合わせる | OK |
| 失敗したときの応答に `rateLimitRemaining` と `authenticated` が入り、鍵の値は入らない | OK |
| 成功したときの応答は、これまでと同じ形 | OK |

## 確認していないこと

- 公開後の本番の `/api/repos`（公開してから確認する）
