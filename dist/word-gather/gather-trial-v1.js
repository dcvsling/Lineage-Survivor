import {GatherTrial} from './gather-trial-v1-model.js?v=4';
import {WORDS} from '../word-battle/model.js?v=f2d18c1a8e30dc41';
const $=id=>document.getElementById(id),canvas=$('gather-arena'),ctx=canvas.getContext('2d');
let game=new GatherTrial(),previous=performance.now(),finisher='pierce';
const held=new Map(),keys=new Set(),dirs={left:[-1,0],right:[1,0],up:[0,-1],down:[0,1]},keyDir={ArrowLeft:'left',ArrowRight:'right',ArrowUp:'up',ArrowDown:'down',a:'left',d:'right',w:'up',s:'down'};
function clear(){held.clear();keys.clear();}
function reset(){clear();game=new GatherTrial($('scene').value,$('mirror').checked?-1:1);game.chooseFinisher(finisher);render();}
function start(withGather){if(['ready','running'].includes(game.phase))return;reset();game.start(withGather);render();}
$('wait').onclick=()=>start(false);$('gather').onclick=()=>start(true);
$('scene').onchange=()=>{finisher='pierce';reset();};$('mirror').onchange=reset;
for(const b of document.querySelectorAll('[data-finisher]')){
  b.onclick=()=>{
    if(game.scene!=='aim')return;
    finisher=b.dataset.finisher;
    if(game.phase==='done')reset();
    else {game.chooseFinisher(finisher);render();}
  };
}
for(const b of document.querySelectorAll('[data-dir]')){
  b.addEventListener('pointerdown',e=>{e.preventDefault();b.setPointerCapture(e.pointerId);held.set(e.pointerId,b.dataset.dir);});
  for(const t of ['pointerup','pointercancel','lostpointercapture'])b.addEventListener(t,e=>held.delete(e.pointerId));
}
window.addEventListener('keydown',e=>{if(keyDir[e.key]&&!['SELECT','INPUT'].includes(e.target.tagName)){e.preventDefault();keys.add(e.key);}});
window.addEventListener('keyup',e=>keys.delete(e.key));window.addEventListener('blur',clear);
document.addEventListener('visibilitychange',()=>{if(document.hidden)clear();});
function input(){let x=0,y=0;for(const d of new Set([...held.values(),...[...keys].map(k=>keyDir[k])])){x+=dirs[d][0];y+=dirs[d][1];}return{x,y};}
function glyph(t,x,y,color,size=30){ctx.fillStyle=color;ctx.font='700 '+size+'px "Noto Sans CJK TC","Microsoft JhengHei","PingFang TC",sans-serif';ctx.textAlign='center';ctx.textBaseline='middle';ctx.fillText(t,x,y);}
function circle(x,y,r,color){ctx.strokeStyle=color;ctx.lineWidth=1.4;ctx.beginPath();ctx.arc(x,y,r,0,Math.PI*2);ctx.stroke();}
function render(){
  const rect=canvas.getBoundingClientRect(),dpr=devicePixelRatio||1,w=Math.max(1,Math.round(rect.width*dpr)),h=Math.max(1,Math.round(rect.height*dpr));
  if(canvas.width!==w||canvas.height!==h){canvas.width=w;canvas.height=h;}
  ctx.setTransform(w/320,0,0,h/220,0,0);ctx.fillStyle='#0b130e';ctx.fillRect(0,0,320,220);
  ctx.strokeStyle='#20392a';ctx.lineWidth=.5;ctx.beginPath();for(let x=0;x<320;x+=20){ctx.moveTo(x,0);ctx.lineTo(x,220);}for(let y=0;y<220;y+=20){ctx.moveTo(0,y);ctx.lineTo(320,y);}ctx.stroke();
  const effect=game.effect;
  const isSlash=effect?.word==='slash',reach=isSlash?55:70;
  const attackLabel=effect&&['slash','pierce'].includes(effect.word)?{x:effect.x+Math.cos(effect.angle)*reach,y:effect.y+Math.sin(effect.angle)*reach-23}:null;
  const gatherLabel=game.center?{x:game.center.x,y:Math.max(16,game.center.y-37)}:null;
  // During the frozen result the attack takes precedence over a coincident label.
  const showGatherLabel=gatherLabel&&(!attackLabel||Math.abs(gatherLabel.x-attackLabel.x)>=30||Math.abs(gatherLabel.y-attackLabel.y)>=30);
  if(game.center){
    const {x,y}=game.center;ctx.save();ctx.setLineDash([3,3]);circle(x,y,13,game.gather?'#b6b8ff':'#77799f');
    if(game.gather){ctx.strokeStyle='#b6b8ff';ctx.beginPath();for(const e of game.enemies)if(game.gather.deltas.has(e.ecsEntityId)){ctx.moveTo(e.x,e.y);ctx.lineTo(x,y);}ctx.stroke();}
    ctx.restore();if(showGatherLabel)glyph('聚',gatherLabel.x,gatherLabel.y,'#b6b8ff',28);
  }
  if(attackLabel){
    const {x,y,angle,word}=effect,spec=WORDS[word];ctx.save();ctx.translate(x,y);ctx.rotate(angle);ctx.fillStyle=spec.color+'44';
    if(isSlash){ctx.beginPath();ctx.moveTo(0,0);ctx.arc(0,0,spec.range,-spec.halfAngle,spec.halfAngle);ctx.closePath();ctx.fill();}
    else ctx.fillRect(0,-spec.halfWidth,spec.range,spec.halfWidth*2);
    ctx.restore();glyph(spec.glyph,attackLabel.x,attackLabel.y,spec.color,28);
  }
  // Crowding is the mechanic; don't let overlapping glyphs erase a target.
  // Draw a real-position dot and a leader only when a glyph needs displacement.
  // Hit geometry and contact rings stay at the ECS coordinates.
  const occupied=[{x:game.player.x,y:game.player.y}];
  if(showGatherLabel)occupied.push(gatherLabel);
  if(attackLabel)occupied.push(attackLabel);
  for(const e of game.enemies){
    const offsets=[[0,0],[0,32],[0,-32],[32,0],[-32,0],[32,32],[-32,32],[32,-32],[-32,-32]];
    // The aim fixture can compress three wolves onto one attack label.
    // Try a wider ring only if all nearer labels are occupied.
    if(game.scene==='aim')for(const radius of [48,64])for(let i=0;i<8;i++){
      const angle=i*Math.PI/4;offsets.push([radius*Math.cos(angle),radius*Math.sin(angle)]);
    }
    const candidates=offsets.map(([dx,dy])=>({x:Math.max(16,Math.min(304,e.x+dx)),y:Math.max(16,Math.min(204,e.y+dy))}));
    const clearance=p=>Math.min(...occupied.map(q=>Math.hypot(p.x-q.x,p.y-q.y)));
    const label=candidates.find(p=>clearance(p)>=30)??candidates.reduce((a,b)=>clearance(a)>=clearance(b)?a:b);
    occupied.push(label);
    if(Math.hypot(label.x-e.x,label.y-e.y)>1){
      ctx.strokeStyle='#ffab9b';ctx.lineWidth=.8;ctx.beginPath();ctx.moveTo(e.x,e.y);ctx.lineTo(label.x,label.y);ctx.stroke();
      ctx.fillStyle='#ffab9b';ctx.beginPath();ctx.arc(e.x,e.y,2,0,Math.PI*2);ctx.fill();
    }
    glyph('狼',label.x,label.y,e.hit>0?'#ffd580':'#ffab9b');
  }
  glyph('暮',game.player.x,game.player.y,'#a7f3a4');
  for(const e of game.enemies)if(Math.hypot(e.x-game.player.x,e.y-game.player.y)<28)circle(e.x,e.y,13,'#ffa166');
  const busy=['ready','running'].includes(game.phase),word=WORDS[game.combat.word].glyph;
  $('finisher-choice').hidden=game.scene!=='aim';
  for(const b of document.querySelectorAll('[data-finisher]'))b.setAttribute('aria-pressed',String(b.dataset.finisher===game.combat.word));
  $('wait').textContent='等待後'+word;$('gather').textContent='聚後'+word;
  $('wait').disabled=$('gather').disabled=$('scene').disabled=$('mirror').disabled=busy;
  $('life').textContent='生命 '+game.player.hp+'/6';
  $('time').textContent=game.phase==='ready'?'準備 '+game.countdown.toFixed(1)+' 秒':game.phase==='running'?word+'冷卻 '+Math.max(0,game.combat.cooldown).toFixed(1)+' 秒':'';
  $('state').textContent=game.phase==='idle'?'選擇等待或聚合，兩組同時長。':game.phase==='ready'?'準備：'+(game.attempted?'聚後':'等待後')+word:!game.attempted?'未施放聚':game.applied?'聚 '+game.applied+' 名'+(game.gather?' · 拉向字心':' · 位移結束'):'聚：無合格目標';
  $('result').textContent=game.phase==='done'?(game.lastCast?WORDS[game.lastCast.word].glyph+' 命中 '+game.lastCast.count+' 名':'尚未施放'+word)+' · 生命 '+game.player.hp+'/6':'結果將於攻擊後保留';
}
function frame(now){const dt=Math.min(.05,Math.max(0,(now-previous)/1000));previous=now;game.update(dt,input());render();requestAnimationFrame(frame);}
render();requestAnimationFrame(frame);
