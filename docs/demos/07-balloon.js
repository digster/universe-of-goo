// Demo 07 — balloon lift: a chain held up by two balloons, toggle lift.
import { mountDemo, clearDemo } from './harness.js';
import { World } from '../../src/physics/world.js';
import { makeGooBall, applyPreStepBehaviour } from '../../src/game/gooball.js';
import { connectBalls } from '../../src/game/strands.js';

mountDemo('.demo', ({ ctx, bounds, controls, setOutput, reset }) => {
  // Same gravity and lift as the game. Two basic balls weigh 1800 and two
  // balloons have 2520 to spare, so the chain rises; one balloon would not do.
  const world = new World({ bounds });
  const floorY = bounds.h - 10;
  world.addSegment({ x: 0, y: floorY }, { x: bounds.w, y: floorY });

  const cx = bounds.w * 0.5;
  const anchor = makeGooBall('fixed', cx, floorY - 16);
  world.addParticle(anchor.particle);

  // Chain starts pre-extended at rest length, but with sub-pixel x-jitter on
  // each free ball. A perfectly aligned vertical chain under perfectly vertical
  // gravity sits in an unstable equilibrium: gravity cannot tip it when lift is
  // off, and the toggle would appear to do nothing. The jitter seeds the tipping
  // direction. Same trick as 05-tower.
  const jitter = () => (Math.random() - 0.5) * 0.4;
  const add = (type, up) => {
    const b = makeGooBall(type, cx + jitter(), floorY - up);
    world.addParticle(b.particle);
    return b;
  };
  const lower = add('basic', 75);
  const upper = add('basic', 135);
  // Different string lengths, or the balloons would float on the same spot.
  const balloons = [add('balloon', 185), add('balloon', 225)];
  const balls = [anchor, lower, upper, ...balloons];

  connectBalls(world, anchor, lower);
  connectBalls(world, lower, upper);
  for (const b of balloons) connectBalls(world, upper, b);

  return (dt) => {
    if (controls.reset.pressed) { reset(); return; }
    const liftOn = controls.lift.value;
    // When lift is off, skip the balloons' pre-step hook so their liftStrength
    // force is not accumulated — gravity alone pulls the chain back down.
    for (const b of balls) {
      if (b.type === 'balloon' && !liftOn) continue;
      applyPreStepBehaviour(b, world, null);
    }
    world.step(dt);

    clearDemo(ctx, bounds);
    for (const c of world.constraints) {
      ctx.strokeStyle = '#fbbf24'; ctx.lineWidth = 3;
      ctx.beginPath(); ctx.moveTo(c.a.x, c.a.y); ctx.lineTo(c.b.x, c.b.y); ctx.stroke();
    }
    for (const b of balls) {
      ctx.fillStyle = b.color; ctx.strokeStyle = '#0b0f1c'; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.arc(b.particle.x, b.particle.y, b.particle.radius, 0, Math.PI * 2);
      ctx.fill(); ctx.stroke();
    }
    ctx.strokeStyle = '#2a3347'; ctx.lineWidth = 4;
    ctx.beginPath(); ctx.moveTo(0, floorY); ctx.lineTo(bounds.w, floorY); ctx.stroke();

    setOutput('lift', liftOn ? 'on' : 'off');
    setOutput('top', `${(floorY - upper.particle.y).toFixed(0)} px`);
  };
});
