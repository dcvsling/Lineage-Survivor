// Research only. Run: node scripts/experiment-word-gather.mjs
// No production skill or entry point is changed. The candidate displacement
// is injected before the ordinary pursuit/contact check, not after it.
import {WordBattle} from '../dist/word-battle/model.js';
import assert from 'node:assert/strict';

const layout=[[56,-17,17],[71,16,20],[72,-43,17]];
function run({hz=60,gather=false,mirror=1,angle=0,hold=0,word='pierce',wait=1.05}={}){
  const g=new WordBattle();
  for(const e of g.enemies)g.world.destroyEntity(e.ecsEntityId);
  g.enemies=[];
  Object.assign(g.player,{x:140,y:110});
  g.wave=2;
  Object.assign(g.combat,{focus:'slash',word,cooldown:wait});
  for(const [x,y,speed] of layout)g.spawn(x,y*mirror,'wolf',9,speed);
  const members=g.enemies.filter(e=>Math.hypot(e.x-g.player.x,e.y-g.player.y)<=95);
  const center={x:members.reduce((s,e)=>s+e.x,0)/members.length,
    y:members.reduce((s,e)=>s+e.y,0)/members.length};
  const deltas=new Map(members.map(e=>[e,{x:(center.x-e.x)*.6,y:(center.y-e.y)*.6}]));
  const move=g.moveEnemyToward.bind(g);
  let elapsed=0,step=0;
  g.moveEnemyToward=(e,target,pursuit,radius)=>{
    const d=deltas.get(e);
    if(gather&&d){
      const part=Math.max(0,Math.min(step,.30-elapsed))/.30;
      e.x+=d.x*part;e.y+=d.y*part;
    }
    move(e,target,pursuit,radius);
  };
  let travel=0;
  for(let i=0;i<Math.ceil((wait+.1)*hz);i++){
    step=1/hz;
    const p={x:g.player.x,y:g.player.y};
    const ratio=Math.max(0,Math.min(step,hold-elapsed))/step;
    g.update(step,{x:Math.cos(angle)*ratio,y:Math.sin(angle)*ratio});
    elapsed+=step;
    travel+=Math.hypot(g.player.x-p.x,g.player.y-p.y);
    if(g.lastCast||g.status==='dead')break;
  }
  assert.ok(g.lastCast||g.status==='dead');
  return {hits:g.lastCast?.count??0,hp:g.player.hp,time:+elapsed.toFixed(4),travel:+travel.toFixed(3)};
}

// Same starting layout, identical movement, cooldown and enemy pursuit.
const pairs=[];
for(const hz of [20,60,120])for(const mirror of [-1,1]){
  for(const [name,angle,hold,expected] of [
    ['stand',0,0,[1,2]],['toward two',-Math.PI/2*mirror,.32,[1,3]],
    ['away',Math.PI/2*mirror,.32,[1,1]]
  ]){
    const control=run({hz,mirror,angle,hold});
    const gather=run({hz,mirror,angle,hold,gather:true});
    assert.deepEqual([control.hits,gather.hits],expected);
    assert.equal(control.hp,6);assert.equal(gather.hp,6);
    assert.equal(control.time,gather.time);
    assert.equal(control.travel,gather.travel);
    pairs.push({hz,mirror,name,control,gather});
  }
}
console.log('Matched paths: '+pairs.length+' pairs passed');
console.table(pairs.map(({hz,mirror,name,control,gather})=>({
  hz,mirror,name,control:control.hits,gather:gather.hits,travel:control.travel
})));

// Stronger finite search: fixed heading, move then stop. 16 x 22 per arm.
// Results are sampled policies, not a proof of optimal movement.
// Standstill is included once per heading, so counts are grid samples.
for(const gather of [false,true]){
  const successful=[];
  for(let d=0;d<16;d++)for(let n=0;n<=21;n++){
    const hold=n*.05;
    const r=run({angle:d*Math.PI/8,hold,gather});
    if(r.hp===6&&r.hits===3)successful.push({d,hold,...r});
  }
  successful.sort((a,b)=>a.travel-b.travel);
  assert.ok(successful.length>0);
  console.log(JSON.stringify({gather,samples:352,successful:successful.length,shortest:successful[0]}));
}
// A competing skill may win on latency; do not teach gather as mandatory.
console.log('Earlier slash comparator',run({word:'slash',wait:.65,angle:0,hold:.15}));
