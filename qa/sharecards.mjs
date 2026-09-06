// Share pages and cards, one per chapter.
//
//   s/<chapter>.html          OG tags + redirect to /?s=<chapter>. This is
//                             the URL the stepper keeps in the address bar,
//                             so a copied link unfurls as its own chapter.
//   stills/share-<chapter>.jpg  1200x630 card: chapter text beside the
//                             chapter's engine-rendered still.
//
// Run after stills.mjs whenever chapters or stills change:
//   python3 -m http.server 8899   (repo root)
//   cd qa && node sharecards.mjs
import { writeFileSync, mkdirSync } from 'node:fs';
import { chromium } from 'playwright';
import { CHAPTERS } from '../js/data.js';

const ORIGIN = 'https://telecom-consolidation.onrender.com';
const SDIR = new URL('../s/', import.meta.url).pathname;
const STILLS = new URL('../stills/', import.meta.url).pathname;
mkdirSync(SDIR, { recursive: true });

const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

// --- the redirect pages ------------------------------------------------------
for (const [i, ch] of CHAPTERS.entries()) {
  const title = `${ch.title.replace(/\.$/, '')} — The Consolidation`;
  writeFileSync(`${SDIR}${ch.id}.html`, `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>${esc(title)}</title>
  <meta property="og:title" content="${esc(title)}" />
  <meta property="og:description" content="${esc(ch.body)}" />
  <meta property="og:type" content="article" />
  <meta property="og:url" content="${ORIGIN}/s/${ch.id}.html" />
  <meta property="og:image" content="${ORIGIN}/stills/share-${ch.id}.jpg" />
  <meta property="og:image:width" content="1200" />
  <meta property="og:image:height" content="630" />
  <meta name="twitter:card" content="summary_large_image" />
  <link rel="canonical" href="${ORIGIN}/s/${ch.id}.html" />
  <script>location.replace('/?s=${ch.id}');</script>
</head>
<body>
  <p><a href="/?s=${ch.id}">Chapter ${i + 1} of ${CHAPTERS.length} · ${esc(ch.kicker)} — ${esc(ch.title)} Continue to the story.</a></p>
</body>
</html>
`);
}
console.log(`${CHAPTERS.length} share pages written to s/`);

// --- the cards ---------------------------------------------------------------
const browser = await chromium.launch({
  executablePath: process.env.QA_CHROME || undefined,
  args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--hide-scrollbars'],
});
const page = await browser.newPage({ viewport: { width: 1200, height: 630 }, deviceScaleFactor: 1 });
for (const [i, ch] of CHAPTERS.entries()) {
  await page.setContent(`
    <body style="margin:0"><div style="width:1200px;height:630px;display:flex;background:#070a10;
      font-family:system-ui,-apple-system,sans-serif;overflow:hidden">
      <div style="width:540px;flex:none;padding:60px 52px;display:flex;flex-direction:column;justify-content:space-between;box-sizing:border-box">
        <div style="font:500 17px ui-monospace,monospace;letter-spacing:.14em;color:#5f6f83">THE CONSOLIDATION · 1983–2026</div>
        <div>
          <div style="font:500 19px ui-monospace,monospace;letter-spacing:.1em;color:#97a6b8;margin-bottom:18px">CHAPTER ${i + 1} OF ${CHAPTERS.length} · ${esc(ch.kicker)}</div>
          <div style="font-family:Georgia,serif;font-size:52px;line-height:1.12;letter-spacing:-.01em;color:#e8eef6">${esc(ch.title.replace(/\.$/, ''))}</div>
        </div>
        <div style="font:15px ui-monospace,monospace;color:#5f6f83">telecom-consolidation.onrender.com</div>
      </div>
      <img src="http://localhost:8899/stills/story-${ch.id}.webp"
        style="flex:1;height:630px;object-fit:cover;object-position:center 30%" />
    </div></body>`, { waitUntil: 'networkidle' });
  await page.screenshot({ path: `${STILLS}share-${ch.id}.jpg`, type: 'jpeg', quality: 88 });
  console.log(`share-${ch.id}.jpg`);
}
await browser.close();
