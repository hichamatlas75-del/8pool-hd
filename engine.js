/**
 * 8 BALL POOL HD — MOTEUR PHYSIQUE 2D HAUTE PRÉCISION
 * Pas de temps fixe (60Hz interne + sub-stepping 8x), animations de chute en poche,
 * détection de combos, effets (spin) et IA à 3 niveaux de difficulté.
 */

const POOL_CONFIG = {
  CANVAS_W: 1100,
  CANVAS_H: 600,
  PAD: 50,
  TABLE_W: 1000,
  TABLE_H: 500,
  BALL_R: 13.5,
  POCKET_R_CORNER: 24,
  POCKET_R_SIDE: 22,
  SUB_STEPS: 8,
  FIXED_DT: 1 / 60,
  FRICTION: 0.9885,
  MIN_SPEED: 0.055,
  RESTITUTION_BALL: 0.955,
  RESTITUTION_RAIL: 0.81,
  MAX_SHOT_SPEED: 31
};

const BALL_COLORS = {
  0:  '#f8fafc',
  1:  '#facc15',
  2:  '#2563eb',
  3:  '#dc2626',
  4:  '#7c3aed',
  5:  '#f97316',
  6:  '#16a34a',
  7:  '#991b1b',
  8:  '#111827',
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
    this.aiDifficulty = 'pro'; // 'easy' | 'pro' | 'master'
    this.accumulator = 0;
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
    this.pottingAnims = [];
    this.currentPlayer = 1;
    this.groups = { 1: null, 2: null };
    this.isBreakShot = true;
    this.state = 'AIMING'; // 'AIMING' | 'MOVING' | 'BALL_IN_HAND' | 'GAME_OVER'
    this.winner = null;
    this.winReason = '';
    this.comboCount = 0;
    this.accumulator = 0;

    this.turnPotted = [];
    this.firstHitBall = null;
    this.railHitCount = 0;

    const { PAD, TABLE_H } = POOL_CONFIG;
    this.cueBall = this._createBall(0, PAD + 250, PAD + TABLE_H / 2);
    this.balls.push(this.cueBall);

    const startX = PAD + 730;
    const startY = PAD + TABLE_H / 2;
    const r = POOL_CONFIG.BALL_R;
    const dx = r * Math.sqrt(3) + 0.6;
    const dy = r * 2 + 0.6;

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

  shoot(angle, power, spinX = 0, spinY = 0) {
    if (this.state !== 'AIMING') return;
    const clampedPower = Math.max(0.08, Math.min(1, power));
    const speed = clampedPower * POOL_CONFIG.MAX_SHOT_SPEED;

    this.cueBall.vx = Math.cos(angle) * speed;
    this.cueBall.vy = Math.sin(angle) * speed;
    this.cueBall.spinX = spinX * speed * 0.14;
    this.cueBall.spinY = spinY * speed * 0.24;

    this.turnPotted = [];
    this.firstHitBall = null;
    this.railHitCount = 0;
    this.state = 'MOVING';

    this._emit('cueStrike', {
      x: this.cueBall.x,
      y: this.cueBall.y,
      angle,
      intensity: clampedPower,
      isBreak: this.isBreakShot
    });
    this._emit('stateChange');
  }

  update(deltaSeconds) {
    for (let i = this.pottingAnims.length - 1; i >= 0; i--) {
      const a = this.pottingAnims[i];
      a.progress += deltaSeconds * 4.2;
      a.x += (a.targetX - a.x) * Math.min(1, deltaSeconds * 14);
      a.y += (a.targetY - a.y) * Math.min(1, deltaSeconds * 14);
      if (a.progress >= 1) this.pottingAnims.splice(i, 1);
    }

    if (this.state !== 'MOVING') return;

    this.accumulator += Math.min(deltaSeconds, 0.05);
    const fixed = POOL_CONFIG.FIXED_DT;

    while (this.accumulator >= fixed) {
      this._physicsTick();
      this.accumulator -= fixed;
      if (this.state !== 'MOVING') {
        this.accumulator = 0;
        break;
      }
    }
  }

  _physicsTick() {
    const { SUB_STEPS, FRICTION, MIN_SPEED } = POOL_CONFIG;
    const dt = 1 / SUB_STEPS;

    for (let s = 0; s < SUB_STEPS; s++) {
      for (const b of this.balls) {
        if (b.potted) continue;
        b.x += b.vx * dt;
        b.y += b.vy * dt;
        b.rotAngle += Math.hypot(b.vx, b.vy) * dt * 0.065;

        if (this._checkPocket(b)) continue;
        this._resolveRailCollision(b);
      }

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

        this.pottingAnims.push({
          ball: b,
          x: b.x,
          y: b.y,
          targetX: p.x,
          targetY: p.y,
          progress: 0
        });

        this._emit('pocketed', {
          x: p.x,
          y: p.y,
          ballNum: b.num,
          player: this.currentPlayer
        });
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
      this._emit('railHit', { x: b.x, y: b.y, intensity: Math.min(1, impactSpeed / 18) });
    }
  }

  _resolveBallCollision(a, b) {
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const dist = Math.hypot(dx, dy);
    const minDist = POOL_CONFIG.BALL_R * 2;

    if (dist === 0 || dist >= minDist) return;

    if (this.firstHitBall === null) {
      if (a.num === 0) this.firstHitBall = b.num;
      else if (b.num === 0) this.firstHitBall = a.num;
    }

    const nx = dx / dist;
    const ny = dy / dist;
    const overlap = (minDist - dist) * 0.5;
    a.x -= nx * overlap;
    a.y -= ny * overlap;
    b.x += nx * overlap;
    b.y += ny * overlap;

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

    if (a.num === 0 && Math.abs(a.spinY) > 0.05) {
      a.vx -= nx * a.spinY * 0.65;
      a.vy -= ny * a.spinY * 0.65;
      a.spinY *= 0.2;
    } else if (b.num === 0 && Math.abs(b.spinY) > 0.05) {
      b.vx += nx * b.spinY * 0.65;
      b.vy += ny * b.spinY * 0.65;
      b.spinY *= 0.2;
    }

    this._emit('ballHit', {
      x: (a.x + b.x) * 0.5,
      y: (a.y + b.y) * 0.5,
      intensity: Math.min(1, Math.abs(velAlongNormal) / 18)
    });
  }

  _evaluateTurn() {
    const p = this.currentPlayer;
    const opp = p === 1 ? 2 : 1;
    const cuePotted = this.turnPotted.includes(0);
    const eightPotted = this.turnPotted.includes(8);
    const myGroup = this.groups[p];

    if (eightPotted) {
      const canShootEight = myGroup !== null && this.getRemainingCount(myGroup) === 0;
      if (this.isBreakShot || cuePotted || !canShootEight) {
        this.winner = opp;
        this.winReason = cuePotted
          ? 'Faute : la blanche et la 8 sont empochées.'
          : 'La bille 8 a été empochée trop tôt.';
      } else {
        this.winner = p;
        this.winReason = 'Bille 8 empochée proprement !';
      }
      this.state = 'GAME_OVER';
      this._emit('gameOver', { winner: this.winner, reason: this.winReason });
      this._emit('stateChange');
      return;
    }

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
        foulReason = 'Faute : mauvaise bille touchée !';
      }
    } else if (!this.isBreakShot && this.firstHitBall === 8) {
      foul = true;
      foulReason = 'Faute : bille 8 touchée sur table ouverte !';
    }

    const pottedSolids = this.turnPotted.filter(n => n >= 1 && n <= 7);
    const pottedStripes = this.turnPotted.filter(n => n >= 9 && n <= 15);
    let keepTurn = false;
    let validPots = 0;

    if (!foul) {
      if (this.groups[1] === null && !this.isBreakShot) {
        if (pottedSolids.length > 0 && pottedStripes.length === 0) {
          this.groups[p] = 'solids';
          this.groups[opp] = 'stripes';
          keepTurn = true;
          validPots = pottedSolids.length;
        } else if (pottedStripes.length > 0 && pottedSolids.length === 0) {
          this.groups[p] = 'stripes';
          this.groups[opp] = 'solids';
          keepTurn = true;
          validPots = pottedStripes.length;
        } else if (pottedSolids.length > 0 || pottedStripes.length > 0) {
          keepTurn = true;
          validPots = pottedSolids.length + pottedStripes.length;
        }
      } else if (this.isBreakShot) {
        validPots = pottedSolids.length + pottedStripes.length;
        keepTurn = validPots > 0;
      } else {
        const myPotted = myGroup === 'solids' ? pottedSolids : pottedStripes;
        validPots = myPotted.length;
        keepTurn = validPots > 0;
      }
    }

    this.isBreakShot = false;

    if (foul) {
      this.comboCount = 0;
      this.currentPlayer = opp;
      this.cueBall.potted = false;
      this.cueBall.vx = 0;
      this.cueBall.vy = 0;
      this.placeCueBallAuto();
      this.state = (this.vsAI && this.currentPlayer === 2) ? 'AIMING' : 'BALL_IN_HAND';
      this._emit('foul', { reason: foulReason });
    } else {
      if (keepTurn) {
        this.comboCount += validPots;
        this._emit('goodTurn', { player: p, pots: validPots, combo: this.comboCount });
      } else {
        this.comboCount = 0;
        this.currentPlayer = opp;
      }
      this.state = 'AIMING';
    }

    this._emit('stateChange');

    if (this.vsAI && this.currentPlayer === 2 && this.state === 'AIMING') {
      setTimeout(() => this.playAITurn(), 600);
    }
  }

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
      { x: PAD + 250, y: PAD + TABLE_H / 2 - 55 },
      { x: PAD + 250, y: PAD + TABLE_H / 2 + 55 },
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

  computeAimRay(angle) {
    const { PAD, TABLE_W, TABLE_H, BALL_R } = POOL_CONFIG;
    const ox = this.cueBall.x;
    const oy = this.cueBall.y;
    const dx = Math.cos(angle);
    const dy = Math.sin(angle);

    let minT = Infinity;
    let hitBall = null;

    const minX = PAD + BALL_R, maxX = PAD + TABLE_W - BALL_R;
    const minY = PAD + BALL_R, maxY = PAD + TABLE_H - BALL_R;

    if (dx > 0.0001) minT = Math.min(minT, (maxX - ox) / dx);
    if (dx < -0.0001) minT = Math.min(minT, (minX - ox) / dx);
    if (dy > 0.0001) minT = Math.min(minT, (maxY - oy) / dy);
    if (dy < -0.0001) minT = Math.min(minT, (minY - oy) / dy);

    const R = BALL_R * 2;
    for (const b of this.balls) {
      if (b.num === 0 || b.potted) continue;
      const fx = ox - b.x;
      const fy = oy - b.y;
      const proj = fx * dx + fy * dy;
      if (proj > 0) continue;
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
      const dot = dx * nx + dy * ny;
      cueDeflect = { x: dx - dot * nx, y: dy - dot * ny };
    }

    return { endX, endY, hitBall, targetDir, cueDeflect };
  }

  playAITurn() {
    if (this.state !== 'AIMING' || this.currentPlayer !== 2) return;

    const noiseMap = { easy: 0.055, pro: 0.018, master: 0.004 };
    const aimNoise = noiseMap[this.aiDifficulty] ?? 0.018;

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

        const ghostX = tb.x - ux * (POOL_CONFIG.BALL_R * 2);
        const ghostY = tb.y - uy * (POOL_CONFIG.BALL_R * 2);

        const toGhostX = ghostX - this.cueBall.x;
        const toGhostY = ghostY - this.cueBall.y;
        const distCue = Math.hypot(toGhostX, toGhostY);
        const angle = Math.atan2(toGhostY, toGhostX);

        const cutQuality = (toGhostX / distCue) * ux + (toGhostY / distCue) * uy;
        if (cutQuality < 0.25) continue;

        const ray = this.computeAimRay(angle);
        if (!ray.hitBall || ray.hitBall.num !== tb.num) continue;

        const score = cutQuality * 120 - distPocket * 0.08 - distCue * 0.05;
        if (score > bestScore) {
          bestScore = score;
          bestShot = {
            angle: angle + (Math.random() - 0.5) * aimNoise,
            power: Math.min(0.86, Math.max(0.32, (distCue + distPocket) / 920))
          };
        }
      }
    }

    if (!bestShot && targetBalls.length > 0) {
      const fallback = targetBalls[0];
      bestShot = {
        angle: Math.atan2(fallback.y - this.cueBall.y, fallback.x - this.cueBall.x) + (Math.random() - 0.5) * aimNoise,
        power: 0.55
      };
    }

    if (bestShot) {
      this._emit('aiShotReady', bestShot);
    }
  }

  _emit(event, payload) {
    if (this.callbacks[event]) this.callbacks[event](payload);
  }
}
