# Architecture

This is a teaching-first codebase. The architectural north star is: **the
physics module that runs the game is the same physics module the docs teach**.
No pedagogical copies, no simplified forks — reading the source *is* reading
the engine.

## The big picture

Four layers with strictly one-way dependencies:

```
input  ─┐
render ─┼─► game ──► physics
docs  ──┘    │
             └── level JSON
```

- **physics** (`src/physics/`) — pure math over plain data. Particles,
  constraints, Verlet integrator, circle-vs-segment collision, small vec2
  helpers. No canvas, no events, no DOM. Imports nothing but `vec2`.
- **game** (`src/game/`) — goo ball types, strands, walkers, dragging, level
  loader, goal pipe, win condition, sandbox controller. Owns game-specific
  concepts (types, attached/loose state, goal counters) but does not know
  about the DOM.
- **render** (`src/render/`) — canvas 2D drawing in a single pass per frame.
  Reads world state; writes only pixels. Never mutates the world.
- **input** (`src/input/`) — unified pointer (mouse + touch),
  one gesture at a time. Emits events in scene units; never reads the world.

ESLint enforces the DOM-free rule: `src/physics` and `src/game` get no browser
globals, so using `document` or `window` there fails `npm run lint`.

The three browser entry points — `index.html`, `sandbox.html`,
`docs/**/*.html` — each compose the same `src/` modules into a different
shell. The docs pages are the smallest possible such shell: a canvas, some
sliders, and a ~60-line demo file that imports straight from `../../src/`.

## Why hand-roll the physics?

Matter.js, Box2D, Rapier would all do the physics job. But this codebase
exists to *teach the physics*. A third-party engine moves the interesting
code behind an API wall — the user would learn how to call `Engine.run()`,
not how a constraint solver actually converges. Every line of
`src/physics/` is written so it can be read top-to-bottom and pointed at
from a doc page.

## Critical files

| File | Why it matters |
|------|----------------|
| [src/physics/world.js](src/physics/world.js) | Orchestrator. `step(dt)` runs integrate → N×(relax+collide+bounds) → prune broken. Read this first. |
| [src/physics/integrator.js](src/physics/integrator.js) | The Verlet step. Four lines. Every frame in the game goes through it. |
| [src/physics/constraint.js](src/physics/constraint.js) | `solveConstraint()` is the heart of the engine — position-based relaxation, split-by-invMass correction, break-on-overstretch. |
| [src/physics/collision.js](src/physics/collision.js) | Circle-vs-segment pushout with tangential damping (the only collision primitive the game needs). |
| [src/game/gooball.js](src/game/gooball.js) | Wraps a particle with type, color, gaze, strand list. `applyPreStepBehaviour` is where balloon lift lives. |
| [src/game/simulation.js](src/game/simulation.js) | `stepScene()`: one step of the whole game, in order. The game, sandbox, demo 06 and the level tests all call it. |
| [src/game/strandRules.js](src/game/strandRules.js) | Nearest-K-within-R-with-line-of-sight — which balls a dropped ball links to. The preview and the attachment share `attachmentTargets()`. |
| [src/game/strands.js](src/game/strands.js) | The only code that creates or removes strands, keeping `world.constraints` and each ball's `strands` in step. |
| [src/game/walkers.js](src/game/walkers.js) | Loose balls: walking, grabbing a strand, climbing, routing to the pipe. |
| [src/game/goal.js](src/game/goal.js) | When the pipe opens, what counts as delivered, and whether the level is won, lost or running short. |
| [src/game/ballDrag.js](src/game/ballDrag.js) | Pick up, carry, release. Shared by game and sandbox. |
| [src/game/fixedStep.js](src/game/fixedStep.js) | Animation frames → fixed 1/60 s steps. Shared by game, sandbox and docs. |
| [src/game/level.js](src/game/level.js) | JSON schema, validation, and build into a populated `World`. |
| [src/main.js](src/main.js) | Game bootstrap: level flow, overlay, HUD, input wiring, RAF loop. |
| [src/sandbox.js](src/sandbox.js) | Sandbox bootstrap: gesture dispatch, shortcut map, localStorage snapshot. |
| [docs/demos/harness.js](docs/demos/harness.js) | Shared boilerplate for every doc demo: canvas sizing, control binding, pointer events, fixed-step RAF loop. |

## The two non-obvious design choices

### 1. Verlet over Euler, position-based over force-based

A standard explicit-Euler integrator stores `(position, velocity)` as two
independent fields and steps them with `v += a·dt; x += v·dt`. That makes
constraints awkward: if a solver moves a particle's position directly,
its stored velocity goes stale and has to be patched.

Verlet integration keeps only `(x, y)` and `(oldX, oldY)`. The *difference*
between them is the implicit velocity. A constraint solver that edits `x`
automatically adjusts the effective velocity — no bookkeeping required.
That's why the `solveConstraint` loop can be as simple as "measure offset,
split by inverse mass, adjust positions."

### 2. `invMass = 0` as the pin trick

A pinned particle is not a special type or a branch in the solver — it's a
particle with `invMass = 0`. The integrator skips zero-invMass particles
(dividing acceleration by zero mass is undefined); the constraint solver
splits corrections proportionally to invMass, so a pinned endpoint absorbs
zero correction while its partner absorbs the full amount. One convention
replaces dozens of `if (pinned)` checks throughout the codebase.

## Data flow through a single step

`fixedStep` turns a RAF tick into zero or more calls to `stepScene(scene, dt)`,
which runs:

1. **Forces** — balloon lift is added to `particle.fx/fy`.
2. **Physics** — `world.step(dt)`:
   - Remember where each particle starts, then `verletStep` it.
   - Loop `iterations` times: `solveConstraint` every constraint (marking
     `c.broken` if overstretched); then for each particle × static segment,
     `sweepSegment` (did it cross since the step began?) and `resolveSegment`
     (does it overlap now?); then clamp to the world bounds.
   - Prune broken constraints. Deletion never happens mid-iteration.
3. **Strands** — `pruneBrokenStrands` frees balls whose last strand just broke.
4. **Pipe** — `updatePipe` picks the `entry` ball, or none.
5. **Walkers** — `updateWalkers` moves loose balls. It runs after physics so
   climbers sit where their strand is now.
6. **Delivery** — `deliverBalls` counts and removes the ones that arrived.

`main.js` then asks `levelOutcome` whether the level is over.

The renderer reads this world and draws the scene. The input layer emits
events that `main.js` / `sandbox.js` translate into mutations of the
world. There is no direct input → render path.

### 3. Climbers are placed, not simulated

A climbing ball's position is computed from its strand (`from + (to − from)·t`)
and written over whatever physics did to it that step. Simulating climbers would
need ball–strand contact, friction and load transfer, all of which make the
solver less stable, for a crowd the player only watches. The cost is that
climbers weigh nothing. When a strand snaps, `ball.walk` is cleared and the ball
belongs to physics again.

## Sizes and coordinates

The scene is always 1280×720 units. CSS fits the canvas into the window at 16:9
(container query units on `.game-stage`), `Renderer` sizes the backing store to
the real pixels and scales its transform, and `Pointer` converts events back to
scene units. Only those two know about pixels. Nothing else should read
`canvas.width`.

## Level JSON schema

Levels live in `public/levels/*.json` and are loaded by `fetch`. The
minimal schema is forward-compatible: adding new `type` strings or extra
fields to `balls[]` doesn't break older levels, because the validator
checks required keys but tolerates unknown ones at the top level.

```json
{
  "id": "level-01",
  "name": "First Tower",
  "gravity": [0, 900],
  "bounds": { "w": 1280, "h": 720 },
  "static": [{ "type": "segment", "a": [0, 700], "b": [1280, 700] }],
  "balls": [
    { "type": "fixed", "x": 580, "y": 660 },
    { "type": "basic", "x": 640, "y": 580 },
    { "type": "basic", "x": 200, "y": 666 }
  ],
  "initialStrands": [[0, 1]],
  "goal": { "x": 800, "y": 250, "radius": 40, "reach": 100, "required": 1 }
}
```

`goal.reach` is how close the structure must get for the pipe to open (default
`radius + 60`). Balls named in `initialStrands` start as part of the structure.
See [src/game/level.js](src/game/level.js) for the full validator, which also
rejects levels that need more balls than they provide.

**Adding or changing a level:** give it a solution in
[tests/levels.test.js](tests/levels.test.js). `levelBot.js` plays it headlessly
in milliseconds, which is also the quickest way to tune a layout. Watch for
ground next to a structure that is not connected to the start: walkers can be
carried there by hand, which skips the building.

## Developer workflows

| Command | What it does |
|---------|--------------|
| `npm run dev` | Vite dev server at `http://localhost:5173`. Live module reload. |
| `npm run build` | Two-pass build: game + sandbox via `vite.config.js`, then docs via `scripts/build-docs.js`. |
| `npm run preview` | Serves the built `dist/` on port 4173 (what Playwright targets). |
| `npm run docs:open` | Opens `dist/docs/index.html` in the default browser. |
| `npm run lint` | ESLint, including the DOM-free rule. |
| `npm test` | Vitest — physics, game rules, level play-throughs. |
| `npm run e2e` | Playwright browser tests. Builds and previews internally. |

### Why two build passes?

The game and sandbox are regular Vite multi-entry builds — shared modules
get hoisted into chunks like `assets/strandRules-*.js`, which cuts bytes
on the second page load. Those builds need HTTP: both entries
`fetch('/levels/*.json')` at runtime, and browsers block `fetch` over
`file://`.

The docs are different. They're a teaching artifact — every reader should
be able to clone the repo, run `npm run build`, and double-click a page
to read offline. ES-module `import` between sibling chunks also fails
over `file://`, so a normal chunked build breaks the moment the user
opens `dist/docs/pages/01-particle.html` from disk.

`scripts/build-docs.js` fixes this by looping over each of the 8 docs
HTML entries and running a single-input Vite build with
[`vite-plugin-singlefile`](https://www.npmjs.com/package/vite-plugin-singlefile)
enabled. The plugin sets `output.inlineDynamicImports: true` (which
Rollup disallows with multiple inputs — hence the loop) and inlines every
JS chunk and CSS file into the emitted HTML. The result is 8
fully self-contained HTML files with no external references.

It then copies `src/physics` and `src/game` into `dist/src`, only so that the
links to source files in the prose have something to open.

**Do not** fold the docs entries back into the main `vite.config.js` — a
single multi-input build cannot produce self-contained HTMLs.

**Key invariant**: if the Playwright canvas pixel-check fails on a docs
page, the demo JS is probably throwing. Open the page in the browser and
check the console — the harness will have errored out before its first
draw.

## File-system layout

```
src/
  physics/   vec2.js, particle.js, integrator.js, constraint.js, collision.js, world.js
  game/      simulation.js, gootypes.js, gooball.js, strands.js, strandRules.js, walkers.js,
             ballDrag.js, goal.js, level.js, gameState.js, fixedStep.js, sandboxController.js
  render/    renderer.js, drawPrimitives.js, debugOverlay.js
  input/     pointer.js
  main.js    sandbox.js  style.css
public/levels/    01-first-tower.json, 02-chasm.json, 03-balloon-lift.json
docs/
  index.html          landing page (TOC)
  pages/01-07.html    one page per concept
  demos/*.js          matching demo scripts
  styles.css
scripts/
  build-docs.js       second build pass — inlines docs into self-contained HTML
tests/       unit tests; levelBot.js plays real levels headlessly
e2e/         Playwright browser tests; helpers.js converts scene units to pixels
.github/     CI: lint, unit and browser tests on every push
```

The root holds `index.html` (game), `sandbox.html`, and the Vite/Playwright
config. `vite.config.js` registers the game + sandbox entries only; the
8 docs entries are built one-per-Vite-run by `scripts/build-docs.js`
(see "Why two build passes?" above).
