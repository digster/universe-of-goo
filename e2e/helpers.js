// Shared helpers for the canvas specs.
// The scene is always 1280×720 units, whatever size the canvas is on screen or
// in memory, so specs think in scene units and convert at the last moment.
export const SCENE = { w: 1280, h: 720 };

export async function openGame(page) {
  await page.goto('/');
  await page.waitForFunction(() => window.goo?.state === 'playing');
}

/** Scene units → viewport CSS pixels. */
export async function toCss(page, { x, y }) {
  const box = await page.locator('#stage').boundingBox();
  return { x: box.x + (x * box.width) / SCENE.w, y: box.y + (y * box.height) / SCENE.h };
}

/** Press on `from` and move to `to`, both in scene units, without releasing. */
export async function dragTo(page, from, to) {
  const a = await toCss(page, from);
  const b = await toCss(page, to);
  await page.mouse.move(a.x, a.y);
  await page.mouse.down();
  await page.mouse.move(b.x, b.y, { steps: 6 });
}

/** Current position of the first loose ball. */
export const looseBall = (page) => page.evaluate(() => {
  const { x, y } = window.goo.scene.balls.find((b) => !b.attached && !b.pinned).particle;
  return { x, y };
});

/** Strands tied to a particle the world no longer simulates. Always want 0. */
export const ghostStrands = (page) => page.evaluate(() => {
  const { world } = window.goo.scene;
  const live = new Set(world.particles);
  return world.constraints.filter((c) => !live.has(c.a) || !live.has(c.b)).length;
});

/**
 * How many points along a scene-space segment are the goo-yellow used for
 * strands, solid or as the faded preview. Tested by hue rather than brightness:
 * at 45 % opacity on a near-black background the preview is only about
 * (105, 87, 36), far darker than a finished strand.
 */
export const yellowAlong = (page, a, b) => page.evaluate(({ a, b, w }) => {
  const canvas = document.getElementById('stage');
  const scale = canvas.width / w;
  const ctx = canvas.getContext('2d');
  let hits = 0;
  for (let i = 1; i < 40; i++) {
    const x = Math.round((a.x + ((b.x - a.x) * i) / 40) * scale);
    const y = Math.round((a.y + ((b.y - a.y) * i) / 40) * scale);
    const [r, g, bl] = ctx.getImageData(x, y, 1, 1).data;
    if (r > 70 && g > 0.6 * r && g < r && bl < 0.6 * g) hits++;
  }
  return hits;
}, { a, b, w: SCENE.w });
