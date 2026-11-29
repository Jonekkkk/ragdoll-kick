'use strict';

const DAILY_TIERS = ['Easy','Medium','Hard'];
const DAY_MS = 86400000;

function localDate(now = new Date()) {
  return String(now.getFullYear()).padStart(4,'0') + '-' +
    String(now.getMonth()+1).padStart(2,'0') + '-' + String(now.getDate()).padStart(2,'0');
}

function dayNumber(date) {
  return Date.parse(date+'T00:00:00Z')/DAY_MS;
}

function readDate(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return '';
  const day = dayNumber(value);
  return Number.isFinite(day) && new Date(day*DAY_MS).toISOString().slice(0,10) === value ? value : '';
}

function dailyQuests(date) {
  const day = dayNumber(date);
  return DAILY_TIERS.map((tier,index) => {
    const pool = CFG.daily.quests.filter(quest => quest.difficulty === tier);
    const slot = ((day + index) % pool.length + pool.length) % pool.length;
    return {id:pool[slot].id, progress:0, claimed:false};
  });
}

function readDaily(saved) {
  const lastClaim = readDate(saved?.lastClaim);
  const date = readDate(saved?.date);
  const lastSeen = [readDate(saved?.lastSeen),lastClaim,date].sort().at(-1);
  const defaults = date ? dailyQuests(date) : [];
  const quests = defaults.map((fallback,index) => {
    const entry = Array.isArray(saved?.quests) ? saved.quests[index] : null;
    const quest = CFG.daily.quests.find(q => q.id === entry?.id && q.difficulty === DAILY_TIERS[index]);
    if (!quest) return fallback;
    const claimed = entry.claimed === true;
    return {id:quest.id, progress:claimed ? quest.target : Math.min(quest.target,readCounter(entry.progress)), claimed};
  });
  return {lastSeen,lastClaim,date,quests,rollback:Boolean(lastSeen && saved?.rollback === true),
    streak:lastClaim ? Math.max(1,Math.min(CFG.daily.coins.length,readCounter(saved?.streak))) : 0,
    rerolled:saved?.rerolled === true};
}

function syncDailyDate(daily,date) {
  if (date < daily.lastSeen) daily.rollback = true;
  if (date > daily.lastSeen) {
    daily.lastSeen = date;
    daily.rollback = false;
  }
  if (daily.rollback || daily.date === date) return;
  daily.date = date;
  daily.quests = dailyQuests(date);
  daily.rerolled = false;
}

function dailyRewardDay(daily,date) {
  if (date === daily.lastClaim) return daily.streak;
  const gap = dayNumber(date)-dayNumber(daily.lastClaim);
  return gap >= 1 && gap <= (CFG.daily.grace ? 2 : 1) ? daily.streak%CFG.daily.coins.length+1 : 1;
}

function applyDailyAction(daily,date,action,id) {
  syncDailyDate(daily,date);
  if (daily.rollback) return null;
  if (action === 'reward') {
    if (daily.lastClaim === date) return null;
    const streak = dailyRewardDay(daily,date);
    daily.lastClaim = date;
    daily.streak = streak;
    return {coins:CFG.daily.coins[streak-1], xp:streak === CFG.daily.coins.length ? CFG.daily.finalXp : 0};
  }
  const index = daily.quests.findIndex(entry => entry.id === id);
  if (index < 0) return null;
  const entry = daily.quests[index], quest = CFG.daily.quests.find(q => q.id === id);
  if (action === 'reroll' && !daily.rerolled && entry.progress < quest.target) {
    const pool = CFG.daily.quests.filter(q => q.difficulty === quest.difficulty && q !== quest);
    const day = dayNumber(date);
    const alternate = pool[((day + index) % pool.length + pool.length) % pool.length];
    daily.quests[index] = {id:alternate.id, progress:0, claimed:false};
    daily.rerolled = true;
    return {coins:0,xp:0};
  }
  if (action !== 'quest' || entry.claimed || entry.progress < quest.target) return null;
  entry.claimed = true;
  return {coins:quest.coins,xp:quest.xp};
}

function readAchievements(saved,legacyStats,hackerSupported=true) {
  const counts = saved?.counts;
  const stats = legacyStats ?? {};
  const progress = {
    wins:readCounter(counts?.wins ?? stats.wins),
    goals:readCounter(counts?.goals ?? stats.goalsFor),
    streak:readCounter(counts?.streak ?? stats.currentStreak),
    bestStreak:readCounter(counts?.bestStreak ?? stats.bestStreak),
    orbs:readCounter(counts?.orbs ?? stats.orbs)
  };
  const tiers = Object.keys(CFG.economy.tierMultiplier).filter(tier => hackerSupported || tier !== 'Hacker');
  progress.tiers = Array.isArray(counts?.tiers) ? [...new Set(counts.tiers.filter(tier => tiers.includes(tier)))] :
    tiers.filter(tier => readCounter(stats.winsByTier?.[tier]) > 0);
  const known = ids => Array.isArray(ids) ? ids.filter(id => (hackerSupported || id !== 'beatHacker') &&
    CFG.daily.achievements.some(a => a.id === id)) : [];
  const claimed = [...new Set(known(saved?.claimed))];
  const unlocked = [...new Set([...known(saved?.unlocked),...claimed])];
  return {counts:progress,unlocked,claimed};
}

function achievementProgress(data,achievement) {
  const {stat,target} = achievement, {counts,unlocked} = data.achievements;
  if (unlocked.includes(achievement.id)) return target;
  return Math.min(target,stat === 'tiers' ? counts.tiers.length-Number(counts.tiers.includes('Hacker')) :
    stat === 'hacker' ? Number(counts.tiers.includes('Hacker')) :
    stat === 'purchases' ? data.purchases : counts[stat]);
}

function unlockAchievements(data) {
  const unlocked = [];
  for (const a of CFG.daily.achievements) {
    if (data.achievements.unlocked.includes(a.id) || achievementProgress(data,a) < a.target) continue;
    data.achievements.unlocked.push(a.id);
    unlocked.push(a.text);
  }
  return unlocked;
}

function claimAchievement(data,id) {
  const award = CFG.daily.achievements.find(a => a.id === id);
  const {unlocked,claimed} = data.achievements;
  if (!award || !unlocked.includes(id) || claimed.includes(id)) return null;
  claimed.push(id);
  return {coins:award.coins,xp:0};
}

function trackDailyMatch(data,date,tier,goalsFor,goalsAgainst,events) {
  const win = goalsFor > goalsAgainst;
  const {daily,achievements} = data, counts = achievements.counts;
  counts.goals = addCounter(counts.goals,goalsFor);
  counts.orbs = addCounter(counts.orbs,events.orbs);
  counts.streak = win ? addCounter(counts.streak,1) : 0;
  counts.bestStreak = Math.max(counts.streak,counts.bestStreak);
  if (win) {
    counts.wins = addCounter(counts.wins,1);
    if (!counts.tiers.includes(tier)) counts.tiers.push(tier);
  }
  const unlocked = unlockAchievements(data);
  const quests = [];
  syncDailyDate(daily,date);
  if (daily.rollback) return {quests,unlocked};
  const increments = {
    play:1, wins:Number(win), goals:goalsFor, hatTrick:goalsFor, orbs:events.orbs,
    early:events.early, freeze:events.freeze, rocket:events.rocket,
    clean:Number(win && goalsAgainst === 0), margin:Number(goalsFor-goalsAgainst >= 3),
    overtime:Number(win && events.overtime)
  };
  for (const entry of daily.quests) {
    const quest = CFG.daily.quests.find(q => q.id === entry.id);
    const amount = quest.tiers ? Number(win && quest.tiers.includes(tier)) : increments[entry.id];
    const next = Math.min(quest.target,entry.id === 'hatTrick' ? Math.max(entry.progress,amount) : entry.progress+amount);
    if (next === entry.progress) continue;
    entry.progress = next;
    quests.push({text:quest.text,progress:next,target:quest.target});
  }
  return {quests,unlocked};
}
