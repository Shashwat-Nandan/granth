import { esc, importEpub, importText } from './importer.js';
import { cover, inkOf, motif } from './covers.js';
import * as store from './store.js';
import { read, close, chapterName, readingTime } from './reader.js';

const $ = (s, r = document) => r.querySelector(s);
const view = $('#view'), dialog = $('#dialog');
let shelf = { sections: [], books: [] }, byId = new Map(), mode = 'static', me = null, googleClientId = '', here = '';

let toastTimer;
function toast(text) { const t = $('#toast'); t.textContent = text; t.classList.add('on'); clearTimeout(toastTimer); toastTimer = setTimeout(() => t.classList.remove('on'), 3600); }
async function api(url, { body, method = body ? 'POST' : 'GET', raw, ...rest } = {}) {
  let res;
  try { res = await fetch(url, { method: raw ? 'POST' : method, body: raw || (body && JSON.stringify(body)), headers: raw ? { 'content-type': 'application/octet-stream' } : body && { 'content-type': 'application/json' }, ...rest }); }
  catch { throw new Error('You seem to be offline. Check your connection and try again.'); }
  const data = await res.json().catch(() => ({}));
  if (res.status === 401 && me) { me = null; account(); }
  if (!res.ok) throw Object.assign(new Error(data.error || 'Something went wrong. Please try again.'), { status: res.status });
  return data;
}

// ---------- books ----------
/** Bundled books come from the catalogue; anything a reader added carries its details in their shelf entry. */
const bookOf = id => byId.get(id) || store.get(`l:${id}`)?.meta || null;
const bookCache = new Map();
async function loadBook(id) {
  if (bookCache.has(id)) return bookCache.get(id);
  const meta = bookOf(id);
  if (!meta) throw new Error('This book isn’t on your shelf. Search for it to add it again.');
  let book;
  if (id.startsWith('my-')) {
    const b = await store.device.get(id).catch(() => null);
    if (!b) throw new Error('This book was opened on another device. Open its file again here to read it.');
    book = { meta, toc: b.toc, refs: b.refs, chunk: async k => b.chunks[k] };
  } else {
    const getJson = async f => { const r = await fetch(`books/${encodeURIComponent(id)}/${f}.json`); if (!r.ok) throw new Error(r.status === 404 ? 'This book isn’t available here.' : 'The book didn’t load.'); return r.json(); };
    const { toc, refs } = await getJson('book'), chunks = new Map();
    book = { meta, toc, refs, chunk(k) { if (!chunks.has(k)) chunks.set(k, getJson(k).catch(e => { chunks.delete(k); throw e; })); return chunks.get(k); } };
  }
  bookCache.set(id, book);
  return book;
}
const place = id => store.get(`p:${id}`);
const entry = id => store.get(`l:${id}`) || {};
const setEntry = (id, change) => store.set(`l:${id}`, { ...entry(id), at: Date.now(), ...change });
const state = id => entry(id).s === 'done' ? 'done' : place(id) ? 'reading' : entry(id).s || '';
const recent = () => store.list('p:').filter(p => bookOf(p.id) && state(p.id) === 'reading').sort((a, b) => b.at - a.at);
const byline = b => esc(b.author) + (b.byline ? `, ${esc(b.byline)}` : '');

function tile(b) {
  const p = place(b.id), done = state(b.id) === 'done';
  return `<li><a class="tile" href="#book-${esc(b.id)}">${cover(b)}<span class="name" lang="${esc(b.lang || 'en')}">${esc(b.title)}</span><span class="who">${done ? 'Finished' : p ? `<span class="meter" style="--f:${Math.max(3, p.f * 100)}%"></span>${Math.floor(p.f * 100)}% read` : esc(b.en || b.author)}</span></a></li>`;
}
const row = books => `<ul class="row">${books.map(tile).join('')}</ul>`;
const grid = books => `<ul class="grid">${books.map(tile).join('')}</ul>`;
const inSection = id => shelf.books.filter(b => b.section === id);

// ---------- pages ----------
const PAGES = {
  home() {
    const going = recent(), now = going[0], b = now ? bookOf(now.id) : shelf.books.find(b => b.featured) || shelf.books[0];
    const left = now && b.chars ? readingTime(b.chars * (1 - now.f)) : '';
    const hero = now
      ? `<div><p class="kicker">Pick up where you left off</p><h1 lang="${esc(b.lang || 'en')}">${esc(b.title)}</h1><p class="lede">${byline(b)}</p><span class="meter big" style="--f:${Math.max(1, now.f * 100)}%"></span><p class="lede">${Math.floor(now.f * 100)}% read${left ? `, about ${left} to go` : ''}</p><p class="acts"><a class="btn" href="#read-${esc(b.id)}">Continue reading</a><a class="btn ghost" href="#book-${esc(b.id)}">Book details</a></p></div>`
      : `<div><h1>Books that belong to everyone</h1><p class="shloka" lang="sa">कर्मण्येवाधिकारस्ते मा फलेषु कदाचन</p><p class="lede">Start with the ${esc(b.title)}, or choose from ${shelf.books.length} classics. All free, all out of copyright.</p><p class="acts"><a class="btn" href="#read-${esc(b.id)}">Start reading</a><a class="btn ghost" href="#shelf-scripture">Vedas &amp; scripture</a></p></div>`;
    const fan = now ? [b] : ['ramayan', 'gita', 'popular-delusions'].map(i => byId.get(i)).filter(Boolean);
    return `<section class="hero${now ? ' now' : ''}">${motif('chakra', ['', '#0b7a7e', '#0b7a7e', '#005a60'])}<div class="wrap">${hero}<a class="fan n${fan.length}" href="#${now ? 'read' : 'book'}-${esc(b.id)}" aria-label="${esc(b.title)}">${fan.map(x => cover(x, { eager: true })).join('')}</a></div></section>
      <nav class="chips" aria-label="Sections">${shelf.sections.map(s => `<a href="#shelf-${s.id}">${esc(s.name)}</a>`).join('')}</nav>
      ${going.length > 1 ? `<section class="wrap"><h2>Also reading</h2>${row(going.slice(1, 12).map(p => bookOf(p.id)))}</section>` : ''}
      ${shelf.sections.map(s => `<section class="wrap"><div class="head"><h2><a href="#shelf-${s.id}">${esc(s.name)}</a></h2><a href="#shelf-${s.id}" aria-label="See all ${esc(s.name)}">See all ${inSection(s.id).length}</a></div>${row(inSection(s.id))}</section>`).join('')}
      <section class="add-band"><div class="wrap"><div><h2>Looking for something else?</h2><p>Search tens of thousands of open books, or open an EPUB or text file you already have.</p></div><a class="btn" href="#find">Add a book</a></div></section>`;
  },
  shelf(id) {
    const s = shelf.sections.find(s => s.id === id); if (!s) return missing();
    return `<nav class="chips" aria-label="Sections">${shelf.sections.map(x => `<a href="#shelf-${x.id}"${x.id === id ? ' aria-current="page"' : ''}>${esc(x.name)}</a>`).join('')}</nav><section class="wrap page"><h1>${esc(s.name)}</h1><p class="sub">${esc(s.about)}</p>${grid(inSection(id))}</section>`;
  },
  book(id) {
    const b = bookOf(id); if (!b) return missing();
    const p = place(id), st = state(id), ink = b.cover ? ['#00494f'] : inkOf(b), sec = shelf.sections.find(s => s.id === b.section);
    const facts = [['Author', b.byline ? '' : b.author], ['Translator', b.by || (b.byline ? b.author : '')], ['First published', b.year], ['Reading time', b.chars ? `About ${readingTime(b.chars)}` : ''], ['Text from', b.source]].filter(f => f[1]);
    return `<section class="wrap page detail"><div class="stand" style="background:${ink[0]}">${cover(b, { eager: true })}</div><div>
      <h1 lang="${esc(b.lang || 'en')}">${esc(b.title)}</h1>${b.en ? `<p class="sub">${esc(b.en)}</p>` : ''}${b.about ? `<p class="about">${esc(b.about)}</p>` : ''}${b.scan ? '<p class="about small">This text was read from page scans by a machine, so expect some misprints.</p>' : ''}
      <p class="acts"><a class="btn" href="#read-${esc(id)}">${st === 'reading' ? `Continue at ${Math.floor(p.f * 100)}%` : st === 'done' ? 'Read again' : 'Start reading'}</a>
      ${st === '' ? `<button class="btn line" data-act="want" data-id="${esc(id)}">Want to read</button>` : st === 'want' ? `<button class="btn line" data-act="unwant" data-id="${esc(id)}">On your list. Remove</button>` : st === 'reading' ? `<button class="btn line" data-act="done" data-id="${esc(id)}">Mark as finished</button>` : `<button class="btn line" data-act="undone" data-id="${esc(id)}">Mark as unfinished</button>`}
      ${byId.has(id) ? '' : `<button class="btn line" data-act="drop" data-id="${esc(id)}">Remove book</button>`}</p>
      <dl>${facts.map(([k, v]) => `<div><dt>${k}</dt><dd>${esc(v)}</dd></div>`).join('')}</dl>
      <h2>Contents</h2><div id="toc-here"><p class="wait">Loading…</p></div></div></section>
      ${sec ? `<section class="wrap"><div class="head"><h2>More in ${esc(sec.name)}</h2></div>${row(inSection(sec.id).filter(x => x.id !== id))}</section>` : ''}`;
  },
  library() {
    const ids = [...new Set([...store.list('p:'), ...store.list('l:')].filter(i => bookOf(i.id)).sort((a, b) => b.at - a.at).map(i => i.id))];
    const of = s => ids.filter(i => state(i) === s).map(bookOf), added = ids.filter(i => !byId.has(i) && !state(i)).map(bookOf);
    const groups = [['Reading now', of('reading')], ['Want to read', of('want')], ['Added by you', added], ['Finished', of('done')]].filter(g => g[1].length);
    const quotes = store.list('k:').filter(m => !m.b).sort((a, b) => b.at - a.at).slice(0, 6).map(m => ({ ...m, book: bookOf(m.k.split(':')[1]) })).filter(m => m.book);
    const saved = mode === 'server' ? (me ? `Your place is saved to ${esc(me.email || me.name)} and follows you to any device.` : 'Your place is saved in this browser. <button class="link" data-act="signin">Sign in with Google</button> to keep it on every device.') : 'Your place is saved in this browser.';
    return `<section class="wrap page"><h1>My books</h1><p class="sub">${saved}</p>${groups.length ? groups.map(([n, b]) => `<h2>${n}</h2>${grid(b)}`).join('') : `<div class="blank"><p>Books you open or save for later will gather here.</p><a class="btn" href="#home">Browse the shelves</a></div>`}
      ${quotes.length ? `<h2>Latest highlights</h2><ul class="quotes">${quotes.map(m => `<li><a href="#read-${esc(m.book.id)}"><q>${esc(m.q.slice(0, 280))}</q>${m.n ? `<p>${esc(m.n)}</p>` : ''}<small>${esc(m.book.title)}</small></a></li>`).join('')}</ul>` : ''}</section>`;
  },
  find() {
    return `<section class="wrap page"><h1>Add books</h1><p class="sub">${mode === 'server' ? 'Search Project Gutenberg and the Internet Archive. Only books that are out of copyright are shown.' : 'Search this library, then find anything else at an open library and open the file here.'}</p>
      <form id="big-find"><input id="big-q" type="search" placeholder="Try “Garuda Purana” or “Jesse Livermore”" aria-label="Title or author" value="${esc(find.q)}" enterkeyhint="search"><button class="btn">Search</button></form>
      <div id="found" aria-live="polite"></div>
      <label class="dropzone" id="dropzone"><input id="file" type="file" accept=".epub,.txt,application/epub+zip,text/plain"><b>Open a file</b><span>Choose an EPUB or plain text book, or drop it here. ${me ? 'It’s private to your account.' : 'It stays on this device.'}</span></label></section>`;
  },
};
const missing = () => `<section class="wrap page"><h1>We can’t find that page</h1><p class="sub">The book may not be on your shelf yet.</p><p class="acts"><a class="btn" href="#home">Go to the library</a><a class="btn line" href="#find">Search for a book</a></p></section>`;

async function fillContents(id) {
  const box = $('#toc-here'); if (!box) return;
  try {
    const { toc } = await loadBook(id); if (!box.isConnected) return;
    const p = place(id), list = toc.map((t, i) => ({ ...t, i })).filter(t => t.t !== null), li = t => `<li${p && p.c === t.i ? ' class="on"' : ''}><button data-act="chapter" data-id="${esc(id)}" data-c="${t.i}">${esc(t.t)}</button></li>`;
    box.innerHTML = `<ol class="toc">${list.slice(0, 12).map(li).join('')}</ol>${list.length > 12 ? `<details><summary>All ${list.length} chapters</summary><ol class="toc">${list.slice(12).map(li).join('')}</ol></details>` : ''}`;
  } catch (e) { box.innerHTML = `<p class="wait">${esc(e.message)}</p>`; }
}

// ---------- search and add ----------
const plain = s => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
const find = { q: '', results: [], run: 0 };
async function runFind(q) {
  find.q = q = q.trim();
  const box = $('#found'); if (!box) return;
  if (q.length < 2) { box.innerHTML = q ? '<p class="wait">Type at least two letters.</p>' : ''; return; }
  const run = ++find.run, words = plain(q).split(/\s+/);
  const ours = shelf.books.filter(b => { const t = plain([b.title, b.en, b.author, b.by].filter(Boolean).join(' ')); return words.every(w => t.includes(w)); });
  const local = ours.length ? `<h2>Ready to read</h2>${grid(ours)}` : '';
  if (mode !== 'server') {
    const u = encodeURIComponent(q);
    box.innerHTML = `${local}<h2>${ours.length ? 'More at the open libraries' : `“${esc(q)}” isn’t on our shelves yet`}</h2><p>Download the EPUB from one of these, then open it below.</p><p class="acts"><a class="btn line" target="_blank" rel="noopener" href="https://www.gutenberg.org/ebooks/search/?query=${u}">Project Gutenberg</a><a class="btn line" target="_blank" rel="noopener" href="https://standardebooks.org/ebooks?query=${u}">Standard Ebooks</a><a class="btn line" target="_blank" rel="noopener" href="https://archive.org/search?query=${u}+AND+mediatype%3Atexts">Internet Archive</a></p>`;
    return;
  }
  box.innerHTML = `${local}<p class="wait">Searching the open libraries…</p>`;
  try {
    const r = await api(`api/discover?q=${encodeURIComponent(q)}`);
    if (run !== find.run || !box.isConnected) return;
    find.results = r.results;
    const gone = r.unavailable.length ? `<p class="wait">${esc(r.unavailable.join(' and '))} didn’t answer. Try again in a little while.</p>` : '';
    box.innerHTML = `${local}${r.results.length ? `<h2>From the open libraries</h2><ul class="results">${r.results.map((b, i) => `<li>${cover({ ...b, id: `${b.source}${b.id}`, author: b.author || '' })}<div><h3>${esc(b.title)}</h3><p>${esc(b.author || 'Unknown author')}${b.by ? `, translated by ${esc(b.by)}` : ''}</p><p class="small">${b.source === 'gutenberg' ? 'Project Gutenberg' : `Internet Archive${b.year ? `, ${b.year}` : ''}, scanned text`}</p></div><button class="btn line" data-act="import" data-i="${i}" aria-label="Add ${esc(b.title)}">Add</button></li>`).join('')}</ul>` : gone ? '' : `<p class="wait">Nothing out of copyright matches “${esc(q)}”. Try fewer words, or the author’s surname.</p>`}${gone}`;
  } catch (e) { if (run === find.run && box.isConnected) box.innerHTML = `${local}<p class="wait">${esc(e.message)}</p>`; }
}
async function addFile(file) {
  if (!file) return;
  if (file.size > 50e6) return toast('That file is over 50 MB, which is too large to open.');
  const zone = $('#dropzone'); zone?.classList.add('busy');
  try {
    let meta;
    if (me) meta = (await api(`api/upload?name=${encodeURIComponent(file.name)}`, { raw: file })).book;
    else {
      const { unzipSync } = await import('../vendor/fflate.js'), bytes = new Uint8Array(await file.arrayBuffer());
      const parse = html => new DOMParser().parseFromString(html, 'text/html');
      const book = bytes[0] === 0x50 && bytes[1] === 0x4b ? importEpub(bytes, { parse, unzipSync }) : importText(bytes);
      meta = { id: `my-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 7)}`, title: book.meta.title || file.name.replace(/\.\w+$/, ''), author: book.meta.author || '', lang: book.meta.lang || '', section: 'added', source: 'Your file, kept on this device', chars: book.toc.reduce((n, c) => n + c.n, 0) };
      await store.device.put(meta.id, { toc: book.toc, refs: book.refs, chunks: book.chunks }).catch(() => { throw new Error('This browser won’t let us keep the book. Private windows often block it.'); });
    }
    setEntry(meta.id, { meta }); location.hash = `book-${meta.id}`; toast('Added to My books');
  } catch (e) { toast(/[.]$/.test(e.message) ? e.message : 'That file couldn’t be read as a book. Try an EPUB or a .txt file.'); }
  finally { zone?.classList.remove('busy'); }
}

const ACTS = {
  want: ({ id }) => { setEntry(id, { s: 'want' }); toast('Added to Want to read'); route(); },
  unwant: ({ id }) => { store.set(`l:${id}`, bookOf(id) && !byId.has(id) ? { ...entry(id), s: '' } : null); route(); },
  done: ({ id }) => { setEntry(id, { s: 'done' }); toast('Marked as finished'); route(); },
  undone: ({ id }) => { setEntry(id, { s: '' }); route(); },
  chapter: ({ id, c }) => { const p = place(id); if (!p || p.c !== +c) store.set(`p:${id}`, { c: +c, o: 0, f: p?.f || 0, at: Date.now() }); location.hash = `read-${id}`; },
  async import({ i }, b) {
    const r = find.results[i]; b.disabled = true; b.textContent = 'Adding…';
    try { const { book } = await api('api/import', { body: { source: r.source, id: r.id } }); setEntry(book.id, { meta: { ...book, about: (book.about || '').slice(0, 600) } }); b.outerHTML = `<a class="btn" href="#read-${esc(book.id)}">Read</a>`; toast('Added to My books'); }
    catch (e) { b.disabled = false; b.textContent = 'Add'; toast(e.message); }
  },
  drop: ({ id }) => confirmBox('Remove this book?', 'Your place, highlights and notes in it will be deleted too.', 'Remove book', async () => {
    if (id.startsWith('up-')) await api(`api/books/${id}`, { method: 'DELETE' }).catch(e => { if (e.status !== 404) throw e; });
    if (id.startsWith('my-')) await store.device.drop(id).catch(() => {});
    for (const k of [`p:${id}`, `l:${id}`, ...store.list(`k:${id}:`).map(m => m.k)]) store.set(k, null);
    bookCache.delete(id); location.hash = 'library'; toast('Book removed');
  }),
  signin: () => signIn(),
  async signout() { await store.push().catch(() => {}); try { await api('api/logout', { body: {} }); } catch (e) { return toast(e.message); } store.forget(); bookCache.clear(); me = null; dialog.close(); account(); route(); toast('Signed out'); },
  close: () => dialog.close(),
};
function box(html) { dialog.innerHTML = html; if (!dialog.open) dialog.showModal(); }
function confirmBox(title, text, yes, act) {
  box(`<h2>${esc(title)}</h2><p>${esc(text)}</p><p class="acts"><button class="btn" id="yes">${esc(yes)}</button><button class="btn line" data-act="close">Cancel</button></p>`);
  $('#yes').onclick = async () => { try { await act(); dialog.close(); } catch (e) { toast(e.message); } };
}

// ---------- account ----------
function account() {
  const b = $('#account'); b.hidden = mode !== 'server';
  b.className = me ? 'me' : ''; b.textContent = me ? (me.name || me.email || '?')[0].toUpperCase() : 'Sign in'; b.ariaLabel = me ? 'Your account' : 'Sign in';
}
async function signIn() {
  if (me) return box(`<h2>${esc(me.name || 'Your account')}</h2><p>${esc(me.email || '')}</p><p>Your place, highlights and books are saved to this account.</p><p class="acts"><button class="btn" data-act="signout">Sign out</button><button class="btn line" data-act="close">Close</button></p>`);
  if (!googleClientId) return box(`<h2>Google sign-in isn’t set up yet</h2><p>Until it is, your place is saved in this browser. If you run this site, add your Google client ID as <code>GOOGLE_CLIENT_ID</code> and restart. The README has the steps.</p><p class="acts"><button class="btn" data-act="close">Close</button></p>`);
  box(`<h2>Keep your place everywhere</h2><p>Sign in and your reading place, highlights and added books follow you to any phone or computer.</p><div id="gsi"><p class="wait">Loading Google sign-in…</p></div><p class="small">We store your name, email and picture from Google. Nothing is posted or shared.</p><p class="acts"><button class="btn line" data-act="close">Not now</button></p>`);
  try {
    if (!window.google?.accounts?.id) await new Promise((ok, no) => { const s = document.createElement('script'); s.src = 'https://accounts.google.com/gsi/client'; s.onload = ok; s.onerror = no; document.head.append(s); });
    google.accounts.id.initialize({ client_id: googleClientId, callback: async ({ credential }) => {
      try { me = (await api('api/auth/google', { body: { credential } })).user; dialog.close(); account(); await store.connect(store.serverRemote(api)); route(); toast(`Welcome, ${me.name || me.email}`); }
      catch (e) { toast(e.message); }
    } });
    $('#gsi').textContent = ''; google.accounts.id.renderButton($('#gsi'), { theme: 'filled_blue', size: 'large', shape: 'pill', text: 'continue_with', width: 280 });
  } catch { const g = $('#gsi'); if (g) g.innerHTML = '<p class="wait">Google sign-in didn’t load. An ad blocker may be stopping it.</p>'; }
}

// ---------- routing ----------
const scrolls = new Map();
async function route() {
  const hash = decodeURIComponent(location.hash.slice(1)) || 'home', [, page, arg] = /^(\w+)(?:-(.+))?$/.exec(hash) || [, 'home'];
  if (page === 'read') {
    try { const book = await loadBook(arg); if (entry(arg).s === 'want') setEntry(arg, { s: '' }); document.title = `${book.meta.title} · Granth`; await read(book, here || `book-${arg}`, toast); }
    catch (e) { close(); toast(e.message); location.hash = bookOf(arg) ? `book-${arg}` : 'home'; }
    return;
  }
  close();
  const moved = here !== hash; if (moved) scrolls.set(here, scrollY);
  here = hash; document.title = 'Granth open library';
  view.innerHTML = Object.hasOwn(PAGES, page) ? PAGES[page](arg) : missing();
  for (const a of document.querySelectorAll('#top nav a')) a.toggleAttribute('aria-current', a.hash === `#${hash}`);
  if (page === 'book') fillContents(arg);
  if (page === 'find' && find.q) runFind(find.q);
  if (moved) scrollTo(0, page === 'home' || page === 'shelf' ? scrolls.get(hash) || 0 : 0);
}
addEventListener('hashchange', route);
document.addEventListener('click', e => { const b = e.target.closest('[data-act]'); if (b) ACTS[b.dataset.act](b.dataset, b); });
dialog.addEventListener('click', e => { if (e.target === dialog) dialog.close(); });
$('#account').onclick = signIn;
document.addEventListener('submit', e => {
  if (e.target.id === 'find-form') { e.preventDefault(); find.q = $('#q').value; $('#q').value = ''; $('#q').blur(); here === 'find' ? route() : location.hash = 'find'; }
  if (e.target.id === 'big-find') { e.preventDefault(); runFind($('#big-q').value); }
});
document.addEventListener('change', e => { if (e.target.id === 'file') { addFile(e.target.files[0]); e.target.value = ''; } });
for (const t of ['dragover', 'drop']) document.addEventListener(t, e => { if (!e.dataTransfer?.types.includes('Files')) return; e.preventDefault(); if (t === 'drop') addFile(e.dataTransfer.files[0]); });
store.onChange(() => { if (!document.body.classList.contains('reading') && here !== 'find') route(); });

// ---------- start ----------
const startMode = async () => {
  try {
    const r = await fetch('api/me'), d = r.ok && await r.json();
    if (d?.app !== 'granth') return;
    mode = 'server'; googleClientId = d.googleClientId; me = d.user; account();
    if (here === 'library' || here === 'find') route();
    if (me) await store.connect(store.serverRemote(api));
  } catch { /* a plain file host: the library still works */ }
};
try {
  const r = await fetch('books/catalog.json'); if (!r.ok) throw 0;
  shelf = await r.json(); byId = new Map(shelf.books.map(b => [b.id, b]));
  const ready = startMode(); // a reading link waits briefly for the place saved on another device
  if (location.hash.startsWith('#read-')) await Promise.race([ready, new Promise(r => setTimeout(r, 2500))]);
  await route();
} catch (e) { console.error(e); view.innerHTML = '<section class="wrap page"><h1>The library didn’t load</h1><p class="sub">Check your connection, then reload the page.</p></section>'; }
