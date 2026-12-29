// Playwright specs for the game entry point: booting, level flow, layout.
import { test, expect } from '@playwright/test';
import { dragTo, ghostStrands, looseBall, openGame, toCss } from './helpers.js';

const attachEverything = (page) => page.evaluate(() => {
  for (const b of window.goo.scene.balls) b.attached = true;
});

test.describe('game', () => {
  test('loads level-01 and draws it', async ({ page }) => {
    await openGame(page);
    await expect(page.locator('#hud-level')).toContainText(/First Tower/i);
    await expect(page.locator('#hud-count')).toContainText(/\d+\s*\/\s*\d+/);

    await page.waitForTimeout(100); // at least one frame
    const bright = await page.evaluate(() => {
      const c = document.querySelector('#stage');
      const { data } = c.getContext('2d').getImageData(0, 0, c.width, c.height);
      for (let i = 0; i < data.length; i += 4 * 97) if (data[i + 2] > 120) return true;
      return false;
    });
    expect(bright).toBe(true);
  });

  test('docs and sandbox links resolve from game header', async ({ page }) => {
    await page.goto('/');
    await expect(page.locator('.hud-links a', { hasText: /sandbox/i })).toHaveAttribute('href', /sandbox\.html$/);
    await expect(page.locator('.hud-links a', { hasText: /docs/i })).toHaveAttribute('href', /docs\/index\.html$/);
  });
});

test.describe('level flow', () => {
  // Regression: this used to load the next level instead.
  test('Restart after losing reloads the same level, once', async ({ page }) => {
    await openGame(page);
    await attachEverything(page);
    await expect(page.locator('#overlay')).toBeVisible();
    const fetched = [];
    page.on('request', (r) => { if (r.url().includes('/levels/')) fetched.push(r.url().split('/').pop()); });
    await page.click('#overlay-next');
    await page.waitForFunction(() => window.goo.state === 'playing');
    await expect(page.locator('#hud-level')).toContainText(/First Tower/i);
    expect(fetched).toEqual(['01-first-tower.json']);
  });

  test('the Restart button in the header works without a keyboard', async ({ page }) => {
    await openGame(page);
    await page.evaluate(() => { window.goo.scene.stale = true; });
    await page.click('#hud-restart');
    await page.waitForFunction(() => window.goo.state === 'playing' && !window.goo.scene.stale);
  });

  test('winning leads to the next level', async ({ page }) => {
    await openGame(page);
    await page.evaluate(() => { const g = window.goo.scene.goal; g.count = g.required; });
    await expect(page.locator('#overlay-title')).toHaveText('Level complete');
    await expect(page.locator('#overlay-next')).toBeFocused();
    await page.keyboard.press('Enter');
    await expect(page.locator('#hud-level')).toContainText(/Chasm/i);
    await expect(page.locator('#overlay')).toBeHidden();
  });

  test('restarting mid-drag drops the held ball and leaves no ghost strand', async ({ page }) => {
    await openGame(page);
    await dragTo(page, await looseBall(page), { x: 560, y: 600 });
    expect(await page.evaluate(() => window.goo.heldBall !== null)).toBe(true);
    await page.evaluate(() => { window.goo.scene.stale = true; });
    await page.keyboard.press('r');
    await page.waitForFunction(() => window.goo.state === 'playing' && !window.goo.scene.stale);
    await page.mouse.up();
    expect(await page.evaluate(() => window.goo.heldBall)).toBe(null);
    expect(await ghostStrands(page)).toBe(0);
  });

  test('warns, without ending the level, when too few loose balls remain', async ({ page }) => {
    await openGame(page);
    await expect(page.locator('#notice')).toBeHidden();
    await page.evaluate(() => {
      const { balls, goal } = window.goo.scene;
      balls.filter((b) => !b.attached).slice(goal.required - 1).forEach((b) => { b.attached = true; });
    });
    await expect(page.locator('#notice')).toContainText(/too few/i);
    expect(await page.evaluate(() => window.goo.state)).toBe('playing');
  });

  test('a level that cannot be fetched offers a retry that works', async ({ page }) => {
    let fail = true;
    await page.route('**/levels/*.json', (r) => (fail ? r.fulfill({ status: 500, body: '' }) : r.continue()));
    await page.goto('/');
    await expect(page.locator('#overlay-title')).toHaveText(/could not load/i);
    fail = false;
    await page.click('#overlay-next');
    await expect(page.locator('#hud-level')).toContainText(/First Tower/i);
  });

  test('Ctrl+R style shortcuts do not restart the level', async ({ page }) => {
    await openGame(page);
    await page.evaluate(() => {
      window.goo.scene.mark = 'same scene';
      window.dispatchEvent(new KeyboardEvent('keydown', { key: 'r', ctrlKey: true }));
    });
    await page.waitForTimeout(150);
    expect(await page.evaluate(() => window.goo.scene.mark)).toBe('same scene');
  });
});

test.describe('playing', () => {
  // The unit tests win every level through the game rules. This one does it with
  // a mouse, through the pointer, renderer and overlay as well.
  test('level 1 can be won by building with the mouse', async ({ page }) => {
    await openGame(page);
    for (const [x, y] of [[740, 480], [690, 395], [790, 395], [745, 310], [820, 310]]) {
      await dragTo(page, await looseBall(page), { x, y });
      await page.mouse.up();
      await page.waitForTimeout(300);
    }
    expect(await page.evaluate(() => window.goo.scene.goal.entry !== null)).toBe(true);
    await expect(page.locator('#overlay-title')).toHaveText('Level complete', { timeout: 20_000 });
  });

  test('a ball dropped on the pipe is not counted', async ({ page }) => {
    await openGame(page);
    const pipe = await page.evaluate(() => ({ x: window.goo.scene.goal.x, y: window.goo.scene.goal.y }));
    await dragTo(page, await looseBall(page), pipe);
    await page.mouse.up();
    await page.waitForTimeout(500);
    await expect(page.locator('#hud-count')).toHaveText('0 / 4');
  });
});

test.describe('layout', () => {
  // Regression: wide windows used to push the floor off screen and tall ones
  // stretched the scene to more than twice its height.
  for (const [width, height] of [[1280, 800], [1366, 768], [1920, 1080], [2560, 1080], [1024, 1366], [844, 390], [390, 844]]) {
    test(`whole scene is visible and undistorted at ${width}×${height}`, async ({ page }) => {
      await page.setViewportSize({ width, height });
      await openGame(page);
      const canvas = await page.locator('#stage').boundingBox();
      const stage = await page.locator('.game-stage').boundingBox();
      expect(canvas.width / canvas.height).toBeCloseTo(16 / 9, 1);
      expect(canvas.y).toBeGreaterThanOrEqual(stage.y - 0.5);
      expect(canvas.y + canvas.height).toBeLessThanOrEqual(stage.y + stage.height + 0.5);
      expect(canvas.x + canvas.width).toBeLessThanOrEqual(width + 0.5);
      // And it uses the space: one side of the stage is filled.
      const fill = Math.max(canvas.width / stage.width, canvas.height / stage.height);
      expect(fill).toBeGreaterThan(0.99);
    });
  }

  test('renders at device resolution on a high-density display', async ({ browser }) => {
    const page = await browser.newPage({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 2 });
    await openGame(page);
    await page.waitForTimeout(100);
    const ratio = await page.evaluate(() => {
      const c = document.getElementById('stage');
      return c.width / c.clientWidth;
    });
    expect(ratio).toBeCloseTo(2, 1);
    // Picking still lines up after the backing store changed size.
    const at = await looseBall(page);
    const css = await toCss(page, at);
    await page.mouse.move(css.x, css.y);
    await page.mouse.down();
    expect(await page.evaluate(() => window.goo.heldBall !== null)).toBe(true);
    await page.close();
  });
});
