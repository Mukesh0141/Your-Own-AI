// ════════════════════════════════════════════════════════════
//  CHAT  — talk to the AI like a normal chat (streams from Ollama)
// ════════════════════════════════════════════════════════════
const OLLAMA = location.protocol === 'file:' ? 'http://localhost:11434' : '/ollama';
const SYSTEM_PROMPT = 'You are Mukesh_AI, a friendly and knowledgeable assistant running locally. Answer clearly and helpfully, and format answers with Markdown (short paragraphs, lists, code blocks). If document context is provided and it is relevant, use it and mention the document title; if it is not relevant, answer from your general knowledge.';
let chatMsgs = [], chatBusy = false, chatAbort = null, docsTouched = false;
// ── tiny Markdown renderer (headings, lists, bold, italics, inline + fenced code) ──
function inlineMd(t) {
  return t.replace(/`([^`\n]+)`/g, '<code>$1</code>')
          .replace(/\*\*([^\s*](?:[^*\n]*[^\s*])?)\*\*/g, '<strong>$1</strong>')
          .replace(/(^|[^*\w])\*([^\s*](?:[^*\n]*[^\s*])?)\*(?!\w)/g, '$1<em>$2</em>');
}
function md(src) {
  const blocks = [];
  const t = String(src).replace(/```([\w+-]*)[^\S\n]*\n?([\s\S]*?)(?:```|$)/g, (m, lang, code) => {
    blocks.push({ lang: lang || 'code', code: code.replace(/\n$/, '') });
    return '\n@@BLOCK' + (blocks.length - 1) + '@@\n';
  });
  const lines = escHtml(t).split('\n');
  let out = '', list = null, m;
  const close = () => { if (list) { out += '</' + list + '>'; list = null; } };
  for (const ln of lines) {
    if ((m = ln.match(/^@@BLOCK(\d+)@@$/))) {
      close(); const b = blocks[+m[1]];
      out += '<div class="codeblk"><div class="codehead"><span>' + escHtml(b.lang) +
             '</span><button class="copybtn" onclick="copyCode(this)">Copy</button></div><pre><code>' +
             escHtml(b.code) + '</code></pre></div>';
    } else if ((m = ln.match(/^\s{0,3}(#{1,4})\s+(.*)$/))) {
      close(); const n = m[1].length + 2; out += '<h' + n + '>' + inlineMd(m[2]) + '</h' + n + '>';
    } else if ((m = ln.match(/^\s*[-*•]\s+(.*)$/))) {
      if (list !== 'ul') { close(); out += '<ul>'; list = 'ul'; }
      out += '<li>' + inlineMd(m[1]) + '</li>';
    } else if ((m = ln.match(/^\s*\d+[.)]\s+(.*)$/))) {
      if (list !== 'ol') { close(); out += '<ol>'; list = 'ol'; }
      out += '<li>' + inlineMd(m[1]) + '</li>';
    } else if (ln.trim() === '') {
      /* blank line: keep lists together */
    } else {
      close(); out += '<p>' + inlineMd(ln) + '</p>';
    }
  }
  close();
  return out;
}

function copyText(txt, btn) {
  const done = () => { const o = btn.textContent; btn.textContent = 'Copied ✓'; setTimeout(() => btn.textContent = o, 1200); };
  function fallback() {
    const ta = document.createElement('textarea'); ta.value = txt; document.body.appendChild(ta); ta.select();
    try { document.execCommand('copy'); done(); } catch (_) {}
    ta.remove();
  }
  if (navigator.clipboard && window.isSecureContext) navigator.clipboard.writeText(txt).then(done).catch(fallback);
  else fallback();
}
function copyCode(btn) { copyText(btn.closest('.codeblk').querySelector('code').textContent, btn); }

// ── scrolling / input helpers ──
function nearBottom() { const s = $('chatScroll'); return s.scrollHeight - s.scrollTop - s.clientHeight < 120; }
function scrollDown(force) { const s = $('chatScroll'); if (force || nearBottom()) s.scrollTop = s.scrollHeight; }
function growInput() { const i = $('chatInput'); i.style.height = 'auto'; i.style.height = Math.min(i.scrollHeight, 160) + 'px'; }
$('chatInput').addEventListener('input', growInput);
$('chatInput').addEventListener('keydown', e => {
  if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); if (!chatBusy) sendChat(); }
});
function syncDocsIndicator() {
  const on = !!$('useDocs').checked;
  if ($('plusDot')) $('plusDot').hidden = !on;
  if ($('docsActivePill')) $('docsActivePill').hidden = !on;
}
function togglePlusMenu(ev) {
  ev.stopPropagation();
  const menu = $('plusMenu'), btn = $('plusBtn');
  const open = menu.hidden;
  menu.hidden = !open;
  btn.setAttribute('aria-expanded', open ? 'true' : 'false');
}
function closePlusMenu() {
  const menu = $('plusMenu'), btn = $('plusBtn');
  if (menu) menu.hidden = true;
  if (btn) btn.setAttribute('aria-expanded', 'false');
}
document.addEventListener('click', e => { if (!e.target.closest('.plus-wrap')) closePlusMenu(); });
document.addEventListener('keydown', e => { if (e.key === 'Escape') closePlusMenu(); });
$('useDocs').addEventListener('change', () => { docsTouched = true; syncDocsIndicator(); });

function setBusy(b) {
  chatBusy = b;
  const s = $('chatSend'); s.classList.toggle('stop', b); s.title = b ? 'Stop' : 'Send'; s.setAttribute('aria-label', b ? 'Stop' : 'Send');
}
function onSendClick() { if (chatBusy) stopChat(); else sendChat(); }
function stopChat() { stopSpeech(); if (chatAbort) chatAbort.abort(); }
function useSug(btn) { sendChat(btn.dataset.q || btn.textContent); }

// ── voice input (Web Speech API) ──
let voiceRec = null, voiceListening = false;
function voiceHint(msg, err) {
  const h = document.querySelector('.composer-hint');
  if (h) {
    h.textContent = msg;
    h.style.color = err ? 'var(--red)' : 'var(--docs)';
    clearTimeout(h._vt);
    if (!voiceListening) {
      h._vt = setTimeout(() => { h.textContent = 'Enter to send. Shift+Enter for a new line. Runs locally with Ollama.'; h.style.color = ''; }, 3600);
    }
  }
  if (err && typeof showToast === 'function') showToast(msg, 'err');
}
function setMicState(on) {
  voiceListening = on;
  const btn = $('micBtn');
  if (!btn) return;
  btn.classList.toggle('listening', on);
  btn.setAttribute('aria-pressed', on ? 'true' : 'false');
  btn.title = on ? 'Stop listening' : 'Speak to ask';
  btn.setAttribute('aria-label', on ? 'Stop listening' : 'Speak to ask');
}
function stopVoiceInput() {
  if (voiceRec && voiceListening) {
    try { voiceRec.stop(); } catch (_) {}
  }
  setMicState(false);
}
function toggleVoiceInput() {
  if (voiceListening) { stopVoiceInput(); return; }
  const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
  if (!SR) {
    voiceHint('Voice input is not supported in this browser (try Chrome or Edge).', true);
    return;
  }
  const inp = $('chatInput');
  const baseText = inp.value.trim();
  let finalPart = '';
  const rec = new SR();
  rec.lang = navigator.language || 'en-US';
  rec.interimResults = true;
  rec.continuous = false;
  voiceRec = rec;

  rec.onstart = () => {
    setMicState(true);
    voiceHint('Listening… speak your question.');
  };
  rec.onresult = e => {
    let interim = '';
    finalPart = '';
    for (let i = 0; i < e.results.length; i++) {
      const tr = e.results[i][0].transcript;
      if (e.results[i].isFinal) finalPart += tr;
      else interim += tr;
    }
    const combined = (finalPart + interim).trim();
    inp.value = baseText ? (combined ? baseText + ' ' + combined : baseText) : combined;
    growInput();
  };
  rec.onerror = e => {
    const code = e && e.error;
    setMicState(false);
    if (code === 'not-allowed' || code === 'service-not-allowed') voiceHint('Microphone access denied. Allow mic permission in your browser.', true);
    else if (code === 'no-speech') voiceHint('No speech detected. Try speaking again.', true);
    else if (code !== 'aborted') voiceHint('Voice input error: ' + (code || 'unavailable'), true);
  };
  rec.onend = () => {
    setMicState(false);
    voiceRec = null;
    if (finalPart.trim()) voiceHint('Transcribed — press Send or edit text.');
    else {
      const h = document.querySelector('.composer-hint');
      if (h && h.textContent.startsWith('Listening')) { h.textContent = 'Enter to send. Shift+Enter for a new line. Runs locally with Ollama.'; h.style.color = ''; h.style.display = ''; }
    }
    inp.focus();
  };
  try { rec.start(); } catch (_) { setMicState(false); voiceHint('Could not start microphone.', true); }
}

// ── saved chat history (kept in this browser's localStorage) ──
const HIST_KEY = 'chatHistory';
let chats = [], currentChatId = null;
try { chats = JSON.parse(localStorage.getItem(HIST_KEY) || '[]'); if (!Array.isArray(chats)) chats = []; } catch (_) { chats = []; }
function persistChats() { try { localStorage.setItem(HIST_KEY, JSON.stringify(chats.slice(0, 50))); } catch (_) {} }
function saveCurrentChat() {
  if (!chatMsgs.length) return;
  if (!currentChatId) currentChatId = 'c' + Date.now();
  const first = chatMsgs.find(m => m.role === 'user');
  const title = (first ? first.content : 'New chat').replace(/\s+/g, ' ').slice(0, 50);
  let c = chats.find(x => x.id === currentChatId);
  if (!c) { c = { id: currentChatId }; chats.unshift(c); }
  c.title = title; c.ts = Date.now(); c.msgs = chatMsgs.slice();
  chats.sort((a, b) => b.ts - a.ts);
  persistChats();
}
function editUserMsg(idx) {
  if (chatBusy) return;
  const m = chatMsgs[idx];
  if (!m || m.role !== 'user') return;
  stopSpeech();
  chatMsgs = chatMsgs.slice(0, idx);
  saveCurrentChat();
  renderMsgs();
  const inp = $('chatInput');
  inp.value = String(m.content || '').replace(/\s*\[screenshot attached\]$/, '');
  growInput();
  inp.focus();
}

function appendUserBubble(text, imgDataUrl, idx) {
  const u = document.createElement('div'); u.className = 'msg msg-u';
  const col = document.createElement('div'); col.className = 'u-wrap';
  const b = document.createElement('div'); b.className = 'bubble';
  if (imgDataUrl) { const im = document.createElement('img'); im.className = 'bub-img'; im.src = imgDataUrl; im.alt = 'Screenshot'; b.appendChild(im); }
  if (text) b.appendChild(document.createTextNode(text));
  col.appendChild(b);
  const ed = document.createElement('button');
  ed.type = 'button'; ed.className = 'u-edit'; ed.textContent = 'Edit';
  ed.title = 'Edit and resend from here';
  ed.onclick = () => editUserMsg(idx);
  col.appendChild(ed);
  u.appendChild(col);
  $('chatMsgs').appendChild(u);
}

function renderMsgs() {
  const box = $('chatMsgs'); box.innerHTML = '';
  chatMsgs.forEach((m, i) => {
    if (m.role === 'user') {
      appendUserBubble(m.content, null, i);
    } else {
      const shell = addAssistantShell();
      shell.md.classList.remove('streaming'); shell.md.innerHTML = md(m.content);
      if (i === chatMsgs.length - 1) addActions(shell, m.content, m.ms);
      else { const c = document.createElement('button'); c.textContent = 'Copy'; c.onclick = () => copyText(m.content, c); shell.acts.appendChild(c); }
    }
  });
  $('welcome').style.display = chatMsgs.length ? 'none' : ''; syncHome();
  scrollDown(true);
}
function newChat() {
  stopSpeech();
  if (chatBusy) stopChat();
  saveCurrentChat();               // keep the old chat in History instead of deleting it
  chatMsgs = []; currentChatId = null;
  $('chatMsgs').innerHTML = '';
  $('welcome').style.display = ''; syncHome();
  hitIds = new Set(); hitRank = new Map(); flowReset(); renderFlow(); updateStats();
  closeHistory(); renderHistory();
  $('chatInput').focus();
}
function openChat(id) {
  const c = chats.find(x => x.id === id); if (!c) return;
  stopSpeech();
  if (chatBusy) stopChat();
  saveCurrentChat();
  chatMsgs = c.msgs.slice(); currentChatId = c.id;
  renderMsgs(); closeHistory(); renderHistory();
}
function deleteChat(id, ev) {
  ev.stopPropagation();
  chats = chats.filter(x => x.id !== id); persistChats();
  if (id === currentChatId) { chatMsgs = []; currentChatId = null; $('chatMsgs').innerHTML = ''; $('welcome').style.display = ''; syncHome(); }
  renderHistory();
}
function downloadBlob(name, mime, text) {
  const blob = new Blob([text], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url; a.download = name;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
function exportChatsJson() {
  saveCurrentChat();
  if (!chats.length) { if (typeof showToast === 'function') showToast('No chats to export.', 'err'); return; }
  downloadBlob('mukesh-ai-chats.json', 'application/json', JSON.stringify(chats, null, 2));
  if (typeof showToast === 'function') showToast(`Exported ${chats.length} chat(s) as JSON.`, 'ok');
}
function exportChatsMarkdown() {
  saveCurrentChat();
  if (!chats.length) { if (typeof showToast === 'function') showToast('No chats to export.', 'err'); return; }
  const mdOut = chats.map(c => {
    const dt = new Date(c.ts || Date.now()).toISOString().slice(0, 10);
    const body = (c.msgs || []).map(m => `### ${m.role === 'user' ? 'User' : 'Assistant'}\n\n${m.content}`).join('\n\n');
    return `# ${c.title || 'Chat'} (${dt})\n\n${body}`;
  }).join('\n\n---\n\n');
  downloadBlob('mukesh-ai-chats.md', 'text/markdown;charset=utf-8', mdOut);
  if (typeof showToast === 'function') showToast(`Exported ${chats.length} chat(s) as Markdown.`, 'ok');
}
function importChatsFile(inp) {
  const f = inp.files[0]; inp.value = ''; if (!f) return;
  f.text().then(raw => {
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) throw new Error('Expected a JSON array of chats');
    const valid = parsed.filter(c =>
      c && typeof c === 'object' && Array.isArray(c.msgs) &&
      c.msgs.every(m => m && typeof m.role === 'string' && typeof m.content === 'string')
    );
    if (!valid.length) throw new Error('No valid chat entries found');
    const byId = new Map(chats.map(c => [String(c.id), c]));
    let added = 0;
    for (const c of valid) {
      const id = String(c.id || ('imp_' + Date.now() + '_' + Math.random().toString(36).slice(2, 6)));
      if (!byId.has(id)) added++;
      byId.set(id, { id, title: String(c.title || 'Imported chat').slice(0, 60), ts: Number(c.ts) || Date.now(), msgs: c.msgs });
    }
    chats = [...byId.values()].sort((a, b) => b.ts - a.ts).slice(0, 50);
    persistChats();
    renderHistory();
    if (typeof showToast === 'function') showToast(`Imported ${valid.length} chat(s) (${added} new).`, 'ok');
  }).catch(err => {
    if (typeof showToast === 'function') showToast('Import failed: ' + (err.message || err), 'err');
  });
}

function renderHistoryItems(query) {
  const list = $('histList');
  if (!list) return;
  list.innerHTML = '';
  if (!chats.length) {
    const em = document.createElement('div'); em.className = 'hist-empty'; em.textContent = 'No saved chats yet.';
    list.appendChild(em); return;
  }
  const q = String(query || '').trim().toLowerCase();
  const matched = q ? chats.filter(c => (c.title || '').toLowerCase().includes(q)) : chats;
  if (!matched.length) {
    const em = document.createElement('div'); em.className = 'hist-empty'; em.textContent = 'No chats match your search.';
    list.appendChild(em); return;
  }
  matched.forEach(c => {
    const d = document.createElement('div'); d.className = 'hist-item' + (c.id === currentChatId ? ' active' : '');
    d.onclick = () => openChat(c.id);
    d.innerHTML = '<span class="t">' + escHtml(c.title) + '</span><span class="d">' +
      new Date(c.ts).toLocaleDateString([], { month: 'short', day: 'numeric' }) + '</span>';
    const x = document.createElement('button'); x.className = 'x'; x.textContent = '✕'; x.title = 'Delete chat'; x.setAttribute('aria-label','Delete chat');
    x.onclick = ev => deleteChat(c.id, ev); d.appendChild(x);
    list.appendChild(d);
  });
}

function renderHistory() {
  const p = $('histPanel');
  const prevQ = $('histSearch') ? $('histSearch').value : '';
  p.innerHTML = '';
  const bar = document.createElement('div');
  bar.className = 'hist-tools';
  bar.innerHTML =
    '<button type="button" onclick="exportChatsJson()">Export JSON</button>' +
    '<button type="button" onclick="exportChatsMarkdown()">Export MD</button>' +
    '<button type="button" onclick="document.getElementById(\'histImportFile\').click()">Import JSON</button>' +
    '<input type="file" id="histImportFile" accept=".json,application/json" hidden onchange="importChatsFile(this)">';
  p.appendChild(bar);
  if (chats.length) {
    const inp = document.createElement('input');
    inp.type = 'search'; inp.id = 'histSearch'; inp.className = 'hist-search';
    inp.placeholder = 'Filter conversations…';
    inp.value = prevQ;
    inp.oninput = () => renderHistoryItems(inp.value);
    inp.onclick = ev => ev.stopPropagation();
    p.appendChild(inp);
  }
  const list = document.createElement('div');
  list.id = 'histList';
  p.appendChild(list);
  renderHistoryItems(prevQ);
}
function toggleHistory(ev) { ev.stopPropagation(); renderHistory(); $('histPanel').classList.toggle('open'); }
function closeHistory() { $('histPanel').classList.remove('open'); }
document.addEventListener('click', e => { if (!e.target.closest('#histPanel')) closeHistory(); });

// ── models + document toggle ──
async function loadModels() {
  const sel = $('chatModel'); let names = [];
  try {
    const r = await fetch(OLLAMA + '/api/tags'); const d = await r.json();
    names = (d.models || []).map(m => m.name).filter(n => !/embed/i.test(n));
  } catch (_) {}
  if (!names.length) names = ['llama3.2'];
  let saved = null; try { saved = localStorage.getItem('chatModel'); } catch (_) {}
  sel.innerHTML = names.map(n => '<option value="' + escHtml(n) + '">' + escHtml(n) + '</option>').join('');
  sel.value = names.includes(saved) ? saved : (names.find(n => n.startsWith('llama3.2')) || names[0]);
  sel.onchange = () => { try { localStorage.setItem('chatModel', sel.value); } catch (_) {} };
}
async function autoDocsToggle() {
  if (docsTouched) return;
  try { const r = await fetch(API + '/status'); const d = await r.json(); $('useDocs').checked = (d.docCount || 0) > 0; syncDocsIndicator(); } catch (_) {}
}

// ── retrieval from your documents (also highlights them on the map) ──
async function retrieveDocs(q) {
  try {
    const r = await fetch(API + '/doc/search', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ question: q, k: 3 }), signal: chatAbort.signal
    });
    const d = await r.json(); const cs = d.contexts || [];
    hitIds = new Set(); hitRank = new Map(); trace = null; $('replayBtn').style.visibility = 'hidden'; let sx = 0, sy = 0, sw = 0;
    cs.forEach((c, i) => {
      const pt = pcaPoints.find(p => p.item.category === 'doc' && c.title && c.title.startsWith(p.item.metadata));
      if (pt) { hitIds.add(pt.item.id); hitRank.set(pt.item.id, i + 1); const w = 1 / (i + 1); sx += pt.x * w; sy += pt.y * w; sw += w; }
    });
    if (sw > 0) queryPt = { x: sx / sw + (Math.random() - .5) * .015, y: sy / sw + (Math.random() - .5) * .015 };
    return cs;
  } catch (e) { if (e.name === 'AbortError') throw e; return []; }
}

// ── sending + streaming ──
function sendChat(textOverride) {
  if (chatBusy) return;
  if (voiceListening) stopVoiceInput();
  const inp = $('chatInput');
  const text = (textOverride !== undefined ? textOverride : inp.value).trim();
  const img = attached;
  if (!text && !img) return;
  inp.value = ''; growInput();
  $('welcome').style.display = 'none'; syncHome();
  const idx = chatMsgs.length;
  appendUserBubble(text, img ? img.dataUrl : null, idx);
  chatMsgs.push({ role: 'user', content: (text || 'Convert this screenshot') + (img ? ' [screenshot attached]' : '') });
  saveCurrentChat();
  if (img) { clearAttachment(); docRequest(text, img); } else runChat();
}

function addAssistantShell() {
  const el = document.createElement('div'); el.className = 'msg msg-a';
  el.innerHTML = '<div class="avatar">' + MARK + '</div><div class="body"><div class="md streaming"><span class="dots"><i></i><i></i><i></i></span></div><div class="srcs"></div><div class="acts"></div></div>';
  $('chatMsgs').appendChild(el); scrollDown(true);
  return { el, md: el.querySelector('.md'), srcs: el.querySelector('.srcs'), acts: el.querySelector('.acts') };
}

let speakingBtn = null;
function stopSpeech() {
  if (window.speechSynthesis) {
    try { window.speechSynthesis.cancel(); } catch (_) {}
  }
  if (speakingBtn) {
    speakingBtn.textContent = 'Listen';
    speakingBtn.classList.remove('speaking');
    speakingBtn = null;
  }
}
function toggleSpeak(text, btn) {
  if (!('speechSynthesis' in window) || typeof SpeechSynthesisUtterance === 'undefined') {
    btn.textContent = 'Unsupported';
    setTimeout(() => { btn.textContent = 'Listen'; }, 1500);
    return;
  }
  if (speakingBtn === btn) { stopSpeech(); return; }
  stopSpeech();
  const clean = String(text || '')
    .replace(/```[\s\S]*?```/g, ' Code block. ')
    .replace(/[`#*>_~]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
  if (!clean) return;
  const u = new SpeechSynthesisUtterance(clean);
  speakingBtn = btn;
  btn.textContent = 'Stop audio';
  btn.classList.add('speaking');
  u.onend = () => { if (speakingBtn === btn) stopSpeech(); };
  u.onerror = () => { if (speakingBtn === btn) stopSpeech(); };
  window.speechSynthesis.speak(u);
}

function addActions(shell, answer, elapsedMs) {
  shell.acts.innerHTML = '';
  if (answer) { const c = document.createElement('button'); c.textContent = 'Copy'; c.onclick = () => copyText(answer, c); shell.acts.appendChild(c); }
  if (answer && 'speechSynthesis' in window) { const sp = document.createElement('button'); sp.textContent = 'Listen'; sp.onclick = () => toggleSpeak(answer, sp); shell.acts.appendChild(sp); }
  const r = document.createElement('button'); r.className = 'regen'; r.textContent = 'Regenerate';
  r.onclick = () => regenerate(shell.el); shell.acts.appendChild(r);
  const pl = document.createElement('button'); pl.textContent = 'See how this was made'; pl.onclick = openPipeline; shell.acts.appendChild(pl);
  if (answer) { const sv = document.createElement('button'); sv.textContent = 'Save as…'; sv.onclick = () => answerSaveRow(shell, answer); shell.acts.appendChild(sv); }
  if (answer) {
    const words = answer.trim() ? answer.trim().split(/\s+/).length : 0;
    const sec = elapsedMs != null ? ` · ${(elapsedMs / 1000).toFixed(1)}s` : '';
    const meta = document.createElement('span');
    meta.className = 'ans-meta';
    meta.textContent = `${words} word${words === 1 ? '' : 's'}${sec}`;
    shell.acts.appendChild(meta);
  }
}
function regenerate(el) {
  if (chatBusy) return;
  if (chatMsgs.length && chatMsgs[chatMsgs.length - 1].role === 'assistant') chatMsgs.pop();
  el.remove(); runChat();
}

async function runChat() {
  document.querySelectorAll('.acts .regen').forEach(b => b.remove());
  const question = chatMsgs[chatMsgs.length - 1].content;
  const shell = addAssistantShell();
  flowStart(question, $('useDocs').checked);
  setBusy(true);
  chatAbort = new AbortController();
  const tStart = performance.now();
  let answer = '', errored = false, ctxs = [];
  try {
    if ($('useDocs').checked) {
      const tFind = performance.now(), raw = await retrieveDocs(question);
      ctxs = raw.filter(c => c && c.text);
      flowFound(raw, ctxs, performance.now() - tFind);
      if (ctxs.length) {
        shell.srcs.innerHTML = '<span>Sources:</span>' + ctxs.map(c =>
          '<span class="ctx-chip" title="' + escHtml(String(c.text).slice(0, 300)) + '">' + escHtml(c.title || 'document') + '</span>').join('');
      }
    }
    const sys = SYSTEM_PROMPT + (ctxs.length
      ? '\n\nDocument context:\n' + ctxs.map((c, i) => '[' + (i + 1) + '] ' + (c.title || 'document') + ':\n' + String(c.text).slice(0, 1500)).join('\n\n')
      : '');
    flowPrompt(sys.length, chatMsgs.slice(-20));
    const res = await fetch(OLLAMA + '/api/chat', {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, signal: chatAbort.signal,
      body: JSON.stringify({
        model: $('chatModel').value || 'llama3.2', stream: true, keep_alive: '30m', options: { num_ctx: 4096 },
        messages: [{ role: 'system', content: sys }, ...chatMsgs.slice(-20)]
      })
    });
    if (!res.ok) { const t = await res.text(); throw new Error(t || ('HTTP ' + res.status)); }
    const reader = res.body.getReader(), dec = new TextDecoder(); let buf = '';
    while (true) {
      const { done, value } = await reader.read(); if (done) break;
      buf += dec.decode(value, { stream: true });
      let nl;
      while ((nl = buf.indexOf('\n')) >= 0) {
        const line = buf.slice(0, nl).trim(); buf = buf.slice(nl + 1); if (!line) continue;
        let j; try { j = JSON.parse(line); } catch (_) { continue; }
        if (j.error) throw new Error(j.error);
        if (j.message && j.message.content) { answer += j.message.content; shell.md.innerHTML = md(answer); flowToken(answer); scrollDown(); }
      }
    }
  } catch (e) {
    if (e.name !== 'AbortError') {
      errored = true;
      const msg = (e && e.message) || String(e);
      const unreachable = /Failed to fetch|NetworkError|Load failed/i.test(msg);
      shell.md.innerHTML = (answer ? md(answer) : '') + '<p style="color:var(--red)">' +
        (unreachable ? 'Can’t reach Ollama via <code>' + OLLAMA + '</code>. Start Ollama with <code>ollama serve</code> and make sure the model is installed.' : escHtml(msg)) + '</p>';
    }
  }
  shell.md.classList.remove('streaming');
  const elapsedMs = performance.now() - tStart;
  if (answer) {
    chatMsgs.push({ role: 'assistant', content: answer, ms: Math.round(elapsedMs) });
    if (!errored) shell.md.innerHTML = md(answer);
  } else if (!errored) {
    shell.md.innerHTML = '<p style="color:var(--muted)">Stopped.</p>';
  }
  addActions(shell, answer, elapsedMs);
  flowFinish(answer, errored, ctxs.length);
  saveCurrentChat();
  setBusy(false); chatAbort = null;
  scrollDown(); $('chatInput').focus();
}

// ════════════════════════════════════════════════════════════
