# Ragdoll Kick developer notes

- [Match and physics](#match-and-physics)
- [Ball contact](#ball-contact)
- [Bot](#bot)
- [Goal explosions](#goal-explosions)
- [Shop and cosmetics](#shop-and-cosmetics)
- [Themes](#themes)
- [2 Players and Training](#2-players-and-training)
- [Daily and progression](#daily-and-progression)
- [Twists](#twists)
- [Developer panel and dev server](#developer-panel-and-dev-server)
- [Testing](#testing)

## Match and physics

Classic competitive matches run for 60 seconds of live play, with sudden death on a tie. The human attacks right by default. A second upward release after takeoff air-jumps. Pause with P, Escape or the HUD button.

`js/main.js` owns `BASE_CFG`, startup and the fixed-step accumulator. `js/game.js` owns phases and scoring. `js/physics.js` and `js/ball.js` handle ball contacts, arena collisions and kicks. `js/player.js` drives the active pose and recovery, and `js/ragdoll.js` integrates the Verlet joints. `js/bot.js` produces delayed commands for either side. `js/input.js` maps browser controls to the pitch. `js/fx.js` renders the world, and `js/ui.js` handles navigation, the HUD, Pause and Results. `style.css` implements the flat HUD and controls, both orientations and reduced-motion transitions.

Open the local HTTP address to reach the main menu. Play → Classic → vs Bot opens four difficulty cards. Selecting one starts the countdown and saves that tier. Settings opens from the main menu, in-match gear or Pause. Competitive Pause offers Resume, Restart, Quit to Menu, an FPS toggle and fullscreen where supported. Results offer Rematch, Change Level in vs Bot, and Menu. Restart and Rematch keep the tier. The menu backdrop has idle poses, a bouncing ball and drifting clouds tuned in `CFG.menu`.

Tune release sensitivity with `CFG.input.pullDeadZone` and `pullFull`, kick strength with `CFG.ball.kickImpulse` and `CFG.kick.minPower`, and burst speed with `CFG.kick.burstSpeed`.

`CFG.shove` controls sustained ground contact for both players. Strong initial impacts still use the tackle rules. During sustained pressure, the pushed player resists excess horizontal speed. After about 0.4 seconds the players separate and the pushed player braces briefly.

`CFG.pose.landingSpeed` sets the minimum downward speed for landing squash at the pitch floor.

The arena has an open roof and solid side walls and crossbars. Players and ball can rise out of frame. A fading arrow at the top tracks the high ball. `CFG.ball.maxUpSpeed` caps upward speed for shots (including Rocket Kick) and rebounds.

In Classic, `CFG.powers.firstSpawnDelay` sets the first orb at about six seconds of live match play. `spawnMin` and `spawnMax` set an 8–14 second wait scheduled on spawn. One orb can appear at a time in the middle half of the pitch, clear of both players. The spawn timer and the orb's remaining `orbLife` carry across goals and pause during celebrations, countdowns and pauses. A shrinking ring marks expiring orbs. Both sides can collect Giant, Rocket Kick and Freeze. Goals and kickoffs clear collected effects, with permanent Giant remaining active in Giant Match. Results and match restarts also clear the field orb. Rocket Kick is spent on the next kick that connects with the ball.

`js/audio.js` synthesizes sounds after the first gesture. `js/save.js` persists volume, mute, vibration, joystick side and joystick size (50%–150%) in the profile.

## Ball contact

Passive capsule contact moves the ball and leaves player motion and pose alone. A ball in `CFG.ball.groundContactHeight` next to the grounded lower capsule separates horizontally. `groundNudgeLift` caps lift added to a floor nudge. Aerial contacts use the capsule surface, so falling balls can bounce off the head. The body-push speed, repeat cap and goal-area taper still govern nudges. Player tackles and sustained shoves use their separate player contact resolver.

Tune `CFG.ball.bodyPushSpeed` for a running nudge, `bodyPushInterval` and `repeatPushScale` for repeated nudges, and `playerBounce` for passive rebounds. These rules apply on both sides. The goal-area taper reduces added body propulsion. `runningBounce` absorbs most of the rebound when a player runs into an incoming shot. Kicks still use the full kick calculation.

Live ball motion sweeps against the moving capsules in the current mode and the nearby arena. Contact correction shares one budget from `CFG.pinch.correctionStep` and `correctionRate`. Opposing contacts, including a capsule against the arena, can hold and squash the ball, then release it along an open path at a capped speed. `holdTime`, `pressure`, `impactSpeed`, `grace` and `headClearance` control the release. The dev hitbox outline turns orange while held and cyan during release grace.

Bounded horizontal contact correction can dribble the ball through an open goal mouth while the body impulse still tapers near goal. Release probes use the capsules present in the mode. See [Testing](#testing) for the contact and dribble regressions.

## Bot

`CFG.difficulty` defaults to Normal for the `Game` constructor and bot-vs-bot URLs. The regular vs Bot menu uses the selected tier. Open `?bots=1&difficulty=Normal` for a symmetric match or `?bots=1&left=Normal&right=Hard` to set each side. Supported tiers are Rookie, Normal, Hard, Legend and Hacker. Hacker requires an unlocked profile on both the menu and URL paths. The legacy `Easy` alias still maps to Rookie in `Bot`.

ATTACK runs to an interception for short touches and forward shots. GET_BEHIND sets up on the near side and checks clearance through the landing. DEFEND covers the goal side during a charge and intercepts predicted shots. RECOVER guards against a return after a long release the opponent can reach. The bot picks a target every `reaction` seconds and steers between decisions. It uses full stick outside the arrival zone, then scales the movement command by the tier's `speed`. Kicks use the shared pull release. `CFG.bots.jumpWait` sets a 0.6-second jump cooldown and a second jump requires a reachable aerial interception.

Tune `CFG.bots.<tier>` in js/main.js. `reaction` and `horizon` are in seconds, `landingNoise` is in pixels and `aimError` is in radians. `speed` is the movement multiplier, `aggression` extends the aimed shot range, and `mistake` is the probability of delaying an attacking kick attempt. An attacking bot can jump when an opponent pins it away from the ball.

In Classic, Hard reads farther ahead and uses a shorter proactive charge window and shorter full-power shooting range. Normal and Rookie retain their previous tuning. Hard, Legend and Hacker require a nearby ball for routine aerial takeoffs and lateral travel for a second jump. The anti-block routine can hop a player blocking the route to the ball. `CFG.bots.twistTiers` supplies the established settings under modifier physics.

Bots predict high-ball landings with the arena collision rules and cover the goal side while the ball is far away.

Tune `CFG.bots.chargeRange`, `chargeSpeed`, `keeperRange`, `guardGap` and `clearAngle` for defending. A bot brakes and shields when the opponent is close and in front. A bot that collides while both players are tumbling starts recovery after at most `CFG.bots.tumbleCollisionRecovery` seconds.

GET_BEHIND commits to a launch point `CFG.bots.crossLaunchGap` from the ball and uses full stick on the approach. The bot jumps early or retreats when the ball closes inside its safety gap. It checks the jump against the predicted ball path, uses a higher arc when the opponent is close, and switches to ATTACK on landing past the ball. The bot can run under a high ball with enough overhead clearance.

In Classic, a launch or landing that runs out of room sends the bot toward a clearance. A crossing that stays airborne beyond its planned landing plus `crossLandingGrace` also falls back to a clearance. In the original Legend hold replay (seed `39503`, bot on the left), the human kept Legend off the floor at the landing and the crossing held the same target for 39.7 seconds.

`CFG.bots.stall` watches net displacement in both axes within a 24 px radius. It triggers after 10 s for Rookie, 7 s for Normal and 4 s for Hard, Legend and Hacker. A progressing human dribble resets the watch. Countdowns, pauses, freezes and celebrations do not advance it. A blocked bot can use its usual jump over the opponent before attempting a forward or steep clearance. Clearance shots still check the predicted path for own-goal risk.

The guard deadline ranges from 3 to 4 s by tier. The bot steps up when the ball is loose and the existing reach forecast finds no counter or ball path into its own goal. Active post-shot recovery keeps priority while it covers a return. The `showboat` flag pauses stall enforcement during an intentional Juggle and expires after eight live seconds. `?debug=1` shows stall displacement, the watch and guard deadlines, remaining recovery and clearance time, and the showboat and mercy timers.

Run `node tools/ui-smoke.mjs --wall-stall` for wall and corner fixtures and the original Legend replay. Run `node tools/ui-smoke.mjs --stall-regression` for the tier ladder, fixed human proxy and scripted hold, jump, kick, jitter, pin and blocker matches. Append `accc1f7` to replay the tuning baseline. Both runs report the same 15 px horizontal test metric for comparison. On that baseline, the kick script pinned right-side Hacker in seed `175293` for 31.44 s while the ball rested near (708, 381). Hacker stayed mostly in DEFEND and its grounded clearance could not get past the blocker. The slip count was unchanged during the stall. The fixed build's longest stretch in that replay is 1.87 s.

An opponent within `crossOpponentRange` and a ball rolling goalward faster than `crossPushSpeed` trigger a steep clearance. A bot on the goal side within `crossKeeperRange` keeps goal-side positioning and clears when in reach. From the field side it can sprint into a steep clearance after checking the trajectory against the arena. The angle for a clearance from the goal side is `steepClearAngle`.

The bot tracks progress near an opponent and pressure from sustained contact. Its tier's `blockTime` controls how quickly it commits to a jump, lob, shielding retreat or keeper position. `escapeCommit` and `escapeCooldown` govern how long the bot follows its chosen action and how soon it can choose again. `chargeLead` sets how early it can contest an opponent's charge in its own half. Rookie skips proactive defense. Short shots aim below the crossbar at `closeAimHeight` to reduce rebounds downfield. `?debug=1` shows BLOCKED and the current escape.

`js/bot.js` forecasts the ball at each tier's `reaction` interval using the same arena collisions and scoring geometry as the match. The scratch buffers hold the horizon state, the first floor landing, the predicted scorer and the path used to choose an interception. The wrong-side jump checks that same path through landing. Tune per-tier `horizon`, `landingNoise` and `kicks`, and shared `forecastStride` and `maxForecastBounces` in `CFG.bots`.

The bot evaluates passive capsule contact, leaving the ball and candidate pull releases. The score rewards opponent-goal paths and forward space and penalizes own-goal paths and contested balls in the defending half. Kick forecasts include a short projection of the kicker's capsule to catch rebounds off its own body. Release timing still uses the live ball and cooldown. Use `?debug=1` to see the sampled flight as dots and the selected touch at its estimated contact point.

Hacker checks up to 13 Classic pull candidates per shot scan with reused forecast buffers. It gives extra weight to unblocked scoring banks and passes that stay clear of the defender and leave Hacker first to the follow-up. Those choices require space away from its own goal. It refines corner aim near the goal mouth, uses the opponent's projected position to score lobs and open shots, and predicts airborne contacts for volleys. The Classic attack stick stays at full strength until the intercept's arrival zone. Under threat it favors clearances and checks its defensive route before chasing an orb. `CFG.bots.Hacker.mercy` controls delayed reads or releases and occasional selection of a safe runner-up. Classic Hacker allows at most two slips while the ball remains within the stall radius of the first slip. Delayed reads and releases share a 0.42 s deadline, followed by a normal planning tick. The bot overlay shows the selected touch type, slip count and last slip for the current round.

In Classic, `reaction:0` gives Hacker live target selection, steering, releases and recovery every 1/120 s physics step. `CFG.bots.opponentRead.instantRefresh` controls when it refreshes the heavy ball and candidate forecasts. The release planner keeps enough lead to use the shared wind-up across that interval. Twists use their existing reaction timing.

Classic Hard, Legend and Hacker reset their round state when the countdown ends. Hacker starts toward the ball unless the opponent has the first touch and the defensive read calls for cover. During the first three live seconds, a stationary bot can change its approach or guard lane, with the predicted own-goal path and active escapes keeping priority. Hacker suppresses mercy slips and delayed reads for 1.5 live seconds.

Run `node tools/ui-smoke.mjs --kickoffs` to compare build `2ed15e3` with the working tree. Each tier runs 100 seeded kickoffs per side and entry path. A continuous idle stretch starts from a physical position and ends once the bot moves 4 px. The baseline Hacker first command took up to 0.70 s when its guard target was beside the spawn. Later in the same openings, late-read mercy could keep the bot on a stale target. The Hacker-only stall clearance also recognizes a settled ball resting one contact-solver tolerance above the floor. This lets the existing jump escape run in the pin replay at seed 66661.

`CFG.bots.anticipationEnabled` and `shotSafetyEnabled` toggle the new Classic reads independently. The per-tier `anticipation` and `shotSafety` values run from zero to one. Rookie uses zero for both. Each bot reads the other actor's visible motion, facing, jump and kick phase, capsule and active powers. The model estimates reach along the ball forecast using the shared acceleration, speed, gravity and both jumps. It scores forward strikes, passive contact and leaving the ball from the opponent's side. A goal-side target hedges against the weighted returns and expires when the predicted touch fails to arrive. Existing orb danger, live interceptions and established clearances take priority. The `opponentRead` block controls sample density, hold time, change margin and the recovery window for each tier.

Shot scoring penalizes return paths that can beat the shooter to a block or clearance. A long release within an opponent's reach starts RECOVER at release and uses a guard position from that return estimate. Once the shot clears the defender, or a mild return leaves the shooter clearly first to a loose ball, normal play resumes. In `?debug=1`, green and pink dots mark the strongest predicted opponent returns for the two sides, with the touch point, estimated danger and `ANT` tier value.

Hard's previous `shotSafety` weight favored a rising shot in the midfield sweep that reached the scripted defender during its jump. In a conceding replay, Hard jumped from RECOVER and the falling return passed underneath it. At 0.48, Hard still uses RECOVER and selects a lower shot in those timings. A 0.25 s charge lead and a 0.43 s obstruction threshold tune Hard's contests against Normal and Legend.

The fixed human proxy for seeded Hacker matches starts from Hard, reacts every 0.30 s and uses 1.25× Hard's aim error. The proxy's skill overrides set `anticipationEnabled` and `shotSafetyEnabled` to false for that bot only. Hacker and both global switches retain their match settings. The suite uses the same 20 seeds with the proxy on each side. Hacker's Classic mercy is 0.80.

Run `node tools/ui-smoke.mjs --milestone-6b` for mirrored anticipation, fake-outs, counter shots, midfield corner-shot timing sweeps, the repeated Hacker return and instant-reaction checks. The midfield sweep reconstructs the described play from a stationary defender near their goal. Run `--milestone-6b-matches` for the full tier ladder, human proxies and scoring comparison with shot safety off. Run `--hacker-simulation 7a077df` for the pre-milestone ladder and jump metrics, and `--milestone-6b-throttle` for per-tier 4× Chromium frame work at 844×390. If loopback is unavailable, `SMOKE_LOCAL_FILES=1` serves the game files through Playwright's routing for the browser checks.

Classic Hacker considers Bicycle, Juggle, Flick-up and Rainbow in its 13-candidate touch budget. Flair defaults to 0.80, the independent flex mistake probability is 0.12, and the live-play cooldown is 3.75 s within each round. The showboat bonus scales with flair when Hacker is ahead, or tied with a distant, frozen or beaten opponent. Once Hacker has chosen a safe direct finish, the next safe flex candidate takes priority. A close opponent and a high-confidence open shot let Hacker finish directly. A leading Hacker with a distant opponent looks for a Juggle or Flick-up on its first touch. Goal danger, active recovery and a reachable counter block attempts. In sudden death, a Bicycle needs both a clear normal goal forecast and its own safe scoring path.

A light pop can start a two-header Juggle. Hacker can pop into open space in the attacking half and follow the ball with ordinary movement. An existing clean falling ball can still start a Juggle through passive contact. Juggles abort when contested or out of control and remain subject to the stall watchdog's 8 s showboat limit. Flick-up accepts a low bounce as well as a rolling ball and forecasts the descending volley. The lift forecasts check whether a distant, frozen or beaten opponent can reach the setup before the next touch.

Rainbow reads a wider range of charging opponents from their movement and checks clearance and short counter paths. Bicycle accepts more beside-or-behind strikes in the air and steers toward contact through the windup. The Rainbow preview starts with a charging opponent in the air who has used both jumps, so it demonstrates a lob the stricter check accepts.

Flexes use the shared pull, kick, jump and contact code. The renderer applies their rotations and limb poses to the drawing, while hits and Freeze cancel the flex pose immediately and ease the drawing back. The developer panel's Hacker flex preview runs isolated practice scenarios with no rewards or progress. Its tuning controls can also override Classic Hacker during the session. `?debug=1` displays the chosen flex and normal scores, the showboat preference and the current reason for blocking a flex.

The LIGHT suite is `node tools/ui-smoke.mjs --milestone-6c` for matches and flair-on/off own goals, `--flex-fixtures` for poses, capsules, command limits and the showboat deadline, and `--flex-midfield` for 20 Hacker replays. Run `--flex-ui` to capture four 844×390 previews in `FLEX_SCREENSHOTS` or the system temp directory. Run `--milestone-6c-throttle` to compare p95 frame work at 4× CPU throttling against `55d5c31`, with a 0.5 ms budget.

Run `node tools/ui-smoke.mjs --hacker-polish` for the 20-match Legend and fixed-proxy comparisons with showboat preference on and off, and the 40-match mirrored proxy and four 10-match scripted samples. A safe flex outcome is a completed move, a goal or a flex touch followed by Hacker regaining the ball without conceding. The safety comparison attributes each concession to the latest Hacker touch if it occurred within three live seconds. Set `BOT_FRAME_BASELINE_REF=2ed15e3` for the throttle comparison with the pre-polish Hacker.

Build `2026-11-29-g` issued its first movement command within 8.3 ms and eliminated idle stretches over 0.5 s in the five kickoff paths for all three tested tiers. The previous rates were 14.5–18.0% for Hard, 15.5–19.5% for Legend and 60.0–62.0% for Hacker. The longest stretches fell from 1.28 to 0.49 s for Hard, 2.13 to 0.39 s for Legend and 2.12 to 0.41 s for Hacker.

Hacker won 20/20 against each opponent. Legend saw 31 flex attempts, with 24 safe outcomes, and the fixed proxy saw 24 attempts, with 17 safe outcomes. The proxy sample missed the attempt and variety targets, with 1.20 attempts per match, all Bicycle. The fixed proxy won 0/40, below the requested 3–20%. Own goals were 0.10 against Legend and 0.15 against the proxy per match with preference on or off. There were zero danger starts, zero reachable-counter starts and zero goals conceded within three seconds of a flex touch. Hold and blocker each won 0/10. Kick spam and pinning stayed below 12 s at 8.03 and 7.04 s. The midfield replay conceded once in 20 runs. Hacker p95 frame work at 4× CPU throttling was 2.80 ms versus 2.90 ms before the polish.

Build `2026-11-29-h` records the LIGHT rerun, which reproduced the seeded match and stall results. In a separate eight-match trace per opponent, the fixed proxy's most common Juggle, Flick-up and Rainbow rejection was a ball outside kick contact at the end of windup. Against Legend, the most common Juggle rejection was also missed windup contact, Flick-up most often exposed a reachable lift, and Rainbow most often failed to clear the defender. The localhost browser smoke and all four flex previews passed. At 4× CPU throttling, p95 frame work went from 2.20 to 2.10 ms against `2ed15e3`, with p95 animation-frame intervals at 16.70 ms in both builds.

The LIGHT sample measured 0.40 Hacker own goals per match with flair on and with flair off against Legend. Four bicycle attempts produced one completion, two aborts and one fumble. All four moves completed in the isolated previews. Reducing flair from 0.60 to 0.48 brought the fixed proxy to one win in 20 matches while meeting that own-goal comparison.

Build `2026-11-29-e` adds mirrored live-match fixtures for Juggle, Flick-up and Rainbow that count shared kick contacts and, for Juggle, two header rebounds. In 20 seeded Legend matches Hacker averaged 0.40 flex attempts per match. Bicycle had six attempts with three completions, three goals, one abort and two fumbles. Juggle had one abort, Flick-up had one fumble, and Rainbow had zero attempts.

Hacker won 20/20 with flair on and 19/20 with flair off. Own goals averaged 0.25 per match with flair on and 0.40 with flair off. There were no starts in goal danger and zero concessions within three seconds of a flex versus 50 after normal touches. Longest low-movement stretches were 7.24 s for kick spam and 6.57 s for ball pinning. The hold and blocker scripts each won 0/10, the fixed proxy won 1/20, and the midfield replay conceded once in 20 cases.

With `BOT_FRAME_BASELINE_REF=b86b385`, the 844×390 Hacker check at 4× CPU throttling measured 3.10 ms p95 frame work. That is 0.30 ms above the recorded 2.80 ms Milestone 6c baseline and 0.50 ms above the 2.60 ms baseline measured in the same run.

Each reaction checks the single live orb against estimated pickup times, remaining life, the detour from the ball and danger at the bot's goal. A close bot can contest an imminent opponent pickup. Freeze is worth more near a playable ball. Tune pursuit and shot selection with `CFG.bots.powerup` and each tier's `powerupSkill`.

`CFG.bots.orbDanger` sets the tier-specific own-goal lookahead, goal-zone race and veto timing. While an orb is in play, a predicted own goal or a lost race near goal takes priority. The bot tries to get goal-side and otherwise sprints to intercept and clear. It can collect an orb along the defensive route if the pickup adds less than 0.2 seconds. Orb pursuit resumes after about 0.5 seconds of safety. `?debug=1` shows `DANGER` and `ORB VETO ON` or `OFF`.

Giant and Freeze activate on pickup. Giant favors pressure and shooting, and an opponent's Giant or armed Rocket near the ball triggers deeper cover. During Freeze the attacking bot sprints toward the predicted touch and looks for an open shot. The frozen bot sends neutral input and returns to defense as it thaws. Rocket stays armed until contact. The bot uses the touch forecast to look for an open scoring shot, then takes the best safe forward attempt after its tier's hold deadline. The debug overlay shows the orb target and active or held powers.

Add `debug=1` to see each bot's mode, movement target and stick strength.

## Goal explosions

`CFG.goal.styles` in js/main.js defines eight named goal timelines. Each lists timed effects, camera envelopes and sound cues and can specify choreography using the existing Verlet ragdoll. Add styles by composing those entries. js/fx.js runs the timelines with a prebuilt sprite atlas and fixed pools. Tune particle and active-effect caps with `maxParticles` and `maxEffects`. `flashGap`, `flashCap` and `reducedFlash` control screen flashes. Reduced motion simplifies player movement and uses the regular reduced-motion camera. Only Nuke's impact vibrates during a goal.

Consecutive goals by the same side within `CFG.match.comboWindow` seconds of live play display a combo. Confetti is the default. Human goals use the equipped style from `settings.explosion` or the mode's loadout. Bots use `CFG.goal.bot`. The developer panel can equip a style, preview it without advancing the match and override the affected side until reload. The override defaults to `CFG.goal.affected`. Kickoffs clear celebration particles, actor tints and choreography through the round reset.

`CFG.goal.celebrationTime` gives matches, Training and the dev Preview the same 2.5 seconds of real time. `endingTime` reserves a short fade for the goal call. `minTimelineScale` and `maxTimelineScale` bound how much the authored effects can be compressed or stretched. The quiet end of a timeline fades early if it cannot fit at the minimum scale. `controlLead` leaves room for player movement after the recovery blend. The competitive post-goal countdown starts after the celebration.

In competitive play a pitch tap skips to the kickoff countdown or to Results after a deciding goal. A tap can also dismiss the dev preview. Dragging and upward releases remain available for human movement and jumps during gameplay celebrations. Affected players regain control through the existing ragdoll recovery blend. Bots send idle input until kickoff. The scored ball stays at its scoring position and fades with its trail or Rocket flame in 0.35 seconds, while the effect retains its own position. The ball fades and scales in over the first 0.25 seconds of a competitive kickoff countdown, or as live Training resumes. Orb timers pause during the goal, and the main loop clears held input as the celebration ends.

## Shop and cosmetics

The Shop opens on Explosions. Each tab shows its owned count. Select an item to preview it, tap Buy and Confirm within three seconds, then equip it. Unequip restores the category default. Explosions preview on a separate pitch using the match timeline. Previews loop every four seconds, and reduced motion plays them once on request. The grid scrolls along the pitch's vertical axis in either orientation.

The shop fits card artwork and the selected preview inside their canvas bounds with padding from `CFG.shop.previewPadding`. Hat cards show a close-up in the equipped stickman color. Large cosmetic previews show the full player and ball, with a separate close-up for hats. Explosion previews frame the goal, both players and the current effect together. Item details and the action bar sit below the preview.

`js/shop.js` holds item IDs, rarities, player-effect tags and drawing parameters. Set rarity prices in `CFG.shop.prices`. Add an explosion by pairing its catalog ID with a matching entry in `CFG.goal.styles`. Default items are free. The match and menu use the supplied human loadout for color, hat and the shared ball. The hat follows the rendered head pose, including during ragdoll and goal choreography.

Version 4 introduced owned IDs and the color, hat and ball under `loadout`. The equipped explosion still uses `settings.explosion`, introduced in version 3 and shared with the dev selector. Migration grants ownership of a valid equipped explosion from profile versions 1–3. Unlock all grants the catalog, Lock all restores the four defaults, and Infinite coins buys items without charging the saved balance. Reset progress restores default cosmetics.

Use `?items=1` with `CFG.dev.allowed` to inspect each item on the pitch, with a 4× view and game-scale standing, running and ragdoll poses. The explosion tab also plays the full preview. Select cards to inspect hats, the ball's spin and the contrast of each color beside the bot.

## Themes

Settings uses dropdowns for time of day, season and weather. If the controls and stats exceed the available height, scroll inside the card with the mouse wheel or swipe up in landscape. In rotated portrait, swipe from left to right to reach Stats and Reset progress. The Back button stays at the top.

`js/themes.js` combines a time of day, a season and a weather setting. Save version 11 gives older profiles Random season and weather. The time-of-day choice migrates as before. Random rolls on load, Rematch and direct returns from a match to the main menu. It excludes the current combination whenever a choice is available and remembers the last unseeded scene across reloads. Starts from the menu, Restart and navigation through Settings, Play and Shop retain the scene. Named choices fade in immediately. Switching a control to Random keeps its displayed value until the next roll, unless Random weather would show Snow outside Winter. Append `?seed=42` to reproduce all three rolls with the original time-of-day stream. The shop previews use Summer, Clear and Day.

Random season weights are 50% Summer, 25% Autumn and 25% Winter. With both choices on Random, weather averages 50% Clear, 20% Overcast, 20% Rain and 10% Snow. Autumn favors Overcast and Rain, and Random Snow requires Winter. Named weather and Training can pair Snow with any season.

Add palette and scenery data to `STADIUM_SEASONS` or `STADIUM_WEATHER`, and add a brush to `WEATHER_BRUSHES` in `js/fx.js` if the entry needs a new particle shape. `CFG.themes.particles` sets the depth-layer caps and the reduction for narrow viewports. The renderer keeps the active stadium, Night's precomposited light cones and pool, and one weather atlas with repeating strips. It releases the old atlas on a switch. Weather stays clear of the goals and behind the players, ball, trail and explosion. Night still fades the floodlights up on match start. Reduced motion draws static precipitation and lights the pitch immediately. Rain and wind use filtered noise through the master gain. Shop, Pause and tab hiding silence the ambience.

Run `node tools/ui-smoke.mjs --weather` for baseline frame equality, Settings and Training, screenshots, contrast and canvas retention. It saves frames in the temporary `RagdollKick-Milestone7a` directory or `WEATHER_SCREENSHOTS`. `--weather-throttle` compares 4× CPU p95 animation-frame work for live play and Nuke with the previous Night scene. Both use Git ref `e45bb9b` by default. Set `WEATHER_BASELINE_REF` to compare a different ref.

The daytime stadium and static crowd share the renderer cache. `DAY_ART.headRadius` in `js/fx.js` sizes the head and `DAY_ART.crowdSize` sets the seats per tier. Seven seats per tier are left empty in seeded clusters. `CFG.dollArt.scale` in `js/main.js` controls overall size. Both character art adjustments leave the contact capsule alone.

Day / Summer / Clear previously reached 1.13:1 where the charcoal bot crossed the dark fan silhouettes. The ad band measured 1.26:1 on the same grid. Each time-of-day theme now supplies a 1.25 logical-pixel light gray rim for the charcoal bot at 80% opacity. In the 36-condition test, the bot's minimum is 3.15:1 in the Sunset / Autumn / Clear crowd. The white player and ball retain their 3.74:1 and 3.39:1 floors.

## 2 Players and Training

Play → Classic → 2 Players opens a local match directly. P1 starts left with the saved loadout and supplies the shared ball. P2 starts right in charcoal with the default loadout and Confetti. Both players use the same match rules and can move and jump during goals when the celebration releases their actor. Pause, Restart and Rematch keep the mode and sides.

Each touch owns the joystick on the logical pitch half where it began. Crossing the middle keeps that assignment until release or cancellation. Both sticks use the saved size. P1 uses A/D, W and J. P2 uses Left/Right, Up and L. `CFG.local.sideHintTime` controls how long the opening divider and labels stay visible after the countdown. Use `?debug=1` to see both touch IDs and stick values in a local match.

Play → Classic → Training starts immediately with one player, a centered ball and both goals open. It has no clock, score, results or progression. Either goal plays the Training effect or falls back to the equipped explosion for `CFG.goal.celebrationTime`, then respawns the player and ball through the shared round reset.

Open Practice from the controls beside Pause. Reset ball and R reset both the player and the ball. Orbs are off at each new session. When enabled they follow match spawn and pickup timing. Freeze shows its pickup cue in solo play. The effect picker lists all eight explosions and marks unowned choices as previews. Test now plays a goal at the right end and resets the round when the effect finishes. The chosen effect, time of day, season and weather apply only to that Training session. Quitting reapplies named conditions and rolls any saved Random choices.

Training Pause offers Resume, Reset ball and Quit to Menu. Reset ball from Pause keeps the game paused. Hiding the tab pauses Training as in other modes.

Classic Play and level cards are top-aligned with compact spacing. The locked Hacker card can grow for the price and balance hint.

## Daily and progression

`js/save.js` validates saved fields, migrates version 1 settings and profile versions 2–8, and writes version 9. Updates use IndexedDB transactions across tabs and mirror to the existing `ragdoll-kick.settings` localStorage key. Future versions load defaults for the session while their stored snapshots are preserved. Reset progress requires confirmation in Settings. It clears stats, purchases, achievements, coins, XP, cosmetics and unfinished quest progress, preserves the current calendar and paid daily claims, and keeps settings apart from the equipped explosion.

Tune rewards in `CFG.economy`. An eligible completed vs Bot match awards coins and XP when the result card opens. The saved win streak includes the current win, with a five-win cap for the bonus. A loss resets the streak. Reaching a level adds a flat coin bonus after the tier multiplier. The main menu shows balance and level progress, the result card animates rewards and Settings and Profile show match totals and the best streak.

Version 7 added `localStats` for completed local matches and wins by side. Eligible 2 Players results update only that record and award no coins or XP. Settings and Profile show the local record alongside vs Bot stats.

Daily has a seven-day claim cycle, three quests by local calendar date and one same-tier reroll for an unfinished quest. The red dot marks an available daily reward or completed unclaimed quest. The date refreshes while the page is open, when returning to the tab and when resuming play. If the device goes backwards, Daily stays locked until the date passes the latest date seen. The reward cycle, one-day grace option, quests and achievements are in `CFG.daily`.

Each eligible quest's 48 px Reroll button sits alongside its title. The title can wrap while the rewards and progress stay below it.

Quest progress arrives at the end of an eligible Classic vs Bot match. A fast goal uses live time since kickoff. Rocket Kick credit follows the last kick through rebounds and flame fade, until another kick or ball reset. Training, 2 Players, bot-versus-bot, early exits, Twists and dev-affected matches skip quest and match achievement progress. The result lists quest changes and new achievements. Profile shows both match records, the XP bar and achievement progress. Purchases paid from the saved coin balance count toward purchase achievements. Dev grants and infinite-coin buys leave the purchase counter alone.

Version 8 introduced Daily and achievements. Saves before version 8 preserve historical wins and goals, and migration uses historical orb counts if available. Eligible achievements earned from stored stats become claimable and migration pays nothing. Legacy purchase counts start at zero.

Version 10 adds the Hacker unlock and wins counter. Older saves start with Hacker locked and a locked saved Hacker difficulty resolves to Legend. Classic and Twists use the same two-step purchase. `CFG.economy.hackerPrice` defaults to 4,000 coins and the transaction checks ownership and funds together. Reset progress re-locks the tier and selects Legend if Hacker was selected. Hacker multiplies the base coin and XP reward by four. Eligible Classic Hacker wins count for the Hard-or-higher quest and the claimable Beat the Hacker achievement worth 600 coins. The four-tier achievement still uses Rookie, Normal, Hard and Legend.

## Twists

Play has Classic and Twists tabs. Twists offers Big Ball, Low Gravity, Tiny Goals, Speed Boost, Bouncy Walls, Slippery Pitch, Orb Storm, Giant Match and Random twist. Pick a card before starting vs Bot or 2 Players. Rematch, Restart and Change Level retain the choice. Random rolls at each start and excludes its previous roll. The opening countdown shows the active name for up to two seconds and the HUD keeps its tag through the match.

`CFG.twists` in js/main.js defines the modifier entries and overrides. `MatchRules` in js/game.js layers only the changed groups over the baseline while the game steps or renders, then restores the previous config even if a call throws. Each new match builds its own rules. An interrupted match pauses on tab hide and keeps its rules for resume. The arena cache follows the active goal geometry or tint.

The Practice toolbar's Modifier picker resets the player and ball with the chosen rules for that Training session. The dev panel shows the current modifier and can force one for the next competitive match. That override is consumed on start and blocks match rewards, stats and Daily progress.

Profile version 9 saves the preferred card, previous Random roll, and vs Bot Twist matches and wins. Eligible vs Bot Twists earn the standard tier rewards and count in the regular vs Bot stats. Quests and match achievements use eligible Classic vs Bot games. 2 Players Twists use the local stats and award no coins or XP.

## Developer panel and dev server

Tap the main-menu title seven times within three seconds or open `?dev=1` to unlock and open the developer panel. The DEV buttons reopen it from the main menu, Pause or in-match controls. Unlock and Infinite coins use the separate `ragdoll-kick.dev` localStorage key. The other toggles reset on page reload. Turn off dev options locks the panel again. Set `BASE_CFG.dev.allowed` to `false` for a release without the panel.

Coin and XP edits update the saved profile immediately. The level stepper sets XP to the start of the selected level. Infinite coins changes `PlayerSave.coinBalance` and lets `spendCoins` succeed without debiting the saved balance.

Unlock Hacker and Lock Hacker edit the saved tier unlock. Infinite coins lets the normal Hacker purchase flow complete without debiting the balance.

Bot AI off in bot matches, Freeze timer and manual orb spawns mark the current match ineligible for rewards and stats even if the option is later turned off. Restart and Rematch apply active Bot AI off or Freeze timer toggles to the new match where applicable. Reset round preserves scores and the clock, queues a fresh kickoff and leaves it paused. Reset round, Reset ball, Clear orbs, a nondefault goal target, `?dev=1` and using the Daily preview mark a match ineligible for quests and match achievements while leaving normal match rewards and stats eligible. Display overlays leave eligibility intact. Bot-versus-bot and URLs with `debug=1`, `record=1`, `left`, `right` or `difficulty` suppress vs Bot rewards and stats.

Open Daily in the developer panel for the date offset, streak, quest completion and achievement unlock controls. Preview claims are payable in the temporary test save. Use device date returns to the real profile, and reloading clears the preview. Time travel and test actions leave saved dates, rewards and progress intact.

`?record=1` saves up to 12 seconds of live play before each human goal in vs Bot to `ragdoll-kick.goal-clips` in the browser's localStorage. `CFG.record` sets the duration, 30 Hz sample rate and five-clip limit. The saved clips include both players' positions, movement commands and jump and kick releases, plus the ball's position and velocity. The console prints the tier, score and sample count after each goal. To copy the clips for a bug report, run `copy(localStorage.getItem('ragdoll-kick.goal-clips'))` in Chromium DevTools.

From the project root in PowerShell, start the server and open one of the printed addresses. For phone testing, use the LAN address and keep both devices on the same network. Windows Firewall may require allowing inbound TCP 8000 on the private network if the connection is blocked.

```powershell
& "$env:USERPROFILE\.cache\codex-runtimes\codex-primary-runtime\dependencies\python\python.exe" .\serve.py
```

`serve.py` serves project files on TCP 8000 with `Cache-Control: no-store`. Stop the server and every process you start when done.

Settings and the dev panel show the build ID. Unlock dev options or open `?debug=1` to see a brief toast when an uncaught error or unhandled promise rejection occurs. The dev panel has a copyable log of the last 10 captured errors for the current page.

## Testing

### Syntax and browser smoke

From the project root in PowerShell, run the syntax checks below. Then start the [dev server](#developer-panel-and-dev-server) and run the browser smoke from a second terminal.

```powershell
Get-ChildItem js -Filter *.js | ForEach-Object {
    node --check $_.FullName
    if ($LASTEXITCODE) { throw "Syntax check failed for $_" }
}
node --check tools/ui-smoke.mjs
if ($LASTEXITCODE) { throw 'Smoke script syntax check failed' }
```

The smoke test requires Playwright and its Chromium. The suite exercises desktop Twist start at 1280×720 and touch at 844×390 and 390×844. It covers competitive navigation, the rotated Twist grid, modifier restore paths, Training movement and jumps, both Training goals, practice controls and pause, Daily and Profile claims and badges, and 320×568 touch scrolling. Scripted checks cover the 12 quests, ten achievements, progression exclusions, save migration, dev actions, rollover and simultaneous claims in two tabs. `--hacker-ui` runs just the unlock, reset, dev, rewards and Twist selection flows at all three touch sizes. Browser console errors and uncaught page errors fail the tests. Set `PLAYWRIGHT_MODULE` to a full path to Playwright if using the bundled runtime below. Set `CHROMIUM_PATH` if using a separately installed Chromium executable. To test a different server, pass its URL as the first argument.

```powershell
$env:PLAYWRIGHT_MODULE = "$env:USERPROFILE\.cache\codex-runtimes\codex-primary-runtime\dependencies\node\node_modules\playwright"
node tools/ui-smoke.mjs
```

Set `BASELINE_URL` to a second server running the previous build to compare 95th-percentile animation-frame intervals for the previous Classic arena, Big Ball and Orb Storm at Chromium 4× CPU throttling. Run `node tools/ui-smoke.mjs --throttle` with `BASELINE_URL` to run only that comparison.

Run `node tools/ui-smoke.mjs --hacker-throttle` to compare Legend and Hacker's 95th-percentile work per live animation frame in 844×390 Chromium with 4× CPU throttling.
Set `BOT_FRAME_BASELINE_REF` to compare Hacker with the same tier at an earlier Git ref.

Run `node tools/ui-smoke.mjs --final-polish` to check Daily, Play and level select at five phone sizes. It writes the 36-condition contrast table, both orientations of the Day / Summer / Clear baseline frames and the Daily, Play, level select and ad-band screenshots to `RagdollKick-FinalPolish` in the system temp directory or `POLISH_SCREENSHOTS`. The contrast check composites the rim over each sampled backdrop color. Run `--final-polish-throttle` to compare a Day / Summer / Clear Normal match at 844×390 and 4× CPU throttling with the pre-polish renderer at `e9c9738`.

Emulated viewport and CPU-throttle results cover browser behavior. Fullscreen and frame pacing should also be checked on a physical phone.

### Automated simulations

Run `node tools/ui-smoke.mjs --hacker-simulation` for 40 mirrored games per adjacent pair, scripted hold, jump, kick, jitter, pause and blocker opponents, and 40 games with the fixed human proxy. It counts own goals and jumps in all ladder games and Hacker releases in the first 20 Hacker–Legend games. It checks that Hacker accepts read-only game state and emits human-range commands. Append `e568223` to run the same seeded cases on the pre-balance build.

The chase-stick average uses ATTACK ticks outside center-to-center reach, matching the earlier audit. Active pursuit uses controllable ATTACK ticks outside capsule reach where the steering target is beyond the arrival zone.

Run `node tools/ui-smoke.mjs --simulation` for ten seeded Normal bot-vs-bot and ten hold-only games against Hard per modifier, plus eight ball-contact fixtures per modifier. The script checks exact seeded Classic replay with both Milestone 6b switches off against the pre-milestone snapshot at `7a077df`. Set `BASELINE_REF` to a Git ref to compare against another compatible Classic snapshot. The comparison uses a full sequence of sampled physics states.

Run `node tools/ui-smoke.mjs --dribble` to assert clean dribbled goals on both ends, at three starting speeds (0, 55% and 100%) and three ball heights (0, 4 and 18 px above its floor rest height), in vs Bot, 2 Players and Training for Classic and the eight modifiers. Append Git refs to report historical results using modes and modifiers present at each ref. These simulation modes run in Node without the server or Playwright.

### Bot and contact recipes

For deterministic fixtures, construct `new Game(true, leftTier, seededRandom, rightTier)` and advance with `game.step(CFG.step)` until `game.phase === 'result'` or the safety limit. In the adjacent-tier check, use 40 matches per pair and play 20 seeds from both sides. Use the LCG `seed = (Math.imul(seed,1664525) + 1013904223) >>> 0` and return `seed / 4294967296`. Start with `12345 + 13579 * seedIndex` and keep the pair offsets from the simulation runner for comparison with previous samples.

For own-goal attribution, replay the ball before and after each contact without players, working backward from the goal. Credit the contact that put an off-target ball on target, including passive body contacts. The stability check flags ten seconds of negligible horizontal movement in live play and a five-minute simulation limit.

For the same-tier behavior check, use 20 seeds per tier with `pairIndex` zero. Measure stick and scaled movement during ATTACK, horizontal speed in ATTACK and DEFEND, completed jumps per live minute, and each bot's first touch from the opening kickoff. Include knockdowns and freezes in the time spent below 20 units/s while the ball is over 150 units away. Defensive challenges use 60 mirrored setups with the opponent dribbling or winding up inside the bot's half. Count contacts or approaches to capsule kick range within 1.5 seconds.

For the rush regression, run 30 single-player matches per tier and strategy with `new Game(false, tier, seededRandom)`. Use the same 30 seeds for both strategies, hold full movement toward the opponent's goal, and request an occasional jump at four-second intervals of live play. For the spam strategy, request a full-power forward kick each step and let the normal cooldown govern its rate. Use the adjacent-tier and own-goal checks above for bot-versus-bot comparisons.

For the wrong-side check, run 60 mirrored setups per tier across stationary balls and balls rolling in both directions, using five opponent distances and two ball positions. Measure time until grounded on the goal side and count stick direction changes while in GET_BEHIND. Use the contact replay to attribute own goals. The quick hold-only regression uses 20 matches each against Normal and Hard.

For the tier ladder hold-only check, run 20 matches each against Rookie and Hard with fixed forward movement, no kicks and no jumps.

For the mirrored rush and blocker checks, pass the human side as the fifth argument to `Game`. Send pointer down, move and release events through `Input` and read commands at the fixed timestep. Use mirrored seed pairs, random releases every 1–6 seconds for the jump and kick scripts, and pointer cancellation for pauses in the jitter script. Measure each detected obstruction until it clears or the bot jumps, and audit own goals with the contact replay in this section.

To isolate passive contact, run full stick into a floor ball from both directions and compare displacement per fixed step with the same player's open run.

### Goal effects recipe

For the goal regression, temporarily assign each entry to `CFG.goal.bot` in the test harness. Check five goals per bot side, two sudden-death goals and five scripted celebrations with human movement per style. Measure scoring to kickoff countdown separately from the first live tick. In the browser, check both phone orientations and compare the Nuke frame times at Chromium's 4× CPU throttling.

### Earlier verification

An early three-tier build was checked in 50 seeded matches and 360 isolated ragdoll hits, with desktop keyboard play, emulated phone touch in both orientations and 4× CPU-throttled frame intervals.
