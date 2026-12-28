// -----------------------------------------------------------------------------
// Collision: particle (circle) vs static line segments.
// -----------------------------------------------------------------------------
// The world's static geometry is a list of line segments (floors, walls,
// slopes). For each particle we:
//
//   1. Find the closest point on the segment.
//   2. If it's inside the particle's radius, push the particle along the
//      outward normal until it rests on the segment edge.
//   3. Dampen the tangential component of the implied velocity so balls
//      don't frictionlessly slide forever (friction coefficient).
//
// That overlap test only sees where a particle IS. One moving further than its
// radius per step can end up with its center past the segment, and would then be
// pushed out on the wrong side. So `sweepSegment` first checks the path it took
// to get there ("tunnelling" is the usual name for the bug this prevents).
//
// Pinned particles (invMass = 0) are skipped — they shouldn't move in
// response to collisions.
// -----------------------------------------------------------------------------

import { closestPointOnSegment } from './vec2.js';

/**
 * Resolve collision between a particle and a single segment in place.
 * Returns true if a collision was applied (useful for tests).
 *
 * @param {import('./particle.js').Particle} p
 * @param {{a: {x:number,y:number}, b:{x:number,y:number}}} seg
 * @param {number} friction  In [0, 1]. 0 = frictionless, 1 = stick.
 */
export function resolveSegment(p, seg, friction = 0.15) {
  if (p.invMass === 0) return false;
  const cp = closestPointOnSegment(p, seg.a, seg.b);
  const dx = p.x - cp.x;
  const dy = p.y - cp.y;
  const d2 = dx * dx + dy * dy;
  const r = p.radius;
  if (d2 >= r * r) return false;

  const d = Math.sqrt(d2) || 1e-6;
  const nx = dx / d;
  const ny = dy / d;
  const overlap = r - d;

  // Push the particle out along the collision normal.
  p.x += nx * overlap;
  p.y += ny * overlap;
  absorbImpact(p, nx, ny, friction);
  return true;
}

/**
 * Catch a particle that crossed a segment since the step began, and put it back
 * on the side it came from. Run this BEFORE `resolveSegment`, which would
 * otherwise push the particle out on the wrong side.
 *
 * Comparing against the step's start (rather than `oldX/oldY`) also catches
 * particles that a constraint dragged across, and is unaffected by the friction
 * code, which rewrites `oldX/oldY` mid-step.
 *
 * @param {import('./particle.js').Particle} p
 * @param {{a: {x:number,y:number}, b:{x:number,y:number}}} seg
 * @param {number} friction  In [0, 1].
 * @returns {boolean} true if the particle had crossed and was moved back.
 */
export function sweepSegment(p, seg, friction = 0.15) {
  if (p.invMass === 0) return false;
  const { a, b } = seg;
  const abx = b.x - a.x;
  const aby = b.y - a.y;
  const length = Math.hypot(abx, aby);
  if (length === 0) return false;

  // Signed distance from the segment's line, before and after. Different signs
  // mean the path crossed the line; that is the cheap early-out for nearly
  // every particle.
  const before = (abx * (p.startY - a.y) - aby * (p.startX - a.x)) / length;
  const after = (abx * (p.y - a.y) - aby * (p.x - a.x)) / length;
  if (before === 0 || before * after >= 0) return false;

  // The line is infinite but the segment is not: check the crossing point lies
  // between its endpoints, so balls can still fall past a ledge.
  const t = before / (before - after);
  const hitX = p.startX + (p.x - p.startX) * t;
  const hitY = p.startY + (p.y - p.startY) * t;
  const along = ((hitX - a.x) * abx + (hitY - a.y) * aby) / (length * length);
  if (along < 0 || along > 1) return false;

  // Unit normal pointing back to the starting side. Moving only along it keeps
  // the sideways part of the motion, so a fast glancing hit still slides.
  const side = Math.sign(before);
  const nx = (-aby / length) * side;
  const ny = (abx / length) * side;
  const push = p.radius + Math.abs(after);
  p.x += nx * push;
  p.y += ny * push;
  absorbImpact(p, nx, ny, friction);
  return true;
}

/**
 * Remove the implied velocity along the normal (goo doesn't bounce) and dampen
 * the rest by `friction`. We edit `oldX/oldY` because in Verlet, changing the
 * old position changes the velocity without teleporting the particle.
 */
function absorbImpact(p, nx, ny, friction) {
  const vx = p.x - p.oldX;
  const vy = p.y - p.oldY;
  const vn = vx * nx + vy * ny;
  const keep = 1 - friction;
  p.oldX = p.x - (vx - vn * nx) * keep;
  p.oldY = p.y - (vy - vn * ny) * keep;
}
