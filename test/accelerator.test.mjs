import test from 'node:test';
import assert from 'node:assert/strict';
import { keyToAccelerator } from '../src/ui-desktop/accelerator.js';

const ev = (code, mods = {}) => ({ code, ctrlKey: false, altKey: false, shiftKey: false, metaKey: false, ...mods });

test('letters, digits, arrows and space', () => {
  assert.equal(keyToAccelerator(ev('KeyL')), 'L');
  assert.equal(keyToAccelerator(ev('Digit5')), '5');
  assert.equal(keyToAccelerator(ev('ArrowRight')), 'Right');
  assert.equal(keyToAccelerator(ev('Space')), 'Space');
  assert.equal(keyToAccelerator(ev('Numpad3')), 'num3');
  assert.equal(keyToAccelerator(ev('F12')), 'F12');
  assert.equal(keyToAccelerator(ev('BracketLeft')), '[');
});

test('modifiers are ordered Ctrl, Alt, Shift, Super', () => {
  assert.equal(keyToAccelerator(ev('ArrowRight', { shiftKey: true, ctrlKey: true })), 'Ctrl+Shift+Right');
  assert.equal(keyToAccelerator(ev('KeyA', { metaKey: true, altKey: true })), 'Alt+Super+A');
});

test('modifier-only and unknown keys return null', () => {
  assert.equal(keyToAccelerator(ev('ShiftLeft', { shiftKey: true })), null);
  assert.equal(keyToAccelerator(ev('ControlLeft', { ctrlKey: true })), null);
  assert.equal(keyToAccelerator(ev('Unidentified')), null);
});
