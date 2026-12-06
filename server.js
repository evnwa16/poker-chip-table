#!/usr/bin/env node
/* Poker Chip Table server: serves the app (phones at /, the laptop's table display at /tv),
   holds the one shared table, applies actions (actions.js decides who may do what) and pushes
   every change to all devices over Server-Sent Events. Node built-ins only. */
const http = require('http');
const fs = require('fs');
const path = require('path');
const os = require('os');
const crypto = require('crypto');
const { spawn } = require('child_process');
const E = require('./engine.js');
const A = require('./actions.js');

const PORT = +process.env.PORT || 3000;
const HOST = process.env.HOST || '::'; // IPv6 + IPv4 (some phone hotspots are IPv6-only)
// Saved next to the app, or in ~/.poker-chip-table when it runs from an npm/npx install.
const DATA = process.env.DATA_DIR || (__dirname.split(path.sep).includes('node_modules') ? path.join(os.homedir(), '.poker-chip-table') : path.join(__dirname, 'data'));
const STATE_F = path.join(DATA, 'table.json');
const KEY_F = path.join(DATA, 'host-key');
fs.mkdirSync(DATA, { recursive: true });

// The TV key turns a browser into the table display (with its recovery menu). Kept between restarts
// so the TV link keeps working. (Stored in data/host-key; HOST_KEY still sets it.)
let HOST_KEY = (process.env.HOST_KEY || '').trim();
if (!HOST_KEY) { try { HOST_KEY = fs.readFileSync(KEY_F, 'utf8').trim(); } catch (e) {} }
if (!HOST_KEY) { HOST_KEY = crypto.randomBytes(12).toString('base64url'); fs.writeFileSync(KEY_F, HOST_KEY + '\n', { mode: 0o600 }); }
const KEY_BUF = Buffer.from(HOST_KEY);
const isTvKey = k => { const b = Buffer.from(String(k || '')); return b.length === KEY_BUF.length && crypto.timingSafeEqual(b, KEY_BUF); };

// Each start is a new table. RESUME=1 picks up the saved one instead (e.g. after a crash).
const RESUME = /^(1|true|yes)$/i.test(process.env.RESUME || '');
let G = E.fresh(); G.undo = [];
if (RESUME) { try { const raw = JSON.parse(fs.readFileSync(STATE_F, 'utf8')); G = E.norm(raw); G.undo = Array.isArray(raw.undo) ? raw.undo : []; } catch (e) {} }
A.fixHost(G);
// Public stand-in for a phone's private device id, so a phone can find its own seat in shared state.
// Changes with every start, so devices can tell a restarted table from the one they were showing.
const BOOT = crypto.randomBytes(6).toString('base64url');
const tag = uid => crypto.createHmac('sha256', HOST_KEY).update(String(uid)).digest('base64url').slice(0, 12);

let saveT;
function save() {
  clearTimeout(saveT);
  saveT = setTimeout(() => {
    const tmp = STATE_F + '.tmp';
    fs.writeFile(tmp, JSON.stringify(G), err => { if (!err) fs.rename(tmp, STATE_F, () => {}); else console.error('Save failed:', err.message); });
  }, 250);
}

// The address phones on the same Wi-Fi can reach: skip VPN, VM and container interfaces, prefer home-network ranges.
const VIRTUAL = /^(utun|tun|tap|ppp|ipsec|bridge|br-|docker|veth|vboxnet|vmnet|virbr|zt|tailscale|wg|llw|awdl|anpi|gif|stf)/i;
const PRIVATE = /^(192\.168\.|10\.|172\.(1[6-9]|2\d|3[01])\.)/;
function lanIp() {
  const all = Object.entries(os.networkInterfaces()).flatMap(([n, l]) => (l || []).map(a => Object.assign({ n }, a))).filter(a => !a.internal && !VIRTUAL.test(a.n));
  const v4s = all.filter(a => (a.family === 'IPv4' || a.family === 4) && !a.address.startsWith('192.0.0.') && !a.address.startsWith('169.254.'));
  const v4 = v4s.find(a => PRIVATE.test(a.address) && /^(en|wl|eth|wi)/i.test(a.n)) || v4s.find(a => PRIVATE.test(a.address)) || v4s[0];
  if (v4) return v4.address;
  const v6 = all.find(a => (a.family === 'IPv6' || a.family === 6) && /^[23]/.test(a.address)); // global IPv6, e.g. an IPv6-only hotspot
  return v6 ? `[${v6.address}]` : 'localhost';
}
const PUBLIC_URL = (process.env.PUBLIC_URL || `http://${lanIp()}:${PORT}/`).replace(/\/?$/, '/');

// ---------- live updates ----------
const pubState = () => Object.assign(A.pub(G, tag), { serverUrl: PUBLIC_URL, boot: BOOT });
const streams = new Set();
function broadcast() {
  const msg = `data: ${JSON.stringify(pubState())}\n\n`;
  for (const res of streams) res.write(msg);
}
setInterval(() => { for (const res of streams) res.write(': ping\n\n'); }, 25000).unref();

// ---------- http ----------
const FILES = {
  '/': ['index.html', 'text/html; charset=utf-8'],
  '/index.html': ['index.html', 'text/html; charset=utf-8'],
  '/tv': ['index.html', 'text/html; charset=utf-8'],
  '/engine.js': ['engine.js', 'text/javascript; charset=utf-8'],
};
const SEC = { 'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'no-referrer' };
function json(res, code, body) {
  res.writeHead(code, { ...SEC, 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
  res.end(JSON.stringify(body));
}
function who(req) {
  const cid = String(req.headers['x-client-id'] || '');
  return { tv: isTvKey(req.headers['x-tv-key']), uid: /^[a-z0-9]{8,40}$/.test(cid) ? cid : null };
}

const server = http.createServer((req, res) => {
  const url = new URL(req.url, 'http://x');
  const p = url.pathname;

  if (req.method === 'GET' && FILES[p]) {
    const [file, type] = FILES[p];
    return fs.readFile(path.join(__dirname, file), (err, buf) => {
      if (err) { res.writeHead(500, SEC); return res.end('Missing ' + file); }
      res.writeHead(200, { ...SEC, 'Content-Type': type, 'Cache-Control': 'no-cache' });
      res.end(buf);
    });
  }
  if (req.method === 'GET' && p === '/api/hello') { const w = who(req); return json(res, 200, { tv: w.tv, tag: w.uid ? tag(w.uid) : null, joinUrl: PUBLIC_URL }); }
  if (req.method === 'GET' && p === '/api/state') return json(res, 200, pubState());
  if (req.method === 'GET' && p === '/api/events') {
    if (streams.size >= 200) return json(res, 503, { error: 'Too many open connections.' });
    res.writeHead(200, { ...SEC, 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-store, no-transform', Connection: 'keep-alive', 'X-Accel-Buffering': 'no' });
    res.write(`retry: 1500\ndata: ${JSON.stringify(pubState())}\n\n`);
    streams.add(res);
    req.on('close', () => streams.delete(res));
    return;
  }
  if (req.method === 'POST' && p === '/api/action') {
    let body = '', big = false;
    req.setEncoding('utf8');
    req.on('data', c => { body += c; if (body.length > 16384) { big = true; req.destroy(); } });
    req.on('end', () => {
      if (big) return;
      let a; try { a = JSON.parse(body); } catch (e) { return json(res, 400, { error: 'Bad request.' }); }
      let r;
      try { r = A.run(G, a, who(req)); }
      catch (e) { console.error('Action failed:', e); return json(res, 500, { error: 'Something went wrong. The table is unchanged.' }); }
      if (r.err) return json(res, r.err === A.HOST_ONLY ? 403 : 400, { error: r.err });
      G = r.g; save(); broadcast();
      json(res, 200, { ok: true, state: pubState() });
    });
    return;
  }
  json(res, 404, { error: 'Not found.' });
});

const TV_URL = `http://localhost:${PORT}/tv?key=${HOST_KEY}`;
// Open the table screen in the default browser, so starting the table is one double-click. OPEN=0 turns this off.
function openTv() {
  if (/^(0|false|no)$/i.test(process.env.OPEN || '') || process.env.CI) return;
  const [cmd, args] = process.platform === 'darwin' ? ['open', [TV_URL]]
    : process.platform === 'win32' ? ['cmd', ['/c', 'start', '""', TV_URL]] : ['xdg-open', [TV_URL]];
  try { const c = spawn(cmd, args, { stdio: 'ignore', detached: true, windowsVerbatimArguments: process.platform === 'win32' }); c.on('error', () => {}); c.unref(); } catch (e) {}
}
let failed = false;
server.on('error', e => {
  if (failed) return;
  if (e.code === 'EAFNOSUPPORT' || (e.code === 'EADDRNOTAVAIL' && HOST === '::')) return server.listen(PORT, '0.0.0.0'); // no IPv6 here
  failed = true;
  if (e.code === 'EADDRINUSE') {
    console.log(`\nPort ${PORT} is busy: the table is probably already running. Opening its screen.\n  Table screen: ${TV_URL}\n  (To run a second table instead: PORT=3001 npm start)\n`);
    openTv(); return setTimeout(() => process.exit(1), 500);
  }
  console.error('Could not start the server:', e.message); process.exit(1);
});
server.listen(PORT, HOST);
server.once('listening', () => {
  console.log('\nPoker Chip Table is running.\n');
  console.log(`  Table screen (opens in your browser): ${TV_URL}`);
  console.log(`  Players join on their phones at:      ${PUBLIC_URL}`);
  console.log('\nThe first phone to join is the host (deals, picks winners). Keep the table-screen link to yourself.');
  console.log((process.env.PUBLIC_URL ? '' : 'Phones must be on the same Wi-Fi (or use npm run online). ') + 'Keep this window open while you play; close it or press Ctrl+C to stop. ' + (RESUME ? 'Resumed the saved table.' : 'New table (RESUME=1 npm start reopens the last one).') + '\n');
  openTv();
});
function stop() { clearTimeout(saveT); try { fs.writeFileSync(STATE_F, JSON.stringify(G)); } catch (e) {} process.exit(0); }
process.on('SIGINT', stop);
process.on('SIGTERM', stop);
