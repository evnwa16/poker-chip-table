/* Table actions: the one place that decides who may do what. Server-side only.
   run(state, action, who) -> { g } with the new state, or { err } with a message.
   who = { tv: boolean, uid: string|null }
     tv:  the laptop showing the table (it has the TV key). It never plays; it can only fix the table
          from its hidden recovery menu.
     uid: a phone's private device id. The phone in g.hostPid's seat is the host: it plays its own
          seat and also runs the table (deal, pick winners, kick, blinds, undo). */
const E = require('./engine.js');
const str = (v, n = 40) => (typeof v === 'string' ? v.slice(0, n) : '');
const num = v => (typeof v === 'number' || typeof v === 'string' ? v : 0);
const strip = g => { const c = E.clone(g); delete c.undo; return c; };
const RESETS = { cancel: E.cancelHand, stats: E.resetStats, chips: E.resetChips, all: E.newGame };
const URL_RE = /^https?:\/\/\S+$/;
const HOST_ONLY = 'Only the host can do that.';

const seatOf = (g, uid) => uid ? g.players.findIndex(p => p.uid === uid) : -1;
const isHostPhone = (g, uid) => { const i = seatOf(g, uid); return i >= 0 && g.players[i].id === g.hostPid; };
const ownSeat = (g, w) => { const i = seatOf(g, w.uid); return i < 0 ? null : g.players[i]; };
// The host is the first phone still at the table (join order) unless someone was handed the role.
function fixHost(g) {
  const ok = p => p.uid && !p.leaving;
  if (!g.players.some(p => p.id === g.hostPid && ok(p))) { const p = g.players.find(ok); g.hostPid = p ? p.id : null; }
}

// host: only the host phone (or the TV's recovery menu). undo: it can be undone.
const SPECS = {
  join:     { fn: (g, a, w) => w.uid ? E.addPlayer(g, { name: str(a.name), uid: w.uid, color: num(a.color) }) : 'Couldn’t tell which phone you are. Reload the page.' },
  act:      { undo: true, fn: (g, a, w) => {
    const p = ownSeat(g, w); if (!p) return w.tv ? 'The TV doesn’t play. Use a phone.' : 'Join the table first.';
    const kind = str(a.kind);
    if (!['fold', 'check', 'call', 'raise', 'allin'].includes(kind)) return 'Unknown action.';
    return E.act(g, p.id, kind, Math.floor(+num(a.amt)) || 0);
  } },
  away:     { fn: (g, a, w) => { const p = ownSeat(g, w); return p ? E.setOut(g, p.id, !!a.on) : 'Join the table first.'; } },
  leave:    { undo: true, fn: (g, a, w) => { const p = ownSeat(g, w); return p ? E.kick(g, p.id, false, true) : 'You aren’t seated.'; } },
  deal:     { host: true, undo: true, fn: g => E.startHand(g) },
  award:    { host: true, undo: true, fn: (g, a) => {
    const w = {}, src = a.winners && typeof a.winners === 'object' ? a.winners : {};
    Object.keys(src).slice(0, 12).forEach(k => { if (Array.isArray(src[k])) w[k] = src[k].slice(0, 12).map(x => str(x)); });
    return E.award(g, w);
  } },
  adjust:   { host: true, undo: true, fn: (g, a) => E.adjust(g, str(a.pid), num(a.amt)) },
  out:      { host: true, undo: true, fn: (g, a) => E.toggleOut(g, str(a.pid)) },
  foldAway: { host: true, undo: true, fn: (g, a) => E.foldAway(g, str(a.pid)) },
  kick:     { host: true, undo: true, fn: (g, a, w) => {
    const p = g.players[E.byId(g, str(a.pid))];
    const self = !!(p && p.uid && p.uid === w.uid);
    return E.kick(g, str(a.pid), !!(p && p.uid && !self), self); // leaving your own seat isn't a ban
  } },
  unkick:   { host: true, undo: true, fn: g => E.unkick(g) },
  makeHost: { host: true, fn: (g, a) => {
    const p = g.players[E.byId(g, str(a.pid))];
    if (!p || !p.uid || p.leaving) return 'Pick a player who is at the table on a phone.';
    g.hostPid = p.id; E.log(g, `${p.name} is now the host.`); return null;
  } },
  settings: { host: true, undo: true, fn: (g, a) => E.settings(g, { sb: num(a.sb), bb: num(a.bb), start: num(a.start) }) },
  double:   { host: true, undo: true, fn: g => E.settings(g, { sb: g.sb * 2, bb: g.bb * 2, start: Math.max(g.start, g.bb * 2) }) },
  reset:    { host: true, undo: true, fn: (g, a) => { const f = RESETS[str(a.kind)]; return f ? f(g) : 'Unknown reset.'; } },
  joinUrl:  { host: true, fn: (g, a) => {
    const u = str(a.url, 300).trim();
    if (u && !URL_RE.test(u)) return 'Paste a link that starts with http:// or https://';
    g.joinUrl = u || null; return null;
  } },
  undo:     { host: true, fn: g => {
    if (!g.undo || !g.undo.length) return 'Nothing to undo.';
    const prev = E.norm(JSON.parse(g.undo[0])), rest = g.undo.slice(1), v = g.v;
    Object.keys(g).forEach(k => delete g[k]); Object.assign(g, prev, { undo: rest, v });
    E.log(g, 'Last change undone.');
    return null;
  } },
};

function run(state, a, who) {
  a = a && typeof a === 'object' ? a : {};
  who = who || {};
  const spec = Object.prototype.hasOwnProperty.call(SPECS, a.type) ? SPECS[a.type] : null;
  if (!spec) return { err: 'Unknown action.' };
  if (spec.host && !who.tv && !isHostPhone(state, who.uid)) return { err: HOST_ONLY };
  const prevUndo = Array.isArray(state.undo) ? state.undo.slice() : [];
  const g = E.norm(state); g.undo = prevUndo.slice();
  const before = spec.undo ? JSON.stringify(strip(state)) : null;
  const err = spec.fn(g, a, who);
  if (err) return { err };
  if (!Array.isArray(g.undo)) g.undo = a.type === 'undo' ? [] : prevUndo; // newGame wipes every field
  if (before) g.undo = [before, ...g.undo].slice(0, 6);
  fixHost(g);
  g.v = (state.v || 0) + 1;
  return { g };
}

// What everyone may see: no undo snapshots, no blocked list, and no device ids. tag(uid) gives a
// short public stand-in, so a phone can find its own seat (the server tells it its tag) without
// anyone learning the id that acts for a seat.
function pub(g, tag) {
  const c = strip(g);
  c.undoN = (g.undo || []).length; c.kickedN = (g.kicked || []).length; delete c.kicked;
  c.log = (c.log || []).slice(0, 40); // phones show recent history; the server keeps 120
  c.players = c.players.map(p => { const q = Object.assign({}, p, { tag: p.uid && tag ? tag(p.uid) : null, phone: !!p.uid }); delete q.uid; return q; });
  return c;
}

module.exports = { run, pub, fixHost, URL_RE, HOST_ONLY };
