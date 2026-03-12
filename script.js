// ============================================================
// Easter Commando: Garden Defense
// A retro run-and-gun arcade game
// ============================================================

const canvas = document.getElementById('gameCanvas');
const ctx = canvas.getContext('2d');

// Fixed game resolution
const W = 800;
const H = 500;
canvas.width = W;
canvas.height = H;

// ---- Constants ----
const GRAVITY = 0.55;
const GROUND_Y = H - 60;
const PLAYER_SPEED = 3.5;
const JUMP_FORCE = -11;
const GAME_DURATION = 90; // seconds
const BOSS_SPAWN_TIME = 70; // seconds into the game
const INVULN_TIME = 1200; // ms of invulnerability after hit

// Weapon definitions
const WEAPONS = {
  carrot: { name: 'Carrot Blaster', fireRate: 220, speed: 8, damage: 1, count: 1, spread: 0, color: '#ff7b25', duration: Infinity },
  spread: { name: 'Spread Blossom', fireRate: 350, speed: 7, damage: 1, count: 3, spread: 0.25, color: '#ff9ff3', duration: 8000 },
  rapid:  { name: 'Rapid Petal',    fireRate: 100, speed: 10, damage: 1, count: 1, spread: 0, color: '#7bed9f', duration: 6000 },
  bounce: { name: 'Bounce Egg',     fireRate: 300, speed: 6, damage: 2, count: 1, spread: 0, color: '#ffeaa7', duration: 7000, bouncy: true },
};

// ---- Game State ----
let game = {};
let keys = {};
let highScore = parseInt(localStorage.getItem('easterCommandoHS')) || 0;

// ---- DOM refs ----
const startScreen = document.getElementById('start-screen');
const gameoverScreen = document.getElementById('gameover-screen');
const hud = document.getElementById('hud');
const mobileControls = document.getElementById('mobile-controls');

// Show high score on start screen
function updateStartHighscore() {
  const el = document.getElementById('start-highscore');
  if (highScore > 0) el.textContent = 'High Score: ' + highScore;
  else el.textContent = '';
}
updateStartHighscore();

// ---- Input ----
document.addEventListener('keydown', e => {
  keys[e.code] = true;
  if (['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.code)) {
    e.preventDefault();
  }
});
document.addEventListener('keyup', e => { keys[e.code] = false; });

// Mobile touch support
function setupMobileBtn(id, code) {
  const btn = document.getElementById(id);
  if (!btn) return;
  btn.addEventListener('touchstart', e => { e.preventDefault(); keys[code] = true; });
  btn.addEventListener('touchend', e => { e.preventDefault(); keys[code] = false; });
  btn.addEventListener('mousedown', e => { keys[code] = true; });
  btn.addEventListener('mouseup', e => { keys[code] = false; });
}
setupMobileBtn('btn-left', 'ArrowLeft');
setupMobileBtn('btn-right', 'ArrowRight');
setupMobileBtn('btn-jump', 'Space');
setupMobileBtn('btn-shoot', 'KeyJ');
setupMobileBtn('btn-shoot-up', 'KeyK');

// Detect mobile
const isMobile = ('ontouchstart' in window) || navigator.maxTouchPoints > 0;

// ---- Utility ----
function rand(min, max) { return Math.random() * (max - min) + min; }
function randInt(min, max) { return Math.floor(rand(min, max + 1)); }
function clamp(v, lo, hi) { return Math.max(lo, Math.min(hi, v)); }
function rectsOverlap(a, b) {
  return a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y;
}

// ---- Particle System ----
function spawnParticles(x, y, color, count, opts = {}) {
  for (let i = 0; i < count; i++) {
    game.particles.push({
      x, y,
      vx: rand(-3, 3) * (opts.force || 1),
      vy: rand(-4, 1) * (opts.force || 1),
      life: rand(15, 35),
      maxLife: 35,
      size: rand(2, 5),
      color,
    });
  }
}

function spawnText(x, y, text, color) {
  color = color || '#ffec47';
  game.floatingTexts.push({ x, y, text, color, life: 50, vy: -1.5 });
}

// ---- Player ----
function createPlayer() {
  return {
    x: 100, y: GROUND_Y - 40,
    w: 28, h: 40,
    vx: 0, vy: 0,
    onGround: false,
    facing: 1, // 1 = right, -1 = left
    hp: 5, maxHp: 5,
    weapon: { ...WEAPONS.carrot },
    weaponTimer: 0,
    lastShot: 0,
    invulnUntil: 0,
    aimUp: false,
    animFrame: 0,
    animTimer: 0,
    shooting: false,
  };
}

function updatePlayer(dt) {
  const p = game.player;
  const now = performance.now();

  // Movement
  let moveX = 0;
  if (keys['ArrowLeft'] || keys['KeyA']) moveX = -1;
  if (keys['ArrowRight'] || keys['KeyD']) moveX = 1;

  p.vx = moveX * PLAYER_SPEED;
  if (moveX !== 0) p.facing = moveX;

  // Aim up
  p.aimUp = keys['ArrowUp'] || keys['KeyW'] || keys['KeyK'];

  // Jump
  if ((keys['Space']) && p.onGround) {
    p.vy = JUMP_FORCE;
    p.onGround = false;
  }

  // Gravity
  p.vy += GRAVITY;
  p.x += p.vx;
  p.y += p.vy;

  // Ground collision
  if (p.y + p.h >= GROUND_Y) {
    p.y = GROUND_Y - p.h;
    p.vy = 0;
    p.onGround = true;
  }

  // Platform collisions
  for (const plat of game.platforms) {
    if (p.vy > 0 && p.y + p.h <= plat.y + 10 && p.y + p.h + p.vy >= plat.y &&
        p.x + p.w > plat.x && p.x < plat.x + plat.w) {
      p.y = plat.y - p.h;
      p.vy = 0;
      p.onGround = true;
    }
  }

  // Screen bounds
  p.x = clamp(p.x, 0, W - p.w);

  // Shooting
  p.shooting = keys['KeyJ'] || keys['KeyK'];
  if (p.shooting && now - p.lastShot >= p.weapon.fireRate) {
    shoot(p);
    p.lastShot = now;
  }

  // Weapon timer
  if (p.weapon.duration !== Infinity) {
    p.weaponTimer -= dt * 1000;
    if (p.weaponTimer <= 0) {
      p.weapon = { ...WEAPONS.carrot };
      p.weaponTimer = 0;
    }
  }

  // Animation
  p.animTimer += dt;
  if (p.animTimer > 0.12) {
    p.animTimer = 0;
    p.animFrame = (p.animFrame + 1) % 4;
  }
}

function shoot(p) {
  const w = p.weapon;
  const baseAngle = p.aimUp
    ? (p.facing === 1 ? -Math.PI / 4 : -3 * Math.PI / 4)
    : (p.facing === 1 ? 0 : Math.PI);

  // If only pressing K (shoot up) and not holding left/right, shoot straight up
  const straightUp = keys['KeyK'] && !keys['ArrowLeft'] && !keys['ArrowRight'] && !keys['KeyA'] && !keys['KeyD'] && !keys['KeyJ'];
  const angle = straightUp ? -Math.PI / 2 : baseAngle;

  for (let i = 0; i < w.count; i++) {
    const spreadAngle = w.count > 1
      ? angle + (i - (w.count - 1) / 2) * w.spread
      : angle;

    game.bullets.push({
      x: p.x + p.w / 2,
      y: p.y + (p.aimUp || straightUp ? 2 : p.h / 2),
      vx: Math.cos(spreadAngle) * w.speed,
      vy: Math.sin(spreadAngle) * w.speed,
      damage: w.damage,
      color: w.color,
      friendly: true,
      bouncy: w.bouncy || false,
      bounces: 0,
      life: 80,
    });
  }

  // Muzzle flash
  const mx = p.x + (p.facing === 1 ? p.w + 4 : -4);
  const my = p.y + (p.aimUp || straightUp ? -2 : p.h / 2);
  spawnParticles(mx, my, w.color, 3, { force: 0.5 });
}

function damagePlayer(amount) {
  const p = game.player;
  const now = performance.now();
  if (now < p.invulnUntil) return;
  p.hp -= amount;
  p.invulnUntil = now + INVULN_TIME;
  spawnParticles(p.x + p.w / 2, p.y + p.h / 2, '#ff4757', 8, { force: 1.5 });
  if (p.hp <= 0) {
    endGame(false);
  }
}

// ---- Bullets ----
function updateBullets(dt) {
  for (let i = game.bullets.length - 1; i >= 0; i--) {
    const b = game.bullets[i];
    b.x += b.vx;
    b.y += b.vy;
    b.life--;

    // Bouncy bullets bounce off ground
    if (b.bouncy && b.y >= GROUND_Y - 3) {
      b.vy = -Math.abs(b.vy) * 0.8;
      b.y = GROUND_Y - 4;
      b.bounces++;
      if (b.bounces > 3) b.life = 0;
    }

    if (b.x < -20 || b.x > W + 20 || b.y < -20 || b.y > H + 20 || b.life <= 0) {
      game.bullets.splice(i, 1);
    }
  }
}

// ---- Enemies ----
const ENEMY_TYPES = {
  chicken: {
    w: 30, h: 28, hp: 2, speed: 1.8, points: 100, color: '#e74c3c',
    behavior: 'charge',
  },
  rottenEgg: {
    w: 22, h: 26, hp: 1, speed: 1.2, points: 75, color: '#6c5ce7',
    behavior: 'hop',
  },
  mechChick: {
    w: 26, h: 24, hp: 3, speed: 1, points: 150, color: '#fdcb6e',
    behavior: 'fly',
  },
  eggTurret: {
    w: 28, h: 28, hp: 4, speed: 0, points: 200, color: '#00b894',
    behavior: 'turret',
  },
};

function spawnEnemy(type, x, y) {
  const def = ENEMY_TYPES[type];
  game.enemies.push({
    type, ...def,
    x: x !== undefined ? x : (Math.random() < 0.5 ? -30 : W + 30),
    y: y !== undefined ? y : (type === 'mechChick' ? rand(60, 200) : GROUND_Y - def.h),
    vx: 0, vy: 0,
    hp: def.hp,
    maxHp: def.hp,
    animTimer: 0,
    shootTimer: rand(1000, 2500),
    hopTimer: 0,
    facing: 1,
  });
}

function updateEnemies(dt) {
  const p = game.player;

  for (let i = game.enemies.length - 1; i >= 0; i--) {
    const e = game.enemies[i];

    switch (e.behavior) {
      case 'charge':
        e.facing = p.x > e.x ? 1 : -1;
        e.vx = e.facing * e.speed;
        e.x += e.vx;
        e.y = GROUND_Y - e.h; // stay on ground
        break;

      case 'hop':
        e.hopTimer += dt * 1000;
        if (e.hopTimer > 800) {
          e.hopTimer = 0;
          e.vy = -7;
          e.facing = p.x > e.x ? 1 : -1;
          e.vx = e.facing * e.speed * 3;
        }
        e.vy += GRAVITY * 0.8;
        e.x += e.vx;
        e.y += e.vy;
        if (e.y + e.h >= GROUND_Y) {
          e.y = GROUND_Y - e.h;
          e.vy = 0;
          e.vx *= 0.3;
        }
        break;

      case 'fly':
        e.facing = p.x > e.x ? 1 : -1;
        e.animTimer += dt;
        e.x += e.facing * e.speed;
        e.y += Math.sin(e.animTimer * 3) * 1.5;
        // Shoot at player
        e.shootTimer -= dt * 1000;
        if (e.shootTimer <= 0) {
          e.shootTimer = rand(1500, 3000);
          const angle = Math.atan2(p.y + p.h / 2 - e.y, p.x + p.w / 2 - e.x);
          game.bullets.push({
            x: e.x + e.w / 2, y: e.y + e.h / 2,
            vx: Math.cos(angle) * 3.5, vy: Math.sin(angle) * 3.5,
            damage: 1, color: '#e17055', friendly: false, life: 120, bouncy: false,
          });
        }
        break;

      case 'turret':
        e.y = GROUND_Y - e.h;
        e.facing = p.x > e.x ? 1 : -1;
        e.shootTimer -= dt * 1000;
        if (e.shootTimer <= 0) {
          e.shootTimer = rand(1200, 2200);
          for (let a = -1; a <= 1; a++) {
            game.bullets.push({
              x: e.x + e.w / 2, y: e.y + 4,
              vx: e.facing * 3 + a * 0.8, vy: -2 + Math.abs(a) * 0.5,
              damage: 1, color: '#55efc4', friendly: false, life: 90, bouncy: false,
            });
          }
        }
        break;
    }

    // Player collision
    if (rectsOverlap(
      { x: p.x, y: p.y, w: p.w, h: p.h },
      { x: e.x, y: e.y, w: e.w, h: e.h }
    )) {
      damagePlayer(1);
    }

    // Off screen removal (generous bounds)
    if (e.x < -100 || e.x > W + 100 || e.y > H + 100) {
      game.enemies.splice(i, 1);
    }
  }
}

// ---- Boss ----
function spawnBoss() {
  if (game.boss) return;
  game.boss = {
    x: W + 10, y: GROUND_Y - 90,
    w: 80, h: 90,
    hp: 40, maxHp: 40,
    phase: 0, // 0 = entering, 1 = fighting
    shootTimer: 0,
    moveTimer: 0,
    targetX: W - 140,
    facing: -1,
    flashTimer: 0,
  };
  spawnText(W / 2, 80, 'BOSS: MEGA ROOSTER MECH!', '#ff4757');
}

function updateBoss(dt) {
  const b = game.boss;
  if (!b) return;
  const p = game.player;

  if (b.phase === 0) {
    // Entering from right
    b.x += (b.targetX - b.x) * 0.03;
    if (Math.abs(b.x - b.targetX) < 2) {
      b.phase = 1;
    }
    return;
  }

  // Movement
  b.moveTimer += dt * 1000;
  if (b.moveTimer > 2000) {
    b.moveTimer = 0;
    b.targetX = clamp(p.x + rand(-100, 200), W / 2, W - 100);
  }
  b.x += (b.targetX - b.x) * 0.015;
  b.facing = p.x < b.x ? -1 : 1;

  // Attack patterns
  b.shootTimer += dt * 1000;
  const attackInterval = b.hp < b.maxHp / 2 ? 800 : 1400;

  if (b.shootTimer > attackInterval) {
    b.shootTimer = 0;
    const pattern = randInt(0, 2);

    if (pattern === 0) {
      // Spread shot
      for (let a = -2; a <= 2; a++) {
        game.bullets.push({
          x: b.x + (b.facing === -1 ? -5 : b.w + 5),
          y: b.y + b.h / 2,
          vx: b.facing * 4 + a * 0.6,
          vy: a * 0.8,
          damage: 1, color: '#ff6348', friendly: false, life: 80, bouncy: false,
        });
      }
    } else if (pattern === 1) {
      // Aimed shot
      const angle = Math.atan2(p.y - b.y, p.x - b.x);
      for (let i = 0; i < 3; i++) {
        setTimeout(() => {
          if (!game.boss || game.state !== 'playing') return;
          game.bullets.push({
            x: b.x + b.w / 2, y: b.y + b.h / 2,
            vx: Math.cos(angle) * 5, vy: Math.sin(angle) * 5,
            damage: 1, color: '#ff7979', friendly: false, life: 90, bouncy: false,
          });
        }, i * 150);
      }
    } else {
      // Egg drop
      for (let i = 0; i < 4; i++) {
        game.bullets.push({
          x: b.x + rand(0, b.w), y: b.y + b.h,
          vx: rand(-1, 1), vy: rand(1, 3),
          damage: 1, color: '#ffa502', friendly: false, life: 100, bouncy: false,
        });
      }
    }
  }

  // Flash timer
  if (b.flashTimer > 0) b.flashTimer -= dt * 1000;

  // Player collision
  if (rectsOverlap(
    { x: p.x, y: p.y, w: p.w, h: p.h },
    { x: b.x, y: b.y, w: b.w, h: b.h }
  )) {
    damagePlayer(1);
  }
}

// ---- Pickups ----
function spawnPickup(x, y, type) {
  game.pickups.push({
    x, y: y || GROUND_Y - 20,
    w: 18, h: 18,
    type, // 'health', 'spread', 'rapid', 'bounce', 'egg'
    vy: -3,
    life: 500,
  });
}

function updatePickups(dt) {
  const p = game.player;
  for (let i = game.pickups.length - 1; i >= 0; i--) {
    const pk = game.pickups[i];
    pk.vy += GRAVITY * 0.5;
    pk.y += pk.vy;
    if (pk.y + pk.h > GROUND_Y) {
      pk.y = GROUND_Y - pk.h;
      pk.vy = 0;
    }
    pk.life -= dt * 60;

    if (rectsOverlap(
      { x: p.x, y: p.y, w: p.w, h: p.h },
      { x: pk.x, y: pk.y, w: pk.w, h: pk.h }
    )) {
      collectPickup(pk);
      game.pickups.splice(i, 1);
      continue;
    }

    if (pk.life <= 0) {
      game.pickups.splice(i, 1);
    }
  }
}

function collectPickup(pk) {
  const p = game.player;
  spawnParticles(pk.x + 9, pk.y + 9, '#ffec47', 6, { force: 1 });

  switch (pk.type) {
    case 'health':
      p.hp = Math.min(p.hp + 1, p.maxHp);
      spawnText(pk.x, pk.y, '+1 HP', '#2ed573');
      break;
    case 'spread':
      p.weapon = { ...WEAPONS.spread };
      p.weaponTimer = WEAPONS.spread.duration;
      spawnText(pk.x, pk.y, 'SPREAD!', '#ff9ff3');
      break;
    case 'rapid':
      p.weapon = { ...WEAPONS.rapid };
      p.weaponTimer = WEAPONS.rapid.duration;
      spawnText(pk.x, pk.y, 'RAPID!', '#7bed9f');
      break;
    case 'bounce':
      p.weapon = { ...WEAPONS.bounce };
      p.weaponTimer = WEAPONS.bounce.duration;
      spawnText(pk.x, pk.y, 'BOUNCE!', '#ffeaa7');
      break;
    case 'egg':
      game.score += 250;
      spawnText(pk.x, pk.y, '+250', '#ffec47');
      break;
  }
}

// ---- Collisions: bullets vs enemies/boss ----
function checkBulletCollisions() {
  for (let bi = game.bullets.length - 1; bi >= 0; bi--) {
    const b = game.bullets[bi];

    if (b.friendly) {
      // Check vs enemies
      for (let ei = game.enemies.length - 1; ei >= 0; ei--) {
        const e = game.enemies[ei];
        if (b.x > e.x && b.x < e.x + e.w && b.y > e.y && b.y < e.y + e.h) {
          e.hp -= b.damage;
          spawnParticles(b.x, b.y, e.color, 4);
          game.bullets.splice(bi, 1);

          if (e.hp <= 0) {
            killEnemy(e, ei);
          }
          break;
        }
      }

      // Check vs boss
      if (game.boss && bi < game.bullets.length) {
        const blt = game.bullets[bi];
        if (blt && blt.friendly) {
          const boss = game.boss;
          if (blt.x > boss.x && blt.x < boss.x + boss.w &&
              blt.y > boss.y && blt.y < boss.y + boss.h) {
            boss.hp -= blt.damage;
            boss.flashTimer = 100;
            spawnParticles(blt.x, blt.y, '#ff6348', 3);
            game.bullets.splice(bi, 1);

            if (boss.hp <= 0) {
              killBoss();
            }
          }
        }
      }
    } else {
      // Enemy bullets vs player
      const p = game.player;
      if (b.x > p.x && b.x < p.x + p.w && b.y > p.y && b.y < p.y + p.h) {
        damagePlayer(b.damage);
        game.bullets.splice(bi, 1);
      }
    }
  }
}

function killEnemy(e, idx) {
  game.score += e.points;
  spawnText(e.x, e.y - 10, '+' + e.points, '#ffec47');
  spawnParticles(e.x + e.w / 2, e.y + e.h / 2, e.color, 10, { force: 2 });
  game.enemies.splice(idx, 1);

  // Chance to drop pickup
  const roll = Math.random();
  if (roll < 0.08) spawnPickup(e.x, e.y, 'health');
  else if (roll < 0.14) spawnPickup(e.x, e.y, 'spread');
  else if (roll < 0.20) spawnPickup(e.x, e.y, 'rapid');
  else if (roll < 0.25) spawnPickup(e.x, e.y, 'bounce');
  else if (roll < 0.40) spawnPickup(e.x, e.y, 'egg');
}

function killBoss() {
  const b = game.boss;
  game.score += 2000;
  spawnText(b.x + b.w / 2, b.y, '+2000 BOSS DEFEATED!', '#ffec47');
  spawnParticles(b.x + b.w / 2, b.y + b.h / 2, '#ff6348', 30, { force: 3 });
  spawnParticles(b.x + b.w / 2, b.y + b.h / 2, '#ffa502', 20, { force: 2.5 });
  game.boss = null;
  game.bossDefeated = true;
}

// ---- Spawning System ----
function updateSpawning(dt) {
  const elapsed = GAME_DURATION - game.timeLeft;
  game.spawnTimer += dt * 1000;

  // Difficulty ramp
  let spawnInterval = 2000 - elapsed * 15; // gets faster over time
  spawnInterval = Math.max(spawnInterval, 500);

  if (game.spawnTimer >= spawnInterval) {
    game.spawnTimer = 0;

    // Pick enemy type based on time
    const types = ['chicken', 'rottenEgg'];
    if (elapsed > 15) types.push('mechChick');
    if (elapsed > 35) types.push('eggTurret');

    const type = types[randInt(0, types.length - 1)];
    spawnEnemy(type);
  }

  // Boss spawn
  if (elapsed >= BOSS_SPAWN_TIME && !game.boss && !game.bossDefeated) {
    spawnBoss();
  }

  // Occasional golden egg
  game.eggTimer += dt * 1000;
  if (game.eggTimer > 8000) {
    game.eggTimer = 0;
    spawnPickup(rand(100, W - 100), GROUND_Y - 50, 'egg');
  }
}

// ---- Particles & Effects ----
function updateParticles(dt) {
  for (let i = game.particles.length - 1; i >= 0; i--) {
    const p = game.particles[i];
    p.x += p.vx;
    p.y += p.vy;
    p.vy += 0.15;
    p.life--;
    if (p.life <= 0) game.particles.splice(i, 1);
  }

  for (let i = game.floatingTexts.length - 1; i >= 0; i--) {
    const t = game.floatingTexts[i];
    t.y += t.vy;
    t.life--;
    if (t.life <= 0) game.floatingTexts.splice(i, 1);
  }
}

// ---- Background / Parallax ----
function initBackground() {
  game.bgElements = {
    clouds: Array.from({ length: 6 }, () => ({
      x: rand(0, W), y: rand(20, 120), w: rand(60, 120), speed: rand(0.2, 0.5),
    })),
    hills: Array.from({ length: 8 }, () => ({
      x: rand(0, W), h: rand(40, 100), w: rand(80, 180),
    })),
    flowers: Array.from({ length: 20 }, () => ({
      x: rand(0, W), color: ['#ff6b81', '#ff9ff3', '#ffeaa7', '#7bed9f', '#a29bfe'][randInt(0, 4)],
    })),
    trees: Array.from({ length: 4 }, () => ({
      x: rand(50, W - 50), h: rand(60, 100),
    })),
  };
}

function drawBackground() {
  // Sky gradient
  const skyGrad = ctx.createLinearGradient(0, 0, 0, H);
  skyGrad.addColorStop(0, '#74b9ff');
  skyGrad.addColorStop(0.6, '#a8e6cf');
  skyGrad.addColorStop(1, '#55a870');
  ctx.fillStyle = skyGrad;
  ctx.fillRect(0, 0, W, H);

  // Sun
  ctx.fillStyle = '#ffeaa7';
  ctx.beginPath();
  ctx.arc(680, 70, 40, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#fdcb6e';
  ctx.beginPath();
  ctx.arc(680, 70, 32, 0, Math.PI * 2);
  ctx.fill();

  // Clouds
  ctx.fillStyle = 'rgba(255, 255, 255, 0.6)';
  for (const c of game.bgElements.clouds) {
    c.x -= c.speed;
    if (c.x + c.w < 0) c.x = W + 20;
    ctx.beginPath();
    ctx.ellipse(c.x, c.y, c.w / 2, 18, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.ellipse(c.x - c.w * 0.2, c.y + 5, c.w * 0.3, 14, 0, 0, Math.PI * 2);
    ctx.fill();
  }

  // Far hills
  ctx.fillStyle = '#27ae60';
  for (const h of game.bgElements.hills) {
    ctx.beginPath();
    ctx.ellipse(h.x, GROUND_Y, h.w / 2, h.h, 0, Math.PI, Math.PI * 2);
    ctx.fill();
  }

  // Trees
  for (const t of game.bgElements.trees) {
    ctx.fillStyle = '#6d4c41';
    ctx.fillRect(t.x - 5, GROUND_Y - t.h, 10, t.h);
    ctx.fillStyle = '#2d8a4e';
    ctx.beginPath();
    ctx.arc(t.x, GROUND_Y - t.h - 10, 25, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#33a85a';
    ctx.beginPath();
    ctx.arc(t.x + 8, GROUND_Y - t.h, 20, 0, Math.PI * 2);
    ctx.fill();
  }

  // Ground
  ctx.fillStyle = '#2ecc71';
  ctx.fillRect(0, GROUND_Y, W, H - GROUND_Y);
  ctx.fillStyle = '#27ae60';
  ctx.fillRect(0, GROUND_Y, W, 4);

  // Grass tufts
  ctx.fillStyle = '#27ae60';
  for (let x = 0; x < W; x += 18) {
    ctx.fillRect(x, GROUND_Y - 4, 2, 6);
    ctx.fillRect(x + 6, GROUND_Y - 6, 2, 8);
    ctx.fillRect(x + 12, GROUND_Y - 3, 2, 5);
  }

  // Flowers
  for (const f of game.bgElements.flowers) {
    ctx.fillStyle = f.color;
    ctx.beginPath();
    ctx.arc(f.x, GROUND_Y - 2, 3, 0, Math.PI * 2);
    ctx.fill();
  }

  // Platforms
  for (const plat of game.platforms) {
    ctx.fillStyle = '#8B5E3C';
    ctx.fillRect(plat.x, plat.y, plat.w, plat.h);
    ctx.fillStyle = '#2ecc71';
    ctx.fillRect(plat.x, plat.y, plat.w, 4);
    ctx.fillStyle = '#6d4c41';
    ctx.fillRect(plat.x + 5, plat.y + plat.h, 4, GROUND_Y - plat.y - plat.h);
    ctx.fillRect(plat.x + plat.w - 9, plat.y + plat.h, 4, GROUND_Y - plat.y - plat.h);
  }
}

// ---- Drawing ----
function drawPlayer() {
  const p = game.player;
  const now = performance.now();
  const invuln = now < p.invulnUntil;

  if (invuln && Math.floor(now / 80) % 2 === 0) return;

  ctx.save();
  ctx.translate(p.x + p.w / 2, p.y + p.h / 2);
  if (p.facing === -1) ctx.scale(-1, 1);

  // Body
  ctx.fillStyle = '#f5f5f5';
  ctx.fillRect(-12, -8, 24, 28);

  // Head
  ctx.fillStyle = '#f5f5f5';
  ctx.beginPath();
  ctx.arc(0, -12, 12, 0, Math.PI * 2);
  ctx.fill();

  // Ears
  ctx.fillStyle = '#f5f5f5';
  ctx.fillRect(-8, -32, 6, 18);
  ctx.fillRect(2, -34, 6, 20);
  ctx.fillStyle = '#ffb3b3';
  ctx.fillRect(-6, -30, 3, 14);
  ctx.fillRect(3, -32, 3, 16);

  // Eye
  ctx.fillStyle = '#e74c3c';
  ctx.beginPath();
  ctx.arc(5, -14, 3, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#fff';
  ctx.beginPath();
  ctx.arc(6, -15, 1.2, 0, Math.PI * 2);
  ctx.fill();

  // Bandana
  ctx.fillStyle = '#e74c3c';
  ctx.fillRect(-10, -8, 20, 4);
  ctx.fillRect(-14, -7, 5, 8);

  // Legs
  ctx.fillStyle = '#f5f5f5';
  const legOffset = p.onGround && Math.abs(p.vx) > 0.5
    ? Math.sin(p.animFrame * Math.PI / 2) * 4 : 0;
  ctx.fillRect(-8, 18, 7, 8 + legOffset);
  ctx.fillRect(1, 18, 7, 8 - legOffset);

  // Feet
  ctx.fillStyle = '#ffb3b3';
  ctx.fillRect(-9, 24 + legOffset, 9, 4);
  ctx.fillRect(0, 24 - legOffset, 9, 4);

  // Gun
  ctx.fillStyle = '#ff7b25';
  if (p.aimUp) {
    ctx.fillRect(4, -24, 5, 14);
    ctx.fillStyle = '#e66a17';
    ctx.fillRect(5, -26, 3, 4);
  } else {
    ctx.fillRect(10, -2, 14, 5);
    ctx.fillStyle = '#e66a17';
    ctx.fillRect(22, -3, 4, 7);
  }

  // Tail
  ctx.fillStyle = '#fff';
  ctx.beginPath();
  ctx.arc(-14, 12, 5, 0, Math.PI * 2);
  ctx.fill();

  ctx.restore();
}

function drawEnemy(e) {
  ctx.save();
  ctx.translate(e.x + e.w / 2, e.y + e.h / 2);
  if (e.facing === -1) ctx.scale(-1, 1);

  switch (e.type) {
    case 'chicken':
      ctx.fillStyle = '#e74c3c';
      ctx.beginPath();
      ctx.ellipse(0, 2, 14, 12, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#c0392b';
      ctx.beginPath();
      ctx.arc(8, -8, 8, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#ff6b6b';
      ctx.fillRect(6, -18, 4, 8);
      ctx.fillRect(10, -16, 4, 6);
      ctx.fillStyle = '#f39c12';
      ctx.beginPath();
      ctx.moveTo(16, -8);
      ctx.lineTo(22, -6);
      ctx.lineTo(16, -4);
      ctx.fill();
      ctx.fillStyle = '#fff';
      ctx.beginPath();
      ctx.arc(10, -10, 3, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#000';
      ctx.beginPath();
      ctx.arc(11, -10, 1.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#000';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(7, -14);
      ctx.lineTo(13, -12);
      ctx.stroke();
      ctx.fillStyle = '#f39c12';
      ctx.fillRect(-4, 12, 3, 8);
      ctx.fillRect(4, 12, 3, 8);
      break;

    case 'rottenEgg':
      ctx.fillStyle = '#6c5ce7';
      ctx.beginPath();
      ctx.ellipse(0, 0, 10, 13, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#a29bfe';
      ctx.beginPath();
      ctx.arc(-4, -4, 3, 0, Math.PI * 2);
      ctx.fill();
      ctx.beginPath();
      ctx.arc(3, 4, 2, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#2d3436';
      ctx.beginPath();
      ctx.arc(-3, -2, 2, 0, Math.PI * 2);
      ctx.fill();
      ctx.beginPath();
      ctx.arc(3, -2, 2, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#2d3436';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.arc(0, 3, 4, 0, Math.PI);
      ctx.stroke();
      ctx.strokeStyle = '#a29bfe';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(-6, -14);
      ctx.quadraticCurveTo(-8, -18, -5, -22);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(2, -14);
      ctx.quadraticCurveTo(4, -18, 2, -22);
      ctx.stroke();
      break;

    case 'mechChick':
      ctx.fillStyle = '#fdcb6e';
      ctx.fillRect(-12, -10, 24, 20);
      ctx.fillStyle = '#636e72';
      ctx.fillRect(-10, -8, 20, 3);
      ctx.fillRect(-10, 2, 20, 3);
      ctx.fillStyle = '#d63031';
      ctx.fillRect(-8, -4, 16, 5);
      ctx.fillStyle = '#ff7675';
      ctx.fillRect(-6, -3, 4, 3);
      ctx.fillRect(2, -3, 4, 3);
      ctx.fillStyle = '#b2bec3';
      ctx.fillRect(-16, -4, 5, 12);
      ctx.fillRect(11, -4, 5, 12);
      // Propeller
      const propAngle = performance.now() / 50;
      ctx.fillStyle = '#636e72';
      ctx.save();
      ctx.rotate(propAngle);
      ctx.fillRect(-15, -1, 30, 2);
      ctx.restore();
      ctx.fillRect(-2, -14, 4, 5);
      break;

    case 'eggTurret':
      ctx.fillStyle = '#00b894';
      ctx.fillRect(-12, 2, 24, 12);
      ctx.fillStyle = '#00cec9';
      ctx.beginPath();
      ctx.ellipse(0, 0, 14, 10, 0, Math.PI, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#636e72';
      ctx.fillRect(8, -6, 12, 5);
      ctx.fillStyle = '#d63031';
      ctx.beginPath();
      ctx.arc(0, -4, 4, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#fff';
      ctx.beginPath();
      ctx.arc(1, -5, 1.5, 0, Math.PI * 2);
      ctx.fill();
      break;
  }

  // Health bar for enemies with more than 1 max hp
  if (e.maxHp > 1 && e.hp < e.maxHp) {
    ctx.fillStyle = 'rgba(0,0,0,0.5)';
    ctx.fillRect(-e.w / 2, -e.h / 2 - 8, e.w, 4);
    ctx.fillStyle = '#2ed573';
    ctx.fillRect(-e.w / 2, -e.h / 2 - 8, e.w * (e.hp / e.maxHp), 4);
  }

  ctx.restore();
}

function drawBoss() {
  const b = game.boss;
  if (!b) return;

  ctx.save();
  ctx.translate(b.x + b.w / 2, b.y + b.h / 2);

  const flash = b.flashTimer > 0;

  // Body
  ctx.fillStyle = flash ? '#fff' : '#c0392b';
  ctx.fillRect(-35, -20, 70, 50);

  // Armor plates
  ctx.fillStyle = flash ? '#ffeaa7' : '#636e72';
  ctx.fillRect(-38, -15, 8, 40);
  ctx.fillRect(30, -15, 8, 40);
  ctx.fillRect(-30, -25, 60, 8);

  // Head
  ctx.fillStyle = flash ? '#fff' : '#e74c3c';
  ctx.beginPath();
  ctx.arc(0, -30, 20, 0, Math.PI * 2);
  ctx.fill();

  // Crown/comb
  ctx.fillStyle = '#ff6348';
  ctx.fillRect(-8, -52, 6, 18);
  ctx.fillRect(0, -56, 6, 22);
  ctx.fillRect(8, -50, 6, 16);
  ctx.fillStyle = '#636e72';
  ctx.fillRect(-7, -54, 4, 4);
  ctx.fillRect(1, -58, 4, 4);
  ctx.fillRect(9, -52, 4, 4);

  // Eyes
  ctx.fillStyle = '#ff0';
  ctx.beginPath();
  ctx.arc(-8, -32, 6, 0, Math.PI * 2);
  ctx.fill();
  ctx.beginPath();
  ctx.arc(8, -32, 6, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#d63031';
  ctx.beginPath();
  ctx.arc(-8, -32, 3, 0, Math.PI * 2);
  ctx.fill();
  ctx.beginPath();
  ctx.arc(8, -32, 3, 0, Math.PI * 2);
  ctx.fill();

  // Beak
  ctx.fillStyle = '#f39c12';
  ctx.beginPath();
  ctx.moveTo(-5, -26);
  ctx.lineTo(0, -18);
  ctx.lineTo(5, -26);
  ctx.fill();

  // Cannons
  ctx.fillStyle = '#2d3436';
  ctx.fillRect(-45, -5, 12, 8);
  ctx.fillRect(33, -5, 12, 8);

  // Legs
  ctx.fillStyle = '#636e72';
  ctx.fillRect(-20, 28, 10, 20);
  ctx.fillRect(10, 28, 10, 20);
  ctx.fillStyle = '#f39c12';
  ctx.fillRect(-25, 44, 18, 5);
  ctx.fillRect(8, 44, 18, 5);

  // Exhaust vents
  ctx.fillStyle = '#2d3436';
  ctx.fillRect(-28, 10, 6, 10);
  ctx.fillRect(22, 10, 6, 10);

  // Health bar
  ctx.fillStyle = 'rgba(0,0,0,0.6)';
  ctx.fillRect(-35, -65, 70, 8);
  ctx.fillStyle = b.hp > b.maxHp * 0.3 ? '#e74c3c' : '#ff6348';
  ctx.fillRect(-35, -65, 70 * (b.hp / b.maxHp), 8);
  ctx.strokeStyle = '#fff';
  ctx.lineWidth = 1;
  ctx.strokeRect(-35, -65, 70, 8);

  ctx.restore();
}

function drawBullets() {
  for (const b of game.bullets) {
    ctx.fillStyle = b.color;
    if (b.friendly) {
      ctx.beginPath();
      ctx.ellipse(b.x, b.y, 5, 3, Math.atan2(b.vy, b.vx), 0, Math.PI * 2);
      ctx.fill();
    } else {
      ctx.beginPath();
      ctx.arc(b.x, b.y, 4, 0, Math.PI * 2);
      ctx.fill();
      ctx.globalAlpha = 0.25;
      ctx.beginPath();
      ctx.arc(b.x, b.y, 7, 0, Math.PI * 2);
      ctx.fill();
      ctx.globalAlpha = 1;
    }
  }
}

function drawPickups() {
  for (const pk of game.pickups) {
    const bob = Math.sin(performance.now() / 200 + pk.x) * 3;
    ctx.save();
    ctx.translate(pk.x + pk.w / 2, pk.y + pk.h / 2 + bob);

    ctx.fillStyle = 'rgba(255, 236, 71, 0.2)';
    ctx.beginPath();
    ctx.arc(0, 0, 14, 0, Math.PI * 2);
    ctx.fill();

    switch (pk.type) {
      case 'health':
        ctx.fillStyle = '#2ed573';
        ctx.fillRect(-3, -8, 6, 16);
        ctx.fillRect(-8, -3, 16, 6);
        break;
      case 'spread':
        ctx.fillStyle = '#ff9ff3';
        ctx.beginPath();
        ctx.arc(0, 0, 8, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#fff';
        for (let a = 0; a < 5; a++) {
          const angle = (a / 5) * Math.PI * 2 - Math.PI / 2;
          ctx.beginPath();
          ctx.arc(Math.cos(angle) * 5, Math.sin(angle) * 5, 2, 0, Math.PI * 2);
          ctx.fill();
        }
        break;
      case 'rapid':
        ctx.fillStyle = '#7bed9f';
        ctx.beginPath();
        ctx.moveTo(0, -9);
        ctx.lineTo(6, 0);
        ctx.lineTo(1, 0);
        ctx.lineTo(1, 9);
        ctx.lineTo(-1, 9);
        ctx.lineTo(-1, 0);
        ctx.lineTo(-6, 0);
        ctx.closePath();
        ctx.fill();
        break;
      case 'bounce':
        ctx.fillStyle = '#ffeaa7';
        ctx.beginPath();
        ctx.ellipse(0, 0, 7, 9, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#fdcb6e';
        ctx.beginPath();
        ctx.arc(0, -2, 3, 0, Math.PI * 2);
        ctx.fill();
        break;
      case 'egg':
        ctx.fillStyle = '#ffd32a';
        ctx.beginPath();
        ctx.ellipse(0, 0, 7, 9, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#ffec47';
        ctx.beginPath();
        ctx.ellipse(0, -2, 5, 6, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#fff';
        ctx.beginPath();
        ctx.arc(-2, -4, 2, 0, Math.PI * 2);
        ctx.fill();
        break;
    }
    ctx.restore();
  }
}

function drawParticles() {
  for (const p of game.particles) {
    const alpha = p.life / p.maxLife;
    ctx.globalAlpha = alpha;
    ctx.fillStyle = p.color;
    ctx.fillRect(p.x - p.size / 2, p.y - p.size / 2, p.size, p.size);
  }
  ctx.globalAlpha = 1;

  ctx.textAlign = 'center';
  for (const t of game.floatingTexts) {
    const alpha = t.life / 50;
    ctx.globalAlpha = alpha;
    ctx.fillStyle = t.color;
    ctx.font = 'bold 14px "Courier New"';
    ctx.strokeStyle = '#000';
    ctx.lineWidth = 2;
    ctx.strokeText(t.text, t.x, t.y);
    ctx.fillText(t.text, t.x, t.y);
  }
  ctx.globalAlpha = 1;
}

// ---- HUD Update ----
function updateHUD() {
  const p = game.player;

  // Health hearts
  let hearts = '';
  for (let i = 0; i < p.maxHp; i++) {
    hearts += i < p.hp ? '\u2764\uFE0F' : '\uD83D\uDDA4';
  }
  document.getElementById('hud-health').textContent = hearts;

  // Weapon
  const weaponEl = document.getElementById('hud-weapon');
  if (p.weapon.duration !== Infinity && p.weaponTimer > 0) {
    const secs = (p.weaponTimer / 1000).toFixed(1);
    weaponEl.textContent = p.weapon.name + ' (' + secs + 's)';
  } else {
    weaponEl.textContent = WEAPONS.carrot.name;
  }

  // Timer
  const mins = Math.floor(game.timeLeft / 60);
  const secs = Math.floor(game.timeLeft % 60);
  const timerEl = document.getElementById('hud-timer');
  timerEl.textContent = mins + ':' + secs.toString().padStart(2, '0');
  timerEl.style.color = game.timeLeft <= 10 ? '#ff4757' : '#ffec47';

  // Score
  document.getElementById('hud-score').textContent = 'Score: ' + game.score;
  document.getElementById('hud-highscore').textContent = 'Best: ' + highScore;
}

// ---- Game Flow ----
function initGame() {
  game = {
    state: 'playing',
    player: createPlayer(),
    enemies: [],
    bullets: [],
    pickups: [],
    particles: [],
    floatingTexts: [],
    boss: null,
    bossDefeated: false,
    score: 0,
    timeLeft: GAME_DURATION,
    spawnTimer: 0,
    eggTimer: 0,
    lastTime: 0,
    bgElements: null,
    platforms: [
      { x: 150, y: GROUND_Y - 80, w: 100, h: 12 },
      { x: 400, y: GROUND_Y - 120, w: 120, h: 12 },
      { x: 620, y: GROUND_Y - 70, w: 100, h: 12 },
    ],
  };

  initBackground();
}

function startGame() {
  initGame();
  startScreen.classList.add('hidden');
  gameoverScreen.classList.add('hidden');
  hud.classList.remove('hidden');
  if (isMobile) mobileControls.classList.remove('hidden');
  keys = {};
  game.lastTime = performance.now();
  requestAnimationFrame(gameLoop);
}

function endGame(survived) {
  game.state = 'gameover';

  if (survived) {
    game.score += Math.floor(game.timeLeft * 10) + 500;
  }

  const isNewHigh = game.score > highScore;
  if (isNewHigh) {
    highScore = game.score;
    localStorage.setItem('easterCommandoHS', highScore);
  }

  hud.classList.add('hidden');
  mobileControls.classList.add('hidden');

  document.getElementById('gameover-title').textContent = survived ? "TIME'S UP!" : 'GAME OVER';

  const scoreDisplay = document.getElementById('final-score-display');
  scoreDisplay.textContent = '';
  const scoreLine = document.createElement('div');
  scoreLine.textContent = 'Final Score: ' + game.score;
  scoreLine.style.fontWeight = 'bold';
  const highLine = document.createElement('div');
  highLine.textContent = 'High Score: ' + highScore;
  highLine.style.marginTop = '5px';
  scoreDisplay.appendChild(scoreLine);
  scoreDisplay.appendChild(highLine);

  const newHsEl = document.getElementById('new-highscore');
  if (isNewHigh && game.score > 0) {
    newHsEl.classList.remove('hidden');
  } else {
    newHsEl.classList.add('hidden');
  }

  gameoverScreen.classList.remove('hidden');
  updateStartHighscore();
}

function gameLoop(timestamp) {
  if (game.state !== 'playing') return;

  const dt = Math.min((timestamp - game.lastTime) / 1000, 0.05);
  game.lastTime = timestamp;

  // Timer
  game.timeLeft -= dt;
  if (game.timeLeft <= 0) {
    game.timeLeft = 0;
    endGame(true);
    return;
  }

  // Update
  updatePlayer(dt);
  updateEnemies(dt);
  updateBoss(dt);
  updateBullets(dt);
  updatePickups(dt);
  checkBulletCollisions();
  updateSpawning(dt);
  updateParticles(dt);
  updateHUD();

  // Draw
  drawBackground();
  drawPickups();
  drawBullets();
  for (const e of game.enemies) drawEnemy(e);
  drawBoss();
  drawPlayer();
  drawParticles();

  requestAnimationFrame(gameLoop);
}

// ---- Event Listeners ----
document.getElementById('start-btn').addEventListener('click', startGame);
document.getElementById('restart-btn').addEventListener('click', startGame);

document.addEventListener('keydown', e => {
  if (e.code === 'Enter' || e.code === 'Space') {
    if (!startScreen.classList.contains('hidden')) {
      e.preventDefault();
      startGame();
    } else if (!gameoverScreen.classList.contains('hidden')) {
      e.preventDefault();
      startGame();
    }
  }
});
