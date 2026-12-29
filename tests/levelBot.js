// -----------------------------------------------------------------------------
// A headless player: loads a real level file and plays it through the real rules.
// -----------------------------------------------------------------------------
// It can only do what a person can: pick up a loose ball, carry it somewhere,
// drop it, wait. That makes it proof that a level can actually be finished.
// -----------------------------------------------------------------------------

import { readFileSync } from 'node:fs';
import { buildLevel } from '../src/game/level.js';
import { BallDrag } from '../src/game/ballDrag.js';
import { levelOutcome } from '../src/game/goal.js';
import { DT } from '../src/game/fixedStep.js';
import { stepScene } from '../src/game/simulation.js';

/** Small seeded generator (mulberry32) so wandering is the same on every run. */
export function seededRandom(seed = 1) {
  let a = seed;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function loadLevel(name) {
  const url = new URL(`../public/levels/${name}.json`, import.meta.url);
  return buildLevel(JSON.parse(readFileSync(url, 'utf8')));
}

/** Simulate `seconds`, stopping early once the level is over. */
export function wait(scene, seconds, random) {
  for (let i = 0; i < seconds * 60; i++) {
    stepScene(scene, DT, { random });
    const outcome = levelOutcome(scene.goal, scene.balls);
    if (outcome === 'won' || outcome === 'lost') return outcome;
  }
  return levelOutcome(scene.goal, scene.balls);
}

/**
 * Drop a loose ball of `type` at (x, y), then give the structure a moment.
 * @returns {number} how many strands it formed.
 */
export function place(scene, [type, x, y], random, pause = 0.6) {
  const ball = scene.balls.find((b) => b.type === type && !b.attached && !b.pinned && b.walk?.kind !== 'pipe');
  if (!ball) throw new Error(`no loose ${type} ball left`);
  const drag = new BallDrag();
  drag.start(ball, x, y);
  drag.release(scene.world, scene.balls);
  const formed = ball.strands.length;
  wait(scene, pause, random);
  return formed;
}
