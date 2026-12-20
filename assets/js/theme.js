// ════════════════════════════════════════════════════════════
//  CONSTANTS
// ════════════════════════════════════════════════════════════
const API  = location.protocol === 'file:' ? 'http://localhost:8080' : '';
const DIMS = 16;
const $ = id => document.getElementById(id);
const THEME_PALETTES = {
  dark: {
    col: { cs:'#3fd8c4', math:'#a99cff', food:'#f6bd60', sports:'#a3e66f', doc:'#7fc8ff', default:'#8396a9' },
    ink: { bg:'#0a0a0d', line:'#25252c', line2:'#34343d', text:'#f2f2f5', muted:'#9a9aa6', coral:'#6f8cff', grid:'rgba(150,150,166,.14)', planeRGB:'236,230,214', pruned:'rgba(45,69,96,.45)', nodeInk:'#0a0a0d' }
  },
  light: {
    col: { cs:'#0d9488', math:'#6d5ae6', food:'#c97a08', sports:'#4a9618', doc:'#1d6fe8', default:'#64748b' },
    ink: { bg:'#f7f9fd', line:'#dfe5f0', line2:'#cbd4e4', text:'#111827', muted:'#526075', coral:'#3b66f5', grid:'rgba(100,116,139,.18)', planeRGB:'30,41,59', pruned:'rgba(148,163,184,.45)', nodeInk:'#ffffff' }
  }
};
let currentTheme = document.documentElement.dataset.theme === 'light' ? 'light' : 'dark';
let COL = { ...THEME_PALETTES[currentTheme].col };
let DIM_COL = [];
const INK = { ...THEME_PALETTES[currentTheme].ink };
function syncDimCols() {
  DIM_COL = [COL.cs,COL.cs,COL.cs,COL.cs, COL.math,COL.math,COL.math,COL.math,
             COL.food,COL.food,COL.food,COL.food, COL.sports,COL.sports,COL.sports,COL.sports];
}
syncDimCols();
const MARK = '<svg viewBox="0 0 32 32" fill="none" aria-hidden="true"><path d="M7 22 16 8l9 14M7 22h18" stroke="currentColor" stroke-opacity=".35" stroke-width="1.6" stroke-linejoin="round"/><circle cx="16" cy="8" r="3.6" fill="#5b7cfa"/><circle cx="7" cy="22" r="3" fill="#3fd8c4"/><circle cx="25" cy="22" r="3" fill="#a99cff"/></svg>';


function escHtml(s) { return String(s).replace(/&/g,"&amp;").replace(/</g,"&lt;").replace(/>/g,"&gt;"); }

const ICON = {
  lab:  '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" width="16" height="16"><circle cx="6" cy="6" r="2.2"/><circle cx="18" cy="8" r="2.2"/><circle cx="12" cy="18" r="2.2"/><path d="M7.9 6.5l8.2 1M7 8l4 8M16.9 9.9 13 16"/></svg>',
  chat: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" width="16" height="16"><path d="M21 12a8 8 0 0 1-11.6 7.1L4 20l1-4.6A8 8 0 1 1 21 12z"/></svg>',
  sun:  '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M4.93 19.07l1.41-1.41M17.66 6.34l1.41-1.41"/></svg>',
  moon: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8z"/></svg>'
};

function applyTheme(theme) {
  currentTheme = theme === 'light' ? 'light' : 'dark';
  document.documentElement.dataset.theme = currentTheme;
  try { localStorage.setItem('theme', currentTheme); } catch (_) {}
  const pal = THEME_PALETTES[currentTheme];
  COL = { ...pal.col };
  Object.assign(INK, pal.ink);
  syncDimCols();
  const btn = $('themeToggle');
  if (btn) {
    const next = currentTheme === 'dark' ? 'light' : 'dark';
    btn.innerHTML = currentTheme === 'dark' ? ICON.sun : ICON.moon;
    btn.title = 'Switch to ' + next + ' mode';
    btn.setAttribute('aria-label', 'Switch to ' + next + ' mode');
  }
  resize();
  if (searchResults && searchResults.length) renderResults(searchResults);
  if (lastQueryEmb) drawVecChart(lastQueryEmb);
  if (window.robot && typeof window.robot.setTheme === 'function') window.robot.setTheme(currentTheme);
  if (window._particleBg && typeof window._particleBg.sync === 'function') window._particleBg.sync();
}
function toggleTheme() { applyTheme(currentTheme === 'dark' ? 'light' : 'dark'); }

function showToast(msg, type = 'info', durMs = 3600) {
  let box = $('toastContainer');
  if (!box) {
    box = document.createElement('div');
    box.id = 'toastContainer';
    box.className = 'toast-wrap';
    box.setAttribute('aria-live', 'polite');
    document.body.appendChild(box);
  }
  const el = document.createElement('div');
  el.className = 'toast toast-' + type;
  el.textContent = msg;
  box.appendChild(el);
  requestAnimationFrame(() => el.classList.add('in'));
  setTimeout(() => {
    el.classList.remove('in');
    setTimeout(() => el.remove(), 220);
  }, durMs);
}
