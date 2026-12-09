export function clamp(v, lo, hi) { return Math.min(hi, Math.max(lo, v)); }

// m:ss, or h:mm:ss once past an hour.
export function fmtTime(s) {
  if (!Number.isFinite(s)) return '-:--';
  s = Math.max(0, Math.floor(s));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = s % 60;
  const mm = h ? String(m).padStart(2, '0') : String(m);
  return `${h ? `${h}:` : ''}${mm}:${String(sec).padStart(2, '0')}`;
}

// Always h:mm:ss (used for auto-generated loop names).
export function fmtHMS(s) {
  s = Math.max(0, Math.floor(s || 0));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  return `${h}:${String(m).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;
}

export function uid(prefix) {
  return `${prefix}_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
}

// Tiny DOM builder: el('div', { class: 'x', onclick: fn, text: '…' }, ...children)
export function el(tag, attrs = {}, ...children) {
  const node = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (v == null || v === false) continue;
    if (k === 'class') node.className = v;
    else if (k === 'text') node.textContent = v;
    else if (k === 'html') node.innerHTML = v;
    else if (k === 'value') node.value = v;
    else if (k === 'checked') node.checked = v;
    else if (k.startsWith('on')) node.addEventListener(k.slice(2), v);
    else if (v === true) node.setAttribute(k, '');
    else node.setAttribute(k, v);
  }
  for (const c of children.flat()) if (c != null && c !== false) node.append(c);
  return node;
}

// Single-weight line icons, drawn by hand rather than pulled from an icon font.
const PATHS = {
  play: '<path d="M7.5 4.5v15l12-7.5z"/>',
  pause: '<path d="M8.5 5v14M15.5 5v14"/>',
  prev: '<path d="M6 5v14M18 6.5l-9.5 5.5 9.5 5.5z"/>',
  next: '<path d="M18 5v14M6 6.5l9.5 5.5-9.5 5.5z"/>',
  star: '<path d="M12 3.5l2.6 5.6 6 .7-4.5 4.1 1.2 6-5.3-3-5.3 3 1.2-6L3.4 9.8l6-.7z"/>',
  starFilled: '<path fill="currentColor" d="M12 3.5l2.6 5.6 6 .7-4.5 4.1 1.2 6-5.3-3-5.3 3 1.2-6L3.4 9.8l6-.7z"/>',
  gear: '<circle cx="12" cy="12" r="3.5"/><path d="M12 2.5v3M12 18.5v3M2.5 12h3M18.5 12h3M5.3 5.3l2.1 2.1M16.6 16.6l2.1 2.1M5.3 18.7l2.1-2.1M16.6 7.4l2.1-2.1"/>',
  loop: '<path d="M4 12a8 8 0 0 1 14-5.3M20 12a8 8 0 0 1-14 5.3M18 3v4h-4M6 21v-4h4"/>',
  close: '<path d="M6 6l12 12M18 6L6 18"/>',
  rewind: '<path d="M12 6.5l-8 5.5 8 5.5zM20 6.5l-8 5.5 8 5.5z"/>',
  forward: '<path d="M4 6.5l8 5.5-8 5.5zM12 6.5l8 5.5-8 5.5z"/>',
  sound: '<path d="M4 9.5v5h3.5l4.5 3.5v-12L7.5 9.5zM15.5 9a4 4 0 0 1 0 6M18 6.5a7.5 7.5 0 0 1 0 11"/>',
  muted: '<path d="M4 9.5v5h3.5l4.5 3.5v-12L7.5 9.5zM15.5 9.5l5 5M20.5 9.5l-5 5"/>',
  keyboard: '<rect x="2.5" y="6.5" width="19" height="11" rx="1"/><path d="M6 10h1M9.5 10h1M13 10h1M16.5 10h1M6 13.5h1M9 13.5h6M16.5 13.5h1"/>',
};
export function icon(name) {
  return `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${PATHS[name] || ''}</svg>`;
}
