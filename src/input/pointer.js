// -----------------------------------------------------------------------------
// Pointer — unified mouse + touch input.
// -----------------------------------------------------------------------------
// The game and the sandbox funnel all canvas input through this tiny event bus.
// It re-maps pointer coordinates from CSS pixels to the scene's logical size
// (1280×720) so callers can think in game-space, whatever size the canvas is on
// screen and however many device pixels back it.
//
// Only one gesture runs at a time. While a finger is dragging, other fingers
// are ignored; otherwise a second touch would start a second drag and leave the
// first ball without a release.
//
// Event vocabulary:
//   'pickStart'  ({x, y})  — primary button or finger went down on the canvas
//   'drag'       ({x, y})  — pointer moved while down
//   'pickEnd'    ({x, y})  — pointer released, or the browser took it away
//   'rightClick' ({x, y})  — right mouse button click
//   'middleClick'({x, y})  — middle mouse button click
// -----------------------------------------------------------------------------

export class Pointer {
  /**
   * @param {HTMLCanvasElement} canvas
   * @param {{w:number, h:number}} size  Logical scene size.
   */
  constructor(canvas, size) {
    this.canvas = canvas;
    this.size = size;
    this.listeners = new Map();
    this._pointerId = null; // the pointer that owns the current gesture
    this._last = null;      // its latest position, in game-space

    // Disable right-click menu on the canvas so right-click can be used for
    // delete in the sandbox.
    canvas.addEventListener('contextmenu', (e) => e.preventDefault());

    canvas.addEventListener('pointerdown', (e) => this._down(e));
    canvas.addEventListener('pointermove', (e) => this._move(e));
    // pointerup / pointercancel on window so a drag that ends outside the
    // canvas still fires pickEnd.
    window.addEventListener('pointerup', (e) => this._up(e));
    window.addEventListener('pointercancel', (e) => this._cancel(e));
  }

  on(event, cb) {
    if (!this.listeners.has(event)) this.listeners.set(event, []);
    this.listeners.get(event).push(cb);
    return this;
  }

  _emit(event, payload) {
    for (const cb of this.listeners.get(event) ?? []) cb(payload);
  }

  /** Translate browser pointer coords → game-space coords. */
  _toScene(e) {
    const rect = this.canvas.getBoundingClientRect();
    return {
      x: (e.clientX - rect.left) * (this.size.w / rect.width),
      y: (e.clientY - rect.top) * (this.size.h / rect.height),
    };
  }

  _down(e) {
    if (this._pointerId !== null) return;
    const at = this._toScene(e);

    // Right and middle click are one-shots — no drag semantics.
    if (e.button === 2) { this._emit('rightClick', at); return; }
    if (e.button === 1) { this._emit('middleClick', at); return; }

    this._pointerId = e.pointerId;
    this._last = at;
    this.canvas.setPointerCapture?.(e.pointerId);
    this._emit('pickStart', at);
  }

  _move(e) {
    if (e.pointerId !== this._pointerId) return;
    this._last = this._toScene(e);
    this._emit('drag', this._last);
  }

  _up(e) {
    if (e.pointerId === this._pointerId) this._end(this._toScene(e));
  }

  _cancel(e) {
    // A pointercancel carries no useful coordinates (Chrome reports 0, 0), so
    // finish the gesture where the pointer was last seen.
    if (e.pointerId === this._pointerId) this._end(this._last);
  }

  _end(at) {
    this._pointerId = null;
    this._emit('pickEnd', at);
  }
}
