// -----------------------------------------------------------------------------
// fixedStep — turn uneven animation frames into even physics steps.
// -----------------------------------------------------------------------------
// Verlet needs a constant dt, but requestAnimationFrame fires at whatever rate
// the display runs. We bank the elapsed time and spend it in 1/60 s slices, so
// a 144 Hz monitor steps on some frames and a slow laptop steps several times
// per frame, and both simulate the same world.
//
// The game, the sandbox and every doc demo share this one implementation.
// -----------------------------------------------------------------------------

export const DT = 1 / 60;

/**
 * @param {Object} [opts]
 * @param {number} [opts.dt]        Step length in seconds.
 * @param {number} [opts.maxSteps]  Most steps to run in one frame.
 */
export function createFixedStep({ dt = DT, maxSteps = 5 } = {}) {
  let last = null;
  let banked = 0;

  return {
    /**
     * @param {number} now   Timestamp in ms, as passed to requestAnimationFrame.
     * @param {(dt:number) => (boolean|void)} step  Return false to stop early
     *        and discard the banked time (e.g. the level just ended).
     * @returns {number} how many steps ran.
     */
    advance(now, step) {
      if (last !== null) banked += Math.max(0, now - last) / 1000;
      last = now;

      let steps = 0;
      // The epsilon absorbs float error, so a steady 60 Hz display gets exactly
      // one step per frame instead of an occasional zero followed by two.
      while (banked >= dt - 1e-6 && steps < maxSteps) {
        steps++;
        banked -= dt;
        if (step(dt) === false) { banked = 0; break; }
      }
      // Still behind after maxSteps (hidden tab, very slow device): forget the
      // backlog. Carrying it over would make the game fast-forward later.
      if (steps === maxSteps) banked = Math.min(banked, dt);
      return steps;
    },
    /** Let time pass without simulating, e.g. while paused or loading. */
    skip(now) { last = now; banked = 0; },
  };
}
