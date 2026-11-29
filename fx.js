// Render-only settings in logical pixels. Existing CFG values also drive the camera and pose.
const DAY_ART = {
  crowdSize: 68, // Fans per tier.
  headRadius: 7.92,
  limbWidth: 5.525,
  torsoWidth: 3.825
};
const THEME_LAYERS = {
  driftingClouds(renderer,c,time,menu,layer) {
    const clouds=renderer.theme.clouds;
    if (!menu && !layer.matchDrift) return;
    // Remove the stationary Day clouds from the flat sky before drawing the drifting set.
    if (menu && layer.replaceBakedClouds) {
      const {scale,marginX,marginY}=renderer;
      c.save();
      c.resetTransform();
      c.fillStyle=renderer.theme.sky[0][1];
      const positions=clouds.positions;
      for (let i=0; i<Math.min(positions.length,CFG.themes.maxLayerItems); i++) {
        const cloud=positions[i], size=cloud[2];
        const left=Math.floor(marginX+(cloud[0]-61*size)*scale);
        const top=Math.floor(marginY+(cloud[1]-23*size)*scale);
        const right=Math.ceil(marginX+(cloud[0]+60*size)*scale);
        const bottom=Math.ceil(marginY+(cloud[1]+14*size)*scale);
        c.fillRect(left,top,right-left,bottom-top);
      }
      c.restore();
    }
    const cfg=CFG.menu;
    const travel=cfg.cloudTravel*(menu ? 1 : layer.matchDrift);
    renderer.drawClouds(c,Math.sin(time*FULL_TURN/cfg.cloudPeriod)*travel);
  },
  twinklingStars(renderer,c,time,menu,layer) {
    const stars=renderer.theme.stars;
    c.fillStyle=layer.color;
    for (let i=0; i<Math.min(stars.length,CFG.themes.maxLayerItems); i++) {
      const star=stars[i], size=star[2]*2;
      c.globalAlpha=(layer.dim ?? 1)*(.56+.19*Math.sin(time*(.61+i%4*.18)+i*2.4));
      c.fillRect(star[0]-star[2],star[1]-star[2],size,size);
    }
    c.globalAlpha=1;
  }
};
const ORB_ART = {
  giant:{label:'GIANT',color:'#ffd477'},
  rocket:{label:'ROCKET KICK',color:'#ff916c'},
  freeze:{label:'FREEZE',color:'#b6edff'}
};
const PICKUP_FONT = '850 19px system-ui, sans-serif';
const JUGGLE_LABELS = ['JUGGLE','JUGGLE x1','JUGGLE x2','JUGGLE x3','JUGGLE x4','JUGGLE x5'];
const FULL_TURN = Math.PI*2;
let goalFlashToken = 0;

function equippedExplosion(id) {
  const {styles,defaultId} = CFG.goal;
  return typeof id === 'string' && Object.hasOwn(styles,id) ? styles[id] : styles[defaultId];
}

function createGoalPreview() {
  return {players:[new Player(0),new Player(1)],ball:new Ball(),orb:{type:''},phase:'goal',
    celebration:new GoalCelebration()};
}

function startGoalPreview(scene, style, scorer, affected, reduced, loadout, audio, sourcePlayers) {
  scene.ball.reset(0);
  scene.ball.x = scorer === 0 ? CFG.W-CFG.goal.goalInset : CFG.goal.goalInset;
  scene.ball.y = CFG.floor-CFG.goalHeight*.46;
  Object.assign(scene,{loadout,audio,humanSide:scorer,clock:0,zoom:1,cx:CFG.W/2,cy:CFG.H/2});
  for (let i=0; i<2; i++) {
    const player = scene.players[i];
    if (!sourcePlayers) {
      player.reset();
      continue;
    }
    // Advance the preview ragdolls using their own buffers, even when the match is paused.
    const {pose,target,doll} = player, source = sourcePlayers[i];
    Object.assign(player,source,{pose,target,doll});
    pose.set(source.pose);
    target.set(source.target);
    doll.points.set(source.doll.points);
    doll.previous.set(source.doll.previous);
    doll.lengths.set(source.doll.lengths);
    doll.lastDt = source.doll.lastDt;
  }
  scene.celebration.start(scene,style,scorer,affected,reduced);
}

class GoalCelebration {
  constructor() {
    this.particles = Array.from({length:CFG.goal.maxParticles}, () => ({}));
    this.effects = Array.from({length:CFG.goal.maxEffects}, () => ({}));
    this.actors = Array.from({length:2}, () => ({pose:new Float64Array(22), tint:''}));
    this.idleCommand = newCommand();
    this.walkCommand = newCommand();
    this.clear();
  }

  clear() {
    this.style = null;
    this.camera = this.flash = null;
    this.particleCount = this.effectCount = 0;
    this.flashAt = -Infinity;
    for (const actor of this.actors) {
      actor.stage = '';
      actor.tint = '';
      actor.selected = false;
    }
  }

  start(scene,style,scorer,affected,reduced) {
    this.clear();
    this.style = style;
    this.age = this.elapsed = this.next = 0;
    const cfg = CFG.goal;
    const available = Math.max(0,cfg.celebrationTime-cfg.endingTime);
    this.timelineScale = clamp(available/style.duration,cfg.minTimelineScale,cfg.maxTimelineScale);
    this.timelineEnd = Math.min(style.duration,available/this.timelineScale);
    this.dir = scorer === 0 ? -1 : 1;
    this.ballX = scene.ball.x;
    this.ballY = scene.ball.y;
    this.x = scorer === 0 ? CFG.W-CFG.goal.goalInset : CFG.goal.goalInset;
    this.y = clamp(scene.ball.y,CFG.floor-CFG.goalHeight+CFG.ball.radius,CFG.floor-CFG.ball.radius);
    this.reduced = reduced;
    this.seed = Math.random()*0x100000000 >>> 0;
    for (let i=0; i<scene.players.length; i++) {
      this.actors[i].selected = Boolean(style.player) &&
        (affected === 'both' || (affected === 'scorer' ? i===scorer : i!==scorer));
    }
    this.step(scene,0);
  }

  random() {
    this.seed = (Math.imul(this.seed,1664525)+1013904223) >>> 0;
    return this.seed/0x100000000;
  }

  step(scene,dt) {
    this.age = this.elapsed/this.timelineScale;
    const end = this.age+1e-9;
    this.particleCount = this.expire(this.particles,this.particleCount,end);
    this.effectCount = this.expire(this.effects,this.effectCount,end);
    this.camera = this.flash = null;
    const player = this.style.player;
    if (player && end >= player.at) {
      for (let i=0; i<scene.players.length; i++) {
        if (this.actors[i].selected) this.moveActor(scene.players[i],this.actors[i],player,dt);
      }
    }
    const events = this.style.events;
    while (this.next < events.length && events[this.next].at <= end && events[this.next].at < this.timelineEnd) {
      this.dispatch(scene,events[this.next++]);
    }
    for (let i=0; i<this.effectCount; i++) {
      const effect = this.effects[i];
      if (effect.event.type === 'camera') this.camera = effect;
      if (effect.event.type === 'flash') this.flash = effect;
    }
  }

  advance(scene,dt,elapsed,left=null,right=null) {
    this.elapsed += elapsed;
    if (this.elapsed+1e-9 >= CFG.goal.celebrationTime) return true;
    this.step(scene,dt/this.timelineScale);
    for (let i=0; i<scene.players.length; i++) {
      const actor = this.actors[i], p = scene.players[i];
      if (actor.stage === 'held' || actor.stage === 'tumble') continue;
      const command = i === 0 ? left : right;
      const cmd = command && !this.controls(i) ? this.walkCommand : this.idleCommand;
      if (cmd === this.walkCommand) {
        cmd.move = command.move ?? 0;
        cmd.jump = Boolean(command.jump);
      }
      p.step(cmd,dt);
      p.syncPose(dt);
      if (actor.stage === 'recover' && p.state === 'active') actor.stage = 'done';
    }
    return false;
  }

  endingOpacity() {
    const tail = CFG.goal.celebrationTime-this.timelineEnd*this.timelineScale;
    return tail > 0 ? clamp((CFG.goal.celebrationTime-this.elapsed)/tail,0,1) : 1;
  }

  effectOpacity() {
    if (this.timelineEnd >= this.style.duration || this.age < this.timelineEnd) return 1;
    return this.endingOpacity();
  }

  expire(pool,count,end) {
    let write = 0;
    for (let read=0; read<count; read++) {
      const item = pool[read];
      if (item.end <= end) continue;
      pool[read] = pool[write];
      pool[write++] = item;
    }
    return write;
  }

  dispatch(scene,event) {
    if (event.type === 'sound') {
      scene.audio?.celebrate(event.cue);
      return;
    }
    if (event.type === 'camera' && this.reduced) return;
    if (event.type === 'flash') {
      if (this.age-this.flashAt < CFG.goal.flashGap) return;
      this.flashAt = this.age;
      if (event.vibrate && !this.reduced) scene.audio?.vibrate(CFG.audio.goalVibration);
    }
    if (event.origin === 'players' || event.origin === 'playersGround') {
      for (let i=0; i<2; i++) {
        if (!this.actors[i].selected) continue;
        const p = scene.players[i];
        this.emit(event,p.pose[0],event.origin === 'playersGround' ? CFG.floor : p.pose[1],true);
      }
    } else {
      const ball = event.origin === 'ball';
      this.emit(event,ball ? this.ballX : this.x,ball ? this.ballY : event.origin === 'ground' ? CFG.floor : this.y,false);
    }
  }

  emit(event,x,y,local) {
    if (event.type === 'burst') {
      this.burst(event,x,y,local);
    } else if (this.effectCount < this.effects.length-2) {
      // Reserve two slots for actor overlays. Replace an existing camera or flash envelope.
      let effect;
      if (event.type === 'camera' || event.type === 'flash') {
        for (let i=0; i<this.effectCount; i++) {
          if (this.effects[i].event.type === event.type) effect = this.effects[i];
        }
      }
      if (!effect) effect = this.effects[this.effectCount++];
      effect.event = event;
      effect.x = x;
      effect.y = y;
      effect.start = this.age;
      effect.end = this.age+event.life;
      effect.seed = this.random();
      if (event.type === 'flash') effect.token = ++goalFlashToken;
    }
  }

  burst(event,x,y,local) {
    const count = Math.ceil(event.count*(this.reduced ? CFG.goal.reducedParticles : 1));
    const palette = event.palette || this.style.palette;
    const inward = event.flow === 'inward';
    for (let i=0; i<count && this.particleCount<this.particles.length; i++) {
      const p = this.particles[this.particleCount++];
      const randomAngle = this.random();
      const rise = event.flow === 'rise';
      const angle = rise ? -Math.PI/2+(randomAngle-.5)*2.25 :
        local || inward ? randomAngle*FULL_TURN : (randomAngle-.5)*2.9-.54;
      const speed = event.speed*(.22+.78*this.random());
      p.x = x;
      p.y = y;
      if (rise) p.x += (this.random()-.5)*(local ? 42 : 95);
      p.vx = Math.cos(angle)*speed*(local || rise ? 1 : this.dir);
      p.vy = Math.sin(angle)*speed;
      p.angle = angle;
      p.spin = (this.random()-.5)*13;
      p.radius = inward ? event.radius*(.23+.77*this.random()) : 0;
      p.start = this.age;
      p.life = event.life*(.52+.48*this.random());
      p.end = p.start+p.life;
      p.size = event.size*(.50+.7*this.random());
      p.variant = i%3;
      p.colorIndex = i%palette.length;
      p.event = event;
    }
  }

  tumble(p,actor,vx,vy,strength) {
    p.doll.start(p.pose,vx,vy,strength,Math.sign(vx || p.facing),CFG.step);
    p.state = 'ragdoll';
    p.blendTime = p.squash = p.impact = 0;
    p.strike = false;
    p.windup = p.follow = p.jumpBuffer = 0;
    actor.stage = 'tumble';
    actor.tint = '';
    actor.trailAt = this.age;
    const recovery = CFG.ragdoll;
    actor.recoverAfter = this.age+clamp(strength*recovery.timePerSpeed,recovery.minTime,recovery.maxTime);
  }

  moveActor(p,actor,fx,dt) {
    const age = this.age;
    const scale = this.reduced ? CFG.goal.reducedPlayerMotion : 1;
    if (!actor.stage) {
      actor.pose.set(p.pose);
      actor.x = p.x;
      actor.y = p.y;
      actor.tint = fx.tint || '';
      if (fx.type === 'launch') {
        // The contact point is behind the goal line. Use its direction and add an upward bias.
        const dx = p.x-this.ballX || this.dir, dy = p.y-this.y;
        const distance = Math.hypot(dx,dy) || 1;
        this.tumble(p,actor,dx/distance*fx.strength*.68*scale,
          (Math.min(0,dy/distance*fx.strength*.38)-fx.lift)*scale,fx.strength*scale);
      } else {
        actor.stage = 'held';
        if (fx.type === 'levitate' || fx.type === 'pull') {
          p.doll.start(p.pose,0,0,0,0,CFG.step);
          p.state = 'ragdoll';
          p.blendTime = p.impact = p.squash = p.follow = 0;
        }
      }
    }
    if (actor.stage === 'held' && age+1e-9 >= fx.release) {
      const vx = (fx.type === 'pull' ? this.dir : p.facing)*fx.strength*.69*scale;
      const vy = (fx.type === 'pull' ? -fx.strength*.35 : 70)*scale;
      this.tumble(p,actor,vx,vy,fx.strength*scale);
    }
    if (actor.stage !== 'held' && fx.trail && age >= actor.trailAt && age-fx.at < 1.0 &&
        (!this.reduced || p.pose[5] < CFG.floor-24)) {
      for (let i=0; i<fx.trail.length; i++) this.burst(fx.trail[i],p.pose[4],p.pose[5],true);
      actor.trailAt = age+CFG.goal.trailGap;
    }
    if (actor.stage === 'tumble') {
      if (dt > 0) p.doll.step(dt);
      this.copyDoll(p);
      const recoveryDeadline = CFG.goal.celebrationTime-CFG.goal.controlLead-CFG.ragdoll.blendTime;
      const forceRecovery = this.elapsed >= recoveryDeadline;
      if (forceRecovery || age >= actor.recoverAfter) this.recoverActor(p,actor,forceRecovery);
      return;
    }
    if (actor.stage !== 'held') return;
    if (fx.type === 'zap') {
      actor.tint = !this.reduced && age-fx.at < .07 ? '#f6ffff' : fx.tint;
      const jitter = this.reduced ? 0 : Math.sin(age*137)*fx.jitter;
      for (let i=0; i<p.pose.length; i+=2) {
        p.pose[i] = actor.pose[i]+jitter*(i<6 ? 1 : .6);
        p.pose[i+1] = actor.pose[i+1]+jitter*.4;
      }
    } else if (fx.type !== 'freeze') {
      if (dt > 0) p.doll.step(dt);
      const progress = clamp((age-fx.at)/(fx.release-fx.at),0,1);
      const lift = Math.sin(Math.min(1,progress*2.65)*Math.PI/2)*fx.lift*scale;
      const pull = fx.type === 'pull' ? progress*progress*.87*scale : 0;
      const angle = fx.spin*progress*scale*this.dir;
      const cos = Math.cos(angle), sin = Math.sin(angle);
      const joints = p.doll.points, prev = p.doll.previous;
      const x = actor.x+(this.x-actor.x)*pull;
      const y = actor.y-lift+(this.y-actor.y)*pull*.65;
      // Drive the torso through the path. Verlet constraints leave the hands and feet free to lag.
      for (let i=0; i<6; i+=2) {
        const dx = actor.pose[i]-actor.x, dy = actor.pose[i+1]-actor.y;
        prev[i] = joints[i];
        prev[i+1] = joints[i+1];
        joints[i] = x+dx*cos-dy*sin;
        joints[i+1] = y+dx*sin+dy*cos;
      }
      this.copyDoll(p);
    }
  }

  copyDoll(p) {
    p.pose.set(p.doll.points);
    p.x = clamp((p.pose[2]+p.pose[4])/2,p.radius,CFG.W-p.radius);
    p.y = Math.min((p.pose[3]+p.pose[5])/2,CFG.floor-p.radius-p.halfSegment);
  }

  recoverActor(p,actor,force) {
    const {headRadius,jointRadius} = CFG.ragdoll;
    const floor = CFG.floor;
    // A tumble can land on any joint. Keep the original pose for the recovery blend.
    if (!force) {
      let landed = false;
      for (let i=1; i<p.pose.length; i+=2) {
        if (p.pose[i] >= floor-(i===1 ? headRadius : jointRadius)) {
          landed = true;
          break;
        }
      }
      if (!landed) return;
    }
    p.vx = p.vy = p.coyote = 0;
    p.grounded = p.y >= floor-p.radius-p.halfSegment;
    p.jumps = p.grounded ? 0 : 1;
    p.state = 'recover';
    actor.stage = 'recover';
  }

  controls(side) {
    const stage = this.actors[side].stage;
    return stage === 'held' || stage === 'tumble' || stage === 'recover';
  }

}

class GoalSprites {
  constructor() {
    const {styles,bot} = CFG.goal;
    const templates = new Map(), brushes = new Map();
    for (const style of [...Object.values(styles),bot]) {
      for (const event of style.events) {
        if (event.type === 'burst') this.add(event,style.palette,templates,brushes);
      }
      for (const event of style.player?.trail || []) this.add(event,style.palette,templates,brushes);
    }
    this.brushes = brushes;
    this.canvas = document.createElement('canvas');
    this.canvas.width = 512;
    this.canvas.height = Math.ceil(templates.size/16)*32;
    const c = this.canvas.getContext('2d');
    for (const {shape,color,angle,index} of templates.values()) {
      c.setTransform(1,0,0,1,index%16*32+16,Math.floor(index/16)*32+16);
      c.rotate(angle);
      c.fillStyle = color;
      if (shape === 'confetti') c.fillRect(-14,-6,28,12);
      else {
        c.beginPath();
        if (shape === 'smoke' || shape === 'flame') {
          c.ellipse(0,0,shape === 'flame' ? 9 : 14,14,0,0,FULL_TURN);
        } else if (shape === 'spark') {
          c.moveTo(0,-15); c.lineTo(3,-4); c.lineTo(12,0); c.lineTo(3,4);
          c.lineTo(0,15); c.lineTo(-3,4); c.lineTo(-12,0); c.lineTo(-3,-4);
        } else if (shape === 'shard') {
          c.moveTo(-5,-15); c.lineTo(10,-6); c.lineTo(7,5); c.lineTo(-8,14);
        } else {
          c.moveTo(-12,-4); c.lineTo(3,-13); c.lineTo(11,1); c.lineTo(4,11); c.lineTo(-8,9);
        }
        c.closePath();
        c.fill();
        if (shape === 'shard' || shape === 'flame') {
          c.globalAlpha = .46;
          c.fillStyle = '#fff6d7';
          c.beginPath();
          if (shape === 'flame') c.ellipse(-2,1,5,9,0,0,FULL_TURN);
          else { c.moveTo(-5,-15); c.lineTo(2,0); c.lineTo(-8,14); }
          c.fill();
          c.globalAlpha = 1;
        }
      }
    }
  }

  add(event,fallback,templates,brushes) {
    const colors = event.palette || fallback, indices = [];
    for (const color of colors) {
      for (let i=0; i<3; i++) {
        const angle = event.shape === 'smoke' ? 0 : i*Math.PI/3;
        const key = event.shape+color+angle;
        if (!templates.has(key)) templates.set(key,{shape:event.shape,color,angle,index:templates.size});
        indices.push(templates.get(key).index);
      }
    }
    brushes.set(event,indices);
  }

  draw(c,p,t,x,y,size) {
    const variant = (p.variant+Math.floor(t*Math.abs(p.spin)))%3;
    const sprite = this.brushes.get(p.event)[p.colorIndex*3+variant];
    c.drawImage(this.canvas,sprite%16*32,Math.floor(sprite/16)*32,32,32,x-size/2,y-size/2,size,size);
  }
}

function stadiumColor(color,palette) {
  if (!palette.tint && palette.brightness === 1) return color;
  const source=parseInt(color.slice(1),16), tint=parseInt(palette.tint.slice(1),16);
  const alpha=(tint&255)/255;
  let result=0;
  for (let shift=16; shift>=0; shift-=8) {
    const base=(source>>shift&255)*palette.brightness;
    result=(result<<8)|Math.round(base*(1-alpha)+(tint>>(shift+8)&255)*alpha);
  }
  return '#'+result.toString(16).padStart(6,'0');
}

function withOpacity(color,opacity) {
  return color+Math.round(opacity*255).toString(16).padStart(2,'0');
}

function combineStadiumTheme(base,season,weather) {
  if (season.id === 'summer' && weather.id === 'clear') return base;
  const tint = (color,key) => {
    for (const palette of [season[key],weather[key]]) {
      if (palette) color=stadiumColor(color,{brightness:1,...palette});
    }
    return color;
  };
  const clouds=base.clouds, pitch=base.pitch;
  const ground = color => tint(stadiumColor(color,{brightness:1,tint:pitch.tint}),'pitch');
  const lights=base.floodlights;
  return {
    ...base, tint, shirts:season.shirts,
    scenery:{...season.scenery,...weather.scenery},
    sky:base.sky.map(([stop,color])=>[stop,tint(color,'sky')]),
    clouds:{...clouds, color:tint(clouds.color,'clouds'),
      opacity:weather.clouds?.opacity ? Math.max(clouds.opacity*.75,weather.clouds.opacity*(lights ? .53 : 1)) : clouds.opacity,
      positions:weather.clouds?.size ? clouds.positions.map(([x,y,size])=>[x,y,size*weather.clouds.size]) : clouds.positions},
    pitch:{...pitch, base:ground(pitch.base), stripe:ground(pitch.stripe), tint:''},
    floodlights:lights && weather.beam ? {...lights,beam:lights.beam.map(([stop,alpha])=>[stop,alpha*weather.beam])} : lights,
    layers:base.layers.map(layer=>layer.type === 'twinklingStars' && weather.stars ? {...layer,dim:weather.stars} : layer),
    outline:{color:'#f1f7ed',width:1.65},
    humanOutline:{color:'#172125',width:1},
    ballOutline:'#e9f3ed'
  };
}

const WEATHER_BRUSHES = {
  rain(c,x,y,size,color) {
    c.fillStyle=color;
    c.beginPath();
    c.moveTo(x,y);
    c.lineTo(x+size*.26,y-size);
    c.lineTo(x+size*.26+1,y-size);
    c.lineTo(x+1,y);
    c.fill();
  },
  snow(c,x,y,size,color) {
    const glow=c.createRadialGradient(x,y,0,x,y,size);
    glow.addColorStop(0,color);
    glow.addColorStop(.4,withOpacity(color,.85));
    glow.addColorStop(1,withOpacity(color,0));
    c.fillStyle=glow;
    c.fillRect(x-size,y-size,size*2,size*2);
  },
  leaves(c,x,y,size,color) {
    c.save();
    c.translate(x,y);
    c.rotate(x+y);
    c.fillStyle=color;
    c.beginPath();
    c.moveTo(-size,0);
    c.quadraticCurveTo(0,-size,size,0);
    c.quadraticCurveTo(size*.15,size*.75,-size,0);
    c.fill();
    c.restore();
  }
};

class StadiumParticles {
  constructor(layers,compact) {
    const cfg=CFG.themes.particles;
    this.left=CFG.goalDepth+CFG.post+14;
    this.width=CFG.W-2*this.left;
    this.height=CFG.floor-7;
    this.layers=layers.filter(layer=>layer.type !== 'ripples');
    this.ripples=[];
    let seed=24971;
    const rand=() => {
      seed=(Math.imul(seed,1664525)+1013904223)>>>0;
      return seed/0x100000000;
    };
    const pad=24;
    this.pad=pad;
    const atlas=document.createElement('canvas');
    const width=this.width+pad*2, period=this.height;
    const ripple=layers.find(layer=>layer.type === 'ripples');
    atlas.width=width;
    atlas.height=this.layers.length*period*2+(ripple ? 36 : 0);
    this.atlas=atlas;
    const c=atlas.getContext('2d');
    for (let depth=0;depth<this.layers.length;depth++) {
      const layer=this.layers[depth], brush=WEATHER_BRUSHES[layer.type], top=depth*period*2;
      const cap=Math.round(cfg[layer.limit]*(compact ? cfg.compactScale : 1));
      c.save();
      c.beginPath();
      c.rect(0,top,width,period);
      c.clip();
      c.globalAlpha=layer.opacity;
      for (let i=0;i<cap;i++) {
        const x=rand()*width, y=top+(i+rand())*period/cap, variation=rand();
        const near=layer.limit === 'rainNear' || layer.limit === 'snowNear';
        const size=layer.type === 'rain' ? (near ? 13 : 8)+variation*7 :
          layer.type === 'snow' ? (near ? 2.25 : 1.4)+variation*1.4 : 2+variation*2;
        brush(c,x,y,size,layer.color);
        // Continue a particle on the opposite edge of the repeating tile.
        if (y-top<size) brush(c,x,y+period,size,layer.color);
        if (top+period-y<size) brush(c,x,y-period,size,layer.color);
      }
      c.restore();
      c.drawImage(atlas,0,top,width,period,0,top+period,width,period);
    }
    if (ripple) {
      this.rippleRow=this.layers.length*period*2;
      c.globalAlpha=ripple.opacity;
      c.strokeStyle=ripple.color;
      for (let i=0;i<4;i++) {
        c.beginPath();
        c.ellipse(14+i*28,this.rippleRow+6,2+i*2.5,1+i*.55,0,0,FULL_TURN);
        c.stroke();
      }
      for (let i=0;i<Math.round(cfg[ripple.limit]*(compact ? cfg.compactScale : 1));i++) {
        this.ripples.push({x:this.left+18+rand()*(this.width-36),y:CFG.floor-4+rand()*26,offset:rand()});
      }
    }
  }

  draw(c,time) {
    const {atlas,left,width,height,pad}=this;
    for (let i=0;i<this.layers.length;i++) {
      const layer=this.layers[i];
      const y=(height-Math.floor(time*layer.speed)%height)%height;
      const x=pad+Math.round(layer.drift ? Math.sin(time*.8+i)*layer.drift*.8 : 0);
      c.drawImage(atlas,x,i*height*2+y,width,height,left,0,width,height);
    }
    for (const ripple of this.ripples) {
      const phase=(time*.95+ripple.offset)%1;
      if (phase>.58) continue;
      c.globalAlpha=1-phase/.65;
      c.drawImage(atlas,Math.floor(phase*6.9)*28,this.rippleRow,28,12,ripple.x-14,ripple.y-6,28,12);
    }
    c.globalAlpha=1;
  }
}

class Renderer {
  constructor(canvas, game, debug=false, goalSprites=null, cover=false,
    conditions={timeOfDay:'day',season:'summer',weather:'clear'}) {
    this.debug=debug;
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d', { alpha: false });
    this.game = game;
    this.cover = cover;
    this.back = document.createElement('canvas');
    this.motion = matchMedia('(prefers-reduced-motion: reduce)');
    this.ink = '#30363a';
    this.goalSprites = goalSprites ?? new GoalSprites();
    this.lastFlashAt = -Infinity;
    this.dust = new Float32Array(CFG.fx.dustCount * 5);
    this.dustIndex = 0;
    this.dustClock = new Float32Array(2);
    this.wasGrounded = [true,true];
    this.labelWidths = {};
    this.flexLimbPose = new Float64Array(22);
    this.ctx.font = PICKUP_FONT;
    for (const type in ORB_ART) {
      const label = ORB_ART[type].label;
      this.labelWidths[label] = Math.ceil(this.ctx.measureText(label).width)+20;
    }
    for (const label of [...HACKER_FLEXES.map(entry=>entry.label),...JUGGLE_LABELS]) {
      this.labelWidths[label] = Math.ceil(this.ctx.measureText(label).width)+20;
    }
    this.clock = 0;
    this.menuClock = 0;
    this.zoom = 1;
    this.cx = CFG.W / 2;
    this.cy = CFG.H / 2;
    this.phase = '';
    this.themeTime = 0;
    this.setTheme(conditions);
    this.resize();
  }

  setTheme(conditions) {
    if (sameStadiumConditions(this.conditions,conditions)) return;
    this.conditions=conditions;
    const season=STADIUM_SEASONS[conditions.season], weather=STADIUM_WEATHER[conditions.weather];
    this.theme=combineStadiumTheme(STADIUM_THEMES[conditions.timeOfDay],season,weather);
    this.weatherLayers=[...(season.layers ?? []),...(weather.layers ?? [])];
    this.weatherTime=0;
    this.cacheWeather();
    const shadow=this.theme.shadow;
    this.shadowColor=withOpacity(shadow.color,shadow.opacity);
    this.lightTime=CFG.themes.lightFade;
    this.themeTime=0;
    if (this.coverScale) this.cacheStadium(this.decoration);
  }

  cacheWeather() {
    if (this.weatherParticles) this.weatherParticles.atlas.width=this.weatherParticles.atlas.height=0;
    this.compactWeather=this.canvas.clientWidth<CFG.themes.particles.compactWidth;
    this.weatherParticles=this.weatherLayers.length ? new StadiumParticles(this.weatherLayers,this.compactWeather) : null;
  }

  startMatch() {
    this.lightTime=this.motion.matches ? CFG.themes.lightFade : 0;
  }

  resize() {
    const dpr = Math.min(devicePixelRatio || 1, CFG.fx.dpr);
    const w = Math.max(1, Math.round(this.canvas.clientWidth * dpr));
    const h = Math.max(1, Math.round(this.canvas.clientHeight * dpr));
    if (this.coverScale && this.canvas.width === w && this.canvas.height === h) return;
    this.canvas.width = w;
    this.canvas.height = h;
    this.scale = Math.min(w / CFG.W, h / CFG.H);
    this.marginX = (w - CFG.W * this.scale) / 2;
    this.marginY = (h - CFG.H * this.scale) / 2;

    this.ctx.fillStyle='#303a3e';
    this.ctx.fillRect(0,0,w,h);

    this.coverScale = this.cover ? Math.max(w/CFG.W,h/CFG.H) : this.scale;
    this.cacheStadium();
    if (this.compactWeather !== (this.canvas.clientWidth<CFG.themes.particles.compactWidth)) this.cacheWeather();
  }

  cacheStadium(decoration=null) {
    this.decoration = decoration;
    this.back.width = Math.max(1, Math.ceil(CFG.W * this.coverScale));
    this.back.height = Math.max(1, Math.ceil(CFG.H * this.coverScale));
    const c = this.back.getContext('2d', {alpha:false});
    c.setTransform(this.back.width / CFG.W, 0, 0, this.back.height / CFG.H, 0, 0);
    this.stadium(c);
    if (this.lights) {
      this.lights.width = this.lights.height = 0;
      this.lights = null;
    }
    if (this.theme.floodlights) {
      this.lights=document.createElement('canvas');
      this.lights.width=this.back.width;
      this.lights.height=this.back.height;
      const lights=this.lights.getContext('2d',{alpha:false});
      // Bake the fully lit stadium once. Only the startup fade blends both versions.
      lights.drawImage(this.back,0,0);
      lights.setTransform(this.back.width/CFG.W,0,0,this.back.height/CFG.H,0,0);
      this.floodlights(lights,this.theme.floodlights);
    }
    this.menuPainted = false;
  }

  line(c, x1, y1, x2, y2, color, width) {
    c.beginPath();
    c.strokeStyle = color;
    c.lineWidth = width;
    c.moveTo(x1, y1);
    c.lineTo(x2, y2);
    c.stroke();
  }

  oval(c, x, y, rx, ry, color) {
    c.beginPath();
    c.ellipse(x, y, rx, ry, 0, 0, Math.PI * 2);
    c.fillStyle = color;
    c.fill();
  }

  stadium(c) {
    const {W:w,H:h,floor:f} = CFG;
    const theme=this.theme, sky=theme.sky, pitch=theme.pitch, scenery=theme.scenery;
    if (sky.length === 2 && sky[0][1] === sky[1][1]) c.fillStyle=sky[0][1];
    else {
      const gradient=c.createLinearGradient(0,0,0,148);
      for (const [stop,color] of sky) gradient.addColorStop(stop,color);
      c.fillStyle=gradient;
    }
    c.fillRect(0,0,w,h);
    const disc=theme.sun ?? theme.moon;
    if (disc) {
      const {x,y,radius,color,shade}=disc;
      this.oval(c,x,y,radius,radius,color);
      if (shade) {
        this.oval(c,x-radius*.28,y-radius*.2,radius*.22,radius*.17,shade);
        this.oval(c,x+radius*.23,y+radius*.28,radius*.18,radius*.15,shade);
      }
    }
    if (theme.clouds.baked) this.drawClouds(c);
    this.tower(c,84);
    this.tower(c,w-84);

    // Paint the three tiers into the same offscreen canvas as the pitch.
    const crowd=theme.crowd;
    const shirts = (theme.shirts ?? ['#986264','#5d7997','#a79b65','#6c8669','#ad7c59','#8d749c','#c5c5b9','#5d8b86'])
      .map(color=>this.sceneColor(color,'crowd'));
    const seats=this.sceneColor('#53616a','stadium'), aisle=this.sceneColor('#697781','stadium');
    const darkFan=this.sceneColor('#29333a','crowd'), lightFan=this.sceneColor('#343e45','crowd');
    const hats=scenery?.hats && this.sceneColor(scenery.hats,'crowd');
    const lights=crowd.lights;
    let seed=71;
    const random=() => {
      seed=(Math.imul(seed,1664525)+1013904223)>>>0;
      return seed/4294967296;
    };
    // Give each tier its own part of each section so the gaps never form empty columns.
    let gapSeed=193;
    const gaps=[new Set(),new Set(),new Set()];
    const clusterSizes=[2,3,2];
    for (let section=0;section<clusterSizes.length;section++) {
      const size=clusterSizes[section];
      for (let row=0;row<gaps.length;row++) {
        const band=section*gaps.length+(row+section)%gaps.length;
        const from=Math.floor(band*DAY_ART.crowdSize/9);
        const to=Math.floor((band+1)*DAY_ART.crowdSize/9);
        gapSeed=(Math.imul(gapSeed,1664525)+1013904223)>>>0;
        const start=from+Math.floor(gapSeed/4294967296*Math.max(0,to-from-size+1));
        for (let seat=start;seat<Math.min(start+size,to);seat++) gaps[row].add(seat);
      }
    }
    for (let row=0;row<3;row++) {
      const y=148+row*38;
      c.fillStyle=seats;
      c.fillRect(0,y,w,39);
      this.line(c,0,y,w,y,aisle,2);
      if (scenery?.snowCap) {
        c.fillStyle=scenery.snowCap;
        c.fillRect(0,y-1,w,2);
      }
      const patches=new Array(DAY_ART.crowdSize).fill(null);
      const patchCount=Math.round(DAY_ART.crowdSize/(4*shirts.length))*shirts.length;
      for (let i=0;i<Math.min(patchCount,patches.length);i++) patches[i]=shirts[i%shirts.length];
      for (let i=patches.length-1;i>0;i--) {
        const j=Math.floor(random()*(i+1));
        [patches[i],patches[j]]=[patches[j],patches[i]];
      }
      for (let i=0;i<DAY_ART.crowdSize;i++) {
        const x=(i+.5)*w/DAY_ART.crowdSize;
        const headY=y+13.5+(random()-.5)*2, r=4.9+(random()-.5)*1.6;
        const silhouette=random()<1/3?darkFan:lightFan;
        if (gaps[row].has(i)) continue;
        this.oval(c,x,headY+10,r+4,7,silhouette);
        this.oval(c,x,headY,r,r,silhouette);
        if (hats && (i+row)%3 === 0) this.oval(c,x,headY-r*.69,r*.92,r*.38,patches[i] || hats);
        if (patches[i]) this.oval(c,x,headY+12,r+1,3,patches[i]);
        if (lights && (i*37+row*17)%DAY_ART.crowdSize < lights.count/3) {
          this.oval(c,x+r*.75,headY+9,lights.size,lights.size,lights.color);
        }
      }
    }

    c.fillStyle=this.sceneColor('#303a3e','stadium');
    c.fillRect(0,262,w,28);
    c.fillStyle='#edf0ed';
    c.textAlign='center';
    c.textBaseline='middle';
    c.font='700 16px system-ui, sans-serif';
    c.fillText('RAGDOLL KICK',w/2,276);

    c.fillStyle=pitch.base;
    c.fillRect(0,290,w,h-290);
    c.fillStyle=pitch.stripe;
    for (let i=-1;i<10;i+=2) {
      const x=i*w/10;
      c.beginPath();
      c.moveTo(w/2+(x-w/2)*.82,290);
      c.lineTo(w/2+(x+w/10-w/2)*.82,290);
      c.lineTo(w/2+(x+w/10-w/2)*1.18,h);
      c.lineTo(w/2+(x-w/2)*1.18,h);
      c.fill();
    }
    if (pitch.tint) {
      c.fillStyle=pitch.tint;
      c.fillRect(0,290,w,h-290);
    }
    if (scenery?.sheen) {
      const reflection=c.createLinearGradient(0,290,0,h);
      reflection.addColorStop(0,'#bad3e000');
      reflection.addColorStop(.28,scenery.sheen);
      reflection.addColorStop(.72,'#bad3e000');
      c.fillStyle=reflection;
      c.fillRect(0,290,w,h-290);
    }
    if (scenery?.frost) {
      c.fillStyle=scenery.frost;
      c.fillRect(0,290,w,3);
      c.fillRect(0,h-21,w,3);
    }
    if (this.decoration?.pitchTint) {
      c.fillStyle=this.decoration.pitchTint;
      c.fillRect(0,290,w,h-290);
    }
    if (this.decoration?.wallTint) {
      const x=CFG.goalDepth+CFG.post, top=f-CFG.goalHeight;
      this.line(c,x,0,x,top,this.decoration.wallTint,3);
      this.line(c,w-x,0,w-x,top,this.decoration.wallTint,3);
    }

    c.beginPath();
    c.rect(0,319,w,h-22-319);
    c.moveTo(w/2,319);
    c.lineTo(w/2,h-22);
    c.moveTo(w/2+78,f);
    c.ellipse(w/2,f,78,34,0,0,Math.PI*2);
    c.rect(-3,f-37,117,74);
    c.rect(w-114,f-37,117,74);
    c.strokeStyle=pitch.lines;
    c.lineWidth=1.6;
    c.stroke();
    this.oval(c,w/2,f,2.5,2,pitch.lines);
    this.goal(c,false);
    this.goal(c,true);
  }

  drawClouds(c, offset = 0) {
    const {positions,color,opacity}=this.theme.clouds;
    c.globalAlpha=opacity;
    for (let i=0; i<Math.min(positions.length,CFG.themes.maxLayerItems); i++) {
      const cloud=positions[i], size=cloud[2];
      const x=cloud[0]+offset*size, y=cloud[1];
      if (opacity === 1) {
        this.oval(c,x-26*size,y,31*size,10*size,color);
        this.oval(c,x+4*size,y-5*size,27*size,15*size,color);
        this.oval(c,x+28*size,y,28*size,10*size,color);
      } else {
        // Fill the joined silhouette once so the translucent lobes don't stack.
        c.beginPath();
        c.moveTo(x+5*size,y);
        c.ellipse(x-26*size,y,31*size,10*size,0,0,FULL_TURN);
        c.moveTo(x+31*size,y-5*size);
        c.ellipse(x+4*size,y-5*size,27*size,15*size,0,0,FULL_TURN);
        c.moveTo(x+56*size,y);
        c.ellipse(x+28*size,y,28*size,10*size,0,0,FULL_TURN);
        c.fillStyle=color;
        c.fill();
      }
    }
    c.globalAlpha=1;
  }

  goal(c,right) {
    const edge=CFG.goalDepth, base=CFG.floor, top=base-CFG.goalHeight;
    c.save();
    if (right) {
      c.translate(CFG.W,0);
      c.scale(-1,1);
    }
    c.fillStyle='#465c4938';
    c.fillRect(CFG.rearPost,top,edge-CFG.rearPost,base-top);
    const net='#f5f7eb73';
    for (let x=CFG.rearPost+10;x<edge;x+=10) this.line(c,x,top,x,base,net,1);
    for (let y=top+11;y<base;y+=11) this.line(c,CFG.rearPost,y,edge,y,net,1);
    c.strokeStyle='#fafbf6';
    c.lineJoin='round';
    if (this.decoration?.frame) {
      this.line(c,edge,top,edge,base,net,1);
      this.line(c,CFG.rearPost,base,edge,base,net,1);
      c.strokeStyle='#fafbf6';
      c.lineWidth=2*CFG.post;
      c.lineCap='round';
      c.beginPath();
      c.moveTo(CFG.rearPost,base);
      c.lineTo(CFG.rearPost,top);
      c.lineTo(edge,top);
      c.stroke();
    } else {
      c.lineWidth=3;
      c.strokeRect(CFG.rearPost,top,edge-CFG.rearPost,base-top);
    }
    c.restore();
  }

  tower(c,x) {
    const y=105;
    this.line(c,x,y,x,151,this.sceneColor('#626d73','stadium'),7);
    c.fillStyle=this.sceneColor('#4f5b63','stadium');
    c.fillRect(x-28,y-11,56,19);
    c.fillStyle=this.sceneColor('#78858b','stadium');
    for (let i=0;i<6;i++) c.fillRect(x-24+i*8,y-7,6,11);
    if (this.theme.scenery?.snowCap) {
      c.fillStyle=this.theme.scenery.snowCap;
      c.fillRect(x-29,y-12,58,2.5);
    }
  }

  sceneColor(color,key) {
    const theme=this.theme;
    const base=stadiumColor(color,theme[key]);
    return theme.tint ? theme.tint(base,key) : base;
  }

  floodlights(c,light) {
    const w=CFG.W, {pool,cone}=light;
    c.save();
    c.beginPath();
    c.rect(0,290,w,CFG.H-290);
    c.clip();
    c.translate(pool.x,pool.y);
    c.scale(pool.rx,pool.ry);
    const poolGradient=c.createRadialGradient(0,0,0,0,0,1);
    for (const [stop,alpha] of pool.stops) poolGradient.addColorStop(stop,withOpacity(light.poolColor,alpha));
    c.fillStyle=poolGradient;
    c.fillRect(-1,-1,2,2);
    c.restore();
    for (let side=0; side<2; side++) {
      c.save();
      if (side) { c.translate(w,0); c.scale(-1,1); }
      const beam=c.createLinearGradient(0,cone[0][1],0,cone[2][1]);
      for (const [stop,alpha] of light.beam) beam.addColorStop(stop,withOpacity(light.beamColor,alpha));
      c.beginPath();
      c.moveTo(cone[0][0],cone[0][1]);
      for (let i=1;i<cone.length;i++) c.lineTo(cone[i][0],cone[i][1]);
      c.closePath();
      c.fillStyle=beam;
      c.fill();
      c.fillStyle=light.lamps;
      for (let i=0;i<6;i++) c.fillRect(60+i*8,98,6,11);
      c.restore();
    }
  }

  drawStadium(c,time,menu,light) {
    c.drawImage(this.lights && light === 1 ? this.lights : this.back,0,0,CFG.W,CFG.H);
    if (this.lights && light < 1) {
      c.globalAlpha=light;
      c.drawImage(this.lights,0,0,CFG.W,CFG.H);
      c.globalAlpha=1;
    }
    const layers=this.theme.layers;
    for (let i=0; i<Math.min(layers?.length ?? 0,CFG.themes.maxLayers); i++) {
      const layer=layers[i];
      THEME_LAYERS[layer.type]?.(this,c,time,menu,layer);
    }
    this.weatherParticles?.draw(c,this.motion.matches ? 0 : this.weatherTime);
  }

  groundShadow(c,x,rx,ry,heightScale=1) {
    const shadow=this.theme.shadow;
    this.oval(c,x+shadow.x*heightScale,CFG.floor+shadow.y,rx*heightScale*shadow.stretch,
      ry*heightScale*shadow.spread,this.shadowColor);
  }

  stickPath(c,a) {
    c.beginPath();
    c.moveTo(a[2],a[3]); c.lineTo(a[4],a[5]);
  }

  limbsPath(c,a) {
    c.beginPath();
    c.moveTo(a[8],a[9]); c.lineTo(a[6],a[7]); c.lineTo(a[2],a[3]);
    c.lineTo(a[10],a[11]); c.lineTo(a[12],a[13]);
    c.moveTo(a[16],a[17]); c.lineTo(a[14],a[15]); c.lineTo(a[4],a[5]);
    c.lineTo(a[18],a[19]); c.lineTo(a[20],a[21]);
  }

  stickStroke(c,width,kit,edge) {
    c.lineWidth=width+1.7; c.strokeStyle=edge; c.stroke();
    c.lineWidth=width; c.strokeStyle=kit; c.stroke();
  }

  doll(c,p,left,top,right,showMarker=p.side===0,tint='',loadout=null,isPlayer=p.side===0,isBot=false) {
    let a=p.pose, rotation=0;
    const flex=p.flexPose ?? p.flexExit;
    if (flex && !tint) {
      const active=Boolean(p.flexPose), age=active ? p.flexPoseAge : p.flexExitAge;
      const t=clamp(age/flex.duration,0,1), exit=active ? 1 : clamp(p.flexExitTime/flex.exitTime,0,1);
      const fade=exit*exit*(3-2*exit);
      const blend=Math.sin(Math.PI*t)**2*fade;
      const direction=p.flexDirection, r=CFG.player.radius;
      const sweep=flex.rotation*(flex.id === 'bicycle' ? t*t*(3-2*t) : Math.sin(Math.PI*t)**2);
      rotation=(sweep < -Math.PI ? sweep+FULL_TURN : sweep)*direction*fade;
      if (this.motion.matches) rotation=0;
      this.flexLimbPose.set(a);
      a=this.flexLimbPose;
      if (flex.id === 'bicycle') {
        a[16]-=direction*r*.85*blend; a[17]-=r*.55*blend;
        a[20]+=direction*r*1.10*blend; a[21]-=r*1.75*blend;
      } else if (flex.id === 'juggle') {
        a[0]-=direction*r*.55*blend; a[1]-=r*.25*blend;
        a[2]-=direction*r*.19*blend;
        a[8]-=direction*r*.55*blend; a[9]-=r*.50*blend;
        a[12]+=direction*r*.55*blend; a[13]-=r*.50*blend;
      } else if (flex.id === 'rainbow') {
        a[16]+=direction*r*.55*blend; a[17]-=r*.86*blend;
        a[20]-=direction*r*.82*blend; a[21]-=r*1.30*blend;
      } else {
        a[20]+=direction*r*.68*blend; a[21]-=r*1.30*blend;
      }
    }
    const color=loadout?.stickman && loadout.stickman !== 'white' ? SHOP_ITEMS.get(loadout.stickman)?.art : null;
    const hat=loadout?.hats && loadout.hats !== 'none' ? SHOP_ITEMS.get(loadout.hats)?.art : null;
    const frozen=p.frozen>0;
    const kit=tint || (frozen?(isPlayer?'#c9f3ff':'#5ca7c6'):(color?.body ?? (isPlayer?'#fff':'#30363a')));
    const edge=tint || frozen?'#264956':(color?.edge ?? (isPlayer?'#252d32':'#23292d'));
    const face=isPlayer?edge:'#fff';
    const shoulderX=a[2],shoulderY=a[3],hipX=a[4],hipY=a[5];
    const r=DAY_ART.headRadius;
    const headAngle=Math.atan2(a[0]-shoulderX,shoulderY-a[1]);
    // Preserve head lag through the joint angle and seat the head on the shoulder.
    const headX=shoulderX+Math.sin(headAngle)*r;
    const headY=shoulderY-Math.cos(headAngle)*r;
    const art=CFG.dollArt;
    const squash=clamp(p.squash/CFG.pose.maxSquash,0,1)*art.squash+p.impact*art.impact;
    const stretch=p.follow/CFG.player.kickFollow*art.stretch;
    const upright=p.state==='active' ? 1 : clamp(p.blendTime/CFG.ragdoll.blendTime,0,1);
    const feetY=p.y+p.radius+p.halfSegment;
    const anchorY=hipY+(feetY-hipY)*upright;
    const scaleX=art.scale*p.bodyScale*(1+squash*.8-stretch*.35);
    const scaleY=art.scale*p.bodyScale*(1-squash+stretch);
    c.save();
    if (rotation) {
      c.translate(hipX,hipY);
      c.rotate(rotation);
      c.translate(-hipX,-hipY);
    }
    c.translate(hipX,anchorY);
    c.scale(scaleX,scaleY);
    c.translate(-hipX,-anchorY);
    c.lineCap=c.lineJoin='round';
    const outline=!tint && !frozen ? (isPlayer ? this.theme.humanOutline :
      isBot ? this.theme.botOutline : this.theme.outline) : null;
    if (outline) {
      c.strokeStyle=outline.color;
      const rim=1.7+outline.width*2;
      this.stickPath(c,a);
      c.lineWidth=DAY_ART.torsoWidth+rim;
      c.stroke();
      this.limbsPath(c,a);
      c.lineWidth=DAY_ART.limbWidth+rim;
      c.stroke();
    }
    this.stickPath(c,a);
    this.stickStroke(c,DAY_ART.torsoWidth,kit,edge);
    this.limbsPath(c,a);
    this.stickStroke(c,DAY_ART.limbWidth,kit,edge);
    if (color && !tint && !frozen) {
      for (let i=8; i<=20; i+=4) {
        this.line(c,a[i],a[i+1],a[i]+(a[i-2]-a[i])*.22,a[i+1]+(a[i-1]-a[i+1])*.22,
          color.accent,DAY_ART.limbWidth);
      }
      this.oval(c,a[12],a[13]-1,1.25,.72,kit);
    }
    c.translate(headX,headY);
    c.rotate(headAngle);
    c.scale(p.facing,1);
    if (outline) this.oval(c,0,0,r+1+outline.width,r+1+outline.width,outline.color);
    this.oval(c,0,0,r+1,r+1,edge);
    this.oval(c,0,0,r,r,kit);
    const eyeRadius=r*.8/4.5;
    this.oval(c,-r*.37,-r*.23,eyeRadius,eyeRadius,face);
    this.oval(c,r*.45,-r*.23,eyeRadius,eyeRadius,face);
    c.beginPath();
    c.arc(r*.04,r*.04,r*.36,.18*Math.PI,.82*Math.PI);
    c.lineWidth=r*.85/4.5;
    c.strokeStyle=face;
    c.stroke();
    if (color?.shine && !tint && !frozen) this.line(c,-4.6,-4.5,-1.4,-6,color.shine,1.25);
    if (hat) drawCosmeticHat(c,hat,p,this.motion.matches);
    c.restore();

    if (p.rocket) this.orb(c,hipX-p.facing*(p.radius+3),hipY,8,'rocket');
    if (showMarker) {
      const x=clamp(hipX+(headX-hipX)*scaleX,left+7,right-7);
      const y=Math.max(top+5,anchorY+(headY-anchorY-r-6-(hat?.marker ?? 0))*scaleY-4);
      c.beginPath();
      c.moveTo(x-4.5,y);
      c.lineTo(x+4.5,y);
      c.lineTo(x,y+5);
      c.closePath();
      c.fillStyle='#303a3e';
      c.fill();
      c.lineJoin='round';
      c.lineWidth=1;
      c.strokeStyle='#fff';
      c.stroke();
    }
  }

  ball(c,b,skin,scale=1) {
    const r=CFG.ball.radius*scale;
    c.save(); c.translate(b.x,b.y);
    if (b.contacts?.squash || b.contacts?.stretch) {
      const {squash,stretch,axis} = b.contacts;
      const cfg = CFG.pinch;
      const strain = stretch ? cfg.stretch*stretch/cfg.stretchTime : -squash;
      c.rotate(axis);
      c.scale(1+strain,1-strain*.5);
      c.rotate(-axis);
    }
    c.rotate(b.angle); c.scale(r/14,r/14);
    if (this.theme.ballOutline) this.oval(c,0,0,15.25,15.25,this.theme.ballOutline);
    const art = skin && skin !== 'classic' ? SHOP_ITEMS.get(skin)?.art : null;
    if (art) {
      drawCosmeticBall(c,art);
      c.restore();
      return;
    }
    this.oval(c,0,0,14,14,'#30363a');
    this.oval(c,0,0,12.4,12.4,'#f7f8f2');
    c.beginPath(); c.moveTo(0,-6); c.lineTo(5.7,-1.8); c.lineTo(3.5,4.8);
    c.lineTo(-3.5,4.8); c.lineTo(-5.7,-1.8); c.fillStyle=this.ink; c.fill();
    for (let i=0;i<5;i++) {
      this.line(c,0,-5,0,-11.8,this.ink,1.4);
      c.rotate(Math.PI*2/5);
    }
    c.restore();
  }
  drawCelebration(c,goal,players,now) {
    const opacity = goal.effectOpacity();
    for (let i=0; i<goal.effectCount; i++) this.drawGoalEffect(c,goal,goal.effects[i],opacity);
    for (let i=0; i<goal.particleCount; i++) {
      const p = goal.particles[i], event = p.event, t = goal.age-p.start;
      const progress = t/p.life;
      let x = p.x+p.vx*t, y = p.y+p.vy*t+event.gravity*t*t*.5;
      if (event.flow === 'inward') {
        const radius = p.radius*(1-progress)**1.4;
        const angle = p.angle+t*(2.5+event.speed*.024);
        x = p.x+Math.cos(angle)*radius;
        y = p.y+Math.sin(angle)*radius*.68;
      }
      let size = p.size;
      if (event.shape === 'smoke') size *= .55+1.2*progress;
      if (event.shape === 'flame') size *= 1.15-.55*progress;
      if (x+size < 0 || x-size > CFG.W || y+size < 0 || y-size > CFG.H) continue;
      c.globalAlpha = opacity*Math.min(1,(1-progress)/event.fade)*(event.shape === 'smoke' ? .55 : 1);
      this.goalSprites.draw(c,p,t,x,y,size);
    }
    if (goal.style.player?.type === 'freeze') {
      for (let i=0; i<2; i++) {
        if (goal.actors[i].stage === 'held') this.drawIce(c,players[i]);
      }
    }
    c.globalAlpha = 1;
    const flash = goal.flash;
    if (!flash) return;
    if (this.lastFlashToken !== flash.token) {
      this.lastFlashToken = flash.token;
      this.flashAllowed = now-this.lastFlashAt >= CFG.goal.flashGap*1000;
      if (this.flashAllowed) this.lastFlashAt = now;
    }
    if (this.flashAllowed) {
      const {event} = flash;
      const cap = goal.reduced || this.motion.matches ? CFG.goal.reducedFlash : CFG.goal.flashCap;
      c.save();
      c.resetTransform();
      c.globalAlpha = opacity*Math.min(event.alpha,cap,CFG.goal.flashCap)*(1-(goal.age-flash.start)/event.life)**1.3;
      c.fillStyle = event.color;
      c.fillRect(0,0,this.canvas.width,this.canvas.height);
      c.restore();
    }
  }

  drawGoalEffect(c,goal,effect,opacity) {
    const {event,x,y,seed} = effect;
    const t = (goal.age-effect.start)/event.life, fade = 1-t;
    const dir = goal.dir;
    c.globalAlpha = opacity*fade;
    c.lineCap = c.lineJoin = 'round';
    if (event.type === 'ring') {
      c.beginPath();
      c.arc(x,y,10+event.radius*(1-fade*fade),0,FULL_TURN);
      c.strokeStyle = event.color;
      c.lineWidth = Math.max(1,event.width*fade);
      c.stroke();
    } else if (event.type === 'crack') {
      const length = event.radius*Math.min(1,t*8);
      c.strokeStyle = event.color;
      c.lineWidth = event.width;
      c.beginPath(); c.moveTo(x,y+2);
      for (let i=1; i<=12; i++) {
        const dx = length*i/12*dir, dy = Math.sin(seed*18+i*12.1)*12+8;
        c.lineTo(x+dx,y+dy);
        if (i%3 === 0) {
          c.lineTo(x+dx+dir*length*.08,y+dy+15+i);
          c.moveTo(x+dx,y+dy);
        }
      }
      c.stroke();
    } else if (event.type === 'bolt') {
      c.globalAlpha = opacity*Math.min(1,fade*1.65);
      c.beginPath(); c.moveTo(x-dir*33,-8);
      for (let i=1; i<8; i++) {
        c.lineTo(x+Math.sin(seed*23+i*19.4)*29,y*i/8);
      }
      c.lineTo(x,y);
      c.lineTo(x+dir*24,y+12);
      c.strokeStyle = event.color; c.lineWidth = event.width; c.stroke();
      c.strokeStyle = event.core; c.lineWidth = event.width*.36; c.stroke();
    } else if (event.type === 'streak') {
      c.beginPath();
      for (let i=0; i<13; i++) {
        const a = (i-6)*.21+seed*.23;
        const rx = Math.cos(a)*dir, ry = Math.sin(a);
        const distance = event.radius*(.13+t*.66)*(1+(i%3)*.14);
        c.moveTo(x+rx*distance,y+ry*distance);
        c.lineTo(x+rx*(distance+event.radius*.22*fade),y+ry*(distance+event.radius*.22*fade));
      }
      c.strokeStyle = event.color; c.lineWidth = event.width*fade+.5; c.stroke();
    } else if (event.type === 'meteor') {
      const bx = x+dir*198*(1-t*t), by = y-(y+140)*(1-t*t);
      c.globalAlpha = opacity;
      this.line(c,bx+dir*91,by-185,bx,by,event.color,event.radius*.74);
      this.line(c,bx+dir*40,by-104,bx,by,event.core,event.radius*.38);
      this.oval(c,bx,by,event.radius,event.radius*.83,event.color);
      this.oval(c,bx-dir*8,by+6,event.radius*.66,event.radius*.64,event.core);
    } else if (event.type === 'vortex') {
      const r = event.radius*Math.min(1,t*8,fade*9), center = x+dir*r*.26;
      c.globalAlpha = opacity*Math.min(1,t*7,fade*9);
      this.oval(c,center,y,r*.72,r*.70,event.color);
      c.strokeStyle = event.core;
      for (let i=0; i<4; i++) {
        c.beginPath();
        c.ellipse(center,y,r*(.52+i*.16)+1,r*(.26+i*.115)+1,-.33,t*8+i*1.7,t*8+i*1.7+4.45);
        c.lineWidth = event.width*(1-i*.17);
        c.stroke();
      }
      this.oval(c,center,y,Math.max(.1,r*.24),Math.max(.1,r*.24),'#100d1d');
    } else if (event.type === 'wave') {
      const edge = x+dir*t*event.radius;
      c.beginPath(); c.moveTo(x,y); c.lineTo(edge+dir*event.width*.5,y);
      c.lineTo(edge,y-event.width); c.lineTo(x,y-event.width*.19); c.closePath();
      c.fillStyle = event.color; c.fill();
      this.line(c,edge-dir*event.width*.52,y-8,edge,y-event.width,event.core,8*fade+2);
    } else if (event.type === 'cloud') {
      this.drawGoalCloud(c,event,x,y,dir,t,opacity);
    }
  }

  drawGoalCloud(c,event,x,y,dir,t,opacity) {
    const growth = Math.min(1,.24+3.3*t), r = event.radius*growth;
    const cx = x+dir*r*.46, top = y-r*(.33+.91*Math.sqrt(t));
    c.globalAlpha = opacity*Math.min(1,(1-t)*2);
    this.oval(c,cx,y-11,r*.88,r*.20,event.color);
    this.oval(c,cx,(y+top)/2,r*.24,(y-top)*.58,event.color);
    this.oval(c,cx+dir*r*.05,(y+top)/2,r*.11,(y-top)*.43,event.core);
    this.oval(c,cx,top+r*.08,r*.88,r*.30,event.color);
    this.oval(c,cx-dir*r*.47,top-r*.05,r*.38,r*.34,event.color);
    this.oval(c,cx+dir*r*.44,top-r*.09,r*.41,r*.33,event.color);
    this.oval(c,cx+dir*r*.09,top-r*.23,r*.49,r*.40,event.color);
    this.oval(c,cx+dir*r*.16,top-r*.28,r*.37,r*.28,event.core);
    this.oval(c,cx+dir*r*.55,top-r*.13,r*.24,r*.20,event.core);
  }

  drawIce(c,p) {
    const x = p.pose[4], y = p.pose[1];
    c.save();
    c.translate(x,y);
    c.scale(p.bodyScale,p.bodyScale);
    c.translate(-x,-y);
    c.globalAlpha = .46;
    c.beginPath(); c.moveTo(x-23,y+14); c.lineTo(x-12,y-16); c.lineTo(x+15,y-19);
    c.lineTo(x+26,y+16); c.lineTo(x+17,y+60); c.lineTo(x-17,y+55); c.closePath();
    c.fillStyle = '#9de7ff'; c.fill();
    c.strokeStyle = '#e9fcff'; c.lineWidth = 3; c.stroke();
    this.line(c,x-16,y+9,x+17,y+27,'#f5fdff',3);
    this.line(c,x+17,y+27,x+5,y+56,'#f5fdff',2);
    c.restore();
  }

  orb(c,x,y,r,type) {
    this.oval(c,x,y,r+1,r+1,this.ink);
    this.oval(c,x,y,r-1,r-1,ORB_ART[type].color);
    c.save();
    c.translate(x,y);
    c.scale(r/15,r/15);
    c.lineCap=c.lineJoin='round';
    if(type==='giant'){
      this.line(c,-6,0,6,0,this.ink,3);
      this.line(c,0,-6,0,6,this.ink,3);
    }else if(type==='rocket'){
      c.beginPath();
      c.moveTo(2,-9); c.lineTo(-6,2); c.lineTo(-1,2);
      c.lineTo(-2,9); c.lineTo(6,-2); c.lineTo(1,-2);
      c.closePath(); c.fillStyle=this.ink; c.fill();
    }else{
      this.line(c,0,-8,0,8,this.ink,2);
      this.line(c,-7,-4,7,4,this.ink,2);
      this.line(c,-7,4,7,-4,this.ink,2);
    }
    c.restore();
  }

  flame(c,b,speed) {
    if(!speed)return;
    const r=CFG.ball.radius;
    const length=CFG.fx.flameLength*clamp(b.flame/CFG.powers.flameTime,.25,1);
    c.save();
    c.translate(b.x,b.y);
    c.rotate(Math.atan2(b.vy,b.vx));
    c.fillStyle='#f87838';
    c.beginPath();
    c.moveTo(0,-r*.85); c.lineTo(-length,-r*.28); c.lineTo(-length*.7,0);
    c.lineTo(-length*.9,r*.40); c.lineTo(0,r*.85);
    c.closePath(); c.fill();
    c.fillStyle='#ffd36c';
    c.beginPath();
    c.moveTo(0,-r*.6); c.lineTo(-length*.64,0); c.lineTo(0,r*.55);
    c.closePath(); c.fill();
    c.restore();
  }

  pickupLabel(c,g,left,right,top) {
    const art=ORB_ART[g.pickupType];
    this.popupLabel(c,art.label,art.color,g.pickupTime,g.pickupX,g.pickupY,left,right,top);
  }

  popupLabel(c,label,color,time,px,py,left,right,top) {
    c.font=PICKUP_FONT;
    c.textAlign='center';
    c.textBaseline='middle';
    const width=this.labelWidths[label];
    const x=clamp(px,left+width/2+4,right-width/2-4);
    const y=Math.max(top+32,py);
    c.globalAlpha=Math.min(1,time*6);
    c.fillStyle='#303a3e';
    c.fillRect(x-width/2,y-14,width,28);
    c.fillStyle=color;
    c.fillText(label,x,y);
    c.globalAlpha=1;
  }

  footDust(c,dt) {
    const cfg=CFG.fx, dust=this.dust;
    for(let i=0;i<this.game.players.length;i++){
      const p=this.game.players[i];
      this.dustClock[i]-=dt;
      const landed=p.grounded && !this.wasGrounded[i];
      const sprint=p.grounded && Math.abs(p.vx)>cfg.dustThreshold && this.dustClock[i]<=0;
      if(dt>0 && (landed || sprint)){
        this.dustClock[i]=cfg.dustInterval;
        for(let k=0;k<(landed?4:1);k++){
          const id=this.dustIndex*5;
          this.dustIndex=(this.dustIndex+1)%cfg.dustCount;
          dust[id]=p.x;
          dust[id+1]=CFG.floor-2;
          dust[id+2]=(landed?(Math.random()*2-1):-Math.sign(p.vx))*cfg.dustSpeed;
          dust[id+3]=-(.25+Math.random()*.55)*cfg.dustSpeed;
          dust[id+4]=cfg.dustLife;
        }
      }
      this.wasGrounded[i]=p.grounded;
    }
    for(let i=0;i<dust.length;i+=5){
      if(dust[i+4]<=0)continue;
      const t=dust[i+4]/cfg.dustLife;
      dust[i]+=dust[i+2]*dt;dust[i+1]+=dust[i+3]*dt;dust[i+4]-=dt;
      c.globalAlpha=t*.42;
      this.oval(c,dust[i],dust[i+1],5-t*2,3-t,'#d0d1b5');
    }
    c.globalAlpha=1;
  }

  botOverlay(c,g=this.game) {
    c.save();
    c.font='bold 16px system-ui, sans-serif';
    c.textAlign='center';
    c.textBaseline='middle';
    for (let i=0;i<2;i++) {
      if (!g.auto && i === g.humanSide) continue;
      const bot=g.bots[i], p=g.players[i], color=i ? '#ffce75' : '#85e7ff';
      if (!bot) continue;
      c.fillStyle=color;
      c.beginPath();
      for (let j=0; bot.flight.ticks>0 && j<=bot.flight.ticks; j+=CFG.bots.interceptStride) {
        const x=bot.path[j*2], y=bot.path[j*2+1];
        c.moveTo(x+1.7,y);
        c.arc(x,y,1.7,0,Math.PI*2);
      }
      c.fill();
      if (bot.readCount) {
        const color = i ? '#ffa5e1' : '#cef78c';
        const size = bot.returnPath.length;
        let top = -1, next = -1;
        for (let j=0;j<bot.readCount;j++) {
          if (top < 0 || bot.readWeights[j] > bot.readWeights[top]) { next = top; top = j; }
          else if (next < 0 || bot.readWeights[j] > bot.readWeights[next]) next = j;
        }
        c.fillStyle = color;
        c.beginPath();
        for (let route=top;route>=0;route=route === top ? next : -1) {
          for (let j=1;j<=bot.readTicks[route];j++) {
            const x=bot.readPaths[route*size+j*2], y=bot.readPaths[route*size+j*2+1];
            c.moveTo(x+2,y);
            c.arc(x,y,2,0,Math.PI*2);
          }
        }
        c.moveTo(bot.readX+5,bot.readY);
        c.arc(bot.readX,bot.readY,5,0,Math.PI*2);
        c.fill();
        c.fillText('Read '+Math.round(bot.readConfidence*100)+'%',bot.readX,bot.readY-15);
      }
      if (bot.touch) {
        const x=bot.touchX, y=bot.touchY;
        const span=bot.touch === 'KICK' ? 24+bot.touchPull*14 : 38;
        this.line(c,x,y,x+bot.touchAimX*span,y+bot.touchAimY*span,color,2);
        c.fillStyle=color;
        c.fillText(bot.hacker && bot.touch === 'KICK' ? bot.touchType : bot.touch,x,y-17);
      }
      this.line(c,p.x,p.y,bot.target,bot.targetY,color,1);
      c.beginPath();
      c.arc(bot.target,bot.targetY,8,0,Math.PI*2);
      c.strokeStyle=color;
      c.lineWidth=2;
      c.stroke();
      const y=95+(g.auto ? i*(g.bots[0]?.flexPick ? 66 : 46) : 0);
      const powers=(p.giant > 0 ? ' GIANT' : '')+(p.rocket ? ' ROCKET' : '')+
        (p.frozen > 0 ? ' FROZEN' : g.players[1-i].frozen > 0 ? ' FREEZE ACTIVE' : '');
      const orb=bot.orbTarget && g.orb.type ? ORB_ART[g.orb.type].label+' '+Math.round(g.orb.x) : '—';
      const danger=(bot.danger ? ' DANGER' : '')+'  ORB VETO '+(bot.orbVeto ? 'ON' : 'OFF');
      c.fillStyle='#18232ded';
      const width=bot.hacker ? 916 : 730;
      c.fillRect((CFG.W-width)/2,y-11,width,22);
      c.fillStyle=color;
      c.fillText((i ? 'R' : 'L')+'  '+bot.mode+(bot.escape ? ' / '+bot.escape : '')+
        '     ○ target '+Math.round(bot.target)+','+Math.round(bot.targetY)+
        '     stick '+Math.abs(bot.stick).toFixed(2)+'     orb '+orb+'     powers'+(powers || ' —')+'    '+danger+
        (bot.hacker ? '  |  '+(bot.touch === 'KICK' ? bot.touchType : bot.lastTouchType)+'  slips '+bot.mercySlips+
          (bot.lastSlip ? ' ('+bot.lastSlip+')' : '') : ''),CFG.W/2,y);
      c.fillStyle='#18232ded';
      c.fillRect((CFG.W-width)/2,y+12,width,18);
      c.fillStyle=color;
      const stall = CFG.bots.stall;
      c.fillText('STALL '+(bot.wallRecovery ? bot.stallStatus+' '+bot.stallTime.toFixed(1)+'/'+stall.time[bot.tier]+
        's '+Math.sqrt(bot.stallDistance).toFixed(0)+'/'+stall.radius+'px  |  GUARD '+bot.guardTime.toFixed(1)+
        '/'+stall.guard[bot.tier]+'s  REC '+Math.max(0,bot.shotTime).toFixed(1)+'s  CLEAR '+bot.unstickTime.toFixed(1)+
        's  |  SHOW '+bot.showboatTime.toFixed(1)+'/'+stall.showboat+'s'+(bot.hacker ?
          '  |  MERCY '+bot.slipCount+'/'+stall.mercyLimit+' '+Math.max(0,bot.slipWait).toFixed(2)+'s' : '') : 'OFF')+
        '  |  ANT '+(bot.opponentReads && CFG.bots.anticipationEnabled ? bot.skill.anticipation.toFixed(2) : 'OFF'),
        CFG.W/2,y+21,width-12);
      if (bot.flexPick) {
        c.fillStyle='#18232ded';
        c.fillRect((CFG.W-width)/2,y+31,width,18);
        c.fillStyle=color;
        const choice = bot.lastFlex ? (bot.flexPreferred ? 'SHOWBOAT PREFERRED  |  ' : '')+
          bot.lastFlex.name+' '+bot.flexResult.toUpperCase()+
          '  |  FLEX '+bot.flexScore.toFixed(2)+' / NORMAL '+bot.flexNormal.toFixed(2) : '';
        const status = bot.flexReason ? 'FLEX BLOCKED: '+bot.flexReason : '';
        c.fillText(choice && status ? choice+'  |  '+status : choice || status,CFG.W/2,y+40,width-12);
      }
    }
    c.restore();
  }

  drawMenu(dt,loadout) {
    if (this.decoration) this.cacheStadium();
    const still = this.motion.matches;
    if (still && this.menuPainted && loadout === this.menuLoadout) return;
    this.menuLoadout = loadout;
    if (!this.menuPlayers) {
      this.menuPlayers = [new Player(0),new Player(1)];
      this.menuBall = {x:0,y:0,angle:0};
    }

    const c = this.ctx, cfg = CFG.menu, ball = this.menuBall;
    const tau = Math.PI*2;
    if (!still) {
      this.menuClock += dt;
      this.weatherTime += dt;
    }
    const time = still ? 0 : this.menuClock;
    const ballPhase = time*tau/cfg.ballPeriod;
    const travel = Math.sin(ballPhase)*cfg.ballTravel;
    ball.x = (cfg.playerX[0]+cfg.playerX[1])/2+travel;
    ball.y = CFG.floor-CFG.ball.radius-Math.abs(Math.sin(ballPhase*2))*cfg.ballLift;
    ball.angle = travel/CFG.ball.radius;

    if (!this.menuPainted) {
      c.fillStyle = '#303a3e';
      c.fillRect(0,0,this.canvas.width,this.canvas.height);
      this.menuPainted = true;
    }
    c.save();
    c.setTransform(this.scale,0,0,this.scale,this.marginX,this.marginY);
    this.drawStadium(c,time,true,1);
    for (let i = 0; i < this.menuPlayers.length; i++) {
      const player = this.menuPlayers[i];
      player.x = cfg.playerX[i];
      player.breath = time*tau/cfg.idlePeriod+i*Math.PI;
      player.lean = Math.sin(player.breath)*cfg.sway;
      player.head = -player.lean*.5;
      player.makePose();
      player.pose.set(player.target);
      this.groundShadow(c,player.x,22,4.6);
      this.doll(c,player,0,0,CFG.W,false,'',i === 0 ? loadout : null);
    }
    this.groundShadow(c,ball.x,CFG.ball.radius*.92,3);
    this.ball(c,ball,loadout?.balls);
    c.restore();
  }

  hitboxes(c,showBall) {
    const {game:g} = this, b = g.ball, cfg = CFG.dev;
    const top = CFG.floor-CFG.goalHeight;
    c.save();
    c.lineWidth = cfg.outlineWidth;
    c.strokeStyle = '#c4ff9d';
    c.beginPath();
    for (const p of g.players) {
      c.roundRect(p.x-p.radius,p.y-p.halfSegment-p.radius,p.radius*2,
        (p.radius+p.halfSegment)*2,p.radius);
    }
    c.stroke();
    if (showBall) {
      if (b.contacts.held || b.contacts.grace) c.strokeStyle = b.contacts.held ? '#ffae66' : '#82ece7';
      c.beginPath();
      c.arc(b.x,b.y,CFG.ball.radius,0,Math.PI*2);
      c.stroke();
    }
    c.strokeStyle = '#c4ff9d';
    for (let side=0; side<2; side++) {
      c.save();
      if (side) { c.translate(CFG.W,0); c.scale(-1,1); }
      c.beginPath();
      c.moveTo(CFG.goalDepth+CFG.post,top);
      c.arc(CFG.goalDepth,top,CFG.post,0,Math.PI/2);
      c.lineTo(CFG.rearPost+CFG.post,top+CFG.post);
      c.lineTo(CFG.rearPost+CFG.post,CFG.floor);
      c.stroke();
      c.restore();
    }
    const vx = b.vx*cfg.velocityTime, vy = b.vy*cfg.velocityTime;
    const length = Math.hypot(vx,vy);
    if (showBall && length > 0) {
      const size = Math.min(cfg.arrowSize,length/2);
      const dx = vx/length*size, dy = vy/length*size;
      const x = b.x+vx, y = b.y+vy;
      c.beginPath();
      c.moveTo(b.x,b.y);
      c.lineTo(x,y);
      c.moveTo(x-dx+dy/2,y-dy-dx/2);
      c.lineTo(x,y);
      c.lineTo(x-dx-dy/2,y-dy+dx/2);
      c.stroke();
    }
    c.restore();
  }

  draw(dt,now,g=this.game) {
    MatchRules.run(g.rules?.config ?? BASE_CFG,this.drawScene,this,dt,now,g);
  }

  drawScene(dt,now,g) {
    const modifier = g.modifier;
    const decoration = modifier?.frame || modifier?.pitchTint || modifier?.wallTint ? modifier : null;
    if (this.decoration !== decoration) this.cacheStadium(decoration);
    this.menuPainted = false;
    const c=this.ctx, b=g.ball, cfg=CFG.fx, still=this.motion.matches;
    const preview = g !== this.game, camera = preview ? g : this;
    const ballOpacity = preview ? 1 : g.ballOpacity();
    const ballScale = CFG.goal.ballFadeScale+(1-CFG.goal.ballFadeScale)*ballOpacity;
    const w=CFG.W,h=CFG.H;
    const cover = preview && this.cover;
    const baseScale = this.coverScale;
    const viewW = cover ? this.canvas.width/baseScale : w, viewH = cover ? this.canvas.height/baseScale : h;
    const marginX = cover ? 0 : this.marginX, marginY = cover ? 0 : this.marginY;
    const phase=g.phase==='paused'?g.beforePause:g.phase;
    if(!preview && (this.round!==g.round || (phase==='result' && this.phase!=='result'))){
      this.round=g.round;
      this.dust.fill(0);
      this.dustClock.fill(0);
      this.wasGrounded.fill(true);
      if (this.phase === 'goal') {
        this.cx=w/2;
        this.cy=h/2;
      }
      this.zoom=Math.min(this.zoom,still?1:cfg.zoom);
    }
    if(g.phase==='paused' || g.phase==='result') dt=0;
    camera.clock+=dt;
    if (!preview) this.phase=phase;
    const goal = phase === 'goal' && g.celebration.style ? g.celebration : null;
    const cue = !still && goal?.camera;
    const bump = cue ? goal.effectOpacity()*clamp((cue.end-goal.age)/cue.event.life,0,1) : 0;
    const punch = cue ? cue.event.punch*bump : 0;
    const dest=still ? 1 : cfg.zoom+(cue ? cue.event.zoom*bump : 0);
    const gain=1-Math.exp(-cfg.follow*dt);
    camera.zoom+=(dest-camera.zoom)*gain;
    const z=camera.zoom, edgeX=viewW/(2*z), edgeY=viewH/(2*z);
    const firstX=g.players[0].pose[4], secondX=g.players[1]?.pose[4] ?? firstX;
    const targetX=(b.x*2+firstX+secondX)*.25;
    const cameraBallY=Math.max(CFG.ball.radius,b.y);
    const targetY=(cameraBallY+CFG.floor)*.5;
    camera.cx+=(targetX+(cue ? (goal.x-targetX)*punch : 0)-camera.cx)*gain;
    camera.cy+=(targetY+(cue ? (goal.y-targetY)*punch : 0)-camera.cy)*gain;
    const amp=cue ? bump*bump*cue.event.shake : 0;
    const centerX=clamp(camera.cx,edgeX,w-edgeX), centerY=clamp(camera.cy,edgeY,h-edgeY);
    const cx=clamp(centerX+Math.sin(camera.clock*CFG.goal.shakeRateX)*amp,edgeX,w-edgeX);
    const cy=clamp(centerY+Math.cos(camera.clock*CFG.goal.shakeRateY)*amp,edgeY,h-edgeY);
    const scale=baseScale*z;
    // The viewport clip is fixed even as the camera moves inside it.
    const clipLeft=Math.ceil(marginX), clipTop=Math.ceil(marginY);
    const dx=marginX+viewW/2*baseScale-cx*scale, dy=marginY+viewH/2*baseScale-cy*scale;
    if (cover) { g.renderX=dx; g.renderY=dy; g.renderScale=scale; }
    c.save();
    c.beginPath();
    c.rect(clipLeft,clipTop,this.canvas.width-clipLeft*2,this.canvas.height-clipTop*2);
    c.clip();
    c.setTransform(scale,0,0,scale,dx,dy);
    let light=1;
    const themeCfg=CFG.themes;
    if (this.lights && !preview && this.lightTime<themeCfg.lightFade) {
      this.lightTime=still ? themeCfg.lightFade : Math.min(themeCfg.lightFade,this.lightTime+dt);
      const fade=this.lightTime/themeCfg.lightFade;
      light=themeCfg.lightStart+(1-themeCfg.lightStart)*fade*(2-fade);
    }
    this.themeTime+=dt;
    this.weatherTime+=dt;
    this.drawStadium(c,still ? 0 : this.themeTime,false,light);
    for(let i=0;i<g.players.length;i++){
      const a=g.players[i].pose, scale=Math.max(.42,1-Math.max(0,CFG.floor-Math.max(a[17],a[21]))/h);
      this.groundShadow(c,a[4],22,4.6,scale);
    }
    if (ballOpacity > 0) {
      c.globalAlpha=ballOpacity;
      this.groundShadow(c,b.x,CFG.ball.radius*.92*ballScale,3);
      c.globalAlpha=1;
    }
    if(!preview && !still && phase!=='result')this.footDust(c,dt);
    if (g.orb.type) {
      const {x,y,type,life} = g.orb;
      const cfg = CFG.powers;
      this.orb(c,x,y,cfg.orbRadius,type);
      if (life < cfg.expireRingTime) {
        c.beginPath();
        c.arc(x,y,cfg.orbRadius+cfg.expireRingInset+cfg.expireRingTravel*life/cfg.expireRingTime,0,Math.PI*2);
        c.lineWidth = cfg.expireRingWidth;
        c.strokeStyle = '#ffffffb3';
        c.stroke();
      }
    }
    const loadout = g.auto ? null : g.loadout;
    const human = g.auto ? 0 : g.humanSide;
    for(let i=0;i<g.players.length;i++) {
      const kit = g.twoPlayers ? g.loadouts[i] : i === human ? loadout : null;
      this.doll(c,g.players[i],cx-edgeX,cy-edgeY,cx+edgeX,g.twoPlayers || i === human,
        goal?.actors[i].tint,kit,i === human,!g.twoPlayers && i !== human);
    }
    if (ballOpacity > 0) {
      c.globalAlpha=ballOpacity;
      const speed=Math.hypot(b.vx,b.vy);
      if(b.flame>0 && !still)this.flame(c,b,speed);
      else if(!still && phase!=='result' && speed>cfg.trailSpeed){
        const len=Math.min(CFG.ball.radius*3,speed/cfg.trailSpeed*CFG.ball.radius);
        this.line(c,b.x-b.vx/speed*len,b.y-b.vy/speed*len,b.x,b.y,'#f2f3e944',CFG.ball.radius*1.3);
      }
      this.ball(c,b,loadout?.balls,ballScale);
      c.globalAlpha=1;
    }
    if(goal) this.drawCelebration(c,goal,g.players,now);
    if(g.pickupType)this.pickupLabel(c,g,cx-edgeX,cx+edgeX,cy-edgeY);
    for (const p of g.players) {
      if (p.flexPopupTime > 0 && p.flexPopup) {
        const label=p.flexPopup.id === 'juggle' ? JUGGLE_LABELS[Math.min(5,p.flexPopupCount)] : p.flexPopup.label;
        this.popupLabel(c,label,'#ffdf8a',p.flexPopupTime,p.x,p.y-p.radius-p.halfSegment-36,
          cx-edgeX,cx+edgeX,cy-edgeY);
      }
    }
    if((!preview || g.flexPreview) && !g.twoPlayers && !g.training && (this.debug || g.dev?.botDebug))this.botOverlay(c,g);
    if(g.dev?.hitboxes)this.hitboxes(c,ballOpacity === 1);
    c.restore();

    const top=cy-edgeY+(clipTop-marginY)/scale;
    const above=ballOpacity>0 && b.y+CFG.ball.radius<=top;
    if (clipTop && (above || camera.hadHighBall)) {
      c.fillStyle='#303a3e';
      c.fillRect(0,0,this.canvas.width,clipTop);
    }
    camera.hadHighBall=above;
    if (above) {
      const size=cfg.highBallArrow;
      const x=clamp(b.x,cx-edgeX+size+2,cx+edgeX-size-2);
      const y=cfg.highBallInset;
      c.save();
      c.setTransform(scale,0,0,scale,dx,0);
      c.globalAlpha=ballOpacity*Math.max(cfg.highBallMinAlpha,1-(top-b.y-CFG.ball.radius)/cfg.highBallFade);
      c.beginPath();
      c.moveTo(x,y);
      c.lineTo(x+size,y+size);
      c.lineTo(x-size,y+size);
      c.closePath();
      c.fillStyle='#f7f8f2';
      c.fill();
      c.strokeStyle=this.ink;
      c.lineWidth=2;
      c.stroke();
      c.restore();
    }
  }
}
