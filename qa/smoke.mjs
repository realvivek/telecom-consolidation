// Does it start at all, on desktop and on a phone? Shots + console errors.
import { launch, openStory, setChapter, scrubTo, probe, readPlates, VIEWPORTS } from './lib.mjs';

const SCRATCH = new URL('.', import.meta.url).pathname;

for (const [name, vp] of Object.entries(VIEWPORTS)) {
  const { browser, page, errors } = await launch(vp);
  try {
    await openStory(page);
    const p0 = await probe(page);
    console.log(`[${name}] open: chapter ${p0.chapter}, year ${p0.year}, lit=${p0.lit.join(',') || '(none)'}`);
    await page.screenshot({ path: `${SCRATCH}smoke-${name}-open.png` });

    await setChapter(page, 3);          // the re-assembly
    await page.waitForTimeout(700);
    await scrubTo(page, 2006.5);
    await page.waitForTimeout(900);
    const p1 = await probe(page);
    const plates = await readPlates(page);
    console.log(`[${name}] ch3 @2006.5: lit=${p1.lit.join(',')}`);
    console.log(`[${name}] plates: ${plates.map((p) => `${p.id}(${Math.round(p.w)}x${Math.round(p.h)})`).join(' ')}`);
    await page.screenshot({ path: `${SCRATCH}smoke-${name}-ch3.png` });

    await setChapter(page, 7);          // epilogue
    await page.waitForTimeout(1100);
    await page.screenshot({ path: `${SCRATCH}smoke-${name}-end.png` });

    if (errors.length) {
      console.log(`[${name}] CONSOLE ERRORS:`);
      for (const e of errors.slice(0, 8)) console.log('   ', e.slice(0, 300));
    } else {
      console.log(`[${name}] no console errors`);
    }
  } finally {
    await browser.close();
  }
}
