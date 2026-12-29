// Searches open libraries and downloads from them. A client only ever names a
// source and an id; the server builds every URL, so it can't be pointed elsewhere.
import fs from 'node:fs/promises';
import path from 'node:path';
import { gunzipSync } from 'node:zlib';
import { importEpub, importText } from '../public/js/importer.js';
import { dom } from './dom.js';

const AGENT = 'Granth/1.0 (open book reader)';
const HOSTS = /(^|\.)(gutenberg\.org|archive\.org)$/;
const MAX_BYTES = 60_000_000;
const fail = (message, status = 502) => Object.assign(new Error(message), { status });

async function get(fetcher, url, { limit = MAX_BYTES, timeout = 25_000 } = {}) {
  const signal = AbortSignal.timeout(timeout);
  for (let hop = 0; hop < 6; hop++) {
    const u = new URL(url);
    if (!/^https?:$/.test(u.protocol) || !HOSTS.test(u.hostname)) throw fail('That library sent us to an address we don’t trust.');
    u.protocol = 'https:';
    let res;
    try { res = await fetcher(u, { redirect: 'manual', signal, headers: { 'user-agent': AGENT } }); }
    catch (e) { throw signal.aborted ? e : Object.assign(fail('We couldn’t reach that library just now. Please try again in a little while.'), { cause: e }); }
    if (res.status >= 300 && res.status < 400 && res.headers.get('location')) { url = new URL(res.headers.get('location'), u).href; await res.body?.cancel(); continue; }
    if (!res.ok) throw fail(res.status === 404 ? 'That book is no longer at its source.' : `The library answered with an error (${res.status}).`, res.status === 404 ? 404 : 502);
    const parts = [];
    let size = 0;
    for await (const chunk of res.body) {
      if ((size += chunk.length) > limit) throw fail('That file is too large to add.', 413);
      parts.push(chunk);
    }
    return Buffer.concat(parts);
  }
  throw fail('The library redirected too many times.');
}
const getJson = async (f, url) => JSON.parse(await get(f, url, { limit: 8_000_000 }));

/** "Dawson, John William, Sir" -> "John William Dawson" */
const flip = n => { const [last, first] = n.split(/,\s*/); return first ? `${first} ${last}` : n; };
const one = v => Array.isArray(v) ? v[0] : v;
/** US rule for published books: 95 full years. */
const openYear = () => new Date().getUTCFullYear() - 96;

function bestEpub(files) {
  return files.find(f => f.format === 'EPUB' && !f.private) || files.find(f => /\.epub$/i.test(f.name) && !/encrypted|lcp/i.test(`${f.name} ${f.format}`) && f.private !== 'true');
}

// ---------- Project Gutenberg's own catalogue ----------
// Gutenberg asks programs to use its weekly catalogue file, not its search pages.
// We keep a copy in the data folder and search that, so searches are instant.
const CATALOG = 'https://www.gutenberg.org/cache/epub/feeds/pg_catalog.csv.gz';
const WEEK = 7 * 86400_000;
const fold = s => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();

export function parseCsv(text) {
  const rows = []; let row = [], cell = '', quoted = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quoted) { if (c !== '"') cell += c; else if (text[i + 1] === '"') { cell += c; i++; } else quoted = false; }
    else if (c === '"') quoted = true;
    else if (c === ',') { row.push(cell); cell = ''; }
    else if (c === '\n') { row.push(cell.replace(/\r$/, '')); rows.push(row); row = []; cell = ''; }
    else cell += c;
  }
  if (cell || row.length) rows.push([...row, cell]);
  return rows;
}
const person = p => flip(p.replace(/\s*\[[^\]]*\]/g, '').replace(/,\s*(?:active |approximately )?\d[^,]*$|,\s*-\d+$/, '').replace(/\s*\([^)]*\)/g, '').trim());

export class GutenbergCatalog {
  constructor(file, fetcher) { this.file = file; this.fetcher = fetcher; }
  async load() {
    if (this.books && Date.now() - this.loaded < WEEK) return this.books;
    const fresh = this.loading ??= this.refresh().finally(() => { this.loading = null; });
    if (!this.books) return fresh;
    fresh.catch(() => {}); // keep answering from last week's copy meanwhile
    return this.books;
  }
  async refresh() {
    let bytes; const age = await fs.stat(this.file).then(s => Date.now() - s.mtimeMs, () => Infinity);
    if (age > WEEK) {
      try {
        bytes = await get(this.fetcher, CATALOG, { limit: 40_000_000, timeout: 60_000 });
        gunzipSync(bytes); // a cut-off download must not replace a good copy
        await fs.mkdir(path.dirname(this.file), { recursive: true });
        await fs.writeFile(`${this.file}.tmp`, bytes); await fs.rename(`${this.file}.tmp`, this.file);
      } catch (e) { if (age === Infinity) throw e; bytes = null; }
    }
    bytes ??= await fs.readFile(this.file);
    const [, ...rows] = parseCsv(gunzipSync(bytes).toString('utf8'));
    this.books = new Map(rows.filter(r => r[1] === 'Text' && r[3]).map(([id, , , title, lang, authors = '', subjects = '']) => {
      const people = authors.split('; ').filter(Boolean), helper = /\[(?!Author)/, name = title.replace(/\s*\n\s*/g, ': ').replace(/\s+/g, ' ');
      const b = { id, title: name.replace(/:?\s*;\s*:?/g, '; '), lang: lang.split('; ')[0], author: (people.some(p => !helper.test(p)) ? people.filter(p => !helper.test(p)) : people.filter(p => /\[Editor\]/.test(p))).map(person).join(', '), by: people.filter(p => /\[Translator\]/.test(p)).map(person).join(', ') };
      return [id, { ...b, name: fold(name), who: fold(authors), about: fold(subjects) }];
    }));
    this.loaded = Date.now();
    return this.books;
  }
  async search(q) {
    const words = fold(q).split(/[^\p{L}\p{N}]+/u).filter(Boolean), phrase = words.join(' '), hits = [];
    if (!words.length) return [];
    for (const b of (await this.load()).values()) {
      let score = b.name.startsWith(phrase) ? 6 : b.name.includes(phrase) ? 4 : 0;
      for (const w of words) { const s = b.name.includes(w) ? 3 : b.who.includes(w) ? 3 : b.about.includes(w) ? 1 : -99; score += s; if (s < 0) break; }
      if (score > 0) hits.push([score + (b.lang === 'en' ? .5 : 0), b]);
    }
    return hits.sort((a, b) => b[0] - a[0] || a[1].id - b[1].id).slice(0, 24).map(h => h[1]);
  }
}

export const SOURCES = {
  gutenberg: {
    name: 'Project Gutenberg',
    search: async (f, q, catalog) => (await catalog.search(q)).map(({ id, title, author, by, lang }) => ({ source: 'gutenberg', id, title, author, by, lang })),
    valid: /^\d{1,7}$/,
    async fetch(f, id, catalog) {
      const [books, rdf] = await Promise.all([catalog.load(), get(f, `https://www.gutenberg.org/cache/epub/${id}/pg${id}.rdf`, { limit: 2_000_000 })]);
      const b = books.get(id), record = rdf.toString('utf8');
      if (!b) throw fail('Project Gutenberg has no such book.', 404);
      if (!/<dcterms:rights>\s*Public domain/i.test(record)) throw fail('Project Gutenberg lists this book as still in copyright, so it can’t be added.', 403);
      let bytes;
      try { bytes = await get(f, `https://www.gutenberg.org/ebooks/${id}.epub3.images`); }
      catch (e) { if (e.status !== 404 && e.status !== 413) throw e; bytes = await get(f, `https://www.gutenberg.org/ebooks/${id}.epub.noimages`); }
      const summary = /<pgterms:marc520>([^<]*)</.exec(record)?.[1] || '';
      const about = summary.replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, '&').replace(/\s*\(This is an automatically generated summary\.\)/, '').trim();
      return { book: importEpub(new Uint8Array(bytes), dom), meta: { title: b.title, author: b.author, by: b.by, lang: b.lang, about: about.slice(0, 600), link: `https://www.gutenberg.org/ebooks/${id}` } };
    },
  },
  archive: {
    name: 'Internet Archive',
    async search(f, q) {
      const words = q.replace(/[^\p{L}\p{M}\p{N}\s]/gu, ' ').trim().split(/\s+/).join(' AND ');
      if (!words) return [];
      const query = `(title:(${words}) OR creator:(${words})) AND mediatype:texts AND format:EPUB AND NOT access-restricted-item:true AND year:[1000 TO ${openYear()}]`;
      const u = new URL('https://archive.org/advancedsearch.php');
      u.search = new URLSearchParams([['q', query], ...['identifier', 'title', 'creator', 'year', 'language', 'downloads'].map(x => ['fl[]', x]), ['sort[]', 'downloads desc'], ['rows', '24'], ['output', 'json']]);
      const { response } = await getJson(f, u);
      return (response?.docs || []).map(d => ({ source: 'archive', id: d.identifier, title: one(d.title), author: [d.creator].flat().filter(Boolean).slice(0, 2).map(flip).join(', '), year: Number(one(d.year)) || null, lang: one(d.language) || '', downloads: d.downloads, scan: true }));
    },
    valid: /^[A-Za-z0-9][\w.-]{1,120}$/,
    async fetch(f, id) {
      const { metadata: m, files = [] } = await getJson(f, `https://archive.org/metadata/${id}`);
      if (!m) throw fail('The Internet Archive has no such book.', 404);
      const year = Number(/\d{4}/.exec(one(m.year) || one(m.date) || '')?.[0]) || null;
      // Dates only: uploaders often mark modern books "public domain" themselves.
      const open = year && year <= openYear();
      if (one(m['access-restricted-item']) === 'true' || one(m.mediatype) !== 'texts' || !open) throw fail('This copy isn’t clearly out of copyright, so it can’t be added.', 403);
      const epub = bestEpub(files), text = files.find(x => x.format === 'DjVuTXT');
      const url = x => `https://archive.org/download/${id}/${x.name.split('/').map(encodeURIComponent).join('/')}`;
      let book;
      if (epub) try { book = importEpub(new Uint8Array(await get(f, url(epub), { timeout: 60_000 })), dom); } catch (e) { if (!text) throw e; }
      if (!book && text) book = importText(new Uint8Array(await get(f, url(text), { timeout: 60_000 })));
      if (!book) throw fail('This book has no text version, only page scans.', 422);
      return { book, meta: { title: one(m.title), author: [m.creator].flat().filter(Boolean).map(flip).join(', '), year, lang: one(m.language) || '', scan: true, link: `https://archive.org/details/${id}`, about: String(one(m.description) || '').replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 600) } };
    },
  },
};

export async function searchAll(fetcher, q, catalog) {
  const names = Object.keys(SOURCES);
  const settled = await Promise.allSettled(names.map(n => SOURCES[n].search(fetcher, q, catalog)));
  settled.forEach((s, i) => s.status === 'rejected' && console.error(`Search failed at ${names[i]}:`, s.reason?.cause?.message || s.reason?.message));
  return {
    results: settled.flatMap(s => s.status === 'fulfilled' ? s.value : []),
    unavailable: names.filter((_, i) => settled[i].status === 'rejected').map(n => SOURCES[n].name),
  };
}
