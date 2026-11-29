"use strict";

const LEVELS = [
  ["Rookie", "Learning the basics"],
  ["Normal", "A fair fight"],
  ["Hard", "Strong and fast"],
  ["Legend", "Pure chaos"],
  ["Hacker", "Almost unbeatable"]
];
class UI {
  constructor(game, input, audio, profile, earnsProgress, openDev, renderer, rollConditions, seededConditions) {
    this.game = game;
    this.input = input;
    this.audio = audio;
    this.profile = profile;
    this.renderer = renderer;
    this.rollConditions = rollConditions;
    this.seededConditions = seededConditions;
    this.earnsProgress = earnsProgress;
    this.devLaunch = openDev;
    this.root = document.getElementById("arena");
    this.root.tabIndex = -1;
    const devTemplate = document.getElementById("dev-template");
    if (CFG.dev.allowed) document.getElementById("veil").append(devTemplate.content);
    else {
      DevErrors.setUnlocked(false);
      for (const id of ["menu-dev", "pause-dev", "match-dev", "result-dev"]) document.getElementById(id).remove();
    }
    devTemplate.remove();
    for (const label of this.root.querySelectorAll("[data-build-id]")) label.textContent = "Build " + BUILD_ID;
    this.elements = {};
    for (const element of this.root.querySelectorAll("[id]")) this.elements[element.id] = element;
    const el = this.elements;
    this.lastHome = this.lastAway = this.lastSecond = this.lastFps = -1;
    this.showFps = false;
    this.screen = null;
    this.screens = el.veil.querySelectorAll(".screen");
    const settings = audio.settings;
    this.statValues = el["settings-card"].querySelectorAll("[data-stat]");
    this.localStatValues = el["settings-card"].querySelectorAll("[data-local-stat]");
    this.levelButtons = LEVELS.map(([tier, description], index) => {
      const item = document.createElement("li");
      const button = document.createElement("button");
      button.className = "menu-button level-button";
      button.dataset.tier = tier;
      button.setAttribute("aria-pressed", "false");
      button.innerHTML = '<span class="level-bars" aria-hidden="true"><i></i><i></i><i></i><i></i><i></i></span>' +
        '<strong></strong><span class="level-description"></span>';
      button.querySelector("strong").textContent = tier;
      button.querySelector(".level-description").textContent = description;
      const bars = button.querySelectorAll("i");
      for (let i = 0; i <= index; i++) bars[i].className = "filled";
      if (tier === "Hacker") {
        button.querySelector("strong").insertAdjacentHTML("beforeend",' <span class="hacker-lock" aria-label="Locked">🔒</span>');
        button.insertAdjacentHTML("beforeend",'<span class="hacker-price"><span class="coin-icon" aria-hidden="true"></span>' +
          '<span id="hacker-price"></span></span><span class="level-description" id="hacker-hint"></span>');
        this.hackerCard = button;
      }
      button.addEventListener("click", () => {
        if (tier === "Hacker" && !profile.data.hackerUnlocked) this.openHackerPurchase();
        else this.startMatch(tier,false,false,this.levelTwistChoice);
      });
      item.append(button);
      el.levels.append(item);
      return button;
    });
    this.selectLevel(settings.difficulty);
    bindPitchScroll(el.levels);
    el["hacker-cancel"].addEventListener("click", () => this.showScreen("level-menu",true,this.hackerCard));
    el["hacker-buy"].addEventListener("click", async () => {
      if (this.buyingHacker) return;
      this.buyingHacker = el["hacker-buy"].disabled = true;
      const bought = await profile.buyHacker();
      this.buyingHacker = false;
      this.updateProgress();
      if (profile.data.hackerUnlocked) {
        this.showScreen("level-menu",true,this.hackerCard);
        if (bought && !this.renderer.motion.matches) {
          this.hackerCard.classList.remove("hacker-unlocked");
          this.hackerCard.getBoundingClientRect();
          this.hackerCard.classList.add("hacker-unlocked");
        }
      } else if (bought === null) {
        el["hacker-purchase-status"].textContent = "Purchase could not be saved. Try again.";
      }
    });
    el.veil.addEventListener("animationend", event => {
      const {target} = event;
      if (target.dataset.state === "exit") {
        target.hidden = true;
        if (!this.screen) el.veil.hidden = true;
      }
    });
    this.root.addEventListener("pointerup", () => audio.unlock(), true);
    this.root.addEventListener("pointerdown", event => this.goalPointerDown(event), true);
    this.root.addEventListener("pointermove", event => this.goalPointerMove(event), true);
    this.root.addEventListener("pointerup", event => this.goalPointerUp(event), true);
    this.root.addEventListener("pointercancel", event => {
      if (this.goalTap?.id === event.pointerId) this.goalTap = null;
    }, true);
    window.addEventListener("keydown", () => audio.unlock(), true);
    this.root.addEventListener("click", event => {
      if (!event.target.closest("button")) return;
      audio.unlock();
      if (audio.context && audio.context.state !== "running") {
        audio.context.resume().then(() => audio.tap(), () => {});
      } else audio.tap();
    });
    el.play.addEventListener("click", () => this.showScreen("play-menu"));
    el["play-back"].addEventListener("click", () => this.showScreen("main-menu", true, el.play));
    el["vs-bot"].addEventListener("click", () => this.openLevels(null));
    el.training.addEventListener("click", () => this.startMatch(undefined,false,true,null));
    el["two-players"].addEventListener("click", () => this.startMatch(undefined,true,false,null));
    this.bindTwists();
    this.bindPractice();
    this.bindProgress();
    el["shop-open"].addEventListener("click", () => this.openShop());
    el["shop-back"].addEventListener("click", () => {
      this.shop.cancelConfirm();
      this.showScreen("main-menu", true, el["shop-open"]);
    });
    el["levels-back"].addEventListener("click", () => this.levelFromPlay ?
      this.showScreen("play-menu", true, el[this.levelTwistChoice ? "twist-vs-bot" : "vs-bot"]) :
      this.showScreen("main-menu", true, el.play));
    el["menu-settings"].addEventListener("click", () => this.openSettings("main-menu"));
    el.settings.addEventListener("click", () => this.openSettings());
    el["pause-settings"].addEventListener("click", () => this.openSettings("pause-card"));
    el["settings-back"].addEventListener("click", () => this.closeSettings());
    el["reset-progress"].addEventListener("click", () => this.showScreen("reset-card"));
    const closeReset = () => this.showScreen("settings-card", true, el["reset-progress"]);
    el["reset-cancel"].addEventListener("click", closeReset);
    el["reset-confirm"].addEventListener("click", async () => {
      await profile.resetProgress();
      this.updateProgress();
      closeReset();
    });
    el["result-card"].addEventListener("click", event => {
      if (!event.target.closest("button") || event.target === el["skip-rewards"]) this.finishRewards();
    });
    const size = el["joystick-size"];
    size.value = settings.joystickSize;
    const updateJoystick = () => {
      el["joystick-left"].setAttribute("aria-pressed", String(settings.joystickSide === "left"));
      el["joystick-right"].setAttribute("aria-pressed", String(settings.joystickSide === "right"));
      const percent = size.value + "%";
      el["joystick-percent"].value = percent;
      size.setAttribute("aria-valuetext", percent);
      input.applySettings();
    };
    updateJoystick();
    this.bindThemeSelect(el["time-of-day"], "timeOfDay");
    this.bindThemeSelect(el.season, "season");
    this.bindThemeSelect(el.weather, "weather");
    bindPitchScroll(el["settings-content"]);
    for (const side of ["left", "right"]) {
      el["joystick-" + side].addEventListener("click", () => {
        settings.joystickSide = side;
        updateJoystick();
        profile.save();
      });
    }
    this.bindSlider(size, () => {
      settings.joystickSize = size.valueAsNumber;
      updateJoystick();
      profile.save();
    });
    const applyAudioSettings = () => {
      audio.applySettings();
      profile.save();
    };
    el.volume.value = Math.round(settings.volume*100);
    this.bindSlider(el.volume, () => {
      settings.volume = el.volume.valueAsNumber/100;
      applyAudioSettings();
    });
    el.mute.setAttribute("aria-pressed",String(settings.muted));
    el.vibration.setAttribute("aria-pressed",String(settings.vibration));
    el.mute.addEventListener("click", () => {
      settings.muted = !settings.muted;
      el.mute.setAttribute("aria-pressed",String(settings.muted));
      applyAudioSettings();
    });
    el.vibration.addEventListener("click", () => {
      settings.vibration = !settings.vibration;
      el.vibration.setAttribute("aria-pressed",String(settings.vibration));
      applyAudioSettings();
    });
    el.pause.addEventListener("click", () => this.pause());
    el.resume.addEventListener("click", () => {
      this.refreshDaily();
      input.clear();
      game.resume();
      this.update(this.lastFps, true);
    });
    el.restart.addEventListener("click", () => this.startMatch());
    el.rematch.addEventListener("click", () => {
      this.rerollTheme();
      this.startMatch();
    });
    el.quit.addEventListener("click", () => this.returnToMenu("main-menu"));
    el["result-menu"].addEventListener("click", () => this.returnToMenu("main-menu"));
    el["change-level"].addEventListener("click", () => {
      this.levelFromPlay = false;
      this.levelTwistChoice = this.matchTwistChoice;
      this.returnToMenu("level-menu");
    });
    el["show-fps"].addEventListener("click", () => {
      this.showFps = !this.showFps;
      el["show-fps"].setAttribute("aria-pressed", String(this.showFps));
      el["dev-fps"]?.setAttribute("aria-pressed", String(this.showFps));
      el.fps.hidden = !this.showFps;
    });
    el.fullscreen.addEventListener("click", () => this.fullscreen());
    el["settings-fullscreen"].addEventListener("click", () => this.fullscreen());
    el["settings-fullscreen"].hidden = el.fullscreen.hidden =
      !document.documentElement.requestFullscreen && !document.documentElement.webkitRequestFullscreen;
    document.addEventListener("fullscreenchange", () => this.updateFullscreen());
    document.addEventListener("webkitfullscreenchange", () => this.updateFullscreen());
    window.addEventListener("keydown", event => {
      if (event.repeat) return;
      if (this.preview) {
        if (event.code === "Escape") this.closeGoalPreview();
        return;
      }
      if (event.code === "Escape" || (event.code === "KeyP" && !event.target.matches?.("input, select, textarea"))) {
        const action = this.screen === el["hacker-confirm"] ? el["hacker-cancel"] :
          this.screen === el["reset-card"] ? el["reset-cancel"] :
          el["dev-card"] && this.screen === el["dev-card"] ? el["dev-back"] :
          this.screen === el["settings-card"] ? el["settings-back"] :
          this.screen === el["daily-card"] && event.code === "Escape" ? el["daily-back"] :
          this.screen === el["profile-card"] && event.code === "Escape" ? el["profile-back"] :
          this.screen === el["shop-card"] && event.code === "Escape" ? el["shop-back"] :
          this.screen === el["play-menu"] && event.code === "Escape" ? el["play-back"] :
          this.screen === el["level-menu"] && event.code === "Escape" ? el["levels-back"] :
          this.screen === el["pause-card"] ? el.resume :
          this.matchActive && !this.screen ? el.pause : null;
        if (action) {
          event.preventDefault();
          action.click();
        }
      }
      if (event.code === "KeyR" && game.training && this.matchActive && (!this.screen || this.screen === el["pause-card"]) &&
          !event.altKey && !event.ctrlKey && !event.metaKey) {
        event.preventDefault();
        this.resetPracticeBall();
      }
      if (event.code === "Tab" && this.screen) {
        const controls = this.screen.querySelectorAll(":is(button, input, select, textarea, [tabindex='0']):not([hidden], [hidden] *, :disabled)");
        const first = controls[0], last = controls[controls.length - 1];
        if (event.shiftKey && (document.activeElement === first || document.activeElement.tabIndex < 0)) {
          event.preventDefault();
          last.focus();
        }
        if (!event.shiftKey && document.activeElement === last) {event.preventDefault(); first.focus();}
      }
    });
    this.setMatchActive(game.auto);
    if (game.auto) renderer.startMatch();
    if (!this.matchActive) this.showScreen("main-menu");
    if (CFG.dev.allowed) this.bindDev(openDev);
    this.updateProgress();
    this.refreshDaily();
  }

  bindProgress() {
    const el = this.elements;
    for (const name of ["daily","profile"]) {
      el[name+"-open"].addEventListener("click", () => {
        el["daily-feedback"].textContent = "";
        this.showScreen(name+"-card");
        this.paintProgressScreens();
        this.refreshDaily();
      });
      el[name+"-back"].addEventListener("click", () => this.showScreen("main-menu",true,el[name+"-open"]));
    }
    el["daily-claim"].addEventListener("click", () => this.claimProgress("reward"));
    for (const id of ["daily-quests","profile-achievements"]) {
      el[id].addEventListener("click", event => {
        const button = event.target.closest("button[data-action]");
        if (button) this.claimProgress(button.dataset.action,button.dataset.id);
      });
    }
    bindPitchScroll(el["profile-achievements"],"button");
    bindPitchScroll(el["result-progress"],"button");
    window.addEventListener("storage", event => {
      if (event.key !== PROFILE_KEY && event.key !== null) return;
      this.profile.refresh();
      this.updateProgress();
      this.refreshDaily();
    });
    setInterval(() => {
      if (!document.hidden) this.refreshDaily();
    },CFG.daily.refreshMs);
  }

  progressData() {
    return this.dailyPreview?.data ?? this.profile.data;
  }

  progressDate(now = new Date()) {
    now.setDate(now.getDate()+(this.dailyPreview?.offset ?? 0));
    return localDate(now);
  }

  async refreshDaily() {
    const daily = this.profile.data.daily, today = localDate();
    if (!this.dailyRefresh && (today > daily.lastSeen || (today < daily.lastSeen && !daily.rollback))) {
      this.dailyRefresh = this.profile.syncDaily();
      await this.dailyRefresh;
      this.dailyRefresh = null;
      this.paintProgressScreens();
    }
    if (this.dailyPreview) {
      const date = this.progressDate();
      if (this.dailyPreview.observed !== date) {
        this.dailyPreview.observed = date;
        syncDailyDate(this.dailyPreview.data.daily,date);
        this.paintProgressScreens();
      }
    }
    this.paintDailyCountdown();
  }

  paintProgressScreens() {
    const el = this.elements, data = this.progressData(), date = this.progressDate(), daily = data.daily;
    const available = daily.date === date && !daily.rollback;
    const claimed = daily.lastClaim === date;
    const ready = available && (!claimed || daily.quests.some(entry => {
      const quest = CFG.daily.quests.find(q => q.id === entry.id);
      return !entry.claimed && entry.progress >= quest.target;
    }));
    el["daily-badge"].hidden = !ready;
    if (ready) el["daily-open"].setAttribute("aria-label","Daily, reward ready to claim");
    else el["daily-open"].removeAttribute("aria-label");
    if (this.screen === el["daily-card"]) this.paintDaily(data,date,available,claimed);
    if (this.screen === el["profile-card"]) this.paintProfile(data);
    if (this.dailyDevPanel) {
      const offset = this.dailyPreview?.offset ?? 0;
      const streak = daily.streak;
      const dayOffset = (offset >= 0 ? "+" : "") + offset;
      const status = date + "  ·  Offset " + dayOffset + "  ·  Streak " + streak +
        (this.dailyPreview ? "  ·  Test save" : "") + (daily.rollback ? "  ·  Clock lock" : "");
      if (el["dev-daily-status"].textContent !== status) el["dev-daily-status"].textContent = status;
    }
  }

  paintDaily(data,date,available,claimed) {
    const el = this.elements, daily = data.daily;
    const day = dailyRewardDay(daily,date), finalDay = CFG.daily.coins.length;
    el["daily-date"].textContent = (this.dailyPreview ? "Test · " : "") + date;
    el["daily-days"].replaceChildren(...CFG.daily.coins.map((coins,index) => {
      const number = index+1, card = document.createElement("li");
      const state = number < day || number === day && claimed ? "Claimed" : number === day ? "Today" : "Upcoming";
      card.dataset.state = state.toLowerCase();
      if (number === day && available) card.setAttribute("aria-current","date");
      card.setAttribute("aria-label","Day "+number+", "+state+", "+coins+" coins"+(number === finalDay ? " and "+CFG.daily.finalXp+" XP" : ""));
      const label = document.createElement("span"), value = document.createElement("strong");
      label.textContent = "Day " + number;
      value.textContent = (state === "Claimed" ? "✓ " : "") + coins;
      card.append(label,value);
      if (number === finalDay) {
        const xp = document.createElement("small");
        xp.textContent = "+"+CFG.daily.finalXp+" XP";
        card.append(xp);
      }
      return card;
    }));
    const button = el["daily-claim"];
    button.hidden = daily.rollback || claimed;
    button.disabled = !available || this.claimPending;
    button.textContent = "Claim " + CFG.daily.coins[day-1] + " coins" + (day === finalDay ? " + " + CFG.daily.finalXp + " XP" : "");
    el["daily-reroll"].textContent = daily.rerolled ? "Reroll used" : "1 free reroll";
    el["daily-quests"].replaceChildren(...daily.quests.map(entry => {
      const quest = CFG.daily.quests.find(q => q.id === entry.id);
      const ready = entry.progress >= quest.target;
      const item = this.progressItem(quest,entry.progress,quest.difficulty);
      if (entry.claimed) this.progressStatus(item,"Claimed");
      else if (ready && available) this.progressButton(item,"Claim","quest",quest.id);
      else if (!ready && available && !daily.rerolled) this.progressButton(item,"Reroll","reroll",quest.id);
      return item;
    }));
    this.paintDailyCountdown();
  }

  paintDailyCountdown() {
    const el = this.elements;
    if (this.screen !== el["daily-card"]) return;
    const daily = this.progressData().daily, now = new Date(), date = this.progressDate(new Date(+now));
    let message = "";
    if (daily.rollback) message = "Daily play resumes after " + daily.lastSeen;
    else if (date !== daily.date) message = "Daily progress unavailable";
    else if (daily.lastClaim === date) {
      const midnight = new Date(+now);
      midnight.setHours(24,0,0,0);
      const seconds = Math.max(0,Math.ceil((midnight-now)/1000));
      const remaining = [Math.floor(seconds/3600),Math.floor(seconds/60)%60,seconds%60];
      message = "Come back tomorrow · " + remaining.map(value => String(value).padStart(2,"0")).join(":");
    }
    if (el["daily-reset"].textContent !== message) el["daily-reset"].textContent = message;
  }

  paintProfile(data) {
    const el = this.elements, xp = levelProgress(data.xp), {stats,localStats,achievements} = data;
    el["profile-level"].textContent = "Level "+xp.level.toLocaleString();
    el["profile-xp-text"].textContent = xp.xp.toLocaleString()+" / "+xp.needed.toLocaleString()+" XP";
    this.drawXp(el["profile-xp"],data.xp);
    this.paintStats(el["profile-stats"],[
      ["Matches",stats.matches],["Wins",stats.wins],["Losses",stats.losses],["Goals scored",stats.goalsFor],
      ["Goals conceded",stats.goalsAgainst],["Best streak",stats.bestStreak],
      ...LEVELS.map(([tier]) => [tier+" wins",stats.winsByTier[tier]])
    ]);
    this.paintStats(el["profile-local"],[
      ["Matches",localStats.matches],["P1 wins",localStats.p1Wins],["P2 wins",localStats.p2Wins]
    ]);
    const list = el["profile-achievements"], scrollTop = list.scrollTop;
    list.replaceChildren(...CFG.daily.achievements.map(award => {
      const unlocked = achievements.unlocked.includes(award.id), claimed = achievements.claimed.includes(award.id);
      const item = this.progressItem(award,achievementProgress(data,award),
        claimed || unlocked ? "Unlocked" : "Locked");
      if (claimed) this.progressStatus(item,"Claimed");
      else if (unlocked) this.progressButton(item,"Claim","achievement",award.id);
      return item;
    }));
    list.scrollTop = scrollTop;
    el["profile-unlocked"].textContent = achievements.unlocked.length+" / "+CFG.daily.achievements.length+
      (this.dailyPreview ? " · Test" : "");
  }

  paintStats(list,stats) {
    list.replaceChildren(...stats.map(([label,value]) => {
      const row = document.createElement("div"), name = document.createElement("dt"), number = document.createElement("dd");
      name.textContent = label;
      number.textContent = value.toLocaleString();
      row.append(name,number);
      return row;
    }));
  }

  progressItem(entry,value,label) {
    const item = document.createElement("li");
    const title = document.createElement("strong"), detail = document.createElement("span");
    const track = document.createElement("progress"), count = document.createElement("span");
    item.dataset.id = entry.id;
    title.textContent = entry.text;
    detail.className = "progress-detail";
    detail.textContent = label+" · "+entry.coins+" coins"+(entry.xp ? " · "+entry.xp+" XP" : "");
    track.max = entry.target;
    track.value = value;
    track.setAttribute("aria-label",entry.text);
    count.className = "progress-count";
    count.textContent = value+" / "+entry.target;
    item.append(title,detail,track,count);
    return item;
  }

  progressButton(item,text,action,id) {
    const button = document.createElement("button");
    button.className = "menu-button"+(action === "reroll" ? "" : " menu-accent");
    button.textContent = text;
    button.setAttribute("aria-label",text+" "+item.firstElementChild.textContent);
    button.dataset.action = action;
    button.dataset.id = id;
    button.disabled = this.claimPending;
    item.append(button);
  }

  progressStatus(item,text) {
    const status = document.createElement("span");
    status.className = "progress-status";
    status.textContent = text;
    item.append(status);
  }

  async claimProgress(action,id) {
    if (this.claimPending) return;
    const date = this.progressDate(), preview = this.dailyPreview, previousFocus = document.activeElement;
    this.claimPending = true;
    let reward;
    if (preview) {
      const data = preview.data;
      reward = action === "achievement" ? claimAchievement(data,id) : applyDailyAction(data.daily,date,action,id);
      if (reward) grantProgress(data,reward);
    } else reward = await this.profile.claimProgress(action,id,date);
    this.claimPending = false;
    this.updateProgress();
    if (previousFocus && (!previousFocus.isConnected || previousFocus.hidden)) {
      this.screen?.querySelector("h2")?.focus({preventScroll:true});
    }
    if (!reward || action === "reroll") return;
    if (action === "achievement") this.showProgressToast("+"+reward.coins+" coins · Achievement claimed");
    else this.animateDailyClaim(reward);
  }

  animateDailyClaim(reward) {
    const el = this.elements["daily-feedback"], start = performance.now();
    const sequence = this.claimAnimation = {};
    const count = now => {
      if (sequence !== this.claimAnimation || this.screen !== this.elements["daily-card"]) return;
      const fraction = this.audio.motion.matches ? 1 : clamp((now-start)/CFG.daily.revealMs,0,1);
      el.textContent = "+"+Math.round(reward.coins*fraction)+" coins"+
        (fraction === 1 && reward.xp ? " · +"+reward.xp+" XP" : "");
      if (fraction < 1) requestAnimationFrame(count);
    };
    count(start);
  }

  showProgressToast(text) {
    const toast = this.elements["achievement-toast"];
    toast.textContent = text;
    toast.hidden = false;
    clearTimeout(this.progressToastTimer);
    this.progressToastTimer = setTimeout(() => { toast.hidden = true; },CFG.daily.toastMs);
  }

  showNewAchievements(unlocked) {
    if (unlocked.length) this.showProgressToast("Achievement unlocked · "+unlocked.join(" · "));
  }
  bindTwists() {
    const el = this.elements, {settings} = this.profile;
    const grid = el["twist-grid"];
    const random = {id:"random",name:"Random twist",description:"Roll a different modifier every match.",tag:"RANDOM"};
    const cards = [random,...MATCH_TWISTS.values()].map(({id,name,description,tag}) => {
      const item = document.createElement("li"), card = document.createElement("button");
      const title = document.createElement("strong"), detail = document.createElement("span"), badge = document.createElement("small");
      card.className = "menu-button twist-card";
      card.dataset.twist = id;
      title.textContent = name;
      detail.textContent = description;
      badge.className = "twist-tag";
      badge.textContent = tag;
      card.append(title,badge,detail);
      item.append(card);
      grid.append(item);
      card.addEventListener("click", () => {
        settings.twist = id;
        this.profile.save();
        paint();
      });
      return card;
    });
    const paint = () => {
      for (const card of cards) card.setAttribute("aria-pressed",String(card.dataset.twist === settings.twist));
    };
    const show = twists => {
      el["classic-tab"].setAttribute("aria-pressed",String(!twists));
      el["twists-tab"].setAttribute("aria-pressed",String(twists));
      el["classic-modes"].hidden = twists;
      el["twist-modes"].hidden = !twists;
      if (twists) paint();
    };
    el["classic-tab"].addEventListener("click", () => show(false));
    el["twists-tab"].addEventListener("click", () => show(true));
    el["twist-vs-bot"].addEventListener("click", () => this.openLevels(settings.twist));
    el["twist-two-players"].addEventListener("click", () => this.startMatch(undefined,true,false,settings.twist));
    bindPitchScroll(grid,"button");
  }

  openLevels(choice) {
    this.levelFromPlay = true;
    this.levelTwistChoice = choice;
    this.showScreen("level-menu");
  }

  bindPractice() {
    const el = this.elements, game = this.game;
    el["practice-toggle"].addEventListener("click", () => this.showPractice(el["practice-tools"].hidden));
    for (const [button,list] of [["practice-pick","practice-effects"],["practice-modifier-pick","practice-modifiers"]]) {
      el[button].addEventListener("click", () => this.showPracticeChoices(el[list].hidden ? list : null));
    }
    for (const id of ["practice-reset", "practice-pause-reset"]) {
      el[id].addEventListener("click", () => this.resetPracticeBall());
    }
    el["practice-orbs"].addEventListener("click", () => {
      game.setTrainingOrbs(!game.trainingOrbs);
      this.updatePracticeOrbs();
    });
    el["practice-test"].addEventListener("click", () => {
      if (game.phase !== "play") return;
      this.input.clear();
      game.testTrainingGoal();
      this.update(this.lastFps);
    });
    for (const [button,key] of [["practice-time","timeOfDay"],["practice-season","season"],["practice-weather","weather"]]) {
      el[button].addEventListener("click", () => {
        const conditions = this.activeConditions();
        const ids = Object.keys(STADIUM_CHOICES[key]);
        this.showTheme({...conditions,[key]:ids[(ids.indexOf(conditions[key])+1)%ids.length]},true);
      });
    }
    this.practiceEffects = Object.values(CFG.goal.styles).map(({id,name}) => {
      const button = document.createElement("button"), label = document.createElement("small");
      label.textContent = "preview";
      button.dataset.effect = id;
      button.append(name, " ", label);
      button.addEventListener("click", () => {
        game.trainingExplosion = id;
        this.updatePracticeEffects();
        this.showPracticeChoices(null);
        el["practice-pick"].focus({preventScroll:true});
      });
      el["practice-effects"].append(button);
      return button;
    });
    this.practiceModifiers = [{id:"",name:"None"},...MATCH_TWISTS.values()].map(({id,name}) => {
      const button = document.createElement("button");
      button.dataset.modifier = id;
      button.textContent = name;
      button.addEventListener("click", () => {
        this.input.clear();
        game.setTrainingModifier(id);
        this.updatePracticeModifiers();
        this.showPracticeChoices(null);
        el["practice-modifier-pick"].focus({preventScroll:true});
        this.update(this.lastFps);
      });
      el["practice-modifiers"].append(button);
      return button;
    });
  }

  showPractice(open) {
    const el = this.elements;
    el["practice-tools"].hidden = !open;
    el["practice-toggle"].setAttribute("aria-expanded", String(open));
    this.showPracticeChoices(null);
  }

  showPracticeChoices(list) {
    const el = this.elements;
    for (const [button,id] of [["practice-pick","practice-effects"],["practice-modifier-pick","practice-modifiers"]]) {
      el[id].hidden = list !== id;
      el[button].setAttribute("aria-expanded",String(list === id));
    }
  }

  updatePracticeModifiers() {
    const modifier = this.game.modifier;
    this.elements["practice-modifier-current"].textContent = modifier?.name ?? "None";
    for (const button of this.practiceModifiers) {
      button.setAttribute("aria-pressed",String(button.dataset.modifier === (modifier?.id ?? "")));
    }
  }

  updatePracticeOrbs() {
    const on = this.game.trainingOrbs;
    this.elements["practice-orbs"].setAttribute("aria-pressed", String(on));
    this.elements["practice-orb-state"].textContent = on ? "On" : "Off";
  }

  updatePracticeEffects() {
    const style = equippedExplosion(this.game.trainingExplosion ?? this.game.loadout.explosion);
    this.elements["practice-current"].textContent = style.name;
    for (const button of this.practiceEffects) {
      const id = button.dataset.effect;
      button.lastElementChild.hidden = this.profile.ownsCosmetic(id);
      button.setAttribute("aria-pressed", String(id === style.id));
    }
  }

  resetPracticeBall() {
    this.input.clear();
    this.game.resetTrainingBall();
    this.update(this.lastFps);
  }

  bindDev(openDev) {
    const el = this.elements, game = this.game, profile = this.profile;
    const card = el["dev-card"], toggles = card.querySelectorAll("[data-dev-toggle]");
    const dev = game.dev = {unlocked:false, botOff:false, freezeTimer:false, hitboxes:false, botDebug:false};
    const explosion = el["dev-explosion"], target = el["dev-goal-target"];
    const nextTwist = el["dev-next-twist"];
    for (const {id,name} of MATCH_TWISTS.values()) nextTwist.add(new Option(name,id));
    nextTwist.addEventListener("change", () => { dev.nextTwist = nextTwist.value; });
    for (const {id,name} of Object.values(CFG.goal.styles)) explosion.add(new Option(name,id));
    explosion.value = profile.data.settings.explosion;
    target.value = CFG.goal.affected;
    explosion.addEventListener("change", async () => {
      await profile.equipCosmetic(equippedExplosion(explosion.value).id,true);
      this.updateProgress();
    });
    target.addEventListener("change", () => {
      dev.goalTarget = target.value;
      if (dev.goalTarget !== CFG.goal.affected) game.devNoProgress = true;
    });
    el["dev-goal-preview"].addEventListener("click", () => this.openGoalPreview());
    let saved;
    try { saved = JSON.parse(localStorage.getItem(DEV_KEY)); } catch {}
    dev.unlocked = saved?.unlocked === true || openDev;
    DevErrors.setUnlocked(dev.unlocked);
    DevErrors.bind(el["dev-errors-log"], el["dev-errors-copy"], el["dev-errors-status"]);
    profile.infiniteCoins = dev.unlocked && saved?.infiniteCoins === true;
    this.showDevAccess();
    const saveDev = () => {
      try {
        if (dev.unlocked) localStorage.setItem(DEV_KEY, JSON.stringify({
          unlocked:true, infiniteCoins:profile.infiniteCoins
        }));
        else localStorage.removeItem(DEV_KEY);
      } catch {}
    };
    const paintToggles = () => {
      el["dev-infinite"].setAttribute("aria-pressed", String(profile.infiniteCoins));
      for (const button of toggles) button.setAttribute("aria-pressed", String(dev[button.dataset.devToggle]));
    };
    const showSection = section => {
      this.dailyDevPanel = section === "daily";
      for (const id of ["daily","flex","errors"]) {
        el["dev-"+id+"-open"].setAttribute("aria-expanded",String(section === id));
        el["dev-"+id].hidden = section !== id;
      }
      el["dev-commands"].hidden = Boolean(section);
      if (section === "errors") el["dev-errors-log"].scrollTop = el["dev-errors-log"].scrollHeight;
      if (this.dailyDevPanel) this.paintProgressScreens();
    };
    for (const id of ["daily","flex","errors"]) {
      el["dev-"+id+"-open"].addEventListener("click", () => showSection(el["dev-"+id].hidden ? id : null));
    }
    this.bindDevDaily();
    this.bindHackerFlexPreview();
    const open = () => {
      showSection(null);
      el["dev-resume"].hidden = !this.matchActive;
      for (const button of card.querySelectorAll("[data-live]")) button.disabled = !this.matchActive;
      this.updateProgress();
      this.showScreen("dev-card");
    };
    const close = () => {
      const screen = this.matchActive ? "pause-card" : "main-menu";
      const focus = dev.unlocked ? el[this.matchActive ? "pause-dev" : "menu-dev"] : null;
      this.showScreen(screen, true, focus);
    };
    const taps = [];
    el["menu-title"].addEventListener("click", () => {
      if (dev.unlocked || this.screen !== el["main-menu"]) return;
      const now = performance.now();
      while (taps.length && now-taps[0] > CFG.dev.tapWindow) taps.shift();
      taps.push(now);
      if (taps.length < CFG.dev.titleTaps) return;
      taps.length = 0;
      dev.unlocked = true;
      DevErrors.setUnlocked(true);
      saveDev();
      this.showDevAccess();
      open();
    });
    for (const id of ["menu-dev", "pause-dev"]) el[id].addEventListener("click", open);
    el["dev-back"].addEventListener("click", close);
    el["dev-resume"].addEventListener("click", () => el.resume.click());
    el["dev-fps"].addEventListener("click", () => el["show-fps"].click());
    el["dev-off"].addEventListener("click", () => {
      if (dev.botOff) game.setDevBotOff(false);
      dev.unlocked = dev.freezeTimer = dev.hitboxes = dev.botDebug = profile.infiniteCoins = false;
      DevErrors.setUnlocked(false);
      this.dailyPreview = null;
      this.devLaunch = false;
      dev.goalTarget = target.value = CFG.goal.affected;
      dev.nextTwist = nextTwist.value = "";
      game.flexesOff = false;
      game.flexFlair = game.flexMistake = undefined;
      el["dev-flex-off"].setAttribute("aria-pressed","false");
      for (const [id,key] of [["dev-flex-flair","flair"],["dev-flex-mistake","flexMistake"]]) {
        el[id].value = Math.round(BASE_CFG.bots.Hacker[key]*100);
        el[id+"-value"].value = el[id].value+"%";
      }
      saveDev();
      const url = new URL(location.href);
      if (url.searchParams.has("dev")) {
        url.searchParams.delete("dev");
        history.replaceState(history.state, "", url);
      }
      paintToggles();
      this.showDevAccess();
      this.updateProgress();
      close();
    });
    el["dev-infinite"].addEventListener("click", () => {
      profile.infiniteCoins = !profile.infiniteCoins;
      saveDev();
      paintToggles();
      this.updateProgress();
    });
    for (const [id,unlocked] of [["dev-unlock-items",true],["dev-lock-items",false]]) {
      el[id].addEventListener("click", async () => {
        await profile.setAllCosmetics(unlocked);
        this.updateProgress();
      });
    }
    for (const [id,unlocked] of [["dev-unlock-hacker",true],["dev-lock-hacker",false]]) {
      el[id].addEventListener("click", async () => {
        await profile.setHackerUnlocked(unlocked);
        this.updateProgress();
      });
    }
    for (const button of toggles) button.addEventListener("click", () => {
      const key = button.dataset.devToggle, enabled = !dev[key];
      if (key === "botOff") game.setDevBotOff(enabled);
      else dev[key] = enabled;
      if (key === "freezeTimer" && enabled) game.devNoRewards = true;
      paintToggles();
    });
    for (const button of card.querySelectorAll("[data-coins]")) button.addEventListener("click", async () => {
      await profile.addCoins(Number(button.dataset.coins));
      this.updateProgress();
    });
    el["dev-coin-value"].max = Number.MAX_SAFE_INTEGER;
    el["dev-coin-form"].addEventListener("submit", async event => {
      event.preventDefault();
      const coins = el["dev-coin-value"].valueAsNumber;
      if (!Number.isSafeInteger(coins) || coins < 0) return;
      await profile.setCoins(coins);
      this.updateProgress();
    });
    el["dev-add-xp"].addEventListener("click", async () => {
      await profile.addXp(100);
      this.updateProgress();
    });
    for (const button of card.querySelectorAll("[data-level-step]")) button.addEventListener("click", async () => {
      await profile.stepLevel(Number(button.dataset.levelStep));
      this.updateProgress();
    });
    el["dev-reset-ball"].addEventListener("click", () => {
      game.devNoProgress = true;
      game.ball.reset(0);
    });
    el["dev-reset-round"].addEventListener("click", () => game.resetDevRound());
    el["dev-clear-orbs"].addEventListener("click", () => {
      game.devNoProgress = true;
      game.clearOrb();
    });
    for (const button of card.querySelectorAll("[data-orb]")) {
      button.addEventListener("click", () => game.spawnDevOrb(button.dataset.orb));
    }
    paintToggles();
    if (openDev) {
      saveDev();
      if (this.matchActive) this.pause();
      open();
    }
  }

  bindDevDaily() {
    const el = this.elements;
    const edit = change => {
      const preview = this.dailyPreview ??= {offset:0,data:structuredClone(this.profile.data)};
      if (this.matchActive) this.game.devNoProgress = true;
      change(preview);
      preview.observed = this.progressDate();
      syncDailyDate(preview.data.daily,preview.observed);
      this.paintProgressScreens();
    };
    for (const [id,step] of [["dev-day-prev",-1],["dev-day-next",1]]) {
      el[id].addEventListener("click", () => edit(preview => { preview.offset += step; }));
    }
    el["dev-day-real"].addEventListener("click", () => {
      this.dailyPreview = null;
      this.paintProgressScreens();
      this.refreshDaily();
    });
    el["dev-daily-reset"].addEventListener("click", () => edit(({data}) => { data.daily = readDaily(); }));
    el["dev-quest-complete"].addEventListener("click", () => edit(({data}) => {
      syncDailyDate(data.daily,this.progressDate());
      if (data.daily.rollback) return;
      const quest = data.daily.quests.find(entry => entry.progress < CFG.daily.quests.find(q => q.id === entry.id).target);
      if (quest) quest.progress = CFG.daily.quests.find(q => q.id === quest.id).target;
    }));
    const awards = el["dev-achievement-select"];
    for (const award of CFG.daily.achievements) awards.add(new Option(award.text,award.id));
    el["dev-achievement-unlock"].addEventListener("click", () => edit(({data}) => {
      if (data.achievements.unlocked.includes(awards.value)) return;
      data.achievements.unlocked.push(awards.value);
      this.showNewAchievements([awards.selectedOptions[0].text]);
    }));
  }

  goalPointerDown(event) {
    if (!this.preview && (!this.matchActive || this.game.training || this.game.phase !== "goal" || this.screen)) return;
    if (this.game.twoPlayers && this.input.hasPointer) {
      this.goalTap = null;
      return;
    }
    if (event.button !== 0 || this.goalTap || this.input.hasPointer || event.target.closest("button")) return;
    if (this.preview) event.stopPropagation();
    this.goalTap = {id:event.pointerId, x:event.clientX, y:event.clientY};
  }

  goalPointerMove(event) {
    const tap = this.goalTap;
    if (tap?.id === event.pointerId && Math.hypot(event.clientX-tap.x,event.clientY-tap.y) > CFG.goal.tapSlop) {
      this.goalTap = null;
    }
  }

  goalPointerUp(event) {
    const tap = this.goalTap;
    if (tap?.id !== event.pointerId) return;
    this.goalTap = null;
    if (Math.hypot(event.clientX-tap.x,event.clientY-tap.y) > CFG.goal.tapSlop) return;
    event.stopPropagation();
    if (this.preview) this.closeGoalPreview();
    else {
      this.input.clear();
      this.game.withRules(() => this.game.endGoal(true));
    }
  }

  openGoalPreview() {
    const game = this.game;
    this.preview = createGoalPreview();
    this.input.clear();
    this.showScreen(null);
    this.elements.announcement.hidden = true;
    this.elements["call-label"].hidden = true;
    this.elements["call-text"].textContent = "GOAL!";
    this.elements["match-hud"].inert = true;
    this.elements["match-controls"].hidden = true;
    this.audio.unlock();
    startGoalPreview(this.preview,equippedExplosion(game.loadout.explosion),game.humanSide,
      game.dev.goalTarget ?? CFG.goal.affected,game.motion.matches,game.loadout,this.audio,
      this.matchActive ? game.players : null);
  }

  bindHackerFlexPreview() {
    const el = this.elements, skill = BASE_CFG.bots.Hacker;
    const game = this.game;
    for (const [id,property,defaultValue] of [["dev-flex-flair","flexFlair",skill.flair],
      ["dev-flex-mistake","flexMistake",skill.flexMistake]]) {
      const slider = el[id], output = el[id+"-value"];
      slider.value = Math.round(defaultValue*100);
      const update = () => {
        output.value = slider.value+"%";
        const value = slider.valueAsNumber/100;
        game[property] = value === defaultValue ? undefined : value;
        this.markFlexTuning();
      };
      update();
      this.bindSlider(slider, update);
    }
    const off = el["dev-flex-off"];
    off.addEventListener("click", () => {
      game.flexesOff = !game.flexesOff;
      off.setAttribute("aria-pressed",String(game.flexesOff));
      this.markFlexTuning();
    });
    for (const entry of HACKER_FLEXES) {
      const button = document.createElement("button");
      button.className = "menu-button";
      button.dataset.flex = entry.id;
      button.textContent = entry.name;
      el["dev-flex-moves"].append(button);
      button.addEventListener("click", () => {
        this.preview = createHackerFlexPreview(entry,el["dev-flex-flair"].valueAsNumber/100,
          el["dev-flex-mistake"].valueAsNumber/100,off.getAttribute("aria-pressed") === "true");
        this.preview.audio = this.audio;
        this.preview.motion = this.game.motion;
        this.input.clear();
        this.showScreen(null);
        el.announcement.hidden = el["call-label"].hidden = el["match-hud"].inert = el["match-controls"].hidden = true;
        this.audio.unlock();
        this.root.focus({preventScroll:true});
      });
    }
  }

  markFlexTuning() {
    const game = this.game;
    if (!game.modifier && !game.training && !game.twoPlayers &&
        (game.flexesOff || game.flexFlair !== undefined || game.flexMistake !== undefined) &&
        game.bots.some((bot,i) => bot?.hacker && game.isBot(i))) game.devNoProgress = game.devNoRewards = true;
  }

  stepPreview(dt,elapsed) {
    const scene = this.preview, goal = scene.celebration;
    if (scene.flexPreview) {
      scene.stepHackerFlexPreview(dt,elapsed);
      if (scene.previewTime >= 6) this.closeGoalPreview();
      return;
    }
    if (goal.advance(scene,dt,elapsed)) this.closeGoalPreview();
    else {
      const opacity = goal.endingOpacity();
      this.elements.announcement.hidden = opacity === 1;
      this.elements.announcement.style.opacity = opacity;
    }
  }

  closeGoalPreview() {
    const flex = this.preview?.flexPreview;
    this.preview = this.goalTap = null;
    this.audio.quiet();
    this.elements.announcement.hidden = true;
    this.elements.announcement.style.opacity = "";
    this.elements["call-label"].hidden = false;
    this.elements["match-controls"].hidden = !this.matchActive;
    this.showScreen("dev-card",true,flex ? this.elements["dev-flex-moves"].querySelector('[data-flex="'+flex.id+'"]') :
      this.elements["dev-goal-preview"]);
  }

  showDevAccess() {
    for (const id of ["menu-dev", "pause-dev", "match-dev"]) this.elements[id].hidden = !this.game.dev.unlocked;
  }

  openShop(review = false) {
    this.shop ??= new Shop(this.elements,this.profile,this.renderer,(unlocked = []) => {
      this.updateProgress();
      this.showNewAchievements(unlocked);
    });
    this.renderer.drawMenu(0,this.game.loadout);
    this.showScreen("shop-card");
    this.shop.open(review);
  }

  updateProgress() {
    const {coins, xp, level, stats, localStats} = this.profile.data, el = this.elements;
    this.game.enforceTierUnlock();
    this.selectLevel(this.profile.settings.difficulty);
    this.updateHackerCard();
    this.game.loadout = this.profile.loadout;
    el["menu-coins"].textContent = el["level-coins"].textContent = this.profile.coinBalance.toLocaleString();
    if (el["dev-coin-value"]) {
      el["dev-coin-value"].value = coins;
      el["dev-level"].value = "Level " + level.toLocaleString();
      el["dev-explosion"].value = this.game.loadout.explosion;
      el["dev-active-twist"].textContent = "Active · " + (this.game.modifier?.name ?? "None");
    }
    el["menu-level"].textContent = "Level " + level.toLocaleString();
    this.drawXp(el["menu-xp"], xp);
    for (const value of this.statValues) value.textContent = stats[value.dataset.stat].toLocaleString();
    for (const value of this.localStatValues) value.textContent = localStats[value.dataset.localStat].toLocaleString();
    this.paintProgressScreens();
  }

  drawXp(bar, xp) {
    const progress = levelProgress(xp);
    bar.max = progress.needed;
    bar.value = progress.xp;
  }

  async showRewards(winner) {
    const game = this.game, el = this.elements;
    if (game.progressRecorded) return;
    game.progressRecorded = true;
    const eligible = this.earnsProgress && !game.auto && !game.training && !game.twoPlayers && !game.devNoRewards;
    el["result-local"].hidden = !game.twoPlayers;
    if (el["result-dev"]) el["result-dev"].hidden = game.twoPlayers || !game.devNoRewards;
    el["result-rewards"].hidden = true;
    el["result-progress"].hidden = true;
    if (game.twoPlayers && !game.devNoRewards) {
      await this.profile.recordLocalMatch(winner);
      this.updateProgress();
    }
    if (!eligible) return;
    const side = game.humanSide, round = game.round;
    const events = !game.devNoProgress && {...game.progressEvents,overtime:game.overtime};
    const reward = await this.profile.recordMatch(game.bots[1-side].tier,game.scores[side],game.scores[1-side],events,Boolean(game.modifier));
    this.updateProgress();
    if (!reward) return;
    const {quests = [],unlocked = []} = reward.progress ?? {};
    this.showNewAchievements(unlocked);
    if (game.round !== round || game.phase !== "result" || !this.matchActive) return;
    const lines = [
      ...quests.map(q => q.text+" · "+(q.progress === q.target ? "Ready to claim" : q.progress+" / "+q.target)),
      ...unlocked.map(title => title+" · Achievement unlocked")
    ];
    el["result-progress"].replaceChildren(...lines.map(text => {
      const item = document.createElement("li");
      item.textContent = text;
      return item;
    }));
    el["result-progress"].scrollTop = 0;
    el["result-progress"].hidden = !lines.length;
    el["result-rewards"].hidden = false;
    el["reward-xp"].textContent = "+" + reward.xp.toLocaleString() + " XP";
    el["level-up"].textContent = "";
    const start = performance.now();
    this.rewardAnimation = {reward, start, lastTick:start, coins:0, xp:reward.beforeXp};
    el["skip-rewards"].hidden = false;
    el["reward-coins"].textContent = "+0";
    this.drawXp(el["result-xp"], reward.beforeXp);
    if (this.audio.motion.matches) this.finishRewards();
  }

  updateRewards(now) {
    const animation = this.rewardAnimation, el = this.elements;
    const {reward, start} = animation;
    const fraction = clamp((now-start)/CFG.economy.revealTime,0,1);
    if (fraction === 1) {
      this.finishRewards();
      return;
    }
    const coins = Math.floor(reward.coins*fraction);
    if (coins !== animation.coins) {
      animation.coins = coins;
      el["reward-coins"].textContent = "+" + coins.toLocaleString();
      if (now-animation.lastTick >= CFG.economy.tickTime) {
        animation.lastTick = now;
        this.audio.tap();
      }
    }
    const xp = reward.beforeXp + Math.floor((reward.afterXp-reward.beforeXp)*fraction);
    if (xp !== animation.xp) {
      animation.xp = xp;
      this.drawXp(el["result-xp"], xp);
    }
  }

  finishRewards() {
    if (!this.rewardAnimation) return;
    const {reward} = this.rewardAnimation, el = this.elements;
    this.rewardAnimation = null;
    el["reward-coins"].textContent = "+" + reward.coins.toLocaleString();
    this.drawXp(el["result-xp"], reward.afterXp);
    if (reward.leveledUp) el["level-up"].textContent = "Level up! Level " + reward.level.toLocaleString();
    if (document.activeElement === el["skip-rewards"]) el.rematch.focus({preventScroll:true});
    el["skip-rewards"].hidden = true;
  }

  selectLevel(tier) {
    for (const button of this.levelButtons) {
      button.setAttribute("aria-pressed", String(button.dataset.tier === tier));
    }
  }

  updateHackerCard() {
    const el = this.elements, locked = !this.profile.data.hackerUnlocked;
    const price = CFG.economy.hackerPrice;
    const needed = Math.max(0,price-this.profile.coinBalance);
    const hint = needed ? needed.toLocaleString("en-US") + " more coins" : "";
    const priceText = price.toLocaleString("en-US") + " coins";
    this.hackerCard.dataset.locked = String(locked);
    this.hackerCard.querySelector(".hacker-lock").hidden = !locked;
    this.hackerCard.querySelector(".hacker-price").hidden = !locked;
    this.hackerCard.querySelector("#hacker-price").textContent = priceText;
    this.hackerCard.querySelector("#hacker-hint").textContent = locked ? hint : "";
    this.hackerCard.querySelector("#hacker-hint").hidden = !locked || !needed;
    el["hacker-purchase-price"].textContent = priceText;
    el["hacker-purchase-status"].textContent = hint;
    el["hacker-buy"].disabled = Boolean(this.buyingHacker || !locked || needed > 0);
    if (el["dev-unlock-hacker"]) {
      el["dev-unlock-hacker"].disabled = !locked;
      el["dev-lock-hacker"].disabled = locked;
    }
  }

  openHackerPurchase() {
    this.updateHackerCard();
    this.showScreen("hacker-confirm");
  }

  showScreen(id, back = false, focus = null) {
    const next = id ? this.elements[id] : null;
    const previous = this.screen;
    if (previous === next) return;
    this.screen = next;
    this.syncWeatherAudio();
    const {veil} = this.elements;
    veil.hidden = false;
    veil.dataset.active = String(Boolean(next));
    veil.dataset.direction = back ? "back" : "forward";
    for (const screen of this.screens) {
      if (screen !== previous && screen !== next) screen.hidden = true;
      screen.inert = screen !== next;
    }
    if (next) {
      next.hidden = false;
      next.dataset.state = "enter";
    }
    if (previous) previous.dataset.state = "exit";
    const hud = this.elements["match-hud"];
    hud.inert = Boolean(next);
    (focus || next?.querySelector("h1, h2[tabindex], button") || this.root).focus({preventScroll:true});
  }

  setMatchActive(active) {
    this.matchActive = active;
    this.elements["match-hud"].hidden = this.elements["match-controls"].hidden = !active;
    if (!active) this.elements.announcement.hidden = this.elements["twist-banner"].hidden = true;
  }

  bindThemeSelect(select,key) {
    const settings = this.audio.settings;
    const choices = [{id:"random", name:key === "timeOfDay" ? "Random (new each time)" : "Random"},
      ...Object.values(STADIUM_CHOICES[key])];
    for (const {id, name} of choices) {
      select.add(new Option(name,id));
    }
    select.value = settings[key];
    select.addEventListener("change", () => {
      const id = select.value;
      settings[key] = id;
      const conditions = this.activeConditions();
      let next = id === "random" ? conditions : {...conditions,[key]:id};
      if (settings.weather === "random" && !STADIUM_SEASONS[next.season].weather[next.weather]) {
        next = this.rollConditions({...settings,season:next.season},next,{keepTime:true});
      }
      this.showTheme(next);
      this.profile.save();
    });
  }

  activeConditions() {
    return this.pendingConditions ?? this.renderer.conditions;
  }

  rerollTheme() {
    this.showTheme(this.rollConditions(this.audio.settings,this.activeConditions()));
  }

  updatePracticeConditions(conditions) {
    const el = this.elements;
    el["practice-theme"].textContent = STADIUM_THEMES[conditions.timeOfDay].name;
    el["practice-season-name"].textContent = STADIUM_SEASONS[conditions.season].name;
    el["practice-weather-name"].textContent = STADIUM_WEATHER[conditions.weather].name;
  }

  syncWeatherAudio() {
    const hidden = document.hidden;
    const silent = hidden || (this.matchActive && this.game.phase === "paused") ||
      this.screen === this.elements["shop-card"] || this.screen === this.elements["dev-card"];
    const ambience = STADIUM_WEATHER[this.renderer.conditions.weather].ambience;
    const level = silent ? 0 : this.matchActive && !this.screen ? 1 : this.screen === this.elements["main-menu"] ? .8 : .55;
    this.audio.setWeather(ambience,level,hidden);
  }

  showTheme(conditions,sessionOnly=false) {
    const renderer = this.renderer;
    if (!sessionOnly && !this.seededConditions) rememberStadium(conditions);
    if (sameStadiumConditions(this.activeConditions(),conditions)) return;
    if (this.matchActive && this.game.training) this.updatePracticeConditions(conditions);
    if (this.themeFade) {
      this.themeFade.width = this.themeFade.height = 0;
      this.themeFade.remove();
      this.themeFade = null;
    }
    this.pendingConditions = null;
    if (sameStadiumConditions(renderer.conditions,conditions)) return;
    const pitch = renderer.canvas;
    if (renderer.motion.matches) {
      renderer.setTheme(conditions);
      this.syncWeatherAudio();
      return;
    }
    const previous = document.createElement("canvas");
    previous.className = "pitch-theme-fade";
    previous.setAttribute("aria-hidden", "true");
    previous.width = pitch.width;
    previous.height = pitch.height;
    previous.getContext("2d").drawImage(pitch, 0, 0);
    pitch.after(previous);
    this.themeFade = previous;
    this.pendingConditions = conditions;
    // Paint the outgoing pitch first, then rebuild the cache under the snapshot.
    requestAnimationFrame(() => requestAnimationFrame(() => {
      if (!previous.isConnected) return;
      this.pendingConditions = null;
      renderer.setTheme(conditions);
      this.syncWeatherAudio();
      if (this.matchActive && this.game.phase === "countdown" && this.game.round === this.openingRound) {
        renderer.startMatch();
      }
      previous.animate([{opacity:1}, {opacity:0}], {duration:CFG.themes.switchFadeMs, fill:"forwards"})
        .onfinish = () => {
          previous.width = previous.height = 0;
          previous.remove();
          if (this.themeFade === previous) this.themeFade = null;
        };
    }));
  }

  startMatch(tier,twoPlayers=!tier && this.game.twoPlayers,training=false,choice=this.matchTwistChoice) {
    const game = this.game, el = this.elements;
    const settings = this.audio.settings;
    tier = availableBotTier(tier,this.profile.data.hackerUnlocked);
    this.matchTwistChoice = choice;
    const devTwist = !training && game.dev?.nextTwist;
    let modifier = devTwist || choice;
    if (modifier === "random") {
      const available = CFG.twists.entries.filter(entry => entry.id !== settings.lastRandomTwist);
      modifier = available[Math.floor(Math.random()*available.length)].id;
      settings.lastRandomTwist = modifier;
    }
    if (devTwist) game.dev.nextTwist = el["dev-next-twist"].value = "";
    game.setTraining(training);
    game.twoPlayers = twoPlayers;
    if (twoPlayers) {
      game.auto = false;
      game.bots.fill(null);
      game.loadouts[1] ??= {...DEFAULT_LOADOUT};
    }
    if (tier) {
      game.auto = false;
      settings.difficulty = tier;
      this.selectLevel(tier);
    }
    this.profile.save();
    this.input.setMode(twoPlayers);
    this.root.dataset.training = String(training);
    el["practice-toggle"].hidden = el["practice-pause-reset-item"].hidden = el["practice-no-rewards"].hidden = !training;
    el["call-label"].hidden = training;
    this.showPractice(false);
    game.restart(modifier,tier);
    this.markFlexTuning();
    if (devTwist) game.devNoRewards = true;
    if (this.devLaunch || this.dailyPreview) game.devNoProgress = true;
    if (training) {
      this.updatePracticeConditions(this.activeConditions());
      this.updatePracticeOrbs();
      this.updatePracticeEffects();
      this.updatePracticeModifiers();
    }
    el["home-team"].textContent = twoPlayers ? "P1" : "YOU";
    el["away-team"].textContent = twoPlayers ? "P2" : "BOT";
    el["change-level-item"].hidden = twoPlayers;
    el["local-debug"].hidden = !(twoPlayers && this.renderer.debug);
    el.pitch.setAttribute("aria-label", training ? "Football stadium with one player and two goals" :
      twoPlayers ? "Football stadium with P1 on the left and P2 on the right" :
        "Football stadium with your player on the left and the bot on the right");
    this.rewardAnimation = null;
    this.renderer.startMatch();
    this.phase = null;
    this.openingRound = game.round;
    this.setMatchActive(true);
    this.update(this.lastFps);
    this.syncWeatherAudio();
  }

  returnToMenu(id) {
    if (id === "main-menu") this.rerollTheme();
    this.input.clear();
    this.rewardAnimation = null;
    this.audio.quiet();
    this.game.leaveMatch();
    this.setMatchActive(false);
    this.showScreen(id, true);
  }

  bindSlider(slider, onInput) {
    slider.addEventListener("input", onInput);
    const setFromPointer = event => {
      const bounds = slider.getBoundingClientRect();
      const unit = matchMedia("(orientation: portrait)").matches ?
        (event.clientY-bounds.top)/bounds.height : (event.clientX-bounds.left)/bounds.width;
      const min = Number(slider.min), max = Number(slider.max);
      const value = Math.round(min + clamp(unit,0,1)*(max-min));
      if (slider.valueAsNumber === value) return;
      slider.value = value;
      onInput();
    };
    slider.addEventListener("pointerdown", event => {
      if (event.button !== 0) return;
      event.preventDefault();
      slider.focus();
      slider.setPointerCapture(event.pointerId);
      setFromPointer(event);
    });
    for (const type of ["pointermove", "pointerup"]) {
      slider.addEventListener(type, event => {
        if (slider.hasPointerCapture(event.pointerId)) setFromPointer(event);
      });
    }
  }

  openSettings(from = null) {
    this.settingsFrom = from;
    if (this.matchActive) {
      this.input.clear();
      this.game.pause();
      this.elements.announcement.hidden = true;
    }
    this.showScreen("settings-card");
    this.elements["settings-content"].scrollTop = 0;
  }

  closeSettings() {
    const el = this.elements;
    if (this.settingsFrom === "main-menu") this.showScreen("main-menu", true, el["menu-settings"]);
    else if (this.settingsFrom === "pause-card" || document.hidden) {
      this.showScreen("pause-card", true, el["pause-settings"]);
    } else {
      this.refreshDaily();
      this.game.resume();
      this.phase = null;
      this.update(this.lastFps, true);
      el.settings.focus({preventScroll:true});
    }
  }

  onHidden() {
    if (this.preview) this.closeGoalPreview();
    if (!this.matchActive) return;
    if (this.screen === this.elements["settings-card"] || this.screen === this.elements["reset-card"]) {
      this.settingsFrom = "pause-card";
    }
    this.pause();
  }

  pause() {
    this.input.clear();
    this.game.pause();
    this.update(this.lastFps);
  }

  async fullscreen() {
    try {
      if (document.fullscreenElement || document.webkitFullscreenElement) {
        await (document.exitFullscreen || document.webkitExitFullscreen).call(document);
      } else {
        const page = document.documentElement;
        await (page.requestFullscreen || page.webkitRequestFullscreen).call(page);
      }
      this.updateFullscreen();
    } catch {
      this.fullscreenLabel("Unavailable ");
    }
  }

  updateFullscreen() {
    const active = document.fullscreenElement || document.webkitFullscreenElement;
    this.fullscreenLabel(active ? "Exit fullscreen " : "Fullscreen ");
  }

  fullscreenLabel(label) {
    for (const item of this.root.querySelectorAll(".fullscreen-label")) item.textContent = label.trim();
  }

  update(fps, back = false) {
    const game = this.game, el = this.elements;
    if (!this.matchActive || this.preview) return;
    const modifier = game.modifier;
    const tag = el["twist-tag"], banner = el["twist-banner"];
    if (tag.textContent !== (modifier?.tag ?? "")) tag.textContent = modifier?.tag ?? "";
    if (tag.hidden === Boolean(modifier)) tag.hidden = !modifier;
    const showBanner = modifier && game.phase === "countdown" && game.round === this.openingRound &&
      CFG.match.countdown-game.phaseTime < CFG.twists.bannerTime;
    if (banner.hidden === Boolean(showBanner)) banner.hidden = !showBanner;
    if (showBanner && banner.textContent !== modifier.name) banner.textContent = modifier.name;
    if (game.twoPlayers) {
      const showHints = game.round === this.openingRound && (game.phase === "countdown" ||
        (game.phase === "play" && CFG.match.duration-game.remaining < CFG.local.sideHintTime));
      if (el["side-hints"].hidden === showHints) el["side-hints"].hidden = !showHints;
      const debug = el["local-debug"];
      if (!debug.hidden) {
        const [p1,p2] = this.input.players;
        const text = "2P debug\n" + this.localStickText(p1,1) + "\n" + this.localStickText(p2,2);
        if (debug.textContent !== text) debug.textContent = text;
      }
    } else if (!el["side-hints"].hidden) el["side-hints"].hidden = true;
    if (game.scores[0] !== this.lastHome) el["home-score"].textContent = this.lastHome = game.scores[0];
    if (game.scores[1] !== this.lastAway) el["away-score"].textContent = this.lastAway = game.scores[1];
    const second = Math.max(0, Math.ceil(game.remaining));
    if (this.lastSecond !== second || this.lastOT !== game.overtime) {
      this.lastSecond = second;
      this.lastOT = game.overtime;
      el.timer.textContent = game.overtime ? "SD" : Math.floor(second / 60) + ":" + String(second % 60).padStart(2,"0");
      el["clock-label"].textContent = game.overtime ? "SUDDEN DEATH" : "MATCH";
    }
    const roundedFps = Math.round(fps);
    if (this.showFps && this.lastFps !== roundedFps) {
      this.lastFps = roundedFps;
      el.fps.textContent = roundedFps + " FPS";
    }
    if (game.phase !== this.phase) {
      this.phase = game.phase;
      this.goalTap = null;
      this.lastCount = -1;
      const paused = this.phase === "paused", result = this.phase === "result";
      el["practice-test"].disabled = this.phase !== "play";
      el.announcement.hidden = this.phase !== "countdown" && this.phase !== "goal";
      el.announcement.style.opacity = "";
      if (paused || result) {
        this.input.clear();
        if (result) {
          const winner = game.scores[0] > game.scores[1] ? 0 : 1;
          el["result-title"].textContent = game.twoPlayers ? "P" + (winner+1) + " wins" :
            winner === 0 ? "You win!" : "Bot wins";
          el["result-score"].textContent = el["home-team"].textContent + "  " + game.scores[0] + " – " +
            game.scores[1] + "  " + el["away-team"].textContent;
          el["result-twist"].hidden = !modifier;
          if (modifier) el["result-twist-name"].textContent = "Twist match · " + modifier.name;
          this.showRewards(winner);
          this.showScreen("result-card");
        } else if (this.screen !== el["settings-card"] && this.screen !== el["reset-card"] &&
            this.screen !== el["dev-card"]) this.showScreen("pause-card");
      } else {
        this.showScreen(null, back);
        if (this.phase === "goal") {
          const scorer = game.twoPlayers ? "P" + (game.scorer+1) + " SCORES" : game.scorer === 0 ? "YOU SCORE" : "BOT SCORES";
          el["call-label"].textContent = game.combo > 1 ? scorer + " · ×" + game.combo + " COMBO" : scorer;
          el["call-text"].textContent = "GOAL!";
        } else if (this.phase === "countdown") {
          el["call-label"].textContent = "KICKOFF";
        }
      }
    }
    if (this.phase === "countdown") {
      const count = Math.max(1, Math.ceil(game.phaseTime));
      if (this.lastCount !== count) el["call-text"].textContent = this.lastCount = count;
    } else if (this.phase === "goal") {
      el.announcement.style.opacity = game.celebration.endingOpacity();
    }
    if (this.rewardAnimation) this.updateRewards(performance.now());
  }

  localStickText(player,number) {
    return "P" + number + "  touch " + (player.stickId ?? "—") +
      "  stick " + player.stickX.toFixed(2) + ", " + player.stickY.toFixed(2);
  }
}

function bindPitchScroll(scroll,buttonSelector) {
  const portrait = matchMedia('(orientation: portrait)');
  const axis = event => portrait.matches ? -event.clientX : event.clientY;
  let drag, finishedTouch = null;
  scroll.addEventListener('pointerdown', event => {
    if (event.pointerType === 'mouse' || !event.isPrimary || event.target.matches('input[type="range"]')) return;
    const card = buttonSelector ? event.target.closest(buttonSelector) : null;
    drag = {id:event.pointerId,start:axis(event),top:scroll.scrollTop,card,moved:false};
  });
  scroll.addEventListener('pointermove', event => {
    if (drag?.id !== event.pointerId) return;
    const delta = axis(event)-drag.start;
    if (!drag.moved) {
      if (Math.abs(delta) < 6) return;
      drag.moved = true;
      scroll.setPointerCapture(event.pointerId);
    }
    scroll.scrollTop = drag.top-delta;
  });
  scroll.addEventListener('pointerup', event => {
    if (drag?.id !== event.pointerId) return;
    const {card,moved} = drag;
    drag = null;
    finishedTouch = moved || buttonSelector ? event.pointerId : null;
    // Native click can be suppressed just after scrolling. Activate a stationary tap once.
    if (!moved && card && !card.disabled && card.contains(document.elementFromPoint(event.clientX,event.clientY))) {
      card.focus({preventScroll:true});
      card.click();
    }
  });
  for (const type of ['pointercancel','lostpointercapture']) {
    scroll.addEventListener(type, event => {
      if (drag?.id === event.pointerId && (type === 'pointercancel' || event.target === scroll)) drag = null;
    });
  }
  scroll.addEventListener('click', event => {
    if (event.detail === 0 || event.pointerId !== finishedTouch) return;
    event.stopPropagation();
    event.preventDefault();
  },true);
}
