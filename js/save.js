'use strict';
const PROFILE_KEY = 'ragdoll-kick.settings';
const PROFILE_VERSION = 11;

function migrateProfile(saved) {
  if (saved?.version === 1) return {settings:saved};
  if (Number.isInteger(saved?.version) && saved.version >= 2 && saved.version <= PROFILE_VERSION) return saved;
  return {};
}

function readCosmetics(owned, loadout, settings, legacy) {
  const items = new Set(Object.values(DEFAULT_LOADOUT));
  if (Array.isArray(owned)) {
    for (const id of owned) if (SHOP_ITEMS.has(id)) items.add(id);
  }
  // A dev-equipped explosion from before the shop remains equipped and becomes owned.
  if (legacy) items.add(settings.explosion);
  if (!items.has(settings.explosion)) settings.explosion = DEFAULT_LOADOUT.explosion;
  const equipped = {};
  for (const category of ['stickman','hats','balls']) {
    const id = loadout?.[category];
    equipped[category] = items.has(id) && SHOP_ITEMS.get(id)?.category === category ? id : DEFAULT_LOADOUT[category];
  }
  return {owned:[...items], loadout:equipped};
}

function readSettings(saved,hackerUnlocked) {
  const defaults = {
    volume:CFG.audio.volume, muted:false, vibration:true, joystickSide:"left", joystickSize:100,
    difficulty:CFG.difficulty, explosion:equippedExplosion(saved?.explosion).id,
    timeOfDay:readStadiumChoice('timeOfDay',saved?.timeOfDay),
    season:readStadiumChoice('season',saved?.season),
    weather:readStadiumChoice('weather',saved?.weather),
    twist:MATCH_TWISTS.has(saved?.twist) ? saved.twist : 'random',
    lastRandomTwist:MATCH_TWISTS.has(saved?.lastRandomTwist) ? saved.lastRandomTwist : null
  };
  if (Number.isFinite(saved?.volume)) defaults.volume = clamp(saved.volume,0,1);
  if (typeof saved?.muted === 'boolean') defaults.muted = saved.muted;
  if (typeof saved?.vibration === 'boolean') defaults.vibration = saved.vibration;
  if (saved?.joystickSide === 'right') defaults.joystickSide = 'right';
  if (Number.isFinite(saved?.joystickSize)) defaults.joystickSize = Math.round(clamp(saved.joystickSize,50,150));
  if (typeof saved?.difficulty === 'string' && Object.hasOwn(CFG.economy.tierMultiplier,saved.difficulty)) {
    defaults.difficulty = availableBotTier(saved.difficulty,hackerUnlocked);
  }
  return defaults;
}

function readCounter(value) {
  return Number.isSafeInteger(value) && value >= 0 ? value : 0;
}

function readStats(saved) {
  const stats = {
    matches:0, wins:0, losses:0, goalsFor:0, goalsAgainst:0, bestStreak:0, currentStreak:0
  };
  for (const key of Object.keys(stats)) stats[key] = readCounter(saved?.[key]);
  stats.bestStreak = Math.max(stats.bestStreak,stats.currentStreak);
  stats.winsByTier = {};
  for (const tier of Object.keys(CFG.economy.tierMultiplier)) {
    stats.winsByTier[tier] = readCounter(saved?.winsByTier?.[tier]);
  }
  return stats;
}

function readLocalStats(saved) {
  return {matches:readCounter(saved?.matches), p1Wins:readCounter(saved?.p1Wins), p2Wins:readCounter(saved?.p2Wins)};
}

function readTwistStats(saved) {
  const matches = readCounter(saved?.matches);
  return {matches,wins:Math.min(matches,readCounter(saved?.wins))};
}

function levelThreshold(levels) {
  const {firstLevelXp, levelXpStep} = CFG.economy;
  return levels * (firstLevelXp + (levels-1)*levelXpStep/2);
}

function levelProgress(totalXp) {
  const {firstLevelXp, levelXpStep} = CFG.economy;
  const linear = firstLevelXp - levelXpStep/2;
  // Invert the sum of the XP costs so even a very large save needs no level loop.
  let levels = Math.floor(2*totalXp / (linear + Math.sqrt(linear*linear + 2*levelXpStep*totalXp)));
  if (levelThreshold(levels) > totalXp) levels--;
  if (levelThreshold(levels+1) <= totalXp) levels++;
  return {level:levels+1, xp:totalXp-levelThreshold(levels), needed:firstLevelXp+levels*levelXpStep};
}

function matchRewards(tier, win, goals, previousStreak) {
  const cfg = CFG.economy, multiplier = cfg.tierMultiplier[tier];
  const streak = win ? Math.min(previousStreak + 1,cfg.streakCap) : 0;
  const coins = cfg.baseCoins + (win ? cfg.winCoins : 0) + goals*cfg.goalCoins + streak*cfg.streakCoins;
  const xp = cfg.baseXp + (win ? cfg.winXp : 0);
  return {coins:Math.round(coins*multiplier), xp:Math.round(xp*multiplier)};
}

function readProfile(saved) {
  const migrated = migrateProfile(saved);
  const xp = readCounter(migrated.xp);
  const hasHackerData = migrated.version >= 10;
  const hackerUnlocked = hasHackerData && migrated.hackerUnlocked === true;
  const settings = readSettings(migrated.settings,hackerUnlocked);
  const stats = readStats(migrated.stats);
  if (!hasHackerData) stats.winsByTier.Hacker = 0;
  const beforeDaily = Number.isInteger(saved?.version) && saved.version >= 1 && saved.version < 8;
  const achievementHistory = beforeDaily ? {...stats,orbs:Math.max(readCounter(migrated.stats?.orbs),
    readCounter(migrated.stats?.powerUpsCollected))} : null;
  const legacy = [1,2,3].includes(saved?.version);
  const data = {version:PROFILE_VERSION, coins:readCounter(migrated.coins), xp,hackerUnlocked,
    level:levelProgress(xp).level, stats, localStats:readLocalStats(migrated.localStats),
    twistStats:readTwistStats(migrated.twistStats), settings,
    ...readCosmetics(migrated.owned,migrated.loadout,settings,legacy),
    daily:readDaily(migrated.daily), purchases:beforeDaily ? 0 : readCounter(migrated.purchases),
    achievements:readAchievements(beforeDaily ? null : migrated.achievements,achievementHistory,hasHackerData)};
  unlockAchievements(data);
  return data;
}

function parseProfile(raw) {
  try { return JSON.parse(raw); } catch { return null; }
}

function addCounter(value, amount) {
  return Math.min(Number.MAX_SAFE_INTEGER,value+amount);
}

function grantProgress(data,{coins,xp}) {
  data.coins = addCounter(data.coins,coins);
  data.xp = addCounter(data.xp,xp);
  data.level = levelProgress(data.xp).level;
}

let profileDatabase;
function openProfileDatabase() {
  return profileDatabase ??= new Promise(resolve => {
    try {
      const request = indexedDB.open('ragdoll-kick.profile-lock',1);
      request.onupgradeneeded = () => request.result.createObjectStore('profile');
      request.onsuccess = () => resolve(request.result);
      request.onerror = request.onblocked = () => resolve(null);
    } catch { resolve(null); }
  });
}

function mirrorProfile(raw) {
  if (raw === undefined) return;
  try {
    if (localStorage.getItem(PROFILE_KEY) !== raw) localStorage.setItem(PROFILE_KEY,raw);
  } catch {}
}

async function commitProfile(change,requiresLock) {
  const db = await openProfileDatabase();
  if (!db) {
    if (requiresLock) return null;
    const update = change();
    mirrorProfile(update.raw);
    return update;
  }
  // The canonical snapshot and its rewards commit in the same cross-tab
  // transaction. localStorage also carries the snapshot for loading and migration.
  return new Promise(resolve => {
    try {
      const transaction = db.transaction('profile','readwrite');
      const store = transaction.objectStore('profile'), request = store.get(PROFILE_KEY);
      let update;
      request.onsuccess = () => {
        update = change(request.result);
        if (update.raw !== undefined && update.raw !== request.result) {
          const write = store.put(update.raw,PROFILE_KEY);
          write.onsuccess = () => mirrorProfile(update.raw);
        } else mirrorProfile(update.raw);
      };
      transaction.oncomplete = () => resolve(update);
      transaction.onabort = () => resolve(null);
    } catch { resolve(null); }
  });
}

class PlayerSave {
  constructor() {
    this.raw = null;
    try { this.raw = localStorage.getItem(PROFILE_KEY); } catch {}
    const saved = parseProfile(this.raw);
    this.data = readProfile(saved);
    this.settings = this.data.settings;
    this.settingsDraft = {...this.settings};
    if (saved?.version >= 1 && saved.version < PROFILE_VERSION) this.transact(() => true);
  }

  publish(data,raw) {
    this.raw = raw;
    this.setLocalExplosion(data.settings.explosion);
    if (!data.hackerUnlocked) {
      this.settings.difficulty = availableBotTier(this.settings.difficulty,false);
      this.settingsDraft.difficulty = availableBotTier(this.settingsDraft.difficulty,false);
    }
    this.data = {...data,settings:this.settings};
  }

  refresh() {
    try {
      const raw = localStorage.getItem(PROFILE_KEY);
      if (raw !== this.raw) this.publish(readProfile(parseProfile(raw)),raw);
    } catch {}
  }

  async transact(change,requireStorage = false) {
    const update = await commitProfile(canonical => {
      let mirror, unavailable = false;
      try { mirror = localStorage.getItem(PROFILE_KEY); } catch { unavailable = true; }
      const saved = parseProfile(canonical ?? mirror);
      const mirrorVersion = parseProfile(mirror)?.version;
      const preserve = [saved?.version,mirrorVersion].some(version => Number.isInteger(version) && version > PROFILE_VERSION);
      if (preserve && requireStorage) return {};
      const data = preserve || canonical === undefined && unavailable ? structuredClone(this.data) : readProfile(saved);
      const result = change(data);
      return {data,result,raw:preserve ? undefined : JSON.stringify(data)};
    },requireStorage);
    if (update?.data) this.publish(update.data,update.raw ?? this.raw);
    return update?.result ?? null;
  }

  save() {
    const changes = {};
    for (const key of Object.keys(this.settings)) {
      if (this.settings[key] !== this.settingsDraft[key]) changes[key] = this.settings[key];
    }
    Object.assign(this.settingsDraft,changes);
    if (Object.keys(changes).length) return this.transact(data => {
      if (changes.difficulty) changes.difficulty = availableBotTier(changes.difficulty,data.hackerUnlocked);
      Object.assign(data.settings,changes);
    });
  }

  resetProgress() {
    return this.transact(data => {
      Object.assign(data,{coins:0,xp:0,level:1,stats:readStats(),localStats:readLocalStats(),twistStats:readTwistStats(),
        purchases:0,achievements:readAchievements(),hackerUnlocked:false});
      data.settings.difficulty = availableBotTier(data.settings.difficulty,false);
      // Keep the current calendar and paid claims so reset cannot pay twice.
      for (const entry of data.daily.quests) if (!entry.claimed) entry.progress = 0;
      Object.assign(data,readCosmetics(null,null,data.settings,false));
    });
  }

  get loadout() {
    return {...this.data.loadout, explosion:this.settings.explosion};
  }

  ownsCosmetic(id) {
    return this.data.owned.includes(id);
  }

  buyCosmetic(id) {
    const infinite = CFG.dev.allowed && this.infiniteCoins;
    return this.transact(data => {
      const item = SHOP_ITEMS.get(id);
      if (!item || data.owned.includes(id) || (!infinite && item.price > data.coins)) return null;
      data.owned.push(id);
      if (infinite) return {unlocked:[]};
      data.coins -= item.price;
      data.purchases = addCounter(data.purchases,1);
      return {unlocked:unlockAchievements(data)};
    });
  }

  buyHacker() {
    const infinite = CFG.dev.allowed && this.infiniteCoins;
    return this.transact(data => {
      if (data.hackerUnlocked) return false;
      const price = CFG.economy.hackerPrice;
      if (!infinite && data.coins < price) return false;
      if (!infinite) data.coins -= price;
      data.hackerUnlocked = true;
      return true;
    },!infinite);
  }

  setHackerUnlocked(unlocked) {
    if (!CFG.dev.allowed) return;
    return this.transact(data => {
      data.hackerUnlocked = unlocked;
      data.settings.difficulty = availableBotTier(data.settings.difficulty,unlocked);
    });
  }

  setLocalExplosion(id) {
    this.settings.explosion = this.settingsDraft.explosion = id;
  }

  equipCosmetic(id,grant = false) {
    const item = SHOP_ITEMS.get(id);
    if (!item) return false;
    return this.transact(data => {
      if (!data.owned.includes(id)) {
        if (!grant) return false;
        data.owned.push(id);
      }
      (item.category === 'explosion' ? data.settings : data.loadout)[item.category] = id;
      return true;
    });
  }

  setAllCosmetics(unlocked) {
    return this.transact(data => {
      if (unlocked) data.owned = [...SHOP_ITEMS.keys()];
      else Object.assign(data,readCosmetics(null,null,data.settings,false));
    });
  }

  addCoins(coins) {
    return this.transact(data => { data.coins = addCounter(data.coins,coins); });
  }

  setCoins(coins) {
    return this.transact(data => { data.coins = readCounter(coins); });
  }

  get coinBalance() {
    return CFG.dev.allowed && this.infiniteCoins ? Infinity : this.data.coins;
  }

  addXp(xp) {
    return this.transact(data => grantProgress(data,{coins:0,xp}));
  }

  stepLevel(step) {
    const maxLevel = levelProgress(Number.MAX_SAFE_INTEGER).level;
    return this.transact(data => {
      const level = clamp(data.level+step,1,maxLevel);
      if (level === data.level) return;
      data.xp = levelThreshold(level-1);
      data.level = level;
    });
  }

  syncDaily() {
    return this.transact(data => syncDailyDate(data.daily,localDate()),true);
  }

  claimProgress(action,id,date) {
    return this.transact(data => {
      const today = localDate();
      syncDailyDate(data.daily,today);
      const reward = action === 'achievement' ? claimAchievement(data,id) :
        date === today ? applyDailyAction(data.daily,today,action,id) : null;
      if (reward) grantProgress(data,reward);
      return reward;
    },true);
  }

  recordLocalMatch(winner) {
    return this.transact(data => {
      const stats = data.localStats, key = winner === 0 ? 'p1Wins' : 'p2Wins';
      stats.matches = addCounter(stats.matches,1);
      stats[key] = addCounter(stats[key],1);
    });
  }

  recordMatch(tier,goalsFor,goalsAgainst,events,twist=false) {
    return this.transact(data => {
      if (tier === 'Hacker' && !data.hackerUnlocked) return null;
      const {stats} = data, win = goalsFor > goalsAgainst;
      const beforeXp = data.xp, beforeLevel = data.level;
      const reward = matchRewards(tier,win,goalsFor,stats.currentStreak);
      stats.matches = addCounter(stats.matches,1);
      if (win) {
        stats.wins = addCounter(stats.wins,1);
        stats.winsByTier[tier] = addCounter(stats.winsByTier[tier],1);
        stats.currentStreak = addCounter(stats.currentStreak,1);
        stats.bestStreak = Math.max(stats.bestStreak,stats.currentStreak);
      } else {
        stats.losses = addCounter(stats.losses,1);
        stats.currentStreak = 0;
      }
      stats.goalsFor = addCounter(stats.goalsFor,goalsFor);
      stats.goalsAgainst = addCounter(stats.goalsAgainst,goalsAgainst);
      if (twist) {
        data.twistStats.matches = addCounter(data.twistStats.matches,1);
        if (win) data.twistStats.wins = addCounter(data.twistStats.wins,1);
      }
      grantProgress(data,reward);
      const levelCoins = (data.level-beforeLevel)*CFG.economy.levelCoins;
      data.coins = addCounter(data.coins,levelCoins);
      reward.coins += levelCoins;
      const progress = !twist && events ? trackDailyMatch(data,localDate(),tier,goalsFor,goalsAgainst,events) : null;
      return {...reward,beforeXp,afterXp:data.xp,level:data.level,leveledUp:data.level > beforeLevel,progress};
    });
  }
}
const GOAL_RECORD_KEY = 'ragdoll-kick.goal-clips';
const GOAL_RECORD_VERSION = 1;

class GoalRecorder {
  constructor() {
    this.frames = new Array(CFG.record.seconds*CFG.record.hz);
    this.reset();
  }

  reset() {
    this.frames.fill(null);
    this.index = this.time = 0;
    this.nextSample = 1/CFG.record.hz;
    this.pendingInputs = [null,null];
  }

  sample(game) {
    const actors = game.players.map(p => ({
      x:p.x,y:p.y,vx:p.vx,vy:p.vy,state:p.state,frozen:p.frozen
    }));
    const {x,y,vx,vy} = game.ball;
    return {time:this.time,players:actors,inputs:this.pendingInputs.slice(),ball:{x,y,vx,vy}};
  }

  tick(game,dt,updating) {
    this.time += dt;
    if (updating) {
      // Preserve transient releases between two position samples.
      for (let i=0; i<2; i++) {
        const cmd = game.commands[i], last = this.pendingInputs[i];
        const actions = last?.actions || [];
        if (cmd.jump || cmd.kick) actions.push({time:this.time,...cmd});
        this.pendingInputs[i] = {move:cmd.move,actions};
      }
    }
    if (this.time < this.nextSample) return;
    this.frames[this.index] = this.sample(game);
    this.index = (this.index+1)%this.frames.length;
    for (let i=0; i<2; i++) {
      const input = this.pendingInputs[i];
      if (input) this.pendingInputs[i] = {move:input.move,actions:[]};
    }
    this.nextSample += 1/CFG.record.hz;
  }

  save(game) {
    const frames = this.frames.slice(this.index).concat(this.frames.slice(0,this.index))
      .filter(frame => frame && this.time-frame.time <= CFG.record.seconds);
    if (frames.at(-1)?.time !== this.time) frames.push(this.sample(game));
    const tier = game.bots[1-game.humanSide].tier;
    const clip = {date:new Date().toISOString(),tier,humanSide:game.humanSide,
      score:game.scores.slice(),overtime:game.overtime,frames};
    const summary = '[record] '+tier+' '+clip.score.join('–')+' | '+frames.length+' samples';
    try {
      let saved;
      const raw = localStorage.getItem(GOAL_RECORD_KEY);
      try { saved = JSON.parse(raw); } catch {}
      const clips = saved?.version === GOAL_RECORD_VERSION && Array.isArray(saved.clips) ? saved.clips : [];
      clips.push(clip);
      localStorage.setItem(GOAL_RECORD_KEY,JSON.stringify({version:GOAL_RECORD_VERSION,clips:clips.slice(-CFG.record.clips)}));
      console.info(summary+' saved to '+GOAL_RECORD_KEY);
    } catch {
      console.warn(summary+' could not be saved to localStorage');
    }
  }
}
