import fs from 'node:fs';
import path from 'node:path';
import { createApp } from './app.js';

const envFile = path.resolve(import.meta.dirname, '../.env');
if (fs.existsSync(envFile)) process.loadEnvFile(envFile);
const { PORT = 3000, DATA_DIR = path.resolve(import.meta.dirname, '../data'), GOOGLE_CLIENT_ID = '', PUBLIC_URL = '', TRUST_PROXY = '' } = process.env;
fs.mkdirSync(path.join(DATA_DIR, 'books'), { recursive: true });
const app = createApp({ dataDir: DATA_DIR, googleClientId: GOOGLE_CLIENT_ID, secure: PUBLIC_URL.startsWith('https://'), trustProxy: TRUST_PROXY === '1' });
const server = app.listen(PORT, error => {
  if (error) { console.error(error.code === 'EADDRINUSE' ? `Port ${PORT} is already in use. Stop the other program or set PORT.` : error.message); process.exit(1); }
  console.log(`Granth is open at ${PUBLIC_URL || `http://localhost:${PORT}`}`);
  app.locals.warm().catch(e => console.error('Project Gutenberg’s catalogue didn’t load yet:', e.cause?.message || e.message));
  if (!GOOGLE_CLIENT_ID) console.log('Google sign-in is off. Set GOOGLE_CLIENT_ID to turn it on (see README.md).');
});
for (const s of ['SIGINT', 'SIGTERM']) process.on(s, () => server.close(() => { app.locals.close(); process.exit(0); }));
