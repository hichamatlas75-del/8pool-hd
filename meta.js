/**
 * 8 BALL POOL HD — MODULE MÉTA-JEU
 * Profil & Points/Ligues, Multi-Tables (Arènes), Roue Spin & Win, et Lucky Shot.
 */

const POOL_LEAGUES = [
  { name: 'Bronze',  minPts: 0,    color: '#cd7f32', icon: '🥉' },
  { name: 'Argent',  minPts: 200,  color: '#cbd5e1', icon: '🥈' },
  { name: 'Or',      minPts: 500,  color: '#fbbf24', icon: '🥇' },
  { name: 'Platine', minPts: 1000, color: '#38bdf8', icon: '💎' },
  { name: 'Diamant', minPts: 2000, color: '#c084fc', icon: '👑' }
];

const POOL_TABLES = [
  {
    id: 'fes',
    name: 'Fès Club',
    city: 'Maroc',
    entryFee: 25,
    prize: 50,
    pointsWin: 20,
    aiDifficulty: 'easy',
    ruleMode: 'uk',
    theme: { rail: '#063d2d', felt: ['#14874b', '#0f6b3a', '#094324'], wood: ['#3d1e0d', '#633015', '#291206'] }
  },
  {
    id: 'london',
    name: 'Londres',
    city: 'Royaume-Uni',
    entryFee: 50,
    prize: 100,
    pointsWin: 35,
    aiDifficulty: 'pro',
    ruleMode: 'uk',
    theme: { rail: '#083352', felt: ['#0c7bb3', '#095c8a', '#063b5c'], wood: ['#3b1606', '#6b2c0e', '#240c02'] }
  },
  {
    id: 'tokyo',
    name: 'Tokyo',
    city: 'Japon',
    entryFee: 150,
    prize: 300,
    pointsWin: 60,
    aiDifficulty: 'pro',
    ruleMode: 'us',
    theme: { rail: '#064e3b', felt: ['#059669', '#047857', '#064e3b'], wood: ['#1e1b4b', '#312e81', '#0f172a'] }
  },
  {
    id: 'vegas',
    name: 'Las Vegas',
    city: 'USA',
    entryFee: 500,
    prize: 1000,
    pointsWin: 100,
    aiDifficulty: 'master',
    ruleMode: 'us',
    theme: { rail: '#581c87', felt: ['#7e22ce', '#6b21a8', '#4c1d95'], wood: ['#3f1d0b', '#6d28d9', '#1e1b4b'] }
  },
  {
    id: 'monaco',
    name: 'Monaco VIP',
    city: 'Monaco',
    entryFee: 1000,
    prize: 2000,
    pointsWin: 180,
    aiDifficulty: 'master',
    ruleMode: 'us',
    theme: { rail: '#1e293b', felt: ['#1e293b', '#0f172a', '#020617'], wood: ['#78350f', '#d97706', '#451a03'] }
  }
];

const SPIN_SEGMENTS = [
  { label: '+50 🪙',      color: '#1e293b', text: '#fbbf24', coins: 50,   xp: 0,   lucky: 0, weight: 28 },
  { label: '+100 🪙',     color: '#0f766e', text: '#ffffff', coins: 100,  xp: 0,   lucky: 0, weight: 22 },
  { label: '+100 XP',     color: '#4338ca', text: '#ffffff', coins: 0,    xp: 100, lucky: 0, weight: 16 },
  { label: '+250 🪙',     color: '#b45309', text: '#fef08a', coins: 250,  xp: 0,   lucky: 0, weight: 12 },
  { label: '🎯 Lucky',    color: '#be123c', text: '#ffffff', coins: 0,    xp: 25,  lucky: 1, weight: 10 },
  { label: '+500 🪙',     color: '#047857', text: '#a7f3d0', coins: 500,  xp: 0,   lucky: 0, weight: 7  },
  { label: '+200 XP',     color: '#6d28d9', text: '#e9d5ff', coins: 0,    xp: 200, lucky: 0, weight: 4  },
  { label: '1000 🪙',     color: '#ca8a04', text: '#020617', coins: 1000, xp: 50,  lucky: 0, weight: 1  }
];

const LUCKY_RINGS = [
  { maxDist: 18, color: '#fbbf24', label: 'OR !',    coins: 500, xp: 150 },
  { maxDist: 38, color: '#ef4444', label: 'ROUGE !', coins: 250, xp: 80  },
  { maxDist: 62, color: '#3b82f6', label: 'BLEU !',  coins: 100, xp: 40  },
  { maxDist: 86, color: '#f8fafc', label: 'BLANC',   coins: 50,  xp: 20  }
];

const AVATAR_CHOICES = ['J1', '🎱', '🦁', '👑', '🔥', '⚡'];


const DAILY_MISSIONS_DEF = [
  { id: 'pot5',   label: 'Empocher 5 billes',       type: 'pots',  target: 5, coins: 75,  xp: 40 },
  { id: 'combo2', label: 'Réussir un combo ×2',     type: 'combo', target: 1, coins: 100, xp: 50 },
  { id: 'win1',   label: 'Gagner 1 match',          type: 'wins',  target: 1, coins: 150, xp: 80 }
];

const SHOP_FELTS = [
  { id: 'default',  name: 'Tapis Arène (Auto)', price: 0,   theme: null },
  { id: 'emerald',  name: 'Émeraude Pro',       price: 120, theme: { rail: '#064e3b', felt: ['#10b981', '#059669', '#064e3b'], wood: ['#4a2511', '#6b3416', '#3b1c0b'] } },
  { id: 'royal',    name: 'Bleu Tournoi',       price: 200, theme: { rail: '#0c4a6e', felt: ['#0284c7', '#0369a1', '#0c4a6e'], wood: ['#3f1d0b', '#78350f', '#290f02'] } },
  { id: 'crimson',  name: 'Velours Bordeaux',   price: 350, theme: { rail: '#7f1d1d', felt: ['#b91c1c', '#991b1b', '#450a0a'], wood: ['#1e293b', '#334155', '#0f172a'] } },
  { id: 'obsidian', name: 'Noir Obsidienne',    price: 500, theme: { rail: '#1e293b', felt: ['#1e293b', '#0f172a', '#020617'], wood: ['#78350f', '#d97706', '#451a03'] } }
];

class MetaManager {
  constructor() {
    this.activeTable = POOL_TABLES[0];
    this.activeStakePaid = false;
    this.luckyShot = {
      active: false,
      shotTaken: false,
      targetX: 820,
      targetY: 300
    };
    this.spinState = {
      spinning: false,
      angle: 0
    };
  }

  ensureProfileFields(profile) {
    const d = profile.data;
    if (typeof d.username !== 'string' || !d.username.trim()) d.username = 'Joueur 1';
    if (typeof d.avatar !== 'string' || !d.avatar) d.avatar = 'J1';
    if (typeof d.gamesPlayed !== 'number' || !Number.isFinite(d.gamesPlayed)) d.gamesPlayed = d.wins || 0;
    if (typeof d.winStreak !== 'number' || !Number.isFinite(d.winStreak)) d.winStreak = 0;
    if (typeof d.bestCombo !== 'number' || !Number.isFinite(d.bestCombo)) d.bestCombo = 0;
    if (typeof d.rankPoints !== 'number' || !Number.isFinite(d.rankPoints)) d.rankPoints = (d.wins || 0) * 20;
    if (typeof d.lastSpinAt !== 'number' || !Number.isFinite(d.lastSpinAt)) d.lastSpinAt = 0;
    if (typeof d.lastLuckyShotAt !== 'number' || !Number.isFinite(d.lastLuckyShotAt)) d.lastLuckyShotAt = 0;
    if (typeof d.freeLuckyShots !== 'number' || !Number.isFinite(d.freeLuckyShots)) d.freeLuckyShots = 1;
    if (!Array.isArray(d.ownedFelts) || !d.ownedFelts.includes('default')) {
      d.ownedFelts = Array.isArray(d.ownedFelts) ? ['default', ...d.ownedFelts] : ['default'];
    }
    if (typeof d.selectedFelt !== 'string' || !d.ownedFelts.includes(d.selectedFelt)) d.selectedFelt = 'default';
    if (!Array.isArray(d.ownedCues)) d.ownedCues = [];
    if (d.selectedCue !== undefined && typeof d.selectedCue !== 'string') delete d.selectedCue;
    this.ensureDailyMissions(profile, false);
    profile.save();
  }

  ensureDailyMissions(profile, shouldSave = true) {
    // Date LOCALE (et non UTC) : les missions se renouvellent à minuit chez le joueur
    const now = new Date();
    const today = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
    if (!profile.data.missions || profile.data.missions.date !== today) {
      profile.data.missions = {
        date: today,
        items: DAILY_MISSIONS_DEF.map((m) => ({ id: m.id, progress: 0, claimed: false }))
      };
      if (shouldSave) profile.save();
    }
    return profile.data.missions;
  }

  recordMissionProgress(profile, type, amount = 1) {
    const mData = this.ensureDailyMissions(profile, false);
    let changed = false;
    for (const def of DAILY_MISSIONS_DEF) {
      if (def.type !== type) continue;
      const item = mData.items.find((it) => it.id === def.id);
      if (item && !item.claimed && item.progress < def.target) {
        item.progress = Math.min(def.target, item.progress + amount);
        changed = true;
      }
    }
    if (changed) profile.save();
  }

  claimMission(profile, id) {
    const mData = this.ensureDailyMissions(profile, false);
    const def = DAILY_MISSIONS_DEF.find((d) => d.id === id);
    const item = mData.items.find((it) => it.id === id);
    if (!def || !item || item.claimed || item.progress < def.target) return null;
    item.claimed = true;
    profile.addRewards(def.xp, def.coins);
    return def;
  }

  getActiveTheme(profile) {
    const feltId = profile?.data?.selectedFelt || 'default';
    const custom = SHOP_FELTS.find((f) => f.id === feltId && f.theme);
    if (custom) return custom.theme;
    return this.activeTable ? this.activeTable.theme : null;
  }

  getLeague(points) {
    let league = POOL_LEAGUES[0];
    for (const l of POOL_LEAGUES) {
      if (points >= l.minPts) league = l;
    }
    return league;
  }

  canSpinNow(profile) {
    return (Date.now() - (profile.data.lastSpinAt || 0)) >= 24 * 3600 * 1000;
  }

  canPlayLuckyShot(profile) {
    if ((profile.data.freeLuckyShots || 0) > 0) return true;
    return (Date.now() - (profile.data.lastLuckyShotAt || 0)) >= 24 * 3600 * 1000;
  }

  formatRemainingTime(lastTs) {
    const rem = Math.max(0, 24 * 3600 * 1000 - (Date.now() - (lastTs || 0)));
    const h = Math.floor(rem / 3600000);
    const m = Math.floor((rem % 3600000) / 60000);
    return `${h}h ${String(m).padStart(2, '0')}m`;
  }

  pickWeightedSegment() {
    const total = SPIN_SEGMENTS.reduce((s, seg) => s + seg.weight, 0);
    let r = Math.random() * total;
    for (let i = 0; i < SPIN_SEGMENTS.length; i++) {
      r -= SPIN_SEGMENTS[i].weight;
      if (r <= 0) return i;
    }
    return 0;
  }

  drawWheel(canvas, angle) {
    if (!canvas) return;
    const c = canvas.getContext('2d');
    const w = canvas.width;
    const h = canvas.height;
    const cx = w / 2;
    const cy = h / 2;
    const r = Math.min(cx, cy) - 10;
    const n = SPIN_SEGMENTS.length;
    const slice = (Math.PI * 2) / n;

    c.clearRect(0, 0, w, h);

    // Contour doré
    c.beginPath();
    c.arc(cx, cy, r + 6, 0, Math.PI * 2);
    c.fillStyle = '#fbbf24';
    c.fill();

    for (let i = 0; i < n; i++) {
      const start = angle + i * slice;
      const end = start + slice;
      const seg = SPIN_SEGMENTS[i];

      c.beginPath();
      c.moveTo(cx, cy);
      c.arc(cx, cy, r, start, end);
      c.closePath();
      c.fillStyle = seg.color;
      c.fill();
      c.strokeStyle = 'rgba(255,255,255,0.25)';
      c.lineWidth = 2;
      c.stroke();

      c.save();
      c.translate(cx, cy);
      c.rotate(start + slice / 2);
      c.textAlign = 'right';
      c.fillStyle = seg.text;
      c.font = 'bold 13px system-ui, sans-serif';
      c.fillText(seg.label, r - 14, 5);
      c.restore();
    }

    // Centre
    c.beginPath();
    c.arc(cx, cy, 22, 0, Math.PI * 2);
    c.fillStyle = '#0f172a';
    c.fill();
    c.strokeStyle = '#fbbf24';
    c.lineWidth = 3;
    c.stroke();

    // Flèche en haut
    c.beginPath();
    c.moveTo(cx - 12, 2);
    c.lineTo(cx + 12, 2);
    c.lineTo(cx, 24);
    c.closePath();
    c.fillStyle = '#ef4444';
    c.fill();
    c.strokeStyle = '#ffffff';
    c.lineWidth = 2;
    c.stroke();
  }

  drawLuckyShotTarget(ctx) {
    if (!this.luckyShot.active) return;
    const { targetX, targetY } = this.luckyShot;
    ctx.save();
    for (let i = LUCKY_RINGS.length - 1; i >= 0; i--) {
      const ring = LUCKY_RINGS[i];
      ctx.beginPath();
      ctx.arc(targetX, targetY, ring.maxDist, 0, Math.PI * 2);
      ctx.fillStyle = ring.color;
      ctx.globalAlpha = i === 0 ? 0.85 : 0.42;
      ctx.fill();
      ctx.globalAlpha = 0.85;
      ctx.strokeStyle = 'rgba(255,255,255,0.7)';
      ctx.lineWidth = 1.5;
      ctx.stroke();
    }
    ctx.restore();
  }

  setupLuckyShot(engine, profile = null) {
    // Le Lucky Shot est consommé dès son lancement (recliquer ne permet pas de re-tirer la cible)
    if (profile) {
      if ((profile.data.freeLuckyShots || 0) > 0) {
        profile.data.freeLuckyShots--;
      } else {
        profile.data.lastLuckyShotAt = Date.now();
      }
      profile.save();
    }
    this.luckyShot.prevVsAI = engine.vsAI;
    this.luckyShot.active = true;
    this.luckyShot.shotTaken = false;
    const { PAD, TABLE_W, TABLE_H } = POOL_CONFIG;
    this.luckyShot.targetX = PAD + 680 + Math.floor(Math.random() * 140);
    this.luckyShot.targetY = PAD + 140 + Math.floor(Math.random() * (TABLE_H - 280));

    engine.vsAI = false;
    engine.resetGame();
    engine.isBreakShot = false;
    for (const b of engine.balls) {
      if (b.num !== 0 && b.num !== 1) {
        b.potted = true;
        b.vx = 0;
        b.vy = 0;
      } else {
        b.potted = false;
        b.vx = 0;
        b.vy = 0;
      }
    }
    engine.cueBall.x = PAD + 220;
    engine.cueBall.y = PAD + TABLE_H / 2;
    const b1 = engine.balls.find(b => b.num === 1);
    if (b1) {
      b1.x = PAD + 440;
      b1.y = PAD + TABLE_H / 2 + (Math.random() - 0.5) * 60;
    }
    engine.state = 'AIMING';
    engine.currentPlayer = 1;
  }

  evaluateLuckyShot(engine, profile) {
    if (!this.luckyShot.active || !this.luckyShot.shotTaken) return null;
    this.luckyShot.active = false;
    this.luckyShot.shotTaken = false;

    const b1 = engine.balls.find(b => b.num === 1);
    if (engine.cueBall.potted || !b1 || b1.potted) {
      profile.save();
      return { won: false, label: 'Raté !', coins: 0, xp: 0 };
    }

    const dist = Math.hypot(b1.x - this.luckyShot.targetX, b1.y - this.luckyShot.targetY);
    for (const ring of LUCKY_RINGS) {
      if (dist <= ring.maxDist) {
        profile.addRewards(ring.xp, ring.coins);
        return { won: true, label: `LUCKY SHOT ${ring.label}`, coins: ring.coins, xp: ring.xp };
      }
    }

    profile.save();
    return { won: false, label: 'Hors cible !', coins: 0, xp: 0 };
  }
}
