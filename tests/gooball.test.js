import { describe, it, expect } from 'vitest';
import { applyPreStepBehaviour } from '../src/game/gooball.js';
import { connectBalls } from '../src/game/strands.js';
import { DT, makeScene } from './helpers.js';

const GRAVITY = { gravity: { x: 0, y: 900 } };
function run({ world, balls }, seconds) {
  for (let i = 0; i < seconds * 60; i++) {
    for (const b of balls) applyPreStepBehaviour(b, world);
    world.step(DT);
  }
}

describe('balloon lift at the game\'s gravity', () => {
  it('a loose balloon drifts up and stops at the ceiling', () => {
    const scene = makeScene([['balloon', 400, 500]], GRAVITY);
    run(scene, 0.5);
    const y = scene.balls[0].particle.y;
    expect(y).toBeLessThan(500);
    expect(y).toBeGreaterThan(450);
    run(scene, 20);
    expect(scene.balls[0].particle.y).toBeCloseTo(15, 0);
  });

  const lifted = (basics) => {
    const scene = makeScene([
      ['balloon', 400, 300],
      ...Array.from({ length: basics }, (_, i) => ['basic', 400, 400 + i * 60]),
    ], GRAVITY);
    for (let i = 1; i < scene.balls.length; i++) connectBalls(scene.world, scene.balls[i - 1], scene.balls[i]);
    const before = scene.balls[1].particle.y;
    run(scene, 0.5);
    return before - scene.balls[1].particle.y;
  };
  it('one balloon lifts one basic ball', () => { expect(lifted(1)).toBeGreaterThan(5); });
  it('but not two', () => { expect(lifted(2)).toBeLessThan(0); });

  it('has nothing to push against when gravity is off', () => {
    const scene = makeScene([['balloon', 400, 300]], { ...GRAVITY, gravityEnabled: false });
    run(scene, 2);
    expect(scene.balls[0].particle.y).toBe(300);
  });
});
