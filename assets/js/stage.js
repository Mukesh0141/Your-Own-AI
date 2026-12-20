// ════════════════════════════════════════════════════════════
//  STATE
// ════════════════════════════════════════════════════════════
let allItems = [], pcaPoints = [], hitIds = new Set(), queryPt = null;
let hoverItem = null, pulse = 0, selAlgo = 'hnsw', searchResults = [];

// ════════════════════════════════════════════════════════════
//  TABS
// ════════════════════════════════════════════════════════════
// ════════════════════════════════════════════════════════════
//  TEXT → 16-D EMBEDDING (for demo vectors)
// ════════════════════════════════════════════════════════════
const KW = {
  cs:     ['algorithm','data','tree','graph','array','linked','hash','stack','queue','sort','binary','dynamic','programming','recursion','complexity','pointer','node','search','insert','bfs','dfs','heap','trie'],
  math:   ['calculus','matrix','probability','theorem','integral','derivative','linear','algebra','equation','function','prime','modular','combinatorics','permutation','eigenvalue','statistics','proof'],
  food:   ['food','pizza','sushi','ramen','pasta','recipe','cook','eat','restaurant','dish','ingredient','flavor','spice','noodle','bread','croissant','taco','fish','rice','soup'],
  sports: ['sport','basketball','football','tennis','chess','swim','game','play','score','team','athlete','competition','match','tournament','olympic','dribble','tackle','serve']
};

function textToEmbedding(text) {
  const t = text.toLowerCase(), ws = t.split(/\s+/);
  const s = {cs:0,math:0,food:0,sports:0};
  for (const w of ws)
    for (const [cat, kws] of Object.entries(KW))
      for (const kw of kws) if (w.includes(kw)||kw.startsWith(w)) { s[cat]+=0.35; break; }
  const mx = Math.max(...Object.values(s), 0.01);
  const n = v => Math.min(v/mx*0.88, 0.94);
  const jitter = () => (Math.random()-.5)*.04;
  const emb = new Array(16).fill(0.08);
  const fill = (i,score) => {
    if (score<.01) return;
    const b = n(score);
    emb[i]=Math.max(.05,b+jitter()); emb[i+1]=Math.max(.05,b+jitter());
    emb[i+2]=Math.max(.05,b*.92+jitter()); emb[i+3]=Math.max(.05,b*.87+jitter());
  };
  fill(0,s.cs); fill(4,s.math); fill(8,s.food); fill(12,s.sports);
  return emb;
}

// ════════════════════════════════════════════════════════════
//  PCA
// ════════════════════════════════════════════════════════════
function pca2D(embs) {
  let seed = 7; const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
  const n = embs.length, d = embs[0].length;
  if (n < 2) return embs.map(() => [0,0]);
  const mean = new Array(d).fill(0);
  for (const e of embs) for (let i=0;i<d;i++) mean[i]+=e[i]/n;
  const X = embs.map(e => e.map((v,i)=>v-mean[i]));
  function powerIter(X,excl) {
    let v = new Array(d).fill(0).map(()=>rnd()-.5);
    if (excl) { let dot=v.reduce((s,vi,i)=>s+vi*excl[i],0); v=v.map((vi,i)=>vi-dot*excl[i]); }
    let nrm = Math.sqrt(v.reduce((s,vi)=>s+vi*vi,0));
    v = v.map(vi=>vi/nrm);
    for (let it=0;it<200;it++) {
      const Xv=X.map(xi=>xi.reduce((s,xij,j)=>s+xij*v[j],0));
      const nv=new Array(d).fill(0);
      for (let k=0;k<n;k++) for (let j=0;j<d;j++) nv[j]+=X[k][j]*Xv[k];
      if (excl) { let dot=nv.reduce((s,vi,i)=>s+vi*excl[i],0); for (let i=0;i<d;i++) nv[i]-=dot*excl[i]; }
      nrm=Math.sqrt(nv.reduce((s,vi)=>s+vi*vi,0));
      if (nrm<1e-10) break;
      const prev=v.slice(); v=nv.map(vi=>vi/nrm);
      if (v.reduce((s,vi,i)=>s+(vi-prev[i])**2,0)<1e-12) break;
    }
    return v;
  }
  const pc1=powerIter(X,null), pc2=powerIter(X,pc1);
  return X.map(x=>[x.reduce((s,v,i)=>s+v*pc1[i],0),x.reduce((s,v,i)=>s+v*pc2[i],0)]);
}

// ════════════════════════════════════════════════════════════
//  THE STAGE  — one canvas, four ways to see what the search is doing
//    Map       : where every vector sits in meaning-space (2D PCA)
//    HNSW graph: stacked layers, with the search path hopping down them
//    KD-tree   : the binary tree, with visited and skipped branches
//    RAG flow  : the document-chat pipeline (HTML, see "RAG PIPELINE" below)
// ════════════════════════════════════════════════════════════
const CAT_NAME = { cs:'Algorithms', math:'Mathematics', food:'Food and cooking', sports:'Sports and games', doc:'Your documents' };
const ALGO_VIEW = { hnsw:'graph', kdtree:'tree', bruteforce:'map' };
const ALGO_INFO = {
  hnsw:       'Hops through stacked layers of a graph, from sparse to dense. Very fast on large collections, but the answer is approximate.',
  kdtree:     'A binary tree that splits the vectors one dimension at a time and skips whole branches. Exact, but it slows down as dimensions grow.',
  bruteforce: 'Compares your query with every single vector. Always exact, and the slowest as the collection grows.'
};
const VIEWS = {
  map:   { title:'Meaning map',
           text:'Every dot is a piece of text turned into 16 numbers, then flattened to 2D so you can see it. Dots that sit close together mean similar things.',
           idle:'Hover a dot to read it, or click anywhere on the map to query that neighborhood.' },
  graph: { title:'HNSW graph',
           text:'Vectors live on stacked layers. The top layer holds a few vectors with long links, and each layer down adds more. A search enters at the top, hops toward your query, then drops a layer.',
           idle:'Run a search to watch it travel down the layers.' },
  tree:  { title:'KD-tree',
           text:'A binary tree. Each circle splits the vectors on one dimension: smaller values go left, the rest go right. A search follows the branch your query falls in, and skips branches that cannot hold a closer vector.',
           idle:'Run a search to watch it walk the tree.' },
  flow:  { title:'RAG pipeline',
           text:'RAG means the model reads passages from your own documents before it answers, instead of guessing. Each step runs live when you ask a question in Ask AI.',
           idle:'' }
};

const DIST = {
  cosine: (a,b) => { let d=0,x=0,y=0; for (let i=0;i<a.length;i++){ d+=a[i]*b[i]; x+=a[i]*a[i]; y+=b[i]*b[i]; } return (x<1e-9||y<1e-9) ? 1 : 1 - d/(Math.sqrt(x)*Math.sqrt(y)); },
  euclidean: (a,b) => { let s=0; for (let i=0;i<a.length;i++){ const d=a[i]-b[i]; s+=d*d; } return Math.sqrt(s); },
  manhattan: (a,b) => { let s=0; for (let i=0;i<a.length;i++) s+=Math.abs(a[i]-b[i]); return s; },
  chebyshev: (a,b) => { let m=0; for (let i=0;i<a.length;i++) m=Math.max(m, Math.abs(a[i]-b[i])); return m; }
};

// ── state ──
let view = 'map', viewPinned = false, lastDataView = 'map', serverUp = true, activeCatFilter = null;
function toggleCatFilter(cat, btn) {
  activeCatFilter = (activeCatFilter === cat) ? null : cat;
  const wrap = $('legendFloat');
  if (wrap) {
    wrap.classList.toggle('filtering', !!activeCatFilter);
    wrap.querySelectorAll('.legend-chip').forEach(b => b.classList.toggle('on', b.dataset.cat === activeCatFilter));
  }
}
let ptById = new Map(), embById = new Map(), kd = null, hg = null, clusters = [];
let trace = null, hitRank = new Map(), hoverNode = null;
let W = 0, H = 0, dpr = 1, targets = [];
const reduceMotion = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;
const sc = document.getElementById('scatter'), ctx = sc.getContext('2d');
const bgc = document.createElement('canvas');
let bounds = { minX:-1, maxX:1, minY:-1, maxY:1 };

// ── small helpers ──
const hexA = (hex, a) => { const n = parseInt(hex.slice(1), 16); return 'rgba(' + (n>>16) + ',' + ((n>>8)&255) + ',' + (n&255) + ',' + a + ')'; };
const short = (s, n) => { s = String(s || ''); return s.length > n ? s.slice(0, n-1) + '…' : s; };
const ease = t => { t = Math.max(0, Math.min(1, t)); return t < .5 ? 2*t*t : 1 - Math.pow(-2*t + 2, 2) / 2; };
const lerp = (a, b, t) => a + (b - a) * t;
const labelOf = id => { const p = ptById.get(id); return p ? p.item.metadata : '#' + id; };
const fmtUs = us => us < 1000 ? us + ' μs' : (us / 1000).toFixed(2) + ' ms';
const fmtMs = ms => ms < 1000 ? Math.round(ms) + ' ms' : (ms / 1000).toFixed(1) + ' s';
function setText(id, t) { const el = $(id); if (el._t !== t) { el._t = t; el.textContent = t; } }
const colOf = item => COL[item.category] || COL.default;

function resize() {
  const r = $('stageBody').getBoundingClientRect(); if (!r.width || !r.height) return;
  dpr = Math.min(window.devicePixelRatio || 1, 2); W = r.width; H = r.height;
  sc.width = Math.round(W * dpr); sc.height = Math.round(H * dpr);
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  bgc.width = sc.width; bgc.height = sc.height;
  const b = bgc.getContext('2d'); b.setTransform(dpr, 0, 0, dpr, 0, 0);
  b.fillStyle = INK.bg; b.fillRect(0, 0, W, H);
  b.fillStyle = INK.grid;
  for (let x = 22; x < W; x += 28) for (let y = 22; y < H; y += 28) b.fillRect(x, y, 1.2, 1.2);
}
window.addEventListener('resize', resize);
if (window.ResizeObserver) new ResizeObserver(resize).observe($('stageBody'));

// ── view switching ──
function setView(v, pin) {
  view = v; if (pin) viewPinned = true; if (v !== 'flow') lastDataView = v;
  document.querySelectorAll('#viewSeg button').forEach(b => b.classList.toggle('on', b.dataset.view === v));
  $('flow').classList.toggle('on', v === 'flow');
  sc.style.visibility = v === 'flow' ? 'hidden' : 'visible';
  sc.style.cursor = v === 'map' ? 'crosshair' : 'default';
  $('legendFloat').style.display = v === 'flow' ? 'none' : '';
  $('replayBtn').style.visibility = (v === 'flow' || !trace) ? 'hidden' : 'visible';
  hoverNode = null; $('tip').style.display = 'none';
  if (v === 'flow') renderFlow();
  updateCaption();
}
function updateCaption() { const v = VIEWS[view]; setText('capTitle', v.title); setText('capText', v.text); updateStats(); }
const statChip = (k, v) => '<span class="stat">' + k + ': ' + v + '</span>';
function updateStats() {
  let html = '', note = '';
  if (view === 'flow') {
    const t = flow.timing;
    if (t.find != null)  html += statChip('Find passages', fmtMs(t.find));
    if (t.first != null) html += statChip('First word', fmtMs(t.first));
    if (t.total != null) html += statChip('Total', fmtMs(t.total));
  } else if (trace) {
    html += statChip('Looked at', '<b>' + trace.touched + '</b> of ' + trace.n + ' vectors');
    if (trace.n - trace.touched > 0) html += statChip('Skipped', '<b>' + (trace.n - trace.touched) + '</b> without checking');
    html += statChip('Search time', fmtUs(trace.latencyUs));
    if (trace.algo === 'hnsw' && trace.touched >= trace.n * .9)
      note = 'With only ' + trace.n + ' vectors there is little to skip. On millions of vectors, HNSW looks at a tiny fraction.';
    if (trace.algo === 'bruteforce') note = 'Brute force always checks every vector. That is why it is exact, and why it gets slow.';
  }
  $('capStats').innerHTML = html; setText('capNote', note);
}

// ── data: vectors, PCA layout, KD-tree, HNSW graph ──
async function loadItems() {
  try {
    const r = await fetch(API + '/items'); const items = await r.json();
    const sameSet = items.length === allItems.length && items.every((it, i) => allItems[i] && allItems[i].id === it.id);
    allItems = items; serverUp = true;
    if (!sameSet) { trace = null; $('replayBtn').style.visibility = 'hidden'; }
    if (allItems.length >= 2) {
      const coords = pca2D(allItems.map(v => v.embedding));
      pcaPoints = allItems.map((item, i) => ({ x:coords[i][0], y:coords[i][1], item }));
      let x0=Infinity, x1=-Infinity, y0=Infinity, y1=-Infinity;
      for (const p of pcaPoints) { x0=Math.min(x0,p.x); x1=Math.max(x1,p.x); y0=Math.min(y0,p.y); y1=Math.max(y1,p.y); }
      const px = (x1-x0)*.12 || .1, py = (y1-y0)*.12 || .1;
      bounds = { minX:x0-px, maxX:x1+px, minY:y0-py, maxY:y1+py };
      for (const p of pcaPoints) { p.u = (p.x-bounds.minX)/(bounds.maxX-bounds.minX); p.v = (p.y-bounds.minY)/(bounds.maxY-bounds.minY); }
    } else pcaPoints = [];
    ptById = new Map(pcaPoints.map(p => [p.item.id, p]));
    embById = new Map(allItems.map(v => [v.id, v.embedding]));
    kd = kdBuild(allItems.slice().sort((a, b) => a.id - b.id));
    const by = {};
    for (const p of pcaPoints) (by[p.item.category] = by[p.item.category] || []).push(p);
    clusters = Object.entries(by).map(([cat, ps]) => ({ cat, u: ps.reduce((s,p)=>s+p.u,0)/ps.length, v: Math.max(...ps.map(p=>p.v)) }));
    $('statsLabel').textContent = allItems.length + ' vectors, ' + DIMS + ' dimensions';
  } catch (_) { serverUp = false; $('statsLabel').textContent = 'server offline'; }
}

function kdBuild(items) {
  let root = null; const nodes = [], byId = new Map();
  for (const it of items) {
    const nd = { item: it, left: null, right: null, depth: 0, ax: 0, ix: 0 };
    if (!root) root = nd;
    else {
      let c = root;
      for (;;) {
        const goLeft = it.embedding[c.ax] < c.item.embedding[c.ax];
        const nx = goLeft ? c.left : c.right;
        if (!nx) { nd.depth = c.depth + 1; nd.ax = nd.depth % DIMS; if (goLeft) c.left = nd; else c.right = nd; break; }
        c = nx;
      }
    }
    nodes.push(nd); byId.set(it.id, nd);
  }
  let ix = 0, maxDepth = 0;
  (function walk(n) { if (!n) return; walk(n.left); n.ix = ix++; maxDepth = Math.max(maxDepth, n.depth); walk(n.right); })(root);
  return { root, nodes, byId, n: ix, maxDepth };
}
function subtreeIds(n, out) { out = out || []; if (!n) return out; out.push(n.item.id); subtreeIds(n.left, out); subtreeIds(n.right, out); return out; }

async function loadHNSW() {
  try {
    const r = await fetch(API + '/hnsw-info'), d = await r.json();
    hg = buildGraph(d);
    const maxN = d.nodesPerLayer[0] || 1;
    $('layers').innerHTML = d.nodesPerLayer.map((cnt, lyr) => {
      const pct = Math.max((cnt/maxN)*100, 2), edg = d.edgesPerLayer[lyr] || 0;
      return '<div class="lrow"><div class="lnum">L' + lyr + '</div><div class="ltrack"><div class="lfill" style="width:' + pct + '%"></div></div><div class="lcount">' + cnt + ' nodes, ' + edg + ' links</div></div>';
    }).reverse().join('') || '<div class="empty">Empty</div>';
  } catch (_) {}
}
function buildGraph(d) {
  if (!d.nodes || !d.nodes.length || d.topLayer < 0) return null;
  const top = d.topLayer, adj = [], und = [], seen = [];
  for (let l = 0; l <= top; l++) { adj.push(new Map()); und.push([]); seen.push(new Set()); }
  for (const e of d.edges) {
    if (!adj[e.lyr]) continue;
    // /hnsw-info lists each link once (src < dst), so store it both ways
    for (const [x, y] of [[e.src, e.dst], [e.dst, e.src]]) {
      if (!adj[e.lyr].has(x)) adj[e.lyr].set(x, []);
      adj[e.lyr].get(x).push(y);
    }
    const a = Math.min(e.src, e.dst), b = Math.max(e.src, e.dst), key = a * 100003 + b;
    if (!seen[e.lyr].has(key)) { seen[e.lyr].add(key); und[e.lyr].push([a, b]); }
  }
  const maxL = new Map(d.nodes.map(n => [n.id, n.maxLyr]));
  let entry = null;
  for (const n of d.nodes) if (n.maxLyr === top && (entry === null || n.id < entry)) entry = n.id;
  return { top, adj, und, maxL, entry };
}

// ── search traces: the algorithms re-run in the browser so we can show their path ──
function traceKD(q, k, dist) {
  const steps = [], heap = [];
  (function rec(n) {
    if (!n) return;
    const e = n.item.embedding, dn = dist(q, e), ax = n.ax, diff = q[ax] - e[ax];
    if (heap.length < k || dn < heap[0].d) { heap.push({ d: dn, id: n.item.id }); heap.sort((a, b) => b.d - a.d); if (heap.length > k) heap.shift(); }
    const at = { id: n.item.id };
    steps.push({ kind:'visit', id:n.item.id, ax, diff, dir: diff < 0 ? 'left' : 'right', at, touch:[at], dur:520 });
    const closer = diff < 0 ? n.left : n.right, farther = diff < 0 ? n.right : n.left;
    rec(closer);
    if (heap.length < k || Math.abs(diff) < heap[0].d) rec(farther);
    else if (farther) steps.push({ kind:'prune', id:farther.item.id, by:n.item.id, sub:subtreeIds(farther), touch:[], dur:520 });
  })(kd.root);
  return steps;
}
function traceHNSW(q, k, dist) {
  const g = hg; if (!g || g.entry == null) return null;
  const E = id => embById.get(id), steps = [];
  let ep = g.entry;
  const P = (id, lyr) => ({ id, lyr });
  steps.push({ kind:'enter', lyr:g.top, id:ep, from:P(ep,g.top), to:P(ep,g.top), at:P(ep,g.top), touch:[P(ep,g.top)], dur:500 });
  for (let l = g.top; l > 0; l--) {
    let cur = ep, curD = dist(q, E(cur));
    for (;;) {
      let best = null, bd = curD; const seen = [];
      for (const nb of (g.adj[l].get(cur) || [])) { const e = E(nb); if (!e) continue; seen.push(P(nb, l)); const d = dist(q, e); if (d < bd) { bd = d; best = nb; } }
      if (best == null) break;
      steps.push({ kind:'hop', lyr:l, from:P(cur,l), to:P(best,l), at:P(best,l), touch:seen, d:bd, dur:700 });
      cur = best; curD = bd;
    }
    steps.push({ kind:'drop', lyr:l, id:cur, from:P(cur,l), to:P(cur,l-1), at:P(cur,l-1), touch:[P(cur,l-1)], dur:700 });
    ep = cur;
  }
  const ef = Math.max(50, k), vis = new Set([ep]);
  let cands = [{ d: dist(q, E(ep)), id: ep }], found = [cands[0]], prev = P(ep, 0);
  const worst = () => found.reduce((m, x) => Math.max(m, x.d), -Infinity);
  while (cands.length) {
    cands.sort((a, b) => a.d - b.d); const c = cands.shift();
    if (found.length >= ef && c.d > worst()) break;
    const examined = [];
    for (const nb of (g.adj[0].get(c.id) || [])) {
      if (vis.has(nb)) continue; const e = E(nb); if (!e) continue;
      vis.add(nb); examined.push(P(nb, 0)); const nd = dist(q, e);
      if (found.length < ef || nd < worst()) {
        cands.push({ d: nd, id: nb }); found.push({ d: nd, id: nb });
        if (found.length > ef) { found.sort((a, b) => b.d - a.d); found.shift(); }
      }
    }
    steps.push({ kind:'expand', id:c.id, from:prev, to:P(c.id,0), at:P(c.id,0), touch:[P(c.id,0), ...examined], dur:320 });
    prev = P(c.id, 0);
  }
  return steps;
}
function traceBrute(q, dist) {
  return allItems.slice().sort((a, b) => a.id - b.id).map(it => ({ kind:'scan', id:it.id, d:dist(q, it.embedding), at:{ id:it.id }, touch:[{ id:it.id }], dur:120 }));
}
function buildTrace(algo, q, k, metric, latencyUs) {
  if (!allItems.length) return null;
  const dist = DIST[metric] || DIST.cosine; let steps = null;
  try {
    if (algo === 'kdtree' && kd && kd.root) steps = traceKD(q, k, dist);
    else if (algo === 'hnsw') steps = traceHNSW(q, k, dist);
    else if (algo === 'bruteforce') steps = traceBrute(q, dist);
  } catch (_) { steps = null; }
  if (!steps || !steps.length) return null;
  steps.push({ kind:'done', touch:[], dur:0 });
  const tr = { algo, k, n: allItems.length, latencyUs, steps, times: [], visit: new Map(), visitL: new Map(), prunedAt: new Map(), t0: performance.now() };
  let t = 0, prevTo = null;
  steps.forEach((s, i) => {
    tr.times.push(t); t += s.dur;
    if (s.to) prevTo = s.to; else if (prevTo) { s.from = prevTo; s.to = prevTo; }
    (s.touch || []).forEach(p => {
      if (!tr.visit.has(p.id)) tr.visit.set(p.id, i);
      if (p.lyr != null && !tr.visitL.has(p.id + '@' + p.lyr)) tr.visitL.set(p.id + '@' + p.lyr, i);
    });
    if (s.kind === 'prune') s.sub.forEach(id => { if (!tr.prunedAt.has(id)) tr.prunedAt.set(id, i); });
  });
  tr.touched = tr.visit.size;
  return tr;
}
function progress(now) {
  if (!trace) return { i:-1, p:0, done:true, none:true };
  const T = trace.times, last = T.length - 1, e = reduceMotion ? 1e12 : now - trace.t0;
  if (e >= T[last]) return { i:last, p:1, done:true };
  let i = 0; while (i < last && T[i+1] <= e) i++;
  const dur = T[i+1] - T[i];
  return { i, p: dur > 0 ? Math.max(0, Math.min(1, (e - T[i]) / dur)) : 1, done:false };
}
function stepText(s) {
  const L = id => '“' + short(labelOf(id), 30) + '”';
  switch (s.kind) {
    case 'scan':   return 'Comparing with ' + L(s.id) + '. Distance ' + s.d.toFixed(3) + '.';
    case 'visit':  return 'At ' + L(s.id) + ', which splits on dimension ' + (s.ax + 1) + '. Your query is ' + (s.diff < 0 ? 'below' : 'at or above') + ' it, so go ' + s.dir + ' first.';
    case 'prune':  return 'Skipping a whole branch under ' + L(s.by) + ': nothing in it can beat the current ' + trace.k + 'th best match.';
    case 'enter':  return 'Layer ' + s.lyr + ': start at the entry point, ' + L(s.id) + '.';
    case 'hop':    return 'Layer ' + s.lyr + ': hop to ' + L(s.to.id) + ', which is closer to your query.';
    case 'drop':   return 'Layer ' + s.lyr + ': nothing closer here. Drop to layer ' + (s.lyr - 1) + ' from ' + L(s.from.id) + '.';
    case 'expand': return 'Layer 0: check the neighbours of ' + L(s.id) + '.';
    default:       return 'Done. The ' + trace.k + ' closest vectors are numbered.';
  }
}
function startReplay() {
  if (!trace) return; trace.t0 = performance.now();
  $('replayBtn').style.visibility = view === 'flow' ? 'hidden' : 'visible';
}

// ── drawing helpers ──
function note(txt) { label(txt, 22, 24, { font:'12.5px "Plus Jakarta Sans", sans-serif', color:INK.muted }); }
function label(txt, x, y, o) {
  o = o || {}; ctx.font = o.font || '12px "Plus Jakarta Sans", sans-serif'; ctx.textAlign = o.align || 'left'; ctx.textBaseline = 'middle';
  if (o.halo !== false) { ctx.lineWidth = 4; ctx.lineJoin = 'round'; ctx.strokeStyle = INK.bg; ctx.strokeText(txt, x, y); }
  ctx.fillStyle = o.color || INK.text; ctx.fillText(txt, x, y);
}
function glow(x, y, r, col, a) {
  const g = ctx.createRadialGradient(x, y, 0, x, y, r * 3.4);
  g.addColorStop(0, hexA(col, .30 * a)); g.addColorStop(1, hexA(col, 0));
  ctx.fillStyle = g; ctx.beginPath(); ctx.arc(x, y, r * 3.4, 0, 6.2832); ctx.fill();
  ctx.globalAlpha = a; ctx.fillStyle = col; ctx.beginPath(); ctx.arc(x, y, r, 0, 6.2832); ctx.fill(); ctx.globalAlpha = 1;
}
function ring(x, y, r, col, w, a) { ctx.globalAlpha = a == null ? 1 : a; ctx.strokeStyle = col; ctx.lineWidth = w || 1.5; ctx.beginPath(); ctx.arc(x, y, r, 0, 6.2832); ctx.stroke(); ctx.globalAlpha = 1; }
function emptyMsg(a, b) {
  label(a, W/2, H/2 - 12, { font:'600 21px "Plus Jakarta Sans", sans-serif', color:INK.text, align:'center', halo:false });
  if (b) label(b, W/2, H/2 + 18, { font:'13.5px "Plus Jakarta Sans", sans-serif', color:INK.muted, align:'center', halo:false });
}
function queryUV() { if (!queryPt) return null; return [(queryPt.x - bounds.minX)/(bounds.maxX - bounds.minX), (queryPt.y - bounds.minY)/(bounds.maxY - bounds.minY)]; }
function drawQuery(x, y, now) {
  const pr = reduceMotion ? 0 : Math.sin(now / 320) * 2;
  ring(x, y, 12 + pr, INK.coral, 1.5, .55);
  ctx.fillStyle = INK.text; ctx.strokeStyle = INK.coral; ctx.lineWidth = 2.5;
  ctx.beginPath(); ctx.moveTo(x, y - 7); ctx.lineTo(x + 7, y); ctx.lineTo(x, y + 7); ctx.lineTo(x - 7, y); ctx.closePath(); ctx.fill(); ctx.stroke();
  label('your query', x + 16, y, { font:'600 13px "Plus Jakarta Sans", sans-serif', color:INK.text });
}
function seen(id, pr) { return trace && trace.visit.has(id) && trace.visit.get(id) <= pr.i; }
function showHits(pr) { return !trace || pr.done; }

// ── frame loop ──
function frame(now) {
  requestAnimationFrame(frame);
  if (!W) { resize(); return; }
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, W, H); ctx.drawImage(bgc, 0, 0, W, H);
  targets.length = 0;
  const pr = progress(now);
  if (view === 'flow') { setText('capStep', ''); return; }
  if (!serverUp) { emptyMsg('Can’t reach the server at localhost:8080', 'Start the C++ backend, then reload this page.'); return; }
  if (!pcaPoints.length) { emptyMsg('Loading vectors…'); return; }
  if (view === 'map') drawMap(now, pr); else if (view === 'graph') drawGraph(now, pr); else drawTree(now, pr);
  // live step text under the stage
  let step = VIEWS[view].idle;
  if (trace) { const s = trace.steps[Math.max(pr.i, 0)]; step = stepText(s); }
  setText('capStep', step);
}

// ── MAP ──
function mapXY(u, v) { const L = 56, R = 56, T = 48, B = 64; return [L + u * (W - L - R), H - B - v * (H - T - B)]; }
function drawMap(now, pr) {
  const placed = [];
  ctx.font = '600 19px "Plus Jakarta Sans", sans-serif';
  for (const c of clusters) {
    const [x, y] = mapXY(c.u, c.v), name = CAT_NAME[c.cat] || c.cat, w = ctx.measureText(name).width / 2 + 10;
    let best = null, bs = 1e9;
    for (const [dx, dy] of [[0,-30],[0,40],[-(w+22),0],[w+22,0],[0,-56]]) {
      const bx = x + dx, by = y + dy; let sc2 = 0;
      for (const p of pcaPoints) { const [px, py] = mapXY(p.u, p.v); if (Math.abs(px - bx) < w + 8 && Math.abs(py - by) < 18) sc2 += 3; }
      for (const b of placed) if (Math.abs(b.x - bx) < w + b.w && Math.abs(b.y - by) < 26) sc2 += 5;
      if (bx - w < 8 || bx + w > W - 8) sc2 += 4;
      if (sc2 < bs) { bs = sc2; best = [bx, by]; }
    }
    placed.push({ x: best[0], y: best[1], w });
    label(name, best[0], best[1], { font:'600 19px "Plus Jakarta Sans", sans-serif', color:hexA(COL[c.cat] || COL.default, .65), align:'center', halo:false });
  }
  const hits = showHits(pr), q = queryUV(), cur = trace ? (trace.steps[Math.max(pr.i, 0)].at || null) : null;
  if (q && hits && hitIds.size) {
    const [qx, qy] = mapXY(q[0], q[1]); ctx.setLineDash([3, 5]); ctx.strokeStyle = hexA(INK.coral, .35); ctx.lineWidth = 1;
    for (const id of hitIds) { const p = ptById.get(id); if (!p) continue; const [px, py] = mapXY(p.u, p.v); ctx.beginPath(); ctx.moveTo(qx, qy); ctx.lineTo(px, py); ctx.stroke(); }
    ctx.setLineDash([]);
  }
  if (q && trace && !pr.done && cur && ptById.get(cur.id)) {
    const [qx, qy] = mapXY(q[0], q[1]), p = ptById.get(cur.id), [px, py] = mapXY(p.u, p.v);
    ctx.strokeStyle = hexA(INK.coral, .5); ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(qx, qy); ctx.lineTo(px, py); ctx.stroke();
  }
  for (const pt of pcaPoints) {
    const id = pt.item.id, [x, y] = mapXY(pt.u, pt.v), col = colOf(pt.item);
    const isHit = hitIds.has(id) && hits, isSeen = seen(id, pr);
    let a = 1;
    if (trace && !pr.done) a = isSeen ? 1 : .35; else if (hitIds.size && !isHit) a = .5;
    if (activeCatFilter && pt.item.category !== activeCatFilter && !isHit) a = Math.min(a, .14);
    glow(x, y, isHit ? 7.5 : 5.5, col, a);
    if (isSeen) ring(x, y, 11, INK.text, 1, .5);
    if (cur && cur.id === id && !pr.done) ring(x, y, 14 + (reduceMotion ? 0 : Math.sin(now / 150) * 1.5), INK.coral, 2);
    if (hoverItem && hoverItem.id === id) ring(x, y, 13, col, 1.5);
    if (isHit) {
      ring(x, y, 12, INK.coral, 1.5, .9);
      label((hitRank.get(id) || '') + '  ' + short(pt.item.metadata, 30), x + 17, y, { font:'13px "Plus Jakarta Sans", sans-serif' });
    }
    targets.push({ x, y, r: 14, item: pt.item });
  }
  if (q) { const [qx, qy] = mapXY(q[0], q[1]); drawQuery(qx, qy, now); }
}

// ── HNSW GRAPH ──
function layerGeom() {
  const L = hg.top + 1, slot = (H - 100) / L, depth = Math.max(70, Math.min(210, slot * .66));
  const gap = L > 1 ? slot : 0;
  const pw = Math.max(260, Math.min(W - 190, 800));
  return { L, depth, gap, pw, shear: pw * .1 };
}
function gp(u, v, l, G) { const cy = H - 44 - G.depth / 2 - l * G.gap; return [W / 2 + 46 + (u - .5) * G.pw + (v - .5) * G.shear, cy - (v - .5) * G.depth]; }
function drawGraph(now, pr) {
  if (!hg) { emptyMsg('Loading the HNSW graph…'); return; }
  const G = layerGeom();
  note('Each vector keeps the same spot on every layer it belongs to. Higher layers hold fewer vectors.');
  const uv = id => { const p = ptById.get(id); return p ? [.05 + .9 * p.u, .05 + .9 * p.v] : null; };
  const pos = (id, l) => { const q = uv(id); return q ? gp(q[0], q[1], l, G) : null; };
  const hov = hoverNode ? hoverNode.id : null;

  // layer planes, top first
  for (let l = G.L - 1; l >= 0; l--) {
    const c = [gp(0,0,l,G), gp(1,0,l,G), gp(1,1,l,G), gp(0,1,l,G)];
    ctx.beginPath(); ctx.moveTo(c[0][0], c[0][1]); for (let i = 1; i < 4; i++) ctx.lineTo(c[i][0], c[i][1]); ctx.closePath();
    ctx.fillStyle = 'rgba(' + INK.planeRGB + ',' + (.022 + l * .004) + ')'; ctx.fill(); ctx.strokeStyle = INK.line2; ctx.lineWidth = 1; ctx.stroke();
    const mid = gp(0, .5, l, G), cnt = hg.maxL ? [...hg.maxL.values()].filter(m => m >= l).length : 0;
    const lx = Math.max(14, mid[0] - 18), al = mid[0] - 18 < 14 ? 'left' : 'right';
    label('Layer ' + l, lx, mid[1] - 9, { font:'600 16px "Plus Jakarta Sans", sans-serif', align:al, halo:false });
    label(cnt + (cnt === 1 ? ' vector' : ' vectors'), lx, mid[1] + 9, { font:'12px "Plus Jakarta Sans", sans-serif', color:INK.muted, align:al, halo:false });
  }
  // vertical links between a vector's copies
  ctx.setLineDash([2, 4]); ctx.lineWidth = 1;
  for (const [id, ml] of hg.maxL) {
    if (ml < 1) continue; const a = pos(id, 0), b = pos(id, ml); if (!a || !b) continue;
    ctx.strokeStyle = id === hov ? hexA(INK.coral, .7) : 'rgba(' + INK.planeRGB + ',.14)'; ctx.beginPath(); ctx.moveTo(a[0], a[1]); ctx.lineTo(b[0], b[1]); ctx.stroke();
  }
  ctx.setLineDash([]);
  // links inside each layer
  for (let l = 0; l < G.L; l++) {
    const list = hg.und[l], base = Math.min(.34, 16 / Math.max(list.length, 1));
    for (const [a, b] of list) {
      const pa = pos(a, l), pb = pos(b, l); if (!pa || !pb) continue;
      const hot = hov === a || hov === b;
      ctx.strokeStyle = hot ? hexA(INK.coral, .8) : 'rgba(' + INK.planeRGB + ',' + base + ')'; ctx.lineWidth = hot ? 1.5 : 1;
      ctx.beginPath(); ctx.moveTo(pa[0], pa[1]); ctx.lineTo(pb[0], pb[1]); ctx.stroke();
    }
  }
  // search trail
  if (trace && trace.algo === 'hnsw') {
    const last = pr.i; ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    ctx.strokeStyle = INK.coral; ctx.lineWidth = 2.6; ctx.shadowColor = INK.coral; ctx.shadowBlur = reduceMotion ? 0 : 10;
    for (let j = 0; j <= last; j++) {
      const s = trace.steps[j]; if (!s.from || !(s.kind === 'enter' || s.kind === 'hop' || s.kind === 'drop')) continue;
      const a = pos(s.from.id, s.from.lyr), b = pos(s.to.id, s.to.lyr); if (!a || !b) continue;
      const t = (j === last && !pr.done) ? ease(pr.p) : 1;
      ctx.beginPath(); ctx.moveTo(a[0], a[1]); ctx.lineTo(lerp(a[0], b[0], t), lerp(a[1], b[1], t)); ctx.stroke();
    }
    ctx.shadowBlur = 0;
  }
  // vectors
  const hits = showHits(pr);
  for (let l = 0; l < G.L; l++) {
    for (const [id, ml] of hg.maxL) {
      if (ml < l) continue; const p = ptById.get(id); if (!p) continue; const xy = pos(id, l); if (!xy) continue;
      const col = colOf(p.item), isSeen = trace && trace.visitL.has(id + '@' + l) && trace.visitL.get(id + '@' + l) <= pr.i;
      const isHit = l === 0 && hitIds.has(id) && hits, r = l === 0 ? 4.2 : 5.2;
      let ga = (trace && !pr.done && !isSeen) ? .55 : 1;
      if (activeCatFilter && p.item.category !== activeCatFilter && !isHit) ga = Math.min(ga, .14);
      glow(xy[0], xy[1], r, col, ga);
      if (isSeen) ring(xy[0], xy[1], r + 5, INK.text, 1, .55);
      if (hov === id) ring(xy[0], xy[1], r + 6, INK.coral, 1.5);
      if (isHit) { ring(xy[0], xy[1], r + 7, INK.coral, 1.5, .95); label((hitRank.get(id) || '') + '  ' + short(p.item.metadata, 24), xy[0] + 16, xy[1] - 62 + (hitRank.get(id) || 1) * 15, { font:'12.5px "Plus Jakarta Sans", sans-serif' }); }
      targets.push({ x: xy[0], y: xy[1], r: 11, item: p.item, lyr: l });
    }
  }
  // cursor + query marker
  const q = queryUV();
  if (trace && trace.algo === 'hnsw') {
    const s = trace.steps[Math.max(pr.i, 0)];
    if (s.from && s.to) {
      const t = pr.done ? 1 : ease(pr.p), a = pos(s.from.id, s.from.lyr), b = pos(s.to.id, s.to.lyr);
      if (a && b) {
        const cx = lerp(a[0], b[0], t), cy = lerp(a[1], b[1], t);
        if (!pr.done) { glow(cx, cy, 6, INK.coral, 1); ring(cx, cy, 11 + (reduceMotion ? 0 : Math.sin(now / 150) * 1.5), INK.coral, 2); }
        if (q) { const ql = lerp(s.from.lyr, s.to.lyr, t), qp = gp(.05 + .9 * q[0], .05 + .9 * q[1], pr.done ? 0 : ql, G); drawQuery(qp[0], qp[1], now); }
      }
    }
  } else if (q && hitIds.size) { const qp = gp(.05 + .9 * q[0], .05 + .9 * q[1], 0, G); drawQuery(qp[0], qp[1], now); }
  if (!trace) label('Run a search and the query will enter at the top layer.', W / 2, 52, { font:'600 14px "Plus Jakarta Sans", sans-serif', color:INK.muted, align:'center', halo:false });
}

// ── KD-TREE ──
function treeXY(n) {
  const padX = 34, top = 74, bot = 70, dy = Math.min(80, (H - top - bot) / Math.max(kd.maxDepth, 1));
  return [padX + (n.ix + .5) / kd.n * (W - 2 * padX), top + n.depth * dy];
}
function drawTree(now, pr) {
  if (!kd || !kd.root) { emptyMsg('No vectors yet'); return; }
  note('Each circle shows the dimension it splits on (d1 to d16). Left branch: smaller. Right branch: equal or larger.');
  const kdTrace = trace && trace.algo === 'kdtree', hov = hoverNode ? hoverNode.id : null;
  const prunedNow = id => kdTrace && trace.prunedAt.has(id) && trace.prunedAt.get(id) <= pr.i;
  // edges
  for (const n of kd.nodes) {
    const [x, y] = treeXY(n);
    for (const [c, sign] of [[n.left, '<'], [n.right, '≥']]) {
      if (!c) continue; const [cx, cy] = treeXY(c), my = (y + cy) / 2;
      const used = kdTrace && seen(c.item.id, pr) && seen(n.item.id, pr), dead = prunedNow(c.item.id);
      ctx.strokeStyle = used ? INK.coral : (dead ? INK.pruned : INK.line2); ctx.lineWidth = used ? 2.4 : 1.2;
      if (used && !reduceMotion) { ctx.shadowColor = INK.coral; ctx.shadowBlur = 8; }
      ctx.beginPath(); ctx.moveTo(x, y + 10); ctx.bezierCurveTo(x, my, cx, my, cx, cy - 10); ctx.stroke(); ctx.shadowBlur = 0;
      label(sign, (x + cx) / 2 + (cx < x ? -7 : 7), my, { font:'11px "IBM Plex Mono", monospace', color: dead ? INK.line2 : INK.muted, align:'center', halo:true });
      if (dead && trace.steps[trace.prunedAt.get(c.item.id)].id === c.item.id) {
        const px = (x + cx) / 2, py = my + 14; ctx.strokeStyle = INK.coral; ctx.lineWidth = 2;
        ctx.beginPath(); ctx.moveTo(px - 4, py - 4); ctx.lineTo(px + 4, py + 4); ctx.moveTo(px + 4, py - 4); ctx.lineTo(px - 4, py + 4); ctx.stroke();
      }
    }
  }
  // nodes
  const hits = showHits(pr), cur = kdTrace ? trace.steps[Math.max(pr.i, 0)].at : null;
  let order = 0;
  const visitNo = new Map();
  if (kdTrace) trace.steps.forEach((s, i) => { if (s.kind === 'visit') { order++; if (i <= pr.i) visitNo.set(s.id, order); } });
  for (const n of kd.nodes) {
    const id = n.item.id, [x, y] = treeXY(n), col = colOf(n.item), vis = seen(id, pr) && kdTrace, dead = prunedNow(id);
    const isHit = hitIds.has(id) && hits, r = 11.5;
    const catDim = activeCatFilter && n.item.category !== activeCatFilter && !isHit;
    ctx.globalAlpha = dead ? .3 : (catDim ? .18 : 1);
    ctx.beginPath(); ctx.arc(x, y, r, 0, 6.2832);
    ctx.fillStyle = vis || isHit ? col : INK.bg; ctx.fill(); ctx.strokeStyle = col; ctx.lineWidth = 1.6; ctx.stroke();
    label('d' + (n.ax + 1), x, y + .5, { font:'500 9px "IBM Plex Mono", monospace', color: vis || isHit ? INK.nodeInk : col, align:'center', halo:false });
    ctx.globalAlpha = 1;
    if (hov === id) ring(x, y, r + 5, INK.coral, 1.5);
    if (cur && cur.id === id && !pr.done) ring(x, y, r + 5 + (reduceMotion ? 0 : Math.sin(now / 150) * 1.5), INK.coral, 2.2);
    if (isHit) ring(x, y, r + 5, INK.coral, 1.5, .95);
    if (visitNo.has(id)) label(String(visitNo.get(id)), x - 15, y - 13, { font:'500 12px "IBM Plex Mono", monospace', color:INK.coral, align:'center' });
    if (vis || isHit || hov === id) {
      const right = x > W * .6;
      label((isHit ? (hitRank.get(id) || '') + '  ' : '') + short(n.item.metadata, 24), x + (right ? -19 : 19), y + 1, { font:'12px "Plus Jakarta Sans", sans-serif', align: right ? 'right' : 'left' });
    }
    targets.push({ x, y, r: 14, item: n.item });
  }
  const [rx, ry] = treeXY(kd.root);
  label('start here', rx, ry - 26, { font:'600 13px "Plus Jakarta Sans", sans-serif', color:INK.muted, align:'center', halo:false });
  if (!trace) label('Run a search to see which branches get visited, and which get skipped.', W / 2, H - 38, { font:'600 14px "Plus Jakarta Sans", sans-serif', color:INK.muted, align:'center', halo:false });
  else if (!kdTrace) label('This search used ' + (trace.algo === 'hnsw' ? 'HNSW' : 'brute force') + ', so the tree was not used. Pick KD-tree on the left to watch it.', W / 2, H - 38, { font:'600 14px "Plus Jakarta Sans", sans-serif', color:INK.muted, align:'center', halo:false });
}

// ── hover tooltip ──
sc.addEventListener('mousemove', e => {
  const rect = sc.getBoundingClientRect(), mx = e.clientX - rect.left, my = e.clientY - rect.top;
  let best = null, bd = 1e9;
  for (const t of targets) { const d = Math.hypot(mx - t.x, my - t.y); if (d < t.r && d < bd) { bd = d; best = t; } }
  const tip = $('tip');
  if (best) {
    hoverItem = best.item; hoverNode = best.item;
    const col = colOf(best.item);
    tip.style.display = 'block'; tip.style.left = (e.clientX + 14) + 'px'; tip.style.top = (e.clientY - 8) + 'px';
    tip.innerHTML = '<span style="color:' + col + '">' + escHtml(CAT_NAME[best.item.category] || best.item.category) + (best.lyr != null ? ', layer ' + best.lyr : '') + '</span><br>' + escHtml(best.item.metadata);
  } else { hoverItem = null; hoverNode = null; tip.style.display = 'none'; }
});
sc.addEventListener('mouseleave', () => { hoverItem = null; hoverNode = null; $('tip').style.display = 'none'; });
sc.addEventListener('click', e => {
  if (view !== 'map' || !pcaPoints.length) return;
  const rect = sc.getBoundingClientRect(), mx = e.clientX - rect.left, my = e.clientY - rect.top;
  const L = 56, R = 56, T = 48, B = 64;
  if (mx < L - 16 || mx > W - R + 16 || my < T - 16 || my > H - B + 16) return;
  const u = Math.max(0, Math.min(1, (mx - L) / Math.max(1, W - L - R)));
  const v = Math.max(0, Math.min(1, (H - B - my) / Math.max(1, H - T - B)));
  const emb = new Array(DIMS).fill(0);
  let wSum = 0;
  for (const pt of pcaPoints) {
    const du = pt.u - u, dv = pt.v - v;
    const w = 1 / (du * du + dv * dv + 0.0025);
    for (let i = 0; i < DIMS; i++) emb[i] += pt.item.embedding[i] * w;
    wSum += w;
  }
  if (wSum <= 0) return;
  for (let i = 0; i < DIMS; i++) emb[i] = +(emb[i] / wSum).toFixed(4);
  const customPt = {
    x: bounds.minX + u * (bounds.maxX - bounds.minX),
    y: bounds.minY + v * (bounds.maxY - bounds.minY)
  };
  viewPinned = true;
  executeVectorSearch(emb, customPt, true);
});

// ════════════════════════════════════════════════════════════
//  RAG PIPELINE  — a live view of what "Use my documents" does
// ════════════════════════════════════════════════════════════
const FLOW_DEF = [
  { k:'q',      title:'Your question',          idle:'Type a message in Ask AI and it appears here.' },
  { k:'find',   title:'Find relevant passages', idle:'Your question is turned into a vector, then HNSW looks up the closest chunks of your documents.' },
  { k:'prompt', title:'Build the prompt',       idle:'The instructions, the passages it found, and your recent chat are combined into one prompt.' },
  { k:'gen',    title:'Write the answer',       idle:'The local model writes the reply one word at a time.' },
  { k:'done',   title:'Answer',                 idle:'The reply appears in the chat, with the passages it used listed as sources.' }
];
let flow = { st:{}, timing:{}, t0:0, ran:false };
function flowReset() { flow.st = {}; flow.timing = {}; flow.ran = false; FLOW_DEF.forEach(d => flow.st[d.k] = { s:'idle' }); }
flowReset();
function flowSet(k, s, note, ms, extra) { flow.st[k] = { s, note, ms, extra }; if (view === 'flow') renderFlow(); }
function renderFlow() {
  const html = ['<p class="flow-intro">' + (flow.ran ? 'Here is what just happened.' : 'Ask a question and watch it run.') + ' <span>Turn on “Use my documents” to include the retrieval step.</span></p><ol class="flow-list">'];
  FLOW_DEF.forEach((d, i) => {
    const st = flow.st[d.k] || { s:'idle' };
    const mark = st.s === 'done' ? '✓' : st.s === 'skipped' ? '–' : st.s === 'error' ? '!' : (i + 1);
    html.push('<li class="fstep s-' + st.s + '"><div class="mark">' + mark + '</div><div><div class="ftitle">' + d.title + '</div><div class="fnote">' + (st.note || d.idle) + '</div>' + (st.extra || '') + '</div><div class="fms">' + (st.ms != null ? fmtMs(st.ms) : '') + '</div></li>');
  });
  html.push('</ol>');
  $('flow').innerHTML = html.join('');
}
renderFlow();

// hooks called from the chat code
function flowStart(q, useDocs) {
  flowReset(); flow.ran = true; flow.t0 = performance.now();
  flowSet('q', 'done', '<q>' + escHtml(short(q, 160)) + '</q>');
  if (useDocs) flowSet('find', 'active', 'Embedding your question, then searching your documents…');
  else flowSet('find', 'skipped', 'Skipped because “Use my documents” is off, so the model answers from what it already knows.');
  flowSet('prompt', 'idle'); updateStats();
}
function flowFound(raw, usable, ms) {
  flow.timing.find = ms;
  if (!raw.length) flowSet('find', 'done', 'No passage was close enough to your question, so the model answers from general knowledge.', ms);
  else {
    const rows = raw.map(c => '<div class="fchunk">' + escHtml(c.title || 'document') + '<span>' + (c.distance != null ? 'match ' + Math.max(0, Math.round((1 - c.distance) * 100)) + '%' : '') + '</span></div>').join('');
    const warn = usable.length ? '' : ' But the server did not send the passage text, so none could be used. Rebuild main.cpp with the latest /doc/search fix.';
    flowSet('find', usable.length ? 'done' : 'error', 'Found ' + raw.length + ' passage' + (raw.length > 1 ? 's' : '') + ' close to your question.' + warn, ms, '<div class="fchunks">' + rows + '</div>');
  }
  updateStats();
}
function flowPrompt(sysLen, hist) {
  const base = SYSTEM_PROMPT.length, ctxLen = Math.max(0, sysLen - base), histLen = hist.reduce((s, m) => s + m.content.length, 0), total = Math.max(1, base + ctxLen + histLen);
  const seg = (n, c) => '<i style="width:' + (n / total * 100) + '%;background:' + c + '"></i>';
  const bar = '<div class="pbar">' + seg(base, 'var(--dim)') + (ctxLen ? seg(ctxLen, 'var(--docs)') : '') + seg(histLen, 'var(--math)') + '</div>' +
    '<div class="pkey"><span style="--c:var(--dim)">Instructions</span>' + (ctxLen ? '<span style="--c:var(--docs)">Your passages</span>' : '') + '<span style="--c:var(--math)">Chat so far</span></div>';
  flowSet('prompt', 'done', 'About ' + total.toLocaleString() + ' characters go to ' + escHtml($('chatModel').value || 'the model') + '.', null, bar);
  flowSet('gen', 'active', 'Waiting for the first word…');
}
function flowToken(answer) {
  const now = performance.now();
  if (flow.timing.first == null) { flow.timing.first = now - flow.t0; updateStats(); }
  if (now - (flow._lt || 0) < 140) return; flow._lt = now;
  flowSet('gen', 'active', 'Writing… ' + answer.trim().split(/\s+/).length + ' words so far.', now - flow.t0 - flow.timing.first);
}
function flowFinish(answer, errored, nSources) {
  const total = performance.now() - flow.t0; flow.timing.total = total;
  if (errored) { flowSet('gen', 'error', 'The model did not answer. Check that Ollama is running and the model is installed.'); flowSet('done', 'error', 'No answer.'); }
  else if (!answer) { flowSet('gen', 'error', 'Stopped before any text arrived.'); flowSet('done', 'idle'); }
  else {
    flowSet('gen', 'done', 'Wrote ' + answer.trim().split(/\s+/).length + ' words.', total - (flow.timing.first || 0));
    flowSet('done', 'done', nSources ? 'Shown in the chat, with ' + nSources + ' source' + (nSources > 1 ? 's' : '') + ' listed under it.' : 'Shown in the chat.', total);
  }
  updateStats();
}

// ════════════════════════════════════════════════════════════
//  DEMO SEARCH
// ════════════════════════════════════════════════════════════
const ALGO_NAME = { hnsw:'HNSW', kdtree:'KD-tree', bruteforce:'Brute force' };
let lastQueryEmb = null;

function setAlgo(el) {
  document.querySelectorAll('.algo-btn').forEach(b => b.classList.toggle('on', b === el));
  selAlgo = el.dataset.algo; $('algoDesc').textContent = ALGO_INFO[selAlgo];
  viewPinned = false; if (view !== 'flow') setView(ALGO_VIEW[selAlgo]);
}
function setQuery(t) { $('qInput').value = t; runSearch(); }

async function runSearch() {
  const text = $('qInput').value.trim(); if (!text) { $('qInput').focus(); return; }
  await executeVectorSearch(textToEmbedding(text), null, false);
}

async function executeVectorSearch(emb, customQueryPt, keepCurrentView) {
  const k = parseInt($('kSlider').value), metric = $('metric').value, algo = selAlgo;
  const btn = $('searchBtn'); btn.disabled = true;
  try {
    const r = await fetch(`${API}/search?v=${emb.join(',')}&k=${k}&metric=${metric}&algo=${algo}`), data = await r.json();
    serverUp = true;
    searchResults = data.results || [];
    hitIds = new Set(searchResults.map(x => x.id));
    hitRank = new Map(searchResults.map((x, i) => [x.id, i + 1]));
    const us = data.latencyUs || 0;
    $('latBig').innerHTML = us < 1000 ? us + '<span class="u">μs</span>' : (us / 1000).toFixed(2) + '<span class="u">ms</span>';
    $('latSub').textContent = ALGO_NAME[algo] + ', ' + metric + ', top ' + k;
    if (customQueryPt) {
      queryPt = customQueryPt;
    } else if (searchResults.length > 0) {
      let sx = 0, sy = 0, sw = 0;
      for (let i = 0; i < Math.min(3, searchResults.length); i++) {
        const pt = pcaPoints.find(p => p.item.id === searchResults[i].id);
        if (pt) { const w = 1 / (i + 1); sx += pt.x * w; sy += pt.y * w; sw += w; }
      }
      if (sw > 0) queryPt = { x: sx / sw + (Math.random() - .5) * .015, y: sy / sw + (Math.random() - .5) * .015 };
    }
    trace = buildTrace(algo, emb, k, metric, us);
    $('workStat').innerHTML = trace ? 'Looked at <b>' + trace.touched + '</b> of ' + trace.n + ' vectors' : '';
    if (!keepCurrentView && !viewPinned) setView(ALGO_VIEW[algo]); else setView(view);
    startReplay();
    lastQueryEmb = emb;
    renderResults(searchResults); $('vecSec').style.display = ''; drawVecChart(emb);
  } catch (_) {
    serverUp = false;
    $('results').innerHTML = '<div class="empty">Can’t reach the server at localhost:8080. Start the C++ backend and try again.</div>';
  }
  btn.disabled = false;
}
document.getElementById('qInput').addEventListener('keydown', e => { if (e.key === 'Enter') runSearch(); });

function renderResults(results) {
  if (!results || !results.length) { $('results').innerHTML = '<div class="empty">Nothing matched. Try a different word.</div>'; return; }
  $('results').innerHTML = results.map((r, i) => {
    const col = COL[r.category] || COL.default;
    return `<div class="rcard" onmouseenter="hoverItem={id:${r.id}}" onmouseleave="hoverItem=null">
      <div class="rrank">${i + 1}</div>
      <div>
        <div class="rmeta">${escHtml(r.metadata)}</div>
        <div class="rfoot">
          <span class="rcat" style="background:${col}22;color:${col}">${escHtml(CAT_NAME[r.category] || r.category)}</span>
          <span class="rdist">distance ${r.distance.toFixed(4)}</span>
          <button class="del" onclick="deleteItem(${r.id})" title="Delete this vector">Delete</button>
        </div>
      </div>
    </div>`;
  }).join('') + '<p class="help">A lower distance means a closer match.</p>';
}

function drawVecChart(emb) {
  const vc = $('vecCvs'), w = vc.parentElement.clientWidth, h = 84, d = Math.min(window.devicePixelRatio || 1, 2);
  if (!w) return;
  vc.width = Math.round(w * d); vc.height = Math.round(h * d); vc.style.height = h + 'px';
  const vx = vc.getContext('2d'); vx.setTransform(d, 0, 0, d, 0, 0); vx.clearRect(0, 0, w, h);
  const bw = (w - 12) / DIMS;
  for (let i = 0; i < DIMS; i++) {
    const bh = Math.max(2, emb[i] * 56), x = 6 + i * bw;
    vx.fillStyle = DIM_COL[i]; vx.globalAlpha = .9; vx.fillRect(x + 1.5, 62 - bh, bw - 3, bh);
  }
  vx.globalAlpha = 1; vx.font = '11px "Plus Jakarta Sans", sans-serif'; vx.textAlign = 'center'; vx.fillStyle = INK.muted;
  ['Algorithms', 'Maths', 'Food', 'Sports'].forEach((t, g) => vx.fillText(t, 6 + (g * 4 + 2) * bw, 78));
}

async function runBenchmark() {
  const text = $('qInput').value.trim() || 'binary tree algorithm';
  const emb = textToEmbedding(text), metric = $('metric').value;
  try {
    const r = await fetch(`${API}/benchmark?v=${emb.join(',')}&k=5&metric=${metric}`);
    const d = await r.json();
    $('benchSec').style.display = 'block';
    const mx = Math.max(d.bruteforceUs, d.kdtreeUs, d.hnswUs, 1);
    const rows = [
      { lbl:'Brute force', us:d.bruteforceUs, col:COL.food },
      { lbl:'KD-tree',     us:d.kdtreeUs,     col:COL.cs },
      { lbl:'HNSW',        us:d.hnswUs,       col:COL.math }
    ];
    const faster = d.hnswUs > 0 ? (d.bruteforceUs / d.hnswUs) : 0;
    $('benchBars').innerHTML = rows.map(({ lbl, us, col }) => {
      const pct = Math.max((us / mx) * 100, 2);
      return `<div class="brow"><div class="blabel"><span style="color:${col}">${lbl}</span><span style="color:var(--muted);font-family:var(--mono);font-size:12px">${fmtUs(us)}</span></div><div class="btrack"><div class="bfill" style="width:${pct}%;background:${col}"></div></div></div>`;
    }).join('') + `<p class="help">Timed on “${escHtml(short(text, 28))}” with ${d.itemCount} vectors. ` +
      (faster >= 1.15 ? `HNSW was ${faster.toFixed(1)}× faster than brute force. ` : 'At this size the three are close. ') +
      'The gap grows as the collection grows.</p>';
  } catch (_) {}
}

async function addVector() {
  const meta=document.getElementById('addMeta').value.trim(),cat=document.getElementById('addCat').value;
  if(!meta)return;
  const emb=textToEmbedding(meta+' '+cat);
  try {
    await fetch(API+'/insert',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({metadata:meta,category:cat,embedding:emb})});
    document.getElementById('addMeta').value='';
    await loadItems();loadHNSW();
  } catch(_) {}
}

async function deleteItem(id) {
  try {
    await fetch(`${API}/delete/${id}`,{method:'DELETE'});
    searchResults=searchResults.filter(r=>r.id!==id);hitIds.delete(id);
    renderResults(searchResults);await loadItems();loadHNSW();
  } catch(_) {}
}


function copyQueryVec(btn) {
  if (!lastQueryEmb || !lastQueryEmb.length) return;
  copyText(JSON.stringify(lastQueryEmb.map(n => +n.toFixed(4))), btn);
}

function exportVectorJson() {
  window.location.href = `${API}/export`;
  if (typeof showToast === 'function') showToast('Downloading vector snapshot JSON.', 'ok');
}

$('algoDesc').textContent = ALGO_INFO.hnsw;
