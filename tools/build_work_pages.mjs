// site/data/works.json から、作品ごとの紹介ページ（site/works/<id>.html）と site/sitemap.xml を作る。
// 検索エンジンや SNS（X など）は JavaScript を動かさずにページを読むことがあるため、紹介ページは完成した HTML として書き出す。
//
// 使い方（リポジトリのルートで）: node tools/build_work_pages.mjs
// works.json を直したら実行し、できたファイルもコミットする。

import { readFile, writeFile, mkdir, readdir, unlink, access } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SITE = path.join(ROOT, 'site');
const BASE_URL = 'https://lasc-atelier.pages.dev';
const SITE_NAME = 'LASC Atelier';

// 作品ページ以外で、サイトマップに載せるページ
const STATIC_PAGES = ['/', '/about', '/privacy'];

const KIND = {
  game: {
    label: 'ブラウザゲーム',
    titleSuffix: '無料で遊べるブラウザゲーム',
    action: '遊ぶ',
    features: '見どころ',
    howTo: '遊び方',
  },
  app: {
    label: 'Web アプリ',
    titleSuffix: '無料で使える Web アプリ',
    action: '使ってみる',
    features: 'できること',
    howTo: '使い方',
  },
};

const STATUS_BADGE = {
  'coming-soon': 'Coming Soon',
  'in-development': '制作中',
};

function esc(value) {
  return String(value)
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;');
}

async function exists(p) {
  try {
    await access(p);
    return true;
  } catch {
    return false;
  }
}

function pageUrl(work) {
  return `${BASE_URL}/works/${work.id}`;
}

// 作品ごとの共有画像があれば使い、なければサイト共通の画像を使う
async function ogpImage(work) {
  const own = `assets/images/ogp/${work.id}.png`;
  return (await exists(path.join(SITE, own))) ? `${BASE_URL}/${own}` : `${BASE_URL}/assets/images/ogp.png`;
}

function formatDate(ymd) {
  const [y, m, d] = ymd.split('-').map(Number);
  return `${y}年${m}月${d}日`;
}

function jsonLd(work, kind, image) {
  const comingSoon = work.status === 'coming-soon';
  const app = {
    '@context': 'https://schema.org',
    '@type': work.kind === 'game' ? 'VideoGame' : 'WebApplication',
    name: work.title,
    description: work.summary,
    url: pageUrl(work),
    image,
    inLanguage: 'ja',
    author: { '@type': 'Person', name: 'LASC' },
    applicationCategory: work.kind === 'game' ? 'GameApplication' : 'LifestyleApplication',
    operatingSystem: 'Web ブラウザ',
    keywords: work.tags.join(', '),
  };
  if (work.kind === 'game') app.gamePlatform = 'Web ブラウザ';
  if (work.publishedAt) app.datePublished = work.publishedAt;
  if (!comingSoon && work.url) {
    app.offers = { '@type': 'Offer', price: '0', priceCurrency: 'JPY' };
  }
  const breadcrumb = {
    '@context': 'https://schema.org',
    '@type': 'BreadcrumbList',
    itemListElement: [
      { '@type': 'ListItem', position: 1, name: 'トップ', item: `${BASE_URL}/` },
      { '@type': 'ListItem', position: 2, name: '作品', item: `${BASE_URL}/#works` },
      { '@type': 'ListItem', position: 3, name: work.title, item: pageUrl(work) },
    ],
  };
  // </script> で閉じられないよう、< をエスケープする
  const toScript = (obj) => JSON.stringify(obj, null, 2).replaceAll('<', '\\u003c');
  return `  <script type="application/ld+json">\n${toScript(app)}\n  </script>\n  <script type="application/ld+json">\n${toScript(breadcrumb)}\n  </script>`;
}

function actionLinks(work, kind, { large = false } = {}) {
  if (work.status === 'coming-soon') {
    const note = work.releaseNote ? `制作中・${work.releaseNote}` : '制作中';
    return `<p class="work-coming-soon">${esc(note)}</p>`;
  }
  const cls = large ? 'work-action is-large' : 'work-action';
  const links = [
    `<a class="${cls}" href="${esc(work.url)}" target="_blank" rel="noopener" aria-label="${esc(`${work.title}を${kind.action}（新しいタブで開く）`)}">${esc(kind.action)}</a>`,
  ];
  if (work.guide) {
    links.push(
      `<a class="work-guide" href="${esc(work.guide.url)}" target="_blank" rel="noopener" aria-label="${esc(`${work.title}: ${work.guide.label}（新しいタブで開く）`)}">${esc(work.guide.label)}</a>`,
    );
  }
  return links.join('\n            ');
}

function otherWorksList(work, works) {
  const others = works.filter((w) => w.id !== work.id);
  if (others.length === 0) return '';
  const items = others
    .map(
      (w) => `        <li>
          <a class="other-work" href="/works/${esc(w.id)}">
            <span class="other-work-thumbnail"><img src="/${esc(w.thumbnail)}" alt="" loading="lazy"></span>
            <span class="other-work-kind">${esc(KIND[w.kind].label)}</span>
            <span class="other-work-title">${esc(w.title)}</span>
          </a>
        </li>`,
    )
    .join('\n');
  return `
    <section class="section other-works" aria-labelledby="other-works-heading">
      <h2 id="other-works-heading">ほかの作品</h2>
      <ul class="other-works-list">
${items}
      </ul>
    </section>
`;
}

async function renderWorkPage(work, works) {
  const kind = KIND[work.kind];
  if (!kind) throw new Error(`${work.id}: kind が正しくありません（${work.kind}）`);
  const image = await ogpImage(work);
  const url = pageUrl(work);
  const title = `${work.title} - ${kind.titleSuffix} | ${SITE_NAME}`;
  const badge = STATUS_BADGE[work.status];
  const description = work.description ?? [work.summary];

  const tags = work.tags
    .map((t) => `<li><a href="/?tag=${encodeURIComponent(t)}#works" aria-label="${esc(`タグ「${t}」の作品を見る`)}">${esc(t)}</a></li>`)
    .join('');

  const info = [
    ['種類', kind.label],
    work.platform ? ['対応環境', work.platform] : null,
    work.publishedAt ? ['公開日', formatDate(work.publishedAt)] : null,
    badge ? ['状態', work.status === 'coming-soon' ? '制作中（未公開）' : '制作中（遊べる部分から公開中）'] : null,
  ].filter(Boolean);

  const sections = [];
  sections.push(`      <section aria-labelledby="about-heading">
        <h2 id="about-heading">どんな${work.kind === 'game' ? 'ゲーム' : 'アプリ'}？</h2>
${description.map((p) => `        <p>${esc(p)}</p>`).join('\n')}
      </section>`);
  if (work.features?.length) {
    sections.push(`      <section aria-labelledby="features-heading">
        <h2 id="features-heading">${kind.features}</h2>
        <ul>
${work.features.map((f) => `          <li>${esc(f)}</li>`).join('\n')}
        </ul>
      </section>`);
  }
  if (work.howTo?.length) {
    sections.push(`      <section aria-labelledby="howto-heading">
        <h2 id="howto-heading">${kind.howTo}</h2>
        <ol>
${work.howTo.map((h) => `          <li>${esc(h)}</li>`).join('\n')}
        </ol>
      </section>`);
  }
  sections.push(`      <section aria-labelledby="info-heading">
        <h2 id="info-heading">作品の情報</h2>
        <dl class="info-list">
${info.map(([k, v]) => `          <dt>${esc(k)}</dt>\n          <dd>${esc(v)}</dd>`).join('\n')}
        </dl>
      </section>`);

  return `<!doctype html>
<!-- このファイルは tools/build_work_pages.mjs が site/data/works.json から作っています。直接は編集しないでください。 -->
<html lang="ja">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>${esc(title)}</title>
  <meta name="description" content="${esc(work.summary)}">
  <link rel="canonical" href="${url}">
  <meta property="og:type" content="article">
  <meta property="og:site_name" content="${SITE_NAME}">
  <meta property="og:title" content="${esc(`${work.title} | ${SITE_NAME}`)}">
  <meta property="og:description" content="${esc(work.summary)}">
  <meta property="og:url" content="${url}">
  <meta property="og:image" content="${image}">
  <meta property="og:image:width" content="1200">
  <meta property="og:image:height" content="630">
  <meta property="og:image:alt" content="${esc(`${work.title}（${kind.label}）`)}">
  <meta property="og:locale" content="ja_JP">
  <meta name="twitter:card" content="summary_large_image">
  <link rel="icon" href="/assets/images/favicon.svg" type="image/svg+xml">
  <link rel="stylesheet" href="/assets/css/style.css">
  <script src="/assets/js/likes.js" defer></script>
${jsonLd(work, kind, image)}
</head>
<body>
  <header class="site-header">
    <a class="wordmark" href="/">${SITE_NAME}</a>
    <nav aria-label="サイト内">
      <a href="/#works">作品</a>
      <a href="/#profile">プロフィール</a>
    </nav>
  </header>

  <main class="work-page">
    <nav class="breadcrumb" aria-label="現在の位置">
      <ol>
        <li><a href="/">トップ</a></li>
        <li><a href="/#works">作品</a></li>
        <li aria-current="page">${esc(work.title)}</li>
      </ol>
    </nav>

    <article class="work-detail">
      <div class="work-hero">
        <div class="work-thumbnail">
          <img src="/${esc(work.thumbnail)}" alt="${esc(`${work.title}のイメージ`)}">${badge ? `\n          <span class="work-badge${work.status === 'in-development' ? ' is-in-development' : ''}">${esc(badge)}</span>` : ''}
        </div>
        <div class="work-hero-body">
          <p class="work-kind">${esc(kind.label)}</p>
          <h1>${esc(work.title)}</h1>
          <p class="work-lead">${esc(work.summary)}</p>${work.notice ? `\n          <p class="work-notice">${esc(work.notice)}</p>` : ''}
          <ul class="tag-list" aria-label="タグ">${tags}</ul>
          <div class="work-actions">
            ${actionLinks(work, kind)}
            <button type="button" class="like-button" data-work-id="${esc(work.id)}" data-work-title="${esc(work.title)}" hidden><span class="like-icon" aria-hidden="true">♥</span><span class="like-count">0</span></button>
          </div>
        </div>
      </div>

${sections.join('\n\n')}

      <div class="work-cta">
        ${actionLinks(work, kind, { large: true })}
      </div>
    </article>
${otherWorksList(work, works)}  </main>

  <footer class="site-footer">
    <nav class="footer-nav" aria-label="サイトの情報">
      <a href="/about">サイトについて</a>
      <a href="/privacy">プライバシーポリシー</a>
    </nav>
    <small>&copy; ${SITE_NAME}</small>
  </footer>
</body>
</html>
`;
}

function renderSitemap(works) {
  const urls = [...STATIC_PAGES.map((p) => `${BASE_URL}${p}`), ...works.map(pageUrl)];
  return `<?xml version="1.0" encoding="UTF-8"?>
<!-- このファイルは tools/build_work_pages.mjs が作っています。ページを足したら STATIC_PAGES を直して実行してください。 -->
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${urls.map((u) => `  <url>\n    <loc>${u}</loc>\n  </url>`).join('\n')}
</urlset>
`;
}

async function main() {
  const works = JSON.parse(await readFile(path.join(SITE, 'data', 'works.json'), 'utf8'));
  // トップページと同じ並び（公開中を新しい順、制作中で未公開のものは後ろ）
  works.sort((a, b) => {
    const ca = a.status === 'coming-soon';
    const cb = b.status === 'coming-soon';
    if (ca !== cb) return ca ? 1 : -1;
    return (b.publishedAt ?? '').localeCompare(a.publishedAt ?? '');
  });

  const dir = path.join(SITE, 'works');
  await mkdir(dir, { recursive: true });

  // works.json から消えた作品のページを消す
  const ids = new Set(works.map((w) => w.id));
  for (const file of await readdir(dir)) {
    if (file.endsWith('.html') && !ids.has(file.slice(0, -5))) {
      await unlink(path.join(dir, file));
      console.log(`削除: works/${file}`);
    }
  }

  for (const work of works) {
    await writeFile(path.join(dir, `${work.id}.html`), await renderWorkPage(work, works), 'utf8');
    console.log(`作成: works/${work.id}.html`);
  }
  await writeFile(path.join(SITE, 'sitemap.xml'), renderSitemap(works), 'utf8');
  console.log('作成: sitemap.xml');
}

main().catch((err) => {
  console.error(`エラー: ${err.message}`);
  process.exit(1);
});
