// Let it actually play: press Play on the prologue, watch the year advance,
// the chapter hand over (main.js auto-advance), and sample plate positions
// mid-flight to prove nothing shifts while the clock runs.
import { launch, openStory, probe, readPlates } from './lib.mjs';

let failures = 0;
const fail = (msg) => { failures++; console.log('FAIL', msg); };
const ok = (msg) => console.log(' ok ', msg);

const { browser, page, errors } = await launch({ width: 430, height: 680 });
await openStory(page);

const p0 = await probe(page);
if (p0.chapter !== 0) fail(`opens on chapter ${p0.chapter}`);
const playing0 = await page.evaluate(() => window.__STORY.state.playing);
if (playing0) fail('prologue is not held — it is playing');
else ok('opens on the prologue, held');

await page.click('#story-play');
await page.waitForTimeout(1200);
const p1 = await probe(page);
if (!(p1.year > 1983)) fail('play did not advance the year');
else ok(`playing: year ${p1.year}`);

// Watch chapter 2 play and sample the plates every ~800ms.
await page.evaluate(() => window.__STORY.setChapter(1, { play: true }));
await page.waitForTimeout(500);
let snap = null;
for (let i = 0; i < 8; i++) {
  await page.waitForTimeout(800);
  const pr = await probe(page);
  if (pr.chapter !== 1) break;
  const plates = await readPlates(page);
  const now = plates
    .filter((p) => p.id !== '__bell')
    .map((p) => `${p.id}@${p.x0.toFixed(0)},${p.y0.toFixed(0)}`)
    .sort()
    .join(' ');
  if (snap === null) snap = now;
  else if (now !== snap) fail(`plates shifted mid-play:\n  ${snap}\n  ${now}`);
}
ok('plates held still while the chapter played');

// Wait for the chapter to end and main.js to hand over.
await page.waitForFunction(() => window.__STORY.state.chapter >= 2, null, { timeout: 120000 })
  .then(() => ok('chapter handed over to the next'))
  .catch(() => fail('chapter never advanced'));

if (errors.length) fail(`console errors: ${errors.slice(0, 3).join(' | ')}`);
console.log(failures ? `\n${failures} FAILURES` : '\nall good');
await browser.close();
process.exit(failures ? 1 : 0);
