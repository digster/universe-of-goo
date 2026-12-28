// -----------------------------------------------------------------------------
// strandRules — choose which balls to connect a newly-dropped goo ball to.
// -----------------------------------------------------------------------------
// When the player drags a free-walker goo ball onto the structure and
// releases near attached balls, the game needs to decide:
//
//   1. Which existing ATTACHED balls are candidates (within radius R)?
//   2. Of those, which K (bounded by the new ball's maxStrands) should we
//      actually connect to?
//   3. Are any blocked by static geometry (line-of-sight)?
//   4. Does the candidate's type accept strands at all? (Balloons do not.)
//
// There is deliberately no limit on how many balls attach to one candidate; see
// the note on `maxStrands` in gootypes.js.
//
// This is the game's most game-specific logic; it deserves tests.
// -----------------------------------------------------------------------------

import { segmentsIntersect } from '../physics/vec2.js';
import { getType } from './gootypes.js';
import { connectBalls } from './strands.js';

/** How far a dropped ball can reach to form a strand (world units). */
export const ATTACH_RADIUS = 160;

/**
 * Pick candidate attached balls for a freshly-placed ball at (x, y).
 *
 * @param {{x:number, y:number}} pos                Drop position.
 * @param {Array} balls                             All goo balls in the world.
 * @param {Array<{a:{x,y},b:{x,y}}>} segments       Static geometry.
 * @param {Object} [opts]
 * @param {number} [opts.radius=ATTACH_RADIUS]      Search radius (world units).
 * @param {number} [opts.maxCount=2]                Cap candidates returned.
 * @param {boolean}[opts.lineOfSight=true]          If true, reject candidates blocked by a static segment.
 * @param {number} [opts.minDistance=20]            Reject zero-length / overlapping strands.
 * @returns {Array} The accepted candidates (subset of `balls`).
 */
export function pickAttachmentCandidates(pos, balls, segments, opts = {}) {
  const {
    radius = ATTACH_RADIUS,
    maxCount = 2,
    lineOfSight = true,
    minDistance = 20,
  } = opts;

  const r2 = radius * radius;
  const scored = [];

  for (const b of balls) {
    if (!b.attached || !getType(b.type).acceptsStrands) continue;

    const dx = b.particle.x - pos.x;
    const dy = b.particle.y - pos.y;
    const d2 = dx * dx + dy * dy;
    if (d2 > r2) continue;
    if (d2 < minDistance * minDistance) continue;

    if (lineOfSight && segments.length) {
      let blocked = false;
      for (const s of segments) {
        if (segmentsIntersect(pos, b.particle, s.a, s.b)) {
          blocked = true;
          break;
        }
      }
      if (blocked) continue;
    }

    scored.push({ ball: b, d2 });
  }

  scored.sort((p, q) => p.d2 - q.d2);
  return scored.slice(0, maxCount).map((s) => s.ball);
}

/**
 * The balls `ball` would attach to if it were dropped where it is now.
 *
 * Both the drag preview and the real attachment call this one function, which
 * is what guarantees that the dashed lines never lie.
 *
 * @param {ReturnType<import('./gooball.js').makeGooBall>} ball
 * @param {import('../physics/world.js').World} world
 * @param {Array} allBalls   Full goo-ball list.
 * @param {Object} [overrides]  Any `pickAttachmentCandidates` option. The docs
 *                              use this to put K and R on sliders.
 */
export function attachmentTargets(ball, world, allBalls, overrides = {}) {
  return pickAttachmentCandidates(ball.particle, allBalls, world.segments, {
    maxCount: getType(ball.type).maxStrands,
    ...overrides,
  });
}

/**
 * Try to attach a loose ball to the structure, creating one strand per target.
 *
 * @returns {boolean} true if the ball is now part of the structure.
 */
export function attachFreeBall(ball, world, allBalls, overrides) {
  if (ball.attached) return true;
  for (const target of attachmentTargets(ball, world, allBalls, overrides)) {
    connectBalls(world, ball, target);
  }
  return ball.attached;
}
