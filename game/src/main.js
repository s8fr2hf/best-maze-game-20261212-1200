// Boot and the one loop for Lanternwick. Input intentions arrive from
// input.js, the rules advance in state.js, render.js paints, and the events
// the rules emit become sound (audio.js) and sparks (particles.js) here.
// Screens: title → play ⇄ pause/help → level clear → deeper, or game over.
//
// ?seed=N deals a fixed descent. ?shot=start|play|deep|end (with &seed=N)
// stages that scene instead of running the loop, paints it twice and sets
// window.__shotReady for a screenshot.

import { BEST_KEY, DIFFICULTIES } from './config.js';
import { findPath } from './maze.js';
import {
  SCREEN_CLEAR, SCREEN_HELP, SCREEN_OVER, SCREEN_PAUSE, SCREEN_PLAY,
  SCREEN_TITLE, closedDoorCells, createGame, newRun, routeTo, startLevel,
  update,
} from './state.js';
import { createInput } from './input.js';
import { createRenderer } from './render.js';
import { createAudio } from './audio.js';
import { createParticles } from './particles.js';
import { stageShot } from './shots.js';

const MAX_FRAME = 0.1;

const params = new URLSearchParams(window.location.search);
const shot = params.get('shot');
const seedParam = Number.parseInt(params.get('seed') ?? '', 10);
const seed = Number.isInteger(seedParam) && seedParam >= 0
  ? seedParam
  : Math.floor(Math.random() * 100000);

const canvas = document.getElementById('game');
const status = document.getElementById('status');
const renderer = createRenderer(canvas);
const audio = createAudio();
const particles = createParticles();
let game = createGame(seed, 1); // Delver until the player picks otherwise
let best = readBest();

function readBest() {
  try {
    return Number.parseInt(window.localStorage.getItem(BEST_KEY) ?? '0', 10) || 0;
  } catch {
    return 0;
  }
}

function saveBest() {
  if (game.score <= best) return;
  best = game.score;
  try {
    window.localStorage.setItem(BEST_KEY, String(best));
  } catch {
    // Storage can be off (private windows): the best lasts this visit only.
  }
}

function announce(text) {
  status.textContent = text;
}

/** Turn rule events into sound and sparks. */
function drainEvents() {
  for (const event of game.events) {
    switch (event.type) {
      case 'step': audio.step(); break;
      case 'bump': audio.bump(); break;
      case 'ember':
        audio.ember();
        particles.burst(event.x, event.y, '#ffb347', 12, 2.2);
        break;
      case 'bronzeKey':
        audio.bronzeKey();
        particles.burst(event.x, event.y, '#d29a52', 16, 2.6);
        break;
      case 'sunKey':
        audio.sunKey();
        particles.burst(event.x, event.y, '#ffd34d', 30, 3.4);
        announce('Sun Key taken. Reach the EXIT.');
        break;
      case 'door':
        audio.door();
        particles.dust(event.x, event.y);
        break;
      case 'locked': audio.locked(); break;
      case 'hurt':
        audio.hurt();
        particles.burst(event.x, event.y, '#ff6a4d', 20, 3);
        announce(`Hurt. ${game.hearts} hearts left.`);
        break;
      case 'sentinelNear': audio.sentinelNear(); break;
      case 'levelClear':
        audio.levelClear();
        particles.burst(event.x, event.y, '#ffe9a8', 46, 4.2);
        saveBest();
        announce(`Level ${game.level} clear. Score ${game.score}.`);
        break;
      case 'gameOver':
        audio.gameOver();
        saveBest();
        announce(`Game over on level ${game.level}. Final score ${game.score}.`);
        break;
      default: break;
    }
  }
  game.events.length = 0;
}

function descend() {
  audio.unlock();
  newRun(game);
  renderer.snapCamera();
  announce('Level 1. Find the Sun Key, then escape through the EXIT.');
}

function nextLevel() {
  audio.unlock();
  startLevel(game, game.level + 1);
  game.screen = SCREEN_PLAY;
  renderer.snapCamera();
  announce(`Level ${game.level}. Find the Sun Key.`);
}

function onAction(action) {
  audio.unlock();
  if (action === 'mute') {
    announce(audio.toggleMute() ? 'Sound off.' : 'Sound on.');
    return;
  }
  if (action.startsWith('pick')) {
    if (game.screen === SCREEN_TITLE) {
      const index = Number(action.slice(4)) - 1;
      if (DIFFICULTIES[index]) {
        game = createGame(seed, index);
        announce(`${DIFFICULTIES[index].label} chosen. Press Enter to descend.`);
      }
    }
    return;
  }
  switch (game.screen) {
    case SCREEN_TITLE:
      if (action === 'confirm') descend();
      else if (action === 'help') {
        game.helpReturn = SCREEN_TITLE;
        game.screen = SCREEN_HELP;
      }
      break;
    case SCREEN_PLAY:
      if (action === 'pause') game.screen = SCREEN_PAUSE;
      else if (action === 'help') {
        game.helpReturn = SCREEN_PLAY;
        game.screen = SCREEN_HELP;
      } else if (action === 'restart') descend();
      break;
    case SCREEN_PAUSE:
      if (action === 'pause' || action === 'confirm') game.screen = SCREEN_PLAY;
      else if (action === 'help') {
        game.helpReturn = SCREEN_PAUSE;
        game.screen = SCREEN_HELP;
      } else if (action === 'restart') descend();
      break;
    case SCREEN_HELP:
      if (action === 'help' || action === 'confirm' || action === 'pause') {
        game.screen = game.helpReturn;
      }
      break;
    case SCREEN_CLEAR:
      if (action === 'confirm') nextLevel();
      else if (action === 'restart') descend();
      break;
    case SCREEN_OVER:
      if (action === 'confirm' || action === 'restart') descend();
      break;
    default:
      break;
  }
}

function onClick(x, y) {
  audio.unlock();
  if (game.screen === SCREEN_TITLE) {
    for (const rect of renderer.difficultyRects()) {
      if (x >= rect.x && x <= rect.x + rect.w && y >= rect.y && y <= rect.y + rect.h) {
        if (rect.index !== game.difficultyIndex) {
          game = createGame(seed, rect.index);
          announce(`${DIFFICULTIES[rect.index].label} chosen.`);
        }
        return;
      }
    }
    descend();
    return;
  }
  if (game.screen === SCREEN_CLEAR) {
    nextLevel();
    return;
  }
  if (game.screen === SCREEN_OVER) {
    descend();
    return;
  }
  if (game.screen !== SCREEN_PLAY) return;
  const cell = renderer.cellAtPixel(x, y);
  if (!cell) return;
  if (cell.x < 0 || cell.y < 0 || cell.x >= game.maze.cols || cell.y >= game.maze.rows) return;
  routeTo(game, cell.x, cell.y);
}

const input = createInput(canvas, onAction, onClick);

/** Dotted route preview under the mouse, when it leads somewhere. */
function hoverPath() {
  if (game.screen !== SCREEN_PLAY || !input.mouse.inside) return null;
  const cell = renderer.cellAtPixel(input.mouse.x, input.mouse.y);
  if (!cell) return null;
  if (cell.x < 0 || cell.y < 0 || cell.x >= game.maze.cols || cell.y >= game.maze.rows) return null;
  if (cell.x === game.player.cx && cell.y === game.player.cy) return null;
  const blocked = game.bronzeHeld > 0 ? null : closedDoorCells(game);
  return findPath(game.maze, game.player.cx, game.player.cy, cell.x, cell.y, blocked);
}

function runShot(name) {
  stageShot(name, game);
  renderer.snapCamera();
  // A few motes around the exit and the keeper so the still breathes.
  particles.motes(game.exit.x + 0.5, game.exit.y + 0.5, '#ffd98a', 16);
  particles.motes(game.player.px + 0.5, game.player.py + 0.5, '#ffcf8a', 8);
  particles.update(0.35);
  let painted = 0;
  function paint() {
    renderer.draw(game, { best, hoverPath: null, particles, muted: false }, 1 / 60);
    painted += 1;
    if (painted < 3) requestAnimationFrame(paint);
    else window.__shotReady = true;
  }
  paint(); // first frame synchronously, so a screenshot never catches a blank page
  requestAnimationFrame(paint);
}

function runGame() {
  let last = performance.now();
  let moteTimer = 0;
  function frame(now) {
    const dt = Math.min(MAX_FRAME, (now - last) / 1000);
    last = now;
    update(game, dt, input.heldDir());
    drainEvents();
    particles.update(dt);
    if (game.screen === SCREEN_PLAY) {
      moteTimer -= dt;
      if (moteTimer <= 0) {
        moteTimer = 0.24;
        particles.motes(game.player.px + 0.5, game.player.py + 0.5, '#ffcf8a', 1);
        const exitDist = Math.hypot(game.exit.x - game.player.px, game.exit.y - game.player.py);
        if (exitDist < 8) particles.motes(game.exit.x + 0.5, game.exit.y + 0.5, '#ffd98a', 2);
      }
    }
    renderer.draw(game, {
      best,
      hoverPath: hoverPath(),
      particles,
      muted: audio.muted,
    }, dt);
    requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);
}

if (shot) runShot(shot);
else runGame();
