#!/usr/bin/env node
/* npm run online: start a free Cloudflare quick tunnel to the table server, so phones can join
   from any network (mobile data, or Wi-Fi that blocks devices from reaching each other).
   Needs cloudflared (brew install cloudflared). The public link changes on every start. */
const { spawn } = require('child_process');

const PORT = +process.env.PORT || 3000;
const cf = spawn('cloudflared', ['tunnel', '--no-autoupdate', '--url', `http://localhost:${PORT}`], { stdio: ['ignore', 'pipe', 'pipe'] });
let started = false, tail = '';

cf.on('error', e => {
  console.error(e.code === 'ENOENT' ? 'cloudflared is not installed. Run: brew install cloudflared' : 'Could not start cloudflared: ' + e.message);
  process.exit(1);
});
const watch = buf => {
  if (!started) tail = (tail + buf).slice(-2000);
  const m = !started && String(buf).match(/https:\/\/[a-z0-9-]+\.trycloudflare\.com/);
  if (!m) return;
  started = true;
  process.env.PUBLIC_URL = m[0];
  require('./server.js');
  console.log('Online link (works from any network): ' + m[0]);
  console.log('Anyone with this link can join. The first phone to join is the host; keep the table-screen link to yourself.\n');
};
cf.stdout.on('data', watch);
cf.stderr.on('data', watch);
cf.on('exit', code => {
  if (!started) console.error(tail.split('\n').filter(l => /ERR|error|fail/i.test(l)).slice(-5).join('\n') || tail.slice(-600));
  console.error(`cloudflared stopped (code ${code}).${started ? '' : ' Try npm run online again in a minute.'}`);
  process.exit(code || 1);
});
setTimeout(() => { if (!started) { console.error('No tunnel link after 30 s. Check your internet connection and try again.'); cf.kill(); } }, 30000).unref();
const stop = () => { cf.kill(); };
process.on('exit', stop);
