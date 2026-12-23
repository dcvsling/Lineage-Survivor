import test from 'node:test';
import assert from 'node:assert/strict';
import {WordBattle,wordHits,wallMoveFraction,wallTouches,wallSlide,returnSegmentHits} from '../dist/word-battle/model.js';

test('斬 hits the side of its forward fan, not behind or outside range',()=>{
  const origin={x:0,y:0};
  assert.equal(wordHits('slash',origin,0,{x:32,y:39}),true);
  assert.equal(wordHits('slash',origin,0,{x:-20,y:0}),false);
  assert.equal(wordHits('slash',origin,0,{x:10,y:40}),false);
  assert.equal(wordHits('slash',origin,0,{x:66,y:0}),false);
  assert.equal(wordHits('slash',origin,Math.PI/2,{x:-39,y:32}),true);
});
test('穿 hits both aligned enemies, excludes an adjacent side and rear target',()=>{
  const origin={x:10,y:10};
  for(const x of [30,110])assert.equal(wordHits('pierce',origin,0,{x,y:10}),true);
  assert.equal(wordHits('pierce',origin,0,{x:30,y:20}),false);
  assert.equal(wordHits('pierce',origin,0,{x:9,y:10}),false);
  assert.equal(wordHits('pierce',origin,0,{x:137,y:10}),false);
  assert.equal(wordHits('pierce',origin,Math.PI/2,{x:10,y:110}),true);
});
function advance(game,seconds){for(let i=0;i<Math.ceil(seconds/.05);i++)game.update(.05);}
test('ordinary short run unlocks words and actual ECS attacks remove aligned targets',()=>{
  const game=new WordBattle();
  assert.equal(game.select('pierce'),false);
  advance(game,.8);
  assert.equal(game.status,'upgrade');
  assert.deepEqual(game.lastHit,{word:'slash',count:2});
  assert.equal([...game.world.query('enemy')].length,0);
  assert.equal(game.choose('pierce'),true);
  assert.equal(game.combat.word,'pierce');
  advance(game,.8);
  assert.deepEqual(game.lastHit,{word:'pierce',count:2});
  assert.equal(game.enemies.length,1);
  assert.equal(game.enemies[0].hp,2);
  assert.equal([...game.world.query('enemy')].length,1);
  assert.equal(game.select('slash'),true);
  const cooldown=game.combat.cooldown;
  assert.equal(game.select('pierce'),true);
  assert.equal(game.combat.cooldown,cooldown);
});
test('slash focus also unlocks pierce, and upgrade freezes simulation',()=>{
  const game=new WordBattle();advance(game,.8);
  const time=game.time;advance(game,1);assert.equal(game.time,time);
  assert.equal(game.choose('slash'),true);
  assert.equal(game.select('pierce'),true);
  const x=game.player.x;game.update(.05,{x:-1,y:0});
  assert.ok(game.player.x<x);
  assert.equal(game.world.getComponent(game.playerId,'position').x,game.player.x);
});

test('燃 applies only to the nearest in-range enemy and ticks without instant damage or stacking',()=>{
  const game=new WordBattle();
  assert.equal(game.select('burn'),false);
  advance(game,.8);
  assert.equal(game.choose('slash'),true);
  assert.equal(game.select('burn'),true);
  const [target,behind,side]=game.enemies;
  target.hp=target.maxHp=5;
  game.cast();
  assert.deepEqual(game.lastHit,{word:'burn',count:1});
  assert.equal(target.hp,5);
  const status=game.world.getComponent(target.ecsEntityId,'wordBurn');
  assert.equal(status.remainingTicks,3);
  assert.equal(game.burnOf(behind),undefined);
  assert.equal(game.burnOf(side),undefined);
  advance(game,.35);
  assert.equal(target.hp,5);
  const timer=status.untilTick;
  game.cast();
  assert.equal(game.burnOf(target),status);
  assert.equal(status.untilTick,timer);
  assert.equal(game.select('slash'),true);
  advance(game,.05);
  assert.equal(target.hp,4);
  assert.equal(status.remainingTicks,2);
  advance(game,.4);
  assert.equal(target.hp,3);
  advance(game,.4);
  assert.equal(target.hp,2);
  assert.equal(game.burnOf(target),undefined);
  assert.equal(behind.hp,2);
  assert.equal(side.hp,2);
});
test('燃 focus doubles each tick, cleans ECS on death and does not attach outside its range',()=>{
  const game=new WordBattle();advance(game,.8);
  assert.equal(game.choose('burn'),true);
  const [target,...other]=game.enemies;
  game.cast();
  assert.equal(game.burnOf(target).damage,2);
  assert.equal(target.hp,2);
  const frozen=game.burnOf(target).untilTick;
  game.status='upgrade';advance(game,1);
  assert.equal(game.burnOf(target).untilTick,frozen);
  game.status='playing';advance(game,.4);
  assert.equal(game.enemies.includes(target),false);
  assert.equal(game.world.getComponent(target.ecsEntityId,'wordBurn'),undefined);
  assert.equal(game.world.getComponent(target.ecsEntityId,'enemy'),undefined);
  for(const e of other){e.x=game.player.x+100;e.y=game.player.y;}
  game.cast();
  assert.equal([...game.world.query('wordBurn')].length,0);
});


test('recent cast records a miss after switching from a successful pierce without changing hit history',()=>{
  const game=new WordBattle();advance(game,.8);
  assert.equal(game.choose('pierce'),true);advance(game,.75);
  assert.deepEqual(game.lastCast,{word:'pierce',count:2});
  assert.equal(game.enemies.length,1);
  const survivor=game.enemies[0], hp=survivor.hp;
  assert.equal(game.select('slash'),true);
  assert.deepEqual(game.lastCast,{word:'pierce',count:2});
  for(let i=0;i<21;i++)game.update(.05,{x:-1,y:0});
  assert.equal(game.effect.word,'slash');
  assert.deepEqual(game.lastCast,{word:'slash',count:0});
  assert.deepEqual(game.lastHit,{word:'pierce',count:2});
  assert.equal(survivor.hp,hp);
  assert.equal(game.status,'playing');
});
test('failed burn attachment is a cast result and does not replace hit history or refresh the status',()=>{
  const game=new WordBattle();advance(game,.8);game.choose('burn');game.cast();
  const target=game.enemies[0],status=game.burnOf(target);
  assert.deepEqual(game.lastCast,{word:'burn',count:1});
  game.cast();
  assert.deepEqual(game.lastCast,{word:'burn',count:0});
  assert.deepEqual(game.lastHit,{word:'burn',count:1});
  assert.equal(game.burnOf(target),status);
  assert.equal(status.remainingTicks,3);
});

test('火牆 blocks swept enemy entry from either side, not outside its ends',()=>{
  const wall={x:100,y:100,angle:0};
  const enemy={x:130,y:100,radius:8};
  assert.ok(Math.abs(wallMoveFraction(wall,enemy,-30,0)-.6)<1e-6);
  assert.ok(Math.abs(wallMoveFraction(wall,{...enemy,x:70},30,0)-.6)<1e-6);
  assert.equal(wallMoveFraction(wall,{...enemy,y:145},-30,0),1);
  assert.equal(wallMoveFraction(wall,{...enemy,x:100},-30,0),1);
  assert.equal(wallMoveFraction(wall,{...enemy,x:112},-1,0),0);
  assert.equal(wallMoveFraction(wall,{...enemy,x:112},1,0),1);
  assert.ok(Math.abs(wallMoveFraction({...wall,angle:Math.PI/2},{...enemy,x:100,y:130},0,-30)-.6)<1e-6);
});

test('火＋牆 unlock costs focus, stops real ECS movement, damages on ticks and expires after switching',()=>{
  const baseline=new WordBattle();advance(baseline,.8);baseline.choose('slash');
  assert.equal(baseline.select('firewall'),false);assert.equal(baseline.wall,undefined);
  const game=new WordBattle();assert.equal(game.select('firewall'),false);advance(game,.8);
  assert.equal(game.choose('firewall'),true);
  const target=game.enemies[0],side=game.enemies[2];
  target.hp=target.maxHp=10;side.x=game.player.x+52;side.y=game.player.y+60;
  game.cast();
  const wall=game.wall;assert.ok(wall);
  assert.equal(game.lastCast.placed,true);assert.equal(target.hp,10);
  advance(game,.2);
  // At the moment of placement the enemy starts 52 units away; it needs 8 units to touch.
  assert.ok(target.x>wall.x+12);
  advance(game,.65);
  assert.ok(wallTouches(wall,target));
  const x=target.x,hp=target.hp,sideX=side.x;
  assert.equal(game.select('pierce'),true);assert.equal(game.wall,wall);
  advance(game,.4);
  assert.ok(Math.abs(target.x-x)<1e-5);assert.ok(target.hp<hp);
  assert.ok(side.x<sideX);assert.equal(side.hp,2);
  const px=game.player.x;game.update(.05,{x:1,y:0});assert.ok(game.player.x>px);
  // Prevent an unrelated automatic cast in this isolated timing check.
  game.combat.cooldown=100;
  advance(game,.8);assert.equal(game.wall,undefined);
  const blockedX=target.x;advance(game,.2);assert.ok(target.x<blockedX);
});

test('firewall focus leaves the original attacks at base damage and player can cross the barrier',()=>{
  const game=new WordBattle();advance(game,.8);game.choose('firewall');game.cast();
  const wall=game.wall;
  for(let i=0;i<12;i++)game.update(.05,{x:1,y:0});
  assert.equal(game.wall,wall);assert.ok(game.player.x>wall.x+4);
  assert.equal(game.select('slash'),true);
  const target=game.enemies[0];target.x=game.player.x+20;target.y=game.player.y;
  target.hp=target.maxHp=5;game.cast();
  assert.equal(target.hp,4);
});


test('firewall permits tangential and diagonal sliding on both faces, including rotation',()=>{
  for(const angle of [0,Math.PI/4,Math.PI/2]){
    const c=Math.cos(angle),s=Math.sin(angle),wall={x:137,y:110,angle};
    for(const side of [-1,1]){
      const enemy={x:wall.x+side*12*c,y:wall.y+side*12*s,radius:8};
      const tangent={x:-s*5,y:c*5};
      assert.equal(wallMoveFraction(wall,enemy,tangent.x,tangent.y),1);
      const movement=wallSlide(wall,enemy,-side*3*c+tangent.x,-side*3*s+tangent.y);
      assert.ok(Math.abs(movement.x-tangent.x)<1e-6);
      assert.ok(Math.abs(movement.y-tangent.y)<1e-6);
      const blocked=wallSlide(wall,enemy,-side*c,-side*s);
      assert.ok(Math.hypot(blocked.x,blocked.y)<1e-6);
    }
  }
});

test('real ECS pursuit is blocked head-on, slides along the face and resumes around its end',()=>{
  function setup(withWall){
    const game=new WordBattle();advance(game,.8);game.choose('firewall');
    const enemy=game.enemies[0];
    enemy.hp=enemy.maxHp=100;enemy.speed=80;
    // Isolate the contact geometry from unrelated attackers and automatic casts.
    for(const other of game.enemies.slice(1))other.hp=0;
    game.removeDead();game.cast();game.select('slash');game.combat.cooldown=100;
    if(!withWall)game.world.removeComponent(game.playerId,'wordWall');
    return {game,enemy};
  }
  const blocked=setup(true),free=setup(false),wall=blocked.game.wall;
  const step=(count,input={x:0,y:0})=>{
    for(let i=0;i<count;i++)for(const {game} of [blocked,free])game.update(.05,input);
  };
  assert.deepEqual([blocked.enemy.x,blocked.enemy.y],[free.enemy.x,free.enemy.y]);
  step(3);
  assert.ok(Math.abs(blocked.enemy.x-(wall.x+12))<1e-5);
  assert.ok(free.enemy.x<blocked.enemy.x-2);
  assert.equal(blocked.game.player.x,free.game.player.x);
  const contactY=blocked.enemy.y;
  step(5,{x:0,y:-1});
  assert.ok(blocked.enemy.y<contactY-2,'enemy must advance along wall');
  assert.ok(Math.abs(blocked.enemy.x-(wall.x+12))<1e-5,'normal motion remains blocked');
  assert.ok(Math.hypot(blocked.enemy.x-blocked.game.player.x,blocked.enemy.y-blocked.game.player.y)>
    Math.hypot(free.enemy.x-free.game.player.x,free.enemy.y-free.game.player.y),'wall buys separation under the same input');
  step(23,{x:0,y:-1});
  assert.equal(blocked.game.wall,wall,'must bypass before expiry');
  assert.ok(blocked.enemy.y<wall.y-44,'enemy must pass the wall end');
  assert.ok(blocked.enemy.x<wall.x+12-1,'enemy must resume inward pursuit before expiry');
  assert.equal(blocked.game.player.y,free.game.player.y);
});


test('冰＋封 progressively controls the same single ECS enemy, expires and leaves player and other pursuers mobile',()=>{
  const game=new WordBattle();advance(game,.8);
  assert.equal(game.choose('seal'),false);
  assert.equal(game.choose('ice'),true);
  assert.equal(game.select('seal'),false);
  assert.equal(game.select('firewall'),false);
  const [target,other,side]=game.enemies;
  game.cast();
  assert.deepEqual(game.lastCast,{word:'ice',count:1});
  assert.equal(game.coldOf(target).stage,'ice');
  assert.equal(game.coldOf(other),undefined);assert.equal(game.coldOf(side),undefined);
  assert.equal(target.hp,2);
  const initial=target.x,otherInitial=other.x;
  advance(game,.4);
  assert.ok(Math.abs(initial-target.x-1.4)<1e-6);
  assert.ok(Math.abs(otherInitial-other.x-4)<1e-6);
  const timer=game.coldOf(target).remaining;
  game.cast(); // deliberate early attempt cannot refresh or target a second enemy
  assert.deepEqual(game.lastCast,{word:'ice',count:0});
  assert.equal(game.coldOf(target).remaining,timer);
  assert.equal(game.select('seal'),true);
  const cooldown=game.combat.cooldown;
  advance(game,cooldown);
  assert.equal(game.coldOf(target).stage,'seal');
  assert.deepEqual(game.lastCast,{word:'seal',count:1});
  const frozen={x:target.x,y:target.y},moving=other.x,py=game.player.y;
  for(let i=0;i<6;i++)game.update(.05,{x:0,y:-1});
  assert.deepEqual({x:target.x,y:target.y},frozen);
  assert.ok(other.x<moving);assert.ok(game.player.y<py);
  assert.equal(game.select('slash'),true);
  advance(game,.7);
  assert.equal(game.coldOf(target),undefined);
  advance(game,.1);
  assert.ok(Math.hypot(target.x-frozen.x,target.y-frozen.y)>.5);
  assert.equal(target.speed,10);
  assert.equal(target.hp,2);
});

test('cold cannot be used by other focuses or seal an unchilled or out-of-range enemy',()=>{
  const baseline=new WordBattle();advance(baseline,.8);baseline.choose('slash');
  assert.equal(baseline.select('ice'),false);assert.equal(baseline.select('seal'),false);
  const game=new WordBattle();advance(game,.8);game.choose('ice');
  const [target,other]=game.enemies;game.cast();assert.equal(game.select('seal'),true);
  target.x=game.player.x+100;target.y=game.player.y;
  other.x=game.player.x+20;other.y=game.player.y;
  assert.equal(game.sealInRange(),false);
  game.cast();assert.deepEqual(game.lastCast,{word:'seal',count:0,reason:'range'});
  assert.equal(game.coldOf(target).stage,'ice');assert.equal(game.coldOf(other),undefined);
  target.hp=0;game.removeDead();
  assert.equal(game.coldOf(target),undefined);
  game.cast();assert.deepEqual(game.lastCast,{word:'seal',count:0});
  assert.equal(game.coldOf(other),undefined);
  game.select('slash');game.cast();assert.equal(other.hp,1);
});

test('seal is only selectable when the shared cadence fits inside the chill window',()=>{
  for(const step of [.05,1/60]){
    const start=()=>{
      const game=new WordBattle();
      for(let i=0;i<Math.ceil(1/step)&&game.status==='playing';i++)game.update(step);
      assert.equal(game.choose('ice'),true);
      for(let i=0;i<Math.ceil(1/step)&&!game.enemies.some(e=>game.coldOf(e));i++)game.update(step);
      assert.equal(game.lastCast?.count,1);
      return game;
    };
    const elapse=(game,seconds)=>{
      const end=game.time+seconds;
      while(game.time<end-1e-9)game.update(Math.min(step,end-game.time));
    };
    const early=start();
    elapse(early,1.72);
    assert.equal(early.select('seal'),true);
    elapse(early,.25);
    assert.deepEqual(early.lastCast,{word:'seal',count:1});

    const late=start();
    elapse(late,1.85);
    assert.equal(late.coldOf(late.enemies[0]).stage,'ice');
    assert.equal(late.canSelect('seal'),false);
    assert.equal(late.select('seal'),false);
    assert.equal(late.combat.word,'ice');
    assert.equal(late.combat.cooldown>.6,true);
    elapse(late,.95);
    assert.equal(late.lastCast.word,'ice');
    assert.equal(late.canSelect('seal'),true);
  }
});


test('seal preselection is independent of range, but actual cast distinguishes distance and retains the iced target',()=>{
  function setup(){
    const game=new WordBattle();advance(game,.8);assert.equal(game.choose('ice'),true);
    // Walk away during the initial cooldown, then let ice attach.
    for(let i=0;i<9;i++)game.update(.05,{x:-1,y:0});
    advance(game,.25);
    const target=game.sealTarget();assert.ok(target);
    // Cross the range early enough that stopping lets the same enemy approach again.
    for(let i=0;i<30&&game.sealInRange();i++)game.update(1/60,{x:-1,y:0});
    assert.equal(game.sealInRange(),false);
    assert.ok(game.combat.cooldown>.4);
    assert.equal(game.canSelect('seal'),true);
    assert.equal(game.select('seal'),true);
    return {game,target,other:game.enemies[1]};
  }
  for(const retreat of [false,true]){
    const {game,target,other}=setup();
    const cooldown=game.combat.cooldown;
    const before=game.player.x;
    for(let i=0;i<Math.ceil((cooldown+1e-8)/.05);i++)game.update(.05,{x:retreat?-1:0,y:0});
    assert.equal(game.lastCast.word,'seal');
    assert.equal(game.coldOf(other),undefined);
    if(retreat){
      assert.deepEqual(game.lastCast,{word:'seal',count:0,reason:'range'});
      assert.equal(game.coldOf(target).stage,'ice');
      assert.equal(game.lastHit.word,'ice');assert.ok(game.player.x<before);
    }else{
      assert.deepEqual(game.lastCast,{word:'seal',count:1});
      assert.equal(game.coldOf(target).stage,'seal');assert.equal(game.player.x,before);
    }
  }
});


test('optional escape: identical start and movement separate walking from ice and seal',()=>{
  for(const dt of [.05,1/60]){
    const run=plan=>{
      const game=new WordBattle({mode:'escape'});
      assert.equal(game.player.hp,1);
      assert.equal(game.canSelect('seal'),false);
      assert.equal(game.canSelect('pierce'),false);
      assert.equal(game.canSelect('burn'),false);
      assert.equal(game.canSelect('firewall'),false);
      const [wolf,shade]=game.enemies;
      const start=[game.player.x,wolf.x,shade.x];
      if(plan==='walk')assert.equal(game.select('slash'),true);
      while(game.ready>1e-9)game.update(dt,{x:1,y:0});
      assert.deepEqual([game.player.x,wolf.x,shade.x],start);
      assert.equal(game.time,0);
      let sealed=false,expired=false;
      for(let i=0;i<400&&game.status==='playing';i++){
        if(plan==='seal'&&game.time>=.35&&game.canSelect('seal'))
          assert.equal(game.select('seal'),true);
        const before=wolf.x,other=shade.x;
        const wasSealed=game.coldOf(wolf)?.stage==='seal';
        game.update(dt,{x:plan==='stand'?0:1,y:0});
        assert.equal(game.coldOf(shade),undefined);
        if(wasSealed&&game.coldOf(wolf)?.stage==='seal'){
          assert.equal(wolf.x,before);
          assert.notEqual(shade.x,other);
          sealed=true;
        }
        if(wasSealed&&!game.coldOf(wolf))expired=true;
      }
      const endTime=game.time;
      game.update(dt,{x:1,y:0});assert.equal(game.time,endTime);
      return {game,wolf,shade,sealed,expired,gap:Math.hypot(game.player.x-wolf.x,game.player.y-wolf.y)};
    };
    const stand=run('stand'),walk=run('walk'),ice=run('ice'),seal=run('seal');
    assert.equal(stand.game.status,'dead');assert.equal(walk.game.status,'dead');
    assert.equal(ice.game.status,'victory');assert.equal(seal.game.status,'victory');
    assert.equal(seal.game.player.hp,1);assert.equal(seal.game.kills,0);
    assert.equal(seal.game.time,ice.game.time);
    assert.equal(seal.game.player.x,ice.game.player.x);
    assert.equal(seal.shade.x,ice.shade.x);
    assert.equal(seal.sealed,true);assert.equal(seal.expired,true);
    assert.ok(seal.gap>ice.gap+20);
  }
});

test('escape fixture does not alter ordinary wave start or selection',()=>{
  const game=new WordBattle();
  assert.equal(game.escape,null);
  assert.equal(game.player.hp,6);assert.equal(game.enemies.length,2);
  assert.equal(game.canSelect('ice'),false);
  advance(game,.8);assert.equal(game.status,'upgrade');
  assert.equal(game.choose('slash'),true);assert.equal(game.wave,2);
});

test('lure redirects one enemy at full speed instead of blocking or slowing pursuit',()=>{
  for(const dt of [.05,1/60]){
    const setup=()=>{
      const game=new WordBattle();advance(game,.8);
      assert.equal(game.choose('lure'),true);
      return game;
    };
    const control=setup(),redirect=setup();
    const [a,b]=control.enemies,[u,v]=redirect.enemies;
    redirect.cast();assert.deepEqual(redirect.lastCast,{word:'lure',count:1});
    assert.equal(redirect.lure.targetId,u.ecsEntityId);
    const point={x:redirect.lure.x,y:redirect.lure.y};
    const start={x:u.x,y:u.y},hp=u.hp;
    for(const game of [control,redirect]){assert.equal(game.select('slash'),true);game.combat.cooldown=10;}
    for(let i=0;i<Math.round(.5/dt);i++)for(const game of [control,redirect])game.update(dt,{x:-1,y:0});
    assert.equal(redirect.player.x,control.player.x);
    assert.deepEqual([b.x,b.y],[v.x,v.y]);
    assert.ok(Math.abs(Math.hypot(u.x-start.x,u.y-start.y)-5)<.01);
    assert.ok(Math.hypot(u.x-point.x,u.y-point.y)<Math.hypot(a.x-point.x,a.y-point.y));
    assert.ok(a.x<start.x&&u.x>start.x);
    assert.equal(u.hp,hp);assert.equal(u.speed,a.speed);
    assert.equal(redirect.coldOf(u),undefined);assert.equal(redirect.wall,undefined);
    for(let i=0;i<Math.ceil(2/dt)&&redirect.lure;i++)redirect.update(dt);
    assert.equal(redirect.lure,undefined);
    const before=Math.hypot(u.x-redirect.player.x,u.y-redirect.player.y);
    redirect.update(dt);
    assert.ok(Math.hypot(u.x-redirect.player.x,u.y-redirect.player.y)<before);
  }
});
test('lure is opt-in, uses cast-time range and clears with the targeted enemy',()=>{
  const ordinary=new WordBattle();advance(ordinary,.8);ordinary.choose('slash');
  assert.equal(ordinary.select('lure'),false);
  const escape=new WordBattle({mode:'escape'});assert.equal(escape.select('lure'),false);
  const game=new WordBattle();advance(game,.8);game.choose('lure');
  for(const e of game.enemies){e.x=game.player.x+110;e.y=game.player.y;}
  game.cast();assert.deepEqual(game.lastCast,{word:'lure',count:0});assert.equal(game.lure,undefined);
  const target=game.enemies[0];target.x=game.player.x+50;
  game.cast();assert.equal(game.lure.targetId,target.ecsEntityId);
  target.hp=0;game.removeDead();assert.equal(game.lure,undefined);
});

test('返 travels before damaging, hits once per leg, and changing the catch position changes the victims',()=>{
  for(const dt of [.05,1/60]){
    const run=move=>{
      const game=new WordBattle();advance(game,.8);assert.equal(game.choose('return'),true);
      const [near,far,side]=game.enemies;
      for(const [e,x,y] of [[near,145,110],[far,195,110],[side,165,138]]){
        e.x=x;e.y=y;e.speed=0;e.hp=e.maxHp=5;
      }
      game.cast();
      assert.deepEqual([near.hp,far.hp,side.hp],[5,5,5]);
      const blade=game.returnBlade;
      assert.equal(blade.phase,'out');
      assert.equal(game.select('slash'),true);game.combat.cooldown=10;
      for(let i=0;i<Math.round(.2/dt);i++)game.update(dt,{x:0,y:move?1:0});
      assert.deepEqual([near.hp,far.hp,side.hp],[5,5,5]);
      for(let i=0;i<Math.round(.6/dt);i++)game.update(dt,{x:0,y:move?1:0});
      assert.equal(blade.phase,'back');assert.equal(blade.outHits,2);
      assert.deepEqual([near.hp,far.hp,side.hp],[4,4,5]);
      for(let i=0;i<Math.ceil(2/dt)&&game.returnBlade;i++)game.update(dt);
      assert.equal(game.returnBlade,undefined);assert.equal(blade.cast.caught,true);
      assert.equal(game.combat.word,'slash');
      return {near:near.hp,far:far.hp,side:side.hp,blade};
    };
    const still=run(false),moving=run(true);
    assert.deepEqual([still.near,still.far,still.side],[3,3,5]);
    assert.equal(still.blade.backHits,2);
    assert.equal(moving.side,4);assert.equal(moving.near,4);
    assert.ok(moving.blade.backHits>=1);
  }
});
test('返 swept capsule excludes side targets, respects arena edge and only unlocks in its own focus',()=>{
  assert.equal(returnSegmentHits({x:0,y:0},{x:20,y:0},{x:10,y:10}),true);
  assert.equal(returnSegmentHits({x:0,y:0},{x:20,y:0},{x:10,y:10.01}),false);
  assert.equal(returnSegmentHits({x:0,y:0},{x:20,y:0},{x:31,y:0}),false);
  const ordinary=new WordBattle();advance(ordinary,.8);ordinary.choose('slash');
  assert.equal(ordinary.select('return'),false);
  assert.equal(new WordBattle({mode:'escape'}).select('return'),false);
  const game=new WordBattle();advance(game,.8);game.choose('return');
  game.player.x=300;game.player.y=110;
  for(const e of game.enemies){e.x=308;e.y=110;e.speed=0;e.hp=5;}
  game.cast();const blade=game.returnBlade;
  assert.equal(blade.end.x,308);
  game.cast();assert.equal(game.returnBlade,blade);
  // Isolate this blade's lifetime from the next automatic cast.
  assert.equal(game.select('slash'),true);game.combat.cooldown=10;
  advance(game,.2);assert.equal(game.returnBlade,undefined);
});


test('optional 返 trial starts identically, launches once, and compares actual side hits',()=>{
  for(const dt of [.05,1/60]){
    const run=move=>{
      const game=new WordBattle({mode:'return-trial'});
      assert.equal(game.canSelect('slash'),false);
      assert.equal(game.canSelect('return'),true);
      const start=game.enemies.map(e=>[e.x,e.y,e.hp,e.speed]);
      while(game.ready>1e-9)game.update(dt,{x:0,y:1});
      assert.deepEqual([game.player.x,game.player.y],[105,110]);
      assert.deepEqual(game.enemies.map(e=>[e.x,e.y,e.hp,e.speed]),start);
      assert.equal(game.returnBlade.phase,'out');
      assert.equal(game.returnTrial.shot.outHits,0);
      for(let i=0;i<Math.round(.8/dt);i++)game.update(dt,{x:0,y:move?1:0});
      for(let i=0;i<Math.ceil(3/dt)&&game.status==='playing';i++)game.update(dt);
      assert.equal(game.status,'victory');
      assert.equal(game.returnBlade,undefined);
      assert.equal(game.returnTrial.shot.cast.caught,true);
      const time=game.time;game.update(dt,{x:1,y:0});assert.equal(game.time,time);
      assert.equal(game.player.hp,6);
      return [game.returnTrial.shot.outHits,game.returnTrial.shot.backHits,5-game.returnTrial.side.hp];
    };
    assert.deepEqual(run(false),[2,2,0]);
    const moved=run(true);assert.equal(moved[0],2);assert.equal(moved[2],1);
  }
  assert.equal(new WordBattle().returnTrial,null);
  assert.equal(new WordBattle({mode:'escape'}).returnTrial,null);
});

test('mirrored 返 trial rewards the actual side, not a fixed down input',()=>{
  for(const dt of [.05,1/60])for(const mode of ['return-trial','return-trial-upper'])for(const y of [-1,0,1])for(const delay of [0,.05,.1]){
    const game=new WordBattle({mode});
    while(game.ready>1e-9)game.update(dt,{x:0,y});
    assert.deepEqual([game.player.x,game.player.y],[105,110]);
    assert.equal(game.returnTrial.side.y,110+(mode==='return-trial-upper'?-28:28));
    for(let i=0;i<Math.ceil(4/dt)&&game.status==='playing';i++)game.update(dt,{x:0,y:i*dt>=delay?y:0});
    assert.equal(game.status,'victory');
    assert.equal(game.returnBlade,undefined);
    assert.equal(game.returnTrial.shot.cast.caught,true);
    assert.equal(game.returnTrial.shot.outHits,2);
    assert.equal(5-game.returnTrial.side.hp,Number(mode==='return-trial-upper'?y===-1:y===1));
  }
});


test('optional firewall/pierce comparison uses the same elapsed time and isolates geometry from damage',()=>{
  for(const dt of [.05,1/60,1/120])for(const mirror of [1,-1]){
    const run=(withWall,collisionOnly=false)=>{
      const game=new WordBattle({mode:withWall?'wall-pierce':'wall-pierce-control'});
      if(mirror<0)for(const e of game.enemies)e.y=220-e.y;
      const initial=game.enemies.map(e=>[e.x,e.y,e.hp,e.speed]);
      assert.equal(game.select('slash'),false);
      // This test-only control keeps the real collision and lifetime, undoing only wall HP loss.
      if(collisionOnly){
        const updateWall=game.updateWall;
        game.updateWall=function(dt){
          const hp=this.enemies.map(e=>e.hp);
          updateWall.call(this,dt);
          assert.equal(this.enemies.length,hp.length);
          this.enemies.forEach((e,i)=>e.hp=hp[i]);
        };
      }
      while(game.ready>1e-9)game.update(dt,{x:1,y:1});
      assert.deepEqual(game.enemies.map(e=>[e.x,e.y,e.hp,e.speed]),initial);
      assert.equal(Boolean(game.wall),withWall);
      assert.equal(game.combat.word,'pierce');
      assert.equal(game.combat.cooldown,2.6);
      for(let i=0;i<Math.ceil(4/dt)&&game.status==='playing';i++)game.update(dt,{x:1,y:1});
      assert.equal(game.status,'victory');
      assert.equal(game.lastCast.word,'pierce');
      assert.equal(game.lastCast.count,withWall?3:2);
      assert.equal(game.wallTrial.hits,game.lastCast.count);
      assert.equal(game.enemies.length,3);
      assert.deepEqual([game.player.x,game.player.y,game.player.hp],[105,110,6]);
      assert.equal(game.wall,undefined);
      assert.ok(game.wallTrial.pierceAt>=2.6-1e-9&&game.wallTrial.pierceAt<=2.6+dt+1e-9);
      if(withWall){
        assert.ok(Math.abs(game.wallTrial.wallExpiredAt-2)<1e-9);
        assert.ok(game.wallTrial.pierceAt-game.wallTrial.wallExpiredAt>=.6-1e-9);
      }else assert.equal(game.wallTrial.wallExpiredAt,null);
      assert.equal(game.wallTrial.wallDamage,withWall&&!collisionOnly?3:0);
      const time=game.time, hp=game.enemies.map(e=>e.hp);
      game.update(dt,{x:1,y:0});
      assert.equal(game.time,time);assert.deepEqual(game.enemies.map(e=>e.hp),hp);
      return {initial,time,positions:game.enemies.map(e=>[e.x,e.y])};
    };
    const control=run(false),wall=run(true),collision=run(true,true);
    assert.deepEqual(control.initial,wall.initial);
    assert.equal(control.time,wall.time);
    assert.deepEqual(collision.positions,wall.positions);
    assert.notDeepEqual(control.positions,wall.positions);
  }
  for(const mode of ['classic','escape','return-trial','return-trial-upper'])
    assert.equal(new WordBattle({mode}).wallTrial,null);
});

test('optional manual wall comparison queues pierce without bypassing cooldown or freezing pursuit',()=>{
  for(const dt of [.05,1/60,1/120])for(const mode of ['wall-pierce','wall-pierce-control']){
    const run=delay=>{
      const g=new WordBattle({mode,manualWall:true});
      assert.equal(g.select('pierce'),false);
      while(g.ready>1e-9)g.update(dt);
      assert.equal(g.select('slash'),false);
      while(g.time<delay-1e-9)g.update(dt);
      assert.equal(g.status,'playing');
      assert.equal(g.wallTrial.hits,null);
      if(delay>=5)assert.equal(g.combat.cooldown,0);
      assert.equal(g.select('pierce'),true);
      assert.equal(g.select('pierce'),false);
      for(let i=0;i<Math.ceil(4/dt)&&g.status==='playing';i++)g.update(dt);
      assert.equal(g.status,'victory');
      assert.equal(g.lastCast.word,'pierce');
      assert.ok(g.wallTrial.pierceAt>=Math.max(2.6,delay)-1e-9);
      assert.equal(g.wall,undefined);
      assert.deepEqual([g.player.x,g.player.y,g.player.hp],[105,110,6]);
      return g.wallTrial.hits;
    };
    assert.equal(run(.2),mode==='wall-pierce'?3:2);
    assert.equal(run(5),3);
  }
});

test('classic wall focus: direct pierce clears wave two sooner, while wall plus the same diagonal movement can protect health in wave three',()=>{
  for(const dt of [.05,1/60,1/120]){
    const start=()=>{
      const game=new WordBattle();
      for(let i=0;i<Math.ceil(2/dt)&&game.status==='playing';i++)game.update(dt);
      assert.equal(game.status,'upgrade');
      assert.equal(game.choose('firewall'),true);
      return game;
    };
    const waveTwo=withWall=>{
      const game=start();
      if(!withWall)assert.equal(game.select('pierce'),true);
      let queued=!withWall,elapsed=0;
      while(game.wave===2&&game.status==='playing'&&elapsed<15){
        if(!queued&&game.wall){assert.equal(game.select('pierce'),true);queued=true;}
        game.update(dt);elapsed+=dt;
      }
      assert.equal(game.wave,3);assert.equal(game.player.hp,6);
      return {game,elapsed};
    };
    assert.ok(waveTwo(false).elapsed<waveTwo(true).elapsed);
    const third=(withWall,duration)=>{
      const {game}=waveTwo(false);
      assert.equal(game.select(withWall?'firewall':'pierce'),true);
      let elapsed=0,wallAt=null,queued=!withWall;
      while(game.status==='playing'&&elapsed<25){
        if(!queued&&wallAt!==null&&elapsed-wallAt>=.15-1e-9){
          assert.equal(game.select('pierce'),true);queued=true;
        }
        game.update(dt,elapsed<duration-1e-9?{x:-1,y:1}:{x:0,y:0});elapsed+=dt;
        if(game.wall&&wallAt===null)wallAt=elapsed;
      }
      if(withWall)assert.ok(queued);
      return game;
    };
    // A small variation in release time preserves this specific strategy advantage.
    // This comparison includes wall damage; it does not isolate physical blocking.
    for(const duration of [1.4,1.5,1.6]){
      const direct=third(false,duration),wall=third(true,duration);
      assert.equal(wall.status,'victory');
      assert.ok(wall.player.hp>direct.player.hp);
      if(duration===1.5){
        assert.equal(direct.status,'victory');
        assert.deepEqual([direct.player.hp,wall.player.hp],[1,5]);
      }
    }
  }
});


test('damage-free firewall buys time to reach a movement marker only when it separates the pursuer',()=>{
  function run(dt,dx,blocking){
    const game=new WordBattle();
    for(const e of game.enemies)game.world.destroyEntity(e.ecsEntityId);
    game.enemies=[];
    game.spawn(dx,0,'wolf',9,110);
    const enemy=game.enemies[0];
    Object.assign(game.combat,{focus:'firewall',word:'firewall',cooldown:0});
    game.cast();
    const cast=game.lastCast;
    assert.equal(cast.word,'firewall');
    assert.deepEqual([game.wall.x,game.wall.y,game.wall.remaining,game.combat.cooldown],[137,110,2,2.6]);

    // Both groups retain the actual wall lifetime/tick schedule. Restore HP
    // and hit feedback after each wall update; 9 HP makes a tick nonlethal.
    const updateWall=game.updateWall;
    game.updateWall=function(step){
      const {hp,hit}=enemy;
      updateWall.call(this,step);
      assert.ok(enemy.hp>0);
      enemy.hp=hp;enemy.hit=hit;
    };
    if(!blocking){
      // Only movement ignores the wall in this control. The real movement
      // implementation, contact damage, cooldown and wall ticks are shared.
      const move=game.moveEnemyToward;
      game.moveEnemyToward=function(...args){
        Object.defineProperty(this,'wall',{configurable:true,value:undefined});
        try{move.apply(this,args);}finally{delete this.wall;}
      };
    }

    const markerStep=Math.round(.6/dt);
    let firstHit=null,markerHp=null,expiry=null;
    for(let step=1;step<=Math.round(2.4/dt);step++){
      const hadWall=Boolean(game.wall);
      game.update(dt,{x:0,y:step<=markerStep?1:0});
      if(game.player.hp<6&&firstHit===null)firstHit=step;
      if(hadWall&&!game.wall)expiry=step;
      if(step===markerStep){
        markerHp=game.player.hp;
        assert.ok(Math.abs(game.player.y-155)<1e-8);
      }
      assert.equal(enemy.hp,9);
      assert.equal(game.enemies.length,1);
      assert.equal(game.kills,0);
      assert.equal(game.lastCast,cast,'no second cast during the measurement');
      assert.ok(Math.abs(game.combat.cooldown-(2.6-step*dt))<1e-8);
      assert.equal(game.status,'playing');
    }
    assert.equal(expiry,Math.round(2/dt));
    assert.equal(game.player.x,105);
    assert.ok(Math.abs(game.player.y-155)<1e-8);
    return {firstHit,markerHp,expiry};
  }
  for(const dt of [.05,1/60,1/120]){
    for(const dx of [54,55,56]){
      const blocked=run(dt,dx,true),free=run(dt,dx,false);
      assert.equal(blocked.markerHp,6);
      assert.equal(free.markerHp,5);
      assert.notEqual(blocked.firstHit,null,'the marker is not a permanently safe zone');
      assert.notEqual(free.firstHit,null);
      assert.ok(free.firstHit*dt<.6);
      assert.ok(blocked.firstHit*dt>.6);
      assert.equal(blocked.expiry,free.expiry);
      if(dx===55&&dt===1/60){
        assert.ok(Math.abs(free.firstHit*dt-.50)<=dt+1e-9);
        assert.ok(Math.abs(blocked.firstHit*dt-2.15)<=dt+1e-9);
      }
    }
    // Negative control: enemy starts on the player's side of the wall.
    const blocked=run(dt,20,true),free=run(dt,20,false);
    assert.equal(blocked.markerHp,5);
    assert.deepEqual(blocked,free);
  }
});

test('burn focus: clearing an off-axis nearest target opens pierce, but aligned weak targets favor immediate pierce',()=>{
  function fixture(aligned,word){
    const game=new WordBattle();
    for(const e of game.enemies)game.world.destroyEntity(e.ecsEntityId);
    game.enemies=[];
    game.wave=3;
    Object.assign(game.combat,{focus:'burn',word,cooldown:0});
    // Stationary, out of contact range: isolate auto-aim and shared cooldown.
    game.spawn(36,aligned?0:-25,'wolf',aligned?1:6,0);
    game.spawn(59,0,'shade',1,0);
    game.spawn(85,0,'wolf',1,0);
    return game;
  }
  for(const hz of [20,60,120]){
    const dt=1/hz;
    for(const aligned of [false,true]){
      const game=fixture(aligned,'burn'),direct=fixture(aligned,'pierce');
      const [a,b,c]=game.enemies;
      game.update(dt);direct.update(dt);
      assert.deepEqual(game.lastCast,{word:'burn',count:1});
      assert.deepEqual(direct.lastCast,{word:'pierce',count:aligned?3:1});
      assert.equal(game.burnOf(a).remainingTicks,3);
      const castAt=game.time,cooldown=game.combat.cooldown;
      assert.equal(game.select('pierce'),true);
      assert.equal(game.combat.cooldown,cooldown);
      let deathAt=null;
      for(let step=0;step<Math.ceil(1.6/dt)&&game.status==='playing';step++){
        game.update(dt);direct.update(dt);
        if(a.hp===0&&deathAt===null)deathAt=game.time-castAt;
        if(game.lastCast.word==='burn'){
          assert.equal(b.hp,1);assert.equal(c.hp,1);
        }
      }
      assert.ok(Math.abs(deathAt-(aligned?.4:1.2))<=dt+1e-8);
      assert.ok(game.time-castAt>=1.45-1e-8&&game.time-castAt<=1.45+dt+1e-8);
      assert.deepEqual(game.lastCast,{word:'pierce',count:2});
      assert.equal(game.status,'victory');
      assert.equal(game.player.hp,6);
      assert.equal(game.burnOf(a),undefined);
      assert.equal(direct.status,aligned?'victory':'playing');
      if(!aligned)assert.equal(direct.enemies.length,3);
      else assert.ok(direct.time<game.time);
    }
  }
});

test('burn focus: cross target HP with alignment before comparing full clear times',()=>{
  function run(dt,dy,firstHp,useBurn){
    const game=new WordBattle();
    for(const e of game.enemies)game.world.destroyEntity(e.ecsEntityId);
    game.enemies=[];
    game.wave=3;
    Object.assign(game.combat,{focus:'burn',word:useBurn?'burn':'pierce',cooldown:0});
    // Same stationary, harmless fixture; independently vary only A's HP and y.
    game.spawn(36,dy,'wolf',firstHp,0);
    game.spawn(59,0,'shade',1,0);
    game.spawn(85,0,'wolf',1,0);
    game.update(dt);
    assert.deepEqual(game.lastCast,{word:useBurn?'burn':'pierce',count:useBurn||dy!==0?1:3});
    if(useBurn){
      const remaining=game.combat.cooldown;
      assert.equal(game.select('pierce'),true);
      assert.equal(game.combat.cooldown,remaining);
    }
    // Compare full clear, not just the first cast or the combo's shorter window.
    for(let i=0;i<Math.ceil(10/dt)&&game.status==='playing';i++)game.update(dt);
    assert.equal(game.status,'victory');
    assert.equal(game.kills,3);
    assert.equal(game.player.hp,6);
    return game.time;
  }
  for(const hz of [20,60,120])for(const dy of [-25,0])for(const firstHp of [1,6]){
    const dt=1/hz;
    const direct=run(dt,dy,firstHp,false),combo=run(dt,dy,firstHp,true);
    // In this fixture, a one-hit nearest target favors immediate pierce
    // even off-axis. A six-HP target favors burn first even when aligned.
    // Neither position alone nor this fixture establishes a universal combo.
    assert.ok(firstHp===1?direct<combo:combo<direct,
      `hz=${hz}, dy=${dy}, hp=${firstHp}: direct=${direct}, combo=${combo}`);
  }
});

test('optional pierce preview shares cast geometry and damage without changing combat',()=>{
  for(const focus of ['burn','pierce']){
    const game=new WordBattle();advance(game,.8);assert.equal(game.choose(focus),true);
    for(const e of game.enemies)game.world.destroyEntity(e.ecsEntityId);
    game.enemies=[];
    assert.equal(game.piercePreview(),null);
    game.spawn(36,-25,'wolf',6,0);
    game.spawn(59,0,'shade',2,0);
    game.spawn(85,0,'wolf',2,0);
    const [a,b,c]=game.enemies;
    const damage=focus==='pierce'?2:1;
    const before=JSON.stringify({combat:game.combat,player:game.player,enemies:game.enemies,cast:game.lastCast});
    assert.deepEqual(game.piercePreview(),{type:'wolf',hp:6,count:1,damage});
    assert.equal(JSON.stringify({combat:game.combat,player:game.player,enemies:game.enemies,cast:game.lastCast}),before);
    a.y=game.player.y;
    assert.equal(game.piercePreview().count,3);
    a.hp=0;game.removeDead();
    assert.deepEqual(game.piercePreview(),{type:'shade',hp:2,count:2,damage});
    assert.equal(game.select('pierce'),true);
    const preview=game.piercePreview();game.cast();
    assert.equal(game.lastCast.count,preview.count);
    assert.equal(b.hp,2-damage);assert.equal(c.hp,2-damage);
  }
});
test('pierce preview preserves nearest tie order and reports an out-of-range miss',()=>{
  const game=new WordBattle();
  for(const e of game.enemies)game.world.destroyEntity(e.ecsEntityId);
  game.enemies=[];
  game.spawn(40,0,'shade',3,0);game.spawn(0,40,'wolf',2,0);
  assert.deepEqual(game.piercePreview(),{type:'shade',hp:3,count:1,damage:1});
  game.enemies[0].x=game.player.x+150;game.enemies[1].x=game.player.x+160;game.enemies[1].y=game.player.y;
  assert.equal(game.piercePreview().count,0);
});

test('classic burn focus can read pierce preview before changing active skill',()=>{
  for(const hz of [20,60,120]){
    const game=new WordBattle(),dt=1/hz;
    advance(game,.8);
    assert.equal(game.canSelect('pierce'),false);
    assert.equal(game.choose('burn'),true);
    for(let i=0;i<Math.round(hz*.75);i++)game.update(dt);
    assert.equal(game.canSelect('pierce'),true);
    assert.equal(game.combat.word,'burn');
    const before=JSON.stringify({combat:game.combat,player:game.player,enemies:game.enemies,cast:game.lastCast});
    assert.equal(game.piercePreview().count,2);
    assert.equal(JSON.stringify({combat:game.combat,player:game.player,enemies:game.enemies,cast:game.lastCast}),before);
    for(let i=0;i<Math.round(hz*.45);i++)game.update(dt);
    assert.equal(game.combat.word,'burn');
    assert.equal(game.piercePreview().count,1);
    const cooldown=game.combat.cooldown;
    assert.equal(game.select('pierce'),true);
    assert.equal(game.combat.cooldown,cooldown);
    for(let i=0;i<hz*2&&game.lastCast?.word!=='pierce';i++)game.update(dt);
    assert.deepEqual(game.lastCast,{word:'pierce',count:1});
  }
});
