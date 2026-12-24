(function(){
 const KEY='baziKhaneDemoPlayerV1';
 const defaults={name:'بازیکن خودت',face:'ح',rank:8,level:18,wins:24,draws:3,losses:7,coins:240,xp:1680,xpProgress:68,lastLeagueMatch:null};
 function read(){try{const raw=localStorage.getItem(KEY);return raw?{...defaults,...JSON.parse(raw)}:{...defaults}}catch(e){return {...defaults}}}
 let player=read();
 function save(){try{localStorage.setItem(KEY,JSON.stringify(player))}catch(e){};window.dispatchEvent(new CustomEvent('gamehouse:player-updated',{detail:{...player}}))}
 function get(){return {...player}}
 function recordLeagueResult(a,b){
  const scoreA=Math.max(0,Number(a)||0),scoreB=Math.max(0,Number(b)||0);
  const outcome=scoreA>scoreB?'win':scoreA<scoreB?'loss':'draw';
  if(outcome==='win')player.wins++;else if(outcome==='loss')player.losses++;else player.draws++;
  player.lastLeagueMatch={scoreA,scoreB,outcome,playedAt:new Date().toISOString()};
  save();return get();
 }
 function setDemoCoins(value){player.coins=Math.max(0,Number(value)||0);save();return get()}
 window.GamehouseState={get,save,recordLeagueResult,setDemoCoins,reset:function(){player={...defaults};save();return get()}};
})();