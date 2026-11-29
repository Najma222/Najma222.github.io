// Brightness setting: Dim / Normal / Bright. Session memory only (a variable,
// never storage). Adjusts tone-mapping exposure (always >= 1.2) and sky lift.
export const BRIGHTNESS_STEPS = [
  { id: 'dim', label: 'Dim', exposure: 1.2, lift: 0 },
  { id: 'normal', label: 'Normal', exposure: 1.4, lift: 0.06 },
  { id: 'bright', label: 'Bright', exposure: 1.75, lift: 0.16 },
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
