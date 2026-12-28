// -----------------------------------------------------------------------------
// walkers — loose goo balls that find the structure, climb it, and enter the pipe.
// -----------------------------------------------------------------------------
// This is what makes building worthwhile: balls reach the pipe only by walking
// there along strands. A loose walker is always in one of three situations,
// recorded in `ball.walk`:
//
//   null                          → loose. Physics moves it. On the ground it
//                                   walks toward the structure, and it grabs
//                                   any strand it comes close to.
//   { kind: 'strand', … }         → climbing. Position comes from the strand,
//                                   not from physics, so climbers never sag,
//                                   slip or tangle the solver.
//   { kind: 'pipe' }              → being pulled into the pipe (see goal.js).
//
// `updateWalkers` runs AFTER `world.step()`: strands have settled for the frame,
// so climbers are placed on where the strand is now, not where it was.
// -----------------------------------------------------------------------------

import { warpTo } from '../physics/particle.js';
import { closestPointOnSegment } from '../physics/vec2.js';
import { getType } from './gootypes.js';
import { otherEnd } from './strands.js';

const WALK_SPEED = 60;     // px/s along the ground
const CLIMB_SPEED = 90;    // px/s along a strand
const PIPE_SPEED = 260;    // px/s once the pipe has hold of a ball
const GRAB_DISTANCE = 30;  // just over two ball radii: a ball grabs what it touches
const MAX_STEP_DOWN = 30;  // biggest drop, in px, a ground walker will step off

/**
 * Advance every loose walker by one step.
 *
 * @param {Array} balls
 * @param {import('../physics/world.js').World} world
 * @param {Object|null} goal  The pipe, or null in the sandbox.
 * @param {number} dt
 * @param {() => number} [random]  Injected by tests to make wandering repeatable.
 */
export function updateWalkers(balls, world, goal, dt, random = Math.random) {
  const route = goal?.entry ? distancesTo(goal.entry) : null;
  // Gathered once per step, because every loose ball searches them.
  const strands = world.constraints.filter(isClimbable);
  const footholds = new Set(strands.flatMap(({ userData: { a, b } }) => [a, b]));

  for (const ball of balls) {
    if (!isLooseWalker(ball) || ball.held) { ball.walk = null; continue; }

    if (ball.walk?.kind === 'pipe') {
      pullTowards(ball.particle, goal, PIPE_SPEED * dt);
      continue;
    }
    // The strand may have snapped or been deleted since the last step. Clearing
    // `walk` hands the ball back to physics, so it simply falls.
    if (ball.walk && !ball.walk.to.strands.includes(ball.walk.strand)) ball.walk = null;

    if (!ball.walk) grabNearbyStrand(ball, strands);
    if (ball.walk) climb(ball, goal, route, dt, random);
    else walkOnGround(ball, footholds, world, dt);
  }
}

/** True for balls that could still be delivered: able to walk, not built in. */
export function isLooseWalker(ball) {
  return getType(ball.type).walker && !ball.attached && !ball.pinned;
}

// --- climbing ---------------------------------------------------------------

/** Balloon strings are not footholds: they lead nowhere. */
const isClimbable = (strand) => (
  getType(strand.userData.a.type).acceptsStrands && getType(strand.userData.b.type).acceptsStrands
);

function climb(ball, goal, route, dt, random) {
  const walk = ball.walk;
  const start = otherEnd(walk.strand, walk.to);
  const length = strandLength(walk.strand);

  // The pipe may have opened while the ball was halfway along, heading the
  // wrong way. Turn around if going back is the shorter way there.
  if (route?.has(start) && route.has(walk.to)) {
    const onward = (1 - walk.t) * length + route.get(walk.to);
    const back = walk.t * length + route.get(start);
    if (back < onward) { walk.to = start; walk.t = 1 - walk.t; }
  }

  // A small per-ball speed difference keeps a crowd from marching in lockstep.
  const pace = CLIMB_SPEED * (0.85 + 0.3 * ((ball.id * 0.618) % 1));
  walk.t += (pace * dt) / Math.max(1, length);

  if (walk.t >= 1) {
    const here = walk.to;
    if (here === goal?.entry) { ball.walk = { kind: 'pipe' }; return; }
    const next = nextStrand(here, walk.strand, route, random);
    walk.strand = next;
    walk.to = otherEnd(next, here);
    walk.t = 0;
  }

  // The offset is whatever gap was left when the ball grabbed on. Letting it
  // fade makes the ball swing onto the strand instead of teleporting.
  walk.offX *= 0.85;
  walk.offY *= 0.85;
  const from = otherEnd(walk.strand, walk.to).particle;
  const to = walk.to.particle;
  warpTo(
    ball.particle,
    from.x + (to.x - from.x) * walk.t + walk.offX,
    from.y + (to.y - from.y) * walk.t + walk.offY,
  );
}

/** Which strand to take from `here`: the way to the pipe if open, else any. */
function nextStrand(here, cameBy, route, random) {
  const options = here.strands.filter(isClimbable);
  if (route?.has(here)) {
    return options.reduce((best, s) => (
      strandLength(s) + route.get(otherEnd(s, here)) < strandLength(best) + route.get(otherEnd(best, here)) ? s : best
    ));
  }
  // Wander, but only turn back at a dead end.
  const onward = options.filter((s) => s !== cameBy);
  if (onward.length === 0) return cameBy;
  return onward[Math.floor(random() * onward.length)];
}

function grabNearbyStrand(ball, strands) {
  const p = ball.particle;
  let bestD2 = GRAB_DISTANCE * GRAB_DISTANCE;
  for (const strand of strands) {
    const { a, b } = strand;
    // Most strands are nowhere near. Comparing against the box around each one
    // rules those out without the projection below.
    if (p.x < Math.min(a.x, b.x) - GRAB_DISTANCE || p.x > Math.max(a.x, b.x) + GRAB_DISTANCE
      || p.y < Math.min(a.y, b.y) - GRAB_DISTANCE || p.y > Math.max(a.y, b.y) + GRAB_DISTANCE) continue;
    const near = closestPointOnSegment(p, a, b);
    const dx = p.x - near.x;
    const dy = p.y - near.y;
    const d2 = dx * dx + dy * dy;
    if (d2 >= bestD2) continue;
    bestD2 = d2;
    ball.walk = { kind: 'strand', strand, to: strand.userData.b, t: near.t, offX: dx, offY: dy };
  }
}

/**
 * Walking distance from every connected ball to `target` (Dijkstra). Structures
 * have a few dozen balls at most, so scanning for the minimum beats a heap.
 *
 * @returns {Map<Object, number>} balls not connected to `target` are absent.
 */
function distancesTo(target) {
  const settled = new Map();
  const frontier = new Map([[target, 0]]);
  while (frontier.size > 0) {
    let ball = null;
    let distance = Infinity;
    for (const [b, d] of frontier) if (d < distance) { ball = b; distance = d; }
    frontier.delete(ball);
    settled.set(ball, distance);
    for (const strand of ball.strands) {
      const next = otherEnd(strand, ball);
      if (settled.has(next) || !isClimbable(strand)) continue;
      const d = distance + strandLength(strand);
      if (d < (frontier.get(next) ?? Infinity)) frontier.set(next, d);
    }
  }
  return settled;
}

const strandLength = ({ a, b }) => Math.hypot(b.x - a.x, b.y - a.y);

// --- ground -----------------------------------------------------------------

/** Head for the structure if standing on something, stopping at ledges. */
function walkOnGround(ball, footholds, world, dt) {
  const p = ball.particle;
  if (groundBelow(p, p.x, world, 2) === null) return; // in the air: just fall

  let dx = Infinity;
  for (const { particle } of footholds) {
    if (Math.abs(particle.x - p.x) < Math.abs(dx)) dx = particle.x - p.x;
  }
  if (!Number.isFinite(dx) || Math.abs(dx) < 4) return;

  const dir = Math.sign(dx);
  const ahead = p.x + dir * (p.radius + 4);
  if (groundBelow(p, ahead, world, MAX_STEP_DOWN) === null) return;
  // Verlet has no velocity field; the gap to the old position IS the velocity.
  p.oldX = p.x - dir * WALK_SPEED * dt;
}

/**
 * Height of the first surface under `x`, no more than `reach` below the bottom
 * of `p`, or null if there is none.
 */
function groundBelow(p, x, world, reach) {
  const top = p.y;
  const bottom = p.y + p.radius + reach;
  let best = world.bounds.h <= bottom ? world.bounds.h : null;
  for (const { a, b } of world.segments) {
    if (a.x === b.x || x < Math.min(a.x, b.x) || x > Math.max(a.x, b.x)) continue;
    const y = a.y + ((b.y - a.y) * (x - a.x)) / (b.x - a.x);
    if (y >= top && y <= bottom && (best === null || y < best)) best = y;
  }
  return best;
}

function pullTowards(p, target, distance) {
  const dx = target.x - p.x;
  const dy = target.y - p.y;
  const d = Math.hypot(dx, dy);
  const f = d <= distance ? 1 : distance / d;
  warpTo(p, p.x + dx * f, p.y + dy * f);
}
