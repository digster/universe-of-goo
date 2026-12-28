// -----------------------------------------------------------------------------
// The shipped levels, played start to finish through the real rules.
// -----------------------------------------------------------------------------
// Each level must stand on its own, be winnable by building, and not be
// winnable by skipping the building. A change to physics, strand rules or
// walkers that breaks any of that fails here, not in a player's browser.
// -----------------------------------------------------------------------------
import { describe, it, expect } from 'vitest';
import { attachmentTargets } from '../src/game/strandRules.js';
import { BallDrag } from '../src/game/ballDrag.js';
import { loadLevel, place, seededRandom, wait } from './levelBot.js';

const LEVELS = ['01-first-tower', '02-chasm', '03-balloon-lift'];
const attached = (scene) => scene.balls.filter((b) => b.attached);

describe.each(LEVELS)('%s, left alone', (name) => {
  it('keeps its structure standing and its pipe shut for 30 seconds', () => {
    const scene = loadLevel(name);
    const strands = scene.world.constraints.length;
    const before = attached(scene).map((b) => ({ b, x: b.particle.x, y: b.particle.y }));
    expect(wait(scene, 30, seededRandom())).toBe('playing');
    expect(scene.world.constraints).toHaveLength(strands);
    for (const { b, x, y } of before) {
      expect(Math.hypot(b.particle.x - x, b.particle.y - y)).toBeLessThan(12);
    }
    expect(scene.goal.count).toBe(0);
    expect(scene.goal.entry).toBe(null);
  });
});

describe('winning by building', () => {
  it('01-first-tower: stack triangles toward the pipe', () => {
    const scene = loadLevel('01-first-tower');
    const random = seededRandom();
    const moves = [[740, 480], [690, 395], [790, 395], [745, 310], [820, 310]];
    for (const [x, y] of moves) expect(place(scene, ['basic', x, y], random)).toBe(2);
    expect(wait(scene, 60, random)).toBe('won');
  });

  it('01-first-tower: roughly placed balls work too', () => {
    const scene = loadLevel('01-first-tower');
    const random = seededRandom(2);
    for (const [x, y] of [[720, 470], [660, 390], [760, 380], [700, 300], [790, 300]]) {
      place(scene, ['basic', x, y], random);
    }
    expect(wait(scene, 60, random)).toBe('won');
  });

  it('02-chasm: bridge across to the pillar', () => {
    const scene = loadLevel('02-chasm');
    const random = seededRandom();
    const moves = [
      [440, 455], [490, 540], [545, 455], [600, 540], [655, 455],
      [710, 540], [765, 455], [820, 530], [880, 455], [930, 500],
    ];
    for (const [x, y] of moves) place(scene, ['basic', x, y], random);
    expect(wait(scene, 60, random)).toBe('won');
  });

  // One link at a time, each held up by its own balloon. Tried at several paces
  // because the chain topples while it waits for the next balloon.
  it.each([0.6, 1.5, 3])('03-balloon-lift: a chain held up by balloons, %s s between moves', (pause) => {
    const scene = loadLevel('03-balloon-lift');
    const random = seededRandom();
    for (let i = 0; i < 3; i++) {
      const top = attached(scene).filter((b) => b.type === 'basic')
        .reduce((a, b) => (b.particle.y < a.particle.y ? b : a));
      const link = placeOnto(scene, 'basic', top);
      wait(scene, pause, random);
      placeOnto(scene, 'balloon', link);
      wait(scene, pause + 2, random);
    }
    expect(wait(scene, 60, random)).toBe('won');
  });
});

describe('not winning by skipping the building', () => {
  it('a ball dropped on the pipe is not delivered', () => {
    for (const name of LEVELS) {
      const scene = loadLevel(name);
      const { x, y } = scene.goal;
      place(scene, ['basic', x, y], seededRandom(), 5);
      expect(scene.goal.count).toBe(0);
    }
  });

  it('02-chasm: walkers cannot be carried to a structure on the far side', () => {
    const scene = loadLevel('02-chasm');
    const random = seededRandom();
    // A lone pillar cannot hold up a structure tall enough to reach the pipe,
    // so give the pipe a longer reach to test the worst case…
    scene.goal.reach = 300;
    place(scene, ['basic', 880, 470], random);
    place(scene, ['basic', 960, 520], random);
    expect(scene.goal.entry).not.toBe(null);
    // …then drop the others nearby, just out of attaching range.
    for (const x of [1130, 1180, 1230, 700]) expect(place(scene, ['basic', x, 300], random)).toBe(0);
    expect(wait(scene, 60, random)).toBe('playing');
    expect(scene.goal.count).toBe(0);
  });

  it('03-balloon-lift: the same chain falls over without balloons', () => {
    const scene = loadLevel('03-balloon-lift');
    const random = seededRandom();
    for (const y of [425, 305, 185]) place(scene, ['basic', 640, y], random);
    expect(wait(scene, 30, random)).toBe('playing');
    expect(scene.goal.count).toBe(0);
  });
});

/**
 * Drop a loose ball where the preview shows it joining `target` and nothing
 * else, preferring spots above it. This is how a person aims.
 */
function placeOnto(scene, type, target) {
  const ball = scene.balls.find((b) => b.type === type && !b.attached);
  const drag = new BallDrag();
  for (const r of [120, 100, 80, 140, 60]) {
    for (let k = 0; k < 12; k++) {
      const angle = -Math.PI / 2 + (k % 2 ? 1 : -1) * Math.ceil(k / 2) * (Math.PI / 6);
      const x = target.particle.x + Math.cos(angle) * r;
      const y = target.particle.y + Math.sin(angle) * r;
      if (y < 15 || y > 660) continue;
      drag.start(ball, x, y);
      const targets = attachmentTargets(ball, scene.world, scene.balls);
      if (targets.length === 1 && targets[0] === target) {
        drag.release(scene.world, scene.balls);
        return ball;
      }
    }
  }
  throw new Error(`nowhere to attach a ${type}`);
}
