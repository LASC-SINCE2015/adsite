// SNS で共有されたときに出す画像（OGP 画像、1200×630）を作る。
//   - サイト共通: site/assets/images/ogp.png
//   - 作品ごと:   site/assets/images/ogp/<作品の id>.png（site/data/works.json の作品すべて）
//
// 画像の元になる HTML を一時フォルダに書き、Microsoft Edge（または Google Chrome）のヘッドレスモードで画面を画像に書き出す。
// Windows には Edge が最初から入っているので、追加のインストールは不要。
//
// 使い方（リポジトリのルートで）: node tools/make_ogp_images.mjs
// ブラウザが見つからないときは、環境変数 BROWSER_PATH に msedge.exe / chrome.exe のパスを入れる。
// 作ったあとは node tools/build_work_pages.mjs を実行して、作品ページの og:image を作品ごとの画像に切り替える。

import { readFile, writeFile, mkdir, mkdtemp, rm, access, stat } from 'node:fs/promises';
import { execFileSync } from 'node:child_process';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SITE = path.join(ROOT, 'site');
const WIDTH = 1200;
const HEIGHT = 630;

const BROWSER_CANDIDATES = [
  process.env.BROWSER_PATH,
  'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
  'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe',
  'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
  '/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge',
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  '/usr/bin/microsoft-edge',
  '/usr/bin/google-chrome',
  '/usr/bin/chromium',
].filter(Boolean);

const KIND_LABEL = { game: 'ブラウザゲーム', app: 'Web アプリ' };
const STATUS_LABEL = { 'coming-soon': 'Coming Soon', 'in-development': '制作中' };

async function exists(p) {
  try {
    await access(p);
    return true;
  } catch {
    return false;
  }
}

async function findBrowser() {
  for (const p of BROWSER_CANDIDATES) {
    if (await exists(p)) return p;
  }
  throw new Error('Edge / Chrome が見つかりません。環境変数 BROWSER_PATH にパスを入れてください');
}

function esc(value) {
  return String(value).replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;');
}

// サイトの配色（site/assets/css/style.css のライトモード）と、ロゴ
const BASE_STYLE = `
  * { box-sizing: border-box; margin: 0; }
  html, body { width: ${WIDTH}px; height: ${HEIGHT}px; overflow: hidden; background: #fbf7f0; color: #2a2521;
    font-family: "Yu Gothic UI", "Yu Gothic", "Hiragino Sans", "Noto Sans JP", sans-serif; }
  .serif { font-family: "Yu Mincho", "Hiragino Mincho ProN", "Noto Serif JP", serif; }
  .card { position: absolute; inset: 48px; padding: 56px 64px; border: 2px solid #e4dacb; border-radius: 28px; background: #fffdf9; }
  .brand { display: flex; align-items: center; gap: 18px; }
  .logo { width: 64px; height: 64px; }
  .brand-name { font-size: 40px; font-weight: 700; letter-spacing: 0.02em; }
  .accent-line { width: 64px; height: 5px; background: #a4482f; }
  .muted { color: #6c6157; }
  .url { color: #a4482f; font-size: 26px; }
`;
const LOGO_SVG = `<svg class="logo" viewBox="0 0 32 32"><rect width="32" height="32" rx="7" fill="#a4482f"/><path d="M11 8v16h11" fill="none" stroke="#fbf7f0" stroke-width="3.5" stroke-linecap="round" stroke-linejoin="round"/></svg>`;

function siteHtml() {
  return `<!doctype html><html lang="ja"><head><meta charset="utf-8"><style>${BASE_STYLE}
    .title { margin-top: 56px; font-size: 76px; font-weight: 700; line-height: 1.32; letter-spacing: 0.02em; }
    .foot { position: absolute; left: 64px; right: 64px; bottom: 52px; display: flex; align-items: flex-end; justify-content: space-between; }
    .foot p { margin-top: 18px; font-size: 30px; }
  </style></head><body><div class="card">
    <div class="brand">${LOGO_SVG}<span class="brand-name serif">LASC Atelier</span></div>
    <p class="title serif">つくったものを、<br>並べる場所。</p>
    <div class="foot"><div><div class="accent-line"></div><p class="muted">自作の Web アプリ・ゲームの作品集</p></div><span class="url">lasc-atelier.pages.dev</span></div>
  </div></body></html>`;
}

// 概要の最初の 1 文（長すぎるときは読点で切る）
function catchCopy(summary) {
  let text = summary.split('。')[0];
  while ([...text].length > 40 && text.includes('、')) {
    text = text.slice(0, text.lastIndexOf('、'));
  }
  return [...text].length > 40 ? `${[...text].slice(0, 39).join('')}…` : `${text}。`;
}

// 作品名は「！」の後ろと「（」の前でだけ改行し、いちばん長いまとまりが 1 行に収まる文字の大きさにする
const TITLE_WIDTH = 470;
function titleParts(title) {
  return title.split(/(?<=！)|(?=（)/u).filter(Boolean);
}
function textWidth(text) {
  // 全角を 1、半角英数を 0.6 として数える
  return [...text].reduce((sum, ch) => sum + (/[ -~]/.test(ch) ? 0.6 : 1), 0);
}
function titleSize(title) {
  // 48px 以上で 1 行に収まるなら 1 行にする
  const whole = Math.floor(TITLE_WIDTH / textWidth(title));
  if (whole >= 48) return Math.min(64, whole);
  const longest = Math.max(...titleParts(title).map(textWidth));
  return Math.max(36, Math.min(64, Math.floor(TITLE_WIDTH / longest)));
}

function workHtml(work) {
  const thumb = pathToFileURL(path.join(SITE, work.thumbnail)).href;
  const status = STATUS_LABEL[work.status];
  return `<!doctype html><html lang="ja"><head><meta charset="utf-8"><style>${BASE_STYLE}
    .card { display: grid; grid-template-columns: 500px 1fr; gap: 48px; padding: 44px; }
    .thumb { position: relative; align-self: center; aspect-ratio: 16 / 9; border-radius: 18px; background: #f1e9dc; overflow: hidden; }
    .thumb img { display: block; width: 100%; height: 100%; padding: 16px; object-fit: contain; }
    .badge { position: absolute; top: 16px; left: 16px; padding: 4px 16px; border-radius: 999px; background: #2a2521; color: #fffdf9; font-size: 22px; font-weight: 700; }
    .body { position: relative; display: flex; flex-direction: column; padding-block: 8px; }
    .brand { gap: 12px; }
    .logo { width: 40px; height: 40px; }
    .brand-name { font-size: 26px; }
    .kind { margin-top: 40px; color: #a4482f; font-size: 24px; font-weight: 700; letter-spacing: 0.08em; }
    .title { margin-top: 10px; font-size: ${titleSize(work.title)}px; font-weight: 700; line-height: 1.3; }
    .title span { display: inline-block; white-space: nowrap; }
    .catch { margin-top: 20px; font-size: 24px; line-height: 1.6; }
    .tags { display: flex; flex-wrap: wrap; gap: 8px; margin-top: auto; }
    .tags span { padding: 2px 14px; border: 2px solid #e4dacb; border-radius: 999px; color: #6c6157; font-size: 20px; }
    .url { margin-top: 18px; font-size: 22px; }
  </style></head><body><div class="card">
    <div class="thumb"><img src="${esc(thumb)}" alt="">${status ? `<span class="badge">${esc(status)}</span>` : ''}</div>
    <div class="body">
      <div class="brand">${LOGO_SVG}<span class="brand-name serif">LASC Atelier</span></div>
      <p class="kind">${esc(KIND_LABEL[work.kind] ?? '')}</p>
      <p class="title serif">${titleParts(work.title).map((t) => `<span>${esc(t)}</span>`).join('')}</p>
      <p class="catch muted">${esc(work.catch ?? catchCopy(work.summary))}</p>
      <div class="tags">${work.tags.map((t) => `<span>${esc(t)}</span>`).join('')}</div>
      <p class="url">lasc-atelier.pages.dev</p>
    </div>
  </div></body></html>`;
}

function screenshot(browser, profileDir, htmlFile, outFile) {
  execFileSync(
    browser,
    [
      '--headless=new',
      '--disable-gpu',
      '--hide-scrollbars',
      '--no-first-run',
      '--allow-file-access-from-files',
      `--user-data-dir=${profileDir}`,
      `--window-size=${WIDTH},${HEIGHT}`,
      '--virtual-time-budget=2000',
      `--screenshot=${outFile}`,
      pathToFileURL(htmlFile).href,
    ],
    { stdio: 'ignore' },
  );
}

async function main() {
  const browser = await findBrowser();
  const works = JSON.parse(await readFile(path.join(SITE, 'data', 'works.json'), 'utf8'));
  const tmp = await mkdtemp(path.join(os.tmpdir(), 'lasc-ogp-'));
  const profileDir = path.join(tmp, 'profile');
  const outDir = path.join(SITE, 'assets', 'images', 'ogp');
  await mkdir(outDir, { recursive: true });

  const jobs = [
    { name: 'サイト共通', html: siteHtml(), out: path.join(SITE, 'assets', 'images', 'ogp.png') },
    ...works.map((w) => ({ name: w.id, html: workHtml(w), out: path.join(outDir, `${w.id}.png`) })),
  ];

  try {
    for (const job of jobs) {
      const htmlFile = path.join(tmp, `${job.name === 'サイト共通' ? '_site' : job.name}.html`);
      await writeFile(htmlFile, job.html, 'utf8');
      screenshot(browser, profileDir, htmlFile, job.out);
      const { size } = await stat(job.out);
      console.log(`作成: ${path.relative(ROOT, job.out)}（${Math.round(size / 1024)} KB）`);
    }
  } finally {
    await rm(tmp, { recursive: true, force: true });
  }
}

main().catch((err) => {
  console.error(`エラー: ${err.message}`);
  process.exit(1);
});
