// -----------------------------------------------------------------------------
// Sandbox bootstrap.
// -----------------------------------------------------------------------------
// Wires the SandboxController to the canvas, pointer input, keyboard, and
// the toolbar buttons in sandbox.html.
//
// Gestures intentionally mirror the main game (see src/main.js) — the
// sandbox is "game mode without a goal and with unlimited spawn":
//
//   Left-click empty space → spawn a ball of selectedType.
//   Left-drag a ball       → carry it; on release it attaches via the same
//                            rules as the game. Already-attached balls just
//                            reposition.
//   Right-click            → delete ball or strand under cursor.
//   Middle-click           → toggle pinned on ball under cursor.
//
// While dragging a free walker (zero strands), dashed preview strands show
// the candidate attachments — same code path as game mode, guaranteeing
// the preview matches the actual on-release attachment.
//
// Keyboard: see sandbox.html's toolbar, each button has a data-key attribute
// mirrored into this handler.
// -----------------------------------------------------------------------------

import { Renderer } from './render/renderer.js';
import { Pointer } from './input/pointer.js';
import { SandboxController, GRAB_RADIUS } from './game/sandboxController.js';
import { BallDrag, pickDraggable } from './game/ballDrag.js';
import { createFixedStep } from './game/fixedStep.js';

const canvas = document.getElementById('stage');
const renderer = new Renderer(canvas);
const pointer = new Pointer(canvas, renderer.bounds);
const ctrl = new SandboxController();
const stepper = createFixedStep();
const drag = new BallDrag(); // the same carry/attach logic the game uses

const hud = {
  count: document.getElementById('hud-count'),
  type: document.getElementById('hud-type'),
  gravity: document.getElementById('hud-gravity'),
  iters: document.getElementById('hud-iters'),
  fps: document.getElementById('hud-fps'),
};

const DRAG_MIN = 4; // below this, a press and release counts as a plain click

let cursor = null;

// --- gestures -------------------------------------------------------------
// What a left press does depends on what is under the cursor:
//   a loose or attached ball → carry it (see ballDrag.js)
//   a pinned ball            → nothing; middle-click unpins it first
//   empty space              → spawn on release, where the press began
let spawnAt = null;

pointer.on('pickStart', ({ x, y }) => {
  cursor = { x, y };
  const ball = pickDraggable(ctrl.balls, x, y, GRAB_RADIUS);
  if (ball) drag.start(ball, x, y);
  else if (!ctrl.pick(x, y)) spawnAt = { x, y };
});

pointer.on('drag', ({ x, y }) => {
  cursor = { x, y };
  drag.moveTo(x, y);
});

pointer.on('pickEnd', ({ x, y }) => {
  if (drag.ball) {
    drag.moveTo(x, y);
    drag.release(ctrl.world, ctrl.balls);
  } else if (spawnAt) {
    ctrl.spawn(ctrl.selectedType, spawnAt.x, spawnAt.y);
  }
  spawnAt = null;
});

/** A line back to where the ball will appear, once the press becomes a drag. */
function spawnIndicator() {
  if (!spawnAt || Math.hypot(cursor.x - spawnAt.x, cursor.y - spawnAt.y) <= DRAG_MIN) return [];
  return [{ from: spawnAt, to: cursor, attachable: true }];
}

pointer.on('rightClick', ({ x, y }) => ctrl.deleteAt(x, y));
pointer.on('middleClick', ({ x, y }) => ctrl.togglePinAt(x, y));

// --- toolbar + keyboard ---------------------------------------------------
const actions = {
  'spawn-basic':    () => ctrl.setSelectedType('basic'),
  'spawn-balloon':  () => ctrl.setSelectedType('balloon'),
  'spawn-sticky':   () => ctrl.setSelectedType('sticky'),
  'spawn-fixed':    () => ctrl.setSelectedType('fixed'),
  'toggle-gravity': () => ctrl.toggleGravity(),
  'toggle-pause':   () => ctrl.togglePaused(),
  'toggle-debug':   () => renderer.toggleDebug(),
  'save':           () => ctrl.save(),
  // Both replace the scene, so let go of any ball that belongs to the old one.
  'reset':          () => { drag.cancel(); ctrl.restore(); },
  'clear':          () => { drag.cancel(); ctrl.clear(); },
  'iters-down':     () => ctrl.changeIterations(-1),
  'iters-up':       () => ctrl.changeIterations(+1),
};

const toolbar = document.getElementById('tools');
toolbar.addEventListener('click', (e) => {
  const btn = e.target.closest('button[data-action]');
  if (!btn) return;
  actions[btn.dataset.action]?.();
  updateToolbarActive();
});

function updateToolbarActive() {
  for (const btn of toolbar.querySelectorAll('button[data-action]')) {
    const a = btn.dataset.action;
    let active = false;
    if (a === 'spawn-basic'   && ctrl.selectedType === 'basic') active = true;
    if (a === 'spawn-balloon' && ctrl.selectedType === 'balloon') active = true;
    if (a === 'spawn-sticky'  && ctrl.selectedType === 'sticky') active = true;
    if (a === 'spawn-fixed'   && ctrl.selectedType === 'fixed') active = true;
    if (a === 'toggle-gravity' && ctrl.world.gravityEnabled) active = true;
    if (a === 'toggle-pause'   && ctrl.paused) active = true;
    if (a === 'toggle-debug'   && renderer.debug) active = true;
    btn.classList.toggle('active', active);
  }
}
updateToolbarActive();

const keyMap = {
  '1': 'spawn-basic', '2': 'spawn-balloon', '3': 'spawn-sticky', '4': 'spawn-fixed',
  'g': 'toggle-gravity', 'G': 'toggle-gravity',
  'p': 'toggle-pause',   'P': 'toggle-pause',
  'd': 'toggle-debug',   'D': 'toggle-debug',
  's': 'save',           'S': 'save',
  'r': 'reset',          'R': 'reset',
  'c': 'clear',          'C': 'clear',
  '-': 'iters-down', '_': 'iters-down',
  '+': 'iters-up',   '=': 'iters-up',
};

window.addEventListener('keydown', (e) => {
  // Leave browser shortcuts alone. Without this, Ctrl+C would run "clear" and
  // wipe the scene.
  if (e.ctrlKey || e.metaKey || e.altKey) return;
  // Ignore if the user is typing in an input (future-proof; sandbox has none today).
  if (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA') return;
  const act = keyMap[e.key];
  if (!act) return;
  actions[act]?.();
  updateToolbarActive();
});

// --- seed a tiny starter scene so the sandbox opens to something visible --
(function seed() {
  const anchor = ctrl.spawn('fixed', 640, 400);
  const a = ctrl.spawn('basic', 600, 460);
  const b = ctrl.spawn('basic', 680, 460);
  const c = ctrl.spawn('basic', 640, 520);
  ctrl.linkBetween(anchor, a);
  ctrl.linkBetween(anchor, b);
  ctrl.linkBetween(a, b);
  ctrl.linkBetween(a, c);
  ctrl.linkBetween(b, c);
})();

// --- main loop ------------------------------------------------------------
requestAnimationFrame(function frame(now) {
  stepper.advance(now, (dt) => ctrl.tick(cursor, dt));

  renderer.draw(ctrl.world, {
    drags: [...drag.indicators(cursor, ctrl.world, ctrl.balls), ...spawnIndicator()],
    selectedType: ctrl.selectedType,
    gravityEnabled: ctrl.world.gravityEnabled,
    iterations: ctrl.world.iterations,
  });

  hud.count.textContent = `${ctrl.balls.length} balls / ${ctrl.world.constraints.length} strands`;
  hud.type.textContent = `type: ${ctrl.selectedType}`;
  hud.gravity.textContent = `gravity: ${ctrl.world.gravityEnabled ? 'on' : 'off'}`;
  hud.iters.textContent = `iters: ${ctrl.world.iterations}`;
  hud.fps.textContent = `${renderer.fps.toFixed(0)} fps`;

  requestAnimationFrame(frame);
});

// Console handle, matching the game's: `goo.controller.world.gravity.y = 100`.
window.goo = {
  controller: ctrl,
  get heldBall() { return drag.ball; },
};
