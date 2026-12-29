import express from 'express';
import compression from 'compression';
import fs from 'node:fs/promises';
import path from 'node:path';
import { randomBytes } from 'node:crypto';
import { OAuth2Client } from 'google-auth-library';
import { importEpub, importText } from '../public/js/importer.js';
import { dom } from './dom.js';
import { openDb } from './db.js';
import { GutenbergCatalog, SOURCES, searchAll } from './sources.js';

const PUBLIC = path.resolve(import.meta.dirname, '../public');
const KEY = /^(p|l|k):[\w.-]{1,140}(:[\w-]{1,40})?$|^settings$/;
const MAX_UPLOADS = 100;
const oops = (status, message) => Object.assign(new Error(message), { status });

export function createApp({ dataDir, googleClientId = '', secure = false, trustProxy = false, fetcher = fetch, verifyGoogle } = {}) {
  const db = openDb(path.join(dataDir, 'granth.db'));
  const booksDir = path.join(dataDir, 'books');
  const catalog = new GutenbergCatalog(path.join(dataDir, 'gutenberg-catalog.csv.gz'), fetcher);
  const google = new OAuth2Client();
  verifyGoogle ??= async credential => (await google.verifyIdToken({ idToken: credential, audience: googleClientId })).getPayload();

  const app = express();
  app.disable('x-powered-by');
  if (trustProxy) app.set('trust proxy', 1);
  app.use(compression());
  app.use((req, res, next) => {
    res.set({
      'Content-Security-Policy': [
        "default-src 'self'", "script-src 'self' https://accounts.google.com/gsi/client", "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com https://accounts.google.com/gsi/style",
        "font-src https://fonts.gstatic.com", "img-src 'self' data: https://*.googleusercontent.com", "connect-src 'self' https://accounts.google.com/gsi/",
        "frame-src https://accounts.google.com/gsi/", "object-src 'none'", "base-uri 'none'", "form-action 'self'", "frame-ancestors 'none'"].join('; '),
      'Cross-Origin-Opener-Policy': 'same-origin-allow-popups', // Google's sign-in popup needs this
      'Referrer-Policy': 'strict-origin-when-cross-origin',
      'X-Content-Type-Options': 'nosniff',
      ...(secure && { 'Strict-Transport-Security': 'max-age=31536000' }),
    });
    next();
  });

  // Sessions
  const cookieName = secure ? '__Host-granth' : 'granth';
  app.use('/api', (req, res, next) => {
    // Cookies are SameSite=Lax; this also refuses writes that a browser says came from another site.
    if (!['GET', 'HEAD'].includes(req.method) && !['same-origin', 'none', undefined].includes(req.get('sec-fetch-site'))) return next(oops(403, 'Cross-site request refused.'));
    res.set('Cache-Control', 'no-store');
    next();
  });
  app.use((req, res, next) => {
    req.token = new RegExp(`(?:^|; )${cookieName}=([\\w-]+)`).exec(req.headers.cookie || '')?.[1];
    req.user = db.userFor(req.token) || null;
    next();
  });
  const signedIn = (req, res, next) => next(req.user ? undefined : oops(401, 'Please sign in first.'));

  // A small fixed window per address, to protect the libraries we call.
  const hits = new Map();
  const limit = (name, max, ms = 60_000) => (req, res, next) => {
    const key = `${name}:${req.ip}`, now = Date.now();
    if (hits.size > 10_000) for (const [k, h] of hits) if (h.until < now) hits.delete(k);
    let h = hits.get(key);
    if (!h || h.until < now) hits.set(key, h = { n: 0, until: now + ms });
    next(++h.n > max ? oops(429, 'That’s a lot of requests. Try again in a minute.') : undefined);
  };

  app.get('/healthz', (req, res) => res.json({ ok: true }));
  app.get('/api/me', (req, res) => res.json({ app: 'granth', googleClientId, user: req.user && { name: req.user.name, email: req.user.email, picture: req.user.picture } }));
  app.post('/api/auth/google', limit('auth', 20), express.json({ limit: '16kb' }), async (req, res) => {
    if (!googleClientId) throw oops(503, 'Google sign-in isn’t set up on this server yet.');
    if (typeof req.body?.credential !== 'string') throw oops(400, 'No Google credential was sent.');
    let payload;
    try { payload = await verifyGoogle(req.body.credential); } catch { throw oops(401, 'Google couldn’t confirm that sign-in. Please try again.'); }
    const { user, token, maxAge } = db.signIn(payload);
    res.cookie(cookieName, token, { httpOnly: true, sameSite: 'lax', secure, path: '/', maxAge });
    res.json({ user: { name: user.name, email: user.email, picture: user.picture } });
  });
  app.post('/api/logout', (req, res) => {
    db.signOut(req.token);
    res.clearCookie(cookieName, { path: '/', httpOnly: true, sameSite: 'lax', secure }).json({ ok: true });
  });

  // Reading places, highlights and shelves
  app.get('/api/items', signedIn, (req, res) => res.json(db.changes(req.user.id, Math.max(0, Number(req.query.since) || 0))));
  app.post('/api/items', signedIn, express.json({ limit: '4mb' }), (req, res) => {
    const items = req.body?.items;
    if (!Array.isArray(items) || items.length > 2000) throw oops(400, 'Nothing to save.');
    const latest = Date.now() + 60_000;
    for (const i of items) {
      if (typeof i?.k !== 'string' || !KEY.test(i.k) || !Number.isSafeInteger(i.t) || i.t < 0 || i.v === undefined || JSON.stringify(i.v).length > 8000) throw oops(400, 'That couldn’t be saved.');
      i.t = Math.min(i.t, latest); // a device with a fast clock must not win forever
    }
    db.save(req.user.id, items);
    res.json({ ok: true });
  });

  // Finding and adding books
  app.get('/api/discover', limit('search', 40), async (req, res) => {
    const q = String(req.query.q || '').trim().slice(0, 120);
    if (q.length < 2) throw oops(400, 'Type at least two letters.');
    res.json(await searchAll(fetcher, q, catalog));
  });

  const write = async (id, book) => {
    const tmp = path.join(booksDir, `.${id}-${randomBytes(4).toString('hex')}`), dir = path.join(booksDir, id);
    await fs.mkdir(tmp, { recursive: true });
    await Promise.all([...book.chunks.map((c, i) => fs.writeFile(path.join(tmp, `${i}.json`), JSON.stringify(c))), fs.writeFile(path.join(tmp, 'book.json'), JSON.stringify({ toc: book.toc, refs: book.refs }))]);
    await fs.rm(dir, { recursive: true, force: true });
    await fs.rename(tmp, dir);
  };
  const chars = book => book.toc.reduce((n, c) => n + c.n, 0);
  const running = new Map();
  app.post('/api/import', limit('import', 12), express.json({ limit: '4kb' }), async (req, res) => {
    const { source: name, id: ref } = req.body || {};
    const source = Object.hasOwn(SOURCES, name ?? '') && SOURCES[name];
    if (!source || typeof ref !== 'string' || !source.valid.test(ref)) throw oops(400, 'We don’t know that book.');
    const id = `${name === 'gutenberg' ? 'pg' : 'ia'}-${ref}`;
    const known = db.book(id);
    if (known) return res.json({ book: known.meta });
    if (!running.has(id)) running.set(id, (async () => {
      const { book, meta } = await source.fetch(fetcher, ref, catalog);
      const full = { id, title: meta.title || book.meta.title || 'Untitled', author: '', ...meta, section: 'added', source: source.name, chars: chars(book) };
      await write(id, book);
      db.addBook(id, null, full);
      return full;
    })().finally(() => running.delete(id)));
    res.json({ book: await running.get(id) });
  });
  app.post('/api/upload', signedIn, limit('upload', 20), express.raw({ type: () => true, limit: '50mb' }), async (req, res) => {
    if (!Buffer.isBuffer(req.body) || !req.body.length) throw oops(400, 'That file is empty.');
    if (db.ownBooks(req.user.id) >= MAX_UPLOADS) throw oops(413, `You can keep up to ${MAX_UPLOADS} of your own books.`);
    const name = String(req.query.name || 'Untitled').slice(0, 200), bytes = new Uint8Array(req.body);
    let book;
    try { book = bytes[0] === 0x50 && bytes[1] === 0x4b ? importEpub(bytes, dom) : importText(bytes); } catch (e) { throw oops(422, /[.]$/.test(e.message) ? e.message : 'That file couldn’t be read as a book.'); }
    const id = `up-${randomBytes(12).toString('hex')}`;
    const meta = { id, title: book.meta.title || name.replace(/\.\w+$/, ''), author: book.meta.author || '', lang: book.meta.lang || '', section: 'added', source: 'Your upload', chars: chars(book) };
    await write(id, book);
    db.addBook(id, req.user.id, meta);
    res.json({ book: meta });
  });
  app.delete('/api/books/:id', signedIn, async (req, res) => {
    if (!db.dropBook(req.params.id, req.user.id)) throw oops(404, 'That isn’t one of your uploads.');
    await fs.rm(path.join(booksDir, req.params.id), { recursive: true, force: true });
    res.json({ ok: true });
  });

  app.get(/^\/books\/((?:pg|ia|up)-[\w.-]+)\/(book|\d{1,4})\.json$/, (req, res, next) => {
    const [id, file] = [req.params[0], req.params[1]];
    const b = db.book(id);
    if (!b || (b.owner !== null && b.owner !== req.user?.id)) return next(oops(404, 'That book isn’t here.'));
    res.sendFile(`${file}.json`, { root: path.join(booksDir, id), dotfiles: 'deny', headers: { 'Cache-Control': b.owner === null ? 'public, max-age=86400' : 'private, max-age=3600' } });
  });
  app.use('/books', express.static(path.join(PUBLIC, 'books'), { maxAge: '1h' }));
  app.use(express.static(PUBLIC, { maxAge: 0 }));

  app.use((req, res, next) => next(oops(404, 'Not found.')));
  app.use((err, req, res, next) => { // eslint-disable-line no-unused-vars
    if (res.headersSent) return res.destroy();
    const timeout = err.name === 'TimeoutError' || err.name === 'AbortError';
    const status = err.status || err.statusCode || (timeout ? 504 : 500);
    if (status >= 500) console.error(req.method, req.path, err.cause || err);
    res.status(status).json({ error: err.status ? err.message : timeout ? 'The library took too long to answer. Please try again.' : status < 500 ? 'That request couldn’t be read.' : 'Something went wrong on our side. Please try again.' });
  });
  app.locals.warm = () => catalog.load();
  app.locals.close = () => db.close();
  return app;
}
