'use strict';

function newCommand() {
  return {move:0,aimX:0,aimY:0,power:1,jump:false,crossJump:0,kick:false,pulled:false};
}

function availableBotTier(tier,hackerUnlocked) {
  return tier === 'Hacker' && !hackerUnlocked ? 'Legend' : tier;
}

function copyBall(out,b) {
  out.x = b.x; out.y = b.y;
  out.vx = b.vx; out.vy = b.vy;
  out.spin = b.spin; out.flame = b.flame;
  out.angle = 0; out.kicker = null;
  out.bodyPushWait = b.bodyPushWait;
}

function newForecastBall() {
  return Object.assign(new Ball(),{goal:-1,landX:0,landTime:Infinity,ticks:0,time:0});
}

const HACKER_FLEXES = [
  {id:'bicycle', name:'Bicycle', label:'BICYCLE!', cue:680, duration:.76, exitTime:.11, rotation:-2*Math.PI,
    setup:[590,3,256,10,165,348,0],
    trigger(bot,p,b,foe,cfg) {
      const ahead = (b.x-p.x)*bot.sign;
      const reach = p.radius+CFG.ball.radius;
      const flank = bot.flexSafe ? reach+CFG.bots.kickLead : p.grounded ? p.radius : reach+CFG.bots.kickTolerance;
      return ahead <= flank && ahead >= -reach &&
        b.y < p.y-(p.grounded ? p.halfSegment+(bot.flexSafe ? 0 : p.radius) : 0) &&
        (!p.grounded || bot.jumpWait <= 0 && bot.canJump(p));
    }},
  {id:'juggle', name:'Juggle', label:'JUGGLE', cue:780, duration:.32, exitTime:.11, rotation:-.16,
    setup:[513,1,287,-2,358,240,0],
    trigger(bot,p,b,foe,cfg) {
      return p.grounded && b.vy >= cfg.headerSpeed*4 && b.y < p.y-p.halfSegment &&
        Math.abs(b.x-p.x) <= p.radius && Math.abs(b.vx-p.vx) < cfg.headerSpeed*2 &&
        bot.juggleSpace(p,foe,cfg);
    }},
  {id:'rainbow', name:'Rainbow', label:'RAINBOW!', cue:950, duration:.52, exitTime:.11, rotation:.37,
    setup:[475,25,334,0,0,640,-160,318,2],
    trigger(bot,p,b,foe,cfg) {
      const gap = (foe.x-b.x)*bot.sign;
      const minGap = (bot.flexSafe ? 0 : p.radius)+foe.radius+CFG.ball.radius;
      return CFG.bots.anticipationEnabled && gap > minGap &&
        gap < cfg.rainbowRange && (foe.vx*bot.sign < -cfg.chargeSpeed || bot.flexSafe && foe.frozen <= 0) &&
        (b.y >= p.y-p.halfSegment-p.radius || bot.flexSafe && !p.grounded &&
          b.capsuleDistance(p) <= (p.radius+CFG.ball.radius+CFG.bots.kickLead)**2);
    }},
  {id:'flick', name:'Flick-up', label:'FLICK!', cue:840, duration:.46, exitTime:.11, rotation:-.30,
    setup:[620,30,381,0,0,430,0],
    trigger(bot,p,b,foe,cfg) {
      return bot.canLiftFlex(p,b,foe,cfg);
    }}
];

// Write the horizon result into the scratch ball, optionally retaining positions for interception.
function forecastBall(ball,horizon,stride,path=null,body=null,flameIsCurrent=false,routeTime=horizon,blocker=null,gate=0,extendPath=true) {
  const ai = CFG.bots, dt = CFG.step*stride;
  let goal = Physics.scoringSide(ball);
  ball.landX = ball.x;
  ball.landTime = ball.y >= CFG.floor-CFG.ball.radius && ball.vy >= 0 ? 0 : Infinity;
  ball.ticks = 0;
  ball.time = 0;
  ball.blocked = false;
  ball.blockTime = Infinity;
  const direction = gate < 0 ? -1 : 1;
  const line = gate < 0 ? CFG.W+gate : gate;
  const wall = CFG.goalDepth+CFG.ball.radius+CFG.post+CFG.travel;
  const frameBottom = CFG.floor-CFG.goalHeight+CFG.ball.radius+CFG.post;
  let blockHorizon, blockFloor, blockX, blockY, blockReach;
  if (blocker) {
    blockHorizon = blocker.frozen > 0 ? 0 : ai.bodyForecastTime;
    blockFloor = CFG.floor-blocker.radius-blocker.halfSegment;
    blockX = clamp(blocker.x+blocker.vx*blockHorizon,blocker.radius,CFG.W-blocker.radius);
    blockY = Math.min(blockFloor,blocker.y+blocker.vy*blockHorizon);
    blockReach = (blocker.radius+CFG.ball.radius)**2;
  }
  if (gate) {
    ball.gateY = NaN;
    ball.banked = false;
  }
  if (path) { path[0] = ball.x; path[1] = ball.y; }
  let bounces = 0;
  const limit = path && extendPath ? Math.max(routeTime,ai.landingHorizon) : horizon;
  const horizonTick = Math.ceil(horizon/dt);
  const routeTick = Math.ceil(routeTime/dt);
  const count = Math.ceil(limit/dt);
  let endX,endY,endVx,endVy,endTime,endGoal;
  for (let i=1; i<=count && goal<0 && bounces<ai.maxForecastBounces; i++) {
    const step = Math.min(dt,limit-(i-1)*dt);
    if (i !== 1 || !flameIsCurrent) ball.flame = Math.max(0,ball.flame-step);
    if (body) {
      if (ball.time >= ai.bodyForecastTime) body = null;
      else {
        const c = CFG.player;
        const advance = body.x+body.vx*step;
        body.x = clamp(advance,body.radius,CFG.W-body.radius);
        if (advance !== body.x) body.vx = 0;
        const floor = CFG.floor-body.halfSegment-body.radius;
        body.vy += c.gravity*step;
        body.y = Math.min(floor,body.y+body.vy*step);
        if (body.y === floor) body.vy = 0;
      }
    }
    const x = ball.x, y = ball.y, vx = ball.vx;
    const landed = Physics.step(ball,null,step,body);
    if (gate) {
      if (Number.isNaN(ball.gateY) && (x-line)*direction <= 0 && (ball.x-line)*direction > 0) {
        ball.gateY = y+(ball.y-y)*(line-x)/(ball.x-x);
      }
      if (!ball.banked && ball.y < frameBottom &&
          Math.min(ball.x,CFG.W-ball.x) <= wall && (vx*ball.vx < 0 || ball.bounceSpeed >= CFG.ball.settle && !landed)) {
        ball.banked = true;
      }
    }
    if (blocker && !ball.blocked) {
      // Check the swept shot against the opponent, who still occupies space while frozen.
      const lead = ball.time+CFG.player.kickWindup;
      let bx = blockX, by = blockY;
      if (lead < blockHorizon) {
        bx = clamp(blocker.x+blocker.vx*lead,blocker.radius,CFG.W-blocker.radius);
        by = Math.min(blockFloor,blocker.y+blocker.vy*lead);
      }
      const fraction = clamp((bx-x)/(ball.x-x || 1),0,1);
      const dx = x+(ball.x-x)*fraction-bx;
      const dy = Math.max(0,Math.abs(y+(ball.y-y)*fraction-by)-blocker.halfSegment);
      ball.blocked = dx*dx+dy*dy < blockReach;
      if (ball.blocked) ball.blockTime = lead;
    }
    ball.time += step;
    if (landed && ball.landTime === Infinity) {
      ball.landX = ball.x;
      ball.landTime = ball.time;
    }
    if (ball.bounceSpeed >= CFG.ball.settle) bounces++;
    if (path) { path[i*2] = ball.x; path[i*2+1] = ball.y; }
    ball.ticks = i;
    goal = Physics.scoringSide(ball);
    if (i === horizonTick) {
      endX = ball.x; endY = ball.y;
      endVx = ball.vx; endVy = ball.vy;
      endTime = ball.time; endGoal = goal;
    }
    if (i >= routeTick && ball.landTime < Infinity) break;
  }
  ball.goal = goal;
  if (endTime !== undefined) {
    ball.x = endX; ball.y = endY;
    ball.vx = endVx; ball.vy = endVy;
    ball.time = endTime; ball.goal = endGoal;
  }
}

class Bot {
  constructor(side,difficulty,random,modifier=false) {
    this.side = side;
    this.sign = side ? -1 : 1;
    const tier = difficulty === 'Easy' ? 'Rookie' : difficulty;
    this.tier = Object.hasOwn(CFG.bots,tier) && typeof CFG.bots[tier].reaction === 'number' ? tier : CFG.difficulty;
    this.skill = CFG.bots[this.tier];
    this.wallRecovery = !modifier;
    const twistSkill = modifier && CFG.bots.twistTiers[this.tier];
    if (twistSkill) this.skill = {...this.skill,...twistSkill};
    this.hacker = this.tier === 'Hacker';
    this.kickoffMovement = !modifier && (this.hacker || tier === 'Hard' || tier === 'Legend');
    this.opponentReads = !modifier;
    this.random = random;
    this.flight = newForecastBall();
    this.impact = newForecastBall();
    this.trial = newForecastBall();
    this.crossHorizon = 2*CFG.bots.closeCrossJumpSpeed/CFG.player.gravity+this.skill.reaction+CFG.step;
    this.path = new Float32Array(2*(1+Math.ceil(Math.max(this.skill.horizon,this.crossHorizon,
      CFG.bots.landingHorizon,CFG.bots.powerup.orbLookahead)/CFG.step)));
    this.dangerFlight = newForecastBall();
    this.dangerHorizon = CFG.bots.orbDanger.horizon[this.tier];
    this.dangerPath = new Float32Array(2*(1+Math.ceil(Math.max(this.dangerHorizon,CFG.bots.landingHorizon)/CFG.step)));
    this.strike = {aimX:0,aimY:0,kickPower:0,giant:0,rocket:false,vx:0,vy:0,strike:false};
    this.body = {x:0,y:0,vx:0,vy:0,radius:0,halfSegment:0,facing:0,frozen:0,
      touched:false,touchX:0,touchY:0,touchVx:0,touchVy:0};
    const read = CFG.bots.opponentRead;
    const pathSize = 2*(1+Math.ceil(Math.max(this.skill.horizon,read.returnHorizon)/
      (CFG.step*Math.min(read.stride,CFG.bots.forecastStride,this.skill.shotStride || read.stride))));
    this.shotPath = new Float32Array(pathSize);
    this.returnPath = new Float32Array(pathSize);
    this.readPaths = new Float32Array(pathSize*(read.angles.length+2));
    this.readWeights = new Float32Array(read.angles.length+2);
    this.readTicks = new Uint16Array(read.angles.length+2);
    this.readCoverage = new Float64Array(3);
    this.guardTimes = new Float64Array(3);
    this.guardHeights = new Float64Array(3);
    this.guardWeights = new Float64Array(3);
    this.guardLanes = new Float64Array(3);
    this.guardArrival = new Float64Array(3);
    this.returnBall = newForecastBall();
    this.opponentTouch = {x:0,y:0,vx:0,vy:0,time:0,bodyPushWait:0,flame:0,spin:0};
    this.shotStart = {x:0,y:0,vx:0,vy:0,grounded:true,radius:0,halfSegment:0,jumps:0,frozen:0,state:'active'};
    if (this.hacker && this.wallRecovery) {
      this.flexImpact = newForecastBall();
      this.flexActor = {x:0,y:0,vx:0,vy:0,grounded:false,radius:0,halfSegment:0,jumps:0,
        frozen:0,giant:0,rocket:false,state:'active',facing:this.sign};
      this.flexPick = {move:null,angle:0,pull:0,score:0,normal:0,guard:null,headers:0,jump:false,pop:false,direction:this.sign};
      this.flexSeed = (side+1)*4243;
      this.safeFinishes = 0;
    }
    this.reset();
  }

  projectBody(p,x=p.x,y=p.y,vx=p.vx,vy=p.vy) {
    const body = this.body;
    body.x = x; body.y = y; body.vx = vx; body.vy = vy;
    body.radius = p.radius; body.halfSegment = p.halfSegment;
    body.frozen = p.frozen; body.facing = p.facing;
    body.touched = false;
    return body;
  }

  forecastKick(p,angle,pull,horizon,direction=this.sign,blocker=null,gate=0,checkCounter=false,initial=this.impact) {
    const trial = this.trial, strike = this.strike;
    if (this.hacker) angle = Math.max(this.hackerAimLimit(),angle);
    copyBall(trial,initial);
    strike.aimX = direction*Math.cos(angle);
    strike.aimY = Math.sin(angle);
    strike.kickPower = CFG.kick.minPower+(1-CFG.kick.minPower)*pull;
    const burst = CFG.kick.burstSpeed*strike.kickPower;
    strike.vx = strike.aimX*burst;
    strike.vy = (p.grounded ? 0 : p.vy+CFG.player.gravity*initial.time)+strike.aimY*burst;
    strike.giant = p.giant;
    strike.rocket = p.rocket;
    trial.kick(strike);
    const px = clamp(p.x+p.vx*initial.time+strike.vx*CFG.step,p.radius,CFG.W-p.radius);
    const floor = CFG.floor-p.halfSegment-p.radius;
    const py = Math.min(floor,p.y+(p.vy+CFG.player.gravity*initial.time/2)*initial.time+strike.vy*CFG.step);
    const body = this.projectBody(p,px,py,strike.vx,strike.vy);
    trial.kicker = body;
    const stride = gate ? this.skill.shotStride : CFG.bots.forecastStride;
    this.shotStride = stride;
    if (checkCounter) {
      const start = this.shotStart;
      start.x = px; start.y = py;
      start.vx = clamp(strike.vx,-CFG.player.speed,CFG.player.speed);
      start.vy = strike.vy;
      start.radius = p.radius; start.halfSegment = p.halfSegment;
      start.grounded = py >= floor; start.jumps = p.jumps;
    }
    forecastBall(trial,horizon,stride,checkCounter ? this.shotPath : null,body,true,horizon,blocker,gate,false);
  }

  scoreTouch(ball,b,p,foe,side=this.side) {
    const ai = CFG.bots, sign = side ? -1 : 1;
    if (ball.goal >= 0) return ball.goal === side ? ai.goalReward : -ai.ownGoalCost;
    const space = Math.abs(ball.x-clamp(foe.x+foe.vx*Math.min(ball.time,ai.bodyForecastTime),0,CFG.W));
    const progress = (ball.x-b.x)*sign;
    const goal = side ? CFG.W-CFG.goalDepth : CFG.goalDepth;
    const danger = clamp(1-(ball.x-goal)*sign/ai.dangerRange,0,1);
    const contest = (ball.x-CFG.W/2)*sign < 0 ? clamp(1-space/ai.contestRange,0,1) : 0;
    const keep = clamp(1-Math.abs(ball.x-p.x)/ai.contestRange,0,1);
    const arrival = side === this.side && this.hacker && progress > this.skill.passSpace && !ball.blocked && !danger ?
      clamp((Math.abs(foe.x-ball.x)-Math.abs(p.x-ball.x))/ai.contestRange,0,1) : 0;
    return progress/CFG.W*ai.advanceReward+space/CFG.W*ai.spaceReward+keep*ai.keepReward-
      danger*ai.dangerCost-contest*ai.contestCost+(arrival ? arrival*this.skill.possessionReward : 0);
  }

  // Reach uses the visible capsule, motion, jump count, and powers. Intent and aim are inferred.
  reachAt(p,x,y,time,speed,allowJump=true) {
    if (time < p.frozen) return false;
    const c = CFG.player, floor = CFG.floor-p.radius-p.halfSegment;
    const reach = p.radius+CFG.ball.radius;
    const dx = x-p.x, distance = Math.abs(dx);
    if (distance > speed*time+reach) return false;
    const natural = Math.min(floor,p.y+(p.vy+c.gravity*time/2)*time);
    let top = natural;
    if (allowJump && p.state === 'active') {
      const launch = p.grounded ? c.jumpSpeed : c.airJumpSpeed;
      if (p.grounded || p.jumps < c.maxJumps) {
        const rise = Math.min(time,launch/c.gravity);
        top = Math.min(top,p.y-(launch-c.gravity*rise/2)*rise);
      }
      if (p.grounded && c.maxJumps > 1 && time > c.jumpSpeed/c.gravity) {
        const rise = Math.min(time-c.jumpSpeed/c.gravity,c.airJumpSpeed/c.gravity);
        top = Math.min(top,p.y-c.jumpSpeed**2/(2*c.gravity)-(c.airJumpSpeed-c.gravity*rise/2)*rise);
      }
      if (!p.grounded && natural === floor) {
        const land = (Math.sqrt(p.vy*p.vy+2*c.gravity*Math.max(0,floor-p.y))-p.vy)/c.gravity;
        const rise = Math.min(Math.max(0,time-land),c.jumpSpeed/c.gravity);
        top = Math.min(top,floor-(c.jumpSpeed-c.gravity*rise/2)*rise);
      }
    }
    const dy = Math.max(0,top-y,y-natural)-p.halfSegment;
    if (dy >= reach) return false;
    const velocity = clamp(p.vx*Math.sign(dx),-speed,speed);
    const acceleration = c.acceleration*(p.grounded ? 1 : c.airControl);
    const ramp = Math.min(time,(speed-velocity)/acceleration);
    const run = (velocity+acceleration*ramp/2)*ramp+speed*(time-ramp);
    const slack = dy <= 0 ? reach : Math.sqrt(reach*reach-dy*dy);
    return distance <= Math.max(0,run)+slack;
  }

  findOpponentTouch(path,ticks,step,initial,p,foe,delay,anticipating) {
    const c = CFG.player, read = CFG.bots.opponentRead, sign = this.sign;
    const stride = Math.max(1,Math.round(read.stride*CFG.step/step));
    const swing = foe.windup > 0 ? foe.windup : foe.cooldown+c.kickWindup;
    const speed = c.speed*this.skill.speed;
    const touch = this.opponentTouch;
    let ownFirst = false;
    for (let i=0;i<=ticks;i+=stride) {
      const x = path[2*i], y = path[2*i+1], t = i*step;
      if ((x-(this.side ? CFG.goalDepth : CFG.W-CFG.goalDepth))*sign > CFG.ball.radius) break;
      if (anticipating && !ownFirst && this.reachAt(p,x,y,t,speed,this.jumpWait <= t)) ownFirst = true;
      if (ownFirst && foe.windup <= 0 && foe.grounded) return false;
      if (!this.reachAt(foe,x,y,delay+t,c.speed)) continue;
      touch.x = x; touch.y = y; touch.time = delay+t;
      const next = Math.min(i+stride,ticks), prev = i > 0 ? i-stride : 0;
      const span = (next-prev)*step;
      touch.vx = span > 0 ? (path[2*next]-path[2*prev])/span : initial.vx;
      touch.vy = span > 0 ? (path[2*next+1]-path[2*prev+1])/span : initial.vy;
      touch.spin = initial.spin;
      touch.flame = Math.max(0,initial.flame-t);
      touch.bodyPushWait = Math.max(0,initial.bodyPushWait-t);
      touch.canKick = foe.state === 'active' && foe.frozen <= touch.time &&
        (touch.time+read.touchGrace >= swing || foe.follow > touch.time);
      return true;
    }
    return false;
  }

  // Score the same touch from the other side, then test return lanes against three guard positions.
  evaluateReturns(p,foe,skill,preview,releaseDelay=0,drawPaths=false) {
    const ai = CFG.bots, read = ai.opponentRead, c = CFG.player, sign = this.sign;
    const touch = this.opponentTouch, ball = this.returnBall, path = this.returnPath;
    const goal = this.side ? CFG.W-CFG.goalDepth : CFG.goalDepth;
    const edge = clamp((touch.x-goal)*sign-p.radius-CFG.ball.radius,read.guardDepth/2,CFG.W/2);
    const depth = Math.min(edge,preview ? Math.max(read.guardDepth+read.guardSpread,(p.x-goal)*sign) :
      read.guardDepth+read.guardSpread);
    const step = CFG.step*read.stride, speed = c.speed*this.skill.speed;
    const samples = touch.canKick ? Math.min(read.angles.length,2+Math.floor(skill*3)) : 0;
    const gap = Math.max(CFG.ball.radius,(touch.x-goal)*sign);
    const flight = gap/(CFG.ball.kickImpulse+CFG.kick.burstSpeed*CFG.ball.carry);
    const aimed = samples ? Math.atan2(CFG.floor-ai.closeAimHeight-touch.y-CFG.ball.gravity*flight*flight/2,gap) : 0;
    const guardReach = p.radius+CFG.ball.radius;
    const guardSpan = guardReach+CFG.ball.maxSpeed*step/2;
    const coverage = this.readCoverage;
    const before = Math.max(0,touch.time-releaseDelay);
    coverage.fill(0);
    this.guardWeights.fill(0);
    for (let lane=0;lane<coverage.length;lane++) {
      const x = this.guardLane(goal,edge,depth,lane,p.radius);
      this.guardLanes[lane] = x;
      this.guardArrival[lane] = this.runArrival(p,x,speed,p.radius*.45);
    }
    let total = 0, danger = 0, worst = 0;
    for (let i=0;i<samples+2;i++) {
      copyBall(ball,touch);
      let bias = .26;
      if (i < samples) {
        const strike = this.strike;
        const angle = i === 0 ? clamp(aimed,this.hackerAimLimit(),ai.downAngle) : read.angles[i];
        strike.aimX = -sign*Math.cos(angle);
        strike.aimY = Math.sin(angle);
        strike.kickPower = read.pulls[i];
        strike.vx = strike.aimX*CFG.kick.burstSpeed*strike.kickPower;
        strike.vy = strike.aimY*CFG.kick.burstSpeed*strike.kickPower;
        strike.giant = foe.giant;
        strike.rocket = foe.rocket;
        ball.kick(strike);
        ball.kicker = null;
        bias = (foe.facing === -sign ? 1 : .64)*(foe.windup > 0 ? 1.35 : 1);
      } else if (i === samples) {
        const body = this.projectBody(foe,touch.x+sign*(foe.radius+CFG.ball.radius),touch.y,
          -sign*Math.min(c.speed,Math.max(Math.abs(foe.vx),c.speed*.5)),0);
        const ground = touch.y >= CFG.floor-CFG.ball.radius-CFG.ball.groundContactHeight;
        ball.x = touch.x;
        Physics.bodyContact(ball,body,-sign,0,ground);
        bias = foe.windup > 0 ? .32 : .85;
      }
      forecastBall(ball,read.returnHorizon,read.stride,path,null,true,read.returnHorizon,null,0,false);
      const score = this.scoreTouch(ball,touch,foe,p,1-this.side);
      const weight = bias*(1+skill*clamp(score,0,ai.goalReward));
      total += weight;
      if (drawPaths) {
        const size = path.length;
        this.readWeights[i] = weight;
        this.readTicks[i] = ball.ticks;
        for (let j=0;j<=2*ball.ticks+1;j++) this.readPaths[i*size+j] = path[j];
      }
      const goalward = (touch.x-ball.x)*sign;
      if (ball.goal !== 1-this.side && goalward < read.longTouch*.5) continue;
      const value = ball.goal === 1-this.side ? 1 : .22*clamp((edge-goalward)/-edge,0,1);
      if (value <= 0) continue;
      danger += value*weight;
      if (!preview) {
        let intercept = false;
        for (let j=1;j<=ball.ticks;j++) {
          const x = path[2*j], y = path[2*j+1], time = before+j*step;
          if ((x-goal)*sign < 0) break;
          if ((x-touch.x)*sign >= -CFG.ball.radius) continue;
          if (this.reachAt(p,x,y,time,speed)) {
            intercept = true;
            break;
          }
        }
        if (!intercept) worst = Math.max(worst,value*(i < samples ? .9 : .65));
      }
      for (let lane=0;lane<coverage.length;lane++) {
        const gx = this.guardLanes[lane], run = this.guardArrival[lane];
        for (let j=1;j<=ball.ticks;j++) {
          const x = path[2*j], y = path[2*j+1], time = before+j*step;
          if ((x-gx)*sign < -guardReach) break;
          if (Math.abs(x-gx) > guardSpan || run > time ||
              !this.reachAt(p,x,y,time,speed)) continue;
          coverage[lane] += weight*value;
          if (weight*value > this.guardWeights[lane]) {
            this.guardWeights[lane] = weight*value;
            this.guardTimes[lane] = time;
            this.guardHeights[lane] = y;
          }
          break;
        }
      }
    }
    let best = -Infinity;
    for (let lane=0;lane<coverage.length;lane++) {
      const x = this.guardLanes[lane];
      const score = coverage[lane]/total-.09*Math.abs(x-p.x)/CFG.W-.10*lane;
      if (score <= best) continue;
      best = score;
      this.returnGuard = x;
      this.returnGuardTime = this.guardWeights[lane] > 0 ? this.guardTimes[lane] : Infinity;
      this.returnGuardY = this.guardHeights[lane];
    }
    this.returnConfidence = danger/total;
    if (preview) this.readCount = samples+2;
    return Math.max(worst,.35*this.returnConfidence);
  }

  guardLane(goal,edge,depth,lane,radius) {
    const cfg = CFG.bots.opponentRead;
    const distance = Math.min(edge,lane === 0 ? depth : lane === 1 ? cfg.guardDepth : cfg.guardDepth/2);
    return clamp(goal+this.sign*distance,radius,CFG.W-radius);
  }

  scoreCounter(p,foe,enabled,impact=this.impact,delay=CFG.player.kickWindup,checkShort=false) {
    this.candidateGuard = null;
    if (!enabled || this.trial.ticks < 2) return 0;
    const read = CFG.bots.opponentRead, trial = this.trial;
    const progress = (trial.x-impact.x)*this.sign;
    if (!checkShort && trial.goal !== this.side && progress < read.longTouch) return 0;
    if (!this.findOpponentTouch(this.shotPath,trial.ticks,CFG.step*this.shotStride,impact,p,foe,delay,false)) return 0;
    const risk = this.evaluateReturns(this.shotStart,foe,this.skill.shotSafety,false,delay);
    this.candidateGuard = this.returnGuard;
    return risk*read.counterCost*this.skill.shotSafety;
  }

  evaluateTouches(p,b,foe,shielding,keeping,proactive,clearPush,target) {
    const ai = CFG.bots, trial = this.trial, sign = this.sign, skill = this.skill;
    const horizon = skill.horizon, reach = p.radius+CFG.ball.radius;
    const impact = this.impact;
    copyBall(impact,b);
    forecastBall(impact,CFG.player.kickWindup,1,null,null,true);
    const goal = this.side ? CFG.goalDepth : CFG.W-CFG.goalDepth;
    const distance = (goal-impact.x)*sign;
    const clearing = this.mode === 'DEFEND';
    const counter = this.opponentReads && ai.shotSafetyEnabled && skill.shotSafetyEnabled !== false && skill.shotSafety > 0 &&
      !clearing && !keeping && this.shotTime <= 0 && foe.frozen <= CFG.player.kickWindup;
    const giant = p.giant > 0;
    const shoot = clearing || shielding || this.air || distance <= ai.shootDistance+skill.aggression*ai.shootRange+
      (giant ? ai.powerup.giantFollow : 0);
    const flight = Math.max(0,distance)/(CFG.ball.kickImpulse+CFG.player.speed*CFG.ball.carry);
    const aimY = CFG.floor-ai.closeAimHeight-impact.y-CFG.ball.gravity*flight*flight/2;
    const aimed = Math.atan2(aimY,Math.max(distance,CFG.ball.radius));
    const primary = keeping ? -ai.steepClearAngle : proactive ? -ai.escapeLob : clearing ? ai.clearAngle :
      shielding ? ai.touchAngles[1] : shoot ? aimed : ai.touchAngle;
    const aimError = (this.random()*2-1)*skill.aimError;
    const stop = p.x+p.vx*Math.abs(p.vx)/(2*CFG.player.braking);
    const bodySpeed = clamp((target-stop)/ai.arrival,-1,1)*CFG.player.speed*skill.speed;
    copyBall(trial,b);
    const body = this.projectBody(p,p.x,p.y,bodySpeed);
    forecastBall(trial,horizon,ai.forecastStride,null,body,true);
    this.touch = 'NUDGE';
    let best = this.scoreTouch(trial,b,p,foe);
    const waiting = this.scoreTouch(this.flight,b,p,foe);
    // Prefer leaving a dangerous lane if contact makes the path worse.
    if (waiting > best+ai.touchRiskCost || trial.goal === 1-this.side) {
      best = waiting;
      this.touch = 'WAIT';
    }
    const showContact = this.touch === 'NUDGE' && body.touched;
    const speed = showContact ? Math.hypot(body.touchVx,body.touchVy) || 1 : 1;
    this.touchX = showContact ? body.touchX : b.x;
    this.touchY = showContact ? body.touchY : b.y;
    this.touchAimX = showContact ? body.touchVx/speed : 0;
    this.touchAimY = showContact ? body.touchVy/speed : 0;

    if (p.state !== 'active' || p.cooldown > this.releaseLead()+CFG.step) return;
    if (p.rocket || foe.frozen > 0 && !this.flexEntry) {
      this.evaluatePowerShot(p,b,foe,distance,counter);
      return;
    }
    const near = b.capsuleDistance(p) <= (reach+ai.kickLead)**2;
    if (near && this.nearFinish(b)) {
      this.forecastKick(p,-ai.clearAngle,1,ai.clearLookahead);
      this.finishSafe = trial.goal !== 1-this.side;
    }
    if (near && (this.blockedFor > 0 || this.escape === 'JUMP' || shielding || this.escapeTime > 0)) {
      this.forecastKick(p,-ai.escapeLob,1,ai.clearLookahead);
      this.lobSafe = trial.goal !== 1-this.side;
    }
    if (clearPush) {
      this.forecastKick(p,-ai.sprintClearAngle,1,ai.clearLookahead,-sign);
      this.pushSafe = trial.goal !== 1-this.side;
    }
    if (impact.goal >= 0) return;
    if (this.hacker) {
      const normal = (impact.x-p.x)*sign >= -reach && Math.abs(impact.x-p.x-p.vx*impact.time) <= reach+ai.kickLead;
      if (normal || this.flexEntry) {
        this.evaluateHackerTouches(p,b,foe,primary,aimError,best,keeping,shoot,counter,normal);
      }
      if (foe.frozen > 0 && !this.flexPick?.move) this.evaluatePowerShot(p,b,foe,distance,counter);
      return;
    }
    if ((impact.x-p.x)*sign < -reach) return;
    const limit = -Math.asin(CFG.input.jumpUp)+ai.aimMargin;
    for (let i=0; i<skill.kicks; i++) {
      const steep = i===0 && keeping;
      const angle = steep ? primary : clamp((i===0 ? primary : ai.touchAngles[i-1])+aimError,limit,ai.downAngle);
      const pull = i===0 ? (shoot ? 1 : ai.touchPull) : ai.touchPulls[i-1];
      this.forecastKick(p,angle,pull,horizon,sign,null,0,counter);
      const raw = this.scoreTouch(trial,b,p,foe)+ai.kickPreference+
        (giant ? ai.powerup.giantShotBonus*skill.powerupSkill : 0)+
        (i===0 ? 0 : aimError*ai.scoreNoise*i);
      if (raw <= best) continue;
      const score = raw-this.scoreCounter(p,foe,counter);
      if (score > best) {
        best = score;
        this.touch = 'KICK';
        this.touchX = impact.x;
        this.touchY = impact.y;
        this.touchAimX = sign*Math.cos(angle);
        this.touchAimY = Math.sin(angle);
        this.touchPull = pull;
        this.touchSteep = steep;
        this.touchGuard = this.candidateGuard;
      }
    }
  }

  evaluateHackerTouches(p,b,foe,primary,error,best,keeping,shoot,counter,normal) {
    const ai = CFG.bots, skill = this.skill, sign = this.sign, trial = this.trial, impact = this.impact;
    const gate = sign*(CFG.W-CFG.goalDepth-CFG.ball.radius-CFG.post-CFG.travel*(skill.shotStride+1));
    const gateX = gate > 0 ? gate : CFG.W+gate;
    const goalGap = (gateX-impact.x)*sign;
    const cornerY = CFG.floor-CFG.goalHeight+skill.cornerInset;
    const limit = -Math.asin(CFG.input.jumpUp)+ai.aimMargin;
    const own = this.side ? CFG.W-CFG.goalDepth : CFG.goalDepth;
    const safe = (impact.x-own)*sign > skill.trickClearance && this.flight.goal !== 1-this.side;
    const keeperGap = (foe.x-impact.x)*sign;
    const keeperY = foe.y+foe.vy*Math.min(ai.bodyForecastTime,keeperGap/CFG.ball.kickImpulse)-foe.halfSegment-foe.radius;
    const prioritizeTricks = skill.passHorizon > 0;
    let corner = clamp(primary,limit,ai.downAngle), cornerSample = NaN, sampleAngle = NaN;
    let bestAngle = 0, bestPull = 0, bestSteep = false, bestType = 'normal';
    let second = -Infinity, secondAngle = 0, secondPull = 0, secondType = 'normal';
    const entry = this.flexEntry;
    // Each lift needs a setup and a finishing forecast within Hacker's usual scan budget.
    const alternate = this.flexAlternate;
    const reserve = !entry ? 0 : (this.flexMove || entry.id === 'bicycle' || entry.id === 'rainbow' ? 1 : 2)+
      (!alternate ? 0 : alternate.id === 'bicycle' || alternate.id === 'rainbow' ? 1 : 2);
    let playableBest = best, playableGoal = false, openAngle = NaN, directConfidence = 0;
    for (let i=0;normal && i<skill.kicks;i++) {
      if (reserve && i >= skill.kicks-reserve) break;
      const steep = i === 0 && keeping;
      let angle = i ? skill.touchAngles[i-1] : primary;
      let pull = i ? skill.touchPulls[i-1] : shoot ? 1 : ai.touchPull;
      let type = !p.grounded && safe ? 'volley' : 'normal';
      const bank = prioritizeTricks ? p.grounded && (i === 6 || i === 10) : i === 6;
      if (safe && goalGap > CFG.ball.radius && i >= 1 && i <= 3) {
        type = 'top corner';
        angle = corner;
      } else if (safe && i === 4 && keeperGap > CFG.ball.radius && keeperGap < goalGap) {
        type = 'lob';
        const t = keeperGap/CFG.ball.kickImpulse;
        angle = Math.atan2(keeperY-CFG.ball.radius-impact.y-CFG.ball.gravity*t*t/2,keeperGap);
      } else if (safe && bank && goalGap > 0) {
        type = 'bank';
        const wallY = CFG.floor-CFG.goalHeight+CFG.ball.radius+CFG.post/2;
        angle = corner+(wallY-cornerY+(i === 6 ? 0 : CFG.ball.radius))/goalGap;
      } else if (safe && (i === 5 || i === skill.kicks-1) && p.grounded) {
        type = 'pass';
        // Aim for open space before the defender, so the kicker can follow up.
        const gap = Math.max(skill.passSpace,Math.min(Math.abs(keeperGap)/2,goalGap));
        const speed = gap*(CFG.ball.rollingDrag+CFG.ball.airDrag);
        pull = clamp((speed/CFG.ball.kickImpulse-CFG.kick.minPower)/(1-CFG.kick.minPower),.04,1);
        if (i === skill.kicks-1) angle = 0;
      }
      angle = steep ? angle : clamp(angle+error,limit,ai.downAngle);
      if (type === 'top corner' && angle === sampleAngle) continue;
      this.forecastKick(p,angle,pull,type === 'pass' && prioritizeTricks ? skill.passHorizon : skill.horizon,sign,foe,gate,counter);
      if (type === 'top corner') {
        const y = trial.gateY;
        const slope = (y-cornerSample)/(angle-sampleAngle);
        const corrected = Number.isFinite(slope) && slope > 0 ? (cornerY-y)/slope : (cornerY-y)/Math.max(goalGap,CFG.ball.radius);
        cornerSample = y;
        sampleAngle = angle;
        corner = clamp(angle+(Number.isFinite(corrected) ? corrected : -ai.escapeLob/2),limit,ai.downAngle);
      }
      if (trial.goal === 1-this.side || type === 'bank' &&
          (!trial.banked || trial.goal !== this.side || prioritizeTricks && trial.blocked)) continue;
      const onTarget = trial.goal === this.side && !trial.blocked;
      if (type === 'pass') {
        const forward = (trial.x-impact.x)*sign >= skill.passSpace;
        const foeX = foe.x+foe.vx*Math.min(trial.time,ai.bodyForecastTime);
        if (prioritizeTricks && !onTarget && (trial.blocked || !forward ||
            Math.abs(foeX-trial.x)-Math.abs(p.x-trial.x) < CFG.player.speed*this.releaseLead())) {
          continue;
        }
        if (onTarget || !forward) type = 'normal';
      }
      const trickReward = type === 'bank' ? skill.bankReward : type === 'pass' ? skill.passReward : 0;
      const raw = this.scoreTouch(trial,b,p,foe)+ai.kickPreference+
        (p.giant > 0 ? ai.powerup.giantShotBonus : 0)-
        (trial.blocked ? ai.powerup.blockedShotCost : 0)-(onTarget ? trial.time*ai.powerup.quickShotBonus : 0)+trickReward;
      const playable = entry && raw-trickReward > playableBest && !trial.blocked &&
        this.flexContact(p,impact,angle,pull,0);
      if (raw <= best && raw <= second && !playable) continue;
      const score = raw-this.scoreCounter(p,foe,counter);
      if (playable && score-trickReward > playableBest) {
        playableBest = score-trickReward;
        playableGoal = onTarget;
      }
      if (playable && onTarget && this.candidateGuard === null) {
        const confidence = clamp(1-trial.time*ai.powerup.quickShotBonus/ai.goalReward,0,1);
        if (confidence > directConfidence) {
          directConfidence = confidence;
          openAngle = angle;
        }
      }
      if (score > best) {
        if (this.touch === 'KICK' && !bestSteep && bestAngle !== angle) {
          second = best; secondAngle = bestAngle; secondPull = bestPull; secondType = bestType;
          this.secondOnTarget = this.touchOnTarget;
          this.secondGuard = this.touchGuard;
        }
        best = score;
        bestAngle = angle;
        bestPull = pull;
        bestSteep = steep;
        bestType = type;
        this.touch = 'KICK';
        this.touchOnTarget = onTarget;
        this.touchGuard = this.candidateGuard;
      } else if (score > second && angle !== bestAngle && !steep) {
        second = score; secondAngle = angle; secondPull = pull; secondType = type;
        this.secondOnTarget = onTarget;
        this.secondGuard = this.candidateGuard;
      }
    }
    const cfg = skill.flex;
    const urgentFinish = cfg && directConfidence >= cfg.directConfidence &&
      Math.abs(foe.x-b.x) <= cfg.interfereSpace && foe.frozen <= this.releaseLead();
    const prefer = this.flexSafe && this.flexPreference && !urgentFinish &&
      (!this.flexOvertime || directConfidence >= cfg.directConfidence);
    if (entry) this.evaluateFlex(entry,p,b,foe,gate,playableBest,playableGoal,prefer,openAngle);
    if (this.flexAlternate && !this.flexPick.move) {
      this.evaluateFlex(this.flexAlternate,p,b,foe,gate,playableBest,playableGoal,prefer,openAngle);
    }
    if (entry && !this.flexMove && !this.flexPick.move && urgentFinish) this.flexReason = 'Open shot under pressure';
    if (this.touch !== 'KICK') return;
    this.touchX = impact.x;
    this.touchY = impact.y;
    this.touchAimX = sign*Math.cos(bestAngle);
    this.touchAimY = Math.sin(bestAngle);
    this.touchPull = bestPull;
    this.touchSteep = bestSteep;
    this.touchType = bestType;
    this.hasRunnerUp = safe && second >= best-skill.secondBestGap;
    this.secondAngle = secondAngle;
    this.secondPull = secondPull;
    this.secondType = secondType;
  }

  flexRandom() {
    this.flexSeed = (Math.imul(this.flexSeed,1664525)+1013904223)>>>0;
    return this.flexSeed/4294967296;
  }

  juggleSpace(p,foe,cfg=this.skill.flex) {
    const gap = cfg.juggleSpace-cfg.juggleFlairSpace*this.flair;
    return foe.frozen > this.releaseLead() || (p.x-foe.x)*this.sign > p.radius+foe.radius ||
      Math.abs(foe.x-p.x) > gap;
  }

  canLiftFlex(p,b,foe,cfg) {
    const ahead = (b.x-p.x)*this.sign;
    const low = b.y >= CFG.floor-CFG.ball.radius-cfg.liftRoom;
    const dropping = p.vy >= 0 && (p.y >= CFG.floor-p.halfSegment-p.radius-cfg.contactSlack ||
      this.flexSafe && Math.abs(b.y-p.y) <= p.halfSegment);
    return (p.grounded ? low : dropping) &&
      ahead >= -p.radius && this.juggleSpace(p,foe,cfg);
  }

  selectFlexEntry(game,p,b,foe,guarding,powerGuard) {
    const cfg = this.skill.flex, preview = game.flexPreview;
    this.flexAlternate = null;
    this.flexSafe = this.flexIntro = false;
    this.flexReason = 'Off';
    if (!this.flair || !CFG.bots.shotSafetyEnabled || this.skill.shotSafetyEnabled === false) return null;
    this.flexReason = 'Goal danger / defending';
    if (this.danger || this.dangerQuiet > 0 || powerGuard || guarding ||
        (b.x-(this.side ? CFG.W-CFG.goalDepth : CFG.goalDepth))*this.sign < cfg.ownMargin ||
        this.flight.goal === 1-this.side) return null;
    this.flexReason = 'Power-up / recovery';
    if (this.orbTarget || p.giant > 0 || p.rocket || this.escapeTime > 0 || this.unstickTime > 0 ||
        this.crossing || this.shotTime > 0) return null;
    if (this.flexMove) {
      this.flexReason = '';
      return this.flexStage === 'air' || this.flexStage === 'volley' ||
        this.flexStage === 'headers' && this.flexHits >= this.flexTargetHits ? this.flexMove : null;
    }
    const lead = (game.scores?.[this.side] ?? 0)-(game.scores?.[1-this.side] ?? 0);
    const far = Math.abs(foe.x-b.x) > cfg.showboatSpace;
    const beaten = (b.x-foe.x)*this.sign > p.radius+foe.radius && (p.x-foe.x)*this.sign > p.radius+foe.radius;
    this.flexPreference = !preview && !game.flexPreferenceOff;
    this.flexSafe = !preview &&
      (lead > 0 || lead === 0 && (far || foe.frozen > this.releaseLead() || beaten));
    this.flexIntro = this.flexPreference && this.flexSafe && lead > 0 && far && !this.flexTouched && !game.overtime;
    this.flexReason = 'Trailing';
    if (lead < 0) return null;
    this.flexReason = 'Cooldown';
    if (this.flexCooldown > 0) return null;
    this.flexReason = 'Waiting for a playable ball';
    if (this.visibleTurn || p.cooldown > CFG.step || p.state !== 'active' || this.kickWait > 0 ||
        Math.abs(b.x-p.x) > p.radius+CFG.ball.radius+CFG.bots.kickLead) return null;
    this.flexReason = 'No viable setup';
    if (preview) return preview.trigger(this,p,b,foe,cfg) ? preview : null;
    const [bicycle,juggle,rainbow,flick] = HACKER_FLEXES;
    if (game.overtime) {
      this.flexReason = 'Sudden death';
      return this.flexSafe && bicycle.trigger(this,p,b,foe,cfg) ? bicycle : null;
    }
    const canLift = this.canLiftFlex(p,b,foe,cfg);
    if (this.flexIntro && juggle.trigger(this,p,b,foe,cfg)) return juggle;
    if (this.flexIntro && canLift) {
      this.flexAlternate = juggle;
      return flick;
    }
    if (bicycle.trigger(this,p,b,foe,cfg)) {
      if (this.flexRandom() >= this.flair) return null;
      if (this.flexSafe && rainbow.trigger(this,p,b,foe,cfg)) {
        this.flexAlternate = bicycle;
        return rainbow;
      }
      if (this.flexSafe && canLift) {
        this.flexAlternate = bicycle;
        return flick;
      }
      return bicycle;
    }
    if (juggle.trigger(this,p,b,foe,cfg)) return this.flexRandom() < this.flair ? juggle : null;
    if ((!canLift || foe.vx*this.sign < -cfg.chargeSpeed) && rainbow.trigger(this,p,b,foe,cfg)) {
      if (this.flexRandom() >= this.flair) return null;
      if (canLift) this.flexAlternate = flick;
      return rainbow;
    }
    if (!canLift || this.flexRandom() >= this.flair) return null;
    const pop = this.flexRandom() < .5;
    this.flexAlternate = pop ? flick : juggle;
    return pop ? juggle : flick;
  }

  // Evaluate from the same capsule and pull cone as every regular touch.
  flexContact(p,ball,angle,pull,slack=this.skill.flex.contactSlack,direction=this.sign) {
    const c = CFG.player, t = ball.time;
    const burst = CFG.kick.burstSpeed*(CFG.kick.minPower+(1-CFG.kick.minPower)*pull);
    const x = p.x+p.vx*t+direction*Math.cos(angle)*burst*CFG.step;
    const floor = CFG.floor-p.radius-p.halfSegment;
    const y = Math.min(floor,p.y+(p.vy+c.gravity*t/2)*t+Math.sin(angle)*burst*CFG.step);
    const dx = ball.x-x, dy = Math.max(0,Math.abs(ball.y-y)-p.halfSegment);
    return dx*dx+dy*dy <= (p.radius+CFG.ball.radius+slack)**2;
  }

  flexShotAngle(impact) {
    const gap = (CFG.W-CFG.goalDepth+CFG.ball.radius-(this.side ? CFG.W-impact.x : impact.x));
    const time = Math.max(0,gap)/(CFG.ball.kickImpulse+CFG.kick.burstSpeed*CFG.ball.carry);
    const y = CFG.floor-CFG.bots.closeAimHeight-impact.y-CFG.ball.gravity*time*time/2;
    return clamp(Math.atan2(y,Math.max(CFG.ball.radius,gap)),this.hackerAimLimit(),CFG.bots.downAngle);
  }

  rainbowClears(foe,trial) {
    const cfg = this.skill.flex, r = CFG.ball.radius, c = CFG.player;
    const dt = CFG.step*this.shotStride;
    const finish = trial.goal === this.side ? trial.time : trial.landTime;
    if (finish === Infinity || trial.blockTime <= finish+c.kickWindup) return false;
    for (let i=1;i<=trial.ticks && i*dt <= finish;i++) {
      const t = Math.min(i*dt+c.kickWindup,CFG.bots.bodyForecastTime);
      const x = clamp(foe.x+foe.vx*t,foe.radius,CFG.W-foe.radius);
      if ((this.shotPath[2*i]-x)*this.sign < 0) continue;
      const floor = CFG.floor-foe.radius-foe.halfSegment;
      return this.shotPath[2*i+1]+r+cfg.rainbowMargin/2 <
        Math.min(floor,foe.y+foe.vy*t)-foe.halfSegment-foe.radius;
    }
    return false;
  }

  evaluateFlex(entry,p,b,foe,gate,normal,normalGoal,prefer=false,openAngle=NaN) {
    const cfg = this.skill.flex, ai = CFG.bots, c = CFG.player, trial = this.trial, strike = this.flexActor;
    const impact = this.flexImpact, sign = this.sign, step = CFG.step;
    const staging = !this.flexMove, juggle = entry.id === 'juggle';
    if (this.flight.goal === 1-this.side || this.mode !== 'ATTACK' || this.orbTarget) {
      if (staging) this.flexReason = 'Goal danger / defending';
      return;
    }
    const headers = staging && juggle && entry.trigger(this,p,b,foe,cfg);
    const lift = staging && (juggle && !headers || entry.id === 'flick');
    const rainbow = entry.id === 'rainbow';
    if (entry.id === 'flick' && !staging && this.impact.vy < 0) return;
    let actor = p, delay = 0, angle = Number.isFinite(openAngle) ? openAngle : this.flexShotAngle(this.impact), pull = 1;
    let jump = false, headersCount = 0, direction = sign;
    const checkCounter = ai.shotSafetyEnabled && this.skill.shotSafetyEnabled !== false;
    copyBall(impact,this.impact);
    impact.time = this.impact.time;
    strike.radius = p.radius; strike.halfSegment = p.halfSegment;
    strike.x = p.x; strike.y = p.y; strike.vx = p.vx; strike.vy = p.vy;
    strike.grounded = p.grounded; strike.jumps = p.jumps;
    if (entry.id === 'bicycle' && p.grounded) {
      strike.grounded = false; strike.vy = -c.jumpSpeed; strike.jumps = 1;
      actor = strike;
      const windup = Math.ceil(c.kickWindup/step);
      for (let i=windup;i<=Math.min(this.flight.ticks,cfg.jumpLead/step);i++) {
        impact.x = this.path[2*i]; impact.y = this.path[2*i+1];
        impact.vx = (impact.x-this.path[2*(i-1)])/step;
        impact.vy = (impact.y-this.path[2*(i-1)+1])/step;
        impact.time = i*step;
        angle = this.flexShotAngle(impact);
        if (this.flexContact(strike,impact,angle,pull)) { delay = impact.time; break; }
      }
      if (!delay) return;
    } else if (lift) {
      angle = juggle ? this.hackerAimLimit() : cfg.liftAngle;
      pull = juggle ? cfg.popPull : cfg.liftPull;
      // In the attacking half, pop into open space if the defender is ahead.
      const openBehind = (impact.x-(this.side ? CFG.W-CFG.goalDepth : CFG.goalDepth))*sign >
        cfg.ownMargin+cfg.juggleRadius;
      if ((foe.x-impact.x)*sign > 0 && !foe.frozen &&
          (juggle && (impact.x-CFG.W/2)*sign > cfg.juggleRadius ||
           prefer && openBehind && Math.abs(foe.x-impact.x) <= cfg.showboatSpace)) direction = -sign;
      // Use the same steering through the windup that the bot uses on the pitch.
      strike.vx = p.vx+clamp(sign*c.speed-p.vx,-c.acceleration*impact.time,c.acceleration*impact.time)*.5;
      actor = strike;
    } else if (rainbow) {
      angle = cfg.rainbowAngle;
      const goal = this.side ? CFG.goalDepth : CFG.W-CFG.goalDepth;
      pull = (goal-impact.x)*sign < cfg.rainbowShortRunway &&
        b.y < CFG.floor-CFG.ball.radius-CFG.ball.groundContactHeight ? cfg.rainbowShortPull : cfg.rainbowPull;
      if (this.flexSafe && Number.isFinite(openAngle) && openAngle < -ai.aimMargin) {
        // The same open aim must also pass the rainbow clearance test below.
        angle = openAngle;
        pull = 1;
      }
    }
    if (headers) {
      copyBall(trial,b);
      const body = this.projectBody(p,p.x,p.y,0,0);
      forecastBall(trial,cfg.jumpLead,1,null,body,true);
      if (!body.touched || body.touchVy > -cfg.headerSpeed*2 || !this.juggleSpace(p,foe) ||
          Math.abs(body.touchX-b.x) > cfg.juggleRadius/2) return;
      // Use the passive candidate's real rebound as the start of the follow-up.
      impact.x = body.touchX; impact.y = body.touchY+cfg.contactSlack/2;
      impact.vx = body.touchVx; impact.vy = body.touchVy;
      delay = Math.min(cfg.setupTime,3*Math.abs(impact.vy)/CFG.ball.gravity);
      headersCount = clamp(1+Math.floor(Math.log(cfg.headerSpeed/-body.touchVy)/Math.log(CFG.ball.playerBounce)),2,5);
      if (this.reachAt(foe,impact.x,impact.y,delay+this.releaseLead(),c.speed)) return;
      angle = this.flexShotAngle(impact);
    }
    if (!staging && entry.id === 'juggle' && p.grounded && this.jumpWait <= 0 && this.canJump(p) &&
        !this.flexContact(p,impact,angle,pull,0)) {
      jump = true;
      strike.grounded = false; strike.vy = -c.jumpSpeed; strike.jumps = 1;
      actor = strike;
    }
    if (!this.flexContact(actor,impact,angle,pull,lift ? 0 : cfg.contactSlack,direction)) return;
    if (staging && entry.id === 'bicycle' &&
        this.reachAt(foe,impact.x,impact.y,impact.time,c.speed)) return;
    if (lift) {
      this.forecastKick(actor,angle,pull,cfg.setupTime,direction,foe,gate,true,impact);
      if (trial.goal === 1-this.side) return;
      const sample = step*this.shotStride, head = CFG.floor-2*p.halfSegment-p.radius-CFG.ball.radius;
      let follow = 0;
      for (let i=2;i<=trial.ticks && i*sample<cfg.setupTime;i++) {
        const x = this.shotPath[2*i], y = this.shotPath[2*i+1];
        if (y < head+(juggle ? 0 : cfg.contactSlack) || this.shotPath[2*i-1] >= y ||
            this.runArrival(this.shotStart,x,c.speed,juggle ? 0 : p.radius) > i*sample) continue;
        follow = i;
        break;
      }
      if (!follow) return;
      if (trial.blockTime <= follow*sample+c.kickWindup ||
          this.findOpponentTouch(this.shotPath,follow,sample,impact,p,foe,c.kickWindup,false)) {
        if (staging) this.flexReason = 'Reachable setup';
        return;
      }
      delay = follow*sample;
      impact.x = this.shotPath[2*follow]; impact.y = this.shotPath[2*follow+1];
      impact.vx = (impact.x-this.shotPath[2*follow-2])/sample;
      impact.vy = (impact.y-this.shotPath[2*follow-1])/sample;
      if ((impact.x-(this.side ? CFG.W-CFG.goalDepth : CFG.goalDepth))*sign < cfg.ownMargin) return;
      if (juggle) {
        headersCount = 2;
        // Reserve time for the two ordinary header rebounds before the release.
        delay += 2*impact.vy*CFG.ball.playerBounce*(1+CFG.ball.playerBounce)/CFG.ball.gravity;
        if (this.reachAt(foe,impact.x,impact.y,delay+c.kickWindup,c.speed)) return;
      }
      impact.time = 0;
      strike.x = impact.x-sign*p.radius/2;
      strike.y = CFG.floor-p.radius-p.halfSegment; strike.vx = sign*c.speed; strike.vy = 0;
      actor = strike;
    }
    let finishAngle = lift ? this.flexShotAngle(impact) : angle;
    if (lift && this.flexSafe) {
      const gap = (foe.x-impact.x)*sign;
      if (gap > CFG.ball.radius && foe.frozen <= delay) {
        const t = gap/CFG.ball.kickImpulse;
        const keeperY = foe.y+foe.vy*Math.min(delay+t,ai.bodyForecastTime)-foe.halfSegment-foe.radius;
        const lob = Math.atan2(keeperY-CFG.ball.radius-impact.y-CFG.ball.gravity*t*t/2,gap);
        finishAngle = Math.max(this.hackerAimLimit(),Math.min(finishAngle,lob));
      }
    }
    this.forecastKick(actor,finishAngle,lift ? 1 : pull,this.skill.horizon,sign,foe,gate,checkCounter || rainbow,impact);
    if (trial.goal === 1-this.side || !rainbow && trial.blocked) {
      if (staging) this.flexReason = trial.blocked ? 'Blocked finish' : 'Own-goal path';
      return;
    }
    const onTarget = trial.goal === this.side && !trial.blocked;
    if (rainbow) {
      const landX = onTarget ? trial.x : trial.landX;
      if ((landX-foe.x)*sign < cfg.rainbowMargin || !this.rainbowClears(foe,trial)) return;
    } else if (!onTarget && (trial.x-b.x)*sign < this.skill.passSpace) return;
    const counter = this.scoreCounter(actor,foe,checkCounter,impact,c.kickWindup+(headers ? 0 : delay),rainbow || staging);
    if (counter > cfg.maxCounter || (staging || this.flexOvertime) && (counter > 0 || this.candidateGuard !== null)) {
      if (staging) this.flexReason = 'Reachable counter';
      return;
    }
    if (this.flexOvertime && (!onTarget || staging && !prefer)) return;
    const score = this.scoreTouch(trial,b,p,foe)+ai.kickPreference-
      (onTarget ? (trial.time+delay)*ai.powerup.quickShotBonus : 0)-counter;
    const ordinary = score >= normal-cfg.tolerance*this.flair && (!normalGoal || onTarget);
    const encouraged = staging && prefer && (this.flexIntro || this.safeFinishes >= cfg.directLimit ||
      score+cfg.showboatBonus*this.flair >= normal);
    if (!ordinary && !encouraged) {
      if (staging) this.flexReason = 'Direct touch scored higher';
      return;
    }
    const pick = this.flexPick;
    pick.move = entry; pick.angle = angle; pick.pull = pull; pick.score = score; pick.normal = normal;
    pick.preferred = encouraged && (score < normal || normalGoal && !onTarget || this.flexIntro);
    pick.guard = this.candidateGuard;
    pick.headers = headersCount; pick.jump = jump; pick.pop = juggle && lift; pick.direction = direction;
  }

  endFlex(status) {
    this.flexResult = status;
    this.flexMove = null;
    this.flexEntry = null;
    this.flexPick.move = null;
    this.showboat = false;
  }

  releaseFlex(out,pick) {
    const input = CFG.input;
    const pull = input.pullDeadZone+pick.pull*(input.pullFull-input.pullDeadZone);
    releasePull(out,pick.direction*Math.cos(pick.angle)*pull,Math.sin(pick.angle)*pull);
    if (!out.kick) return;
    if (this.flexStage !== 'lift' && this.flexStage !== 'pop') {
      this.flexStage = 'shot';
      this.shotReleased = pick.guard;
    }
    this.flexStrikeTime = this.flexTime;
  }

  runFlex(game,p,b,foe,out,dt,fresh,blocked) {
    const cfg = this.skill.flex, pick = this.flexPick;
    if (this.flexMove) {
      this.flexTime += dt;
      const juggling = this.flexStage === 'headers';
      const lifting = this.flexStage === 'lift' || this.flexStage === 'pop';
      const charge = (juggling || this.flexStage === 'volley') && !this.juggleSpace(p,foe);
      const looseJuggle = this.flexPop ? Math.abs(b.x-p.x) > cfg.juggleRadius :
        Math.abs(b.x-this.flexX) > cfg.juggleRadius;
      if (blocked || charge || this.visibleTurn || this.flexTime >=
          (juggling && !this.flexPop ? CFG.bots.stall.showboat : cfg.setupTime) ||
          juggling && (!this.showboat ||
            this.flexTime-this.flexHeaderAt > (this.flexHits ? cfg.headerWait : cfg.setupTime) ||
            looseJuggle && (!this.flexPop || this.flexHits > 0) ||
            b.y >= p.y+p.halfSegment && (!this.flexPop || b.vy >= 0)) ||
          this.flexStage === 'air' && p.grounded ||
          (this.flexStage === 'shot' || lifting) &&
            this.flexTime-this.flexStrikeTime > CFG.player.kickWindup+CFG.player.kickFollow+dt) {
        this.endFlex('aborted');
        return false;
      }
      if ((this.flexStage === 'air' || this.flexStage === 'volley' || juggling && this.flexHits >= this.flexTargetHits) &&
          fresh && pick.move && p.cooldown <= dt) {
        this.releaseFlex(out,pick);
        if (pick.jump) {
          out.jump = true;
          this.jumpWait = CFG.bots.jumpWait;
        }
        return out.kick;
      }
      if (juggling) {
        const ahead = b.x+b.vx*this.releaseLead()-p.x;
        const stick = this.flexPop ? b.vx/CFG.player.speed+ahead/CFG.bots.arrival :
          Math.abs(ahead)<3 ? 0 : clamp(ahead/CFG.bots.arrival,-.36,.36);
        this.move(out,p,clamp(stick,-1,1));
        return true;
      }
      if (this.flexStage === 'volley') {
        const lead = b.x+b.vx*this.releaseLead()-p.x-this.sign*p.radius/2;
        this.move(out,p,clamp(b.vx/CFG.player.speed+lead/CFG.bots.arrival,-1,1));
        return true;
      }
      if (this.flexStage === 'air') {
        this.move(out,p,clamp((b.x-p.x)/CFG.bots.arrival,-.4,.4));
        return true;
      }
      if (lifting && p.windup > 0) return true;
      if (this.flexStage === 'run') {
        if ((p.x-foe.x)*this.sign >= 0) this.endFlex('completed');
        else {
          this.move(out,p,this.sign);
          const closing = Math.max(0,(p.vx-foe.vx)*this.sign);
          const risingRoom = Math.abs(p.x-foe.x)-p.radius-foe.radius;
          if (this.jumpWait <= 0 && (p.coyote > dt || this.canJump(p)) &&
              risingRoom <= closing*cfg.rainbowPassLead) {
            out.jump = true;
            this.jumpWait = CFG.bots.jumpWait;
          }
          return true;
        }
      }
      // Keep the approach through the bicycle's windup, even with the ball behind us.
      return this.flexStage === 'shot' && this.flexMove.id === 'bicycle';
    }
    if (blocked || !fresh || !pick.move || p.cooldown > dt) return false;
    const entry = pick.move;
    this.flexCooldown = cfg.cooldown;
    this.lastFlex = entry;
    this.flexPreferred = pick.preferred;
    this.flexReason = '';
    this.flexScore = pick.score;
    this.flexNormal = pick.normal;
    this.flexDangerAtStart = this.danger || this.dangerQuiet > 0 || this.flight.goal === 1-this.side;
    if (this.flexRandom() < (game.flexMistake ?? this.skill.flexMistake)) {
      this.endFlex('fumbled');
      return false;
    }
    this.flexMove = entry;
    this.safeFinishes = 0;
    this.flexResult = 'started';
    this.flexTime = this.flexHits = this.flexHeaderAt = 0;
    this.flexX = b.x;
    this.flexTargetHits = pick.headers;
    this.flexPop = pick.pop;
    this.flexCue = true;
    if (entry.id === 'juggle' && !this.flexPop) {
      this.showboat = true;
      this.flexStage = 'headers';
      this.showboatTime = 0;
    } else if (entry.id === 'bicycle' && p.grounded) {
      this.flexStage = 'air';
      out.jump = true;
      this.jumpWait = CFG.bots.jumpWait;
    } else {
      this.flexStage = this.flexPop ? 'pop' : entry.id === 'flick' ? 'lift' : 'shot';
      this.releaseFlex(out,pick);
    }
    return true;
  }

  observeFlex(p,b,beforeVy,struck) {
    const entry = this.flexMove;
    if (!entry) return;
    if (p.state !== 'active' || p.frozen > 0) {
      this.endFlex('aborted');
      return;
    }
    if (this.flexStage === 'headers' && beforeVy >= 0 && b.vy < -this.skill.flex.headerSpeed &&
        b.y < p.y && Math.abs(b.x-p.x) < p.radius+CFG.ball.radius) {
      this.flexHits++;
      this.flexHeaderAt = this.flexTime;
      this.flexCue = true;
    }
    if (!struck) return;
    if (this.flexStage === 'pop') {
      this.flexStage = 'headers';
      this.flexHeaderAt = this.flexTime;
      this.showboat = true;
      this.showboatTime = 0;
    } else if (this.flexStage === 'lift') this.flexStage = 'volley';
    else if (this.flexStage === 'shot' && entry.id === 'rainbow') this.flexStage = 'run';
    else if (this.flexStage === 'shot') this.endFlex('completed');
  }

  evaluatePowerShot(p,b,foe,distance,counter) {
    const ai = CFG.bots, cfg = ai.powerup, skill = this.skill.powerupSkill;
    const trial = this.trial, impact = this.impact, reach = p.radius+CFG.ball.radius;
    if (impact.goal >= 0 || (impact.x-p.x)*this.sign < -reach) return;
    const rushed = p.rocket && this.rocketAge >= cfg.rocketHoldBase+skill*cfg.rocketHoldSkill;
    const speed = CFG.ball.kickImpulse*(p.rocket ? CFG.powers.rocketKick : 1)*
      (p.giant > 0 ? CFG.powers.giantKick : 1)+CFG.kick.burstSpeed*CFG.ball.carry;
    const travel = Math.max(0,distance)/speed;
    const aim = Math.atan2(CFG.floor-cfg.aimHeight-impact.y-CFG.ball.gravity*travel*travel/2,
      Math.max(distance,CFG.ball.radius));
    const limit = -Math.asin(CFG.input.jumpUp)+ai.aimMargin;
    let best = -Infinity;
    const samples = Math.round(cfg.shotSamplesMin+(cfg.shotSamplesMax-cfg.shotSamplesMin)*skill);
    for (let i=0; i<samples; i++) {
      const angle = clamp(i ? ai.touchAngles[i-1] : aim,limit,ai.downAngle);
      const pull = i ? ai.touchPulls[i-1] : 1;
      this.forecastKick(p,angle,pull,cfg.shotHorizon,this.sign,foe,0,counter);
      if (trial.goal === 1-this.side) continue;
      const onTarget = trial.goal === this.side && !trial.blocked;
      if (p.rocket && !rushed && (!onTarget || distance > cfg.rocketRangeBase+skill*cfg.rocketRangeSkill)) continue;
      const raw = this.scoreTouch(trial,b,p,foe)-(trial.blocked ? cfg.blockedShotCost : 0)-
        (onTarget ? trial.time*cfg.quickShotBonus : 0);
      if (raw <= best) continue;
      const score = raw-this.scoreCounter(p,foe,counter);
      if (score <= best) continue;
      best = score;
      this.touch = 'KICK';
      this.touchX = impact.x;
      this.touchY = impact.y;
      this.touchAimX = this.sign*Math.cos(angle);
      this.touchAimY = Math.sin(angle);
      this.touchPull = pull;
      this.touchSteep = false;
      this.touchGuard = this.candidateGuard;
    }
  }

  checkOrbDanger(p,b,foe,goal,dt) {
    const ai = CFG.bots, cfg = ai.orbDanger, c = CFG.player;
    const flight = this.dangerFlight, path = this.dangerPath;
    copyBall(flight,b);
    forecastBall(flight,this.dangerHorizon,1,path,null,true);
    this.dangerTicks = Math.min(flight.ticks,Math.floor(this.dangerHorizon/dt));
    if (flight.goal === 1-this.side) return true;

    const botReach = p.radius+CFG.ball.radius, foeReach = foe.radius+CFG.ball.radius;
    const foeNose = CFG.floor-foe.radius-2*foe.halfSegment-foeReach;
    const speed = c.speed*(p.giant > 0 || foe.frozen > 0 ? 1 : this.skill.speed);
    for (let i=0; i<=this.dangerTicks; i+=ai.interceptStride) {
      const x = path[2*i], y = path[2*i+1], time = i*dt;
      if ((x-goal)*this.sign > cfg.zone || y < foeNose) continue;
      const opponent = Math.max(this.runArrival(foe,x,c.speed,foeReach),foe.frozen,
        foe.state === 'ragdoll' ? foe.downTime : 0);
      if (opponent <= time && opponent+cfg.raceMargin < this.runArrival(p,x,speed,botReach)) return true;
    }
    return false;
  }

  runArrival(p,x,speed,reach=0) {
    const dx = x-p.x, c = CFG.player;
    const gap = Math.max(0,Math.abs(dx)-reach);
    const velocity = clamp(p.vx*Math.sign(dx),-speed,speed);
    const ramp = (speed-velocity)/c.acceleration;
    const rampGap = (velocity+speed)*ramp/2;
    return gap <= rampGap ? (Math.sqrt(velocity*velocity+2*c.acceleration*gap)-velocity)/c.acceleration :
      ramp+(gap-rampGap)/speed;
  }

  orbArrival(p,orb,speed) {
    const c = CFG.player;
    const run = this.runArrival(p,orb.x,speed,p.radius+CFG.powers.orbRadius);
    const land = p.grounded ? 0 : (Math.sqrt(p.vy*p.vy+2*c.gravity*
      Math.max(0,CFG.floor-p.radius-p.halfSegment-p.y))-p.vy)/c.gravity;
    return Math.max(run,land,p.frozen,p.state === 'ragdoll' ? p.downTime : 0);
  }

  planOrbDefense(p,b,goal,speed,dt) {
    const ai = CFG.bots, c = CFG.player, sign = this.sign, path = this.dangerPath;
    const reach = p.radius+CFG.ball.radius, floor = CFG.floor-p.radius-p.halfSegment;
    const nose = floor-p.halfSegment-reach;
    const goalSide = (b.x-p.x)*sign >= 0;
    const canJump = this.jumpWait <= 0 && p.state === 'active' &&
      (p.grounded || p.jumps === 1 && p.vy >= 0);
    const jumpSpeed = p.grounded ? c.jumpSpeed : c.airJumpSpeed;
    this.dangerJump = false;
    this.dangerX = clamp(path[2*this.dangerTicks]-sign*reach,p.radius,CFG.W-p.radius);
    this.dangerY = path[2*this.dangerTicks+1];
    for (let i=0; i<=this.dangerTicks; i+=ai.interceptStride) {
      const x = path[2*i], y = path[2*i+1], time = i*dt;
      if ((x-goal)*sign < -CFG.ball.radius) break;
      const py = Math.min(floor,p.y+p.vy*time+c.gravity*time*time/2);
      const jumpY = p.y-jumpSpeed*time+c.gravity*time*time/2;
      const side = goalSide || b.y < nose && y < nose ? sign : -sign;
      const target = clamp(x-side*ai.airFlank,p.radius,CFG.W-p.radius);
      const dy = Math.max(0,Math.abs(y-py)-p.halfSegment);
      if (dy < reach && this.runArrival(p,target,speed) <= time+dt) {
        this.dangerX = target;
        this.dangerY = y;
        return;
      }
      const rise = Math.max(0,Math.abs(y-jumpY)-p.halfSegment);
      if (canJump && y < nose && rise < reach && this.runArrival(p,x,speed,
          Math.sqrt(reach*reach-rise*rise)) <= time) {
        this.dangerX = x;
        this.dangerY = y;
        this.dangerJump = true;
        return;
      }
    }
  }

  defendOrbDanger(p,b,orb,out,reach,dt) {
    const ai = CFG.bots, c = CFG.player, sign = this.sign, path = this.dangerPath;
    const speed = p.giant > 0 || this.freezeFollow ? 1 : this.skill.speed;
    const ahead = (b.x-p.x)*sign, windup = c.kickWindup;
    this.mode = 'DEFEND';
    this.target = this.dangerX;
    this.targetY = this.dangerY;
    this.crossLaunch = null;
    this.crossing = this.crossRetreat = false;
    const tick = this.forecastAge+Math.ceil(windup/dt);
    if (p.state === 'active' && p.cooldown <= 0 && tick <= this.dangerTicks) {
      const dx = path[2*tick]-p.x-p.vx*windup;
      const dy = Math.max(0,Math.abs(path[2*tick+1]-p.y-p.vy*windup-c.gravity*windup*windup/2)-p.halfSegment);
      const angle = ahead >= 0 ? -ai.clearAngle : this.hacker ? -this.hackerAimLimit() : ai.steepClearAngle;
      const aimX = sign*Math.cos(angle);
      const burst = aimX*CFG.kick.burstSpeed;
      const sprintX = -sign*Math.cos(ai.sprintClearAngle);
      if ((dx+(p.vx-burst)*dt)**2+dy*dy <= reach*reach) {
        // Clear upfield, or lift the ball steeply when catching it from the field side.
        this.steepClear(out,aimX,-Math.sin(angle));
      } else if (ahead < 0 && (dx+(p.vx-sprintX*CFG.kick.burstSpeed)*dt)**2+dy*dy <= reach*reach) {
        copyBall(this.impact,b);
        forecastBall(this.impact,windup,1,null,null,true);
        this.forecastKick(p,-ai.sprintClearAngle,1,ai.clearLookahead,-sign);
        if (this.trial.goal !== 1-this.side) this.steepClear(out,sprintX,-Math.sin(ai.sprintClearAngle));
      }
    }
    if (!out.kick && ahead < 0 && -ahead <= ai.crossLaunchGap && p.grounded &&
        this.jumpWait <= 0 && p.state === 'active' && !this.dangerJump) {
      const speed = this.crossSpeed(ai.crossJumpSpeed);
      const landing = this.planCrossing(p,b,speed,reach,dt,path,this.dangerTicks);
      if (landing !== null) {
        this.target = landing;
        out.jump = true;
        out.crossJump = speed;
      }
    }
    if (!out.kick && this.dangerJump && this.jumpWait <= 0 && this.jumpInRange(p,b) &&
        (p.grounded || p.jumps === 1 && p.vy >= 0 && this.hasJumpTravel(p))) out.jump = true;
    if (out.jump) this.jumpWait = ai.jumpWait;
    const direction = Math.sign(this.target-p.x);
    const orbDistance = (orb.x-p.x)*direction;
    const travel = Math.abs(this.target-p.x);
    const arrival = this.orbArrival(p,orb,speed*c.speed);
    const extra = arrival+(travel-orbDistance)/(speed*c.speed)-this.runArrival(p,this.target,speed*c.speed);
    const onRoute = orb.type && p.grounded && !out.jump && orbDistance >= 0 && orbDistance <= travel &&
      arrival < orb.life && extra < ai.orbDanger.pickupDelay;
    // A pickup on this route never changes the target or interrupts a clearance.
    this.orbVeto = !onRoute;
    this.orbTarget = onRoute ? orb : null;
    const braking = c.braking*(p.grounded ? 1 : c.airControl);
    const stop = p.x+p.vx*Math.abs(p.vx)/(2*braking);
    const gap = this.target-stop;
    this.move(out,p,Math.abs(gap) <= ai.deadZone ? 0 : clamp(gap/ai.arrival,-1,1),speed);
  }

  chooseOrb(orb,p,b,foe) {
    const cfg = CFG.bots.powerup, skill = this.skill.powerupSkill;
    if (!orb.type || p.state !== 'active') return null;
    const reach = this.orbArrival(p,orb,CFG.player.speed*this.skill.speed);
    const opponent = this.orbArrival(foe,orb,CFG.player.speed);
    const contest = opponent <= cfg.contestTime && Math.abs(orb.x-p.x) <= cfg.contestRange*skill;
    if (reach+cfg.expiryBuffer >= orb.life || reach > opponent+(contest ? cfg.raceSlack : 0)) return null;
    const follow = clamp(1-Math.abs(orb.x-b.x)/cfg.freezeAttackRange,0,1);
    let value = orb.type === 'freeze' ? cfg.freezeValue+follow*cfg.freezeAttackValue :
      orb.type === 'giant' ? cfg.giantValue : cfg.rocketValue;
    if (orb.type === 'rocket' && p.rocket || orb.type === 'giant' && p.giant > reach) value *= cfg.duplicateValue;
    const detour = Math.max(0,Math.abs(orb.x-p.x)+Math.abs(orb.x-b.x)-Math.abs(b.x-p.x))/CFG.W;
    const cost = reach/(cfg.tripBase+skill*cfg.tripSkill)+detour*cfg.ballDetourCost*(1-skill)+reach/orb.life;
    return value+(contest ? skill : 0) > cost ? orb : null;
  }

  reset(first=false) {
    this.mode = 'ATTACK';
    this.target = CFG.W/2;
    this.targetY = CFG.floor-CFG.match.kickoffHeight;
    this.stick = this.reactionWait = this.jumpWait = this.kickWait = 0;
    this.planMode = 'ATTACK';
    this.planX = this.target;
    this.planY = this.targetY;
    this.takeoffX = null;
    this.crossLaunch = null;
    this.crossLanding = this.escapeLanding = this.target;
    this.crossing = false;
    this.crossTime = this.stallTime = this.stallWait = this.unstickTime = 0;
    this.stallX = null;
    this.stallY = this.stallDistance = this.guardTime = this.showboatTime = 0;
    this.stallStatus = 'WATCH';
    this.showboat = false;
    this.kickoffIdle = 0;
    this.kickoffMercy = false;
    this.kickoffX = this.kickoffY = this.kickoffTarget = null;
    if (this.flexPick) {
      this.flexMove = this.flexEntry = this.flexAlternate = this.lastFlex = this.flexPick.move = null;
      this.flexCue = this.flexPop = this.flexTouched = this.flexPreferred = this.flexIntro = this.flexSafe = this.flexPreference = false;
      this.flexTime = this.flexHits = this.flexHeaderAt = this.flexCooldown = this.flexTargetHits = this.flexStrikeTime = 0;
      this.flexDangerAtStart = this.flexOvertime = false;
      this.flexX = this.flexScore = this.flexNormal = 0;
      this.flexStage = this.flexResult = '';
      this.flexReason = 'Waiting for a playable ball';
      if (first) this.safeFinishes = 0;
    }
    this.crossRetreat = false;
    this.blockedFor = this.blockGrace = this.escapeTime = this.escapeWait = 0;
    this.escape = '';
    this.previousX = null;
    this.flight.ticks = 0;
    if (this.kickoffMovement) this.flight.goal = -1;
    this.forecastAge = 0;
    this.landingOffset = 0;
    this.readCount = this.readHold = this.readWait = this.readDeadline = this.shotTime = 0;
    this.readTarget = this.touchGuard = this.shotReleased = null;
    this.readConfidence = 0;
    this.readJumpTime = Infinity;
    this.readCue = 0;
    this.lastFoeWindup = this.lastFoeJumps = this.lastBallVx = this.lastBallVy = 0;
    this.visibleTurn = this.flightStale = false;
    this.visibleStart = this.confirmedRead = this.shotContact = false;
    this.touch = '';
    this.touchType = this.lastTouchType = 'normal';
    this.touchOnTarget = this.hasRunnerUp = this.secondOnTarget = false;
    this.mercySlips = 0;
    this.slipWait = this.slipCount = this.slipX = this.slipY = 0;
    this.lastSlip = '';
    this.observedVx = this.observedVy = 0;
    this.touchX = this.touchY = this.touchAimX = this.touchAimY = this.touchPull = 0;
    this.touchSteep = false;
    this.air = this.airJump = this.avoid = false;
    this.finishSafe = this.lobSafe = this.pushSafe = false;
    this.orbTarget = null;
    this.danger = this.orbVeto = this.dangerJump = false;
    this.dangerQuiet = this.dangerTicks = 0;
    this.rocketAge = this.freezeRecovery = 0;
    this.freezeFollow = this.frozen = this.giant = this.foeGiant = this.foeRocket = false;
  }

  decide(p,b,foe,guarding,proactive,wrongSide,pushing,keeping,shielding,powerGuard,orb,refresh=true) {
    const ai = CFG.bots, sign = this.sign, reach = p.radius+CFG.ball.radius;
    const ownGoal = this.side ? CFG.W-CFG.goalDepth : CFG.goalDepth;
    const flight = this.flight, path = this.path, dt = CFG.step;
    const floor = CFG.floor-p.halfSegment-p.radius;
    const nose = floor-p.halfSegment-reach;
    const speed = CFG.player.speed*this.skill.speed;
    const horizon = this.skill.horizon;
    if (refresh) {
      copyBall(flight,b);
      const routeTime = Math.max(horizon,wrongSide ? this.crossHorizon : 0,orb.type ? ai.powerup.orbLookahead : 0);
      forecastBall(flight,horizon,1,path,null,true,routeTime);
      this.flightStale = false;
      this.orbTarget = powerGuard || this.orbVeto || this.danger || foe.frozen > 0 ? null : this.chooseOrb(orb,p,b,foe);
      this.touch = '';
      this.touchType = 'normal';
      this.touchOnTarget = this.hasRunnerUp = false;
      this.finishSafe = this.lobSafe = this.pushSafe = false;
      this.touchGuard = null;
    }
    this.mode = guarding || powerGuard || flight.goal === 1-this.side ? 'DEFEND' : 'ATTACK';
    this.air = b.y < nose || (!p.grounded && b.y < p.y-p.halfSegment) ||
      (b.y < floor && (b.vy >= ai.fastDrop || this.avoid && b.vy > 0));
    this.airJump = this.avoid = false;
    const age = refresh ? 0 : Math.min(this.forecastAge,flight.ticks);
    const lead = Math.min(ai.groundLead,Math.abs(b.x-p.x)/speed);
    let tick = Math.min(flight.ticks,age+Math.round(lead/dt));
    const stale = !refresh && this.flightStale;
    let x = !refresh && (tick === age || stale) ? b.x+b.vx*lead : path[tick*2];
    let y = !refresh && (tick === age || stale) ? Math.min(CFG.floor-CFG.ball.radius,b.y+b.vy*lead) : path[tick*2+1];
    let flank = sign;
    let dodgeX = x;
    if (this.air) {
      if (refresh) this.landingOffset = (this.random()*2-1)*this.skill.landingNoise;
      const noise = this.landingOffset;
      const threat = flight.goal === 1-this.side;
      let contact = -1;
      let jump = -1;
      let ground = -1;
      const c = CFG.player, jumpSpeed = p.grounded ? c.jumpSpeed : c.airJumpSpeed;
      const canJump = this.jumpWait <= 0 && this.canJump(p) && this.jumpInRange(p,b);
      const end = stale ? Math.min(flight.ticks,age+2*ai.interceptStride) : flight.ticks;
      for (let i=age; i<=end; i+=ai.interceptStride) {
        const time = (i-age)*dt;
        const bx = (!refresh && (stale || i === age) ? b.x+b.vx*time : path[i*2])+noise;
        const by = !refresh && (stale || i === age) ? b.y+(b.vy+CFG.ball.gravity*time/2)*time : path[i*2+1];
        const dx = bx-p.x;
        const room = Math.max(0,speed-p.vx*Math.sign(dx));
        const steering = Math.min(c.acceleration*(p.grounded ? 1 : c.airControl)*time*time/2,room*time);
        const remaining = Math.abs(dx-p.vx*time);
        const reachable = remaining <= steering+reach && (Math.abs(dx) <= speed*time+reach || i===age);
        if (ground < 0 && by >= nose) ground = i;
        if (!reachable) continue;
        const naturalY = this.hacker ? Math.min(floor,p.y+p.vy*time+c.gravity*time*time/2) : floor;
        if (contact < 0 && by >= naturalY-p.halfSegment-reach && (!this.hacker ||
            by <= naturalY+p.halfSegment+reach)) contact = i;
        if (jump < 0 && canJump && by < nose && (dx*sign >= 0 || threat)) {
          const py = p.y-jumpSpeed*time+c.gravity*time*time/2;
          const dy = Math.max(0,Math.abs(by-py)-p.halfSegment);
          if (Math.max(0,remaining-steering)**2+dy*dy <= reach*reach) jump = i;
        }
      }
      tick = contact >= 0 ? contact : ground >= 0 ? ground : end;
      if (jump >= 0 && (this.hacker ? contact < 0 || jump < contact : threat || !guarding && contact < 0)) {
        tick = jump;
        this.airJump = true;
      }
      const meetIn = (tick-age)*dt;
      x = !refresh && (stale || tick === age) ? b.x+b.vx*meetIn+noise : path[tick*2]+noise;
      y = !refresh && (stale || tick === age) ? b.y+(b.vy+CFG.ball.gravity*meetIn/2)*meetIn : path[tick*2+1];
      const finish = stale ? x : flight.landTime < Infinity ? flight.landX+noise : path[flight.ticks*2]+noise;
      const desired = clamp(x-sign*ai.airFlank,p.radius,CFG.W-p.radius);
      const crossing = (p.x-x)*sign > 0 && Math.abs(p.x-desired) > speed*meetIn;
      // Approach on the forward-touch side. If the ball is already too close to cross underneath, leave its lane.
      this.avoid = !threat && crossing && meetIn < ai.airContactTime;
      if (this.avoid) flank = -sign;
      dodgeX = x-flank*(reach+ai.airEscapeGap);
      if (meetIn > ai.airContactTime && ground < 0 && !this.airJump) x = finish;
      this.target = this.avoid ? dodgeX : x-sign*ai.airFlank;
      if (threat && !this.airJump && ground < 0) this.target = x;
      const coverTime = this.skill.coverTime;
      if (b.y < 0 && !this.airJump && meetIn > coverTime) {
        const cover = clamp((meetIn-coverTime)/coverTime,0,.5);
        this.target += (ownGoal-this.target)*cover;
      }
    } else if (this.mode === 'DEFEND') {
      const guard = x*sign-reach+ai.guardGap-(powerGuard ? ai.powerup.guardDepth : 0);
      this.target = sign*Math.max(ownGoal*sign,guard);
      if (flight.goal === 1-this.side && (x-p.x)*sign < 0) this.target = x;
    } else {
      this.target = x+sign*(p.giant > 0 ? ai.powerup.giantFollow : ai.followDistance);
    }
    if (this.freezeFollow && !this.air && flight.goal !== 1-this.side) {
      this.target = x-sign*reach;
      this.mode = 'ATTACK';
    }
    this.target = clamp(this.target,p.radius,CFG.W-p.radius);
    this.targetY = y;

    if (!refresh) return;
    const windup = CFG.player.kickWindup;
    const gap = Math.abs(b.x-p.x);
    const leadTime = this.releaseLead()+windup;
    if (gap > reach+ai.kickLead+(speed+Math.abs(b.vx))*leadTime) return;
    if (this.flexEntry?.id !== 'bicycle' &&
        Math.abs(b.y-p.y) > p.halfSegment+reach+(Math.abs(b.vy)+Math.abs(p.vy))*leadTime) return;
    this.evaluateTouches(p,b,foe,shielding,keeping,proactive,wrongSide && pushing,this.avoid ? dodgeX : this.target);
    if (this.touch === 'WAIT' && this.air && !this.airJump && flight.goal !== 1-this.side &&
        tick*dt <= ai.airContactTime && Math.abs(x-p.x) < reach+ai.airEscapeGap) {
      this.target = clamp(dodgeX,p.radius,CFG.W-p.radius);
      this.avoid = true;
    }
  }

  releaseLead() {
    return this.skill.reaction || CFG.bots.opponentRead.instantRefresh*CFG.step;
  }

  move(out,p,stick,speed=this.skill.speed) {
    this.stick = stick;
    out.move = stick*speed;
    if (!this.hacker) out.facing = p.windup > 0 || p.follow > 0 ? this.sign : Math.sign(stick) || p.facing;
  }

  canJump(p) {
    return p.grounded || p.jumps === 1 && p.vy >= (this.hacker ? -this.skill.airJumpRise : 0) && this.hasJumpTravel(p);
  }

  hasJumpTravel(p) {
    return !this.skill.jumpRange || Math.abs(p.x-this.takeoffX) > p.radius || Math.abs(p.vx) >= CFG.bots.airJumpTravelSpeed;
  }

  jumpInRange(p,b) {
    const range = this.skill.jumpRange;
    return !range || (b.x-p.x)**2+(b.y-p.y)**2 <= range*range;
  }

  crossSpeed(speed) {
    return this.hacker ? Math.min(speed,CFG.player.jumpSpeed) : speed;
  }

  hackerAimLimit() {
    return -Math.asin(CFG.input.jumpUp)+CFG.bots.aimMargin;
  }

  slip(reason,b) {
    this.lastSlip = reason;
    this.mercySlips++;
    if (!this.wallRecovery) return this.skill.lateReaction;
    if (this.slipCount++ === 0) {
      this.slipX = b.x;
      this.slipY = b.y;
    }
    if (reason !== 'second choice' && this.slipWait <= 0) this.slipWait = CFG.bots.stall.mercyTime;
    return Math.min(this.skill.lateReaction,this.slipWait);
  }

  canSlip(delayed=true) {
    return !this.kickoffMercy &&
      (!this.wallRecovery || this.slipCount < CFG.bots.stall.mercyLimit && (!delayed || this.slipWait !== 0));
  }

  readBlock(p,foe,dt) {
    const ai = CFG.bots;
    const near = Math.abs(foe.x-p.x) <= p.radius+foe.radius+ai.blockGap &&
      Math.abs(foe.y-p.y) <= p.halfSegment+foe.halfSegment;
    const direction = Math.sign(this.stick);
    const progress = this.previousX === null ? 0 : (p.x-this.previousX)*direction/dt;
    const obstructed = Math.abs(this.stick) >= ai.blockStick && (foe.x-p.x)*direction > 0 &&
      (this.target-p.x)*direction > ai.deadZone && progress < ai.blockProgress;
    const pushed = p.shoved && (p.shoved === -this.sign || p.shoved !== direction);
    if (p.grounded && near && (obstructed || pushed)) {
      this.blockedFor += dt;
      this.blockGrace = ai.blockGrace;
    } else {
      this.blockGrace -= dt;
      if (!p.grounded || this.blockGrace <= 0) this.blockedFor = 0;
    }
    this.previousX = p.x;
  }

  startEscape(p,b,foe,out,reach,stalled=false) {
    const ai = CFG.bots;
    const ahead = (b.x-p.x)*this.sign;
    const ballSide = Math.sign(b.x-foe.x) || this.sign;
    const foeSide = Math.sign(foe.x-p.x);
    const onBall = b.capsuleDistance(p) <= (reach+ai.shieldReach)**2;
    const pastFoe = foe.x+ballSide*clamp(foe.vx*ballSide*ai.escapeFoeLead,0,reach)+
      ballSide*(p.radius+foe.radius+ai.escapeLandingGap);
    const goalNear = this.nearFinish(b);
    // The contact solver can leave a settled ball one slop above the floor.
    const floorSlop = stalled && this.hacker ? CFG.pinch.slop : 0;
    const settled = Math.abs(b.vx) < CFG.ball.settle && b.y >= CFG.floor-CFG.ball.radius-floorSlop;
    const landing = ahead < 0 && !goalNear && !stalled ? b.x-this.sign*(reach+ai.crossLandingGap) : pastFoe;
    this.mode = 'BLOCKED';
    this.escapeTime = ai.escapeCommit;
    this.targetY = b.y;
    this.crossLaunch = null;
    this.crossRetreat = false;
    if (onBall && ahead >= 0 && this.escapeShot(p,out,ai.escapeLob,this.lobSafe)) {
      this.escape = 'LOB';
      this.target = p.x;
      this.escapeTime = CFG.player.kickWindup+CFG.player.kickFollow;
    } else if (p.grounded && this.jumpWait <= 0 && p.state === 'active' && ballSide === foeSide &&
        landing >= p.radius && landing <= CFG.W-p.radius && b.y >= 0 &&
        (settled || Math.abs(b.x-p.x) <= ai.escapeBallRange)) {
      this.escape = 'JUMP';
      this.target = goalNear ? b.x : landing;
      this.escapeDirection = ballSide;
      this.escapeFoeX = foe.x;
      this.escapeAtGoal = goalNear;
      this.jumpWait = ai.jumpWait;
      out.jump = true;
    } else if (onBall && ahead >= 0) {
      this.escape = 'SHIELD';
      this.target = clamp(p.x-this.sign*ai.escapeShieldGap,p.radius,CFG.W-p.radius);
      this.escapeTime = CFG.player.kickCooldown;
    } else {
      this.escape = 'KEEPER';
      const goal = this.side ? CFG.W-CFG.goalDepth : CFG.goalDepth;
      this.target = goal+this.sign*ai.escapeKeeperGap;
      if ((this.target-p.x)*foeSide > 0 && p.grounded && this.jumpWait <= 0 && p.state === 'active') {
        this.jumpWait = ai.jumpWait;
        out.jump = true;
      }
    }
    if (out.jump) out.crossJump = this.crossSpeed(ai.closeCrossJumpSpeed);
  }

  escapeShot(p,out,angle,safe) {
    if (!safe || p.rocket || this.freezeFollow || p.state !== 'active' || p.cooldown > 0) return false;
    this.steepClear(out,this.sign*Math.cos(angle),-Math.sin(angle));
    return true;
  }

  nearFinish(b) {
    const goal = this.side ? CFG.goalDepth : CFG.W-CFG.goalDepth;
    return Math.abs(goal-b.x) <= CFG.bots.closeFinishRange && b.y > CFG.floor-CFG.goalHeight;
  }

  runEscape(p,b,foe,out,reach,dt) {
    const ai = CFG.bots;
    this.mode = 'BLOCKED';
    if (this.escape === 'JUMP') {
      const direction = this.escapeDirection;
      // Track a blocker who runs underneath, within the original landing corridor.
      const chase = this.escapeAtGoal ? 0 : clamp((foe.x-this.escapeFoeX)*direction,0,ai.escapeSprintGap);
      const landing = clamp(this.target+direction*chase,p.radius,CFG.W-p.radius);
      const braking = CFG.player.braking*(p.grounded ? 1 : CFG.player.airControl);
      const stop = p.x+p.vx*Math.abs(p.vx)/(2*braking);
      this.move(out,p,clamp((landing-stop)/ai.arrival,-1,1));
      const goalNear = this.nearFinish(b);
      if (!p.grounded && p.vy >= 0 && b.capsuleDistance(p) <= (reach+ai.shieldReach)**2 &&
          ((b.x-p.x)*this.sign >= 0 || goalNear)) {
        this.escapeShot(p,out,goalNear ? -ai.clearAngle : ai.escapeLob,goalNear ? this.finishSafe : this.lobSafe);
      }
    } else this.move(out,p,clamp((this.target-p.x)/ai.arrival,-1,1));
    if (!this.hacker && this.escape === 'SHIELD') out.facing = -this.sign;
    this.escapeTime -= dt;
    if (this.escapeTime <= 0) {
      this.escapeWait = CFG.bots.escapeCooldown;
      this.blockedFor = 0;
    }
  }

  proactive(p,b,foe,foeDistance,reach) {
    const ai = CFG.bots, lead = this.skill.chargeLead;
    const toward = (b.x-foe.x)*Math.sign(foe.vx);
    if (!lead || (b.x-CFG.W/2)*this.sign > 0 || !foe.grounded ||
        foe.vx*this.sign > -ai.proactiveSpeed || toward <= 0) return false;
    const closing = (b.vx-foe.vx)*this.sign;
    if (closing <= 0) return false;
    const time = Math.max(0,foeDistance-foe.radius-CFG.ball.radius)/closing;
    const approach = Math.max(0,Math.abs(b.x-p.x)-reach)/(CFG.player.speed*this.skill.speed);
    return time <= lead && approach <= time+lead;
  }

  planCrossing(p,b,speed,reach,dt,path=this.path,ticks=this.flight.ticks) {
    const ai = CFG.bots, c = CFG.player, sign = this.sign;
    const floor = CFG.floor-p.halfSegment-p.radius;
    const runSpeed = Math.max(this.skill.speed,ai.crossMinSpeed)*c.speed;
    const start = this.forecastAge;
    // Keep the takeoff responsive between decisions while the cached ball path still matches play.
    if (start >= ticks || Math.abs(b.x-path[start*2])+Math.abs(b.y-path[start*2+1]) > ai.crossPathTolerance) return null;
    let y = p.y, vy = -speed, steps = 0;
    do {
      vy += c.gravity*dt;
      y += vy*dt;
      steps++;
    } while (y < floor);
    if (start+steps > ticks) return null;
    const ballX = path[(start+steps)*2];
    const target = clamp(ballX-sign*(reach+ai.crossLandingGap),p.radius,CFG.W-p.radius);
    let x = p.x, vx = p.vx;
    y = p.y; vy = -speed;
    for (let i=1; i<=steps; i++) {
      const stick = this.crossingStick(target,x);
      const delta = (stick ? c.acceleration : c.braking)*(i===1 ? 1 : c.airControl)*dt;
      vx += clamp(stick*runSpeed-vx,-delta,delta);
      const nextX = x+vx*dt;
      x = clamp(nextX,p.radius,CFG.W-p.radius);
      if (x !== nextX) vx = 0;
      vy += c.gravity*dt;
      y = Math.min(floor,y+vy*dt);
      const index = (start+i)*2;
      const dx = path[index]-x, dy = Math.max(0,Math.abs(path[index+1]-y)-p.halfSegment);
      if (dx*dx+dy*dy <= reach*reach) return null;
    }
    return (ballX-x)*sign > 0 ? target : null;
  }

  crossingStick(target,x) {
    return -this.sign*clamp((x-target)*this.sign/CFG.bots.arrival,0,1);
  }

  getBehind(p,b,out,gap,reach,opponentNear,dt,anticipate) {
    const ai = CFG.bots, sign = this.sign;
    this.mode = 'GET_BEHIND';
    this.targetY = b.y;
    const launchGap = Math.max(ai.crossLaunchGap,reach+ai.crossSafetyGap);
    const launchX = b.x+sign*launchGap;
    const launch = clamp(launchX,p.radius,CFG.W-p.radius);
    const landingX = b.x-sign*(reach+ai.crossLandingGap);
    if (this.wallRecovery && this.stallWait <= 0 &&
        (launchX !== launch || landingX < p.radius || landingX > CFG.W-p.radius)) {
      this.startUnstick();
      this.unstick(p,b,out,reach,dt);
      return;
    }
    // Keep advancing to the committed point. A ball coming toward us can trigger an early jump.
    this.crossLaunch ??= launch;
    this.target = this.crossLaunch;
    const closing = Math.max(0,(b.vx-p.vx)*sign);
    const tooClose = gap <= reach+ai.crossSafetyGap+closing*dt;
    const arrived = (p.x-this.crossLaunch)*sign <= 0;
    if (this.crossRetreat && (p.x-this.crossLaunch)*sign >= 0) this.crossRetreat = false;
    if (!this.crossRetreat && p.grounded && p.state === 'active' && (tooClose || arrived || anticipate) && this.jumpInRange(p,b)) {
      const speed = this.crossSpeed(opponentNear ? ai.closeCrossJumpSpeed : ai.crossJumpSpeed);
      const landing = this.planCrossing(p,b,speed,reach,dt);
      if (landing !== null) {
        out.jump = true;
        out.crossJump = speed;
        this.jumpWait = ai.jumpWait;
        this.crossing = true;
        this.crossTime = 2*speed/CFG.player.gravity+ai.crossLandingGrace;
        this.target = this.crossLanding = landing;
        this.move(out,p,this.crossingStick(landing,p.x),Math.max(this.skill.speed,ai.crossMinSpeed));
        return;
      }
    }
    // If we cannot take off safely, retreat to a fresh launch point before retrying.
    const braking = CFG.player.braking*(p.grounded ? 1 : CFG.player.airControl);
    const stoppingDistance = closing*closing/(2*braking);
    const unsafe = gap <= reach+ai.crossSafetyGap+stoppingDistance;
    if (!this.crossRetreat && unsafe) {
      this.crossRetreat = true;
      this.crossLaunch = this.target = launch;
    }
    this.move(out,p,this.crossRetreat ? sign : -sign,Math.max(this.skill.speed,ai.crossMinSpeed));
  }

  watchStall(game,b,foe,dt) {
    const cfg = CFG.bots.stall;
    if (foe.frozen > 0) {
      this.stallStatus = 'FROZEN';
      return;
    }
    const foeGap = foe.radius+CFG.ball.radius+CFG.bots.shieldReach;
    const controlled = Math.abs(b.vx) >= cfg.dribbleSpeed && b.vx*foe.vx > 0 &&
      foe.state === 'active' && !game.isBot?.(1-this.side) && b.capsuleDistance(foe) <= foeGap*foeGap;
    // Keep measuring displacement while the intentional juggle pauses enforcement.
    if (this.showboat) {
      this.showboatTime += dt;
      if (this.showboatTime+dt*1e-6 >= cfg.showboat) this.showboat = false;
    } else this.showboatTime = 0;
    this.stallWait = Math.max(0,this.stallWait-dt);
    const displacement = (b.x-this.stallX)**2+(b.y-this.stallY)**2;
    if (controlled || this.stallX === null || displacement >= cfg.radius**2) {
      this.stallX = b.x;
      this.stallY = b.y;
      this.stallTime = this.stallDistance = 0;
    } else {
      if (this.stallWait <= 0) this.stallTime += dt;
      this.stallDistance = displacement;
    }
    this.stallStatus = this.showboat ? 'SHOWBOAT' :
      this.unstickTime > 0 ? 'CLEAR' : controlled ? 'DRIBBLE' : this.stallWait > 0 ? 'COOLDOWN' : 'WATCH';
  }

  startUnstick() {
    this.crossLaunch = null;
    this.crossing = this.crossRetreat = false;
    this.unstickTime = CFG.bots.stall.commit;
    this.stallStatus = 'CLEAR';
  }

  unstick(p,b,out,reach,dt) {
    const ai = CFG.bots, c = CFG.player, sign = this.sign;
    const gap = b.x-p.x;
    this.mode = 'DEFEND';
    this.target = b.x;
    this.targetY = b.y;
    this.unstickTime = Math.max(0,this.unstickTime-dt);
    const stick = clamp(gap/ai.arrival,-1,1);
    this.move(out,p,stick,Math.max(this.skill.speed,ai.crossMinSpeed));
    const windup = c.kickWindup, floor = CFG.floor-p.radius-p.halfSegment;
    const py = Math.min(floor,p.y+p.vy*windup+c.gravity*windup*windup/2);
    const by = Math.min(CFG.floor-CFG.ball.radius,b.y+b.vy*windup);
    if (p.state === 'active' && p.cooldown <= 0 && Math.abs(by-py) <= p.halfSegment+reach &&
        Math.abs(gap+(b.vx-p.vx)*windup) <= reach+ai.kickTolerance) {
      const steep = -ai.steepClearAngle;
      const wrongSide = gap*sign < 0;
      const first = wrongSide ? steep : -ai.clearAngle;
      const second = wrongSide ? -ai.sprintClearAngle : steep;
      copyBall(this.impact,b);
      forecastBall(this.impact,windup,1,null,null,true);
      for (let i=0; i<2; i++) {
        const angle = i === 0 ? first : second;
        this.forecastKick(p,angle,1,ai.clearLookahead);
        if (this.trial.goal === 1-this.side) continue;
        this.steepClear(out,sign*Math.cos(angle),Math.sin(angle));
        this.unstickTime = 0;
        break;
      }
    }
    if (!out.kick && by < py-p.halfSegment-reach && this.jumpWait <= 0 &&
        Math.abs(gap) <= reach && this.canJump(p) && this.jumpInRange(p,b)) {
      out.jump = true;
      this.jumpWait = ai.jumpWait;
    }
    if (this.unstickTime === 0) {
      this.stallWait = ai.stall.cooldown;
    }
  }

  clearPush(p,b,out,gap,reach,dt) {
    const ai = CFG.bots, sign = this.sign;
    this.mode = 'DEFEND';
    this.target = b.x;
    this.targetY = b.y;
    this.move(out,p,-sign,Math.max(this.skill.speed,ai.crossMinSpeed));
    const windup = CFG.player.kickWindup;
    const aimX = -sign*Math.cos(ai.sprintClearAngle), aimY = -Math.sin(ai.sprintClearAngle);
    const burstX = aimX*CFG.kick.burstSpeed;
    const lead = Math.max(0,(b.vx-p.vx)*sign)*(windup-dt)+(b.vx-burstX)*sign*dt;
    const vertical = b.y-p.y+(b.vy-p.vy)*windup;
    if (p.state === 'active' && p.cooldown <= 0 && Math.abs(vertical) <= p.halfSegment+reach &&
        (b.capsuleDistance(p) <= reach*reach || gap <= reach+lead)) {
      // A little horizontal burst can reach a retreating ball as the strike lifts the capsule.
      if (this.pushSafe) this.steepClear(out,aimX,aimY);
      else this.steepClear(out);
    }
  }

  steepClear(out,aimX=this.sign*Math.cos(CFG.bots.steepClearAngle),aimY=-Math.sin(CFG.bots.steepClearAngle)) {
    if (this.hacker) {
      const angle = Math.max(this.hackerAimLimit(),Math.atan2(aimY,Math.abs(aimX)));
      const pull = CFG.input.pullFull;
      releasePull(out,Math.sign(aimX)*Math.cos(angle)*pull,Math.sin(angle)*pull);
      this.lastTouchType = 'normal';
      return;
    }
    // A pull this steep maps to a jump. Use the same kick command and windup as other shots.
    out.kick = out.pulled = true;
    out.power = 1;
    out.aimX = aimX;
    out.aimY = aimY;
    out.facing = this.sign;
  }

  releaseTouch(out) {
    if (this.touchSteep) this.steepClear(out,this.touchAimX,this.touchAimY);
    else {
      const input = CFG.input;
      const pull = input.pullDeadZone+this.touchPull*(input.pullFull-input.pullDeadZone);
      releasePull(out,this.touchAimX*pull,this.touchAimY*pull);
    }
    if (this.hacker) this.lastTouchType = this.touchType;
    else out.facing = this.sign;
    if (out.kick) this.shotReleased = this.touchGuard;
    if (out.kick && this.flexPick && this.touchOnTarget) {
      if (this.flexSafe && this.touchGuard === null) this.safeFinishes++;
      else this.safeFinishes = 0;
    }
  }

  updateOpponentRead(p,b,foe,dt,drawPaths) {
    const ai = CFG.bots, read = ai.opponentRead, skill = this.skill.anticipation;
    this.readCount = 0;
    if (this.readWait > 0 || this.visibleTurn || foe.frozen > 0 || this.shotTime > 0 ||
        this.flight.goal === 1-this.side) return;
    const reach = p.radius+CFG.ball.radius;
    const horizon = read.horizonBase+read.horizonSkill*skill;
    const ticks = Math.min(this.flight.ticks,Math.floor(horizon/dt));
    const charging = (foe.x-b.x)*(foe.vx-b.vx) < -ai.chargeSpeed*foe.radius;
    if (foe.windup <= 0 && foe.grounded && (!charging || Math.abs(foe.x-b.x) > ai.chargeRange) ||
        !this.findOpponentTouch(this.path,ticks,dt,b,p,foe,0,true)) return;
    const touch = this.opponentTouch;
    this.evaluateReturns(p,foe,skill,true,0,drawPaths);
    this.readX = touch.x;
    this.readY = touch.y;
    this.readConfidence = this.returnConfidence;
    // Commit to goal-side space only. Normal interception remains in charge of the ball in reach.
    const goalSide = (touch.x-p.x)*this.sign;
    if (this.returnConfidence < .10 || goalSide < reach*.5 || b.capsuleDistance(p) <= (reach+ai.kickLead)**2) return;
    const target = this.returnGuard;
    if (this.readTarget === null || Math.abs(target-this.readTarget) < read.changeMargin) {
      this.readJumpTime = this.returnGuardTime;
      this.readJumpY = this.returnGuardY;
    }
    if (this.readTarget === null) {
      this.readDeadline = touch.time+Math.min(read.touchGrace,read.recovery[this.tier]);
    } else if (this.readHold > 0 || Math.abs(target-this.readTarget) < read.changeMargin) return;
    this.readTarget = target;
    this.readHold = read.hold;
  }

  watchOpponent(b,foe,dt,anticipation) {
    const ai = CFG.bots, read = ai.opponentRead;
    const turn = Math.abs(b.vx-this.lastBallVx)+Math.abs(b.vy-this.lastBallVy);
    const reach = foe.radius+CFG.ball.radius+Math.abs(b.vx)*dt;
    this.visibleTurn = turn > ai.orbDanger.recheckSpeed &&
      (b.kicker === foe || b.capsuleDistance(foe) < reach*reach);
    this.flightStale ||= this.visibleTurn;
    this.visibleStart = foe.jumps > this.lastFoeJumps || foe.windup > this.lastFoeWindup;
    this.confirmedRead = anticipation && this.visibleTurn && this.readTarget !== null;
    this.lastBallVx = b.vx;
    this.lastBallVy = b.vy;
    this.lastFoeJumps = foe.jumps;
    this.lastFoeWindup = foe.windup;
    if (!anticipation) return;
    this.readHold -= dt;
    this.readWait -= dt;
    this.readDeadline -= dt;
    this.readJumpTime -= dt;
    this.readCue -= dt;
    if (this.skill.reaction === 0 && this.visibleStart && !this.visibleTurn && this.readWait <= 0 &&
        (foe.x-b.x)*this.sign > 0 && Math.abs(b.x-foe.x) < reach*2 &&
        (foe.windup > 0 || b.y < foe.y-foe.halfSegment) &&
        this.reachAt(foe,b.x,b.y,ai.opponentRead.instantRefresh*dt,CFG.player.speed,false)) {
      this.readCue = ai.opponentRead.instantRefresh*dt;
    }
    if (this.visibleTurn || this.readTarget !== null && this.readDeadline <= 0) {
      if (this.readTarget !== null) this.readWait = read.recovery[this.tier];
      this.readTarget = null;
      this.readCount = 0;
    }
  }

  recoverShot(p,b,foe,out,dt) {
    const ai = CFG.bots, read = ai.opponentRead, sign = this.sign;
    this.shotTime -= dt;
    const returning = b.vx*sign < -ai.chargeSpeed;
    const past = (b.x-foe.x)*sign > 2*(foe.radius+CFG.ball.radius) && b.vx*sign >= 0;
    const reach = p.radius+CFG.ball.radius;
    if (this.visibleTurn) this.shotContact = true;
    const loose = this.shotContact && !returning && Math.abs(b.vx) < ai.proactiveSpeed &&
      Math.abs(b.x-p.x) < ai.chargeRange &&
      this.runArrival(p,b.x,CFG.player.speed*this.skill.speed,reach)+CFG.player.kickWindup <
      this.runArrival(foe,b.x,CFG.player.speed,foe.radius+CFG.ball.radius);
    const missed = p.windup <= 0 && (b.x-this.shotX)*sign < CFG.ball.radius && !returning &&
      this.shotTime < read.shotTimeout-CFG.player.kickWindup-read.touchGrace;
    const goalThreat = this.wallRecovery && this.shotContact && returning && this.flight.goal === 1-this.side;
    if (past || loose || missed || this.shotTime <= 0 && !goalThreat) {
      this.shotTime = 0;
      return false;
    }
    if (goalThreat && this.shotTime <= 0) this.shotTime = dt;
    this.mode = 'RECOVER';
    this.orbTarget = null;
    this.target = this.shotGuard;
    this.targetY = b.y;
    if (returning) {
      const time = (p.x-b.x)/b.vx;
      if (time > 0 && time < .65) {
        const y = Math.min(CFG.floor-CFG.ball.radius,b.y+(b.vy+time*CFG.ball.gravity/2)*time);
        if (y >= p.y-p.halfSegment-reach) this.target = clamp(p.x,p.radius,CFG.W-p.radius);
        else if (this.jumpWait <= 0 && this.canJump(p) && this.jumpInRange(p,b) &&
            this.reachAt(p,p.x,y,time,CFG.player.speed)) {
          out.jump = true;
          this.jumpWait = ai.jumpWait;
        }
      }
      if (this.touch === 'KICK' && p.state === 'active' && p.cooldown <= 0 && (b.x-p.x)*sign >= 0 &&
          b.capsuleDistance(p) <= reach*reach) this.releaseTouch(out);
    }
    const gap = (this.target-p.x)*sign;
    const goalward = gap < -ai.deadZone ? -1 : 0;
    this.move(out,p,goalward*sign,1);
    return true;
  }

  read(game,out,dt) {
    const ai = CFG.bots, read = ai.opponentRead;
    const p = game.players[this.side], b = game.ball, foe = game.players[1-this.side];
    const anticipation = this.opponentReads && ai.anticipationEnabled &&
      this.skill.anticipationEnabled !== false && this.skill.anticipation > 0;
    const shotSafety = ai.shotSafetyEnabled && this.skill.shotSafetyEnabled !== false;
    const live = game.roundLiveTime;
    this.kickoffMercy = this.hacker && this.wallRecovery && !game.flexPreview && live <= this.skill.kickoffMercy;
    if (!anticipation && (this.readTarget !== null || this.readCount || this.confirmedRead)) {
      this.readTarget = null;
      this.readCount = this.readCue = 0;
      this.confirmedRead = false;
    }
    if (!shotSafety && this.shotTime > 0) this.shotTime = 0;
    this.shotReleased = null;
    if (anticipation || this.skill.reaction === 0 || this.shotTime > 0) this.watchOpponent(b,foe,dt,anticipation);
    this.control(game,out,dt,anticipation);
    if (this.shotReleased !== null && shotSafety) {
      this.shotTime = read.shotTimeout;
      this.shotGuard = this.shotReleased;
      this.shotX = b.x;
      this.shotContact = false;
      this.mode = 'RECOVER';
      this.target = this.shotGuard;
      this.move(out,p,(p.x-this.shotGuard)*this.sign > ai.deadZone ? -this.sign : 0,1);
    }
    if (this.wallRecovery) {
      const guarding = (this.mode === 'RECOVER' || this.mode === 'DEFEND' && this.stallStatus !== 'CLEAR') &&
        p.state === 'active' && p.frozen <= 0 && foe.frozen <= 0;
      this.guardTime = guarding ? this.guardTime+dt : 0;
    }
    if (this.kickoffMovement && live <= ai.kickoff.time && this.skill.shotSafetyEnabled !== false && !game.flexPreview) {
      this.moveAtKickoff(p,b,foe,out,dt,live);
    }
    if (this.flexPick && !this.flexTouched && (b.kicker === p ||
        b.capsuleDistance(p) <= (p.radius+CFG.ball.radius+CFG.pinch.slop)**2)) this.flexTouched = true;
  }

  moveAtKickoff(p,b,foe,out,dt,live) {
    const ai = CFG.bots, cfg = ai.kickoff, sign = this.sign, reach = p.radius+CFG.ball.radius;
    if (p.state !== 'active' || p.frozen > 0 || this.danger || this.flexMove) return;
    if (this.kickoffX === null || (p.x-this.kickoffX)**2+(p.y-this.kickoffY)**2 >= cfg.displacement**2) {
      this.kickoffX = p.x; this.kickoffY = p.y;
      this.kickoffIdle = 0;
    } else this.kickoffIdle += dt;
    const ahead = (b.x-p.x)*sign;
    const foeFirst = b.capsuleDistance(foe) < (foe.radius+CFG.ball.radius+ai.kickLead)**2;
    const recovering = this.mode === 'RECOVER';
    const defending = this.mode === 'DEFEND' && (foeFirst || this.flight.goal === 1-this.side);
    if (this.hacker && live <= this.skill.kickoffMercy && !recovering && !defending &&
        ahead > reach+ai.kickLead && !out.jump && (live <= dt || this.mode === 'DEFEND' || out.move === 0)) {
      this.mode = 'ATTACK';
      this.target = b.x;
      this.targetY = b.y;
      this.move(out,p,sign);
      return;
    }
    if (out.jump || out.kick || this.crossing || this.escapeTime > 0 || this.unstickTime > 0 ||
        this.flight.goal === 1-this.side) return;
    if (this.kickoffTarget !== null && (Math.abs(this.kickoffTarget-p.x) <= ai.deadZone || !p.grounded)) {
      this.kickoffTarget = null;
    }
    if (this.kickoffTarget === null && this.kickoffIdle >= cfg.idle && p.grounded) {
      const goalSide = defending || recovering || ahead < 0;
      const direction = goalSide ? -sign : sign;
      this.kickoffTarget = clamp(p.x+direction*cfg.spacing,p.radius,CFG.W-p.radius);
      const blocked = Math.abs(foe.x-p.x) < reach+foe.radius && (foe.x-p.x)*direction > 0;
      if (blocked && !defending && !recovering && this.jumpWait <= 0 && this.canJump(p) && this.jumpInRange(p,b)) {
        out.jump = true;
        this.jumpWait = ai.jumpWait;
      }
    }
    if (this.kickoffTarget !== null) {
      this.target = this.kickoffTarget;
      this.move(out,p,Math.sign(this.target-p.x));
    }
  }

  control(game,out,dt,anticipation) {
    const ai = CFG.bots, p = game.players[this.side], b = game.ball, foe = game.players[1-this.side];
    const cfg = ai.powerup;
    const sign = this.sign, reach = p.radius+CFG.ball.radius, ahead = (b.x-p.x)*sign;
    out.jump = out.kick = out.pulled = false;
    out.crossJump = 0;
    out.facing = this.hacker ? 0 : p.facing;
    if (this.skill.jumpRange && p.grounded) this.takeoffX = p.x;
    this.jumpWait -= dt;
    this.kickWait -= dt;
    this.reactionWait -= dt;
    this.escapeWait -= dt;
    if (!this.hacker && p.rocket && this.rocketAge === 0 && p.aimX*sign < 0) {
      // A pickup can arm a clearance that was still in progress.
      p.windup = 0;
      p.strike = false;
    }
    if (p.rocket !== (this.rocketAge > 0) || (foe.frozen > 0) !== this.freezeFollow ||
        (p.giant > 0) !== this.giant || (foe.giant > 0) !== this.foeGiant || foe.rocket !== this.foeRocket) {
      this.reactionWait = 0;
    }
    this.giant = p.giant > 0;
    this.foeGiant = foe.giant > 0;
    this.foeRocket = foe.rocket;
    this.rocketAge = p.rocket ? this.rocketAge+dt : 0;
    this.freezeFollow = foe.frozen > 0;
    if (this.frozen && p.frozen <= 0) this.freezeRecovery = cfg.freezeRecovery;
    this.frozen = p.frozen > 0;
    if (p.state === 'ragdoll' || p.frozen > 0) {
      if (this.flexMove) this.endFlex('aborted');
      this.stick = out.move = this.reactionWait = 0;
      this.blockedFor = this.escapeTime = 0;
      this.escape = '';
      this.orbTarget = null;
      if (this.frozen) {
        this.mode = 'FROZEN';
        this.target = p.x;
        this.targetY = p.y;
      }
      this.previousX = p.x;
      this.crossLaunch = null;
      this.crossing = false;
      this.crossRetreat = false;
      if (!this.frozen) this.unstickTime = 0;
      this.stallStatus = this.frozen ? 'FROZEN' : 'WATCH';
      return;
    }
    if (this.wallRecovery) this.watchStall(game,b,foe,dt);
    const foeX = foe.x-b.x, foeY = foe.y-b.y;
    const foeDistance = Math.hypot(foeX,foeY);
    const opponentNear = foeDistance <= ai.crossOpponentRange;
    const goalLine = this.side ? CFG.W-CFG.goalDepth : CFG.goalDepth;
    const pushing = !this.freezeFollow && opponentNear && b.vx*sign < -ai.crossPushSpeed;
    const wrongSide = ahead < 0 && b.y >= 0;
    const possession = b.capsuleDistance(foe) <= (foe.radius+CFG.ball.radius+cfg.possessionGap)**2;
    const rocketThreat = foe.rocket && possession && (b.x-goalLine)*sign < cfg.rocketThreatRange;
    const giantThreat = foe.giant > 0 && !this.giant &&
      ((b.x-goalLine)*sign <= ai.keeperRange || foeDistance <= cfg.giantRetreat);
    const recovering = this.freezeRecovery > 0;
    const powerGuard = recovering || foe.frozen <= 0 && (rocketThreat || giantThreat);
    this.freezeRecovery = Math.max(0,this.freezeRecovery-dt);
    const proactive = foe.frozen <= 0 && this.proactive(p,b,foe,foeDistance,reach);
    const charge = foeDistance <= ai.chargeRange && (foe.vx*sign < -ai.chargeSpeed ||
      (foeX*sign > 0 && b.vx*sign < -ai.chargeSpeed));
    const inGoalArea = (b.x-goalLine)*sign <= ai.keeperRange;
    const keeping = pushing && (b.x-goalLine)*sign <= ai.crossKeeperRange;
    const guarding = inGoalArea || proactive || (charge && (b.x-CFG.W/2)*sign < 0);
    const shielding = foe.frozen <= 0 && ahead >= 0 && (foe.x-p.x)*sign > 0 && foeDistance <= ai.shieldRange &&
      b.capsuleDistance(p) <= (reach+(this.giant ? cfg.giantShieldGap : ai.shieldReach))**2;
    this.readBlock(p,foe,dt);
    if (this.flexPick) {
      this.flair = game.flexesOff ? 0 : clamp(game.flexFlair ?? this.skill.flair,0,1);
      this.flexCooldown = Math.max(0,this.flexCooldown-dt);
      this.flexOvertime = game.overtime;
    }
    const dangerCfg = ai.orbDanger;
    const age = this.forecastAge+1, path = this.dangerPath;
    const changedShot = game.orb.type && (this.orbTarget || this.danger || this.orbVeto) && this.tier !== 'Rookie' &&
      (age >= this.dangerTicks || Math.abs(b.x-path[age*2])+Math.abs(b.y-path[age*2+1]) > dangerCfg.recheckGap ||
      Math.abs(b.vx-(path[(age+1)*2]-path[age*2])/dt) > dangerCfg.recheckSpeed);
    if (this.hacker) {
      if (this.wallRecovery) {
        // Negative means ready. Zero reserves a normal planning tick as the delay expires.
        this.slipWait = this.slipWait > 0 ? Math.max(0,this.slipWait-dt) : -dt;
        if (this.slipCount && (b.x-this.slipX)**2+(b.y-this.slipY)**2 >= ai.stall.radius**2) {
          this.slipCount = 0;
        }
      }
      const turn = Math.abs(b.vx-this.observedVx)+Math.abs(b.vy-this.observedVy);
      this.observedVx = b.vx;
      this.observedVy = b.vy;
      if (!this.kickoffMercy && !this.danger && turn >= this.skill.fakeSpeed && foeDistance <= ai.chargeRange &&
          b.capsuleDistance(foe) < b.capsuleDistance(p) &&
          this.random() < this.skill.mercy && this.canSlip()) {
        this.reactionWait = Math.max(this.reactionWait,this.slip('late read',b));
        this.touch = '';
      }
    }
    const updated = this.reactionWait <= 0 || changedShot || this.confirmedRead;
    let freshPath = false;
    if (updated) {
      const instant = this.skill.reaction === 0;
      const refresh = !instant || changedShot || this.forecastAge+1 >= ai.opponentRead.instantRefresh || !this.flight.ticks;
      const wasDanger = this.danger;
      const incoming = this.hacker && ahead < ai.keeperRange && (b.x-goalLine)*sign <= ai.keeperRange &&
        b.vx*sign <= -ai.proactiveSpeed;
      if (refresh) {
        this.danger = Boolean(game.orb.type || this.danger || this.dangerQuiet > 0 || incoming) &&
          this.checkOrbDanger(p,b,foe,goalLine,dt);
        this.forecastAge = 0;
        if (this.flexPick) {
          this.flexPick.move = null;
          this.flexEntry = this.selectFlexEntry(game,p,b,foe,guarding,powerGuard);
        }
      } else {
        this.forecastAge++;
        if (this.visibleTurn) {
          this.touch = '';
          this.touchGuard = null;
        }
      }
      if (wasDanger && !this.danger) this.dangerQuiet = dangerCfg.releaseTime;
      this.orbVeto = this.danger || this.dangerQuiet > 0;
      this.decide(p,b,foe,guarding,proactive,wrongSide,pushing,keeping,shielding,powerGuard,game.orb,refresh);
      freshPath = refresh;
      if (anticipation && refresh && !this.confirmedRead) this.updateOpponentRead(p,b,foe,dt,game.botReadDebug || game.dev?.botDebug);
      this.reactionWait = this.skill.reaction*(foe.frozen > 0 ? 1-this.skill.powerupSkill*cfg.freezeReactionScale : 1);
      this.planMode = this.mode;
      this.planX = this.target;
      this.planY = this.targetY;
      if (refresh && this.danger) this.planOrbDefense(p,b,goalLine,CFG.player.speed*(this.giant || this.freezeFollow ? 1 : this.skill.speed),dt);
    } else this.forecastAge++;
    if (this.danger) {
      if (this.flexMove) this.endFlex('aborted');
      this.defendOrbDanger(p,b,game.orb,out,reach,dt);
      return;
    }
    this.dangerQuiet = Math.max(0,this.dangerQuiet-dt);
    this.orbVeto = this.dangerQuiet > 0;
    if (this.shotTime > 0 && this.recoverShot(p,b,foe,out,dt)) return;
    if (this.orbTarget && (!game.orb.type || powerGuard)) this.orbTarget = null;
    const windup = CFG.player.kickWindup;
    const closing = Math.max(0,(p.vx-b.vx)*sign);
    const vertical = b.y-p.y+(b.vy-p.vy)*windup;
    const playable = Math.abs(vertical) <= p.halfSegment+reach;
    const onBall = b.capsuleDistance(p) <= (reach+ai.kickTolerance)**2;
    const lead = Math.min(ai.kickLead,closing*windup+(proactive && closing > 0 ? ai.proactiveReach : 0));
    const powerShot = p.rocket || foe.frozen > 0;
    const ready = p.state === 'active' && p.cooldown <= 0 && playable && (onBall || Math.abs(ahead) <= reach+lead);
    if (this.flexPick && (this.flexMove || this.flexPick.move && freshPath)) {
      const blocked = !this.flair || guarding || powerGuard || this.orbTarget || p.rocket || p.giant > 0 ||
        this.dangerQuiet > 0 || this.flight.goal === 1-this.side || p.state !== 'active' ||
        this.flexOvertime && (this.flexMove?.id === 'juggle' || this.flexMove?.id === 'flick') ||
        this.escapeTime > 0 || this.unstickTime > 0 || this.crossing ||
        !this.showboat && this.stallTime >= ai.stall.time[this.tier];
      if (this.runFlex(game,p,b,foe,out,dt,freshPath,blocked)) {
        if (this.flexStage === 'shot' && this.flexMove?.id === 'bicycle') {
          this.move(out,p,clamp((b.x+b.vx*p.windup-p.x)/ai.arrival,-1,1));
        } else if (this.flexStage !== 'headers' && this.flexStage !== 'air' && this.flexStage !== 'run' &&
            this.flexStage !== 'volley' || out.jump) {
          const setup = this.flexStage === 'pop' || this.flexStage === 'lift';
          this.move(out,p,setup || this.flexMove?.id === 'rainbow' ? sign : out.jump ? 0 : .65*sign);
        }
        return;
      }
    }
    if (powerShot && !this.flexMove && this.touch === 'KICK' && ready && ahead >= -ai.kickTolerance &&
        this.touchAimX*sign >= cfg.rocketMinForward && (!foe.frozen || p.rocket || foe.frozen > windup)) {
      this.releaseTouch(out);
      this.move(out,p,onBall ? 0 : sign,this.freezeFollow ? 1 : this.skill.speed);
      return;
    }
    if (this.hacker && !this.flexMove && !powerShot && ready && this.touch === 'KICK' && ahead >= 0 &&
        (this.touchOnTarget || inGoalArea) && this.kickWait <= 0) {
      if (this.releaseHackerTouch(out,inGoalArea,b)) {
        this.move(out,p,onBall ? sign : clamp((this.planX-p.x)/ai.arrival,-1,1));
        return;
      }
    }
    const stall = ai.stall;
    const watchActive = this.wallRecovery && !this.freezeFollow && !recovering && !this.showboat;
    const stalled = watchActive && this.stallWait <= 0 && this.stallTime >= stall.time[this.tier];
    const abandonKeeper = stalled && this.escape === 'KEEPER';
    if (this.escapeTime > 0 && !abandonKeeper) {
      this.target = this.escapeLanding;
      this.runEscape(p,b,foe,out,reach,dt);
      return;
    }
    this.escape = '';
    if (abandonKeeper) this.escapeTime = 0;
    if (watchActive) {
      const safe = this.flight.goal !== 1-this.side && b.vx*sign >= -ai.chargeSpeed;
      const guardExpired = freshPath && this.guardTime >= stall.guard[this.tier] && !powerGuard &&
        !possession && !onBall && safe && !this.findOpponentTouch(this.path,this.flight.ticks,dt,b,p,foe,0,true);
      // A grounded clearance cannot reach a loose ball through a player blocking the lane.
      if ((stalled || guardExpired) && (foe.x-p.x)*(b.x-foe.x) > 0 &&
          (abandonKeeper || this.blockedFor >= this.skill.blockTime) && p.grounded && this.jumpWait <= 0) {
        this.startEscape(p,b,foe,out,reach,true);
        this.escapeLanding = this.target;
        this.runEscape(p,b,foe,out,reach,dt);
        return;
      }
      // The crossing forecast is solo. A real opponent can keep us off the floor at the landing.
      if (this.crossing && !p.grounded && (this.crossTime -= dt) <= 0 ||
          this.unstickTime <= 0 && (stalled || guardExpired)) this.startUnstick();
      if (this.unstickTime > 0) {
        this.unstick(p,b,out,reach,dt);
        return;
      }
    }
    if (this.crossing && !p.grounded) {
      this.mode = 'GET_BEHIND';
      this.target = this.crossLanding;
      this.move(out,p,this.crossingStick(this.target,p.x),Math.max(this.skill.speed,ai.crossMinSpeed));
      return;
    }
    const crossed = this.crossing && ahead >= 0;
    this.crossing = false;
    if (this.nearFinish(b) && b.capsuleDistance(p) <= (reach+ai.shieldReach)**2 &&
        this.escapeShot(p,out,-ai.clearAngle,this.finishSafe)) {
      this.mode = 'ATTACK';
      this.target = b.x;
      this.targetY = b.y;
      this.move(out,p,0);
      return;
    }
    if (this.escapeWait <= 0 && this.blockedFor >= this.skill.blockTime) {
      this.startEscape(p,b,foe,out,reach);
      this.escapeLanding = this.target;
      this.runEscape(p,b,foe,out,reach,dt);
      return;
    }
    if (this.orbTarget) {
      this.mode = 'ORB';
      this.target = this.orbTarget.x;
      this.targetY = this.orbTarget.y;
      const stick = clamp((this.target-p.x)/ai.arrival,-1,1);
      this.move(out,p,stick);
      if (!powerShot && ready && this.touch === 'KICK' && stick*sign > 0 && ahead >= 0 &&
          ahead < (this.target-p.x)*sign) this.releaseTouch(out);
      return;
    }
    const aboveCapsule = b.y+Math.max(0,b.vy)*windup < p.y-p.halfSegment-reach;
    if (wrongSide && !aboveCapsule && !this.avoid && !recovering) {
      if (!pushing || p.rocket) {
        const foeGap = (p.x-foe.x)*sign;
        const anticipate = proactive && foeGap > 0 && foeGap <= p.radius+foe.radius+CFG.player.speed*ai.proactiveJumpLead;
        this.getBehind(p,b,out,-ahead,reach,opponentNear,dt,anticipate);
        return;
      }
      this.crossLaunch = null;
      this.crossRetreat = false;
      this.clearPush(p,b,out,-ahead,reach,dt);
      return;
    }
    this.crossLaunch = null;
    this.crossRetreat = false;
    this.mode = crossed ? 'ATTACK' : this.planMode;
    this.target = this.planX;
    this.targetY = this.planY;
    const committed = anticipation && this.readTarget !== null && !powerGuard && (!proactive || this.air) && !keeping && !crossed &&
      !shielding && !this.airJump && this.flight.goal !== 1-this.side && !onBall && (this.readTarget-this.target)*sign < 0;
    if (committed) {
      this.mode = 'DEFEND';
      const hedge = .25+.75*this.skill.anticipation;
      this.target += (this.readTarget-this.target)*hedge;
      this.targetY = this.readY;
    } else if (anticipation && this.readCount && this.readConfidence < .10 && !foe.grounded && !this.air &&
        this.mode === 'ATTACK' && ahead >= 0 && onBall) {
      this.target = clamp(this.target+sign*ai.followDistance*this.skill.anticipation,p.radius,CFG.W-p.radius);
    } else if (anticipation && this.readCue > 0 && !powerGuard && !onBall && this.mode === 'ATTACK' &&
        (b.x-goalLine)*sign < CFG.W/2 && ahead > reach && p.vx*sign >= 0) {
      this.target = p.x;
      this.mode = 'DEFEND';
    }
    const braking = CFG.player.braking*(p.grounded ? 1 : CFG.player.airControl);
    const stop = p.x+p.vx*Math.abs(p.vx)/(2*braking);
    const gap = this.target-(this.air ? stop : p.x);
    const holding = this.mode === 'DEFEND' && ahead >= 0 && gap*sign < 0 && b.capsuleDistance(p) <= (reach+ai.kickLead)**2;
    const stepUp = proactive && ahead > reach && !keeping && !giantThreat;
    const holdGround = !this.air && (holding || shielding && gap*sign > 0);
    const sprint = this.giant || foe.frozen > 0;
    const arrival = this.mode === 'ATTACK' ? this.skill.attackArrival ?? ai.arrival : ai.arrival;
    this.move(out,p,stepUp && !this.air ? sign : holdGround || Math.abs(gap) <= Math.min(ai.deadZone,arrival) ? 0 :
      clamp(gap/arrival,-1,1),
      sprint ? 1 : this.skill.speed);
    if (p.state !== 'active') return;

    // Time the cached release locally so a short swing window cannot fall between reactions.
    const clearing = this.mode === 'DEFEND';
    if (!this.flexMove && !powerShot && this.touch === 'KICK' && p.cooldown <= 0 && (clearing || this.kickWait <= 0) && playable &&
        ahead >= 0 && (onBall || ahead <= reach+lead)) {
      if (this.hacker) {
        if (this.kickWait <= 0) this.releaseHackerTouch(out,clearing,b);
      } else if (!clearing && this.random() < this.skill.mistake) this.kickWait = this.skill.reaction;
      else this.releaseTouch(out);
    }
    const prepareJump = committed && this.readJumpTime > 0 && this.readJumpTime < .35 &&
      Math.abs(this.target-p.x) <= reach && this.readJumpY < p.y-p.halfSegment-reach &&
      this.reachAt(p,this.target,this.readJumpY,this.readJumpTime,CFG.player.speed*this.skill.speed);
    if ((prepareJump || this.airJump && !this.avoid && (!committed || (b.x-p.x)*sign <= reach*2)) &&
        this.jumpWait <= 0 && this.canJump(p) && this.jumpInRange(p,b) &&
        (!this.hacker || !out.kick)) {
      out.jump = true;
      this.jumpWait = ai.jumpWait;
    }
  }

  releaseHackerTouch(out,clearing,b) {
    const skill = this.skill;
    if (!clearing && this.random() < skill.mistake+skill.mercy*.25 && this.canSlip()) {
      this.kickWait = this.slip('mistimed touch',b);
      return false;
    }
    if (!clearing && this.hasRunnerUp && this.random() < skill.mercy && this.canSlip(false)) {
      this.touchAimX = this.sign*Math.cos(this.secondAngle);
      this.touchAimY = Math.sin(this.secondAngle);
      this.touchPull = this.secondPull;
      this.touchType = this.secondType;
      this.touchOnTarget = this.secondOnTarget;
      this.touchGuard = this.secondGuard;
      this.touchSteep = false;
      this.hasRunnerUp = false;
      this.slip('second choice',b);
    }
    this.releaseTouch(out);
    return true;
  }

}
