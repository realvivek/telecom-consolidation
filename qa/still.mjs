// Does anything move while a chapter plays? The direct test for the most
// repeated complaint. Plate boxes must be identical at every year inside a
// chapter; the plate SET must not change either.
import { launch, openStory, scrubTo, probe, readPlates, VIEWPORTS } from './lib.mjs';

let failures = 0;
const fail = (msg) => { failures++; console.log('FAIL', msg); };

for (const [name, vp] of Object.entries(VIEWPORTS)) {
  const { browser, page } = await launch(vp);
  await openStory(page);
  const chapters = await page.evaluate(() =>
    window.__STORY.chapters.map((c) => ({ id: c.id, from: c.yearFrom, to: c.yearTo })));

  for (const [ci, ch] of chapters.entries()) {
    if (ch.to - ch.from < 0.2) continue;
    const samples = [0.02, 0.25, 0.5, 0.75, 0.98].map((k) => ch.from + (ch.to - ch.from) * k);
    let base = null;
    let baseYear = null;
    for (const y of samples) {
      await scrubTo(page, y);
      const chNow = (await probe(page)).chapter;
      if (chNow !== ci) { fail(`[${name}] ${ch.id}: scrub to ${y} landed in chapter ${chNow}`); continue; }
      const plates = await readPlates(page);
      const snap = plates
        .map((p) => `${p.id}@${p.x0.toFixed(0)},${p.y0.toFixed(0)}`)
        .sort()
        .join(' ');
      // The Bell plaque is allowed to leave when its monument does — but not
      // to move while it is up.
      const strip = (s) => s.split(' ').filter((x) => !x.startsWith('__bell')).join(' ');
      if (base === null) { base = snap; baseYear = y; continue; }
      const same = snap === base
        || (strip(snap) === strip(base) && ch.id === 'breakup');
      if (!same) {
        fail(`[${name}] ${ch.id}: layout changed between ${baseYear.toFixed(2)} and ${y.toFixed(2)}\n  was ${base}\n  now ${snap}`);
        base = snap;
        baseYear = y;
      }
    }
  }
  console.log(`[${name}] done`);
  await browser.close();
}

console.log(failures ? `\n${failures} FAILURES` : '\nall still');
process.exit(failures ? 1 : 0);
