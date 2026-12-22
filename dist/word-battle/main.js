import {WordBattle,WORDS,ARENA} from './model.js?v=f2d18c1a8e30dc41';
const $=id=>document.getElementById(id);
const canvas=$('arena'),ctx=canvas.getContext('2d');
const keys=new Set(),pointers=new Map();
let game=null,last=performance.now();
const directions={left:['a','arrowleft'],right:['d','arrowright'],up:['w','arrowup'],down:['s','arrowdown']};
const pressed=dir=>directions[dir].some(key=>keys.has(key))||[...pointers.values()].includes(dir);
function begin(mode='classic',manualWall=false){
  game=new WordBattle({mode,manualWall});keys.clear();pointers.clear();last=performance.now();
  $('intro').hidden=true;$('battle').hidden=false;sync();
}
$('start').onclick=()=>begin();
$('start-escape').onclick=()=>begin('escape');
$('start-return-trial').onclick=()=>begin('return-trial');
$('start-return-trial-upper').onclick=()=>begin('return-trial-upper');
$('start-wall-control').onclick=()=>begin('wall-pierce-control',$('manual-wall').checked);
$('start-wall-pierce').onclick=()=>begin('wall-pierce',$('manual-wall').checked);
$('retry').onclick=()=>begin(game?.mode||'classic',Boolean(game?.wallTrial?.manual));
$('queue-pierce').onclick=()=>{game?.select('pierce');sync();};
$('back-to-intro').onclick=()=>{game=null;keys.clear();pointers.clear();$('battle').hidden=true;$('intro').hidden=false;};
for(const button of document.querySelectorAll('[data-focus]'))button.onclick=()=>{game?.choose(button.dataset.focus);sync();};
for(const button of document.querySelectorAll('[data-word]'))button.onclick=()=>{game?.select(button.dataset.word);sync();};
for(const button of document.querySelectorAll('[data-dir]')){
  button.onpointerdown=e=>{e.preventDefault();button.setPointerCapture(e.pointerId);pointers.set(e.pointerId,button.dataset.dir);};
  button.onpointerup=button.onpointercancel=button.onlostpointercapture=e=>pointers.delete(e.pointerId);
}
window.addEventListener('keydown',e=>{
  if(!game||game.status!=='playing')return;
  const key=e.key.toLowerCase();
  if(Object.values(directions).flat().includes(key)){e.preventDefault();keys.add(key);}
  if(['1','2','3','4','5','6','7','8'].includes(key)){game.select({'1':'slash','2':'pierce','3':'burn','4':'firewall','5':'ice','6':'seal','7':'lure','8':'return'}[key]);sync();}
});
window.addEventListener('keyup',e=>keys.delete(e.key.toLowerCase()));
window.addEventListener('blur',()=>{keys.clear();pointers.clear();});
document.addEventListener('visibilitychange',()=>{keys.clear();pointers.clear();last=performance.now();});
function sync(){
  if(!game)return;
  const trial=game.wallTrial;
  $('controls').hidden=Boolean(trial);
  $('manual-wall-controls').hidden=!(trial?.manual&&trial.hits===null);
  $('queue-pierce').disabled=!game.canSelect('pierce');
  $('queue-pierce').textContent=trial?.queued?'已預選穿':'預選／施放穿（2）';
  $('manual-wall-time').textContent='經過 '+game.time.toFixed(1)+' 秒';
  $('wave').textContent=trial?(game.ready>1e-9?'準備 '+game.ready.toFixed(1)+' 秒':trial.hits!==null?'火牆穿擊對照完成':trial.manual&&!trial.queued&&game.combat.cooldown<=0?'可施放穿：等待選招':'穿倒數 '+Math.max(0,game.combat.cooldown).toFixed(1)+' 秒'):
    game.returnTrial?(game.ready>1e-9?'準備 '+game.ready.toFixed(1)+' 秒':'返刃路徑對照'):
    game.escape?(game.ready>1e-9?'準備 '+game.ready.toFixed(1)+' 秒':'逃脫剩餘 '+Math.max(0,game.escape.duration-game.time).toFixed(1)+' 秒'):'魔潮 '+game.wave+'/3';
  $('hp').textContent='生命 '+game.player.hp+'/'+game.player.maxHp;
  // A skill choice does not reset the shared attack timer. Expose the actual remaining wait.
  const showCooldown=game.mode==='classic'&&['firewall','burn'].includes(game.combat.focus);
  $('shared-cooldown').hidden=!showCooldown;
  $('shared-cooldown').textContent=game.status==='playing'?'共用冷卻 '+(Math.ceil(Math.max(0,game.combat.cooldown)*10)/10).toFixed(1)+' 秒':'共用冷卻 —';
  $('remaining').textContent='敵人 '+game.enemies.length;$('kills').textContent=trial?(trial.withWall?'有牆組':'無牆組'):game.returnTrial?'側方影：'+(game.returnTrial.side.maxHp-game.returnTrial.side.hp)+' 次命中':game.escape?'目標：離':'擊倒 '+game.kills;
  $('classic-help').hidden=Boolean(game.escape||game.returnTrial||trial);$('wall-trial-help').hidden=!trial;$('escape-help').hidden=!game.escape;$('return-trial-help').hidden=!game.returnTrial;
  if(game.returnTrial)$('return-trial-help').textContent=game.mode==='return-trial-upper'?'上側鏡像：影在上方。可先沿用向下走位，再重試從倒數時按住「↑」直到比較完成。比較側方影命中次數，並非勝負。':'倒數後自動擲出一枚返刃。第一次站定。第二次從倒數時就按住「↓」直到比較完成。觀察側方「影」的命中次數；兩種操作都可完成。';
  const cast=game.lastCast;
  $('last').textContent=cast?'最近施放：'+WORDS[cast.word].glyph+(cast.placed?' 已築起':cast.count?(cast.word==='burn'?' 附著 ':' 命中 ')+cast.count+' 名':cast.word==='burn'?' 未附著':' 未命中'):'移動避開敵人';
  if(cast&&['ice','seal'].includes(cast.word))
    $('last').textContent='最近施放：'+WORDS[cast.word].glyph+(cast.count?' '+(cast.word==='ice'?'減速':'束縛')+' 1 名':cast.word==='ice'?' 未減速':cast.reason==='range'?' 未封住（施放時超出範圍）':' 未封住');
  if(cast?.word==='lure')$('last').textContent='最近施放：誘影'+(cast.count?' 引開 1 名':' 未引開');
  if(cast?.word==='return')$('last').textContent='最近施放：返 '+(cast.finished?(cast.caught?'已收回':'已結束'):'已擲出')+'（命中 '+cast.count+' 次）';
  const blade=game.returnBlade;
  $('return-state').textContent=blade?'返 · '+(blade.phase==='out'?'去程':'回程，追向暮（目前位置）')+' · 去程 '+blade.outHits+' / 回程 '+blade.backHits+' 次':'';
  $('lure-state').textContent=game.lure?'誘影 · 引開 1 名 · '+game.lure.remaining.toFixed(1)+' 秒':'';
  const cold=game.enemies.map(e=>game.coldOf(e)).find(Boolean);
  $('cold-state').textContent=cold?(cold.stage==='ice'?'冰 · 減速 65%':'封 · 停止移動')+' · '+cold.remaining.toFixed(1)+' 秒'+(cold.stage==='ice'?(game.canSelect('seal')?' · 可預選封（6）'+(game.sealInRange()?' · 目前在範圍內，施放時判定':' · 目前太遠（封需 95 單位內），施放時判定'):' · 這次來不及封，等下次冰'):''):
    game.combat.focus==='ice'?'先用冰（5），成功後用封（6）':'';
  const burns=game.enemies.map(e=>game.burnOf(e)).filter(Boolean);
  $('burn-state').textContent=burns.length?'燃燒 '+burns.length+' 名 · 剩餘 '+burns.reduce((sum,b)=>sum+b.remainingTicks,0)+' 跳':'';
  $('wall-state').textContent=game.wall?'火牆剩餘 '+game.wall.remaining.toFixed(1)+' 秒':'';
  if(trial){
    $('last').textContent=trial.hits!==null?'最近施放：穿 命中 '+trial.hits+' 名':
      game.ready>1e-9?'暮固定位置，三名敵人同一起點':trial.withWall?'先築牆，等共用冷卻再穿':'不築牆，等待相同時間再穿';
    $('wall-state').textContent=game.wall?'火牆剩餘 '+game.wall.remaining.toFixed(1)+' 秒':
      trial.withWall&&trial.wallExpiredAt!==null?'火牆已消失':trial.withWall?'':'無牆對照';
  }
  const preview=game.mode==='classic'&&game.status==='playing'&&game.combat.word==='pierce'&&$('show-pierce-preview').checked?game.piercePreview():null;
  $('pierce-preview').hidden=!preview;
  $('pierce-preview').textContent=preview?'此刻瞄準：'+(preview.type==='wolf'?'狼':'影')+' '+preview.hp+' HP；穿每擊 '+preview.damage+'；此刻可命中 '+preview.count+' 名（施放時重算）':'';
  const word=WORDS[game.combat.word];
  $('active').textContent='目前：'+word.glyph+' · '+({slash:'近身扇面',pierce:'直線貫穿',burn:'單體持續傷害',firewall:'阻隔與接觸傷害',ice:'單體減速',seal:'束縛已冰敵人',lure:'引開一名追兵',return:'去回程各命中一次'}[game.combat.word]);
  if(trial&&trial.hits===null)$('active').textContent=game.ready>1e-9?'即將開始':trial.manual&&!trial.queued?'尚未預選穿（冷卻後仍可等待）':'下一招：穿（共用冷卻）';
  $('choice').hidden=game.status!=='upgrade';$('end').hidden=!['victory','dead'].includes(game.status);
  $('result').textContent=trial?('比較完成：'+(trial.withWall?'火牆後穿':'等待後穿')+' 命中 '+trial.hits+' 名；火牆傷害 '+trial.wallDamage+(trial.manual&&trial.pierceAt!==null?'；施放於 '+trial.pierceAt.toFixed(2)+' 秒':'')):
    game.returnTrial?('比較完成：去程 '+(game.returnTrial.shot?.outHits||0)+' 次／回程 '+(game.returnTrial.shot?.backHits||0)+' 次；側方影 '+(game.returnTrial.side.maxHp-game.returnTrial.side.hp)+' 次命中'):
    game.escape?(game.status==='victory'?'冰封走位試煉完成':'逃脫失敗：遭追上或逾時'):(game.status==='victory'?'暮林試煉完成':'暮林吞沒了你');
  for(const button of document.querySelectorAll('[data-word]')){
    button.disabled=!game.canSelect(button.dataset.word);
    const w=button.dataset.word;
    button.hidden=game.returnTrial?w!=='return':game.escape? !['slash','ice','seal'].includes(w):((['ice','seal'].includes(w)&&game.combat.focus!=='ice')||(w==='lure'&&game.combat.focus!=='lure')||(w==='return'&&game.combat.focus!=='return'));
    button.setAttribute('aria-pressed',String(button.dataset.word===game.combat.word));
  }
}
const fontFamily='"Noto Sans CJK TC","Microsoft JhengHei","PingFang TC",sans-serif';
function glyph(text,x,y,color,scale,size=26){
  ctx.font='700 '+(size/scale)+'px '+fontFamily;
  ctx.textAlign='center';ctx.textBaseline='middle';
  ctx.lineWidth=3/scale;ctx.strokeStyle='#0a120d';ctx.strokeText(text,x,y);
  ctx.fillStyle=color;ctx.fillText(text,x,y);
}
// Keep the label separate from actors while the ring stays at the true lure point.
// Distances here are CSS pixels, independent of world collision and device DPR.
function lureLabel(lure,scale){
  const actors=[game.player,...game.enemies];
  const candidates=[[0,0],[58,0],[-58,0],[0,58],[0,-58],[50,48],[-50,48],[50,-48],[-50,-48]];
  let best=null,bestClearance=-Infinity;
  for(const [dx,dy] of candidates){
    const x=Math.max(29/scale,Math.min(ARENA.width-29/scale,lure.x+dx/scale));
    const y=Math.max(17/scale,Math.min(ARENA.height-17/scale,lure.y+dy/scale));
    // Reserve space for actor text, health, contact rings and overhead status.
    const clearance=Math.min(...actors.map(a=>Math.max(Math.abs(x-a.x)*scale-47,(y-a.y)*scale-39,(a.y-y)*scale-58)));
    if(clearance>=0)return {x,y};
    if(clearance>bestClearance){best={x,y};bestClearance=clearance;}
  }
  return best; // crowded scenes: use the least overlapping candidate
}
function render(){
  if(!game)return;
  const w=canvas.clientWidth,h=canvas.clientHeight,dpr=Math.min(2,window.devicePixelRatio||1);
  if(!w||!h)return;
  if(canvas.width!==Math.round(w*dpr)||canvas.height!==Math.round(h*dpr)){
    canvas.width=Math.round(w*dpr);canvas.height=Math.round(h*dpr);
  }
  ctx.setTransform(dpr,0,0,dpr,0,0);ctx.fillStyle='#0b130e';ctx.fillRect(0,0,w,h);
  const scale=Math.min((w-8)/ARENA.width,(h-8)/ARENA.height);
  ctx.translate((w-ARENA.width*scale)/2,(h-ARENA.height*scale)/2);ctx.scale(scale,scale);
  ctx.save();ctx.beginPath();ctx.rect(0,0,ARENA.width,ARENA.height);ctx.clip();
  ctx.fillStyle='#162a1d';ctx.fillRect(0,0,ARENA.width,ARENA.height);
  ctx.strokeStyle='#38513a';ctx.lineWidth=.4;
  for(let x=0;x<=ARENA.width;x+=20){ctx.beginPath();ctx.moveTo(x,0);ctx.lineTo(x,ARENA.height);ctx.stroke();}
  for(let y=0;y<=ARENA.height;y+=20){ctx.beginPath();ctx.moveTo(0,y);ctx.lineTo(ARENA.width,y);ctx.stroke();}
  if(game.escape){
    const {x,y,radius}=game.escape;
    ctx.beginPath();ctx.arc(x,y,radius,0,2*Math.PI);ctx.fillStyle='#c3eb9c33';ctx.fill();ctx.strokeStyle='#c3eb9c';ctx.lineWidth=1.5;ctx.stroke();
    glyph('離',x,y,'#c3eb9c',scale,26);
  }
  const wall=game.wall;
  if(wall){
    const spec=WORDS.firewall;
    ctx.save();ctx.translate(wall.x,wall.y);ctx.rotate(wall.angle);
    ctx.fillStyle=spec.color+'40';ctx.strokeStyle=spec.color;ctx.lineWidth=1.5;
    ctx.fillRect(-spec.halfWidth,-spec.halfLength,2*spec.halfWidth,2*spec.halfLength);
    ctx.strokeRect(-spec.halfWidth,-spec.halfLength,2*spec.halfWidth,2*spec.halfLength);ctx.restore();
    // Two upright glyphs follow the long axis; actor and warning layers remain on top.
    for(const [ch,t] of [['火',-18],['牆',18]])
      glyph(ch,wall.x-Math.sin(wall.angle)*t,wall.y+Math.cos(wall.angle)*t,spec.color,scale,26);
  }
  const lure=game.lure;
  if(lure){
    const target=game.enemies.find(e=>e.ecsEntityId===lure.targetId);
    ctx.save();ctx.strokeStyle=WORDS.lure.color;ctx.lineWidth=1.5/scale;ctx.setLineDash([4/scale,4/scale]);
    if(target){
      ctx.beginPath();ctx.moveTo(target.x,target.y);ctx.lineTo(lure.x,lure.y);ctx.stroke();
      const dx=lure.x-target.x,dy=lure.y-target.y,d=Math.hypot(dx,dy);
      if(d*scale>25){
        // Arrow on the route, pointing toward the actual destination.
        const ux=dx/d,uy=dy/d,x=target.x+dx*.5,y=target.y+dy*.5;
        ctx.setLineDash([]);ctx.beginPath();
        ctx.moveTo(x+ux*5/scale,y+uy*5/scale);
        ctx.lineTo(x-ux*5/scale-uy*4/scale,y-uy*5/scale+ux*4/scale);
        ctx.moveTo(x+ux*5/scale,y+uy*5/scale);
        ctx.lineTo(x-ux*5/scale+uy*4/scale,y-uy*5/scale-ux*4/scale);ctx.stroke();
        ctx.setLineDash([4/scale,4/scale]);
      }
    }
    ctx.beginPath();ctx.arc(lure.x,lure.y,18/scale,0,2*Math.PI);ctx.stroke();
    const label=lureLabel(lure,scale);
    if(Math.hypot(label.x-lure.x,label.y-lure.y)*scale>1){
      ctx.setLineDash([]);ctx.beginPath();ctx.moveTo(lure.x,lure.y);ctx.lineTo(label.x,label.y);ctx.stroke();
    }
    ctx.restore();
    glyph('誘影',label.x,label.y,WORDS.lure.color,scale,26);
  }
  const blade=game.returnBlade;
  if(blade){
    const color=WORDS.return.color,target=blade.phase==='out'?blade.end:game.player;
    ctx.save();ctx.strokeStyle=color;ctx.lineWidth=1.5/scale;
    ctx.beginPath();ctx.arc(blade.x,blade.y,WORDS.return.radius,0,2*Math.PI);ctx.stroke();
    // Return guide is the current heading, not a predicted trajectory or hit area.
    const dx=target.x-blade.x,dy=target.y-blade.y,d=Math.hypot(dx,dy);
    if(d>1e-9){
      const ux=dx/d,uy=dy/d;
      if(blade.phase==='back'){
        // Keep the guide outside the glyphs; omit it when the blade is about to be caught.
        if(d*scale>=50){
          const start=19/scale,tip=d-19/scale;
          const x=blade.x+ux*tip,y=blade.y+uy*tip;
          ctx.setLineDash([4/scale,4/scale]);ctx.beginPath();ctx.moveTo(blade.x+ux*start,blade.y+uy*start);ctx.lineTo(x,y);ctx.stroke();
          ctx.setLineDash([]);ctx.beginPath();ctx.moveTo(x-ux*7/scale-uy*4/scale,y-uy*7/scale+ux*4/scale);ctx.lineTo(x,y);ctx.lineTo(x-ux*7/scale+uy*4/scale,y-uy*7/scale-ux*4/scale);ctx.stroke();
        }
      }else{
        const reach=Math.min(d,24/scale);
        ctx.beginPath();ctx.moveTo(blade.x,blade.y);ctx.lineTo(blade.x+ux*reach,blade.y+uy*reach);ctx.stroke();
      }
    }
    ctx.restore();
    glyph('返',blade.x,blade.y,color,scale,26);
  }
  const f=game.effect;
  if(f&&['burn','ice','seal'].includes(f.word)){
    // The cast links to one affected enemy; it is not an area hit.
    if(f.target){
      ctx.strokeStyle=WORDS[f.word].color;ctx.lineWidth=1.5;ctx.beginPath();ctx.moveTo(f.x,f.y);ctx.lineTo(f.target.x,f.target.y);ctx.stroke();
    }
  }else if(f){
    const spec=WORDS[f.word],progress=f.age/f.duration;
    ctx.save();ctx.translate(f.x,f.y);ctx.rotate(f.angle);
    ctx.fillStyle=spec.color+'29';ctx.strokeStyle=spec.color;ctx.lineWidth=1.5;
    ctx.beginPath();
    if(f.word==='slash'){ctx.moveTo(0,0);ctx.arc(0,0,spec.range,-spec.halfAngle,spec.halfAngle);ctx.closePath();}
    else ctx.rect(0,-spec.halfWidth,spec.range,spec.halfWidth*2);
    ctx.fill();ctx.stroke();ctx.restore();
    const offset=f.word==='slash'?spec.range*.78:24+(spec.range-24)*progress;
    // Attack text stays upright even when the hit region rotates.
    glyph(spec.glyph,f.x+Math.cos(f.angle)*offset,f.y+Math.sin(f.angle)*offset-12/scale,spec.color,scale);
  }
  for(const e of game.enemies){
    glyph(e.type==='wolf'?'狼':'影',e.x,e.y,e.hit?'#fff2cc':e.type==='wolf'?'#ffab9b':'#cdb7ff',scale);
  }
  glyph('暮',game.player.x,game.player.y,game.invulnerable?'#fff2cc':'#a7f3a4',scale,28);
  // Status indicators are composited after all actor text, never hidden by glyph paint.
  for(const e of game.enemies){
    const barW=18/scale,barY=e.y+19/scale;
    ctx.fillStyle='#080f0b';ctx.fillRect(e.x-barW/2,barY,barW,3/scale);
    ctx.fillStyle='#f08c79';ctx.fillRect(e.x-barW/2,barY,barW*e.hp/e.maxHp,3/scale);
    const burn=game.burnOf(e);
    const cold=game.coldOf(e);
    if(burn)glyph('燃'+burn.remainingTicks,e.x-(cold?17/scale:0),e.y-22/scale,WORDS.burn.color,scale,18);
    if(lure?.targetId===e.ecsEntityId)glyph('誘',e.x+(burn?19/scale:0),e.y-26/scale,WORDS.lure.color,scale,26);
    if(cold)glyph(WORDS[cold.stage].glyph,e.x+(burn?19/scale:0),e.y-26/scale,WORDS[cold.stage].color,scale,26);
  }
  for(const e of game.enemies){
    if(!game.returnTrial&&!game.wallTrial&&Math.hypot(e.x-game.player.x,e.y-game.player.y)<34){
      ctx.strokeStyle='#ffa166';ctx.lineWidth=2/scale;ctx.beginPath();ctx.arc(e.x,e.y,17/scale,0,2*Math.PI);ctx.stroke();
    }
  }
  ctx.restore();
}
function frame(now){
  const dt=Math.min(.05,(now-last)/1000);last=now;
  if(game&&!document.hidden){
    game.update(dt,{x:Number(pressed('right'))-Number(pressed('left')),y:Number(pressed('down'))-Number(pressed('up'))});
    sync();render();
  }
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
