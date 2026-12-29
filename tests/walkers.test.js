import { describe, it, expect } from 'vitest';
import { updateWalkers } from '../src/game/walkers.js';
import { connectBalls, disconnectStrand } from '../src/game/strands.js';
import { stepScene } from '../src/game/simulation.js';
import { DT, makeScene } from './helpers.js';
import { seededRandom } from './levelBot.js';

const GRAVITY = { gravity: { x: 0, y: 900 } };
const at = ({ particle: { x, y } }) => ({ x: Math.round(x), y: Math.round(y) });

function run(scene, seconds, goal = null, random = seededRandom()) {
  for (let i = 0; i < seconds * 60; i++) updateWalkers(scene.balls, scene.world, goal, DT, random);
}

/** Pinned balls joined in a line, 100 apart from (200, 300), plus a walker. */
function line(n, walkerX, walkerY = 300) {
  const scene = makeScene([
    ...Array.from({ length: n }, (_, i) => ['fixed', 200 + i * 100, 300]),
    ['basic', walkerX, walkerY],
  ]);
  for (let i = 1; i < n; i++) connectBalls(scene.world, scene.balls[i - 1], scene.balls[i]);
  return { ...scene, walker: scene.balls[n] };
}

describe('climbing', () => {
  it('a loose ball grabs a strand it comes close to, without teleporting', () => {
    const { walker, ...scene } = line(2, 250, 285);
    run(scene, DT);
    expect(walker.walk.kind).toBe('strand');
    expect(Math.abs(walker.particle.y - 285)).toBeLessThan(4);
    run(scene, 0.5);
    expect(walker.particle.y).toBeCloseTo(300, 0);
  });

  it('ignores strands out of arm\'s reach', () => {
    const { walker, ...scene } = line(2, 250, 340);
    run(scene, 1);
    expect(walker.walk).toBe(null);
  });

  it('stays on the structure while wandering, and turns back at dead ends', () => {
    const { walker, ...scene } = line(4, 250);
    const visited = new Set();
    for (let i = 0; i < 40; i++) {
      run(scene, 0.5);
      expect(walker.particle.y).toBeCloseTo(300, 0);
      expect(walker.particle.x).toBeGreaterThanOrEqual(199);
      expect(walker.particle.x).toBeLessThanOrEqual(501);
      visited.add(Math.round((walker.particle.x - 200) / 100));
    }
    expect([...visited].sort()).toEqual([0, 1, 2, 3]);
  });

  it('follows a strand that moves', () => {
    const { walker, ...scene } = line(2, 250);
    run(scene, 0.2);
    for (const b of scene.balls.slice(0, 2)) b.particle.y += 50;
    run(scene, DT);
    expect(walker.particle.y).toBeCloseTo(350, 0);
  });

  it('falls when its strand is cut', () => {
    const { walker, ...scene } = line(2, 250);
    run(scene, 0.2);
    disconnectStrand(scene.world, scene.world.constraints[0]);
    run(scene, DT);
    expect(walker.walk).toBe(null);
  });

  it('does not climb balloon strings', () => {
    const scene = makeScene([['fixed', 200, 300], ['balloon', 200, 200], ['basic', 205, 250]]);
    connectBalls(scene.world, scene.balls[0], scene.balls[1]);
    run(scene, 1);
    expect(scene.balls[2].walk).toBe(null);
  });

  it('leaves held, pinned, attached and non-walking balls alone', () => {
    const scene = makeScene([
      ['fixed', 200, 300], ['fixed', 300, 300],
      ['basic', 250, 300], ['basic', 250, 300, { pinned: true }], ['balloon', 250, 300],
    ]);
    connectBalls(scene.world, scene.balls[0], scene.balls[1]);
    scene.balls[2].held = true;
    run(scene, 1);
    for (const b of scene.balls) {
      expect(b.walk).toBe(null);
    }
    expect(at(scene.balls[2])).toEqual({ x: 250, y: 300 });
  });
});

describe('heading for an open pipe', () => {
  const goalAt = (entry) => ({ x: entry.particle.x + 60, y: 300, radius: 40, reach: 100, entry });

  it('goes straight there, then gets pulled in', () => {
    const { walker, ...scene } = line(5, 250);
    const goal = goalAt(scene.balls[4]);
    run(scene, 5.5, goal); // 350 px at 76–104 px/s, so at most 4.6 s
    expect(walker.walk.kind).toBe('pipe');
    expect(at(walker)).toEqual({ x: 660, y: 300 });
  });

  it('turns around mid-strand if it was heading away', () => {
    const { walker, ...scene } = line(3, 240);
    run(scene, DT);
    walker.walk = { ...walker.walk, to: scene.balls[0], t: 0.6 }; // x = 240, moving left
    run(scene, 0.5, goalAt(scene.balls[2]));
    expect(walker.walk.to).toBe(scene.balls[1]);
    expect(walker.particle.x).toBeGreaterThan(240);
  });

  it('takes the shorter of two routes', () => {
    // A diamond: top route is 2 × 112, bottom route detours through y = 600.
    const scene = makeScene([['fixed', 200, 300], ['fixed', 300, 250], ['fixed', 300, 600], ['fixed', 400, 300], ['basic', 200, 300]]);
    const [start, top, bottom, end, walker] = scene.balls;
    for (const [a, b] of [[start, bottom], [bottom, end], [start, top], [top, end]]) connectBalls(scene.world, a, b);
    let lowest = 0;
    for (let i = 0; i < 240; i++) {
      run(scene, DT, goalAt(end));
      lowest = Math.max(lowest, walker.particle.y);
    }
    expect(walker.walk.kind).toBe('pipe');
    expect(lowest).toBeLessThan(310);
  });

  it('walkers on a separate structure keep wandering', () => {
    const { walker, ...scene } = line(2, 250);
    const far = makeScene([['fixed', 900, 300], ['fixed', 1000, 300]]);
    connectBalls(far.world, ...far.balls);
    run(scene, 5, goalAt(far.balls[0]));
    expect(walker.walk.kind).toBe('strand');
  });
});

describe('on the ground', () => {
  const step = (scene, seconds) => {
    for (let i = 0; i < seconds * 60; i++) stepScene(scene, DT, { random: seededRandom() });
  };
  const withStructure = (walkerX, floorTo) => {
    const scene = makeScene([['fixed', 600, 460], ['fixed', 600, 380], ['basic', walkerX, 486]], GRAVITY);
    connectBalls(scene.world, scene.balls[0], scene.balls[1]);
    scene.world.addSegment({ x: 0, y: 500 }, { x: floorTo, y: 500 });
    return { ...scene, walker: scene.balls[2] };
  };

  it('walks to the structure and climbs on', () => {
    const { walker, ...scene } = withStructure(300, 1280);
    step(scene, 2);
    expect(walker.particle.x).toBeGreaterThan(400);
    expect(walker.particle.y).toBeCloseTo(486, 0);
    step(scene, 5);
    expect(walker.walk?.kind).toBe('strand');
  });

  it('stops at a ledge instead of walking off', () => {
    const { walker, ...scene } = withStructure(300, 450);
    step(scene, 10);
    expect(walker.particle.x).toBeGreaterThan(400);
    expect(walker.particle.x).toBeLessThan(450);
    expect(walker.particle.y).toBeCloseTo(486, 0);
  });

  it('stands still when there is nothing to walk to', () => {
    const scene = makeScene([['basic', 300, 486], ['fixed', 700, 486]], GRAVITY);
    scene.world.addSegment({ x: 0, y: 500 }, { x: 1280, y: 500 });
    step(scene, 2);
    expect(scene.balls[0].particle.x).toBeCloseTo(300, 1);
  });
});
