// Spike 1 entry: install the browser stand-in for window.woodshed before the renderer's
// state.js reads it, then the HUD, then the unmodified desktop renderer.
import './stub.js';
import './hud.js';
import '../../src/renderer/main.js';
import './phone.css';
