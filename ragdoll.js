'use strict';

// Adjacent joints plus a shoulder-to-head brace keep the neck from collapsing.
const DOLL_LINKS = new Uint8Array([0,1, 1,2, 0,2, 1,3, 3,4, 1,5, 5,6, 2,7, 7,8, 2,9, 9,10]);

class Ragdoll {
  constructor() {
    this.points = new Float64Array(22);
    this.previous = new Float64Array(22);
    this.lengths = new Float64Array(DOLL_LINKS.length / 2);
  }

  start(pose, vx, vy, strength, direction, dt) {
    const cfg = CFG.ragdoll;
    this.lastDt = dt;
    this.points.set(pose);
    for (let i = 0; i < pose.length; i += 2) {
      // The impulse is strongest above the hips, inducing rotation around the feet.
      const height = Math.max(0, Math.min(1, (pose[5] + CFG.player.halfSegment - pose[i+1]) / (2 * CFG.player.halfSegment)));
      const dx = vx + direction * strength * cfg.impactCarry * height;
      const dy = vy - strength * cfg.impactLift * height;
      const scale = dt * Math.min(1, cfg.maxSpeed / (Math.hypot(dx, dy) || 1));
      this.previous[i] = pose[i] - dx * scale;
      this.previous[i+1] = pose[i+1] - dy * scale;
    }
    for (let i = 0; i < DOLL_LINKS.length; i += 2) {
      const a = DOLL_LINKS[i] * 2, b = DOLL_LINKS[i+1] * 2;
      this.lengths[i/2] = Math.hypot(pose[a]-pose[b], pose[a+1]-pose[b+1]);
    }
  }

  move(dx, dy, dvx, dvy, dt) {
    const p = this.points, prev = this.previous;
    for (let i = 0; i < p.length; i += 2) {
      p[i] += dx;
      p[i+1] += dy;
      prev[i] += dx - dvx * dt;
      prev[i+1] += dy - dvy * dt;
    }
  }

  step(dt) {
    const cfg = CFG.ragdoll, p = this.points, prev = this.previous;
    const damping = Math.exp(-cfg.drag * dt) * dt/this.lastDt;
    this.lastDt = dt;
    for (let i = 0; i < p.length; i += 2) {
      const dx = (p[i]-prev[i]) * damping;
      const dy = (p[i+1]-prev[i+1]) * damping + cfg.gravity * dt * dt;
      const scale = Math.min(1, cfg.maxSpeed * dt / (Math.hypot(dx, dy) || 1));
      prev[i] = p[i];
      prev[i+1] = p[i+1];
      p[i] += dx * scale;
      p[i+1] += dy * scale;
    }
    for (let pass = 0; pass < cfg.iterations; pass++) {
      for (let j = 0; j < DOLL_LINKS.length; j += 2) {
        const a = DOLL_LINKS[j] * 2, b = DOLL_LINKS[j+1] * 2;
        const dx = p[b]-p[a], dy = p[b+1]-p[a+1];
        const distance = Math.hypot(dx, dy);
        if (distance === 0) continue;
        const correction = (distance - this.lengths[j/2]) / (2 * distance);
        p[a] += dx * correction;
        p[a+1] += dy * correction;
        p[b] -= dx * correction;
        p[b+1] -= dy * correction;
      }
      for (let i = 0; i < p.length; i += 2) {
        const r = i === 0 ? cfg.headRadius : cfg.jointRadius;
        const x = Math.max(r, Math.min(CFG.W-r, p[i]));
        const y = Math.min(CFG.floor-r, p[i+1]);
        if (x !== p[i]) {
          const vx = p[i]-prev[i];
          prev[i] = x + ((p[i]-x)*vx > 0 ? vx*cfg.bounce : -vx);
          p[i] = x;
        }
        if (y !== p[i+1]) {
          const vy = p[i+1]-prev[i+1];
          prev[i+1] = y + ((p[i+1]-y)*vy > 0 ? vy*cfg.bounce : -vy);
          prev[i] = p[i] - (p[i]-prev[i])*cfg.floorFriction;
          p[i+1] = y;
        }
      }
    }
  }
}
