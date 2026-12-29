// Turns an EPUB, an HTML page or plain text into Granth's book format.
// Runs unchanged in the browser and in Node: the caller supplies `unzipSync`
// (fflate) and `parse(html) -> Document` (DOMParser or linkedom).
//
// Output: { meta, toc: [{ t, n, k }], chunks: [[html, ...], ...], refs }
//   toc[i].t  chapter title, or null when it continues the previous chapter
//   toc[i].n  length of the chapter's text, in characters
//   toc[i].k  index of the chunk that holds the chapter's HTML
//   refs      link target number -> chapter index
//
// Book files are untrusted. No source markup is ever passed through: the
// sanitiser walks the parsed tree and writes its own tags and attributes.

const KEEP = new Set(('p h1 h2 h3 h4 h5 h6 blockquote ul ol li dl dt dd table thead tbody tfoot tr td th caption ' +
  'br hr em i b strong small sup sub span figure figcaption a cite q pre code hgroup img').split(' '));
const DROP = new Set(('script style head title link meta iframe object embed form input button select textarea svg math ' +
  'template noscript audio video canvas base frame frameset').split(' '));
const WRAP = new Set('div section article main body header footer aside nav center hgroup figure'.split(' '));
const BLOCK = new Set(('p h1 h2 h3 h4 h5 h6 blockquote ul ol dl table hr figure pre div section article main header ' +
  'footer aside nav center hgroup li').split(' '));
const VOID = new Set('area base br col embed hr img input link meta source track wbr'.split(' '));

const MAX_CHAPTER = 60_000;    // longer chapters are cut so that page layout stays fast
const MAX_CHUNK = 420_000;
const MAX_IMAGE = 400_000;
const MAX_IMAGES_TOTAL = 8_000_000;
const MAX_UNZIPPED = 200_000_000;

export const esc = s => String(s ?? '').replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
const squash = s => String(s ?? '').replace(/\s+/g, ' ').trim();
const tag = n => (n.localName || n.nodeName || '').toLowerCase();
const href = n => attr(n, 'href');
const attr = (n, a) => (n.getAttribute && n.getAttribute(a)) || '';

// XHTML allows <a id="x"/>; an HTML parser would leave that tag open.
const openSelfClosed = s => s.replace(/<([a-zA-Z][\w:.-]*)((?:\s+[^\s=>/]+(?:\s*=\s*(?:"[^"]*"|'[^']*'|[^\s"'>]+))?)*)\s*\/>/g,
  (m, name, rest) => VOID.has(name.toLowerCase()) ? m : `<${name}${rest}></${name}>`);

function decode(bytes) {
  const head = new TextDecoder('latin1').decode(bytes.subarray(0, 1024));
  const named = /(?:encoding|charset)\s*=\s*["']?([\w-]+)/i.exec(head)?.[1];
  if (!named || /^utf-?8$/i.test(named)) {
    try { return new TextDecoder('utf-8', { fatal: true }).decode(bytes); } catch { return new TextDecoder('windows-1252').decode(bytes); }
  }
  try { return new TextDecoder(named).decode(bytes); } catch { return new TextDecoder().decode(bytes); }
}

function resolve(from, href) {
  let [path, frag = ''] = String(href).split('#');
  try { path = decodeURIComponent(path); frag = decodeURIComponent(frag); } catch { /* keep as written */ }
  if (!path) return [from, frag];
  const out = from.split('/').slice(0, -1);
  for (const part of path.split('/')) {
    if (part === '..') out.pop();
    else if (part && part !== '.') out.push(part);
  }
  return [out.join('/'), frag];
}

const base64 = bytes => {
  if (typeof Buffer !== 'undefined') return Buffer.from(bytes).toString('base64');
  let s = '';
  for (let i = 0; i < bytes.length; i += 32768) s += String.fromCharCode(...bytes.subarray(i, i + 32768));
  return btoa(s);
};

const imageType = b =>
  b[0] === 0xff && b[1] === 0xd8 ? 'image/jpeg' :
  b[0] === 0x89 && b[1] === 0x50 ? 'image/png' :
  b[0] === 0x47 && b[1] === 0x49 ? 'image/gif' :
  b[8] === 0x57 && b[9] === 0x45 ? 'image/webp' : null;

/** Text as printed in older transcriptions, with typed dashes and quotes made proper. */
const words = s => esc(s.replace(/\s+/g, ' ').replace(/(?<!-)--(?!-)/g, '—').replace(/``/g, '“'));
const isPageNumber = n => /(^|\s)(pagenum|pageno|page-?number|pagebreak|tei-pb)(\s|$)/i.test(attr(n, 'class')) && n.textContent.trim().length < 16;

const isBoilerplate = n => /^pg-(header|footer|machine-header|start-separator|end-separator)/.test(attr(n, 'id')) ||
  /\bpg-?boilerplate\b|\bpgheader\b|\bpgfooter\b/.test(attr(n, 'class'));

/** Sanitises a set of documents into one flat list of blocks. */
class Flattener {
  constructor(files, wanted) {
    this.files = files; this.wanted = wanted; this.blocks = []; this.numbers = new Map(); this.imageBytes = 0;
  }
  number(key) {
    if (!this.numbers.has(key)) this.numbers.set(key, this.numbers.size + 1);
    return this.numbers.get(key);
  }
  document(path, body) {
    this.path = path; this.pending = [path + '#'];
    this.walk(body);
    if (this.pending.length && this.blocks.length) this.blocks.at(-1).ids.push(...this.pending);
  }
  walk(node) {
    let inline = '';
    const flush = () => { if (squash(inline.replace(/<[^>]+>/g, '')) || inline.includes('<img')) this.push(`<p>${inline.trim()}</p>`); inline = ''; };
    for (const child of [...node.childNodes]) {
      const t = tag(child);
      if (child.nodeType === 3) { inline += words(child.textContent); continue; }
      if (child.nodeType !== 1 || DROP.has(t) || isBoilerplate(child)) continue;
      if (isPageNumber(child)) { this.html(child); continue; }
      if (!BLOCK.has(t)) { inline += this.html(child); continue; }
      flush();
      if (WRAP.has(t) && this.stanza(child)) continue;
      if (WRAP.has(t) && [...child.children].some(c => BLOCK.has(tag(c)))) {
        const id = attr(child, 'id');
        if (id) this.pending.push(`${this.path}#${id}`);
        this.walk(child);
      } else this.push(this.html(child), t);
    }
    flush();
  }
  /** Some editions mark up every line of a poem as its own block; join them back into stanzas. */
  stanza(node) {
    const lines = [...node.children];
    if (!lines.length || !lines.every(l => /(^|\s)(tei-l|line|verse-?line|l)(\s|$)/.test(attr(l, 'class')))) return false;
    this.push(`<p class="verse">${lines.map(l => {
      const deep = /margin-left:\s*([\d.]+)em/.exec(attr(l, 'style'));
      const text = [...l.childNodes].map(c => this.html(c)).join('').trim();
      return deep && +deep[1] > 0 ? `<span class="i${Math.min(6, Math.ceil(+deep[1] / 2))}">${text}</span>` : text;
    }).join('<br>')}</p>`);
    return true;
  }
  push(html, t = 'p') {
    const text = squash(html.replace(/<br>/g, ' ').replace(/<[^>]+>/g, ''));
    if (!text && !/<(img|hr)/.test(html)) return;
    this.blocks.push({ html, len: text.length, text, heading: /^h[1-6]$|^hgroup$/.test(t) ? t : '', ids: this.pending });
    this.pending = [];
  }
  note(node) {
    let mark = '';
    for (const id of [attr(node, 'id'), tag(node) === 'a' ? attr(node, 'name') : '']) {
      if (!id) continue;
      const key = `${this.path}#${id}`;
      this.pending.push(key);
      if (!mark && this.wanted.has(key)) mark = ` data-id="${this.number(key)}"`;
    }
    return mark;
  }
  html(node) {
    if (node.nodeType === 3) return words(node.textContent);
    if (node.nodeType !== 1) return '';
    let t = tag(node);
    if (DROP.has(t) || isBoilerplate(node)) return '';
    const id = this.note(node);
    if (isPageNumber(node)) return id ? `<span${id}></span>` : '';
    if (t === 'img') return this.image(node);
    if (t === 'br' || t === 'hr') return `<${t}>`;
    if (t === 'pre') return `<pre${id}>${esc(node.textContent)}</pre>`;
    const inner = [...node.childNodes].map(c => this.html(c)).join('');
    if (WRAP.has(t) && t !== 'figure' && t !== 'hgroup') t = 'p';
    if (t === 'p' && /<(p|table|ul|ol|blockquote|h\d|figure|dl)\b/.test(inner)) return inner;
    if (!KEEP.has(t)) return id ? `<span${id}>${inner}</span>` : inner;

    let a = id;
    if (t === 'a') {
      const to = href(node);
      if (/^https?:\/\//i.test(to)) a += ` href="${esc(to)}" target="_blank" rel="noopener noreferrer"`;
      else if (to && !/^[a-z][a-z0-9+.-]*:/i.test(to)) a += ` data-go="${this.number(resolve(this.path, to).join('#'))}"`;
      if (!a) return inner;
    }
    const cls = [];
    if (t === 'a' && href(node) && /^[[(]?(\d{1,4}|[*†‡])[\])]?$/.test(node.textContent.trim()) && !/<sup>/.test(inner) && tag(node.parentNode) !== 'sup') cls.push('n');
    const indent = /(?:^|\s)i(\d)\d?(?:\s|$)/.exec(attr(node, 'class'));
    if (indent && indent[1] !== '0') cls.push('i' + indent[1]);
    if (t === 'p' && (inner.match(/<br>/g) || []).length > 1) cls.push('verse');
    if (/\bcent(er|re)\b/.test(attr(node, 'class')) || attr(node, 'align') === 'center') cls.push('center');
    if (cls.length) a += ` class="${cls.join(' ')}"`;
    const lang = attr(node, 'lang') || attr(node, 'xml:lang');
    if (/^[a-z]{2,3}(-\w{2,8})*$/i.test(lang)) a += ` lang="${lang}"`;
    if (t === 'td' || t === 'th') for (const s of ['colspan', 'rowspan']) if (/^\d{1,2}$/.test(attr(node, s))) a += ` ${s}="${attr(node, s)}"`;
    if (t === 'span' && !a) return inner;
    return `<${t}${a}>${inner}</${t}>`;
  }
  image(node) {
    const bytes = this.files[resolve(this.path, attr(node, 'src'))[0]];
    const alt = esc(squash(attr(node, 'alt')).slice(0, 300));
    const type = bytes && imageType(bytes);
    if (!type || bytes.length > MAX_IMAGE || this.imageBytes + bytes.length > MAX_IMAGES_TOTAL) return '';
    this.imageBytes += bytes.length;
    return `<img alt="${alt}" src="data:${type};base64,${base64(bytes)}">`;
  }
}

const NUMBERED = /^(chapter|book|part|canto|section|volume|act|adhyaya|sarga)\b/i;
const SMALL = new Set('a an and as at but by for from in into nor of on or the to with vs'.split(' '));

/** "CHAPTER II. OF THE STATE" -> "Chapter II. Of the State"; drops stray footnote numbers. */
export function tidyTitle(raw) {
  let s = squash(raw);
  if (/\s|\.\d/.test(s)) s = s.replace(/([\p{L}.!?’'")\]])[.,]?\d{1,3}$/u, '$1');
  s = s.replace(/::+$/, '').slice(0, 160);
  const caps = (s.match(/[A-Z]/g) || []).length, small = (s.match(/[a-z]/g) || []).length;
  if (s.length > 4 && caps > small * 1.5 && /[A-Z]{3}/.test(s)) {
    s = s.toLowerCase().replace(/[\p{L}\p{M}'’]+/gu, (w, i) =>
      /^(?=[ivxlc])(xc|xl|l?x{0,3})(ix|iv|v?i{0,3})$/.test(w) ? w.toUpperCase() :
      i && SMALL.has(w) && !/[.:;]\s*$/.test(s.slice(0, i)) ? w : w[0].toUpperCase() + w.slice(1));
  }
  return s;
}

/** Cuts blocks into chapters at the contents entries, then packs chapters into chunks. */
export function assemble(blocks, entries, meta = {}, numbers = new Map()) {
  const cuts = new Map();
  for (const e of entries) if (e.at >= 0 && e.at < blocks.length && !cuts.has(e.at)) cuts.set(e.at, tidyTitle(e.title));
  let chapters = [];
  let cur = null;
  blocks.forEach((b, i) => {
    if (!cur || cuts.has(i)) chapters.push(cur = { t: cuts.get(i) || (chapters.length ? null : 'Opening'), n: 0, html: [], ids: [] });
    else if (cur.n + b.len > MAX_CHAPTER && cur.n > MAX_CHAPTER / 4) chapters.push(cur = { t: null, n: 0, html: [], ids: [] });
    cur.html.push(b.html); cur.n += b.len; cur.ids.push(...(b.ids || []));
  });
  if (!chapters.length) throw new Error('This file has no readable text in it.');
  // A printed contents page is useless here, and its page numbers are wrong.
  const useful = chapters.filter(c => !(c.t && /^(table of )?contents[.:]?$/i.test(c.t) && c.n < 20_000));
  if (useful.length) chapters = useful;
  // A bare heading ("Part One") reads better on the same page as what follows it.
  for (let i = chapters.length - 2; i >= 0; i--) {
    const c = chapters[i], next = chapters[i + 1];
    if (next.t === null || c.html.some(h => h.includes('<img')) || !(c.html.every(h => /^<h/.test(h)) || (c.t === 'Opening' && c.n < 40))) continue;
    if (c.t && !next.t.startsWith(c.t)) {
      if (BARE.test(next.t) || NUMBERED.test(c.t)) next.t = `${c.t.replace(/[.:]$/, '')}: ${next.t}`;
    }
    next.html.unshift(...c.html); next.ids.push(...c.ids); next.n += c.n;
    chapters.splice(i, 1);
  }
  const chunks = [[]], refs = {}, toc = [];
  let size = 0;
  chapters.forEach((c, i) => {
    const html = c.html.join('\n');
    if (size && size + html.length > MAX_CHUNK) { chunks.push([]); size = 0; }
    chunks.at(-1).push(html); size += html.length;
    toc.push({ t: c.t, n: c.n, k: chunks.length - 1 });
    for (const id of c.ids) if (numbers.has(id)) refs[numbers.get(id)] ??= i;
  });
  return { meta, toc, chunks, refs };
}

const BARE = /^(?:[IVXLC]+|\d+)\.?$/;

/** Contents from the headings themselves. `group` names divisions the edition didn't mark as headings. */
function headingEntries(blocks, forced, group) {
  for (const levels of forced ? [forced] : [['h1', 'h2', 'hgroup'], ['h1', 'h2', 'h3', 'hgroup'], ['h1', 'h2', 'h3', 'h4', 'h5', 'h6']]) {
    const found = [], seen = new Set();
    let inside = '';
    blocks.forEach((b, at) => {
      if (group?.test(b.text)) {
        inside = tidyTitle(b.text).replace(/-/g, ' ');
        if (!seen.has(inside)) found.push({ at, title: inside });
        seen.add(inside);
      } else if (levels.includes(b.heading) && !blocks[at - 1]?.heading) found.push({ at, title: inside ? `${inside}: ${b.text}` : b.text });
    });
    if (found.length > 2 || forced || levels.length === 6) return found;
  }
}

/** Reads nested contents: a chapter called only "IV" takes the name of the part it belongs to. */
function nest(links) {
  const above = [];
  return links.map(({ key, title, depth }) => {
    above.length = depth;
    const full = BARE.test(title) ? [above.findLast(t => t && !BARE.test(t)), title].filter(Boolean).join(': ') : title;
    above[depth] = title;
    return { key, title: full };
  });
}

function flatten(files, docs) {
  const wanted = new Set();
  for (const { path, body } of docs) for (const a of body.querySelectorAll('a[href]')) wanted.add(resolve(path, attr(a, 'href')).join('#'));
  const f = new Flattener(files, wanted);
  for (const d of docs) f.document(d.path, d.body);
  return f;
}

export function importHtml(files, path, { parse, levels }) {
  const doc = parse(openSelfClosed(decode(files[path])));
  const f = flatten(files, [{ path, body: doc.body }]);
  const blocks = trimGutenberg(f.blocks);
  return assemble(blocks, headingEntries(blocks, levels), { title: squash(doc.querySelector('title')?.textContent) }, f.numbers);
}

// Older Gutenberg pages mark their notice with plain text lines, not ids.
function trimGutenberg(blocks) {
  const start = blocks.findIndex(b => /\*\*\* ?START OF (THE|THIS) PROJECT GUTENBERG/i.test(b.text));
  const end = blocks.findIndex(b => /(\*\*\* ?END OF (THE|THIS) PROJECT GUTENBERG|^End of (the |this )?Project Gutenberg)/i.test(b.text));
  return blocks.slice(start + 1, end > start ? end : undefined)
    .filter((b, i) => !(i < 8 && (/^(Produced by|E-text prepared|Transcribed (from|by))/i.test(b.text) || /Project Gutenberg/.test(b.text))));
}

export function importEpub(bytes, { parse, unzipSync, ...options }) {
  let total = 0;
  const files = unzipSync(bytes, { filter: f => {
    if (!/\.(x?html?|xml|opf|ncx|jpe?g|png|gif|webp)$/i.test(f.name)) return false;
    total += f.originalSize;
    if (total > MAX_UNZIPPED) throw new Error('This book is too large to open.');
    return true;
  } });
  return importPackage(files, { parse, ...options });
}

export function importPackage(files, { parse, skip = [], levels, group }) {
  const read = p => files[p] && parse(openSelfClosed(decode(files[p]).replace(/^\s*<\?xml[^>]*\?>/, '')));
  const all = (doc, name) => [...doc.getElementsByTagName(name)];

  const container = read('META-INF/container.xml');
  const opfPath = (container && attr(all(container, 'rootfile')[0] || {}, 'full-path')) || Object.keys(files).find(f => /\.opf$/i.test(f));
  const opf = opfPath && read(opfPath);
  if (!opf) throw new Error('This does not look like an EPUB book.');
  if (files['META-INF/encryption.xml'] && files['META-INF/rights.xml']) throw new Error('This book is locked with DRM, so it cannot be opened here.');

  const items = new Map(all(opf, 'item').map(i => [attr(i, 'id'), { path: resolve(opfPath, attr(i, 'href'))[0], props: attr(i, 'properties'), type: attr(i, 'media-type') }]));
  const text = n => squash(all(opf, n)[0]?.textContent);
  const meta = { title: text('dc:title'), author: all(opf, 'dc:creator').map(e => squash(e.textContent)).slice(0, 3).join(', '), lang: text('dc:language') };

  const navItem = [...items.values()].find(i => /\bnav\b/.test(i.props));
  const ncxItem = [...items.values()].find(i => /ncx/.test(i.type));
  const links = [];
  const depthOf = (n, name) => { let d = 0; for (; n; n = n.parentNode) if (tag(n) === name) d++; return name === 'ol' ? Math.max(0, d - 1) : d; };
  const nav = navItem && read(navItem.path);
  if (nav) {
    const root = [...nav.querySelectorAll('nav')].find(n => /toc/.test(attr(n, 'epub:type') + attr(n, 'id'))) || nav.querySelector('nav');
    for (const a of root?.querySelectorAll('a[href]') || []) links.push({ key: resolve(navItem.path, attr(a, 'href')), title: squash(a.textContent), depth: depthOf(a, 'ol') });
  }
  if (!links.length && ncxItem && files[ncxItem.path]) {
    const ncx = read(ncxItem.path);
    for (const p of all(ncx, 'navpoint').length ? all(ncx, 'navpoint') : all(ncx, 'navPoint')) {
      const src = attr(all(p, 'content')[0] || {}, 'src');
      if (src) links.push({ key: resolve(ncxItem.path, src), title: squash((all(p, 'text')[0] || p).textContent), depth: depthOf(p.parentNode, 'navpoint') });
    }
  }

  const docs = [];
  for (const ref of all(opf, 'itemref')) {
    const item = items.get(attr(ref, 'idref'));
    if (!item || !files[item.path] || item === navItem || skip.some(s => item.path.endsWith(s))) continue;
    const doc = read(item.path);
    if (doc?.body) docs.push({ path: item.path, body: doc.body });
  }
  const f = flatten(files, docs);
  f.blocks = trimGutenberg(f.blocks);
  const where = new Map();
  f.blocks.forEach((b, i) => b.ids.forEach(id => where.has(id) || where.set(id, i)));
  let entries = nest(links).map(({ key, title }) => ({ title, at: where.get(key.join('#')) ?? -1 }))
    .filter(e => e.at >= 0 && !/project gutenberg/i.test(e.title));
  if (entries.length < 2 || levels) entries = headingEntries(f.blocks, levels, group);
  return assemble(f.blocks, entries, meta, f.numbers);
}

export function importText(input, meta = {}) {
  let s = (typeof input === 'string' ? input : decode(input)).replace(/\r\n?/g, '\n').replace(/^\uFEFF/, '');
  const start = /\*\*\* ?START OF (?:THE|THIS) PROJECT GUTENBERG[^\n]*\n(?:[^\n]*\*\*\*\n)?/i.exec(s);
  if (start) s = s.slice(start.index + start[0].length);
  const end = /\n[^\n]*(?:\*\*\* ?END OF (?:THE|THIS) PROJECT GUTENBERG|End of (?:the |this )?Project Gutenberg)/i.exec(s);
  if (end) s = s.slice(0, end.index);
  const blocks = [], entries = [];
  for (const para of s.split(/\n\s*\n+/)) {
    const text = squash(para);
    if (!text) continue;
    const lines = para.split('\n').filter(l => l.trim());
    const heading = text.length < 90 && lines.length < 4 &&
      /^(chapter|book|canto|part|section|adhyaya|sarga|kanda|preface|introduction|conclusion|epilogue|prologue|appendix|अध्याय|सर्ग|काण्ड)\b/i.test(text);
    const verse = !heading && lines.length > 1 && lines.slice(0, -1).every(l => l.trim().length < 52);
    if (heading) entries.push({ at: blocks.length, title: text });
    const html = heading ? `<h2>${esc(text)}</h2>` : verse ? `<p class="verse">${lines.map(l => esc(l.trim())).join('<br>')}</p>` :
      `<p>${esc(text).replace(/(^|[\s(])_([^_]{1,200})_/g, '$1<em>$2</em>')}</p>`;
    blocks.push({ html, len: text.length, text, heading: heading ? 'h2' : '', ids: [] });
  }
  return assemble(blocks, entries, { title: '', author: '', ...meta });
}
