// Demo 06 — strand-attachment rules with live K (maxStrands) and R (radius).
// Click to drop a basic ball. It attaches to the nearest K structure balls
// within R that it can see. A ball that finds none stays loose, walks to the
// tower and climbs it. All of that is the game's own code; only the drawing is
// local to this page.
import { mountDemo, clearDemo } from './harness.js';
import { World } from '../../src/physics/world.js';
import { makeGooBall } from '../../src/game/gooball.js';
import { attachFreeBall } from '../../src/game/strandRules.js';
import { connectBalls } from '../../src/game/strands.js';
import { stepScene } from '../../src/game/simulation.js';

mountDemo('.demo', ({ ctx, bounds, controls, setOutput, pointer, reset }) => {
  const world = new World({ bounds });
  const floorY = bounds.h - 10;
  const cx = bounds.w * 0.5;
  world.addSegment({ x: 0, y: floorY }, { x: bounds.w, y: floorY });
  // A wall for the line-of-sight rule, with a gap below for walkers.
  world.addSegment({ x: cx + 110, y: floorY - 200 }, { x: cx + 110, y: floorY - 50 });

  const balls = [];
  const addBall = (type, x, y) => {
    const b = makeGooBall(type, x, y);
    world.addParticle(b.particle);
    balls.push(b);
    return b;
  };
  // Seed tower: two anchors, then triangles on top.
  const A = addBall('fixed', cx - 50, floorY - 16);
  const B = addBall('fixed', cx + 50, floorY - 16);
  const C = addBall('basic', cx - 45, floorY - 100);
  const D = addBall('basic', cx + 45, floorY - 100);
  const E = addBall('basic', cx, floorY - 170);
  for (const [a, b] of [[A, C], [B, D], [A, D], [C, D], [C, E], [D, E]]) connectBalls(world, a, b);

  pointer.on('down', ({ x, y }) => {
    attachFreeBall(addBall('basic', x, y), world, balls, {
      maxCount: controls.maxStrands.value,
      radius: controls.radius.value,
    });
  });

  return (dt) => {
    if (controls.reset.pressed) { reset(); return; }
    stepScene({ world, balls }, dt);

    clearDemo(ctx, bounds);
    ctx.strokeStyle = '#465069'; ctx.lineWidth = 4;
    for (const { a, b } of world.segments) {
      ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke();
    }
    ctx.strokeStyle = '#fbbf24'; ctx.lineWidth = 3;
    for (const { a, b } of world.constraints) {
      ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke();
    }
    ctx.strokeStyle = '#0b0f1c'; ctx.lineWidth = 2;
    for (const { particle: p, color } of balls) {
      ctx.fillStyle = color;
      ctx.beginPath(); ctx.arc(p.x, p.y, p.radius, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    }

    setOutput('maxStrands', controls.maxStrands.value);
    setOutput('radius', controls.radius.value);
    setOutput('balls', balls.length);
    setOutput('strands', world.constraints.length);
  };
});
