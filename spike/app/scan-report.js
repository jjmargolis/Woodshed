// Spike 3 measurement (ANDROID.md §6): shows how long each walk of the music folder took.
// Tap to dismiss.
window.addEventListener('woodshed:scan', ({ detail }) => {
  const box = document.createElement('div');
  box.className = 'diagnostic';
  box.style.cssText = 'position:fixed;left:8px;right:8px;bottom:calc(env(safe-area-inset-bottom) + 64px);z-index:1000;'
    + 'padding:12px;border-radius:6px;background:#2f4a5d;color:#fff;font:13px/1.5 monospace';
  box.textContent = `Folder walk: ${detail.count} files in ${detail.ms} ms · tap to dismiss`;
  box.onclick = () => box.remove();
  document.body.append(box);
});
