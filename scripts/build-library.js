// Rebuilds public/books from source checkouts:  node scripts/build-library.js <sources-dir> [id ...]
// The generated files are committed, so running the app never needs this. See SOURCES.md.
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { gunzipSync } from 'node:zlib';
import { BOOKS, SECTIONS } from './shelf.js';
import { assemble, esc, importEpub, importHtml, importPackage, importText } from '../public/js/importer.js';
import { dom } from '../server/dom.js';

const [root, ...only] = process.argv.slice(2);
if (!root) { console.error('Usage: node scripts/build-library.js <sources-dir> [id ...]'); process.exit(1); }
const out = path.resolve(import.meta.dirname, '../public/books');
const J = p => JSON.parse(fs.readFileSync(p, 'utf8'));

function readTree(dir, base = dir, files = {}) {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) readTree(p, base, files);
    else files[path.relative(base, p)] = new Uint8Array(fs.readFileSync(p));
  }
  return files;
}

const SE_SKIP = ['titlepage.xhtml', 'imprint.xhtml', 'colophon.xhtml', 'uncopyright.xhtml', 'halftitlepage.xhtml', 'loi.xhtml'];

const verse = (text, lang) => {
  const lines = text.split(/\n+/).map(l => l.replace(/\s+/g, ' ').trim()).filter(Boolean);
  const html = `<p class="verse"${lang ? ` lang="${lang}"` : ''}>${lines.map(esc).join('<br>')}</p>`;
  return { html, len: lines.join(' ').length, text: lines.join(' '), ids: [] };
};
const head = (t, lvl = 2) => ({ html: `<h${lvl}>${esc(t)}</h${lvl}>`, len: t.length, text: t, ids: [] });
const compose = chapters => {
  const blocks = [], entries = [];
  for (const c of chapters) { entries.push({ at: blocks.length, title: c.title }); blocks.push(head(c.title), ...c.blocks); }
  return assemble(blocks, entries);
};
const deva = n => String(n).replace(/\d/g, d => '०१२३४५६७८९'[d]);
// The dataset sometimes stores a vowel sign before the consonant it belongs to (श्िच for श्चि).
const mend = s => s.replace(/([\u0915-\u0939])\u094d([\u093e-\u094c])([\u0915-\u0939])/g, '$1\u094d$3$2');
// Gita verses: the speaker, then each half-verse, on its own line.
const shloka = s => mend(s).replace(/^(.{0,24}?उवाच)\s*(?=\S)/, '$1\n').replace(/[।|]{1,2}\s*\d+\.(\d+)\s*[।|]{1,2}\s*$/, (m, n) => `॥${deva(n)}॥`).replace(/([^।])।(?=[^\n।])/g, '$1।\n');
const danda = s => mend(s).replace(/[।|]{2}\s*[\d.]+\s*[।|]{2}/g, m => `॥${deva(m.replace(/[^\d.]/g, '').split('.').pop())}॥`).replace(/।।/g, '॥');
// The Vedic texts put a verse on one line: break it at each danda.
const vedic = (s, lang) => mend(s).split(/(?<=॥\s*[०-९\d]+\s*॥)/).map(v => v.trim()).filter(Boolean).map(v => verse(v.replace(/([।]|(?<=[\u0900-\u0954]\s?)\.)\s+(?=\S)/g, '$1\n'), lang));

const DD = {
  gita: d => {
    const names = ['अर्जुनविषादयोगः', 'साङ्ख्ययोगः', 'कर्मयोगः', 'ज्ञानकर्मसंन्यासयोगः', 'कर्मसंन्यासयोगः', 'आत्मसंयमयोगः', 'ज्ञानविज्ञानयोगः', 'अक्षरब्रह्मयोगः', 'राजविद्याराजगुह्ययोगः', 'विभूतियोगः', 'विश्वरूपदर्शनयोगः', 'भक्तियोगः', 'क्षेत्रक्षेत्रज्ञविभागयोगः', 'गुणत्रयविभागयोगः', 'पुरुषोत्तमयोगः', 'दैवासुरसम्पद्विभागयोगः', 'श्रद्धात्रयविभागयोगः', 'मोक्षसंन्यासयोगः'];
    return names.map((n, i) => ({ title: `${deva(i + 1)}. ${n}`, blocks: Object.values(J(`${d}/SrimadBhagvadGita/bhagavad_gita_chapter_${i + 1}.json`))[0].map(v => verse(shloka(v.text.trim()), 'sa')) }));
  },
  rigveda: d => Array.from({ length: 10 }, (_, m) => J(`${d}/Rigveda/rigveda_mandala_${m + 1}.json`).map(s => ({ title: `मण्डल ${deva(s.mandala)} · सूक्त ${deva(s.sukta)}`, blocks: s.text.split(/\n\s*\n/).filter(t => t.trim()).flatMap(t => vedic(t, 'sa')) }))).flat(),
  atharvaveda: d => Array.from({ length: 20 }, (_, m) => J(`${d}/AtharvaVeda/atharvaveda_kaanda_${m + 1}.json`).map(s => ({ title: `काण्ड ${deva(s.kaanda)} · सूक्त ${deva(s.sukta)}`, blocks: s.text.split(/(?<=॥\s*[०-९\d]+\s*॥)/).filter(t => t.trim()).map(t => verse(t, 'sa')) }))).flat(),
  yajurveda: d => J(`${d}/Yajurveda/vajasneyi_madhyadina_samhita.json`).map(s => ({ title: `अध्याय ${deva(s.adhyaya)}`, blocks: s.text.split(/(?<=[।॥]{1,2}\s*[०-९\d]+\s*[।॥]{1,2})/).filter(t => t.trim()).map(t => verse(t, 'sa')) })),
  ramcharitmanas: d => fs.readdirSync(`${d}/Ramcharitmanas`).filter(f => /^\d.*json$/.test(f)).sort().flatMap(f => {
    const kand = f.replace(/^\d_|_data\.json$/g, '').replace(/_/g, ' '), rows = J(`${d}/Ramcharitmanas/${f}`), parts = [];
    rows.forEach((r, i) => {
      if (i % 80 === 0) parts.push({ title: parts.length || rows.length > 80 ? `${kand} · भाग ${deva(parts.length + 1)}` : kand, blocks: [] });
      parts.at(-1).blocks.push({ ...head(r.type, 5) }, verse(danda(r.content), 'awa'));
    });
    return parts;
  }),
  ramayana: d => fs.readdirSync(`${d}/ValmikiRamayana`).filter(f => /^\d.*json$/.test(f)).sort().flatMap(f => {
    const names = { 1: 'बालकाण्ड', 2: 'अयोध्याकाण्ड', 3: 'अरण्यकाण्ड', 4: 'किष्किन्धाकाण्ड', 5: 'सुन्दरकाण्ड', 6: 'युद्धकाण्ड', 7: 'उत्तरकाण्ड' }, sargs = new Map();
    for (const r of J(`${d}/ValmikiRamayana/${f}`)) {
      if (!sargs.has(r.sarg)) sargs.set(r.sarg, []);
      sargs.get(r.sarg).push(verse(mend(r.text).replace(/॥(\d+)-(\d+)-(\d+)॥/, (m, a, b, c) => `॥${deva(c)}॥`).replace(/।\s+/g, '।\n'), 'sa'));
    }
    return [...sargs].map(([n, blocks]) => ({ title: `${names[f[0]]} · सर्ग ${deva(n)}`, blocks }));
  }),
  samaveda: d => {
    const chapters = [];
    let hymn;
    for (const v of J(`${d}/Samaveda/Samaveda.json`).verses) {
      const title = [v.part === 'FIRST PART' ? 'Part 1' : 'Part 2', v.book, v.chapter].filter(Boolean).join(', ');
      if (chapters.at(-1)?.title !== title) { chapters.push({ title, blocks: [] }); hymn = null; }
      const h = [v.section, v.hymn && `Hymn ${v.hymn}`, v.deity].filter(Boolean).join(' · ');
      if (h !== hymn) chapters.at(-1).blocks.push(head(hymn = h, 5));
      chapters.at(-1).blocks.push({ html: `<p>${esc(`${v.verse}. ${v.text}`)}</p>`, len: v.text.length + 3, text: v.text, ids: [] });
    }
    return chapters;
  },
};

const MAHA = ['Adi', 'Sabha', 'Vana', 'Virata', 'Udyoga', 'Bhishma', 'Drona', 'Karna', 'Shalya', 'Sauptika', 'Stri', 'Shanti', 'Anushasana', 'Ashvamedhika', 'Ashramavasika', 'Mausala', 'Mahaprasthanika', 'Svargarohana'];
let kvData;
function kathaveda(work) {
  if (!kvData) {
    const d = `${root}/src/Kathaveda/data/extra-parts/gutenberg-sources`;
    kvData = JSON.parse(gunzipSync(Buffer.concat(fs.readdirSync(d).sort().map(f => fs.readFileSync(`${d}/${f}`)))));
  }
  return kvData.passages.filter(p => p.work_id === work).map(p => ({
    title: (work.startsWith('maha') ? `${MAHA[p.section - 1]} Parva · ` : `Part ${p.section} · `) + `Section ${p.chapter}`,
    blocks: p.original.split(/\n\s*\n/).map(t => {
      const lines = t.split('\n').map(l => l.trim()).filter(Boolean), text = lines.join(' ');
      if (!text) return null;
      return lines.length > 1 && lines.every(l => l.length < 50) ? verse(t) : { html: `<p>${esc(text).replace(/(^|[\s(])_([^_]{1,200})_/g, '$1<em>$2</em>')}</p>`, len: text.length, text, ids: [] };
    }).filter(Boolean),
  })).filter(c => c.blocks.length);
}

function load(b) {
  const [kind, ref] = [b.from.slice(0, b.from.indexOf(':')), b.from.slice(b.from.indexOf(':') + 1)];
  if (kind === 'se') return importPackage(readTree(`${root}/se/${ref}/src`), { ...dom, skip: SE_SKIP });
  if (kind === 'lib') return importEpub(new Uint8Array(fs.readFileSync(`${root}/src/library/books/${ref}.epub`)), { ...dom, levels: b.levels, group: b.group });
  if (kind === 'epub') return importEpub(new Uint8Array(fs.readFileSync(`${root}/${ref}`)), { ...dom, levels: b.levels, group: b.group });
  if (kind === 'txt') return importText(new Uint8Array(fs.readFileSync(`${root}/src/${ref}`)));
  if (kind === 'dd') return compose(DD[ref](`${root}/DharmicData`));
  if (kind === 'kv') return compose(kathaveda(ref));
  if (kind === 'pg') {
    const dir = `${root}/src/${ref.split('/')[0]}`, n = ref.match(/_(\d+)/)[1];
    const files = readTree(dir), html = ref.includes('/') ? ref.split('/').slice(1).join('/') : `${n}-h/${n}-h.htm`;
    return files[html] ? importHtml(files, html, { ...dom, levels: b.levels }) : importText(files[`${n}.txt`] || files[`${n}-0.txt`]);
  }
  throw new Error(`Unknown source ${b.from}`);
}

const SOURCE = { se: 'Standard Ebooks', lib: 'Project Gutenberg', epub: 'Project Gutenberg', txt: 'Project Gutenberg', pg: 'Project Gutenberg', kv: 'Project Gutenberg', dd: 'DharmicData' };
const catalog = [];
for (const b of BOOKS) {
  const dir = path.join(out, b.id), kind = b.from.split(':')[0];
  if (!only.length || only.includes(b.id)) {
    const book = load(b);
    fs.rmSync(dir, { recursive: true, force: true });
    fs.mkdirSync(dir, { recursive: true });
    book.chunks.forEach((c, i) => fs.writeFileSync(`${dir}/${i}.json`, JSON.stringify(c)));
    fs.writeFileSync(`${dir}/book.json`, JSON.stringify({ toc: book.toc, refs: book.refs }));
    const art = kind === 'se' && `${root}/se/${b.from.slice(3)}/images/cover.jpg`;
    if (art) execFileSync('convert', [art, '-resize', '400x', '-strip', '-interlace', 'Plane', '-quality', '76', `${dir}/cover.jpg`]);
    console.log(b.id.padEnd(22), String(book.toc.length).padStart(5), 'chapters', String(book.chunks.length).padStart(3), 'chunks', book.toc.slice(0, 4).map(c => `${c.t}:${c.n}`).join(' | ').slice(0, 130));
  }
  const toc = J(`${dir}/book.json`).toc;
  const { from, levels, group, featured, ...meta } = b;
  catalog.push({ ...meta, ...(featured && { featured }), lang: b.lang || 'en', chars: toc.reduce((n, c) => n + c.n, 0), source: SOURCE[kind], ...(fs.existsSync(`${dir}/cover.jpg`) && { cover: 'cover.jpg' }) });
}
for (const d of fs.readdirSync(out, { withFileTypes: true })) if (d.isDirectory() && !BOOKS.some(b => b.id === d.name)) console.warn('Not on the shelf:', d.name);
fs.writeFileSync(`${out}/catalog.json`, JSON.stringify({ sections: SECTIONS, books: catalog }, null, 1));
