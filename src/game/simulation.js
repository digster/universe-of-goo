// -----------------------------------------------------------------------------
// simulation — one step of the whole game, in the order the rules depend on.
// -----------------------------------------------------------------------------
// The game, the sandbox, the goo-ball doc demo and the level tests all advance
// a scene through this function, so none of them can disagree on the rules.
//
//   1. forces    — balloon lift and gaze, consumed by the next physics step
//   2. physics   — integrate, relax strands, collide, drop broken strands
//   3. strands   — tell the balls which of their strands just broke
//   4. pipe      — does the structure reach it now? (skipped without a goal)
//   5. walkers   — walk, climb, and enter the pipe if step 4 opened it
//   6. delivery  — count the balls that made it
// -----------------------------------------------------------------------------

import { applyPreStepBehaviour } from './gooball.js';
import { deliverBalls, updatePipe } from './goal.js';
import { pruneBrokenStrands } from './strands.js';
import { updateWalkers } from './walkers.js';

/**
 * @param {{world: import('../physics/world.js').World, balls: Array, goal?: Object}} scene
 * @param {number} dt
 * @param {Object} [opts]
 * @param {{x:number,y:number}|null} [opts.cursor]  Where the balls look.
 * @param {() => number} [opts.random]              For repeatable tests.
 */
export function stepScene({ world, balls, goal = null }, dt, { cursor = null, random } = {}) {
  for (const ball of balls) applyPreStepBehaviour(ball, world, cursor);
  world.step(dt);
  pruneBrokenStrands(balls);
  if (goal) updatePipe(goal, balls, world);
  updateWalkers(balls, world, goal, dt, random);
  if (goal) deliverBalls(goal, balls, world);
}
