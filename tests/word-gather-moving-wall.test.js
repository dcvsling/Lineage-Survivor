import {test} from 'node:test';
import assert from 'node:assert/strict';
import {GatherTrial} from '../dist/word-gather/gather-trial-v1-model.js';

test('moving gather targets respect an active wall and resume after expiry',()=>{
  // Collision-only fixture: a pre-existing wall, no wall damage tick,
  // not an assertion that the classic cooldown permits simultaneous casting.
  const schedules=[[1/20],[1/60],[1/120],[.01,.02,.04,.03]];
  const near=(a,b)=>assert.ok(Math.abs(a-b)<1e-6,`expected ${a} near ${b}`);
  for(const steps of schedules)for(const angle of [0,Math.PI/4,Math.PI/2]){
    for(const tangent of [0,50])for(const gather of [false,true]){
      const run=life=>{
        const g=new GatherTrial('aim'),c=Math.cos(angle),s=Math.sin(angle);
        const wall={x:160,y:110,angle,remaining:life,untilTick:10};
        const point=(n,t)=>({x:wall.x+n*c-t*s,y:wall.y+n*s+t*c});
        const local=e=>[(e.x-wall.x)*c+(e.y-wall.y)*s,-(e.x-wall.x)*s+(e.y-wall.y)*c];
        Object.assign(g.player,point(75,tangent));
        [[-13,0,30],[52,10,12],[52,20,18]].forEach(([n,t,speed],i)=>
          Object.assign(g.enemies[i],point(n,tangent+t),{speed}));
        if(life>0)g.world.addComponent(g.playerId,'wordWall',wall);
        assert.equal(g.start(gather),true);
        for(let i=0;i<200&&g.phase==='ready';i++)g.update(steps[i%steps.length]);
        assert.equal(g.phase,'running');
        assert.equal(g.applied,gather?3:0);
        let elapsed=0,i=0,trace=[],expiredAt=null;
        while(elapsed<.30-1e-9){
          const dt=Math.min(steps[i++%steps.length],.30-elapsed);
          const active=Boolean(g.wall);
          g.update(dt);elapsed+=dt;
          const positions=g.enemies.map(local);
          if(active&&tangent===0){
            assert.ok(positions[0][0]<=-12+1e-6);
            for(const p of positions.slice(1))assert.ok(p[0]>=12-1e-6);
          }
          if(active&&!g.wall)expiredAt=elapsed;
          assert.deepEqual(g.enemies.map(e=>e.hp),[9,9,9]);
          assert.equal(g.player.hp,6);
          trace.push(positions);
        }
        assert.equal(g.gather,undefined);
        assert.equal(g.lastCast,null);
        assert.equal(Boolean(g.wall),life===2);
        if(life===.15){
          assert.ok(expiredAt>=.15-1e-9&&expiredAt<=.20+1e-9);
        }else assert.equal(expiredAt,null);
        return {trace,end:trace.at(-1)[0][0]};
      };
      const open=run(0),short=run(.15),long=run(2);
      if(tangent===50){
        // Outside the expanded wall's end: compare every target, every step.
        for(const other of [short,long])for(let i=0;i<open.trace.length;i++){
          for(let j=0;j<3;j++)for(let k=0;k<2;k++)near(open.trace[i][j][k],other.trace[i][j][k]);
        }
      }else{
        near(long.end,-12);
        if(gather){
          assert.ok(open.end>20);
          assert.ok(short.end>0&&short.end<open.end);
        }else{
          near(open.end,-4);
          assert.ok(short.end>-12&&short.end<open.end);
        }
      }
    }
  }
});
