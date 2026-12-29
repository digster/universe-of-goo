// -----------------------------------------------------------------------------
// Goal pipe — the win condition.
// -----------------------------------------------------------------------------
// The pipe is shut until the structure reaches it. Once any attached ball is
// within `reach` of the pipe, that ball becomes the `entry`: walkers climb to
// it (see walkers.js), let go, and are pulled in. Deliver `required` of them
// and the level is won.
//
// Balls cannot be dropped in by hand. Carrying them over would skip the whole
// point of the game, which is building something they can walk along.
// -----------------------------------------------------------------------------

import { segmentsIntersect } from '../physics/vec2.js';
import { getType } from './gootypes.js';
import { removeBall } from './strands.js';
import { isLooseWalker } from './walkers.js';

/** How far beyond its rim a pipe reaches when the level does not say. */
export const DEFAULT_REACH = 60;

/**
 * @typedef {Object} Goal
 * @property {number} x
 * @property {number} y
 * @property {number} radius    Size of the opening.
 * @property {number} reach     Distance at which the structure counts as connected.
 * @property {number} required  Deliveries needed to win.
 * @property {number} count     Deliveries so far.
 * @property {Object|null} entry  The attached ball walkers jump from; null while shut.
 */

/** Open or shut the pipe by choosing its `entry` ball. */
export function updatePipe(goal, balls, world) {
  goal.entry = null;
  // Stretching the structure across by hand does not count, so the pipe stays
  // shut while the player is holding part of it.
  if (balls.some((b) => b.held && b.attached)) return;

  let nearest = goal.reach * goal.reach;
  for (const ball of balls) {
    if (ball.strands.length === 0 || !getType(ball.type).acceptsStrands) continue;
    const dx = ball.particle.x - goal.x;
    const dy = ball.particle.y - goal.y;
    const d2 = dx * dx + dy * dy;
    if (d2 > nearest) continue;
    if (world.segments.some((s) => segmentsIntersect(ball.particle, goal, s.a, s.b))) continue;
    nearest = d2;
    goal.entry = ball;
  }
}

/**
 * Count and remove the balls the pipe has pulled all the way in.
 * @returns {Array} the balls delivered this step.
 */
export function deliverBalls(goal, balls, world) {
  const swallow = goal.radius / 2;
  const delivered = balls.filter((b) => (
    b.walk?.kind === 'pipe' && Math.hypot(b.particle.x - goal.x, b.particle.y - goal.y) <= swallow
  ));
  for (const ball of delivered) removeBall(world, balls, ball);
  goal.count += delivered.length;
  return delivered;
}

/**
 * Where the level stands after this step.
 *
 *   'won'     — enough balls delivered.
 *   'lost'    — no walker left to deliver: they are all in the structure.
 *   'short'   — some walkers are loose, but fewer than are still needed. Play
 *               goes on, because pulling a ball out of the structure frees it.
 *   'playing' — still winnable.
 */
export function levelOutcome(goal, balls) {
  if (goal.count >= goal.required) return 'won';
  const loose = balls.filter(isLooseWalker).length;
  if (loose === 0) return 'lost';
  return loose < goal.required - goal.count ? 'short' : 'playing';
}
