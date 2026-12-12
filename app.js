/**
 * 8 BALL POOL HD — RENDU CANVAS RETINA, AUDIO WEB AUDIO API & CONTRÔLES
 * Supporte le mode US (Pleines/Rayées, tapis bleu) et Classique UK (Rouges/Jaunes, tapis vert).
 */

class PoolAudio {
  constructor() {
    this.enabled = true;
    this.ctx = null;
  }

  _init() {
    if (!this.ctx) {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (AudioCtx) this.ctx = new AudioCtx();
    }
    if (this.ctx && this.ctx.state === 'suspended') this.ctx.resume();
  }

  play(type, intensity = 0.7) {
    if (!this.enabled) return;
    this._init();
    if (!this.ctx) return;

    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.connect(gain);
    gain.connect(this.ctx.destination);

    const vol = Math.max(0.04, Math.min(0.6, intensity * 0.55));

    if (type === 'ball') {
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(1400 + Math.random() * 250, now);
      osc.frequency.exponentialRampToValueAtTime(320, now + 0.045);
      gain.gain.setValueAtTime(vol, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.05);
      osc.start(now);
      osc.stop(now + 0.055);
    } else if (type === 'rail') {
      osc.type = 'sine';
      osc.frequency.setValueAtTime(170, now);
      osc.frequency.exponentialRampToValueAtTime(65, now + 0.07);
      gain.gain.setValueAtTime(vol * 0.7, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.075);
      osc.start(now);
      osc.stop(now + 0.08);
    } else if (type === 'cue') {
      osc.type = 'square';
      osc.frequency.setValueAtTime(420, now);
      osc.frequency.exponentialRampToValueAtTime(110, now + 0.06);
      gain.gain.setValueAtTime(vol * 0.5, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.065);
      osc.start(now);
      osc.stop(now + 0.07);
    } else if (type === 'pocket') {
      osc.type = 'sine';
      osc.frequency.setValueAtTime(220, now);
      osc.frequency.exponentialRampToValueAtTime(70, now + 0.18);
      gain.gain.setValueAtTime(0.45, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.2);
      osc.start(now);
      osc.stop(now + 0.21);
    }
  }
}

// --- APPLICATION PRINCIPALE ---
const canvas = document.getElementById('pool-canvas');
const ctx = canvas.getContext('2d');
const audio = new PoolAudio();

let gameStyle = 'uk'; // 'uk' = Classique Rouge/Jaune + 8 noire | 'us' = Pleines/Rayées
let aimAngle = 0;
let shotPower = 0;
let isDraggingPower = false;
let isAimingCanvas = false;
let spin = { x: 0, y: 0 };

let engine = null;
engine = new PoolEngine({
  sound: ({ type, intensity }) => audio.play(type, intensity),
  toast: (msg) => showToast(msg),
  aiAim: ({ angle }) => { aimAngle = angle; },
  stateChange: () => { if (engine) updateHUD(); }
});

// --- GESTION RESPONSIVE & RETINA (HD) ---
function resizeCanvas() {
  const container = document.getElementById('table-container');
  const cw = container.clientWidth;
  const ch = container.clientHeight;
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
}

window.addEventListener('resize', resizeCanvas);
resizeCanvas();

function getCanvasCoords(clientX, clientY) {
  const rect = canvas.getBoundingClientRect();
  return {
    x: (clientX - rect.left) * (POOL_CONFIG.CANVAS_W / rect.width),
    y: (clientY - rect.top) * (POOL_CONFIG.CANVAS_H / rect.height)
  };
}

// --- CONTRÔLES VISÉE & BILLE EN MAIN ---
canvas.addEventListener('pointerdown', (e) => {
  if (engine.vsAI && engine.currentPlayer === 2) return;
  const pos = getCanvasCoords(e.clientX, e.clientY);

  if (engine.state === 'BALL_IN_HAND') {
    if (engine.isValidCuePos(pos.x, pos.y)) {
      engine.cueBall.x = pos.x;
      engine.cueBall.y = pos.y;
      engine.state = 'AIMING';
      updateHUD();
    }
    return;
  }

  if (engine.state === 'AIMING') {
    isAimingCanvas = true;
    aimAngle = Math.atan2(pos.y - engine.cueBall.y, pos.x - engine.cueBall.x);
  }
});

window.addEventListener('pointermove', (e) => {
  if (engine.state === 'BALL_IN_HAND' && !(engine.vsAI && engine.currentPlayer === 2)) {
    const pos = getCanvasCoords(e.clientX, e.clientY);
    if (engine.isValidCuePos(pos.x, pos.y)) {
      engine.cueBall.x = pos.x;
      engine.cueBall.y = pos.y;
    }
    return;
  }

  if (isAimingCanvas && engine.state === 'AIMING') {
    const pos = getCanvasCoords(e.clientX, e.clientY);
    aimAngle = Math.atan2(pos.y - engine.cueBall.y, pos.x - engine.cueBall.x);
  }
});

window.addEventListener('pointerup', () => {
  isAimingCanvas = false;
});

// --- JAUGE DE PUISSANCE ---
const powerTrack = document.getElementById('power-track');
const powerFill = document.getElementById('power-fill');
const powerCue = document.getElementById('power-cue');
const powerPct = document.getElementById('power-pct');

function updatePowerUI(p) {
  shotPower = Math.max(0, Math.min(1, p));
  powerFill.style.height = `${shotPower * 100}%`;
  powerCue.style.top = `${8 + shotPower * 90}px`;
  powerPct.textContent = `${Math.round(shotPower * 100)}%`;
}

powerTrack.addEventListener('pointerdown', (e) => {
  if (engine.state !== 'AIMING' || (engine.vsAI && engine.currentPlayer === 2)) return;
  isDraggingPower = true;
  powerTrack.setPointerCapture(e.pointerId);
  const rect = powerTrack.getBoundingClientRect();
  updatePowerUI((e.clientY - rect.top) / rect.height);
});

powerTrack.addEventListener('pointermove', (e) => {
  if (!isDraggingPower) return;
  const rect = powerTrack.getBoundingClientRect();
  updatePowerUI((e.clientY - rect.top) / rect.height);
});

powerTrack.addEventListener('pointerup', () => {
  if (!isDraggingPower) return;
  isDraggingPower = false;
  if (shotPower > 0.06) {
    engine.shoot(aimAngle, shotPower, spin.x, spin.y);
    resetSpin();
  }
  updatePowerUI(0);
});

// --- CONTRÔLEUR D'EFFET (SPIN) ---
const spinPad = document.getElementById('spin-pad');
const spinDot = document.getElementById('spin-dot');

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

let draggingSpin = false;
spinPad.addEventListener('pointerdown', (e) => { draggingSpin = true; setSpinFromEvent(e); });
window.addEventListener('pointermove', (e) => { if (draggingSpin) setSpinFromEvent(e); });
window.addEventListener('pointerup', () => { draggingSpin = false; });
document.getElementById('btn-reset-spin').addEventListener('click', resetSpin);

// Boutons visée fine
document.getElementById('btn-aim-left').addEventListener('click', () => { aimAngle -= 0.012; });
document.getElementById('btn-aim-right').addEventListener('click', () => { aimAngle += 0.012; });

// Bouton bascule US 8-Ball / Classique Rouge & Jaune
document.getElementById('btn-style').addEventListener('click', (e) => {
  gameStyle = gameStyle === 'uk' ? 'us' : 'uk';
  e.target.textContent = gameStyle === 'uk' ? 'Rouge/Jaune' : 'US 8-Ball';
  showToast(gameStyle === 'uk' ? 'Mode Classique : Rouges & Jaunes' : 'Mode US : Pleines & Rayées');
  updateHUD();
});

// Boutons HUD
document.getElementById('btn-sound').addEventListener('click', (e) => {
  audio.enabled = !audio.enabled;
  e.target.textContent = audio.enabled ? '🔊' : '🔇';
});

document.getElementById('btn-mode').addEventListener('click', (e) => {
  engine.vsAI = !engine.vsAI;
  e.target.textContent = engine.vsAI ? 'VS IA' : '2 JOUEURS';
  document.getElementById('p2-name').textContent = engine.vsAI ? 'IA Pro' : 'Joueur 2';
  engine.resetGame();
});

document.getElementById('btn-restart').addEventListener('click', () => engine.resetGame());
document.getElementById('btn-play-again').addEventListener('click', () => {
  document.getElementById('gameover-modal').classList.add('hidden');
  document.getElementById('gameover-modal').classList.remove('flex');
  engine.resetGame();
});

// --- MISE À JOUR DU HUD ---
function updateHUD() {
  const p1Card = document.getElementById('p1-card');
  const p2Card = document.getElementById('p2-card');
  p1Card.classList.toggle('border-amber-400', engine.currentPlayer === 1);
  p1Card.classList.toggle('border-transparent', engine.currentPlayer !== 1);
  p2Card.classList.toggle('border-amber-400', engine.currentPlayer === 2);
  p2Card.classList.toggle('border-transparent', engine.currentPlayer !== 2);

  const label = (g) => {
    if (!g) return 'Libre';
    if (gameStyle === 'uk') return g === 'solids' ? 'Rouges' : 'Jaunes';
    return g === 'solids' ? 'Pleines' : 'Rayées';
  };
  document.getElementById('p1-group').textContent = label(engine.groups[1]);
  document.getElementById('p2-group').textContent = label(engine.groups[2]);

  renderPlayerBalls('p1-balls', engine.groups[1]);
  renderPlayerBalls('p2-balls', engine.groups[2]);

  const status = document.getElementById('status-banner');
  const pName = engine.currentPlayer === 1 ? 'Joueur 1' : (engine.vsAI ? 'IA Pro' : 'Joueur 2');
  if (engine.state === 'BALL_IN_HAND') {
    status.textContent = `Bille en main — ${pName}`;
  } else if (engine.isBreakShot) {
    status.textContent = `Casse — À ${pName}`;
  } else {
    status.textContent = `Tour de ${pName}`;
  }

  if (engine.state === 'GAME_OVER') {
    const winName = engine.winner === 1 ? 'Joueur 1' : (engine.vsAI ? 'IA Pro' : 'Joueur 2');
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

// --- RENDU HD DE LA TABLE, DES BILLES 3D ET DE LA QUEUE ---
function drawTable() {
  const { CANVAS_W, CANVAS_H, PAD, TABLE_W, TABLE_H } = POOL_CONFIG;

  // 1. Cadre bois acajou verni
  const woodGrad = ctx.createLinearGradient(0, 0, CANVAS_W, CANVAS_H);
  woodGrad.addColorStop(0, '#4a2511');
  woodGrad.addColorStop(0.5, '#6b3416');
  woodGrad.addColorStop(1, '#3b1c0b');
  ctx.fillStyle = woodGrad;
  ctx.beginPath();
  ctx.roundRect(0, 0, CANVAS_W, CANVAS_H, 28);
  ctx.fill();

  // Bordure intérieure métallique dorée/bronze
  ctx.strokeStyle = 'rgba(255, 215, 130, 0.25)';
  ctx.lineWidth = 3;
  ctx.strokeRect(14, 14, CANVAS_W - 28, CANVAS_H - 28);

  // Repères diamants sur le cadre
  ctx.fillStyle = '#e2e8f0';
  for (let i = 1; i <= 7; i++) {
    if (i === 4) continue;
    const x = PAD + (TABLE_W / 8) * i;
    ctx.beginPath(); ctx.arc(x, 22, 3, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath(); ctx.arc(x, CANVAS_H - 22, 3, 0, Math.PI * 2); ctx.fill();
  }
  for (let j = 1; j <= 3; j++) {
    const y = PAD + (TABLE_H / 4) * j;
    ctx.beginPath(); ctx.arc(22, y, 3, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath(); ctx.arc(CANVAS_W - 22, y, 3, 0, Math.PI * 2); ctx.fill();
  }

  // 2. Bandes & Tapis (Vert tournoi en mode UK, Bleu tournoi en mode US)
  const isUK = gameStyle === 'uk';
  ctx.fillStyle = isUK ? '#064e3b' : '#0c4a6e';
  ctx.fillRect(PAD - 10, PAD - 10, TABLE_W + 20, TABLE_H + 20);

  const feltGrad = ctx.createRadialGradient(
    CANVAS_W / 2, CANVAS_H / 2, 40,
    CANVAS_W / 2, CANVAS_H / 2, 620
  );
  if (isUK) {
    feltGrad.addColorStop(0, '#16a34a');
    feltGrad.addColorStop(0.65, '#15803d');
    feltGrad.addColorStop(1, '#14532d');
  } else {
    feltGrad.addColorStop(0, '#0284c7');
    feltGrad.addColorStop(0.65, '#0369a1');
    feltGrad.addColorStop(1, '#0c4a6e');
  }
  ctx.fillStyle = feltGrad;
  ctx.fillRect(PAD, PAD, TABLE_W, TABLE_H);

  // Ombre intérieure réaliste sous les bandes
  ctx.save();
  ctx.strokeStyle = 'rgba(0, 0, 0, 0.35)';
  ctx.lineWidth = 10;
  ctx.strokeRect(PAD, PAD, TABLE_W, TABLE_H);
  ctx.restore();

  // Ligne de casse & point de mouche
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.22)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(PAD + 250, PAD);
  ctx.lineTo(PAD + 250, PAD + TABLE_H);
  ctx.stroke();

  ctx.fillStyle = 'rgba(255, 255, 255, 0.35)';
  ctx.beginPath();
  ctx.arc(PAD + 730, PAD + TABLE_H / 2, 4, 0, Math.PI * 2);
  ctx.fill();

  // 4. Les 6 poches HD
  for (const p of engine.pockets) {
    ctx.beginPath();
    ctx.arc(p.x, p.y, p.r + 4, 0, Math.PI * 2);
    ctx.fillStyle = '#1e293b';
    ctx.fill();

    const pGrad = ctx.createRadialGradient(p.x, p.y, 4, p.x, p.y, p.r);
    pGrad.addColorStop(0, '#000000');
    pGrad.addColorStop(1, '#0f172a');
    ctx.beginPath();
    ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
    ctx.fillStyle = pGrad;
    ctx.fill();
  }
}

function drawBall(b) {
  const r = POOL_CONFIG.BALL_R;
  const isUK = gameStyle === 'uk';

  // Ombre portée
  ctx.beginPath();
  ctx.arc(b.x + 3, b.y + 4, r, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(0, 0, 0, 0.35)';
  ctx.fill();

  ctx.save();
  ctx.beginPath();
  ctx.arc(b.x, b.y, r, 0, Math.PI * 2);
  ctx.clip();

  if (isUK) {
    // Mode Classique : Rouges (1-7), Jaunes (9-15), Noire (8), Blanche (0)
    let fill = '#f8fafc';
    if (b.num >= 1 && b.num <= 7) fill = '#dc2626';
    else if (b.num >= 9 && b.num <= 15) fill = '#facc15';
    else if (b.num === 8) fill = '#111827';

    ctx.fillStyle = fill;
    ctx.fillRect(b.x - r, b.y - r, r * 2, r * 2);

    // Seule la bille noire 8 porte un numéro
    if (b.num === 8) {
      ctx.beginPath();
      ctx.arc(b.x, b.y, r * 0.48, 0, Math.PI * 2);
      ctx.fillStyle = '#ffffff';
      ctx.fill();

      ctx.fillStyle = '#0f172a';
      ctx.font = 'bold 10px sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('8', b.x, b.y + 0.5);
    }
  } else {
    // Mode US 8-Ball : Pleines & Rayées numérotées
    if (b.isStripe) {
      ctx.fillStyle = '#f8fafc';
      ctx.fillRect(b.x - r, b.y - r, r * 2, r * 2);
      ctx.translate(b.x, b.y);
      ctx.rotate(b.rotAngle);
      ctx.fillStyle = b.color;
      ctx.fillRect(-r, -r * 0.56, r * 2, r * 1.12);
      ctx.rotate(-b.rotAngle);
      ctx.translate(-b.x, -b.y);
    } else {
      ctx.fillStyle = b.color;
      ctx.fillRect(b.x - r, b.y - r, r * 2, r * 2);
    }

    if (b.num > 0) {
      ctx.beginPath();
      ctx.arc(b.x, b.y, r * 0.48, 0, Math.PI * 2);
      ctx.fillStyle = '#ffffff';
      ctx.fill();

      ctx.fillStyle = '#0f172a';
      ctx.font = 'bold 9.5px sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(b.num, b.x, b.y + 0.5);
    }
  }

  // Effet 3D sphérique (ombre + reflet spéculaire)
  const shade = ctx.createRadialGradient(b.x - r * 0.35, b.y - r * 0.35, r * 0.1, b.x, b.y, r);
  shade.addColorStop(0, 'rgba(255, 255, 255, 0.55)');
  shade.addColorStop(0.35, 'rgba(255, 255, 255, 0.05)');
  shade.addColorStop(0.85, 'rgba(0, 0, 0, 0.18)');
  shade.addColorStop(1, 'rgba(0, 0, 0, 0.5)');
  ctx.fillStyle = shade;
  ctx.fillRect(b.x - r, b.y - r, r * 2, r * 2);

  ctx.restore();
}

function drawAimAndCue() {
  if (engine.state !== 'AIMING') return;
  const cue = engine.cueBall;
  const ray = engine.computeAimRay(aimAngle);

  // 1. Ligne de visée prédictive
  ctx.save();
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.78)';
  ctx.lineWidth = 2;
  ctx.setLineDash([7, 6]);
  ctx.beginPath();
  ctx.moveTo(cue.x, cue.y);
  ctx.lineTo(ray.endX, ray.endY);
  ctx.stroke();
  ctx.setLineDash([]);

  // Bille fantôme au point d'impact
  ctx.beginPath();
  ctx.arc(ray.endX, ray.endY, POOL_CONFIG.BALL_R, 0, Math.PI * 2);
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.85)';
  ctx.lineWidth = 1.8;
  ctx.stroke();

  // Trajectoire prévue de la bille cible + déviation blanche
  if (ray.hitBall && ray.targetDir) {
    ctx.strokeStyle = '#fbbf24';
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.moveTo(ray.hitBall.x, ray.hitBall.y);
    ctx.lineTo(ray.hitBall.x + ray.targetDir.x * 95, ray.hitBall.y + ray.targetDir.y * 95);
    ctx.stroke();

    ctx.strokeStyle = 'rgba(255, 255, 255, 0.45)';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(ray.endX, ray.endY);
    ctx.lineTo(ray.endX + ray.cueDeflect.x * 55, ray.endY + ray.cueDeflect.y * 55);
    ctx.stroke();
  }
  ctx.restore();

  // 2. Queue de billard HD
  const pullback = 20 + shotPower * 95;
  const cueLen = 310;

  ctx.save();
  ctx.translate(cue.x, cue.y);
  ctx.rotate(aimAngle);

  ctx.fillStyle = 'rgba(0,0,0,0.35)';
  ctx.fillRect(-pullback - cueLen, 4, cueLen, 7);

  ctx.fillStyle = '#38bdf8';
  ctx.fillRect(-pullback - 6, -3, 6, 6);

  ctx.fillStyle = '#f8fafc';
  ctx.fillRect(-pullback - 14, -3.2, 8, 6.4);

  const shaftGrad = ctx.createLinearGradient(-pullback - 150, 0, -pullback - 14, 0);
  shaftGrad.addColorStop(0, '#d97706');
  shaftGrad.addColorStop(1, '#fef3c7');
  ctx.fillStyle = shaftGrad;
  ctx.beginPath();
  ctx.moveTo(-pullback - 14, -3.2);
  ctx.lineTo(-pullback - 180, -5);
  ctx.lineTo(-pullback - 180, 5);
  ctx.lineTo(-pullback - 14, 3.2);
  ctx.closePath();
  ctx.fill();

  ctx.fillStyle = '#1e1b4b';
  ctx.beginPath();
  ctx.moveTo(-pullback - 180, -5);
  ctx.lineTo(-pullback - cueLen, -6.5);
  ctx.lineTo(-pullback - cueLen, 6.5);
  ctx.lineTo(-pullback - 180, 5);
  ctx.closePath();
  ctx.fill();

  ctx.restore();
}

// --- BOUCLE PRINCIPALE 60 FPS ---
function loop() {
  engine.step();
  ctx.clearRect(0, 0, POOL_CONFIG.CANVAS_W, POOL_CONFIG.CANVAS_H);
  drawTable();

  for (const b of engine.balls) {
    if (!b.potted) drawBall(b);
  }

  if (engine.state === 'BALL_IN_HAND') {
    ctx.beginPath();
    ctx.arc(engine.cueBall.x, engine.cueBall.y, POOL_CONFIG.BALL_R + 7, 0, Math.PI * 2);
    ctx.strokeStyle = '#34d399';
    ctx.lineWidth = 3;
    ctx.setLineDash([5, 4]);
    ctx.stroke();
    ctx.setLineDash([]);
  }

  drawAimAndCue();
  requestAnimationFrame(loop);
}

if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('./sw.js').catch(() => {});
  });
}

updateHUD();
loop();