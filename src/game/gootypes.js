// -----------------------------------------------------------------------------
// Goo ball type registry.
// -----------------------------------------------------------------------------
// Each type is a pure config object the game layer consults when spawning a
// ball, forming strands, or applying per-frame forces. Keeping this in a
// single map (rather than a subclass hierarchy) means `4 minimal types` stays
// a ~20-line file and extending to more types is trivially PR-sized.
//
// Mechanics:
//   basic    — the default builder: forms 2 strands; walks when loose.
//   balloon  — pulls upward; hangs on by 1 strand and nothing attaches to it.
//   sticky   — stiffer, stretchier strands, and forms 3 of them; heavier.
//   fixed    — pinned (invMass=0); never moves; used as level anchors.
//
// `maxStrands` limits the strands a ball forms when it is PLACED. Later balls
// may attach to it freely. Counting those too would leave a basic ball full as
// soon as it was placed, and a tower could never grow past its first storey.
// -----------------------------------------------------------------------------

/**
 * @typedef {Object} GooTypeDef
 * @property {string}  name
 * @property {string}  color
 * @property {number}  mass
 * @property {number}  radius
 * @property {number}  maxStrands        Strands this ball forms when placed.
 * @property {boolean} acceptsStrands    Whether other balls may attach to it.
 * @property {number}  strandStiffness   In [0, 1].
 * @property {number}  strandMaxStretch  Ratio; Infinity for unbreakable.
 * @property {number}  liftStrength      Upward force while attached (0 = none).
 * @property {number}  looseLift         Upward force while loose.
 * @property {boolean} walker            Walks and climbs when loose, and can be delivered.
 * @property {boolean} pinned            If true, attach with invMass = 0.
 */

/** @type {Record<string, GooTypeDef>} */
export const GOO_TYPES = {
  basic: {
    name: 'basic',
    color: '#60a5fa',
    mass: 1,
    radius: 14,
    maxStrands: 2,
    acceptsStrands: true,
    strandStiffness: 0.9,
    strandMaxStretch: 2.2,
    liftStrength: 0,
    looseLift: 0,
    walker: true,
    pinned: false,
  },
  balloon: {
    name: 'balloon',
    color: '#f472b6',
    mass: 0.6,
    radius: 15,
    maxStrands: 1,
    acceptsStrands: false,
    strandStiffness: 0.8,
    strandMaxStretch: 2.4,
    // Against the game's gravity of 900 a balloon weighs 0.6 × 900 = 540, so
    // attached it has 1260 to spare: enough for one basic ball (900) and part
    // of another. Loose, it rises at a drift instead of shooting off.
    liftStrength: 1800,
    looseLift: 630,
    walker: false,
    pinned: false,
  },
  sticky: {
    name: 'sticky',
    color: '#34d399',
    mass: 1.3,
    radius: 14,
    maxStrands: 3,
    acceptsStrands: true,
    strandStiffness: 1.0,
    strandMaxStretch: 2.8,
    liftStrength: 0,
    looseLift: 0,
    walker: true,
    pinned: false,
  },
  fixed: {
    name: 'fixed',
    color: '#fbbf24',
    mass: 1,
    radius: 14,
    maxStrands: 4,
    acceptsStrands: true,
    strandStiffness: 1.0,
    strandMaxStretch: Infinity,
    liftStrength: 0,
    looseLift: 0,
    walker: false,
    pinned: true,
  },
};

export const GOO_TYPE_NAMES = Object.keys(GOO_TYPES);

export function getType(name) {
  const t = GOO_TYPES[name];
  if (!t) throw new Error(`Unknown goo type: ${name}`);
  return t;
}
