// Playwright specs for the drag-attachment preview.
// The unit tests prove the preview list matches the strands that form. These
// prove that the list actually reaches the screen, and only while dragging.
import { test, expect } from '@playwright/test';
import { dragTo, looseBall, openGame, yellowAlong } from './helpers.js';

const strandCount = (page) => page.evaluate(() => window.goo.scene.world.constraints.length);

// Stop the clock so the structure cannot sway out from under the sampled line.
// Dragging, previews and drawing all keep working.
const freeze = (page) => page.evaluate(() => { window.goo.scene.world.step = () => {}; });

/** An anchor and a spot 110 units beside it that the preview should bridge. */
const target = (page) => page.evaluate(() => {
  const { x, y } = window.goo.scene.balls.find((b) => b.pinned).particle;
  return { anchor: { x, y }, drop: { x: x - 100, y: y - 45 } };
});

test.describe('drag preview', () => {
  test('mid-drag shows the preview; release turns it into a strand', async ({ page }) => {
    await openGame(page);
    await freeze(page);
    const { anchor, drop } = await target(page);
    const before = await strandCount(page);
    // Skip the first and last third so neither ball is sampled.
    const between = (t) => ({ x: drop.x + (anchor.x - drop.x) * t, y: drop.y + (anchor.y - drop.y) * t });
    const sample = () => yellowAlong(page, between(0.3), between(0.7));
    expect(await sample()).toBe(0);

    await dragTo(page, await looseBall(page), drop);
    await expect.poll(sample).toBeGreaterThan(10); // dashed, so not every point
    expect(await strandCount(page)).toBe(before);

    await page.mouse.up();
    await expect.poll(() => strandCount(page)).toBeGreaterThan(before);
    await expect.poll(sample).toBeGreaterThan(35); // solid
  });

  test('outside attachment radius → no preview, no strand on release', async ({ page }) => {
    await openGame(page);
    await freeze(page);
    const { anchor } = await target(page);
    const before = await strandCount(page);
    const far = { x: 120, y: 120 };
    await dragTo(page, await looseBall(page), far);
    await page.waitForTimeout(60);
    expect(await yellowAlong(page, { x: 150, y: 150 }, { x: anchor.x - 120, y: anchor.y - 120 })).toBe(0);
    await page.mouse.up();
    expect(await strandCount(page)).toBe(before);
  });
});
