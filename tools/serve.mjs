// The game on this computer only:        node tools/serve.mjs
// Also for phones on the same wifi:      node tools/serve.mjs --wifi
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { networkInterfaces } from 'node:os';
import { extname, join, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));
const types = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.png': 'image/png', '.svg': 'image/svg+xml' };
const args = process.argv.slice(2), wifi = args.includes('--wifi'), port = Number(args.find((a) => /^\d+$/.test(a)) ?? 4175);
createServer(async (req, res) => {
  try {
    const path = normalize(decodeURIComponent(new URL(req.url, 'http://x').pathname)).replace(/^(\.\.[/\\])+/, '');
    if (/[/\\]\./.test(path)) throw new Error('hidden');   // .git and the like stay here
    const body = await readFile(join(root, path.endsWith('/') ? `${path}index.html` : path));
    res.writeHead(200, { 'content-type': types[extname(path) || '.html'] ?? 'application/octet-stream', 'cache-control': 'no-store' }).end(body);
  } catch { res.writeHead(404).end('Not found'); }
}).listen(port, wifi ? '0.0.0.0' : '127.0.0.1', () => {
  if (!wifi) { console.log(`http://localhost:${port}`); return; }
  const here = Object.values(networkInterfaces()).flat().filter((n) => n.family === 'IPv4' && !n.internal && !n.address.startsWith('169.254.'));
  console.log(here.length ? `Open dit adres op het grote scherm, op dezelfde wifi:\n${here.map((n) => `  http://${n.address}:${port}`).join('\n')}\nStoppen: ctrl+C` : 'Geen wifi of netwerk gevonden.');
});
