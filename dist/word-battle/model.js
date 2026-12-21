import {ComponentWorld, createPlayerEntity, createEnemyEntity} from '../ecs.js';

export const ARENA = Object.freeze({width:320,height:220});
export const WORDS = Object.freeze({
  slash:Object.freeze({glyph:'斬',range:65,halfAngle:Math.PI/3,cooldown:.85,color:'#ffd580'}),
  pierce:Object.freeze({glyph:'穿',range:126,halfWidth:9,cooldown:1.05,color:'#8ce8ee'}),
  burn:Object.freeze({glyph:'燃',range:95,cooldown:1.45,interval:.4,ticks:3,color:'#ff9869'}),
  firewall:Object.freeze({glyph:'火牆',offset:32,halfWidth:4,halfLength:36,cooldown:2.6,duration:2,interval:.4,color:'#f7b14e'}),
  ice:Object.freeze({glyph:'冰',range:95,cooldown:.9,duration:2.4,speedFactor:.35,color:'#9edcff'}),
  seal:Object.freeze({glyph:'封',range:95,cooldown:1.25,duration:1,speedFactor:0,color:'#b6b8ff'}),
  lure:Object.freeze({glyph:'誘影',range:95,cooldown:2.8,duration:2,offset:32,side:40,color:'#e6a9f0'}),
  return:Object.freeze({glyph:'返',range:112,radius:10,speed:140,returnSpeed:170,cooldown:2.6,color:'#f5e88b'})
});
export const ESCAPE=Object.freeze({x:270,y:110,radius:14,duration:4,ready:1.5});
const MAX_STEP=.05;
const clamp=(v,min,max)=>Math.max(min,Math.min(max,v));
const distance=(a,b)=>Math.hypot(b.x-a.x,b.y-a.y);

// Target centres determine the hit region; collision radius remains independent of text.
export function wordHits(word, origin, angle, target) {
  const dx=target.x-origin.x,dy=target.y-origin.y;
  const along=dx*Math.cos(angle)+dy*Math.sin(angle);
  const across=-dx*Math.sin(angle)+dy*Math.cos(angle);
  const spec=WORDS[word];
  if(word==='slash') return Math.hypot(dx,dy)<=spec.range && along>=Math.hypot(dx,dy)*Math.cos(spec.halfAngle)-1e-9;
  if(word==='pierce') return along>=0 && along<=spec.range && Math.abs(across)<=spec.halfWidth;
  if(['burn','ice','seal','lure'].includes(word)) return Math.hypot(dx,dy)<=spec.range;
  return false;
}

// A moving projectile sweeps a capsule along each travelled segment.
export function returnSegmentHits(from,to,target){
  const dx=to.x-from.x,dy=to.y-from.y,length2=dx*dx+dy*dy;
  const t=length2?clamp(((target.x-from.x)*dx+(target.y-from.y)*dy)/length2,0,1):0;
  return Math.hypot(target.x-from.x-t*dx,target.y-from.y-t*dy)<=WORDS.return.radius+1e-9;
}

// The wall's normal points toward the original target; its tangent is the long axis.
function wallLocal(wall,x,y){
  const dx=x-wall.x,dy=y-wall.y;
  return [dx*Math.cos(wall.angle)+dy*Math.sin(wall.angle),-dx*Math.sin(wall.angle)+dy*Math.cos(wall.angle)];
}
function wallExtents(radius){return [WORDS.firewall.halfWidth+radius,WORDS.firewall.halfLength+radius];}
export function wallTouches(wall,enemy){
  const p=wallLocal(wall,enemy.x,enemy.y),ext=wallExtents(enemy.radius);
  return p.every((v,i)=>Math.abs(v)<=ext[i]+1e-6);
}
// Clip the enemy's swept movement to the first entry into the expanded wall rectangle.
// An enemy already embedded when the wall appears may leave; the player is never blocked.
export function wallMoveFraction(wall,enemy,dx,dy){
  const p=wallLocal(wall,enemy.x,enemy.y),q=wallLocal(wall,enemy.x+dx,enemy.y+dy);
  const ext=wallExtents(enemy.radius);
  if(p.every((v,i)=>Math.abs(v)<ext[i]-1e-7))return 1;
  let enter=0,exit=1;
  for(let i=0;i<2;i++){
    const d=q[i]-p[i];
    // A parallel segment on the face never enters the open interior.
    if(Math.abs(d)<1e-12){if(Math.abs(p[i])>=ext[i]-1e-7)return 1;continue;}
    const a=(-ext[i]-p[i])/d,b=(ext[i]-p[i])/d;
    enter=Math.max(enter,Math.min(a,b));exit=Math.min(exit,Math.max(a,b));
    if(enter>=exit)return 1;
  }
  return exit<=1e-9?1:Math.max(0,enter-1e-8);
}

// Sweep to contact, then spend only the remaining tangential displacement.
// Work in the oriented wall's basis so diagonal/rotated walls behave alike.
export function wallSlide(wall,enemy,dx,dy){
  const fraction=wallMoveFraction(wall,enemy,dx,dy);
  if(fraction===1)return {x:dx,y:dy};
  const contact={x:enemy.x+dx*fraction,y:enemy.y+dy*fraction,radius:enemy.radius};
  const local=wallLocal(wall,contact.x,contact.y),ext=wallExtents(enemy.radius);
  const c=Math.cos(wall.angle),s=Math.sin(wall.angle);
  const normal=dx*c+dy*s,tangent=-dx*s+dy*c;
  // The entry face is the closest boundary at the swept contact.
  const face=Math.abs(Math.abs(local[0])-ext[0])<=Math.abs(Math.abs(local[1])-ext[1])?0:1;
  const a=face===0?0:normal*(1-fraction),b=face===0?tangent*(1-fraction):0;
  const sx=a*c-b*s,sy=a*s+b*c;
  const slideFraction=wallMoveFraction(wall,contact,sx,sy);
  return {x:dx*fraction+sx*slideFraction,y:dy*fraction+sy*slideFraction};
}

export class WordBattle {
  constructor({mode='classic',manualWall=false}={}){
    this.world=new ComponentWorld();
    const {id,player}=createPlayerEntity(this.world,{x:105,y:110,radius:8,hp:6,maxHp:6,speed:75,facing:0});
    this.playerId=id;this.player=player;
    this.combat=this.world.addComponent(id,'wordCombat',{word:'slash',focus:null,cooldown:.65,sealUnlocked:false});
    this.enemies=[];this.nextEnemy=1;this.wave=1;this.kills=0;this.time=0;
    this.status='playing';this.effect=null;this.lastHit=null;this.lastCast=null;this.invulnerable=0;
    this.mode=mode;
    this.escape=mode==='escape'?ESCAPE:null;
    this.returnTrial=null;
    this.wallTrial=null;
    if(this.escape){
      this.ready=this.escape.ready;
      this.player.x=85;this.player.hp=this.player.maxHp=1;
      Object.assign(this.combat,{word:'ice',focus:'ice',cooldown:.2});
      this.spawn(-60,0,'wolf',9,110);
      this.spawn(95,-80,'shade',9,30);
    }else if(mode==='return-trial'||mode==='return-trial-upper'){
      // Fixed, harmless targets: identical starting geometry on every retry.
      this.ready=1.5;
      Object.assign(this.combat,{word:'return',focus:'return',cooldown:0});
      this.spawn(40,0,'wolf',5,0);
      this.spawn(90,0,'wolf',5,0);
      this.spawn(60,mode==='return-trial-upper'?-28:28,'shade',5,0);
      this.returnTrial={side:this.enemies[2],shot:null};
    }else if(mode==='wall-pierce'||mode==='wall-pierce-control'){
      // Same moving targets and elapsed time; only the initial wall differs.
      this.ready=1.5;
      this.wallTrial={withWall:mode==='wall-pierce',hits:null,wallDamage:0,wallExpiredAt:null,pierceAt:null,manual:manualWall,queued:!manualWall};
      Object.assign(this.combat,{word:this.wallTrial.withWall?'firewall':'pierce',focus:'firewall',cooldown:0});
      this.spawn(81,-6,'wolf',12,26);
      this.spawn(67,18,'shade',12,10);
      this.spawn(89,13,'wolf',12,27);
    }else this.spawnWave();
  }
  spawn(dx,dy,type,hp,speed){
    const {enemy}=createEnemyEntity(this.world,{id:this.nextEnemy++,type,
      x:clamp(this.player.x+dx,12,ARENA.width-12),y:clamp(this.player.y+dy,12,ARENA.height-12),
      radius:8,hp,maxHp:hp,speed,hit:0});
    this.enemies.push(enemy);
  }
  spawnWave(){
    const s=this.player.x<=ARENA.width/2?1:-1;
    const t=this.player.y<=ARENA.height/2?1:-1;
    if(this.wave===1){
      this.spawn(s*32,0,'wolf',1,8);
      this.spawn(s*45,t*32,'shade',1,8);
    }else if(this.wave===2){
      this.spawn(s*52,0,'wolf',2,10);
      this.spawn(s*104,0,'shade',2,10);
      this.spawn(s*73,t*36,'wolf',2,10);
    }else{
      this.spawn(s*90,0,'wolf',3,22);
      this.spawn(s*130,t*32,'shade',2,18);
      this.spawn(-s*70,t*58,'wolf',3,20);
      this.spawn(s*38,-t*82,'shade',2,18);
      this.spawn(-s*90,-t*42,'wolf',2,22);
    }
    this.combat.cooldown=.65;
  }
  choose(focus){
    if(this.status!=='upgrade'||!Object.hasOwn(WORDS,focus)||focus==='seal')return false;
    this.combat.focus=focus;this.combat.word=focus;this.wave=2;
    this.effect=null;this.status='playing';this.spawnWave();return true;
  }
  sealTarget(){
    return this.enemies.find(e=>e.hp>0&&this.coldOf(e)?.stage==='ice');
  }
  sealInRange(){
    const target=this.sealTarget();
    return Boolean(target&&wordHits('seal',this.player,0,target));
  }
  canSelect(word){
    if(this.status!=='playing'||!Object.hasOwn(WORDS,word))return false;
    if(this.wallTrial)return this.wallTrial.manual&&!this.wallTrial.queued&&this.ready<=1e-9&&word==='pierce';
    if(this.returnTrial)return word==='return';
    if(this.escape&&!['slash','ice','seal'].includes(word))return false;
    if(word==='firewall')return this.combat.focus==='firewall';
    if(word==='lure')return this.combat.focus==='lure';
    if(word==='return')return this.combat.focus==='return';
    if(word==='ice')return this.combat.focus==='ice';
    if(word==='seal'){
      if(this.combat.focus!=='ice'||!this.combat.sealUnlocked)return false;
      const target=this.sealTarget();
      // Expiry runs before the automatic cast. Allow for one full frame of
      // cooldown overshoot so the hint cannot promise an already-late cast.
      return Boolean(target&&this.coldOf(target).remaining>Math.max(0,this.combat.cooldown)+MAX_STEP+1e-9);
    }
    return word==='slash'||Boolean(this.combat.focus);
  }
  select(word){
    if(!this.canSelect(word))return false;
    if(this.wallTrial)this.wallTrial.queued=true;
    this.combat.word=word;return true; // switching does not bypass cadence
  }
  nearestEnemy(){
    const p=this.player;
    return this.enemies.reduce((best,e)=>!best||distance(p,e)<distance(p,best)?e:best,null);
  }
  directHits(word,angle){
    return this.enemies.filter(e=>e.hp>0&&wordHits(word,this.player,angle,e));
  }
  damageFor(word){return this.combat.focus===word?2:1;}
  // Read-only snapshot of the current geometry, not a forecast or a queued target.
  piercePreview(){
    const target=this.nearestEnemy();
    if(!target)return null;
    const angle=Math.atan2(target.y-this.player.y,target.x-this.player.x);
    return {type:target.type,hp:target.hp,count:this.directHits('pierce',angle).length,damage:this.damageFor('pierce')};
  }
  cast(){
    const p=this.player,word=this.combat.word,spec=WORDS[word];
    const nearest=this.nearestEnemy();
    if(!nearest)return;
    const angle=Math.atan2(nearest.y-p.y,nearest.x-p.x);
    p.facing=angle;
    if(word==='return'){
      if(this.combat.focus!=='return')return;
      // One blade at a time. A long return never deletes an active projectile.
      if(this.returnBlade){this.combat.cooldown=.1;return;}
      const ux=Math.cos(angle),uy=Math.sin(angle);
      const edge=(v,u,max)=>u>1e-9?(max-12-v)/u:u<-1e-9?(12-v)/u:Infinity;
      const reach=Math.max(0,Math.min(spec.range,edge(p.x,ux,ARENA.width),edge(p.y,uy,ARENA.height)));
      const cast={word,count:0,launched:true};
      this.lastCast=cast;this.effect=null;
      this.world.addComponent(this.playerId,'wordReturn',{x:p.x,y:p.y,end:{x:p.x+ux*reach,y:p.y+uy*reach},phase:'out',seen:new Set(),outHits:0,backHits:0,cast});
      this.combat.cooldown=spec.cooldown;return;
    }
    if(word==='lure'){
      if(this.combat.focus!=='lure')return;
      const applied=nearest.hp>0&&wordHits(word,p,angle,nearest);
      this.lastCast={word,count:applied?1:0};this.effect=null;
      if(applied){
        // Place a fixed illusory target beyond and to the side of the enemy.
        // Choose the side with more available space; no collision or speed modifier.
        const candidates=[1,-1].map(side=>({
          x:clamp(nearest.x+Math.cos(angle)*spec.offset-Math.sin(angle)*spec.side*side,12,ARENA.width-12),
          y:clamp(nearest.y+Math.sin(angle)*spec.offset+Math.cos(angle)*spec.side*side,12,ARENA.height-12)
        }));
        const point=distance(nearest,candidates[0])>=distance(nearest,candidates[1])?candidates[0]:candidates[1];
        this.world.removeComponent(this.playerId,'wordLure');
        this.world.addComponent(this.playerId,'wordLure',{...point,targetId:nearest.ecsEntityId,remaining:spec.duration});
        this.lastHit={...this.lastCast};
      }
      this.combat.cooldown=spec.cooldown;return;
    }
    if(word==='firewall'){
      if(this.combat.focus!=='firewall')return;
      this.world.removeComponent(this.playerId,'wordWall');
      this.world.addComponent(this.playerId,'wordWall',{x:p.x+Math.cos(angle)*spec.offset,y:p.y+Math.sin(angle)*spec.offset,angle,remaining:spec.duration,untilTick:spec.interval});
      this.lastCast={word,count:0,placed:true};this.effect=null;
      this.combat.cooldown=spec.cooldown;return;
    }
    if(word==='ice'||word==='seal'){
      if(this.combat.focus!=='ice')return;
      // One active controlled target at a time. Seal upgrades that exact enemy,
      // never a nearby unchilled target. Neither stage refreshes its own timer.
      const active=this.enemies.find(e=>e.hp>0&&this.coldOf(e));
      const target=word==='ice'?(active?null:nearest):
        (active&&this.coldOf(active).stage==='ice'?active:null);
      const applied=Boolean(target&&target.hp>0&&wordHits(word,p,angle,target));
      this.lastCast={word,count:applied?1:0};
      if(word==='seal'&&target&&!applied)this.lastCast.reason='range';
      this.effect={word,x:p.x,y:p.y,angle,age:0,duration:.48};
      if(applied){
        this.world.removeComponent(target.ecsEntityId,'wordCold');
        this.world.addComponent(target.ecsEntityId,'wordCold',{stage:word,remaining:spec.duration});
        this.combat.sealUnlocked=true;
        this.lastHit={...this.lastCast};
        this.effect.target={x:target.x,y:target.y};
      }
      this.combat.cooldown=spec.cooldown;return;
    }
    const hits=word==='burn'
      ? (nearest.hp>0&&wordHits(word,p,angle,nearest)&&!this.burnOf(nearest)?[nearest]:[])
      : this.directHits(word,angle);
    this.effect={word,x:p.x,y:p.y,angle,age:0,duration:.48};
    this.lastCast={word,count:hits.length};
    if(hits.length)this.lastHit={...this.lastCast};
    for(const e of hits){
      const damage=this.damageFor(word);
      if(word==='burn'){
        // Attach to the target, not the currently selected word. No immediate damage or stacking.
        this.world.addComponent(e.ecsEntityId,'wordBurn',{remainingTicks:spec.ticks,untilTick:spec.interval,damage});
        this.effect.target={x:e.x,y:e.y};
      }else{e.hp=Math.max(0,e.hp-damage);e.hit=.2;}
    }
    this.combat.cooldown=spec.cooldown;
    this.removeDead();
  }
  get returnBlade(){return this.world.getComponent(this.playerId,'wordReturn');}
  finishReturn(caught=false){
    const blade=this.returnBlade;if(!blade)return;
    blade.cast.finished=true;blade.cast.caught=caught;
    this.world.removeComponent(this.playerId,'wordReturn');
  }
  updateReturn(dt){
    const blade=this.returnBlade;if(!blade)return;
    // Consume the leftover step at turnaround; the return targets the
    // player's current position, not the original cast location.
    let left=dt;
    while(left>1e-9){
      const out=blade.phase==='out',target=out?blade.end:this.player;
      const speed=out?WORDS.return.speed:WORDS.return.returnSpeed;
      const d=distance(blade,target),travel=Math.min(d,speed*left);
      const next=d>1e-9?{x:blade.x+(target.x-blade.x)*travel/d,y:blade.y+(target.y-blade.y)*travel/d}:{x:blade.x,y:blade.y};
      for(const e of this.enemies){
        if(e.hp<=0||blade.seen.has(e.ecsEntityId)||!returnSegmentHits(blade,next,e))continue;
        blade.seen.add(e.ecsEntityId);e.hp=Math.max(0,e.hp-1);e.hit=.2;
        if(out)blade.outHits++;else blade.backHits++;
        blade.cast.count++;this.lastHit={word:'return',count:blade.cast.count};
      }
      blade.x=next.x;blade.y=next.y;left-=travel/speed;
      this.removeDead();
      if(travel<d-1e-9)break;
      if(out){blade.phase='back';blade.seen.clear();}
      else{this.finishReturn(true);break;}
    }
  }
  get lure(){return this.world.getComponent(this.playerId,'wordLure');}
  moveEnemyToward(e,target,pursuit,radius){
    const d=distance(target,e);
    if(d>radius){
      const step=Math.min(e.speed*pursuit,d-radius);
      const dx=(target.x-e.x)/d*step,dy=(target.y-e.y)/d*step;
      const movement=this.wall?wallSlide(this.wall,e,dx,dy):{x:dx,y:dy};
      e.x+=movement.x;e.y+=movement.y;
    }
  }
  get wall(){return this.world.getComponent(this.playerId,'wordWall');}
  updateWall(dt){
    const wall=this.wall;if(!wall)return;
    const elapsed=Math.min(dt,wall.remaining);
    wall.remaining-=elapsed;wall.untilTick-=elapsed;
    while(wall.untilTick<=1e-9){
      for(const e of this.enemies){
        if(e.hp>0&&wallTouches(wall,e)){e.hp=Math.max(0,e.hp-1);e.hit=.2;}
      }
      wall.untilTick+=WORDS.firewall.interval;
    }
    this.removeDead();
    if(wall.remaining<=1e-9)this.world.removeComponent(this.playerId,'wordWall');
  }
  coldOf(enemy){return this.world.getComponent(enemy.ecsEntityId,'wordCold');}
  // Integrate the controlled portion of the step separately from any time
  // after expiry. No permanent speed mutation, even when switching attacks.
  pursuitTime(enemy,dt){
    const cold=this.coldOf(enemy);
    if(!cold)return dt;
    const controlled=Math.min(dt,cold.remaining);
    cold.remaining-=controlled;
    if(cold.remaining<=1e-9)this.world.removeComponent(enemy.ecsEntityId,'wordCold');
    return dt-controlled+controlled*WORDS[cold.stage].speedFactor;
  }
  burnOf(enemy){return this.world.getComponent(enemy.ecsEntityId,'wordBurn');}
  removeDead(){
    for(const e of this.enemies.filter(e=>e.hp===0)){this.world.destroyEntity(e.ecsEntityId);this.kills++;}
    this.enemies=this.enemies.filter(e=>e.hp>0);
    if(this.lure&&!this.enemies.some(e=>e.ecsEntityId===this.lure.targetId))this.world.removeComponent(this.playerId,'wordLure');
  }
  updateBurns(dt){
    let killed=false;
    for(const e of this.enemies){
      const burn=this.burnOf(e);if(!burn)continue;
      burn.untilTick-=dt;
      while(burn.remainingTicks>0&&burn.untilTick<=1e-9&&e.hp>0){
        e.hp=Math.max(0,e.hp-burn.damage);e.hit=.2;
        burn.remainingTicks--;burn.untilTick+=WORDS.burn.interval;
      }
      if(!burn.remainingTicks||e.hp===0)this.world.removeComponent(e.ecsEntityId,'wordBurn');
      if(e.hp===0)killed=true;
    }
    if(killed)this.removeDead();
  }
  update(dt,input={x:0,y:0}){
    if(this.status!=='playing')return;
    dt=clamp(dt,0,MAX_STEP);
    if(this.ready>1e-9){
      this.ready=Math.max(0,this.ready-dt);
      // Launch before accepting movement, so a held direction cannot change the initial aim.
      if(this.returnTrial&&this.ready<=1e-9){this.cast();this.returnTrial.shot=this.returnBlade;}
      if(this.wallTrial&&this.ready<=1e-9){
        if(this.wallTrial.withWall)this.cast();
        else this.combat.cooldown=WORDS.firewall.cooldown; // equal wait, no wall
        this.combat.word='pierce'; // normal shared cooldown, no simultaneous casts
      }
      return;
    }
    this.time+=dt;
    if(this.wallTrial)input={x:0,y:0}; // fixed origin isolates the wall's effect
    const p=this.player,n=Math.max(1,Math.hypot(input.x,input.y));
    p.x=clamp(p.x+input.x/n*p.speed*dt,12,ARENA.width-12);
    p.y=clamp(p.y+input.y/n*p.speed*dt,12,ARENA.height-12);
    this.invulnerable=Math.max(0,this.invulnerable-dt);
    if(this.effect){this.effect.age+=dt;if(this.effect.age>=this.effect.duration)this.effect=null;}
    const lure=this.lure;
    for(const e of this.enemies){
      const pursuit=this.pursuitTime(e,dt);
      if(lure&&e.ecsEntityId===lure.targetId){
        const diverted=Math.min(dt,lure.remaining);
        this.moveEnemyToward(e,lure,diverted,0);
        if(dt>diverted)this.moveEnemyToward(e,p,dt-diverted,p.radius+e.radius);
      }else this.moveEnemyToward(e,p,pursuit,p.radius+e.radius);
      e.hit=Math.max(0,e.hit-dt);
      if(!this.returnTrial&&!this.wallTrial&&distance(p,e)<=p.radius+e.radius+.01&&!this.invulnerable){
        p.hp--;this.invulnerable=.9;
        if(p.hp<=0){this.status='dead';return;}
      }
    }
    if(lure){lure.remaining-=dt;if(lure.remaining<=1e-9)this.world.removeComponent(this.playerId,'wordLure');}
    const hadWall=Boolean(this.wall);
    this.updateWall(dt);
    if(this.wallTrial&&hadWall&&!this.wall)this.wallTrial.wallExpiredAt=this.time;
    this.updateBurns(dt);
    this.updateReturn(dt);
    // One throw only: compare hits, not survival or DPS. Freeze the outcome on catch.
    if(this.returnTrial){if(this.returnTrial.shot&&!this.returnBlade)this.status='victory';return;}
    this.combat.cooldown-=dt;
    // In the optional manual comparison, keep simulating pursuit until the player queues 穿.
    if(this.wallTrial?.manual&&!this.wallTrial.queued){this.combat.cooldown=Math.max(0,this.combat.cooldown);return;}
    if(this.combat.cooldown<=0){
      if(this.wallTrial)this.wallTrial.wallDamage=this.enemies.reduce((sum,e)=>sum+e.maxHp-e.hp,0);
      this.cast();
      if(this.wallTrial){
        Object.assign(this.wallTrial,{hits:this.lastCast.count,pierceAt:this.time});
        this.status='victory';return;
      }
    }
    // The optional escape fixture ends on reaching the exit, not killing a wave.
    if(this.escape){
      if(distance(p,this.escape)<=this.escape.radius)this.status='victory';
      else if(this.time>=this.escape.duration-1e-9)this.status='dead';
      return;
    }
    if(this.enemies.length===0){
      this.finishReturn();
      if(this.wave===1)this.status='upgrade';
      else if(this.wave===2){this.world.removeComponent(this.playerId,'wordWall');this.wave=3;this.spawnWave();}
      else {this.world.removeComponent(this.playerId,'wordWall');this.status='victory';}
    }
  }
}
