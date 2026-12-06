const E=require('../engine.js');
let g, fails=0;
const ok=(c,m)=>{ if(!c){fails++;console.log('FAIL '+m);} else console.log('pass '+m); };
const mk=(...c)=>{ g=E.fresh(); c.forEach((x,i)=>E.addPlayer(g,{name:'ABCDEFGHIJ'[i],chips:x})); };
const who=()=>g.players[g.turn]?.name, id=()=>g.players[g.turn].id;
const A=(t,a)=>E.act(g,id(),t,a);
const chips=()=>g.players.map(p=>p.chips).join(',');
const total=()=>g.players.reduce((a,p)=>a+p.chips+p.bet,0)+g.collected;

mk(1000,1000,1000); E.startHand(g);
ok(who()==='A','3-handed: button acts first preflop');
A('call'); A('call'); ok(who()==='C','BB gets option'); ok(A('check')===null && g.street==='flop' && who()==='B','flop, SB first');
A('check');A('check');A('check'); ok(g.street==='turn','turn');
A('raise',100); A('fold'); A('fold'); ok(g.street==='lobby' && chips()==='980,1040,980','fold-win '+chips());
E.startHand(g); ok(g.players[g.dealer].name==='B','button moves to B');

mk(500,500); E.startHand(g); ok(who()==='A' && g.players[0].bet===10,'heads-up: button posts SB and acts first');
A('call'); ok(who()==='B','BB option'); A('check'); ok(who()==='B','postflop BB first');

mk(100,300,1000); E.startHand(g); A('allin'); A('allin'); A('call');
ok(g.street==='showdown','everyone all-in -> showdown');
let pp=E.pots(g); ok(pp.length===2&&pp[0].amt===300&&pp[1].amt===400,'side pots '+JSON.stringify(pp));
const ids=g.players.map(p=>p.id);
ok(E.award(g,{0:[ids[0]]})!==null,'must pick side pot winner');
E.award(g,{0:[ids[0]],1:[ids[2]]}); ok(chips()==='300,0,1100','main A, side C '+chips());

mk(1000,200,1000); E.startHand(g); A('raise',600); A('allin'); A('call');
for(let i=0;i<6;i++) A('check');
pp=E.pots(g); ok(g.street==='showdown'&&pp[0].amt===600&&pp[1].amt===800,'side pot after streets '+JSON.stringify(pp));

// uncalled bet returned
mk(1000,300,1000); E.startHand(g); A('fold'); A('allin'); A('allin');
pp=E.pots(g); ok(pp.length===2 && pp[1].elig.length===1 && pp[1].amt===700,'uncalled excess pot '+JSON.stringify(pp));
const i2=g.players.map(p=>p.id); E.award(g,{0:[i2[1]]}); ok(chips()==='1000,600,700','short stack doubles, rest returned '+chips());
ok(g.players[2].stats.won===0,'refund is not a win');

// short all-in doesn't reopen
mk(1000,1000,130,1000); E.startHand(g); // D first
A('raise',100); A('call'); A('call'); A('allin');
ok(who()==='D','D to act'); ok(/closed/.test(A('raise',300)),'D cannot re-raise');
ok(E.legal(g,g.turn).canRaise===false,'legal says closed');
A('call');A('call');A('call'); ok(g.street==='flop','flop'); ok(total()===3130,'conserved');

// full raise after short allin reopens for those who haven't acted
mk(1000,1000,1000,90); E.startHand(g); // dealer A, SB B, BB C, D first? 4 players: D UTG
ok(who()==='D','UTG D'); A('allin'); // 90: inc 70 >= 20 full raise to 90
ok(g.cur===90 && g.minRaise===70,'min raise 70');
ok(/minimum raise is to 160/.test(A('raise',150)),'min raise enforced');
A('raise',160); ok(g.cur===160,'raise ok');

// bad input
mk(1000,1000); E.startHand(g); ok(A('raise','')!==null && g.players[0].chips===990,'empty raise rejected');
ok(A('check')!==null,'cannot check facing bet');
ok(E.act(g,g.players[1].id,'fold')!==null,'out of turn rejected');

// split odd chip
mk(1000,1000,1000); E.startHand(g); A('call'); A('call'); A('raise',45); A('call'); A('call');
for(let i=0;i<9;i++) A('check');
const i3=g.players.map(p=>p.id); E.award(g,{0:[i3[0],i3[1]]}); ok(total()===3000,'split conserved '+chips());

// cancel hand
mk(1000,1000,1000); E.startHand(g); A('raise',200); A('call'); E.cancelHand(g); ok(chips()==='1000,1000,1000' && g.hand===0,'cancel refunds');

// blinds bigger than stack
mk(15,1000); E.startHand(g); ok(g.street==='showdown'||who(),'tiny stack handled'); ok(total()===1015,'conserved tiny');

// join/claim
mk(1000); ok(E.addPlayer(g,{name:'a',uid:'u1'})===null && g.players[0].uid==='u1','claim seat by name');
ok(E.addPlayer(g,{name:'Z',uid:'u1'})!==null,'one seat per person');
// sit out
mk(1000,1000,1000); E.toggleOut(g,g.players[1].id); E.startHand(g); ok(!g.players[1].inHand,'sit out skipped');
// adjust/buyin
mk(1000); E.adjust(g,g.players[0].id,500); ok(g.players[0].buyIn===1500,'rebuy tracked');
// remove dealer index
mk(1,1,1); g.dealer=2; E.removePlayer(g,g.players[0].id); ok(g.dealer===1,'dealer shifts');
// pot raise
mk(1000,1000,1000); E.startHand(g); ok(E.potRaiseTo(g,g.turn,1)===70,'pot raise preflop = 70: '+E.potRaiseTo(g,g.turn,1));
// random fuzz: chips conserved and no crash
for(let r=0;r<3000;r++){ const n=2+Math.floor(Math.random()*7); mk(...Array.from({length:n},()=>1+Math.floor(Math.random()*1500)));
  const T=total(); let guard=0;
  for(let h=0;h<4;h++){ if(E.startHand(g)) break;
    while(g.street!=='lobby' && guard++<500){
      if(g.street==='showdown'){ const w={}; E.pots(g).forEach((pt,k)=>{ w[k]=[g.players[pt.elig[Math.floor(Math.random()*pt.elig.length)]].id]; }); const e=E.award(g,w); if(e){console.log('award err',e);break;} continue;}
      const L=E.legal(g,g.turn); if(!L){ console.log('no legal', g.street, g.turn); fails++; break; }
      const x=Math.random(); let e;
      if(x<.15) e=A('fold'); else if(x<.5) e=L.canCheck?A('check'):A('call');
      else if(x<.8 && L.canRaise) e=A('raise', L.minTo+Math.floor(Math.random()*200));
      else if(x<.9) e=A('allin'); else e=L.canCheck?A('check'):A('call');
      if(e && !/closed/.test(e)){ console.log('err',e); fails++; break; }
      if(e) A('call');
    }
    if(total()!==T){ fails++; console.log('LEAK',T,total()); break; }
    if(g.players.some(p=>p.chips<0)){fails++;console.log('neg');break;}
  }
}
console.log(fails? fails+' FAILURES':'ALL PASS (incl. 3000 random games)');
