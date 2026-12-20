// ════════════════════════════════════════════════════════════
//  APP SHELL  — pages: Chat (home), Vector lab, Documents
// ════════════════════════════════════════════════════════════
const USER_NAME = 'Mukesh';          // shown in the greeting on the home page
let currentPage = 'home';

function goPage(name) {
  currentPage = name;
  document.querySelectorAll('.page').forEach(p => p.classList.toggle('on', p.id === 'page-' + name));
  document.querySelectorAll('.rail-btn[data-page]').forEach(b => b.classList.toggle('on', b.dataset.page === name));
  document.querySelector('.main').dataset.page = name;
  const act = $('topAction');
  if (name === 'home') { act.innerHTML = ICON.lab + 'Vector lab'; act.onclick = () => goPage('lab'); }
  else { act.innerHTML = ICON.chat + 'Back to chat'; act.onclick = () => goPage('home'); }
  if (name === 'docs') loadDocList();
  if (name === 'home') { autoDocsToggle(); setTimeout(() => $('chatInput').focus(), 60); }
  if (name === 'lab') setTimeout(resize, 30);
  closeHistory();
}
function openPipeline() { goPage('lab'); setView('flow', true); }
function syncHome() { $('page-home').classList.toggle('chatting', $('welcome').style.display === 'none'); }
function updateDocsStrip(n) {
  if (n == null) return;
  if ($('ccTitle')) $('ccTitle').textContent = n ? n + ' document' + (n > 1 ? 's' : '') + ' ready to search' : 'Answer from your own files';
  if (!docsTouched && $('useDocs')) { $('useDocs').checked = n > 0; syncDocsIndicator(); }
}

function syncParticlesBtn() {
  const btn = $('fxToggleBtn');
  if (!btn || !window._particleBg) return;
  btn.textContent = window._particleBg.isEnabled() ? 'Pause particles' : 'Enable particles';
}
function toggleParticles() {
  if (!window._particleBg) return;
  const next = !window._particleBg.isEnabled();
  window._particleBg.setEnabled(next);
  syncParticlesBtn();
  if (typeof showToast === 'function') showToast(next ? 'Particle field enabled.' : 'Particle field paused.', 'info');
}
function openShortcutsModal() { syncParticlesBtn(); const m = $('shortcutsModal'); if (m) m.hidden = false; }
function closeShortcutsModal() { const m = $('shortcutsModal'); if (m) m.hidden = true; }
function toggleShortcutsModal() { const m = $('shortcutsModal'); if (m) { if (m.hidden) syncParticlesBtn(); m.hidden = !m.hidden; } }

document.addEventListener('keydown', e => {
  const tag = (document.activeElement && document.activeElement.tagName) || '';
  const typing = tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' ||
                 (document.activeElement && document.activeElement.isContentEditable);

  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
    e.preventDefault();
    newChat(); goPage('home');
    return;
  }
  if ((e.ctrlKey || e.metaKey) && e.key === '/') {
    e.preventDefault();
    const targetId = currentPage === 'lab' ? 'qInput' : (currentPage === 'docs' ? 'docTitle' : 'chatInput');
    if ($(targetId)) $(targetId).focus();
    return;
  }
  if (e.key === 'Escape') {
    closeShortcutsModal();
    if (typeof closeChunkModal === 'function') closeChunkModal();
    closeHistory();
    if (typeof closePlusMenu === 'function') closePlusMenu();
    if (typeof stopVoiceInput === 'function' && voiceListening) stopVoiceInput();
    if (typeof stopChat === 'function' && chatBusy) stopChat();
    if (typeof stopSpeech === 'function') stopSpeech();
    return;
  }
  if (e.key === '?' && !typing && !e.ctrlKey && !e.metaKey && !e.altKey) {
    e.preventDefault();
    toggleShortcutsModal();
  } else if (e.key.toLowerCase() === 'p' && !typing && !e.ctrlKey && !e.metaKey && !e.altKey) {
    e.preventDefault();
    toggleParticles();
  }
});

$('greetName').textContent = 'Hi ' + USER_NAME + ',';
applyTheme(currentTheme);
goPage('home');

setView('map');
resize(); requestAnimationFrame(frame);
loadItems().then(loadHNSW);
checkOllamaStatus();
loadModels();

if (location.protocol !== 'file:' && 'serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('/sw.js').catch(() => {});
  });
}

