import assert from "node:assert/strict";
import {execFileSync} from "node:child_process";
import {mkdirSync,readFileSync,writeFileSync} from "node:fs";
import {createRequire} from "node:module";
import {tmpdir} from "node:os";
import {join} from "node:path";
import {compileFunction} from "node:vm";

const require = createRequire(import.meta.url);
const url = process.argv.slice(2).find(value => !value.startsWith("--")) || "http://localhost:8000/";
const levels = ["Rookie", "Normal", "Hard", "Legend"];
const inputs = ["mouse", "touch", "Enter", "Space"];
const twists = ["bigBall","lowGravity","tinyGoals","speedBoost","bouncyWalls","slipperyPitch","orbStorm","giantMatch"];

async function smoke(browser, width, height) {
  const page = await browser.newPage({viewport: {width, height}, hasTouch: true});
  page.setDefaultTimeout(6000);
  const errors = [];
  await page.addInitScript(() => {
    document.addEventListener("DOMContentLoaded", () => {
      window.smokeBotRuns = 0;
      Bot = class extends Bot {
        constructor(...args) { window.smokeBotRuns++; super(...args); }
        reset() { window.smokeBotRuns++; return super.reset(); }
        read(...args) { window.smokeBotRuns++; return super.read(...args); }
      };
      const setTheme = Renderer.prototype.setTheme;
      Renderer.prototype.setTheme = function (conditions) {
        setTheme.call(this, conditions);
        if (this.canvas.id === "pitch") {
          window.smokeTheme = this.theme.id;
          window.smokeConditions = this.conditions;
        }
      };
    });
  });
  page.on("console", message => {
    // Some Chromium builds request a favicon even though the game has no icon.
    if (message.type() === "error" && message.location().url !== new URL("/favicon.ico", url).href) {
      errors.push("Console: " + message.text());
    }
  });
  page.on("pageerror", error => errors.push("Page: " + error.stack));
  const client = await page.context().newCDPSession(page);
  const find = selector => page.locator(selector);
  const click = selector => find(selector).click();
  const active = selector => find(selector + '[data-state="enter"]').waitFor();
  const phase = name => page.waitForFunction(value => window.matchGame?.phase === value, name);
  const checkErrors = () => assert.deepEqual(errors, []);
  const prefix = width + "x" + height;

  async function step(label, run) {
    try {
      await run();
      checkErrors();
      console.log(prefix + " PASS " + label);
    } catch (error) {
      throw new Error(prefix + " FAIL " + label +
        (errors.length ? "\n" + errors.join("\n") : ""), {cause: error});
    }
  }

  async function fresh(search = "") {
    const target = new URL(url);
    if (search) target.searchParams.set("seed", search);
    await page.goto(target.href);
    await active("#main-menu");
    const rotated = await find("#arena").evaluate(element => getComputedStyle(element).transform !== "none");
    assert.equal(rotated, height > width);
  }

  async function startLocal(method) {
    if (await find('#main-menu[data-state="enter"]').isVisible()) await openPlay();
    const button = find("#two-players");
    if (method === "mouse") await button.click();
    else if (method === "touch") await button.tap();
    else {
      await button.focus();
      await page.keyboard.press(method);
    }
    await phase("countdown");
    assert.equal(await find("#home-team").textContent(), "P1");
    assert.equal(await find("#away-team").textContent(), "P2");
    assert.equal(await find("#match-controls").evaluate(el => el.classList.contains("two-players")), true);
    assert.equal(await page.evaluate(() => matchGame.twoPlayers && matchGame.bots.every(bot => bot === null)), true);
    await phase("play");
  }

  async function pause() {
    await click("#pause");
    await phase("paused");
    await active("#pause-card");
  }

  async function quit() {
    await pause();
    await click("#quit");
    await active("#main-menu");
  }

  async function beginSolo(level) {
    await openPlay();
    await click("#vs-bot");
    await active("#level-menu");
    await click('[data-tier="' + level + '"]');
    await phase("countdown");
    assert.equal(await find("#home-team").textContent(), "YOU");
    assert.equal(await find("#away-team").textContent(), "BOT");
    assert.equal(await find("#match-controls").evaluate(el => el.classList.contains("two-players")), false);
    assert.equal(await page.evaluate(() => !matchGame.twoPlayers && Boolean(matchGame.bots[1])), true);
  }

  async function twistFlow() {
    await fresh();
    await openPlay();
    await click("#twists-tab");
    assert.equal(await find('#twist-grid [aria-pressed="true"]').getAttribute("data-twist"),"random");
    for (const id of [...twists,"random","tinyGoals"]) {
      await click(`[data-twist="${id}"]`);
      assert.equal(await find('#twist-grid [aria-pressed="true"]').getAttribute("data-twist"),id);
    }
    await click("#classic-tab");
    assert.equal(await find("#classic-modes .level-button:visible").count(),3);
    await click("#twists-tab");
    await click("#twist-vs-bot");
    await active("#level-menu");
    await click("[data-tier=Normal]");
    assert.equal(await find("#twist-banner").textContent(),"Tiny Goals");
    await find("#twist-banner").waitFor();
    assert.equal(await find("#twist-tag").textContent(),"TINY GOALS");
    assert.equal(await page.evaluate(() => matchGame.withRules(() => CFG.goalHeight)),66);
    await find("#twist-banner").waitFor({state:"hidden"});
    await page.evaluate(() => {
      matchGame.scores[0] = 1;
      matchGame.finish();
    });
    await active("#result-card");
    assert.match(await find("#result-twist").textContent(),/Twist match.*Tiny Goals.*Quests and achievements/);
    await click("#rematch");
    await phase("countdown");
    assert.equal(await page.evaluate(() => matchGame.modifier.id),"tinyGoals");
    await page.evaluate(() => { matchGame.scores[0] = 1; matchGame.finish(); });
    await active("#result-card");
    await click("#change-level");
    await active("#level-menu");
    await click("[data-tier=Rookie]");
    assert.equal(await page.evaluate(() => matchGame.modifier.id),"tinyGoals");
    await quit();
    await openPlay();
    await click("#twists-tab");
    await click('[data-twist="random"]');
    await click("#twist-two-players");
    await phase("countdown");
    const first = await page.evaluate(() => matchGame.modifier.id);
    assert.ok(twists.includes(first));
    assert.equal(await find("#away-team").textContent(),"P2");
    await pause();
    await click("#restart");
    await phase("countdown");
    assert.notEqual(await page.evaluate(() => matchGame.modifier.id),first);
    const second = await page.evaluate(() => matchGame.modifier.id);
    await page.evaluate(() => { matchGame.scores[0] = 1; matchGame.finish(); });
    await active("#result-card");
    await click("#rematch");
    await phase("countdown");
    assert.notEqual(await page.evaluate(() => matchGame.modifier.id),second);
    await quit();
    await openPlay();
    await click("#classic-tab");
    await click("#training");
    await click("#practice-toggle");
    for (const id of [...twists,""]) {
      await click("#practice-modifier-pick");
      await click(`#practice-modifiers [data-modifier="${id}"]`);
      assert.equal(await page.evaluate(() => matchGame.modifier?.id ?? ""),id);
    }
    await quit();
    if (await find("#menu-dev").isVisible()) await click("#menu-dev");
    else for (let tap=0; tap<7; tap++) await click("#menu-title");
    await active("#dev-card");
    await find("#dev-next-twist").selectOption("orbStorm");
    await click("#dev-back");
    await beginSolo("Normal");
    assert.deepEqual(await page.evaluate(() => [matchGame.modifier.id,matchGame.devNoRewards]),["orbStorm",true]);
    await pause();
    await click("#pause-dev");
    assert.match(await find("#dev-active-twist").textContent(),/Orb Storm/);
    assert.equal(await find("#dev-next-twist").inputValue(),"");
    await click("#dev-back");
    await click("#quit");
  }

  async function openPlay() {
    await click("#play");
    await active("#play-menu");
  }

  async function startTraining() {
    await openPlay();
    await find("#training").tap();
    await phase("play");
    assert.equal(await page.evaluate(() => matchGame.training && matchGame.players.length === 1 &&
      matchGame.bots.every(bot => bot === null)), true);
    assert.equal(await find(".scoreboard").isHidden(), true);
    assert.equal(await find("#practice-tools").isHidden(), true);
  }

  async function practiceStick() {
    const arena = await find("#arena").boundingBox();
    const point = (x, y) => height > width ?
      {x:arena.x + arena.width * (1-y), y:arena.y + arena.height * x} :
      {x:arena.x + arena.width * x, y:arena.y + arena.height * y};
    const dispatch = (type, ...touchPoints) => client.send("Input.dispatchTouchEvent", {type, touchPoints});
    return {point,dispatch};
  }

  async function practiceTouch() {
    const {point,dispatch} = await practiceStick();
    const x = await page.evaluate(() => matchGame.players[0].x);
    await dispatch("touchStart", point(.25, .72));
    await dispatch("touchMove", point(.39, .72));
    await page.waitForFunction(start => matchGame.players[0].x > start + 24, x);
    await dispatch("touchMove", point(.25, .44));
    await dispatch("touchEnd");
    await page.waitForFunction(() => !matchGame.players[0].grounded && matchGame.players[0].vy < 0);
  }

  async function scorePractice(direction,dribble=false) {
    const side = direction > 0 ? 0 : 1;
    await page.evaluate(dir => {
      const game = matchGame, player = game.players[0];
      game.resetTrainingBall();
      game.ball.x = CFG.W / 2 + dir * 320;
      game.ball.y = CFG.floor-CFG.ball.radius;
      player.x = game.ball.x-dir*46;
      player.facing = dir;
    }, direction);
    const scored = () => page.waitForFunction(scorer => matchGame.phase === "goal" && matchGame.scorer === scorer, side);
    if (dribble) {
      const {point,dispatch} = await practiceStick();
      await dispatch("touchStart", point(.25, .72));
      try {
        await dispatch("touchMove", point(.25 + direction*.14, .72));
        await scored();
      } finally { await dispatch("touchCancel"); }
    } else {
      await page.keyboard.press("j");
      await scored();
    }
    assert.equal(await page.evaluate(() => matchGame.celebration.style.id), "confetti");
    await phase("play");
    await checkPracticeReset();
  }

  async function checkPracticeReset() {
    assert.equal(await page.evaluate(() => {
      const {ball,players,celebration} = matchGame;
      return ball.x === CFG.W/2 && ball.vx === 0 && !ball.flame && players[0].state === "active" &&
        players[0].x === CFG.W*CFG.player.spawnFraction && celebration.style === null &&
        celebration.particleCount === 0 && celebration.effectCount === 0 && !celebration.camera &&
        !celebration.flash && celebration.actors.every(actor => !actor.tint && !actor.stage);
    }), true);
  }

  async function practice() {
    // Returning to the menu can roll a new stadium and update its separate cache.
    const saved = () => page.evaluate(() => {
      const entries = Object.entries(localStorage).filter(([key]) => key !== "ragdoll-kick.last-stadium");
      return JSON.stringify(Object.fromEntries(entries));
    });
    const before = await saved();
    const botRuns = await page.evaluate(() => window.smokeBotRuns);
    await startTraining();
    await practiceTouch();
    assert.equal(await find("#practice-orbs").getAttribute("aria-pressed"), "false");
    await page.keyboard.press("r");
    await checkPracticeReset();
    await scorePractice(1);
    await scorePractice(-1);
    await scorePractice(1,true);
    await scorePractice(-1,true);
    const tap = selector => find(selector).tap();
    await tap("#practice-toggle");
    await tap("#practice-orbs");
    assert.equal(await find("#practice-orbs").getAttribute("aria-pressed"), "true");
    await page.waitForFunction(() => Boolean(matchGame.orb.type), null, {timeout:10000});
    await tap("#practice-orbs");
    assert.equal(await page.evaluate(() => !matchGame.orb.type && !matchGame.trainingOrbs), true);
    await tap("#practice-pick");
    const effects = await find("#practice-effects button").evaluateAll(buttons => buttons.map(button => button.dataset.effect));
    assert.equal(effects.length, 8);
    assert.equal(await find('#practice-effects [data-effect="confetti"] small').isHidden(), true);
    assert.equal(await find("#practice-effects small:visible").count(), 7);
    for (const [index, id] of effects.entries()) {
      if (index) await tap("#practice-pick");
      await tap('[data-effect="' + id + '"]');
      await tap("#practice-test");
      assert.equal(await page.evaluate(() => matchGame.celebration.style?.id), id);
      await page.evaluate(() => {
        while (matchGame.phase === "goal") matchGame.step(CFG.step);
      });
      await checkPracticeReset();
    }
    const theme = await find("#practice-theme").textContent();
    const themes = ["Day", "Sunset", "Night"];
    for (let offset = 1; offset <= themes.length; offset++) {
      await tap("#practice-time");
      const expected = themes[(themes.indexOf(theme)+offset)%themes.length];
      assert.equal(await find("#practice-theme").textContent(), expected);
      await page.waitForFunction(id => window.smokeTheme === id, expected.toLowerCase());
    }
    await page.evaluate(() => { matchGame.players[0].x += 80; matchGame.ball.x += 80; });
    await tap("#practice-reset");
    await checkPracticeReset();
    await tap("#practice-orbs");
    await tap("#practice-time");
    const lastPracticeTheme = (await find("#practice-theme").textContent()).toLowerCase();
    await tap("#practice-toggle");
    assert.equal(await find("#practice-tools").isHidden(), true);
    await pause();
    assert.equal(await find("#practice-no-rewards").textContent(), "Training: no rewards");
    assert.equal(await find("#restart").isHidden(), true);
    await click("#resume");
    await phase("play");
    await page.evaluate(() => {
      matchGame.ball.x += 50;
      Object.defineProperty(document, "hidden", {configurable:true, value:true});
      document.dispatchEvent(new Event("visibilitychange"));
      delete document.hidden;
    });
    await phase("paused");
    await tap("#practice-pause-reset");
    await phase("paused");
    await checkPracticeReset();
    await click("#quit");
    await active("#main-menu");
    await page.waitForFunction(id => window.smokeTheme !== id && !document.querySelector(".pitch-theme-fade"), lastPracticeTheme);
    await startTraining();
    assert.equal(await find("#practice-orbs").getAttribute("aria-pressed"), "false");
    assert.equal(await find("#practice-current").textContent(), "Confetti");
    await quit();
    assert.equal(await saved(), before);
    assert.equal(await page.evaluate(() => window.smokeBotRuns), botRuns);
  }

  async function twoTouches() {
    const arena = await find("#arena").boundingBox();
    const point = (x, id) => height > width ?
      {x:arena.x + arena.width * 0.32, y:arena.y + arena.height * x, id} :
      {x:arena.x + arena.width * x, y:arena.y + arena.height * 0.68, id};
    const dispatch = (type, touchPoints) => client.send("Input.dispatchTouchEvent", {type, touchPoints});
    await dispatch("touchStart", [point(0.42, 1), point(0.58, 2)]);
    try {
      // Move both across midfield. Each must keep controlling its original player.
      await dispatch("touchMove", [point(0.65, 1), point(0.35, 2)]);
      await page.waitForFunction(() => matchGame.commands[0].move > 0.5 && matchGame.commands[1].move < -0.5);
      const remaining = await page.evaluate(() => matchGame.remaining);
      await page.waitForFunction(start => matchGame.remaining <= start - 3, remaining);
      assert.equal(await page.evaluate(() => matchGame.commands[0].move > 0.5 && matchGame.commands[1].move < -0.5), true);
    } finally {
      await dispatch("touchEnd", []);
    }
    await page.waitForFunction(() => matchGame.commands.every(command => command.move === 0));
  }

  try {
    await step("Daily badge, one reroll, one claim, reload, and Profile", async () => {
      await fresh();
      await find("#daily-badge").waitFor();
      await find("#daily-open").tap();
      await active("#daily-card");
      assert.equal(await find("#daily-days li").count(),7);
      const rows = find("#daily-quests li");
      assert.equal(await rows.count(),3);
      const previous = await rows.first().getAttribute("data-id");
      await rows.first().getByRole("button",{name:/^Reroll/}).tap();
      await page.waitForFunction(id => document.querySelector("#daily-quests li").dataset.id !== id,previous);
      assert.equal(await find("#daily-quests [data-action=reroll]").count(),0);
      await find("#daily-claim").tap();
      await page.waitForFunction(() => document.querySelector("#daily-feedback").textContent === "+50 coins");
      assert.match(await find("#daily-reset").textContent(),/^Come back tomorrow · \d\d:\d\d:\d\d$/);
      await click("#daily-back");
      await find("#daily-badge").waitFor({state:"hidden"});
      await fresh();
      assert.equal(await find("#daily-badge").isHidden(),true);
      assert.equal(await find("#menu-coins").textContent(),"50");
      await find("#profile-open").tap();
      await active("#profile-card");
      assert.equal(await find("#profile-achievements li").count(),10);
      assert.match(await find("#profile-xp-text").textContent(),/0 \/ \d+ XP/);
      assert.match(await find("#profile-stats").textContent(),/Best streak.*Legend wins/);
      assert.match(await find("#profile-local").textContent(),/P1 wins.*P2 wins/);
      await page.keyboard.press("Escape");
      await active("#main-menu");
      assert.equal(await find("#profile-open").evaluate(button => button === document.activeElement),true);
    });
    await step("Play → Training → kick and dribble into both goals, practice tools, pause, reset and Quit", async () => {
      await fresh();
      await practice();
    });
    for (const method of inputs) {
      await step("Fresh 2 Players via " + method + " → countdown → play → Quit", async () => {
        await fresh();
        await startLocal(method);
        await quit();
      });
    }
    for (const level of levels) {
      await step("Play → " + level + " → Quit", async () => {
        await beginSolo(level);
        await quit();
      });
    }
    await step("2 Players after vs Bot → 3 seconds with two touches crossing midfield → Quit", async () => {
      await startLocal("touch");
      await twoTouches();
      await quit();
    });
    await step("Level select → Back → 2 Players", async () => {
      await openPlay();
      await click("#vs-bot");
      await active("#level-menu");
      await click("#levels-back");
      await startLocal("Enter");
      await quit();
    });
    await click("#shop-open");
    await active("#shop-card");
    const tabs = await find("#shop-tabs button").all();
    assert.equal(tabs.length, 4);
    for (const tab of tabs) {
      const name = await tab.textContent();
      await step("Shop → " + name + " → select item", async () => {
        await tab.click();
        assert.equal(await tab.getAttribute("aria-pressed"), "true");
        const item = find('#shop-grid button[aria-pressed="false"]').first();
        const itemName = await item.locator("strong").textContent();
        await item.click();
        assert.equal(await find("#shop-item-name").textContent(), itemName);
      });
    }
    await step("Shop → Back → 2 Players", async () => {
      await click("#shop-back");
      await startLocal("touch");
      await quit();
    });
    let build;
    await step("Settings → volume, mute, vibration, joystick, fullscreen and reset cancel", async () => {
      await click("#menu-settings");
      await active("#settings-card");
      build = await find("#settings-card [data-build-id]").textContent();
      assert.match(build, /^Build \S+$/);
      for (const selector of ["#volume", "#joystick-size"]) {
        const slider = find(selector);
        const before = await slider.inputValue();
        await slider.focus();
        await page.keyboard.press("ArrowRight");
        assert.notEqual(await slider.inputValue(), before);
      }
      for (const selector of ["#mute", "#vibration"]) {
        const before = await find(selector).getAttribute("aria-pressed");
        await click(selector);
        assert.notEqual(await find(selector).getAttribute("aria-pressed"), before);
      }
      for (const side of ["#joystick-right", "#joystick-left"]) {
        await click(side);
        assert.equal(await find(side).getAttribute("aria-pressed"), "true");
      }
      await click("#settings-fullscreen");
      await page.waitForFunction(() => document.fullscreenElement);
      await click("#settings-fullscreen");
      await page.waitForFunction(() => !document.fullscreenElement);
      await click("#reset-progress");
      await active("#reset-card");
      await click("#reset-cancel");
      await active("#settings-card");
    });
    await step("Time of day → Day, Sunset, Night, Random → Back → 2 Players", async () => {
      for (const name of ["Day", "Sunset", "Night", "Random"]) {
        const value = name.toLowerCase();
        assert.deepEqual(await find("#time-of-day").selectOption(value), [value]);
        await waitSave(page,"settings.timeOfDay",value);
      }
      await click("#settings-back");
      await startLocal("Space");
      await quit();
    });
    await step("Seven title taps → developer panel, Errors and build ID", async () => {
      for (let i = 0; i < 7; i++) await find("#menu-title").tap();
      await active("#dev-card");
      assert.equal(await find("#dev-card [data-build-id]").textContent(), build);
      await click("#dev-errors-open");
      await find("#dev-errors-log").waitFor();
      assert.equal(await find("#dev-errors-log").inputValue(), "");
      assert.equal(await find("#dev-errors-copy").isDisabled(), true);
      const dailyBefore = await page.evaluate(() => JSON.parse(localStorage.getItem(PROFILE_KEY)).daily);
      await click("#dev-daily-open");
      await click("#dev-day-next");
      assert.match(await find("#dev-daily-status").textContent(),/Offset \+1.*Test save/);
      await click("#dev-day-prev");
      assert.match(await find("#dev-daily-status").textContent(),/Offset \+0.*Clock lock/);
      await click("#dev-daily-reset");
      await click("#dev-quest-complete");
      await click("#dev-achievement-unlock");
      await click("#dev-back");
      await active("#main-menu");
      await click("#daily-open");
      assert.match(await find("#daily-date").textContent(),/^Test/);
      await click("#daily-quests [data-action=quest]");
      await find("#daily-quests .progress-status").waitFor();
      await click("#daily-back");
      await click("#profile-open");
      await click('#profile-achievements [data-action=achievement]');
      await find("#profile-achievements .progress-status").waitFor();
      await click("#profile-back");
      await click("#menu-dev");
      await click("#dev-daily-open");
      await click("#dev-day-real");
      assert.deepEqual(await page.evaluate(() => JSON.parse(localStorage.getItem(PROFILE_KEY)).daily),dailyBefore);
      await click("#dev-back");
      await active("#main-menu");
    });
    await step("2 Players → vs Bot → Pause → Resume → Pause → Quit", async () => {
      await beginSolo("Normal");
      await phase("play");
      await page.keyboard.down("ArrowRight");
      try {
        await page.waitForFunction(() => matchGame.commands[0].move === 1);
      } finally {
        await page.keyboard.up("ArrowRight");
      }
      await pause();
      await click("#show-fps");
      assert.equal(await find("#show-fps").getAttribute("aria-pressed"), "true");
      await click("#resume");
      await phase("play");
      await quit();
    });
    await step("Seeded theme rotation and fixed themes", async () => {
      const table = {};
      const theme = async (action, expected) => {
        await page.waitForFunction(id => window.smokeTheme === id, expected);
        // Wait through the deferred cache build before checking a retained theme.
        await page.waitForFunction(() => !document.querySelector(".pitch-theme-fade"));
        const conditions = await page.evaluate(() => window.smokeConditions);
        if (conditions.weather === "snow") assert.equal(conditions.season,"winter");
        table[action] = Object.values(conditions).join("/");
      };
      const result = async () => {
        await page.evaluate(() => matchGame.finish());
        await active("#result-card");
      };
      await fresh("42");
      await theme("Load", "day");
      await click("#menu-settings");
      await click("#settings-back");
      await theme("Settings back", "day");
      await click("#shop-open");
      await click("#shop-back");
      await theme("Shop back", "day");
      await openPlay();
      await click("#vs-bot");
      await click("#levels-back");
      await click("#play-back");
      await theme("Level select back", "day");
      await beginSolo("Hard");
      await theme("Play", "day");
      await pause();
      await click("#restart");
      await phase("countdown");
      await theme("Restart", "day");
      await quit();
      await theme("Quit", "sunset");
      await beginSolo("Hard");
      await result();
      await click("#rematch");
      await phase("countdown");
      await theme("Rematch", "night");
      await result();
      await click("#change-level");
      await active("#level-menu");
      await click("#levels-back");
      await theme("Result change level back", "night");
      await beginSolo("Hard");
      await result();
      await click("#result-menu");
      await theme("Result menu", "day");
      for (const action of ["Settings back","Shop back","Level select back","Play","Restart"]) {
        assert.equal(table[action],table.Load,action+" retains the menu combination");
      }
      assert.notEqual(table.Quit,table.Load);
      assert.notEqual(table.Rematch,table.Quit);
      assert.equal(table["Result change level back"],table.Rematch);
      assert.notEqual(table["Result menu"],table.Rematch);
      for (const name of ["Day", "Sunset", "Night"]) {
        const id = name.toLowerCase();
        await click("#menu-settings");
        await find("#time-of-day").selectOption(id);
        await click("#settings-back");
        await beginSolo("Hard");
        await result();
        await click("#rematch");
        await phase("countdown");
        await theme(name + " Rematch", id);
        await quit();
        await theme(name + " Quit", id);
        await fresh("42");
        await theme(name + " Reload", id);
      }
      console.log(prefix, JSON.stringify(table));
    });
    checkErrors();
    await step("Twists selection, HUD, results, Rematch, Training and dev override",twistFlow);
  } finally {
    await page.close();
  }
}

async function stored(page) {
  return page.evaluate(() => JSON.parse(localStorage.getItem(PROFILE_KEY)));
}

function checkBrowserErrors(page,errors) {
  page.on("pageerror", error => errors.push(error.message));
  page.on("console", message => {
    if (message.type() === "error" && message.location().url !== new URL("/favicon.ico",url).href) {
      errors.push(message.text());
    }
  });
}

async function waitSave(page,path,value) {
  await page.waitForFunction(({path,value}) => {
    const data = JSON.parse(localStorage.getItem(PROFILE_KEY));
    return path.split(".").reduce((entry,key) => entry?.[key],data) === value;
  },{path,value});
}

async function calendarChecks(browser) {
  const context = await browser.newContext({viewport:{width:568,height:320},reducedMotion:"reduce"});
  const errors = [];
  try {
    const first = await context.newPage(), second = await context.newPage();
    for (const page of [first,second]) {
      checkBrowserErrors(page,errors);
      await page.clock.setFixedTime(new Date(2026,0,6,23,59,59));
      await page.goto(url);
      await page.locator("#daily-badge").waitFor();
      await page.click("#daily-open");
    }
    const initial = await stored(first), ids = daily => daily.quests.map(quest => quest.id);
    assert.deepEqual(ids((await stored(second)).daily),ids(initial.daily));
    await Promise.all([first,second].map(page => page.evaluate(() => {
      const button = document.getElementById("daily-claim");
      button.click();
      button.click();
    })));
    await waitSave(first,"daily.lastClaim","2026-01-06");
    assert.equal((await stored(first)).coins,50);
    for (const page of [first,second]) await page.locator("#daily-claim").waitFor({state:"hidden"});
    await second.close();
    await first.clock.setFixedTime(new Date(2026,0,7,0,0,0));
    await first.locator("#daily-claim").waitFor();
    assert.equal(await first.locator("#daily-date").textContent(),"2026-01-07");
    assert.ok(ids((await stored(first)).daily).every((id,index) => id !== initial.daily.quests[index].id));
    const rewards = [75,100,150,200,300,500,50];
    let total = 50;
    for (const [index,coins] of rewards.entries()) {
      const day = index+7;
      if (index) await first.clock.setFixedTime(new Date(2026,0,day,12));
      await first.locator("#daily-claim").waitFor();
      assert.match(await first.locator("#daily-claim").textContent(),new RegExp("Claim "+coins+" coins"));
      await first.click("#daily-claim");
      total += coins;
      await waitSave(first,"coins",total);
      assert.equal((await stored(first)).daily.streak,(index+1)%7+1);
    }
    assert.equal((await stored(first)).xp,100);
    await first.clock.setFixedTime(new Date(2026,0,15,12));
    await first.locator("#daily-claim").waitFor();
    assert.match(await first.locator("#daily-claim").textContent(),/Claim 50 coins/);
    await first.click("#daily-claim");
    await waitSave(first,"daily.lastClaim","2026-01-15");
    await first.clock.setFixedTime(new Date(2026,0,14,12));
    await first.waitForFunction(() => JSON.parse(localStorage.getItem(PROFILE_KEY)).daily.rollback);
    await first.locator("#daily-claim").waitFor({state:"hidden"});
    const blocked = await stored(first);
    await first.clock.setFixedTime(new Date(2026,0,15,12));
    await first.reload();
    await first.click("#daily-open");
    assert.match(await first.locator("#daily-reset").textContent(),/resumes after 2026-01-15/);
    assert.deepEqual((await stored(first)).daily,blocked.daily);
    await first.clock.setFixedTime(new Date(2026,0,16,12));
    await first.locator("#daily-claim").waitFor();
    assert.match(await first.locator("#daily-claim").textContent(),/Claim 75 coins/);
    assert.equal(await first.evaluate(() => {
      CFG.daily.grace = true;
      const grace = dailyRewardDay(readDaily({lastClaim:"2026-01-15",streak:4}),"2026-01-17");
      CFG.daily.grace = false;
      return grace;
    }),5);
    assert.deepEqual(errors,[]);
    console.log("PASS two-tab and double claim, live midnight, seven-day cycle, missed day, grace and rollback");
  } finally { await context.close(); }
}

async function migrationChecks(browser) {
  for (const [label,raw] of [
    ["v7",JSON.stringify({
      version:7,coins:4321,xp:225,settings:{volume:.25,timeOfDay:"night",explosion:"confetti"},
      owned:["confetti","mint"],loadout:{stickman:"mint"},
      purchases:12,
      stats:{matches:52,wins:50,losses:2,goalsFor:100,bestStreak:5,orbs:25,
        winsByTier:{Rookie:20,Normal:26,Hard:3,Legend:1}},
      localStats:{matches:6,p1Wins:4,p2Wins:2}
    })],
    ["corrupt fields",JSON.stringify({
      version:8,coins:-1,xp:"NaN",purchases:-7,stats:{wins:"bad"},
      settings:{twist:["bigBall"],lastRandomTwist:"missing"},twistStats:{matches:-2,wins:8},
      daily:{date:"2026-02-30",lastSeen:"yesterday",streak:-3,quests:[{id:"bad",progress:-5}]},
      achievements:{unlocked:["unknown"],claimed:["unknown"],counts:{orbs:-10}}
    })],
    ["corrupt Hacker fields",JSON.stringify({
      version:10,hackerUnlocked:"true",settings:{difficulty:"Hacker"},stats:{winsByTier:{Hacker:-1}}
    })],
    ["corrupt JSON","{malformed"]
  ]) {
    const page = await browser.newPage({reducedMotion:"reduce"});
    const errors = [];
    checkBrowserErrors(page,errors);
    try {
      await page.addInitScript(value => localStorage.setItem("ragdoll-kick.settings",value),raw);
      await page.goto(url);
      await page.locator("#daily-badge").waitFor();
      const data = await stored(page);
      assert.equal(data.version,11);
      assert.deepEqual([data.hackerUnlocked,data.stats.winsByTier.Hacker],[false,0]);
      if (label === "corrupt Hacker fields") assert.equal(data.settings.difficulty,"Legend");
      assert.deepEqual([data.settings.twist,data.settings.lastRandomTwist,data.twistStats],["random",null,{matches:0,wins:0}]);
      assert.equal(data.purchases,0);
      assert.equal(data.daily.quests.length,3);
      if (label === "v7") {
        assert.deepEqual([data.coins,data.xp,data.settings.volume,data.settings.timeOfDay],[4321,225,.25,"night"]);
        assert.deepEqual([data.stats.wins,data.stats.winsByTier.Hard,data.localStats.p1Wins],[50,3,4]);
        assert.equal(data.owned.includes("mint"),true);
        assert.equal(data.loadout.stickman,"mint");
        assert.deepEqual(data.achievements.unlocked,["firstWin","tenWins","fiftyWins","allTiers","streak","hundredGoals","powerUps"]);
        assert.deepEqual(data.achievements.claimed,[]);
        await page.click("#profile-open");
        await page.locator('#profile-achievements [data-id="powerUps"][data-action="achievement"]').click();
        await waitSave(page,"coins",4471);
      } else {
        assert.deepEqual([data.coins,data.xp,data.stats.wins,data.achievements.counts.orbs],[0,0,0,0]);
        assert.deepEqual(data.achievements.unlocked,[]);
      }
      assert.deepEqual(errors,[]);
    } finally { await page.close(); }
  }
  console.log("PASS v7 profile migration and corrupt JSON/fields including Hacker");
}

async function smallPortrait(browser) {
  const page = await browser.newPage({viewport:{width:320,height:568},hasTouch:true,reducedMotion:"reduce"});
  const errors = [];
  checkBrowserErrors(page,errors);
  try {
    await page.goto(url);
    const inside = async selectors => {
      for (const selector of selectors) {
        const rect = await page.locator(selector).boundingBox();
        assert.ok(rect && rect.x >= -1 && rect.y >= -1 && rect.x+rect.width <= 321 &&
          rect.y+rect.height <= 569,selector+" fits the rotated viewport");
      }
    };
    await inside(["#play","#daily-open","#shop-open","#profile-open","#menu-settings"]);
    const session = await page.context().newCDPSession(page);
    await page.tap("#menu-settings");
    const settings = page.locator("#settings-content");
    const scrollBounds = await settings.boundingBox();
    const from = {x:scrollBounds.x + scrollBounds.width*.18, y:scrollBounds.y + 2};
    const to = {x:scrollBounds.x + scrollBounds.width*.87, y:from.y};
    await session.send("Input.dispatchTouchEvent",{type:"touchStart",touchPoints:[from]});
    await session.send("Input.dispatchTouchEvent",{type:"touchMove",touchPoints:[to]});
    await session.send("Input.dispatchTouchEvent",{type:"touchEnd",touchPoints:[]});
    assert.ok(await settings.evaluate(element => element.scrollTop > 0), "Settings scrolls with a sideways swipe");
    await inside(["#settings-back","#reset-progress","#local-stats-title","#settings-card [data-build-id]"]);
    await page.locator("#season").selectOption("winter");
    await page.locator("#weather").selectOption("snow");
    await waitSave(page,"settings.season","winter");
    await waitSave(page,"settings.weather","snow");
    await page.tap("#settings-back");
    await page.reload();
    await page.tap("#menu-settings");
    assert.equal(await page.locator("#season").inputValue(),"winter");
    assert.equal(await page.locator("#weather").inputValue(),"snow");
    await page.tap("#settings-back");
    await page.tap("#daily-open");
    await inside(["#daily-back","#daily-days","#daily-claim","#daily-quests"]);
    await page.tap("#daily-back");
    await page.tap("#profile-open");
    await inside(["#profile-back","#profile-level","#profile-local","#profile-achievements"]);
    const list = page.locator("#profile-achievements");
    const bounds = await list.boundingBox();
    const x = bounds.x + bounds.width*.24, y = bounds.y + bounds.height/2;
    await session.send("Input.dispatchTouchEvent",{type:"touchStart",touchPoints:[{x,y}]});
    await session.send("Input.dispatchTouchEvent",{type:"touchMove",touchPoints:[{x:x+bounds.width*.58,y}]});
    await session.send("Input.dispatchTouchEvent",{type:"touchEnd",touchPoints:[]});
    assert.ok(await list.evaluate(element => element.scrollTop) > 0);
    await page.click("#profile-back");
    await page.click("#play");
    await page.click("#twists-tab");
    await inside(["#play-back","#classic-tab","#twists-tab","#twist-grid","#twist-vs-bot","#twist-two-players"]);
    const grid = await page.locator("#twist-grid").boundingBox();
    const start = {x:grid.x+grid.width*.25,y:grid.y+grid.height*.5};
    await session.send("Input.dispatchTouchEvent",{type:"touchStart",touchPoints:[start]});
    await session.send("Input.dispatchTouchEvent",{type:"touchMove",touchPoints:[{x:start.x+grid.width*.58,y:start.y}]});
    await session.send("Input.dispatchTouchEvent",{type:"touchEnd",touchPoints:[]});
    assert.ok(await page.locator("#twist-grid").evaluate(element => element.scrollTop) > 0);
    await page.click('[data-twist="giantMatch"]');
    await waitSave(page,"settings.twist","giantMatch");
    await page.reload();
    await page.tap("#play");
    await page.tap("#twists-tab");
    assert.equal(await page.locator('[data-twist="giantMatch"]').getAttribute("aria-pressed"),"true");
    assert.deepEqual(errors,[]);
    console.log("PASS 320x568 rotated layout and touch scrolling");
  } catch (error) {
    throw new Error("320x568 layout and touch scrolling"+(errors.length ? "\n"+errors.join("\n") : ""),{cause:error});
  } finally { await page.close(); }
}

async function desktopTwists(browser) {
  const page = await browser.newPage({viewport:{width:1280,height:720},reducedMotion:"reduce"});
  const errors = [];
  checkBrowserErrors(page,errors);
  try {
    await page.goto(url);
    await page.click("#menu-settings");
    const time = page.getByRole("combobox",{name:"Time of day"});
    await time.press("ArrowDown");
    await waitSave(page,"settings.timeOfDay","day");
    await page.click("#settings-back");
    await page.click("#play");
    await page.click("#twists-tab");
    await page.click('[data-twist="bigBall"]');
    await page.click("#twist-vs-bot");
    await page.click('[data-tier="Normal"]');
    await page.locator("#twist-banner").waitFor();
    assert.equal(await page.locator("#twist-banner").textContent(),"Big Ball");
    assert.deepEqual(errors,[]);
    console.log("PASS 1280x720 desktop Twist start");
  } finally { await page.close(); }
}

async function scriptMatch(page,action) {
  return page.evaluate(({mode,tier,goals,overtime,rich,twist,scorer=0}) => {
    const ui = smokeUi, game = matchGame, dt = CFG.step;
    if (mode !== "auto") ui.startMatch(mode === "local" || mode === "training" ? undefined : tier,
      mode === "local",mode === "training",twist ?? null);
    if (mode === "dev") {
      game.setDevBotOff(true);
      game.setDevBotOff(false);
    }
    if (mode === "devRound") {
      game.resetDevRound();
      game.resume();
    }
    const kickoff = () => {
      if (game.phase === "countdown") {
        game.phaseTime = 0;
        game.step(dt);
      }
    };
    const player = game.players[0];
    const pick = type => game.withRules(() => {
      game.placeOrb(type,player.x);
      const y = player.y;
      player.y = game.orb.y;
      game.collectOrb();
      game.collectOrb();
      player.y = y;
    });
    kickoff();
    if (overtime) {
      game.remaining = 0;
      game.step(dt);
      if (!game.overtime) throw new Error("Sudden death did not start");
    }
    if (rich) for (const type of ["freeze","freeze","rocket"]) pick(type);
    for (let index = 0; index < goals; index++) {
      const ball = game.ball;
      game.withRules(() => {
        if (player.rocket) {
          player.aimX = 1;
          player.aimY = 0;
          player.kickPower = 1;
          ball.kick(player);
        }
        if (index > 0) game.roundLiveTime = CFG.daily.earlyGoalTime;
        ball.x = scorer === 0 ? CFG.W-CFG.goalDepth*.4 : CFG.goalDepth*.4;
        ball.y = CFG.floor-CFG.goalHeight*.35;
        ball.vx = ball.vy = 0;
      });
      game.step(dt);
      if (game.phase !== "goal" || game.scorer !== scorer) throw new Error("Shot did not score");
      game.withRules(() => game.endGoal(true));
      kickoff();
    }
    if (mode === "training" || mode === "quit") ui.returnToMenu("main-menu");
    else {
      if (game.phase !== "result") {
        game.remaining = 0;
        game.step(dt);
      }
      if (game.phase !== "result") throw new Error("Match did not finish");
      ui.update(60);
    }
    return game.progressEvents;
  },action);
}

function captureUi(context) {
  return context.addInitScript(() => {
    document.addEventListener("DOMContentLoaded",() => {
      UI = class extends UI {
        constructor(...args) { super(...args); window.smokeUi = this; }
      };
    });
  });
}

async function matchChecks(browser) {
  const context = await browser.newContext({viewport:{width:844,height:390},reducedMotion:"reduce",hasTouch:true});
  const errors = [];
  try {
    await captureUi(context);
    const page = await context.newPage();
    checkBrowserErrors(page,errors);
    let day = 4;
    const date = () => new Date(2026,2,day,12);
    await page.clock.setFixedTime(date());
    await page.goto(url);
    await page.locator("#daily-badge").waitFor();
    const tested = new Set();
    const count = () => page.evaluate(() => CFG.daily.quests.length);
    const snapshot = async () => {
      const data = await stored(page);
      return [data.daily,data.achievements,data.purchases];
    };
    let wins = 0;
    while (tested.size < await count()) {
      if (day > 24) throw new Error("Quest fixtures did not visit every quest");
      await page.clock.setFixedTime(date());
      const today = await page.evaluate(() => localDate());
      await waitSave(page,"daily.date",today);
      const {daily} = await stored(page);
      const newIds = daily.quests.filter(quest => !tested.has(quest.id));
      if (newIds.length) {
        if (wins === 0) {
          await page.click("#daily-open");
          await page.click("#daily-claim");
          await page.locator("#daily-claim").waitFor({state:"hidden"});
          await page.click("#daily-back");
          assert.equal(await page.locator("#daily-badge").isHidden(),true);
        }
        let events = await scriptMatch(page,{mode:"solo",tier:"Hard",goals:3,rich:true});
        assert.deepEqual(events,{orbs:3,freeze:2,rocket:1,early:1});
        await waitSave(page,"stats.wins",++wins);
        await page.locator("#result-progress").waitFor();
        if (wins === 1) {
          await page.getByText("First win · Achievement unlocked",{exact:true}).waitFor();
          assert.match(await page.locator("#achievement-toast").textContent(),/First win/);
          await page.locator("#rematch").waitFor();
          const firstResult = await stored(page);
          await page.evaluate(() => smokeUi.showRewards(0));
          assert.deepEqual(await stored(page),firstResult);
        }
        events = await scriptMatch(page,{mode:"solo",tier:"Legend",goals:1,overtime:true});
        assert.deepEqual(events,{orbs:0,freeze:0,rocket:0,early:1});
        await waitSave(page,"stats.wins",++wins);
        await scriptMatch(page,{mode:"solo",tier:wins % 2 ? "Normal" : "Rookie",goals:2});
        await waitSave(page,"stats.wins",++wins);
        const completed = (await stored(page)).daily.quests;
        const definitions = await page.evaluate(() => CFG.daily.quests);
        for (const quest of completed) {
          assert.equal(quest.progress,definitions.find(definition => definition.id === quest.id).target,quest.id);
          tested.add(quest.id);
        }
        await page.click("#result-menu");
        await page.locator("#daily-badge").waitFor();
        await page.click("#daily-open");
        for (const quest of completed) {
          const claim = page.locator('#daily-quests [data-action=quest][data-id="'+quest.id+'"]');
          const before = await stored(page);
          await claim.tap();
          await claim.waitFor({state:"detached"});
          const {coins,xp} = definitions.find(definition => definition.id === quest.id);
          assert.deepEqual([(await stored(page)).coins-before.coins,(await stored(page)).xp-before.xp],[coins,xp]);
        }
        await page.click("#daily-back");
      }
      day++;
    }
    for (let index = wins; index < 50; index++) {
      const tier = levels[index % levels.length];
      await scriptMatch(page,{mode:"solo",tier,goals:2,rich:index%4 === 0});
      await waitSave(page,"stats.wins",index+1);
    }
    const realAwards = (await stored(page)).achievements;
    assert.deepEqual([...realAwards.unlocked].sort(),
      ["firstWin","tenWins","fiftyWins","allTiers","streak","hundredGoals","powerUps"].sort());
    assert.equal(realAwards.counts.wins,50);

    const before = await snapshot();
    await scriptMatch(page,{mode:"training",goals:1,rich:true});
    await scriptMatch(page,{mode:"quit",tier:"Hard",goals:1,rich:true});
    await scriptMatch(page,{mode:"local",goals:1,rich:true});
    await waitSave(page,"localStats.matches",1);
    await scriptMatch(page,{mode:"dev",tier:"Hard",goals:1,rich:true});
    await scriptMatch(page,{mode:"devRound",tier:"Hard",goals:1,rich:true});
    await waitSave(page,"stats.wins",51);
    assert.deepEqual(await snapshot(),before);
    const auto = await context.newPage();
    checkBrowserErrors(auto,errors);
    await auto.clock.setFixedTime(new Date(2026,2,day-1,12));
    const autoUrl = new URL(url);
    autoUrl.searchParams.set("bots","1");
    await auto.goto(autoUrl.href);
    await scriptMatch(auto,{mode:"auto",goals:1,rich:true});
    await auto.locator("#result-card").waitFor();
    assert.deepEqual(await snapshot(),before);
    await auto.close();

    await page.click("#result-menu");
    for (let i=0;i<7;i++) await page.tap("#menu-title");
    await page.locator("#dev-card").waitFor();
    await page.click("#dev-unlock-items");
    await page.waitForFunction(() => JSON.parse(localStorage.getItem(PROFILE_KEY)).owned.length === SHOP_ITEMS.size);
    await page.click("[data-level-step='1']");
    await page.click("[data-coins='10000']");
    await page.click("#dev-lock-items");
    await page.waitForFunction(() => JSON.parse(localStorage.getItem(PROFILE_KEY)).owned.length === 4);
    assert.deepEqual(await snapshot(),before);
    await page.click("#dev-infinite");
    await page.click("#dev-back");
    await page.click("#shop-open");
    const buy = async id => {
      await page.click('[data-item="'+id+'"]');
      const button = page.locator("#shop-action");
      assert.equal(await button.textContent(),"Buy");
      await button.click();
      assert.equal(await button.textContent(),"Confirm");
      await button.click();
      await page.waitForFunction(() => document.querySelector("#shop-action").textContent === "Equip");
    };
    await buy("shockwave");
    assert.deepEqual(await snapshot(),before);
    await page.click("#shop-back");
    await page.click("#menu-dev");
    await page.click("#dev-infinite");
    await page.click("#dev-back");
    await page.click("#shop-open");
    const purchased = ["lightning","levitate","ice","meteor","blackHole","nuke","sky","mint","orange","pink"];
    for (const [index,id] of purchased.entries()) {
      if (index === 6) await page.getByRole("button",{name:"Stickman",exact:true}).click();
      const coins = (await stored(page)).coins;
      const price = await page.evaluate(id => SHOP_ITEMS.get(id).price,id);
      await buy(id);
      await waitSave(page,"purchases",index+1);
      assert.equal((await stored(page)).coins,coins-price);
    }
    const all = await stored(page);
    assert.equal(all.achievements.unlocked.length,9);
    await page.click("#shop-back");
    await page.click("#profile-open");
    await page.locator("#profile-achievements [data-id=firstWin][data-action=achievement]").tap();
    await waitSave(page,"coins",all.coins+50);
    await page.locator("#profile-achievements li[data-id=firstWin] .progress-status").waitFor();
    assert.equal((await stored(page)).achievements.claimed.includes("firstWin"),true);
    assert.deepEqual(errors,[]);
    console.log("PASS all 12 quests, the nine legacy achievements, paid and infinite-coin purchases, and excluded match modes");
  } finally { await context.close(); }
}

async function hackerUnlockChecks(browser,width,height) {
  const page = await browser.newPage({viewport:{width,height},hasTouch:true,reducedMotion:"reduce"});
  const errors = [];
  checkBrowserErrors(page,errors);
  const card = page.locator('[data-tier="Hacker"]');
  const openLevels = async () => {
    await page.tap("#play");
    await page.tap("#classic-tab");
    await page.tap("#vs-bot");
  };
  try {
    await captureUi(page.context());
    await page.addInitScript(() => {
      const key = "ragdoll-kick.settings";
      if (!localStorage.getItem(key)) localStorage.setItem(key,JSON.stringify({
        version:9,coins:2750,hackerUnlocked:true,settings:{difficulty:"Hacker"},
        stats:{winsByTier:{Rookie:1,Normal:2,Hard:3,Legend:4}},
        achievements:{counts:{tiers:["Rookie","Normal","Hard"]}}
      }));
      if (!localStorage.getItem("ragdoll-kick.dev")) {
        localStorage.setItem("ragdoll-kick.dev",JSON.stringify({unlocked:true}));
      }
    });
    // This day has the Hard-or-higher quest.
    await page.clock.setFixedTime(new Date(2026,10,30,12));
    await page.goto(url);
    await waitSave(page,"version",11);
    await waitSave(page,"settings.difficulty","Legend");
    assert.deepEqual((await stored(page)).stats.winsByTier,{Rookie:1,Normal:2,Hard:3,Legend:4,Hacker:0});
    await openLevels();
    await card.scrollIntoViewIfNeeded();
    assert.equal(await page.locator("#levels button").count(),5);
    assert.equal(await page.locator('[data-tier="Legend"]').getAttribute("aria-pressed"),"true");
    assert.equal(await card.getAttribute("data-locked"),"true");
    assert.equal(await card.locator(".hacker-lock").isVisible(),true);
    assert.match(await card.innerText(),/Hacker.*Almost unbeatable.*4,000 coins.*1,250 more coins/s);
    const bounds = await card.boundingBox();
    assert.ok(bounds.x >= 0 && bounds.y >= 0 && bounds.x+bounds.width <= width+1 &&
      bounds.y+bounds.height <= height+1);
    await card.tap();
    await page.locator("#hacker-confirm").waitFor();
    assert.equal(await page.locator("#hacker-buy").isDisabled(),true);
    assert.equal(await page.locator("#hacker-purchase-status").textContent(),"1,250 more coins");
    assert.equal((await stored(page)).coins,2750);
    await page.tap("#hacker-cancel");
    await page.tap("#levels-back");
    await page.tap("#play-back");
    await page.tap("#menu-dev");
    await page.fill("#dev-coin-value","4500");
    await page.locator("#dev-coin-value").press("Enter");
    await waitSave(page,"coins",4500);
    await page.tap("#dev-back");
    await openLevels();
    await card.tap();
    assert.equal(await page.locator("#hacker-purchase-price").textContent(),"4,000 coins");
    await page.tap("#hacker-buy");
    await waitSave(page,"hackerUnlocked",true);
    await waitSave(page,"coins",500);
    assert.equal(await page.locator("#menu-coins").textContent(),"500");
    assert.equal(await page.locator("#level-coins").textContent(),"500");
    assert.equal(await card.getAttribute("data-locked"),"false");
    assert.equal(await card.locator(".level-bars .filled").count(),5);
    assert.equal(await card.locator(".hacker-lock").isVisible(),false);
    await card.tap();
    await page.waitForFunction(() => matchGame.bots[1]?.tier === "Hacker");
    await waitSave(page,"settings.difficulty","Hacker");
    await scriptMatch(page,{mode:"solo",tier:"Hacker",goals:1});
    await waitSave(page,"stats.winsByTier.Hacker",1);
    const after = await stored(page);
    assert.equal(after.xp,200);
    assert.equal(after.daily.quests.find(q => q.id === "tier")?.progress,1);
    assert.ok(after.achievements.unlocked.includes("beatHacker"));
    assert.ok(!after.achievements.unlocked.includes("allTiers"));
    await page.tap("#result-menu");
    await page.tap("#profile-open");
    assert.match(await page.locator("#profile-stats").textContent(),/Hacker wins\s*1/);
    await page.tap('#profile-achievements [data-id="beatHacker"][data-action="achievement"]');
    await waitSave(page,"coins",after.coins+600);
    await page.tap("#profile-back");
    await page.reload();
    await page.tap("#play");
    await page.tap("#twists-tab");
    await page.tap('[data-twist="bigBall"]');
    await page.tap("#twist-vs-bot");
    assert.equal(await card.getAttribute("data-locked"),"false");
    await card.tap();
    await page.waitForFunction(() => matchGame.bots[1]?.tier === "Hacker" && matchGame.modifier?.id === "bigBall");
    await page.tap("#pause");
    await page.tap("#quit");
    await page.tap("#menu-settings");
    await page.tap("#reset-progress");
    await page.tap("#reset-confirm");
    await waitSave(page,"hackerUnlocked",false);
    await waitSave(page,"settings.difficulty","Legend");
    assert.equal(await page.evaluate(() => matchGame.bots[1].tier),"Legend");
    await page.tap("#settings-back");
    await page.goto(new URL("?bots=1&difficulty=Hacker",url).href);
    await page.waitForFunction(() => window.matchGame?.bots.every(bot => bot?.tier === "Legend"));
    await page.goto(url);
    await page.tap("#menu-dev");
    await page.tap("#dev-unlock-hacker");
    await waitSave(page,"hackerUnlocked",true);
    await page.tap("#dev-lock-hacker");
    await waitSave(page,"hackerUnlocked",false);
    await page.tap("#dev-infinite");
    await page.tap("#dev-back");
    await openLevels();
    await card.tap();
    await page.tap("#hacker-buy");
    await waitSave(page,"hackerUnlocked",true);
    assert.equal((await stored(page)).coins,0);
    assert.deepEqual(errors,[]);
    console.log("PASS "+width+"x"+height+" Hacker purchase, Twist, stats, achievement, reset and dev controls");
  } finally { await page.close(); }
}
async function twistSaveAndRestore(browser) {
  const context = await browser.newContext({viewport:{width:844,height:390},reducedMotion:"reduce"});
  const errors = [];
  try {
    await captureUi(context);
    const page = await context.newPage();
    checkBrowserErrors(page,errors);
    await page.goto(url);
    await page.locator("#daily-badge").waitFor();
    const initial = await stored(page);
    const modifiers = ["bigBall","lowGravity","tinyGoals","orbStorm"];
    for (const [index,tier] of levels.entries()) {
      await scriptMatch(page,{mode:"solo",tier,goals:1,rich:true,twist:modifiers[index]});
      await waitSave(page,"twistStats.matches",index+1);
      const data = await stored(page);
      assert.equal(data.coins,[33,108,251,504][index]);
      assert.equal(data.xp,[25,75,150,275][index]);
      assert.equal(data.stats.winsByTier[tier],1);
      assert.deepEqual([data.stats.matches,data.stats.wins,data.stats.goalsFor,data.twistStats.wins],Array(4).fill(index+1));
      assert.deepEqual([data.daily,data.achievements],[initial.daily,initial.achievements]);
    }
    const beforeLocal = await stored(page);
    await scriptMatch(page,{mode:"local",goals:1,twist:"giantMatch"});
    await waitSave(page,"localStats.matches",1);
    const afterLocal = await stored(page);
    for (const key of ["coins","xp","stats","twistStats","daily","achievements"]) {
      assert.deepEqual(afterLocal[key],beforeLocal[key]);
    }
    await page.evaluate(() => { matchGame.dev.nextTwist = "slipperyPitch"; });
    await scriptMatch(page,{mode:"solo",tier:"Hard",goals:1});
    const afterDev = await stored(page);
    for (const key of ["coins","xp","stats","twistStats","daily","achievements"]) {
      assert.deepEqual(afterDev[key],afterLocal[key]);
    }
    await scriptMatch(page,{mode:"solo",tier:"Hard",goals:5,rich:true});
    await waitSave(page,"stats.wins",5);
    const classic = await stored(page);
    assert.equal(classic.achievements.counts.wins,1);
    assert.equal(classic.achievements.counts.goals,5);
    assert.ok(classic.daily.quests.some(quest => quest.progress > 0));
    assert.deepEqual(classic.twistStats,{matches:4,wins:4});
    await scriptMatch(page,{mode:"solo",tier:"Normal",goals:1,scorer:1,twist:"bouncyWalls"});
    await waitSave(page,"twistStats.matches",5);
    const loss = await stored(page);
    assert.deepEqual([loss.stats.losses,loss.stats.goalsAgainst,loss.twistStats.wins],[1,1,4]);
    assert.deepEqual([loss.daily,loss.achievements],[classic.daily,classic.achievements]);
    const restored = await page.evaluate(ids => {
      const game = matchGame, ui = smokeUi, baseline = JSON.stringify(CFG);
      const check = stage => {
        if (JSON.stringify(CFG) !== baseline || CFG !== BASE_CFG) throw new Error("CFG leaked after "+stage);
      };
      for (const id of ids) {
        ui.startMatch(undefined,true,false,id);
        Object.defineProperty(document,"hidden",{value:true,configurable:true});
        try { document.dispatchEvent(new Event("visibilitychange")); }
        finally { delete document.hidden; }
        if (game.phase !== "paused") throw new Error(id+" did not pause when hidden");
        check(id+" hidden");
        game.resume();
        const fault = new Error("test simulation fault");
        game.stepMatch = () => { throw fault; };
        try { game.step(CFG.step); }
        catch (error) { if (error !== fault) throw error; }
        finally { delete game.stepMatch; }
        check(id+" simulation error");
        game.finish();
        check(id+" finish");
        ui.startMatch(undefined,true,false,id);
        ui.elements.restart.click();
        check(id+" restart");
        ui.pause();
        ui.elements.quit.click();
        check(id+" quit");
        if (game.modifier) throw new Error(id+" remained active after Quit");
      }
      return ids.length;
    },twists);
    assert.equal(restored,8);
    assert.deepEqual(errors,[]);
    console.log("PASS all eight Twist restore paths, four reward tiers, Classic progression and local/dev exclusions");
  } finally { await context.close(); }
}

async function throttleCheck(browser,baseline) {
  const measure = async (target,width,height,modifier) => {
    const page = await browser.newPage({viewport:{width,height}});
    try {
      const session = await page.context().newCDPSession(page);
      await session.send("Emulation.setCPUThrottlingRate",{rate:4});
      const address = new URL(target);
      address.searchParams.set("seed","42");
      await page.goto(address.href);
      const sample = () => page.evaluate(() => new Promise(resolve => {
        const timings = [];
        let previous;
        const tick = now => {
          if (previous !== undefined) timings.push(now-previous);
          previous = now;
          if (timings.length < 240) requestAnimationFrame(tick);
          else {
            timings.sort((a,b) => a-b);
            resolve(timings[Math.ceil(.95*timings.length)-1]);
          }
        };
        requestAnimationFrame(tick);
      }));
      await page.waitForFunction(() => window.matchGame);
      await page.evaluate(() => {
        let seed = 12345;
        matchGame.random = () => ((seed = (Math.imul(seed,1664525)+1013904223)>>>0)/2**32);
      });
      await page.click("#play");
      if (modifier) {
        await page.click("#twists-tab");
        await page.click(`[data-twist="${modifier}"]`);
      }
      await page.click(modifier ? "#twist-vs-bot" : "#vs-bot");
      await page.click("[data-tier=Hard]");
      await page.evaluate(() => { matchGame.phaseTime = 0; });
      await page.waitForFunction(() => matchGame.phase === "play");
      return await sample();
    } finally { await page.close(); }
  };
  for (const [width,height] of [[844,390],[390,844]]) {
    const before = await measure(baseline,width,height);
    const bigBall = await measure(url,width,height,"bigBall"), orbStorm = await measure(url,width,height,"orbStorm");
    const times = [before,bigBall,orbStorm].map(n => n.toFixed(1)).join(" / ");
    console.log(width+"x"+height+" 4× CPU p95 ms (previous Classic / Big Ball / Orb Storm) "+times);
    assert.ok(Math.max(bigBall,orbStorm) <= before+1,"4× CPU frame interval regressed: "+times);
  }
}

async function weatherChecks(browser,performanceOnly=false) {
  const baselineRef=process.env.WEATHER_BASELINE_REF || "e45bb9b";
  const files=["index.html","style.css",...["audio","fx","main","save","themes","ui","version"].map(name=>"js/"+name+".js")];
  const baseline=Object.fromEntries(files.map(path=>[path,execFileSync("git",["show",baselineRef+":"+path],{encoding:"utf8"})]));
  const out=process.env.WEATHER_SCREENSHOTS || join(tmpdir(),"RagdollKick-Milestone7a");
  if (!performanceOnly) mkdirSync(out,{recursive:true});
  const combos=[
    ["day","summer","clear"],["day","autumn","clear"],["day","summer","overcast"],
    ["day","autumn","rain"],["day","winter","snow"],["sunset","winter","snow"],
    ["night","summer","overcast"],["night","autumn","rain"],["night","winter","snow"]
  ];
  const address=new URL(url);
  address.searchParams.set("seed","42");
  const id=conditions=>conditions.join("-");
  async function open(size,conditions,before=false,perf=false,still=false) {
    const [width,height]=size;
    const page=await browser.newPage({viewport:{width,height},hasTouch:true,reducedMotion:still?"reduce":"no-preference"});
    const errors=[];
    checkBrowserErrors(page,errors);
    if (before) await page.route(request=>request.origin===address.origin,route=>{
      const path=new URL(route.request().url()).pathname.slice(1) || "index.html";
      const types={html:"text/html",css:"text/css",js:"application/javascript"};
      return baseline[path] ? route.fulfill({contentType:types[path.split(".").at(-1)],body:baseline[path]}) : route.fallback();
    });
    await page.addInitScript(({conditions,before,perf})=>{
      if (!localStorage.getItem("ragdoll-kick.settings")) {
        const [timeOfDay,season,weather]=conditions;
        const settings={timeOfDay,volume:.25,explosion:"nuke"};
        if (!before && season !== undefined) Object.assign(settings,{season,weather});
        localStorage.setItem("ragdoll-kick.settings",JSON.stringify({version:10,coins:1320,owned:["nuke"],settings}));
      }
      let seed=12345;
      Math.random=()=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/0x100000000);
      const raf=window.requestAnimationFrame.bind(window);
      window.requestAnimationFrame=callback=>callback.name !== "frame" ? raf(callback) : raf(now=>{
        if (window.holdWeatherFrame) return window.requestAnimationFrame(callback);
        if (!window.weatherSamples) return callback(now);
        const phase=matchGame.phase, start=performance.now();
        callback(now);
        const samples=window.weatherSamples[phase];
        if (samples) samples.push(performance.now()-start);
      });
      document.addEventListener("DOMContentLoaded",()=>{
        if (!before && !perf) {
          const canvases=new Set(), create=Document.prototype.createElement;
          Document.prototype.createElement=function(name,...args) {
            const element=create.call(this,name,...args);
            if (name === "canvas") canvases.add(new WeakRef(element));
            return element;
          };
          window.weatherCanvases=canvases;
        }
        const resize=Renderer.prototype.resize;
        Renderer.prototype.resize=function() {
          if (this.canvas.id === "pitch") window.weatherRenderer=this;
          return resize.call(this);
        };
      });
    },{conditions,before,perf});
    await page.goto(address.href);
    await page.waitForFunction(()=>window.weatherRenderer?.menuPainted);
    return {page,errors};
  }
  async function play(page,mode) {
    await page.click("#play");
    await page.click("#"+mode);
    if (mode === "vs-bot") await page.click('[data-tier="Normal"]');
    await page.evaluate(()=>{ if (matchGame.phase === "countdown") matchGame.phaseTime=0; });
    await page.waitForFunction(()=>matchGame.phase === "play");
  }
  async function choose(page,group,value) {
    await page.locator("#"+group).selectOption(value);
    await page.waitForFunction(()=>!document.querySelector(".pitch-theme-fade"));
    assert.equal(await page.locator("#"+group).inputValue(),value);
  }
  const canvasFrame=(page,menu)=>page.evaluate(menu=>{
    const r=weatherRenderer;
    window.holdWeatherFrame=true;
    if (menu) { r.menuPainted=false; r.drawMenu(0,matchGame.loadout); }
    else {
      matchGame.kickoff(false);
      matchGame.ballFadeIn=0;
      // This comparison protects the original stadium pixels; --final-polish captures the new rim.
      const theme=r.theme;
      r.theme={...theme,botOutline:theme.outline};
      try { r.draw(0,0); } finally { r.theme=theme; }
    }
    return r.canvas.toDataURL().split(",")[1];
  },menu);
  if (!performanceOnly) {
    for (const size of [[844,390],[390,844]]) {
      const [width,height]=size, viewport=width+"x"+height;
      const previous=await open(size,combos[0],true,false,true), current=await open(size,combos[0],false,false,true);
      try {
        for (const menu of [true,false]) {
          if (!menu) for (const {page} of [previous,current]) {
            await page.evaluate(()=>{ window.holdWeatherFrame=false; });
            await play(page,"vs-bot");
          }
          const [oldFrame,newFrame]=await Promise.all([previous,current].map(({page})=>canvasFrame(page,menu)));
          const name=viewport+"-"+(menu?"menu":"match");
          writeFileSync(join(out,name+"-baseline.png"),Buffer.from(oldFrame,"base64"));
          writeFileSync(join(out,name+"-current.png"),Buffer.from(newFrame,"base64"));
          assert.ok(oldFrame===newFrame,name+" must match the baseline canvas pixel for pixel");
        }
        for (const {errors} of [previous,current]) assert.deepEqual(errors,[]);
      } finally { await previous.page.close(); await current.page.close(); }

      const {page,errors}=await open(size,combos[0]);
      try {
        await page.click("#menu-settings");
        const picks=async ([time,season,weather])=>{
          await choose(page,"time-of-day",time);
          await choose(page,"season",season);
          await choose(page,"weather",weather);
        };
        for (const conditions of combos) {
          await picks(conditions);
          await page.click("#settings-back");
          await page.screenshot({path:join(out,viewport+"-"+id(conditions)+".png"),animations:"disabled"});
          await page.click("#menu-settings");
        }
        for (const conditions of [["day","random","random"],["sunset","summer","clear"],["night","autumn","overcast"],
          ["day","winter","rain"],["night","winter","snow"]]) {
          await picks(conditions);
          for (const [i,key] of ["timeOfDay","season","weather"].entries()) await waitSave(page,"settings."+key,conditions[i]);
          await page.reload();
          await page.click("#menu-settings");
          for (const [i,group] of ["time-of-day","season","weather"].entries()) {
            assert.equal(await page.locator("#"+group).inputValue(),conditions[i]);
          }
        }
        await page.screenshot({path:join(out,viewport+"-settings.png"),animations:"disabled"});
        await page.click("#settings-back");

        for (const weather of ["rain","snow"]) {
          await page.click("#menu-settings");
          await choose(page,"weather",weather);
          await page.click("#settings-back");
          const ambience=weather==="rain"?"rain":"wind";
          for (const mode of ["vs-bot","training","two-players"]) {
            await play(page,mode);
            await page.keyboard.press("KeyW");
            await page.waitForFunction(type=>matchGame.audio.weatherLoop?.type === type,ambience);
            if (mode === "vs-bot") {
              await page.locator("#veil").waitFor({state:"hidden"});
              await page.screenshot({path:join(out,viewport+"-night-winter-"+weather+"-match.png")});
            }
            if (mode === "training") {
              await page.click("#practice-toggle");
              for (const key of ["season","weather"]) {
                const button=page.locator("#practice-"+key), label=page.locator("#practice-"+key+"-name");
                const original=await label.textContent();
                await button.click();
                assert.notEqual(await label.textContent(),original);
                await waitSave(page,"settings."+key,key === "season" ? "winter" : weather);
                for (let i=1;i<(key==="season"?3:4);i++) await button.click();
                assert.equal(await label.textContent(),original);
              }
              for (const [effect,time] of [["nuke",.62],["blackHole",.85]]) {
                await page.click("#practice-pick");
                await page.click('#practice-effects [data-effect="'+effect+'"]');
                await page.click("#practice-test");
                await page.click("#practice-toggle");
                await page.waitForFunction(time=>{
                  if (matchGame.phase !== "goal" || matchGame.celebration.age < time) return false;
                  window.holdWeatherFrame=true;
                  return true;
                },time);
                await page.screenshot({path:join(out,viewport+"-night-winter-"+weather+"-"+effect+".png"),animations:"disabled"});
                await page.evaluate(()=>{ window.holdWeatherFrame=false; });
                await page.waitForFunction(()=>matchGame.phase === "play");
                await page.click("#practice-toggle");
              }
            }
            await page.click("#pause");
            await page.waitForFunction(()=>matchGame.phase === "paused" && !matchGame.audio.weatherLoop);
            await page.click("#quit");
          }
        }
        assert.deepEqual(errors,[]);
        console.log(viewport+" PASS pixel baseline, condition saves, weather audio, all modes in Rain and Snow, goal screenshots");
      } finally { await page.close(); }
    }
    await weatherDataChecks(open,choose,out);
    console.log("Weather screenshots and saved baseline frames "+out);
    return;
  }

  const p95=samples=>samples.sort((a,b)=>a-b)[Math.ceil(samples.length*.95)-1];
  const size=[844,390];
  const measure=async conditions=>{
    const before=!conditions;
    const {page,errors}=await open(size,conditions || ["night"],before,true);
    try {
      const session=await page.context().newCDPSession(page);
      await session.send("Emulation.setCPUThrottlingRate",{rate:4});
      await play(page,"vs-bot");
      await page.evaluate(()=>{ window.weatherSamples={play:[],goal:[]}; });
      await page.waitForFunction(()=>weatherSamples.play.length>=140);
      for (let i=0;i<2;i++) {
        await page.evaluate(()=>{
          matchGame.ball.x=CFG.W-CFG.goal.goalInset;
          matchGame.ball.y=CFG.floor-CFG.goalHeight*.46;
          matchGame.goal(0);
        });
        await page.waitForFunction(()=>matchGame.phase === "countdown");
        await page.evaluate(()=>{ matchGame.phaseTime=0; });
        await page.waitForFunction(()=>matchGame.phase === "play");
      }
      const samples=await page.evaluate(()=>[weatherSamples.play.slice(20,140),weatherSamples.goal]);
      assert.ok(samples[1].length>=100);
      assert.deepEqual(errors,[]);
      return samples;
    } finally { await page.close(); }
  };
  const rain=combos.at(-2), snow=combos.at(-1);
  const buckets=[null,rain,snow].map(()=>[[],[]]);
  for (const index of [0,1,2,2,1,0]) {
    const samples=await measure([null,rain,snow][index]);
    for (let phase=0;phase<2;phase++) buckets[index][phase].push(...samples[phase]);
  }
  const results=buckets.map(phases=>phases.map(p95));
  console.log("844x390 4× CPU p95 work ms (play / Nuke) "+JSON.stringify(
    Object.fromEntries(["baseline Night",id(rain),id(snow)].map((name,i)=>[name,results[i]]))));
  for (const phases of results.slice(1)) for (let i=0;i<phases.length;i++) {
    assert.ok(phases[i]<=results[0][i]+.30001,"4× CPU p95 work exceeded the .30 ms budget");
  }
}

async function stadiumContrast(page) {
  return page.evaluate(()=>{
    const r=weatherRenderer, initial=r.conditions;
    const canvas=document.createElement("canvas");
    canvas.width=CFG.W;
    canvas.height=CFG.H;
    const c=canvas.getContext("2d",{willReadFrequently:true});
    const linear=Array.from({length:256},(_,value)=>{
      const s=value/255;
      return s<=.04045 ? s/12.92 : ((s+.055)/1.055)**2.4;
    });
    const luminance=(r,g,b)=>.2126*linear[r]+.7152*linear[g]+.0722*linear[b];
    const channels=hex=>(hex.length===4 ? [...hex.slice(1)].map(value=>value+value) :
      hex.slice(1).match(/../g)).map(value=>parseInt(value,16));
    const contrast=(a,b)=>(Math.max(a,b)+.05)/(Math.min(a,b)+.05);
    const results={};
    for (const timeOfDay in STADIUM_THEMES) for (const season in STADIUM_SEASONS) for (const weather in STADIUM_WEATHER) {
      r.setTheme({timeOfDay,season,weather});
      const t=r.theme;
      const palettes=[
        ["#fff",t.humanOutline?.color ?? "#252d32"],
        ["#30363a","#23292d"],
        ["#f7f8f2","#30363a",t.ballOutline]
      ].map(group=>group.filter(Boolean).map(color=>luminance(...channels(color))));
      const rim=t.botOutline ?? t.outline;
      const [rimR,rimG,rimB,alpha=255]=rim ? channels(rim.color) : [];
      r.drawStadium(c,0,false,1);
      const rgba=c.getImageData(0,0,canvas.width,canvas.height).data;
      const ratios=[Infinity,Infinity,Infinity];
      let worstBot;
      const composite=(front,back)=>Math.round((front*alpha+back*(255-alpha))/255);
      const left=CFG.rearPost+4;
      // Check every backdrop pixel for the bot. Keep the previous grid for the other two measures.
      for (let y=0;y<CFG.floor;y++) for (let x=left;x<CFG.W-CFG.rearPost;x++) {
        const offset=(y*canvas.width+x)*4;
        const red=rgba[offset], green=rgba[offset+1], blue=rgba[offset+2];
        const bg=luminance(red,green,blue);
        const botRim=rim ? luminance(composite(rimR,red),composite(rimG,green),composite(rimB,blue)) : bg;
        const bot=Math.max(contrast(botRim,bg),contrast(palettes[1][0],bg),contrast(palettes[1][1],bg));
        if (bot<ratios[1]) {
          ratios[1]=bot;
          const region=y<148 ? "Sky/towers" : y<262 ? "Crowd" : y<290 ? "Ad band" : "Pitch";
          worstBot={region,x,y};
        }
        if (y>=40 && (y-40)%5===0 && (x-left)%6===0) {
          for (const i of [0,2]) {
            let ratio=1;
            for (const color of palettes[i]) ratio=Math.max(ratio,contrast(color,bg));
            ratios[i]=Math.min(ratios[i],ratio);
          }
        }
      }
      results[[timeOfDay,season,weather].join("/")]={ratios,...worstBot};
    }
    canvas.width=canvas.height=0;
    r.setTheme(initial);
    return results;
  });
}

function checkStadiumContrast(results) {
  const rows=Object.entries(results);
  assert.equal(rows.length,36);
  const labels=["White player","Charcoal bot","Ball"];
  const lows=labels.map((label,i)=>{
    const [id,row]=rows.reduce((a,b)=>a[1].ratios[i]<=b[1].ratios[i] ? a : b);
    return label+" "+row.ratios[i].toFixed(2)+":1 ("+id+(i===1?", "+row.region:"")+")";
  });
  console.log("Contrast minima | "+lows.join(" | "));
  const previous=rows.filter(([id])=>id.endsWith("/summer/clear"));
  for (const i of [0,2]) {
    const floor=Math.min(...previous.map(([,row])=>+row.ratios[i].toFixed(2)));
    assert.ok(rows.every(([,row])=>+row.ratios[i].toFixed(2)>=floor),labels[i]+" contrast regressed");
  }
  assert.ok(rows.every(([,row])=>row.ratios[1]>=3),"Bot contrast below 3:1");
  return lows;
}
async function weatherDataChecks(open,choose,out) {
  const {page,errors}=await open([320,568],["night"],false,false,true);
  try {
    await page.click("#menu-settings");
    assert.equal(await page.locator("#season").inputValue(),"random");
    assert.equal(await page.locator("#weather").inputValue(),"random");
    await waitSave(page,"version",11);
    await waitSave(page,"coins",1320);
    await waitSave(page,"settings.timeOfDay","night");
    checkStadiumContrast(await stadiumContrast(page));

    const [counts,fixedCounts]=await page.evaluate(()=>{
      const roll=stadiumConditionsRoller(42), settings={timeOfDay:"random",season:"random",weather:"random"};
      const counts={summer:0,autumn:0,winter:0,clear:0,overcast:0,rain:0,snow:0,repeats:0,mixedSnow:0};
      let previous=null;
      const fixedCounts={...counts};
      const sample=(count,report,weights=false)=>{
        for (let i=0;i<count;i++) {
          const choice=roll(settings,previous);
          if (weights) {
            report[choice.season]++;
            report[choice.weather]++;
          }
          if (choice.weather==="snow" && choice.season!=="winter") report.mixedSnow++;
          if (previous && sameStadiumConditions(previous,choice)) report.repeats++;
          previous=choice;
        }
      };
      sample(12000,counts,true);
      settings.timeOfDay="night";
      sample(12000,fixedCounts,true);
      for (const season of ["summer","autumn","winter"]) {
        settings.season=season;
        sample(500,fixedCounts);
      }
      return [counts,fixedCounts];
    });
    for (const sample of [counts,fixedCounts]) {
      assert.deepEqual([sample.repeats,sample.mixedSnow],[0,0]);
      for (const [key,fraction] of Object.entries({summer:.5,autumn:.25,winter:.25,clear:.5,overcast:.2,rain:.2,snow:.1})) {
        assert.ok(Math.abs(sample[key]/12000-fraction)<.02,key+" weight");
      }
    }
    console.log("Seeded distribution (12,000 rolls) "+JSON.stringify(counts));

    await choose(page,"season","winter");
    await choose(page,"weather","snow");
    await page.waitForFunction(()=>matchGame.audio.weatherLoop?.type === "wind");
    await page.click("#mute");
    assert.equal(await page.evaluate(()=>matchGame.audio.level()),0);
    await page.click("#mute");
    await page.evaluate(()=>{
      Object.defineProperty(document,"hidden",{configurable:true,value:true});
      document.dispatchEvent(new Event("visibilitychange"));
    });
    await page.waitForFunction(()=>!matchGame.audio.weatherLoop && !matchGame.audio.weatherBus.gain.value);
    await page.evaluate(()=>{
      delete document.hidden;
      document.dispatchEvent(new Event("visibilitychange"));
    });
    await page.waitForFunction(()=>matchGame.audio.weatherLoop?.type === "wind");
    for (const id of ["time-of-day","season","weather"]) {
      const select = page.locator("#"+id);
      await select.scrollIntoViewIfNeeded();
      const fits = await select.evaluate(element=>{
        const bounds = element.getBoundingClientRect();
        return bounds.left>=0 && bounds.right<=innerWidth && bounds.top>=0 && bounds.bottom<=innerHeight;
      });
      assert.ok(fits,id+" fits in rotated Settings");
    }
    await page.screenshot({path:join(out,"320x568-settings.png"),animations:"disabled"});
    const session=await page.context().newCDPSession(page);
    const memory=async ()=>{
      await session.send("HeapProfiler.collectGarbage");
      await page.evaluate(()=>{
        for (const ref of weatherCanvases) if (!ref.deref()) weatherCanvases.delete(ref);
      });
      await session.send("HeapProfiler.collectGarbage");
      const {usedSize}=await session.send("Runtime.getHeapUsage");
      const sizes=await page.evaluate(()=>[...weatherCanvases].map(ref=>ref.deref())
        .filter(canvas=>canvas?.width && canvas?.height).map(canvas=>canvas.width*canvas.height).sort((a,b)=>a-b));
      return {usedSize,sizes};
    };
    const switches=async repetitions=>{
      for (let i=0;i<repetitions;i++) {
        await choose(page,"weather",["clear","overcast","rain","snow"][i%4]);
      }
      await choose(page,"weather","snow");
      await waitSave(page,"settings.weather","snow");
      await page.waitForTimeout(400); // Let outgoing Web Audio loops finish disconnecting.
    };
    await switches(24);
    await switches(50);
    const before=await memory();
    await switches(50);
    const after=await memory();
    assert.deepEqual(after.sizes,before.sizes,"canvas count or storage grew");
    assert.ok(after.usedSize-before.usedSize<250000,"retained JS heap grew after 50 switches");
    const unseeded=new URL(url);
    unseeded.searchParams.delete("seed");
    await page.addInitScript(()=>{ crypto.getRandomValues=buffer=>buffer.fill(0); });
    await page.goto(unseeded.href);
    await page.click("#menu-settings");
    await choose(page,"weather","random");
    await waitSave(page,"settings.weather","random");
    let last=await page.evaluate(()=>weatherRenderer.conditions);
    for (let i=0;i<4;i++) {
      await page.reload();
      await page.waitForFunction(()=>window.weatherRenderer?.menuPainted);
      const next=await page.evaluate(()=>weatherRenderer.conditions);
      assert.deepEqual([next.timeOfDay,next.season],["night","winter"]);
      assert.notEqual(next.weather,last.weather,"unseeded load repeated the previous combination");
      last=next;
    }
    assert.deepEqual(errors,[]);
    console.log("PASS v10 migration, 320x568 Settings, unseeded reloads, 36 contrast combinations, 50 switches | live canvases "+
      before.sizes.length+" → "+after.sizes.length+" ("+before.sizes.reduce((a,b)=>a+b,0)+" backing pixels) | retained JS heap "+
      before.usedSize+" → "+after.usedSize+" bytes");
  } finally { await page.close(); }
}

async function finalPolishChecks(browser) {
  const out=process.env.POLISH_SCREENSHOTS || join(tmpdir(),"RagdollKick-FinalPolish");
  mkdirSync(out,{recursive:true});
  for (const [width,height] of [[320,568],[667,375],[844,390],[932,430],[390,844]]) {
    const size=width+"x"+height;
    const capture=size==="844x390" || size==="390x844";
    const page=await browser.newPage({viewport:{width,height},hasTouch:true,reducedMotion:"reduce"});
    const errors=[];
    checkBrowserErrors(page,errors);
    try {
      await page.addInitScript(()=>{
        const settings={timeOfDay:"day",season:"summer",weather:"clear"};
        localStorage.setItem("ragdoll-kick.settings",JSON.stringify({version:11,settings}));
        const raf=window.requestAnimationFrame.bind(window);
        window.requestAnimationFrame=callback=>callback.name !== "frame" ? raf(callback) : raf(now=>{
          if (window.holdPolishFrame) window.requestAnimationFrame(callback);
          else callback(now);
        });
        document.addEventListener("DOMContentLoaded",()=>{
          const resize=Renderer.prototype.resize;
          Renderer.prototype.resize=function() {
            resize.call(this);
            if (this.canvas.id==="pitch") window.weatherRenderer=this;
          };
        });
      });
      await page.goto(new URL("?seed=42",url).href);
      await page.waitForFunction(()=>window.weatherRenderer?.menuPainted);
      if (size==="320x568") {
        const results=await stadiumContrast(page);
        const lows=checkStadiumContrast(results);
        const rows=Object.entries(results).map(([id,{ratios,region,x,y}])=>
          "| "+[id,...ratios.map(value=>value.toFixed(2)+":1"),region+" ("+x+", "+y+")"].join(" | ")+" |");
        writeFileSync(join(out,"contrast.md"),[
          "# Stadium contrast", "", ...lows.map(low=>"- "+low), "",
          "| Time / Season / Weather | White player | Charcoal bot | Ball | Bot worst region |",
          "| --- | ---: | ---: | ---: | --- |", ...rows, ""
        ].join("\n"));
      }
      if (capture) await page.screenshot({path:join(out,size+"-day-summer-clear-menu-baseline.png"),animations:"disabled"});
      const checkLayout=async (screen,selectors)=>{
        const clipped=await page.locator(screen).evaluate((section,selectors)=>{
          const within=(a,b)=>a.left>=b.left-1 && a.top>=b.top-1 && a.right<=b.right+1 && a.bottom<=b.bottom+1;
          const viewport={left:0,top:0,right:innerWidth,bottom:innerHeight};
          const range=document.createRange();
          const bad=[];
          for (const element of section.querySelectorAll(selectors)) {
            if (!element.getClientRects().length) continue;
            const name=element.id || element.textContent;
            const card=element.closest(".level-button, .quest-list li, .daily-days li") ?? section.firstElementChild;
            const list=element.closest(".level-list");
            const bounds=element.getBoundingClientRect();
            if (!within(bounds,viewport) || !within(bounds,card.getBoundingClientRect()) ||
              (list && !within(bounds,list.getBoundingClientRect()))) bad.push(name);
            if (!element.children.length && element.textContent.trim()) {
              range.selectNodeContents(element);
              const lines=[...range.getClientRects()];
              if (lines.some(line=>!within(line,viewport) || !within(line,card.getBoundingClientRect()))) bad.push(name+" text");
              if (element.matches(".level-description") && lines.length>2) bad.push(name+" wraps past two lines");
            }
          }
          return bad;
        },selectors);
        assert.deepEqual(clipped,[],size+" "+screen+" clipped content");
      };
      const shot=async screen=>{
        if (capture) await page.screenshot({path:join(out,size+"-"+screen+".png"),animations:"disabled"});
      };
      await page.click("#daily-open");
      const daily="#daily-card";
      const reroll=page.locator(daily+' [data-action="reroll"]').first();
      await reroll.waitFor();
      await checkLayout(daily,".menu-heading > *, h3, .daily-days li, .daily-days li > *, .daily-claim-row > *, .quest-list li, .quest-list li > *");
      assert.ok(await reroll.evaluate(button=>{
        const item=button.closest("li"), title=item.querySelector("strong");
        const style=getComputedStyle(button);
        return button.offsetHeight===48 && style.gridRowStart==="1" &&
          Math.abs(button.offsetTop+button.offsetHeight/2-(title.offsetTop+title.offsetHeight/2))<=1;
      }),size+" Reroll height and title alignment");
      await shot("daily");
      await page.click("#daily-back");
      await page.click("#play");
      await checkLayout("#play-menu","#classic-modes button, #classic-modes button > *");
      await shot("play");
      await page.click("#vs-bot");
      await checkLayout("#level-menu","#levels button, #levels button > *");
      await shot("levels");
      if (capture) {
        await page.click('[data-tier="Normal"]');
        await page.waitForFunction(()=>matchGame.phase==="countdown");
        await page.evaluate(()=>{
          window.holdPolishFrame=true;
          matchGame.kickoff(false);
          matchGame.ballFadeIn=0;
          weatherRenderer.draw(0,0);
        });
        await shot("day-summer-clear-match-baseline");
        await page.evaluate(()=>{
          const bot=matchGame.players[1];
          const shift=271-bot.pose[3];
          bot.y+=shift;
          for (let i=1;i<bot.pose.length;i+=2) bot.pose[i]+=shift;
          weatherRenderer.draw(0,0);
        });
        await shot("bot-ad-band");
      }
      assert.deepEqual(errors,[]);
      console.log(size+" PASS Daily, Play and level layouts"+(capture?" and screenshots":""));
    } finally { await page.close(); }
  }
  console.log("Final polish artifacts "+out);
}

async function hackerFrameCheck(browser) {
  const allTiers = process.argv.includes("--milestone-6b-throttle");
  const flexBudget = process.argv.includes("--milestone-6c-throttle");
  const polish = process.argv.includes("--final-polish-throttle");
  const ref = process.env.BOT_FRAME_BASELINE_REF || (polish ? "e9c9738" : flexBudget ? "55d5c31" : allTiers ? "7a077df" : "");
  const before = ref && Object.fromEntries((polish ? ["/js/fx.js","/js/themes.js"] : ["/index.html",...["audio","bot","fx","game","main","player","ui","version"]
    .map(name=>"/js/"+name+".js")]).map(path => {
    return [path,execFileSync("git",["show",ref+":"+path.slice(1)],{encoding:"utf8"})];
  }));
  const tiers = polish ? ["Normal"] : allTiers ? [...levels,"Hacker"].filter(tier=>!process.env.BOT_FRAME_TIER || tier === process.env.BOT_FRAME_TIER) :
    ref ? ["Hacker"] : ["Legend","Hacker"];
  const order = allTiers ? ["before","after","after","before"] : ref ?
    ["before","after","after","before","before","after"] : ["after","after"];
  const measure = async (tier,run) => {
    const page = await browser.newPage({viewport:{width:844,height:390},reducedMotion:"reduce"});
    const errors = [];
    checkBrowserErrors(page,errors);
    try {
      if (run === "before") await page.route(requestUrl => requestUrl.origin === new URL(url).origin,route => {
        const pathname = new URL(route.request().url()).pathname;
        const source = before[pathname === "/" ? "/index.html" : pathname];
        if (source && (pathname === "/" || pathname === "/index.html")) return route.fulfill({contentType:"text/html",body:source});
        return source ? route.fulfill({contentType:"application/javascript",body:source}) : route.fallback();
      });
      const session = await page.context().newCDPSession(page);
      await session.send("Emulation.setCPUThrottlingRate",{rate:4});
      await page.addInitScript(polish => {
        const profile={version:10,hackerUnlocked:true};
        if (polish) Object.assign(profile,{version:11,settings:{timeOfDay:"day",season:"summer",weather:"clear"}});
        localStorage.setItem("ragdoll-kick.settings",JSON.stringify(profile));
        let seed = 12345;
        Math.random = () => (seed = (Math.imul(seed,1664525)+1013904223)>>>0)/2**32;
        const request = window.requestAnimationFrame;
        window.frameWork = [];
        window.frameIntervals = [];
        let previousFrame;
        window.requestAnimationFrame = function (callback) {
          return request.call(window,callback.name === "frame" ? now => {
            const start = performance.now();
            const game = window.matchGame, playing = game?.phase === "play";
            callback(now);
            if (playing) {
              window.frameWork.push(performance.now()-start);
              window.frameIntervals.push(now-previousFrame);
            }
            previousFrame = now;
          } : callback);
        };
      },polish);
      await page.goto(url);
      await page.click("#play");
      await page.click("#vs-bot");
      await page.click('[data-tier="'+tier+'"]');
      await page.evaluate(() => { matchGame.phaseTime = 0; });
      await page.keyboard.down("KeyD");
      await page.waitForFunction(() => window.frameWork.length >= 300,{},{timeout:30000});
      await page.keyboard.up("KeyD");
      const [work,pacing] = await page.evaluate(() => [window.frameWork.slice(60,300),window.frameIntervals.slice(60,300)]);
      assert.deepEqual(errors,[]);
      return [work,pacing];
    } finally { await page.close(); }
  };
  const p95 = times => times.sort((a,b) => a-b)[Math.ceil(times.length*.95)-1];
  const live = {};
  for (const tier of tiers) {
    const work = {before:[],after:[]}, pacing = {before:[],after:[]};
    for (const run of order) {
      const [w,p] = await measure(tier,run);
      work[run].push(...w);
      pacing[run].push(...p);
    }
    live[tier] = p95(work.after);
    if (ref) {
      const baseline = p95(work.before), delta = live[tier]-baseline;
      const budget = polish ? 0 : flexBudget ? .50 : tier === "Hacker" ? .80 : .30;
      console.log("844x390 4× CPU "+tier+" | p95 work "+baseline.toFixed(2)+" → "+live[tier].toFixed(2)+
        " ms | p95 interval "+p95(pacing.before).toFixed(2)+" → "+p95(pacing.after).toFixed(2)+
        " ms | "+(delta <= budget+1e-5 ? "within budget" : "over budget"));
      if (flexBudget) assert.ok(delta <= budget+1e-5,"Hacker p95 budget exceeded by "+(delta-budget).toFixed(2)+" ms");
    }
  }
  if (!ref) {
    console.log("844x390 4× CPU p95 frame work (Legend / Hacker): "+live.Legend.toFixed(2)+" / "+live.Hacker.toFixed(2)+" ms");
    assert.ok(live.Hacker-live.Legend <= .50001,"Hacker added more than 0.5 ms to p95 frame work");
  }
}

async function flexPreviewChecks(browser, screenshots) {
  const target = new URL(url);
  target.search = "dev=1";
  const path = process.env.FLEX_SCREENSHOTS || join(tmpdir(),"RagdollKick-Milestone6c");
  if (screenshots) mkdirSync(path,{recursive:true});
  for (const [width,height] of [[844,390],[390,844]]) {
    const page = await browser.newPage({viewport:{width,height},hasTouch:true});
    const errors = [];
    checkBrowserErrors(page,errors);
    try {
      await page.addInitScript(() => {
        document.addEventListener("DOMContentLoaded", () => {
          const step = Game.prototype.stepHackerFlexPreview;
          Game.prototype.stepHackerFlexPreview = function(...args) {
            window.smokeFlex = this;
            const p = this.players[1], h = this.bots[1], entry = this.flexPreview;
            if (window.smokeHoldPose && p.flexPose === entry && p.flexPoseAge >= entry.duration*.47 &&
                (entry.id !== "juggle" || h.flexHits >= 2)) return;
            step.apply(this,args);
          };
        });
      });
      await page.goto(target.href);
      await page.locator("#dev-card").waitFor();
      await page.tap("#dev-flex-open");
      const section = page.locator("#dev-flex");
      assert.ok(await section.isVisible());
      const [flair,mistake] = await page.evaluate(() =>
        [CFG.bots.Hacker.flair,CFG.bots.Hacker.flexMistake].map(value=>String(Math.round(value*100))));
      assert.equal(await page.locator("#dev-flex-flair").inputValue(),flair);
      assert.equal(await page.locator("#dev-flex-mistake").inputValue(),mistake);
      const initial = await page.evaluate(() => matchGame.round);
      await page.evaluate(() => { window.smokeHoldPose = true; });
      for (const id of ["bicycle","juggle","flick","rainbow"]) {
        await page.tap('[data-flex="'+id+'"]');
        await page.waitForFunction(id => {
          const scene = window.smokeFlex, p = scene?.players[1], entry = p?.flexPose;
          return entry?.id === id && p.flexPoseAge >= entry.duration*.47 &&
            (id !== "juggle" || scene.bots[1].flexHits >= 2);
        },id,{timeout:4000});
        assert.equal(await page.evaluate(() => smokeFlex.devNoRewards && smokeFlex.devNoProgress &&
          smokeFlex.bots[1].hacker && smokeFlex !== matchGame),true);
        if (screenshots && width > height) {
          await page.locator("#dev-card").waitFor({state:"hidden"});
          await page.screenshot({path:join(path,id+".png")});
        }
        await page.keyboard.press("Escape");
        assert.ok(await section.isVisible());
      }
      await page.tap("#dev-flex-off");
      assert.equal(await page.locator("#dev-flex-off").getAttribute("aria-pressed"),"true");
      await page.tap('[data-flex="flick"]');
      await page.waitForFunction(() => smokeFlex?.flexesOff && smokeFlex.previewTime > .5);
      assert.equal(await page.evaluate(() => smokeFlex.bots[1].lastFlex),null);
      assert.equal(await page.evaluate(() => matchGame.round),initial);
      await page.keyboard.press("Escape");
      await page.tap("#dev-flex-off");
      await page.locator("#dev-flex-flair").press("Home");
      assert.equal(await page.locator("#dev-flex-flair-value").textContent(),"0%");
      await page.locator("#dev-flex-flair").press("End");
      await page.locator("#dev-flex-mistake").press("End");
      await page.tap('[data-flex="bicycle"]');
      await page.waitForFunction(() => smokeFlex?.flexMistake === 1 && smokeFlex.bots[1].flexResult === "fumbled");
      await page.keyboard.press("Escape");
      assert.deepEqual(errors,[]);
      console.log(width+"x"+height+" PASS four Hacker previews, dev tuning and progress isolation");
    } finally {
      await page.close();
    }
  }
  if (screenshots) console.log("Phone-size screenshots: "+path);
}

function simulationContext(ref) {
  const read = path => ref ? execFileSync("git",["show",`${ref}:${path}`],{encoding:"utf8"}) : readFileSync(path,"utf8");
  const scripts = [...read("index.html").matchAll(/<script defer src="(js\/[a-z]+\.js)/g)]
    .map(([,path]) => read(path));
  return (source,reportRow) => compileFunction([...scripts,source].join("\n"),["assert","reportRow"])(assert,reportRow);
}

function kickoffChecks() {
  const flag = process.argv.indexOf("--kickoffs");
  const refs = process.argv.slice(flag+1);
  for (const ref of refs.length ? refs : ["2ed15e3",null]) {
    const rows = simulationContext(ref)(String.raw`
      const dt = CFG.step, ticks = Math.round(3/dt), rows = [];
      const input = newCommand();
      for (const tier of ["Hard","Legend","Hacker"]) for (const kind of ["first","goal skip","celebration","rematch","restart"]) {
        const samples = [];
        for (let side=0;side<2;side++) for (let i=0;i<100;i++) {
          let seed = (i+1)*13579;
          const random = () => (seed = (Math.imul(seed,1664525)+1013904223)>>>0)/2**32;
          const game = new Game(false,tier,random,tier,1-side,null,() => true);
          const bot = game.bots[side], player = game.players[side];
          if (kind !== "first") {
            while (game.phase === "countdown") game.step(dt);
            for (let t=0;t<156;t++) game.step(dt);
            if (kind === "goal skip" || kind === "celebration") {
              game.goal(i%2);
              if (kind === "goal skip") game.endGoal(true);
              else while (game.phase === "goal") game.step(dt);
            } else {
              if (kind === "rematch") game.finish();
              else game.pause();
              game.restart(null);
            }
          }
          while (game.phase === "countdown") game.step(dt);
          assert.equal(game.phase,"play");
          let first = Infinity, idle = 0, longest = 0;
          let anchorX = player.x, anchorY = player.y, totalIdle = 0;
          const slipsAtStart = bot.mercySlips;
          for (let t=1;t<=ticks && game.phase === "play";t++) {
            input.move = i%5 === 0 ? 0 : -bot.sign*(i%5 === 1 ? .55 : 1);
            input.jump = i%5 === 3 && t === 72;
            input.kick = false;
            input.pulled = false;
            if (i%5 === 4 && t === 96) releasePull(input,-bot.sign*CFG.input.pullFull,-18);
            game.step(dt,input);
            if (Math.abs(game.commands[side].move) > .01) first = Math.min(first,t*dt);
            if (Math.hypot(player.x-anchorX,player.y-anchorY) >= 4) {
              if (idle > .5+1e-9) totalIdle += idle;
              anchorX = player.x; anchorY = player.y; idle = 0;
            } else longest = Math.max(longest,idle += dt);
            if (!reportRow && tier === "Hacker" && t <= Math.round(1.5/dt)) {
              assert.equal(bot.mercySlips,slipsAtStart,"kickoff mercy");
            }
          }
          if (idle > .5+1e-9) totalIdle += idle;
          samples.push({side,first,longest,totalIdle});
        }
        const slow = samples.filter(row=>row.longest > .5+1e-9);
        rows.push({tier,kind,slow:slow.length/2,longest:Math.max(...samples.map(row=>row.longest)),
          first:Math.max(...samples.map(row=>row.first)),meanIdle:samples.reduce((sum,row)=>sum+row.totalIdle,0)/samples.length});
      }
      return rows;
    `,ref);
    console.log(ref || "Working tree");
    for (const {tier,kind,slow,longest,first,meanIdle} of rows) {
      console.log(tier+" | "+kind+" | "+slow.toFixed(1)+"% >0.5 s | longest "+longest.toFixed(2)+
        " s | latest first command "+(first*1000).toFixed(1)+" ms | mean sustained idle "+meanIdle.toFixed(3)+" s");
    }
    if (!ref) for (const {tier,kind,slow,first} of rows) {
      if (tier === "Hacker") {
        assert.equal(slow,0,tier+" "+kind+" sustained idle");
        assert.ok(first <= 1/120,tier+" "+kind+" first movement");
      } else assert.ok(slow < 3,tier+" "+kind+" sustained idle");
    }
  }
}

function milestone6bFixtures(light = false) {
  const rows = simulationContext()(String.raw`
    const dt = CFG.step, ai = CFG.bots, tiers = ['Rookie','Normal','Hard','Legend','Hacker'];
    const seeded = seed => () => (seed = (Math.imul(seed,1664525)+1013904223)>>>0)/2**32;
    const floor = CFG.floor-CFG.player.radius-CFG.player.halfSegment;
    const rest = CFG.floor-CFG.ball.radius;
    const basicKick = Ball.prototype.kick, basicBody = Physics.bodyContact;
    let watch, contact = null;
    Ball.prototype.kick = function (actor) {
      const result = basicKick.call(this,actor);
      if (this === watch) contact(actor,true);
      return result;
    };
    Physics.bodyContact = function (ball,actor,nx,ny,ground,bodyX) {
      const vx = ball.vx, vy = ball.vy;
      const result = basicBody.call(this,ball,actor,nx,ny,ground,bodyX);
      if (ball === watch && Math.abs(ball.vx-vx)+Math.abs(ball.vy-vy) > 35) contact(actor,false);
      return result;
    };
    function setup(game,side,index) {
      const sign = side ? -1 : 1;
      const p = game.players[side], foe = game.players[1-side], b = game.ball;
      const place = (actor,x,y=floor,vx=0,vy=0) => {
        actor.x = side ? CFG.W-x : x;
        actor.y = y;
        actor.vx = sign*vx;
        actor.vy = vy;
        if (actor !== b) {
          actor.grounded = y >= floor;
          actor.jumps = actor.grounded ? 0 : 1;
          actor.facing = actor === p ? sign : -sign;
        }
      };
      game.phase = 'play';
      game.freeze = 0;
      game.orb.type = '';
      game.orbWait = 20;
      watch = b;
      return {p,foe,b,sign,place,variation:(Math.floor(index/2)%5)-2};
    }
    function anticipationCase(tier,index,fake,on) {
      ai.anticipationEnabled = on;
      ai.shotSafetyEnabled = false;
      const side = index%2, game = new Game(false,tier,seeded(75317+index*13579),tier,1-side,null,() => true);
      const {p,foe,b,sign,place,variation:v} = setup(game,side,index);
      const bot = game.bots[side], kind = Math.floor(index/2)%4, fakeKind = Math.floor(index/2)%3;
      const shove = [-.46,-.24,0,.12,.24][v+2];
      const ballX = (kind === 2 ? 415 : 295)+v*12;
      const defendingX = 190+v*11;
      place(p,kind === 0 ? 251+v*8 : defendingX,floor,kind === 3 ? 90 : 0);
      if (kind === 0 || kind === 3) {
        place(b,ballX,kind === 0 ? 240 : 219,-28,kind === 0 ? 18 : 64);
        place(foe,ballX+57+v*4,kind === 3 ? floor-65 : floor,-70,kind === 3 ? -375 : 0);
      } else {
        place(b,ballX,kind === 2 ? rest-15 : rest,-12);
        place(foe,ballX+(kind === 2 ? 64 : 91)+v*4,floor,kind === 2 ? -199 : -165);
      }
      const input = newCommand(), reach = foe.radius+CFG.ball.radius, guard = side ? CFG.W-defendingX : defendingX;
      const angle = fake && fakeKind === 1 ? -.75 : shove;
      input.aimX = -sign*Math.cos(angle);
      input.aimY = Math.sin(angle);
      let kicked = false, hit = false, positioned = false, late = false, hadRead = false;
      let deadline = Infinity, readTime = 0;
      contact = actor => {
        if (actor !== foe || hit || Math.abs(b.vx) < 70) return;
        hit = true;
        positioned = Math.abs(p.x-guard) <= 64 || b.capsuleDistance(p) <= (reach+15)**2;
      };
      for (let tick=0;tick<300 && game.phase === 'play';tick++) {
        const time = tick*dt;
        input.move = time < .7 && (foe.x-b.x)*sign > reach*.42 ? -sign : 0;
        input.jump = tick === 2 && (kind === 0 || fake && fakeKind !== 1);
        const near = Math.abs(b.x-foe.x) <= reach+16 && Math.abs(b.y-foe.y) <= foe.halfSegment+reach+18;
        input.kick = !kicked && (near && (!fake || fakeKind === 1) || fake && fakeKind === 2 && tick === 1);
        if (input.kick) kicked = true;
        if (fake && fakeKind !== 1 && tick > 2) input.move = sign;
        if (game.freeze <= 0) readTime += dt;
        game.step(dt,input);
        if (bot.readTarget !== null) {
          hadRead = true;
          deadline = Math.min(deadline,readTime+bot.readDeadline);
          late ||= readTime > deadline+dt || bot.readWait > 0;
        } else {
          deadline = Infinity;
        }
      }
      return {goal:Number(game.phase === 'goal' && game.scorer !== side),hit:Number(hit),
        positioned:Number(positioned),read:Number(hadRead),late:Number(late)};
    }
    function counterCase(tier,index,replay,on,existingGame) {
      ai.anticipationEnabled = false;
      ai.shotSafetyEnabled = on;
      const side = existingGame ? 1 : index%2, offset = Math.floor(index/2);
      const game = existingGame || new Game(false,tier,seeded(731+offset*13579),tier,1-side,null,() => true);
      if (existingGame) game.withRules(() => game.kickoff(false,0));
      const {p,foe,b,sign,place,variation:v} = setup(game,side,index);
      const bot = game.bots[side];
      const x = replay ? 492 : 546+v*31;
      const keeper = replay ? 884 : 790+v*27;
      place(p,x,floor,135);
      place(b,x+22,replay ? 343 : 350+v*5,0,-18);
      place(foe,keeper);
      const input = newCommand();
      const arrive = (keeper-x)/(CFG.ball.kickImpulse+CFG.ball.carry*CFG.kick.burstSpeed);
      const jumpAt = arrive-.4+(offset%20)*.5/19;
      const block = !replay && offset%3 === 0;
      const aim = replay ? -.20 : -.32+.08*v;
      input.aimX = -sign*Math.cos(aim);
      input.aimY = Math.sin(aim);
      let shotAt = -1, touch = false, full = false, recovering = false, guardTime = null, hit = false, corner = false;
      let time = 0, kicked = false;
      contact = (actor,isKick) => {
        if (actor === p && isKick) {
          if (shotAt < 0 && b.vx*sign > 300) {
            shotAt = time;
            corner = bot.lastTouchType === 'top corner';
          }
          return;
        }
        if (actor !== foe || shotAt < 0 || touch || !isKick && b.vx*sign > 100) return;
        touch = true;
        hit = isKick;
        full = bot.mode === 'ATTACK' && bot.stick*sign >= .99;
        recovering = bot.mode === 'RECOVER';
      };
      for (let tick=0;tick<360 && game.phase === 'play';tick++) {
        time = tick*dt;
        const jumpTime = replay ? Math.max(0,jumpAt)+.09 : Math.max(0,arrive-.19)+.09;
        input.jump = tick === Math.round(jumpTime/dt) || !replay && offset%5 === 0 && tick === Math.round((jumpTime+.24)/dt);
        const dx = (foe.x-b.x)*sign, reach = foe.radius+CFG.ball.radius;
        input.move = 0;
        input.kick = !block && !kicked && shotAt >= 0 && b.vx*sign > 160 &&
          dx > -reach && dx < reach+(Math.abs(b.vx)+CFG.kick.burstSpeed)*CFG.player.kickWindup &&
          Math.abs(b.y+b.vy*CFG.player.kickWindup-foe.y-foe.vy*CFG.player.kickWindup) < foe.halfSegment+reach;
        if (input.kick) kicked = true;
        game.step(dt,input);
        if (shotAt >= 0 && guardTime === null && (p.x-(side ? CFG.W-285 : 285))*sign <= 0) guardTime = time-shotAt;
      }
      return {goal:Number(game.phase === 'goal' && game.scorer !== side),shot:Number(shotAt >= 0),corner:Number(corner),
        declined:Number(shotAt < 0),touch:Number(touch),kick:Number(hit),full:Number(full),
        recover:Number(recovering),guard:Number(guardTime !== null),guardTime:guardTime ?? 0};
    }
    function sum(cases,fn) {
      const total = {n:cases};
      for (let i=0;i<cases;i++) for (const [key,value] of Object.entries(fn(i))) total[key] = (total[key] || 0)+value;
      return total;
    }
    if (reportRow) return sum(20,i=>counterCase('Hacker',2*i+i%2,true,true));
    const result = [];
    for (const tier of tiers) {
      const count = tier === 'Rookie' ? 20 : 60;
      for (const [type,n,run] of [
        ['anticipation',count,(i,on) => anticipationCase(tier,i,false,on)],
        ['fake-out',40,(i,on) => anticipationCase(tier,i,true,on)],
        ['counter',count,(i,on) => counterCase(tier,i,false,on)],
        ...(tiers.indexOf(tier)>1 ? [['midfield replay',40,(i,on) => counterCase(tier,i,true,on)]] : [])
      ]) {
        const before = sum(n,i=>run(i,false)), after = sum(n,i=>run(i,true));
        if (tier === 'Rookie') assert.deepEqual(after,before,type+' unchanged for Rookie');
        result.push({tier,type,before,after});
      }
    }
    const streak = on => {
      const game = new Game(false,'Hacker',seeded(91239),'Hacker',0,null,() => true);
      return sum(10,i=>counterCase('Hacker',8+2*i,true,on,game));
    };
    result.push({tier:'Hacker',type:'10 consecutive',before:streak(false),after:streak(true)});
    ai.anticipationEnabled = ai.shotSafetyEnabled = true;
    const visible = actor => new Proxy(actor,{
      get(target,key) {
        assert.ok(!['aimX','aimY','kickPower','input','command','joystick','jumpBuffer'].includes(key),'Read hidden '+key);
        return Reflect.get(target,key);
      },
      set() { assert.fail('Wrote to visible opponent state'); }
    });
    for (const side of [0,1]) for (const on of [false,true]) {
      ai.shotSafetyEnabled = on;
      const game = new Game(false,'Hacker',()=>.5,'Hacker',1-side,null,()=>true);
      const {p,b,foe,place} = setup(game,side,side);
      place(p,750,floor,160);
      place(b,786,335,0,-30);
      place(foe,880);
      const bot = game.bots[side];
      bot.decide(p,b,visible(foe),false,false,false,false,false,false,false,game.orb);
      assert.equal(bot.touch,on ? 'NUDGE' : 'KICK','unsafe lob selection, side '+side);
      assert.equal(bot.touchOnTarget,!on);
    }
    function commandAfter(event,side,y,gap) {
      const game = new Game(false,'Hacker',()=>.99,'Hacker',1-side,null,()=>true);
      const {p,foe,b,sign,place} = setup(game,side,side);
      const bot = game.bots[side], output = newCommand();
      place(p,425-gap,floor,100);
      place(foe,444);
      place(b,425,y);
      const state = {players:game.players.slice(),ball:b,orb:game.orb};
      state.players[1-side] = visible(foe);
      bot.read(state,output,dt);
      assert.equal(bot.skill.reaction,0);
      if (event === 'touch') b.vx = -sign*830;
      else if (event === 'jump') place(foe,444,floor-24,0,-320);
      else if (event === 'wind-up') foe.windup = CFG.player.kickWindup;
      bot.read(state,output,dt);
      assert.ok(Math.abs(output.move) <= 1 && Math.abs(output.aimX) <= 1);
      assert.ok(!output.crossJump || output.crossJump <= CFG.player.jumpSpeed);
      return output.move;
    }
    const instant = [];
    for (const event of ['touch','jump','wind-up']) {
      let mirrored = 0;
      for (const side of [0,1]) {
        let changed = false;
        for (const y of [290,305,320,343,370]) for (const gap of [43,66,87,114]) {
          if (Math.abs(commandAfter('',side,y,gap)-commandAfter(event,side,y,gap)) > .05) changed = true;
        }
        mirrored += Number(changed);
      }
      assert.equal(mirrored,2,event+' did not change a command within one fixed step on both sides');
      instant.push(event);
    }
    return {result,instant};
  `,light);
  if (light) {
    console.log("Hacker midfield replay | "+rows.goal+"/"+rows.n+" conceded");
    assert.ok(rows.goal/rows.n <= .05,"Hacker midfield replay exceeded 5% conceded");
    return;
  }
  for (const {tier,type,before:b,after:a} of rows.result) {
    const ratio = (value,n) => n ? (100*value/n).toFixed(0)+"%" : "—";
    console.log(tier+" "+type+" | goals "+b.goal+"/"+b.n+" → "+a.goal+"/"+a.n+
      (a.positioned !== undefined ? " | in position "+ratio(b.positioned,b.n)+" → "+ratio(a.positioned,a.n)+
        " | touches "+b.hit+" → "+a.hit+" | commits "+a.read+" | late recoveries "+a.late :
        " | shots "+b.shot+" → "+a.shot+(type === "midfield replay" && tier === "Hacker" ?
          " (top corner "+b.corner+" → "+a.corner+")" : "")+" | declined "+ratio(b.declined,b.n)+" → "+ratio(a.declined,a.n)+
        " | kicks/returns "+b.kick+"/"+b.touch+" → "+a.kick+"/"+a.touch+
        " | full ATTACK at return "+b.full+" → "+a.full+" | RECOVER "+a.recover+
        " | mean guard s "+(b.guard ? (b.guardTime/b.guard).toFixed(2) : "—")+" → "+
        (a.guard ? (a.guardTime/a.guard).toFixed(2) : "—")));
  }
  console.log("Hacker visible events changed movement in one fixed step on both sides: "+rows.instant.join(", "));
  console.log("PASS visible-state access, shared command limits, and unsafe lob withheld on both sides");
}

function hackerSimulations() {
  const wallOnly = process.argv.includes("--wall-stall");
  const compareGoals = process.argv.includes("--milestone-6b-matches");
  const stallCheck = process.argv.includes("--stall-regression");
  const polish = process.argv.includes("--hacker-polish");
  const flexCheck = polish || process.argv.includes("--milestone-6c");
  const pairs = [["Legend","Hard"],["Hard","Normal"],["Normal","Rookie"],["Hacker","Legend"]];
  const tiers = ["Rookie","Normal","Hard","Legend","Hacker"];
  const styles = ["hold","jump","kick","jitter",stallCheck ? "pin" : "pauses","blocker"];
  const trials = polish ? [
    ...["Legend","fixed human proxy"].flatMap(low => [false,true].map(preferenceOff =>
      ({high:"Hacker",low,count:20,ladder:true,preferenceOff}))),
    ...["hold","kick","pin","blocker","fixed human proxy"].map(low => ({
      high:"Hacker",low,count:low === "fixed human proxy" ? 40 : 10
    }))
  ] : flexCheck ? [
    ...[false,true].map(flexOff => ({high:"Hacker",low:"Legend",count:10,ladder:true,flexOff})),
    ...["hold","kick","pin","blocker","fixed human proxy"].map(low => ({
      high:"Hacker",low,count:low === "fixed human proxy" ? 20 : 10
    }))
  ] : [
    ...pairs.map(([high,low],index) => ({high,low,count:wallOnly && index >= 2 ? 20 : 40,
      ladder:true,seedOffset:index === 3 ? 0 : 123*index})),
    ...(wallOnly || stallCheck ? [] : [{high:"Rookie",low:"hold",count:30}]),
    ...["Hard","Legend","Hacker"].flatMap(high => (wallOnly ? ["hold","blocker"] : styles)
      .map(low => ({high,low,count:low === "blocker" ? 20 : 30}))),
    ...(wallOnly ? [] : [{high:"Hacker",low:"fixed human proxy",count:40}])
  ];
  const mode = stallCheck ? "--stall-regression" : "--hacker-simulation";
  const refs = wallOnly || compareGoals || flexCheck ? [] : process.argv.slice(process.argv.indexOf(mode)+1);
  for (const ref of refs.length ? refs : [null]) {
    const result = simulationContext(ref)(String.raw`
    const {trials, tiers, fixtures, wallOnly, compareGoals, stallCheck, flexCheck, polish} = reportRow;
    const dt = CFG.step;
    const seeded = seed => () => (seed = (Math.imul(seed,1664525)+1013904223)>>>0)/2**32;
    if (stallCheck && fixtures) {
      const game = new Game(false,"Hacker",seeded(12345),"Hacker",0,null,() => true);
      const bot = game.bots[1], ball = game.ball, human = game.players[0];
      const watch = () => bot.watchStall(game,ball,human,dt);
      watch();
      watch();
      assert.ok(bot.stallTime > 0,"a loose stationary ball advances the watchdog");
      ball.x += .8*CFG.bots.stall.radius;
      ball.y += .8*CFG.bots.stall.radius;
      watch();
      assert.equal(bot.stallTime,0,"diagonal displacement leaves the watch radius");
      watch();
      human.frozen = 1;
      watch();
      assert.equal(bot.stallTime,dt,"freeze preserves the elapsed watch");
      human.frozen = 0;
      bot.showboat = true;
      const showboatTicks = Math.round(CFG.bots.stall.showboat/dt);
      for (let i=0;i<showboatTicks-1;i++) watch();
      assert.ok(bot.showboat,"showboat keeps its grace period");
      watch();
      watch();
      assert.ok(!bot.showboat,"showboat expires at the configured deadline");
    }
    if (fixtures && !flexCheck) {
      const safety = CFG.bots.shotSafetyEnabled;
      CFG.bots.shotSafetyEnabled = false;
      const setMotion = (actor,values) => {
        [actor.x,actor.y,actor.vx,actor.vy] = values;
        if (actor instanceof Player) actor.grounded = actor.y >= 350;
      };
      // Fix the starting geometry and inspect the winning candidate on each side.
      const situations = [
        ["top corner",[518.81,350,141.09,0],[531.58,352.15,-9.83,-106.04],[773.68,308.33,-113.01,196.21]],
        ["volley",[795.29,310.30,177.57,0],[826.79,305.30,-135.04,107.91],[917.33,281.36,217.1,-40.05]],
        ["pass",[390,350,0,0],[406,381,0,0],[760,340,10,0]],
        ["lob",[487.13,296.26,74.63,0],[514.55,291.26,111.42,-131.76],[687.65,299.64,20.98,189.94]],
        ["bank",[534.63,350,-52.8,0],[550.70,381,-46.77,0],[835.8,344.28,-122.15,110.14]],
        ["defensive",[260,350,0,0],[276,381,0,0],[630,340,10,0]]
      ];
      for (const [type,...positions] of situations) for (const side of [0,1]) {
        const game = new Game(true,"Hacker",() => .5,"Hacker",0,null,() => true);
        const bot = game.bots[side], p = game.players[side], b = game.ball, foe = game.players[1-side];
        for (const [i,actor] of [p,b,foe].entries()) {
          const [x,y,vx,vy] = positions[i];
          setMotion(actor,side ? [CFG.W-x,y,-vx,vy] : [x,y,vx,vy]);
        }
        bot.decide(p,b,foe,false,false,false,false,false,false,false,game.orb);
        if (type === "defensive") {
          assert.ok(bot.touchType !== "pass" && bot.touchType !== "bank");
          continue;
        }
        assert.equal(bot.touch,"KICK",type+" fixture, side "+side);
        assert.equal(bot.touchType,type,type+" fixture, side "+side);
        assert.equal(bot.touchOnTarget,type!=="pass",type+" fixture, side "+side);
      }
      CFG.bots.shotSafetyEnabled = safety;
    }
    const metrics = Object.fromEntries(tiers.map(tier => [tier,{
      matches:0, ownGoals:0, live:0, chaseTicks:0, stick:0, pursuitTicks:0, pursuitStick:0,
      jumps:0, far:0, inPlace:0
    }]));
    const types = Object.fromEntries(["normal","bank","top corner","lob","volley","pass"].map(type => [type,0]));
    const snapshot = b => ({x:b.x,y:b.y,vx:b.vx,vy:b.vy,spin:b.spin,angle:b.angle,flame:b.flame});
    let tracked, touches, flexObserver;
    const observe = (b,p,call) => {
      if (b !== tracked) return call();
      const before = snapshot(b), result = call();
      const change = Math.abs(b.vx-before.vx)+Math.abs(b.vy-before.vy);
      if (change > .1) touches.push([p.side,before,snapshot(b)]);
      if (change >= 20) flexObserver?.(p);
      return result;
    };
    const body = Physics.bodyContact, kick = Ball.prototype.kick;
    Physics.bodyContact = function(b,p,...args) {
      return b === tracked ? observe(b,p,() => body.call(this,b,p,...args)) : body.call(this,b,p,...args);
    };
    Ball.prototype.kick = function(p) {
      return this === tracked ? observe(this,p,() => kick.call(this,p)) : kick.call(this,p);
    };
    function projectedGoal(b) {
      for (let i=0;i<600;i++) {
        Physics.step(b,null,dt);
        const side = Physics.scoringSide(b);
        if (side >= 0) return side;
        if (Math.abs(b.vx) < 1 && b.y >= CFG.floor-CFG.ball.radius && b.vy >= 0) break;
      }
      return -1;
    }
    function wallCases(tier) {
      const limit = tier === "Normal" ? 8 : tier === "Rookie" ? 10 : 4;
      const rows = [], edge = 165, bar = CFG.floor-CFG.goalHeight;
      const radius = CFG.ball.radius, floor = CFG.floor-radius;
      const heights = [floor,floor-4,bar-48,bar-10,floor-18];
      const offsets = [2,4,CFG.post,CFG.post,39];
      for (const side of [0,1]) for (const held of [false,true]) for (const outside of [false,true]) {
        for (const [i,y] of heights.entries()) {
          const parity = (i+Number(held)+Number(outside))%2;
          if (tier === "Rookie" && side !== (Math.floor(i/2)+Number(held)+Number(outside))%2) continue;
          const left = side === parity, fromWall = x => left ? x : CFG.W-x;
          const game = new Game(false,tier,seeded(39503+440*i),tier,1-side,null,() => true);
          const b = game.ball, p = game.players[side], foe = game.players[1-side], bot = game.bots[side];
          const bx = CFG.goalDepth+radius+offsets[i];
          const place = (actor,x,py) => {
            actor.x = fromWall(x);
            actor.y = py;
            actor.vx = actor.vy = 0;
            if (actor !== b) actor.grounded = py >= CFG.floor-actor.radius-actor.halfSegment;
          };
          place(b,bx,y);
          const playerFloor = CFG.floor-p.radius-p.halfSegment;
          const foeFloor = CFG.floor-foe.radius-foe.halfSegment;
          place(p,outside ? Math.max(p.radius,bx-52) : bx+(held ? 80 : 50),outside && i === 2 ? playerFloor-120 : playerFloor);
          place(foe,held ? bx+foe.radius+radius : 680,held && i === 2 ? foeFloor-105 : foeFloor);
          game.phase = "play";
          const input = newCommand();
          input.move = held ? left ? -1 : 1 : 0;
          tracked = b;
          touches = [];
          let ticks = 0;
          while (ticks*dt < 10 && game.phase === "play" && Math.min(b.x,CFG.W-b.x) <= edge) {
            game.step(dt,input);
            ticks++;
            const cmd = game.commands[side];
            if (bot.stallStatus === "CLEAR" && cmd.kick) assert.ok(cmd.aimX*bot.sign >= 0);
          }
          const goal = game.phase === "goal";
          const time = ticks*dt;
          const fixture = JSON.stringify({tier,side,left,held,outside,y,time});
          assert.ok(time < limit,fixture);
          let ownGoal = false;
          if (goal && game.scorer !== side) {
            for (let j=touches.length-1;j>=0;j--) {
              const [who,before,after] = touches[j];
              if (projectedGoal(after) !== game.scorer || projectedGoal(before) === game.scorer) continue;
              ownGoal = who === side;
              break;
            }
          }
          assert.ok(!ownGoal,"own goal "+fixture);
          rows.push({time,goal,ownGoal});
        }
      }
      return [tier,rows.length,Math.max(...rows.filter(row=>!row.goal).map(row=>row.time)),
        rows.filter(row=>row.goal).length,rows.filter(row=>row.ownGoal).length];
    }
    function match({high,low,ladder,flexOff=false,preferenceOff=false,seedOffset=0},index,goalsOnly=false) {
      const side = index%2, opponent = 1-side, direction = opponent ? -1 : 1;
      const proxy = low === "fixed human proxy";
      const auto = ladder || proxy;
      const seed = 12345+13579*Math.floor(index/2)+seedOffset;
      const other = proxy ? "Hard" : ladder ? low : high;
      const game = new Game(auto,side ? other : high,seeded(seed),side ? high : other,opponent,null,() => true);
      if (goalsOnly) {
        tracked = null;
        for (let tick=0;tick<36000 && game.phase!=='result';tick++) game.step(dt);
        assert.equal(game.phase,'result');
        return game.scores[0]+game.scores[1];
      }
      const hunter = game.bots[side], ball = game.ball, human = game.players[opponent];
      if (flexOff) game.flexFlair = 0;
      if (preferenceOff) game.flexPreferenceOff = true;
      const flex = flexCheck && ladder && !flexOff && !preferenceOff ? {
        moves:Object.fromEntries(["bicycle","juggle","flick","rainbow"].map(id => [id,
          {attempts:0,completed:0,scored:0,aborted:0,fumbled:0,safe:0}])),
        danger:0, intervals:0, gap:0, flexTouches:0, normalTouches:0, flexConceded:0, normalConceded:0, flexOwn:0,
        preferred:0
      } : null;
      let lastAttempt = -Infinity, roundFlexStart = -Infinity;
      let lastFlexTouch = -Infinity, lastNormalTouch = -Infinity, credited = null;
      let attempt = null;
      const settleAttempt = conceded => {
        if (attempt && (attempt.completed || attempt.scored || attempt.followUp && !conceded)) {
          flex.moves[attempt.id].safe++;
        }
        attempt = null;
      };
      if (ladder) {
        tracked = ball;
        touches = [];
        metrics[high].matches++;
        metrics[other].matches++;
      } else tracked = null;
      flexObserver = flex && (p => {
        if (p.side !== side) {
          credited = null;
        } else if (hunter.flexMove) {
          lastFlexTouch = live;
          flex.flexTouches++;
          credited = hunter.flexMove.id;
          if (attempt && attempt.id === credited) attempt.touched = true;
        } else {
          if (attempt?.touched && credited === attempt.id && !hunter.danger &&
              hunter.flight.goal !== opponent) attempt.followUp = true;
          lastNormalTouch = live;
          flex.normalTouches++;
          credited = null;
        }
      });
      if (flex) {
        const runFlex = hunter.runFlex, endFlex = hunter.endFlex;
        hunter.runFlex = function(...args) {
          const cooldown = this.flexCooldown;
          const run = runFlex.apply(this,args);
          if (this.flexCooldown > cooldown) {
            const id = this.lastFlex.id;
            settleAttempt(false);
            attempt = {id,completed:false,scored:false,touched:false,followUp:false};
            flex.moves[id].attempts++;
            flex.preferred += Number(Boolean(this.flexPreferred));
            if (polish) assert.equal(this.flexPick.guard,null,"reachable counter at flex start");
            flex.danger += Number(this.flexDangerAtStart);
            if (Number.isFinite(lastAttempt)) {
              const gap = live-lastAttempt;
              assert.ok(gap+dt >= CFG.bots.Hacker.flex.cooldown,'flex cooldown within a round');
              flex.gap += gap;
              flex.intervals++;
            }
            lastAttempt = live;
            roundFlexStart = live;
          }
          return run;
        };
        hunter.endFlex = function(status) {
          flex.moves[this.lastFlex.id][status]++;
          if (attempt && status === "completed") attempt.completed = true;
          return endFlex.call(this,status);
        };
      }
      if (proxy) {
        const hard = game.bots[opponent];
        hard.skill = {...hard.skill,reaction:.30,aimError:hard.skill.aimError*1.25,
          anticipationEnabled:false,shotSafetyEnabled:false};
      }
      if (fixtures && ladder && hunter.hacker && index === 0) {
        const readonly = object => new Proxy(object,{set() { throw new Error("Hacker wrote game state"); }});
        const visible = Object.freeze({players:Object.freeze(game.players.map(readonly)),ball:readonly(ball),orb:readonly(game.orb),
          isBot:game.isBot.bind(game),scores:readonly(game.scores),get overtime() { return game.overtime; },
          get roundLiveTime() { return game.roundLiveTime; },get flexPreferenceOff() { return game.flexPreferenceOff; },
          get flexFlair() { return game.flexFlair; }});
        const read = hunter.read;
        hunter.read = function (_,out,step) {
          read.call(this,visible,out,step);
          assert.ok(Math.abs(out.move) <= 1 && out.facing === 0);
          assert.ok(!out.jump || out.crossJump <= CFG.player.jumpSpeed);
          assert.ok(!out.kick || out.pulled && out.aimY > -CFG.input.jumpUp && out.power <= 1);
        };
      }
      const random = seeded(seed^0x5325a), input = newCommand();
      const jumps = [0,0], takeoffX = [0,0], cooldowns = [0,0];
      let nextTap = 0, nextShift = 0, movement = 1, live = 0, longest = 0, stalled = 0, anchor = ball.x;
      let ownGoals = 0, hunterOwn = 0;
      for (let i=0;i<36000 && game.phase!=="result";i++) {
        const playing = game.phase === "play" && game.freeze <= 0;
        if (playing && auto) live += dt;
        if (playing && !auto) {
          live += dt;
          input.jump = input.kick = false;
          input.move = direction;
          if (low === "jitter" && live >= nextShift) {
            movement = random() < .3 ? 0 : random()*2-1;
            nextShift = live+.15+random()*.75;
          }
          if (low === "jitter") input.move = movement*direction;
          if (low === "pauses" && live%3 >= 2) input.move = 0;
          if (low === "pin") {
            const pad = human.radius+CFG.ball.radius;
            const target = ball.x+direction*pad;
            // Get between the ball and opponent, then keep pressing into the opponent.
            const pinning = (human.x-ball.x)*direction >= 0 && (game.players[side].x-human.x)*direction > 0;
            input.move = pinning ? direction : clamp((target-human.x)/40,-1,1);
          }
          if (low === "blocker") {
            const own = opponent ? CFG.W-CFG.goalDepth : CFG.goalDepth;
            const lane = index%4 < 2 ? 60 : 245;
            const target = own+direction*(lane+Math.sin(live*.8)*50);
            input.move = clamp((target-human.x)/40,-1,1);
          }
          if (live >= nextTap) {
            const close = Math.abs(ball.x-human.x) <= 65;
            const jump = low === "jump" || low === "jitter" && random() < .5 ||
              low === "blocker" && close && ball.y < human.y-40;
            const kick = low === "kick" || low === "jitter" && !jump || low === "blocker" && close && !jump;
            if (jump || kick) {
              releasePull(input,jump ? 0 : direction*CFG.input.pullFull,jump ? -CFG.input.pullFull : -18);
              input.move = 0;
            }
            nextTap = live+(low === "blocker" || flexCheck && low === "kick" ? .32 : 1+5*random());
          }
        }
        if (ladder && playing) for (let k=0;k<2;k++) {
          jumps[k] = game.players[k].jumps;
          cooldowns[k] = game.players[k].cooldown;
        }
        game.step(dt,auto ? null : input);
        if (!playing) continue;
        if (Math.abs(ball.x-anchor) > 15) { anchor = ball.x; stalled = 0; }
        else longest = Math.max(longest,++stalled);
        if (!ladder) {
          if (game.phase === "goal") stalled = 0;
          continue;
        }
        for (let k=0;k<2;k++) {
          const p = game.players[k], bot = game.bots[k], cmd = game.commands[k], m = metrics[bot.tier];
          const gap = Math.hypot(p.x-ball.x,p.y-ball.y);
          m.live += dt;
          if (bot.mode === "ATTACK" && gap > p.radius+CFG.ball.radius) {
            m.chaseTicks++; m.stick += Math.abs(cmd.move);
            const braking = CFG.player.braking*(p.grounded ? 1 : CFG.player.airControl);
            const stop = p.x+(bot.air ? p.vx*Math.abs(p.vx)/(2*braking) : 0);
            if (p.state === "active" && p.frozen <= 0 && Math.abs(bot.target-stop) > CFG.bots.arrival &&
                ball.capsuleDistance(p) > (p.radius+CFG.ball.radius)**2) {
              m.pursuitTicks++;
              m.pursuitStick += Math.abs(cmd.move);
            }
          }
          if (cmd.jump && p.jumps > jumps[k]) {
            m.jumps++; m.far += Number(gap > 250);
            if (jumps[k] === 0) takeoffX[k] = p.x;
            else if (Math.abs(p.x-takeoffX[k]) <= p.radius && Math.abs(p.vx) < 48) m.inPlace++;
          }
          if (bot.hacker && index < 20 && cmd.kick && p.cooldown > cooldowns[k]) types[bot.lastTouchType]++;
        }
        if (game.phase === "goal") {
          if (flex) {
            if (game.scorer === side && credited) {
              flex.moves[credited].scored++;
              if (attempt?.id === credited) attempt.scored = true;
            }
            if (game.scorer !== side) {
              if (polish) {
                flex.flexConceded += Number(lastFlexTouch > lastNormalTouch && live-lastFlexTouch <= 3);
                flex.normalConceded += Number(lastNormalTouch >= lastFlexTouch && live-lastNormalTouch <= 3);
              } else {
                flex.flexConceded += Number(live-Math.max(roundFlexStart,lastFlexTouch) <= 3);
                flex.normalConceded += Number(live-lastNormalTouch <= 3);
              }
            }
            settleAttempt(game.scorer !== side);
            lastAttempt = -Infinity;
          }
          for (let i=touches.length-1;i>=0;i--) {
            const [who,before,after] = touches[i];
            if (projectedGoal(after) !== game.scorer || projectedGoal(before) === game.scorer) continue;
            if (who !== game.scorer) {
              metrics[game.bots[who].tier].ownGoals++;
              ownGoals++;
              hunterOwn += Number(who === side);
              if (flex && who === side && live-lastFlexTouch <= 3 && lastFlexTouch > lastNormalTouch) flex.flexOwn++;
            }
            break;
          }
          credited = null;
          roundFlexStart = lastFlexTouch = lastNormalTouch = -Infinity;
          touches.length = 0;
          stalled = 0;
          anchor = ball.x;
        }
      }
      if (game.phase !== "result") {
        const bot = game.bots[side];
        const positions = [...game.players,ball].map(({x,y,vx,vy}) => [x,y,vx,vy].map(Math.round));
        assert.fail(high+" vs "+low+" timeout, seed "+seed+" side "+side+" "+
          JSON.stringify({positions,scores:game.scores,mode:bot.mode,target:bot.target,escape:bot.escape}));
      }
      if (flex) settleAttempt(false);
      if (wallOnly && high === "Legend" && low === "hold" && seed === 39503 && side === 0) {
        assert.ok(longest*dt < 10,"original Legend wall stall");
        console.log("Legend seed "+seed+" | "+game.scores.join("–")+" | "+(longest*dt).toFixed(2)+" s longest stall");
      }
      if (stallCheck && high === "Hacker" && low === "kick" && seed === 175293 && side === 1) {
        if (fixtures) assert.ok(longest*dt <= 10,"original Hacker kick-script stall");
        console.log("Hacker right, seed "+seed+" | "+(longest*dt).toFixed(2)+" s longest low movement");
      }
      return {win:Number(game.scores[side] > game.scores[opponent]),diff:game.scores[side]-game.scores[opponent],
        goals:game.scores[0]+game.scores[1],
        longest:longest*dt,ownGoals,hunterOwn,flex};
    }
    const walls = wallOnly ? tiers.map(wallCases) : [];
    const results = trials.map(trial => {
      const matches = Array.from({length:trial.count},(_,i) => match(trial,i));
      return {...trial,wins:matches.reduce((sum,m) => sum+m.win,0),flex:matches.map(m=>m.flex).filter(Boolean),
        hunterOwn:matches.reduce((sum,m)=>sum+m.hunterOwn,0)/trial.count,
        goals:matches.reduce((sum,m) => sum+m.goals,0)/trial.count,
        own:matches.reduce((sum,m) => sum+m.ownGoals,0)/trial.count,
        margin:matches.reduce((sum,m) => sum+m.diff,0)/trial.count,longest:Math.max(...matches.map(m => m.longest))};
    });
    const safetyOff = [];
    if (compareGoals) {
      CFG.bots.shotSafetyEnabled = false;
      for (const trial of trials.filter(entry => entry.ladder)) {
        let goals = 0;
        for (let index=0;index<trial.count;index++) goals += match(trial,index,true);
        safetyOff.push(goals/trial.count);
      }
    }
    return {results,metrics,types,walls,safetyOff};
    `,{trials,tiers,fixtures:!ref,wallOnly,stallCheck,compareGoals:compareGoals && !ref,flexCheck,polish});
    if (flexCheck) {
      reportFlexMatches(result,polish);
      return;
    }
    console.log(ref || "Working tree");
    for (const [tier,count,time,goals,own] of result.walls) {
      console.log(tier+" wall | "+count+" cases | "+time.toFixed(2)+" s longest exit | "+goals+" ended in goals | "+own+" own");
    }
    for (const {high,low,count,wins,margin,longest,ladder,own,goals} of result.results) {
      const record = ladder ? high+" wins "+wins+"/"+count :
        (low === "blocker" ? "human blocker" : low === "fixed human proxy" ? low : "human script")+
        " wins "+(count-wins)+" out of "+count;
      console.log(high+" vs "+low+" | "+record+" | goal diff "+margin.toFixed(2)+
        (ladder ? " | goals/match "+goals.toFixed(2) : "")+
        (wallOnly && ladder ? " | own/match "+own.toFixed(2) : "")+
        (wallOnly || stallCheck || longest >= 10 ? " | stalled "+longest.toFixed(2)+" s" : ""));
    }
    for (const [tier,m] of Object.entries(result.metrics)) if (m.matches) {
      console.log(tier+" | own "+(m.ownGoals/m.matches).toFixed(2)+" | jumps/min "+(m.jumps*60/m.live).toFixed(1)+
        " | far "+(100*m.far/m.jumps).toFixed(1)+"% | in place doubles "+m.inPlace+
        " | chase stick "+(100*m.stick/m.chaseTicks).toFixed(1)+"%"+
        " | active pursuit "+(100*m.pursuitStick/m.pursuitTicks).toFixed(1)+"%");
    }
    if (result.metrics.Hacker.matches) console.log("Hacker touches (20 matches)",JSON.stringify(result.types));
    if (result.safetyOff.length) {
      const ladder = result.results.filter(row=>row.ladder);
      const after = ladder.reduce((sum,row)=>sum+row.goals,0)/ladder.length;
      const before = result.safetyOff.reduce((sum,goals)=>sum+goals,0)/ladder.length;
      console.log("Shot safety off/on | goals/match "+before.toFixed(2)+" → "+after.toFixed(2)+
        " ("+((after/before-1)*100).toFixed(1)+"%)");
      console.log("Goals/match per pair | "+ladder.map((row,i)=>row.high+"–"+row.low+" "+
        result.safetyOff[i].toFixed(2)+" → "+row.goals.toFixed(2)).join(" | "));
    }
  }
}

function reportFlexMatches({results},polish) {
  const active = results.filter(row=>row.ladder && !row.flexOff && !row.preferenceOff);
  for (const row of active) {
    const before = results.find(other=>other.low === row.low && (other.flexOff || other.preferenceOff));
    const off = polish ? "preference off" : "flair 0";
    const sums = (...keys) => keys.map(key=>row.flex.reduce((total,m)=>total+m[key],0));
    const [gaps,seconds,danger,flexTouches,normalTouches,flexConceded,normalConceded,flexOwn] =
      sums("intervals","gap","danger","flexTouches","normalTouches","flexConceded","normalConceded","flexOwn");
    console.log("Hacker vs "+row.low+" | wins "+row.wins+"/"+row.count+" ("+off+" "+before.wins+") | own goals "+
      row.hunterOwn.toFixed(2)+"/match ("+off+" "+before.hunterOwn.toFixed(2)+", "+flexOwn+" after flexes)"+
      " | danger starts "+danger+" | mean gap "+(gaps ? (seconds/gaps).toFixed(2)+" s" : "—"));
    let attempts = 0, safe = 0;
    for (const id of Object.keys(row.flex[0].moves)) {
      const counts = ["attempts","completed","scored","aborted","fumbled","safe"].map(key=>
        row.flex.reduce((total,m)=>total+m.moves[id][key],0));
      attempts += counts[0];
      safe += counts[5];
      console.log("  "+id+" attempted/completed/scored/aborted/fumbled/safe "+counts.join("/"));
    }
    if (polish) console.log("  "+(attempts/row.count).toFixed(2)+" attempts/match | "+safe+"/"+attempts+
      " complete, goal or safe follow-up | "+sums("preferred")[0]+" preferred by showboat scoring");
    console.log("  Conceded within 3 s of "+(polish ? "last touch" : "a flex attempt, flex touch, or normal touch")+" | flex: "+flexConceded+
      " ("+flexTouches+" touches) | normal: "+
      normalConceded+" ("+normalTouches+" touches)");
    assert.equal(danger,0);
  }
  for (const row of results.filter(row=>!row.ladder)) {
    const name = row.low === "blocker" ? "Human blocker" : row.low === "fixed human proxy" ? "Fixed decent-human proxy" :
      "Human "+row.low+" script";
    console.log(name+" wins "+(row.count-row.wins)+" out of "+row.count+" | longest low-movement "+row.longest.toFixed(2)+" s");
  }
  const winRate = row => row.wins/row.count;
  const failures = [];
  for (const row of active) {
    const before = results.find(other=>other.low === row.low && (other.flexOff || other.preferenceOff));
    if (row.hunterOwn > before.hunterOwn) failures.push(row.low+" own-goal regression");
    if (polish) {
      const proxy = row.low === "fixed human proxy";
      const moves = row.flex.flatMap(match=>Object.entries(match.moves));
      const attempts = moves.reduce((sum,[,move])=>sum+move.attempts,0);
      const safe = moves.reduce((sum,[,move])=>sum+move.safe,0);
      const types = new Set(moves.filter(([,move])=>move.attempts).map(([id])=>id)).size;
      const sum = key => row.flex.reduce((total,match)=>total+match[key],0);
      if (attempts/row.count < (proxy ? 1.5 : .8)) failures.push(row.low+" attempt frequency");
      if (proxy && types < 3) failures.push(row.low+" flex variety");
      if (safe < attempts*.6) failures.push(row.low+" safe or completed fraction");
      if (winRate(row) < (proxy ? .95 : .85)) failures.push(row.low+" Hacker win target");
      if (row.hunterOwn >= .4) failures.push(row.low+" own-goal rate");
      if (sum("flexConceded")*sum("normalTouches") > sum("normalConceded")*sum("flexTouches")) {
        failures.push(row.low+" post-flex concessions");
      }
    }
  }
  for (const row of results.filter(row=>!row.ladder)) {
    const humanRate = 1-winRate(row);
    if (row.low === "fixed human proxy" ? humanRate < .03 || humanRate > .20 :
        row.low === "blocker" ? humanRate >= .05 : humanRate > 0) failures.push(row.low+" win target");
    if (["kick","pin"].includes(row.low) && row.longest > 12) failures.push(row.low+" stall target");
  }
  assert.deepEqual(failures,[],polish ? "Hacker polish targets" : "LIGHT match targets");
}

function flexFixtures() {
  const rows = simulationContext(null)(String.raw`
    const dt = CFG.step;
    const step = game => game.stepHackerFlexPreview(dt,dt);
    const make = (entry,flair=CFG.bots.Hacker.flair,mistake=0) => createHackerFlexPreview(entry,flair,mistake,false);
    const capsule = p => [p.x,p.y,p.vx,p.vy,p.radius,p.halfSegment,p.bodyScale];
    const ballState = b => [b.x,b.y,b.vx,b.vy,b.kickSpeed];
    const activePose = entry => {
      const game = make(entry), p = game.players[1];
      for (let i=0;i<140;i++) {
        step(game);
        if (p.flexPose && p.flexPoseAge >= entry.duration*.45) return game;
      }
      assert.fail(entry.id+' never reached its pose');
    };
    const rows = HACKER_FLEXES.map(entry => {
      const game = make(entry), neutral = make(entry), p = game.players[1], bot = game.bots[1];
      const n = neutral.players[1], start = capsule(p).slice(4);
      let frames = 0, current = 0, max = 0, active = false, maxSpeed = 0;
      const read = bot.read;
      bot.read = function(g,cmd,dt) {
        read.call(this,g,cmd,dt);
        assert.ok(Math.abs(cmd.move) <= 1 && cmd.crossJump <= CFG.player.jumpSpeed);
        assert.ok(!cmd.kick || cmd.pulled && cmd.power <= 1 && cmd.aimY > -CFG.input.jumpUp);
      };
      for (let i=0;i<180;i++) {
        step(game); step(neutral);
        n.flexPose = n.flexExit = null;
        assert.deepEqual(capsule(p),capsule(n),entry.id+' capsule trace');
        assert.deepEqual(ballState(game.ball),ballState(neutral.ball),entry.id+' ball contact trace');
        assert.deepEqual(capsule(p).slice(4),start,entry.id+' capsule dimensions');
        frames += Number(Boolean(p.flexPose));
        current = p.flexPose ? current+dt : 0;
        max = Math.max(current,max);
        if (p.state === 'active' && game.phase === 'play') maxSpeed = Math.max(maxSpeed,Math.abs(p.vx));
        active ||= Boolean(p.flexPose);
        if (game.phase === 'goal' || bot.flexResult === 'completed' && !p.flexPose) break;
      }
      assert.equal(bot.flexResult,'completed',entry.id);
      assert.ok(active && max <= 1.2 && !p.flexPose,entry.id+' pose duration');
      assert.ok(maxSpeed <= Math.max(CFG.kick.burstSpeed,CFG.player.speed)+1e-8,entry.id+' normal speed and kick-burst cap');
      if (entry.id === 'juggle') assert.ok(bot.flexHits >= 2 && bot.flexHits <= 5);
      const hit = activePose(entry).players[1];
      const shape = capsule(hit), pose = [...hit.pose], age = hit.flexPoseAge;
      assert.ok(hit.hit(CFG.ball.tackleSpeed+30,1));
      assert.equal(hit.flexPose,null);
      assert.equal(hit.flexExit,entry);
      assert.equal(hit.flexExitAge,age);
      assert.equal(hit.state,'ragdoll');
      assert.deepEqual([...hit.doll.points],pose,entry.id+' ragdoll starts from the current physical pose');
      assert.deepEqual(capsule(hit),shape,entry.id+' interruption does not move the capsule');
      for (let i=0;i<16;i++) hit.syncPose(dt);
      assert.equal(hit.flexExit,null);
      const cold = activePose(entry).players[1];
      cold.freezeBody(1);
      assert.equal(cold.flexPose,null);
      const off = make(entry,0), fumble = make(entry,.6,1);
      for (let i=0;i<30;i++) { step(off); step(fumble); }
      assert.equal(off.bots[1].lastFlex,null);
      assert.equal(fumble.bots[1].flexResult,'fumbled');
      assert.equal(fumble.players[1].flexPose,null);
      assert.notEqual(fumble.scorer,0);
      return [entry.name,max,frames*dt,maxSpeed,bot.flexHits];
    });
    const juggle = HACKER_FLEXES.find(entry=>entry.id === 'juggle');
    const deadline = make(juggle);
    step(deadline);
    const bot = deadline.bots[1];
    assert.ok(bot.showboat && bot.flexMove === juggle);
    const limit = CFG.bots.stall.showboat;
    bot.flexHeaderAt = bot.showboatTime = bot.flexTime = limit-2*dt;
    step(deadline);
    assert.ok(bot.showboat);
    step(deadline);
    assert.equal(bot.showboat,false);
    assert.equal(bot.flexResult,'aborted');

    // These start through the normal match planner, with no preview forcing a move.
    const setups = [
      {id:'juggle', ballX:495, gap:15, ballY:381, ballVx:60, foeX:100, foeY:361, foeVx:0, jumps:0, kicks:2, headers:2},
      {id:'flick', ballX:495, gap:15, ballY:381, lead:1, foeX:100, foeY:361, foeVx:0, jumps:0, kicks:2, headers:0},
      {id:'rainbow', ballX:500, gap:25, ballY:334, foeX:640, foeY:318, foeVx:-160, jumps:2, kicks:1, headers:0}
    ];
    for (const setup of setups) for (const side of [0,1]) {
      const sign = side ? -1 : 1, orient = x => side ? CFG.W-x : x;
      const game = new Game(false,'Hacker',()=>.5,'Hacker',1-side,null,()=>true);
      const h = game.bots[side], p = game.players[side], foe = game.players[1-side], b = game.ball;
      game.phase = 'play';
      game.scores[side] = setup.lead ?? 0;
      game.orbWait = Infinity;
      game.flexMistake = 0;
      h.flexSeed = 4243;
      p.x = orient(setup.ballX-setup.gap);
      foe.x = orient(setup.foeX); foe.y = setup.foeY; foe.vx = sign*setup.foeVx;
      foe.jumps = setup.jumps; foe.grounded = setup.jumps === 0;
      b.x = orient(setup.ballX); b.y = setup.ballY; b.vx = sign*(setup.ballVx ?? 0); b.vy = 0;
      const cmd = newCommand();
      cmd.move = setup.foeVx ? -sign : 0;
      let flexKicks = 0;
      const strike = b.kick;
      b.kick = function(actor) {
        if (actor === p && h.flexMove?.id === setup.id) flexKicks++;
        return strike.call(this,actor);
      };
      for (let tick=0;tick<180 && game.phase === 'play' && h.flexResult !== 'completed';tick++) game.step(dt,cmd);
      assert.equal(h.lastFlex?.id,setup.id);
      assert.equal(h.flexResult,'completed',setup.id+' live setup side '+side);
      assert.equal(flexKicks,setup.kicks,setup.id+' uses shared kick contacts');
      assert.equal(h.flexHits,setup.headers);
      if (setup.lead) assert.ok(h.flexPreferred,'leading Hacker prefers its first-touch opener');
    }

    const touched = new Set();
    let watching, stealer;
    const kick = Ball.prototype.kick, bodyContact = Physics.bodyContact;
    Ball.prototype.kick = function(p) {
      if (this === watching && p === stealer) touched.add('kick');
      return kick.call(this,p);
    };
    Physics.bodyContact = function(b,p,...args) {
      const result = bodyContact.call(this,b,p,...args);
      if (b === watching && p === stealer && result >= 20) touched.add('body');
      return result;
    };
    let opportunities = 0, steals = 0;
    // Approach from in front while landing from a previous jump. Count only sequences Hacker accepted.
    for (const distance of [225,250,275,300]) for (const height of [160,185,215,240]) {
      for (const vy of [-145,0]) for (const jumpAt of [0,64,76,88]) {
      const game = make(juggle), h = game.bots[1], [foe,p] = game.players, b = game.ball;
      foe.x = p.x-distance;
      foe.y = height;
      foe.vy = vy;
      foe.grounded = false;
      foe.jumps = 1;
      const cmd = newCommand();
      watching = b;
      stealer = foe;
      touched.clear();
      let started = false;
      for (let tick=0;tick<150 && game.phase === 'play';tick++) {
        if (started) {
          cmd.move = clamp((b.x+b.vx*.10-foe.x)/27,-1,1);
          cmd.jump = tick === jumpAt;
          cmd.kick = false;
          if (tick%5 === 0 && !cmd.jump && b.capsuleDistance(foe) < (foe.radius+CFG.ball.radius+20)**2) {
            releasePull(cmd,CFG.input.pullFull,-25);
          }
        }
        game.step(dt,cmd);
        started ||= h.lastFlex === juggle;
        if (!started && tick > 8 || h.flexResult === 'completed' || touched.size) break;
      }
      if (started) { opportunities++; steals += Number(touched.size>0); }
      }
    }
    assert.ok(opportunities && steals,'opponent never took the ball from an interrupted juggle');
    return {rows,limit,steals,opportunities};
  `);
  for (const [name,time,total,speed,hits] of rows.rows) {
    console.log(name+" | restored "+time.toFixed(2)+" s | "+total.toFixed(2)+" s total pose | "+speed.toFixed(0)+
      " px/s peak incl. shared burst | hitboxes, hit and freeze passed"+(hits ? " | "+hits+" headers" : ""));
  }
  console.log("Showboat expired at "+rows.limit+" s | scripted juggle steals "+rows.steals+"/"+rows.opportunities+
    " ("+(100*rows.steals/rows.opportunities).toFixed(0)+"%)");
}

function flexTierReplay() {
  const run = ref => simulationContext(ref)(String.raw`
    const seeded = seed => () => (seed = (Math.imul(seed,1664525)+1013904223)>>>0)/2**32;
    const apply = (hash,value) => Math.imul(hash^Math.round(value*1e5),16777619)>>>0;
    return [["Hard","Normal"],["Legend","Hard"]].map(([a,b]) => {
      const replays = [];
      for (const [left,right] of [[a,b],[b,a]]) for (const seed of [12345,25924]) {
        const game = new Game(true,left,seeded(seed),right);
        let hash = 2166136261;
        for (let tick=0;tick<36000 && game.phase !== "result";tick++) {
          game.step(CFG.step);
          for (const actor of [game.ball,...game.players]) {
            hash = apply(apply(apply(apply(hash,actor.x),actor.y),actor.vx),actor.vy);
          }
          hash = apply(apply(hash,game.scores[0]),game.scores[1]);
        }
        assert.equal(game.phase,"result");
        replays.push([game.scores.join("–"),hash]);
      }
      return [a,b,replays];
    });
  `);
  const current = run(), baseline = run("55d5c31");
  assert.deepEqual(current,baseline,"non-Hacker full seeded physics replays");
  for (const [a,b,scores] of current) console.log(a+" vs "+b+" | four exact baseline traces | "+
    scores.map(([score])=>score).join(", "));
}

function dribbleChecks(refs) {
  for (const ref of refs.length ? refs : [null]) {
    const rows = simulationContext(ref)(`
      const rows = [];
      const dt = CFG.step;
      const modes = ['vs Bot'];
      const probe = new Game(false,'Normal',() => .5);
      if ('twoPlayers' in probe) modes.push('2 Players');
      if (probe.setTraining) modes.push('Training');
      function dribble(mode,modifier,scorer,speed,height) {
        const seed = () => .5;
        const dir = scorer === 0 ? 1 : -1;
        const side = mode === 'Training' ? 0 : scorer;
        const game = new Game(false,'Normal',seed,'Normal',side,modifier);
        game.twoPlayers = mode === '2 Players';
        if (mode === 'Training') {
          game.setTraining(true);
          game.resetTrainingBall();
        }
        if (mode === 'vs Bot') game.dev = {...game.dev,botOff:true};
        while (game.phase === 'countdown') game.step(dt);
        const player = game.players[side], opponent = game.players[1-side], ball = game.ball;
        const hold = Object.assign(newCommand(),{move:dir});
        const underRules = fn => game.withRules ? game.withRules(fn) : fn();
        const {W,goalDepth,floor,ball:{radius,bodyPushSpeed},player:{speed:runSpeed}} =
          underRules(() => CFG);
        const base = floor-radius;
        const start = goalDepth+44;
        ball.x = dir < 0 ? start : W-start;
        ball.y = base-height;
        ball.vx = dir*speed*bodyPushSpeed;
        ball.vy = ball.spin = 0;
        player.x = ball.x-dir*(player.radius+radius+4);
        player.vx = dir*speed*runSpeed;
        if (opponent) opponent.x = W/2;
        const rivalInput = game.twoPlayers && side === 1;
        let retreat = 0, travel = 0, rise = 0, slowed = false;
        for (let tick=0; tick<240; tick++) {
          const {x,y} = ball;
          const playerX = player.x, vx = player.vx;
          try { game.step(dt,rivalInput ? null : hold,dt,rivalInput ? hold : null); }
          catch (error) { return error; }
          if (!Number.isFinite(ball.x+ball.y+ball.vx+ball.vy)) return 'nonfinite ball';
          if (ball.kickSpeed > 0) return 'unexpected kick';
          retreat = Math.max(retreat,(x-ball.x)*dir);
          travel = Math.max(travel,Math.hypot(ball.x-x,ball.y-y));
          rise = Math.max(rise,base-ball.y);
          if (vx*dir >= runSpeed-1e-9 && playerX > player.radius+runSpeed*dt &&
              playerX < W-player.radius-runSpeed*dt) slowed ||= (player.x-playerX)*dir < runSpeed*dt-1e-9;
          if (game.phase === 'goal') {
            const gap = scorer === 0 ? W-ball.x : ball.x;
            if (game.scorer !== scorer || gap+radius >= goalDepth ||
                game.scores[scorer] !== (mode === 'Training' ? 0 : 1)) return 'incorrect goal';
            if (travel > 8 || retreat > 1 || (!height && rise > radius*.5) || slowed) {
              return 'scored with bad approach: travel '+travel.toFixed(1)+', retreat '+retreat.toFixed(1)+
                ', rise '+rise.toFixed(1)+', player slowed '+slowed;
            }
            return 'scored';
          }
        }
        const edge = dir < 0 ? ball.x : W-ball.x;
        return 'no goal: ball '+edge.toFixed(1)+', backstep '+retreat.toFixed(1)+
          ', max travel '+travel.toFixed(1)+' px';
      }
      for (const modifier of [null,...(CFG.twists?.entries.map(entry => entry.id) ?? [])]) {
        for (const mode of modes) {
          const row = {modifier:modifier ?? 'Classic',mode,passed:0,missed:0,failed:0,crashed:0,examples:{}};
          for (const scorer of [0,1]) {
            for (const speed of [0,.55,1]) {
              for (const height of [0,4,18]) {
                const outcome = dribble(mode,modifier,scorer,speed,height);
                if (outcome === 'scored') row.passed++;
                else {
                  const type = outcome instanceof Error ? 'crashed' : outcome.startsWith('no goal:') ? 'missed' : 'failed';
                  row[type]++;
                  row.examples[type] ??= (scorer === 0 ? 'right' : 'left')+' goal, speed '+speed+
                    ', '+height+' px above floor rest: '+outcome;
                }
              }
            }
          }
          rows.push(row);
        }
      }
      return rows;
    `);
    console.log(ref ?? "Working tree");
    for (const {modifier,mode,passed,missed,failed,crashed,examples} of rows) {
      console.log(`  ${modifier} / ${mode} | ${passed} clean goals, ${missed} missed, ${failed} other failures, ${crashed} crashed`);
      for (const example of Object.values(examples)) console.log("    " + example);
    }
    if (!ref) {
      assert.equal(rows.length,3*(1+twists.length),"Missing dribble test coverage");
      assert.ok(rows.every(row => row.passed === 18),"Dribble regression");
    }
  }
}

function twistSimulations() {
  const simulate = simulationContext();
  const ref = process.env.BASELINE_REF || "7a077df";
  const baseline = simulationContext(ref);
  const seed = `seed => () => ((seed = (Math.imul(seed,1664525)+1013904223)>>>0)/2**32)`;
  const sampleClassic = `() => {
    const bots = BASE_CFG.bots;
    const anticipation = bots.anticipationEnabled, safety = bots.shotSafetyEnabled;
    if (anticipation !== undefined) bots.anticipationEnabled = bots.shotSafetyEnabled = false;
    const game = new Game(true,'Normal',(${seed})(12345));
    const samples = [];
    let tick = 0;
    while (game.phase !== 'result' && tick < 36000) {
      game.step(CFG.step);
      if (++tick % 120 === 0 || game.phase === 'result') {
        const b = game.ball;
        samples.push([game.phase,game.remaining,...game.scores,b.x,b.y,b.vx,b.vy,b.spin,
          ...game.players.flatMap(p => [p.x,p.y,p.vx,p.vy,...p.pose])]);
      }
    }
    if (anticipation !== undefined) {
      bots.anticipationEnabled = anticipation;
      bots.shotSafetyEnabled = safety;
    }
    return JSON.stringify(samples);
  }`;
  const previous = baseline(`return (${sampleClassic})()`);
  const reportRow = row => console.log(`${row.name} | ${row.own.toFixed(1)} own/match | ${row.goals.toFixed(1)} goals/match | `+
    `${row.seconds.toFixed(1)} s | ${row.hardWins}/10 hold wins | ${row.stalls} stalls, ${row.timeouts} timeouts, ${row.extreme} score outliers`);
  simulate(`
    const rng = ${seed};
    const sampleClassic = ${sampleClassic};
    const baseline = JSON.stringify(CFG), dt = CFG.step;
    const originalBody = Physics.bodyContact, originalKick = Ball.prototype.kick;
    let tracked, touches;
    const snapshot = b => ({x:b.x,y:b.y,vx:b.vx,vy:b.vy,spin:b.spin,angle:b.angle,flame:b.flame});
    const contact = (b,p,call) => {
      if (b !== tracked) return call();
      const before = snapshot(b), result = call();
      if (Math.hypot(b.vx-before.vx,b.vy-before.vy) > .1) touches.push([p.side,before,snapshot(b)]);
      return result;
    };
    Physics.bodyContact = function(b,p,...args) {
      if (b !== tracked) return originalBody.call(this,b,p,...args);
      return contact(b,p,() => originalBody.call(this,b,p,...args));
    };
    Ball.prototype.kick = function(p) {
      if (this !== tracked) return originalKick.call(this,p);
      return contact(this,p,() => originalKick.call(this,p));
    };
    const projectedGoal = b => {
      for (let i=0;i<600;i++) {
        Physics.step(b,null,dt);
        const side = Physics.scoringSide(b);
        if (side >= 0) return side;
        if (Math.abs(b.vx) < 1 && b.y >= CFG.floor-CFG.ball.radius && b.vy >= 0) break;
      }
      return -1;
    };
    const hold = newCommand();
    hold.move = 1;
    function match(id, index, auto) {
      const tier = auto ? 'Normal' : 'Hard';
      const game = new Game(auto,tier,rng(12345+13579*index),tier,0,id);
      tracked = auto ? game.ball : null;
      touches = [];
      let ticks = 0, own = 0, stuck = 0, anchor = game.ball.x, stalls = 0;
      while (game.phase !== 'result' && ticks < 36000) {
        const play = game.phase === 'play';
        const x = game.ball.x, y = game.ball.y;
        game.step(dt,auto ? null : hold);
        ticks++;
        if (play) {
          const b = game.ball;
          assert.ok(Number.isFinite(b.x+b.y+b.vx+b.vy),id+' nonfinite ball');
          assert.ok(Math.hypot(b.x-x,b.y-y) < 32,id+' ball teleport');
          if (Math.abs(b.x-anchor) > 15) { anchor = b.x; stuck = 0; }
          else if (++stuck === 1200) stalls++;
          if (game.phase === 'goal' && auto) {
            game.withRules(() => {
              for (let i=touches.length-1;i>=0;i--) {
                const [side,before,after] = touches[i];
                if (projectedGoal(after) !== game.scorer || projectedGoal(before) === game.scorer) continue;
                own += Number(side !== game.scorer);
                break;
              }
            });
            touches.length = 0;
          }
        } else { anchor = game.ball.x; stuck = 0; }
      }
      assert.equal(JSON.stringify(CFG),baseline,id+' finish');
      return {ticks, own, stalls, goals:game.scores[0]+game.scores[1], finished:game.phase==='result',
        humanWin:!auto && game.phase==='result' && game.scores[0]>game.scores[1]};
    }
    function contacts(id) {
      tracked = null;
      const game = new Game(false,null,rng(12345),null,0,id);
      game.withRules(() => {
        const b = game.ball, [a,c] = game.players, r = CFG.ball.radius, base = CFG.floor-r;
        const set = (x,y,vx=0,vy=0) => { b.reset(0); Object.assign(b,{x,y,vx,vy}); };
        const prepare = (player,x) => {
          player.reset();
          if (CFG.powers.permanentGiant) player.clearPowers(true);
          player.x = x;
        };
        const step = (players,moveA=0,moveB=0) => {
          const x = b.x, y = b.y;
          b.contacts.capture(players);
          a.step(moveA ? hold : newCommand(),dt);
          if (players.length === 2) c.step(Object.assign(newCommand(),{move:moveB}),dt);
          if (players.length === 2) Physics.players(a,c,moveA,moveB,dt);
          Physics.step(b,players,dt);
          assert.ok(Math.hypot(b.x-x,b.y-y) < 32,id+' contact teleport');
        };
        prepare(a,160);
        set(430,base);
        let rise = 0, contacted = false;
        for (let i=0;i<105;i++) {
          const x = a.x;
          step([a],1);
          rise = Math.max(rise,base-b.y);
          if (b.bodyPushWait > 0) {
            contacted = true;
            assert.ok(Math.abs(a.x-x-CFG.player.speed*dt) < 1e-9,id+' walk slowed');
          }
        }
        assert.ok(contacted && rise < r*.5,id+' ground contact');
        prepare(a,500-a.radius-r-2);
        prepare(c,500+c.radius+r+2);
        set(500,base);
        let released = false;
        for (let i=0;i<100;i++) {
          step(game.players,1,-1);
          if (b.contacts.released && Math.hypot(b.vx,b.vy) > 30) released = true;
        }
        assert.ok(released,id+' pinch release');
        prepare(a,500);
        set(500,base);
        Object.assign(a,{y:base-a.halfSegment-a.radius-r+3,vy:300,grounded:false});
        released = false;
        for (let i=0;i<60;i++) {
          step([a]);
          released ||= b.contacts.released === 1 && Math.abs(b.vx) > 30;
        }
        assert.ok(released,id+' solo floor pinch release');
        prepare(a,400);
        const head = a.y-a.halfSegment-a.radius;
        set(a.x,head-r-50,0,70);
        let rebounded = false;
        for (let i=0;i<65;i++) { step([a]); rebounded ||= b.vy < -35; }
        assert.ok(rebounded && b.y < head,id+' head drop');
        prepare(a,300);
        prepare(c,415);
        set(a.x+a.radius+r-.01,a.y);
        Object.assign(a,{strike:true,follow:.2,kickPower:1,aimX:1,aimY:0});
        step(game.players);
        assert.ok(b.kickSpeed > 600,id+' full-power kick');
        for (let i=0;i<16;i++) { step(game.players); assert.ok(b.x < c.x,id+' tunnel through second body'); }
        const contactX = CFG.goalDepth+CFG.post+r, top = CFG.floor-CFG.goalHeight;
        for (const y of [top-40,top+3]) {
          set(contactX+8,y,-950,0);
          for (let i=0;i<8;i++) Physics.step(b,null,dt);
          assert.ok(b.vx > 0 && Physics.ballFits(b.x,b.y),id+' wall or rounded post');
        }
        set(contactX+18,base,-950,0);
        let scored = false;
        for (let i=0;i<25;i++) {
          Physics.step(b,null,dt);
          if (Physics.scoringSide(b) === 1) { scored = true; break; }
        }
        assert.ok(scored,id+' through goal mouth');
        if (id === 'lowGravity') {
          set(CFG.W/2,base,0,-5000);
          let ticks = 0;
          do { Physics.step(b,null,dt); } while (++ticks <= 600 && b.bounceSpeed < CFG.ball.settle);
          assert.ok(ticks <= 600,id+' five-second return');
        }
      });
      assert.equal(JSON.stringify(CFG),baseline,id+' contact reset');
    }
    for (const {id,name} of CFG.twists.entries) {
      contacts(id);
      const normal = [], hard = [];
      for (let i=0;i<10;i++) { normal.push(match(id,i,true)); hard.push(match(id,i,false)); }
      const average = (items,value) => items.reduce((total,item) => total+value(item),0)/items.length;
      const twist = new Game(false,null,rng(12345),null,0,id);
      const actual = JSON.parse(twist.withRules(sampleClassic));
      const previous = JSON.parse(${JSON.stringify(previous)});
      const difference = actual.findIndex((sample,i) => JSON.stringify(sample) !== JSON.stringify(previous[i]));
      assert.ok(difference < 0 && actual.length === previous.length,id+' Classic replay drift at sample '+difference);
      reportRow({name,own:average(normal,m=>m.own),goals:average(normal,m=>m.goals),
        seconds:average(normal,m=>m.ticks*dt),hardWins:hard.filter(m=>m.humanWin).length,
        stalls:[...normal,...hard].reduce((sum,m)=>sum+m.stalls,0),
        timeouts:[...normal,...hard].filter(m=>!m.finished).length,
        extreme:normal.filter(m=>m.goals === 0 || m.goals > 12).length});
    }`,reportRow);
  console.log("PASS all eight ball-contact setups and exact seeded Classic replay against "+ref+" with both bot switches off");
}

if (process.argv.includes("--kickoffs")) {
  kickoffChecks();
  process.exit(0);
}
if (process.argv.includes("--dribble")) {
  dribbleChecks(process.argv.slice(process.argv.indexOf("--dribble")+1));
  process.exit(0);
}
if (process.argv.includes("--milestone-6b") || process.argv.includes("--flex-midfield")) {
  milestone6bFixtures(process.argv.includes("--flex-midfield"));
  process.exit(0);
}
if (process.argv.includes("--flex-fixtures")) {
  flexFixtures();
  process.exit(0);
}
if (process.argv.includes("--flex-tier-replay")) {
  flexTierReplay();
  process.exit(0);
}
if (process.argv.some(arg => ["--hacker-simulation","--wall-stall","--milestone-6b-matches","--stall-regression","--milestone-6c","--hacker-polish"].includes(arg))) {
  hackerSimulations();
  process.exit(0);
}
if (process.argv.includes("--simulation")) {
  twistSimulations();
  process.exit(0);
}
const {chromium} = require(process.env.PLAYWRIGHT_MODULE || "playwright");
const throttleOnly = process.argv.includes("--throttle");
const weatherOnly = process.argv.includes("--weather") || process.argv.includes("--weather-throttle");
const polishOnly = process.argv.includes("--final-polish");
const hackerUiOnly = process.argv.includes("--hacker-ui");
const flexUiOnly = process.argv.includes("--flex-ui");
const hackerThrottleOnly = ["--hacker-throttle","--milestone-6b-throttle","--milestone-6c-throttle","--final-polish-throttle"]
  .some(flag=>process.argv.includes(flag));
if (throttleOnly) assert.ok(process.env.BASELINE_URL,"Set BASELINE_URL to the previous build");
const browser = await chromium.launch({executablePath: process.env.CHROMIUM_PATH || undefined,args:["--disable-logging"]});
if (process.env.SMOKE_LOCAL_FILES === "1") {
  const origin = new URL(url).origin;
  for (const method of ["newPage","newContext"]) {
    const open = browser[method].bind(browser);
    browser[method] = async options => {
      const surface = await open(options);
      await surface.route(request => request.origin === origin,route => {
      const {pathname} = new URL(route.request().url());
      if (pathname === "/favicon.ico") return route.fulfill({status:204});
      if (!/^\/(?:index\.html|style\.css|js\/[a-z]+\.js)?$/.test(pathname)) return route.fulfill({status:404});
      return route.fulfill({path:pathname.slice(1) || "index.html",headers:{"Cache-Control":"no-store"}});
      });
      return surface;
    };
  }
}
try {
  if (polishOnly) await finalPolishChecks(browser);
  if (weatherOnly) await weatherChecks(browser,process.argv.includes("--weather-throttle"));
  if (!polishOnly && !weatherOnly && !throttleOnly && !hackerUiOnly && !hackerThrottleOnly && !flexUiOnly) {
    await calendarChecks(browser);
    await migrationChecks(browser);
    await smallPortrait(browser);
    await desktopTwists(browser);
    await matchChecks(browser);
    await twistSaveAndRestore(browser);
    for (const [width, height] of [[844, 390], [390, 844]]) await smoke(browser, width, height);
  }
  if (!polishOnly && !weatherOnly && !throttleOnly && !hackerThrottleOnly && !flexUiOnly) {
    for (const [width,height] of [[844,390],[390,844],[320,568]]) await hackerUnlockChecks(browser,width,height);
  }
  if (!polishOnly && !weatherOnly && (flexUiOnly || !throttleOnly && !hackerThrottleOnly && !hackerUiOnly)) await flexPreviewChecks(browser,flexUiOnly);
  if (hackerThrottleOnly) await hackerFrameCheck(browser);
  if (process.env.BASELINE_URL) await throttleCheck(browser,process.env.BASELINE_URL);
} finally {
  await browser.close();
}
