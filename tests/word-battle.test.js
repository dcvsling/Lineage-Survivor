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
test('ordinary short run unlocks both words and actual ECS attacks remove aligned targets',()=>{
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
