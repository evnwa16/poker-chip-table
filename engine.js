/* Texas Hold'em chip engine: pure functions over a plain JSON game object.
   Every mutating function returns an error string, or null on success. */
(function (root) {
  const STREETS = ['preflop', 'flop', 'turn', 'river', 'showdown'];
  const rid = () => Math.random().toString(36).slice(2, 10);
  const clone = o => JSON.parse(JSON.stringify(o));
  const blankStats = () => ({ played: 0, won: 0, chipsWon: 0, biggest: 0 });

  function fresh() {
    return { v: 0, players: [], street: 'lobby', dealer: -1, sbI: -1, bbI: -1, turn: -1,
      collected: 0, cur: 0, minRaise: 20, sb: 10, bb: 20, start: 1000, hand: 0,
      log: [], lastWin: null, host: null, hostPid: null, kicked: [] };
  }
  function blankPlayer(o) {
    return Object.assign({ id: rid(), uid: null, name: '?', chips: 0, buyIn: 0, bet: 0, inv: 0,
      folded: false, allin: false, acted: false, noRaise: false, inHand: false, out: false, leaving: false, color: -1, last: '' }, o,
      { stats: Object.assign(blankStats(), (o && o.stats) || {}) });
  }
  // Fill in any missing fields so older or partial saves still work
  function norm(g) {
    const o = Object.assign(fresh(), clone(g || {}));
    o.players = (o.players || []).map(blankPlayer);
    o.log = (Array.isArray(o.log) ? o.log : []).map(l => typeof l === 'string' ? { h: 0, t: l } : l);
    o.players.forEach(p => { if (!p.buyIn) p.buyIn = p.chips + p.inv; });
    o.kicked = (Array.isArray(o.kicked) ? o.kicked : []).filter(u => typeof u === 'string').slice(-50);
    return o;
  }

  const inHand = p => p.inHand && !p.folded;
  const canAct = p => inHand(p) && !p.allin;
  const potTotal = g => g.collected + g.players.reduce((a, p) => a + p.bet, 0);
  const byId = (g, id) => g.players.findIndex(p => p.id === id);
  const cap = s => s[0].toUpperCase() + s.slice(1);
  const cleanName = s => String(s || '').replace(/\s+/g, ' ').trim().slice(0, 20);

  function nextIdx(g, from, test) {
    const n = g.players.length;
    for (let k = 1; k <= n; k++) { const i = (((from + k) % n) + n) % n; if (test(g.players[i])) return i; }
    return -1;
  }
  function log(g, t) { g.log.unshift({ h: g.hand, t }); if (g.log.length > 120) g.log.length = 120; }
  function put(p, a) {
    a = Math.max(0, Math.min(Math.floor(a), p.chips));
    p.chips -= a; p.bet += a; p.inv += a;
    if (p.chips === 0) p.allin = true;
    return a;
  }
  function collect(g) { g.players.forEach(p => { g.collected += p.bet; p.bet = 0; }); g.cur = 0; }
  function endHand(g) {
    g.collected = 0; g.cur = 0; g.street = 'lobby'; g.turn = -1;
    g.players.forEach(p => Object.assign(p, { bet: 0, inv: 0, inHand: false, folded: false, allin: false, acted: false, noRaise: false, last: '' }));
    for (let i = g.players.length - 1; i >= 0; i--) if (g.players[i].leaving) { const p = dropSeat(g, i); log(g, `${p.name} leaves with ${p.chips}.`); }
  }
  // Take a seat out of the list, keeping the button where it was. Only between hands.
  function dropSeat(g, i) {
    const p = g.players.splice(i, 1)[0];
    if (i <= g.dealer) g.dealer--;
    if (g.dealer >= g.players.length) g.dealer = -1;
    return p;
  }

  // ---------- seats ----------
  function addPlayer(g, { name, chips, uid, color }) {
    name = cleanName(name);
    if (!name) return 'Enter a name.';
    const same = g.players.find(p => p.name.toLowerCase() === name.toLowerCase());
    if (uid) {
      if ((g.kicked || []).includes(uid)) return 'The host removed you from this table.';
      if (g.players.some(p => p.uid === uid)) return 'You already have a seat.';
      if (same) {
        if (same.uid) return 'That name is taken. Try another.';
        same.uid = uid; log(g, `${same.name} took their seat on their phone.`); return null;
      }
    } else if (same) return 'That name is already at the table.';
    if (g.players.length >= 10) return 'The table is full (10 seats).';
    chips = Math.floor(+chips);
    if (!(chips > 0)) chips = g.start;
    color = Math.floor(+color);
    g.players.push(blankPlayer({ uid: uid || null, name, chips, buyIn: chips, color: color >= 0 && color < 10 ? color : -1 }));
    log(g, `${name} sits down with ${chips}.`);
    return null;
  }
  function removePlayer(g, id) {
    if (g.street !== 'lobby') return 'Wait until the hand is over.';
    const i = byId(g, id); if (i < 0) return 'Player not found.';
    const p = dropSeat(g, i);
    log(g, `${p.name} leaves with ${p.chips}.`);
    return null;
  }
  // Host removes a player at any time. Mid-hand they fold now (their bets stay in the pot) and leave
  // when the hand ends. ban: their phone can't join again until the host lets kicked players back.
  function kick(g, id, ban, self) {
    const who = n => self ? n : `The host removed ${n}`;
    const i = byId(g, id); if (i < 0) return 'Player not found.';
    const p = g.players[i];
    if (p.leaving) return `${p.name} is already leaving after this hand.`;
    if (ban && p.uid && !g.kicked.includes(p.uid)) { g.kicked.push(p.uid); if (g.kicked.length > 50) g.kicked.shift(); }
    p.uid = null;
    if (g.street === 'lobby') { dropSeat(g, i); log(g, `${who(p.name)}${self ? ' leaves' : ''} (left with ${p.chips}).`); return null; }
    p.leaving = true;
    if (!inHand(p)) { log(g, self ? `${p.name} leaves after this hand.` : `${who(p.name)}. They leave after this hand.`); return null; }
    p.folded = true; p.last = 'Fold';
    log(g, self ? `${p.name} folds and leaves after this hand.` : `${who(p.name)}: they fold and leave after this hand.`);
    if (i === g.turn || g.players.filter(inHand).length === 1) advance(g);
    return null;
  }
  function unkick(g) {
    if (!g.kicked.length) return 'No one is blocked.';
    g.kicked = []; log(g, 'Removed players can join again.'); return null;
  }
  function adjust(g, id, delta) {
    if (g.street !== 'lobby') return 'Wait until the hand is over.';
    const p = g.players[byId(g, id)]; if (!p) return 'Player not found.';
    delta = Math.floor(+delta); if (!delta) return 'Enter an amount.';
    const before = p.chips; p.chips = Math.max(0, p.chips + delta);
    const d = p.chips - before; p.buyIn += d;
    log(g, d > 0 ? `${p.name} buys ${d} more chips.` : `${p.name} cashes out ${-d} chips.`);
    return null;
  }
  function toggleOut(g, id) {
    if (g.street !== 'lobby') return 'Wait until the hand is over.';
    const p = g.players[byId(g, id)]; if (!p) return 'Player not found.';
    p.out = !p.out; log(g, `${p.name} ${p.out ? 'sits out' : 'is back in'}.`);
    return null;
  }
  // A player sits themself out (or back in). Allowed mid-hand: it starts with the next hand.
  function setOut(g, id, on) {
    const p = g.players[byId(g, id)]; if (!p) return 'Player not found.';
    if (p.out === on) return null;
    p.out = on; log(g, on ? `${p.name} sits out${g.street !== 'lobby' && p.inHand ? ' after this hand' : ''}.` : `${p.name} is back in.`);
    return null;
  }
  // Host: someone walked away. Fold them if it's their turn, and sit them out from the next hand.
  function foldAway(g, id) {
    const i = byId(g, id), p = g.players[i]; if (!p) return 'Player not found.';
    if (i === g.turn && legal(g, i)) { const e = act(g, id, 'fold'); if (e) return e; }
    p.out = true; log(g, `${p.name} is away and sits out.`);
    return null;
  }
  function settings(g, { sb, bb, start }) {
    if (g.street !== 'lobby') return 'Change settings between hands.';
    sb = Math.floor(+sb); bb = Math.floor(+bb); start = Math.floor(+start);
    if (!(sb >= 1)) return 'Small blind must be at least 1.';
    if (!(bb >= sb)) return 'Big blind must be at least the small blind.';
    if (!(start >= bb)) return 'Starting chips must be at least the big blind.';
    const changed = sb !== g.sb || bb !== g.bb;
    Object.assign(g, { sb, bb, start, minRaise: bb });
    if (changed) log(g, `Blinds are now ${sb}/${bb}.`);
    return null;
  }

  // ---------- a hand ----------
  function startHand(g) {
    if (g.street !== 'lobby') return 'A hand is already running.';
    const ps = g.players;
    ps.forEach(p => Object.assign(p, { bet: 0, inv: 0, folded: false, allin: false, acted: false, noRaise: false, last: '', inHand: p.chips > 0 && !p.out }));
    const n = ps.filter(p => p.inHand).length;
    if (n < 2) { ps.forEach(p => { p.inHand = false; }); return 'You need at least 2 players with chips who aren’t sitting out.'; }
    g.hand++; g.collected = 0; g.lastWin = null;
    g.dealer = nextIdx(g, g.dealer, p => p.inHand);
    g.sbI = n === 2 ? g.dealer : nextIdx(g, g.dealer, p => p.inHand); // heads-up: button posts the small blind
    g.bbI = nextIdx(g, g.sbI, p => p.inHand);
    ps.forEach(p => { if (p.inHand) p.stats.played++; });
    const a = put(ps[g.sbI], g.sb), b = put(ps[g.bbI], g.bb);
    ps[g.sbI].last = 'Small blind'; ps[g.bbI].last = 'Big blind';
    g.cur = g.bb; g.minRaise = g.bb; g.street = 'preflop'; g.turn = g.bbI;
    log(g, `Hand ${g.hand}: ${ps[g.dealer].name} has the button. ${ps[g.sbI].name} posts ${a}, ${ps[g.bbI].name} posts ${b}.`);
    advance(g);
    return null;
  }

  // What the player whose turn it is may do
  function legal(g, i) {
    const p = g.players[i];
    if (!p || i !== g.turn || !canAct(p) || g.street === 'lobby' || g.street === 'showdown') return null;
    const toCall = Math.max(0, g.cur - p.bet), max = p.bet + p.chips;
    return {
      toCall, callAmt: Math.min(toCall, p.chips), canCheck: toCall === 0,
      canRaise: !p.noRaise && max > g.cur, minTo: Math.min(g.cur + g.minRaise, max), max,
      potAfterCall: potTotal(g) + Math.min(toCall, p.chips), cur: g.cur, closed: p.noRaise && max > g.cur,
    };
  }
  // Raise-to amount for a fraction of the pot (standard pot-raise maths: call first, then raise the pot)
  function potRaiseTo(g, i, frac) {
    const L = legal(g, i); if (!L) return 0;
    return Math.round(g.cur + frac * L.potAfterCall);
  }

  function act(g, id, type, amount) {
    const i = byId(g, id);
    if (i < 0) return 'Player not found.';
    if (g.street === 'lobby' || g.street === 'showdown') return 'There’s no betting right now.';
    if (i !== g.turn) return `It’s ${g.players[g.turn] ? g.players[g.turn].name : 'someone else'}’s turn.`;
    const p = g.players[i], L = legal(g, i);
    if (!L) return 'This player can’t act.';
    if (type === 'fold') { p.folded = true; p.last = 'Fold'; log(g, `${p.name} folds.`); }
    else if (type === 'check') {
      if (!L.canCheck) return `You can’t check — it’s ${L.toCall} to call.`;
      p.last = 'Check'; log(g, `${p.name} checks.`);
    }
    else if (type === 'call') {
      if (L.toCall === 0) return 'Nothing to call — check instead.';
      const a = put(p, L.toCall); p.last = p.allin ? 'All-in' : `Call ${a}`; log(g, `${p.name} calls ${a}${p.allin ? ' and is all-in' : ''}.`);
    }
    else if (type === 'raise' || type === 'allin') {
      if (!L.canRaise) {
        if (type === 'allin' && L.max <= g.cur) { const a = put(p, L.toCall); p.last = 'All-in'; log(g, `${p.name} calls ${a} and is all-in.`); }
        else return 'Raising is closed: the last all-in wasn’t a full raise. Call or fold.';
      } else {
        let to = type === 'allin' ? L.max : Math.floor(+amount);
        if (!Number.isFinite(to) || to <= 0) return 'Enter an amount.';
        if (to > L.max) to = L.max;
        if (to < L.minTo) return g.cur ? `The minimum raise is to ${L.minTo}.` : `The minimum bet is ${L.minTo}.`;
        const was = g.cur;
        put(p, to - p.bet);
        const inc = p.bet - was;
        if (inc >= g.minRaise) { g.minRaise = inc; g.players.forEach(q => { if (q !== p) { q.acted = false; q.noRaise = false; } }); }
        else g.players.forEach(q => { if (q !== p && q.acted) q.noRaise = true; }); // short all-in doesn't reopen raising
        g.cur = p.bet; p.last = p.allin ? 'All-in' : (was === 0 ? `Bet ${p.bet}` : `Raise ${p.bet}`);
        log(g, `${p.name} ${was === 0 ? 'bets' : 'raises to'} ${p.bet}${p.allin ? ' (all-in)' : ''}.`);
      }
    }
    else return 'Unknown action.';
    p.acted = true;
    advance(g);
    return null;
  }

  function advance(g) {
    const ps = g.players, live = ps.filter(inHand);
    if (live.length === 1) {
      collect(g);
      const w = live[0], amt = g.collected;
      w.chips += amt; w.stats.won++; w.stats.chipsWon += amt; w.stats.biggest = Math.max(w.stats.biggest, amt);
      log(g, `${w.name} wins ${amt} — everyone else folded.`);
      g.lastWin = { names: [w.name], each: [amt], amt, hand: g.hand };
      endHand(g); return;
    }
    const needs = p => canAct(p) && (!p.acted || p.bet < g.cur);
    const actors = ps.filter(canAct);
    const done = actors.length === 0 || (actors.length === 1 && actors[0].bet >= g.cur) || !actors.some(needs);
    if (!done) { g.turn = nextIdx(g, g.turn, needs); return; }
    collect(g);
    g.street = actors.length < 2 ? 'showdown' : STREETS[STREETS.indexOf(g.street) + 1];
    ps.forEach(p => { p.acted = false; p.noRaise = false; if (!p.allin && !p.folded) p.last = ''; });
    g.minRaise = g.bb;
    if (g.street === 'showdown') {
      g.turn = -1;
      log(g, `Showdown: ${live.map(p => p.name).join(', ')}. Pot ${g.collected}.`);
      return;
    }
    g.turn = nextIdx(g, g.dealer, canAct);
    log(g, `— ${cap(g.street)} — pot ${g.collected}.`);
  }

  // Main pot and side pots from what each player put in this hand. elig = seat indexes.
  function pots(g) {
    const ps = g.players, live = ps.map((p, i) => i).filter(i => inHand(ps[i]));
    const total = potTotal(g), invSum = ps.reduce((a, p) => a + p.inv, 0);
    if (invSum !== total) return [{ amt: total, elig: live }];
    const levels = [...new Set(live.map(i => ps[i].inv))].sort((a, b) => a - b);
    const out = []; let prev = 0, used = 0;
    for (const L of levels) {
      const amt = ps.reduce((a, p) => a + Math.max(0, Math.min(p.inv, L) - prev), 0);
      const elig = live.filter(i => ps[i].inv >= L);
      const last = out[out.length - 1];
      if (last && last.elig.join() === elig.join()) last.amt += amt; else if (amt > 0) out.push({ amt, elig });
      used += amt; prev = L;
    }
    if (total > used && out.length) out[out.length - 1].amt += total - used;
    return out;
  }
  const potName = (list, k) => list.length > 1 ? (k === 0 ? 'main pot' : `side pot ${k}`) : 'pot';

  // winners: { potIndex: [playerId, ...] }. Pots with one eligible player go back automatically.
  function award(g, winners) {
    if (g.street !== 'showdown') return 'It isn’t showdown yet.';
    const ps = g.players, n = ps.length, list = pots(g);
    const pick = k => ((winners && winners[k]) || []).map(id => byId(g, id)).filter(i => list[k].elig.includes(i));
    for (let k = 0; k < list.length; k++) if (list[k].elig.length > 1 && !pick(k).length) return `Pick a winner for the ${potName(list, k)}.`;
    const fromButton = (a, b) => ((a - g.dealer - 1 + n) % n) - ((b - g.dealer - 1 + n) % n);
    const got = {}, real = new Set();
    list.forEach((pt, k) => {
      const ws = (pt.elig.length === 1 ? pt.elig.slice() : pick(k)).sort(fromButton);
      const share = Math.floor(pt.amt / ws.length); let rem = pt.amt - share * ws.length;
      ws.forEach(i => { const w = share + (rem-- > 0 ? 1 : 0); ps[i].chips += w; got[i] = (got[i] || 0) + w; if (pt.elig.length > 1) real.add(i); });
      const nm = cap(potName(list, k));
      log(g, pt.elig.length === 1 ? `${nm} ${pt.amt} goes back to ${ps[ws[0]].name} (nobody else in it).`
        : `${nm} ${pt.amt}: ${ws.map(i => ps[i].name).join(' & ')}${ws.length > 1 ? ' split it' : ' wins'}.`);
    });
    real.forEach(i => { const s = ps[i].stats; s.won++; s.chipsWon += got[i]; s.biggest = Math.max(s.biggest, got[i]); });
    g.lastWin = { names: [...real].map(i => ps[i].name), each: [...real].map(i => got[i]), amt: [...real].reduce((a, i) => a + got[i], 0), hand: g.hand };
    endHand(g);
    return null;
  }

  function cancelHand(g) {
    if (g.street === 'lobby') return 'No hand is running.';
    g.players.forEach(p => { if (p.inHand) p.stats.played = Math.max(0, p.stats.played - 1); p.chips += p.inv; });
    log(g, `Hand ${g.hand} cancelled — everyone got their bets back.`);
    g.hand = Math.max(0, g.hand - 1);
    endHand(g);
    return null;
  }
  function resetStats(g) { g.players.forEach(p => { p.stats = blankStats(); p.buyIn = p.chips; }); log(g, 'Stats reset.'); return null; }
  function resetChips(g) {
    if (g.street !== 'lobby') cancelHand(g);
    g.players.forEach(p => { p.chips = g.start; p.buyIn = g.start; p.out = false; });
    log(g, `Everyone is back to ${g.start} chips.`); return null;
  }
  function newGame(g) {
    const keep = { host: g.host, sb: g.sb, bb: g.bb, start: g.start, v: g.v };
    Object.keys(g).forEach(k => delete g[k]);
    Object.assign(g, fresh(), keep, { minRaise: keep.bb });
    log(g, 'New game.'); return null;
  }

  const api = { STREETS, fresh, norm, clone, inHand, canAct, potTotal, byId, legal, potRaiseTo, pots, potName,
    log, addPlayer, removePlayer, kick, unkick, setOut, foldAway, adjust, toggleOut, settings, startHand, act, award, cancelHand, resetStats, resetChips, newGame };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.Poker = api;
})(typeof window !== 'undefined' ? window : globalThis);
