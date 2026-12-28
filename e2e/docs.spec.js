// Playwright smoke tests for the docs site.
// We walk every demo page, assert the canvas renders non-blank pixels, and
// confirm at least one control (input[data-key] or button[data-key]) is present
// — the harness binds those, so a missing control would mean broken markup.
import { test, expect } from '@playwright/test';
import { pathToFileURL } from 'node:url';
import { resolve } from 'node:path';

// Pages in reading order. Each row: [url, title fragment].
const PAGES = [
  ['/docs/index.html', /Universe of Goo/i],
  ['/docs/pages/01-particle.html', /Particle/i],
  ['/docs/pages/02-spring.html', /spring/i],
  ['/docs/pages/03-chain.html', /Chain/i],
  ['/docs/pages/04-cloth.html', /Cloth/i],
  ['/docs/pages/05-tower.html', /Tower/i],
  ['/docs/pages/06-gooball.html', /goo ball/i],
  ['/docs/pages/07-balloon.html', /Balloon/i],
];

test.describe('docs site', () => {
  for (const [url, title] of PAGES) {
    test(`loads ${url}`, async ({ page }) => {
      await page.goto(url);
      // Scoped to .docs-main — the sidebar h1 is always "Universe of Goo".
      await expect(page.locator('.docs-main h1').first()).toContainText(title);
      await expect(page.locator('.docs-sidebar')).toBeVisible();
    });
  }

  // Each demo page has a <canvas> inside .demo, plus at least one bound control.
  for (const [url] of PAGES.slice(1)) {
    test(`demo on ${url} renders and has controls`, async ({ page }) => {
      await page.goto(url);
      const canvas = page.locator('.demo canvas');
      await expect(canvas).toBeVisible();

      // At least one control must have data-key (the harness binds those).
      const controlCount = await page.locator('.demo [data-key]').count();
      expect(controlCount).toBeGreaterThan(0);

      // Give the RAF loop a few frames to paint.
      await page.waitForTimeout(600);
      const nonBlank = await page.evaluate(canvasPaintedCheck);
      expect(nonBlank).toBe(true);
    });
  }
});

// Stringified so it can be passed to page.evaluate without `this`-binding
// tricks. Returns true iff the demo canvas has drawn at least some non-bg
// pixels. See the inline comment for the stride logic.
function canvasPaintedCheck() {
  const c = document.querySelector('.demo canvas');
  const ctx = c.getContext('2d');
  const { data } = ctx.getImageData(0, 0, c.width, c.height);
  // Dense stride: bg is #070a13 (7,10,19); demo content (particles,
  // constraints, text) is much brighter. One bright channel anywhere is
  // enough. Stride 4*37 samples ~every 37th pixel across the whole canvas.
  let hits = 0;
  for (let i = 0; i < data.length; i += 4 * 37) {
    if (data[i] > 40 || data[i + 1] > 40 || data[i + 2] > 50) hits++;
  }
  return hits > 0;
}

// -----------------------------------------------------------------------------
// file:// smoke test — the promise the README makes: after `npm run build`,
// double-clicking a built docs page must run. This only works because
// scripts/build-docs.js inlines all JS + CSS into each HTML. If a regression
// re-introduces external <script src> or cross-chunk imports, the browser
// will refuse them over a file:// origin and the demo canvas stays blank.
// -----------------------------------------------------------------------------
test.describe('docs via file://', () => {
  // Spot-check two pages: the simplest (01) and a heavier one (04 cloth).
  const PAGES = [
    'dist/docs/pages/01-particle.html',
    'dist/docs/pages/04-cloth.html',
  ];
  for (const rel of PAGES) {
    test(`runs ${rel} from disk`, async ({ page }) => {
      // Collect any console errors — module-import failures over file:// show
      // up here before they manifest as a blank canvas.
      const errors = [];
      page.on('pageerror', (e) => errors.push(e.message));
      page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });

      const fileUrl = pathToFileURL(resolve(rel)).href;
      await page.goto(fileUrl);
      await expect(page.locator('.demo canvas')).toBeVisible();
      await page.waitForTimeout(600);
      const nonBlank = await page.evaluate(canvasPaintedCheck);
      expect(nonBlank, `canvas blank; console errors: ${errors.join(' | ')}`).toBe(true);
      expect(errors, `unexpected console errors: ${errors.join(' | ')}`).toEqual([]);
    });
  }
});

// -----------------------------------------------------------------------------
// What each demo claims, checked through its own readouts.
// -----------------------------------------------------------------------------
test.describe('demo behaviour', () => {
  const read = async (page, key) => Number.parseFloat(await page.locator(`output[data-key="${key}"]`).textContent());
  const openDemo = async (page, name) => {
    await page.goto(`/docs/pages/${name}.html`);
    await page.waitForTimeout(150);
  };

  test('cloth: toggling shear acts on the live cloth', async ({ page }) => {
    await openDemo(page, '04-cloth');
    const withShear = await read(page, 'links');
    await page.uncheck('input[data-key="shear"]');
    await expect.poll(() => read(page, 'links')).toBeLessThan(withShear);
    await page.check('input[data-key="shear"]');
    await expect.poll(() => read(page, 'links')).toBe(withShear);
  });

  test('goo ball: the seed tower is built, and dropped balls follow K, R and the wall', async ({ page }) => {
    await openDemo(page, '06-gooball');
    expect(await read(page, 'strands')).toBe(6);
    const canvas = page.locator('.demo canvas');
    const { width, height } = await canvas.boundingBox();
    const floor = height - 10;
    const drop = (x, y) => canvas.click({ position: { x, y } });

    await drop(width / 2 - 75, floor - 175); // beside the top of the tower
    await expect.poll(() => read(page, 'strands')).toBe(8);
    await drop(width / 2 + 130, floor - 130); // the wall is in between
    await expect.poll(() => read(page, 'balls')).toBe(7);
    expect(await read(page, 'strands')).toBe(8);
    await page.click('button[data-key="reset"]');
    await expect.poll(() => read(page, 'strands')).toBe(6);
  });

  test('balloon: the chain stands with lift and falls without it', async ({ page }) => {
    await openDemo(page, '07-balloon');
    await page.waitForTimeout(1000);
    expect(await read(page, 'top')).toBeGreaterThan(110);
    await page.uncheck('input[data-key="lift"]');
    await expect.poll(() => read(page, 'top'), { timeout: 10_000 }).toBeLessThan(60);
    await page.check('input[data-key="lift"]');
    await expect.poll(() => read(page, 'top'), { timeout: 10_000 }).toBeGreaterThan(110);
  });

  // Regression: a reset was a zero-length timer that could expire before the
  // next step saw it. Clicking from script, at random moments, lost every one.
  test('Reset is never lost, however it is triggered', async ({ page }) => {
    await openDemo(page, '06-gooball');
    const canvas = page.locator('.demo canvas');
    for (let i = 0; i < 8; i++) {
      await canvas.click({ position: { x: 60, y: 60 } });
      await expect.poll(() => read(page, 'balls')).toBe(6);
      await page.evaluate((ms) => new Promise((done) => {
        setTimeout(() => { document.querySelector('button[data-key="reset"]').click(); done(); }, ms);
      }), i * 2);
      await expect.poll(() => read(page, 'balls')).toBe(5);
    }
  });

  // Regression: demos kept the size they started with, so narrowing the window
  // left the tower standing below the bottom edge.
  test('demos lay themselves out again when the window changes size', async ({ page }) => {
    await openDemo(page, '05-tower');
    await page.setViewportSize({ width: 700, height: 800 });
    // The floor is a grey line 10 px above the bottom edge.
    await expect.poll(() => page.evaluate(() => {
      const c = document.querySelector('.demo canvas');
      const dpr = c.width / c.clientWidth;
      const [r, g, b] = c.getContext('2d').getImageData(5 * dpr, Math.round((c.clientHeight - 10) * dpr), 1, 1).data;
      return [r, g, b];
    })).toEqual([0x2a, 0x33, 0x47]);
  });
});

test('every internal link on every docs page resolves', async ({ page, request }) => {
  const broken = [];
  const checked = new Set();
  for (const [url] of PAGES) {
    await page.goto(url);
    const links = await page.locator('a[href]').evaluateAll((as) => as.map((a) => a.href));
    for (const link of links) {
      if (checked.has(link) || !link.startsWith(new URL(page.url()).origin)) continue;
      checked.add(link);
      const res = await request.get(link);
      // Vite's preview answers unknown paths with index.html, so a missing
      // source file shows up as HTML rather than as a 404.
      const isHtml = (res.headers()['content-type'] ?? '').includes('html');
      if (!res.ok() || (link.endsWith('.js') && isHtml)) broken.push(`${url} → ${link}`);
    }
  }
  expect(broken).toEqual([]);
});
