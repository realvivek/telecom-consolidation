// The stills stepper: phones get one screen per chapter and never download
// the engine; ?mode=3d forces the live scene, ?mode=stills forces the
// stepper, ?s=<chapter> deep-links into either. QA for all of it.
import { launch } from './lib.mjs';

const URL = 'http://localhost:8899/';
let failures = 0;
const fail = (msg) => { failures++; console.log('FAIL', msg); };
const ok = (msg) => console.log(' ok ', msg);

// --- phone: the stepper, end to end -----------------------------------------
{
  const { browser, page, errors } = await launch({ width: 430, height: 800 });
  await page.goto(URL, { waitUntil: 'load' });
  await page.waitForSelector('#launch-story:not([hidden])', { timeout: 20000 });
  await page.click('#launch-story');
  await page.waitForSelector('#stepper:not([hidden])', { timeout: 20000 });
  ok('phone launch opens the stepper');

  const engine = await page.evaluate(() => ({
    story: !!window.__STORY,
    canvas: !!document.querySelector('#story-stage canvas'),
    three: performance.getEntriesByType('resource').some((r) => /three\.module|story\.js/.test(r.name)),
  }));
  if (engine.story || engine.canvas || engine.three) fail(`phone downloaded the engine: ${JSON.stringify(engine)}`);
  else ok('no three.js, no canvas, no story engine on the phone');

  const chips = await page.evaluate(() => document.querySelectorAll('#st-chips button').length);
  if (chips !== 8) fail(`${chips} chapter chips`);
  const img = await page.evaluate(() => {
    const i = document.querySelector('.st-figure img');
    return i && { src: i.src, w: i.naturalWidth };
  });
  if (!img || img.w < 400) fail(`prologue still not loaded: ${JSON.stringify(img)}`);
  else ok(`still loads (${img.w}px wide)`);

  const title = () => page.evaluate(() => document.querySelector('.st-copy h2')?.textContent || '');
  if (!/One company owned/.test(await title())) fail(`opens on "${await title()}"`);

  await page.click('#st-next');
  if (!/The Breakup/.test(await title())) fail(`Next landed on "${await title()}"`);
  else ok('Next pages forward');
  const deals = await page.evaluate(() => document.querySelectorAll('.st-deals li').length);
  if (deals < 3) fail(`breakup chapter lists only ${deals} deals`);
  else ok(`chapter deals listed (${deals})`);
  const url1 = await page.evaluate(() => location.pathname);
  if (url1 !== '/s/breakup.html') fail(`URL after Next: ${url1}`);
  else ok('address carries the share page for the open chapter');

  // a deal with a note expands on tap
  const expanded = await page.evaluate(() => {
    const b = document.querySelector('.st-deal');
    if (!b) return null;
    b.click();
    const note = b.nextElementSibling;
    return { open: !note.hidden, aria: b.getAttribute('aria-expanded'), text: note.textContent.length };
  });
  if (!expanded || !expanded.open || expanded.aria !== 'true' || expanded.text < 20) {
    fail(`deal note did not expand: ${JSON.stringify(expanded)}`);
  } else ok('deal notes expand on tap');

  await page.click('#st-back');
  if (!/One company owned/.test(await title())) fail('Back did not return');

  // chips jump
  await page.evaluate(() => document.querySelectorAll('#st-chips button')[6].click());
  if (!/Endgame/i.test(await title())) fail(`chip jump landed on "${await title()}"`);
  else ok('chapter chips jump');

  // swipe left → next chapter
  await page.evaluate(() => {
    const el = document.querySelector('#stepper');
    const t = (type, x) => el.dispatchEvent(new TouchEvent(type, {
      bubbles: true,
      touches: type === 'touchstart' ? [new Touch({ identifier: 1, target: el, clientX: x, clientY: 400 })] : [],
      changedTouches: [new Touch({ identifier: 1, target: el, clientX: x, clientY: 400 })],
    }));
    t('touchstart', 300);
    t('touchend', 180);
  });
  if (!/Three trunks/.test(await title())) fail(`swipe landed on "${await title()}"`);
  else ok('swipe pages forward');

  // close restores the root URL and returns to the page
  await page.click('#st-close');
  const closed = await page.evaluate(() => ({
    hidden: document.querySelector('#stepper').hidden,
    path: location.pathname,
    s: new URLSearchParams(location.search).get('s'),
  }));
  if (!closed.hidden || closed.s || closed.path !== '/') fail(`close left ${JSON.stringify(closed)}`);
  else ok('close returns to the page at /');

  if (errors.length) fail(`phone console errors: ${errors.slice(0, 3).join(' | ')}`);
  await browser.close();
}

// --- phone: deep link and the 3d override -----------------------------------
{
  const { browser, page, errors } = await launch({ width: 430, height: 800 });
  await page.goto(`${URL}?s=wireless`, { waitUntil: 'load' });
  await page.waitForSelector('#stepper:not([hidden])', { timeout: 20000 });
  const t = await page.evaluate(() => document.querySelector('.st-copy h2')?.textContent || '');
  if (!/Wireless Wars/.test(t)) fail(`?s=wireless opened "${t}"`);
  else ok('?s deep link lands on its chapter');

  // the share page redirects back into the stepper
  await page.goto(`${URL}s/reassembly.html`, { waitUntil: 'load' });
  await page.waitForSelector('#stepper:not([hidden])', { timeout: 20000 });
  const t2 = await page.evaluate(() => document.querySelector('.st-copy h2')?.textContent || '');
  if (!/Re-assembly/.test(t2)) fail(`share page landed on "${t2}"`);
  else ok('a share page round-trips into its chapter');
  await browser.close();

  const b2 = await launch({ width: 430, height: 800 });
  await b2.page.goto(`${URL}?mode=3d`, { waitUntil: 'load' });
  await b2.page.waitForSelector('#launch-story:not([hidden])', { timeout: 20000 });
  await b2.page.click('#launch-story');
  await b2.page.waitForFunction(() => window.__STORY, null, { timeout: 60000 });
  ok('?mode=3d still forces the live scene on a phone');
  if (errors.length) fail(`console errors: ${errors[0]}`);
  await b2.browser.close();
}

// --- desktop: unchanged, and ?mode=stills for parity -------------------------
{
  const { browser, page, errors } = await launch({ width: 1440, height: 900 });
  await page.goto(URL, { waitUntil: 'load' });
  await page.waitForSelector('#launch-story:not([hidden])', { timeout: 20000 });
  await page.click('#launch-story');
  await page.waitForFunction(() => window.__STORY, null, { timeout: 60000 });
  const step = await page.evaluate(() => !!document.querySelector('#stepper'));
  if (step) fail('desktop created the stepper');
  else ok('desktop keeps the live scene');
  await browser.close();

  const b2 = await launch({ width: 1440, height: 900 });
  await b2.page.goto(`${URL}?mode=stills`, { waitUntil: 'load' });
  await b2.page.click('#launch-story');
  await b2.page.waitForSelector('#stepper:not([hidden])', { timeout: 20000 });
  ok('?mode=stills forces the stepper anywhere');
  await b2.browser.close();

  const b3 = await launch({ width: 1440, height: 900 });
  await b3.page.goto(`${URL}?s=reassembly`, { waitUntil: 'load' });
  await b3.page.waitForFunction(() => window.__STORY && window.__STORY.probe().chapter === 3, null, { timeout: 90000 })
    .then(() => ok('?s deep link lands the desktop scene on its chapter'))
    .catch(() => fail('desktop deep link did not reach chapter 3'));
  await b3.browser.close();
  if (errors.length) fail(`desktop console errors: ${errors[0]}`);
}

console.log(failures ? `\n${failures} FAILURES` : '\nall good');
process.exit(failures ? 1 : 0);
