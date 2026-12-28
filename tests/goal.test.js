import { describe, it, expect } from 'vitest';
import { levelOutcome, tickGoal } from '../src/game/goal.js';
import { connectBalls } from '../src/game/strands.js';
import { makeScene } from './helpers.js';

const goalAt = (x, y, required = 2) => ({ x, y, radius: 40, required, count: 0 });

describe('tickGoal', () => {
  it('ignores balls that are attached, pinned, or out of range', () => {
    const { world, balls } = makeScene([['fixed', 500, 300], ['basic', 510, 300], ['basic', 700, 300]]);
    connectBalls(world, balls[0], balls[1]);
    const goal = goalAt(500, 300);
    expect(tickGoal(goal, balls, world)).toEqual([]);
    expect(goal.count).toBe(0);
    expect(balls).toHaveLength(3);
  });

  it('ignores a ball the player is still holding', () => {
    const { world, balls } = makeScene([['basic', 500, 300]]);
    balls[0].held = true;
    expect(tickGoal(goalAt(500, 300), balls, world)).toEqual([]);
  });
});

describe('levelOutcome', () => {
  const loose = (n) => Array.from({ length: n }, (_, i) => ['basic', 100 + i * 40, 600]);

  it('is won once enough balls are delivered, even with none left over', () => {
    expect(levelOutcome({ required: 2, count: 2 }, [])).toBe('won');
  });
  it('is lost when nothing is loose', () => {
    const { world, balls } = makeScene([['fixed', 100, 100], ['basic', 200, 100]]);
    connectBalls(world, ...balls);
    expect(levelOutcome({ required: 1, count: 0 }, balls)).toBe('lost');
  });
  it('is short when fewer balls are loose than are still needed', () => {
    expect(levelOutcome({ required: 5, count: 0 }, makeScene(loose(4)).balls)).toBe('short');
    expect(levelOutcome({ required: 5, count: 1 }, makeScene(loose(4)).balls)).toBe('playing');
  });
});
