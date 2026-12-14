/**
 * 8 BALL POOL HD — PRO EDITION
 * Rendu Retina ultra-fluide (cache table offscreen), Audio Web Audio réaliste,
 * FX visuels (particules, ondes de choc, textes flottants, screen-shake) et Progression (XP/Niveaux/Queues).
 */

// --- 1. SYSTÈME DE PROGRESSION & QUEUES DÉBLOQUABLES (localStorage) ---
const CUE_SKINS = [
  { id: 'erable',     minScore: 0,    minLevel: 1, name: 'Érable Classique', guideLen: 95,  bounceLen: 55,  forceMult: 0.98, spinMult: 0.95, shotClockSec: 30, stats: { force: 5, aim: 4, spin: 4, time: 5 }, tip: '#38bdf8', shaft: ['#d97706', '#fef3c7'], butt: '#1e1b4b', accent: '#f59e0b', glow: null,      pattern: 'classic' },
  { id: 'carbone',    minScore: 50,   minLevel: 2, name: 'Carbone Pro',      guideLen: 125, bounceLen: 85,  forceMult: 1.00, spinMult: 1.05, shotClockSec: 32, stats: { force: 6, aim: 6, spin: 6, time: 6 }, tip: '#22d3ee', shaft: ['#334155', '#94a3b8'], butt: '#0f172a', accent: '#38bdf8', glow: '#38bdf8', pattern: 'carbon'  },
  { id: 'dragon',     minScore: 150,  minLevel: 3, name: 'Dragon Feu',       guideLen: 150, bounceLen: 115, forceMult: 1.03, spinMult: 1.12, shotClockSec: 34, stats: { force: 7, aim: 7, spin: 7, time: 7 }, tip: '#fb7185', shaft: ['#991b1b', '#fde047'], butt: '#450a0a', accent: '#f97316', glow: '#f97316', pattern: 'flames'  },
  { id: 'or_royal',   minScore: 300,  minLevel: 4, name: 'Or Royal',         guideLen: 175, bounceLen: 145, forceMult: 1.05, spinMult: 1.18, shotClockSec: 36, stats: { force: 8, aim: 8, spin: 8, time: 8 }, tip: '#fbbf24', shaft: ['#b45309', '#fef08a'], butt: '#290f02', accent: '#fde047', glow: '#fbbf24', pattern: 'royal'   },
  { id: 'cyber_neon', minScore: 600,  minLevel: 5, name: 'Cyber Néon',       guideLen: 195, bounceLen: 175, forceMult: 1.07, spinMult: 1.24, shotClockSec: 38, stats: { force: 9, aim: 9, spin: 9, time: 9 }, tip: '#22d3ee', shaft: ['#0284c7', '#e879f9'], butt: '#09090b', accent: '#22d3ee', glow: '#e879f9', pattern: 'neon'    },
  { id: 'galaxie',    minScore: 1000, minLevel: 7, name: 'Galaxie Diamant',  guideLen: 220, bounceLen: 210, forceMult: 1.10, spinMult: 1.32, shotClockSec: 40, stats: { force: 10, aim: 10, spin: 10, time: 10 }, tip: '#c084fc', shaft: ['#4c1d95', '#e0e7ff'], butt: '#020617', accent: '#a78bfa', glow: '#a78bfa', pattern: 'galaxy'  }
];

class PlayerProfile {
  constructor() {
    const defaults = { level: 1, xp: 0, coins: 100, wins: 0 };
    let parsed = null;
    try {
      const raw = localStorage.getItem('pool_hd_profile_v2');
      if (raw) {
        const obj = JSON.parse(raw);
        if (obj && typeof obj === 'object' && !Array.isArray(obj)) parsed = obj;
      }
    } catch (_) {
      parsed = null;
    }
    const validInt = (val, min, fallback) =>
      (typeof val === 'number' && Number.isFinite(val) && val >= min) ? Math.floor(val) : fallback;

    const base = parsed ? { ...parsed } : {};
    this.data = {
      ...base,
      level: validInt(parsed?.level, 1, defaults.level),
      xp:    validInt(parsed?.xp,    0, defaults.xp),
      coins: validInt(parsed?.coins, 0, defaults.coins),
      wins:  validInt(parsed?.wins,  0, defaults.wins)
    };
  }

  save() {
    try {
      localStorage.setItem('pool_hd_profile_v2', JSON.stringify(this.data));
    } catch (_) {
      // Mode navigation privée strict ou quota dépassé : conservation en mémoire
    }
  }

  xpForNextLevel() {
    return 100 + (this.data.level - 1) * 60;
  }

  addRewards(xp, coins = 0) {
    this.data.xp += xp;
    this.data.coins += coins;
    let leveledUp = false;
    while (this.data.xp >= this.xpForNextLevel()) {
      this.data.xp -= this.xpForNextLevel();
      this.data.level++;
      this.data.coins += 100;
      leveledUp = true;
    }
    this.save();
    return leveledUp;
  }

  isCueUnlocked(skin) {
    const pts = this.data.rankPoints || 0;
    const owned = Array.isArray(this.data.ownedCues) && this.data.ownedCues.includes(skin.id);
    return owned || pts >= skin.minScore || this.data.level >= skin.minLevel;
  }

  getUnlockedCues() {
    return CUE_SKINS.filter((s) => this.isCueUnlocked(s));
  }

  getActiveCue() {
    const unlocked = this.getUnlockedCues();
    if (this.data.selectedCue) {
      const chosen = unlocked.find((s) => s.id === this.data.selectedCue);
      if (chosen) return chosen;
    }
    return unlocked[unlocked.length - 1] || CUE_SKINS[0];
  }
}

class RewardManager {
  constructor(profile, rules = POOL_RULES) {
    this.profile = profile;
    this.rules = rules;
    this.rewardedTurns = new Set();
    this.rewardedGames = new Set();
  }

  handleGoodTurn({ player, pots, combo, gameId, turnId, x, y, vsAI = true }) {
    // Pas de récompense en mode 2 joueurs (sinon on peut farmer en jouant contre soi-même)
    if (!vsAI || player !== 1 || !pots || pots <= 0) {
      return { awarded: false, xpGain: 0, coinGain: 0, leveledUp: false, combo: 0 };
    }
    const turnKey = `${gameId}:${turnId}`;
    if (this.rewardedTurns.has(turnKey)) {
      return { awarded: false, xpGain: 0, coinGain: 0, leveledUp: false, combo };
    }
    this.rewardedTurns.add(turnKey);
    const xpGain = pots * this.rules.xpPerValidPot;
    const coinGain = pots * this.rules.coinsPerValidPot;
    const leveledUp = this.profile.addRewards(xpGain, coinGain);
    return { awarded: true, xpGain, coinGain, leveledUp, combo, x, y };
  }

  handleGameOver({ winner, gameId, vsAI, aiDifficulty }) {
    const gameKey = String(gameId);
    if (this.rewardedGames.has(gameKey)) {
      return { awarded: false, xpGain: 0, coinGain: 0, leveledUp: false, rewardText: '' };
    }
    this.rewardedGames.add(gameKey);

    if (!vsAI) {
      return { awarded: true, xpGain: 0, coinGain: 0, leveledUp: false, rewardText: 'Partie amicale : sans récompense' };
    }
    this.profile.data.gamesPlayed = (this.profile.data.gamesPlayed || 0) + 1;

    if (winner === 1) {
      const bonusMap = { easy: [80, 30], pro: [140, 60], master: [220, 120] };
      const [xpGain, coinGain] = bonusMap[aiDifficulty] || [140, 60];
      this.profile.data.wins++;
      const leveledUp = this.profile.addRewards(xpGain, coinGain);
      const rewardText = `+${xpGain} XP • +${coinGain} 🪙` + (leveledUp ? ` • NIVEAU ${this.profile.data.level} !` : '');
      return { awarded: true, xpGain, coinGain, leveledUp, rewardText };
    }

    this.profile.addRewards(20, 0);
    return { awarded: true, xpGain: 20, coinGain: 0, leveledUp: false, rewardText: '+20 XP (Participation)' };
  }
}

// --- 2. MOTEUR AUDIO PREMIUM (spatialisation stéréo, réverbération de salle, roulement continu) ---
class PoolAudio {
  constructor() {
    this._enabled = true;
    this.ctx = null;
    this.noiseBuffer = null;
    this.loopNoise = null;
    this.master = null;
    this.masterComp = null;
    this.reverb = null;
    this.reverbIn = null;
    this.rolling = null;
    this._recent = {};
  }

  get enabled() { return this._enabled; }
  set enabled(v) {
    this._enabled = Boolean(v);
    if (this.master && this.ctx) {
      this.master.gain.setTargetAtTime(this._enabled ? 1 : 0, this.ctx.currentTime, 0.02);
    }
    if (!this._enabled) this.setRolling(0);
  }

  _init() {
    if (!this.ctx) {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (!AudioCtx) return;
      this.ctx = new AudioCtx();
      const c = this.ctx;
      // Compresseur doux pour éviter toute saturation lors de la casse
      this.masterComp = c.createDynamicsCompressor();
      this.masterComp.threshold.setValueAtTime(-14, c.currentTime);
      this.masterComp.knee.setValueAtTime(10, c.currentTime);
      this.masterComp.ratio.setValueAtTime(4, c.currentTime);
      this.masterComp.connect(c.destination);
      this.master = c.createGain();
      this.master.gain.value = this._enabled ? 1 : 0;
      this.master.connect(this.masterComp);

      // Réverbération courte de « salle de billard » (réponse impulsionnelle générée, aucun fichier)
      const irLen = Math.floor(c.sampleRate * 1.1);
      const ir = c.createBuffer(2, irLen, c.sampleRate);
      for (let ch = 0; ch < 2; ch++) {
        const d = ir.getChannelData(ch);
        for (let i = 0; i < irLen; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / irLen, 3.2);
      }
      this.reverb = c.createConvolver();
      this.reverb.buffer = ir;
      this.reverbIn = c.createGain();
      this.reverbIn.gain.value = 0.55;
      this.reverbIn.connect(this.reverb);
      this.reverb.connect(this.master);

      const len = Math.floor(c.sampleRate * 0.25);
      this.noiseBuffer = c.createBuffer(1, len, c.sampleRate);
      const data = this.noiseBuffer.getChannelData(0);
      for (let i = 0; i < len; i++) data[i] = (Math.random() * 2 - 1) * Math.exp(-i / (len * 0.35));

      // Bruit continu (bouclé) pour le roulement des billes sur le drap
      const loopLen = Math.floor(c.sampleRate * 2);
      this.loopNoise = c.createBuffer(1, loopLen, c.sampleRate);
      const ld = this.loopNoise.getChannelData(0);
      let last = 0;
      for (let i = 0; i < loopLen; i++) {
        last = last * 0.96 + (Math.random() * 2 - 1) * 0.04; // bruit « brun » feutré
        ld[i] = last * 6;
      }
    }
    if (this.ctx && this.ctx.state === 'suspended') this.ctx.resume().catch(() => {});
  }

  _ready() {
    if (!this._enabled) return false;
    this._init();
    return Boolean(this.ctx);
  }

  // Évite l'avalanche de sons simultanés (casse) : au plus `max` sons d'un type par fenêtre de 60 ms
  _throttle(key, max = 8) {
    const now = this.ctx.currentTime;
    const arr = (this._recent[key] || []).filter((t) => now - t < 0.06);
    if (arr.length >= max) { this._recent[key] = arr; return false; }
    arr.push(now);
    this._recent[key] = arr;
    return true;
  }

  panFromX(x) {
    if (typeof x !== 'number') return 0;
    return Math.max(-0.8, Math.min(0.8, (x / POOL_CONFIG.CANVAS_W) * 2 - 1)) * 0.75;
  }

  // Sortie d'un son : panoramique stéréo + envoi réverbération
  _out(pan = 0, wet = 0.15) {
    const c = this.ctx;
    const g = c.createGain();
    if (typeof c.createStereoPanner === 'function') {
      const p = c.createStereoPanner();
      p.pan.value = pan;
      g.connect(p);
      p.connect(this.master);
    } else {
      g.connect(this.master);
    }
    if (wet > 0 && this.reverbIn) {
      const send = c.createGain();
      send.gain.value = wet;
      g.connect(send);
      send.connect(this.reverbIn);
    }
    return g;
  }

  _noiseBurst(out, { type = 'bandpass', freq = 2000, q = 1, vol = 0.3, dur = 0.02, at = 0, freqEnd = null }) {
    const c = this.ctx;
    const now = c.currentTime + at;
    const src = c.createBufferSource();
    src.buffer = this.noiseBuffer;
    const f = c.createBiquadFilter();
    f.type = type;
    f.frequency.setValueAtTime(freq, now);
    if (freqEnd) f.frequency.exponentialRampToValueAtTime(freqEnd, now + dur);
    f.Q.setValueAtTime(q, now);
    const g = c.createGain();
    g.gain.setValueAtTime(vol, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + dur);
    src.connect(f);
    f.connect(g);
    g.connect(out);
    src.start(now);
    src.stop(now + dur + 0.02);
  }

  _tone(out, { type = 'sine', f0, f1 = null, vol = 0.2, dur = 0.1, at = 0, attack = 0.002 }) {
    const c = this.ctx;
    const now = c.currentTime + at;
    const osc = c.createOscillator();
    const g = c.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(f0, now);
    if (f1) osc.frequency.exponentialRampToValueAtTime(f1, now + dur);
    g.gain.setValueAtTime(0.0001, now);
    g.gain.exponentialRampToValueAtTime(vol, now + attack);
    g.gain.exponentialRampToValueAtTime(0.001, now + dur);
    osc.connect(g);
    g.connect(out);
    osc.start(now);
    osc.stop(now + dur + 0.02);
  }

  // Choc bille contre bille (résine phénolique : clic sec + deux partiels cristallins)
  playBallHit(intensity = 0.7, x) {
    if (!this._ready() || intensity < 0.03 || !this._throttle('ball', 9)) return;
    const clamped = Math.max(0.05, Math.min(1, intensity));
    const vol = 0.1 + Math.pow(clamped, 1.15) * 0.7;
    const j = 0.95 + Math.random() * 0.1;
    const out = this._out(this.panFromX(x), 0.08 + clamped * 0.1);
    this._noiseBurst(out, { freq: (2900 + clamped * 1300) * j, q: 2.6, vol: vol * 0.9, dur: 0.014 });
    this._tone(out, { f0: 2150 * j, f1: 1550 * j, vol: vol * 0.42, dur: 0.024 });
    this._tone(out, { f0: 3480 * j, f1: 2500 * j, vol: vol * 0.2, dur: 0.016 });
    // Corps grave sur les chocs violents (casse)
    if (clamped > 0.55) this._tone(out, { f0: 420 * j, f1: 180, vol: vol * 0.25, dur: 0.05 });
  }

  // Frappe du procédé en cuir (mat, boisé) + frottement de craie
  playCueStrike(intensity = 0.7, x) {
    if (!this._ready()) return;
    const clamped = Math.max(0.08, Math.min(1, intensity));
    const vol = 0.18 + clamped * 0.58;
    const out = this._out(this.panFromX(x), 0.12);
    this._tone(out, { type: 'triangle', f0: 260 + clamped * 160, f1: 72, vol: vol * 0.85, dur: 0.055 });
    this._noiseBurst(out, { freq: 1400 + clamped * 900, q: 1.8, vol: vol * 0.45, dur: 0.018 });
    this._noiseBurst(out, { type: 'highpass', freq: 5200, q: 0.7, vol: vol * 0.12, dur: 0.03 });
    if (clamped > 0.75) this._tone(out, { f0: 95, f1: 45, vol: vol * 0.35, dur: 0.12 }); // impact de casse
  }

  // Rebond sourd sur la bande en caoutchouc
  playRailHit(intensity = 0.6, x) {
    if (!this._ready() || intensity < 0.04 || !this._throttle('rail', 6)) return;
    const clamped = Math.max(0.05, Math.min(1, intensity));
    const vol = 0.08 + clamped * 0.46;
    const out = this._out(this.panFromX(x), 0.14);
    this._tone(out, { f0: 132 + clamped * 30, f1: 48, vol, dur: 0.085 });
    this._noiseBurst(out, { type: 'lowpass', freq: 520, q: 0.8, vol: vol * 0.55, dur: 0.05 });
    this._noiseBurst(out, { freq: 1800, q: 3, vol: vol * 0.12, dur: 0.012 });
  }

  // Chute dans la poche : impact cuir, cliquetis dans le panier puis roulement dans la goulotte
  playPocket(x) {
    if (!this._ready() || !this._throttle('pocket', 4)) return;
    const out = this._out(this.panFromX(x), 0.22);
    [
      { at: 0, f0: 175, f1: 58, v: 0.45, d: 0.095 },
      { at: 0.08, f0: 125, f1: 48, v: 0.26, d: 0.11 },
      { at: 0.17, f0: 95, f1: 42, v: 0.12, d: 0.1 }
    ].forEach((s) => this._tone(out, { f0: s.f0, f1: s.f1, vol: s.v, dur: s.d, at: s.at }));
    for (let i = 0; i < 3; i++) {
      this._noiseBurst(out, { freq: 1300 + Math.random() * 900, q: 4, vol: 0.08 - i * 0.02, dur: 0.012, at: 0.05 + i * 0.07 + Math.random() * 0.03 });
    }
    this._noiseBurst(out, { type: 'lowpass', freq: 900, freqEnd: 180, q: 0.6, vol: 0.09, dur: 0.55, at: 0.22 });
  }

  // Roulement continu : volume proportionnel à la vitesse totale des billes
  setRolling(level = 0, x) {
    if (!this.ctx || !this.loopNoise) return;
    const c = this.ctx;
    const target = this._enabled ? Math.max(0, Math.min(1, level)) * 0.16 : 0;
    if (!this.rolling) {
      if (target <= 0.001) return;
      const src = c.createBufferSource();
      src.buffer = this.loopNoise;
      src.loop = true;
      const f = c.createBiquadFilter();
      f.type = 'bandpass';
      f.frequency.value = 220;
      f.Q.value = 0.7;
      const g = c.createGain();
      g.gain.value = 0;
      const out = this._out(0, 0.06);
      src.connect(f);
      f.connect(g);
      g.connect(out);
      src.start();
      this.rolling = { src, f, g, out };
    }
    const now = c.currentTime;
    this.rolling.g.gain.setTargetAtTime(target, now, 0.09);
    this.rolling.f.frequency.setTargetAtTime(170 + level * 160, now, 0.1);
    if (target <= 0.001 && level <= 0) {
      const r = this.rolling;
      this.rolling = null;
      setTimeout(() => { try { r.src.stop(); } catch (_) {} }, 400);
    }
  }

  playChime(notes = [523.25, 659.25, 783.99], vol = 0.16) {
    if (!this._ready()) return;
    const out = this._out(0, 0.28);
    notes.forEach((freq, i) => {
      this._tone(out, { f0: freq, vol, dur: 0.3, at: i * 0.07, attack: 0.004 });
      this._tone(out, { type: 'triangle', f0: freq * 2.004, vol: vol * 0.18, dur: 0.22, at: i * 0.07, attack: 0.004 });
    });
  }

  // Signal d'erreur grave (faute)
  playFoul() {
    if (!this._ready()) return;
    const out = this._out(0, 0.18);
    const c = this.ctx;
    const now = c.currentTime;
    const lp = c.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(900, now);
    lp.frequency.exponentialRampToValueAtTime(260, now + 0.4);
    lp.connect(out);
    this._tone(lp, { type: 'sawtooth', f0: 233, f1: 116, vol: 0.13, dur: 0.38 });
    this._tone(lp, { type: 'sawtooth', f0: 220, f1: 110, vol: 0.11, dur: 0.38, at: 0.02 });
  }

  // Fanfare de victoire : arpège brillant + accord tenu + scintillements
  playWin() {
    if (!this._ready()) return;
    const out = this._out(0, 0.35);
    const arp = [523.25, 659.25, 783.99, 1046.5, 1318.5];
    arp.forEach((f, i) => {
      this._tone(out, { type: 'triangle', f0: f, vol: 0.14, dur: 0.22, at: i * 0.085 });
      this._tone(out, { f0: f / 2, vol: 0.06, dur: 0.22, at: i * 0.085 });
    });
    [523.25, 659.25, 783.99, 1046.5].forEach((f) => {
      this._tone(out, { type: 'triangle', f0: f, vol: 0.07, dur: 1.2, at: 0.45, attack: 0.03 });
    });
    for (let i = 0; i < 6; i++) {
      this._tone(out, { f0: 2093 + Math.random() * 1500, vol: 0.035, dur: 0.12, at: 0.5 + i * 0.09 });
    }
  }

  // Montée de niveau : glissando ascendant + accord
  playLevelUp() {
    if (!this._ready()) return;
    const out = this._out(0, 0.3);
    this._tone(out, { f0: 330, f1: 1320, vol: 0.09, dur: 0.45 });
    [659.25, 830.6, 987.8, 1318.5].forEach((f, i) => this._tone(out, { type: 'triangle', f0: f, vol: 0.11, dur: 0.35, at: 0.32 + i * 0.06 }));
  }

  // Combo : la note monte avec la série
  playCombo(n = 2) {
    const base = 587.33 * Math.pow(2, Math.min(7, n - 2) / 12 * 2);
    this.playChime([base, base * 1.335], 0.14);
  }

  // Bip du chrono (plus aigu sur les 2 dernières secondes)
  playTick(secLeft = 5) {
    if (!this._ready()) return;
    const out = this._out(0, 0.05);
    this._tone(out, { type: 'square', f0: secLeft <= 2 ? 1320 : 880, vol: 0.05, dur: 0.07 });
  }

  // Sons d'interface (clic de bouton, ouverture de fenêtre)
  playUiClick() {
    if (!this._ready() || !this._throttle('ui', 2)) return;
    const out = this._out(0, 0.03);
    this._noiseBurst(out, { type: 'highpass', freq: 3200, q: 0.7, vol: 0.06, dur: 0.012 });
    this._tone(out, { f0: 1750, f1: 1200, vol: 0.04, dur: 0.03 });
  }

  playUiOpen() {
    if (!this._ready()) return;
    const out = this._out(0, 0.12);
    this._noiseBurst(out, { freq: 500, freqEnd: 2600, q: 1.2, vol: 0.06, dur: 0.18 });
  }
}

// --- 3. EFFETS VISUELS (particules additives, traînées, éclairs, feux d'artifice) ---
const REDUCED_MOTION = typeof window !== 'undefined' && window.matchMedia
  && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
const FX_MAX_PARTICLES = 420;

const fx = {
  particles: [],
  shockwaves: [],
  flashes: [],
  texts: [],
  trails: new Map(),
  shake: 0,
  screenFlash: 0,
  screenFlashColor: '255, 236, 170',

  _push(p) {
    if (this.particles.length >= FX_MAX_PARTICLES) this.particles.shift();
    this.particles.push(p);
  },

  addShake(v) {
    if (REDUCED_MOTION) return;
    this.shake = Math.max(this.shake, v);
  },

  spawnSparks(x, y, color = '#ffffff', count = 8, speed = 3.5) {
    for (let i = 0; i < count; i++) {
      const a = Math.random() * Math.PI * 2;
      const v = (0.4 + Math.random() * 0.9) * speed;
      this._push({
        x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v,
        life: 1, decay: 2.2 + Math.random() * 1.5,
        size: 1.6 + Math.random() * 2.4, color, glow: true
      });
    }
  },

  // Petite poussière de craie sur la bande
  spawnDust(x, y, count = 5) {
    for (let i = 0; i < count; i++) {
      const a = Math.random() * Math.PI * 2;
      const v = 0.3 + Math.random() * 0.8;
      this._push({
        x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v,
        life: 0.8, decay: 1.6 + Math.random(), size: 2 + Math.random() * 2.5,
        color: 'rgba(226, 232, 240, 0.55)'
      });
    }
  },

  spawnShockwave(x, y, color = 'rgba(255,255,255,0.65)', maxR = 36, width = 2.5) {
    this.shockwaves.push({ x, y, r: 6, maxR, life: 1, color, width });
  },

  // Halo lumineux bref (impact, poche)
  spawnFlash(x, y, r = 30, color = '255, 255, 255') {
    this.flashes.push({ x, y, r, color, life: 1 });
  },

  spawnText(x, y, text, color = '#fbbf24', size = 18) {
    this.texts.push({ x, y, text, color, size, life: 1, age: 0 });
  },

  spawnConfetti(x, y, count = 55) {
    const palette = ['#fbbf24', '#34d399', '#38bdf8', '#f472b6', '#f97316', '#ffffff'];
    for (let i = 0; i < count; i++) {
      const a = Math.random() * Math.PI * 2;
      const v = 2 + Math.random() * 6.5;
      this._push({
        x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v - 2.5,
        life: 1.6 + Math.random() * 0.5, decay: 0.6 + Math.random() * 0.35,
        size: 3 + Math.random() * 3.2, color: palette[i % palette.length],
        gravity: 0.12, confetti: true, rot: Math.random() * 6, vr: (Math.random() - 0.5) * 0.4
      });
    }
  },

  // Bouquet de feu d'artifice (particules additives avec gravité)
  spawnFirework(x, y, color = '#fbbf24', count = 46) {
    for (let i = 0; i < count; i++) {
      const a = (i / count) * Math.PI * 2 + Math.random() * 0.1;
      const v = 3.2 + Math.random() * 2.6;
      this._push({
        x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v,
        life: 1.2, decay: 0.9 + Math.random() * 0.4, size: 2 + Math.random() * 1.8,
        color, glow: true, gravity: 0.05
      });
    }
    this.spawnFlash(x, y, 70, '255, 240, 200');
  },

  flashScreen(strength = 0.35, rgb = '255, 236, 170') {
    if (REDUCED_MOTION) strength *= 0.4;
    this.screenFlash = Math.max(this.screenFlash, strength);
    this.screenFlashColor = rgb;
  },

  // Traînées des billes en mouvement (mémorise les dernières positions)
  updateTrails(balls) {
    for (const b of balls) {
      let t = this.trails.get(b.num);
      const speed = Math.hypot(b.vx, b.vy);
      if (b.potted || speed < 2.2) {
        if (t && t.length) t.shift();
        if (t && t.length === 0) this.trails.delete(b.num);
        continue;
      }
      if (!t) { t = []; this.trails.set(b.num, t); }
      t.push({ x: b.x, y: b.y });
      if (t.length > 9) t.shift();
    }
  },

  drawTrails(ctx, colorFor) {
    ctx.save();
    ctx.lineCap = 'round';
    for (const [num, pts] of this.trails) {
      if (pts.length < 2) continue;
      const color = colorFor(num);
      for (let i = 1; i < pts.length; i++) {
        const k = i / pts.length;
        ctx.globalAlpha = k * 0.28;
        ctx.strokeStyle = color;
        ctx.lineWidth = POOL_CONFIG.BALL_R * 1.5 * k;
        ctx.beginPath();
        ctx.moveTo(pts[i - 1].x, pts[i - 1].y);
        ctx.lineTo(pts[i].x, pts[i].y);
        ctx.stroke();
      }
    }
    ctx.restore();
  },

  clearTrails() { this.trails.clear(); },

  update(dt) {
    if (this.shake > 0) this.shake = Math.max(0, this.shake - dt * 28);
    if (this.screenFlash > 0) this.screenFlash = Math.max(0, this.screenFlash - dt * 1.8);

    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i];
      p.x += p.vx * dt * 60;
      p.y += p.vy * dt * 60;
      const drag = p.confetti ? 0.975 : 0.94;
      p.vx *= drag;
      p.vy *= drag;
      if (p.gravity) p.vy += p.gravity * dt * 60;
      if (p.confetti) p.rot += p.vr * dt * 60;
      p.life -= p.decay * dt;
      if (p.life <= 0) this.particles.splice(i, 1);
    }

    for (let i = this.shockwaves.length - 1; i >= 0; i--) {
      const s = this.shockwaves[i];
      s.r += (s.maxR - s.r) * Math.min(1, dt * 12);
      s.life -= dt * 3.2;
      if (s.life <= 0) this.shockwaves.splice(i, 1);
    }

    for (let i = this.flashes.length - 1; i >= 0; i--) {
      const f = this.flashes[i];
      f.life -= dt * 5;
      if (f.life <= 0) this.flashes.splice(i, 1);
    }

    for (let i = this.texts.length - 1; i >= 0; i--) {
      const t = this.texts[i];
      t.age += dt;
      t.y -= dt * 38;
      t.life -= dt * 0.9;
      if (t.life <= 0) this.texts.splice(i, 1);
    }
  },

  draw(ctx) {
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    for (const f of this.flashes) {
      const g = ctx.createRadialGradient(f.x, f.y, 0, f.x, f.y, f.r);
      g.addColorStop(0, `rgba(${f.color}, ${0.55 * f.life})`);
      g.addColorStop(1, `rgba(${f.color}, 0)`);
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(f.x, f.y, f.r, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();

    for (const s of this.shockwaves) {
      ctx.save();
      ctx.globalAlpha = Math.max(0, s.life);
      ctx.strokeStyle = s.color;
      ctx.lineWidth = s.width * s.life;
      ctx.beginPath();
      ctx.arc(s.x, s.y, s.r, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }

    ctx.save();
    for (const p of this.particles) {
      ctx.globalAlpha = Math.max(0, Math.min(1, p.life));
      ctx.fillStyle = p.color;
      if (p.confetti) {
        ctx.save();
        ctx.translate(p.x, p.y);
        ctx.rotate(p.rot);
        ctx.fillRect(-p.size / 2, -p.size / 4, p.size, p.size / 2);
        ctx.restore();
        continue;
      }
      ctx.globalCompositeOperation = p.glow ? 'lighter' : 'source-over';
      ctx.beginPath();
      ctx.arc(p.x, p.y, Math.max(0.3, p.size * Math.min(1, p.life)), 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();

    for (const t of this.texts) {
      ctx.save();
      ctx.globalAlpha = Math.min(1, t.life * 1.4);
      // Effet « pop » : grossit puis se stabilise
      const pop = 1 + 0.45 * Math.max(0, 1 - t.age * 7);
      ctx.translate(t.x, t.y);
      ctx.scale(pop, pop);
      ctx.font = `900 ${t.size}px "Rajdhani", system-ui, sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.lineJoin = 'round';
      ctx.strokeStyle = 'rgba(0,0,0,0.8)';
      ctx.lineWidth = Math.max(4, t.size * 0.22);
      ctx.strokeText(t.text, 0, 0);
      ctx.shadowColor = t.color;
      ctx.shadowBlur = 14;
      ctx.fillStyle = t.color;
      ctx.fillText(t.text, 0, 0);
      ctx.restore();
    }

    if (this.screenFlash > 0.01) {
      ctx.save();
      ctx.fillStyle = `rgba(${this.screenFlashColor}, ${this.screenFlash})`;
      ctx.fillRect(0, 0, POOL_CONFIG.CANVAS_W, POOL_CONFIG.CANVAS_H);
      ctx.restore();
    }
  }
};

// --- 4. INITIALISATION & CACHE TABLE OFFSCREEN ---
if (typeof document !== 'undefined' && document.getElementById('pool-canvas')) {
const canvas = document.getElementById('pool-canvas');
const ctx = canvas.getContext('2d');
const audio = new PoolAudio();
const profile = new PlayerProfile();
const meta = typeof MetaManager === 'function' ? new MetaManager() : null;
if (meta) meta.ensureProfileFields(profile);

let gameStyle = 'uk';
let aimAngle = 0;
let targetAimAngle = 0;
let activeAimPointerId = null;
let lastAimPointerAngle = 0;
let aimDragDistance = 0;
let aimDownPos = null;
let fineAimDir = 0; // -1 (gauche), 0 (neutre), 1 (droite)
let shotPower = 0;
let lastShotPower = 0;
const SHOT_CLOCK_MAX = 30;
// Canne utilisée par un joueur : le profil pour le Joueur 1, la canne de base pour le Joueur 2 local
function getPlayerCue(player = 1) {
  return player === 1 ? profile.getActiveCue() : CUE_SKINS[0];
}
function getCueClockMax(player = 1) {
  const skin = getPlayerCue(player);
  return (skin && skin.shotClockSec) ? skin.shotClockSec : SHOT_CLOCK_MAX;
}
let shotClock = getCueClockMax();
let clockTurnKey = '';
let lastClockBeepSec = 6;
const p1TimerEl = document.getElementById('p1-timer');
const p2TimerEl = document.getElementById('p2-timer');
function isVsOverlayVisible() {
  const el = document.getElementById('vs-overlay');
  return Boolean(el && !el.classList.contains('hidden'));
}
const DISMISSIBLE_MODAL_IDS = ['profile-modal', 'tables-modal', 'spin-modal', 'missions-modal', 'shop-modal'];
const ALL_MODAL_IDS = [...DISMISSIBLE_MODAL_IDS, 'gameover-modal'];
const modalElements = ALL_MODAL_IDS.map((id) => document.getElementById(id)).filter(Boolean);

function isAnyModalOpen() {
  for (const el of modalElements) {
    if (!el.classList.contains('hidden')) return true;
  }
  return false;
}

let isDraggingCueBall = false;
let cueBallDragValid = true;

function vibrate(pattern) {
  try {
    if (navigator && typeof navigator.vibrate === 'function') navigator.vibrate(pattern);
  } catch (_) {}
}

// --- MAINTIEN DE L'ÉCRAN ALLUMÉ (Screen Wake Lock API) ---
let wakeLockSentinel = null;

async function requestWakeLock() {
  try {
    if (!('wakeLock' in navigator) || document.hidden || isUserPaused) return;
    if (wakeLockSentinel) return;
    wakeLockSentinel = await navigator.wakeLock.request('screen');
    wakeLockSentinel.addEventListener('release', () => {
      wakeLockSentinel = null;
    });
  } catch (_) {
    wakeLockSentinel = null;
  }
}

function releaseWakeLock() {
  if (wakeLockSentinel) {
    wakeLockSentinel.release().catch(() => {});
    wakeLockSentinel = null;
  }
}

window.addEventListener('pointerdown', () => {
  requestWakeLock();
}, { passive: true });
let isDraggingPower = false;
let powerUiReady = false;
let isAimingCanvas = false;
let spin = { x: 0, y: 0 };

let strikeAnim = null;
let aiPlan = null;

const tableCache = document.createElement('canvas');
tableCache.width = POOL_CONFIG.CANVAS_W;
tableCache.height = POOL_CONFIG.CANVAS_H;
const tableCtx = tableCache.getContext('2d');

const rewardManager = new RewardManager(profile, POOL_RULES);

let engine = null;
engine = new PoolEngine({
  cueStrike: ({ x, y, intensity, isBreak }) => {
    audio.playCueStrike(intensity, x);
    fx.spawnSparks(x, y, '#7dd3fc', 6 + Math.round(intensity * 6), 2 + intensity * 2);
    fx.spawnFlash(x, y, 18 + intensity * 26, '125, 211, 252');
    if (isBreak && intensity > 0.65) {
      vibrate(35);
      fx.addShake(6 * intensity);
      fx.spawnText(x, y - 28, 'CASSE !', '#38bdf8', 24);
      if (engine.vsAI && engine.currentPlayer === 1) {
        setTimeout(() => showChatBubble(2, 'Belle casse ! 💥'), 650);
      }
    }
  },
  ballHit: ({ x, y, intensity }) => {
    audio.playBallHit(intensity, x);
    if (intensity > 0.2) fx.spawnFlash(x, y, 10 + intensity * 26);
    if (intensity > 0.45) {
      fx.spawnSparks(x, y, '#fef08a', Math.floor(4 + intensity * 6), 2.5 + intensity * 2.5);
      fx.spawnShockwave(x, y, 'rgba(255,255,255,0.55)', 24 + intensity * 18);
    }
    if (intensity > 0.85) { fx.addShake(4); vibrate(18); }
  },
  railHit: ({ x, y, intensity }) => {
    audio.playRailHit(intensity, x);
    if (intensity > 0.3) fx.spawnDust(x, y, 2 + Math.round(intensity * 4));
  },
  pocketed: ({ x, y, ballNum }) => {
    audio.playPocket(x);
    vibrate([12, 20, 12]);
    const col = ballDisplayColor(ballNum);
    fx.spawnFlash(x, y, 54, ballNum === 0 ? '239, 68, 68' : '255, 214, 120');
    fx.spawnShockwave(x, y, col, 46, 3.5);
    fx.spawnShockwave(x, y, 'rgba(255,255,255,0.6)', 30, 2);
    fx.spawnSparks(x, y, ballNum === 0 ? '#ef4444' : col, 14, 3.8);
    fx.spawnSparks(x, y, '#fff3c4', 6, 2.2);
    if (ballNum === 8) fx.addShake(5);
  },
  goodTurn: (payload) => {
    const res = rewardManager.handleGoodTurn({ ...payload, vsAI: engine.vsAI });
    if (res.awarded) {
      fx.spawnText(res.x ?? POOL_CONFIG.CANVAS_W / 2, (res.y ?? POOL_CONFIG.CANVAS_H / 2) - 10, `+${res.xpGain} XP`, '#34d399');
      if (res.leveledUp) {
        celebrateLevelUp();
        showToast(`🎉 Niveau ${profile.data.level} atteint ! Queue ${profile.getActiveCue().name}`);
      }
      updateHUD();
    }
    if (meta && engine.vsAI && payload.player === 1 && payload.pots > 0) {
      meta.recordMissionProgress(profile, 'pots', payload.pots);
      if (payload.combo >= 2) meta.recordMissionProgress(profile, 'combo', 1);
    }
    if (engine.vsAI && payload.player === 1 && payload.combo > (profile.data.bestCombo || 0)) {
      profile.data.bestCombo = payload.combo;
      profile.save();
    }
    if (payload.player === 1 && payload.combo >= 2) {
      audio.playCombo(payload.combo);
      fx.spawnText(POOL_CONFIG.CANVAS_W / 2, 110, `COMBO x${payload.combo} !`, '#fbbf24', 22 + Math.min(12, payload.combo * 2));
      fx.spawnSparks(POOL_CONFIG.CANVAS_W / 2, 110, '#fbbf24', 10 + payload.combo * 3, 4);
      if (engine.vsAI) setTimeout(() => showChatBubble(2, 'Bien joué ! 👏'), 450);
    }
  },
  foul: ({ reason, twoShots, cuePotted }) => {
    audio.playFoul();
    fx.flashScreen(0.18, '239, 68, 68');
    fx.spawnText(POOL_CONFIG.CANVAS_W / 2, 120, twoShots ? 'FAUTE • 2 COUPS !' : 'FAUTE !', '#f87171', 24);
    if (twoShots) {
      showToast(reason + (cuePotted ? ' 2 coups + bille en main.' : ' 2 coups pour l’adversaire.'));
    } else {
      showToast(reason + ' Bille en main.');
    }
  },
  engineError: ({ reason }) => {
    audio.playFoul();
    showToast(reason + ' Cliquez sur 🔄 pour recommencer.');
    updateHUD();
  },
  aiShotReady: ({ angle, power, spinX = 0, spinY = 0, gameId }) => {
    if (gameId !== engine.gameId) return;
    aiPlan = { targetAngle: angle, power, spinX, spinY, timer: 0.75, gameId };
  },
  pocketCalled: () => {
    updateHUD();
  },
  pocketCallRequired: () => {
    showToast('🎯 Annoncez d’abord une poche pour la bille 8 !');
  },
  gameOver: ({ winner, gameId }) => {
    const res = rewardManager.handleGameOver({
      winner,
      gameId: gameId ?? engine.gameId,
      vsAI: engine.vsAI,
      aiDifficulty: engine.aiDifficulty
    });
    if (!res.awarded) return;
    let extraText = '';
    if (meta && !meta.luckyShot.active) {
      const wasPaidStake = Boolean(meta.activeStakePaid);
      meta.activeStakePaid = false;
      if (engine.vsAI) {
        if (winner === 1) {
          const prevUnlocked = new Set(profile.getUnlockedCues().map((c) => c.id));
          const prize = (wasPaidStake && meta.activeTable) ? meta.activeTable.prize : 0;
          const pts = meta.activeTable ? meta.activeTable.pointsWin : 20;
          if (prize > 0) profile.data.coins += prize;
          profile.data.rankPoints = (profile.data.rankPoints || 0) + pts;
          profile.data.winStreak = (profile.data.winStreak || 0) + 1;
          meta.recordMissionProgress(profile, 'wins', 1);
          const newlyUnlocked = profile.getUnlockedCues().filter((c) => !prevUnlocked.has(c.id));
          const potPart = prize > 0 ? ` • Pot +${prize} 🪙` : '';
          if (newlyUnlocked.length > 0) {
            const bestNew = newlyUnlocked[newlyUnlocked.length - 1];
            profile.data.selectedCue = bestNew.id;
            showToast(`🎱 Nouvelle canne débloquée : ${bestNew.name} !`);
            extraText = `${potPart} • +${pts} pts • 🎱 ${bestNew.name} !`;
          } else {
            extraText = `${potPart} • +${pts} pts`;
          }
          profile.save();
        } else {
          profile.data.rankPoints = Math.max(0, (profile.data.rankPoints || 0) - 10);
          profile.data.winStreak = 0;
          profile.save();
        }
      }
    }
    if (res.leveledUp) setTimeout(celebrateLevelUp, 900);
    if (winner === 1) {
      audio.playWin();
      celebrateWin();
      if (engine.vsAI) showChatBubble(2, 'GG ! 🏆');
    } else {
      audio.playFoul();
      if (engine.vsAI) showChatBubble(2, 'Bien tenté ! 🎯');
    }
    document.getElementById('winner-rewards').textContent = res.rewardText + extraText;
    updateHUD();
  },
  stateChange: () => {
    if (!engine) return;
    if (meta && meta.luckyShot.active && engine.state === 'MOVING') {
      meta.luckyShot.shotTaken = true;
    } else if (meta && meta.luckyShot.active && meta.luckyShot.shotTaken && engine.state !== 'MOVING') {
      const lres = meta.evaluateLuckyShot(engine, profile);
      if (lres) {
        if (lres.won) {
          audio.playWin();
          fx.spawnFirework(meta.luckyShot.targetX, meta.luckyShot.targetY, '#fbbf24', 50);
          showToast(`🎯 ${lres.label} +${lres.coins} 🪙 • +${lres.xp} XP`);
        } else {
          audio.playFoul();
          showToast(`🎯 ${lres.label} Revenez demain ou gagnez un tir à la roue.`);
        }
        const prevVsAI = meta.luckyShot.prevVsAI !== undefined ? meta.luckyShot.prevVsAI : true;
        setTimeout(() => {
          engine.vsAI = prevVsAI;
          syncModeButtons();
          engine.resetGame();
        }, 1400);
      }
    }
    // Le chrono ne repart à zéro qu'à un vrai nouveau tour (nouvelle partie, nouveau tir ou changement de joueur)
    if (engine.state === 'AIMING' || engine.state === 'BALL_IN_HAND') {
      const key = `${engine.gameId}:${engine.turnId}:${engine.currentPlayer}`;
      if (key !== clockTurnKey) {
        clockTurnKey = key;
        shotClock = getCueClockMax(engine.currentPlayer);
        lastClockBeepSec = 6;
      }
    }
    updateHUD();
  }
});
engine.ruleMode = gameStyle;

// Couleur affichée d'une bille (le mode Rouge/Jaune n'utilise pas les couleurs US)
function ballDisplayColor(num) {
  if (num === 0) return '#f8fafc';
  if (num === 8) return '#e2e8f0';
  if (gameStyle === 'uk') return num <= 7 ? '#ef4444' : '#facc15';
  return BALL_COLORS[num] || '#ffffff';
}

// Victoire : flash doré, confettis et bouquets de feu d'artifice successifs
function celebrateWin() {
  const W = POOL_CONFIG.CANVAS_W;
  const H = POOL_CONFIG.CANVAS_H;
  fx.flashScreen(0.4);
  fx.spawnConfetti(W / 2, H * 0.42, 70);
  const colors = ['#fbbf24', '#38bdf8', '#f472b6', '#34d399', '#fde68a'];
  const gid = engine.gameId;
  for (let i = 0; i < 5; i++) {
    setTimeout(() => {
      if (engine.gameId !== gid) return;
      fx.spawnFirework(W * (0.2 + Math.random() * 0.6), H * (0.2 + Math.random() * 0.4), colors[i % colors.length]);
    }, 180 + i * 260);
  }
}

// Montée de niveau : anneau doré, grand texte et son dédié
function celebrateLevelUp() {
  const W = POOL_CONFIG.CANVAS_W;
  const H = POOL_CONFIG.CANVAS_H;
  audio.playLevelUp();
  fx.flashScreen(0.22, '253, 230, 138');
  fx.spawnShockwave(W / 2, H / 2, '#fbbf24', 260, 5);
  fx.spawnShockwave(W / 2, H / 2, 'rgba(255,255,255,0.7)', 190, 3);
  fx.spawnSparks(W / 2, H / 2, '#fde68a', 40, 7);
  fx.spawnText(W / 2, H / 2, `NIVEAU ${profile.data.level} !`, '#fde68a', 40);
}

function drawRoundedRect(c, x, y, w, h, r) {
  c.beginPath();
  if (typeof c.roundRect === 'function') {
    c.roundRect(x, y, w, h, r);
  } else {
    c.moveTo(x + r, y);
    c.arcTo(x + w, y, x + w, y + h, r);
    c.arcTo(x + w, y + h, x, y + h, r);
    c.arcTo(x, y + h, x, y, r);
    c.arcTo(x, y, x + w, y, r);
    c.closePath();
  }
}

function buildTableCache() {
  const { CANVAS_W, CANVAS_H, PAD, TABLE_W, TABLE_H } = POOL_CONFIG;
  const c = tableCtx;
  c.clearRect(0, 0, CANVAS_W, CANVAS_H);

  const tTheme = meta ? meta.getActiveTheme(profile) : null;
  const woodGrad = c.createLinearGradient(0, 0, CANVAS_W, CANVAS_H);
  woodGrad.addColorStop(0, tTheme ? tTheme.wood[0] : '#4a2511');
  woodGrad.addColorStop(0.5, tTheme ? tTheme.wood[1] : '#6b3416');
  woodGrad.addColorStop(1, tTheme ? tTheme.wood[2] : '#3b1c0b');
  c.fillStyle = woodGrad;
  drawRoundedRect(c, 0, 0, CANVAS_W, CANVAS_H, 28);
  c.fill();

  c.strokeStyle = 'rgba(255, 215, 130, 0.25)';
  c.lineWidth = 3;
  c.strokeRect(14, 14, CANVAS_W - 28, CANVAS_H - 28);

  c.fillStyle = '#e2e8f0';
  for (let i = 1; i <= 7; i++) {
    if (i === 4) continue;
    const x = PAD + (TABLE_W / 8) * i;
    c.beginPath(); c.arc(x, 22, 3, 0, Math.PI * 2); c.fill();
    c.beginPath(); c.arc(x, CANVAS_H - 22, 3, 0, Math.PI * 2); c.fill();
  }
  for (let j = 1; j <= 3; j++) {
    const y = PAD + (TABLE_H / 4) * j;
    c.beginPath(); c.arc(22, y, 3, 0, Math.PI * 2); c.fill();
    c.beginPath(); c.arc(CANVAS_W - 22, y, 3, 0, Math.PI * 2); c.fill();
  }

  const isUK = gameStyle === 'uk';
  c.fillStyle = tTheme ? tTheme.rail : (isUK ? '#064e3b' : '#0c4a6e');
  c.fillRect(PAD - 10, PAD - 10, TABLE_W + 20, TABLE_H + 20);

  const feltGrad = c.createRadialGradient(
    CANVAS_W / 2, CANVAS_H / 2, 40,
    CANVAS_W / 2, CANVAS_H / 2, 620
  );
  if (tTheme) {
    feltGrad.addColorStop(0, tTheme.felt[0]);
    feltGrad.addColorStop(0.65, tTheme.felt[1]);
    feltGrad.addColorStop(1, tTheme.felt[2]);
  } else if (isUK) {
    feltGrad.addColorStop(0, '#16a34a');
    feltGrad.addColorStop(0.65, '#15803d');
    feltGrad.addColorStop(1, '#14532d');
  } else {
    feltGrad.addColorStop(0, '#0284c7');
    feltGrad.addColorStop(0.65, '#0369a1');
    feltGrad.addColorStop(1, '#0c4a6e');
  }
  c.fillStyle = feltGrad;
  c.fillRect(PAD, PAD, TABLE_W, TABLE_H);

  // Micro-grain de drap tissé (cuit 1 seule fois dans le cache offscreen -> 0 coût FPS)
  c.save();
  c.globalAlpha = 0.032;
  for (let i = 0; i < 1800; i++) {
    const gx = PAD + ((i * 7919) % TABLE_W);
    const gy = PAD + ((i * 6271) % TABLE_H);
    c.fillStyle = (i % 2 === 0) ? '#ffffff' : '#000000';
    c.fillRect(gx, gy, 2, 2);
  }
  c.restore();

  // Emblème filigrane central façon table de tournoi 8 Ball Pool
  c.save();
  c.translate(CANVAS_W / 2, CANVAS_H / 2);
  c.strokeStyle = 'rgba(255, 255, 255, 0.06)';
  c.lineWidth = 2.5;
  c.beginPath();
  c.arc(0, 0, 68, 0, Math.PI * 2);
  c.stroke();
  c.beginPath();
  c.arc(0, 0, 58, 0, Math.PI * 2);
  c.stroke();
  c.fillStyle = 'rgba(255, 255, 255, 0.055)';
  c.font = '900 26px system-ui, sans-serif';
  c.textAlign = 'center';
  c.textBaseline = 'middle';
  c.fillText('8 BALL', 0, -9);
  c.font = '800 11px system-ui, sans-serif';
  c.fillText('PRO EDITION', 0, 14);
  c.restore();

  // Ombre portée biseautée des bandes sur le tapis
  c.strokeStyle = 'rgba(0, 0, 0, 0.42)';
  c.lineWidth = 11;
  c.strokeRect(PAD, PAD, TABLE_W, TABLE_H);
  c.strokeStyle = 'rgba(255, 255, 255, 0.1)';
  c.lineWidth = 1.5;
  c.strokeRect(PAD - 8, PAD - 8, TABLE_W + 16, TABLE_H + 16);

  // Plaques métalliques d'angles et de milieux (finition table pro)
  const plateGrad = c.createLinearGradient(0, 0, 60, 60);
  plateGrad.addColorStop(0, '#e2c06d');
  plateGrad.addColorStop(0.5, '#926f34');
  plateGrad.addColorStop(1, '#334155');
  c.fillStyle = plateGrad;
  const corners = [
    [0, 0], [CANVAS_W - 56, 0], [0, CANVAS_H - 56], [CANVAS_W - 56, CANVAS_H - 56]
  ];
  for (const [cx, cy] of corners) {
    c.save();
    c.globalAlpha = 0.28;
    drawRoundedRect(c, cx + 6, cy + 6, 44, 44, 14);
    c.fill();
    c.restore();
  }

  c.strokeStyle = 'rgba(255, 255, 255, 0.22)';
  c.lineWidth = 2;
  c.beginPath();
  c.moveTo(PAD + 250, PAD);
  c.lineTo(PAD + 250, PAD + TABLE_H);
  c.stroke();

  c.fillStyle = 'rgba(255, 255, 255, 0.35)';
  c.beginPath();
  c.arc(PAD + 730, PAD + TABLE_H / 2, 4, 0, Math.PI * 2);
  c.fill();

  // Léger vignettage de lumière zénithale sur le tapis (effet salle de billard pro)
  const spotGrad = c.createRadialGradient(CANVAS_W / 2, CANVAS_H / 2, 120, CANVAS_W / 2, CANVAS_H / 2, 580);
  spotGrad.addColorStop(0, 'rgba(255, 255, 255, 0.06)');
  spotGrad.addColorStop(1, 'rgba(0, 0, 0, 0.24)');
  c.fillStyle = spotGrad;
  c.fillRect(PAD, PAD, TABLE_W, TABLE_H);

  for (const p of engine.pockets) {
    // Cerclage métallique bronze/or discret autour des poches
    const rimGrad = c.createLinearGradient(p.x - p.r, p.y - p.r, p.x + p.r, p.y + p.r);
    rimGrad.addColorStop(0, '#d4af37');
    rimGrad.addColorStop(0.5, '#785a28');
    rimGrad.addColorStop(1, '#1e293b');
    c.beginPath();
    c.arc(p.x, p.y, p.r + 5, 0, Math.PI * 2);
    c.fillStyle = rimGrad;
    c.fill();

    const pGrad = c.createRadialGradient(p.x, p.y, 3, p.x, p.y, p.r);
    pGrad.addColorStop(0, '#000000');
    pGrad.addColorStop(0.75, '#050811');
    pGrad.addColorStop(1, '#111827');
    c.beginPath();
    c.arc(p.x, p.y, p.r, 0, Math.PI * 2);
    c.fillStyle = pGrad;
    c.fill();
  }
}

buildTableCache();

function resizeCanvas() {
  const container = document.getElementById('table-container');
  if (!container) return;
  const cw = container.clientWidth;
  const ch = container.clientHeight;
  if (cw <= 0 || ch <= 0) return;

  const ratio = POOL_CONFIG.CANVAS_W / POOL_CONFIG.CANVAS_H;
  let drawW = cw;
  let drawH = cw / ratio;
  if (drawH > ch) {
    drawH = ch;
    drawW = ch * ratio;
  }

  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  canvas.style.width = `${Math.floor(drawW)}px`;
  canvas.style.height = `${Math.floor(drawH)}px`;
  canvas.width = Math.floor(POOL_CONFIG.CANVAS_W * dpr);
  canvas.height = Math.floor(POOL_CONFIG.CANVAS_H * dpr);
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

  if (powerUiReady) {
    updatePowerUI(shotPower);
    updateLastPowerMarker();
  }
}

window.addEventListener('resize', resizeCanvas);
window.addEventListener('orientationchange', () => setTimeout(resizeCanvas, 120));
if (window.visualViewport) {
  window.visualViewport.addEventListener('resize', resizeCanvas);
}
if (typeof ResizeObserver === 'function') {
  const tableContainerEl = document.getElementById('table-container');
  if (tableContainerEl) {
    new ResizeObserver(() => resizeCanvas()).observe(tableContainerEl);
  }
}
resizeCanvas();

function getCanvasCoords(clientX, clientY) {
  const rect = canvas.getBoundingClientRect();
  return {
    x: (clientX - rect.left) * (POOL_CONFIG.CANVAS_W / rect.width),
    y: (clientY - rect.top) * (POOL_CONFIG.CANVAS_H / rect.height)
  };
}

function triggerSmoothStrike(angle, power, sx, sy, gameId = engine.gameId) {
  if (gameId !== engine.gameId) return;
  strikeAnim = {
    angle,
    power,
    spinX: sx,
    spinY: sy,
    gameId,
    startPullback: 20 + power * 95,
    progress: 0
  };
}

function normalizeAngleDiff(diff) {
  while (diff > Math.PI) diff -= Math.PI * 2;
  while (diff < -Math.PI) diff += Math.PI * 2;
  return diff;
}

canvas.addEventListener('pointerdown', (e) => {
  if (isUserPaused || isBackgroundPaused || strikeAnim || (engine.vsAI && engine.currentPlayer === 2)) return;
  e.preventDefault();
  const pos = getCanvasCoords(e.clientX, e.clientY);

  if (engine.state === 'BALL_IN_HAND') {
    isDraggingCueBall = true;
    cueBallDragValid = engine.isValidCuePos(pos.x, pos.y);
    if (cueBallDragValid) {
      engine.cueBall.x = pos.x;
      engine.cueBall.y = pos.y;
    }
    if (canvas.setPointerCapture) {
      try { canvas.setPointerCapture(e.pointerId); } catch (_) {}
    }
    return;
  }

  if (engine.state === 'AIMING') {
    // Annonce de poche sur la bille 8 façon 8 Ball Pool Pro
    if (typeof engine.isOnEightBall === 'function' && engine.isOnEightBall() && !(meta && meta.luckyShot.active)) {
      for (let i = 0; i < engine.pockets.length; i++) {
        const p = engine.pockets[i];
        if (Math.hypot(pos.x - p.x, pos.y - p.y) <= p.r + 22) {
          engine.setCalledPocket(i);
          audio.playChime([659.25, 880]);
          showToast('🎯 Poche annoncée pour la bille 8 !');
          return;
        }
      }
    }

    isAimingCanvas = true;
    activeAimPointerId = e.pointerId;
    aimDragDistance = 0;
    aimDownPos = pos;
    lastAimPointerAngle = Math.atan2(pos.y - engine.cueBall.y, pos.x - engine.cueBall.x);
    if (canvas.setPointerCapture) {
      try { canvas.setPointerCapture(e.pointerId); } catch (_) {}
    }
  }
});

window.addEventListener('pointermove', (e) => {
  if (isUserPaused || isBackgroundPaused) return;
  if (engine.state === 'BALL_IN_HAND' && !(engine.vsAI && engine.currentPlayer === 2)) {
    const pos = getCanvasCoords(e.clientX, e.clientY);
    const valid = engine.isValidCuePos(pos.x, pos.y);
    cueBallDragValid = valid;
    if (valid) {
      engine.cueBall.x = pos.x;
      engine.cueBall.y = pos.y;
    }
    return;
  }

  if (isAimingCanvas && engine.state === 'AIMING' && !strikeAnim) {
    if (activeAimPointerId !== null && e.pointerId !== activeAimPointerId) return;
    e.preventDefault();
    const pos = getCanvasCoords(e.clientX, e.clientY);
    const dx = pos.x - engine.cueBall.x;
    const dy = pos.y - engine.cueBall.y;
    const distFromCue = Math.hypot(dx, dy);

    if (aimDownPos) {
      aimDragDistance = Math.max(aimDragDistance, Math.hypot(pos.x - aimDownPos.x, pos.y - aimDownPos.y));
    }

    // Zone morte très proche du centre de la blanche pour éviter les rotations brutales
    if (distFromCue < 18) return;

    const currentPointerAngle = Math.atan2(dy, dx);
    const delta = normalizeAngleDiff(currentPointerAngle - lastAimPointerAngle);
    lastAimPointerAngle = currentPointerAngle;

    // Sensibilité adaptative façon 8 Ball Pool :
    // - mouvement lent / précis -> micro-précision
    // - mouvement rapide -> rotation fluide 1:1
    const absDelta = Math.abs(delta);
    const sensitivity = absDelta < 0.015 ? 0.45 : (absDelta < 0.04 ? 0.72 : 1.0);
    targetAimAngle += delta * sensitivity;
  }
}, { passive: false });

window.addEventListener('pointerup', (e) => {
  if (isDraggingCueBall && engine.state === 'BALL_IN_HAND') {
    isDraggingCueBall = false;
    if (cueBallDragValid && engine.isValidCuePos(engine.cueBall.x, engine.cueBall.y)) {
      engine.state = 'AIMING';
      updateHUD();
    }
    return;
  }
  if (!isAimingCanvas) return;
  if (activeAimPointerId !== null && e.pointerId !== activeAimPointerId) return;

  // Tap court sans glisser (< 8px) : oriente doucement la canne vers la cible touchée
  if (aimDragDistance < 8 && aimDownPos && engine.state === 'AIMING' && !strikeAnim) {
    const dist = Math.hypot(aimDownPos.x - engine.cueBall.x, aimDownPos.y - engine.cueBall.y);
    if (dist >= 20) {
      targetAimAngle = Math.atan2(aimDownPos.y - engine.cueBall.y, aimDownPos.x - engine.cueBall.x);
    }
  }

  isAimingCanvas = false;
  activeAimPointerId = null;
  aimDownPos = null;
});

window.addEventListener('pointercancel', () => {
  isAimingCanvas = false;
  activeAimPointerId = null;
  aimDownPos = null;
  isDraggingPower = false;
  activePowerPointerId = null;
  draggingSpin = false;
  fineAimDir = 0;
  updatePowerUI(0);
});

const powerTrack = document.getElementById('power-track');
const powerFill = document.getElementById('power-fill');
const powerCue = document.getElementById('power-cue');
const powerPct = document.getElementById('power-pct');
powerUiReady = true;

function isPowerHorizontal() {
  const rect = powerTrack.getBoundingClientRect();
  return rect.width > rect.height;
}

function getPowerRatioFromEvent(e) {
  const rect = powerTrack.getBoundingClientRect();
  if (rect.width <= 0 || rect.height <= 0) return 0;
  if (rect.width > rect.height) {
    return (e.clientX - rect.left) / rect.width;
  }
  return (e.clientY - rect.top) / rect.height;
}

function updateLastPowerMarker() {
  const marker = document.getElementById('power-last');
  if (!marker) return;
  if (lastShotPower <= 0.06) {
    marker.classList.add('hidden');
    return;
  }
  marker.classList.remove('hidden');
  if (isPowerHorizontal()) {
    marker.style.left = `${lastShotPower * 100}%`;
    marker.style.top = '0';
  } else {
    marker.style.top = `${lastShotPower * 100}%`;
    marker.style.left = '0';
  }
}

function updatePowerUI(p) {
  shotPower = Math.max(0, Math.min(1, p));
  const horizontal = isPowerHorizontal();
  if (horizontal) {
    powerFill.style.width = `${shotPower * 100}%`;
    powerFill.style.height = '100%';
    const maxTravel = Math.max(0, powerTrack.clientWidth - powerCue.offsetWidth - 16);
    powerCue.style.left = `${8 + shotPower * maxTravel}px`;
    powerCue.style.top = '50%';
  } else {
    powerFill.style.width = '100%';
    powerFill.style.height = `${shotPower * 100}%`;
    const maxTravel = Math.max(0, powerTrack.clientHeight - powerCue.offsetHeight - 16);
    powerCue.style.left = '50%';
    powerCue.style.top = `${8 + shotPower * maxTravel}px`;
  }
  powerPct.textContent = `${Math.round(shotPower * 100)}%`;
}

let activePowerPointerId = null;

function humanNeedsPocketCall() {
  return !(meta && meta.luckyShot.active)
    && !(engine.vsAI && engine.currentPlayer === 2)
    && typeof engine.needsPocketCall === 'function'
    && engine.needsPocketCall();
}

function releasePowerShot() {
  if (!isDraggingPower) return;
  isDraggingPower = false;
  activePowerPointerId = null;
  if (humanNeedsPocketCall()) {
    showToast('🎯 Annoncez d’abord une poche pour la bille 8 !');
    updatePowerUI(0);
    return;
  }
  if (shotPower > 0.06 && engine.state === 'AIMING' && !isUserPaused && !isBackgroundPaused) {
    lastShotPower = shotPower;
    updateLastPowerMarker();
    triggerSmoothStrike(aimAngle, shotPower, spin.x, spin.y);
    resetSpin();
  }
  updatePowerUI(0);
}

powerTrack.addEventListener('pointerdown', (e) => {
  if (isUserPaused || isBackgroundPaused || strikeAnim || engine.state !== 'AIMING' || (engine.vsAI && engine.currentPlayer === 2)) return;
  e.preventDefault();
  if (humanNeedsPocketCall()) {
    showToast('🎯 Annoncez d’abord une poche pour la bille 8 (touchez une poche) !');
    return;
  }
  isDraggingPower = true;
  activePowerPointerId = e.pointerId;
  if (powerTrack.setPointerCapture) {
    try { powerTrack.setPointerCapture(e.pointerId); } catch (_) {}
  }
  updatePowerUI(getPowerRatioFromEvent(e));
});

window.addEventListener('pointermove', (e) => {
  if (!isDraggingPower) return;
  if (activePowerPointerId !== null && e.pointerId !== activePowerPointerId) return;
  e.preventDefault();
  updatePowerUI(getPowerRatioFromEvent(e));
}, { passive: false });

window.addEventListener('pointerup', (e) => {
  if (!isDraggingPower) return;
  if (activePowerPointerId !== null && e.pointerId !== activePowerPointerId) return;
  releasePowerShot();
});

powerTrack.addEventListener('pointercancel', () => {
  isDraggingPower = false;
  activePowerPointerId = null;
  updatePowerUI(0);
});

const spinPad = document.getElementById('spin-pad');
const spinDot = document.getElementById('spin-dot');
let draggingSpin = false;

function setSpinFromEvent(e) {
  const rect = spinPad.getBoundingClientRect();
  const cx = rect.width / 2;
  const cy = rect.height / 2;
  let dx = (e.clientX - rect.left - cx) / (cx - 6);
  let dy = (e.clientY - rect.top - cy) / (cy - 6);
  const len = Math.hypot(dx, dy);
  if (len > 1) { dx /= len; dy /= len; }
  spin.x = dx;
  spin.y = dy;
  spinDot.style.left = `${50 + dx * 38}%`;
  spinDot.style.top = `${50 + dy * 38}%`;
}

function resetSpin() {
  spin = { x: 0, y: 0 };
  spinDot.style.left = '50%';
  spinDot.style.top = '50%';
}

spinPad.addEventListener('pointerdown', (e) => {
  if (isUserPaused || isBackgroundPaused || strikeAnim || engine.state !== 'AIMING' || (engine.vsAI && engine.currentPlayer === 2)) return;
  e.preventDefault();
  draggingSpin = true;
  setSpinFromEvent(e);
});
window.addEventListener('pointermove', (e) => {
  if (isUserPaused || isBackgroundPaused) return;
  if (draggingSpin) setSpinFromEvent(e);
});
window.addEventListener('pointerup', () => { draggingSpin = false; });
document.getElementById('btn-reset-spin').addEventListener('click', () => {
  if (isUserPaused || isBackgroundPaused || strikeAnim || (engine.vsAI && engine.currentPlayer === 2)) return;
  resetSpin();
});

function bindFineAimButton(elId, dir) {
  const btn = document.getElementById(elId);
  if (!btn) return;
  btn.addEventListener('pointerdown', (e) => {
    if (isUserPaused || isBackgroundPaused || strikeAnim || engine.state !== 'AIMING' || (engine.vsAI && engine.currentPlayer === 2)) return;
    e.preventDefault();
    fineAimDir = dir;
    targetAimAngle += dir * 0.004; // Micro-ajustement immédiat au clic
  });
  const stopFine = () => { if (fineAimDir === dir) fineAimDir = 0; };
  btn.addEventListener('pointerup', stopFine);
  btn.addEventListener('pointerleave', stopFine);
  btn.addEventListener('pointercancel', stopFine);
}
bindFineAimButton('btn-aim-left', -1);
bindFineAimButton('btn-aim-right', 1);

document.getElementById('btn-style').addEventListener('click', () => {
  // Changer de règle en pleine partie relance une nouvelle partie (les règles ne changent jamais en cours de jeu)
  if (!confirmAbandonIfNeeded('Changer de règle')) return;
  gameStyle = gameStyle === 'uk' ? 'us' : 'uk';
  engine.ruleMode = gameStyle;
  syncModeButtons();
  buildTableCache();
  savePrefs();
  aiPlan = null;
  strikeAnim = null;
  if (isUserPaused) setUserPaused(false);
  engine.resetGame();
  showToast(gameStyle === 'uk' ? 'Mode Rouge/Jaune (2 coups sur faute) • nouvelle partie' : 'Mode US 8-Ball (WPA) • nouvelle partie');
  updateHUD();
});

const DIFF_ORDER = ['easy', 'pro', 'master'];
const DIFF_LABELS = { easy: 'Débutant', pro: 'Pro', master: 'Maître' };

document.getElementById('btn-diff').addEventListener('click', (e) => {
  const next = DIFF_ORDER[(DIFF_ORDER.indexOf(engine.aiDifficulty) + 1) % DIFF_ORDER.length];
  engine.aiDifficulty = next;
  syncModeButtons();
  savePrefs();
  showToast(`Difficulté IA : ${DIFF_LABELS[next]}`);
});

// --- PRÉFÉRENCES PERSISTANTES (son, mode, difficulté, règle) ---
function savePrefs() {
  if (meta && meta.luckyShot.active) return;
  profile.data.prefs = {
    sound: audio.enabled,
    vsAI: engine.vsAI,
    aiDifficulty: engine.aiDifficulty,
    gameStyle
  };
  profile.save();
}

function syncModeButtons() {
  const styleBtn = document.getElementById('btn-style');
  if (styleBtn) styleBtn.textContent = gameStyle === 'uk' ? 'Rouge/Jaune' : 'US 8-Ball';
  const modeBtn = document.getElementById('btn-mode');
  if (modeBtn) modeBtn.textContent = engine.vsAI ? 'VS IA' : '2 JOUEURS';
  const diffBtn = document.getElementById('btn-diff');
  if (diffBtn) diffBtn.textContent = `IA: ${DIFF_LABELS[engine.aiDifficulty]}`;
  const p2Name = document.getElementById('p2-name');
  if (p2Name) p2Name.textContent = engine.vsAI ? `IA ${DIFF_LABELS[engine.aiDifficulty]}` : 'Joueur 2';
}

function applySavedPrefs() {
  const pr = profile.data.prefs;
  if (!pr || typeof pr !== 'object') return;
  if (typeof pr.sound === 'boolean') audio.enabled = pr.sound;
  if (typeof pr.vsAI === 'boolean') engine.vsAI = pr.vsAI;
  if (DIFF_ORDER.includes(pr.aiDifficulty)) engine.aiDifficulty = pr.aiDifficulty;
  if (pr.gameStyle === 'uk' || pr.gameStyle === 'us') {
    gameStyle = pr.gameStyle;
    engine.ruleMode = gameStyle;
  }
  syncModeButtons();
  syncSoundButtons();
  buildTableCache();
}

// --- ABANDON D'UNE PARTIE EN COURS ---
function isGameInProgress() {
  return engine.vsAI
    && engine.state !== 'GAME_OVER'
    && engine.turnId > 0
    && !(meta && meta.luckyShot.active);
}

function applyAbandonPenalty() {
  profile.data.gamesPlayed = (profile.data.gamesPlayed || 0) + 1;
  profile.data.rankPoints = Math.max(0, (profile.data.rankPoints || 0) - 10);
  profile.data.winStreak = 0;
  profile.save();
  if (meta) meta.activeStakePaid = false;
}

// Retourne true si l'action peut continuer (aucune partie en cours, ou abandon confirmé et pénalisé)
function confirmAbandonIfNeeded(actionLabel) {
  if (!isGameInProgress()) return true;
  const stake = (meta && meta.activeStakePaid && meta.activeTable)
    ? ` La mise de ${meta.activeTable.entryFee} 🪙 sera perdue.`
    : '';
  const ok = window.confirm(`${actionLabel} ? La partie en cours comptera comme une défaite (−10 pts, série remise à zéro).${stake}`);
  if (!ok) return false;
  applyAbandonPenalty();
  return true;
}

function syncSoundButtons() {
  const hudBtn = document.getElementById('btn-sound');
  if (hudBtn) hudBtn.textContent = audio.enabled ? '🔊' : '🔇';
  const pauseSoundBtn = document.getElementById('btn-sound-pause');
  if (pauseSoundBtn) pauseSoundBtn.textContent = audio.enabled ? '🔊 Son : Activé' : '🔇 Son : Coupé';
}

function setUserPaused(paused) {
  isUserPaused = Boolean(paused);
  const btn = document.getElementById('btn-pause');
  if (btn) {
    btn.textContent = isUserPaused ? '▶ Reprendre' : '⏸ Pause';
    btn.title = isUserPaused ? 'Reprendre la partie (P)' : 'Mettre en pause (P)';
    btn.classList.toggle('active', isUserPaused);
  }
  const pauseModal = document.getElementById('pause-modal');
  if (pauseModal) {
    pauseModal.classList.toggle('hidden', !isUserPaused);
    pauseModal.classList.toggle('flex', isUserPaused);
  }
  if (isUserPaused) {
    syncSoundButtons();
    const sub = document.getElementById('pause-subtitle');
    if (sub && meta && meta.activeTable) {
      sub.textContent = `${meta.activeTable.name} • ${engine.vsAI ? `IA ${DIFF_LABELS[engine.aiDifficulty]}` : '2 Joueurs'} — Partie en pause.`;
    }
    stopLoop();
    engine.setPaused(true);
    isAimingCanvas = false;
    isDraggingPower = false;
    draggingSpin = false;
    fineAimDir = 0;
    updatePowerUI(0);
    releaseWakeLock();
    if (audio.ctx && audio.ctx.state === 'running') {
      audio.ctx.suspend().catch(() => {});
    }
  } else if (!isBackgroundPaused) {
    engine.setPaused(false);
    requestWakeLock();
    if (audio.enabled && audio.ctx && audio.ctx.state === 'suspended') {
      audio.ctx.resume().catch(() => {});
    }
    startLoop();
  }
}

// Petit « clic » feutré sur tous les boutons de l'interface
document.addEventListener('pointerdown', (e) => {
  const btn = e.target && e.target.closest ? e.target.closest('button') : null;
  if (btn && !btn.disabled) audio.playUiClick();
}, { capture: true, passive: true });

document.getElementById('btn-pause').addEventListener('click', () => {
  setUserPaused(!isUserPaused);
});

document.getElementById('btn-close-pause')?.addEventListener('click', () => setUserPaused(false));
document.getElementById('btn-resume-pause')?.addEventListener('click', () => setUserPaused(false));
document.getElementById('btn-restart-pause')?.addEventListener('click', () => {
  setUserPaused(false);
  document.getElementById('btn-restart')?.click();
});
document.getElementById('btn-sound-pause')?.addEventListener('click', () => {
  audio.enabled = !audio.enabled;
  syncSoundButtons();
  savePrefs();
});
document.getElementById('btn-tables-pause')?.addEventListener('click', () => {
  setUserPaused(false);
  document.getElementById('btn-tables')?.click();
});
document.getElementById('pause-modal')?.addEventListener('click', (e) => {
  if (e.target === e.currentTarget) setUserPaused(false);
});

window.addEventListener('keydown', (e) => {
  const tag = (e.target && e.target.tagName) ? e.target.tagName.toLowerCase() : '';
  if (tag === 'input' || tag === 'textarea') return;
  if (e.key === 'p' || e.key === 'P') {
    if (engine.state !== 'GAME_OVER' && !isAnyModalOpen()) {
      setUserPaused(!isUserPaused);
    }
  } else if (e.key === 'Escape' && isUserPaused) {
    setUserPaused(false);
  }
});

document.getElementById('btn-sound').addEventListener('click', () => {
  audio.enabled = !audio.enabled;
  syncSoundButtons();
  savePrefs();
});

const btnFullscreen = document.getElementById('btn-fullscreen');
if (btnFullscreen) {
  btnFullscreen.addEventListener('click', async () => {
    try {
      const docEl = document.documentElement;
      const isFs = document.fullscreenElement || document.webkitFullscreenElement;
      if (!isFs) {
        if (docEl.requestFullscreen) await docEl.requestFullscreen();
        else if (docEl.webkitRequestFullscreen) docEl.webkitRequestFullscreen();
        if (screen.orientation && screen.orientation.lock) {
          screen.orientation.lock('landscape').catch(() => {});
        }
      } else {
        if (document.exitFullscreen) await document.exitFullscreen();
        else if (document.webkitExitFullscreen) document.webkitExitFullscreen();
      }
    } catch (_) {
      showToast('Installez l’app sur l’écran d’accueil pour le plein écran.');
    }
  });
}

document.addEventListener('fullscreenchange', () => setTimeout(resizeCanvas, 80));
document.addEventListener('webkitfullscreenchange', () => setTimeout(resizeCanvas, 80));

function prepareArenaStakeForRematch(chargeStake) {
  if (!meta) return;
  if (meta.luckyShot.active) {
    // Quitter un Lucky Shot rend le mode de jeu d'origine
    meta.luckyShot.active = false;
    if (meta.luckyShot.prevVsAI !== undefined) engine.vsAI = meta.luckyShot.prevVsAI;
    syncModeButtons();
  }
  if (!engine.vsAI || !meta.activeTable || !chargeStake) {
    meta.activeStakePaid = false;
    return;
  }
  const fee = meta.activeTable.entryFee || 0;
  if (fee > 0 && profile.data.coins >= fee) {
    profile.data.coins -= fee;
    profile.save();
    meta.activeStakePaid = true;
    showToast(`🏆 ${meta.activeTable.name} • Mise -${fee} 🪙`);
  } else {
    meta.activeStakePaid = false;
    if (fee > 0) showToast('Mode entraînement (pièces insuffisantes pour la mise)');
  }
}

document.getElementById('btn-mode').addEventListener('click', () => {
  if (!confirmAbandonIfNeeded('Changer de mode')) return;
  engine.vsAI = !engine.vsAI;
  syncModeButtons();
  savePrefs();
  if (meta) {
    meta.activeStakePaid = false;
    meta.luckyShot.active = false;
  }
  aiPlan = null;
  strikeAnim = null;
  if (isUserPaused) setUserPaused(false);
  engine.resetGame();
});

document.getElementById('btn-restart').addEventListener('click', (e) => {
  const wasGameOver = engine.state === 'GAME_OVER';
  if (!wasGameOver && !confirmAbandonIfNeeded('Recommencer')) {
    e.stopImmediatePropagation();
    return;
  }
  prepareArenaStakeForRematch(wasGameOver);
  aiPlan = null;
  strikeAnim = null;
  if (isUserPaused) setUserPaused(false);
  engine.resetGame();
});

document.getElementById('btn-play-again').addEventListener('click', () => {
  document.getElementById('gameover-modal').classList.add('hidden');
  document.getElementById('gameover-modal').classList.remove('flex');
  prepareArenaStakeForRematch(true);
  aiPlan = null;
  strikeAnim = null;
  if (isUserPaused) setUserPaused(false);
  engine.resetGame();
});

function updateHUD() {
  const p1Card = document.getElementById('p1-card');
  const p2Card = document.getElementById('p2-card');
  p1Card.classList.toggle('border-amber-400', engine.currentPlayer === 1);
  p1Card.classList.toggle('border-transparent', engine.currentPlayer !== 1);
  p2Card.classList.toggle('border-amber-400', engine.currentPlayer === 2);
  p2Card.classList.toggle('border-transparent', engine.currentPlayer !== 2);

  document.getElementById('p1-level').textContent = `N${profile.data.level}`;
  const p1NameEl = document.getElementById('p1-name');
  const p1AvEl = document.getElementById('p1-avatar');
  if (p1NameEl && profile.data.username) p1NameEl.textContent = profile.data.username;
  if (p1AvEl && profile.data.avatar) p1AvEl.textContent = profile.data.avatar;
  document.getElementById('p1-coins').textContent = `🪙 ${profile.data.coins}`;
  const xpPct = Math.min(100, (profile.data.xp / profile.xpForNextLevel()) * 100);
  document.getElementById('p1-xp-bar').style.width = `${xpPct}%`;
  document.getElementById('p2-cue-label').textContent = `Queue : ${profile.getActiveCue().name}`;

  const label = (g) => {
    if (!g) return 'Libre';
    if (gameStyle === 'uk') return g === 'solids' ? 'Rouges' : 'Jaunes';
    return g === 'solids' ? 'Pleines' : 'Rayées';
  };
  document.getElementById('p1-group').textContent = label(engine.groups[1]);
  document.getElementById('p2-group').textContent = label(engine.groups[2]);

  renderPlayerBalls('p1-balls', engine.groups[1]);
  renderPlayerBalls('p2-balls', engine.groups[2]);

  const potPill = document.getElementById('hud-pot-pill');
  if (potPill && meta) {
    const t = meta.activeTable || POOL_TABLES[0];
    if (meta.luckyShot.active) {
      potPill.textContent = '🎯 Lucky Shot';
    } else if (!engine.vsAI) {
      potPill.textContent = '👥 2 Joueurs';
    } else if (meta.activeStakePaid) {
      potPill.textContent = `🏆 ${t.name} • ${t.prize} 🪙`;
    } else {
      potPill.textContent = `🏆 ${t.name}`;
    }
  }

  const status = document.getElementById('status-banner');
  const pName = engine.currentPlayer === 1 ? (profile.data.username || 'Joueur 1') : (engine.vsAI ? `IA ${DIFF_LABELS[engine.aiDifficulty]}` : 'Joueur 2');
  const shotsTag = (engine.ruleMode === 'uk' && engine.shotsRemaining > 1) ? ` (${engine.shotsRemaining} coups)` : '';
  const needPocketCall = engine.state === 'AIMING'
    && !(engine.vsAI && engine.currentPlayer === 2)
    && !(meta && meta.luckyShot.active)
    && typeof engine.isOnEightBall === 'function'
    && engine.isOnEightBall()
    && engine.calledPocket === null;

  if (engine.state === 'ERROR') status.textContent = `Erreur : ${engine.errorReason || 'État bloqué'}`;
  else if (engine.state === 'BALL_IN_HAND') status.textContent = `Bille en main${engine.ballInHandZone === 'kitchen' ? ' (derrière la ligne)' : ''} — ${pName}${shotsTag}`;
  else if (needPocketCall) status.textContent = `🎯 Bille 8 : cliquez une poche (${pName})`;
  else if (engine.isBreakShot) status.textContent = `Casse — À ${pName}`;
  else status.textContent = `Tour de ${pName}${shotsTag}`;

  if (engine.state === 'GAME_OVER') {
    const winName = engine.winner === 1 ? (profile.data.username || 'Joueur 1') : (engine.vsAI ? `IA ${DIFF_LABELS[engine.aiDifficulty]}` : 'Joueur 2');
    document.getElementById('winner-title').textContent = `${winName} gagne !`;
    document.getElementById('winner-reason').textContent = engine.winReason;
    const modal = document.getElementById('gameover-modal');
    modal.classList.remove('hidden');
    modal.classList.add('flex');
  }
}

function renderPlayerBalls(elId, group) {
  const container = document.getElementById(elId);
  container.innerHTML = '';
  if (!group) return;
  const start = group === 'solids' ? 1 : 9;
  for (let n = start; n < start + 7; n++) {
    const b = engine.balls.find(ball => ball.num === n);
    const div = document.createElement('div');
    if (gameStyle === 'uk') {
      div.className = `hud-ball ${b && b.potted ? 'potted' : ''}`;
      div.style.backgroundColor = group === 'solids' ? '#dc2626' : '#facc15';
    } else {
      div.className = `hud-ball ${n >= 9 ? 'striped' : ''} ${b && b.potted ? 'potted' : ''}`;
      div.style.backgroundColor = BALL_COLORS[n];
      div.innerHTML = `<span>${n}</span>`;
    }
    container.appendChild(div);
  }
}

let toastTimer = null;
function showToast(msg) {
  const el = document.getElementById('toast-msg');
  el.textContent = msg;
  el.style.opacity = '1';
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { el.style.opacity = '0'; }, 2400);
}

const chatTimers = { 1: null, 2: null };
function showChatBubble(playerNum, msg) {
  const el = document.getElementById(playerNum === 1 ? 'p1-chat-bubble' : 'p2-chat-bubble');
  if (!el) return;
  el.textContent = msg;
  el.classList.remove('hidden');
  clearTimeout(chatTimers[playerNum]);
  chatTimers[playerNum] = setTimeout(() => {
    el.classList.add('hidden');
  }, 2600);
}

const btnChat = document.getElementById('btn-chat');
const chatPopover = document.getElementById('chat-popover');
if (btnChat && chatPopover) {
  btnChat.addEventListener('click', (e) => {
    e.stopPropagation();
    chatPopover.classList.toggle('hidden');
  });
  chatPopover.querySelectorAll('.chat-quick-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      const msg = btn.getAttribute('data-msg') || btn.textContent;
      showChatBubble(1, msg);
      audio.playChime([660]);
      chatPopover.classList.add('hidden');
    });
  });
  document.addEventListener('pointerdown', (e) => {
    if (!chatPopover.classList.contains('hidden') && !chatPopover.contains(e.target) && e.target !== btnChat) {
      chatPopover.classList.add('hidden');
    }
  });
}

function drawBall(b, x = b.x, y = b.y, scale = 1, alpha = 1) {
  const r = POOL_CONFIG.BALL_R * scale;
  const isUK = gameStyle === 'uk';

  ctx.save();
  ctx.globalAlpha = alpha;

  if (scale > 0.7) {
    // Ombre directionnelle réaliste projetée depuis la lampe centrale au-dessus de la table
    const lx = (x - POOL_CONFIG.CANVAS_W / 2) * 0.011;
    const ly = (y - POOL_CONFIG.CANVAS_H / 2) * 0.014;
    ctx.beginPath();
    ctx.arc(x + (2.5 + lx) * scale, y + (3.8 + ly) * scale, r * 1.03, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(0, 0, 0, 0.38)';
    ctx.fill();
  }

  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
  ctx.clip();

  if (isUK) {
    let fill = '#f8fafc';
    if (b.num >= 1 && b.num <= 7) fill = '#dc2626';
    else if (b.num >= 9 && b.num <= 15) fill = '#facc15';
    else if (b.num === 8) fill = '#111827';
    ctx.fillStyle = fill;
    ctx.fillRect(x - r, y - r, r * 2, r * 2);

    if (b.num === 8) {
      ctx.beginPath();
      ctx.arc(x, y, r * 0.48, 0, Math.PI * 2);
      ctx.fillStyle = '#ffffff';
      ctx.fill();
      ctx.fillStyle = '#0f172a';
      ctx.font = `bold ${Math.round(10 * scale)}px sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('8', x, y + 0.5);
    }
  } else {
    if (b.isStripe) {
      ctx.fillStyle = '#f8fafc';
      ctx.fillRect(x - r, y - r, r * 2, r * 2);
      ctx.translate(x, y);
      ctx.rotate(b.rotAngle);
      ctx.fillStyle = b.color;
      ctx.fillRect(-r, -r * 0.56, r * 2, r * 1.12);
      ctx.rotate(-b.rotAngle);
      ctx.translate(-x, -y);
    } else {
      ctx.fillStyle = b.color;
      ctx.fillRect(x - r, y - r, r * 2, r * 2);
    }

    if (b.num > 0) {
      ctx.beginPath();
      ctx.arc(x, y, r * 0.48, 0, Math.PI * 2);
      ctx.fillStyle = '#ffffff';
      ctx.fill();
      ctx.fillStyle = '#0f172a';
      ctx.font = `bold ${Math.round(9.5 * scale)}px sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(b.num, x, y + 0.5);
    }
  }

  const shade = ctx.createRadialGradient(x - r * 0.35, y - r * 0.35, r * 0.08, x, y, r);
  shade.addColorStop(0, 'rgba(255, 255, 255, 0.65)');
  shade.addColorStop(0.28, 'rgba(255, 255, 255, 0.1)');
  shade.addColorStop(0.82, 'rgba(0, 0, 0, 0.2)');
  shade.addColorStop(1, 'rgba(0, 0, 0, 0.56)');
  ctx.fillStyle = shade;
  ctx.fillRect(x - r, y - r, r * 2, r * 2);

  // Reflet spéculaire net (éclairage studio pro)
  ctx.beginPath();
  ctx.ellipse(x - r * 0.34, y - r * 0.36, r * 0.26, r * 0.16, -0.55, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(255, 255, 255, 0.52)';
  ctx.fill();

  ctx.restore();
}

function drawCalledPockets(now) {
  if (engine.state !== 'AIMING' || (meta && meta.luckyShot.active)) return;
  const onEight = typeof engine.isOnEightBall === 'function' && engine.isOnEightBall();
  if (!onEight && engine.calledPocket === null) return;

  const pulse = 0.5 + 0.5 * Math.sin(now * 0.007);
  const isHuman = !(engine.vsAI && engine.currentPlayer === 2);

  ctx.save();
  for (let i = 0; i < engine.pockets.length; i++) {
    const p = engine.pockets[i];
    const isChosen = engine.calledPocket === i;
    if (!isChosen && !isHuman) continue;

    ctx.beginPath();
    ctx.arc(p.x, p.y, p.r + (isChosen ? 7 : 5 + pulse * 4), 0, Math.PI * 2);
    ctx.strokeStyle = isChosen
      ? (isHuman ? '#fbbf24' : '#f43f5e')
      : `rgba(251, 191, 36, ${0.35 + pulse * 0.45})`;
    ctx.lineWidth = isChosen ? 3.5 : 2;
    if (!isChosen) ctx.setLineDash([5, 5]);
    ctx.stroke();
    ctx.setLineDash([]);

    if (isChosen) {
      ctx.fillStyle = isHuman ? '#fbbf24' : '#f43f5e';
      ctx.font = '900 13px system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('★', p.x, p.y);
    }
  }
  ctx.restore();
}

function drawAimAndCue() {
  if (engine.state !== 'AIMING') return;
  const cue = engine.cueBall;
  const skin = profile.getActiveCue();

  if (!strikeAnim) {
    const ray = engine.computeAimRay(aimAngle);
    const isLucky = meta && meta.luckyShot.active;
    const isIllegal = !isLucky && ray.hitBall && typeof engine.isLegalTargetBall === 'function' && !engine.isLegalTargetBall(ray.hitBall.num);

    ctx.save();
    ctx.strokeStyle = isIllegal ? 'rgba(239, 68, 68, 0.9)' : 'rgba(255, 255, 255, 0.8)';
    ctx.lineWidth = 2;
    ctx.setLineDash([7, 6]);
    ctx.beginPath();
    ctx.moveTo(cue.x, cue.y);
    ctx.lineTo(ray.endX, ray.endY);
    ctx.stroke();
    ctx.setLineDash([]);

    ctx.beginPath();
    ctx.arc(ray.endX, ray.endY, POOL_CONFIG.BALL_R, 0, Math.PI * 2);
    ctx.strokeStyle = isIllegal ? '#ef4444' : 'rgba(255, 255, 255, 0.88)';
    ctx.lineWidth = isIllegal ? 2.4 : 1.8;
    ctx.stroke();

    if (isIllegal) {
      // Cercle rouge barré façon 8 Ball Pool sur bille illégale
      const rCross = POOL_CONFIG.BALL_R * 0.65;
      ctx.beginPath();
      ctx.moveTo(ray.endX - rCross, ray.endY - rCross);
      ctx.lineTo(ray.endX + rCross, ray.endY + rCross);
      ctx.strokeStyle = '#ef4444';
      ctx.lineWidth = 2.4;
      ctx.stroke();
    } else if (ray.hitBall && ray.targetDir) {
      // Halo doré discret sur la bille visée
      ctx.beginPath();
      ctx.arc(ray.hitBall.x, ray.hitBall.y, POOL_CONFIG.BALL_R + 3, 0, Math.PI * 2);
      ctx.strokeStyle = 'rgba(251, 191, 36, 0.7)';
      ctx.lineWidth = 2;
      ctx.stroke();

      ctx.strokeStyle = '#fbbf24';
      ctx.lineWidth = 2.6;
      ctx.beginPath();
      ctx.moveTo(ray.hitBall.x, ray.hitBall.y);
      ctx.lineTo(ray.hitBall.x + ray.targetDir.x * skin.guideLen, ray.hitBall.y + ray.targetDir.y * skin.guideLen);
      ctx.stroke();

      ctx.strokeStyle = 'rgba(255, 255, 255, 0.45)';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.moveTo(ray.endX, ray.endY);
      ctx.lineTo(ray.endX + ray.cueDeflect.x * 55, ray.endY + ray.cueDeflect.y * 55);
      ctx.stroke();
    } else if (ray.railBounce) {
      // Prévisualisation du rebond sur bande (longueur selon la stat Visée de la canne)
      const bLen = skin.bounceLen || 70;
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.42)';
      ctx.lineWidth = 1.8;
      ctx.setLineDash([5, 5]);
      ctx.beginPath();
      ctx.moveTo(ray.endX, ray.endY);
      ctx.lineTo(ray.endX + ray.railBounce.x * bLen, ray.endY + ray.railBounce.y * bLen);
      ctx.stroke();
      ctx.setLineDash([]);
    }
    ctx.restore();
  }

  let pullback = 20 + shotPower * 95;
  if (strikeAnim) {
    const t = strikeAnim.progress;
    const ease = t * t * t;
    pullback = strikeAnim.startPullback * (1 - ease) + 12 * ease;
  }

  const cueLen = 315;
  ctx.save();
  ctx.translate(cue.x, cue.y);
  ctx.rotate(aimAngle);

  ctx.fillStyle = 'rgba(0,0,0,0.35)';
  ctx.fillRect(-pullback - cueLen, 4, cueLen, 7);

  // Lueur de charge sur le procédé : plus la puissance monte, plus elle s'intensifie (cyan -> rouge)
  if (!strikeAnim && shotPower > 0.05) {
    const hue = 190 - shotPower * 190;
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    const gr = ctx.createRadialGradient(-pullback - 3, 0, 0, -pullback - 3, 0, 10 + shotPower * 22);
    gr.addColorStop(0, `hsla(${hue}, 100%, 65%, ${0.35 + shotPower * 0.45})`);
    gr.addColorStop(1, `hsla(${hue}, 100%, 55%, 0)`);
    ctx.fillStyle = gr;
    ctx.beginPath();
    ctx.arc(-pullback - 3, 0, 10 + shotPower * 22, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }
  ctx.fillStyle = skin.tip;
  ctx.fillRect(-pullback - 6, -3, 6, 6);

  ctx.fillStyle = '#f8fafc';
  ctx.fillRect(-pullback - 14, -3.2, 8, 6.4);

  const shaftGrad = ctx.createLinearGradient(-pullback - 180, 0, -pullback - 14, 0);
  shaftGrad.addColorStop(0, skin.shaft[0]);
  shaftGrad.addColorStop(1, skin.shaft[1]);
  ctx.fillStyle = shaftGrad;
  ctx.beginPath();
  ctx.moveTo(-pullback - 14, -3.2);
  ctx.lineTo(-pullback - 180, -5);
  ctx.lineTo(-pullback - 180, 5);
  ctx.lineTo(-pullback - 14, 3.2);
  ctx.closePath();
  ctx.fill();

  ctx.fillStyle = skin.butt;
  ctx.beginPath();
  ctx.moveTo(-pullback - 180, -5);
  ctx.lineTo(-pullback - cueLen, -6.5);
  ctx.lineTo(-pullback - cueLen, 6.5);
  ctx.lineTo(-pullback - 180, 5);
  ctx.closePath();
  ctx.fill();

  if (skin.glow) {
    ctx.save();
    ctx.shadowColor = skin.glow;
    ctx.shadowBlur = 10;
    ctx.fillStyle = skin.accent;
    ctx.fillRect(-pullback - 186, -5.2, 6, 10.4);
    ctx.fillRect(-pullback - cueLen + 10, -6.3, 5, 12.6);
    ctx.restore();
  } else {
    ctx.fillStyle = skin.accent;
    ctx.fillRect(-pullback - 186, -5.2, 6, 10.4);
    ctx.fillRect(-pullback - cueLen + 10, -6.3, 5, 12.6);
  }

  // Détails stylés selon le modèle de canne
  if (skin.pattern === 'carbon' || skin.pattern === 'neon') {
    ctx.fillStyle = 'rgba(255,255,255,0.22)';
    for (let x = -pullback - 210; x > -pullback - cueLen + 25; x -= 18) {
      ctx.fillRect(x, -5.6, 5, 11.2);
    }
  } else if (skin.pattern === 'flames' || skin.pattern === 'royal') {
    ctx.fillStyle = skin.accent;
    ctx.fillRect(-pullback - 235, -5.8, 18, 11.6);
    ctx.fillRect(-pullback - 275, -6.1, 8, 12.2);
  } else if (skin.pattern === 'galaxy') {
    ctx.fillStyle = '#ffffff';
    for (let i = 0; i < 6; i++) {
      ctx.beginPath();
      ctx.arc(-pullback - 205 - i * 18, (i % 2 === 0 ? -2.2 : 2.2), 1.4, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  ctx.restore();
}

let lastTime = performance.now();
let rafId = null;
let isUserPaused = false;
let isBackgroundPaused = false;

function startLoop() {
  if (rafId !== null || isBackgroundPaused || isUserPaused) return;
  lastTime = performance.now();
  rafId = requestAnimationFrame(loop);
}

function stopLoop() {
  if (rafId !== null) {
    cancelAnimationFrame(rafId);
    rafId = null;
  }
}

document.addEventListener('visibilitychange', () => {
  if (document.hidden) {
    isBackgroundPaused = true;
    releaseWakeLock();
    stopLoop();
    engine.setPaused(true);
    isAimingCanvas = false;
    isDraggingPower = false;
    draggingSpin = false;
    fineAimDir = 0;
    updatePowerUI(0);
    if (audio.ctx && audio.ctx.state === 'running') {
      audio.ctx.suspend().catch(() => {});
    }
  } else {
    isBackgroundPaused = false;
    if (!isUserPaused) {
      engine.setPaused(false);
      requestWakeLock();
      if (audio.enabled && audio.ctx && audio.ctx.state === 'suspended') {
        audio.ctx.resume().catch(() => {});
      }
      startLoop();
    }
  }
});

function loop(now) {
  rafId = null;
  if (isBackgroundPaused || isUserPaused) return;

  const dt = Math.min((now - lastTime) / 1000, 0.1);
  lastTime = now;

  if (fineAimDir !== 0 && engine.state === 'AIMING' && !strikeAnim && !(engine.vsAI && engine.currentPlayer === 2)) {
    targetAimAngle += fineAimDir * 0.32 * dt; // Rotation micro-précise continue en appui maintenu
  }

  if (aiPlan) {
    if (aiPlan.gameId !== engine.gameId || engine.state !== 'AIMING' || engine.currentPlayer !== 2) {
      aiPlan = null;
    } else {
      targetAimAngle = aiPlan.targetAngle;
      const diff = normalizeAngleDiff(aiPlan.targetAngle - aimAngle);
      aimAngle += diff * Math.min(1, dt * 8);
      aiPlan.timer -= dt;
      if (aiPlan.timer <= 0) {
        const plan = aiPlan;
        aiPlan = null;
        triggerSmoothStrike(plan.targetAngle, plan.power, plan.spinX || 0, plan.spinY || 0, plan.gameId);
      }
    }
  } else if (engine.state === 'AIMING' && !strikeAnim) {
    // Lissage angulaire fluide 60-144 FPS (supprime les micro-tremblements du doigt)
    const diff = normalizeAngleDiff(targetAimAngle - aimAngle);
    const smoothFactor = 1 - Math.exp(-26 * dt);
    aimAngle += diff * smoothFactor;
  }

  if (strikeAnim) {
    if (strikeAnim.gameId !== engine.gameId) {
      strikeAnim = null;
    } else {
      strikeAnim.progress += dt * 11;
      if (strikeAnim.progress >= 1) {
        const s = strikeAnim;
        strikeAnim = null;
        if (s.gameId === engine.gameId) {
          const isAIShot = engine.vsAI && engine.currentPlayer === 2;
          const cueStats = isAIShot ? null : getPlayerCue(engine.currentPlayer);
          engine.shoot(s.angle, s.power, s.spinX, s.spinY, cueStats);
        }
      }
    }
  }

  // Shot Clock 30s (en pause si modale ouverte, hors Lucky Shot, hors IA, en phase AIMING/BALL_IN_HAND)
  const isHumanTurn = (engine.state === 'AIMING' || engine.state === 'BALL_IN_HAND')
    && !strikeAnim
    && !(engine.vsAI && engine.currentPlayer === 2)
    && !(meta && meta.luckyShot.active)
    && !isAnyModalOpen()
    && !isVsOverlayVisible();
  if (isHumanTurn) {
    shotClock = Math.max(0, shotClock - dt);
    const secLeft = Math.ceil(shotClock);
    if (secLeft <= 5 && secLeft > 0 && secLeft < lastClockBeepSec) {
      lastClockBeepSec = secLeft;
      audio.playTick(secLeft);
    }
    const clockMax = getCueClockMax(engine.currentPlayer);
    const pct = Math.max(0, (shotClock / clockMax) * 100);
    if (p1TimerEl) {
      p1TimerEl.style.width = engine.currentPlayer === 1 ? `${pct}%` : '0%';
      p1TimerEl.classList.toggle('danger', engine.currentPlayer === 1 && shotClock <= 5);
    }
    if (p2TimerEl) {
      p2TimerEl.style.width = engine.currentPlayer === 2 ? `${pct}%` : '0%';
      p2TimerEl.classList.toggle('danger', engine.currentPlayer === 2 && shotClock <= 5);
    }
    if (shotClock <= 0 && typeof engine.forceTimeoutFoul === 'function') {
      shotClock = clockMax;
      engine.forceTimeoutFoul();
    }
  } else if (!isAnyModalOpen()) {
    if (p1TimerEl) {
      p1TimerEl.style.width = engine.currentPlayer === 1 ? '100%' : '0%';
      p1TimerEl.classList.remove('danger');
    }
    if (p2TimerEl) {
      p2TimerEl.style.width = engine.currentPlayer === 2 ? '100%' : '0%';
      p2TimerEl.classList.remove('danger');
    }
  }

  engine.update(dt);
  fx.update(dt);
  fx.updateTrails(engine.balls);
  // Son de roulement : proportionnel à la vitesse cumulée des billes en mouvement
  if (engine.state === 'MOVING') {
    let total = 0;
    for (const b of engine.balls) if (!b.potted) total += Math.hypot(b.vx, b.vy);
    audio.setRolling(Math.min(1, total / 40));
  } else {
    audio.setRolling(0);
  }

  ctx.save();
  ctx.clearRect(0, 0, POOL_CONFIG.CANVAS_W, POOL_CONFIG.CANVAS_H);

  if (fx.shake > 0.1) {
    ctx.translate((Math.random() - 0.5) * fx.shake, (Math.random() - 0.5) * fx.shake);
  }

  ctx.drawImage(tableCache, 0, 0);
  if (engine.state === 'BALL_IN_HAND' && engine.ballInHandZone === 'kitchen') {
    // Zone autorisée pour la bille en main (derrière la ligne de tête)
    const { PAD, TABLE_H } = POOL_CONFIG;
    ctx.save();
    ctx.fillStyle = 'rgba(52, 211, 153, 0.10)';
    ctx.fillRect(PAD, PAD, HEAD_STRING_X, TABLE_H);
    ctx.strokeStyle = 'rgba(52, 211, 153, 0.75)';
    ctx.lineWidth = 2;
    ctx.setLineDash([8, 6]);
    ctx.beginPath();
    ctx.moveTo(PAD + HEAD_STRING_X, PAD);
    ctx.lineTo(PAD + HEAD_STRING_X, PAD + TABLE_H);
    ctx.stroke();
    ctx.restore();
  }
  if (meta) meta.drawLuckyShotTarget(ctx);
  drawCalledPockets(now);

  for (const a of engine.pottingAnims) {
    const scale = 1 - a.progress * 0.55;
    const alpha = 1 - a.progress;
    drawBall(a.ball, a.x, a.y, scale, alpha);
  }

  fx.drawTrails(ctx, ballDisplayColor);

  for (const b of engine.balls) {
    if (!b.potted) drawBall(b);
  }

  if (engine.state === 'BALL_IN_HAND') {
    const cx = engine.cueBall.x;
    const cy = engine.cueBall.y;
    const grabColor = cueBallDragValid ? '#34d399' : '#ef4444';
    ctx.save();
    ctx.beginPath();
    ctx.arc(cx, cy, POOL_CONFIG.BALL_R + 9, 0, Math.PI * 2);
    ctx.strokeStyle = grabColor;
    ctx.lineWidth = 2.6;
    ctx.setLineDash([5, 4]);
    ctx.stroke();
    ctx.setLineDash([]);
    // 4 flèches directionnelles façon 8 Ball Pool (bille en main)
    ctx.fillStyle = grabColor;
    const off = POOL_CONFIG.BALL_R + 17;
    const dirs = [[0, -1], [0, 1], [-1, 0], [1, 0]];
    for (const [dx, dy] of dirs) {
      ctx.beginPath();
      ctx.moveTo(cx + dx * (off + 5), cy + dy * (off + 5));
      ctx.lineTo(cx + dx * off - dy * 4.5, cy + dy * off + dx * 4.5);
      ctx.lineTo(cx + dx * off + dy * 4.5, cy + dy * off - dx * 4.5);
      ctx.closePath();
      ctx.fill();
    }
    ctx.restore();
  }

  drawAimAndCue();
  fx.draw(ctx);
  ctx.restore();

  if (!isBackgroundPaused && !isUserPaused) {
    rafId = requestAnimationFrame(loop);
  }
}

if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('./sw.js').catch(() => {});
  });
}


// --- 5. CÂBLAGE MÉTA-JEU (PROFIL, MULTI-TABLES, SPIN & WIN, LUCKY SHOT) ---
if (meta) {
  function toggleModal(id, open) {
    const el = document.getElementById(id);
    if (!el) return;
    if (open && el.classList.contains('hidden')) audio.playUiOpen();
    el.classList.toggle('hidden', !open);
    el.classList.toggle('flex', open);
  }

  for (const modalId of DISMISSIBLE_MODAL_IDS) {
    const modalEl = document.getElementById(modalId);
    if (!modalEl) continue;
    modalEl.addEventListener('click', (e) => {
      if (e.target !== modalEl) return;
      if (modalId === 'spin-modal' && meta.spinState.spinning) return;
      toggleModal(modalId, false);
    });
  }

  window.addEventListener('keydown', (e) => {
    if (e.key !== 'Escape') return;
    for (const modalId of DISMISSIBLE_MODAL_IDS) {
      const modalEl = document.getElementById(modalId);
      if (!modalEl || modalEl.classList.contains('hidden')) continue;
      if (modalId === 'spin-modal' && meta.spinState.spinning) continue;
      toggleModal(modalId, false);
    }
  });

  function createCueStatsEl(skin) {
    const st = skin.stats || { force: 5, aim: 5, spin: 5, time: 5 };
    const grid = document.createElement('div');
    grid.className = 'cue-stats-grid';
    const rows = [
      ['Force', st.force, 'force'],
      ['Visée', st.aim, 'aim'],
      ['Effet', st.spin, 'spin'],
      ['Temps', st.time, 'time']
    ];
    for (const [label, val, cls] of rows) {
      const item = document.createElement('div');
      item.className = 'cue-stat-item';
      const lbl = document.createElement('span');
      lbl.className = 'cue-stat-label';
      lbl.textContent = label;
      const bar = document.createElement('div');
      bar.className = 'cue-stat-bar';
      const fill = document.createElement('div');
      fill.className = `cue-stat-fill ${cls}`;
      fill.style.width = `${Math.min(100, val * 10)}%`;
      bar.appendChild(fill);
      item.appendChild(lbl);
      item.appendChild(bar);
      grid.appendChild(item);
    }
    return grid;
  }

  // A. PROFIL & POINTS
  function openProfileModal() {
    const d = profile.data;
    const league = meta.getLeague(d.rankPoints || 0);
    const input = document.getElementById('profile-username-input');
    if (input) input.value = d.username || 'Joueur 1';
    const badge = document.getElementById('profile-league-badge');
    if (badge) badge.textContent = `${league.icon} ${league.name} • ${d.rankPoints || 0} pts`;

    const wins = d.wins || 0;
    const played = Math.max(wins, d.gamesPlayed || 0);
    const rate = played > 0 ? Math.round((wins / played) * 100) : 0;
    document.getElementById('stat-wins').textContent = wins;
    document.getElementById('stat-winrate').textContent = `${rate}%`;
    document.getElementById('stat-streak').textContent = d.winStreak || 0;
    document.getElementById('stat-combo').textContent = d.bestCombo || 0;

    const avBox = document.getElementById('profile-avatars');
    if (avBox) {
      avBox.innerHTML = '';
      for (const av of AVATAR_CHOICES) {
        const b = document.createElement('button');
        b.className = `meta-avatar-btn ${d.avatar === av ? 'active' : ''}`;
        b.textContent = av;
        b.addEventListener('click', () => {
          profile.data.avatar = av;
          profile.save();
          openProfileModal();
          updateHUD();
        });
        avBox.appendChild(b);
      }
    }

    const cuesBox = document.getElementById('profile-cues-list');
    if (cuesBox) {
      cuesBox.innerHTML = '';
      const activeCue = profile.getActiveCue();
      for (const s of CUE_SKINS) {
        const unlocked = profile.isCueUnlocked(s);
        const equipped = activeCue.id === s.id;
        const row = document.createElement('div');
        row.className = `meta-cue-row ${equipped ? 'equipped' : ''} ${!unlocked ? 'locked' : ''}`;

        const info = document.createElement('div');
        info.className = 'meta-cue-info';
        const title = document.createElement('div');
        title.className = 'meta-cue-name';
        title.textContent = `${s.name} • Guide ${s.guideLen}px`;
        const prev = document.createElement('div');
        prev.className = 'meta-cue-preview';
        prev.style.background = `linear-gradient(to right, ${s.butt}, ${s.accent}, ${s.shaft[0]}, ${s.shaft[1]}, ${s.tip})`;
        info.appendChild(title);
        info.appendChild(prev);
        info.appendChild(createCueStatsEl(s));

        const btn = document.createElement('button');
        btn.className = `meta-cue-btn ${equipped ? 'equipped' : (!unlocked ? 'locked' : '')}`;
        if (equipped) {
          btn.textContent = 'Équipée';
          btn.disabled = true;
        } else if (unlocked) {
          btn.textContent = 'Équiper';
          btn.addEventListener('click', () => {
            profile.data.selectedCue = s.id;
            profile.save();
            openProfileModal();
            updateHUD();
            showToast(`🎱 Canne équipée : ${s.name}`);
          });
        } else {
          btn.textContent = `🔒 ${s.minScore} pts ou niv. ${s.minLevel}`;
          btn.disabled = true;
        }

        row.appendChild(info);
        row.appendChild(btn);
        cuesBox.appendChild(row);
      }
    }

    const rescueBtn = document.getElementById('btn-claim-rescue');
    if (rescueBtn) {
      rescueBtn.classList.toggle('hidden', (profile.data.coins || 0) >= 25);
    }
    toggleModal('profile-modal', true);
  }

  document.getElementById('p1-card')?.addEventListener('click', openProfileModal);
  document.getElementById('btn-close-profile')?.addEventListener('click', () => toggleModal('profile-modal', false));
  document.getElementById('btn-save-profile')?.addEventListener('click', () => {
    const val = (document.getElementById('profile-username-input')?.value || '').trim();
    if (val) profile.data.username = val.slice(0, 16);
    profile.save();
    updateHUD();
    toggleModal('profile-modal', false);
    showToast('Profil mis à jour !');
  });
  document.getElementById('btn-claim-rescue')?.addEventListener('click', () => {
    if (profile.data.coins < 25) {
      profile.data.coins += 50;
      profile.save();
      updateHUD();
      openProfileModal();
      showToast('🎁 +50 🪙 de bonus secours ajoutés !');
    }
  });

  // B. MULTI-TABLES (ARÈNES)
  function openTablesModal() {
    const list = document.getElementById('tables-list');
    if (!list) return;
    list.innerHTML = '';
    for (const t of POOL_TABLES) {
      const canAfford = profile.data.coins >= t.entryFee;
      const item = document.createElement('div');
      item.className = `meta-table-item ${meta.activeTable.id === t.id ? 'active' : ''}`;
      item.innerHTML = `
        <div class="meta-table-title">${t.name}</div>
        <div class="meta-table-meta">${t.city} • IA ${DIFF_LABELS[t.aiDifficulty]}</div>
        <div class="meta-table-prize">Pot : ${t.prize} 🪙</div>
        <div class="meta-table-meta">Mise : ${t.entryFee} 🪙 • +${t.pointsWin} pts</div>
      `;
      const btn = document.createElement('button');
      btn.className = 'meta-btn-primary';
      btn.textContent = canAfford ? `Jouer (${t.entryFee} 🪙)` : 'Pièces insuffisantes';
      btn.disabled = !canAfford;
      btn.addEventListener('click', () => {
        if (profile.data.coins < t.entryFee) return;
        if (!confirmAbandonIfNeeded('Changer d’arène')) return;
        profile.data.coins -= t.entryFee;
        profile.save();
        meta.activeTable = t;
        meta.activeStakePaid = true;
        meta.luckyShot.active = false;
        gameStyle = t.ruleMode;
        engine.ruleMode = t.ruleMode;
        engine.aiDifficulty = t.aiDifficulty;
        engine.vsAI = true;
        syncModeButtons();
        savePrefs();
        buildTableCache();
        aiPlan = null;
        strikeAnim = null;
        if (isUserPaused) setUserPaused(false);
        engine.resetGame();
        toggleModal('tables-modal', false);
        showVsIntro();
        showToast(`🏆 Table ${t.name} • Pot ${t.prize} 🪙 !`);
      });
      item.appendChild(btn);
      list.appendChild(item);
    }
    toggleModal('tables-modal', true);
  }

  document.getElementById('btn-tables')?.addEventListener('click', openTablesModal);
  document.getElementById('btn-close-tables')?.addEventListener('click', () => toggleModal('tables-modal', false));

  // C. ROUE SPIN & WIN
  const spinCanvas = document.getElementById('spin-canvas');
  function openSpinModal() {
    meta.drawWheel(spinCanvas, meta.spinState.angle);
    const canSpin = meta.canSpinNow(profile);
    const btn = document.getElementById('btn-do-spin');
    const st = document.getElementById('spin-status');
    if (btn) btn.disabled = !canSpin || meta.spinState.spinning;
    if (st) st.textContent = canSpin ? '1 tour gratuit disponible !' : `Prochain tour dans ${meta.formatRemainingTime(profile.data.lastSpinAt)}`;
    toggleModal('spin-modal', true);
  }

  document.getElementById('btn-spin')?.addEventListener('click', openSpinModal);
  document.getElementById('btn-close-spin')?.addEventListener('click', () => {
    if (!meta.spinState.spinning) toggleModal('spin-modal', false);
  });

  document.getElementById('btn-do-spin')?.addEventListener('click', () => {
    if (meta.spinState.spinning || !meta.canSpinNow(profile)) return;
    meta.spinState.spinning = true;
    document.getElementById('btn-do-spin').disabled = true;

    const segIdx = meta.pickWeightedSegment();
    // Gain attribué et sauvegardé dès le clic : recharger la page pendant l'animation ne permet pas de relancer
    const won = SPIN_SEGMENTS[segIdx];
    profile.data.lastSpinAt = Date.now();
    if (won.lucky > 0) profile.data.freeLuckyShots = (profile.data.freeLuckyShots || 0) + won.lucky;
    profile.addRewards(won.xp, won.coins);
    const n = SPIN_SEGMENTS.length;
    const slice = (Math.PI * 2) / n;
    // La flèche est en haut (-Math.PI / 2)
    const targetMod = (-Math.PI / 2) - (segIdx * slice + slice / 2);
    const startAngle = meta.spinState.angle;
    const extraSpins = Math.PI * 2 * (5 + Math.floor(Math.random() * 2));
    const endAngle = startAngle + extraSpins + ((targetMod - startAngle) % (Math.PI * 2) + Math.PI * 2) % (Math.PI * 2);
    const duration = 3600;
    const startTime = performance.now();

    let lastSeg = -1;
    function animWheel(now) {
      const t = Math.min(1, (now - startTime) / duration);
      const ease = 1 - Math.pow(1 - t, 3);
      meta.spinState.angle = startAngle + (endAngle - startAngle) * ease;
      // « Cliquet » de la roue à chaque segment qui passe sous la flèche
      const seg = Math.floor(meta.spinState.angle / slice);
      if (seg !== lastSeg) {
        lastSeg = seg;
        audio.playUiClick();
      }
      meta.drawWheel(spinCanvas, meta.spinState.angle);
      if (t < 1) {
        requestAnimationFrame(animWheel);
      } else {
        meta.spinState.spinning = false;
        audio.playWin();
        document.getElementById('spin-status').textContent = `🎉 Gagné : ${won.label} !`;
        updateHUD();
      }
    }
    requestAnimationFrame(animWheel);
  });

  // D. LUCKY SHOT
  document.getElementById('btn-lucky')?.addEventListener('click', () => {
    if (meta.luckyShot.active) {
      showToast('🎯 Lucky Shot déjà en cours : tirez !');
      return;
    }
    if (!meta.canPlayLuckyShot(profile)) {
      showToast(`🎯 Lucky Shot disponible dans ${meta.formatRemainingTime(profile.data.lastLuckyShotAt)}`);
      return;
    }
    if (!confirmAbandonIfNeeded('Lancer un Lucky Shot')) return;
    aiPlan = null;
    strikeAnim = null;
    if (isUserPaused) setUserPaused(false);
    meta.activeStakePaid = false;
    meta.setupLuckyShot(engine, profile);
    syncModeButtons();
    showToast('🎯 LUCKY SHOT : 1 coup pour placer la bille au centre !');
    updateHUD();
  });

  // E. OVERLAY MATCHMAKING VS
  let vsTimer = null;
  function showVsIntro() {
    const overlay = document.getElementById('vs-overlay');
    if (!overlay) return;
    const t = meta.activeTable || POOL_TABLES[0];
    const modeLabel = !engine.vsAI
      ? 'Match 2 Joueurs'
      : (meta.activeStakePaid ? `Pot ${t.prize} 🪙` : 'Entraînement');
    document.getElementById('vs-arena-name').textContent = `🏆 ${t.name} • ${modeLabel}`;
    document.getElementById('vs-p1-name').textContent = profile.data.username || 'Joueur 1';
    document.getElementById('vs-p2-name').textContent = engine.vsAI ? `IA ${DIFF_LABELS[engine.aiDifficulty]}` : 'Joueur 2';
    overlay.classList.remove('hidden');
    overlay.classList.add('flex');
    clearTimeout(vsTimer);
    vsTimer = setTimeout(() => {
      overlay.classList.add('hidden');
      overlay.classList.remove('flex');
    }, 1350);
  }

  // Déclencher VS intro lors du choix d'une table ou nouvelle partie
  document.getElementById('btn-restart')?.addEventListener('click', showVsIntro);
  document.getElementById('btn-play-again')?.addEventListener('click', showVsIntro);

  // F. MISSIONS QUOTIDIENNES
  function openMissionsModal() {
    const list = document.getElementById('missions-list');
    if (!list) return;
    const mData = meta.ensureDailyMissions(profile);
    list.innerHTML = '';
    for (const def of DAILY_MISSIONS_DEF) {
      const it = mData.items.find((x) => x.id === def.id) || { progress: 0, claimed: false };
      const done = it.progress >= def.target;
      const row = document.createElement('div');
      row.className = `meta-cue-row ${it.claimed ? 'locked' : (done ? 'equipped' : '')}`;

      const info = document.createElement('div');
      info.className = 'meta-cue-info';
      const title = document.createElement('div');
      title.className = 'meta-cue-name';
      title.textContent = `${def.label} (${it.progress}/${def.target})`;
      const sub = document.createElement('div');
      sub.className = 'meta-table-meta';
      sub.style.textAlign = 'left';
      sub.textContent = `Récompense : +${def.coins} 🪙 • +${def.xp} XP`;
      info.appendChild(title);
      info.appendChild(sub);

      const btn = document.createElement('button');
      btn.className = `meta-cue-btn ${it.claimed ? 'locked' : (done ? 'equipped' : 'locked')}`;
      if (it.claimed) {
        btn.textContent = 'Réclamé ✓';
        btn.disabled = true;
      } else if (done) {
        btn.textContent = 'Réclamer';
        btn.addEventListener('click', () => {
          const claimed = meta.claimMission(profile, def.id);
          if (claimed) {
            audio.playChime([523.25, 659.25, 783.99, 1046.5]);
            showToast(`📋 Mission validée : +${claimed.coins} 🪙 • +${claimed.xp} XP !`);
            openMissionsModal();
            updateHUD();
          }
        });
      } else {
        btn.textContent = 'En cours';
        btn.disabled = true;
      }

      row.appendChild(info);
      row.appendChild(btn);
      list.appendChild(row);
    }
    toggleModal('missions-modal', true);
  }

  document.getElementById('btn-missions')?.addEventListener('click', openMissionsModal);
  document.getElementById('btn-close-missions')?.addEventListener('click', () => toggleModal('missions-modal', false));

  // G. BOUTIQUE CANNES & TAPIS
  function openShopModal() {
    const feltsBox = document.getElementById('shop-felts-list');
    if (feltsBox) {
      feltsBox.innerHTML = '';
      for (const f of SHOP_FELTS) {
        const owned = profile.data.ownedFelts.includes(f.id);
        const equipped = profile.data.selectedFelt === f.id;
        const card = document.createElement('div');
        card.className = `meta-table-item ${equipped ? 'active' : ''}`;
        const swatchColor = f.theme ? f.theme.felt[0] : '#16a34a';
        card.innerHTML = `
          <div style="height:22px;border-radius:6px;background:${swatchColor};border:1px solid rgba(255,255,255,0.25);"></div>
          <div class="meta-table-title">${f.name}</div>
          <div class="meta-table-meta">${f.price === 0 ? 'Gratuit' : `${f.price} 🪙`}</div>
        `;
        const btn = document.createElement('button');
        btn.className = 'meta-btn-primary';
        if (equipped) {
          btn.textContent = 'Équipé';
          btn.disabled = true;
        } else if (owned) {
          btn.textContent = 'Équiper';
          btn.addEventListener('click', () => {
            profile.data.selectedFelt = f.id;
            profile.save();
            buildTableCache();
            openShopModal();
            showToast(`🎨 Tapis équipé : ${f.name}`);
          });
        } else {
          btn.textContent = `Acheter (${f.price} 🪙)`;
          btn.disabled = profile.data.coins < f.price;
          btn.addEventListener('click', () => {
            if (profile.data.coins < f.price) return;
            profile.data.coins -= f.price;
            profile.data.ownedFelts.push(f.id);
            profile.data.selectedFelt = f.id;
            profile.save();
            buildTableCache();
            audio.playChime([523.25, 659.25, 783.99]);
            openShopModal();
            updateHUD();
            showToast(`🛒 Tapis acheté : ${f.name} !`);
          });
        }
        card.appendChild(btn);
        feltsBox.appendChild(card);
      }
    }

    const cuesBox = document.getElementById('shop-cues-list');
    if (cuesBox) {
      cuesBox.innerHTML = '';
      const activeCue = profile.getActiveCue();
      for (const s of CUE_SKINS) {
        if (s.minScore === 0) continue;
        const price = s.minScore * 2;
        const unlocked = profile.isCueUnlocked(s);
        const equipped = activeCue.id === s.id;
        const row = document.createElement('div');
        row.className = `meta-cue-row ${equipped ? 'equipped' : ''}`;

        const info = document.createElement('div');
        info.className = 'meta-cue-info';
        const title = document.createElement('div');
        title.className = 'meta-cue-name';
        title.textContent = `${s.name} • Guide ${s.guideLen}px`;
        const prev = document.createElement('div');
        prev.className = 'meta-cue-preview';
        prev.style.background = `linear-gradient(to right, ${s.butt}, ${s.accent}, ${s.shaft[0]}, ${s.shaft[1]}, ${s.tip})`;
        info.appendChild(title);
        info.appendChild(prev);
        info.appendChild(createCueStatsEl(s));

        const btn = document.createElement('button');
        btn.className = `meta-cue-btn ${equipped ? 'equipped' : ''}`;
        if (equipped) {
          btn.textContent = 'Équipée';
          btn.disabled = true;
        } else if (unlocked) {
          btn.textContent = 'Équiper';
          btn.addEventListener('click', () => {
            profile.data.selectedCue = s.id;
            profile.save();
            openShopModal();
            updateHUD();
          });
        } else {
          btn.textContent = `Acheter ${price} 🪙`;
          btn.disabled = profile.data.coins < price;
          if (btn.disabled) btn.classList.add('locked');
          btn.addEventListener('click', () => {
            if (profile.data.coins < price) return;
            profile.data.coins -= price;
            if (!Array.isArray(profile.data.ownedCues)) profile.data.ownedCues = [];
            profile.data.ownedCues.push(s.id);
            profile.data.selectedCue = s.id;
            profile.save();
            audio.playChime([523.25, 659.25, 783.99, 1046.5]);
            openShopModal();
            updateHUD();
            showToast(`🎱 Canne achetée & équipée : ${s.name} !`);
          });
        }

        row.appendChild(info);
        row.appendChild(btn);
        cuesBox.appendChild(row);
      }
    }

    toggleModal('shop-modal', true);
  }

  document.getElementById('btn-shop')?.addEventListener('click', openShopModal);
  document.getElementById('btn-close-shop')?.addEventListener('click', () => toggleModal('shop-modal', false));
}

applySavedPrefs();
updateHUD();
startLoop();
}
