# Learnings

Notes on non-obvious things we discovered while building this codebase.
Read before changing physics or the build setup.

## Physics

### `invMass = 0` must not appear on both sides of a constraint
If two pinned particles share a constraint, the solver does
`wA = a.invMass / (a.invMass + b.invMass)` and divides by zero. It's
harmless in practice (both endpoints are pinned, so the constraint is
redundant), but it silently produces NaN positions that propagate. The
solver handles this by early-returning when both endpoints are pinned.
Keep that branch — don't "clean it up."

### Broken strand cleanup happens *after* the iteration loop
Do not delete a broken constraint from `world.constraints` in the middle
of `solveConstraint` — it shifts indices and skips adjacent constraints.
`World.step` sets `c.broken = true` during the loop, then
`constraints = constraints.filter(c => !c.broken)` runs exactly once at
the end. Preserve that order.

### Collision test direction (y-down coordinates)
Canvas uses y-down. A particle "above" a horizontal segment has smaller y.
An early collision test placed the particle below the segment and
expected the pushout to move it upward — it moved it further down
instead. The fix is mental discipline: draw the scene on paper with
y-down before writing the assertion. See
[tests/collision.test.js](tests/collision.test.js) for the right pattern.

### The relaxation iteration count is a gameplay lever
- 4 iters: visibly squishy, fine for cloth.
- 8 iters: solid rope, good for goo strands.
- 12+ iters: near-stiff-rod.
The sandbox's `+` / `−` keys retune this live so players can feel the
trade-off. The levels ship at 8 to 10.

### Overlap tests miss fast balls
`resolveSegment` only sees where a particle ended up. Once a ball moves more than
its radius in one step (14 px, or 840 px/s) its centre can land past the segment,
and it is then pushed out on the wrong side. `sweepSegment` compares with `startX/startY`, the position when
the step began. Don't use `oldX/oldY` for that: friction rewrites them mid-step.

### Strands live in three places
`world.constraints`, and the `strands` list of both balls. Only `strands.js`
should change them. The sandbox once had its own clean-up that forgot to reset
`attached`, and its balls could never be re-attached.

## UI

### One listener per button
"Restart" loaded the next level because `overlayNext.onclick = …` was added on top
of an `addEventListener` handler, and both ran. The overlay now has one listener
that calls the current `overlayAction`.

### `width: 100%; height: 100%` on a canvas ignores `aspect-ratio`
With both sizes set, `aspect-ratio` does nothing and the scene stretches; inside an
auto-sized grid row the height resolves differently again and the floor ends up
off screen. The canvas uses `min(100cqw, 100cqh * 16 / 9)` instead.

### Check modifier keys in shortcut handlers
Ctrl+C reports `key: 'c'`, which was the sandbox's "clear everything".

### `pointercancel` reports position 0, 0
Finish the gesture at the last position seen, or the ball jumps to the corner.

## Build / tooling

### `base: './'` is what makes the built docs work from `file://`
Without it, Rollup emits absolute asset paths like `/assets/foo.js`,
which browsers resolve relative to the origin — meaning `file://` loads
fail with 404. `base: './'` makes every asset URL relative to the HTML
file itself. Double-clicking `dist/docs/index.html` in Finder then
works. **Do not** remove this from `vite.config.js`.

### ES modules don't load over `file://` in any browser
This is a hard browser security rule, not a Vite limitation. It's why
`npm run dev` is required during development even though the built
output opens without a server. A common wrong first instinct is to
add `type="module"` removal or try `<script defer>` — those don't fix
anything. Use the dev server.

### `fetchLevel` uses a plain relative URL, not `import.meta.url`
An early implementation used
`new URL('./levels/01.json', import.meta.url)` — but that resolves
relative to `src/game/level.js`, producing a URL like
`/src/game/levels/01.json` which doesn't exist. The levels live at
`/levels/` because they're in `public/`. The working call is just
`fetch('./levels/${name}.json')` from the page context.

### CSS selector specificity: `[hidden]` doesn't win against `.overlay { display: grid }`
Both are specificity (0, 1, 0) — but `display: grid` came *later* in the
stylesheet, so it won. The overlay stayed visible even with the `hidden`
attribute. Fix is explicit: `.overlay[hidden] { display: none; }`. Keep
that rule; don't delete it "because hidden should just work."

## Testing

### Playwright's `h1` locator can hit the sidebar
Doc pages have two `<h1>` elements: one in `.docs-sidebar`, one in
`.docs-main`. `page.locator('h1').first()` picks the sidebar one —
always "Universe of Goo" — which fails a page-title assertion. Scope
to `.docs-main h1` for content assertions.

### Read state from `window.goo`, not from pixels
The preview spec sampled the canvas for a colour the faded line never reaches
(45 % opacity on near-black is about 105, 87, 36), along a strand that was
swaying. It failed 5 of 8 repeats and could not have caught a regression. Use
`goo.scene` / `goo.controller` for state, keep pixel checks for "is it drawn",
and stop the clock first. Run a new canvas spec with `--repeat-each 10`.

### Canvas pixel-check needs a dense sample stride
A naive "non-blank pixel" check that samples every ~500th pixel misses
small draw calls (single particles, short chains). Stride ~37 with a
slightly permissive threshold catches everything the demos draw without
false positives on the `#070a13` background. See
[e2e/docs.spec.js](e2e/docs.spec.js).

### Playwright runs against the built `dist/`, not the dev server
`playwright.config.js` sets `webServer.command` to
`npm run build && npm run preview`. This catches production-only bugs
(broken asset paths, Rollup tree-shaking) that dev mode hides. If a
test fails after touching the build config, try `npm run build` and
`npm run preview` manually to debug.

## Game design

### Balloon lift has to be checked against gravity, not eyeballed
Acceleration is `lift / mass`, so a balloon rises only if its lift beats
`0.6 × 900 = 540`. The original 420 (and 210 when loose) meant balloons *sank*
in every level, while the docs demo hid it by running at a ninth of the gravity.
Attached lift is now 1800, which leaves 1260: enough for one basic ball, not two.
`tests/gooball.test.js` pins that down. Demos should use the game's gravity.

### `maxStrands` must count outgoing strands only
It limits what a ball forms when it is *placed*. When it also counted strands
later balls attached to it, a basic ball placed with 2 strands was already full.
Each such ball used up two free slots and added none, so level 1 (two free
slots) could grow by exactly one triangulated ball.

### Levels need a proof, not a glance
Three levels shipped that could not be won by building, and nobody noticed
because dragging balls into the pipe worked. `tests/levels.test.js` plays each
level through the real rules, checks that it stands by itself, and checks that
known shortcuts stay closed.

### Perfect symmetry hides instability
A single-file chain dropped at exactly the anchor's x balances forever, so a test
that places balls at round numbers can "prove" something no player could do.
Level 3's first ball is 6 px off-centre for that reason, and the docs demos add
jitter.

### `fixed` is a goo type, not a separate concept
A fixed goo ball is just a ball with `pinned: true` (→ `invMass = 0`)
and `Infinity` maxStretch on its strands. Using the same `GooBall`
shape for pins means rendering, eyes, and gaze all work uniformly.
