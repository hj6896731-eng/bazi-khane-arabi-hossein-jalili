(function(){
 const KEY='baziKhaneDemoPlayerV1';
 const defaults={name:'بازیکن خودت',face:'ح',rank:8,level:18,wins:24,draws:3,losses:7,coins:240,xp:1680,xpProgress:68};
 function read(){try{const raw=localStorage.getItem(KEY);return raw?{...defaults,...JSON.parse(raw)}:{...defaults}}catch(e){return {...defaults}}}
 let player=read();
 function save(){try{localStorage.setItem(KEY,JSON.stringify(player))}catch(e){};window.dispatchEvent(new CustomEvent('gamehouse:player-updated',{detail:{...player}}))}
 function get(){return {...player}}
 function recordLeagueResult(a,b){
  if(a>b)player.wins++;else if(b>a)player.losses++;else player.draws++;
  save();return get();
 }
 function setDemoCoins(value){player.coins=Math.max(0,Number(value)||0);save();return get()}
 window.GamehouseState={get,save,recordLeagueResult,setDemoCoins,reset:function(){player={...defaults};save();return get()}};
})();