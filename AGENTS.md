# Ragdoll Kick (working title)

An original, offline 2D mobile browser football game with wobbly ragdoll stickmen. Score against the opposing player in a small 1v1 arena. Matches last 60 seconds, with sudden death on a tie and power-up orbs during play. Play vs Bot, share one phone in 2 Players, or practice solo in Training.

## Goal

Match Block Dunk's snappy feel and replayability. Make the first five seconds fun with responsive controls, instant restarts, short matches, frequent rewards, unlockable cosmetics, flashy goal explosions and daily goals.

## Tech

- HTML, CSS, plain JavaScript and Canvas 2D. No libraries, build step, web fonts or external assets. Run from a local HTTP server.
- Game files `index.html`, `style.css`, `js/version.js`, `js/main.js`, `js/game.js`, `js/physics.js`, `js/player.js`, `js/ragdoll.js`, `js/ball.js`, `js/bot.js`, `js/input.js`, `js/fx.js`, `js/audio.js`, `js/save.js`, `js/ui.js`, `js/shop.js`, `js/themes.js` and `js/daily.js`.
- Dev-only files `serve.py`, `tools/ui-smoke.mjs` and `docs/NOTES.md`. Tell me before adding files.
- Keep tuning in the commented `BASE_CFG` in `js/main.js`. Game logic reads the active `CFG`.
- Fixed 1/120 s physics with an accumulator and capped steps. Scale a fixed logical world to fit and stay sharp at high DPI. Cache static scenery on an offscreen canvas, avoid allocations in the loop, avoid `shadowBlur` and cap particles.
- If `reference/ragdoll.js` exists, reuse its stable Verlet ragdoll by copying and adapting it into `js/ragdoll.js`. Never edit `reference/`.

## Characters

- Default human is white with a dark outline and face. The bot is charcoal with a white face. Seat a filled round head directly on the thin torso. Use round-capped line limbs, dot eyes and a small arc smile.
- Keep the active pose for wobble, lean, head lag, landing squash, floppy limbs and kick wind-up and swing. Use the full Verlet pose for knockdowns and blend back into the active pose.
- Draw a small flat arrow above the human player's head.

## Look

- Day stadium with soft blue sky, plain clouds, flat unlit floodlight towers and a muted green pitch with subtle stripes and thin white markings.
- Cache three evenly spaced crowd tiers with dark head-and-shoulder silhouettes on a regular grid, slight head variation and eight muted shirt colors.
- Use flat white goal frames, plain net grids, a dark ad band with the game name, and a slim flat dark HUD with white scores and small player markers. Keep the joystick and aim arrow minimal.

## Controls

One floating joystick starts anywhere on the selected logical half of the pitch in solo play, left by default. It accepts touch or mouse. Drag to move. Pull and release to kick in the indicated direction, with power based on distance between the CFG dead zone and cap. A mostly upward release jumps. Release a second upward pull after takeoff to air jump. The aim arrow shows while pulling.

Kicks share a short wind-up, burst, swing and cooldown on the ground or in the air. A single body overlap during the swing can send the ball along the pull direction. Bots use the same kick. Test with A/D to move, W to jump, J to kick forward and P or Escape to pause.

## Mobile

Play in landscape. In portrait the game rotates itself 90 degrees with CSS and maps input through that rotation. Settings offers fullscreen where supported. Respect safe areas, disable page scroll, zoom and text selection, and pause when the tab is hidden.

## Feel

Hit pause, goal slow motion, screen shake, squash and stretch, dust, trails, popups, synthesized Web Audio and vibration on big moments. Respect reduced motion.

## Progress

`js/save.js` persists coins, XP and level, cosmetics, daily rewards, quests, achievements, stats and settings in a versioned profile. It uses IndexedDB transactions with a localStorage snapshot and handles missing or corrupt data.

## Inspiration

Block Dunk is the reference for feel. Its wobbly, quick-recovering dolls, soft shadows, bright colors, bold rounded UI, packed stands and joystick flicks make short matches worth replaying. Unlockable score effects, coin-bought skins, hats, uniforms and gear with rarity colors, daily rewards, quests, XP, modifiers, snappy audio, vibration and a first-time tutorial give players reasons to return. Use original art, name and code. Do not build online play or multiple languages.

## Rules

- The art direction is final. Do not change visuals unless a prompt explicitly asks for it. Keep new features visually consistent with this style.
- Keep existing behavior working when adding features.
- Do not add things I did not ask for in the current prompt.
- Read only the files a task needs. Do not re-read unrelated files, and keep test output short.
- docs/NOTES.md holds detailed notes and test procedures per area. Read the relevant section when a task touches that area, and update that section (not AGENTS.md) when you change it. Keep AGENTS.md short.
- Before reporting, syntax-check the browser scripts and test the game at desktop and phone sizes. Check stability and run `node tools/ui-smoke.mjs` against the dev server. For changes to physics, bots or the ball, also run `node tools/ui-smoke.mjs --simulation` and `node tools/ui-smoke.mjs --dribble`.
- From the project root in PowerShell, start `serve.py` with the command below. Stop every server or process you start at the end.
- On every commit, update the build id in js/version.js.
- Report briefly what changed, what was tested and what to check on a physical phone.

```powershell
& "$env:USERPROFILE\.cache\codex-runtimes\codex-primary-runtime\dependencies\python\python.exe" .\serve.py
```
