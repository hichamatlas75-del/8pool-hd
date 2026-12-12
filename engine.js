/**
 * 8 BALL POOL HD — MOTEUR PHYSIQUE & RÈGLES OFFICIELLES
 * Sub-stepping 8x, collisions élastiques, géométrie des poches, spin et IA.
 */

const POOL_CONFIG = {
  CANVAS_W: 1100,
  CANVAS_H: 600,
  PAD: 50,             // Épaisseur du cadre bois + bandes
  TABLE_W: 1000,       // Surface de jeu (ratio exact 2:1)
  TABLE_H: 500,
  BALL_R: 13.5,
  POCKET_R_CORNER: 24,
  POCKET_R_SIDE: 22,
  SUB_STEPS: 8,        // Précision anti-tunneling
  FRICTION: 0.9885,    // Frottement tapis
  MIN_SPEED: 0.06,
  RESTITUTION_BALL: 0.95,
  RESTITUTION_RAIL: 0.80,
  MAX_SHOT_SPEED: 30
};

const BALL_COLORS = {
  0:  '#f8fafc', // Blanche
  1:  '#facc15', // Jaune
  2:  '#2563eb', // Bleu
  3:  '#dc2626', // Rouge
  4:  '#7c3aed', // Violet
  5:  '#f97316', // Orange
  6:  '#16a34a', // Vert
  7:  '#991b1b', // Bordeaux
  8:  '#111827', // Noire (8)
  9:  '#facc15',
  10: '#2563eb',
  11: '#dc2626',
  12: '#7c3aed',
  13: '#f97316',
  14: '#16a34a',
  15: '#991b1b'
};

class PoolEngine {
  constructor(callbacks = {}) {
    this.callbacks = callbacks;
    this.pockets = this._buildPockets();
    this.vsAI = true;
    this.resetGame();
  }

  _buildPockets() {
    const { PAD, TABLE_W, TABLE_H, POCKET_R_CORNER, POCKET_R_SIDE } = POOL_CONFIG;
    return [
      { x: PAD + 4,           y: PAD + 4,           r: POCKET_R_CORNER },
      { x: PAD + TABLE_W / 2, y: PAD - 3,           r: POCKET_R_SIDE   },
      { x: PAD + TABLE_W - 4, y: PAD + 4,           r: POCKET_R_CORNER },
      { x: PAD + 4,           y: PAD + TABLE_H - 4, r: POCKET_R_CORNER },
      { x: PAD + TABLE_W / 2, y: PAD + TABLE_H + 3, r: POCKET_R_SIDE   },
      { x: PAD + TABLE_W - 4, y: PAD + TABLE_H - 4, r: POCKET_R_CORNER }
    ];
  }

  resetGame() {
    this.balls = [];
    this.currentPlayer = 1; // 1 ou 2
    this.groups = { 1: null, 2: null }; // 'solids' | 'stripes' | null
    this.isBreakShot = true;
    this.state = 'AIMING'; // 'AIMING' | 'MOVING' | 'BALL_IN_HAND' | 'GAME_OVER'
    this.winner = null;
    this.winReason = '';

    // Suivi du tour en cours
    this.turnPotted = [];
    this.firstHitBall = null;
    this.railHitCount = 0;

    // Création de la bille blanche
    const { PAD, TABLE_H } = POOL_CONFIG;
    this.cueBall = this._createBall(0, PAD + 250, PAD + TABLE_H / 2);
    this.balls.push(this.cueBall);

    // Placement officiel en triangle (15 billes)
    const startX = PAD + 730;
    const startY = PAD + TABLE_H / 2;
    const r = POOL_CONFIG.BALL_R;
    const dx = r * Math.sqrt(3) + 0.6;
    const dy = r * 2 + 0.6;

    // Ordre réglementaire : 8 au centre (index 4), un coin pleine, un coin rayée
    const rackOrder = [1, 9, 2, 10, 8, 3, 11, 4, 12, 5, 13, 6, 14, 7, 15];
    let idx = 0;
    for (let row = 0; row < 5; row++) {
      for (let col = 0; col <= row; col++) {
        const num = rackOrder[idx++];
        const x = startX + row * dx;
        const y = startY + (col - row / 2) * dy;
        this.balls.push(this._createBall(num, x, y));
      }
    }

    this._emit('stateChange');
  }

  _createBall(num, x, y) {
    return {
      num,
      x,
      y,
      vx: 0,
      vy: 0,
      spinX: 0,
      spinY: 0,
      potted: false,
      isStripe: num >= 9,
      color: BALL_COLORS[num],
      rotAngle: Math.random() * Math.PI * 2
    };
  }

  getBallGroup(num) {
    if (num >= 1 && num <= 7) return 'solids';
    if (num >= 9 && num <= 15) return 'stripes';
    if (num === 8) return 'eight';
    return 'cue';
  }

  getRemainingCount(group) {
    return this.balls.filter(b => !b.potted && this.getBallGroup(b.num) === group).length;
  }

  /**
   * Frappe de la bille blanche
   * @param {number} angle Radians
   * @param {number} power 0.05 à 1.0
   * @param {number} spinX -1 (gauche) à 1 (droite)
   * @param {number} spinY -1 (coulé/haut) à 1 (rétro/bas)
   */
  shoot(angle, power, spinX = 0, spinY = 0) {
    if (this.state !== 'AIMING') return;
    const speed = Math.max(0.08, Math.min(1, power)) * POOL_CONFIG.MAX_SHOT_SPEED;

    this.cueBall.vx = Math.cos(angle) * speed;
    this.cueBall.vy = Math.sin(angle) * speed;
    this.cueBall.spinX = spinX * speed * 0.12;
    this.cueBall.spinY = spinY * speed * 0.22;

    this.turnPotted = [];
    this.firstHitBall = null;
    this.railHitCount = 0;
    this.state = 'MOVING';

    this._emit('sound', { type: 'cue', intensity: power });
    this._emit('stateChange');
  }

  /**
   * Avance d'une frame physique (60Hz)
   */
  step() {
    if (this.state !== 'MOVING') return;

    const { SUB_STEPS, FRICTION, MIN_SPEED } = POOL_CONFIG;
    const dt = 1 / SUB_STEPS;

    for (let s = 0; s < SUB_STEPS; s++) {
      // 1. Déplacement & poches
      for (const b of this.balls) {
        if (b.potted) continue;
        b.x += b.vx * dt;
        b.y += b.vy * dt;
        b.rotAngle += Math.hypot(b.vx, b.vy) * dt * 0.06;

        // Vérification empochage
        if (this._checkPocket(b)) continue;

        // Collisions avec les bandes
        this._resolveRailCollision(b);
      }

      // 2. Collisions bille-bille
      for (let i = 0; i < this.balls.length; i++) {
        const a = this.balls[i];
        if (a.potted) continue;
        for (let j = i + 1; j < this.balls.length; j++) {
          const b = this.balls[j];
          if (b.potted) continue;
          this._resolveBallCollision(a, b);
        }
      }
    }

    // 3. Frottement par frame
    let moving = false;
    for (const b of this.balls) {
      if (b.potted) continue;
      b.vx *= FRICTION;
      b.vy *= FRICTION;
      b.spinX *= 0.96;
      b.spinY *= 0.96;

      if (Math.hypot(b.vx, b.vy) < MIN_SPEED) {
        b.vx = 0;
        b.vy = 0;
        b.spinX = 0;
        b.spinY = 0;
      } else {
        moving = true;
      }
    }

    if (!moving) {
      this._evaluateTurn();
    }
  }

  _checkPocket(b) {
    for (const p of this.pockets) {
      const dist = Math.hypot(b.x - p.x, b.y - p.y);
      if (dist < p.r) {
        b.potted = true;
        b.vx = 0;
        b.vy = 0;
        this.turnPotted.push(b.num);
        this._emit('sound', { type: 'pocket', intensity: 0.9 });
        return true;
      }
    }
    return false;
  }

  _resolveRailCollision(b) {
    const { PAD, TABLE_W, TABLE_H, BALL_R, RESTITUTION_RAIL } = POOL_CONFIG;
    const minX = PAD + BALL_R;
    const maxX = PAD + TABLE_W - BALL_R;
    const minY = PAD + BALL_R;
    const maxY = PAD + TABLE_H - BALL_R;

    // Ne pas bloquer la bille si elle entre dans l'ouverture d'une poche
    for (const p of this.pockets) {
      if (Math.hypot(b.x - p.x, b.y - p.y) < p.r + BALL_R * 0.65) return;
    }

    let hit = false;
    let impactSpeed = 0;

    if (b.x < minX) {
      b.x = minX;
      impactSpeed = Math.abs(b.vx);
      b.vx = Math.abs(b.vx) * RESTITUTION_RAIL;
      b.vy += b.spinX * 0.35;
      hit = true;
    } else if (b.x > maxX) {
      b.x = maxX;
      impactSpeed = Math.abs(b.vx);
      b.vx = -Math.abs(b.vx) * RESTITUTION_RAIL;
      b.vy -= b.spinX * 0.35;
      hit = true;
    }

    if (b.y < minY) {
      b.y = minY;
      impactSpeed = Math.max(impactSpeed, Math.abs(b.vy));
      b.vy = Math.abs(b.vy) * RESTITUTION_RAIL;
      b.vx -= b.spinX * 0.35;
      hit = true;
    } else if (b.y > maxY) {
      b.y = maxY;
      impactSpeed = Math.max(impactSpeed, Math.abs(b.vy));
      b.vy = -Math.abs(b.vy) * RESTITUTION_RAIL;
      b.vx += b.spinX * 0.35;
      hit = true;
    }

    if (hit) {
      this.railHitCount++;
      this._emit('sound', { type: 'rail', intensity: Math.min(1, impactSpeed / 18) });
    }
  }

  _resolveBallCollision(a, b) {
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const dist = Math.hypot(dx, dy);
    const minDist = POOL_CONFIG.BALL_R * 2;

    if (dist === 0 || dist >= minDist) return;

    // Enregistrement de la première bille touchée par la blanche
    if (this.firstHitBall === null) {
      if (a.num === 0) this.firstHitBall = b.num;
      else if (b.num === 0) this.firstHitBall = a.num;
    }

    // Correction de pénétration
    const nx = dx / dist;
    const ny = dy / dist;
    const overlap = (minDist - dist) * 0.5;
    a.x -= nx * overlap;
    a.y -= ny * overlap;
    b.x += nx * overlap;
    b.y += ny * overlap;

    // Vélocité relative le long de la normale
    const rvx = b.vx - a.vx;
    const rvy = b.vy - a.vy;
    const velAlongNormal = rvx * nx + rvy * ny;
    if (velAlongNormal > 0) return;

    const e = POOL_CONFIG.RESTITUTION_BALL;
    const j = -(1 + e) * velAlongNormal / 2;

    const ix = j * nx;
    const iy = j * ny;
    a.vx -= ix;
    a.vy -= iy;
    b.vx += ix;
    b.vy += iy;

    // Application du spin (coulé / rétro) sur la bille blanche à l'impact
    if (a.num === 0 && Math.abs(a.spinY) > 0.05) {
      a.vx -= nx * a.spinY * 0.65;
      a.vy -= ny * a.spinY * 0.65;
      a.spinY *= 0.2;
    } else if (b.num === 0 && Math.abs(b.spinY) > 0.05) {
      b.vx += nx * b.spinY * 0.65;
      b.vy += ny * b.spinY * 0.65;
      b.spinY *= 0.2;
    }

    this._emit('sound', { type: 'ball', intensity: Math.min(1, Math.abs(velAlongNormal) / 20) });
  }

  /**
   * Arbitrage officiel 8 Ball Pool en fin de coup
   */
  _evaluateTurn() {
    const p = this.currentPlayer;
    const opp = p === 1 ? 2 : 1;
    const cuePotted = this.turnPotted.includes(0);
    const eightPotted = this.turnPotted.includes(8);
    const myGroup = this.groups[p];

    // 1. Cas de la bille 8 empochée
    if (eightPotted) {
      const canShootEight = myGroup !== null && this.getRemainingCount(myGroup) === 0;
      if (this.isBreakShot || cuePotted || !canShootEight) {
        this.winner = opp;
        this.winReason = cuePotted
          ? `Faute : la blanche et la 8 sont empochées.`
          : `La bille 8 a été empochée trop tôt.`;
      } else {
        this.winner = p;
        this.winReason = `Bille 8 empochée proprement !`;
      }
      this.state = 'GAME_OVER';
      this._emit('stateChange');
      return;
    }

    // 2. Détection des fautes
    let foul = false;
    let foulReason = '';

    if (cuePotted) {
      foul = true;
      foulReason = 'Faute : bille blanche empochée !';
    } else if (this.firstHitBall === null) {
      foul = true;
      foulReason = 'Faute : aucune bille touchée !';
    } else if (myGroup !== null) {
      const targetGroup = this.getRemainingCount(myGroup) === 0 ? 'eight' : myGroup;
      if (this.getBallGroup(this.firstHitBall) !== targetGroup) {
        foul = true;
        foulReason = 'Faute : mauvaise bille touchée en premier !';
      }
    } else if (!this.isBreakShot && this.firstHitBall === 8) {
      foul = true;
      foulReason = 'Faute : bille 8 touchée sur table ouverte !';
    }

    // 3. Attribution des groupes (si table ouverte et coup légal après la casse)
    const pottedSolids = this.turnPotted.filter(n => n >= 1 && n <= 7);
    const pottedStripes = this.turnPotted.filter(n => n >= 9 && n <= 15);
    let keepTurn = false;

    if (!foul) {
      if (this.groups[1] === null && !this.isBreakShot) {
        if (pottedSolids.length > 0 && pottedStripes.length === 0) {
          this.groups[p] = 'solids';
          this.groups[opp] = 'stripes';
          keepTurn = true;
        } else if (pottedStripes.length > 0 && pottedSolids.length === 0) {
          this.groups[p] = 'stripes';
          this.groups[opp] = 'solids';
          keepTurn = true;
        } else if (pottedSolids.length > 0 || pottedStripes.length > 0) {
          keepTurn = true;
        }
      } else if (this.isBreakShot) {
        keepTurn = (pottedSolids.length > 0 || pottedStripes.length > 0);
      } else {
        const myPotted = myGroup === 'solids' ? pottedSolids : pottedStripes;
        keepTurn = myPotted.length > 0;
      }
    }

    this.isBreakShot = false;

    if (foul) {
      this.currentPlayer = opp;
      this.cueBall.potted = false;
      this.cueBall.vx = 0;
      this.cueBall.vy = 0;
      // Place par défaut sur un emplacement libre
      this.placeCueBallAuto();
      this.state = (this.vsAI && this.currentPlayer === 2) ? 'AIMING' : 'BALL_IN_HAND';
      this._emit('toast', foulReason + ' Bille en main.');
    } else {
      if (!keepTurn) this.currentPlayer = opp;
      this.state = 'AIMING';
    }

    this._emit('stateChange');

    // Déclenche le tour de l'IA si besoin
    if (this.vsAI && this.currentPlayer === 2 && this.state === 'AIMING') {
      setTimeout(() => this.playAITurn(), 750);
    }
  }

  /**
   * Vérifie si la position (x, y) est valide pour poser la blanche
   */
  isValidCuePos(x, y) {
    const { PAD, TABLE_W, TABLE_H, BALL_R } = POOL_CONFIG;
    if (x < PAD + BALL_R + 2 || x > PAD + TABLE_W - BALL_R - 2) return false;
    if (y < PAD + BALL_R + 2 || y > PAD + TABLE_H - BALL_R - 2) return false;
    for (const b of this.balls) {
      if (b.num === 0 || b.potted) continue;
      if (Math.hypot(b.x - x, b.y - y) < BALL_R * 2 + 2) return false;
    }
    return true;
  }

  placeCueBallAuto() {
    const { PAD, TABLE_H } = POOL_CONFIG;
    const candidates = [
      { x: PAD + 250, y: PAD + TABLE_H / 2 },
      { x: PAD + 250, y: PAD + TABLE_H / 2 - 50 },
      { x: PAD + 250, y: PAD + TABLE_H / 2 + 50 },
      { x: PAD + 180, y: PAD + TABLE_H / 2 }
    ];
    for (const c of candidates) {
      if (this.isValidCuePos(c.x, c.y)) {
        this.cueBall.x = c.x;
        this.cueBall.y = c.y;
        return;
      }
    }
    this.cueBall.x = PAD + 200;
    this.cueBall.y = PAD + 150;
  }

  /**
   * Raycasting de visée prédictive (bille fantôme + trajectoire cible)
   */
  computeAimRay(angle) {
    const { PAD, TABLE_W, TABLE_H, BALL_R } = POOL_CONFIG;
    const ox = this.cueBall.x;
    const oy = this.cueBall.y;
    const dx = Math.cos(angle);
    const dy = Math.sin(angle);

    let minT = Infinity;
    let hitBall = null;

    // 1. Intersection avec les bandes
    const minX = PAD + BALL_R, maxX = PAD + TABLE_W - BALL_R;
    const minY = PAD + BALL_R, maxY = PAD + TABLE_H - BALL_R;

    if (dx > 0.0001) minT = Math.min(minT, (maxX - ox) / dx);
    if (dx < -0.0001) minT = Math.min(minT, (minX - ox) / dx);
    if (dy > 0.0001) minT = Math.min(minT, (maxY - oy) / dy);
    if (dy < -0.0001) minT = Math.min(minT, (minY - oy) / dy);

    // 2. Intersection avec les billes (cercle de rayon 2 * BALL_R)
    const R = BALL_R * 2;
    for (const b of this.balls) {
      if (b.num === 0 || b.potted) continue;
      const fx = ox - b.x;
      const fy = oy - b.y;
      const proj = fx * dx + fy * dy;
      if (proj > 0) continue; // Bille derrière la visée
      const c = fx * fx + fy * fy - R * R;
      const disc = proj * proj - c;
      if (disc < 0) continue;
      const t = -proj - Math.sqrt(disc);
      if (t > 0 && t < minT) {
        minT = t;
        hitBall = b;
      }
    }

    const endX = ox + dx * minT;
    const endY = oy + dy * minT;

    let targetDir = null;
    let cueDeflect = null;

    if (hitBall) {
      const nx = (hitBall.x - endX) / R;
      const ny = (hitBall.y - endY) / R;
      targetDir = { x: nx, y: ny };
      // Tangente de déviation de la blanche
      const dot = dx * nx + dy * ny;
      cueDeflect = { x: dx - dot * nx, y: dy - dot * ny };
    }

    return { endX, endY, hitBall, targetDir, cueDeflect };
  }

  /**
   * IA tactique : choisit la meilleure bille + poche dégagée
   */
  playAITurn() {
    if (this.state !== 'AIMING' || this.currentPlayer !== 2) return;

    const myGroup = this.groups[2];
    const targetBalls = this.balls.filter(b => {
      if (b.num === 0 || b.potted) return false;
      if (myGroup === null) return b.num !== 8;
      if (this.getRemainingCount(myGroup) === 0) return b.num === 8;
      return this.getBallGroup(b.num) === myGroup;
    });

    let bestShot = null;
    let bestScore = -Infinity;

    for (const tb of targetBalls) {
      for (const p of this.pockets) {
        const toPocketX = p.x - tb.x;
        const toPocketY = p.y - tb.y;
        const distPocket = Math.hypot(toPocketX, toPocketY);
        const ux = toPocketX / distPocket;
        const uy = toPocketY / distPocket;

        // Point fantôme derrière la bille cible
        const ghostX = tb.x - ux * (POOL_CONFIG.BALL_R * 2);
        const ghostY = tb.y - uy * (POOL_CONFIG.BALL_R * 2);

        const toGhostX = ghostX - this.cueBall.x;
        const toGhostY = ghostY - this.cueBall.y;
        const distCue = Math.hypot(toGhostX, toGhostY);
        const angle = Math.atan2(toGhostY, toGhostX);

        // Angle de coupe (dot product proche de 1 = coup droit)
        const cutQuality = (toGhostX / distCue) * ux + (toGhostY / distCue) * uy;
        if (cutQuality < 0.25) continue;

        // Vérifier qu'aucune autre bille ne bloque la blanche
        const ray = this.computeAimRay(angle);
        if (!ray.hitBall || ray.hitBall.num !== tb.num) continue;

        const score = cutQuality * 120 - distPocket * 0.08 - distCue * 0.05;
        if (score > bestScore) {
          bestScore = score;
          bestShot = {
            angle: angle + (Math.random() - 0.5) * 0.015, // Légère imperfection humaine
            power: Math.min(0.85, Math.max(0.32, (distCue + distPocket) / 950))
          };
        }
      }
    }

    // Coup de secours si aucun empochage direct n'est dégagé
    if (!bestShot && targetBalls.length > 0) {
      const fallback = targetBalls[0];
      bestShot = {
        angle: Math.atan2(fallback.y - this.cueBall.y, fallback.x - this.cueBall.x),
        power: 0.55
      };
    }

    if (bestShot) {
      this._emit('aiAim', bestShot);
      setTimeout(() => {
        if (this.state === 'AIMING' && this.currentPlayer === 2) {
          this.shoot(bestShot.angle, bestShot.power, 0, 0);
        }
      }, 650);
    }
  }

  _emit(event, payload) {
    if (this.callbacks[event]) this.callbacks[event](payload);
  }
}