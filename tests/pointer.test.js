import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { Pointer } from '../src/input/pointer.js';

// Node ships EventTarget, so a canvas is just one with a bounding box. The box
// is 640×360 at (10, 20) while the scene is 1280×720: a 2× scale plus offset.
let canvas, win, seen;
beforeEach(() => {
  win = new EventTarget();
  vi.stubGlobal('window', win);
  canvas = Object.assign(new EventTarget(), {
    getBoundingClientRect: () => ({ left: 10, top: 20, width: 640, height: 360 }),
  });
  seen = [];
  const pointer = new Pointer(canvas, { w: 1280, h: 720 });
  for (const name of ['pickStart', 'drag', 'pickEnd', 'rightClick', 'middleClick']) {
    pointer.on(name, ({ x, y }) => seen.push([name, x, y]));
  }
});
afterEach(() => vi.unstubAllGlobals());

const send = (target, type, props) => target.dispatchEvent(
  Object.assign(new Event(type), { pointerId: 1, button: 0, clientX: 10, clientY: 20, ...props }),
);

describe('Pointer', () => {
  it('converts screen coordinates to scene coordinates through a whole gesture', () => {
    send(canvas, 'pointerdown', { clientX: 110, clientY: 70 });
    send(canvas, 'pointermove', { clientX: 330, clientY: 200 });
    send(win, 'pointerup', { clientX: 650, clientY: 380 });
    expect(seen).toEqual([['pickStart', 200, 100], ['drag', 640, 360], ['pickEnd', 1280, 720]]);
  });

  // Regression: a second finger replaced the first drag, whose ball then hung
  // in the air because its release never came.
  it('ignores other fingers until the first one lifts', () => {
    send(canvas, 'pointerdown', { pointerId: 1 });
    send(canvas, 'pointerdown', { pointerId: 2 });
    send(canvas, 'pointermove', { pointerId: 2 });
    send(win, 'pointerup', { pointerId: 2 });
    expect(seen.map(([name]) => name)).toEqual(['pickStart']);
    send(win, 'pointerup', { pointerId: 1 });
    expect(seen.map(([name]) => name)).toEqual(['pickStart', 'pickEnd']);
  });

  it('a cancelled touch ends where it was last seen, not at the reported 0, 0', () => {
    send(canvas, 'pointerdown', { clientX: 110, clientY: 70 });
    send(canvas, 'pointermove', { clientX: 330, clientY: 200 });
    send(win, 'pointercancel', { clientX: 0, clientY: 0 });
    expect(seen.at(-1)).toEqual(['pickEnd', 640, 360]);
  });

  it('right and middle clicks are one-shots, and hovering does nothing', () => {
    send(canvas, 'pointermove');
    send(canvas, 'pointerdown', { button: 2 });
    send(canvas, 'pointerdown', { button: 1 });
    send(win, 'pointerup', { button: 1 });
    expect(seen.map(([name]) => name)).toEqual(['rightClick', 'middleClick']);
  });
});
