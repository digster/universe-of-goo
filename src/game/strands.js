// -----------------------------------------------------------------------------
// strands — the only place strands are created or destroyed.
// -----------------------------------------------------------------------------
// A strand is recorded in three places: `world.constraints` (what the solver
// sees) and the `strands` list of each ball it joins (what game rules see).
// Letting those drift apart is what causes ghost strands and balls that think
// they are still attached, so every module goes through these functions rather
// than pushing to the arrays itself.
//
// The invariant they maintain: an unpinned ball is `attached` exactly while it
// has at least one strand. Pinned balls are always attached — they are anchors.
// -----------------------------------------------------------------------------

import { makeConstraint } from '../physics/constraint.js';
import { getType } from './gootypes.js';

/**
 * Join two balls. The weaker type decides how stiff and how stretchy the
 * strand is, so a sticky–basic strand behaves like a basic one.
 *
 * @returns {import('../physics/constraint.js').Constraint}
 */
export function connectBalls(world, a, b) {
  const typeA = getType(a.type);
  const typeB = getType(b.type);
  const strand = makeConstraint(a.particle, b.particle, {
    stiffness: Math.min(typeA.strandStiffness, typeB.strandStiffness),
    maxStretch: Math.min(typeA.strandMaxStretch, typeB.strandMaxStretch),
    userData: { kind: 'strand', a, b },
  });
  world.addConstraint(strand);
  for (const ball of [a, b]) {
    ball.strands.push(strand);
    ball.attached = true;
  }
  return strand;
}

/** Cut one strand, freeing either ball if it was their last. */
export function disconnectStrand(world, strand) {
  world.removeConstraint(strand);
  for (const ball of [strand.userData.a, strand.userData.b]) {
    dropStrands(ball, (s) => s === strand);
  }
}

/** Remove a ball from the scene along with all of its strands. */
export function removeBall(world, balls, ball) {
  for (const strand of [...ball.strands]) disconnectStrand(world, strand);
  world.removeParticle(ball.particle);
  const i = balls.indexOf(ball);
  if (i >= 0) balls.splice(i, 1);
}

/**
 * Mirror strands that snapped during `world.step()` onto the balls. The world
 * has already dropped them from its own list; the solver leaves `broken` set.
 */
export function pruneBrokenStrands(balls) {
  for (const ball of balls) {
    if (ball.strands.some(isBroken)) dropStrands(ball, isBroken);
  }
}

/** The ball at the far end of `strand` from `ball`. */
export function otherEnd(strand, ball) {
  return strand.userData.a === ball ? strand.userData.b : strand.userData.a;
}

const isBroken = (strand) => strand.broken;

function dropStrands(ball, shouldDrop) {
  ball.strands = ball.strands.filter((s) => !shouldDrop(s));
  if (ball.strands.length === 0 && !ball.pinned) ball.attached = false;
}
