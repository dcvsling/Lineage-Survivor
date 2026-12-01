import test from 'node:test';
import assert from 'node:assert/strict';
import {WordBattle,wordHits} from '../dist/word-battle/model.js';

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
