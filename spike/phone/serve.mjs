// Serves dist/spike over HTTPS on the LAN. AudioWorklet needs a secure context, and a phone
// reaching this PC by IP only gets one over HTTPS. The self-signed cert lives in data/ (not
// committed); the phone shows a warning once, which is expected.
import { createServer } from 'node:https';
import { readFileSync, existsSync, mkdirSync, statSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { networkInterfaces } from 'node:os';
import { join, extname, normalize } from 'node:path';

const ROOT = join(import.meta.dirname, '../../dist/spike');
const CERT_DIR = join(import.meta.dirname, '../../data/spike-cert');
const PORT = 8443;

if (!existsSync(join(CERT_DIR, 'cert.pem'))) {
  mkdirSync(CERT_DIR, { recursive: true });
  execFileSync('openssl', ['req', '-x509', '-newkey', 'rsa:2048', '-nodes', '-days', '365',
    '-subj', '/CN=woodshed-spike', '-keyout', join(CERT_DIR, 'key.pem'), '-out', join(CERT_DIR, 'cert.pem')],
    { stdio: 'ignore' });
}

const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.woff2': 'font/woff2' };

createServer({ key: readFileSync(join(CERT_DIR, 'key.pem')), cert: readFileSync(join(CERT_DIR, 'cert.pem')) }, (req, res) => {
  const rel = normalize(decodeURIComponent(new URL(req.url, 'https://x').pathname)).replace(/^[\\/]+/, '');
  const file = join(ROOT, rel || 'index.html');
  if (!file.startsWith(ROOT) || !existsSync(file) || !statSync(file).isFile()) { res.writeHead(404).end(); return; }
  res.writeHead(200, { 'content-type': TYPES[extname(file)] || 'application/octet-stream', 'cache-control': 'no-store' });
  res.end(readFileSync(file));
}).listen(PORT, () => {
  const ips = Object.values(networkInterfaces()).flat().filter((a) => a.family === 'IPv4' && !a.internal);
  for (const a of ips) console.log(`Spike 1: https://${a.address}:${PORT}/`);
});
