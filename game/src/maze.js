// Maze construction and route-finding. A maze is a grid of cells; each cell
// carries a wall bitmask (N=1, E=2, S=4, W=8). Generation is a recursive
// backtracker, then a "braid" pass knocks through some dead ends so routes
// loop and a wrong turn is a detour rather than a dead stop. Placement of
// the sun key, bronze doors, traps and sentinels is checked against BFS
// distances so every level is provably solvable: the key and the exit are
// always reachable without opening a single bronze door.

import { pick, randInt, shuffle } from './rng.js';

export const DIR_N = 0;
export const DIR_E = 1;
export const DIR_S = 2;
export const DIR_W = 3;
export const DIRS = [
  { dx: 0, dy: -1, bit: 1, opposite: 4 },
  { dx: 1, dy: 0, bit: 2, opposite: 8 },
  { dx: 0, dy: 1, bit: 4, opposite: 1 },
  { dx: -1, dy: 0, bit: 8, opposite: 2 },
];

export function cellIndex(maze, x, y) {
  return y * maze.cols + x;
}

export function inBounds(maze, x, y) {
  return x >= 0 && y >= 0 && x < maze.cols && y < maze.rows;
}

/** True when no wall stands between (x, y) and its neighbour in direction d. */
export function openTowards(maze, x, y, d) {
  return (maze.walls[cellIndex(maze, x, y)] & DIRS[d].bit) === 0;
}

/** Carve a perfect maze, then braid it. Returns { cols, rows, walls }. */
export function carveMaze(rng, cols, rows, braid) {
  const walls = new Uint8Array(cols * rows).fill(15);
  const visited = new Uint8Array(cols * rows);
  const maze = { cols, rows, walls };
  const stack = [{ x: 0, y: 0 }];
  visited[0] = 1;
  while (stack.length > 0) {
    const top = stack[stack.length - 1];
    const options = [];
    for (let d = 0; d < 4; d += 1) {
      const nx = top.x + DIRS[d].dx;
      const ny = top.y + DIRS[d].dy;
      if (inBounds(maze, nx, ny) && !visited[cellIndex(maze, nx, ny)]) options.push(d);
    }
    if (options.length === 0) {
      stack.pop();
      continue;
    }
    const d = pick(rng, options);
    const nx = top.x + DIRS[d].dx;
    const ny = top.y + DIRS[d].dy;
    walls[cellIndex(maze, top.x, top.y)] &= ~DIRS[d].bit;
    walls[cellIndex(maze, nx, ny)] &= ~DIRS[d].opposite;
    visited[cellIndex(maze, nx, ny)] = 1;
    stack.push({ x: nx, y: ny });
  }
  // Braid: open a second mouth on a share of dead ends, making loops.
  for (let y = 0; y < rows; y += 1) {
    for (let x = 0; x < cols; x += 1) {
      const w = walls[cellIndex(maze, x, y)];
      const openings = 4 - [1, 2, 4, 8].filter((bit) => (w & bit) !== 0).length;
      if (openings !== 1 || rng() > braid) continue;
      const closed = [];
      for (let d = 0; d < 4; d += 1) {
        const nx = x + DIRS[d].dx;
        const ny = y + DIRS[d].dy;
        if (inBounds(maze, nx, ny) && (w & DIRS[d].bit) !== 0) closed.push(d);
      }
      if (closed.length === 0) continue;
      const d = pick(rng, closed);
      walls[cellIndex(maze, x, y)] &= ~DIRS[d].bit;
      walls[cellIndex(maze, x + DIRS[d].dx, y + DIRS[d].dy)] &= ~DIRS[d].opposite;
    }
  }
  return maze;
}

/**
 * Breadth-first distances from (sx, sy). `blocked` is an optional Set of
 * cell indices treated as impassable (closed bronze doors). Unreached cells
 * keep distance -1. Also returns parent links for path reconstruction.
 */
export function bfsField(maze, sx, sy, blocked) {
  const dist = new Int32Array(maze.cols * maze.rows).fill(-1);
  const parent = new Int32Array(maze.cols * maze.rows).fill(-1);
  const queue = [cellIndex(maze, sx, sy)];
  dist[queue[0]] = 0;
  for (let head = 0; head < queue.length; head += 1) {
    const cur = queue[head];
    const cx = cur % maze.cols;
    const cy = Math.floor(cur / maze.cols);
    for (let d = 0; d < 4; d += 1) {
      if (!openTowards(maze, cx, cy, d)) continue;
      const nx = cx + DIRS[d].dx;
      const ny = cy + DIRS[d].dy;
      if (!inBounds(maze, nx, ny)) continue;
      const ni = cellIndex(maze, nx, ny);
      if (dist[ni] !== -1) continue;
      if (blocked && blocked.has(ni)) continue;
      dist[ni] = dist[cur] + 1;
      parent[ni] = cur;
      queue.push(ni);
    }
  }
  return { dist, parent };
}

/** Shortest cell path from (sx, sy) to (tx, ty), start excluded, or null. */
export function findPath(maze, sx, sy, tx, ty, blocked) {
  if (sx === tx && sy === ty) return [];
  const { dist, parent } = bfsField(maze, sx, sy, blocked);
  const target = cellIndex(maze, tx, ty);
  if (dist[target] === -1) return null;
  const path = [];
  let cur = target;
  while (cur !== cellIndex(maze, sx, sy)) {
    path.push({ x: cur % maze.cols, y: Math.floor(cur / maze.cols) });
    cur = parent[cur];
  }
  path.reverse();
  return path;
}

/** Cells sorted far-to-near by BFS distance from a point, ties shuffled. */
function farCells(rng, maze, dist, minDist) {
  const cells = [];
  for (let i = 0; i < dist.length; i += 1) {
    if (dist[i] >= minDist) cells.push({ x: i % maze.cols, y: Math.floor(i / maze.cols), dist: dist[i] });
  }
  shuffle(rng, cells);
  cells.sort((a, b) => b.dist - a.dist);
  return cells;
}

/**
 * Furnish a carved maze for one level: start corner, exit in the far reach,
 * the sun key far from both, bronze doors guarding ember vaults (never on
 * the only route to key or exit), bronze keys in the open, spike traps on
 * tempting floor, sentinel roosts, and embers scattered with a bias to
 * dead ends so exploring pays.
 */
export function furnishMaze(rng, maze, shape) {
  const start = { x: 0, y: maze.rows - 1 };
  const fromStart = bfsField(maze, start.x, start.y, null);
  const far = farCells(rng, maze, fromStart.dist, Math.floor((maze.cols + maze.rows) * 0.55));
  const exit = far[0] || { x: maze.cols - 1, y: 0 };

  // Sun key: far from the start and not beside the exit, so the route bends.
  const fromExit = bfsField(maze, exit.x, exit.y, null);
  let sunKey = null;
  let bestKeyScore = -1;
  for (let i = 0; i < fromStart.dist.length; i += 1) {
    const dStart = fromStart.dist[i];
    const dExit = fromExit.dist[i];
    if (dStart < 6 || dExit < 5) continue;
    const score = Math.min(dStart, dExit) + rng() * 4;
    if (score > bestKeyScore) {
      bestKeyScore = score;
      sunKey = { x: i % maze.cols, y: Math.floor(i / maze.cols) };
    }
  }
  if (!sunKey) sunKey = { x: maze.cols - 1, y: maze.rows - 1 };

  const taken = new Set([
    cellIndex(maze, start.x, start.y),
    cellIndex(maze, exit.x, exit.y),
    cellIndex(maze, sunKey.x, sunKey.y),
  ]);

  // Bronze doors: a door cell may only be chosen if key and exit stay
  // reachable with every chosen door shut. The vault behind it is whatever
  // becomes unreachable; we stock those cells with extra embers.
  const doors = [];
  const doorCells = new Set();
  const doorCandidates = farCells(rng, maze, fromStart.dist, 5)
    .filter((c) => !taken.has(cellIndex(maze, c.x, c.y)));
  for (const cand of doorCandidates) {
    if (doors.length >= shape.bronzeDoors) break;
    const trial = new Set(doorCells);
    trial.add(cellIndex(maze, cand.x, cand.y));
    const field = bfsField(maze, start.x, start.y, trial);
    if (field.dist[cellIndex(maze, exit.x, exit.y)] === -1) continue;
    if (field.dist[cellIndex(maze, sunKey.x, sunKey.y)] === -1) continue;
    let vault = 0;
    for (let i = 0; i < field.dist.length; i += 1) if (field.dist[i] === -1 && !trial.has(i)) vault += 1;
    if (vault < 2 || vault > maze.cols * maze.rows * 0.3) continue;
    doors.push({ x: cand.x, y: cand.y, open: false });
    doorCells.add(cellIndex(maze, cand.x, cand.y));
    taken.add(cellIndex(maze, cand.x, cand.y));
  }

  // Bronze keys and traps live in the always-reachable part of the maze.
  const openField = bfsField(maze, start.x, start.y, doorCells);
  const reachable = [];
  for (let i = 0; i < openField.dist.length; i += 1) {
    if (openField.dist[i] >= 4 && !taken.has(i)) {
      reachable.push({ x: i % maze.cols, y: Math.floor(i / maze.cols) });
    }
  }
  shuffle(rng, reachable);
  const bronzeKeys = [];
  for (const cell of reachable) {
    if (bronzeKeys.length >= doors.length) break;
    bronzeKeys.push({ x: cell.x, y: cell.y, taken: false });
    taken.add(cellIndex(maze, cell.x, cell.y));
  }
  const traps = [];
  for (const cell of reachable) {
    if (traps.length >= shape.traps) break;
    if (taken.has(cellIndex(maze, cell.x, cell.y))) continue;
    if (openField.dist[cellIndex(maze, cell.x, cell.y)] < 6) continue;
    traps.push({ x: cell.x, y: cell.y, phase: rng() * 2.4 });
    taken.add(cellIndex(maze, cell.x, cell.y));
  }

  // Sentinel roosts: far from the start so the first steps are safe.
  const roosts = farCells(rng, maze, fromStart.dist, Math.floor((maze.cols + maze.rows) * 0.4))
    .filter((c) => !taken.has(cellIndex(maze, c.x, c.y)) && !doorCells.has(cellIndex(maze, c.x, c.y)));
  const sentinels = [];
  for (const cell of roosts) {
    if (sentinels.length >= shape.sentinels) break;
    if (sentinels.some((s) => Math.abs(s.x - cell.x) + Math.abs(s.y - cell.y) < 6)) continue;
    sentinels.push({ x: cell.x, y: cell.y });
  }

  // Embers: everywhere a little, dead ends and vaults a lot.
  const embers = new Set();
  for (let y = 0; y < maze.rows; y += 1) {
    for (let x = 0; x < maze.cols; x += 1) {
      const i = cellIndex(maze, x, y);
      if (taken.has(i) || doorCells.has(i)) continue;
      const w = maze.walls[i];
      const openings = 4 - [1, 2, 4, 8].filter((bit) => (w & bit) !== 0).length;
      let chance = shape.emberDensity;
      if (openings === 1) chance = 0.6;
      if (openField.dist[i] === -1) chance = 0.8; // inside a bronze vault
      if (rng() < chance) embers.add(i);
    }
  }

  return { start, exit, sunKey, doors, bronzeKeys, traps, sentinels, embers };
}

/** A random reachable cell at least `minDist` steps away, for patrols. */
export function randomPatrolCell(rng, maze, fromX, fromY, blocked, minDist) {
  const { dist } = bfsField(maze, fromX, fromY, blocked);
  const options = [];
  for (let i = 0; i < dist.length; i += 1) {
    if (dist[i] >= minDist && dist[i] <= minDist + 10) {
      options.push({ x: i % maze.cols, y: Math.floor(i / maze.cols) });
    }
  }
  if (options.length === 0) return { x: fromX, y: fromY };
  return options[randInt(rng, options.length)];
}
