# Universe of Goo

A browser game inspired by **World of Goo**, built as a *teaching codebase*:
hand-rolled Verlet-integration physics, constraint relaxation, soft structures
that can bend and break, and a full interactive documentation site that
teaches the implementation step by step.

- **Game** — build structures out of goo balls until they reach the pipe, then
  watch the balls you have left climb up and into it.
- **Sandbox** — free-form physics playground; spawn, connect, delete, save.
- **Docs** — seven deep-linked pages, each with a live interactive canvas
  demo, teaching Verlet integration, springs, chains, cloth, towers, full
  goo balls, and balloon lift. Every demo imports the *same* physics modules
  that power the game — so the docs teach the real code, not a copy.

## Quickstart

Needs Node 22.12 or newer.

```bash
npm install
npx playwright install chromium   # one-time, for the e2e suite
npm run dev                       # dev server, http://localhost:5173
```

Then visit:

- `http://localhost:5173/`              — the playable game
- `http://localhost:5173/sandbox.html`  — the sandbox
- `http://localhost:5173/docs/`         — the documentation

## Controls

### Game
- **Left-drag** a loose goo ball next to the structure to build with it. While
  you hold it, dashed goo-yellow lines show exactly which balls it will link to
  on release, so you can aim before you drop.
- Loose balls walk to the structure and climb it on their own. You can pick them
  up again at any time.
- Build until the structure touches the **dashed ring** around the pipe. The pipe
  opens and the remaining loose balls climb in. Balls cannot be dropped in by
  hand, so keep enough in reserve.
- **R**, or the Restart button, restarts the level.
- **D** toggle debug overlay (particle positions, constraint stress,
  FPS, counts).

Ball types: **basic** (blue) links to 2 balls, **sticky** (green) links to 3 and
stretches further, **balloon** (pink) links to 1 and lifts one basic ball, and
**fixed** (yellow) is an anchor that never moves.

### Sandbox
The sandbox uses the same gestures as the game — you spawn unlimited balls
and connect them with the same proximity-based attachment rules.
- **Left-click** empty space → spawn a ball of the selected type at the
  cursor. `fixed` balls spawn as anchors; all other types spawn loose, fall,
  and walk to the nearest structure.
- **Left-drag** a ball → pick it up and follow the cursor. On release, if
  it had no strands it auto-attaches to nearby balls via the same
  `strandRules` the game uses (dashed goo-yellow preview lines show the
  strands that will form). If it already had strands, releasing just
  repositions it.
- **Right-click** ball or strand → delete.
- **Middle-click** ball → toggle pin (pinned balls can't be picked up;
  middle-click again to unpin).
- Keys: `1`–`4` select basic / balloon / sticky / fixed; `G` toggles
  gravity; `P` pause; `D` debug overlay; `S` save snapshot; `R` restore
  snapshot; `C` clear; `+` / `−` tune constraint iteration count live.

### From the browser console
Both pages expose the live scene as `goo`, for experimenting:

```js
goo.scene.world.gravity.y = 100          // game
goo.controller.world.iterations = 1      // sandbox
```

## Running the docs offline (no dev server)

ES-module `import` statements do not load over `file://`, so during
development the dev server is required. `npm run build` therefore runs a
**second pass** (`scripts/build-docs.js`) that uses
[`vite-plugin-singlefile`](https://www.npmjs.com/package/vite-plugin-singlefile)
to inline every demo's JS + CSS directly into its HTML. Each
`dist/docs/index.html` and `dist/docs/pages/*.html` is then one fully
self-contained file — no external script, link, or modulepreload tags —
so double-clicking it works from the filesystem, no server needed.

```bash
npm run build
npm run docs:open       # or: open dist/docs/index.html
```

The game and sandbox still use the normal chunked build and need HTTP —
they `fetch()` level JSON at runtime, which browsers also block over
`file://`. Use `npm run preview` for those.

## Project layout

```
src/
  physics/   # Verlet integrator, constraints, collision — DOM-free
  game/      # goo ball types, strands, walkers, levels, goal pipe — DOM-free
  render/    # canvas 2D rendering (reads world, writes pixels)
  input/     # unified mouse + touch pointer, HUD bindings
public/levels/   # three hand-authored sample levels (JSON)
docs/      # multi-page documentation site
tests/     # vitest unit tests, including a bot that plays every level
e2e/       # Playwright browser tests (game, sandbox, docs)
```

See [ARCHITECTURE.md](./ARCHITECTURE.md) for the layer diagram and data-flow
rationale. See [LEARNINGS.md](./LEARNINGS.md) for implementation gotchas worth
reading before editing physics code.

## Tests

```bash
npm run lint         # eslint, including the DOM-free rule for physics and game
npm test             # vitest — physics, game rules, and level play-throughs
npm run e2e          # playwright browser tests (builds, previews, then tests)
```

All three run on every push (`.github/workflows/ci.yml`).

## License

MIT © digster
