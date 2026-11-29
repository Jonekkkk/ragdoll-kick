'use strict';
class GameAudio {
  constructor(settings) {
    this.settings = settings;
    this.context = null;
    this.voices = new Set();
    this.lastBounce = -Infinity;
    this.motion = matchMedia('(prefers-reduced-motion: reduce)');
  }

  unlock() {
    try {
      if (!this.context) {
        const AudioContext = window.AudioContext || window.webkitAudioContext;
        if (!AudioContext) return;
        const context = new AudioContext();
        this.context = context;
        this.master = context.createGain();
        this.master.gain.value = this.level();
        this.master.connect(context.destination);
        this.noiseBuffer = context.createBuffer(1,context.sampleRate,context.sampleRate);
        const samples = this.noiseBuffer.getChannelData(0);
        for (let i=0;i<samples.length;i++) samples[i] = Math.random()*2-1;
      }
      if (this.context.state !== 'running') this.context.resume().catch(() => {});
      this.applyWeather();
    } catch {}
  }

  level() { return this.settings.muted ? 0 : this.settings.volume; }

  applySettings() {
    const c = this.context;
    if (c) this.master.gain.setTargetAtTime(this.level(),c.currentTime,.025);
    if (!this.settings.vibration) this.vibrate(0);
  }

  setWeather(type,level,hidden) {
    this.weatherType=level ? type : null;
    this.weatherLevel=level;
    this.weatherHidden=hidden;
    this.applyWeather();
  }

  applyWeather() {
    const context=this.context, type=this.weatherType, old=this.weatherLoop;
    if (!context) return;
    const now=context.currentTime, fade=CFG.audio.weatherFade;
    if (this.weatherBus) this.weatherBus.gain.setValueAtTime(this.weatherHidden ? 0 : 1,now);
    if (!type && !old) return;
    if (old && old.type !== type) {
      old.gain.gain.setTargetAtTime(0,now,fade);
      old.source.stop(now+fade*6);
      this.weatherLoop=null;
    }
    if (!type) return;
    const tuning=CFG.audio.weather[type];
    if (!this.weatherLoop) {
      if (!this.weatherBus) {
        this.weatherBus=context.createGain();
        this.weatherBus.connect(this.master);
      }
      const source=context.createBufferSource(), filter=context.createBiquadFilter(), gain=context.createGain();
      source.buffer=this.noiseBuffer;
      source.loop=true;
      filter.type='bandpass';
      filter.Q.value=.55;
      filter.frequency.value=tuning.frequency;
      gain.gain.value=0;
      source.connect(filter).connect(gain).connect(this.weatherBus);
      source.onended=() => { source.disconnect(); filter.disconnect(); gain.disconnect(); };
      source.start();
      this.weatherLoop={type,source,gain,level:0};
    }
    if (this.weatherLoop.level === this.weatherLevel) return;
    this.weatherLoop.level=this.weatherLevel;
    this.weatherLoop.gain.gain.setTargetAtTime(tuning.gain*this.weatherLevel,now,fade);
  }

  quiet() {
    for (const source of this.voices) source.stop();
    this.voices.clear();
    this.vibrate(0);
  }

  vibrate(duration) {
    if (navigator.vibrate && (duration === 0 || (this.settings.vibration && !this.motion.matches))) {
      navigator.vibrate(duration);
    }
  }

  available() {
    return this.context?.state === 'running' && this.level() > 0 && this.voices.size < CFG.audio.voiceLimit;
  }

  voice(source, output, start, duration, volume, attack) {
    const gain = this.context.createGain();
    const end = start+duration;
    gain.gain.setValueAtTime(.001,start);
    gain.gain.exponentialRampToValueAtTime(volume,start+attack);
    gain.gain.exponentialRampToValueAtTime(.001,end);
    output.connect(gain);
    gain.connect(this.master);
    this.voices.add(source);
    source.onended = () => {
      this.voices.delete(source);
      source.disconnect();
      if (output !== source) output.disconnect();
      gain.disconnect();
    };
    source.start(start);
    source.stop(end);
  }

  tone(from,to,duration,volume,type='triangle',delay=0) {
    if (!this.available()) return;
    const c = this.context, start = c.currentTime+delay;
    const source = c.createOscillator();
    source.type = type;
    source.frequency.setValueAtTime(from,start);
    source.frequency.exponentialRampToValueAtTime(to,start+duration);
    this.voice(source,source,start,duration,volume,.008);
  }

  noise(from,to,duration,volume,attack=.02,delay=0) {
    if (!this.available()) return;
    const c = this.context, start = c.currentTime+delay;
    const source = c.createBufferSource();
    source.buffer = this.noiseBuffer;
    source.loop = duration > this.noiseBuffer.duration;
    const filter = c.createBiquadFilter();
    filter.type = 'bandpass';
    filter.Q.value = .55;
    filter.frequency.setValueAtTime(from,start);
    filter.frequency.exponentialRampToValueAtTime(to,start+duration);
    source.connect(filter);
    this.voice(source,filter,start,duration,volume,attack);
  }

  bounce(speed) {
    if (!this.available()) return;
    const now = this.context.currentTime;
    if (now-this.lastBounce < CFG.audio.bounceGap) return;
    this.lastBounce = now;
    const strength = clamp(speed/CFG.ball.hardHit,0,1);
    const pitch = 132+strength*180;
    this.tone(pitch,pitch*.64,.08,.035+.07*strength);
  }

  kick(speed) {
    const strength = clamp(speed/CFG.ball.kickImpulse,0,1);
    this.tone(115+60*strength,46,.13,.11+.10*strength);
  }

  whoosh(power) { this.noise(2150,480,.15,.14*power); }
  flex(pitch) {
    this.noise(1850,530,.12,.052);
    this.tone(pitch,pitch*1.28,.14,.065,'sine',.045);
  }
  countdown(count) { this.tone(count ? 530 : 880,count ? 500 : 880,count ? .10 : .20,.12,'sine'); }
  tap() { this.tone(490,320,.06,.075,'sine'); }
  pickup() {
    this.tone(650,780,.11,.12);
    this.tone(990,1140,.17,.12,'triangle',.07);
  }
  celebrate(cue) {
    for (const [wave,from,to,duration,volume,delay,attack] of CFG.goal.sounds[cue]) {
      if (wave === 'noise') this.noise(from,to,duration,volume,attack,delay);
      else this.tone(from,to,duration,volume,wave,delay);
    }
  }
}
