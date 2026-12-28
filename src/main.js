// -----------------------------------------------------------------------------
// Game bootstrap.
// -----------------------------------------------------------------------------
// Responsibilities:
//   1. Load a level via `fetchLevel()` → `buildLevel()`.
//   2. Wire up the Renderer, Pointer input, HUD and overlay DOM elements.
//   3. Run the fixed-step game loop.
//   4. Hand pointer gestures to `BallDrag`, which carries and attaches balls.
//   5. After each step: tick the goal and check for a win or a loss.
// -----------------------------------------------------------------------------

import { fetchLevel, buildLevel } from './game/level.js';
import { Renderer } from './render/renderer.js';
import { Pointer } from './input/pointer.js';
import { applyPreStepBehaviour } from './game/gooball.js';
import { tickGoal, levelOutcome } from './game/goal.js';
import { createGameState, setState } from './game/gameState.js';
import { BallDrag, pickDraggable } from './game/ballDrag.js';
import { createFixedStep } from './game/fixedStep.js';
import { pruneBrokenStrands } from './game/strands.js';

const LEVELS = ['01-first-tower', '02-chasm', '03-balloon-lift'];
const GRAB_RADIUS = 40;

const $ = (id) => document.getElementById(id);

const renderer = new Renderer($('stage'));
const pointer = new Pointer($('stage'), renderer.bounds);
const stepper = createFixedStep();
const drag = new BallDrag();
const gs = createGameState();

let scene = null;
let levelIndex = 0;
let cursor = null;

// --- level load / reset -----------------------------------------------------
// Loads can overlap (mashing R, or R during a slow fetch). Each one takes a
// ticket, and a load that is no longer the newest drops its result.
let latestLoad = 0;

async function loadLevel(index) {
  const ticket = ++latestLoad;
  drag.cancel(); // a held ball belongs to the scene we are about to discard
  setState(gs, 'loading');

  let next;
  try {
    next = buildLevel(await fetchLevel(LEVELS[index]));
  } catch (err) {
    if (ticket !== latestLoad) return;
    console.error(`Could not load level "${LEVELS[index]}"`, err);
    setState(gs, 'error', err.message);
    showOverlay({
      title: 'Could not load this level',
      body: 'Check your connection, then try again.',
      action: 'Try again',
      onAction: () => loadLevel(index),
    });
    return;
  }
  if (ticket !== latestLoad) return;

  levelIndex = index;
  scene = next;
  $('hud-level').textContent = scene.name;
  hideOverlay();
  setNotice(null);
  setState(gs, 'playing');
}

const restart = () => loadLevel(levelIndex);

// --- overlay ----------------------------------------------------------------
// One button, one listener. Each overlay says what its button does, so an
// action from an earlier overlay can never fire alongside the current one.
let overlayAction = null;

function showOverlay({ title, body, action, onAction }) {
  $('overlay-title').textContent = title;
  $('overlay-body').textContent = body;
  $('overlay-next').textContent = action;
  overlayAction = onAction;
  $('overlay').hidden = false;
  $('overlay-next').focus();
}

function hideOverlay() {
  overlayAction = null;
  $('overlay').hidden = true;
}

$('overlay-next').addEventListener('click', () => overlayAction?.());

// Touch devices have no R key, so restarting needs a button too.
$('hud-restart').addEventListener('click', restart);

/** Non-blocking warning along the top of the stage; pass null to clear it. */
function setNotice(message) {
  if (($('notice').textContent || null) === message) return; // called every step
  $('notice').textContent = message ?? '';
  $('notice').hidden = !message;
}

// --- keyboard ---------------------------------------------------------------
window.addEventListener('keydown', (e) => {
  // Leave browser shortcuts such as Ctrl+R and Cmd+D alone.
  if (e.ctrlKey || e.metaKey || e.altKey || e.repeat) return;
  const key = e.key.toLowerCase();
  if (key === 'r') restart();
  if (key === 'd') renderer.toggleDebug();
});

// --- pointer ----------------------------------------------------------------
pointer.on('pickStart', ({ x, y }) => {
  cursor = { x, y };
  if (gs.state !== 'playing') return;
  const ball = pickDraggable(scene.balls, x, y, GRAB_RADIUS);
  if (ball) drag.start(ball, x, y);
});

pointer.on('drag', ({ x, y }) => {
  cursor = { x, y };
  drag.moveTo(x, y);
});

pointer.on('pickEnd', ({ x, y }) => {
  if (!drag.ball) return;
  drag.moveTo(x, y);
  drag.release(scene.world, scene.balls);
});

// --- main loop --------------------------------------------------------------
requestAnimationFrame(function frame(now) {
  if (gs.state === 'playing') stepper.advance(now, step);
  else stepper.skip(now);

  if (scene) {
    renderer.draw(scene.world, {
      goal: scene.goal,
      drags: drag.indicators(cursor, scene.world, scene.balls),
    });
    $('hud-count').textContent = `${scene.goal.count} / ${scene.goal.required}`;
    $('hud-fps').textContent = `${renderer.fps.toFixed(0)} fps`;
  }
  requestAnimationFrame(frame);
});

/** One physics step plus game rules. Returns false once the level is over. */
function step(dt) {
  const { world, balls, goal } = scene;
  for (const b of balls) applyPreStepBehaviour(b, world, cursor);
  world.step(dt);
  pruneBrokenStrands(balls);
  tickGoal(goal, balls, world);

  const outcome = levelOutcome(goal, balls);
  if (outcome === 'won' || outcome === 'lost') {
    endLevel(outcome);
    return false;
  }
  setNotice(outcome === 'short'
    ? 'Too few loose balls left to finish. Pull one off the structure, or restart.'
    : null);
  return true;
}

function endLevel(result) {
  drag.cancel();
  setNotice(null);
  setState(gs, result);
  if (result === 'lost') {
    showOverlay({
      title: 'No goo balls left',
      body: 'Every ball is part of the structure, so there are none to deliver.',
      action: 'Restart',
      onAction: restart,
    });
    return;
  }
  const isLast = levelIndex === LEVELS.length - 1;
  showOverlay({
    title: 'Level complete',
    body: `You delivered ${scene.goal.count} goo balls.`,
    action: isLast ? 'Play again from the start' : 'Next level',
    onAction: () => loadLevel(isLast ? 0 : levelIndex + 1),
  });
}

// A handle for poking at the live scene from the browser console, e.g.
//   goo.scene.world.gravity.y = 100
// The Playwright specs read it too, instead of guessing state from pixels.
window.goo = {
  get scene() { return scene; },
  get state() { return gs.state; },
  get heldBall() { return drag.ball; },
};

loadLevel(0);
