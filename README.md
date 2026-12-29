# Granth

An open library with a Kindle-style reader, for books that belong to everyone: the Vedas, the Gita, the epics, the Puranas, trading classics, self-help, philosophy, fiction and ideas.

- **74 books bundled**, in seven sections. They work with no outside service.
- **A real page-turning reader**: tap, swipe or arrow keys; contents, search, highlights in four colours, notes, bookmarks, footnotes in place, four themes, four typefaces.
- **It keeps your place.** In the browser straight away, and on every device after signing in with Google.
- **Add more books**: search Project Gutenberg and the Internet Archive (out-of-copyright books only), or open your own EPUB or text file.

## Run it

Needs Node 22.13 or newer.

```sh
npm install
npm start          # http://localhost:3000
npm test
```

## Turn on Google sign-in

1. In [Google Cloud Console → Credentials](https://console.cloud.google.com/apis/credentials), choose **Create credentials → OAuth client ID → Web application**.
2. Under **Authorised JavaScript origins** add every address you use, such as `https://books.example.com`. For local use add both `http://localhost` and `http://localhost:3000`.
3. Copy the client ID, then:

```sh
cp .env.example .env   # set GOOGLE_CLIENT_ID=….apps.googleusercontent.com
npm start
```

There is no client secret and no redirect address: the browser receives a signed token and the server checks it against Google's keys.

## Put it online

It is one Node process and one folder of data, so it fits any host that runs a Dockerfile **and offers a persistent disk**.

```sh
docker build -t granth .
docker run -p 3000:3000 -v granth-data:/data \
  -e GOOGLE_CLIENT_ID=… -e PUBLIC_URL=https://books.example.com -e TRUST_PROXY=1 granth
```

- `/data` holds accounts, reading places and added books. Back it up. Without a persistent disk they are lost at each deploy.
- Serve it over HTTPS and set `PUBLIC_URL`; that makes the session cookie Secure.
- Run a single instance: it uses SQLite.

## How it fits together

| Path | What it does |
| --- | --- |
| `public/js/importer.js` | Turns EPUB, HTML or text into clean chapters. Used by the server, the browser and the bundler. Book files are untrusted: it writes its own tags and never passes markup through. |
| `public/js/reader.js` | Pages, highlights, search. A place is a chapter plus a character offset, so it survives changes of type size and screen. |
| `public/js/store.js` | Saved items: browser first, then synced. The newest write of each item wins. |
| `public/js/app.js`, `covers.js` | Library pages and drawn covers. |
| `server/` | Express, SQLite, Google token check, open-library search and import. |
| `scripts/shelf.js` | The bundled shelf. Add a book here, then run `scripts/build-library.js` (see [SOURCES.md](SOURCES.md)). |
