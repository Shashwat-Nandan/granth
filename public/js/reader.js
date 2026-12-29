// The reading view: pages laid out with CSS columns, one chapter at a time.
// A place in a book is { c: chapter, o: character offset in that chapter }, so it
// survives any change of type size, screen or device.
import { esc } from './importer.js';
import * as store from './store.js';

const $ = (s, r = document) => r.querySelector(s);
const root = $('#reader');
const PER_MINUTE = 1250; // characters
const DEFAULTS = { theme: matchMedia('(prefers-color-scheme: dark)').matches ? 'night' : 'paper', font: 'Literata', size: 19, lead: 1.6, margin: 1, justify: false };
const FONTS = [['Literata', 'Literata'], ['EB Garamond', 'Garamond'], ['Mukta', 'Mukta'], ['Atkinson Hyperlegible', 'Hyperlegible']];
const THEMES = [['paper', 'Paper'], ['sepia', 'Sepia'], ['slate', 'Slate'], ['night', 'Night']];
const COLORS = ['yellow', 'pink', 'green', 'blue'];
const icon = d => `<svg viewBox="0 0 24 24" aria-hidden="true">${d}</svg>`;
const I = {
  back: icon('<path d="m14 5-7 7 7 7"/>'), next: icon('<path d="m10 5 7 7-7 7"/>'), toc: icon('<path d="M4 6h16M4 12h16M4 18h10"/>'), find: icon('<circle cx="10.5" cy="10.5" r="6.5"/><path d="m15.5 15.5 5 5"/>'),
  marks: icon('<path d="m4 20 1-5L16 4l4 4L9 19Zm9-13 4 4"/>'), mark: icon('<path d="M6 3h12v18l-6-5-6 5Z"/>'), close: icon('<path d="m6 6 12 12M18 6 6 18"/>'),
};

let B = null;          // the open book: { meta, toc, refs, chunk(k), starts, total }
let at = { c: 0, o: 0 }, page = 0, pages = 1, stride = 1, nodes = [], length = 1, back = null, token = 0, saveTimer;
let cfg = DEFAULTS, stage, flow;

// ---------- text offsets ----------
function indexText(el) {
  const out = []; let n = 0;
  const w = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
  while (w.nextNode()) { const t = w.currentNode; if (t.parentNode === el && !t.data.trim()) continue; out.push({ t, s: n }); n += t.data.length; }
  return { nodes: out, length: n };
}
function locate(o, list = nodes) {
  let a = 0, b = list.length - 1;
  while (a < b) { const m = (a + b + 1) >> 1; list[m].s <= o ? a = m : b = m - 1; }
  const n = list[a];
  return n && [n.t, Math.max(0, Math.min(o - n.s, n.t.data.length))];
}
function rangeOf(s, e) { const a = locate(s), b = locate(Math.max(s, e - 1)), r = document.createRange(); r.setStart(...a); r.setEnd(b[0], Math.min(b[1] + 1, b[0].data.length)); return r; }
function offsetOf(node, off) {
  if (node.nodeType !== 3) { const next = node.childNodes[off]; const hit = nodes.find(n => next ? next.contains(n.t) || next.compareDocumentPosition(n.t) & 4 : node.compareDocumentPosition(n.t) === 4); return hit ? hit.s : length; }
  const n = nodes.find(x => x.t === node); return n ? n.s + off : 0;
}
function pageOf(o) {
  if (!nodes.length) return 0;
  const r = document.createRange();
  for (let i = o; i < Math.min(length, o + 400); i++) {
    const [t, k] = locate(i);
    if (k >= t.data.length) continue;
    r.setStart(t, k); r.setEnd(t, k + 1);
    const box = r.getClientRects()[0];
    if (box && (box.width || box.height)) return Math.max(0, Math.min(pages - 1, Math.floor((box.left - flow.getBoundingClientRect().left + 2) / stride)));
  }
  return o ? pages - 1 : 0;
}
function firstOffset(p) {
  let a = 0, b = Math.max(0, length - 1);
  while (a < b) { const m = (a + b) >> 1; pageOf(m) >= p ? b = m : a = m + 1; }
  return a;
}

// ---------- layout ----------
function layout() {
  const style = getComputedStyle(stage), W = stage.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight);
  const H = stage.clientHeight - parseFloat(style.paddingTop) - parseFloat(style.paddingBottom);
  const measure = cfg.size * [40, 34, 28][cfg.margin], two = W > Math.max(860, measure * 1.45), gap = two ? 72 : 48;
  const col = Math.floor(Math.min(measure, two ? (W - gap) / 2 : W)), width = two ? col * 2 + gap : col;
  Object.assign(flow.style, { width: `${width}px`, height: `${Math.floor(H)}px`, columnWidth: `${col}px`, columnGap: `${gap}px`, columnCount: two ? 2 : 1 });
  flow.parentNode.style.width = `${width + 16}px`;
  flow.style.setProperty('--page', `${Math.floor(H)}px`);
  root.classList.toggle('two', two);
  stride = width + gap;
  pages = Math.max(1, Math.ceil((flow.scrollWidth + gap - 4) / stride));
}
function show(p, animate = false) {
  page = Math.max(0, Math.min(pages - 1, p));
  flow.style.transition = animate && !matchMedia('(prefers-reduced-motion: reduce)').matches ? 'transform .22s ease-out' : 'none';
  flow.style.transform = `translateX(${-page * stride}px)`;
  status();
}
function relayout() { if (!B || !flow.firstChild) return; layout(); show(pageOf(at.o)); }

async function open(c, where = 0, { animate = false } = {}) {
  const mine = ++token;
  c = Math.max(0, Math.min(B.toc.length - 1, c));
  root.classList.add('busy');
  let html;
  try { html = (await B.chunk(B.toc[c].k))[c - B.firstOf[B.toc[c].k]]; }
  catch { if (mine === token) { root.classList.remove('busy'); say('That chapter didn’t load. Check your connection and turn the page again.'); } return false; }
  if (mine !== token) return false;
  // Safe: this HTML was written by our own sanitiser in importer.js.
  flow.innerHTML = html;
  ({ nodes, length } = indexText(flow));
  at = { c, o: 0 };
  layout();
  if (typeof where === 'object') { const el = flow.querySelector(`[data-id="${where.id}"]`); where = el ? offsetOf(el, 0) : 0; at.o = where; show(pageOf(where)); }
  else if (where === Infinity) { show(pages - 1); at.o = firstOffset(page); }
  else { at.o = where; show(where ? pageOf(where) : 0); }
  paint(); closeMenu();
  root.classList.remove('busy');
  if (animate) flow.animate([{ opacity: .2 }, { opacity: 1 }], 160);
  const next = B.toc[c + 1]; if (next) B.chunk(next.k).catch(() => {});
  for (const img of flow.querySelectorAll('img')) if (!img.complete) img.addEventListener('load', () => mine === token && relayout(), { once: true });
  save();
  return true;
}
function turn(d) {
  if (root.classList.contains('busy')) return;
  hidePop();
  if (page + d >= pages) return at.c + 1 < B.toc.length ? open(at.c + 1, 0, { animate: true }) : finish();
  if (page + d < 0) return at.c > 0 && open(at.c - 1, Infinity, { animate: true });
  show(page + d, true);
  at.o = page ? firstOffset(page) : 0;
  save();
}

// ---------- progress ----------
const fraction = () => {
  const end = at.c === B.toc.length - 1 && page === pages - 1;
  return end ? 1 : Math.min(.9999, (B.starts[at.c] + B.toc[at.c].n * (at.o / (length || 1))) / B.total);
};
const minutes = n => { const m = Math.max(1, Math.round(n / PER_MINUTE)); return m < 60 ? `${m} min` : `${Math.floor(m / 60)} h${m % 60 ? ` ${m % 60} min` : ''}`; };
export const readingTime = minutes;
export function chapterName(toc, c) { let n = 0; while (c > 0 && toc[c].t === null) { c--; n++; } return (toc[c].t || 'Untitled') + (n ? ' (continued)' : ''); }
function status() {
  if (!B) return;
  const f = fraction(), left = B.toc[at.c].n * (1 - (page + 1) / pages);
  $('#r-chapter').textContent = chapterName(B.toc, at.c);
  $('#r-left').textContent = page === pages - 1 ? 'Last page of this chapter' : `${minutes(left)} left in chapter`;
  $('#r-pct').textContent = `${Math.floor(f * 100)}%`;
  const s = $('#r-slide'); if (document.activeElement !== s || !s.dataset.drag) { s.value = Math.round(f * 1000); s.style.setProperty('--f', `${f * 100}%`); }
  s.setAttribute('aria-valuetext', `${Math.floor(f * 100)}%, ${chapterName(B.toc, at.c)}`);
  const marked = marks().find(m => m.b && m.c === at.c && m.s >= at.o && (page === pages - 1 || pageOf(m.s) === page));
  const b = $('#r-mark'); b.setAttribute('aria-pressed', !!marked); b.dataset.k = marked?.k || ''; b.title = b.ariaLabel = marked ? 'Remove bookmark' : 'Bookmark this page';
}
function save() {
  status();
  clearTimeout(saveTimer);
  const place = { c: at.c, o: at.o, f: +fraction().toFixed(4), at: Date.now() }, id = B.meta.id;
  saveTimer = setTimeout(saveNow, 500);
  saveNow.job = () => store.set(`p:${id}`, place);
}
function saveNow() { clearTimeout(saveTimer); saveNow.job?.(); saveNow.job = null; }
function seek(f) {
  const x = f * B.total; let c = B.starts.findLastIndex(s => s <= x);
  const part = B.toc[c].n ? (x - B.starts[c]) / B.toc[c].n : 0;
  return open(c, 0).then(ok => { if (ok && part > 0) { at.o = Math.floor(Math.min(.999, part) * length); show(pageOf(at.o)); at.o = firstOffset(page); save(); } });
}
function finish() {
  saveNow();
  const shelf = store.get(`l:${B.meta.id}`) || {};
  if (shelf.s !== 'done') store.set(`l:${B.meta.id}`, { ...shelf, s: 'done', at: Date.now() });
  say(`You finished ${B.meta.title}. It’s now under Finished in My books.`);
}

// ---------- highlights, notes, bookmarks ----------
const marks = () => store.list(`k:${B.meta.id}:`);
const newId = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
function paint() {
  if (!globalThis.Highlight || !CSS.highlights) return;
  const sets = Object.fromEntries(COLORS.map(c => [c, new Highlight()]));
  for (const m of marks()) if (!m.b && m.c === at.c && m.s < length) (sets[m.col] || sets.yellow).add(rangeOf(m.s, m.e));
  for (const c of COLORS) CSS.highlights.set(`hl-${c}`, sets[c]);
}
function selected() {
  const s = getSelection();
  if (!s.rangeCount || s.isCollapsed || !flow.contains(s.anchorNode)) return null;
  const r = s.getRangeAt(0); if (!flow.contains(r.commonAncestorContainer)) return null;
  const a = offsetOf(r.startContainer, r.startOffset), e = offsetOf(r.endContainer, r.endOffset), text = s.toString().trim();
  return text && e > a ? { s: a, e, text, box: r.getBoundingClientRect() } : null;
}
function menu(html, box) {
  const m = $('#r-menu');
  m.innerHTML = html; m.hidden = false;
  const w = m.offsetWidth, h = m.offsetHeight, top = box.top - h - 12;
  m.style.left = `${Math.max(12, Math.min(innerWidth - w - 12, box.left + box.width / 2 - w / 2))}px`;
  m.style.top = `${Math.max(12, Math.min(innerHeight - h - 12, top < 12 ? box.bottom + 14 : top))}px`;
}
function closeMenu() { const m = $('#r-menu'); if (m) m.hidden = true; menu.sel = menu.k = null; }
const swatches = cur => COLORS.map(c => `<button class="swatch ${c}" data-col="${c}" aria-label="Highlight ${c}" aria-pressed="${c === cur}"></button>`).join('');
function selectionMenu() {
  const s = selected();
  if (!s) { if (menu.sel) closeMenu(); return; }
  const col = store.get('settings')?.col || 'yellow';
  menu(`${swatches(col)}<button data-do="note">Note</button><button data-do="copy">Copy</button>`, s.box);
  menu.sel = s; menu.k = null;
}
function markMenu(m, box) {
  menu(`${swatches(m.col)}<button data-do="note">${m.n ? 'Edit note' : 'Note'}</button><button data-do="remove">Remove</button>${m.n ? `<p>${esc(m.n)}</p>` : ''}`, box);
  menu.k = m.k; menu.sel = null;
}
async function menuClick(e) {
  const b = e.target.closest('button'); if (!b) return;
  const s = menu.sel, k = menu.k, col = b.dataset.col, act = b.dataset.do;
  if (act === 'copy') { try { await navigator.clipboard.writeText(s.text); say('Copied'); } catch { say('Your browser didn’t allow copying.'); } closeMenu(); getSelection().removeAllRanges(); return; }
  if (act === 'remove') { store.set(k, null); closeMenu(); paint(); return say('Highlight removed'); }
  let key = k;
  if (s) {
    key = `k:${B.meta.id}:${newId()}`;
    store.set(key, { c: at.c, s: s.s, e: s.e, q: s.text.slice(0, 600), col: col || store.get('settings')?.col || 'yellow', at: Date.now() });
    getSelection().removeAllRanges();
  } else if (col) store.set(k, { ...store.get(k), col });
  if (col) store.set('settings', { ...cfg, col }), cfg = { ...cfg, col };
  paint(); closeMenu();
  if (act === 'note') noteBox(key);
}
function noteBox(key) {
  const m = store.get(key);
  panel('Note', `<blockquote>${esc(m.q)}</blockquote><form id="note-form"><label for="note-text">Your note</label><textarea id="note-text" rows="6" maxlength="4000">${esc(m.n || '')}</textarea><button class="solid">Save note</button></form>`);
  $('#note-text').focus();
  $('#note-form').onsubmit = e => { e.preventDefault(); store.set(key, { ...m, n: $('#note-text').value.trim() }); closePanel(); say('Note saved'); };
}
function toggleMark() {
  const k = $('#r-mark').dataset.k;
  if (k) store.set(k, null);
  else { const [t, i] = locate(at.o) || [{ data: '' }, 0]; store.set(`k:${B.meta.id}:${newId()}`, { b: 1, c: at.c, s: at.o, q: (t.data.slice(i) + ' ' + (nodes.find(n => n.s > at.o)?.t.data || '')).replace(/\s+/g, ' ').trim().slice(0, 140).replace(/\s\S*$/, ''), at: Date.now() }); }
  status(); say(k ? 'Bookmark removed' : 'Page bookmarked');
}

// ---------- links and footnotes ----------
async function follow(a) {
  const id = a.dataset.go, c = B.refs[id];
  if (c === undefined) return;
  if (/^[[(]?\s*(\d{1,4}|[a-z]|[*†‡§]+)\s*[\])]?$/i.test(a.textContent.trim())) {
    const t = document.createElement('template');
    t.innerHTML = (await B.chunk(B.toc[c].k))[c - B.firstOf[B.toc[c].k]];
    const el = t.content.querySelector(`[data-id="${id}"]`), block = el?.closest('li,dd,td,p,blockquote') || el;
    const text = block?.textContent.replace(/\s+/g, ' ').trim().replace(/[↩︎↑]+$/, '');
    if (text && text.length > 3) {
      const p = $('#r-pop'); p.innerHTML = `<p></p><button data-id="${esc(id)}">Go to note</button>`; p.firstChild.textContent = text; p.hidden = false; return;
    }
  }
  jump(c, { id });
}
function jump(c, where) { back = { ...at }; hidePop(); open(c, where, { animate: true }); $('#r-back').hidden = false; }
const hidePop = () => { const p = $('#r-pop'); if (p) p.hidden = true; };

// ---------- side panel ----------
let returnFocus;
function panel(title, html) {
  const p = $('#r-panel'); returnFocus ??= document.activeElement;
  p.innerHTML = `<header><h2>${esc(title)}</h2><button data-close aria-label="Close">${I.close}</button></header><div class="body">${html}</div>`;
  p.hidden = false; root.classList.add('panelled'); closeMenu(); hidePop();
  $('[data-close]', p).focus({ preventScroll: true });
}
function closePanel() { const p = $('#r-panel'); if (p.hidden) return; p.hidden = true; root.classList.remove('panelled'); search.run = 0; returnFocus?.focus?.({ preventScroll: true }); returnFocus = null; }
function contents() {
  panel('Contents', `${B.toc.length > 60 ? '<input id="toc-q" type="search" placeholder="Filter chapters" aria-label="Filter chapters">' : ''}<ol class="toc">${B.toc.map((t, i) => t.t === null ? '' : `<li><button data-c="${i}"${i <= at.c && (B.toc.findIndex((x, j) => j > i && x.t !== null) + B.toc.length + 1) % (B.toc.length + 1) > at.c ? ' aria-current="true"' : ''}><span>${esc(t.t)}</span><small>${Math.floor(B.starts[i] / B.total * 100)}%</small></button></li>`).join('')}</ol>`);
  $('#r-panel [aria-current]')?.scrollIntoView({ block: 'center' });
  const f = $('#toc-q'); if (f) f.oninput = () => { const q = f.value.trim().toLowerCase(); for (const li of $('#r-panel .toc').children) li.hidden = !li.textContent.toLowerCase().includes(q); };
}
function notes() {
  const all = marks().sort((a, b) => a.c - b.c || a.s - b.s);
  panel('Notes and bookmarks', all.length ? `<ol class="notes">${all.map(m => `<li><button data-c="${m.c}" data-o="${m.s}"><small>${m.b ? 'Bookmark' : 'Highlight'} · ${esc(chapterName(B.toc, Math.min(m.c, B.toc.length - 1)))}</small><q class="${COLORS.includes(m.col) ? m.col : ''}">${esc(m.q)}</q>${m.n ? `<p>${esc(m.n)}</p>` : ''}</button><button class="drop" data-k="${esc(m.k)}" aria-label="Delete">${I.close}</button></li>`).join('')}</ol><button class="solid" id="copy-notes">Copy all as text</button>` : '<p class="empty">Select any passage to highlight it or add a note. Use the ribbon at the top to bookmark a page.</p>');
  const b = $('#copy-notes'); if (b) b.onclick = async () => { try { await navigator.clipboard.writeText(`${B.meta.title}, ${B.meta.author}\n\n` + all.map(m => `“${m.q}”\n${chapterName(B.toc, m.c)}${m.n ? `\nNote: ${m.n}` : ''}`).join('\n\n')); say('Copied'); } catch { say('Your browser didn’t allow copying.'); } };
}
function type() {
  const seg = (name, opts, cur) => opts.map(([v, l, st = '']) => `<label${st}><input type="radio" name="${name}" value="${v}"${String(v) === String(cur) ? ' checked' : ''}><span>${l}</span></label>`).join('');
  panel('Type and theme', `<form id="type">
    <fieldset class="themes"><legend>Page</legend>${THEMES.map(([v, l]) => `<label class="t-${v}"><input type="radio" name="theme" value="${v}"${v === cfg.theme ? ' checked' : ''}><span>${l}</span></label>`).join('')}</fieldset>
    <fieldset class="step"><legend>Text size</legend><button type="button" data-size="-1" aria-label="Smaller text"><span style="font-size:15px">A</span></button><output id="size-out">${cfg.size}</output><button type="button" data-size="1" aria-label="Larger text"><span style="font-size:26px">A</span></button></fieldset>
    <fieldset class="fonts"><legend>Typeface</legend>${seg('font', FONTS.map(([v, l]) => [v, l, ` style="font-family:'${v}'"`]), cfg.font)}</fieldset>
    <fieldset class="seg"><legend>Line spacing</legend>${seg('lead', [[1.4, 'Tight'], [1.6, 'Normal'], [1.85, 'Open']], cfg.lead)}</fieldset>
    <fieldset class="seg"><legend>Line length</legend>${seg('margin', [[2, 'Short'], [1, 'Medium'], [0, 'Long']], cfg.margin)}</fieldset>
    <label class="check"><input type="checkbox" name="justify"${cfg.justify ? ' checked' : ''}> <span>Straight right edge</span></label></form>`);
  const f = $('#type');
  const apply = c => { cfg = { ...cfg, ...c }; store.set('settings', cfg); dress(); relayout(); };
  f.onchange = () => apply({ theme: f.theme.value, font: f.font.value, lead: +f.lead.value, margin: +f.margin.value, justify: f.justify.checked });
  f.onclick = e => { const b = e.target.closest('[data-size]'); if (b) { apply({ size: Math.max(13, Math.min(36, cfg.size + b.dataset.size * (cfg.size >= 24 ? 2 : 1))) }); $('#size-out').textContent = cfg.size; } };
}
// Search ignores case, Latin accents, curly quotes and Vedic accent marks.
function fold(s) {
  let out = ''; const map = [];
  for (let i = 0; i < s.length; i++) {
    let c = s[i];
    if (c === '\u0951' || c === '\u0952' || (c >= '\u0300' && c <= '\u036f')) continue;
    if (c > '\u00bf' && c < '\u0250' || c >= '\u1e00' && c < '\u2000') c = c.normalize('NFD')[0];
    if (c === '’' || c === '‘') c = "'"; else if (c === '“' || c === '”') c = '"';
    c = c.toLowerCase(); out += c; for (let j = 0; j < c.length; j++) map.push(i);
  }
  return { out, map };
}
function search() {
  panel('Search this book', `<form id="book-q"><input id="book-query" type="search" placeholder="Word or phrase" aria-label="Word or phrase" enterkeyhint="search"><button class="solid">Search</button></form><p class="empty" id="book-n" role="status"></p><ol class="notes" id="book-hits"></ol>`);
  $('#book-query').focus();
  $('#book-q').onsubmit = async e => {
    e.preventDefault();
    const q = fold($('#book-query').value.trim()).out, run = search.run = Math.random(), hits = $('#book-hits'), n = $('#book-n');
    hits.textContent = ''; if (q.length < 2) { n.textContent = 'Type at least two letters.'; return; }
    let count = 0, paused = performance.now();
    try {
      for (let c = 0; c < B.toc.length && count < 100; c++) {
        const html = (await B.chunk(B.toc[c].k))[c - B.firstOf[B.toc[c].k]];
        if (performance.now() - paused > 40) { n.textContent = `Searching… ${Math.floor(B.starts[c] / B.total * 100)}%`; await new Promise(r => setTimeout(r)); paused = performance.now(); }
        if (search.run !== run) return;
        const t = document.createElement('template'); t.innerHTML = html;
        const text = indexText(t.content).nodes.map(x => x.t.data).join(''), { out, map } = fold(text);
        for (let i = out.indexOf(q); i >= 0 && count < 100; i = out.indexOf(q, i + q.length)) {
          const s = map[i], end = map[i + q.length - 1] + 1, li = document.createElement('li'); count++;
          li.innerHTML = `<button data-c="${c}" data-o="${s}" data-e="${end}"><small>${esc(chapterName(B.toc, c))}</small><span>…${esc(text.slice(Math.max(0, s - 50), s))}<mark>${esc(text.slice(s, end))}</mark>${esc(text.slice(end, end + 70))}…</span></button>`;
          hits.append(li);
        }
      }
      n.textContent = count >= 100 ? 'Showing the first 100 matches.' : count ? `${count} ${count === 1 ? 'match' : 'matches'}` : 'No matches in this book.';
    } catch { if (search.run === run) n.textContent = 'Part of the book didn’t load. Check your connection and search again.'; }
  };
}
async function panelClick(e) {
  if (e.target.closest('[data-close]')) return closePanel();
  const drop = e.target.closest('.drop'); if (drop) { store.set(drop.dataset.k, null); paint(); status(); return notes(); }
  const b = e.target.closest('button[data-c]'); if (!b) return;
  const { c, o, e: end } = b.dataset;
  closePanel(); back = { ...at }; $('#r-back').hidden = false;
  await open(+c, +(o || 0), { animate: true });
  if (end && globalThis.Highlight) { const h = new Highlight(rangeOf(+o, +end)); CSS.highlights.set('found', h); setTimeout(() => CSS.highlights.delete('found'), 4000); }
}

// ---------- setup ----------
let say = () => {};
function dress() {
  root.dataset.theme = cfg.theme;
  root.style.setProperty('--font', `'${cfg.font}'`); root.style.setProperty('--size', `${cfg.size}px`); root.style.setProperty('--lead', cfg.lead);
  root.classList.toggle('justify', cfg.justify);
  $('meta[name=theme-color]').content = { paper: '#ffffff', sepia: '#f3e4c4', slate: '#39434a', night: '#0e1212' }[cfg.theme];
}
function build() {
  root.innerHTML = `<header class="bar"><button id="r-close" aria-label="Close book">${I.back}</button><h1 id="r-title"></h1>
    <button id="r-toc" aria-label="Contents" title="Contents">${I.toc}</button><button id="r-find" aria-label="Search this book" title="Search">${I.find}</button><button id="r-notes" aria-label="Notes and bookmarks" title="Notes">${I.marks}</button><button id="r-type" aria-label="Type and theme" title="Type and theme"><b aria-hidden="true">Aa</b></button><button id="r-mark">${I.mark}</button></header>
  <div id="stage" tabindex="0" role="document" aria-label="Book page"><div id="clip"><div id="flow"></div></div></div>
  <button id="r-prev" class="edge" aria-label="Previous page">${I.back}</button><button id="r-next" class="edge" aria-label="Next page">${I.next}</button>
  <footer class="bar"><input id="r-slide" type="range" min="0" max="1000" aria-label="Place in book"><p><span id="r-chapter"></span><span id="r-left"></span><b id="r-pct"></b></p></footer>
  <button id="r-back" hidden>Back to where I was</button><div id="r-pop" role="note" hidden></div><div id="r-menu" role="toolbar" aria-label="Highlight" hidden></div><aside id="r-panel" role="dialog" aria-label="Book panel" hidden></aside>`;
  stage = $('#stage'); flow = $('#flow');
  $('#r-close').onclick = () => { location.hash = B.from; };
  $('#r-toc').onclick = contents; $('#r-find').onclick = search; $('#r-notes').onclick = notes; $('#r-type').onclick = type; $('#r-mark').onclick = toggleMark;
  $('#r-prev').onclick = () => turn(-1); $('#r-next').onclick = () => turn(1);
  $('#r-back').onclick = () => { $('#r-back').hidden = true; if (back) open(back.c, back.o, { animate: true }); back = null; };
  $('#r-menu').onclick = menuClick; $('#r-menu').onpointerdown = e => e.preventDefault(); // keep the selection
  $('#r-panel').onclick = panelClick;
  $('#r-pop').onclick = e => { const b = e.target.closest('button'); if (b) jump(B.refs[b.dataset.id], { id: b.dataset.id }); };
  const slide = $('#r-slide');
  slide.oninput = () => { slide.dataset.drag = 1; const f = slide.value / 1000; slide.style.setProperty('--f', `${f * 100}%`); $('#r-pct').textContent = `${Math.floor(f * 100)}%`; $('#r-chapter').textContent = chapterName(B.toc, Math.max(0, B.starts.findLastIndex(s => s <= f * B.total))); };
  slide.onchange = () => { delete slide.dataset.drag; back = { ...at }; $('#r-back').hidden = false; seek(slide.value / 1000); };

  let touch = null, swiped = false;
  stage.addEventListener('touchstart', e => { swiped = false; touch = e.touches.length === 1 ? { x: e.touches[0].clientX, y: e.touches[0].clientY, t: Date.now() } : null; }, { passive: true });
  stage.addEventListener('touchend', e => {
    if (!touch || selected()) return;
    const dx = e.changedTouches[0].clientX - touch.x, dy = e.changedTouches[0].clientY - touch.y;
    if (Math.abs(dx) > 45 && Math.abs(dx) > Math.abs(dy) * 1.5 && Date.now() - touch.t < 700) { swiped = true; turn(dx < 0 ? 1 : -1); }
  }, { passive: true });
  stage.addEventListener('click', e => {
    if (swiped || selected()) { swiped = false; return; }
    const a = e.target.closest('a');
    if (a?.dataset.go) { e.preventDefault(); return follow(a); }
    if (a?.href) return;
    if (!$('#r-pop').hidden || !$('#r-menu').hidden || !$('#r-panel').hidden) { hidePop(); closeMenu(); closePanel(); return; }
    const hit = markAt(e.clientX, e.clientY); if (hit) return markMenu(hit, { top: e.clientY - 8, bottom: e.clientY + 8, left: e.clientX, width: 0 });
    const x = (e.clientX - stage.getBoundingClientRect().left) / stage.clientWidth;
    if (x < .3) turn(-1); else if (x > .7) turn(1); else root.classList.toggle('plain');
  });
  // The browser scrolls a clipped box to follow a selection or focus; pages must not move.
  for (const box of [stage, flow.parentNode]) box.addEventListener('scroll', () => { box.scrollLeft = 0; box.scrollTop = 0; });
  let wheel = 0;
  stage.addEventListener('wheel', e => { if (Date.now() - wheel < 350 || Math.abs(e.deltaY) + Math.abs(e.deltaX) < 12) return; wheel = Date.now(); turn(e.deltaY + e.deltaX > 0 ? 1 : -1); }, { passive: true });
  let st; document.addEventListener('selectionchange', () => { if (root.hidden) return; clearTimeout(st); st = setTimeout(selectionMenu, 250); });
  addEventListener('keydown', e => {
    if (root.hidden || e.metaKey || e.ctrlKey || e.altKey) return;
    if (e.key === 'Escape') { if (!$('#r-panel').hidden) return closePanel(); if (!$('#r-pop').hidden || !$('#r-menu').hidden) { hidePop(); return closeMenu(); } location.hash = B.from; return; }
    if (e.target.closest('input,textarea,#r-panel')) return;
    const onButton = e.target.closest('button,a');
    if (['ArrowRight', 'PageDown'].includes(e.key) || (e.key === ' ' && !onButton && !e.shiftKey)) { e.preventDefault(); turn(1); }
    else if (['ArrowLeft', 'PageUp'].includes(e.key) || (e.key === ' ' && !onButton)) { e.preventDefault(); turn(-1); }
    else if (e.key === '/') { e.preventDefault(); search(); } else if (e.key === 'b') toggleMark(); else if (e.key === 't') contents();
  });
  new ResizeObserver(() => { if (!root.hidden && B) relayout(); }).observe(stage);
  addEventListener('pagehide', saveNow); addEventListener('visibilitychange', () => document.visibilityState === 'hidden' && saveNow(), true);
}
function markAt(x, y) {
  let node, off;
  if (document.caretPositionFromPoint) { const p = document.caretPositionFromPoint(x, y); node = p?.offsetNode; off = p?.offset; }
  else { const r = document.caretRangeFromPoint?.(x, y); node = r?.startContainer; off = r?.startOffset; }
  if (!node || node.nodeType !== 3 || !flow.contains(node)) return null;
  const o = offsetOf(node, off), m = marks().find(m => !m.b && m.c === at.c && m.s <= o && o <= m.e);
  return m && [...rangeOf(m.s, m.e).getClientRects()].some(r => x >= r.left - 2 && x <= r.right + 2 && y >= r.top - 2 && y <= r.bottom + 2) ? m : null;
}

/** book: { meta, toc, refs, chunk(k) } · from: the hash to return to */
export async function read(book, from, toast) {
  say = toast;
  if (!root.firstChild) build();
  const starts = []; let total = 0; for (const t of book.toc) { starts.push(total); total += t.n; }
  const firstOf = {}; book.toc.forEach((t, i) => { firstOf[t.k] ??= i; });
  B = { ...book, starts, total: total || 1, firstOf, from };
  cfg = { ...DEFAULTS, ...store.get('settings') };
  back = null; $('#r-back').hidden = true; hidePop(); closeMenu(); $('#r-panel').hidden = true; root.classList.remove('panelled', 'plain');
  dress(); $('#r-title').textContent = B.meta.title; $('#r-title').lang = B.meta.lang || 'en'; flow.lang = B.meta.lang || 'en'; flow.textContent = '';
  root.hidden = false; document.body.classList.add('reading');
  const place = store.get(`p:${B.meta.id}`) || { c: 0, o: 0 };
  await Promise.race([document.fonts.load(`${cfg.size}px '${cfg.font}'`).catch(() => {}), new Promise(r => setTimeout(r, 1500))]);
  await open(place.c, place.o);
  stage.focus({ preventScroll: true });
  document.fonts.ready.then(relayout);
}
export function close() {
  if (root.hidden) return;
  saveNow(); token++; root.hidden = true; document.body.classList.remove('reading'); B = null; flow.textContent = '';
  if (globalThis.Highlight) CSS.highlights?.clear();
  $('meta[name=theme-color]').content = '#00494f';
}
