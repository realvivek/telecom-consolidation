// Why is that label THERE? Dumps each chapter's exact solver inputs from the
// live page, re-runs the solver offline, and reports every plate's direction
// from its anchor and whether its placement hint was satisfied. Iterate on
// js/labels.js weights or PLATE_HINTS against this — numbers, not squinting.
// Usage: node explain.mjs [width height]   (default 430 800)
import { launch, openStory } from './lib.mjs';
import { solveLabels } from '../js/labels.js';

const W = +(process.argv[2] || 430);
const H = +(process.argv[3] || 800);

const { browser, page } = await launch({ width: W, height: H });
await openStory(page);
const dump = await page.evaluate(() => {
  const out = [];
  for (let i = 0; i < window.__STORY.chapters.length; i++) {
    const l = window.__STORY.layout(i);
    out.push({
      id: window.__STORY.chapters[i].id,
      items: l.items,
      buildings: l.buildings,
      chrome: window.__STORY.probe().chrome.rects,
    });
  }
  return out;
});
await browser.close();

const dir = (it, b) => {
  const dx = Math.round(b.cx - it.ax);
  const dy = Math.round(b.cy - it.ay);
  return `${dx > 12 ? 'R' : dx < -12 ? 'L' : '·'}${dy > 12 ? 'D' : dy < -12 ? 'U' : '·'} dx=${String(dx).padStart(4)} dy=${String(dy).padStart(4)}`;
};
for (const ch of dump) {
  const { boxes, dropped } = solveLabels(ch.items, { width: W, height: H, chrome: ch.chrome, buildings: ch.buildings });
  console.log(`\n== ${ch.id}`);
  for (const it of ch.items) {
    const b = boxes.get(it.id);
    const hint = it.prefer ? ` hint=${JSON.stringify(it.prefer)}` : '';
    const ok = it.prefer && b
      ? ((!it.prefer.uy || Math.sign(b.cy - it.ay) === it.prefer.uy)
        && (!it.prefer.ux || Math.sign(b.cx - it.ax) === it.prefer.ux) ? ' ✓' : ' MISSED')
      : '';
    console.log(`   ${it.id.padEnd(14)} ${b ? dir(it, b) : 'DROPPED'}${hint}${ok}`);
  }
  if (dropped.size) console.log(`   dropped: ${[...dropped].join(', ')}`);
}
