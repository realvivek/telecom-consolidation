// Contact sheet: the story at every other year, tiled into one image, to be
// read by eye. Usage: node walk.mjs [width height] (default 430x800).
import { execSync } from 'node:child_process';
import { launch, openStory, scrubTo } from './lib.mjs';

const SCRATCH = new URL('.', import.meta.url).pathname;
const W = +(process.argv[2] || 430);
const H = +(process.argv[3] || 800);

const { browser, page } = await launch({ width: W, height: H });
await openStory(page);

const years = [];
for (let y = 1983; y <= 2026; y += 2) years.push(y);
years.push(2026.6);

const shots = [];
for (const y of years) {
  await scrubTo(page, y);
  await page.waitForTimeout(850);   // let the lighting fade settle
  const path = `${SCRATCH}walk-${W}x${H}-${String(y).replace('.', '_')}.png`;
  await page.screenshot({ path });
  shots.push({ y, path });
}
await browser.close();

// Tile with PIL.
const py = `
from PIL import Image, ImageDraw
import json
shots = json.loads('''${JSON.stringify(shots)}''')
cols = 6
scale = ${W > 800 ? 0.35 : 0.5}
w, h = int(${W} * scale), int(${H} * scale)
rows = (len(shots) + cols - 1) // cols
sheet = Image.new('RGB', (cols * w, rows * h), '#111')
d = ImageDraw.Draw(sheet)
for i, s in enumerate(shots):
    im = Image.open(s['path']).resize((w, h))
    x, y = (i % cols) * w, (i // cols) * h
    sheet.paste(im, (x, y))
    d.text((x + 6, y + 4), str(s['y']), fill='#ff5')
sheet.save('${SCRATCH}sheet-${W}x${H}.png')
print('sheet-${W}x${H}.png', sheet.size)
`;
execSync(`python3 -c "${py.replace(/"/g, '\\"')}"`, { stdio: 'inherit' });
