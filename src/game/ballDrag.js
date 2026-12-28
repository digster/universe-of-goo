// -----------------------------------------------------------------------------
// BallDrag — picking up, carrying and dropping a goo ball.
// -----------------------------------------------------------------------------
// Shared by the game and the sandbox so the two cannot drift apart. It is
// DOM-free: callers translate pointer events into start / moveTo / release.
//
// While held, a ball's `invMass` is 0, so gravity and strands cannot move it
// and it stays on the cursor. `ball.held` marks it for the rest of the game
// layer. Every way a drag can end must go through `release` or `cancel`, or the
// ball would hang frozen in mid-air.
// -----------------------------------------------------------------------------

import { pin, unpin, warpTo } from '../physics/particle.js';
import { getType } from './gootypes.js';
import { attachFreeBall, attachmentTargets } from './strandRules.js';

export class BallDrag {
  constructor() {
    /** The ball being carried, or null. */
    this.ball = null;
  }

  start(ball, x, y) {
    this.cancel();
    this.ball = ball;
    ball.held = true;
    ball.walk = null; // it lets go of whatever it was climbing
    pin(ball.particle, x, y);
  }

  moveTo(x, y) {
    if (this.ball) warpTo(this.ball.particle, x, y);
  }

  /**
   * Drop the ball. A loose one attaches to whatever the preview was showing; one
   * that is already part of a structure keeps its strands and is just moved.
   */
  release(world, balls) {
    const ball = this.ball;
    this.cancel();
    // The ball may have been removed, or the level replaced, mid-drag.
    // Attaching it now would tie the structure to a particle nobody simulates.
    if (!ball || !balls.includes(ball)) return;
    if (ball.strands.length === 0) attachFreeBall(ball, world, balls);
  }

  /** Let go without attaching. Safe to call when nothing is held. */
  cancel() {
    const ball = this.ball;
    if (!ball) return;
    unpin(ball.particle, getType(ball.type).mass);
    ball.held = false;
    this.ball = null;
  }

  /**
   * Lines for the renderer to draw this frame: cursor → ball, plus one dashed
   * preview per strand that releasing right now would create.
   */
  indicators(cursor, world, balls) {
    const ball = this.ball;
    if (!ball) return [];
    const from = ball.particle;
    const lines = [{ from: cursor ?? from, to: from, attachable: true }];
    if (ball.strands.length === 0) {
      for (const target of attachmentTargets(ball, world, balls)) {
        lines.push({ from, to: target.particle, attachable: true, preview: true });
      }
    }
    return lines;
  }
}

/** Nearest ball to (x, y) within `maxDist` that passes `accept`, or null. */
export function nearestBall(balls, x, y, maxDist, accept = () => true) {
  let best = null;
  let bestD2 = maxDist * maxDist;
  for (const ball of balls) {
    if (!accept(ball)) continue;
    const dx = ball.particle.x - x;
    const dy = ball.particle.y - y;
    const d2 = dx * dx + dy * dy;
    if (d2 < bestD2) { bestD2 = d2; best = ball; }
  }
  return best;
}

/**
 * The ball a press at (x, y) should pick up. Loose balls win over ones already
 * in a structure even when slightly further away, because grabbing part of the
 * tower by accident can wreck it. Pinned balls never move.
 */
export function pickDraggable(balls, x, y, maxDist) {
  return nearestBall(balls, x, y, maxDist, (b) => !b.attached && !b.pinned)
      ?? nearestBall(balls, x, y, maxDist, (b) => !b.pinned);
}
