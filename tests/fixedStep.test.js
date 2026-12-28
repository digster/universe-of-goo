import { describe, it, expect } from 'vitest';
import { createFixedStep } from '../src/game/fixedStep.js';

/** Feed `frames` evenly spaced frames and report how many steps each one ran. */
function play(stepper, frames, msPerFrame, step = () => {}) {
  return Array.from({ length: frames }, (_, i) => stepper.advance(1000 + i * msPerFrame, step));
}
const total = (counts) => counts.reduce((a, b) => a + b, 0);

describe('createFixedStep', () => {
  it('runs one step per frame at 60 Hz', () => {
    expect(play(createFixedStep(), 61, 1000 / 60).slice(1)).toEqual(Array(60).fill(1));
  });

  it('simulates the same amount of time at 30, 120 and 144 Hz', () => {
    for (const hz of [30, 120, 144]) {
      expect(total(play(createFixedStep(), hz + 1, 1000 / hz))).toBeGreaterThanOrEqual(59);
      expect(total(play(createFixedStep(), hz + 1, 1000 / hz))).toBeLessThanOrEqual(60);
    }
  });

  it('forgets a long pause instead of fast-forwarding through it', () => {
    const s = createFixedStep();
    s.advance(0, () => {});
    expect(s.advance(60_000, () => {})).toBe(5);
    expect(s.advance(60_016, () => {})).toBeLessThanOrEqual(2);
  });

  it('does not build up a backlog on a device that is always too slow', () => {
    const s = createFixedStep();
    play(s, 50, 200); // 5 fps: wants 12 steps a frame, gets 5
    let n = 0;
    for (let i = 1; i <= 10; i++) n += s.advance(1000 + 49 * 200 + i * (1000 / 60), () => {});
    expect(n).toBeLessThanOrEqual(11);
  });

  it('stops mid-frame when the step returns false', () => {
    const s = createFixedStep();
    s.advance(0, () => {});
    let calls = 0;
    s.advance(80, () => { calls++; return calls < 2; });
    expect(calls).toBe(2);
    expect(s.advance(81, () => {})).toBe(0);
  });

  it('skipped time is not simulated later', () => {
    const s = createFixedStep();
    s.advance(0, () => {});
    s.skip(5000);
    expect(s.advance(5001, () => {})).toBe(0);
  });
});
