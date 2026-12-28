// -----------------------------------------------------------------------------
// SandboxController — the sandbox-mode game brain.
// -----------------------------------------------------------------------------
// Owns a World and a list of GooBalls (no goal, no win condition). Exposes
// operations that the HUD and pointer handlers call:
//
//   spawn(type, x, y) → add a ball at (x,y); fixed type starts attached,
//                       all other types start as free walkers
//   pick(x, y)        → nearest ball within grab radius, or null
//   pickConstraint()  → nearest strand to (x, y), or null
//   deleteAt(x, y)    → remove ball OR strand under the cursor
//   togglePinAt(x, y) → flip ball.pinned
//   linkBetween(a, b) → create a strand programmatically (used by the seed
//                       scene and snapshot restore — NOT a user gesture
//                       any more; sandbox mirrors game-mode auto-attach)
//   clear()           → remove all balls and strands
//   save() / restore()→ localStorage snapshot
//   tick(cursor, dt)  → per-frame pre-step behaviour + physics step
//
// State is kept flat: the controller does not subclass anything, so the
// sandbox boot file reads top-to-bottom.
// -----------------------------------------------------------------------------

import { World } from '../physics/world.js';
import { makeGooBall, applyPreStepBehaviour } from './gooball.js';
import { pin, unpin } from '../physics/particle.js';
import { getType } from './gootypes.js';
import { closestPointOnSegment } from '../physics/vec2.js';
import { nearestBall } from './ballDrag.js';
import { connectBalls, disconnectStrand, pruneBrokenStrands, removeBall } from './strands.js';

const STORAGE_KEY = 'universe-of-goo.sandbox.v1';
export const GRAB_RADIUS = 24;

export class SandboxController {
  constructor() {
    this.world = new World({
      bounds: { w: 1280, h: 720 },
      gravity: { x: 0, y: 900 },
      iterations: 8,
    });
    // A ground segment to land on. Without it balls tunnel out the bottom.
    this.world.addSegment({ x: 0, y: 700 }, { x: 1280, y: 700 });

    this.balls = [];
    this.selectedType = 'basic';
    this.paused = false;
    this.snapshot = null;
  }

  // --- type + gravity + iteration controls -------------------------------
  setSelectedType(name) { getType(name); this.selectedType = name; }
  toggleGravity() { this.world.gravityEnabled = !this.world.gravityEnabled; }
  togglePaused() { this.paused = !this.paused; }
  changeIterations(delta) {
    this.world.iterations = Math.max(1, Math.min(32, this.world.iterations + delta));
  }

  // --- entity operations -------------------------------------------------
  // Spawn semantics mirror the game: `fixed` balls are anchors (attached =
  // true, pinned), so they're immediately valid attachment candidates.
  // All other types spawn as free walkers (attached = false) — they fall
  // and only attach when the player drags + releases them near other balls,
  // exactly like dragging a free walker in game mode. We rely on the
  // `attached: opts.attached ?? pinned` default in makeGooBall().
  spawn(typeName, x, y, opts) {
    const ball = makeGooBall(typeName, x, y, opts);
    this.balls.push(ball);
    this.world.addParticle(ball.particle);
    return ball;
  }

  /** Find the ball whose particle is closest to (x, y) within GRAB_RADIUS. */
  pick(x, y) {
    return nearestBall(this.balls, x, y, GRAB_RADIUS);
  }

  /** Find the constraint whose line passes nearest (x, y), within pickR px. */
  pickConstraint(x, y, pickR = 8) {
    let best = null, bestD2 = pickR * pickR;
    for (const c of this.world.constraints) {
      const cp = closestPointOnSegment({ x, y }, c.a, c.b);
      const dx = x - cp.x, dy = y - cp.y;
      const d2 = dx * dx + dy * dy;
      if (d2 < bestD2) { bestD2 = d2; best = c; }
    }
    return best;
  }

  // Programmatic strand creation between two balls. Used by the seed scene
  // and by load() to restore snapshots — NOT exposed as a user gesture
  // (sandbox no longer has shift-drag manual linking).
  linkBetween(a, b) {
    if (!a || !b || a === b) return null;
    return connectBalls(this.world, a, b);
  }

  /** Delete a ball (+ all its strands) or a strand near (x, y). */
  deleteAt(x, y) {
    const ball = this.pick(x, y);
    if (ball) {
      removeBall(this.world, this.balls, ball);
      return 'ball';
    }
    const strand = this.pickConstraint(x, y);
    if (strand) {
      disconnectStrand(this.world, strand);
      return 'strand';
    }
    return null;
  }

  togglePinAt(x, y) {
    const ball = this.pick(x, y);
    if (!ball) return null;
    if (ball.pinned) {
      const type = getType(ball.type);
      unpin(ball.particle, type.mass);
      ball.pinned = false;
    } else {
      pin(ball.particle);
      ball.pinned = true;
    }
    // A pinned ball is an anchor others can attach to; an unpinned one only
    // counts as structure if something still holds it.
    ball.attached = ball.pinned || ball.strands.length > 0;
    return ball;
  }

  clear() {
    this.balls = [];
    this.world.particles = [];
    this.world.constraints = [];
  }

  // --- serialization -----------------------------------------------------
  serialize() {
    // Encode balls by their array index. Constraints reference indices, not
    // object identity — so the snapshot survives a restore/clear cycle.
    const ballIndex = new Map(this.balls.map((b, i) => [b, i]));
    return {
      gravityEnabled: this.world.gravityEnabled,
      iterations: this.world.iterations,
      balls: this.balls.map((b) => ({
        type: b.type,
        x: b.particle.x,
        y: b.particle.y,
        pinned: b.pinned,
      })),
      // Rest length is stored because a strand may be stretched or squashed at
      // the moment of saving; recomputing it on load would freeze that in.
      strands: this.world.constraints
        .filter((c) => c.userData && ballIndex.has(c.userData.a) && ballIndex.has(c.userData.b))
        .map((c) => [ballIndex.get(c.userData.a), ballIndex.get(c.userData.b), c.restLength]),
    };
  }

  /**
   * Replace the scene with a snapshot. Throws, leaving the current scene
   * untouched, if the snapshot is damaged.
   */
  load(snap) {
    validateSnapshot(snap);
    this.clear();
    this.world.gravityEnabled = snap.gravityEnabled ?? true;
    this.world.iterations = snap.iterations ?? 8;
    for (const b of snap.balls) this.spawn(b.type, b.x, b.y, { pinned: b.pinned });
    for (const [ai, bi, restLength] of snap.strands) {
      const strand = this.linkBetween(this.balls[ai], this.balls[bi]);
      // Snapshots saved before rest lengths were recorded fall back to the
      // current distance, which is what linkBetween already used.
      if (restLength !== undefined) strand.restLength = restLength;
    }
  }

  save() {
    this.snapshot = this.serialize();
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(this.snapshot));
    } catch (err) {
      // Storage full or disabled. The in-memory copy still works until reload.
      console.warn('sandbox: snapshot kept in memory only', err);
    }
  }

  /** @returns {boolean} true if a snapshot was restored. */
  restore() {
    try {
      this.snapshot ??= JSON.parse(localStorage.getItem(STORAGE_KEY));
      if (!this.snapshot) return false;
      this.load(this.snapshot);
      return true;
    } catch (err) {
      console.warn('sandbox: ignoring a snapshot that cannot be restored', err);
      this.snapshot = null;
      return false;
    }
  }

  // --- per-frame tick ----------------------------------------------------
  tick(cursor, dt) {
    if (this.paused) return;
    for (const b of this.balls) applyPreStepBehaviour(b, this.world, cursor);
    this.world.step(dt);

    pruneBrokenStrands(this.balls);
  }
}

/** Throws unless every ball and strand in `snap` can actually be rebuilt. */
function validateSnapshot(snap) {
  if (!Array.isArray(snap?.balls) || !Array.isArray(snap?.strands)) {
    throw new Error('snapshot: balls and strands must be arrays');
  }
  for (const b of snap.balls) {
    getType(b?.type); // throws on unknown types
    if (!Number.isFinite(b.x) || !Number.isFinite(b.y)) throw new Error('snapshot: bad ball position');
  }
  for (const [a, b, restLength] of snap.strands) {
    if (!snap.balls[a] || !snap.balls[b] || a === b) throw new Error('snapshot: bad strand');
    if (restLength !== undefined && !(restLength > 0)) throw new Error('snapshot: bad rest length');
  }
}
