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

$('greetName').textContent = 'Hi ' + USER_NAME + ',';
applyTheme(currentTheme);
goPage('home');

setView('map');
resize(); requestAnimationFrame(frame);
loadItems().then(loadHNSW);
checkOllamaStatus();
loadModels();

