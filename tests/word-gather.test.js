import {test} from 'node:test';
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {GatherTrial} from '../dist/word-gather/gather-trial-v1-model.js';
function run(scene,mirror,hz,gather,dy=0,hold=0,delay=0){
  const g=new GatherTrial(scene,mirror);assert.equal(g.start(gather),true);const dt=1/hz;
  while(g.phase==='ready')g.update(dt);
  assert.equal(g.applied,gather?(scene==='basic'?2:3):0);
  let elapsed=0;
  for(let i=0;i<2*hz&&g.phase==='running';i++){
    const ratio=Math.max(0,Math.min(elapsed+dt,delay+hold)-Math.max(elapsed,delay))/dt;
    g.update(dt,{x:0,y:dy*ratio});elapsed+=dt;
  }
  assert.equal(g.phase,'done');assert.equal(g.gather,undefined);assert.ok(g.lastCast);return g;
}
test('gather basic same cooldown, actual pierce and displacement',()=>{
  for(const hz of [20,60,120])for(const mirror of [-1,1]){
    const a=run('basic',mirror,hz,false),b=run('basic',mirror,hz,true);
    assert.deepEqual([a.lastCast.count,b.lastCast.count],[1,2]);assert.equal(a.time,b.time);
    assert.deepEqual([a.player.hp,b.player.hp],[6,6]);
    assert.ok(Math.abs(Math.abs(a.enemies[0].y-a.enemies[1].y)-20)<1e-8);
    assert.ok(Math.abs(Math.abs(b.enemies[0].y-b.enemies[1].y)-8)<1e-8);
    assert.deepEqual(b.center,{x:202,y:110});assert.deepEqual(b.enemies.map(e=>e.hp),[8,8]);
  }
});
test('gather safe: equal hits can have different contact risk',()=>{
  for(const hz of [20,60,120])for(const mirror of [-1,1]){
    const a=run('safe',mirror,hz,false,mirror,.32),b=run('safe',mirror,hz,true,mirror,.32),c=run('safe',mirror,hz,true,-mirror,.32);
    assert.deepEqual([a.lastCast.count,a.player.hp],[1,5]);assert.deepEqual([b.lastCast.count,b.player.hp],[3,6]);assert.deepEqual([c.lastCast.count,c.player.hp],[3,5]);assert.equal(a.time,b.time);assert.equal(b.time,c.time);
  }
});
test('gather rejects fewer than two eligible enemies',()=>{
  const g=new GatherTrial();g.enemies[1].x=300;g.start(true);
  for(let i=0;i<100&&g.phase==='ready';i++)g.update(.05);
  assert.equal(g.applied,0);assert.equal(g.center,null);assert.equal(g.gather,undefined);
});
test('research script runs under real Node',()=>{
  const out=execFileSync(process.execPath,['scripts/experiment-word-gather.mjs'],{encoding:'utf8'});assert.ok(out.includes('18 pairs passed'));
});

test('aim: after the pull, delayed directional choice can change actual pierce hits',()=>{
  for(const hz of [20,60,120])for(const mirror of [-1,1])for(const delay of [.375,.45,.525,.60]){
    const good=run('aim',mirror,hz,true,-mirror,.32,delay);
    const wait=run('aim',mirror,hz,false,-mirror,.32,delay);
    const wrong=run('aim',mirror,hz,true,mirror,.32,delay);
    const stand=run('aim',mirror,hz,true);
    assert.deepEqual([good.lastCast.count,good.player.hp],[3,6]);
    for(const g of [wait,wrong,stand]){
      assert.deepEqual([g.lastCast.count,g.player.hp],[1,6]);
      assert.equal(g.time,good.time);
    }
  }
  for(const scene of ['basic','safe'])assert.equal(new GatherTrial(scene).combat.cooldown,1.05);
  assert.equal(new GatherTrial('aim').combat.cooldown,1.25);
});

test('aim: select slash or pierce after gathering without changing first cast time',()=>{
  for(const hz of [20,60,120])for(const mirror of [-1,1])for(const delay of [.375,.45,.525,.60]){
    const runChoice=(word,retreat)=>{
      const g=new GatherTrial('aim',mirror),dt=1/hz;
      assert.equal(g.start(true),true);
      while(g.phase==='ready')g.update(dt);
      let elapsed=0,selected=false;
      while(g.phase==='running'&&elapsed<2){
        if(!selected&&elapsed+1e-9>=delay){
          assert.equal(g.gather,undefined);const cooldown=g.combat.cooldown;
          assert.equal(g.chooseFinisher(word),true);assert.equal(g.combat.cooldown,cooldown);selected=true;
        }
        const ratio=Math.max(0,Math.min(elapsed+dt,delay+.5)-Math.max(elapsed,delay))/dt;
        g.update(dt,{x:retreat?-ratio:0,y:0});elapsed+=dt;
      }
      assert.equal(selected,true);assert.equal(g.phase,'done');assert.equal(g.lastCast.word,word);
      assert.equal(g.chooseFinisher(word==='slash'?'pierce':'slash'),false);
      return g;
    };
    const slash=runChoice('slash',false),pierce=runChoice('pierce',false);
    const farSlash=runChoice('slash',true),farPierce=runChoice('pierce',true);
    assert.deepEqual([slash.lastCast.count,pierce.lastCast.count,farSlash.lastCast.count,farPierce.lastCast.count],[3,1,0,1]);
    for(const g of [slash,pierce,farSlash,farPierce]){
      assert.equal(g.player.hp,6);assert.equal(g.time,slash.time);
    }
  }
  for(const scene of ['basic','safe']){
    const g=new GatherTrial(scene);assert.equal(g.chooseFinisher('slash'),false);assert.equal(g.combat.word,'pierce');
  }
});

test('gather displacement respects a rotated wall, slides along its face and clears its end',()=>{
  // This is a collision-only fixture, not a playable combined skill.
  // Static enemies and a wall with no damage tick during the 0.30 s pull.
  const near=(a,b)=>assert.ok(Math.abs(a-b)<1e-6,`expected ${a} near ${b}`);
  for(const hz of [20,60,120])for(const angle of [0,Math.PI/4,Math.PI/2]){
    for(const tangent of [0,50])for(const withWall of [false,true]){
      const g=new GatherTrial(),dt=1/hz,c=Math.cos(angle),s=Math.sin(angle);
      const wall={x:200,y:110,angle,remaining:2,untilTick:10};
      const point=(n,t)=>({x:wall.x+n*c-t*s,y:wall.y+n*s+t*c});
      const local=e=>[(e.x-wall.x)*c+(e.y-wall.y)*s,-(e.x-wall.x)*s+(e.y-wall.y)*c];
      Object.assign(g.player,point(-40,tangent));
      g.spawn(0,0,'wolf',9,0);
      [point(-13,tangent),point(52,tangent+10),point(52,tangent+20)]
        .forEach((p,i)=>Object.assign(g.enemies[i],p));
      if(withWall)g.world.addComponent(g.playerId,'wordWall',wall);
      assert.equal(g.start(true),true);
      for(let i=0;i<2*hz&&g.phase==='ready';i++)g.update(dt);
      assert.equal(g.applied,3);
      const blocked=withWall&&tangent===0;
      let frames=0;
      while(g.gather&&frames<hz){
        g.update(dt);frames++;
        // The expanded normal face is at -12 (4 wall half-width + 8 radius).
        // Check every step, not just the endpoint or subsequent attack hits.
        if(blocked)assert.ok(local(g.enemies[0])[0]<=-12+1e-6);
        assert.deepEqual(g.enemies.map(e=>e.hp),[9,9,9]);
        assert.equal(g.player.hp,6);
      }
      assert.equal(g.gather,undefined);
      assert.equal(frames,Math.round(.30*hz));
      const [n,t]=local(g.enemies[0]);
      near(n,blocked?-12:13);near(t,tangent+6); // tangential slide is retained
      const [n1,t1]=local(g.enemies[1]),[n2,t2]=local(g.enemies[2]);
      near(n1,39);near(n2,39);near(t1,tangent+10);near(t2,tangent+14);
      assert.equal(g.lastCast,null);
    }
  }
});
