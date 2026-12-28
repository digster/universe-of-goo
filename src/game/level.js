// -----------------------------------------------------------------------------
// Level loader + validator.
// -----------------------------------------------------------------------------
// A level is a static JSON file in `public/levels/`. It describes:
//   • world bounds and gravity
//   • static geometry (line segments)
//   • initial goo balls (type, position, attached/pinned flags)
//   • initial strands between those balls (by index)
//   • a goal pipe with required delivery count
//
// The loader instantiates physics + game objects into a fresh `World`,
// validates indices and ball types, and returns a populated game scene.
// -----------------------------------------------------------------------------

import { World } from '../physics/world.js';
import { makeGooBall } from './gooball.js';
import { getType } from './gootypes.js';
import { DEFAULT_REACH } from './goal.js';
import { connectBalls } from './strands.js';

/**
 * Validate a level spec; throws on malformed input with a readable message.
 *
 * Numbers are checked with `Number.isFinite` rather than `typeof`, because a
 * single NaN position spreads through the constraint solver to every connected
 * ball and shows up as an empty canvas with no error.
 */
export function validateLevel(spec) {
  if (!spec || typeof spec !== 'object') throw new Error('level: missing spec');
  for (const key of ['id', 'name', 'gravity', 'bounds', 'balls', 'goal']) {
    if (!(key in spec)) throw new Error(`level: missing required key "${key}"`);
  }
  if (!isPoint(spec.gravity)) throw new Error('level: gravity must be [x, y] numbers');
  if (!(spec.bounds?.w > 0) || !(spec.bounds?.h > 0)) {
    throw new Error('level: bounds needs positive w and h');
  }
  if (spec.iterations !== undefined && !(Number.isInteger(spec.iterations) && spec.iterations > 0)) {
    throw new Error('level: iterations must be a positive integer');
  }

  if (!Array.isArray(spec.balls)) throw new Error('level: balls must be array');
  spec.balls.forEach((b, i) => {
    if (!b || typeof b.type !== 'string') throw new Error(`level: balls[${i}].type missing`);
    try {
      getType(b.type);
    } catch (cause) {
      throw new Error(`level: balls[${i}].${cause.message}`, { cause });
    }
    if (!isPoint([b.x, b.y])) throw new Error(`level: balls[${i}] needs numeric x/y`);
  });

  (spec.static ?? []).forEach((s, i) => {
    if (s?.type !== 'segment') throw new Error(`level: static[${i}] only segment is supported, got "${s?.type}"`);
    if (!isPoint(s.a) || !isPoint(s.b)) throw new Error(`level: static[${i}] needs a and b as [x, y]`);
  });

  const seen = new Set();
  (spec.initialStrands ?? []).forEach((pair, i) => {
    const [a, b] = pair;
    if (!Number.isInteger(a) || !Number.isInteger(b)) {
      throw new Error(`level: initialStrands[${i}] must be [intA, intB]`);
    }
    if (a < 0 || a >= spec.balls.length || b < 0 || b >= spec.balls.length) {
      throw new Error(`level: initialStrands[${i}] index out of range`);
    }
    if (a === b) throw new Error(`level: initialStrands[${i}] self-loop`);
    // Two strands between the same balls would silently double the stiffness.
    const key = a < b ? `${a}-${b}` : `${b}-${a}`;
    if (seen.has(key)) throw new Error(`level: initialStrands[${i}] duplicates an earlier strand`);
    seen.add(key);
  });

  const { goal } = spec;
  if (!goal || !isPoint([goal.x, goal.y]) || !(goal.radius > 0)) {
    throw new Error('level: goal needs numeric x, y and a positive radius');
  }
  if (!(Number.isInteger(goal.required) && goal.required > 0)) {
    throw new Error('level: goal.required must be a positive integer');
  }
  if (goal.reach !== undefined && !(goal.reach >= goal.radius)) {
    throw new Error('level: goal.reach must be at least goal.radius');
  }
  // Balls that start with a strand are part of the structure, whatever their
  // `attached` flag says.
  const wired = new Set((spec.initialStrands ?? []).flat());
  const walkers = spec.balls.filter((b, i) => {
    const type = getType(b.type);
    return type.walker && !b.attached && !wired.has(i) && !(b.pinned ?? type.pinned);
  }).length;
  if (goal.required > walkers) {
    throw new Error(`level: goal.required is ${goal.required} but only ${walkers} balls can be delivered`);
  }
  return true;
}

const isPoint = (p) => Array.isArray(p) && p.length === 2 && p.every(Number.isFinite);

/**
 * Build a live scene from a level spec.
 * @param {Object} spec
 * @returns {{
 *   world: World,
 *   balls: Array,
 *   goal: import('./goal.js').Goal,
 *   name: string, id: string,
 * }}
 */
export function buildLevel(spec) {
  validateLevel(spec);

  const world = new World({
    bounds: spec.bounds,
    gravity: { x: spec.gravity[0], y: spec.gravity[1] },
    iterations: spec.iterations ?? 8,
  });

  for (const s of spec.static ?? []) {
    world.addSegment({ x: s.a[0], y: s.a[1] }, { x: s.b[0], y: s.b[1] });
  }

  const balls = spec.balls.map((b) => {
    const ball = makeGooBall(b.type, b.x, b.y, {
      attached: b.attached,
      pinned: b.pinned,
    });
    world.addParticle(ball.particle);
    return ball;
  });

  for (const [ai, bi] of spec.initialStrands ?? []) {
    connectBalls(world, balls[ai], balls[bi]);
  }

  const goal = {
    x: spec.goal.x,
    y: spec.goal.y,
    radius: spec.goal.radius,
    reach: spec.goal.reach ?? spec.goal.radius + DEFAULT_REACH,
    required: spec.goal.required,
    count: 0,
    entry: null,
  };

  return { world, balls, goal, name: spec.name, id: spec.id };
}

/**
 * Fetch a level JSON relative to the current document. Works for:
 *   • `npm run dev`          — Vite serves `public/levels/*.json` at `/levels/*.json`
 *   • `npm run preview`      — static server, same layout
 *   • Opening `dist/index.html` from a local static server
 * Does NOT work over `file://` because browsers block `fetch()` for local
 * files. That's why README notes the game requires a server in dev.
 */
export async function fetchLevel(name) {
  const res = await fetch(`./levels/${name}.json`, { cache: 'no-cache' });
  if (!res.ok) throw new Error(`level: fetch failed for ${name} (${res.status})`);
  return res.json();
}
