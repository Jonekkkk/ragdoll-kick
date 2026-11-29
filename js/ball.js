'use strict';
class Ball {
  constructor() {
    this.contacts = new BallContacts();
    this.reset(1);
  }
  reset(dir) {
    this.x = CFG.W / 2;
    this.y = CFG.floor - CFG.match.kickoffHeight;
    this.vx = dir * CFG.match.kickoffDrift;
    this.vy = this.angle = this.spin = 0;
    this.flame = this.bounceSpeed = this.kickSpeed = 0;
    this.kicker = null;
    this.rocketScorer = -1;
    this.bodyPushWait = 0;
    this.contacts.reset();
  }
  capsuleDistance(p) {
    const dy = this.y - clamp(this.y, p.y-p.halfSegment,p.y+p.halfSegment);
    const dx = this.x-p.x;
    return dx*dx + dy*dy;
  }
  kick(p) {
    const b = CFG.ball;
    const inheritedX = this.vx*b.retain + p.vx*b.carry;
    const inheritedY = this.vy*b.retain + p.vy*b.carry;
    const cfg = CFG.powers;
    const boost = (p.giant > 0 ? cfg.giantKick : 1)*(p.rocket ? cfg.rocketKick : 1);
    const speed = b.kickImpulse*p.kickPower*boost + Math.max(0,inheritedX*p.aimX + inheritedY*p.aimY);
    this.flame = p.rocket ? cfg.flameTime : 0;
    this.rocketScorer = p.rocket ? p.side : -1;
    const capped = p.rocket ? Math.min(speed,cfg.rocketMaxSpeed) : speed;
    p.rocket = false;
    this.vx = p.aimX*capped;
    this.vy = Math.max(-b.maxUpSpeed,p.aimY*capped);
    this.kickSpeed = Math.max(this.kickSpeed,capped);
    this.spin = this.vx / b.radius;
    this.kicker = p;
    this.contacts.grace = this.contacts.released = this.contacts.stretch = 0;
    p.strike = false;
  }
}
