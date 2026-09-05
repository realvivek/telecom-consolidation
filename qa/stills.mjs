// Render the stepper's stills with the same engine desktops run live — the
// Flock treatment: the stills ARE the scene, pre-rendered. One WebP per
// chapter, at the chapter's end year, phone-framed (430px band mode, mobile
// cast cap), captured at 2x and saved to stills/story-<chapter>.webp.
//
// Run whenever the story data, plaza, or label system changes:
//   python3 -m http.server 8899   (repo root)
//   cd qa && node stills.mjs
import { execSync } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import { chromium } from 'playwright';

const OUT = new URL('../stills/', import.meta.url).pathname;
mkdirSync(OUT, { recursive: true });

const browser = await chromium.launch({
  executablePath: process.env.QA_CHROME || undefined,
  args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--hide-scrollbars'],
});
const page = await browser.newPage({ viewport: { width: 430, height: 800 }, deviceScaleFactor: 2 });
await page.goto('http://localhost:8899/?mode=3d', { waitUntil: 'domcontentloaded' });
await page.waitForSelector('#launch-story:not([hidden])', { timeout: 20000 });
await page.click('#launch-story');
await page.waitForFunction(() => window.__STORY, null, { timeout: 60000 });
// The still is the city alone; the stepper brings its own chrome.
await page.addStyleTag({ content: '.story-top, .story-panel, .story-bar { display: none !important; }' });
await page.waitForTimeout(600);

const chapters = await page.evaluate(() =>
  window.__STORY.chapters.map((c) => ({ id: c.id, from: c.yearFrom, to: c.yearTo })));

const files = [];
for (const [i, ch] of chapters.entries()) {
  // The chapter's END state — the composition its labels were solved for.
  // setChapter for the epilogue (a single instant); scrubTo lands every other
  // chapter's own end year inside that same chapter.
  await page.evaluate(([i2, to, from]) => {
    if (to > from) window.__STORY.scrubTo(to);
    else window.__STORY.setChapter(i2, { play: false });
  }, [i, ch.to, ch.from]);
  await page.waitForTimeout(1400);   // let the lighting fade settle
  const png = `${OUT}story-${ch.id}.png`;
  await page.screenshot({ path: png, clip: { x: 0, y: 24, width: 430, height: 496 } });
  files.push(ch.id);
}
await browser.close();

// PNG → WebP, then drop the PNGs. Quality 82 keeps a night scene's gradients
// clean and lands well under ~100 KB a frame.
execSync(`python3 - <<'EOF'
from PIL import Image
import os
ids = ${JSON.stringify(files)}
for cid in ids:
    p = '${OUT}story-%s.png' % cid
    im = Image.open(p).convert('RGB')
    im.save('${OUT}story-%s.webp' % cid, quality=82, method=6)
    os.remove(p)
    print(cid, os.path.getsize('${OUT}story-%s.webp' % cid) // 1024, 'KB')
EOF`, { stdio: 'inherit' });
