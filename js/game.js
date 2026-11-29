'use strict';
const POWER_TYPES = ['giant','rocket','freeze'];
const MATCH_TWISTS = new Map(BASE_CFG.twists.entries.map(entry => [entry.id,entry]));

class MatchRules {
  constructor(modifier) {
    this.modifier = MATCH_TWISTS.get(modifier) ?? null;
    this.config = BASE_CFG;
    if (!this.modifier) return;
    const config = this.config = {...BASE_CFG};
    for (const [path,operation,value] of this.modifier.overrides) {
      const [group,field] = path.split('.');
      const source = field ? BASE_CFG[group] : BASE_CFG;
      if (field && config[group] === source) config[group] = {...source};
      const target = field ? config[group] : config;
      const key = field ?? group;
      target[key] = operation === 'multiply' ? source[key]*value : value;
    }
  }

  static run(config, action, receiver, a, b, c, d) {
    const previous = CFG;
    CFG = config;
    try { return action.call(receiver,a,b,c,d); }
    finally { CFG = previous; }
  }
}

class Game {
  constructor(auto=false,difficulty=BASE_CFG.difficulty,random=Math.random,rightDifficulty=difficulty,humanSide=0,modifier=null,
    canUseHacker=() => false) {
    this.auto = auto;
    this.twoPlayers = false;
    this.training = false;
    this.humanSide = humanSide;
    this.random = random;
    this.canUseHacker = canUseHacker;
    this.rules = new MatchRules(modifier);
    this.withRules(() => {
      this.opponent = new Player(1);
      this.players = [new Player(0),this.opponent];
      this.bots = difficulty === null ? [null,null] :
        [this.makeBot(0,difficulty),this.makeBot(1,rightDifficulty)];
      this.loadouts = [null,null];
      this.commands = [newCommand(),newCommand()];
      this.ball = new Ball();
      this.scores = [0,0];
      this.orb = {type:'',x:0,y:0,life:0};
      this.celebration = new GoalCelebration();
      this.round = 0;
      this.botModifier = this.modifier;
      this.resetMatch();
    });
  }
  get loadout() { return this.loadouts[this.humanSide]; }
  set loadout(value) { this.loadouts[this.humanSide] = value; }
  get modifier() { return this.rules?.modifier ?? null; }

  makeBot(side,tier) {
    return new Bot(side,availableBotTier(tier,this.canUseHacker()),this.random,this.modifier !== null);
  }

  enforceTierUnlock() {
    if (this.canUseHacker()) return;
    for (let i=0;i<this.bots.length;i++) {
      if (this.bots[i]?.tier === 'Hacker') {
        this.withRules(() => { this.bots[i] = this.makeBot(i,'Legend'); });
        this.devNoRewards = true;
      }
    }
  }

  withRules(action) {
    return MatchRules.run(this.rules.config,action,this);
  }

  leaveMatch() {
    this.rules = new MatchRules();
  }

  isBot(side) {
    return !this.training && !this.twoPlayers && (this.auto || side !== this.humanSide);
  }

  setTraining(enabled) {
    if (enabled === this.training) return;
    this.training = enabled;
    if (enabled) {
      this.auto = this.twoPlayers = false;
      this.bots.fill(null);
      this.players.pop();
    } else this.players.push(this.opponent);
  }

  setTrainingOrbs(enabled) {
    this.trainingOrbs = enabled;
    this.clearOrb();
    this.orbWait = this.rules.config.powers.firstSpawnDelay;
  }

  resetTrainingBall() {
    this.withRules(() => this.resetPracticeRound());
  }

  setTrainingModifier(id) {
    this.rules = new MatchRules(id);
    this.setTrainingOrbs(this.trainingOrbs);
    this.resetTrainingBall();
  }

  resetPracticeRound() {
    const paused = this.phase === 'paused';
    this.audio?.quiet();
    this.kickoff(false);
    this.ballFadeIn = CFG.goal.ballFadeIn;
    if (paused) this.pause();
  }

  testTrainingGoal() {
    this.withRules(() => {
      this.audio?.quiet();
      this.ball.reset(0);
      this.ball.x = CFG.W-CFG.goal.goalInset;
      this.ball.y = CFG.floor-CFG.goalHeight*.46;
      this.goal(0);
    });
  }

  restart(modifier=this.modifier?.id, tier=null) {
    this.rules = new MatchRules(modifier);
    this.enforceTierUnlock();
    this.withRules(() => {
      for (let i=0;i<this.bots.length;i++) {
        const difficulty = i === 1 && tier || this.bots[i]?.tier;
        if (difficulty && (this.botModifier !== this.modifier || i === 1 && tier)) {
          this.bots[i] = this.makeBot(i,difficulty);
        }
      }
      this.botModifier = this.modifier;
      this.resetMatch();
    });
  }

  resetMatch() {
    this.audio?.quiet();
    this.recorder?.reset();
    this.remaining = CFG.match.duration;
    this.scores.fill(0);
    this.overtime = false;
    this.scorer = -1;
    this.combo = 0;
    this.comboTime = 0;
    this.progressRecorded = false;
    this.progressEvents = {orbs:0,freeze:0,rocket:0,early:0};
    this.devNoProgress = Boolean(this.dev?.goalTarget && this.dev.goalTarget !== CFG.goal.affected);
    this.clearOrb();
    this.kickoff(true);
    if (this.training) {
      this.ballFadeIn = CFG.goal.ballFadeIn;
      this.trainingExplosion = null;
      this.trainingOrbs = false;
    }
    this.orbWait = CFG.powers.firstSpawnDelay;
    this.devNoRewards = Boolean(this.training || (!this.twoPlayers && this.dev?.botOff) || this.dev?.freezeTimer);
  }
  scheduleOrb() {
    const {spawnMin,spawnMax} = CFG.powers;
    this.orbWait = spawnMin + this.random()*(spawnMax-spawnMin);
  }
  clearOrb() {
    this.orb.type = '';
    this.orb.life = 0;
  }
  clearPowers(keepFlame=false) {
    this.pickupType = '';
    this.pickupTime = 0;
    for (const p of this.players) p.clearPowers(this.phase !== 'result' && CFG.powers.permanentGiant);
    if (!keepFlame) this.ball.flame = 0;
  }
  kickoff(first, drift = this.training ? 0 : this.random()<.5 ? -1 : 1) {
    this.celebration.clear();
    this.round++;
    this.roundLiveTime = 0;
    this.ball.reset(drift);
    this.ballScored = false;
    this.ballFadeIn = 0;
    for (let i=0;i<this.players.length;i++) {
      this.players[i].reset();
      this.bots[i]?.reset(first);
    }
    this.phase = this.training ? 'play' : 'countdown';
    this.phaseTime = this.training ? 0 : first ? CFG.match.countdown : CFG.match.resetDelay;
    if (this.training) this.scorer = -1;
    this.freeze = 0;
    this.clearPowers();
    if (CFG.powers.permanentGiant) {
      for (const player of this.players) {
        player.makePose();
        player.pose.set(player.target);
      }
    }
    this.count = -1;
  }
  resetDevRound() {
    this.devNoProgress = true;
    this.withRules(() => this.kickoff(false,0));
    this.pause();
  }
  setDevBotOff(off) {
    this.dev.botOff = off;
    if (this.twoPlayers || this.training) return;
    if (off) this.devNoRewards = true;
    for (let i=0;i<2;i++) {
      if (!this.auto && i===this.humanSide) continue;
      if (off) {
        const p = this.players[i];
        p.vx = p.windup = p.follow = p.jumpBuffer = 0;
        p.strike = false;
      } else this.bots[i]?.reset();
    }
  }
  pause() {
    if (this.phase==='paused' || this.phase==='result') return;
    this.beforePause = this.phase;
    this.phase = 'paused';
    this.audio?.quiet();
  }
  resume() {
    if (this.phase==='paused') this.phase = this.beforePause;
  }
  goal(side) {
    if (!this.training) {
      this.combo = this.scorer === side && this.comboTime > 0 ? this.combo+1 : 1;
      this.comboTime = CFG.match.comboWindow;
      this.scores[side]++;
      if (!this.auto && !this.twoPlayers && side === this.humanSide) {
        if (this.roundLiveTime < CFG.daily.earlyGoalTime) this.progressEvents.early++;
        if (this.ball.rocketScorer === side) this.progressEvents.rocket++;
      }
      if (!this.twoPlayers && side === this.humanSide) this.recorder?.save(this);
    }
    this.scorer = side;
    this.phase = 'goal';
    const kit = this.training ? this.trainingExplosion ?? this.loadout?.explosion : this.loadouts[side]?.explosion;
    const style = this.isBot(side) ? CFG.goal.bot :
      equippedExplosion(kit ?? this.settings?.explosion);
    this.phaseTime = CFG.goal.celebrationTime;
    this.freeze = 0;
    this.ball.contacts.reset();
    this.ballScored = true;
    this.clearPowers(true);
    for (const player of this.players) {
      const bot = this.bots[player.side];
      if (bot?.flexMove) bot.endFlex('aborted');
      if (player.flexPose) player.cancelFlexPose();
      player.windup = player.follow = player.jumpBuffer = 0;
      player.strike = false;
      if (this.isBot(player.side)) player.vx = 0;
    }
    this.celebration.start(this,style,side,this.training ? 'both' : this.dev?.goalTarget ?? CFG.goal.affected,
      this.motion?.matches ?? false);
  }
  endGoal(skip=false) {
    if (this.phase !== 'goal') return;
    if (skip) this.audio?.quiet();
    this.phaseTime = 0;
    if (!this.training && !this.dev?.freezeTimer && (this.overtime || (this.remaining<=0 && this.scores[0]!==this.scores[1]))) {
      this.finish();
    } else this.kickoff(false);
  }
  ballOpacity() {
    if (this.ballScored) {
      return this.celebration.style ? clamp(1-this.celebration.elapsed/CFG.goal.ballFadeOut,0,1) : 0;
    }
    return clamp(this.ballFadeIn/CFG.goal.ballFadeIn,0,1);
  }
  finish() {
    if (this.training) return;
    for (const bot of this.bots) {
      if (bot?.flexMove) bot.endFlex('aborted');
    }
    for (const player of this.players) player.flexPose = player.flexExit = null;
    if (this.celebration.style) {
      this.celebration.clear();
      for (const player of this.players) player.reset();
    }
    this.phase = 'result';
    this.clearOrb();
    this.clearPowers();
    this.orbWait = this.comboTime = this.combo = this.freeze = 0;
    this.ball.kicker = null;
    this.ball.bounceSpeed = this.ball.kickSpeed = 0;
  }
  updatePowers(dt) {
    const cfg = CFG.powers, orb = this.orb;
    this.pickupTime = Math.max(0,this.pickupTime-dt);
    if (this.pickupTime === 0) this.pickupType = '';
    for (const p of this.players) p.tickPowers(dt);
    if (this.training && !this.trainingOrbs) return;
    this.orbWait = Math.max(0,this.orbWait-dt);
    if (orb.type) {
      orb.life = Math.max(0,orb.life-dt);
      if (orb.life === 0) this.clearOrb();
    }
    if (orb.type || this.orbWait) return;
    const x = CFG.W*(0.25+this.random()*0.5);
    for (const p of this.players) {
      if (Math.abs(x-p.x) < Math.max(cfg.spawnClearance,p.radius+cfg.orbRadius)) return;
    }
    this.placeOrb(POWER_TYPES[Math.floor(this.random()*POWER_TYPES.length)],x);
  }
  placeOrb(type,x) {
    const orb = this.orb, cfg = CFG.powers;
    orb.type = type;
    orb.x = x;
    orb.y = CFG.floor-cfg.orbHeight;
    orb.life = cfg.orbLife;
    this.scheduleOrb();
  }
  spawnDevOrb(type) {
    // Choose a reachable floor position with room on either side of the orb.
    const left = CFG.W*.25, right = CFG.W*.75;
    const a = clamp(Math.min(this.players[0].x,this.players[1].x),left,right);
    const b = clamp(Math.max(this.players[0].x,this.players[1].x),left,right);
    const gaps = [[left,a],[a,b],[b,right]];
    const clearance = Math.max(CFG.powers.spawnClearance,
      this.players[0].radius+CFG.powers.orbRadius,this.players[1].radius+CFG.powers.orbRadius);
    const spots = gaps.filter(([start,end]) => end-start > 2*clearance);
    if (spots.length) {
      const [start,end] = spots[Math.floor(this.random()*spots.length)];
      this.withRules(() => this.placeOrb(type,start+clearance+this.random()*(end-start-2*clearance)));
    } else {
      const [start,end] = gaps.reduce((widest,gap) => gap[1]-gap[0] > widest[1]-widest[0] ? gap : widest);
      this.withRules(() => this.placeOrb(type,(start+end)/2));
    }
    this.devNoRewards = true;
  }
  collectOrb() {
    const orb = this.orb, cfg = CFG.powers;
    if (!orb.type) return;
    let winner = null, nearest = Infinity;
    for (const p of this.players) {
      if (p.state !== 'active' || p.frozen > 0) continue;
      const dy = orb.y-clamp(orb.y,p.y-p.halfSegment,p.y+p.halfSegment);
      const distance = Math.hypot(orb.x-p.x,dy);
      if (distance < nearest && distance <= p.radius+cfg.orbRadius) {
        winner = p;
        nearest = distance;
      }
    }
    if (!winner) return;
    if (!this.training && !this.twoPlayers && !this.auto && winner.side === this.humanSide) {
      this.progressEvents.orbs++;
      if (orb.type === 'freeze') this.progressEvents.freeze++;
    }
    if (orb.type === 'giant') {
      winner.resizeBody(cfg.giantScale);
      winner.giant = cfg.permanentGiant ? Infinity : cfg.giantTime;
    } else if (orb.type === 'rocket') winner.rocket = true;
    else this.players[1-winner.side]?.freezeBody(cfg.freezeTime);
    this.pickupType = orb.type;
    this.pickupTime = cfg.labelTime;
    this.pickupX = winner.x;
    this.pickupY = Math.max(95,winner.y-winner.radius-winner.halfSegment-38);
    this.clearOrb();
    this.audio?.pickup();
  }

  updateFlex(p,bot,beforeVy,struck) {
    bot.observeFlex(p,this.ball,beforeVy,struck);
    if (bot.flexResult === 'aborted') {
      if (p.flexPose) p.cancelFlexPose();
      bot.flexCue = false;
    } else if (bot.flexCue) {
      const entry = bot.lastFlex;
      const juggle = entry.id === 'juggle';
      p.startFlexPose(entry);
      p.flexDirection = bot.sign;
      p.flexPopup = entry;
      p.flexPopupCount = juggle ? bot.flexHits : 0;
      p.flexPopupTime = CFG.powers.labelTime;
      if (!juggle || bot.flexHits <= 1) this.audio?.flex(entry.cue);
      bot.flexCue = false;
    }
  }

  stepHackerFlexPreview(dt,elapsed) {
    this.previewTime += elapsed;
    this.previewInput.move = this.flexPreview.id === 'rainbow' ? 1 : 0;
    this.step(dt,this.previewInput,elapsed);
  }
  step(dt,input,goalElapsed=dt,secondInput=null) {
    if (this.phase==='paused' || this.phase==='result') return;
    MatchRules.run(this.rules.config,this.stepMatch,this,dt,input,goalElapsed,secondInput);
  }

  stepMatch(dt,input,goalElapsed,secondInput) {
    if (this.phase==='countdown') {
      this.ballFadeIn = Math.min(CFG.goal.ballFadeIn,this.ballFadeIn+goalElapsed);
      const count = Math.max(1,Math.ceil(this.phaseTime));
      if (count !== this.count) {
        this.count = count;
        this.audio?.countdown(count);
      }
      this.phaseTime -= dt;
      if (this.phaseTime<=0) {
        this.ballFadeIn = CFG.goal.ballFadeIn;
        for (const bot of this.bots) if (bot?.kickoffMovement) bot.reset();
        this.phase='play';
        this.audio?.countdown(0);
      }
      return;
    }
    if (this.phase==='goal') {
      const left = this.isBot(0) ? null : input;
      const right = this.isBot(1) ? null : this.twoPlayers ? secondInput : input;
      if (this.celebration.advance(this,dt,goalElapsed,left,right)) {
        this.endGoal();
      } else {
        this.phaseTime = CFG.goal.celebrationTime-this.celebration.elapsed;
        if (this.celebration.elapsed >= CFG.goal.ballFadeOut) this.ball.flame = 0;
      }
      return;
    }
    const freezeTimer = this.dev?.freezeTimer;
    if (this.roundLiveTime < CFG.daily.earlyGoalTime) this.roundLiveTime += dt;
    if (this.training) {
      this.ballFadeIn = Math.min(CFG.goal.ballFadeIn,this.ballFadeIn+goalElapsed);
    } else if (!this.overtime && !freezeTimer) this.remaining = Math.max(0,this.remaining-dt);
    this.comboTime = Math.max(0,this.comboTime-dt);
    this.updatePowers(dt);
    this.ball.flame = Math.max(0,this.ball.flame-dt);
    const updating = this.freeze <= 0;
    if (!updating) this.freeze-=dt;
    else {
      for (let i=0;i<this.players.length;i++) {
        const cmd = this.commands[i];
        const isBot = this.isBot(i);
        if (isBot && this.dev?.botOff) { cmd.jump = cmd.kick = false; cmd.move=0; }
        else if (isBot) this.bots[i].read(this,cmd,dt);
        else {
          const human = this.twoPlayers && i === 1 ? secondInput : input;
          if (human) Object.assign(cmd,human);
          else { cmd.jump = cmd.kick = false; cmd.move = 0; }
        }
      }
      this.ball.contacts.capture(this.players);
      const left = this.players[0], right = this.players[1];
      left.step(this.commands[0],dt,this.audio);
      right?.step(this.commands[1],dt,this.audio);
      const prev0 = left.state, prev1 = right?.state;
      const collided = right && Physics.players(left,right,this.commands[0].move,this.commands[1].move,dt);
      if (collided && prev0 === 'ragdoll' && prev1 === 'ragdoll') {
        for (let i=0; i<2; i++) {
          if (!this.isBot(i) || this.bots[i].hacker) continue;
          const p = this.players[i];
          p.downTime = Math.min(p.downTime,CFG.bots.tumbleCollisionRecovery);
        }
      }
      const bot0 = this.bots[0], bot1 = this.bots[1];
      const strike0 = bot0?.flexMove && left.strike, strike1 = bot1?.flexMove && right?.strike;
      const beforeVy = this.ball.vy;
      Physics.step(this.ball,this.players,dt);
      if (this.isBot(0) && (bot0.flexMove || bot0.flexCue || left.flexPose && bot0.flexResult === 'aborted')) {
        this.updateFlex(left,bot0,beforeVy,strike0 && !left.strike);
      }
      if (right && this.isBot(1) && (bot1.flexMove || bot1.flexCue || right.flexPose && bot1.flexResult === 'aborted')) {
        this.updateFlex(right,bot1,beforeVy,strike1 && !right.strike);
      }
      if (this.audio) {
        if (this.ball.bounceSpeed >= CFG.audio.bounceMin) this.audio.bounce(this.ball.bounceSpeed);
        if (this.ball.kickSpeed > 0) {
          this.audio.kick(this.ball.kickSpeed);
          if (this.ball.kickSpeed >= CFG.audio.bigKick) this.audio.vibrate(CFG.audio.kickVibration);
        }
      }
      if ((prev0==='active' && left.state==='ragdoll') ||
          (prev1==='active' && right.state==='ragdoll')) this.freeze=CFG.match.hitPause;
      left.syncPose(dt);
      right?.syncPose(dt);
    }
    if (!this.training && !this.twoPlayers) this.recorder?.tick(this,dt,updating);
    this.collectOrb();
    const scorer = Physics.scoringSide(this.ball);
    if (scorer >= 0) this.goal(scorer);
    else if (!this.training && !freezeTimer && this.remaining<=0 && (!this.overtime || this.scores[0]!==this.scores[1])) {
      if (this.scores[0]===this.scores[1]) this.overtime=true;
      else this.finish();
    }
  }
}

function createHackerFlexPreview(entry,flair,mistake,off) {
  const scene = new Game(false,null,()=>.5,null,0,null,()=>true);
  scene.bots[1] = scene.makeBot(1,'Hacker');
  scene.phase = 'play';
  scene.remaining = Infinity;
  scene.orbWait = Infinity;
  scene.devNoRewards = scene.devNoProgress = true;
  scene.flexPreview = entry;
  scene.flexFlair = flair;
  scene.flexMistake = mistake;
  scene.flexesOff = off;
  scene.previewInput = newCommand();
  scene.previewTime = scene.clock = 0;
  scene.zoom = 1; scene.cx = CFG.W/2; scene.cy = CFG.H/2;
  const [x,dx,y,vx,vy,foeX,foeVx,foeY,foeJumps=0] = entry.setup;
  const [foe,p] = scene.players;
  p.x = CFG.W-x;
  foe.x = CFG.W-foeX;
  foe.vx = -foeVx;
  if (foeY !== undefined) {
    foe.y = foeY;
    foe.jumps = foeJumps;
    foe.grounded = false;
  }
  scene.ball.x = p.x-dx;
  scene.ball.y = y;
  scene.ball.vx = -vx;
  scene.ball.vy = vy;
  for (const actor of scene.players) {
    actor.makePose();
    actor.pose.set(actor.target);
  }
  return scene;
}
