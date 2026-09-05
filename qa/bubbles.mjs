// The bubble map's labels, across the whole clock. The defect this guards
// against: early years — sixty separate companies, nothing merged yet — used
// to render with no labels at all, because names were gated on cluster size.
// Asserts: enough names in every era (including 1983), no two names printed
// over each other, none off the frame.
import { launch, overlap } from './lib.mjs';

// Floors, not targets: the pack is a continuous relaxation sampled mid-run,
// so exact counts wobble by a name or two between visits. The defect this
// suite exists to catch is the early years rendering with no labels at all.
const YEARS = [1983, 1990, 1998, 2008, 2016, 2026];
const MIN_NAMES = { 1983: 10, 1990: 10, 1998: 8, 2008: 6, 2016: 5, 2026: 5 };

let failures = 0;
const fail = (msg) => { failures++; console.log('FAIL', msg); };

for (const [name, vp] of [['desktop', { width: 1440, height: 900 }], ['phone', { width: 430, height: 800 }]]) {
  const { browser, page, errors } = await launch(vp);
  await page.goto('http://localhost:8899/', { waitUntil: 'load' });
  await page.waitForSelector('#bub-scrub', { timeout: 20000 });
  await page.waitForTimeout(1200);

  for (const y of YEARS) {
    await page.evaluate((yy) => {
      const s = document.querySelector('#bub-scrub');
      s.value = String(yy);
      s.dispatchEvent(new Event('input', { bubbles: true }));
    }, y);
    await page.waitForTimeout(3000);   // let the relaxation and the fit settle
    const data = await page.evaluate(() => {
      const svg = document.querySelector('.bub-svg').getBoundingClientRect();
      const names = [...document.querySelectorAll('.bub-name')].map((t) => {
        const r = t.getBoundingClientRect();
        return { text: t.textContent, x0: r.left, y0: r.top, x1: r.right, y1: r.bottom };
      });
      const bubbles = [...document.querySelectorAll('circle.bub')]
        .filter((c) => +c.getAttribute('r') > 0.5).length;
      return { svg, names, bubbles };
    });
    const at = `[${name}] ${y}`;
    if (data.names.length < (MIN_NAMES[y] || 5)) {
      fail(`${at}: only ${data.names.length} names over ${data.bubbles} bubbles`);
    }
    for (let i = 0; i < data.names.length; i++) {
      const a = data.names[i];
      if (a.x0 < data.svg.left - 1 || a.x1 > data.svg.right + 1) fail(`${at}: "${a.text}" off-frame`);
      for (let j = i + 1; j < data.names.length; j++) {
        if (overlap(a, data.names[j]) > 4) fail(`${at}: "${a.text}" over "${data.names[j].text}"`);
      }
    }
    console.log(`${at}: ${data.bubbles} bubbles, ${data.names.length} named`);
    await page.screenshot({ path: new URL(`./bub-${name}-${y}.png`, import.meta.url).pathname });
  }
  if (errors.length) fail(`[${name}] console errors: ${errors[0]}`);
  await browser.close();
}
console.log(failures ? `\n${failures} FAILURES` : '\nall good');
process.exit(failures ? 1 : 0);
