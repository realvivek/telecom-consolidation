// Media deals and regulatory markers: present where they should be, absent
// from every telecom total.
import { launch } from './lib.mjs';

const URL = 'http://localhost:8899/';
let failures = 0;
const fail = (msg) => { failures++; console.log('FAIL', msg); };
const ok = (msg) => console.log(' ok ', msg);

const { browser, page, errors } = await launch({ width: 1440, height: 900 });
await page.goto(URL, { waitUntil: 'load' });
await page.waitForSelector('#dl-rows li', { timeout: 20000 });

// Ledger: the media filter shows exactly the eight media rows.
await page.selectOption('#dl-type', 'media');
await page.waitForTimeout(300);
const media = await page.evaluate(() => ({
  rows: document.querySelectorAll('#dl-rows li').length,
  kinds: [...document.querySelectorAll('#dl-rows .row-kind')].map((k) => k.textContent.trim()),
  titles: [...document.querySelectorAll('#dl-rows .row-title')].map((t) => t.textContent),
}));
if (media.rows !== 8) fail(`media filter shows ${media.rows} rows`);
else ok('ledger lists 8 media transactions');
if (!media.kinds.every((k) => k === 'Media')) fail(`unexpected kinds: ${media.kinds.join(',')}`);
if (!media.titles.some((t) => /Time Warner/.test(t)) || !media.titles.some((t) => /NBCUniversal/.test(t))) {
  fail(`media titles missing majors: ${media.titles.join(' | ')}`);
}
await page.selectOption('#dl-type', 'all');

// Telecom totals unchanged: the closed-deals stat still counts 67.
const statSub = await page.evaluate(() =>
  [...document.querySelectorAll('.stat-sub')].map((s) => s.textContent).join(' | '));
if (!/across 67 transactions/.test(statSub)) fail(`closed-deal count moved: ${statSub}`);
else ok('media rows excluded from telecom totals');

// The curve: nine numbered regulatory markers and the legend below.
const curve = await page.evaluate(() => ({
  lines: document.querySelectorAll('#curve-holder .ch-reg').length,
  badges: document.querySelectorAll('#curve-holder .ch-reg-badge').length,
  legend: document.querySelectorAll('#curve-holder .ch-marks li').length,
  first: document.querySelector('#curve-holder .ch-marks li')?.textContent || '',
}));
if (curve.lines !== 9 || curve.badges !== 9 || curve.legend !== 9) {
  fail(`curve markers: ${JSON.stringify(curve)}`);
} else ok('curve carries 9 regulatory markers with legend');
if (!/consent decree/.test(curve.first)) fail(`legend first entry: ${curve.first.slice(0, 80)}`);

// The lineage chart: same markers on the threads view.
await page.click('#vs-threads');
await page.waitForSelector('#ln-body svg', { timeout: 20000 });
const ln = await page.evaluate(() => ({
  lines: document.querySelectorAll('#ln-body .ln-reg').length,
  badges: document.querySelectorAll('#ln-body .ln-reg-badge').length,
}));
if (ln.lines !== 9 || ln.badges !== 9) fail(`lineage markers: ${JSON.stringify(ln)}`);
else ok('lineage chart carries the same 9 markers');

// The data note names the exclusion.
const note = await page.evaluate(() => document.querySelector('#foot-note').textContent);
if (!/excluded from all telecom totals/.test(note)) fail('data note does not state the media exclusion');
else ok('data note states the media exclusion');

if (errors.length) fail(`console errors: ${errors.slice(0, 3).join(' | ')}`);
console.log(failures ? `\n${failures} FAILURES` : '\nall good');
await browser.close();
process.exit(failures ? 1 : 0);
