import {WordBattle, wallSlide} from '../word-battle/model.js?v=f2d18c1a8e30dc41';
export const GATHER=Object.freeze({range:95,duration:.30,fraction:.60,cooldown:1.05});
const layouts={basic:[[62,-10,0],[62,10,0]],aim:[[42,-18,18],[64,32,26],[82,-41,23]],safe:[[30,-16,22],[36,20,24],[60,-43,27]]};
export class GatherTrial extends WordBattle {
  constructor(scene='basic',mirror=1){
    super();
    if(!Object.hasOwn(layouts,scene))throw Error('Unknown gather scene');
    for(const e of this.enemies)this.world.destroyEntity(e.ecsEntityId);
    this.enemies=[];Object.assign(this.player,{x:140,y:110});
    this.wave=2;this.scene=scene;
    Object.assign(this.combat,{focus:'slash',word:'pierce',cooldown:scene==='aim'?1.25:GATHER.cooldown});
    for(const [x,y,speed] of layouts[scene])this.spawn(x,y*(mirror===-1?-1:1),'wolf',9,speed);
    this.phase='idle';this.countdown=0;this.step=0;this.center=null;this.applied=0;this.attempted=false;
  }
  chooseFinisher(word){
    if(this.scene!=='aim'||this.phase==='done'||!['slash','pierce'].includes(word))return false;
    this.combat.word=word;return true; // preselect only: preserve the first-cast cooldown
  }
  start(withGather){
    if(this.phase!=='idle')return false;
    this.phase='ready';this.countdown=1.2;this.attempted=withGather;return true;
  }
  get gather(){return this.world.getComponent(this.playerId,'wordGatherTrial');}
  begin(){
    this.phase='running';
    if(!this.attempted)return;
    const members=this.enemies.filter(e=>e.hp>0&&Math.hypot(e.x-this.player.x,e.y-this.player.y)<=GATHER.range);
    if(members.length<2)return;
    const x=members.reduce((s,e)=>s+e.x,0)/members.length,y=members.reduce((s,e)=>s+e.y,0)/members.length;
    const deltas=new Map(members.map(e=>[e.ecsEntityId,{x:(x-e.x)*GATHER.fraction,y:(y-e.y)*GATHER.fraction}]));
    if(![...deltas.values()].some(d=>Math.hypot(d.x,d.y)>1e-9))return;
    this.center={x,y};this.applied=members.length;
    this.world.addComponent(this.playerId,'wordGatherTrial',{remaining:GATHER.duration,deltas});
  }
  moveEnemyToward(e,target,pursuit,radius){
    const g=this.gather,d=g?.deltas.get(e.ecsEntityId);
    if(d){
      const part=Math.min(this.step,g.remaining)/GATHER.duration,dx=d.x*part,dy=d.y*part;
      const move=this.wall?wallSlide(this.wall,e,dx,dy):{x:dx,y:dy};
      e.x+=move.x;e.y+=move.y;
    }
    super.moveEnemyToward(e,target,pursuit,radius);
  }
  update(dt,input={x:0,y:0}){
    this.step=Math.max(0,Math.min(.05,dt));
    if(this.phase==='ready'){
      this.countdown=Math.max(0,this.countdown-this.step);
      if(this.countdown<=1e-9)this.begin();
      return;
    }
    if(this.phase!=='running')return;
    super.update(this.step,this.scene==='basic'?{x:0,y:0}:input);
    const g=this.gather;
    if(g){g.remaining-=this.step;if(g.remaining<=1e-9)this.world.removeComponent(this.playerId,'wordGatherTrial');}
    if(this.lastCast||this.status==='dead'){this.phase='done';if(this.status!=='dead')this.status='victory';}
  }
}
