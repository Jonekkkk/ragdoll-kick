"use strict";

const PLAYER_KEYS = [
  {left:["KeyA"], right:["KeyD"], jump:["KeyW"], kick:"KeyJ"},
  {left:["ArrowLeft"], right:["ArrowRight"], jump:["ArrowUp"], kick:"KeyL"}
];
const SOLO_KEYS = {left:["KeyA","ArrowLeft"], right:["KeyD","ArrowRight"], jump:["KeyW","ArrowUp"], kick:"KeyJ"};

class Input {
  constructor(root, settings) {
    this.settings = settings;
    this.root = root;
    this.controls = document.getElementById("match-controls");
    this.veil = document.getElementById("veil");
    this.players = Array.from(this.controls.querySelectorAll(".stick"), stick => new PlayerInput(root,stick));
    this.setMode(false);
    this.applySettings();
    root.addEventListener("pointerdown", event => this.down(event));
    root.addEventListener("pointermove", event => this.pointer(event)?.movePointer(event,this));
    for (const type of ["pointerup","pointercancel","lostpointercapture"]) {
      root.addEventListener(type, event => this.pointer(event)?.release(event,this));
    }
    root.addEventListener("contextmenu", event => event.preventDefault());
    window.addEventListener("keydown", event => this.key(event, true));
    window.addEventListener("keyup", event => this.key(event, false));
    window.addEventListener("blur", () => this.clear());
    window.addEventListener("resize", () => this.clear());
  }

  applySettings() {
    this.size = this.settings.joystickSize / 100;
    this.controls.style.setProperty("--stick-size", this.size);
    this.controls.dataset.side = this.settings.joystickSide;
  }

  setMode(twoPlayers) {
    this.twoPlayers = twoPlayers;
    this.controls.classList.toggle("two-players",twoPlayers);
    this.players[0].floating = twoPlayers;
    this.clear();
  }

  clear() {
    for (const player of this.players) player.clear();
  }

  key(event, pressed) {
    if (this.veil.dataset.active === "true" || event.altKey || event.ctrlKey || event.metaKey) {
      if (!pressed) for (const player of this.players) player.keys.delete(event.code);
      return;
    }
    this.players[0].key(event,pressed,this.twoPlayers ? PLAYER_KEYS[0] : SOLO_KEYS);
    if (this.twoPlayers) this.players[1].key(event,pressed,PLAYER_KEYS[1]);
  }

  // Invert either quarter-turn so both the half and the pull stay relative to the pitch.
  position(event) {
    const bounds = this.root.getBoundingClientRect();
    if (this.turn > 0) {
      this.localX = event.clientY - bounds.top;
      this.localY = bounds.right - event.clientX;
    } else if (this.turn < 0) {
      this.localX = bounds.bottom - event.clientY;
      this.localY = event.clientX - bounds.left;
    } else {
      this.localX = event.clientX - bounds.left;
      this.localY = event.clientY - bounds.top;
    }
  }

  down(event) {
    if (this.veil.dataset.active === "true" || event.button !== 0 || event.target.closest("button, #practice-tools") || this.pointer(event)) return;
    const transform = getComputedStyle(this.root).transform;
    this.turn = transform === "none" ? 0 : Math.sign(new DOMMatrixReadOnly(transform).b);
    this.position(event);
    const rightHalf = this.localX >= this.root.clientWidth / 2;
    if (!this.twoPlayers && rightHalf !== (this.settings.joystickSide === "right")) return;
    this.players[this.twoPlayers && rightHalf ? 1 : 0].down(event,this.localX,this.localY);
  }

  pointer(event) {
    const id = event.pointerId;
    if (this.players[0].stickId === id) return this.players[0];
    if (this.players[1].stickId === id) return this.players[1];
    return null;
  }

  get hasPointer() {
    return this.players[0].stickId !== null || this.players[1].stickId !== null;
  }

  read(command, player=0) {
    this.players[player].read(command, this.twoPlayers ? PLAYER_KEYS[player] : SOLO_KEYS);
  }
}

class PlayerInput {
  constructor(root, stick) {
    this.root = root;
    this.stick = stick;
    this.knob = stick.querySelector(".knob");
    this.arrow = stick.querySelector(".aim-arrow");
    this.floating = true;
    this.keys = new Set();
    this.stickId = null;
  }

  resetStick() {
    this.stickId = null;
    this.dx = this.dy = this.distance = 0;
    this.stick.style.left = this.stick.style.top = this.stick.style.right = this.stick.style.bottom = "";
    this.knob.style.transform = "";
    this.arrow.hidden = true;
    this.stick.hidden = this.floating;
  }

  clear() {
    const pointer = this.stickId;
    this.resetStick();
    if (pointer != null && this.root.hasPointerCapture(pointer)) this.root.releasePointerCapture(pointer);
    this.keys.clear();
    this.jump = this.kick = this.pulled = false;
    this.aimX = this.aimY = 0;
    this.power = 1;
  }

  key(event, pressed, controls) {
    const code = event.code;
    if (!pressed) this.keys.delete(code);
    if (code !== controls.kick && !controls.left.includes(code) && !controls.right.includes(code) &&
        !controls.jump.includes(code)) return;
    event.preventDefault();
    if (!pressed || event.repeat || this.keys.has(code)) return;
    this.keys.add(code);
    if (controls.jump.includes(code)) this.jump = true;
    if (code === controls.kick) {
      this.kick = true;
      this.pulled = false;
      this.aimX = this.horizontal(controls);
      this.aimY = this.aimX ? CFG.input.defaultAimY : 0;
      this.power = 1;
    }
  }

  horizontal(controls) {
    return Number(this.keys.has(controls.right[0]) || this.keys.has(controls.right[1]))
      - Number(this.keys.has(controls.left[0]) || this.keys.has(controls.left[1]));
  }

  down(event, x, y) {
    if (this.stickId !== null) return;
    this.stickId = event.pointerId;
    this.originX = x;
    this.originY = y;
    this.stick.hidden = false;
    const radius = this.stick.offsetWidth / 2;
    this.stick.style.left = (this.originX - radius) + "px";
    this.stick.style.top = (this.originY - radius) + "px";
    this.stick.style.right = this.stick.style.bottom = "auto";
    this.root.setPointerCapture(event.pointerId);
    event.preventDefault();
  }

  samplePull(event, input) {
    input.position(event);
    this.dx = (input.localX - this.originX) / input.size;
    this.dy = (input.localY - this.originY) / input.size;
    this.distance = Math.hypot(this.dx, this.dy);
  }

  movePointer(event, input) {
    this.samplePull(event,input);
    const scale = Math.max(CFG.input.stickRadius, this.distance);
    const travel = (this.stick.clientWidth - this.knob.offsetWidth) / 2;
    this.knob.style.transform = "translate(" + this.dx / scale * travel + "px," + this.dy / scale * travel + "px)";
    this.arrow.hidden = this.distance <= CFG.input.pullDeadZone;
    if (!this.arrow.hidden) this.arrow.style.transform = "rotate(" + Math.atan2(this.dy, this.dx) + "rad)";
  }

  release(event, input) {
    if (event.type === "pointerup" && input.veil.dataset.active !== "true") {
      this.samplePull(event,input);
      releasePull(this,this.dx,this.dy);
    }
    this.resetStick();
  }

  get stickX() { return this.dx / Math.max(CFG.input.stickRadius, this.distance); }
  get stickY() { return this.dy / Math.max(CFG.input.stickRadius, this.distance); }

  read(command, controls) {
    const x = this.horizontal(controls) || this.stickX;
    command.move = Math.abs(x) > CFG.input.deadZone ? x : 0;
    command.aimX = this.aimX;
    command.aimY = this.aimY;
    command.power = this.power;
    command.jump = this.jump;
    command.kick = this.kick;
    command.pulled = this.pulled;
    this.jump = this.kick = this.pulled = false;
  }
}

function releasePull(out,dx,dy) {
  const distance = Math.hypot(dx,dy);
  const config = CFG.input;
  if (distance > config.pullDeadZone) {
    const x = dx / distance, y = dy / distance;
    if (y <= -config.jumpUp) out.jump = true;
    else {
      out.kick = true;
      out.pulled = true;
      out.aimX = x;
      out.aimY = y;
      const pull = clamp((distance - config.pullDeadZone) / (config.pullFull - config.pullDeadZone), 0, 1);
      out.power = CFG.kick.minPower + (1 - CFG.kick.minPower) * pull;
    }
  }
}
