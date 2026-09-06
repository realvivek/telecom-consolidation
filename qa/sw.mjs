// The service worker: after one visit, the page and the phone story path
// serve with no network at all. This suite runs its own HTTP server on 8901,
// loads the page once, kills the server, and reloads.
import { spawn } from 'node:child_process';
import { chromium } from 'playwright';

const PORT = 8901;
const ROOT = new URL('..', import.meta.url).pathname;
let failures = 0;
const fail = (msg) => { failures++; console.log('FAIL', msg); };
const ok = (msg) => console.log(' ok ', msg);

const serve = () => spawn('python3', ['-m', 'http.server', String(PORT), '-d', ROOT], { stdio: 'ignore' });
let server = serve();
await new Promise((r) => setTimeout(r, 1200));

const browser = await chromium.launch({
  executablePath: process.env.QA_CHROME || undefined,
  args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader'],
});
const page = await browser.newPage({ viewport: { width: 430, height: 800 } });

// First visit: register and let the precache land.
await page.goto(`http://localhost:${PORT}/`, { waitUntil: 'load' });
await page.evaluate(() => navigator.serviceWorker.ready);
ok('service worker registered and active');
await page.waitForTimeout(2500);   // install precache
const cached = await page.evaluate(async () => {
  const c = await caches.open('consolidation-v1');
  return (await c.keys()).length;
});
if (cached < 15) fail(`precache holds only ${cached} entries`);
else ok(`precache holds ${cached} entries`);

// Kill the network. A reload must still produce the page and the stepper.
server.kill();
await new Promise((r) => setTimeout(r, 800));
await page.reload({ waitUntil: 'domcontentloaded' });
const heroText = await page.evaluate(() => document.querySelector('.hero h1')?.textContent || '');
if (!/broken into eight/.test(heroText)) fail(`offline reload lost the page: "${heroText.slice(0, 60)}"`);
else ok('page reloads with the server down');
await page.waitForSelector('#launch-story:not([hidden])', { timeout: 15000 });
await page.click('#launch-story');
await page.waitForSelector('#stepper:not([hidden])', { timeout: 15000 });
await page.waitForTimeout(600);
const img = await page.evaluate(() => {
  const i = document.querySelector('.st-figure img');
  return i ? i.naturalWidth : 0;
});
if (img < 400) fail(`offline still did not render (naturalWidth ${img})`);
else ok('stepper and stills work offline');

server = serve();   // leave a server up for whoever runs next
await new Promise((r) => setTimeout(r, 800));
server.unref?.();
await browser.close();
console.log(failures ? `\n${failures} FAILURES` : '\nall good');
process.exit(failures ? 1 : 0);
