// Lanternwick — every tuning knob in one place: board geometry, the four
// depth themes the maze cycles through, difficulty settings, and how a level
// grows as the descent deepens.

export const CELL = 46; // pixels per maze cell in the main view
export const SIDEBAR = 304; // width of the map-and-stats panel on the right
export const TOPBAR = 54; // height of the objective strip over the maze
export const BEST_KEY = 'lanternwick-best-score';

/** The four places the descent passes through, cycled by level. */
export const THEMES = [
  {
    name: 'Mossgate Halls',
    floorA: '#38503f', floorB: '#30463a', floorLine: '#22332b',
    wall: '#6d8772', wallTop: '#93b18f', wallSide: '#42564a', speck: '#8fae7a',
    glow: '#ffd98a', accent: '#9fd67a', bg: '#101a15',
  },
  {
    name: 'Emberdeep',
    floorA: '#4c3a30', floorB: '#43322a', floorLine: '#2e221d',
    wall: '#8c6a54', wallTop: '#b08c68', wallSide: '#5a4134', speck: '#c98a4b',
    glow: '#ffb35c', accent: '#ff9a4d', bg: '#1a120e',
  },
  {
    name: 'Frostvault',
    floorA: '#34445c', floorB: '#2d3a4e', floorLine: '#1e2836',
    wall: '#6d86ab', wallTop: '#98b8d6', wallSide: '#44576e', speck: '#bfe0f2',
    glow: '#ffe9a8', accent: '#8fd0f0', bg: '#0e141f',
  },
  {
    name: 'Violet Crypt',
    floorA: '#443a5c', floorB: '#3b3152', floorLine: '#282036',
    wall: '#7d6ba3', wallTop: '#a58cc6', wallSide: '#4e4166', speck: '#c4a8e8',
    glow: '#ffd98a', accent: '#c49af0', bg: '#140f1f',
  },
];

/** Difficulty: lantern reach, how dark the dark is, oil burn, sentinel pace. */
export const DIFFICULTIES = [
  {
    id: 'wanderer', label: 'Wanderer', blurb: 'A wide, kind light.',
    lightCells: 4.8, darkness: 0.7, oilPerSecond: 0.55,
    sentinelSpeed: 1.55, sentinelBonus: 0, hearts: 4,
  },
  {
    id: 'delver', label: 'Delver', blurb: 'The intended descent.',
    lightCells: 4.3, darkness: 0.8, oilPerSecond: 0.85,
    sentinelSpeed: 1.95, sentinelBonus: 1, hearts: 3,
  },
  {
    id: 'nightmare', label: 'Nightmare', blurb: 'A candle among teeth.',
    lightCells: 3.5, darkness: 0.9, oilPerSecond: 1.25,
    sentinelSpeed: 2.4, sentinelBonus: 2, hearts: 3,
  },
];

/**
 * Shape of a level: the maze grows, then fills with more doors, traps and
 * sentinels. Sizes are capped so a level stays a sitting, not a sentence.
 */
export function levelShape(level) {
  const cols = Math.min(15 + (level - 1) * 4, 39);
  const rows = Math.min(11 + (level - 1) * 3, 29);
  return {
    cols,
    rows,
    braid: 0.16, // fraction of dead ends knocked through into loops
    bronzeDoors: Math.min(1 + Math.floor(level / 2), 4),
    traps: Math.min(2 + level * 2, 16),
    sentinels: Math.min(Math.floor(level / 2) + (level > 1 ? 1 : 0), 6),
    emberDensity: 0.11,
  };
}

/** Par time in seconds for the star rating: a brisk, mostly-right route. */
export function parTime(cols, rows) {
  return Math.round((cols + rows) * 2.6);
}

export const SCORE = {
  ember: 25,
  bronzeKey: 40,
  sunKey: 150,
  door: 60,
  exploredCell: 1,
  levelClear: 300,
  heartKept: 100,
  secondUnderPar: 4,
};
