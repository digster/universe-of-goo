import { describe, it, expect } from 'vitest';
import { World } from '../src/physics/world.js';
import { makeParticle } from '../src/physics/particle.js';
import { makeConstraint } from '../src/physics/constraint.js';

const DT = 1 / 60;
const run = (w, steps) => { for (let i = 0; i < steps; i++) w.step(DT); };

describe('World — swept collision', () => {
  // A particle moving further than its radius in one step can end up with its
  // center past the segment, where a plain overlap test pushes it out the
  // wrong way.
  for (const speed of [600, 1200, 1800, 2400, 6000]) {
    it(`a ball thrown down at ${speed} px/s lands on the floor instead of passing through`, () => {
      const w = new World();
      w.addSegment({ x: 0, y: 400 }, { x: 1280, y: 400 });
      const p = makeParticle(600, 100, { radius: 14 });
      p.oldY = p.y - speed * DT;
      w.addParticle(p);
      run(w, 240);
      expect(p.y).toBeCloseTo(386, 1);
    });
  }

  it('stops a fast horizontal ball at a wall, on the side it came from', () => {
    const w = new World({ gravity: { x: 0, y: 0 } });
    w.addSegment({ x: 500, y: 0 }, { x: 500, y: 720 });
    const p = makeParticle(100, 300, { radius: 14 });
    p.oldX = p.x - 90; // 5400 px/s
    w.addParticle(p);
    run(w, 60);
    expect(p.x).toBeLessThanOrEqual(486.01);
  });

  it('a constraint cannot drag its particle through a floor', () => {
    const w = new World({ gravity: { x: 0, y: 0 } });
    w.addSegment({ x: 0, y: 400 }, { x: 1280, y: 400 });
    const above = makeParticle(600, 380, { radius: 14 });
    const below = makeParticle(600, 600, { radius: 14, pinned: true });
    w.addParticle(above); w.addParticle(below);
    w.addConstraint(makeConstraint(above, below, { restLength: 20 }));
    run(w, 30);
    expect(above.y).toBeLessThan(400);
  });

  it('does not disturb a ball that passes beside the end of a segment', () => {
    const w = new World();
    w.addSegment({ x: 0, y: 400 }, { x: 500, y: 400 });
    const p = makeParticle(560, 100, { radius: 14 });
    w.addParticle(p);
    run(w, 240);
    expect(p.x).toBe(560);
    expect(p.y).toBeCloseTo(706, 1); // world floor: 720 - radius
  });
});

describe('World — bounds', () => {
  it('has a ceiling, so rising balls cannot leave the world', () => {
    const w = new World({ gravity: { x: 0, y: -900 } });
    const p = makeParticle(600, 300, { radius: 14 });
    w.addParticle(p);
    run(w, 240);
    expect(p.y).toBeCloseTo(14, 5);
  });
});

describe('World — removal and breaking', () => {
  it('removeParticle drops every constraint that referenced it', () => {
    const w = new World();
    const [a, b, c] = [100, 200, 300].map((x) => w.addParticle(makeParticle(x, 100)));
    w.addConstraint(makeConstraint(a, b));
    const keep = w.addConstraint(makeConstraint(b, c));
    w.removeParticle(a);
    expect(w.particles).toEqual([b, c]);
    expect(w.constraints).toEqual([keep]);
  });

  it('a constraint overstretched on any pass breaks for good, even if a later pass would relax it', () => {
    const w = new World({ gravity: { x: 0, y: 0 } });
    const [a, b, c] = [100, 200, 330].map((x) => w.addParticle(makeParticle(x, 300)));
    w.addConstraint(makeConstraint(a, b, { restLength: 100, maxStretch: 1.1 }));
    w.addConstraint(makeConstraint(b, c, { restLength: 100, maxStretch: 2 }));
    w.step(DT);
    expect(w.constraints).toHaveLength(1);
  });
});
