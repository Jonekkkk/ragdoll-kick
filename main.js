'use strict';
// MatchRules temporarily points CFG at a layered match configuration.
const BASE_CFG = {
  // Developer panel access, title tap count and window (milliseconds), and debug drawing.
  dev:{allowed:true, titleTaps:7, tapWindow:3000, outlineWidth:1.5, velocityTime:.12, arrowSize:7},
  // Floodlight fade in seconds, Theme crossfade in milliseconds, and layer caps.
  themes:{
    lightFade:.85, lightStart:.25, switchFadeMs:180, maxLayers:4, maxLayerItems:24,
    // Depth-layer budgets at full width. Narrow landscape and rotated phones use fewer.
    particles:{compactWidth:700, compactScale:.65, rainFar:68, rainNear:44, ripples:8, snowFar:48, snowNear:32, leaves:24}
  },
  // Seconds of live play to show the local-side labels after the first countdown.
  local:{sideHintTime:2},
  twists:{
    bannerTime:2,
    entries:[
      {id:'bigBall', name:'Big Ball', tag:'BIG BALL', description:'A bigger, heavier ball fills the pitch.', overrides:[
        ['ball.radius','multiply',1.5], ['ball.mass','set',1.3], ['ball.kickImpulse','multiply',1.08]]},
      {id:'lowGravity', name:'Low Gravity', tag:'LOW GRAV', description:'Players and the ball hang in the air longer.', overrides:[
        ['ball.gravity','multiply',.55], ['player.gravity','multiply',.55], ['ragdoll.gravity','multiply',.55],
        ['player.jumpSpeed','multiply',Math.sqrt(.55)], ['player.airJumpSpeed','multiply',Math.sqrt(.55)],
        ['bots.crossJumpSpeed','multiply',Math.sqrt(.55)], ['bots.closeCrossJumpSpeed','multiply',Math.sqrt(.55)],
        ['ball.maxUpSpeed','set',1050]]},
      {id:'tinyGoals', name:'Tiny Goals', tag:'TINY GOALS', description:'The crossbars are lower. Keep shots down.', overrides:[
        ['goalHeight','multiply',.6]], frame:true},
      {id:'speedBoost', name:'Speed Boost', tag:'SPEED UP', description:'Players run faster and hard shots travel faster.', overrides:[
        ['player.speed','multiply',1.25], ['player.acceleration','multiply',1.25], ['ball.maxSpeed','multiply',1.15]]},
      {id:'bouncyWalls', name:'Bouncy Walls', tag:'BOUNCY', description:'Shots rebound hard off the side walls.', overrides:[
        ['ball.wallBounce','set',.98]], wallTint:'#b9e4e8aa'},
      {id:'slipperyPitch', name:'Slippery Pitch', tag:'SLIPPERY', description:'Players slide and the ball rolls farther.', overrides:[
        ['player.groundGrip','set',.3], ['ball.rollingDrag','multiply',.23], ['ball.floorFriction','set',.055]],
        pitchTint:'#b8e9ff3a'},
      {id:'orbStorm', name:'Orb Storm', tag:'ORB STORM', description:'Orbs arrive twice as often and expire sooner.', overrides:[
        ['powers.firstSpawnDelay','multiply',.5], ['powers.spawnMin','multiply',.5],
        ['powers.spawnMax','multiply',.5], ['powers.orbLife','multiply',.6]]},
      {id:'giantMatch', name:'Giant Match', tag:'GIANTS', description:'Every player stays Giant from kickoff to finish.', overrides:[
        ['powers.permanentGiant','set',true]]}
    ]
  },
  daily:{
    // Local calendar days. Grace allows one missed day between claims.
    grace:false, coins:[50,75,100,150,200,300,500], finalXp:100,
    // Live seconds after each kickoff, refresh interval and coin reveal in ms.
    earlyGoalTime:10, refreshMs:1000, revealMs:480, toastMs:3200,
    quests:[
      {id:'play', text:'Play 3 matches', target:3, difficulty:'Easy', coins:40, xp:20},
      {id:'goals', text:'Score 5 goals', target:5, difficulty:'Easy', coins:40, xp:20},
      {id:'orbs', text:'Collect 3 power-ups', target:3, difficulty:'Easy', coins:40, xp:20},
      {id:'early', text:'Score in the first 10 seconds of a round', target:1, difficulty:'Easy', coins:40, xp:20},
      {id:'wins', text:'Win 2 matches', target:2, difficulty:'Medium', coins:85, xp:35},
      {id:'hatTrick', text:'Score 3 goals in one match', target:3, difficulty:'Medium', coins:85, xp:35},
      {id:'clean', text:'Win a match without conceding', target:1, difficulty:'Medium', coins:85, xp:35},
      {id:'freeze', text:'Freeze the opponent twice', target:2, difficulty:'Medium', coins:85, xp:35},
      {id:'margin', text:'Win by 3 or more goals', target:1, difficulty:'Hard', coins:150, xp:60},
      {id:'tier', text:'Win against Hard, Legend or Hacker', target:1, difficulty:'Hard', coins:150, xp:60,
        tiers:['Hard','Legend','Hacker']},
      {id:'overtime', text:'Win a match in sudden death', target:1, difficulty:'Hard', coins:150, xp:60},
      {id:'rocket', text:'Score a goal with a Rocket Kick', target:1, difficulty:'Hard', coins:150, xp:60}
    ],
    achievements:[
      {id:'firstWin', text:'First win', stat:'wins', target:1, coins:50},
      {id:'tenWins', text:'Win 10 matches', stat:'wins', target:10, coins:120},
      {id:'fiftyWins', text:'Win 50 matches', stat:'wins', target:50, coins:500},
      {id:'allTiers', text:'Beat Rookie, Normal, Hard and Legend', stat:'tiers', target:4, coins:300},
      {id:'beatHacker', text:'Beat the Hacker', stat:'hacker', target:1, coins:600},
      {id:'streak', text:'Win 5 in a row', stat:'bestStreak', target:5, coins:200},
      {id:'hundredGoals', text:'Score 100 goals', stat:'goals', target:100, coins:350},
      {id:'powerUps', text:'Collect 25 power-ups', stat:'orbs', target:25, coins:150},
      {id:'firstBuy', text:'Make your first purchase', stat:'purchases', target:1, coins:75},
      {id:'tenBuys', text:'Make 10 purchases', stat:'purchases', target:10, coins:250}
    ]
  },
  shop:{
    // Coin cost by rarity. The four default items are free.
    prices:{common:200, rare:550, epic:1300, legendary:3000},
    // Buy confirmation (ms) and the explosion preview loop (s).
    confirmTime:3000, previewPeriod:4,
    // Hat secondary motion in radians, and the gain from the landing spring.
    hatSway:.085, hatLanding:.014,
    // Preview margin on each edge, and the speed at which the shot tightens after an effect.
    previewPadding:.12, frameReturn:5
  },
  // Logical pixels, including the near touchline below the playable floor.
  W:1000, H:500, floor:395, goalDepth:64, goalHeight:110, post:6, rearPost:5,
  // Simulation seconds, maximum catch-up work, maximum travel per ball substep.
  step:1/120, maxSteps:10, travel:6, fpsWindow:0.4,
  // Durations in seconds, kickoff in pixels and px/s, vibration in milliseconds.
  match:{
    duration:60, countdown:3, resetDelay:0.85,
    kickoffHeight:83, kickoffDrift:36, hitPause:0.028, comboWindow:8
  },
  ball:{
    // Acceleration in px/s². Drag is exponential loss per second.
    radius:14, gravity:850, airDrag:0.15, rollingDrag:1.5, spinDrag:0.7,
    // Normal restitution and tangential friction at boundaries and players.
    bounce:0.70, playerBounce:0.42, friction:0.18, settle:30,
    // Restitution for an opposing shot hitting a body moving into it.
    runningBounce:.09,
    // First body nudge (px/s), repeat window (s) and repeat speed fraction.
    bodyPushSpeed:105, bodyPushInterval:1.25, repeatPushScale:.17,
    // Taper added goalward momentum to zero before the scoring line (logical px).
    pushGoalBuffer:15, pushGoalTaper:110,
    // Floor contact band (px) and maximum upward speed from a floor nudge (px/s).
    groundContactHeight:6, groundNudgeLift:35,
    // Upward speed in px/s, including boosted kicks and rebounds.
    spinGrip:0.22, maxSpeed:1650, maxUpSpeed:1650,
    // Milestone 1 reach (superseded by capsule overlap), shot speed and momentum.
    kickReach:69, kickImpulse:760, carry:0.45, retain:0.25,
    // Bounce sound scale (px/s), player tackle speed and shared tackle impulse.
    hardHit:500, tackleSpeed:470, tackleShare:0.50
  },
  pinch:{
    // Contact correction budget (px per tick and px/s), solver limits and contact tolerance (px).
    correctionStep:3.5, correctionRate:420, iterations:4, sweepIterations:8, slop:.008,
    // Opposing contact normals, minimum compression (px), and early-release pressure (px).
    opposition:-.45, squeezeDepth:1, pressure:23, impactSpeed:160,
    // Hold and player-contact grace (s), damping (per s), and limited release speed (px/s).
    holdTime:.35, grace:.12, damping:38, popSpeed:388,
    // Clearance above the higher head (px), escape probe distance (px), and upward preference.
    headClearance:26, probe:26, upBias:.35, sideBias:.10,
    // Maximum visual deformation and release stretch duration (s).
    squash:.24, stretch:.16, stretchTime:.15
  },
  // Reaction and prediction horizon in seconds. Landing noise is in px, aim error in radians.
  difficulty:'Normal',
  bots:{
    // Classic opening movement window and idle delay (s), displacement and lane spacing (px).
    kickoff:{time:3, idle:.34, displacement:4, spacing:40},
    // Cover, block and charge lead times (s). A zero charge lead disables proactive defense.
    // Power-up skill ranges from 0 to 1 and sets pursuit, contesting, follow-up and rocket timing.
    // Anticipation and shotSafety (0–1) scale visible opponent reads and return-risk avoidance.
    Rookie:{reaction:.23, horizon:.6, landingNoise:29, aimError:.22, kicks:1, coverTime:.7, speed:.73, aggression:.18, mistake:.19, blockTime:.72, chargeLead:0, powerupSkill:.15, anticipation:0, shotSafety:0},
    Normal:{reaction:.15, horizon:1.175, landingNoise:13, aimError:.075, kicks:4, coverTime:1.2, speed:.93, aggression:.48, mistake:.08, blockTime:.48, chargeLead:.34, powerupSkill:.5, anticipation:.32, shotSafety:.33},
    // Aerial jump range is the live ball distance in px.
    Hard:{reaction:.070, horizon:2.15, landingNoise:5, aimError:.018, kicks:7, coverTime:1.2, speed:.99, aggression:.45, mistake:.035, blockTime:.43, chargeLead:.25, powerupSkill:.8, jumpRange:245, anticipation:.58, shotSafety:.48},
    Legend:{reaction:.065, horizon:2.5, landingNoise:1, aimError:.006, kicks:8, coverTime:1.2, speed:.99, aggression:.74, mistake:.008, blockTime:.23, chargeLead:.95, powerupSkill:1, jumpRange:245, anticipation:.83, shotSafety:.85},
    Hacker:{
      // A reaction of 0 plans every fixed step. Expensive forecasts can span several steps.
      reaction:0, horizon:3, landingNoise:.3, aimError:.002, kicks:13,
      anticipation:1, shotSafety:1,
      // Cover (s), fraction of human speed, attack bias, and base mistiming probability.
      coverTime:1.2, speed:1, aggression:1, mistake:.004,
      // Obstruction and body-charge timing (s), and maximum power-up planning skill (0–1).
      blockTime:.18, chargeLead:.85, powerupSkill:1,
      jumpRange:245,
      // Slip probability (0–1) per opportunity to reconsider or release a shot.
      mercy:.80,
      // Live seconds after kickoff before Hacker can use mercy again.
      kickoffMercy:1.5,
      // Flex opportunity frequency and score tolerance (0–1), and independent fumble probability (0–1).
      flair:.80, flexMistake:.12,
      flex:{
        // Live seconds between attempts and maximum score tolerance at full flair.
        cooldown:3.75, tolerance:.85, maxCounter:.45,
        // Flex score bonus at full flair and the limit on consecutive safe direct finishes.
        showboatBonus:8, directLimit:1,
        // Opponent distance to showboat when tied, interference distance (px), and open shot confidence (0–1).
        showboatSpace:160, interfereSpace:108, directConfidence:.92,
        // Extra safety margin (px), allowed setup time (s) and contact slack (px).
        ownMargin:275, setupTime:1.18, contactSlack:7,
        // Opponent exclusion radius (px), loose-ball radius (px) and minimum separate header rebound (px/s).
        juggleSpace:148, juggleFlairSpace:56, juggleRadius:42, headerSpeed:15, headerWait:.65,
        // Height above a grounded ball available to the lift, plus the juggle's lightest legal pull.
        liftRoom:60, popPull:.015,
        // Maximum approach time for a bicycle (s), set-up and rainbow pull parameters.
        jumpLead:.35, liftAngle:-.89, liftPull:.045, rainbowAngle:-.91, rainbowPull:.72,
        chargeSpeed:75, rainbowRange:295, rainbowMargin:22, rainbowPassLead:.19,
        rainbowShortPull:.53, rainbowShortRunway:480
      },
      // Additional shot angles in radians and pull fractions. Four entries are adapted to the live shot geometry.
      touchAngles:[-.10,-.25,.03,-.47,-.08,-.65,.20,-.40,-.17,-.32,-.55,-.71,-.12],
      touchPulls:[1,1,1,1,.48,1,.83,1,.68,1,1,1,.36],
      // Margin below the crossbar (px), minimum safe clearance zone (px), and late reaction (s).
      cornerInset:22, trickClearance:300, lateReaction:.45,
      // Minimum path change (px/s) to be fooled and the maximum score cost of taking the runner-up.
      fakeSpeed:300, secondBestGap:.75,
      // Candidate forecast stride in fixed steps, and allowable upward speed (px/s) before a second jump.
      shotStride:3, airJumpRise:115,
      // Pass recovery score and minimum forward space (px) for a pass.
      possessionReward:1.15, passSpace:55,
      // Rewards for an open bank shot and an uncontested pass within the follow-up window (s).
      bankReward:2.2, passReward:8.2, passHorizon:.55,
      // Brake into a touch only at the intercept (px).
      attackArrival:1
    },
    // Retain the established bot tuning under modifier physics.
    twistTiers:{
      Hard:{reaction:.083, horizon:1.85, aggression:.8, blockTime:.25, chargeLead:.70, jumpRange:0},
      Legend:{kicks:10, aggression:1, blockTime:.21, chargeLead:.77, jumpRange:0},
      Hacker:{reaction:.05, kicks:14, mercy:.23, lateReaction:.30, jumpRange:0, passSpace:85, bankReward:0, passReward:0, passHorizon:0, attackArrival:null}
    },
    anticipationEnabled:true, shotSafetyEnabled:true,
    opponentRead:{
      // Scan stride in fixed steps, and Hacker heavy forecast refresh interval in fixed steps.
      stride:8, instantRefresh:3,
      // Lookahead, hold, target-change margin (px), and time to unwind a missed read by tier (s).
      horizonBase:.24, horizonSkill:.62, hold:.12, changeMargin:24,
      recovery:{Normal:.24, Hard:.18, Legend:.13, Hacker:.085},
      // Forecast time (s), minimum long-touch travel (px), and cost of an uncovered counter.
      returnHorizon:1.65, longTouch:210, counterCost:19,
      // Reach scan tracks kicks toward goal, a passive block and no contact.
      angles:[0,-.24,-.51,.19,-.69], pulls:[1,1,.78,1,1],
      guardDepth:132, guardSpread:75, touchGrace:.10, shotTimeout:2.2
    },
    orbDanger:{
      // Own-goal lookahead (s) by tier, and uninterrupted safe time before orb pursuit resumes.
      horizon:{Rookie:1.5, Normal:2.5, Hard:2.65, Legend:2.8, Hacker:2.9}, releaseTime:.5,
      // Goal-zone depth (px), race margin and maximum delay for a pickup on the defensive route (s).
      zone:255, raceMargin:.08, pickupDelay:.2,
      // Recheck a changed shot during orb pursuit after this deviation (px or horizontal px/s).
      recheckGap:4, recheckSpeed:80
    },
    powerup:{
      // Pickup values and time costs. Freeze gains value when a follow-up is close.
      giantValue:1, rocketValue:1.08, freezeValue:.57, freezeAttackValue:.48, duplicateValue:.35,
      tripBase:.12, tripSkill:1.45, ballDetourCost:.65, expiryBuffer:.05,
      // Race margins and regular orb intercept lookahead (s), contest range and possession slack (px).
      raceSlack:.10, contestTime:.24, contestRange:120, orbLookahead:1.2,
      possessionGap:24, freezeAttackRange:295,
      // Rocket hold deadline (s), minimum forward aim, goal range and trace length.
      rocketHoldBase:2.1, rocketHoldSkill:5.9, rocketMinForward:.35, rocketRangeBase:395, rocketRangeSkill:295,
      shotHorizon:1.65, aimHeight:44, shotSamplesMin:4, shotSamplesMax:10, blockedShotCost:10, quickShotBonus:.6,
      // Freeze response times (s), Giant pressure and defensive spacing (logical px).
      freezeRecovery:.24, freezeReactionScale:.52, giantShotBonus:.36,
      giantFollow:24, giantShieldGap:13, guardDepth:40, giantRetreat:92,
      rocketThreatRange:650
    },
    // Steering, defensive positioning and jump reach in logical pixels.
    deadZone:4, arrival:18, followDistance:14,
    // Threat and keeper ranges from the ball and goal line, in logical pixels.
    chargeRange:250, keeperRange:300, guardGap:7,
    // Minimum charge speed in px/s and standard clearance angle in radians.
    chargeSpeed:20, clearAngle:-.17,
    // Shield at this extra ball reach and opponent range, then aim over the opponent.
    shieldReach:3, shieldRange:120,
    // Wrong-side push and keeper ranges, minimum goalward speed (px/s), and steep clearance angle (85 degrees).
    crossOpponentRange:200, crossKeeperRange:250, crossPushSpeed:8, steepClearAngle:1.484,
    // Sprinting clear angle (71 degrees), and time to check its arc and roll for own goals.
    sprintClearAngle:1.24, clearLookahead:5,
    // Launch setback, extra capsule clearance before takeoff, and goal-side landing space in pixels.
    crossLaunchGap:115, crossSafetyGap:25, crossLandingGap:24, crossPathTolerance:5,
    // Allow this much extra time (s) for a crossing to land before abandoning it.
    crossLandingGrace:.20,
    // Loose-ball radius (px), live-play deadlines (s), and clearance commitment (s).
    stall:{
      radius:24, dribbleSpeed:30, time:{Rookie:10, Normal:7, Hard:4, Legend:4, Hacker:4},
      guard:{Rookie:4, Normal:3.75, Hard:3.5, Legend:3.25, Hacker:3},
      commit:1.25, cooldown:.65, showboat:8,
      // Consecutive mercy delays share a deadline, with a limit per ball position.
      mercyTime:.42, mercyLimit:2
    },
    // Keep enough run-up speed for the width of the wrong-side jump.
    crossMinSpeed:.78,
    // Remaining tumble time after a collision between two ragdolls, in seconds.
    tumbleCollisionRecovery:.055,
    // Jump cooldown (s), crossing launch speeds and minimum second-jump steering speed (px/s).
    jumpWait:.60, crossJumpSpeed:575, closeCrossJumpSpeed:650, airJumpTravelSpeed:48,
    // Block detection: extra proximity (px), minimum stick, and progress (px/s).
    blockGap:22, blockStick:.45, blockProgress:48,
    // Brief rebounds from a shove are part of the same obstruction.
    blockGrace:.16,
    // Escape commitment and recovery in seconds. Offsets and reachable range in px.
    escapeCommit:.92, escapeCooldown:.38, escapeLandingGap:22, escapeKeeperGap:105,
    escapeBallRange:550, escapeShieldGap:24, escapeSprintGap:25,
    // Forward lob angle (radians) and look-ahead time when changing lanes.
    escapeLob:.55, escapeFoeLead:.16,
    // Early clearance reach (px), charge speed (px/s), and extra jump lead (s).
    proactiveReach:12, proactiveSpeed:125, proactiveJumpLead:.22,
    // Forecast resolution in fixed steps, physical rebounds per trace, and short-term body projection in seconds.
    forecastStride:2, maxForecastBounces:10, bodyForecastTime:.38, landingHorizon:3.5, interceptStride:4,
    // Ground pursuit and aerial contact times in s, flank and escape gaps in px, fast drops in px/s.
    groundLead:.27, airFlank:24, airEscapeGap:18, airContactTime:.42, fastDrop:190,
    // Kick timing and shooting distances in px. Higher tiers take full-power shots from farther out.
    kickTolerance:8, kickLead:35, shootDistance:250, shootRange:290,
    // Scoring pocket range and short-shot aim height above the pitch (px).
    closeFinishRange:45, closeAimHeight:28,
    // Extra shot angles and normalized pull strengths in evaluation order, after the aimed kick.
    touchAngles:[-.10,-.34,.03,-.58,-.08,-.78,.28,-.42,-.16],
    touchPulls:[1,1,1,1,.34,1,.72,.72,.57], touchPull:.23, touchAngle:-.08,
    aimMargin:.02, downAngle:.55,
    // Outcome score weights and distances in logical px. Noisy tiers also misjudge near-term risk.
    goalReward:9, ownGoalCost:24, dangerRange:205, dangerCost:2.6, contestRange:90,
    contestCost:1.35, advanceReward:2.5, spaceReward:.65, keepReward:.17, touchRiskCost:.95,
    kickPreference:.17, scoreNoise:.48
  },
  input:{
    // Joystick radius in CSS pixels, movement dead zone as a fraction of it.
    stickRadius:88, deadZone:0.13, defaultAimY:-0.20,
    // Retained Milestone 1 velocity-based flick settings.
    jumpFlick:28, flickSpeed:260,
    // Release distances in CSS pixels. Jump cone uses the upward component of a unit pull.
    pullDeadZone:36, pullFull:116, jumpUp:0.82
  },
  // Minimum shot strength and full-power burst speed (px/s).
  kick:{minPower:.38, burstSpeed:455},
  // Orb intervals, lifetimes and effect durations (seconds), distances (logical pixels).
  powers:{
    firstSpawnDelay:6, spawnMin:8, spawnMax:14,
    orbLife:7, expireRingTime:1, expireRingWidth:2, expireRingInset:2, expireRingTravel:6, orbRadius:15, spawnClearance:75,
    orbHeight:30, labelTime:1.1,
    giantTime:5, giantScale:1.38, giantKick:1.37,
    rocketKick:2.1, rocketMaxSpeed:2450, flameTime:.34, freezeTime:1.35
  },
  // Audio levels are 0–1. Vibration durations are milliseconds.
  audio:{volume:.65, voiceLimit:20, bounceMin:72, bounceGap:.075,
    weatherFade:.055, weather:{rain:{frequency:2180,gain:.048}, wind:{frequency:390,gain:.031}},
    bigKick:850, goalVibration:35, kickVibration:18},
  economy:{
    // Coins per completed match. A win includes the streak length after that match.
    baseCoins:20, winCoins:30, goalCoins:5, streakCoins:10, streakCap:5,
    // Apply the tier multiplier to match coins and XP before rounding to whole units.
    tierMultiplier:{Rookie:.5, Normal:1, Hard:1.5, Legend:2.5, Hacker:4},
    baseXp:30, winXp:20,
    // One-time Hacker unlock price in coins.
    hackerPrice:4000,
    // XP from level 1 to 2, added XP required per later level, and coins per level gained.
    firstLevelXp:100, levelXpStep:25, levelCoins:15,
    // Result count-up and minimum time between UI ticks (milliseconds).
    revealTime:1200, tickTime:120
  },
  // Menu animation only. Positions and amplitudes are logical pixels, periods are seconds.
  menu:{
    playerX:[572,884], sway:2.5, idlePeriod:3.2,
    ballTravel:109, ballLift:24, ballPeriod:6.8,
    cloudTravel:21, cloudPeriod:42
  },
  // Capsule geometry and locomotion in world pixels and seconds.
  player:{
    radius:17, halfSegment:17, spawnFraction:.27,
    speed:340, acceleration:2450, braking:2950, airControl:.59,
    gravity:1430, jumpSpeed:530, airJumpSpeed:435, maxJumps:2,
    // Input buffer and ledge grace in seconds. Windup precedes contact.
    jumpBuffer:.10, coyoteTime:.075, kickWindup:.065, kickFollow:.145,
    kickCooldown:.34, defaultLift:.24
  },
  // Sustained contact timing (s), contact slack (px) and push/separation speeds (px/s).
  shove:{onset:.055, hold:.40, slack:3, pushSpeed:28, separation:165, braceTime:.20},
  // Dev recorder history (live simulation seconds), sample rate and clip limit.
  record:{seconds:12, hz:30, clips:5},
  // Spring stiffness/damping, stride and head follow establish the active silhouette.
  pose:{
    spring:150, damping:17, headSpring:90, headDamping:12, lean:8,
    stride:13, gaitRate:.047, breathRate:3.4,
    // Minimum downward landing speed (px/s) and compression per px/s.
    landingSpeed:90, landingSquash:.010,
    maxSquash:8, kickReach:23
  },
  // Draw scale around the feet; this does not change the physics capsule.
  dollArt:{scale:1.188, squash:.32, stretch:.23, impact:.30, impactTime:.11},
  // Verlet drag per second, constraints, knockdown and recovery times.
  ragdoll:{
    gravity:1360, drag:.85, floorFriction:.72, bounce:.17, iterations:8,
    maxSpeed:1020, impactCarry:.48, impactLift:.30,
    minTime:.29, maxTime:.88, timePerSpeed:.00062, blendTime:.30,
    immunityTime:.22, headRadius:13, jointRadius:5
  },
  // Camera scale, response /s, shake distance, particle motion and fan cadence.
  fx:{
    dpr:2, zoom:1.035, follow:5, trailSpeed:380, flameLength:78,
    // Off-screen arrow size, edge inset and fade distance in logical pixels.
    highBallArrow:8, highBallInset:3, highBallFade:750, highBallMinAlpha:.4,
    crowdHz:1.2, dustCount:16, dustLife:.31, dustSpeed:52, dustInterval:.12, dustThreshold:190
  },
  goal:{
    // Affected side, measured tap travel in CSS pixels and time in seconds.
    defaultId:'confetti', affected:'both', targets:['both','opponent','scorer'], tapSlop:14,
    // Real seconds before kickoff, and time reserved for the fading goal call.
    celebrationTime:2.5, endingTime:.35,
    // Bounds on the real duration of one authored timeline second. Trim the tail at the lower bound.
    minTimelineScale:.8, maxTimelineScale:1.5,
    // Particle pool and continuous visual/camera/flash slots, including player overlays.
    maxParticles:160, maxEffects:16, flashCap:.48, flashGap:.38,
    reducedFlash:.10, reducedParticles:.60, reducedPlayerMotion:.20,
    shakeRateX:101, shakeRateY:83, trailGap:.064, goalInset:30,
    // Leave this much time for movement after the ragdoll recovery blend.
    controlLead:.15,
    // Ball opacity ramps in real seconds, starting from this fraction of full size when transparent.
    ballFadeOut:.35, ballFadeIn:.25, ballFadeScale:.85,
    // Cues contain [wave, pitch start, pitch end, seconds, gain, delay, noise attack].
    sounds:{
      cheer:[['triangle',392,392,.18,.11],['triangle',494,494,.18,.10,.10],
        ['triangle',587,587,.22,.10,.20],['triangle',784,784,.34,.10,.30],['noise',945,510,.76,.16,0,.09]],
      boom:[['sine',129,46,.47,.24],['noise',1100,95,.55,.20,0,.018]],
      zap:[['sawtooth',790,83,.24,.12],['noise',3600,750,.40,.20,0,.008],['square',194,120,.10,.06,.09]],
      whoosh:[['noise',390,2100,.47,.22,0,.22],['sine',150,65,.42,.10]],
      fire:[['sine',125,37,.57,.23],['noise',2100,150,.68,.22,0,.025],['triangle',220,54,.27,.07,.11]],
      pull:[['sine',122,43,.91,.16],['triangle',128,54,.87,.10],['noise',1470,185,.90,.14,0,.28]],
      pop:[['sine',190,57,.32,.20],['noise',2100,130,.23,.12,0,.008]],
      chime:[['sine',523,659,.75,.12],['sine',659,784,.68,.10,.15],['sine',784,1047,.61,.10,.28]],
      landing:[['sine',311,156,.22,.09],['sine',392,311,.19,.06,.10]],
      frost:[['noise',830,4200,.66,.14,0,.22],['sine',660,490,.58,.09]],
      shatter:[['noise',4520,890,.52,.22,0,.009],['triangle',1750,1090,.15,.11],['triangle',1210,850,.18,.08,.075]],
      rumble:[['sine',102,29,2.27,.26],['triangle',65,36,1.97,.12],['noise',970,95,2.21,.21,0,.08]]
    },
    // Timeline times and lifetimes are seconds. Distances are logical pixels and speeds px/s.
    // New entries can combine the same particle, effect, camera, sound and actor operations.
    styles:{
      confetti:{id:'confetti', name:'Confetti', duration:1.35,
        palette:['#ff546b','#ffcc4a','#48dda7','#51bdff','#bd91ff','#fff3d1'], player:null, events:[
          {at:0, type:'sound', cue:'cheer'},
          {at:0, type:'camera', life:.72, zoom:.058, punch:.76, shake:5},
          {at:0, type:'flash', life:.17, alpha:.22, color:'#fff5db'},
          {at:0, type:'ring', life:.53, radius:138, width:6, color:'#fff3d1'},
          {at:0, type:'burst', shape:'confetti', count:88, speed:330, gravity:350, life:1.21, size:9, fade:.31},
          {at:.11, type:'burst', shape:'spark', count:20, speed:430, gravity:200, life:.62, size:10, fade:.3}
        ]},
      shockwave:{id:'shockwave', name:'Shockwave', duration:1.78,
        palette:['#fff2c9','#ffbc63','#c79b6e','#775445'],
        player:{type:'launch', at:.06, strength:585, lift:265, trail:[
          {shape:'debris', count:2, speed:155, gravity:420, life:.32, size:8, fade:.7},
          {shape:'smoke', count:1, speed:92, gravity:-48, life:.40, size:13, fade:.82}]}, events:[
          {at:0, type:'sound', cue:'boom'},
          {at:0, type:'camera', life:.63, zoom:.078, punch:.88, shake:10},
          {at:0, type:'flash', life:.18, alpha:.29, color:'#fff2cf'},
          {at:0, type:'crack', origin:'ground', life:1.36, radius:440, width:4, color:'#4c423b'},
          {at:0, type:'ring', life:.67, radius:460, width:14, color:'#fff1cb'},
          {at:0, type:'burst', origin:'ground', shape:'smoke', count:37, speed:450, gravity:160, life:.93, size:25, fade:.75},
          {at:.05, type:'burst', shape:'debris', count:34, speed:500, gravity:530, life:1.12, size:12, fade:.46},
          {at:.09, type:'ring', life:.62, radius:370, width:9, color:'#ffb765'},
          {at:.17, type:'ring', life:.5, radius:280, width:5, color:'#fff5df'}
        ]},
      lightning:{id:'lightning', name:'Lightning', duration:1.62,
        palette:['#f3fcff','#a8f6ff','#50a6ff','#7362ec'],
        player:{type:'zap', at:.10, release:.43, strength:148, jitter:3.4, tint:'#75caff'}, events:[
          {at:.10, type:'sound', cue:'zap'},
          {at:.10, type:'camera', life:.53, zoom:.053, punch:.26, shake:9},
          {at:.10, type:'flash', life:.16, alpha:.39, color:'#eef8ff'},
          {at:.10, type:'bolt', life:.35, width:12, color:'#6d92ff', core:'#f7fdff'},
          {at:.10, type:'bolt', origin:'players', life:.33, width:9, color:'#54b8ff', core:'#ebffff'},
          {at:.10, type:'burst', origin:'players', shape:'spark', count:16, speed:290, gravity:330, life:.53, size:12, fade:.55},
          {at:.11, type:'ring', life:.58, radius:230, width:8, color:'#a8f6ff'},
          {at:.14, type:'streak', life:.49, radius:355, width:6, color:'#a8f6ff'},
          {at:.40, type:'burst', origin:'players', shape:'spark', count:9, speed:230, gravity:440, life:.53, size:10, fade:.5}
        ]},
      meteor:{id:'meteor', name:'Meteor', duration:2.11,
        palette:['#fff1a3','#ffbb48','#ff7228','#e74233','#7f4543'],
        player:{type:'launch', at:.52, strength:690, lift:300, trail:[
          {shape:'debris', count:2, speed:180, gravity:430, life:.37, size:8, fade:.72},
          {shape:'smoke', count:1, speed:110, gravity:-80, life:.42, size:14, fade:.82}]}, events:[
          {at:0, type:'sound', cue:'whoosh'},
          {at:0, type:'meteor', life:.52, radius:43, color:'#ff7130', core:'#fff3b0'},
          {at:.52, type:'sound', cue:'fire'},
          {at:.52, type:'flash', life:.21, alpha:.34, color:'#ffdbad'},
          {at:.52, type:'camera', life:.78, zoom:.087, punch:.93, shake:13},
          {at:.52, type:'ring', life:.61, radius:270, width:13, color:'#ffc75b'},
          {at:.52, type:'burst', shape:'smoke', count:26, speed:176, gravity:-85, life:1.36, size:48, fade:.9,
            palette:['#633f42','#88524b','#a76759']},
          {at:.52, type:'burst', shape:'flame', count:38, speed:355, gravity:-36, life:.88, size:26, fade:.58},
          {at:.58, type:'burst', shape:'spark', count:48, speed:535, gravity:465, life:1.36, size:11, fade:.65}
        ]},
      blackHole:{id:'blackHole', name:'Black Hole', duration:2.35,
        palette:['#120f2a','#7263bf','#be90ff','#e8c8ff','#d7fffc'],
        player:{type:'pull', at:.12, release:1.37, lift:126, spin:5.5, strength:375, tint:'#c8a4ff'}, events:[
          {at:0, type:'sound', cue:'pull'},
          {at:0, type:'vortex', life:1.38, radius:121, width:8, color:'#160f2b', core:'#cb9fff'},
          {at:0, type:'camera', life:1.38, zoom:.053, punch:.62, shake:2.5},
          {at:.02, type:'burst', shape:'spark', flow:'inward', count:62, radius:310, speed:150, gravity:0, life:1.36, size:10, fade:.22},
          {at:.28, type:'burst', shape:'debris', flow:'inward', count:36, radius:245, speed:120, gravity:0, life:1.10, size:15, fade:.2},
          {at:1.37, type:'sound', cue:'pop'},
          {at:1.37, type:'flash', life:.19, alpha:.24, color:'#edd5ff'},
          {at:1.37, type:'ring', life:.70, radius:330, width:14, color:'#e8caff'},
          {at:1.37, type:'burst', shape:'spark', count:42, speed:400, gravity:210, life:.90, size:11, fade:.65}
        ]},
      levitate:{id:'levitate', name:'Levitate', duration:2.37,
        palette:['#fff3ba','#ffb8d7','#d6b3ff','#9ee8ff','#9af0d3'],
        player:{type:'levitate', at:.04, release:1.52, lift:127, spin:.85, strength:72, tint:'#fff1bf'}, events:[
          {at:0, type:'sound', cue:'chime'},
          {at:0, type:'camera', life:1.45, zoom:.023, punch:0, shake:0},
          {at:0, type:'ring', life:1.21, radius:240, width:7, color:'#ffe0ec'},
          {at:.06, type:'burst', shape:'spark', flow:'rise', count:29, speed:145, gravity:-54, life:1.9, size:13, fade:.48},
          {at:.10, type:'burst', origin:'players', shape:'spark', flow:'rise', count:23, speed:100, gravity:-76, life:1.75, size:15, fade:.58},
          {at:.58, type:'burst', origin:'players', shape:'spark', flow:'rise', count:19, speed:105, gravity:-40, life:1.39, size:10, fade:.62},
          {at:1.94, type:'sound', cue:'landing'},
          {at:1.94, type:'ring', origin:'playersGround', life:.38, radius:45, width:4, color:'#ffe8bd'}
        ]},
      ice:{id:'ice', name:'Ice', duration:2.01,
        palette:['#f3feff','#a0efff','#77c7f7','#4284cb','#b1c8ff'],
        player:{type:'freeze', at:.22, release:1.03, strength:112, tint:'#b6edff'}, events:[
          {at:0, type:'sound', cue:'frost'},
          {at:0, type:'wave', origin:'ground', life:.73, radius:940, width:70, color:'#a8eaff', core:'#ecfcff'},
          {at:.13, type:'flash', life:.25, alpha:.21, color:'#d8f5ff'},
          {at:.19, type:'camera', life:.62, zoom:.043, punch:.31, shake:4},
          {at:.25, type:'burst', origin:'playersGround', shape:'shard', flow:'rise', count:11, speed:100, gravity:110, life:.72, size:12, fade:.58},
          {at:1.03, type:'sound', cue:'shatter'},
          {at:1.03, type:'ring', origin:'players', life:.51, radius:110, width:8, color:'#e8faff'},
          {at:1.03, type:'burst', origin:'players', shape:'shard', count:28, speed:285, gravity:470, life:.80, size:19, fade:.48},
          {at:1.05, type:'burst', shape:'shard', count:34, speed:345, gravity:420, life:.85, size:17, fade:.53}
        ]},
      nuke:{id:'nuke', name:'Nuke', duration:3.25,
        palette:['#fff9e7','#ffd878','#ff9d46','#db5a32','#966657'],
        player:{type:'launch', at:.14, strength:1020, lift:475, trail:[
          {shape:'debris', count:3, speed:200, gravity:480, life:.43, size:10, fade:.72},
          {shape:'smoke', count:1, speed:105, gravity:-90, life:.44, size:20, fade:.85}]}, events:[
          {at:.14, type:'sound', cue:'rumble'},
          {at:.14, type:'flash', life:.49, alpha:.48, color:'#fffdf4', vibrate:true},
          {at:.14, type:'camera', life:1.33, zoom:.102, punch:.91, shake:18},
          {at:.14, type:'cloud', life:2.89, radius:171, color:'#bf6950', core:'#fff0ba'},
          {at:.14, type:'ring', life:1.15, radius:680, width:23, color:'#fff0bc'},
          {at:.18, type:'crack', origin:'ground', life:1.82, radius:570, width:5, color:'#755045'},
          {at:.23, type:'streak', life:.67, radius:510, width:10, color:'#ffe8a2'},
          {at:.25, type:'burst', shape:'smoke', count:43, speed:265, gravity:-25, life:1.82, size:52, fade:.88,
            palette:['#865747','#b37559','#daa577','#f5c391']},
          {at:.27, type:'burst', shape:'flame', count:35, speed:380, gravity:-23, life:1.10, size:32, fade:.68},
          {at:.36, type:'burst', shape:'spark', count:59, speed:620, gravity:400, life:1.53, size:13, fade:.66}
        ]}
    },
    bot:{id:'bot', name:'Confetti', duration:1.18, palette:['#fff2c4','#f8cb6f','#e0eeee'], player:null, events:[
      {at:0, type:'sound', cue:'cheer'},
      {at:0, type:'camera', life:.58, zoom:.034, punch:.54, shake:3},
      {at:0, type:'ring', life:.43, radius:102, width:5, color:'#fff4d0'},
      {at:0, type:'burst', shape:'confetti', count:31, speed:220, gravity:330, life:.93, size:7, fade:.34}
    ]}
  }
};
let CFG = BASE_CFG;

const clamp = (value, low, high) => Math.max(low, Math.min(high, value));

function boot() {
  const params = new URLSearchParams(location.search);
  const auto = params.has('bots');
  const profile = new PlayerSave();
  const game = new Game(auto, auto ? params.get('left') || params.get('difficulty') || CFG.difficulty : null,
    Math.random, params.get('right') || params.get('difficulty') || CFG.difficulty,0,null,() => profile.data.hackerUnlocked);
  const debug = params.get('debug') === '1', record = params.get('record') === '1';
  game.botReadDebug = debug;
  const devMatch = game.auto || debug || record || ['left','right','difficulty'].some(key => params.has(key));
  if (record && !game.auto) game.recorder = new GoalRecorder();
  const root = document.getElementById('arena');
  const seedParam = params.get('seed');
  const seed = seedParam !== null && /^-?\d+$/.test(seedParam) ? Number(seedParam) : NaN;
  const seededConditions = Number.isFinite(seed);
  const rollConditions = stadiumConditionsRoller(seed);
  const conditions = rollConditions(profile.data.settings,seededConditions ? null : readLastStadium(),{loading:true});
  if (!seededConditions) rememberStadium(conditions);
  const audio = new GameAudio(profile.data.settings);
  game.audio = audio;
  game.settings = audio.settings;
  const input = new Input(root, audio.settings);
  const renderer = new Renderer(document.getElementById('pitch'), game, debug, null, false, conditions);
  game.motion = renderer.motion;
  const ui = new UI(game, input, audio, profile, !devMatch, params.get('dev') === '1', renderer, rollConditions, seededConditions);
  if (CFG.dev.allowed && params.get('items') === '1' && !game.auto) ui.openShop(true);
  const command = newCommand(), secondCommand = newCommand();
  window.matchGame = game;
  let previous = performance.now(), accumulator = 0, sample = 0, frames = 0, fps = 0;
  function frame(now) {
    const dt = Math.max(0,(now - previous) / 1000);
    previous = now;
    const cap = CFG.step * CFG.maxSteps;
    const frameTime = Math.min(dt,cap);
    // Presentation stays on the wall clock when simulation catch-up is capped.
    let discarded = Math.max(0,accumulator+dt-cap);
    if (ui.preview) {
      accumulator = Math.min(accumulator+dt,cap);
      while (ui.preview && accumulator + Number.EPSILON >= CFG.step) {
        ui.stepPreview(CFG.step,CFG.step+discarded);
        discarded = 0;
        accumulator -= CFG.step;
      }
      if (ui.preview) renderer.draw(frameTime,now,ui.preview);
      else accumulator = 0;
    } else if (ui.matchActive) {
      accumulator = Math.min(accumulator+dt,cap);
      while (accumulator + Number.EPSILON >= CFG.step) {
        const wasGoal = game.phase === 'goal';
        if (game.phase !== 'play' || game.freeze <= 0) {
          input.read(command,0);
          if (game.twoPlayers) input.read(secondCommand,1);
        }
        game.step(CFG.step,command,CFG.step+discarded,secondCommand);
        discarded = 0;
        accumulator -= CFG.step;
        if (wasGoal !== (game.phase === 'goal')) {
          if (wasGoal) input.clear();
          accumulator = 0;
          break;
        }
      }
      renderer.draw(frameTime,now);
    } else {
      accumulator = 0;
      if (ui.screen === ui.elements['shop-card']) {
        if (!renderer.menuPainted) renderer.drawMenu(0,game.loadout);
        ui.shop.draw(dt,now);
      }
      else renderer.drawMenu(frameTime,game.loadout);
    }
    sample += dt;
    frames++;
    if (sample >= CFG.fpsWindow) {
      fps = Math.round(frames / sample);
      frames = sample = 0;
    }
    ui.update(fps);
    requestAnimationFrame(frame);
  }
  new ResizeObserver(() => renderer.resize()).observe(root);
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) { ui.onHidden(); input.clear(); audio.quiet(); }
    else ui.refreshDaily();
    ui.syncWeatherAudio();
    previous = performance.now();
    accumulator = 0;
  });
  requestAnimationFrame(frame);
}
if (typeof document !== 'undefined') document.addEventListener('DOMContentLoaded', boot);
