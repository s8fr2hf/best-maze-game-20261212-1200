// Keyboard and mouse, translated into game intentions. Held direction keys
// (arrows or WASD) are polled by the loop; discrete actions — confirm,
// pause, help, mute, restart, difficulty picks — are delivered as named
// events. Mouse clicks and hover are reported in canvas pixels; main.js
// turns them into maze cells because only it knows the camera.

import { DIR_E, DIR_N, DIR_S, DIR_W } from './maze.js';

const DIRECTION_KEYS = {
  ArrowUp: DIR_N, KeyW: DIR_N,
  ArrowRight: DIR_E, KeyD: DIR_E,
  ArrowDown: DIR_S, KeyS: DIR_S,
  ArrowLeft: DIR_W, KeyA: DIR_W,
};

const ACTION_KEYS = {
  Enter: 'confirm',
  Space: 'confirm',
  KeyP: 'pause',
  Escape: 'pause',
  KeyH: 'help',
  KeyM: 'mute',
  KeyR: 'restart',
  Digit1: 'pick1',
  Digit2: 'pick2',
  Digit3: 'pick3',
};

export function createInput(canvas, onAction, onClick) {
  const held = []; // direction codes, most recent last
  const mouse = { x: -1, y: -1, inside: false };

  function canvasPoint(event) {
    const rect = canvas.getBoundingClientRect();
    return {
      x: (event.clientX - rect.left) * (canvas.width / rect.width),
      y: (event.clientY - rect.top) * (canvas.height / rect.height),
    };
  }

  window.addEventListener('keydown', (event) => {
    if (event.repeat) {
      if (DIRECTION_KEYS[event.code] !== undefined) event.preventDefault();
      return;
    }
    const dir = DIRECTION_KEYS[event.code];
    if (dir !== undefined) {
      event.preventDefault();
      const at = held.indexOf(dir);
      if (at !== -1) held.splice(at, 1);
      held.push(dir);
      return;
    }
    const action = ACTION_KEYS[event.code];
    if (action) {
      event.preventDefault();
      onAction(action);
    }
  });

  window.addEventListener('keyup', (event) => {
    const dir = DIRECTION_KEYS[event.code];
    if (dir === undefined) return;
    const at = held.indexOf(dir);
    if (at !== -1) held.splice(at, 1);
  });

  window.addEventListener('blur', () => {
    held.length = 0;
  });

  canvas.addEventListener('mousemove', (event) => {
    const point = canvasPoint(event);
    mouse.x = point.x;
    mouse.y = point.y;
    mouse.inside = true;
  });
  canvas.addEventListener('mouseleave', () => {
    mouse.inside = false;
  });
  canvas.addEventListener('mousedown', (event) => {
    const point = canvasPoint(event);
    onClick(point.x, point.y);
  });

  return {
    /** Direction key held right now (most recently pressed), or -1. */
    heldDir() {
      return held.length > 0 ? held[held.length - 1] : -1;
    },
    mouse,
  };
}
