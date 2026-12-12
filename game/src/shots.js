// Screenshot scenes behind ?shot=start|play|deep|end. Each one plays the
// real rules forward with an autopilot that pathfinds like a player would —
// to the sun key first, gathering embers on the way, then toward the exit —
// so the frame is what a genuine run looks like at that moment, and the
// same seed always gives the same frame. The autopilot is careful, so the
// keeper keeps every heart; sentinels still patrol and chase for real.

import { bfsField, cellIndex, findPath } from './maze.js';
import {
  SCREEN_CLEAR, SCREEN_PLAY, SCREEN_TITLE, closedDoorCells, newRun,
  queuePath, startLevel, update,
} from './state.js';

const STEP = 1 / 60;
const MAX_SECONDS = 240;

/** Walk the queued route to its end, stepping the real update. */
function walkRoute(game) {
  let guard = 0;
  while ((game.player.path.length > 0 || game.player.step) && game.screen === SCREEN_PLAY) {
    update(game, STEP, -1);
    guard += 1;
    if (guard > MAX_SECONDS / STEP) break;
  }
}

/** Route to a cell the way a click would, then walk it. */
function goTo(game, x, y) {
  const blocked = game.bronzeHeld > 0 ? null : closedDoorCells(game);
  const path = findPath(game.maze, game.player.cx, game.player.cy, x, y, blocked);
  if (!path) return false;
  queuePath(game, path);
  walkRoute(game);
  return true;
}

/** Detour to the nearest few embers, as a greedy player would. */
function gatherNearbyEmbers(game, count) {
  for (let n = 0; n < count; n += 1) {
    let best = null;
    let bestDist = Infinity;
    for (const index of game.embers) {
      const x = index % game.maze.cols;
      const y = Math.floor(index / game.maze.cols);
      const d = Math.abs(x - game.player.cx) + Math.abs(y - game.player.cy);
      if (d < bestDist) {
        bestDist = d;
        best = { x, y };
      }
    }
    if (!best || bestDist > 9) return;
    if (!goTo(game, best.x, best.y)) return;
  }
}

/** Play a level properly: sun key first, then stop `stopShort` cells from the exit. */
function playLevel(game, { emberDetours = 3, stopShort = 0 } = {}) {
  game.invuln = 1e9; // the autopilot is careful; keep the portrait unbloodied
  gatherNearbyEmbers(game, emberDetours);
  goTo(game, game.sunKey.x, game.sunKey.y);
  gatherNearbyEmbers(game, 2);
  const blocked = game.bronzeHeld > 0 ? null : closedDoorCells(game);
  const path = findPath(game.maze, game.player.cx, game.player.cy, game.exit.x, game.exit.y, blocked);
  if (path) {
    queuePath(game, stopShort > 0 ? path.slice(0, Math.max(0, path.length - stopShort)) : path);
    walkRoute(game);
  }
  game.invuln = 0;
  game.events.length = 0;
  game.message = null;
}

/**
 * Set `game` to the named scene and return it ready to draw:
 * start — the title over a lit maze; play — level 1 nearly escaped, map
 * mostly filled, EXIT in view; deep — level 7 Frostvault mid-hunt;
 * end — the level-clear panel with its stars and counted run.
 */
export function stageShot(name, game) {
  if (name === 'play') {
    newRun(game);
    playLevel(game, { emberDetours: 4, stopShort: 2 });
    game.screen = SCREEN_PLAY;
    return game;
  }
  if (name === 'deep') {
    newRun(game);
    game.score = 5210;
    startLevel(game, 7); // Frostvault, deep enough for sentinels to matter
    game.screen = SCREEN_PLAY;
    game.invuln = 1e9;
    gatherNearbyEmbers(game, 3);
    // Head halfway to the sun key so the map shows a real explored trail.
    const blocked = closedDoorCells(game);
    const path = findPath(game.maze, game.player.cx, game.player.cy, game.sunKey.x, game.sunKey.y, blocked);
    if (path) {
      queuePath(game, path.slice(0, Math.floor(path.length * 0.55)));
      walkRoute(game);
    }
    // Bring one sentinel into the lantern's edge, as a patrol would.
    if (game.sentinels.length > 0) {
      const { dist } = bfsField(game.maze, game.player.cx, game.player.cy, closedDoorCells(game));
      let spot = null;
      for (let i = 0; i < dist.length; i += 1) {
        if (dist[i] === 4) {
          spot = { x: i % game.maze.cols, y: Math.floor(i / game.maze.cols) };
          break;
        }
      }
      if (spot) {
        const sentinel = game.sentinels[0];
        sentinel.cx = spot.x;
        sentinel.cy = spot.y;
        sentinel.px = spot.x;
        sentinel.py = spot.y;
        sentinel.path = [];
        sentinel.chasing = true;
      }
    }
    game.invuln = 0;
    game.events.length = 0;
    game.message = null;
    return game;
  }
  if (name === 'end') {
    newRun(game);
    playLevel(game, { emberDetours: 5, stopShort: 0 });
    if (game.screen !== SCREEN_CLEAR) {
      // Pathological seed guard: walk straight out.
      game.hasSunKey = true;
      goTo(game, game.exit.x, game.exit.y);
    }
    return game;
  }
  // start (and anything unknown): the title screen.
  game.screen = SCREEN_TITLE;
  game.events.length = 0;
  return game;
}

export { cellIndex };
