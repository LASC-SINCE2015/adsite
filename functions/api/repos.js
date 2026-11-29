// 公開リポジトリの一覧を返す API（Cloudflare Pages Functions）。
//
//   GET /api/repos … { fetchedAt, repos: [{ name, description, pushedAt, defaultBranch, archived, fork }] }
//
// GitHub の一覧 API を直接呼べない環境から、公開リポジトリの増減を確認するための取得口。
// 返すのは、GitHub でだれでも見られる情報だけ。認証情報は使わないので、非公開のリポジトリは含まれない。
// 認証なしの GitHub API には回数の上限があるため、取得できた一覧は 1 時間使い回す。

const OWNER = 'LASC-SINCE2015';
const PER_PAGE = 100;
const MAX_PAGES = 3;
const CACHE_SECONDS = 60 * 60;

function json(body, status, cacheControl) {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': cacheControl,
      'X-Robots-Tag': 'noindex',
    },
  });
}

async function fetchRepos() {
  const repos = [];
  for (let page = 1; page <= MAX_PAGES; page += 1) {
    const res = await fetch(
      `https://api.github.com/users/${OWNER}/repos?type=owner&per_page=${PER_PAGE}&page=${page}`,
      // GitHub API は User-Agent がないリクエストを断る
      { headers: { Accept: 'application/vnd.github+json', 'User-Agent': 'lasc-atelier-site' } },
    );
    if (!res.ok) {
      const error = new Error('GitHub から一覧を取得できませんでした');
      error.githubStatus = res.status;
      throw error;
    }
    const items = await res.json();
    repos.push(...items);
    if (items.length < PER_PAGE) {
      return repos
        .filter((r) => r.private === false)
        .map((r) => ({
          name: r.name,
          description: r.description ?? '',
          pushedAt: r.pushed_at,
          defaultBranch: r.default_branch,
          archived: r.archived,
          fork: r.fork,
        }));
    }
  }
  // 一部だけの一覧を返すと、残りが消えたように見えるので、失敗にする
  throw new Error('リポジトリが多すぎて、一覧を取りきれませんでした');
}

export async function onRequestGet({ request, waitUntil }) {
  // 問い合わせの文字列が違っても、同じキャッシュを使う
  const cacheKey = new Request(new URL('/api/repos', request.url));
  const cache = globalThis.caches?.default;
  const cached = await cache?.match(cacheKey);
  if (cached) return cached;

  let repos;
  try {
    repos = await fetchRepos();
  } catch (error) {
    return json({ error: error.message, githubStatus: error.githubStatus ?? null }, 502, 'no-store');
  }

  const response = json(
    { fetchedAt: new Date().toISOString(), repos },
    200,
    `public, max-age=${CACHE_SECONDS}`,
  );
  if (cache) waitUntil(cache.put(cacheKey, response.clone()));
  return response;
}
