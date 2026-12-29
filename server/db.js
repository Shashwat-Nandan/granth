import { DatabaseSync } from 'node:sqlite';
import { createHash, randomBytes } from 'node:crypto';

const hash = t => createHash('sha256').update(t).digest('hex');
const SESSION_MS = 90 * 86400_000;
const MAX_KEYS = 20_000;

export function openDb(file) {
  const db = new DatabaseSync(file);
  db.exec(`
    PRAGMA journal_mode = WAL;
    PRAGMA foreign_keys = ON;
    CREATE TABLE IF NOT EXISTS users (id INTEGER PRIMARY KEY, google_id TEXT UNIQUE NOT NULL, email TEXT, name TEXT, picture TEXT, created INTEGER NOT NULL);
    CREATE TABLE IF NOT EXISTS sessions (token TEXT PRIMARY KEY, user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE, expires INTEGER NOT NULL);
    -- One row per thing a reader saves (a place, a highlight, a shelf entry). v is JSON, or null once deleted.
    CREATE TABLE IF NOT EXISTS items (user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE, k TEXT NOT NULL, v TEXT, t INTEGER NOT NULL, seq INTEGER NOT NULL, PRIMARY KEY (user_id, k)) WITHOUT ROWID;
    CREATE INDEX IF NOT EXISTS items_seq ON items (user_id, seq);
    -- owner is null for public-domain imports, which every reader shares.
    CREATE TABLE IF NOT EXISTS books (id TEXT PRIMARY KEY, owner INTEGER REFERENCES users(id) ON DELETE CASCADE, meta TEXT NOT NULL, created INTEGER NOT NULL);
  `);
  const q = {
    upsertUser: db.prepare(`INSERT INTO users (google_id, email, name, picture, created) VALUES (?, ?, ?, ?, ?)
      ON CONFLICT (google_id) DO UPDATE SET email = excluded.email, name = excluded.name, picture = excluded.picture RETURNING id, email, name, picture`),
    addSession: db.prepare('INSERT INTO sessions VALUES (?, ?, ?)'),
    session: db.prepare('SELECT u.id, u.email, u.name, u.picture FROM sessions s JOIN users u ON u.id = s.user_id WHERE s.token = ? AND s.expires > ?'),
    endSession: db.prepare('DELETE FROM sessions WHERE token = ? OR expires < ?'),
    since: db.prepare('SELECT k, v, t, seq FROM items WHERE user_id = ? AND seq > ? ORDER BY seq'),
    seq: db.prepare('SELECT COALESCE(MAX(seq), 0) AS n, COUNT(*) AS c FROM items WHERE user_id = ?'),
    put: db.prepare(`INSERT INTO items VALUES (?, ?, ?, ?, ?) ON CONFLICT (user_id, k) DO UPDATE SET v = excluded.v, t = excluded.t, seq = excluded.seq WHERE excluded.t > items.t`),
    book: db.prepare('SELECT id, owner, meta FROM books WHERE id = ?'),
    addBook: db.prepare('INSERT OR REPLACE INTO books VALUES (?, ?, ?, ?)'),
    ownBooks: db.prepare('SELECT COUNT(*) AS c FROM books WHERE owner = ?'),
    dropBook: db.prepare('DELETE FROM books WHERE id = ? AND owner = ?'),
  };
  const book = r => r && { id: r.id, owner: r.owner, meta: JSON.parse(r.meta) };
  return {
    close: () => db.close(),
    signIn(p) {
      const user = q.upsertUser.get(p.sub, p.email ?? null, p.name ?? null, p.picture ?? null, Date.now());
      const token = randomBytes(32).toString('base64url');
      q.addSession.run(hash(token), user.id, Date.now() + SESSION_MS);
      return { user, token, maxAge: SESSION_MS };
    },
    userFor: token => token && q.session.get(hash(token), Date.now()),
    signOut: token => q.endSession.run(hash(token || ''), Date.now()),
    changes(user, since) {
      const items = q.since.all(user, since).map(r => ({ k: r.k, v: r.v === null ? null : JSON.parse(r.v), t: r.t, seq: r.seq }));
      return { items: items.map(({ seq, ...i }) => i), seq: items.at(-1)?.seq ?? since };
    },
    /** Last write wins, per item. */
    save(user, items) {
      let { n, c } = q.seq.get(user);
      if (c + items.length > MAX_KEYS) throw Object.assign(new Error('Your account is full. Remove some highlights first.'), { status: 413 });
      db.exec('BEGIN IMMEDIATE');
      try {
        for (const i of items) q.put.run(user, i.k, i.v === null ? null : JSON.stringify(i.v), i.t, ++n);
        db.exec('COMMIT');
      } catch (e) { db.exec('ROLLBACK'); throw e; }
    },
    book: id => book(q.book.get(id)),
    addBook: (id, owner, meta) => q.addBook.run(id, owner, JSON.stringify(meta), Date.now()),
    ownBooks: owner => q.ownBooks.get(owner).c,
    dropBook: (id, owner) => q.dropBook.run(id, owner).changes > 0,
  };
}
