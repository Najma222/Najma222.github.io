// Brightness setting: Dim / Normal / Bright. Session memory only (a variable,
// never storage). Exposure never drops below 1.2 (CLAUDE.md), so Dim darkens
// through `gain` (scales the sky/lake shader colours) instead.
// Normal was chosen by eye on 2026-11-29 (it was the first "Dim").
import { LOOK_BLENDER } from './look.js';

// ?look=blender uses AgX, which is calibrated at exposure 1.0 (= Blender's AgX
// at exposure 0); Dim / Bright step around it.
export const BRIGHTNESS_STEPS = LOOK_BLENDER ? [
  { id: 'dim', label: 'Dim', exposure: 0.85, lift: 0, gain: 1 },
  { id: 'normal', label: 'Normal', exposure: 1.0, lift: 0, gain: 1 },
  { id: 'bright', label: 'Bright', exposure: 1.2, lift: 0.04, gain: 1 },
] : [
  { id: 'dim', label: 'Dim', exposure: 1.2, lift: 0, gain: 0.8 },
  { id: 'normal', label: 'Normal', exposure: 1.2, lift: 0, gain: 1 },
  { id: 'bright', label: 'Bright', exposure: 1.4, lift: 0.06, gain: 1 },
];

let index = 1; // Normal
const listeners = [];

export function getBrightness() { return BRIGHTNESS_STEPS[index]; }

export function cycleBrightness() {
  index = (index + 1) % BRIGHTNESS_STEPS.length;
  for (let i = 0; i < listeners.length; i++) listeners[i](BRIGHTNESS_STEPS[index]);
  return BRIGHTNESS_STEPS[index];
}

export function onBrightnessChange(fn) { listeners.push(fn); }

// Pick a step directly (the HUD's sun menu).
export function setBrightness(id) {
  const i = BRIGHTNESS_STEPS.findIndex((s) => s.id === id);
  if (i < 0 || i === index) return;
  index = i;
  for (let k = 0; k < listeners.length; k++) listeners[k](BRIGHTNESS_STEPS[index]);
}
