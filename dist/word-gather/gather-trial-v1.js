import {GatherTrial} from './gather-trial-v1-model.js?v=3';
const $=id=>document.getElementById(id),canvas=$('gather-arena'),ctx=canvas.getContext('2d');
let game=new GatherTrial(),previous=performance.now();
const held=new Map(),keys=new Set(),dirs={left:[-1,0],right:[1,0],up:[0,-1],down:[0,1]},keyDir={ArrowLeft:'left',ArrowRight:'right',ArrowUp:'up',ArrowDown:'down',a:'left',d:'right',w:'up',s:'down'};
function clear(){held.clear();keys.clear();}
function reset(){clear();game=new GatherTrial($('scene').value,$('mirror').checked?-1:1);render();}
function start(withGather){if(['ready','running'].includes(game.phase))return;reset();game.start(withGather);render();}
$('wait').onclick=()=>start(false);$('gather').onclick=()=>start(true);
$('scene').onchange=reset;$('mirror').onchange=reset;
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
  const pierce=game.effect?.word==='pierce'?{x:game.effect.x+Math.cos(game.effect.angle)*70,y:game.effect.y+Math.sin(game.effect.angle)*70-23}:null;
  const gatherLabel=game.center?{x:game.center.x,y:Math.max(16,game.center.y-37)}:null;
  // During the frozen result the attack takes precedence over a coincident label.
  const showGatherLabel=gatherLabel&&(!pierce||Math.abs(gatherLabel.x-pierce.x)>=30||Math.abs(gatherLabel.y-pierce.y)>=30);
  if(game.center){
    const {x,y}=game.center;ctx.save();ctx.setLineDash([3,3]);circle(x,y,13,game.gather?'#b6b8ff':'#77799f');
    if(game.gather){ctx.strokeStyle='#b6b8ff';ctx.beginPath();for(const e of game.enemies)if(game.gather.deltas.has(e.ecsEntityId)){ctx.moveTo(e.x,e.y);ctx.lineTo(x,y);}ctx.stroke();}
    ctx.restore();if(showGatherLabel)glyph('聚',gatherLabel.x,gatherLabel.y,'#b6b8ff',28);
  }
  if(game.effect?.word==='pierce'){
    const {x,y,angle}=game.effect;ctx.save();ctx.translate(x,y);ctx.rotate(angle);ctx.fillStyle='#8ce8ee44';ctx.fillRect(0,-9,126,18);ctx.restore();
    glyph('穿',pierce.x,pierce.y,'#8ce8ee',28);
  }
  // Crowding is the mechanic; don't let overlapping glyphs erase a target.
  // Draw a real-position dot and a leader only when a glyph needs displacement.
  // Hit geometry and contact rings stay at the ECS coordinates.
  const occupied=[{x:game.player.x,y:game.player.y}];
  if(showGatherLabel)occupied.push(gatherLabel);
  if(pierce)occupied.push(pierce);
  for(const e of game.enemies){
    const candidates=[[0,0],[0,32],[0,-32],[32,0],[-32,0],[32,32],[-32,32],[32,-32],[-32,-32]]
      .map(([dx,dy])=>({x:Math.max(16,Math.min(304,e.x+dx)),y:Math.max(16,Math.min(204,e.y+dy))}));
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
  const busy=['ready','running'].includes(game.phase);
  $('wait').disabled=$('gather').disabled=$('scene').disabled=$('mirror').disabled=busy;
  $('life').textContent='生命 '+game.player.hp+'/6';
  $('time').textContent=game.phase==='ready'?'準備 '+game.countdown.toFixed(1)+' 秒':game.phase==='running'?'穿冷卻 '+Math.max(0,game.combat.cooldown).toFixed(1)+' 秒':'';
  $('state').textContent=game.phase==='idle'?'選擇等待或聚合，兩組同時長。':game.phase==='ready'?'準備：'+(game.attempted?'聚後穿':'等待後穿'):!game.attempted?'未施放聚':game.applied?'聚 '+game.applied+' 名'+(game.gather?' · 拉向字心':' · 位移結束'):'聚：無合格目標';
  $('result').textContent=game.phase==='done'?(game.lastCast?'穿 命中 '+game.lastCast.count+' 名':'尚未施放穿')+' · 生命 '+game.player.hp+'/6':'結果將於穿擊後保留';
}
function frame(now){const dt=Math.min(.05,Math.max(0,(now-previous)/1000));previous=now;game.update(dt,input());render();requestAnimationFrame(frame);}
render();requestAnimationFrame(frame);
