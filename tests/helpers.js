// Shared fixtures for the game-layer tests.
import { World } from '../src/physics/world.js';
import { makeGooBall } from '../src/game/gooball.js';

export const DT = 1 / 60;

/**
 * Build a small scene. `specs` is a list of [type, x, y, opts?]; the balls come
 * back in the same order. Gravity is off unless asked for, so positions stay
 * exactly where a test puts them.
 */
export function makeScene(specs, worldOpts = {}) {
  const world = new World({ gravity: { x: 0, y: 0 }, ...worldOpts });
  const balls = specs.map(([type, x, y, opts]) => {
    const ball = makeGooBall(type, x, y, opts);
    world.addParticle(ball.particle);
    return ball;
  });
  return { world, balls };
}

/** Constraints that reference a particle the world no longer simulates. */
export function ghostStrands(world) {
  const live = new Set(world.particles);
  return world.constraints.filter((c) => !live.has(c.a) || !live.has(c.b));
}
