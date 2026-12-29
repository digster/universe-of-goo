import { describe, it, expect } from 'vitest';
import { connectBalls, disconnectStrand, otherEnd, pruneBrokenStrands, removeBall } from '../src/game/strands.js';
import { DT, ghostStrands, makeScene } from './helpers.js';

describe('strands', () => {
  it('connecting records the strand on the world and on both balls', () => {
    const { world, balls: [a, b] } = makeScene([['basic', 100, 100], ['sticky', 200, 100]]);
    const s = connectBalls(world, a, b);
    expect(world.constraints).toEqual([s]);
    expect(a.strands).toEqual([s]);
    expect(b.strands).toEqual([s]);
    expect([a.attached, b.attached]).toEqual([true, true]);
    expect(otherEnd(s, a)).toBe(b);
    expect(otherEnd(s, b)).toBe(a);
    // The weaker type sets the properties: basic is 0.9 / 2.2.
    expect([s.stiffness, s.maxStretch]).toEqual([0.9, 2.2]);
  });

  it('cutting the last strand frees a ball, but never an anchor', () => {
    const { world, balls: [anchor, a] } = makeScene([['fixed', 100, 100], ['basic', 200, 100]]);
    disconnectStrand(world, connectBalls(world, anchor, a));
    expect(world.constraints).toHaveLength(0);
    expect(a.attached).toBe(false);
    expect(anchor.attached).toBe(true);
  });

  it('a ball with a strand left stays attached', () => {
    const { world, balls: [a, b, c] } = makeScene([['basic', 100, 100], ['basic', 200, 100], ['basic', 300, 100]]);
    const ab = connectBalls(world, a, b);
    connectBalls(world, b, c);
    disconnectStrand(world, ab);
    expect(b.attached).toBe(true);
    expect(a.attached).toBe(false);
  });

  it('strands that snap in the solver free their balls', () => {
    const { world, balls } = makeScene([['fixed', 100, 100], ['basic', 200, 100]]);
    connectBalls(world, ...balls);
    balls[1].particle.x = 900;
    world.step(DT);
    pruneBrokenStrands(balls);
    expect(world.constraints).toHaveLength(0);
    expect(balls[1].strands).toHaveLength(0);
    expect(balls[1].attached).toBe(false);
  });

  it('removing a ball leaves nothing pointing at it', () => {
    const { world, balls } = makeScene([['basic', 100, 100], ['basic', 200, 100], ['basic', 300, 100]]);
    const [a, b, c] = balls;
    connectBalls(world, a, b);
    connectBalls(world, b, c);
    removeBall(world, balls, b);
    expect(balls).toEqual([a, c]);
    expect(ghostStrands(world)).toHaveLength(0);
    expect(world.constraints).toHaveLength(0);
    expect([a.attached, c.attached]).toEqual([false, false]);
  });
});
