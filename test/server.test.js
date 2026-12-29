import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { gzipSync } from 'node:zlib';
import { zipSync, strToU8 } from 'fflate';
import { createApp } from '../server/app.js';

const epub = zipSync({ 'c.opf': strToU8('<package><metadata><dc:title>Garuda</dc:title></metadata><manifest><item id="a" href="a.html"/></manifest><spine><itemref idref="a"/></spine></package>'), 'a.html': strToU8('<html><body><h1>One</h1><p>Hello</p></body></html>') });
const calls = [];
const json = o => new Response(JSON.stringify(o));
const to = l => new Response(null, { status: 302, headers: { location: l } });
const csv = gzipSync(['Text#,Type,Issued,Title,Language,Authors,Subjects,LoCC,Bookshelves',
  ...[1, 2, 3, 4].map(i => `${i},Text,2001-01-01,"Garuda Purana ${i}\nA ""Tale""",en,"Wood, Ernest, Rev., 1883-1965; Dutt, M. N., 1855-1912 [Translator]",Death,,`), '9,Sound,2001-01-01,Garuda aloud,en,,,,', ''].join('\n'));
async function fetcher(url) {
  const u = String(url); calls.push(u);
  if (u.endsWith('pg_catalog.csv.gz')) return new Response(csv);
  if (u.endsWith('.rdf')) return new Response(`<dcterms:rights>${u.includes('/2/') ? 'Copyrighted. Read the notice.' : 'Public domain in the USA.'}</dcterms:rights><pgterms:marc520>&quot;It&quot; is about it. (This is an automatically generated summary.)</pgterms:marc520>`);
  if (u.endsWith('/ebooks/1.epub3.images')) return to('/cache/epub/1/pg1.epub');
  if (u.endsWith('/ebooks/3.epub3.images')) return to('http://169.254.169.254/latest');
  if (u.endsWith('/ebooks/4.epub3.images')) return to('https://gutenberg.org.evil.test/x');
  if (u.endsWith('pg1.epub')) return new Response(epub);
  if (u.includes('advancedsearch')) return new Response('no', { status: 503 });
  if (u.endsWith('/metadata/oldbook')) return json({ metadata: { title: 'Old', year: '1911', mediatype: 'texts' }, files: [{ name: 'old book.epub', format: 'EPUB' }] });
  if (u.endsWith('/metadata/newbook')) return json({ metadata: { title: 'New', year: '1999', mediatype: 'texts', licenseurl: 'http://creativecommons.org/publicdomain/mark/1.0/' }, files: [{ name: 'n.epub', format: 'EPUB' }] });
  if (u.endsWith('/metadata/faraway')) throw new TypeError('fetch failed');
  if (u.endsWith('/oldbook/old%20book.epub')) return new Response(epub);
  return new Response('', { status: 404 });
}
let dir, app, server, base;
before(async () => {
  dir = await fs.mkdtemp(path.join(os.tmpdir(), 'granth-')); await fs.mkdir(path.join(dir, 'books'));
  app = createApp({ dataDir: dir, googleClientId: 'cid', fetcher, verifyGoogle: async c => { if (!c.startsWith('ok-')) throw new Error('bad'); return { sub: c, email: `${c}@x.test`, name: c }; } });
  await new Promise(r => server = app.listen(0, r)); base = `http://127.0.0.1:${server.address().port}`;
});
after(async () => { server.close(); server.closeAllConnections(); app.locals.close(); await fs.rm(dir, { recursive: true }); });

const call = async (p, { cookie, body, method, headers, raw } = {}) => {
  const res = await fetch(base + p, { method: method || (body || raw ? 'POST' : 'GET'), body: raw || (body && JSON.stringify(body)), headers: { ...(body && { 'content-type': 'application/json' }), ...(cookie && { cookie }), ...headers } });
  return { status: res.status, res, data: await res.json().catch(() => null) };
};
const signIn = async who => (await call('/api/auth/google', { body: { credential: who } })).res.headers.get('set-cookie').split(';')[0];

test('sign-in needs a credential Google vouches for, and sign-out ends the session', async () => {
  assert.equal((await call('/api/auth/google', { body: { credential: 'forged' } })).status, 401);
  assert.equal((await call('/api/items')).status, 401);
  const r = await call('/api/auth/google', { body: { credential: 'ok-z' } });
  assert.match(r.res.headers.get('set-cookie'), /HttpOnly; SameSite=Lax/);
  const cookie = r.res.headers.get('set-cookie').split(';')[0];
  assert.equal((await call('/api/me', { cookie })).data.user.name, 'ok-z');
  await call('/api/logout', { cookie, body: {} });
  assert.equal((await call('/api/me', { cookie })).data.user, null);
});

test('the real verifier turns away a made-up token', async () => {
  const d = await fs.mkdtemp(path.join(os.tmpdir(), 'granth-')), a = createApp({ dataDir: d, googleClientId: 'cid' });
  const s = await new Promise(r => { const x = a.listen(0, () => r(x)); });
  const jwt = ['{"alg":"none"}', '{"sub":"1","aud":"cid","iss":"accounts.google.com","exp":9999999999}'].map(x => Buffer.from(x).toString('base64url')).join('.') + '.x';
  const res = await fetch(`http://127.0.0.1:${s.address().port}/api/auth/google`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ credential: jwt }) });
  assert.equal(res.status, 401);
  s.close(); s.closeAllConnections(); a.locals.close(); await fs.rm(d, { recursive: true });
});

test('places sync between devices, newest wins, and accounts are separate', async () => {
  const [a, b] = [await signIn('ok-a'), await signIn('ok-b')], t = Date.now() - 5000;
  await call('/api/items', { cookie: a, body: { items: [{ k: 'p:gita', v: { c: 3, o: 10 }, t }] } });
  await call('/api/items', { cookie: a, body: { items: [{ k: 'p:gita', v: { c: 1, o: 0 }, t: t - 1 }, { k: 'k:gita:x1', v: { q: 'क' }, t }] } });
  let r = (await call('/api/items', { cookie: a })).data;
  assert.deepEqual(r.items.find(i => i.k === 'p:gita').v, { c: 3, o: 10 });
  await call('/api/items', { cookie: a, body: { items: [{ k: 'k:gita:x1', v: null, t: t + 1 }] } });
  r = (await call(`/api/items?since=${r.seq}`, { cookie: a })).data;
  assert.deepEqual(r.items, [{ k: 'k:gita:x1', v: null, t: t + 1 }]);
  assert.deepEqual((await call('/api/items', { cookie: b })).data.items, []);
});

test('bad items and cross-site writes are refused', async () => {
  const cookie = await signIn('ok-a');
  for (const i of [{ k: 'evil', v: 1, t: 1 }, { k: 'p:x', v: 'x'.repeat(9000), t: 1 }, { k: 'p:x', v: 1, t: 'now' }, { k: 'p:x', t: 1 }, null]) assert.equal((await call('/api/items', { cookie, body: { items: [i] } })).status, 400);
  assert.equal((await call('/api/items', { cookie, body: { items: [] }, headers: { 'sec-fetch-site': 'cross-site' } })).status, 403);
});

test('search reads Gutenberg’s catalogue and survives a library being down', async () => {
  const { data } = await call('/api/discover?q=garuda');
  assert.equal(data.results.length, 4); assert.deepEqual(data.results[0], { source: 'gutenberg', id: '1', title: 'Garuda Purana 1: A "Tale"', author: 'Ernest Wood', by: 'M. N. Dutt', lang: 'en' });
  assert.equal((await call('/api/discover?q=dutt+death')).data.results.length, 4); assert.equal((await call('/api/discover?q=garuda+zebra')).data.results.length, 0);
  assert.equal(calls.filter(c => c.endsWith('.csv.gz')).length, 1);
  assert.deepEqual(data.unavailable, ['Internet Archive']);
});

test('importing downloads once, then the book is readable', async () => {
  const add = () => call('/api/import', { body: { source: 'gutenberg', id: '1' } });
  const [a] = await Promise.all([add(), add()]); await add();
  assert.equal(a.data.book.id, 'pg-1'); assert.equal(a.data.book.about, '"It" is about it.'); assert.equal(calls.filter(c => c.endsWith('pg1.epub')).length, 1);
  assert.equal((await call('/books/pg-1/book.json')).data.toc[0].t, 'One'); assert.match((await call('/books/pg-1/0.json')).data[0], /Hello/);
  assert.equal((await call('/api/import', { body: { source: 'archive', id: 'oldbook' } })).data.book.year, 1911);
});

test('imports refuse copyright, odd ids and redirects off the libraries', async () => {
  const add = async (source, id) => (await call('/api/import', { body: { source, id } })).status;
  assert.equal(await add('gutenberg', '2'), 403); assert.equal(await add('archive', 'newbook'), 403);
  assert.equal(await add('gutenberg', '3'), 502); assert.equal(await add('gutenberg', '4'), 502);
  assert.equal(await add('gutenberg', '../1'), 400); assert.equal(await add('archive', '../x'), 400); assert.equal(await add('constructor', '1'), 400);
  assert.ok(!calls.some(c => c.includes('169.254') || c.includes('evil')));
});

test('a library that can’t be reached is explained', async () => {
  const r = await call('/api/import', { body: { source: 'archive', id: 'faraway' } });
  assert.equal(r.status, 502); assert.match(r.data.error, /couldn’t reach/);
});

test('an upload is private to whoever added it', async () => {
  const [a, b] = [await signIn('ok-a'), await signIn('ok-b')];
  assert.equal((await call('/api/upload?name=x.epub', { raw: epub })).status, 401);
  const { data } = await call('/api/upload?name=x.epub', { cookie: a, raw: epub }), url = `/books/${data.book.id}/book.json`;
  assert.equal(data.book.title, 'Garuda');
  assert.equal((await call(url, { cookie: a })).status, 200); assert.equal((await call(url, { cookie: b })).status, 404); assert.equal((await call(url)).status, 404);
  assert.equal((await call(`/api/books/${data.book.id}`, { cookie: b, method: 'DELETE' })).status, 404);
  assert.equal((await call(`/api/books/${data.book.id}`, { cookie: a, method: 'DELETE' })).status, 200); assert.equal((await call(url, { cookie: a })).status, 404);
  assert.equal((await call('/api/upload?name=x', { cookie: a, raw: Buffer.from('PK\x03\x04junk') })).status, 422);
});

test('every bundled book is complete', async () => {
  const { books, sections } = JSON.parse(await fs.readFile('public/books/catalog.json', 'utf8'));
  assert.ok(books.length >= 70);
  await Promise.all(books.map(async b => {
    assert.ok(sections.some(s => s.id === b.section), b.id);
    const { toc, refs } = JSON.parse(await fs.readFile(`public/books/${b.id}/book.json`, 'utf8')), per = {};
    for (const t of toc) per[t.k] = (per[t.k] || 0) + 1;
    for (const [k, n] of Object.entries(per)) assert.equal(JSON.parse(await fs.readFile(`public/books/${b.id}/${k}.json`, 'utf8')).length, n, b.id);
    assert.ok(toc[0].t && toc.every(t => t.t === null || t.t.trim()), b.id); assert.ok(Object.values(refs).every(c => c < toc.length), b.id);
  }));
});
