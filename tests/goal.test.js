import { describe, it, expect } from 'vitest';
import { deliverBalls, levelOutcome, updatePipe } from '../src/game/goal.js';
import { connectBalls } from '../src/game/strands.js';
import { makeScene } from './helpers.js';

const pipe = (x, y, extra) => ({ x, y, radius: 40, reach: 100, required: 2, count: 0, entry: null, ...extra });

/** An anchor at (300, 300) joined to a ball at (400, 300). */
function connected(extra = []) {
  const s = makeScene([['fixed', 300, 300], ['basic', 400, 300], ...extra]);
  connectBalls(s.world, s.balls[0], s.balls[1]);
  return s;
}

describe('updatePipe', () => {
  it('opens at the nearest structure ball within reach, and shuts again', () => {
    const { world, balls } = connected();
    const goal = pipe(480, 300, { reach: 200 });
    updatePipe(goal, balls, world);
    expect(goal.entry).toBe(balls[1]);
    balls[1].particle.y = 700; balls[0].particle.x = 100;
    updatePipe(goal, balls, world);
    expect(goal.entry).toBe(null);
  });

  it('stays shut for loose balls, bare anchors and balloons', () => {
    const { world, balls } = makeScene([['basic', 480, 300], ['fixed', 490, 300], ['fixed', 100, 100], ['balloon', 470, 300]]);
    connectBalls(world, balls[2], balls[3]);
    const goal = pipe(480, 300);
    updatePipe(goal, balls, world);
    expect(goal.entry).toBe(null);
  });

  it('does not open through a wall', () => {
    const { world, balls } = connected();
    world.addSegment({ x: 440, y: 0 }, { x: 440, y: 600 });
    const goal = pipe(480, 300);
    updatePipe(goal, balls, world);
    expect(goal.entry).toBe(null);
  });

  it('stays shut while the player holds part of the structure across', () => {
    const { world, balls } = connected();
    const goal = pipe(480, 300);
    balls[1].held = true;
    updatePipe(goal, balls, world);
    expect(goal.entry).toBe(null);
  });
});

describe('deliverBalls', () => {
  it('takes only balls the pipe itself pulled in', () => {
    const { world, balls } = makeScene([['basic', 480, 300], ['basic', 481, 300], ['basic', 440, 300]]);
    const [dropped, arrived, onItsWay] = balls;
    arrived.walk = { kind: 'pipe' };
    onItsWay.walk = { kind: 'pipe' };
    const goal = pipe(480, 300);
    expect(deliverBalls(goal, balls, world)).toEqual([arrived]);
    expect(goal.count).toBe(1);
    expect(balls).toEqual([dropped, onItsWay]);
    expect(world.particles).toHaveLength(2);
  });
});

describe('levelOutcome', () => {
  const loose = (n) => Array.from({ length: n }, (_, i) => ['basic', 100 + i * 40, 600]);

  it('is won once enough balls are delivered, even with none left over', () => {
    expect(levelOutcome({ required: 2, count: 2 }, [])).toBe('won');
  });
  it('is lost when no walker is loose, however many balloons are', () => {
    const { balls } = connected([['balloon', 600, 100]]);
    expect(levelOutcome({ required: 1, count: 0 }, balls)).toBe('lost');
  });
  it('is short when fewer walkers are loose than are still needed', () => {
    expect(levelOutcome({ required: 5, count: 0 }, makeScene(loose(4)).balls)).toBe('short');
    expect(levelOutcome({ required: 5, count: 1 }, makeScene(loose(4)).balls)).toBe('playing');
  });
});
