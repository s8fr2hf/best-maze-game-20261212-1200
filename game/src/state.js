// The rules of Lanternwick, with no drawing in sight. A run is a descent
// through endless procedurally-carved levels: find the sun key, gather
// embers to keep the lantern fed, spend bronze keys on vault doors, dodge
// patrolling sentinels and spike traps, and leave through the sun gate
// before your hearts or your nerve run out. Everything the player does is
// timed and counted — the HUD and the clear screen read it straight off
// this state. Side effects (sound, sparks) leave as events for main.js.

import { DIFFICULTIES, SCORE, levelShape, parTime } from './config.js';
import { createRng } from './rng.js';
import {
  DIRS, bfsField, carveMaze, cellIndex, findPath, furnishMaze,
  openTowards, randomPatrolCell,
} from './maze.js';

export const SCREEN_TITLE = 'title';
export const SCREEN_PLAY = 'play';
export const SCREEN_PAUSE = 'pause';
export const SCREEN_HELP = 'help';
export const SCREEN_CLEAR = 'clear';
export const SCREEN_OVER = 'over';

const PLAYER_SPEED = 6.4; // cells per second
const TRAP_PERIOD = 2.4;
const TRAP_UP_FROM = 0.55;
const TRAP_UP_TO = 1.45;

export function createGame(seed, difficultyIndex) {
  const game = {
    seed,
    difficultyIndex,
    difficulty: DIFFICULTIES[difficultyIndex],
    screen: SCREEN_TITLE,
    helpReturn: SCREEN_TITLE,
    clock: 0,
    level: 1,
    score: 0,
    runTime: 0,
    runMoves: 0,
    runEmbers: 0,
    events: [],
    message: null,
    shake: 0,
    flash: 0,
    clearStats: null,
  };
  startLevel(game, 1);
  return game;
}

/** Fresh descent: score and totals reset, level 1 dealt from the seed. */
export function newRun(game) {
  game.score = 0;
  game.runTime = 0;
  game.runMoves = 0;
  game.runEmbers = 0;
  game.clearStats = null;
  startLevel(game, 1);
  game.screen = SCREEN_PLAY;
  say(game, 'Find the Sun Key. Embers feed your lantern.');
}

/** Deal one level. The maze depends only on (seed, level), never on play. */
export function startLevel(game, level) {
  game.level = level;
  const shape = levelShape(level);
  const rng = createRng((game.seed ^ Math.imul(level, 0x9e3779b1)) >>> 0);
  const maze = carveMaze(rng, shape.cols, shape.rows, shape.braid);
  const furnishing = furnishMaze(rng, maze, shape);
  game.maze = maze;
  game.shape = shape;
  game.start = furnishing.start;
  game.exit = furnishing.exit;
  game.sunKey = { ...furnishing.sunKey, taken: false };
  game.doors = furnishing.doors;
  game.bronzeKeys = furnishing.bronzeKeys;
  game.traps = furnishing.traps;
  game.embers = new Set(furnishing.embers);
  game.embersTotal = game.embers.size;
  game.embersGot = 0;
  game.hasSunKey = false;
  game.bronzeHeld = 0;
  game.hearts = game.difficulty.hearts;
  game.maxHearts = game.difficulty.hearts;
  game.oil = 100;
  game.time = 0;
  game.moves = 0;
  game.hurtThisLevel = 0;
  game.invuln = 0;
  game.lockedAt = -10;
  game.explored = new Uint8Array(maze.cols * maze.rows);
  game.exploredCount = 0;
  game.player = {
    cx: furnishing.start.x,
    cy: furnishing.start.y,
    px: furnishing.start.x,
    py: furnishing.start.y,
    facing: 1,
    step: null, // { fromX, fromY, toX, toY, t, dur }
    path: [],
    walkPhase: 0,
  };
  const sentinelCount = shape.sentinels + (level > 1 ? game.difficulty.sentinelBonus : 0);
  game.sentinels = furnishing.sentinels.slice(0, Math.max(0, sentinelCount)).map((roost) => ({
    cx: roost.x,
    cy: roost.y,
    px: roost.x,
    py: roost.y,
    roost,
    path: [],
    repathIn: 0,
    stun: 0,
    chasing: false,
    warned: false,
  }));
  game.patrolRng = createRng((game.seed ^ Math.imul(level, 0x85ebca6b)) >>> 0);
  markExplored(game);
}

/** Cells a closed bronze door currently blocks, for pathfinding. */
export function closedDoorCells(game) {
  const blocked = new Set();
  for (const door of game.doors) {
    if (!door.open) blocked.add(cellIndex(game.maze, door.x, door.y));
  }
  return blocked;
}

/** Show a line in the objective strip for a few seconds. */
export function say(game, text, seconds = 4) {
  game.message = { text, until: game.clock + seconds };
}

/** Queue a click-to-walk route (array of cells, next step first). */
export function queuePath(game, cells) {
  game.player.path = cells.slice();
}

/** Route the player to a cell by the shortest open way. True if routed. */
export function routeTo(game, tx, ty) {
  const blocked = game.bronzeHeld > 0 ? null : closedDoorCells(game);
  const path = findPath(game.maze, game.player.cx, game.player.cy, tx, ty, blocked);
  if (!path || path.length === 0) return false;
  queuePath(game, path);
  return true;
}

function doorAt(game, x, y) {
  return game.doors.find((d) => d.x === x && d.y === y) || null;
}

/** Begin one cell-step in direction d if the way is open. */
function beginStep(game, d) {
  const player = game.player;
  if (!openTowards(game.maze, player.cx, player.cy, d)) {
    game.events.push({ type: 'bump' });
    player.path = [];
    return false;
  }
  const nx = player.cx + DIRS[d].dx;
  const ny = player.cy + DIRS[d].dy;
  const door = doorAt(game, nx, ny);
  if (door && !door.open) {
    if (game.bronzeHeld > 0) {
      game.bronzeHeld -= 1;
      door.open = true;
      game.score += SCORE.door;
      game.events.push({ type: 'door', x: nx + 0.5, y: ny + 0.5 });
      say(game, 'The bronze door grinds open.');
    } else {
      game.events.push({ type: 'locked' });
      say(game, 'A bronze door. It wants a bronze key.');
      player.path = [];
      return false;
    }
  }
  player.facing = d;
  player.step = {
    fromX: player.cx, fromY: player.cy, toX: nx, toY: ny, t: 0, dur: 1 / PLAYER_SPEED,
  };
  player.cx = nx;
  player.cy = ny;
  game.moves += 1;
  game.runMoves += 1;
  game.events.push({ type: 'step' });
  return true;
}

/** Everything that happens on arriving in the player's current cell. */
function arrive(game) {
  const { cx, cy } = game.player;
  const index = cellIndex(game.maze, cx, cy);
  if (game.embers.has(index)) {
    game.embers.delete(index);
    game.embersGot += 1;
    game.runEmbers += 1;
    game.score += SCORE.ember;
    game.oil = Math.min(100, game.oil + 5);
    game.events.push({ type: 'ember', x: cx + 0.5, y: cy + 0.5 });
  }
  for (const key of game.bronzeKeys) {
    if (!key.taken && key.x === cx && key.y === cy) {
      key.taken = true;
      game.bronzeHeld += 1;
      game.score += SCORE.bronzeKey;
      game.events.push({ type: 'bronzeKey', x: cx + 0.5, y: cy + 0.5 });
      say(game, 'Bronze key taken. Vault doors will open now.');
    }
  }
  if (!game.sunKey.taken && game.sunKey.x === cx && game.sunKey.y === cy) {
    game.sunKey.taken = true;
    game.hasSunKey = true;
    game.score += SCORE.sunKey;
    game.events.push({ type: 'sunKey', x: cx + 0.5, y: cy + 0.5 });
    say(game, 'The Sun Key! The exit gate will open — follow the gold arrow.', 5);
  }
  if (cx === game.exit.x && cy === game.exit.y) {
    if (game.hasSunKey) {
      clearLevel(game);
    } else if (game.clock - game.lockedAt > 2) {
      game.lockedAt = game.clock;
      game.events.push({ type: 'locked' });
      say(game, 'Sealed. The Sun Gate needs the Sun Key first.');
    }
  }
  markExplored(game);
}

/** Light spills along corridors: mark every cell the lantern can reach. */
function markExplored(game) {
  const depth = Math.ceil(game.difficulty.lightCells) + 1;
  const blocked = closedDoorCells(game);
  const { dist } = bfsField(game.maze, game.player.cx, game.player.cy, blocked);
  for (let i = 0; i < dist.length; i += 1) {
    if (dist[i] >= 0 && dist[i] <= depth && !game.explored[i]) {
      game.explored[i] = 1;
      game.exploredCount += 1;
      if (game.screen === SCREEN_PLAY) game.score += SCORE.exploredCell;
    }
  }
}

function hurt(game, source) {
  if (game.invuln > 0 || game.screen !== SCREEN_PLAY) return;
  game.hearts -= 1;
  game.hurtThisLevel += 1;
  game.invuln = 2;
  game.shake = 0.45;
  game.flash = 0.55;
  game.events.push({ type: 'hurt', x: game.player.px + 0.5, y: game.player.py + 0.5 });
  if (source) {
    source.cx = source.roost.x;
    source.cy = source.roost.y;
    source.px = source.roost.x;
    source.py = source.roost.y;
    source.path = [];
    source.stun = 3;
    source.chasing = false;
  }
  if (game.hearts <= 0) {
    game.screen = SCREEN_OVER;
    game.events.push({ type: 'gameOver' });
  } else {
    say(game, source ? 'A sentinel catches you! It recoils to its roost.' : 'Spikes! Watch for the rattle before they rise.');
  }
}

/** Trap phase at the current clock: 'down', 'rattling' or 'up'. */
export function trapPhase(game, trap) {
  const t = (game.clock + trap.phase) % TRAP_PERIOD;
  if (t >= TRAP_UP_FROM && t < TRAP_UP_TO) return 'up';
  if (t >= TRAP_UP_FROM - 0.45 && t < TRAP_UP_FROM) return 'rattling';
  return 'down';
}

function clearLevel(game) {
  const par = parTime(game.maze.cols, game.maze.rows);
  const exploredPct = Math.round((game.exploredCount / (game.maze.cols * game.maze.rows)) * 100);
  const timeBonus = Math.max(0, Math.round(par - game.time)) * SCORE.secondUnderPar;
  const heartBonus = game.hearts * SCORE.heartKept;
  const bonus = SCORE.levelClear + timeBonus + heartBonus;
  game.score += bonus;
  let stars = 1;
  if (game.time <= par) stars += 1;
  if (game.embersTotal > 0 && game.embersGot / game.embersTotal >= 0.55) stars += 1;
  game.clearStats = {
    level: game.level,
    time: game.time,
    par,
    moves: game.moves,
    embersGot: game.embersGot,
    embersTotal: game.embersTotal,
    exploredPct,
    hearts: game.hearts,
    timeBonus,
    heartBonus,
    bonus,
    stars,
    score: game.score,
  };
  game.screen = SCREEN_CLEAR;
  game.events.push({ type: 'levelClear', x: game.exit.x + 0.5, y: game.exit.y + 0.5 });
}

function updateSentinel(game, sentinel, dt) {
  if (sentinel.stun > 0) {
    sentinel.stun -= dt;
    return;
  }
  sentinel.repathIn -= dt;
  const blocked = closedDoorCells(game);
  if (sentinel.repathIn <= 0) {
    sentinel.repathIn = 0.45;
    const toPlayer = findPath(game.maze, sentinel.cx, sentinel.cy, game.player.cx, game.player.cy, blocked);
    const wasChasing = sentinel.chasing;
    sentinel.chasing = toPlayer !== null && toPlayer.length <= 5 && toPlayer.length > 0;
    if (sentinel.chasing) {
      sentinel.path = toPlayer;
      if (!wasChasing && !sentinel.warned) {
        sentinel.warned = true;
        game.events.push({ type: 'sentinelNear' });
        say(game, 'A sentinel has your scent — break its line or outrun it!', 2.6);
      }
    } else if (sentinel.path.length === 0) {
      sentinel.warned = false;
      const target = randomPatrolCell(game.patrolRng, game.maze, sentinel.cx, sentinel.cy, blocked, 6);
      sentinel.path = findPath(game.maze, sentinel.cx, sentinel.cy, target.x, target.y, blocked) || [];
    }
  }
  // Glide along the path, cell centre to cell centre.
  let budget = game.difficulty.sentinelSpeed * (sentinel.chasing ? 1.12 : 0.82) * dt;
  while (budget > 0 && sentinel.path.length > 0) {
    const next = sentinel.path[0];
    const dx = next.x - sentinel.px;
    const dy = next.y - sentinel.py;
    const dist = Math.hypot(dx, dy);
    if (dist <= budget) {
      sentinel.px = next.x;
      sentinel.py = next.y;
      sentinel.cx = next.x;
      sentinel.cy = next.y;
      sentinel.path.shift();
      budget -= dist;
    } else {
      sentinel.px += (dx / dist) * budget;
      sentinel.py += (dy / dist) * budget;
      budget = 0;
    }
  }
  const dx = game.player.px - sentinel.px;
  const dy = game.player.py - sentinel.py;
  if (dx * dx + dy * dy < 0.2) hurt(game, sentinel);
}

/**
 * Advance the world. `heldDir` is the direction key currently held
 * (0..3) or -1; a queued click-path takes over when no key is held.
 */
export function update(game, dt, heldDir) {
  game.clock += dt;
  game.shake = Math.max(0, game.shake - dt * 1.6);
  game.flash = Math.max(0, game.flash - dt * 1.4);
  if (game.screen !== SCREEN_PLAY) return;
  game.time += dt;
  game.runTime += dt;
  game.invuln = Math.max(0, game.invuln - dt);
  game.oil = Math.max(0, game.oil - game.difficulty.oilPerSecond * dt);
  if (game.oil === 0 && game.clock - (game.oilWarnedAt || -99) > 12) {
    game.oilWarnedAt = game.clock;
    say(game, 'Your lantern is starving — gather embers to feed it!');
  }

  const player = game.player;
  let remaining = dt;
  let guard = 0;
  while (remaining > 0 && guard < 8) {
    guard += 1;
    if (!player.step) {
      let started = false;
      if (heldDir >= 0) {
        player.path = [];
        started = beginStep(game, heldDir);
      } else if (player.path.length > 0) {
        const next = player.path[0];
        const d = DIRS.findIndex((dir) => player.cx + dir.dx === next.x && player.cy + dir.dy === next.y);
        if (d === -1) {
          player.path = [];
        } else if (beginStep(game, d)) {
          player.path.shift();
          started = true;
        }
      }
      if (!started) break;
    }
    const step = player.step;
    const advance = Math.min(remaining, step.dur - step.t);
    step.t += advance;
    remaining -= advance;
    const k = step.t / step.dur;
    player.px = step.fromX + (step.toX - step.fromX) * k;
    player.py = step.fromY + (step.toY - step.fromY) * k;
    player.walkPhase += advance * 9;
    if (step.t >= step.dur) {
      player.px = step.toX;
      player.py = step.toY;
      player.step = null;
      arrive(game);
      if (game.screen !== SCREEN_PLAY) return;
    }
  }

  for (const trap of game.traps) {
    if (trap.x === player.cx && trap.y === player.cy && trapPhase(game, trap) === 'up') {
      hurt(game, null);
      break;
    }
  }
  for (const sentinel of game.sentinels) {
    updateSentinel(game, sentinel, dt);
    if (game.screen !== SCREEN_PLAY) return;
  }
}

/** Explored share of the maze, 0..100, for HUD and clear stats. */
export function exploredPercent(game) {
  return Math.round((game.exploredCount / (game.maze.cols * game.maze.rows)) * 100);
}

/** Current lantern radius in cells, shrinking as the oil runs dry. */
export function lightRadius(game) {
  const base = game.difficulty.lightCells;
  if (game.oil >= 25) return base;
  return base * (0.52 + 0.48 * (game.oil / 25));
}

/** Format seconds as m:ss.t — the run clock the brief asks to see. */
export function formatTime(seconds) {
  const m = Math.floor(seconds / 60);
  const s = seconds - m * 60;
  return `${m}:${s < 10 ? '0' : ''}${s.toFixed(1)}`;
}
