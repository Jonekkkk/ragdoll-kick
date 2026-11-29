'use strict';
class Physics {
  static contact(ball,nx,ny,depth,restitution,movingX=0,movingY=0,friction=CFG.ball.friction) {
    ball.x += nx*depth;
    ball.y += ny*depth;
    const vx = ball.vx-movingX, vy = ball.vy-movingY;
    const normal = vx*nx+vy*ny;
    if (normal >= 0) return 0;
    const b = CFG.ball;
    const impulse = -normal*(1+(-normal < b.settle ? 0 : restitution));
    const slip = vx*(-ny)+vy*nx-ball.spin*b.radius;
    const tangent = clamp(-slip*b.spinGrip,-impulse*friction,impulse*friction);
    ball.vx += nx*impulse-ny*tangent;
    ball.vy += ny*impulse+nx*tangent;
    ball.spin -= tangent/b.radius;
    ball.bounceSpeed = Math.max(ball.bounceSpeed,-normal);
    return -normal;
  }
  static frame(ball,side) {
    // The bottom of the side wall meets the round face of the crossbar. Its underside
    // continues to the back net, leaving a clear opening below the frame.
    const sign = side === 0 ? 1 : -1;
    const line = side === 0 ? CFG.goalDepth : CFG.W-CFG.goalDepth;
    const height = CFG.floor-CFG.goalHeight;
    const dx = (ball.x-line)*sign, dy = ball.y-height;
    const r = CFG.ball.radius+CFG.post;
    const wallBounce = CFG.ball.wallBounce ?? CFG.ball.bounce;
    // The back upright is a solid vertical post inside the goal pocket.
    if (dx < -CFG.goalDepth+CFG.rearPost+r && dy >= 0) {
      Physics.contact(ball,sign,0,r-(dx+CFG.goalDepth-CFG.rearPost),wallBounce);
    }
    if (dx >= r || dy >= r) return;
    if (dy <= 0) Physics.contact(ball,sign,0,r-dx,wallBounce);
    else if (dx <= 0) Physics.contact(ball,0,1,r-dy,CFG.ball.bounce);
    else {
      const d = Math.hypot(dx,dy);
      if (d < r) Physics.contact(ball,sign*dx/d,dy/d,r-d,CFG.ball.bounce);
    }
  }
  static players(a,b,moveA,moveB,dt) {
    const dx = b.x-a.x, vertical = b.y-a.y;
    const dy = Math.sign(vertical)*Math.max(0,Math.abs(vertical)-a.halfSegment-b.halfSegment);
    const reach = a.radius+b.radius;
    const d = Math.hypot(dx,dy);
    const shove = CFG.shove;
    const onGround = d <= reach+shove.slack && a.grounded && b.grounded;
    const pushesA = onGround && b.frozen <= 0 && moveB*dx < 0;
    const pushesB = onGround && a.frozen <= 0 && moveA*dx > 0;
    a.shoveTime = pushesA ? a.shoveTime+dt : 0;
    b.shoveTime = pushesB ? b.shoveTime+dt : 0;
    if (d >= reach || (a.frozen > 0 && b.frozen > 0)) return false;
    const nx = d ? dx/d : (a.side===0 ? 1 : -1), ny = d ? dy/d : 0;
    const depth = reach-d;
    const holdsA = pushesA && (a.brace > 0 || a.shoveTime >= shove.onset);
    const holdsB = pushesB && (b.brace > 0 || b.shoveTime >= shove.onset);
    const shareA = a.frozen > 0 ? 0 : b.frozen > 0 ? 1 :
      holdsA === holdsB ? .5 : holdsA ? 0 : 1;
    const shareB = 1-shareA;
    a.x -= nx*depth*shareA; a.y -= ny*depth*shareA;
    b.x += nx*depth*shareB; b.y += ny*depth*shareB;
    const speed = (a.vx-b.vx)*nx+(a.vy-b.vy)*ny;
    if (speed > 0) {
      const impactA = a.vx*nx+a.vy*ny, impactB = -b.vx*nx-b.vy*ny;
      const impulse = speed*CFG.ball.tackleShare;
      a.vx-=nx*impulse*2*shareA; a.vy-=ny*impulse*2*shareA;
      b.vx+=nx*impulse*2*shareB; b.vy+=ny*impulse*2*shareB;
      if (speed > CFG.ball.tackleSpeed) {
        if (impactA >= impactB) b.hit(speed,Math.sign(nx)||1);
        else a.hit(speed,-Math.sign(nx)||-1);
      }
    }
    if (holdsA) Physics.limitShove(a,-nx,moveA);
    if (holdsB) Physics.limitShove(b,nx,moveB);
    if (a.shoveTime >= shove.hold || b.shoveTime >= shove.hold) {
      // Most of a one-sided separation goes back into the player applying pressure.
      if (a.frozen <= 0) a.vx = -nx*(holdsA && !holdsB ? 0 : shove.separation);
      if (b.frozen <= 0) b.vx = nx*(holdsB && !holdsA ? 0 : shove.separation);
      if (holdsA) { a.brace = shove.braceTime; a.shoved = -Math.sign(nx); }
      if (holdsB) { b.brace = shove.braceTime; b.shoved = Math.sign(nx); }
      a.shoveTime = b.shoveTime = 0;
    }
    return true;
  }
  static limitShove(player,direction,move) {
    const voluntary = Math.max(0,move*CFG.player.speed*direction);
    const speed = player.vx*direction;
    if (speed > voluntary) player.shoved = direction;
    const limit = voluntary + (player.brace > 0 ? 0 : CFG.shove.pushSpeed);
    if (speed > limit) player.vx = direction*limit;
  }
  static ballFits(x,y) {
    const r = CFG.ball.radius;
    return y <= CFG.floor-r && Math.min(x,CFG.W-x) >= Physics.arenaEdge(y);
  }
  static arenaEdge(y) {
    const dy = Math.max(0,y-(CFG.floor-CFG.goalHeight)), post = CFG.ball.radius+CFG.post;
    return dy >= post ? CFG.rearPost+post : CFG.goalDepth+Math.sqrt(post*post-dy*dy);
  }
  static capsuleEdge(p,line,dir,r,vertical) {
    const offset = vertical ? Math.abs(line-p.x) : Math.max(0,Math.abs(line-p.y)-p.halfSegment);
    const reach = r+p.radius;
    if (offset >= reach) return -dir*Infinity;
    const center = vertical ? p.y : p.x, segment = vertical ? p.halfSegment : 0;
    return center+dir*(segment+Math.sqrt(reach*reach-offset*offset));
  }
  static forecastVerticalExit(ball,p,x) {
    const r = CFG.ball.radius;
    const above = Physics.capsuleEdge(p,x,-1,r,true);
    const below = Physics.capsuleEdge(p,x,1,r,true);
    const up = Number.isFinite(above) && Physics.ballFits(x,above);
    const down = Number.isFinite(below) && Physics.ballFits(x,below);
    if (!up && !down) return false;
    ball.x = x;
    ball.y = up && (!down || ball.y-above <= below-ball.y) ? above : below;
    return true;
  }
  static separateForecastGroundBall(ball,p,side,pushing) {
    const r = CFG.ball.radius;
    const limit = CFG.goalDepth-r+CFG.ball.pushGoalBuffer;
    const left = pushing ? Math.min(ball.x,limit) : -Infinity;
    const right = pushing ? Math.max(ball.x,CFG.W-limit) : Infinity;
    const y = ball.y;
    // Keep the single-body forecast's floor and scoring-buffer behavior.
    for (let i=0; i<2; i++) {
      const dir = i===0 ? side : -side;
      const x = Physics.capsuleEdge(p,y,dir,r,false);
      if (x >= left && x <= right && Physics.ballFits(x,y)) {
        ball.x = x;
        return dir;
      }
    }
    return side;
  }
  static separateForecastBall(ball,p,nx,ny,depth,pushing) {
    const cfg = CFG.ball, r = cfg.radius, reach = r+p.radius;
    const floor = CFG.floor-r;
    const y = Math.min(floor,ball.y+ny*depth);
    const offset = Math.max(0,Math.abs(y-p.y)-p.halfSegment);
    const side = Math.sign(nx) || p.facing;
    const x = y === ball.y+ny*depth ? ball.x+nx*depth :
      offset < reach ? p.x+side*Math.max(Math.abs(ball.x-p.x),Math.sqrt(reach*reach-offset*offset)) : ball.x;
    // Positional correction cannot carry a run into the scoring pocket.
    const edge = CFG.goalDepth-r+cfg.pushGoalBuffer;
    const left = pushing ? Math.min(ball.x,edge) : -Infinity;
    const right = pushing ? Math.max(ball.x,CFG.W-edge) : Infinity;
    const overLimit = y > CFG.floor-CFG.goalHeight && (x < left || x > right);
    if (!overLimit && Physics.ballFits(x,y)) {
      ball.x = x;
      ball.y = y;
      return;
    }
    if (Physics.forecastVerticalExit(ball,p,ball.x)) return;
    // A low crossbar can close the vertical route. Clear the nearer legal
    // side of the capsules at the ball's height within the goal pocket.
    const barHeight = CFG.floor-CFG.goalHeight;
    const inPocket = Math.min(ball.x,CFG.W-ball.x) <= CFG.goalDepth && ball.y > barHeight;
    const level = clamp(ball.y,inPocket ? barHeight+r+CFG.post : -Infinity,floor);
    const lo = Physics.capsuleEdge(p,level,-1,r,false);
    const hi = Physics.capsuleEdge(p,level,1,r,false);
    const canLeft = lo >= left && Physics.ballFits(lo,level);
    const canRight = hi <= right && Physics.ballFits(hi,level);
    if (canLeft || canRight) {
      ball.x = canLeft && (!canRight || ball.x-lo <= hi-ball.x) ? lo : hi;
      ball.y = level;
    } else if (!overLimit) {
      ball.x = x;
      ball.y = y;
    }
  }
  static forecastPlayer(ball,p) {
    if (ball.kicker === p) return;
    const cy = clamp(ball.y,p.y-p.halfSegment,p.y+p.halfSegment);
    const dx = ball.x-p.x, dy = ball.y-cy;
    const r = p.radius+CFG.ball.radius;
    if (Math.abs(dx)>=r || Math.abs(dy)>=r) return;
    const d = Math.hypot(dx,dy);
    if (d >= r) return;
    const cfg = CFG.ball;
    const groundContact = ball.y >= CFG.floor-cfg.radius-cfg.groundContactHeight &&
      p.y >= CFG.floor-p.radius-p.halfSegment && ball.y >= p.y;
    const nx = groundContact ? Math.sign(dx) || Math.sign(p.vx) || p.facing : d ? dx/d : p.facing;
    const ny = groundContact || !d ? 0 : dy/d;
    const pushing = p.frozen <= 0 && p.vx*nx+p.vy*ny > 0;
    const separation = groundContact ? Physics.separateForecastGroundBall(ball,p,nx,pushing) : nx;
    if (!groundContact) Physics.separateForecastBall(ball,p,nx,ny,r-d,pushing);
    return Physics.bodyContact(ball,p,separation,ny,groundContact,nx);
  }
  static bodyContact(ball,p,nx,ny,groundContact,bodyX=nx) {
    const cfg = CFG.ball;
    const bodyNormal = p.vx*bodyX+p.vy*ny;
    const ballNormal = ball.vx*bodyX+ball.vy*ny;
    // Limit propulsion from moving bodies. An incoming shot can still rebound off a player.
    const pushing = p.frozen <= 0 && bodyNormal > 0;
    const margin = bodyX < 0 ? ball.x-CFG.goalDepth+cfg.radius : CFG.W-CFG.goalDepth+cfg.radius-ball.x;
    const taper = clamp((margin-cfg.pushGoalBuffer)/cfg.pushGoalTaper,0,1);
    // Capsules keep their existing velocity. A heavier ball gets less speed from a body nudge.
    const push = cfg.bodyPushSpeed*(ball.bodyPushWait > 0 ? cfg.repeatPushScale : 1)*taper/(cfg.mass ?? 1);
    const rebound = pushing && ballNormal < 0;
    const restitution = rebound ? cfg.runningBounce : cfg.playerBounce;
    const surfaceSpeed = rebound ? 0 : pushing ? push : cfg.bodyPushSpeed;
    const factor = Math.min(1,surfaceSpeed/((1+restitution)*(Math.hypot(p.vx,p.vy)||1)));
    const limit = Math.hypot(ball.vx,ball.vy);
    const liftLimit = Math.min(ball.vy,-cfg.groundNudgeLift);
    const contactSpeed = Physics.contact(ball,nx,ny,0,restitution,p.vx*factor,p.vy*factor);
    if (groundContact && pushing) ball.vy = Math.max(liftLimit,ball.vy);
    if (pushing && ballNormal >= 0 && contactSpeed > 0) {
      const outgoing = Math.hypot(ball.vx,ball.vy);
      const cap = Math.max(limit,push);
      if (outgoing > cap) {
        ball.vx *= cap/outgoing;
        ball.vy *= cap/outgoing;
      }
      ball.bodyPushWait = cfg.bodyPushInterval;
    }
    return contactSpeed;
  }
  static scoringSide(ball) {
    if (ball.y > CFG.floor-CFG.goalHeight) {
      if (ball.x+CFG.ball.radius < CFG.goalDepth) return 1;
      if (ball.x-CFG.ball.radius > CFG.W-CFG.goalDepth) return 0;
    }
    return -1;
  }
  static kickContact(ball, a, b) {
    // Let the strike exit its starting overlap, including a pull aimed across the body.
    if (ball.kicker && ball.capsuleDistance(ball.kicker) > (ball.kicker.radius+CFG.ball.radius)**2) ball.kicker = null;
    const da = a.strike ? ball.capsuleDistance(a) : Infinity;
    const db = b?.strike ? ball.capsuleDistance(b) : Infinity;
    const hitA = da <= (a.radius+CFG.ball.radius)**2;
    const hitB = b && db <= (b.radius+CFG.ball.radius)**2;
    if (!hitA && !hitB) return;
    // At simultaneous contact the closer capsule wins; split exact ties by the ball's approach.
    if (hitA && hitB) ball.kick(da === db ? (ball.vx >= 0 ? b : a) : (da < db ? a : b));
    else ball.kick(hitA ? a : b);
  }
  static step(ball,players,dt,forecastBody=null) {
    const b = CFG.ball, r = b.radius;
    ball.bounceSpeed = ball.kickSpeed = 0;
    if (players || forecastBody) {
      ball.bodyPushWait = Math.max(0,ball.bodyPushWait-dt);
      if (players) Physics.kickContact(ball,players[0],players[1]);
    }
    ball.vy = Math.max(-b.maxUpSpeed,ball.vy+b.gravity*dt);
    const speed = Math.hypot(ball.vx,ball.vy);
    const maxSpeed = ball.flame > 0 ? CFG.powers.rocketMaxSpeed : b.maxSpeed;
    const factor = Math.exp(-b.airDrag*dt)*Math.min(1,maxSpeed/(speed||1));
    ball.vx *= factor; ball.vy *= factor;
    const second = players?.[1];
    const rocketReady = players && (players[0].strike && players[0].rocket || second?.strike && second.rocket);
    const travelSpeed = rocketReady ? CFG.powers.rocketMaxSpeed : Math.min(speed,maxSpeed);
    const steps = Math.max(1,Math.ceil(travelSpeed*dt/CFG.travel));
    const sweepTravel = players && (players[0].strike || second?.strike) ? Math.max(travelSpeed,maxSpeed) : travelSpeed;
    if (players && ball.contacts.begin(ball,players,dt,sweepTravel*dt)) {
      return ball.contacts.step(ball,players,dt,steps);
    }
    const sub = dt/steps;
    let landed = false;
    for (let i=0;i<steps;i++) {
      ball.x+=ball.vx*sub; ball.y+=ball.vy*sub;
      // Resolve the frame first so its correction cannot put the ball back
      // inside a capsule after that capsule has already been checked.
      Physics.frame(ball,0); Physics.frame(ball,1);
      if (ball.x<r) Physics.contact(ball,1,0,r-ball.x,b.wallBounce ?? b.bounce);
      if (ball.x>CFG.W-r) Physics.contact(ball,-1,0,ball.x-CFG.W+r,b.wallBounce ?? b.bounce);
      if (players || forecastBody) ball.y = Math.min(ball.y,CFG.floor-r);
      if (forecastBody) {
        if (ball.kicker && ball.capsuleDistance(forecastBody) > (forecastBody.radius+r)**2) ball.kicker = null;
        if (Physics.forecastPlayer(ball,forecastBody) > 0 && !forecastBody.touched) {
          forecastBody.touched = true;
          forecastBody.touchX = ball.x;
          forecastBody.touchY = ball.y;
          forecastBody.touchVx = ball.vx;
          forecastBody.touchVy = ball.vy;
        }
      }
      if (ball.y>=CFG.floor-r) {
        landed = true;
        Physics.contact(ball,0,-1,ball.y-CFG.floor+r,b.bounce,0,0,b.floorFriction);
        const loss = Math.exp(-b.rollingDrag*sub);
        ball.vx*=loss; ball.spin*=loss;
      }
      ball.vy = Math.max(-b.maxUpSpeed,ball.vy);
      ball.angle += ball.spin*sub;
    }
    ball.spin *= Math.exp(-b.spinDrag*dt);
    return landed;
  }
}

// Contact IDs 0–1 are the player capsules. The remaining IDs are the floor,
// near crossbar/wall and back upright. The goal mouth is open to positional
// correction, even where the body impulse tapers to zero.
class BallContacts {
  constructor() {
    this.startX = new Float64Array(2);
    this.startY = new Float64Array(2);
    this.shiftX = new Float64Array(2);
    this.shiftY = new Float64Array(2);
    this.gaps = new Float64Array(5);
    this.normalX = new Float64Array(5);
    this.normalY = new Float64Array(5);
  }

  reset() {
    this.captured = false;
    this.held = this.grace = this.stretch = this.squash = 0;
    this.released = 0;
    this.releaseX = this.releaseY = 0;
    this.apex = -Infinity;
    this.axis = 0;
  }

  capture(players) {
    for (let i=0; i<players.length; i++) {
      this.startX[i] = players[i].x;
      this.startY[i] = players[i].y;
    }
    this.captured = true;
  }

  begin(ball,players,dt,travel) {
    this.stretch = Math.max(0,this.stretch-dt);
    this.grace = Math.max(0,this.grace-dt);
    const pad = CFG.ball.radius+CFG.pinch.correctionStep+travel;
    let nearby = 0;
    for (let i=0; i<players.length; i++) {
      const p = players[i];
      if (!this.captured) {
        this.startX[i] = p.x;
        this.startY[i] = p.y;
      }
      const dx = p.x-this.startX[i], dy = p.y-this.startY[i];
      this.shiftX[i] = dx;
      this.shiftY[i] = dy;
      if (Math.abs(ball.x-p.x) <= pad+p.radius+Math.abs(dx) &&
          Math.abs(ball.y-p.y) <= pad+p.radius+p.halfSegment+Math.abs(dy)) nearby |= 1<<i;
    }
    this.captured = false;
    this.sign = ball.x < CFG.W/2 ? 1 : -1;
    const edge = Math.min(ball.x,CFG.W-ball.x);
    this.mask = nearby;
    if (nearby || ball.y >= CFG.floor-pad) this.mask |= 1<<2;
    if (edge <= CFG.goalDepth+CFG.post+pad) this.mask |= 1<<3 | 1<<4;
    if (!nearby) {
      this.held = this.squash = this.released = 0;
    }
    return this.mask !== 0;
  }

  distance(id,players,x,y,t,r) {
    if (id < 2) {
      const p = players[id];
      const dx = x-(this.startX[id]+this.shiftX[id]*t);
      const centerY = this.startY[id]+this.shiftY[id]*t;
      const dy = y-clamp(y,centerY-p.halfSegment,centerY+p.halfSegment);
      const d = Math.sqrt(dx*dx+dy*dy);
      this.nx = d ? dx/d : p.facing;
      this.ny = d ? dy/d : 0;
      return d-p.radius-r;
    }
    if (id === 2) {
      this.nx = 0;
      this.ny = -1;
      return CFG.floor-r-y;
    }
    const wallX = this.sign > 0 ? x : CFG.W-x;
    this.nx = this.sign;
    this.ny = 0;
    if (id === 4) return wallX-CFG.rearPost-CFG.post-r;
    const dx = wallX-CFG.goalDepth, dy = y-(CFG.floor-CFG.goalHeight);
    if (dx > 0 && dy > 0) {
      const d = Math.sqrt(dx*dx+dy*dy);
      this.nx = this.sign*dx/d;
      this.ny = dy/d;
      return d-CFG.post-r;
    }
    if (dy > dx) {
      this.nx = 0;
      this.ny = 1;
      return dy-CFG.post-r;
    }
    return dx-CFG.post-r;
  }

  // Advance to successive supporting planes of the convex shape. Each advance
  // is conservative, including a grazing hit that uses the iteration budget.
  sweep(id,players,x,y,dx,dy,t,span,r,limit) {
    if (id < 2) {
      dx -= this.shiftX[id]*span;
      dy -= this.shiftY[id]*span;
    }
    const cfg = CFG.pinch;
    let at = 0;
    for (let i=0; i<cfg.sweepIterations; i++) {
      const gap = this.distance(id,players,x+dx*at,y+dy*at,t,r);
      const approach = -(dx*this.nx+dy*this.ny);
      if (approach <= 1e-9) return Infinity;
      if (gap <= cfg.slop) return at;
      at += (gap-cfg.slop)/approach;
      if (at > limit) return Infinity;
    }
    this.distance(id,players,x+dx*at,y+dy*at,t,r);
    return at;
  }

  ground(ball,p) {
    const b = CFG.ball;
    return ball.y >= CFG.floor-b.radius-b.groundContactHeight &&
      p.y >= CFG.floor-p.radius-p.halfSegment-CFG.pinch.slop && ball.y >= p.y;
  }

  inspect(ball,players,t) {
    const r = CFG.ball.radius;
    const gaps = this.gaps;
    for (let id=0; id<2; id++) {
      const p = players[id];
      if (ball.kicker === p || !(this.mask & (1<<id))) {
        gaps[id] = Infinity;
        continue;
      }
      const retiring = this.grace > 0 && (this.released & (1<<id));
      gaps[id] = this.distance(id,players,ball.x,ball.y,t,retiring ? 0 : r);
      const ground = !retiring && this.ground(ball,p);
      this.normalX[id] = ground ? Math.sign(this.nx) || Math.sign(p.vx) || p.facing : this.nx;
      this.normalY[id] = ground ? 0 : this.ny;
    }
    for (let id=2; id<gaps.length; id++) {
      gaps[id] = (this.mask & (1<<id)) ?
        this.distance(id,players,ball.x,ball.y,t,r) : Infinity;
      this.normalX[id] = this.nx;
      this.normalY[id] = this.ny;
    }
  }

  findPinch() {
    const cfg = CFG.pinch, gaps = this.gaps;
    let depth = cfg.squeezeDepth;
    this.pairA = this.pairB = -1;
    for (let i=0; i<2; i++) {
      if (gaps[i] > cfg.slop) continue;
      for (let j=i+1; j<gaps.length; j++) {
        if (gaps[j] > cfg.slop || (this.released & (1<<i | 1<<j))) continue;
        const dot = this.normalX[i]*this.normalX[j]+this.normalY[i]*this.normalY[j];
        const squeeze = -gaps[i]-gaps[j];
        if (dot < cfg.opposition && squeeze > depth) {
          this.pairA = i;
          this.pairB = j;
          depth = squeeze;
        }
      }
    }
    return depth;
  }

  // Position correction uses a shared travel budget and clips each candidate
  // against every capsule and solid along the whole path.
  correct(ball,players,budget) {
    const cfg = CFG.pinch;
    for (let step=0; step<cfg.iterations && budget>cfg.slop; step++) {
      this.inspect(ball,players,1);
      let primary = -1, depth = cfg.slop;
      for (let id=0; id<this.gaps.length; id++) {
        if (-this.gaps[id] > depth) {
          primary = id;
          depth = -this.gaps[id];
        }
      }
      if (primary < 0) break;
      const nx = this.normalX[primary], ny = this.normalY[primary];
      const ground = primary < 2 && this.ground(ball,players[primary]);
      this.bestTravel = this.bestGain = 0;
      if (ground) {
        const p = players[primary];
        const side = Math.sign(nx) || p.facing;
        const edge = Physics.capsuleEdge(p,ball.y,side,CFG.ball.radius,false);
        this.offer(ball,players,primary,side,0,(edge-ball.x)*side,1,budget);
      } else {
        this.offer(ball,players,primary,nx,ny,depth,1,budget);
        for (let id=0; id<this.gaps.length; id++) {
          if (id === primary || this.gaps[id] >= budget) continue;
          const tx = -this.normalY[id], ty = this.normalX[id];
          const gain = nx*tx+ny*ty;
          const dir = Math.sign(gain);
          if (dir) this.offer(ball,players,primary,tx*dir,ty*dir,depth,Math.abs(gain),budget);
        }
      }
      if (this.bestTravel <= cfg.slop) break;
      ball.x += this.bestX*this.bestTravel;
      ball.y += this.bestY*this.bestTravel;
      budget -= this.bestTravel;
    }
  }

  centerPinch(ball,players,a,b,nx,ny,budget) {
    // Move the compressed ball with the center of the closing gap. The ball
    // may share its skin with both players, but its center stays out of them.
    const cfg = CFG.pinch;
    const shift = (this.gaps[b]-this.gaps[a])*.5;
    let dx = nx*shift, dy = ny*shift;
    if (b < 2 && this.ground(ball,players[a]) && this.ground(ball,players[b])) dy = 0;
    for (let id=2; id<5; id++) {
      const wx = this.normalX[id], wy = this.normalY[id];
      const inward = dx*wx+dy*wy;
      if (this.gaps[id] <= cfg.slop && inward < 0) {
        dx -= inward*wx;
        dy -= inward*wy;
      }
    }
    const distance = Math.sqrt(dx*dx+dy*dy);
    if (distance <= cfg.slop) return;
    let length = Math.min(budget,distance);
    nx = dx/distance;
    ny = dy/distance;
    for (let id=0; id<this.gaps.length && length>cfg.slop; id++) {
      if (this.gaps[id] >= length) continue;
      const r = id < 2 ? -2*cfg.slop : CFG.ball.radius;
      const hit = this.sweep(id,players,ball.x,ball.y,nx*length,ny*length,1,0,r,1);
      if (hit < 1) length *= hit;
    }
    ball.x += nx*length;
    ball.y += ny*length;
  }

  offer(ball,players,primary,nx,ny,depth,gain,budget) {
    let length = Math.min(budget,(depth+CFG.pinch.slop)/Math.max(gain,CFG.pinch.slop));
    if (ny < 0 && this.released && !ball.kickSpeed) length = Math.min(length,(ball.y-this.apex)/-ny);
    for (let id=0; id<this.gaps.length && length>CFG.pinch.slop; id++) {
      if (id === primary || this.gaps[id] >= length) continue;
      const core = id < 2 && this.grace > 0 && (this.released & (1<<id));
      const hit = this.sweep(id,players,ball.x,ball.y,nx*length,ny*length,1,0,core ? 0 : CFG.ball.radius,1);
      if (hit < 1) length *= hit;
    }
    if (length*gain <= this.bestGain) return;
    this.bestTravel = length;
    this.bestGain = length*gain;
    this.bestX = nx;
    this.bestY = ny;
  }

  pop(ball,players,a,b,nx,ny,dt) {
    const cfg = CFG.pinch, r = CFG.ball.radius;
    const headA = players[a].y-players[a].halfSegment-players[a].radius;
    const headB = b < 2 ? players[b].y-players[b].halfSegment-players[b].radius : headA;
    const apex = Math.min(ball.y,Math.min(headA,headB)-cfg.headClearance+r);
    const rise = ball.y-apex;
    const upSpeed = Math.sqrt(2*CFG.ball.gravity*rise);
    const goalward = Math.min(ball.x,CFG.W-ball.x) < CFG.goalDepth+r+cfg.probe;
    let best = -Infinity, vx = 0, vy = 0;
    // Compare both tangents of the squeeze and the cardinal exits. A small
    // bias in the tangent gives a free vertical gap a little sideways motion.
    for (let i=0; i<8; i++) {
      const side = i%2 ? -1 : 1;
      const x = i<4 ? -ny*side+(i<2 ? nx*cfg.sideBias : 0) : i<6 ? 0 : side;
      const y = i<4 ? nx*side+(i<2 ? ny*cfg.sideBias : 0) : i<6 ? side : 0;
      if (goalward && x*this.sign < 0) continue;
      const length = Math.sqrt(x*x+y*y);
      const sx = x/length*cfg.popSpeed;
      const sy = Math.max(y/length*cfg.popSpeed,-upSpeed);
      const dx = sx/cfg.popSpeed*cfg.probe, dy = sy/cfg.popSpeed*cfg.probe;
      if (dx === 0 && dy === 0) continue;
      let room = 1;
      for (let id=0; id<this.gaps.length; id++) {
        if (this.gaps[id] === Infinity) continue;
        const core = id < 2 && (id === a || id === b);
        const hit = this.sweep(id,players,ball.x,ball.y,dx,dy,1,0,core ? -2*cfg.slop : r,room);
        if (hit < room) room = hit;
      }
      if (room < 1) continue;
      let clearance = r;
      for (let pair=0; pair<2; pair++) {
        const id = pair ? b : a;
        const gain = this.distance(id,players,ball.x+dx,ball.y+dy,1,r)-this.gaps[id];
        clearance = Math.min(clearance,gain);
      }
      const value = Math.sqrt(dx*dx+dy*dy)/cfg.probe-dy/cfg.probe*cfg.upBias+clearance/r;
      if (value > best) {
        best = value;
        vx = sx;
        vy = sy;
      }
    }
    if (best === -Infinity) return false;
    ball.vx = vx;
    ball.vy = vy;
    ball.spin = vx/r;
    this.released = (1<<a | 1<<b) & 3;
    this.grace = cfg.grace+dt;
    this.stretch = cfg.stretchTime;
    this.releaseX = vx;
    this.releaseY = vy;
    this.apex = apex;
    this.axis = Math.atan2(vy,vx);
    this.held = this.squash = 0;
    return true;
  }

  settle(ball,players,dt) {
    const cfg = CFG.pinch;
    this.inspect(ball,players,1);
    const pressure = this.findPinch(), a = this.pairA, b = this.pairB;
    const budget = Math.min(cfg.correctionStep,cfg.correctionRate*dt);
    if (a < 0 || ball.kickSpeed > 0) {
      this.held = this.squash = 0;
      this.correct(ball,players,budget);
      return;
    }
    this.held += dt;
    const nx = this.normalX[a]-this.normalX[b], ny = this.normalY[a]-this.normalY[b];
    const length = Math.sqrt(nx*nx+ny*ny);
    this.centerPinch(ball,players,a,b,nx/length,ny/length,budget);
    this.axis = Math.atan2(ny,nx);
    this.squash = cfg.squash*clamp(pressure/cfg.pressure,0,1);
    const va = this.shiftY[a]/dt, vb = b < 2 ? this.shiftY[b]/dt : 0;
    const impact = Math.max(va*this.normalY[a],vb*this.normalY[b]);
    if (this.held >= cfg.holdTime || pressure >= cfg.pressure ||
        impact >= cfg.impactSpeed) {
      // A release probe needs every capsule present, including in solo training.
      this.mask |= (1<<players.length)-1;
      if (Math.min(ball.x,CFG.W-ball.x) <= CFG.goalDepth+CFG.post+CFG.ball.radius+cfg.probe) {
        this.mask |= 1<<3 | 1<<4;
      }
      this.inspect(ball,players,1);
      if (this.pop(ball,players,a,b,nx/length,ny/length,dt)) return;
    }
    const damping = Math.exp(-cfg.damping*dt);
    ball.vx *= damping;
    ball.vy *= damping;
    ball.spin *= damping;
  }

  step(ball,players,dt,steps) {
    const b = CFG.ball, cfg = CFG.pinch, sub = dt/steps;
    const nearPlayers = this.mask & 3;
    let landed = false;
    for (let i=0; i<steps; i++) {
      let t = i/steps, span = 1/steps, used = 0;
      for (let pass=0; pass<cfg.iterations && span>0; pass++) {
        if (this.released && !ball.kickSpeed && ball.vy < 0) {
          const height = Math.max(0,ball.y-this.apex);
          ball.vy = Math.max(ball.vy,-Math.sqrt(2*b.gravity*height),-height/(dt*span));
        }
        const dx = ball.vx*dt*span, dy = ball.vy*dt*span;
        let hit = -1, at = 1, nx = 0, ny = 0, core = false;
        for (let id=0; id<5; id++) {
          if (!(this.mask & (1<<id)) || (id<2 && ball.kicker === players[id])) continue;
          const inner = id < 2 && ((used & (1<<id)) || (this.grace > 0 && (this.released & (1<<id))));
          const next = this.sweep(id,players,ball.x,ball.y,dx,dy,t,span,inner ? -2*cfg.slop : b.radius,at);
          if (next >= at) continue;
          hit = id;
          at = next;
          nx = this.nx;
          ny = this.ny;
          core = inner;
        }
        ball.x += dx*at;
        ball.y += dy*at;
        t += span*at;
        span *= 1-at;
        const kicked = ball.kickSpeed;
        if (nearPlayers) Physics.kickContact(ball,players[0],players[1]);
        if (hit < 0) break;
        if (hit < 2) {
          const p = players[hit];
          if (ball.kicker === p) continue;
          if (!core && p.strike && ball.kickSpeed === kicked) {
            ball.kick(p);
            continue;
          }
          if (core) {
            if (!this.grace || !(this.released & (1<<hit))) break;
            const surface = (this.shiftX[hit]*nx+this.shiftY[hit]*ny)/dt;
            if (Math.abs(surface) >= cfg.popSpeed) break;
            const tangent = ball.vy*nx-ball.vx*ny;
            const limit = Math.sqrt(cfg.popSpeed*cfg.popSpeed-surface*surface);
            const slide = clamp(tangent,-limit,limit);
            ball.vx = surface*nx-slide*ny;
            ball.vy = surface*ny+slide*nx;
            continue;
          }
          const ground = this.ground(ball,p);
          Physics.bodyContact(ball,p,ground ? Math.sign(nx) || p.facing : nx,ground ? 0 : ny,ground);
          used |= 1<<hit;
        } else {
          const wall = hit === 4 || hit === 3 && ny === 0;
          Physics.contact(ball,nx,ny,0,wall ? b.wallBounce ?? b.bounce : b.bounce,0,0,
            hit === 2 ? b.floorFriction : undefined);
          if (hit === 2) landed = true;
        }
      }
      if (ball.y >= CFG.floor-b.radius-cfg.slop*2) {
        landed = true;
        const loss = Math.exp(-b.rollingDrag*sub);
        ball.vx *= loss;
        ball.spin *= loss;
      }
      ball.vy = Math.max(-b.maxUpSpeed,ball.vy);
      ball.angle += ball.spin*sub;
    }
    if (!this.grace && this.released) {
      const movingOut = ball.vx*this.releaseX+ball.vy*this.releaseY > 0;
      for (let id=0; id<2; id++) {
        if ((this.released & (1<<id)) && (!movingOut ||
            this.distance(id,players,ball.x,ball.y,1,b.radius) > cfg.slop)) this.released &= ~(1<<id);
      }
    }
    if (nearPlayers) this.settle(ball,players,dt);
    else if (ball.y>CFG.floor-b.radius ||
        ((this.mask & (1<<3)) && !Physics.ballFits(ball.x,ball.y))) {
      this.correct(ball,players,Math.min(cfg.correctionStep,cfg.correctionRate*dt));
    }
    ball.spin *= Math.exp(-b.spinDrag*dt);
    return landed;
  }
}
