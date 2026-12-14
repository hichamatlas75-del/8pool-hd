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

// Part de l'effet latéral conservée après chaque contact de bande (l'effet se consomme sur la bande)
const SIDE_SPIN_RAIL_KEEP = 0.35;
// Ligne de tête (« baulk line ») : distance depuis la bande de tête, en px de table
const HEAD_STRING_X = 250;

const POOL_RULES = {
  standard: 'WPA_8BALL',
  requireRailAfterContact: true,
  breakMinObjectBallsRail: 4,
  requirePocketCall: true,
  eightOnBreakClean: 'respot_keep_turn',
  eightOnBreakFoul: 'respot_foul',
  xpPerValidPot: 25,
  coinsPerValidPot: 10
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
    this.ruleMode = 'us'; // 'us' (WPA) | 'uk' (Rouge/Jaune : 2 coups sur faute)
    this.accumulator = 0;
    this.gameId = 0;
    this.aiTimer = null;
    this.paused = false;
    this.pendingAITurn = false;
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

  clearAITimer() {
    if (this.aiTimer !== null) {
      clearTimeout(this.aiTimer);
      this.aiTimer = null;
    }
  }

  setPaused(isPaused) {
    this.paused = Boolean(isPaused);
    if (this.paused) {
      if (this.aiTimer !== null) {
        this.clearAITimer();
        this.pendingAITurn = true;
      }
    } else if (this.pendingAITurn && this.vsAI && this.currentPlayer === 2 && this.state === 'AIMING') {
      this.pendingAITurn = false;
      this.scheduleAITurn(400);
    } else {
      this.pendingAITurn = false;
    }
  }

  scheduleAITurn(delay = 600) {
    this.clearAITimer();
    if (!this.vsAI || this.currentPlayer !== 2 || this.state !== 'AIMING') return;
    if (this.paused) {
      this.pendingAITurn = true;
      return;
    }
    const expectedGameId = this.gameId;
    this.aiTimer = setTimeout(() => {
      this.aiTimer = null;
      if (this.gameId !== expectedGameId || this.paused) return;
      this.playAITurn(expectedGameId);
    }, delay);
  }

  resetGame() {
    this.gameId++;
    this.clearAITimer();
    this.pendingAITurn = false;
    this.balls = [];
    this.pottingAnims = [];
    this.currentPlayer = 1;
    this.groups = { 1: null, 2: null };
    this.isBreakShot = true;
    this.state = 'AIMING'; // 'AIMING' | 'MOVING' | 'BALL_IN_HAND' | 'GAME_OVER'
    this.winner = null;
    this.winReason = '';
    this.errorReason = '';
    this.comboCount = 0;
    this.shotsRemaining = 1;
    this.accumulator = 0;

    this.turnId = 0;
    this.turnStartRemaining = null;
    this.turnPotted = [];
    this.firstHitBall = null;
    this.railHitCount = 0;
    this.railAfterContactCount = 0;
    this.breakRailBalls = new Set();
    this.lastPottedPos = null;
    this.calledPocket = null;
    this.eightPottedPocketIdx = null;
    // Zone de bille en main : 'anywhere' (partout) ou 'kitchen' (derrière la ligne de tête)
    this.ballInHandZone = 'anywhere';
    this.aiHasBallInHand = false;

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

  isLegalTargetBall(ballNum, player = this.currentPlayer) {
    if (ballNum === 0) return false;
    if (this.isBreakShot) return true;
    const myGroup = this.groups[player];
    if (myGroup === null) return ballNum !== 8;
    const targetGroup = this.getRemainingCount(myGroup) === 0 ? 'eight' : myGroup;
    return this.getBallGroup(ballNum) === targetGroup;
  }

  isOnEightBall(player = this.currentPlayer) {
    if (this.isBreakShot) return false;
    const myGroup = this.groups[player];
    return myGroup !== null && this.getRemainingCount(myGroup) === 0;
  }

  setCalledPocket(pocketIdx) {
    if (pocketIdx === null || pocketIdx === undefined) {
      this.calledPocket = null;
      return;
    }
    if (pocketIdx >= 0 && pocketIdx < this.pockets.length) {
      this.calledPocket = pocketIdx;
      // Événement dédié : ne doit PAS être confondu avec un changement de tour (chrono)
      this._emit('pocketCalled', { pocketIdx });
    }
  }

  needsPocketCall(player = this.currentPlayer) {
    return POOL_RULES.requirePocketCall && this.isOnEightBall(player) && this.calledPocket === null;
  }

  // Donne la bille en main à l'adversaire (humain : BALL_IN_HAND ; IA : placement automatique optimisé)
  _giveBallInHand(zone = 'anywhere') {
    this.ballInHandZone = zone;
    if (this.vsAI && this.currentPlayer === 2) {
      this.aiHasBallInHand = true;
      this.state = 'AIMING';
    } else {
      this.aiHasBallInHand = false;
      this.state = 'BALL_IN_HAND';
    }
  }

  forceTimeoutFoul() {
    if (this.state !== 'AIMING' && this.state !== 'BALL_IN_HAND') return;
    const p = this.currentPlayer;
    const opp = p === 1 ? 2 : 1;
    this.comboCount = 0;
    this.currentPlayer = opp;
    this.calledPocket = null;
    this.shotsRemaining = this.ruleMode === 'uk' ? 2 : 1;
    if (this.ruleMode === 'uk') {
      // Rouge/Jaune : comme toute faute sans blanche empochée -> 2 coups depuis la position actuelle
      this.aiHasBallInHand = false;
      this.state = 'AIMING';
    } else {
      this._giveBallInHand('anywhere');
    }
    this._emit('foul', {
      reason: 'Temps écoulé !',
      twoShots: this.ruleMode === 'uk',
      cuePotted: false
    });
    this._emit('stateChange');
    if (this.vsAI && this.currentPlayer === 2 && this.state === 'AIMING') {
      this.scheduleAITurn(600);
    }
  }

  shoot(angle, power, spinX = 0, spinY = 0, cueStats = null) {
    if (this.state !== 'AIMING') return false;
    if (this.needsPocketCall()) {
      this._emit('pocketCallRequired', { player: this.currentPlayer });
      return false;
    }
    this.aiHasBallInHand = false;
    const clampedPower = Math.max(0.08, Math.min(1, power));
    const forceMult = (cueStats && typeof cueStats.forceMult === 'number') ? cueStats.forceMult : 1;
    const spinMult = (cueStats && typeof cueStats.spinMult === 'number') ? cueStats.spinMult : 1;
    const speed = clampedPower * POOL_CONFIG.MAX_SHOT_SPEED * forceMult;

    this.cueBall.vx = Math.cos(angle) * speed;
    this.cueBall.vy = Math.sin(angle) * speed;
    this.cueBall.spinX = spinX * speed * 0.14 * spinMult;
    this.cueBall.spinY = spinY * speed * 0.24 * spinMult;

    this.turnId++;
    const activeGroup = this.groups[this.currentPlayer];
    this.turnStartRemaining = activeGroup !== null ? this.getRemainingCount(activeGroup) : null;
    this.turnPotted = [];
    this.firstHitBall = null;
    this.railHitCount = 0;
    this.railAfterContactCount = 0;
    this.breakRailBalls = new Set();
    this.lastPottedPos = null;
    this.eightPottedPocketIdx = null;
    this.state = 'MOVING';

    this._emit('cueStrike', {
      x: this.cueBall.x,
      y: this.cueBall.y,
      angle,
      intensity: clampedPower,
      isBreak: this.isBreakShot
    });
    this._emit('stateChange');
    return true;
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

    // Jusqu'à 0,1 s rattrapées par frame : pas de ralenti tant que le FPS reste >= 10
    this.accumulator += Math.min(deltaSeconds, 0.1);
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

  _pocketBall(b, p) {
    b.potted = true;
    b.vx = 0;
    b.vy = 0;
    b.spinX = 0;
    b.spinY = 0;
    this.turnPotted.push(b.num);
    if (b.num === 8) {
      this.eightPottedPocketIdx = this.pockets.indexOf(p);
    }
    if (b.num > 0) {
      this.lastPottedPos = { x: p.x, y: p.y };
    }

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
  }

  _checkPocket(b) {
    for (const p of this.pockets) {
      const dist = Math.hypot(b.x - p.x, b.y - p.y);
      if (dist < p.r) {
        this._pocketBall(b, p);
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

    // B2 : autoriser l'entrée naturelle dans une poche uniquement si la trajectoire va vers son centre
    let enteringPocket = null;
    for (const p of this.pockets) {
      const dx = p.x - b.x;
      const dy = p.y - b.y;
      if (Math.hypot(dx, dy) < p.r + BALL_R * 0.65) {
        if (dx * b.vx + dy * b.vy > 0) {
          enteringPocket = p;
        }
        break;
      }
    }

    let hit = false;
    let impactSpeed = 0;

    if (enteringPocket) {
      const outBounds = (b.x < PAD || b.x > PAD + TABLE_W || b.y < PAD || b.y > PAD + TABLE_H);
      if (!outBounds) return;
      if (Math.hypot(b.x - enteringPocket.x, b.y - enteringPocket.y) < enteringPocket.r + BALL_R * 0.4) {
        this._pocketBall(b, enteringPocket);
        return;
      }
      if (b.x < PAD) {
        b.x = PAD;
        impactSpeed = Math.abs(b.vx);
        b.vx = Math.abs(b.vx) * RESTITUTION_RAIL;
        hit = true;
      } else if (b.x > PAD + TABLE_W) {
        b.x = PAD + TABLE_W;
        impactSpeed = Math.abs(b.vx);
        b.vx = -Math.abs(b.vx) * RESTITUTION_RAIL;
        hit = true;
      }
      if (b.y < PAD) {
        b.y = PAD;
        impactSpeed = Math.max(impactSpeed, Math.abs(b.vy));
        b.vy = Math.abs(b.vy) * RESTITUTION_RAIL;
        hit = true;
      } else if (b.y > PAD + TABLE_H) {
        b.y = PAD + TABLE_H;
        impactSpeed = Math.max(impactSpeed, Math.abs(b.vy));
        b.vy = -Math.abs(b.vy) * RESTITUTION_RAIL;
        hit = true;
      }
    } else {
      if (b.x < minX) {
        b.x = minX;
        impactSpeed = Math.abs(b.vx);
        b.vx = Math.abs(b.vx) * RESTITUTION_RAIL;
        b.vy += b.spinX * 0.35;
        b.spinX *= SIDE_SPIN_RAIL_KEEP;
        hit = true;
      } else if (b.x > maxX) {
        b.x = maxX;
        impactSpeed = Math.abs(b.vx);
        b.vx = -Math.abs(b.vx) * RESTITUTION_RAIL;
        b.vy -= b.spinX * 0.35;
        b.spinX *= SIDE_SPIN_RAIL_KEEP;
        hit = true;
      }

      if (b.y < minY) {
        b.y = minY;
        impactSpeed = Math.max(impactSpeed, Math.abs(b.vy));
        b.vy = Math.abs(b.vy) * RESTITUTION_RAIL;
        b.vx -= b.spinX * 0.35;
        b.spinX *= SIDE_SPIN_RAIL_KEEP;
        hit = true;
      } else if (b.y > maxY) {
        b.y = maxY;
        impactSpeed = Math.max(impactSpeed, Math.abs(b.vy));
        b.vy = -Math.abs(b.vy) * RESTITUTION_RAIL;
        b.vx += b.spinX * 0.35;
        b.spinX *= SIDE_SPIN_RAIL_KEEP;
        hit = true;
      }
    }

    if (hit) {
      this.railHitCount++;
      if (this.firstHitBall !== null) {
        this.railAfterContactCount++;
      }
      if (this.isBreakShot && b.num > 0) {
        this.breakRailBalls.add(b.num);
      }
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

    let cueBall = null;
    let cueDirX = 0;
    let cueDirY = 0;
    if (a.num === 0 && Math.abs(a.spinY) > 0.05) {
      const sp = Math.hypot(a.vx, a.vy);
      if (sp > 0.001) {
        cueBall = a;
        cueDirX = a.vx / sp;
        cueDirY = a.vy / sp;
      }
    } else if (b.num === 0 && Math.abs(b.spinY) > 0.05) {
      const sp = Math.hypot(b.vx, b.vy);
      if (sp > 0.001) {
        cueBall = b;
        cueDirX = b.vx / sp;
        cueDirY = b.vy / sp;
      }
    }

    const e = POOL_CONFIG.RESTITUTION_BALL;
    const j = -(1 + e) * velAlongNormal / 2;

    const ix = j * nx;
    const iy = j * ny;
    a.vx -= ix;
    a.vy -= iy;
    b.vx += ix;
    b.vy += iy;

    if (cueBall) {
      cueBall.vx -= cueDirX * cueBall.spinY * 0.65;
      cueBall.vy -= cueDirY * cueBall.spinY * 0.65;
      cueBall.spinY *= 0.2;
    }
    // L'effet latéral de la blanche est en partie absorbé par le choc avec une bille
    if (a.num === 0) a.spinX *= 0.6;
    else if (b.num === 0) b.spinX *= 0.6;

    this._emit('ballHit', {
      x: (a.x + b.x) * 0.5,
      y: (a.y + b.y) * 0.5,
      intensity: Math.min(1, Math.abs(velAlongNormal) / 18)
    });
  }

  _isValidBallPos(x, y, excludeNum) {
    const { PAD, TABLE_W, TABLE_H, BALL_R } = POOL_CONFIG;
    if (x < PAD + BALL_R + 2 || x > PAD + TABLE_W - BALL_R - 2) return false;
    if (y < PAD + BALL_R + 2 || y > PAD + TABLE_H - BALL_R - 2) return false;
    for (const p of this.pockets) {
      if (Math.hypot(x - p.x, y - p.y) < p.r + BALL_R * 0.5) return false;
    }
    for (const b of this.balls) {
      if (b.num === excludeNum || b.potted) continue;
      if (Math.hypot(b.x - x, b.y - y) < BALL_R * 2 + 2) return false;
    }
    return true;
  }

  respotBall(ball) {
    if (!ball) return { ok: false };
    const { PAD, TABLE_W, TABLE_H, BALL_R } = POOL_CONFIG;
    const footX = PAD + 730;
    const footY = PAD + TABLE_H / 2;

    // 1. Mouche puis axe longitudinal vers la bande de pied
    for (let x = footX; x <= PAD + TABLE_W - BALL_R - 2; x += BALL_R * 0.5) {
      if (this._isValidBallPos(x, footY, ball.num)) {
        ball.x = x;
        ball.y = footY;
        ball.vx = 0;
        ball.vy = 0;
        ball.spinX = 0;
        ball.spinY = 0;
        ball.potted = false;
        return { ok: true, x, y: footY };
      }
    }

    // 2. Recherche sur grille systématique si l'axe est occupé
    const step = BALL_R;
    for (let x = PAD + BALL_R + 4; x <= PAD + TABLE_W - BALL_R - 4; x += step) {
      for (let y = PAD + BALL_R + 4; y <= PAD + TABLE_H - BALL_R - 4; y += step) {
        if (this._isValidBallPos(x, y, ball.num)) {
          ball.x = x;
          ball.y = y;
          ball.vx = 0;
          ball.vy = 0;
          ball.spinX = 0;
          ball.spinY = 0;
          ball.potted = false;
          return { ok: true, x, y };
        }
      }
    }
    return { ok: false };
  }

  _enterErrorState(code, reason) {
    this.clearAITimer();
    this.pendingAITurn = false;
    this.state = 'ERROR';
    this.errorReason = reason;
    this._emit('engineError', { code, reason, gameId: this.gameId });
    this._emit('stateChange');
  }

  _evaluateTurn() {
    const p = this.currentPlayer;
    const opp = p === 1 ? 2 : 1;
    const cuePotted = this.turnPotted.includes(0);
    const eightPotted = this.turnPotted.includes(8);
    const myGroup = this.groups[p];
    const wasBreak = this.isBreakShot;
    const remainingBeforeShot = myGroup === null
      ? null
      : (this.turnStartRemaining !== null
          ? this.turnStartRemaining
          : this.getRemainingCount(myGroup) + this.turnPotted.filter(n => this.getBallGroup(n) === myGroup).length);

    // Détection des fautes (règlement WPA_8BALL centralisé dans POOL_RULES)
    let foul = false;
    let foulReason = '';

    if (cuePotted) {
      foul = true;
      foulReason = 'Faute : bille blanche empochée !';
    } else if (this.firstHitBall === null) {
      foul = true;
      foulReason = 'Faute : aucune bille touchée !';
    } else if (myGroup !== null) {
      const targetGroup = remainingBeforeShot === 0 ? 'eight' : myGroup;
      if (this.getBallGroup(this.firstHitBall) !== targetGroup) {
        foul = true;
        foulReason = 'Faute : mauvaise bille touchée !';
      }
    } else if (!wasBreak && this.firstHitBall === 8) {
      foul = true;
      foulReason = 'Faute : bille 8 touchée sur table ouverte !';
    }

    // B3 : Règle de la bande après premier contact (casse vs jeu normal)
    const objectPottedCount = this.turnPotted.filter(n => n > 0).length;
    if (!foul && objectPottedCount === 0) {
      if (wasBreak) {
        if (this.breakRailBalls.size < POOL_RULES.breakMinObjectBallsRail) {
          foul = true;
          foulReason = 'Faute : casse invalide (bandes insuffisantes) !';
        }
      } else if (POOL_RULES.requireRailAfterContact && this.railAfterContactCount === 0) {
        foul = true;
        foulReason = 'Faute : aucune bande touchée après impact !';
      }
    }

    // B4 : Traitement des 4 scénarios de la bille 8 (WPA_8BALL)
    if (eightPotted) {
      if (wasBreak) {
        const eightBall = this.balls.find(b => b.num === 8);
        const respotRes = this.respotBall(eightBall);
        this.isBreakShot = false;
        this.calledPocket = null;

        if (!respotRes.ok) {
          this._enterErrorState('RESPOT_EIGHT_FAILED', 'Impossible de replacer la bille 8 : aucune position libre.');
          return;
        }

        if (!cuePotted && POOL_RULES.eightOnBreakClean === 'respot_keep_turn') {
          // Scénario 1 : 8 à la casse sans faute de blanche -> replacée sur mouche, le joueur garde son tour
          this.state = 'AIMING';
          this._emit('stateChange');
          if (this.vsAI && this.currentPlayer === 2) this.scheduleAITurn(600);
          return;
        }
        // Scénario 2 : 8 à la casse avec faute de blanche -> replacée + faute + bille en main adverse
        this.comboCount = 0;
        this.currentPlayer = opp;
        this.cueBall.vx = 0;
        this.cueBall.vy = 0;
        const cuePlaced = this.placeCueBallAuto();
        if (!cuePlaced.ok) {
          this.cueBall.potted = true;
          this._enterErrorState('PLACE_CUE_FAILED', 'Impossible de replacer la bille blanche : aucune position libre.');
          return;
        }
        this.cueBall.potted = false;
        this.shotsRemaining = this.ruleMode === 'uk' ? 2 : 1;
        // Blanche empochée à la casse : bille en main derrière la ligne de tête
        this._giveBallInHand('kitchen');
        this._emit('foul', { reason: 'Faute : blanche et 8 empochées à la casse (8 replacée).', twoShots: this.ruleMode === 'uk', cuePotted: true });
        this._emit('stateChange');
        if (this.vsAI && this.currentPlayer === 2 && this.state === 'AIMING') {
          this.scheduleAITurn(600);
        }
        return;
      }

      // Scénarios 3 & 4 : bille 8 en jeu normal
      const canShootEight = myGroup !== null && remainingBeforeShot === 0;
      const calledIdx = this.calledPocket;
      const noCall = POOL_RULES.requirePocketCall && calledIdx === null;
      const wrongCalledPocket = noCall || (calledIdx !== null && this.eightPottedPocketIdx !== null && this.eightPottedPocketIdx !== calledIdx);
      this.calledPocket = null;
      if (foul || cuePotted || !canShootEight || wrongCalledPocket) {
        this.winner = opp;
        this.winReason = cuePotted
          ? 'Faute : la blanche et la 8 sont empochées.'
          : (!canShootEight
            ? 'La bille 8 a été empochée trop tôt.'
            : (noCall
              ? 'Bille 8 empochée sans poche annoncée !'
              : (wrongCalledPocket ? 'La bille 8 n’est pas tombée dans la poche annoncée !' : 'Faute sur la bille 8.')));
      } else {
        this.winner = p;
        this.winReason = 'Bille 8 empochée proprement !';
      }
      this.state = 'GAME_OVER';
      this._emit('gameOver', { winner: this.winner, reason: this.winReason, gameId: this.gameId });
      this._emit('stateChange');
      return;
    }

    const pottedSolids = this.turnPotted.filter(n => n >= 1 && n <= 7);
    const pottedStripes = this.turnPotted.filter(n => n >= 9 && n <= 15);

    // Mode UK (Rouge/Jaune) : empocher une bille adverse est une faute (2 coups pour l'adversaire)
    if (!foul && this.ruleMode === 'uk' && !wasBreak && myGroup !== null) {
      const oppPotted = myGroup === 'solids' ? pottedStripes : pottedSolids;
      if (oppPotted.length > 0) {
        foul = true;
        foulReason = 'Faute : bille adverse empochée !';
      }
    }

    let keepTurn = false;
    let validPots = 0;

    if (!foul) {
      if (this.groups[1] === null && !wasBreak) {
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
      } else if (wasBreak) {
        validPots = pottedSolids.length + pottedStripes.length;
        keepTurn = validPots > 0;
      } else {
        const myPotted = myGroup === 'solids' ? pottedSolids : pottedStripes;
        validPots = myPotted.length;
        keepTurn = validPots > 0;
      }
    }

    this.isBreakShot = false;
    this.calledPocket = null;

    if (foul) {
      this.comboCount = 0;
      this.currentPlayer = opp;
      this.cueBall.vx = 0;
      this.cueBall.vy = 0;

      if (this.ruleMode === 'uk') {
        // Règle UK Rouge/Jaune : 2 coups pour l'adversaire depuis la position actuelle (bille en main uniquement si blanche empochée)
        this.shotsRemaining = 2;
        if (cuePotted) {
          const cuePlaced = this.placeCueBallAuto();
          if (!cuePlaced.ok) {
            this.cueBall.potted = true;
            this._enterErrorState('PLACE_CUE_FAILED', 'Impossible de replacer la bille blanche : aucune position libre.');
            return;
          }
          this.cueBall.potted = false;
          // Règle Rouge/Jaune : bille en main dans la zone de tête (« baulk »)
          this._giveBallInHand('kitchen');
        } else {
          this.aiHasBallInHand = false;
          this.state = 'AIMING';
        }
        this._emit('foul', { reason: foulReason, twoShots: true, cuePotted });
      } else {
        this.shotsRemaining = 1;
        // WPA : bille en main partout, sauf blanche empochée à la casse (derrière la ligne de tête)
        const zone = (wasBreak && cuePotted) ? 'kitchen' : 'anywhere';
        if (cuePotted || (zone === 'kitchen' && !this.isInKitchen(this.cueBall.x))) {
          const cuePlaced = this.placeCueBallAuto();
          if (!cuePlaced.ok) {
            this.cueBall.potted = true;
            this._enterErrorState('PLACE_CUE_FAILED', 'Impossible de replacer la bille blanche : aucune position libre.');
            return;
          }
        }
        this.cueBall.potted = false;
        this._giveBallInHand(zone);
        this._emit('foul', { reason: foulReason, twoShots: false, cuePotted });
      }
    } else {
      if (keepTurn) {
        this.comboCount += validPots;
        this._emit('goodTurn', {
          player: p,
          pots: validPots,
          combo: this.comboCount,
          gameId: this.gameId,
          turnId: this.turnId,
          x: this.lastPottedPos ? this.lastPottedPos.x : POOL_CONFIG.CANVAS_W / 2,
          y: this.lastPottedPos ? this.lastPottedPos.y : POOL_CONFIG.CANVAS_H / 2
        });
      } else {
        this.comboCount = 0;
        if (this.ruleMode === 'uk' && this.shotsRemaining > 1) {
          this.shotsRemaining--;
        } else {
          this.shotsRemaining = 1;
          this.currentPlayer = opp;
        }
      }
      this.aiHasBallInHand = false;
      this.state = 'AIMING';
    }

    this._emit('stateChange');

    if (this.vsAI && this.currentPlayer === 2 && this.state === 'AIMING') {
      this.scheduleAITurn(600);
    }
  }

  isInKitchen(x) {
    return x <= POOL_CONFIG.PAD + HEAD_STRING_X - POOL_CONFIG.BALL_R * 0.5;
  }

  isValidCuePos(x, y, zone = (this.state === 'BALL_IN_HAND' || this.aiHasBallInHand) ? this.ballInHandZone : 'anywhere') {
    if (zone === 'kitchen' && !this.isInKitchen(x)) return false;
    return this._isValidBallPos(x, y, 0);
  }

  placeCueBallAuto() {
    const { PAD, TABLE_W, TABLE_H, BALL_R } = POOL_CONFIG;
    const candidates = [
      { x: PAD + 250, y: PAD + TABLE_H / 2 },
      { x: PAD + 250, y: PAD + TABLE_H / 2 - 55 },
      { x: PAD + 250, y: PAD + TABLE_H / 2 + 55 },
      { x: PAD + 180, y: PAD + TABLE_H / 2 }
    ];
    for (const c of candidates) {
      if (this.isValidCuePos(c.x, c.y, 'anywhere')) {
        this.cueBall.x = c.x;
        this.cueBall.y = c.y;
        return { ok: true, x: c.x, y: c.y };
      }
    }

    // B10 : grille systématique sans aucun fallback arbitraire
    const step = BALL_R;
    for (let x = PAD + BALL_R + 4; x <= PAD + TABLE_W - BALL_R - 4; x += step) {
      for (let y = PAD + BALL_R + 4; y <= PAD + TABLE_H - BALL_R - 4; y += step) {
        if (this.isValidCuePos(x, y, 'anywhere')) {
          this.cueBall.x = x;
          this.cueBall.y = y;
          return { ok: true, x, y };
        }
      }
    }

    return { ok: false };
  }

  computeAimRay(angle) {
    const { PAD, TABLE_W, TABLE_H, BALL_R } = POOL_CONFIG;
    const ox = this.cueBall.x;
    const oy = this.cueBall.y;
    const dx = Math.cos(angle);
    const dy = Math.sin(angle);

    let minT = Infinity;
    let hitBall = null;
    let hitRail = null;

    const minX = PAD + BALL_R, maxX = PAD + TABLE_W - BALL_R;
    const minY = PAD + BALL_R, maxY = PAD + TABLE_H - BALL_R;

    if (dx > 0.0001) {
      const t = (maxX - ox) / dx;
      if (t < minT) { minT = t; hitRail = 'x'; }
    }
    if (dx < -0.0001) {
      const t = (minX - ox) / dx;
      if (t < minT) { minT = t; hitRail = 'x'; }
    }
    if (dy > 0.0001) {
      const t = (maxY - oy) / dy;
      if (t < minT) { minT = t; hitRail = 'y'; }
    }
    if (dy < -0.0001) {
      const t = (minY - oy) / dy;
      if (t < minT) { minT = t; hitRail = 'y'; }
    }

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
        hitRail = null;
      }
    }

    const endX = ox + dx * minT;
    const endY = oy + dy * minT;

    let targetDir = null;
    let cueDeflect = null;
    let railBounce = null;

    if (hitBall) {
      const nx = (hitBall.x - endX) / R;
      const ny = (hitBall.y - endY) / R;
      targetDir = { x: nx, y: ny };
      const dot = dx * nx + dy * ny;
      cueDeflect = { x: dx - dot * nx, y: dy - dot * ny };
    } else if (hitRail) {
      railBounce = hitRail === 'x' ? { x: -dx, y: dy } : { x: dx, y: -dy };
    }

    return { endX, endY, hitBall, targetDir, cueDeflect, railBounce };
  }

  _isPathClear(x1, y1, x2, y2, ignoreNums = []) {
    const dx = x2 - x1;
    const dy = y2 - y1;
    const lenSq = dx * dx + dy * dy;
    if (lenSq < 1) return true;
    const minClear = POOL_CONFIG.BALL_R * 2.05;
    for (const b of this.balls) {
      if (b.potted || ignoreNums.includes(b.num)) continue;
      const t = ((b.x - x1) * dx + (b.y - y1) * dy) / lenSq;
      if (t <= 0.05 || t >= 0.95) continue;
      const px = x1 + t * dx;
      const py = y1 + t * dy;
      if (Math.hypot(b.x - px, b.y - py) < minClear) return false;
    }
    return true;
  }

  // --- IA ---------------------------------------------------------------

  _aiTargetBalls() {
    const myGroup = this.groups[2];
    const onEight = myGroup !== null && this.getRemainingCount(myGroup) === 0;
    return this.balls.filter(b => {
      if (b.num === 0 || b.potted) return false;
      if (myGroup === null) return b.num !== 8;
      if (onEight) return b.num === 8;
      return this.getBallGroup(b.num) === myGroup;
    });
  }

  // Le trajet de la blanche après impact (selon l'effet) file-t-il vers une poche ?
  _aiScratchRisk(fromX, fromY, dirX, dirY) {
    const len = Math.hypot(dirX, dirY);
    if (len < 0.15) return false;
    const ux = dirX / len;
    const uy = dirY / len;
    for (const sp of this.pockets) {
      const vx = sp.x - fromX;
      const vy = sp.y - fromY;
      const vLen = Math.hypot(vx, vy);
      if (vLen > 1 && vLen < 420 && (vx / vLen) * ux + (vy / vLen) * uy > 0.96) return true;
    }
    return false;
  }

  // Meilleur coup empochable depuis la position actuelle de la blanche (null si aucun)
  _aiFindBestPot(targetBalls, useSpin) {
    const { BALL_R, CANVAS_W, CANVAS_H } = POOL_CONFIG;
    let best = null;
    for (const tb of targetBalls) {
      for (let pIdx = 0; pIdx < this.pockets.length; pIdx++) {
        const p = this.pockets[pIdx];
        const toPocketX = p.x - tb.x;
        const toPocketY = p.y - tb.y;
        const distPocket = Math.hypot(toPocketX, toPocketY);
        if (distPocket < 1) continue;
        const ux = toPocketX / distPocket;
        const uy = toPocketY / distPocket;

        const ghostX = tb.x - ux * (BALL_R * 2);
        const ghostY = tb.y - uy * (BALL_R * 2);
        const toGhostX = ghostX - this.cueBall.x;
        const toGhostY = ghostY - this.cueBall.y;
        const distCue = Math.hypot(toGhostX, toGhostY);
        if (distCue < 1) continue;
        const angle = Math.atan2(toGhostY, toGhostX);
        const ax = toGhostX / distCue;
        const ay = toGhostY / distCue;

        const cutQuality = ax * ux + ay * uy;
        if (cutQuality < 0.25) continue;

        const ray = this.computeAimRay(angle);
        if (!ray.hitBall || ray.hitBall.num !== tb.num) continue;
        if (!this._isPathClear(tb.x, tb.y, p.x, p.y, [0, tb.num])) continue;

        const power = Math.min(0.88, Math.max(0.32, (distCue + distPocket) / 900));
        // Effet : 0 = coup sec, > 0 = rétro, < 0 = coulé (convention du pad d'effet)
        const spinOptions = useSpin ? [0, 0.45, -0.45] : [0];
        for (const spinY of spinOptions) {
          const defl = ray.cueDeflect || { x: 0, y: 0 };
          const dirX = defl.x - ax * spinY * 1.2;
          const dirY = defl.y - ay * spinY * 1.2;
          const scratch = this._aiScratchRisk(ray.endX, ray.endY, dirX, dirY);
          // Position : on préfère que la blanche finisse vers le centre de la table
          const travel = 60 + power * 220;
          const dLen = Math.hypot(dirX, dirY) || 1;
          const endX = ray.endX + (dirX / dLen) * travel * Math.min(1, dLen);
          const endY = ray.endY + (dirY / dLen) * travel * Math.min(1, dLen);
          const centerDist = Math.hypot(endX - CANVAS_W / 2, endY - CANVAS_H / 2);
          const score = cutQuality * 120 - distPocket * 0.08 - distCue * 0.05
            - (scratch ? 75 : 0) - centerDist * 0.02 - Math.abs(spinY) * 4;
          if (!best || score > best.score) {
            best = { score, angle, power, spinY, pocketIdx: pIdx, target: tb };
          }
        }
      }
    }
    return best;
  }

  // Bille en main : l'IA cherche la meilleure position de la blanche (grille sur la zone autorisée)
  _aiPlaceCueBallInHand(targetBalls) {
    const { PAD, TABLE_W, TABLE_H, BALL_R } = POOL_CONFIG;
    const origX = this.cueBall.x;
    const origY = this.cueBall.y;
    const zone = this.ballInHandZone;
    let bestPos = null;
    let bestScore = -Infinity;
    const step = 34;
    for (let x = PAD + BALL_R + 6; x <= PAD + TABLE_W - BALL_R - 6; x += step) {
      for (let y = PAD + BALL_R + 6; y <= PAD + TABLE_H - BALL_R - 6; y += step) {
        if (!this.isValidCuePos(x, y, zone)) continue;
        this.cueBall.x = x;
        this.cueBall.y = y;
        const shot = this._aiFindBestPot(targetBalls, false);
        if (shot && shot.score > bestScore) {
          bestScore = shot.score;
          bestPos = { x, y };
        }
      }
    }
    if (bestPos) {
      this.cueBall.x = bestPos.x;
      this.cueBall.y = bestPos.y;
    } else {
      this.cueBall.x = origX;
      this.cueBall.y = origY;
      if (!this.isValidCuePos(origX, origY, zone)) this.placeCueBallAuto();
    }
  }

  // Aucun coup empochable : coup de sécurité direct, sinon coup par la bande (« kick »)
  _aiFindSafety(targetBalls) {
    const { PAD, TABLE_W, TABLE_H, BALL_R } = POOL_CONFIG;
    let best = null;
    for (const tb of targetBalls) {
      const angle = Math.atan2(tb.y - this.cueBall.y, tb.x - this.cueBall.x);
      const ray = this.computeAimRay(angle);
      if (!ray.hitBall || ray.hitBall.num !== tb.num) continue;
      const dist = Math.hypot(tb.x - this.cueBall.x, tb.y - this.cueBall.y);
      const railDist = Math.min(tb.x - PAD, PAD + TABLE_W - tb.x, tb.y - PAD, PAD + TABLE_H - tb.y);
      const score = -railDist - dist * 0.15;
      if (!best || score > best.score) {
        best = { score, angle, power: Math.min(0.62, Math.max(0.3, 0.22 + dist / 900 + railDist / 1100)), spinY: 0, target: tb };
      }
    }
    if (best) return best;

    // Coup par une bande : image miroir de la bille cible par rapport à chaque bande
    const minX = PAD + BALL_R, maxX = PAD + TABLE_W - BALL_R;
    const minY = PAD + BALL_R, maxY = PAD + TABLE_H - BALL_R;
    for (const tb of targetBalls) {
      const mirrors = [
        { x: 2 * minX - tb.x, y: tb.y },
        { x: 2 * maxX - tb.x, y: tb.y },
        { x: tb.x, y: 2 * minY - tb.y },
        { x: tb.x, y: 2 * maxY - tb.y }
      ];
      for (const m of mirrors) {
        const angle = Math.atan2(m.y - this.cueBall.y, m.x - this.cueBall.x);
        const ray = this.computeAimRay(angle);
        if (ray.hitBall) continue;
        if (!this._isPathClear(ray.endX, ray.endY, tb.x, tb.y, [0, tb.num])) continue;
        const len = Math.hypot(m.x - this.cueBall.x, m.y - this.cueBall.y);
        const score = -len;
        if (!best || score > best.score) {
          best = { score, angle, power: Math.min(0.85, Math.max(0.45, len / 1100 + 0.3)), spinY: 0, target: tb, kick: true };
        }
      }
    }
    return best;
  }

  // Poche la plus naturelle pour la bille 8 depuis la blanche (utilisée si l'IA n'a pas de coup propre)
  _aiNaturalPocketFor(ball) {
    const dx = ball.x - this.cueBall.x;
    const dy = ball.y - this.cueBall.y;
    const d = Math.hypot(dx, dy) || 1;
    let bestIdx = 0;
    let bestDot = -Infinity;
    for (let i = 0; i < this.pockets.length; i++) {
      const p = this.pockets[i];
      const px = p.x - ball.x;
      const py = p.y - ball.y;
      const pd = Math.hypot(px, py) || 1;
      const dot = (dx / d) * (px / pd) + (dy / d) * (py / pd);
      if (dot > bestDot) {
        bestDot = dot;
        bestIdx = i;
      }
    }
    return bestIdx;
  }

  playAITurn(expectedGameId = this.gameId) {
    if (expectedGameId !== this.gameId || this.paused || this.state !== 'AIMING' || this.currentPlayer !== 2) return;

    const noiseMap = { easy: 0.052, pro: 0.016, master: 0.004 };
    const aimNoise = noiseMap[this.aiDifficulty] ?? 0.016;
    const smart = this.aiDifficulty !== 'easy';

    // Casse puissante si l'IA casse
    if (this.isBreakShot) {
      const headBall = this.balls.find(b => b.num === 1 && !b.potted);
      const breakAngle = headBall
        ? Math.atan2(headBall.y - this.cueBall.y, headBall.x - this.cueBall.x) + (Math.random() - 0.5) * 0.025
        : 0;
      this._emit('aiShotReady', { angle: breakAngle, power: 0.94, spinX: 0, spinY: 0, gameId: this.gameId });
      return;
    }

    const targetBalls = this._aiTargetBalls();
    const onEight = this.isOnEightBall(2);

    // Bille en main : placement optimisé (Pro / Maître) ; Débutant garde le placement par défaut
    if (this.aiHasBallInHand) {
      if (smart) this._aiPlaceCueBallInHand(targetBalls);
      this.aiHasBallInHand = false;
      this._emit('stateChange');
    }

    let shot = this._aiFindBestPot(targetBalls, smart);
    let pocketIdx = shot ? shot.pocketIdx : null;

    if (!shot && targetBalls.length > 0) {
      shot = this._aiFindSafety(targetBalls);
      if (!shot) {
        const t = targetBalls[0];
        shot = { angle: Math.atan2(t.y - this.cueBall.y, t.x - this.cueBall.x), power: 0.58, spinY: 0, target: t };
      }
    }

    if (onEight) {
      if (pocketIdx === null) {
        const eight = this.balls.find(b => b.num === 8 && !b.potted);
        pocketIdx = eight ? this._aiNaturalPocketFor(eight) : 0;
      }
      this.calledPocket = pocketIdx;
      this._emit('pocketCalled', { pocketIdx, player: 2 });
    }

    if (shot && expectedGameId === this.gameId && !this.paused) {
      this._emit('aiShotReady', {
        angle: shot.angle + (Math.random() - 0.5) * aimNoise,
        power: shot.power,
        spinX: 0,
        spinY: shot.spinY || 0,
        gameId: this.gameId
      });
    }
  }

  _emit(event, payload) {
    if (this.callbacks[event]) this.callbacks[event](payload);
  }
}
