// Interaction QA: a tap never takes the camera; a drag does; Recentre and a
// new chapter give it back; selecting a building works and comes back clean;
// rotating the phone re-solves; close-and-reopen survives.
import { launch, openStory, setChapter, scrubTo, probe, readPlates } from './lib.mjs';

let failures = 0;
const fail = (msg) => { failures++; console.log('FAIL', msg); };
const ok = (msg) => console.log(' ok ', msg);

const { browser, page, errors } = await launch({ width: 430, height: 800 });
await openStory(page);
await setChapter(page, 3, false);
await scrubTo(page, 2006.5);
await page.waitForTimeout(300);

const cam0 = JSON.stringify((await probe(page)).camera);

// 1. A tap on empty plaza: camera must not move, nothing selected.
await page.mouse.click(30, 470);
await page.waitForTimeout(300);
const p1 = await probe(page);
if (JSON.stringify(p1.camera) !== cam0) fail('tap moved the camera');
else ok('tap does not take the camera');
if (p1.selected) fail(`tap on plaza selected ${p1.selected}`);

// 2. Tap a lit building (under Verizon's roof dot): selects, camera refocuses.
const plates = await readPlates(page);
const vz = plates.find((p) => p.id === 'bellatlantic');
if (!vz || !vz.dot) fail('no verizon dot to aim at');
else {
  await page.mouse.click(Math.round(vz.dot.x), Math.round(vz.dot.y + 30));
  await page.waitForTimeout(400);
  const p2 = await probe(page);
  if (p2.selected !== 'bellatlantic') fail(`tap on tower selected "${p2.selected}"`);
  else ok('tap on a tower walks up to it');
  const floors = await page.evaluate(() =>
    [...document.querySelectorAll('.floor-label.is-on')].length);
  ok(`${floors} storey names shown`);
  // 3. Tap empty ground: deselect, back to the shot, chapter plates back.
  await page.mouse.click(15, 100);
  await page.waitForTimeout(400);
  const p3 = await probe(page);
  if (p3.selected) fail('deselect did not clear');
  if (JSON.stringify(p3.camera) !== cam0) fail('deselect did not return to the shot');
  else ok('deselect returns to the shot');
  const names = (await readPlates(page)).map((p) => p.id).sort().join(',');
  if (!names.includes('sbc')) fail(`chapter plates not restored: ${names}`);
}

// 4. Drag: camera moves and stays where the reader put it.
await page.mouse.move(215, 300);
await page.mouse.down();
for (let i = 1; i <= 10; i++) await page.mouse.move(215 - i * 8, 300 + i * 3);
await page.mouse.up();
await page.waitForTimeout(600);
const p4 = await probe(page);
if (JSON.stringify(p4.camera) === cam0) fail('drag did not orbit');
else ok('drag orbits');

// 5. Recentre: exactly the shot again.
await page.click('#story-reset');
await page.waitForTimeout(300);
const p5 = await probe(page);
if (JSON.stringify(p5.camera) !== cam0) fail('Recentre did not restore the shot');
else ok('Recentre restores the shot');

// 6. Drag again, then a new chapter must return to the shot.
await page.mouse.move(215, 300);
await page.mouse.down();
for (let i = 1; i <= 10; i++) await page.mouse.move(215 + i * 7, 300 - i * 2);
await page.mouse.up();
await setChapter(page, 4, false);
await page.waitForTimeout(300);
const p6 = await probe(page);
if (JSON.stringify(p6.camera) !== cam0) fail('new chapter did not return to the shot');
else ok('a new chapter returns to the shot');

// 7. Rotate to landscape: side chrome, still solvable, no errors.
await page.setViewportSize({ width: 800, height: 430 });
await page.evaluate(() => window.__STORY.resize());
await page.waitForTimeout(500);
const mode = await page.evaluate(() => document.querySelector('#story').dataset.chrome);
if (mode !== 'side') fail(`landscape got chrome mode "${mode}"`);
else ok('landscape phone uses the side card');
const pl7 = await readPlates(page);
if (!pl7.length) fail('no plates after rotation');
else ok(`${pl7.length} plates after rotation`);
await page.screenshot({ path: new URL('./interact-landscape.png', import.meta.url).pathname });

// 8. Close and reopen.
await page.setViewportSize({ width: 430, height: 800 });
await page.evaluate(() => window.__STORY.resize());
await page.click('#story-close');
await page.waitForTimeout(200);
await page.click('#launch-story');
await page.waitForTimeout(600);
const reopened = await page.evaluate(() => !document.querySelector('#story').hidden);
if (!reopened) fail('did not reopen');
else ok('close and reopen works');
await page.screenshot({ path: new URL('./interact-reopen.png', import.meta.url).pathname });

if (errors.length) fail(`console errors: ${errors.slice(0, 3).join(' | ')}`);
console.log(failures ? `\n${failures} FAILURES` : '\nall good');
await browser.close();
process.exit(failures ? 1 : 0);
