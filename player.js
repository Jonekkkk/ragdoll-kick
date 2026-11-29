'use strict';

// Place a bent knee/elbow halfway between an anchor and its foot/hand.
function bendJoint(p, joint, root, end, length, bend) {
  const dx = p[end]-p[root], dy = p[end+1]-p[root+1];
  const span = Math.hypot(dx, dy) || 1;
  const offset = bend * Math.sqrt(Math.max(0, length*length - span*span/4)) / span;
  p[joint] = (p[root]+p[end])/2 + dy*offset;
  p[joint+1] = (p[root+1]+p[end+1])/2 - dx*offset;
}

class Player {
  constructor(side) {
    this.side = side;
    this.pose = new Float64Array(22);
    this.target = new Float64Array(22);
    this.doll = new Ragdoll();
    this.reset();
  }

  reset() {
    const c = CFG.player;
    this.bodyScale = 1;
    this.x = CFG.W * (this.side ? 1-c.spawnFraction : c.spawnFraction);
    this.y = CFG.floor-c.radius-c.halfSegment;
    this.vx = this.vy = this.lean = this.leanV = this.head = this.headV = 0;
    this.squash = this.squashV = this.stride = this.breath = 0;
    this.cooldown = this.windup = this.follow = this.immunity = this.jumpBuffer = 0;
    this.downTime = this.blendTime = this.jumps = 0;
    this.shoveTime = this.brace = this.shoved = 0;
    this.state = 'active';
    this.facing = this.side ? -1 : 1;
    this.aimX = this.facing;
    this.aimY = -c.defaultLift;
    this.grounded = true;
    this.coyote = c.coyoteTime;
    this.strike = false;
    this.flexPose = this.flexExit = this.flexPopup = null;
    this.flexPoseAge = this.flexExitTime = this.flexPopupTime = 0;
    this.kickPower = 0;
    this.impact = 0;
    this.dt = CFG.step;
    this.clearPowers();
    this.makePose();
    this.pose.set(this.target);
  }

  get radius() { return CFG.player.radius*this.bodyScale; }
  get halfSegment() { return CFG.player.halfSegment*this.bodyScale; }

  resizeBody(scale) {
    const feet = this.y+this.radius+this.halfSegment;
    this.bodyScale = scale;
    const height = this.radius+this.halfSegment;
    this.x = clamp(this.x,this.radius,CFG.W-this.radius);
    this.y = Math.min(feet-height,CFG.floor-height);
  }

  clearPowers(permanentGiant=false) {
    const scale = permanentGiant ? CFG.powers.giantScale : 1;
    if (this.bodyScale !== scale) this.resizeBody(scale);
    this.giant = this.frozen = 0;
    if (permanentGiant) this.giant = Infinity;
    this.rocket = false;
  }

  tickPowers(dt) {
    this.frozen = Math.max(0,this.frozen-dt);
    if (this.giant > 0) {
      this.giant = Math.max(0,this.giant-dt);
      if (this.giant === 0) this.resizeBody(1);
    }
  }

  freezeBody(duration) {
    if (this.flexPose) this.cancelFlexPose();
    this.frozen = duration;
    this.vx = this.vy = this.windup = this.follow = this.jumpBuffer = 0;
    this.strike = false;
  }

  hit(strength, direction) {
    if (this.state !== 'active' || this.immunity > 0 || this.frozen > 0) return false;
    if (this.flexPose) this.cancelFlexPose();
    const cfg = CFG.ragdoll;
    this.doll.start(this.pose, this.vx, this.vy, strength, Math.sign(direction), this.dt);
    this.downTime = Math.max(cfg.minTime, Math.min(cfg.maxTime, strength * cfg.timePerSpeed));
    this.windup = this.follow = this.jumpBuffer = 0;
    this.strike = false;
    this.impact = clamp(strength / CFG.ragdoll.maxSpeed, 0, 1);
    this.state = 'ragdoll';
    this.recordAnchor();
    return true;
  }

  startFlexPose(entry) {
    if (this.flexPose === entry) return;
    this.flexPose = entry;
    this.flexPoseAge = this.flexExitTime = 0;
    this.flexExit = null;
  }

  cancelFlexPose() {
    this.flexExit = this.flexPose;
    this.flexExitAge = this.flexPoseAge;
    this.flexExitTime = this.flexExit?.exitTime ?? 0;
    this.flexPose = null;
  }

  recordAnchor() {
    this.anchorX = this.x;
    this.anchorY = this.y;
    this.anchorVx = this.vx;
    this.anchorVy = this.vy;
  }

  step(cmd, dt, audio) {
    this.brace = Math.max(0,this.brace-dt);
    this.shoved = 0;
    if (this.frozen > 0) return;
    const c = CFG.player;
    const radius = this.radius, height = radius+this.halfSegment;
    this.dt = dt;
    this.cooldown = Math.max(0, this.cooldown-dt);
    this.immunity = Math.max(0, this.immunity-dt);
    if (this.state === 'ragdoll') {
      this.doll.step(dt);
      const p = this.doll.points;
      const x = clamp((p[2]+p[4])/2,radius,CFG.W-radius);
      const y = Math.min((p[3]+p[5])/2-height+c.radius+c.halfSegment,CFG.floor-height);
      this.vx = (x-this.x)/dt;
      this.vy = (y-this.y)/dt;
      this.x = x;
      this.y = y;
      this.grounded = y >= CFG.floor-height;
      this.recordAnchor();
      this.downTime -= dt;
      if (this.downTime <= 0) {
        this.state = 'recover';
        this.blendTime = 0;
        this.jumps = this.grounded ? 0 : 1;
      }
      return;
    }
    const move = Math.max(-1, Math.min(1, cmd.move));
    const slipping = this.vx && move*this.vx <= 0;
    const mobility = this.grounded ? slipping ? c.groundGrip ?? 1 : 1 : c.airControl;
    const delta = (move ? c.acceleration : c.braking) * mobility * dt;
    this.vx += Math.max(-delta, Math.min(delta, move*c.speed-this.vx));
    if (cmd.facing) this.facing = cmd.facing;
    else if (move) this.facing = Math.sign(move);
    if (this.state === 'active') {
      if (cmd.jump) this.jumpBuffer = c.jumpBuffer;
      this.coyote = this.grounded ? c.coyoteTime : Math.max(0, this.coyote-dt);
      if (this.jumpBuffer > 0 && (this.coyote > 0 || Math.max(1,this.jumps) < c.maxJumps)) {
        const first = this.coyote > 0;
        this.vy = -(first ? (cmd.crossJump || c.jumpSpeed) : c.airJumpSpeed);
        this.jumps = first ? 1 : Math.max(1,this.jumps)+1;
        this.grounded = false;
        this.jumpBuffer = this.coyote = 0;
      }
      this.jumpBuffer = Math.max(0, this.jumpBuffer-dt);
      this.follow = Math.max(0,this.follow-dt);
      if (this.follow === 0) this.strike = false;
      if (cmd.kick && this.cooldown === 0) {
        const aimed = cmd.aimX !== 0 || cmd.aimY !== 0;
        const ax = aimed ? cmd.aimX : this.facing, ay = aimed ? cmd.aimY : -c.defaultLift;
        const length = Math.hypot(ax,ay) || 1;
        this.aimX = ax/length;
        this.aimY = ay/length;
        this.kickPower = Math.max(CFG.kick.minPower, clamp(cmd.power, 0, 1));
        if (ax && !cmd.facing) this.facing = Math.sign(ax);
        this.windup = c.kickWindup;
        this.cooldown = c.kickCooldown;
        if (cmd.pulled) audio?.whoosh(this.kickPower);
      }
      if (this.windup > 0) {
        this.windup = Math.max(0,this.windup-dt);
        if (this.windup === 0) {
          this.strike = true;
          this.follow = c.kickFollow;
          const burst = CFG.kick.burstSpeed * this.kickPower;
          this.vx = this.aimX * burst;
          this.vy += this.aimY * burst;
          if (this.vy < 0) this.grounded = false;
        }
      }
    }
    this.vy += c.gravity*dt;
    const nextX = this.x+this.vx*dt;
    this.x = clamp(nextX,radius,CFG.W-radius);
    if (this.x !== nextX) this.vx = 0;
    this.y += this.vy*dt;
    const floor = CFG.floor-height;
    if (this.y >= floor) {
      if (!this.grounded && this.vy >= CFG.pose.landingSpeed) {
        const compression = Math.min(CFG.pose.maxSquash, this.vy*CFG.pose.landingSquash);
        this.squashV = compression*Math.sqrt(CFG.pose.spring)*Math.E;
      }
      this.y = floor;
      this.vy = this.jumps = 0;
      this.grounded = true;
    } else {
      this.grounded = false;
    }
    this.breath += dt*CFG.pose.breathRate;
    this.stride += Math.abs(this.vx)*dt*CFG.pose.gaitRate;
  }

  makePose() {
    const c = CFG.player, a = CFG.pose, p = this.target;
    const r = c.radius, f = this.facing;
    const base = this.y+this.halfSegment+this.radius-CFG.ragdoll.jointRadius;
    const center = base+CFG.ragdoll.jointRadius-c.radius-c.halfSegment;
    const gait = Math.sin(this.stride)*Math.min(1,Math.abs(this.vx)/c.speed);
    const bounce = Math.sin(this.breath)*r*.06 + Math.abs(gait)*r*.10;
    p[4] = this.x;
    p[5] = center+r*.52 + this.squash*.45 - bounce;
    p[2] = this.x+this.lean;
    p[3] = center-r*.60 + this.squash-bounce;
    p[0] = p[2]+this.head;
    p[1] = p[3]-r*.84;
    const wind = this.windup > 0 ? 1-this.windup/c.kickWindup : 0;
    const swing = this.follow/c.kickFollow;
    p[8] = p[2]-f*(r*.86 + gait*r*.44);
    p[9] = p[3]+r*(.94 + gait*.18);
    p[12] = p[2]+f*(r*.95+gait*r*.48-wind*r*.45);
    p[13] = p[3]+r*(.69-gait*.25-swing*.53);
    bendJoint(p,6,2,8,r*.91,-f);
    bendJoint(p,10,2,12,r*.91,-f);
    const tuck = this.grounded ? 0 : r*.32;
    p[16] = this.x - f*(r*.67+gait*a.stride);
    p[17] = base - Math.max(0,-gait)*r*.37 - tuck;
    p[20] = this.x + f*(r*.67+gait*a.stride - wind*r) + this.aimX*a.kickReach*swing;
    p[21] = base - Math.max(0,gait)*r*.37 - tuck - wind*r*.58 - swing*r*.78 + Math.min(0,this.aimY)*r*swing;
    bendJoint(p,14,4,16,r*.88,f);
    bendJoint(p,18,4,20,r*.88,f);
  }

  syncPose(dt) {
    if (this.flexPose && (this.flexPoseAge += dt) >= this.flexPose.duration) this.flexPose = null;
    if (this.flexExit && (this.flexExitTime -= dt) <= 0) this.flexExit = null;
    if (this.flexPopupTime > 0) this.flexPopupTime = Math.max(0,this.flexPopupTime-dt);
    if (this.frozen > 0) return;
    const radius = this.radius, height = radius+this.halfSegment;
    this.x = clamp(this.x,radius,CFG.W-radius);
    this.y = Math.min(this.y,CFG.floor-height);
    if (this.state === 'ragdoll') {
      this.impact = Math.max(0, this.impact - dt / CFG.dollArt.impactTime);
      this.doll.move(this.x-this.anchorX, this.y-this.anchorY, this.vx-this.anchorVx, this.vy-this.anchorVy, dt);
      this.pose.set(this.doll.points);
      this.recordAnchor();
      return;
    }
    const a = CFG.pose;
    this.leanV += ((this.vx/CFG.player.speed*a.lean-this.lean)*a.spring-this.leanV*a.damping)*dt;
    this.lean += this.leanV*dt;
    this.headV += ((-this.lean*.5-this.head)*a.headSpring-this.headV*a.headDamping)*dt;
    this.head += this.headV*dt;
    this.squashV += (-this.squash*a.spring-this.squashV*a.damping)*dt;
    this.squash += this.squashV*dt;
    this.makePose();
    if (this.state === 'recover') {
      const t = Math.min(1, this.blendTime / CFG.ragdoll.blendTime);
      const blend = t*t*(3-2*t);
      for (let i = 0; i < this.pose.length; i++) {
        this.pose[i] = this.doll.points[i] + (this.target[i]-this.doll.points[i])*blend;
      }
      this.blendTime += dt;
      if (t >= 1) {
        this.state = 'active';
        this.immunity = CFG.ragdoll.immunityTime;
      }
    } else {
      this.pose.set(this.target);
    }
  }
}
