// ════════════════════════════════════════════════════════════
//  DOCUMENT STUDIO
//  Screenshot  ->  text (Ollama vision model, or built-in OCR)  ->  any file format.
//  Everything runs in the browser. Libraries load only when first needed.
// ════════════════════════════════════════════════════════════
const FMT = {
  pdf:  { label:'PDF',      ext:'pdf',  mime:'application/pdf',                                                              re:/\bpdf\b/i },
  docx: { label:'Word',     ext:'docx', mime:'application/vnd.openxmlformats-officedocument.wordprocessingml.document',     re:/\b(docx?|word|ms[- ]word|docs?)\b/i },
  xlsx: { label:'Excel',    ext:'xlsx', mime:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',          re:/\b(xlsx?|excel|spreadsheet|sheets?)\b/i },
  csv:  { label:'CSV',      ext:'csv',  mime:'text/csv;charset=utf-8',                                                     re:/\bcsv\b/i },
  md:   { label:'Markdown', ext:'md',   mime:'text/markdown;charset=utf-8',                                                re:/\b(md|markdown)\b/i },
  html: { label:'HTML',     ext:'html', mime:'text/html;charset=utf-8',                                                    re:/\b(html?|web ?page)\b/i },
  txt:  { label:'Text',     ext:'txt',  mime:'text/plain;charset=utf-8',                                                   re:/\b(txt|plain[- ]?text|text file|notepad)\b/i },
  rtf:  { label:'RTF',      ext:'rtf',  mime:'application/rtf',                                                            re:/\brtf\b/i },
  json: { label:'JSON',     ext:'json', mime:'application/json',                                                           re:/\bjson\b/i }
};
const FMT_ORDER = ['pdf', 'docx', 'xlsx', 'csv', 'md', 'html', 'txt', 'rtf', 'json'];
const UNSUPPORTED_RE = /\b(pptx?|powerpoint|odt|ods|odp|epub|latex|tex|xml|zip|png|jpe?g|svg|gif|mp3|mp4)\b/gi;
function detectFormats(text) { return FMT_ORDER.filter(k => FMT[k].re.test(text || '')); }
function detectUnsupported(text) { return [...new Set(((text || '').match(UNSUPPORTED_RE) || []).map(s => s.toLowerCase()))]; }

// ── lazy library loader (CDN) ──
const LIBS = {
  jspdf:       ['https://cdnjs.cloudflare.com/ajax/libs/jspdf/2.5.1/jspdf.umd.min.js', () => window.jspdf],
  html2canvas: ['https://cdnjs.cloudflare.com/ajax/libs/html2canvas/1.4.1/html2canvas.min.js', () => window.html2canvas],
  docx:        ['https://cdn.jsdelivr.net/npm/docx@8.5.0/build/index.umd.js', () => window.docx],
  xlsx:        ['https://cdnjs.cloudflare.com/ajax/libs/xlsx/0.18.5/xlsx.full.min.js', () => window.XLSX],
  tesseract:   ['https://cdn.jsdelivr.net/npm/tesseract.js@5.1.1/dist/tesseract.min.js', () => window.Tesseract]
};
const libCache = {};
function loadLib(key) {
  const [url, probe] = LIBS[key];
  if (probe()) return Promise.resolve();
  if (!libCache[key]) libCache[key] = new Promise((res, rej) => {
    const s = document.createElement('script'); s.src = url;
    s.onload = () => probe() ? res() : rej(new Error('Loaded ' + key + ' but it did not start.'));
    s.onerror = () => { delete libCache[key]; rej(new Error('Could not download the ' + key + ' library. Check your internet connection and try again.')); };
    document.head.appendChild(s);
  });
  return libCache[key];
}

// ════════════ Markdown -> blocks ════════════
function parseMd(src) {
  const lines = String(src || '').replace(/\r/g, '').split('\n'), B = [];
  const isSep = l => l.includes('-') && /^\s*\|?\s*:?-{2,}:?\s*(\|\s*:?-{2,}:?\s*)*\|?\s*$/.test(l);
  const cells = l => { let t = l.trim(); if (t.startsWith('|')) t = t.slice(1); if (t.endsWith('|')) t = t.slice(0, -1); return t.split('|').map(c => c.trim()); };
  const UL = /^\s*[-*+•]\s+/, OL = /^\s*\d+[.)]\s+/, isTableAt = i => lines[i].includes('|') && i + 1 < lines.length && isSep(lines[i + 1]);
  let i = 0;
  while (i < lines.length) {
    const l = lines[i]; let m;
    if (!l.trim()) { i++; continue; }
    if (/^\s*```/.test(l)) { const code = []; i++; while (i < lines.length && !/^\s*```/.test(lines[i])) code.push(lines[i++]); i++; B.push({ t:'code', text:code.join('\n') }); continue; }
    if ((m = l.match(/^(#{1,6})\s+(.*)$/))) { B.push({ t:'h', l:Math.min(m[1].length, 3), text:m[2].trim() }); i++; continue; }
    if (/^\s*([-*_])\s*\1\s*\1[\s\-*_]*$/.test(l)) { B.push({ t:'hr' }); i++; continue; }
    if (isTableAt(i)) { const rows = [cells(l)]; i += 2; while (i < lines.length && lines[i].trim() && lines[i].includes('|')) rows.push(cells(lines[i++])); B.push({ t:'table', rows }); continue; }
    if (UL.test(l)) { const items = []; while (i < lines.length && UL.test(lines[i])) items.push(lines[i++].replace(UL, '')); B.push({ t:'ul', items }); continue; }
    if (OL.test(l)) { const items = []; while (i < lines.length && OL.test(lines[i])) items.push(lines[i++].replace(OL, '')); B.push({ t:'ol', items }); continue; }
    if (/^\s*>/.test(l)) { const q = []; while (i < lines.length && /^\s*>/.test(lines[i])) q.push(lines[i++].replace(/^\s*>\s?/, '')); B.push({ t:'quote', text:q.join('\n') }); continue; }
    const p = [];
    while (i < lines.length && lines[i].trim() && !/^(\s*```|#{1,6}\s|\s*>)/.test(lines[i]) && !UL.test(lines[i]) && !OL.test(lines[i]) && !isTableAt(i)) p.push(lines[i++]);
    if (!p.length) p.push(lines[i++]);
    B.push({ t:'p', text:p.join('\n') });
  }
  return B;
}
function inlineRuns(s) {
  const out = [], re = /(`[^`\n]+`)|(\*\*(?!\s)[^*\n]+?(?<!\s)\*\*)|((?<!\w)__(?!\s)[^_\n]+?(?<!\s)__(?!\w))|(\*(?![\s*])[^*\n]+?(?<![\s*])\*)|((?<!\w)_(?![\s_])[^_\n]+?(?<![\s_])_(?!\w))|(\n)/g;
  let last = 0, m; s = String(s || '');
  while ((m = re.exec(s))) {
    if (m.index > last) out.push({ t: s.slice(last, m.index) });
    const x = m[0];
    if (m[1]) out.push({ t: x.slice(1, -1), c: 1 });
    else if (m[2] || m[3]) out.push({ t: x.slice(2, -2), b: 1 });
    else if (m[4] || m[5]) out.push({ t: x.slice(1, -1), i: 1 });
    else out.push({ br: 1 });
    last = re.lastIndex;
  }
  if (last < s.length) out.push({ t: s.slice(last) });
  return out;
}
const plain = s => inlineRuns(s).map(r => r.br ? '\n' : r.t).join('');
function docTitle(md) {
  const b = parseMd(md).find(x => x.t === 'h') || parseMd(md).find(x => x.t === 'p');
  const t = b ? plain(b.text || '').split('\n')[0].trim() : '';
  return (t || 'Document').slice(0, 70);
}
const slug = s => (String(s).toLowerCase().normalize('NFKD').replace(/[^\w\s-]/g, '').trim().replace(/[\s_-]+/g, '-').slice(0, 40).replace(/^-+|-+$/g, '')) || 'document';
function allTables(blocks) { return blocks.filter(b => b.t === 'table').map(b => b.rows.map(r => r.map(plain))); }
const numify = v => (/^-?\d{1,15}(\.\d+)?$/.test(String(v).trim()) ? Number(v) : v);

// ════════════ simple formats ════════════
function toPlainText(md) {
  return parseMd(md).map(b => {
    if (b.t === 'h' || b.t === 'p' || b.t === 'quote') return plain(b.text);
    if (b.t === 'ul') return b.items.map(x => '- ' + plain(x)).join('\n');
    if (b.t === 'ol') return b.items.map((x, i) => (i + 1) + '. ' + plain(x)).join('\n');
    if (b.t === 'code') return b.text;
    if (b.t === 'table') return b.rows.map(r => r.map(plain).join('\t')).join('\n');
    return '----------------------------------------';
  }).join('\n\n') + '\n';
}
const inlineHtml = s => inlineRuns(s).map(r => r.br ? '<br>' : r.c ? '<code>' + escHtml(r.t) + '</code>' : r.b ? '<strong>' + escHtml(r.t) + '</strong>' : r.i ? '<em>' + escHtml(r.t) + '</em>' : escHtml(r.t)).join('');
function blocksToHtml(blocks) {
  return blocks.map(b => {
    switch (b.t) {
      case 'h': return '<h' + b.l + '>' + inlineHtml(b.text) + '</h' + b.l + '>';
      case 'p': return '<p>' + inlineHtml(b.text) + '</p>';
      case 'quote': return '<blockquote>' + inlineHtml(b.text) + '</blockquote>';
      case 'ul': return '<ul>' + b.items.map(x => '<li>' + inlineHtml(x) + '</li>').join('') + '</ul>';
      case 'ol': return '<ol>' + b.items.map(x => '<li>' + inlineHtml(x) + '</li>').join('') + '</ol>';
      case 'code': return '<pre><code>' + escHtml(b.text) + '</code></pre>';
      case 'table': return '<table>' + b.rows.map((r, ri) => '<tr>' + r.map(c => '<' + (ri ? 'td' : 'th') + '>' + inlineHtml(c) + '</' + (ri ? 'td' : 'th') + '>').join('') + '</tr>').join('') + '</table>';
      default: return '<hr>';
    }
  }).join('\n');
}
const DOC_CSS = 'body{font:16px/1.65 "Segoe UI",system-ui,sans-serif;max-width:780px;margin:40px auto;padding:0 20px;color:#1b1b21}h1,h2,h3{line-height:1.25}table{border-collapse:collapse;margin:14px 0;width:100%}th,td{border:1px solid #c9ccd6;padding:7px 10px;text-align:left;vertical-align:top}th{background:#eef0f6}pre{background:#f4f5f9;padding:12px 14px;border-radius:6px;overflow:auto}code{font-family:Consolas,monospace;background:#f1f2f7;padding:1px 5px;border-radius:4px}pre code{background:none;padding:0}blockquote{border-left:3px solid #c9ccd6;margin:12px 0;padding:2px 14px;color:#555}';
const toHtmlDoc = (md, title) => '<!DOCTYPE html>\n<html lang="en"><head><meta charset="utf-8"><title>' + escHtml(title) + '</title><style>' + DOC_CSS + '</style></head><body>\n' + blocksToHtml(parseMd(md)) + '\n</body></html>';

function rtfEsc(s) { let o = ''; for (const ch of String(s)) { const c = ch.codePointAt(0); if (ch === '\\' || ch === '{' || ch === '}') o += '\\' + ch; else if (ch === '\n') o += '\\line '; else if (c > 126) { if (c > 0xFFFF) { const v = c - 0x10000; o += '\\u' + (0xD800 + (v >> 10) - 65536) + '?\\u' + (0xDC00 + (v & 1023) - 65536) + '?'; } else o += '\\u' + (c > 32767 ? c - 65536 : c) + '?'; } else o += ch; } return o; }
function toRtf(md) {
  const r = inl => inlineRuns(inl).map(x => x.br ? '\\line ' : x.b ? '{\\b ' + rtfEsc(x.t) + '}' : x.i ? '{\\i ' + rtfEsc(x.t) + '}' : x.c ? '{\\f1 ' + rtfEsc(x.t) + '}' : rtfEsc(x.t)).join('');
  const body = parseMd(md).map(b => {
    if (b.t === 'h') return '{\\b\\fs' + [0, 38, 30, 26][b.l] + ' ' + r(b.text) + '}\\par\\par';
    if (b.t === 'p' || b.t === 'quote') return r(b.text) + '\\par\\par';
    if (b.t === 'ul') return b.items.map(x => '\\bullet\\tab ' + r(x) + '\\par').join('') + '\\par';
    if (b.t === 'ol') return b.items.map((x, i) => (i + 1) + '.\\tab ' + r(x) + '\\par').join('') + '\\par';
    if (b.t === 'code') return '{\\f1\\fs20 ' + rtfEsc(b.text) + '}\\par\\par';
    if (b.t === 'table') return b.rows.map((row, ri) => (ri ? '' : '\\b ') + row.map(c => rtfEsc(plain(c))).join('\\tab ') + (ri ? '' : '\\b0 ') + '\\par').join('') + '\\par';
    return '\\par';
  }).join('\n');
  return '{\\rtf1\\ansi\\ansicpg1252\\deff0{\\fonttbl{\\f0\\fswiss Calibri;}{\\f1\\fmodern Consolas;}}\\fs22\n' + body + '\n}';
}
function toCsv(md) {
  const q = v => { v = String(v == null ? '' : v); return /[",\n\r]/.test(v) ? '"' + v.replace(/"/g, '""') + '"' : v; };
  const tables = allTables(parseMd(md)); let rows = [];
  if (tables.length) tables.forEach((t, i) => { if (i) rows.push([]); rows.push(...t); });
  else rows = String(md).split('\n').filter(l => l.trim()).map(l => plain(l).split(/\t| {2,}/));
  return '\ufeff' + rows.map(r => r.map(q).join(',')).join('\r\n') + '\r\n';
}
function toJson(md, title) { const blocks = parseMd(md); return JSON.stringify({ title, markdown: md, text: toPlainText(md).trim(), tables: allTables(blocks), blocks }, null, 2); }

// ════════════ XLSX ════════════
async function toXlsx(md) {
  await loadLib('xlsx');
  const wb = XLSX.utils.book_new(), tables = allTables(parseMd(md));
  if (tables.length) tables.forEach((t, i) => XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(t.map(r => r.map(numify))), tables.length > 1 ? 'Table ' + (i + 1) : 'Table'));
  else XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(String(md).split('\n').filter(l => l.trim()).map(l => plain(l).split(/\t| {2,}/).map(numify))), 'Text');
  return new Blob([XLSX.write(wb, { type: 'array', bookType: 'xlsx' })], { type: FMT.xlsx.mime });
}

// ════════════ DOCX ════════════
async function toDocx(md, title) {
  await loadLib('docx');
  const D = window.docx, blocks = parseMd(md), kids = [];
  const runs = (s, base) => inlineRuns(s).map(r => r.br ? new D.TextRun({ break: 1 }) : new D.TextRun({
    text: r.t, bold: !!(r.b || (base && base.bold)), italics: !!(r.i || (base && base.italics)),
    font: r.c ? 'Consolas' : undefined, shading: r.c ? { type: D.ShadingType.CLEAR, fill: 'EEEEF3', color: 'auto' } : undefined
  }));
  let olN = 0;
  for (const b of blocks) {
    if (b.t === 'h') kids.push(new D.Paragraph({ heading: [null, D.HeadingLevel.HEADING_1, D.HeadingLevel.HEADING_2, D.HeadingLevel.HEADING_3][b.l], spacing: { before: 240, after: 100 }, children: runs(b.text) }));
    else if (b.t === 'p') kids.push(new D.Paragraph({ spacing: { after: 140 }, children: runs(b.text) }));
    else if (b.t === 'quote') kids.push(new D.Paragraph({ indent: { left: 480 }, border: { left: { style: D.BorderStyle.SINGLE, size: 12, color: 'B8BCC9', space: 8 } }, spacing: { after: 140 }, children: runs(b.text, { italics: true }) }));
    else if (b.t === 'ul') b.items.forEach(x => kids.push(new D.Paragraph({ bullet: { level: 0 }, children: runs(x) })));
    else if (b.t === 'ol') { olN++; b.items.forEach(x => kids.push(new D.Paragraph({ numbering: { reference: 'ol', level: 0, instance: olN }, children: runs(x) }))); }
    else if (b.t === 'code') b.text.split('\n').forEach(l => kids.push(new D.Paragraph({ shading: { type: D.ShadingType.CLEAR, fill: 'F2F3F8', color: 'auto' }, children: [new D.TextRun({ text: l || ' ', font: 'Consolas', size: 19 })] })));
    else if (b.t === 'table') {
      const nc = Math.max(...b.rows.map(r => r.length));
      kids.push(new D.Table({ width: { size: 100, type: D.WidthType.PERCENTAGE }, rows: b.rows.map((r, ri) => new D.TableRow({ tableHeader: ri === 0, children: Array.from({ length: nc }, (_, c) => new D.TableCell({
        shading: ri === 0 ? { type: D.ShadingType.CLEAR, fill: 'ECEFF7', color: 'auto' } : undefined,
        margins: { top: 60, bottom: 60, left: 100, right: 100 },
        children: [new D.Paragraph({ children: runs(r[c] || '', ri === 0 ? { bold: true } : null) })]
      })) })) }));
      kids.push(new D.Paragraph({ children: [] }));
    } else kids.push(new D.Paragraph({ border: { bottom: { style: D.BorderStyle.SINGLE, size: 6, color: 'C9CCD6', space: 1 } }, children: [] }));
  }
  if (!kids.length) kids.push(new D.Paragraph({ children: [] }));
  const doc = new D.Document({
    creator: 'Mukesh_AI', title,
    styles: { default: { document: { run: { font: 'Calibri', size: 22 } } } },
    numbering: { config: [{ reference: 'ol', levels: [{ level: 0, format: D.LevelFormat.DECIMAL, text: '%1.', alignment: D.AlignmentType.START, style: { paragraph: { indent: { left: 720, hanging: 360 } } } }] }] },
    sections: [{ children: kids }]
  });
  return D.Packer.toBlob(doc);
}

// ════════════ PDF ════════════
const NON_LATIN = /[^\u0000-\u00FF\u2018\u2019\u201C\u201D\u2013\u2014\u2022\u2026\u20AC\u2122]/;
async function toPdf(md, title) {
  const blocks = parseMd(md);
  await loadLib('jspdf');
  if (NON_LATIN.test(md + title)) return toPdfRaster(blocks, title);   // other scripts (Hindi, emoji...) need the browser's fonts
  const { jsPDF } = window.jspdf, doc = new jsPDF({ unit: 'pt', format: 'a4' });
  doc.setProperties({ title, creator: 'Mukesh_AI' });
  const PW = 595.28, PH = 841.89, M = 56, CW = PW - 2 * M; let y = M;
  const font = (st, sz) => { doc.setFont(st === 'code' ? 'courier' : 'helvetica', st === 'code' ? 'normal' : st); doc.setFontSize(sz); };
  const need = h => { if (y + h > PH - M + 2) { doc.addPage(); y = M; } };
  const styleOf = r => r.c ? 'code' : (r.b && r.i ? 'bolditalic' : r.b ? 'bold' : r.i ? 'italic' : 'normal');
  function wrap(runs, sz, width) {
    const lines = []; let cur = [], cw = 0;
    const flush = () => { while (cur.length && cur[cur.length - 1].sp) cur.pop(); lines.push(cur); cur = []; cw = 0; };
    for (const r of runs) {
      if (r.br) { flush(); continue; }
      const st = styleOf(r);
      for (const w of r.t.split(/(\s+)/)) {
        if (!w) continue; font(st, sz); const sp = /^\s+$/.test(w), tw = doc.getTextWidth(w);
        if (sp && !cur.length) continue;
        if (tw > width) { doc.splitTextToSize(w, width).forEach((part, pi) => { if (cur.length || pi) flush(); cur.push({ s: part, st, w: doc.getTextWidth(part) }); cw = doc.getTextWidth(part); }); continue; }
        if (cw + tw > width && cur.length && !sp) flush();
        cur.push({ s: w, st, w: tw, sp }); cw += tw;
      }
    }
    flush(); return lines;
  }
  const draw = (lines, x, sz, lh, color) => lines.forEach(ln => { need(lh); let cx = x; doc.setTextColor(...(color || [27, 27, 33])); ln.forEach(sg => { font(sg.st, sz); doc.text(sg.s, cx, y + sz * .82); cx += sg.w; }); y += lh; });
  for (const b of blocks) {
    if (b.t === 'h') { const sz = [0, 22, 17, 14][b.l]; if (y > M) y += sz * .45; const ls = wrap(inlineRuns(b.text).map(r => ({ ...r, b: 1 })), sz, CW); need(ls.length * sz * 1.3 + 10); draw(ls, M, sz, sz * 1.3); y += 4; }
    else if (b.t === 'p') { draw(wrap(inlineRuns(b.text), 11, CW), M, 11, 16); y += 6; }
    else if (b.t === 'quote') { const ls = wrap(inlineRuns(b.text).map(r => ({ ...r, i: 1 })), 11, CW - 16), y0 = y; draw(ls, M + 16, 11, 16, [90, 92, 105]); doc.setDrawColor(190, 194, 206); doc.setLineWidth(2); doc.line(M + 3, y0 + 2, M + 3, y - 2); y += 6; }
    else if (b.t === 'ul' || b.t === 'ol') { b.items.forEach((x, i) => { const ls = wrap(inlineRuns(x), 11, CW - 22); need(16); font('normal', 11); doc.setTextColor(27, 27, 33); doc.text(b.t === 'ul' ? '\u2022' : (i + 1) + '.', M + 4, y + 9); draw(ls, M + 22, 11, 16); y += 2; }); y += 5; }
    else if (b.t === 'code') { font('code', 9); const ls = b.text.split('\n').flatMap(l => doc.splitTextToSize(l || ' ', CW - 16)); ls.forEach(l => { need(12.5); doc.setFillColor(243, 244, 249); doc.rect(M, y, CW, 12.5, 'F'); font('code', 9); doc.setTextColor(40, 40, 50); doc.text(l, M + 8, y + 9); y += 12.5; }); y += 9; }
    else if (b.t === 'hr') { need(14); doc.setDrawColor(200, 203, 214); doc.setLineWidth(.8); doc.line(M, y + 4, PW - M, y + 4); y += 14; }
    else if (b.t === 'table') {
      const rows = b.rows, nc = Math.max(...rows.map(r => r.length)), sz = 9.5, lh = 13, pad = 5;
      const wts = Array.from({ length: nc }, (_, c) => Math.max(5, Math.min(28, Math.max(...rows.map(r => plain(r[c] || '').length))))), sum = wts.reduce((a, v) => a + v, 0), cws = wts.map(w => CW * w / sum);
      doc.setDrawColor(190, 194, 206); doc.setLineWidth(.6);
      rows.forEach((r, ri) => {
        font(ri ? 'normal' : 'bold', sz);
        const cl = cws.map((cw, c) => doc.splitTextToSize(plain(r[c] || ''), cw - 2 * pad)), h = Math.max(...cl.map(l => l.length)) * lh + 2 * pad;
        need(h); let x = M;
        cws.forEach((cw, c) => { if (ri === 0) { doc.setFillColor(236, 239, 247); doc.rect(x, y, cw, h, 'FD'); } else doc.rect(x, y, cw, h, 'S'); font(ri ? 'normal' : 'bold', sz); doc.setTextColor(27, 27, 33); cl[c].forEach((t, li) => doc.text(t, x + pad, y + pad + sz * .82 + li * lh)); x += cw; });
        y += h;
      });
      y += 10;
    }
  }
  const n = doc.getNumberOfPages();
  for (let p = 1; p <= n; p++) { doc.setPage(p); font('normal', 8.5); doc.setTextColor(150, 152, 165); doc.text(p + ' / ' + n, PW / 2, PH - 28, { align: 'center' }); }
  return doc.output('blob');
}
async function toPdfRaster(blocks, title) {
  await loadLib('html2canvas');
  const { jsPDF } = window.jspdf, doc = new jsPDF({ unit: 'pt', format: 'a4' });
  doc.setProperties({ title, creator: 'Mukesh_AI' });
  const host = document.createElement('div');
  host.style.cssText = 'position:fixed;left:-12000px;top:0;width:700px;background:#fff;color:#1b1b21;font:14px/1.65 "Segoe UI","Nirmala UI","Noto Sans","Noto Sans Devanagari",system-ui,sans-serif';
  host.innerHTML = '<style>' + DOC_CSS.replace('body{', '.x{') + '</style><div class="x" style="margin:0;max-width:none;padding:0">' + blocksToHtml(blocks) + '</div>';
  document.body.appendChild(host);
  try { await new Promise((res, rej) => doc.html(host, { callback: res, x: 40, y: 40, width: 515, windowWidth: 700, margin: [40, 40, 40, 40], autoPaging: 'text', html2canvas: { scale: 2, backgroundColor: '#ffffff' } })); }
  finally { host.remove(); }
  return doc.output('blob');
}

// ════════════ file factory + download ════════════
async function makeFile(fmt, md, title) {
  const f = FMT[fmt]; let blob;
  if (fmt === 'pdf') blob = await toPdf(md, title);
  else if (fmt === 'docx') blob = await toDocx(md, title);
  else if (fmt === 'xlsx') blob = await toXlsx(md);
  else blob = new Blob([fmt === 'md' ? md : fmt === 'html' ? toHtmlDoc(md, title) : fmt === 'txt' ? toPlainText(md) : fmt === 'rtf' ? toRtf(md) : fmt === 'csv' ? toCsv(md) : toJson(md, title)], { type: f.mime });
  return { blob, name: slug(title) + '.' + f.ext, fmt };
}
function saveBlob(blob, name) { const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 20000); }
const fmtSize = n => n < 1024 ? n + ' B' : n < 1048576 ? (n / 1024).toFixed(1) + ' KB' : (n / 1048576).toFixed(1) + ' MB';
function addFileCard(box, file) {
  const a = document.createElement('a'); a.className = 'filecard'; a.href = URL.createObjectURL(file.blob); a.download = file.name; a.dataset.fmt = file.fmt;
  a.innerHTML = '<span class="fc-ext">.' + FMT[file.fmt].ext + '</span><span><span class="fc-name">' + escHtml(file.name) + '</span><br><span class="fc-size">' + FMT[file.fmt].label + ', ' + fmtSize(file.blob.size) + '</span></span><span class="fc-dl">Download</span>';
  box.appendChild(a);
}

// ════════════ attach a screenshot ════════════
let attached = null;
function prepImage(file) {
  return new Promise((res, rej) => {
    const url = URL.createObjectURL(file), im = new Image();
    im.onload = () => {
      const s = Math.min(1, 1600 / Math.max(im.width, im.height)), w = Math.round(im.width * s), h = Math.round(im.height * s);
      const c = document.createElement('canvas'); c.width = w; c.height = h; const x = c.getContext('2d');
      x.fillStyle = '#fff'; x.fillRect(0, 0, w, h); x.drawImage(im, 0, 0, w, h);
      const dataUrl = c.toDataURL('image/jpeg', .92); URL.revokeObjectURL(url);
      res({ name: (file.name && !/^image\.\w+$/i.test(file.name)) ? file.name : 'Pasted screenshot', dataUrl, b64: dataUrl.split(',')[1], w, h });
    };
    im.onerror = () => { URL.revokeObjectURL(url); rej(new Error('That file is not an image I can read.')); };
    im.src = url;
  });
}
async function attachImage(file) {
  if (!file) return;
  try { attached = await prepImage(file); } catch (e) { flashHint(e.message); return; }
  renderTray(); goPage('home'); $('chatInput').focus();
}
function clearAttachment() { attached = null; renderTray(); }
function renderTray() {
  const t = $('imgTray');
  if (!attached) { t.hidden = true; t.innerHTML = ''; return; }
  t.hidden = false;
  t.innerHTML = '<img src="' + attached.dataUrl + '" alt=""><div class="it-meta"><b>' + escHtml(attached.name) + '</b><span>' + attached.w + '×' + attached.h + '. Say the format you want, like “make this a PDF”.</span></div><button class="it-x" onclick="clearAttachment()" aria-label="Remove image">✕</button>';
}
function flashHint(msg) { const h = document.querySelector('.composer-hint'); if (!h) return; h.textContent = msg; h.style.display = 'block'; h.style.color = 'var(--red)'; setTimeout(() => { h.textContent = 'Enter to send. Shift+Enter for a new line. Runs locally with Ollama.'; h.style.color = ''; h.style.display = ''; }, 4000); }
document.addEventListener('paste', e => {
  if (currentPage !== 'home') return;
  const it = [...(e.clipboardData ? e.clipboardData.items : [])].find(x => x.type.startsWith('image/'));
  if (it) { e.preventDefault(); attachImage(it.getAsFile()); }
});
(function () {
  const card = document.querySelector('.composer-card'); if (!card) return;
  ['dragenter', 'dragover'].forEach(ev => card.addEventListener(ev, e => { if ([...(e.dataTransfer.types || [])].includes('Files')) { e.preventDefault(); card.classList.add('drag'); } }));
  ['dragleave', 'drop'].forEach(ev => card.addEventListener(ev, () => card.classList.remove('drag')));
  card.addEventListener('drop', e => { e.preventDefault(); const f = [...e.dataTransfer.files].find(x => x.type.startsWith('image/')); if (f) attachImage(f); });
})();

// ════════════ read the screenshot ════════════
const VISION_RE = /llava|vision|minicpm-v|moondream|qwen[\d.]*-?vl|bakllava|gemma3(?!:1b)/i;
const VISION_PROMPT = 'Transcribe all the text in this screenshot into clean Markdown. Keep the original wording exactly. Use # headings for titles, - for bullet lists, 1. for numbered lists, and Markdown tables for tabular data. Put code in fenced code blocks. Do not describe the image and do not add commentary. Output only the transcription.';
async function findVisionModel() {
  try {
    const r = await fetch(OLLAMA + '/api/tags'), d = await r.json(), names = (d.models || []).map(m => m.name).filter(n => !/embed/i.test(n)), sel = $('chatModel').value;
    if (names.includes(sel) && VISION_RE.test(sel)) return sel;
    return names.find(n => VISION_RE.test(n)) || null;
  } catch (_) { return null; }
}
async function streamOllama(body, onText, signal) {
  const res = await fetch(OLLAMA + '/api/chat', { method: 'POST', headers: { 'Content-Type': 'application/json' }, signal, body: JSON.stringify({ stream: true, options: { temperature: 0 }, ...body }) });
  if (!res.ok) throw new Error('Ollama returned ' + res.status + ' for ' + body.model + '.');
  const rd = res.body.getReader(), dec = new TextDecoder(); let buf = '', out = '';
  for (;;) {
    const { done, value } = await rd.read(); if (done) break;
    buf += dec.decode(value, { stream: true }); let i;
    while ((i = buf.indexOf('\n')) >= 0) {
      const line = buf.slice(0, i).trim(); buf = buf.slice(i + 1); if (!line) continue;
      let j; try { j = JSON.parse(line); } catch (_) { continue; }
      if (j.error) throw new Error(j.error);
      if (j.message && j.message.content) { out += j.message.content; onText(out); }
    }
  }
  return out;
}
function cleanTranscript(s) {
  s = String(s || '').trim();
  const fenced = s.match(/^```(?:markdown|md)?\s*\n([\s\S]*?)\n```$/i); if (fenced) s = fenced[1].trim();
  s = s.replace(/^(here('| i)s|sure|certainly|okay)[^\n]*:\s*\n+/i, '');
  return s.trim();
}
async function ocrRead(img, say, signal) {
  await loadLib('tesseract');
  say('Reading the text with built-in OCR. The first run downloads the English language data, so it can take a moment…');
  const worker = await Tesseract.createWorker('eng', 1, { logger: m => { if (m.status === 'recognizing text') say('Reading the text with built-in OCR… ' + Math.round(m.progress * 100) + '%'); } });   // add 'hin' etc. here for other languages, e.g. 'eng+hin'
  const stop = () => worker.terminate(); if (signal) signal.addEventListener('abort', stop);
  try { const { data } = await worker.recognize(img.dataUrl); return (data.text || '').replace(/[ \t]+\n/g, '\n').replace(/\n{3,}/g, '\n\n').trim(); }
  finally { await worker.terminate().catch(() => {}); }
}
// returns { md, how }
async function readScreenshot(img, shell, signal) {
  const say = t => { shell.md.innerHTML = '<span class="stepline">' + escHtml(t) + '</span>'; scrollDown(); };
  const model = await findVisionModel();
  if (model) {
    try {
      say('Reading your screenshot with ' + model + '…');
      const md = cleanTranscript(await streamOllama({ model, messages: [{ role: 'user', content: VISION_PROMPT, images: [img.b64] }] }, t => { shell.md.classList.add('streaming'); shell.md.innerHTML = renderMd(cleanTranscript(t) || '…'); scrollDown(); }, signal));
      if (md.length > 2) return { md, how: 'Read with ' + model + '.' };
    } catch (e) { if (e.name === 'AbortError') throw e; }
  }
  const md = await ocrRead(img, say, signal);
  if (!md) throw new Error('I could not find any text in that image. Try a sharper or larger screenshot.');
  return { md, how: model ? 'The vision model did not return text, so I used built-in OCR.' : 'Read with built-in OCR. For better tables and layout, run: ollama pull llama3.2-vision' };
}
const renderMd = t => (typeof md === 'function' ? md(t) : escHtml(t));

// ════════════ the chat flow for a screenshot ════════════
async function docRequest(text, img) {
  const shell = addAssistantShell(); setBusy(true); chatAbort = new AbortController();
  const signal = chatAbort.signal, want = detectFormats(text), bad = detectUnsupported(text);
  const body = shell.el.querySelector('.body');
  let st = null;
  try {
    const got = await readScreenshot(img, shell, signal);
    st = { md: got.md, title: docTitle(got.md), made: [], prev: null, shell };
    shell.md.classList.remove('streaming'); shell.md.innerHTML = renderMd(st.md);
    shell.srcs.textContent = got.how;
    const files = document.createElement('div'); files.className = 'docfiles'; body.appendChild(files);
    const row = document.createElement('div'); row.className = 'fmtrow'; body.appendChild(row);
    st.files = files; st.row = row;
    renderFmtRow(st);
    for (const k of want) await addFormat(st, k);
    if (bad.length) shell.srcs.textContent += ' I can’t make .' + bad.join(', .') + ' files. ' + (want.length ? 'The others are ready.' : 'Pick one of the formats below.');
    else if (!want.length) shell.srcs.textContent += ' Pick the format you want below.';
    docActions(st);
    chatMsgs.push({ role: 'assistant', content: st.md }); saveCurrentChat();
  } catch (e) {
    shell.md.classList.remove('streaming');
    if (e.name === 'AbortError') shell.md.innerHTML = '<span class="stepline">Stopped.</span>';
    else shell.md.innerHTML = '<span style="color:var(--red)">' + escHtml(e.message || String(e)) + '</span>';
    chatMsgs.pop();
  }
  setBusy(false); chatAbort = null; scrollDown(true);
}
function renderFmtRow(st) {
  st.row.innerHTML = '<span>Save as</span>' + FMT_ORDER.filter(k => !st.made.includes(k)).map(k => '<button data-f="' + k + '">' + FMT[k].label + '</button>').join('');
  st.row.querySelectorAll('button').forEach(b => b.onclick = async () => { b.disabled = true; b.textContent = 'Making…'; await addFormat(st, b.dataset.f); });
}
async function addFormat(st, k) {
  if (st.made.includes(k)) return;
  const ph = document.createElement('div'); ph.className = 'stepline'; ph.textContent = 'Making your ' + FMT[k].label + ' file…'; st.files.appendChild(ph);
  try { const f = await makeFile(k, st.md, st.title); ph.remove(); addFileCard(st.files, f); st.made.push(k); }
  catch (e) { ph.innerHTML = '<span style="color:var(--red)">' + escHtml(e.message || String(e)) + '</span>'; }
  renderFmtRow(st); scrollDown();
}
function docActions(st) {
  const acts = st.shell.acts; acts.innerHTML = '';
  const mk = (t, fn) => { const b = document.createElement('button'); b.textContent = t; b.onclick = () => fn(b); acts.appendChild(b); return b; };
  mk('Copy', b => copyText(st.md, b));
  const edit = mk('Edit text', b => {
    const mdEl = st.shell.md;
    if (!st.editing) {
      st.editing = true; b.textContent = 'Save changes';
      const ta = document.createElement('textarea'); ta.className = 'edit-area'; ta.value = st.md; mdEl.replaceWith(ta); st.ta = ta; st.mdEl = mdEl; ta.focus();
    } else {
      st.editing = false; b.textContent = 'Edit text'; st.md = st.ta.value; st.title = docTitle(st.md);
      st.mdEl.innerHTML = renderMd(st.md); st.ta.replaceWith(st.mdEl);
      const again = st.made.slice(); st.made = []; st.files.innerHTML = ''; renderFmtRow(st);
      (async () => { for (const k of again) await addFormat(st, k); })();
      for (let i = chatMsgs.length - 1; i >= 0; i--) if (chatMsgs[i].role === 'assistant') { chatMsgs[i].content = st.md; break; }
      saveCurrentChat();
    }
  });
  mk('Tidy with AI', async b => {
    if (st.prev != null) { st.md = st.prev; st.prev = null; st.shell.md.innerHTML = renderMd(st.md); b.textContent = 'Tidy with AI'; return; }
    b.disabled = true; b.textContent = 'Tidying…'; const before = st.md;
    try {
      const out = await streamOllama({ model: $('chatModel').value, messages: [{ role: 'user', content: 'Fix obvious OCR mistakes and format the text below as clean Markdown: headings, lists and tables where the structure is clear. Keep every word and number. Do not add, remove or explain anything. Output only the Markdown.\n\n' + before }] }, t => { st.shell.md.innerHTML = renderMd(cleanTranscript(t)); }, null);
      const c = cleanTranscript(out); if (c.length > 2) { st.prev = before; st.md = c; st.title = docTitle(c); b.textContent = 'Undo tidy'; }
      const again = st.made.slice(); st.made = []; st.files.innerHTML = ''; renderFmtRow(st); for (const k of again) await addFormat(st, k);
    } catch (e) { st.shell.md.innerHTML = renderMd(before); b.textContent = 'Tidy with AI'; }
    b.disabled = false;
  });
}

// ════════════ "Save as…" on any normal answer ════════════
function answerSaveRow(shell, answer) {
  let row = shell.el.querySelector('.fmtrow.ans');
  if (row) { row.remove(); return; }
  row = document.createElement('div'); row.className = 'fmtrow ans'; row.innerHTML = '<span>Save this answer as</span>' + ['pdf', 'docx', 'md', 'txt', 'html'].map(k => '<button data-f="' + k + '">' + FMT[k].label + '</button>').join('');
  shell.el.querySelector('.body').appendChild(row);
  row.querySelectorAll('button').forEach(b => b.onclick = async () => {
    const old = b.textContent; b.disabled = true; b.textContent = 'Making…';
    try { const f = await makeFile(b.dataset.f, answer, docTitle(answer)); saveBlob(f.blob, f.name); b.textContent = 'Saved'; }
    catch (e) { b.textContent = 'Failed'; flashHint(e.message); }
    setTimeout(() => { b.disabled = false; b.textContent = old; }, 1800);
  });
}

