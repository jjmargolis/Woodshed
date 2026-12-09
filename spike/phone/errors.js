// Spike: never fail silently on the phone. Uncaught errors, rejections and console.error
// show as a red banner at the top; tap it to dismiss.
function showError(text) {
  const box = document.createElement('div');
  box.style.cssText = 'position:fixed;left:8px;right:8px;top:8px;z-index:1001;padding:12px;background:#8b2e1a;'
    + 'color:#fff;font:15px/1.4 monospace;white-space:pre-wrap;border-radius:6px';
  box.textContent = `${text}\n(tap to dismiss)`;
  box.onclick = () => box.remove();
  document.body.append(box);
}
window.addEventListener('error', (e) => showError(`Error: ${e.message}`));
window.addEventListener('unhandledrejection', (e) => showError(`Error: ${e.reason?.message || e.reason}`));
const origConsoleError = console.error;
console.error = (...a) => { origConsoleError(...a); showError(a.map((x) => x?.message || String(x)).join(' ')); };
