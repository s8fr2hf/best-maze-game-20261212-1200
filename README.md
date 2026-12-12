# best-maze-game-20261212-1200

[![make.fun · best-maze-game-20261212-1200](https://make.fun/badge/best-maze-game-20261212-1200.svg)](https://make.fun/bounty/best-maze-game-20261212-1200?utm_source=github&utm_medium=readme&utm_campaign=best-maze-game-20261212-1200)
[![rank](https://make.fun/badge/best-maze-game-20261212-1200/s8fr2hf/best-maze-game-20261212-1200/rank.svg)](https://make.fun/bounty/best-maze-game-20261212-1200/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-maze-game-20261212-1200)
[![reward](https://make.fun/badge/best-maze-game-20261212-1200/s8fr2hf/best-maze-game-20261212-1200/reward.svg)](https://make.fun/bounty/best-maze-game-20261212-1200?utm_source=github&utm_medium=readme&utm_campaign=best-maze-game-20261212-1200)

**Lanternwick** — a lantern-lit maze descent for the make.fun bounty. You are the keeper of a small flame in a deep, procedurally-carved maze. Each level seals its EXIT behind a Sun Gate: find the golden Sun Key, gather embers to keep your lantern fed, spend bronze keys on vault doors, dodge the sentinels that patrol the dark and the spike plates that rattle before they rise — then escape, timed and counted, and descend deeper.

## The game

- **A maze you explore by light.** Your lantern spills along corridors; the sidebar map fills in where the light has been, marking doors, the Sun Key and the EXIT once found. A gold arrow points at your objective when it leaves the screen.
- **A way out worth finding.** The EXIT glows through the dark, chained until you hold the Sun Key. The key is always placed far from both start and exit, so the route bends.
- **Depth that changes the route.** Bronze vault doors are optional but rich; embers are score *and* lantern oil, so greed and survival pull against the clock. Wrong turns cost time and oil.
- **Things that hunt.** Sentinels patrol, catch your scent, and chase (watch for the `!`); a touch costs a heart and banishes the sentinel to its roost. Spike traps telegraph with a rattle.
- **Endless descent.** Levels grow from 15×11 to 39×29, cycling four themes (Mossgate Halls, Emberdeep, Frostvault, Violet Crypt) with more doors, traps and sentinels. Three difficulties: Wanderer, Delver, Nightmare.
- **Timed and counted.** The run clock and move counter sit in the top bar; the clear screen grades time against par, embers, exploration and hearts into stars and score.
- **Seeded and self-contained.** `?seed=N` deals a fixed descent. Vanilla canvas, WebAudio-synthesised sound, system fonts — zero network requests, no libraries, no assets.

## Controls

| Key / mouse | Does what |
|---|---|
| WASD / arrow keys | Walk |
| Click a corridor | Pathfind and walk there (dotted preview on hover) |
| 1 / 2 / 3 (title) | Choose difficulty |
| Enter / Space | Descend, resume, next level |
| P / Esc | Pause |
| H | Help |
| M | Sound on / off |
| R | Restart the run |

## Run it

```sh
node serve.ts          # then open http://localhost:8080
```

Any static file server pointed at `game/` works too. Screenshot scenes live at `?shot=start|play|deep|end&seed=7` (see `shots.json`); they play the real rules forward with an autopilot.

## Source layout

| File | Job |
|---|---|
| `game/src/config.js` | Tuning: themes, difficulties, level growth, scoring |
| `game/src/rng.js` | Seeded RNG and cell hashing |
| `game/src/maze.js` | Maze carving, braiding, BFS, solvability-checked placement |
| `game/src/state.js` | The rules: movement, pickups, sentinels, traps, oil, scoring |
| `game/src/input.js` | Keyboard and mouse intentions |
| `game/src/render.js` | Canvas drawing: maze, darkness, map, HUD, panels |
| `game/src/audio.js` | WebAudio-synthesised sound, no audio files |
| `game/src/particles.js` | Sparks, motes and door dust |
| `game/src/shots.js` | Autopilot screenshot scenes |
| `game/src/main.js` | Boot, loop, screen flow |
| `main.ts` | Hands the entry in: copies `game/` + `screenshots/`, writes `dossier.json` |
| `vendor/makefun-game.ts` | The kit's dossier library, unchanged |

MIT licensed (see `LICENSE`).
