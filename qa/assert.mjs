// The invariants, at every half-year, at three viewports.
//
//  - No two plate boxes overlap. Not by a pixel.
//  - No plate off-frame or on the interface.
//  - No leader longer than a bounded distance.
//  - No plate with an unmeasured (fallback-sized) box.
//  - No leader crosses another leader or another plate's box.
//  - Lit and named are the same set; every plate has a roof dot.
//  - The shot is byte-identical in every chapter.
import {
  launch, openStory, scrubTo, setChapter, probe, readPlates, chromeRects,
  overlap, segsCross, segThroughRect, VIEWPORTS,
} from './lib.mjs';

let failures = 0;
const fail = (msg) => { failures++; console.log('FAIL', msg); };

for (const [name, vp] of Object.entries(VIEWPORTS)) {
  const { browser, page, errors } = await launch(vp);
  await openStory(page);

  // One shot for the whole story: identical at the top of every chapter.
  const shots = [];
  for (let i = 0; i < 8; i++) {
    await setChapter(page, i, false);
    const p = await probe(page);
    shots.push(JSON.stringify([p.camera, p.target]));
  }
  if (new Set(shots).size !== 1) {
    fail(`[${name}] the shot differs between chapters: ${[...new Set(shots)].join(' vs ')}`);
  }

  for (let year = 1983; year <= 2026.5; year += 0.5) {
    await scrubTo(page, year);
    const plates = await readPlates(page);
    const lit = (await probe(page)).lit;
    const chrome = await chromeRects(page);
    const at = `[${name}] ${year}`;

    // Named set == lit set (the plaque is named but never "lit").
    const named = plates.map((p) => p.id).filter((id) => id !== '__bell').sort();
    if (JSON.stringify(named) !== JSON.stringify(lit)) {
      fail(`${at} lit=${lit.join(',')} but named=${named.join(',')}`);
    }

    for (const p of plates) {
      if (p.w < 24 || p.h < 14) fail(`${at} ${p.id} suspicious plate size ${p.w}x${p.h}`);
      if (p.x0 < 0 || p.y0 < 0 || p.x1 > vp.width || p.y1 > vp.height) {
        fail(`${at} ${p.id} off-frame (${p.x0.toFixed(0)},${p.y0.toFixed(0)})-(${p.x1.toFixed(0)},${p.y1.toFixed(0)})`);
      }
      for (const c of chrome) {
        if (overlap(p, c) > 2) fail(`${at} ${p.id} on the interface ${c.sel}`);
      }
      if (!p.dot) fail(`${at} ${p.id} has no roof dot`);
      if (p.leader) {
        const len = Math.hypot(p.leader.x2 - p.leader.x1, p.leader.y2 - p.leader.y1);
        if (len > 420) fail(`${at} ${p.id} leader ${len.toFixed(0)}px`);
        if (p.dot && (Math.abs(p.leader.x2 - p.dot.x) > 2 || Math.abs(p.leader.y2 - p.dot.y) > 2)) {
          fail(`${at} ${p.id} leader does not end on its dot`);
        }
      }
    }

    for (let i = 0; i < plates.length; i++) {
      for (let j = i + 1; j < plates.length; j++) {
        const a = plates[i];
        const b = plates[j];
        if (overlap(a, b) > 1) fail(`${at} plates overlap: ${a.id} × ${b.id} (${overlap(a, b).toFixed(0)}px²)`);
        if (a.leader && b.leader && segsCross(a.leader, b.leader)) {
          fail(`${at} leaders cross: ${a.id} × ${b.id}`);
        }
        const shrink = (r) => ({ x0: r.x0 + 1, y0: r.y0 + 1, x1: r.x1 - 1, y1: r.y1 - 1 });
        if (a.leader && segThroughRect(a.leader, shrink(b))) fail(`${at} ${a.id} leader through ${b.id} plate`);
        if (b.leader && segThroughRect(b.leader, shrink(a))) fail(`${at} ${b.id} leader through ${a.id} plate`);
      }
    }
  }

  if (errors.length) fail(`[${name}] console errors: ${errors[0]}`);
  console.log(`[${name}] done`);
  await browser.close();
}

console.log(failures ? `\n${failures} FAILURES` : '\nall green');
process.exit(failures ? 1 : 0);
