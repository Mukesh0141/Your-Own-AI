// ════════════════════════════════════════════════════════════
//  DOCUMENT MANAGEMENT
// ════════════════════════════════════════════════════════════
async function checkOllamaStatus() {
  try {
    const r=await fetch(API+'/status'), d=await r.json(); updateDocsStrip(d.docCount);
    const badge=document.getElementById('ollamaBadge');
    const box=document.getElementById('ollamaStatus');
    if (d.ollamaAvailable) {
      badge.className='badge ok'; badge.textContent='Ollama connected';
      box.className='ollama-status ok';
      box.innerHTML=`<span style="color:var(--green)">● Online</span><br>`+
        `Embed: <span style="color:var(--docs)">${d.embedModel}</span><br>`+
        `Generate: <span style="color:var(--docs)">${d.genModel}</span><br>`+
        `Dims: <span style="color:var(--muted)">${d.docDims||'(first insert sets this)'}</span><br>`+
        `Documents: <span style="color:var(--text)">${d.docCount}</span>`;
    } else {
      badge.className='badge err'; badge.textContent='Ollama offline';
      box.className='ollama-status err';
      box.innerHTML=`<span style="color:var(--red)">● Offline</span><br><br>`+
        `To turn on document chat:<br>`+
        `<span style="color:var(--muted)">1. Install from ollama.com<br>`+
        `2. ollama pull nomic-embed-text<br>`+
        `3. ollama pull llama3.2</span>`;
    }
  } catch(_) {}
}

// ── FILE IMPORT: shared PDF / DOCX / TXT reader ──
async function extractFileText(f, onStatus) {
  let text = '';
  const name = f.name.toLowerCase();
  if (name.endsWith('.pdf')) {
    if (typeof pdfjsLib === 'undefined') throw new Error('PDF library not loaded (check internet)');
    pdfjsLib.GlobalWorkerOptions.workerSrc =
      'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js';
    const pdf = await pdfjsLib.getDocument({ data: await f.arrayBuffer() }).promise;
    for (let p = 1; p <= pdf.numPages; p++) {
      if (onStatus) onStatus('Reading page ' + p + ' of ' + pdf.numPages + '…');
      const page = await pdf.getPage(p);
      const content = await page.getTextContent();
      text += content.items.map(i => i.str).join(' ') + '\n';
    }
  } else if (name.endsWith('.docx')) {
    if (typeof mammoth === 'undefined') throw new Error('DOCX library not loaded (check internet)');
    text = (await mammoth.extractRawText({ arrayBuffer: await f.arrayBuffer() })).value;
  } else {
    text = await f.text();
  }
  return text.replace(/\s+/g, ' ').trim();
}

async function loadFile(inp) {
  const f = inp.files[0]; if (!f) return;
  const status = document.getElementById('insertStatus');
  status.textContent = 'Reading ' + f.name + '…';
  try {
    const text = await extractFileText(f, msg => { status.textContent = msg; });
    if (!text) {
      status.innerHTML = '<span style="color:var(--red)">No text found. Is this a scanned PDF?</span>';
      return;
    }
    document.getElementById('docTitle').value = f.name.replace(/\.[^.]+$/, '');
    document.getElementById('docText').value = text;
    status.textContent = 'Loaded ' + text.split(' ').length + ' words. Click “Embed and add”.';
  } catch (e) {
    status.innerHTML = '<span style="color:var(--red)">Could not read this file: ' + (e.message || e) + '</span>';
  }
}

async function quickAddDocFile(inp) {
  const f = inp.files[0]; if (!f) return;
  const say = (msg, err) => {
    const h = document.querySelector('.composer-hint');
    if (h) {
      h.textContent = msg;
      h.style.color = err ? 'var(--red)' : 'var(--docs)';
      clearTimeout(h._t);
      h._t = setTimeout(() => { h.textContent = 'Enter to send. Shift+Enter for a new line. Runs locally with Ollama.'; h.style.color = ''; }, 4500);
    }
    if (typeof showToast === 'function' && !msg.startsWith('Reading ')) {
      showToast(msg, err ? 'err' : 'ok');
    }
  };
  say('Reading ' + f.name + '…');
  try {
    const text = await extractFileText(f, msg => say(msg));
    if (!text) { say('No text found in ' + f.name + '.', true); return; }
    const title = f.name.replace(/\.[^.]+$/, '');
    say('Embedding ' + title + '…');
    const r = await fetch(API + '/doc/insert', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ title, text })
    });
    const d = await r.json();
    if (d.error) { say(d.error, true); return; }
    fetch(API + '/insert', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ metadata: title, category: 'doc', embedding: textToEmbedding(title + ' ' + text) })
    }).then(() => { loadItems().then(loadHNSW); });
    $('useDocs').checked = true; docsTouched = true; syncDocsIndicator();
    loadDocList(); checkOllamaStatus();
    say('Added “' + title + '” (' + d.chunks + ' chunks) — ready to ask!');
  } catch (e) {
    say('Could not add file: ' + (e.message || e), true);
  }
}

async function insertDocument() {
  const title=document.getElementById('docTitle').value.trim();
  const text=document.getElementById('docText').value.trim();
  const btn=document.getElementById('insertDocBtn');
  const status=document.getElementById('insertStatus');
  if(!title||!text){status.textContent='Add a title and some text first.';return;}

  btn.disabled=true; btn.textContent='Embedding…';
  status.innerHTML='<span style="color:var(--muted)">Calling Ollama nomic-embed-text…</span>';

  try {
    const r=await fetch(API+'/doc/insert',{
      method:'POST', headers:{'Content-Type':'application/json'},
      body:JSON.stringify({title,text})
    });
    const d=await r.json();
    if (d.error) {
      status.innerHTML=`<span style="color:var(--red)">${d.error}</span>`;
    } else {
      status.innerHTML=`<span style="color:var(--green)">Added ${d.chunks} chunk(s) with ${d.dims}-dimension embeddings.</span>`;
      document.getElementById('docTitle').value='';
      document.getElementById('docText').value='';
      document.getElementById('docFile').value='';

          // Insert a 16D fake vector into the visualizer DB so it shows up on the map
          const emb16 = textToEmbedding(title + ' ' + text);
          fetch(API+'/insert', {
            method:'POST', headers:{'Content-Type':'application/json'},
            body:JSON.stringify({metadata: title, category: 'doc', embedding: emb16})
          }).then(() => { loadItems().then(loadHNSW); });

      loadDocList(); checkOllamaStatus();
    }
  } catch(_) {
    status.innerHTML='<span style="color:var(--red)">Can’t reach the server.</span>';
  }
  btn.disabled=false; btn.textContent='Embed and add';
}

let cachedDocs = [];

function renderDocCards() {
  const list = document.getElementById('docList');
  if (!list) return;
  if (!cachedDocs.length) {
    list.innerHTML = '<div class="empty">No documents yet. Add one on the left, then ask about it in the chat.</div>';
    return;
  }
  const q = (document.getElementById('docFilter')?.value || '').trim().toLowerCase();
  const filtered = q
    ? cachedDocs.filter(d => (d.title || '').toLowerCase().includes(q) || (d.preview || '').toLowerCase().includes(q))
    : cachedDocs;
  if (!filtered.length) {
    list.innerHTML = '<div class="empty">No stored chunks match your filter.</div>';
    return;
  }
  list.innerHTML = filtered.map(d => `
      <div class="dcard">
        <div class="dcard-title">${escHtml(d.title)}</div>
        <div class="dcard-preview">${escHtml(d.preview)}</div>
        <div class="dcard-foot">
          <span class="dcard-words">${d.words} words</span>
          <div class="dcard-actions">
            <button type="button" class="inspect-btn" onclick="inspectDoc(${d.id})">Inspect</button>
            <button type="button" class="del" onclick="deleteDoc(${d.id})">Delete</button>
          </div>
        </div>
      </div>`).join('');
}

async function loadDocList() {
  try {
    const r = await fetch(API + '/doc/list'), docs = await r.json();
    cachedDocs = Array.isArray(docs) ? docs : [];
    document.getElementById('docCountLabel').textContent = cachedDocs.length;
    updateDocsStrip(cachedDocs.length);
    renderDocCards();
  } catch(_) {}
}

async function inspectDoc(id) {
  try {
    const r = await fetch(`${API}/doc/chunks/${id}`);
    if (!r.ok) {
      if (typeof showToast === 'function') showToast('Could not load chunk #' + id, 'err');
      return;
    }
    const d = await r.json();
    $('chunkModalTitle').textContent = d.title || ('Chunk #' + id);
    $('chunkModalMeta').textContent = `ID #${d.id} · ${d.words} words · ${d.dims || 0}D embedding`;
    $('chunkModalBody').textContent = d.text || '';
    $('chunkModal').hidden = false;
  } catch (_) {
    if (typeof showToast === 'function') showToast('Could not reach server to inspect chunk.', 'err');
  }
}

function closeChunkModal() {
  const m = $('chunkModal');
  if (m) m.hidden = true;
}

async function deleteDoc(id) {
  try {
    const r = await fetch(`${API}/doc/delete/${id}`, { method: 'DELETE' });
    loadDocList(); checkOllamaStatus();
    if (typeof showToast === 'function') showToast(r.ok ? 'Document chunk deleted.' : 'Chunk not found.', r.ok ? 'ok' : 'err');
  } catch(_) {
    if (typeof showToast === 'function') showToast('Could not delete document.', 'err');
  }
}

