// Closeness scan: for every chapter and viewport, how much does each plate
// cover its own building, and how short does its visible stem get? These are
// the two things a reader notices that the overlap invariants cannot see.
import { launch, openStory, setChapter, scrubTo, readPlates, VIEWPORTS, overlap } from './lib.mjs';

let worst = [];
for (const [name, vp] of Object.entries(VIEWPORTS)) {
  const { browser, page } = await launch(vp);
  await openStory(page);
  const chapters = await page.evaluate(() =>
    window.__STORY.chapters.map((c) => ({ id: c.id, from: c.yearFrom, to: c.yearTo })));
  for (const [ci, ch] of chapters.entries()) {
    await setChapter(page, ci, false);
    const lay = await page.evaluate((i) => window.__STORY.layout(i), ci);
    const rects = new Map(lay.filter((l) => l.rect).map((l) => [l.id, l.rect]));
    const samples = ch.to > ch.from
      ? [ch.from + 0.05, (ch.from + ch.to) / 2, ch.to - 0.02] : [ch.from];
    const stems = new Map();
    for (const y of samples) {
      await scrubTo(page, y);
      for (const p of await readPlates(page)) {
        if (!p.leader) continue;
        const len = Math.hypot(p.leader.x2 - p.leader.x1, p.leader.y2 - p.leader.y1);
        stems.set(p.id, Math.min(stems.get(p.id) ?? Infinity, len));
      }
    }
    await scrubTo(page, ch.to - 0.02 > ch.from ? ch.to - 0.02 : ch.from);
    for (const p of await readPlates(page)) {
      const own = rects.get(p.id);
      const cover = own ? overlap(p, own) : 0;
      const stem = stems.get(p.id) ?? null;
      if (cover > 40 || (stem !== null && stem < 12)) {
        worst.push({ vp: name, ch: ch.id, id: p.id, cover: Math.round(cover), stem: stem === null ? '-' : Math.round(stem) });
      }
    }
  }
  await browser.close();
  console.log(`[${name}] scanned`);
}
worst.sort((a, b) => b.cover - a.cover);
if (!worst.length) console.log('\nclean: no plate covers its building, no stem under 12px');
else {
  console.log('\noffenders (cover px², min stem px):');
  for (const w of worst) console.log(`  ${w.vp.padEnd(10)} ${w.ch.padEnd(11)} ${w.id.padEnd(14)} cover=${String(w.cover).padStart(5)} stem=${w.stem}`);
}
process.exit(0);
