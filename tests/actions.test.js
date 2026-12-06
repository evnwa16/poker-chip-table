const E = require('../engine.js'), A = require('../actions.js');
let fails = 0;
const ok = (c, m) => { if (!c) { fails++; console.log('FAIL ' + m); } else console.log('pass ' + m); };
const TV = { tv: true, uid: null };
const P1 = { tv: false, uid: 'phoneaaaa1' }, P2 = { tv: false, uid: 'phonebbbb2' }, P3 = { tv: false, uid: 'phonecccc3' };
let g = E.fresh(); g.undo = [];
const run = (a, w) => { const r = A.run(g, a, w); if (r.g) g = r.g; return r.err || null; };
const by = n => g.players.find(p => p.name === n);
const turnW = () => [P1, P2, P3].find(w => w.uid === g.players[g.turn].uid);

// joining and the host role
ok(run({ type: 'deal' }, P1) === A.HOST_ONLY, 'nobody seated: a phone cannot deal');
ok(run({ type: 'join', name: 'Ann', color: 3 }, P1) === null && g.hostPid === by('Ann').id, 'first phone to join is the host');
ok(by('Ann').color === 3, 'join keeps the chosen color');
ok(run({ type: 'join', name: 'Bob' }, P2) === null && g.hostPid === by('Ann').id, 'second phone is a player');
ok(run({ type: 'join', name: 'Ann2' }, P1) === 'You already have a seat.', 'one seat per phone');
ok(run({ type: 'join', name: 'Bob' }, P3) === 'That name is taken. Try another.', 'cannot take a phone seat by name');
ok(run({ type: 'deal' }, P2) === A.HOST_ONLY && run({ type: 'kick', pid: by('Ann').id }, P2) === A.HOST_ONLY, 'a player cannot deal or kick');
ok(run({ type: 'nope' }, P1) === 'Unknown action.' && run({ type: '__proto__' }, P1) === 'Unknown action.', 'unknown actions refused');
ok(run({ type: 'join', name: 'Cat' }, P3) === null, 'third phone joins');

// playing
const v0 = g.v;
ok(run({ type: 'deal' }, P1) === null && g.v === v0 + 1 && g.street === 'preflop', 'host phone deals');
ok(run({ type: 'act', kind: 'call' }, TV) === 'The TV doesn’t play. Use a phone.', 'the TV cannot play');
const notTurn = [P1, P2, P3].find(w => w.uid !== g.players[g.turn].uid);
ok(run({ type: 'act', kind: 'call' }, notTurn) !== null, 'cannot act out of turn');
ok(run({ type: 'act', kind: 'call', pid: g.players[g.turn].id }, notTurn) !== null, 'pid in the action is ignored: you only act for your own seat');
ok(run({ type: 'act', kind: 'call' }, turnW()) === null, 'a phone acts on its turn');
ok(run({ type: 'undo' }, P2) === A.HOST_ONLY, 'a player cannot undo');
const vU = g.v;
ok(run({ type: 'undo' }, P1) === null && g.v === vU + 1, 'host undoes, version still rises');

// away and fold-for-them
const away = g.players[g.turn], awayW = turnW();
ok(run({ type: 'foldAway', pid: away.id }, P2.uid === awayW.uid ? P3 : P2) === A.HOST_ONLY || awayW === P1, 'a player cannot fold someone else');
ok(run({ type: 'foldAway', pid: away.id }, TV) === null && by(away.name).folded && by(away.name).out, 'fold for an away player sits them out');
ok(run({ type: 'away', on: false }, awayW) === null && !by(away.name).out, 'a phone sits itself back in');
ok(run({ type: 'reset', kind: 'cancel' }, P1) === null && g.street === 'lobby', 'host cancels the hand');

// host handoff and leaving
ok(run({ type: 'makeHost', pid: by('Bob').id }, P1) === null && g.hostPid === by('Bob').id, 'host hands the role to Bob');
ok(run({ type: 'deal' }, P1) === A.HOST_ONLY, 'old host is a player now');
ok(run({ type: 'leave' }, P2) === null && !by('Bob') && g.hostPid === by('Ann').id, 'host leaves: the role passes to the first phone at the table');

// kicking
ok(run({ type: 'kick', pid: by('Cat').id }, P1) === null && !by('Cat'), 'host kicks in the lobby');
ok(run({ type: 'join', name: 'Cat' }, P3) === 'The host removed you from this table.', 'kicked phone cannot rejoin');
ok(run({ type: 'unkick' }, P1) === null && run({ type: 'join', name: 'Cat' }, P3) === null, 'let them back, the phone rejoins');
run({ type: 'join', name: 'Bob' }, P2);
ok(run({ type: 'deal' }, P1) === null, 'deal 3-way');
const t0 = g.turn, kicked = g.players[t0];
ok(run({ type: 'kick', pid: kicked.id }, P1) === null && g.turn !== t0 && by(kicked.name).folded && by(kicked.name).leaving, 'kicking the acting player folds them and moves the turn');
while (g.street !== 'lobby' && g.street !== 'showdown') { const L = E.legal(g, g.turn); run({ type: 'act', kind: L.canCheck ? 'check' : 'call' }, turnW()); }
if (g.street === 'showdown') { const live = g.players.filter(p => p.inHand && !p.folded); const w = {}; E.pots(g).forEach((pt, k) => { w[k] = [live[0].id]; }); run({ type: 'award', winners: w }, P1); }
ok(g.street === 'lobby' && !by(kicked.name), 'kicked player leaves when the hand ends');
ok(g.hostPid && g.players.some(p => p.id === g.hostPid), 'there is still a host');

// the TV's recovery menu
const host0 = g.hostPid, other = g.players.find(p => p.id !== host0);
ok(run({ type: 'makeHost', pid: other.id }, TV) === null && g.hostPid === other.id, 'the TV can choose a new host');
ok(run({ type: 'joinUrl', url: 'javascript:alert(1)' }, TV) !== null, 'bad join link refused');
ok(run({ type: 'joinUrl', url: 'http://192.168.1.20:3000/' }, TV) === null && g.joinUrl === 'http://192.168.1.20:3000/', 'join link set');
const u0 = g.undo.length;
ok(run({ type: 'reset', kind: 'all' }, TV) === null && g.players.length === 0 && g.hostPid === null && g.undo.length === Math.min(6, u0 + 1), 'new game clears players and the host, and can be undone');
ok(run({ type: 'undo' }, TV) === null && g.players.length === 2 && g.hostPid === other.id, 'undo brings the players and host back');

// what everyone sees
const tag = uid => 'T' + uid.slice(-3);
const pub = A.pub(g, tag), s = JSON.stringify(pub);
ok(pub.undo === undefined && typeof pub.undoN === 'number' && pub.kicked === undefined, 'public state hides undo snapshots and the blocked list');
ok(!s.includes(P1.uid) && !s.includes(P2.uid) && pub.players.every(p => p.uid === undefined && p.phone), 'public state has no device ids');
ok(pub.players.some(p => p.tag === tag(P1.uid)), 'each seat carries its public tag');
console.log(fails ? `\n${fails} FAILED` : '\nall action tests passed');
process.exit(fails ? 1 : 0);
