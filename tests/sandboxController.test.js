import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { SandboxController } from '../src/game/sandboxController.js';
import { attachFreeBall, pickAttachmentCandidates } from '../src/game/strandRules.js';
import { DT } from './helpers.js';

// The controller only needs getItem/setItem, so a Map stands in for the browser.
beforeEach(() => {
  const store = new Map();
  vi.stubGlobal('localStorage', {
    getItem: (k) => store.get(k) ?? null,
    setItem: (k, v) => store.set(k, String(v)),
  });
});
afterEach(() => { vi.unstubAllGlobals(); vi.restoreAllMocks(); });

const pair = () => {
  const c = new SandboxController();
  const anchor = c.spawn('fixed', 300, 300);
  const ball = c.spawn('basic', 300, 360);
  return { c, anchor, ball, strand: c.linkBetween(anchor, ball) };
};

describe('SandboxController — editing', () => {
  it('deletes the ball under the cursor before the strand', () => {
    const { c } = pair();
    expect(c.deleteAt(300, 360)).toBe('ball');
    expect(c.world.constraints).toHaveLength(0);
    expect(c.deleteAt(900, 100)).toBe(null);
  });

  // Regression: these balls kept `attached = true` and could never re-attach.
  it('a ball can be re-attached after its strand is deleted', () => {
    const { c, ball } = pair();
    expect(c.deleteAt(300, 330)).toBe('strand');
    expect(ball.attached).toBe(false);
    expect(attachFreeBall(ball, c.world, c.balls)).toBe(true);
    expect(ball.strands).toHaveLength(1);
  });

  it('a ball can be re-attached after its strand snaps', () => {
    const { c, ball } = pair();
    ball.particle.x = 900;
    c.tick(null, DT);
    expect(ball.attached).toBe(false);
    ball.particle.x = 360; ball.particle.y = 300;
    expect(attachFreeBall(ball, c.world, c.balls)).toBe(true);
    expect(ball.strands).toHaveLength(1);
  });

  it('a pinned ball becomes an anchor, and unpinning reverses it', () => {
    const c = new SandboxController();
    const ball = c.spawn('basic', 300, 300);
    c.togglePinAt(300, 300);
    expect(pickAttachmentCandidates({ x: 360, y: 300 }, c.balls, [])).toEqual([ball]);
    c.togglePinAt(300, 300);
    expect(ball.attached).toBe(false);
    expect(ball.particle.invMass).toBe(1);
  });
});

describe('SandboxController — snapshots', () => {
  it('round-trips positions, pins, rest lengths and settings', () => {
    const { c, ball, strand } = pair();
    c.toggleGravity();
    c.changeIterations(4);
    ball.particle.y = 430; // stretched at the moment of saving
    const rest = strand.restLength;
    c.save();

    const restored = new SandboxController(); // new page load, same storage
    expect(restored.restore()).toBe(true);
    expect(restored.serialize()).toEqual(c.serialize());
    expect(restored.world.constraints[0].restLength).toBe(rest);
    expect(restored.world.gravityEnabled).toBe(false);
  });

  it('an unpinned fixed ball stays unpinned', () => {
    const c = new SandboxController();
    c.spawn('fixed', 200, 200);
    c.togglePinAt(200, 200);
    c.load(c.serialize());
    expect(c.balls[0].pinned).toBe(false);
    expect(c.balls[0].particle.invMass).toBe(1);
  });

  it('still loads snapshots saved before rest lengths were recorded', () => {
    const c = new SandboxController();
    c.load({
      gravityEnabled: true, iterations: 8, strands: [[0, 1]],
      balls: [{ type: 'fixed', x: 100, y: 100, pinned: true }, { type: 'basic', x: 100, y: 180, pinned: false }],
    });
    expect(c.world.constraints[0].restLength).toBe(80);
  });

  const damaged = {
    'an empty object': '{}',
    'invalid JSON': '{oops',
    'an unknown ball type': '{"balls":[{"type":"lava","x":1,"y":1}],"strands":[]}',
    'a strand to a missing ball': '{"balls":[],"strands":[[0,1]]}',
    'a null position': '{"balls":[{"type":"basic","x":null,"y":1}],"strands":[]}',
  };
  for (const [name, raw] of Object.entries(damaged)) {
    it(`keeps the current scene when storage holds ${name}`, () => {
      const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
      localStorage.setItem('universe-of-goo.sandbox.v1', raw);
      const { c } = pair();
      expect(c.restore()).toBe(false);
      expect(c.balls).toHaveLength(2);
      expect(c.world.constraints).toHaveLength(1);
      expect(warn).toHaveBeenCalledOnce();
    });
  }

  it('restore does nothing when nothing was saved', () => {
    const { c } = pair();
    expect(c.restore()).toBe(false);
    expect(c.balls).toHaveLength(2);
  });
});
