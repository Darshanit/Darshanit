// Builds a local preview of README.md (light and dark, side by side, at GitHub's README width)
// and serves it. Usage: node profile/preview.mjs [--no-serve] [--port 4173]
import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { createServer } from 'node:http';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.dirname(here);
const args = process.argv.slice(2);
const port = Number(args[args.indexOf('--port') + 1]) || 4173;

const readme = await readFile(path.join(root, 'README.md'), 'utf8');
const svgCache = new Map();
async function dataUri(rel) {
  if (!svgCache.has(rel)) {
    const svg = await readFile(path.join(root, rel));
    svgCache.set(rel, `data:image/svg+xml;base64,${svg.toString('base64')}`);
  }
  return svgCache.get(rel);
}

// The README's <picture> picks a card by the OS colour scheme. Here each column is forced
// to one scheme: keep the <img>, point it at that scheme's file and drop the <source>s.
async function forScheme(mode) {
  let html = readme.replace(/<!--[\s\S]*?-->/g, '').replace(/<source [^>]*>/g, '');
  const srcs = [...html.matchAll(/src="(profile\/cards\/[^"]+)-light\.svg"/g)].map((m) => m[1]);
  for (const s of new Set(srcs)) html = html.replaceAll(`src="${s}-light.svg"`, `src="${await dataUri(`${s}-${mode}.svg`)}"`);
  return html;
}

const page = `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Profile README preview</title>
<style>
  body { margin: 0; font: 14px/1.5 -apple-system, BlinkMacSystemFont, "Segoe UI", Helvetica, Arial, sans-serif; background: #e9e4e1; }
  header { padding: 14px 24px; color: #57606a; }
  header b { color: #1f2328; }
  .cols { display: flex; flex-wrap: wrap; gap: 24px; justify-content: center; padding: 0 24px 40px; }
  .col { width: 830px; max-width: 100%; }
  .label { font-weight: 600; margin: 0 0 8px; color: #57606a; }
  .box { border: 1px solid; border-radius: 6px; padding: 24px; box-sizing: border-box; }
  .light .box { background: #ffffff; border-color: #d0d7de; }
  .dark .box { background: #0d1117; border-color: #30363d; }
  .box p { margin: 0 0 16px; text-align: center; }
  .box p:last-child { margin: 0; }
  .box img { max-width: 100%; vertical-align: middle; }
  .box a { text-decoration: none; }
</style>
</head>
<body>
<header><b>Profile README preview</b> · each column is 830px, about the width GitHub gives a profile README on desktop.</header>
<div class="cols">
  <div class="col light"><p class="label">Light</p><div class="box">${await forScheme('light')}</div></div>
  <div class="col dark"><p class="label">Dark</p><div class="box">${await forScheme('dark')}</div></div>
</div>
</body>
</html>
`;

const outDir = path.join(here, 'data');
await mkdir(outDir, { recursive: true });
const out = path.join(outDir, 'preview.html');
await writeFile(out, page);
console.log(`preview: wrote ${path.relative(root, out)}`);

if (!args.includes('--no-serve')) {
  createServer((req, res) => {
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
    res.end(page);
  }).listen(port, () => console.log(`preview: http://localhost:${port}`));
}
