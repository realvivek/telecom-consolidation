// Shared harness for story-mode QA.
import { chromium } from 'playwright';

export const URL = 'http://localhost:8899/';

export async function launch(viewport) {
  const browser = await chromium.launch({
    executablePath: process.env.QA_CHROME || undefined,
    args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--hide-scrollbars'],
  });
  const page = await browser.newPage({ viewport, deviceScaleFactor: 1 });
  const errors = [];
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  page.on('pageerror', (e) => errors.push(String(e)));
  return { browser, page, errors };
}

export async function openStory(page) {
  // The engine suites test the live scene at every viewport, so force it:
  // without ?mode=3d a phone-sized window gets the stills stepper instead.
  await page.goto(`${URL}?mode=3d`, { waitUntil: 'domcontentloaded' });
  // On narrow screens the story does not auto-open; press the button.
  const opened = await page.evaluate(() => !document.querySelector('#story').hidden);
  if (!opened) {
    await page.waitForSelector('#launch-story:not([hidden])', { timeout: 15000 });
    await page.click('#launch-story');
  }
  await page.waitForFunction(() => window.__STORY && !document.querySelector('#story').hidden, null, { timeout: 30000 });
  // Let the first frames render.
  await page.waitForTimeout(400);
}

export const setChapter = (page, i, play = false) =>
  page.evaluate(([i, play]) => window.__STORY.setChapter(i, { play }), [i, play]);

export const scrubTo = (page, year) =>
  page.evaluate((y) => window.__STORY.scrubTo(y), year);

export const probe = (page) => page.evaluate(() => window.__STORY.probe());

/** Every visible tower plate: id, rect (viewport px), and its leader. */
export const readPlates = (page) => page.evaluate(() => {
  const out = [];
  for (const el of document.querySelectorAll('.tower-label')) {
    if (!el.classList.contains('is-on')) continue;
    const r = el.getBoundingClientRect();
    const id = el.dataset.tower;
    const line = document.querySelector(`.story-leaders line[data-for="${id}"]`);
    const dot = document.querySelector(`.story-leaders circle[data-for="${id}"]`);
    const leader = line && line.style.display !== 'none'
      ? { x1: +line.getAttribute('x1'), y1: +line.getAttribute('y1'), x2: +line.getAttribute('x2'), y2: +line.getAttribute('y2') }
      : null;
    const dotAt = dot && dot.style.display !== 'none'
      ? { x: +dot.getAttribute('cx'), y: +dot.getAttribute('cy') }
      : null;
    out.push({ id, x0: r.left, y0: r.top, x1: r.right, y1: r.bottom, w: r.width, h: r.height, leader, dot: dotAt });
  }
  return out;
});

export const chromeRects = (page) => page.evaluate(() => {
  const out = [];
  for (const sel of ['.story-top', '.story-panel', '.story-bar']) {
    const el = document.querySelector(sel);
    if (!el || el.hidden) continue;
    const r = el.getBoundingClientRect();
    out.push({ sel, x0: r.left, y0: r.top, x1: r.right, y1: r.bottom });
  }
  return out;
});

export const overlap = (a, b) =>
  Math.max(0, Math.min(a.x1, b.x1) - Math.max(a.x0, b.x0))
  * Math.max(0, Math.min(a.y1, b.y1) - Math.max(a.y0, b.y0));

const turn = (px, py, qx, qy, rx, ry) => Math.sign((qx - px) * (ry - py) - (qy - py) * (rx - px));
export const segsCross = (a, b) =>
  turn(a.x1, a.y1, a.x2, a.y2, b.x1, b.y1) !== turn(a.x1, a.y1, a.x2, a.y2, b.x2, b.y2)
  && turn(b.x1, b.y1, b.x2, b.y2, a.x1, a.y1) !== turn(b.x1, b.y1, b.x2, b.y2, a.x2, a.y2);

export const segThroughRect = (s, r) => {
  const edges = [
    { x1: r.x0, y1: r.y0, x2: r.x1, y2: r.y0 },
    { x1: r.x1, y1: r.y0, x2: r.x1, y2: r.y1 },
    { x1: r.x1, y1: r.y1, x2: r.x0, y2: r.y1 },
    { x1: r.x0, y1: r.y1, x2: r.x0, y2: r.y0 },
  ];
  return edges.some((e) => segsCross(s, e));
};

export const VIEWPORTS = {
  desktop: { width: 1440, height: 900 },
  phone: { width: 430, height: 800 },
  phoneSmall: { width: 390, height: 844 },
  // A 430x930 phone in portrait with ~250px of browser chrome — the shape
  // the whole session was failing on.
  phoneShort: { width: 430, height: 680 },
};
