import { describe, it, expect } from 'vitest';
import { BallDrag, nearestBall, pickDraggable } from '../src/game/ballDrag.js';
import { connectBalls, otherEnd, pruneBrokenStrands, removeBall } from '../src/game/strands.js';
import { DT, ghostStrands, makeScene } from './helpers.js';

const scene = () => makeScene([['fixed', 300, 300], ['basic', 600, 600]]);

describe('BallDrag', () => {
  it('holds the ball still against gravity, then restores its mass', () => {
    const { world, balls } = makeScene([['sticky', 600, 100]], { gravity: { x: 0, y: 900 } });
    const [ball] = balls;
    const drag = new BallDrag();
    drag.start(ball, 610, 110);
    expect(ball.held).toBe(true);
    for (let i = 0; i < 30; i++) world.step(DT);
    expect([ball.particle.x, ball.particle.y]).toEqual([610, 110]);
    drag.release(world, balls);
    expect(ball.held).toBe(false);
    expect(ball.particle.invMass).toBeCloseTo(1 / 1.3);
  });

  it('attaches to exactly the balls the preview pointed at', () => {
    const { world, balls } = scene();
    const [anchor, ball] = balls;
    const drag = new BallDrag();
    drag.start(ball, 600, 600);
    drag.moveTo(380, 300);
    const previewed = drag.indicators({ x: 380, y: 300 }, world, balls).filter((l) => l.preview).map((l) => l.to);
    expect(previewed).toEqual([anchor.particle]);
    drag.release(world, balls);
    expect(ball.strands.map((s) => otherEnd(s, ball).particle)).toEqual(previewed);
    expect(drag.indicators(null, world, balls)).toEqual([]);
  });

  it('dropping out of reach leaves the ball loose', () => {
    const { world, balls } = scene();
    const drag = new BallDrag();
    drag.start(balls[1], 900, 300);
    drag.release(world, balls);
    expect(balls[1].attached).toBe(false);
    expect(world.constraints).toHaveLength(0);
  });

  it('moving a ball that already has strands does not add more', () => {
    const { world, balls } = scene();
    connectBalls(world, ...balls);
    const drag = new BallDrag();
    drag.start(balls[1], 360, 300);
    drag.release(world, balls);
    expect(world.constraints).toHaveLength(1);
  });

  it('a ball torn off its structure can be attached again', () => {
    const { world, balls } = scene();
    const [anchor, ball] = balls;
    connectBalls(world, anchor, ball);
    ball.particle.x = 1200; ball.particle.y = 60;
    world.step(DT);
    pruneBrokenStrands(balls);
    const drag = new BallDrag();
    drag.start(ball, 380, 300);
    drag.release(world, balls);
    expect(ball.strands).toHaveLength(1);
  });

  // Regression: pressing R mid-drag used to tie the new level's structure to a
  // particle from the old one.
  it('releasing into a different scene creates no ghost strands', () => {
    const old = scene();
    const fresh = scene();
    const drag = new BallDrag();
    drag.start(old.balls[1], 380, 300);
    drag.release(fresh.world, fresh.balls);
    expect(ghostStrands(fresh.world)).toHaveLength(0);
    expect(fresh.world.constraints).toHaveLength(0);
  });

  it('releasing a ball that was removed mid-drag creates no ghost strands', () => {
    const { world, balls } = scene();
    const ball = balls[1];
    const drag = new BallDrag();
    drag.start(ball, 380, 300);
    removeBall(world, balls, ball);
    drag.release(world, balls);
    expect(ghostStrands(world)).toHaveLength(0);
  });

  it('starting a second drag lets go of the first ball', () => {
    const { balls: [, a, b] } = makeScene([['fixed', 300, 300], ['basic', 600, 600], ['basic', 700, 600]]);
    const drag = new BallDrag();
    drag.start(a, 600, 500);
    drag.start(b, 700, 500);
    expect(a.held).toBe(false);
    expect(a.particle.invMass).toBe(1);
  });
});

describe('picking', () => {
  it('nearestBall respects the radius', () => {
    const { balls } = scene();
    expect(nearestBall(balls, 310, 300, 40)).toBe(balls[0]);
    expect(nearestBall(balls, 450, 450, 40)).toBe(null);
  });

  it('prefers a loose ball over a closer one in the structure, and never picks an anchor', () => {
    const { world, balls } = makeScene([['fixed', 300, 300], ['basic', 330, 300], ['basic', 350, 300]]);
    connectBalls(world, balls[0], balls[1]);
    expect(pickDraggable(balls, 332, 300, 40)).toBe(balls[2]);
    balls.pop();
    expect(pickDraggable(balls, 302, 300, 40)).toBe(balls[1]);
    balls.pop();
    expect(pickDraggable(balls, 302, 300, 40)).toBe(null);
  });
});
