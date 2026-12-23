import {test,expect} from '@playwright/test';
const primary='{"version":2,"equipment":{"weapon":2,"armor":1,"boots":0},"gold":123,"best":90,"wins":0,"relic":"none"}';
const backup='{ "version":2, "equipment":{"weapon":1,"armor":0,"boots":0},"gold":45,"best":60,"wins":0,"relic":"none" }';
const key='lineage-survivor-v1';
for(const viewport of [{width:390,height:780},{width:844,height:390}]){
  test('word battle through camp, actual glyph raster and isolated saves '+viewport.width,async({page},testInfo)=>{
    await page.setViewportSize(viewport);
    const errors=[];page.on('pageerror',error=>errors.push(error.message));
    await page.addInitScript(()=>{
      window.wordGlyphs={};window.wordWarningPixels=0;
      const nativeStroke=CanvasRenderingContext2D.prototype.stroke;
      CanvasRenderingContext2D.prototype.stroke=function(...args){
        const result=nativeStroke.apply(this,args);
        // The orange contact warning is composited after actor glyphs.
        if(this.canvas.id==='arena'&&this.strokeStyle==='#ffa166'&&!window.wordWarningPixels){
          const bytes=this.getImageData(0,0,this.canvas.width,this.canvas.height).data;
          let count=0;
          for(let i=0;i<bytes.length;i+=4){
            if(Math.abs(bytes[i]-255)<18&&Math.abs(bytes[i+1]-161)<18&&Math.abs(bytes[i+2]-102)<18)count++;
          }
          if(count>10)window.wordWarningPixels=count;
        }
        return result;
      };
      const native=CanvasRenderingContext2D.prototype.fillText;
      CanvasRenderingContext2D.prototype.fillText=function(text,x,y,...args){
        const result=native.call(this,text,x,y,...args);
        if(this.canvas.id==='arena'&&['暮','狼','影','斬','穿'].includes(text)&&!window.wordGlyphs[text]){
          const t=this.getTransform(),size=parseFloat(this.font.match(/([\d.]+)px/)?.[1])*Math.hypot(t.a,t.b)/(devicePixelRatio||1);
          const cx=t.a*x+t.c*y+t.e,cy=t.b*x+t.d*y+t.f,r=16*(devicePixelRatio||1);
          const left=Math.max(0,Math.floor(cx-r)),top=Math.max(0,Math.floor(cy-r));
          const width=Math.min(this.canvas.width-left,Math.ceil(2*r)),height=Math.min(this.canvas.height-top,Math.ceil(2*r));
          if(width>0&&height>0){
            const color=this.fillStyle, rgb=color.match(/^#([0-9a-f]{6})$/i)?.[1];
            if(rgb){
              const channels=[0,2,4].map(i=>parseInt(rgb.slice(i,i+2),16));
              const pixels=this.getImageData(left,top,width,height).data;
              let count=0;for(let i=0;i<pixels.length;i+=4)if(channels.every((c,j)=>Math.abs(c-pixels[i+j])<18))count++;
              if(count>5)window.wordGlyphs[text]={size,count};
            }
          }
        }
        return result;
      };
    });
    await page.goto('/');
    await page.evaluate(({key,primary,backup})=>{localStorage.setItem(key,primary);localStorage.setItem(key+'-backup',backup);},{key,primary,backup});
    await page.reload();
    await expect(page.locator('#save-note')).toContainText('123 金幣');
    await page.getByRole('link',{name:'字戰原型（獨立試玩，不寫入傳承）'}).click();
    await expect(page).toHaveURL(/word-battle\/$/);
    await page.getByRole('button',{name:'進入字戰'}).click();
    await expect(page.locator('#arena')).toBeVisible();
    await expect.poll(()=>page.evaluate(()=>window.wordWarningPixels)).toBeGreaterThan(10);
    await expect(page.locator('#last')).toHaveText('最近施放：斬 命中 2 名');
    await expect(page.locator('#choice')).toBeVisible();
    await testInfo.attach('slash-'+viewport.width,{body:await page.screenshot(),contentType:'image/png'});
    await page.getByRole('button',{name:'穿精進 · 直線傷害 2'}).click();
    await expect(page.locator('#last')).toHaveText('最近施放：穿 命中 2 名');
    await expect(page.locator('#remaining')).toHaveText('敵人 1');
    await expect(page.locator('#pierce-preview')).toBeHidden();
    await expect(page.locator('[data-word=slash]')).toBeEnabled();
    await expect.poll(()=>page.evaluate(()=>Object.keys(window.wordGlyphs).sort())).toEqual(['暮','狼','影','斬','穿'].sort());
    const glyphs=await page.evaluate(()=>window.wordGlyphs);
    for(const value of Object.values(glyphs)){expect(value.size).toBeGreaterThanOrEqual(25);expect(value.count).toBeGreaterThan(5);}
    // Detect missing-glyph boxes: actual font raster masks must differ for all five words.
    const masks=await page.evaluate(()=>{
      const c=document.createElement('canvas');c.width=c.height=48;
      const g=c.getContext('2d');g.font='700 26px "Noto Sans CJK TC","Microsoft JhengHei","PingFang TC",sans-serif';g.textAlign='center';g.textBaseline='middle';
      return ['暮','狼','影','斬','穿','\uFFFD','\u{10FFFF}'].map(ch=>{
        g.clearRect(0,0,48,48);g.fillText(ch,24,24);
        const bytes=g.getImageData(0,0,48,48).data;return Array.from(bytes.filter((_,i)=>i%4===3)).join(',');
      });
    });
    expect(new Set(masks.slice(0,5)).size).toBe(5);
    for(const mask of masks.slice(0,5)){expect(mask).not.toBe(masks[5]);expect(mask).not.toBe(masks[6]);}
    await testInfo.attach('pierce-'+viewport.width,{body:await page.screenshot(),contentType:'image/png'});
    await page.locator('[data-word=slash]').click();
    await expect(page.locator('#active')).toContainText('近身扇面');
    await page.keyboard.down('d');await page.waitForTimeout(200);await page.keyboard.up('d');
    const stored=()=>page.evaluate(key=>[localStorage.getItem(key),localStorage.getItem(key+'-backup')],key);
    expect(await stored()).toEqual([primary,backup]);
    await page.getByRole('link',{name:'返回原版營地'}).click();
    await expect(page.locator('#save-note')).toContainText('123 金幣');
    await expect(page.locator('#equipment')).toContainText('武器 ＋2');
    expect(await stored()).toEqual([primary,backup]);
    expect(errors).toEqual([]);
  });
}

test.describe('word battle mobile touch input',()=>{
  test.use({isMobile:true,hasTouch:true,deviceScaleFactor:2});
  for(const viewport of [{width:390,height:780},{width:844,height:390}]){
    test('touch hold, release, cancel and select 穿 '+viewport.width,async({page},testInfo)=>{
      await page.setViewportSize(viewport);
      const errors=[];page.on('pageerror',e=>errors.push(e.message));
      // Observe the actual player draw call, not a production debug API or a simulated position.
      await page.addInitScript(()=>{
        window.wordPlayerFrame=null;window.wordTouchEvents=[];
        const fill=CanvasRenderingContext2D.prototype.fillText;
        CanvasRenderingContext2D.prototype.fillText=function(text,x,y,...args){
          const result=fill.call(this,text,x,y,...args);
          if(this.canvas.id==='arena'&&text==='暮'){
            window.wordPlayerFrame={x,y,n:(window.wordPlayerFrame?.n??0)+1};
          }
          return result;
        };
        for(const type of ['pointerdown','pointerup','pointercancel']){
          document.addEventListener(type,e=>{
            if(e.pointerType==='touch'&&e.target.closest?.('[data-dir="right"]'))window.wordTouchEvents.push(type);
          },true);
        }
      });
      // Control only time, not the model or inputs; run real animation frames between native touch events.
      await page.clock.install();
      await page.goto('/');
      await page.evaluate(({key,primary,backup})=>{localStorage.setItem(key,primary);localStorage.setItem(key+'-backup',backup);},{key,primary,backup});
      await page.reload();
      await expect(page.locator('#save-note')).toContainText('123 金幣');
      await page.getByRole('link',{name:'字戰原型（獨立試玩，不寫入傳承）'}).tap();
      await expect(page).toHaveURL(/word-battle\/$/);
      await page.clock.pauseAt(new Date(await page.evaluate(()=>Date.now())+1000));
      const client=await page.context().newCDPSession(page);
      // Same Chromium Input.dispatchTouchEvent path as touch.spec.js.
      const dispatch=(type,points=[])=>client.send('Input.dispatchTouchEvent',{
        type,touchPoints:points.map(({x,y})=>({x,y,radiusX:1,radiusY:1,force:1}))
      });
      const centre=async locator=>{
        await locator.scrollIntoViewIfNeeded();
        const b=await locator.boundingBox();expect(b).not.toBeNull();
        return {x:b.x+b.width/2,y:b.y+b.height/2};
      };
      const tap=async locator=>{
        await dispatch('touchStart',[await centre(locator)]);
        await dispatch('touchEnd');
        await page.clock.runFor(32);
      };
      const position=()=>page.evaluate(()=>window.wordPlayerFrame);
      try{
        await tap(page.getByRole('button',{name:'進入字戰'}));
        await expect(page.locator('#arena')).toBeVisible();
        const right=page.getByRole('button',{name:'向右'});
        await expect(right).toHaveCSS('touch-action','none');
        const before=await position();expect(before).not.toBeNull();
        for(const ending of ['touchEnd','touchCancel']){
          const start=await position();
          await dispatch('touchStart',[await centre(right)]);
          await page.clock.runFor(128);
          const moving=await position();
          expect(moving.x).toBeGreaterThan(start.x+5);
          expect(moving.y).toBeCloseTo(start.y,5);
          await dispatch(ending);
          await page.clock.runFor(112);
          const stopped=await position();
          expect(stopped.n).toBeGreaterThan(moving.n+3);
          expect(stopped.x).toBeCloseTo(moving.x,5);
          expect(stopped.y).toBeCloseTo(moving.y,5);
          // A frozen upgrade or dead run must not count as stopping input.
          await expect(page.locator('#choice')).toBeHidden();
          await expect(page.locator('#end')).toBeHidden();
        }
        expect(await page.evaluate(()=>window.wordTouchEvents)).toEqual(['pointerdown','pointerup','pointerdown','pointercancel']);
        await page.clock.runFor(1800);
        await expect(page.locator('#choice')).toBeVisible();
        await tap(page.getByRole('button',{name:'斬精進 · 扇面傷害 2'}));
        await expect(page.locator('[data-word=slash]')).toHaveAttribute('aria-pressed','true');
        await tap(page.getByRole('button',{name:'穿：直線貫穿'}));
        await expect(page.locator('[data-word=pierce]')).toHaveAttribute('aria-pressed','true');
        await expect(page.locator('#active')).toContainText('直線貫穿');
        await page.clock.runFor(720);
        await expect(page.locator('#last')).toHaveText('最近施放：穿 命中 2 名');
        // Slash was focused, so two aligned enemies take one damage each and survive.
        await expect(page.locator('#remaining')).toHaveText('敵人 3');
        await testInfo.attach('touch-pierce-'+viewport.width,{body:await page.screenshot(),contentType:'image/png'});
      }finally{
        await dispatch('touchCancel').catch(()=>{});
        await client.detach();
      }
      const stored=()=>page.evaluate(key=>[localStorage.getItem(key),localStorage.getItem(key+'-backup')],key);
      expect(await stored()).toEqual([primary,backup]);
      await page.getByRole('link',{name:'返回原版營地'}).tap();
      await expect(page.locator('#save-note')).toContainText('123 金幣');
      await expect(page.locator('#equipment')).toContainText('武器 ＋2');
      expect(await stored()).toEqual([primary,backup]);
      expect(errors).toEqual([]);
    });
  }
});

test.describe('word battle timed burn',()=>{
  test.use({isMobile:true,hasTouch:true,deviceScaleFactor:2,viewport:{width:390,height:780}});
  test('normal camp unlocks 燃, ticks visibly and survives switching',async({page},testInfo)=>{
    const errors=[];page.on('pageerror',e=>errors.push(e.message));
    await page.addInitScript(()=>{
      window.burnGlyphs={};
      const fill=CanvasRenderingContext2D.prototype.fillText;
      CanvasRenderingContext2D.prototype.fillText=function(text,x,y,...args){
        const result=fill.call(this,text,x,y,...args);
        if(this.canvas.id==='arena'&&/^燃[123]$/.test(text)&&!window.burnGlyphs[text]){
          const t=this.getTransform(),cx=t.a*x+t.c*y+t.e,cy=t.b*x+t.d*y+t.f;
          const dpr=Math.min(2,devicePixelRatio||1),r=24*dpr;
          const left=Math.max(0,Math.floor(cx-r)),top=Math.max(0,Math.floor(cy-r));
          const width=Math.min(this.canvas.width-left,Math.ceil(2*r)),height=Math.min(this.canvas.height-top,Math.ceil(2*r));
          if(width>0&&height>0){
            const pixels=this.getImageData(left,top,width,height).data;
            let count=0;for(let i=0;i<pixels.length;i+=4)if(Math.abs(pixels[i]-255)<18&&Math.abs(pixels[i+1]-152)<18&&Math.abs(pixels[i+2]-105)<18)count++;
            if(count>10)window.burnGlyphs[text]=count;
          }
        }
        return result;
      };
    });
    await page.clock.install();
    await page.goto('/');
    await page.evaluate(({key,primary,backup})=>{localStorage.setItem(key,primary);localStorage.setItem(key+'-backup',backup);},{key,primary,backup});
    await page.reload();
    await expect(page.locator('#save-note')).toContainText('123 金幣');
    await page.getByRole('link',{name:'字戰原型（獨立試玩，不寫入傳承）'}).tap();
    await expect(page).toHaveURL(/word-battle\/$/);
    await page.clock.pauseAt(new Date(await page.evaluate(()=>Date.now())+1000));
    const tap=async locator=>{
      await locator.scrollIntoViewIfNeeded();
      const b=await locator.boundingBox();expect(b).not.toBeNull();
      await page.touchscreen.tap(b.x+b.width/2,b.y+b.height/2);
      await page.clock.runFor(32);
    };
    await tap(page.getByRole('button',{name:'進入字戰'}));
    await expect(page.locator('[data-word=burn]')).toBeDisabled();
    await page.clock.runFor(800);
    await expect(page.locator('#choice')).toBeVisible();
    await expect(page.locator('[data-focus=burn]')).toBeVisible();
    await tap(page.getByRole('button',{name:'斬精進 · 扇面傷害 2'}));
    await tap(page.getByRole('button',{name:'燃：單體持續傷害'}));
    await expect(page.locator('[data-word=burn]')).toHaveAttribute('aria-pressed','true');
    await page.clock.runFor(700);
    await expect(page.locator('#last')).toHaveText('最近施放：燃 附著 1 名');
    await expect(page.locator('#burn-state')).toHaveText('燃燒 1 名 · 剩餘 3 跳');
    await expect(page.locator('#remaining')).toHaveText('敵人 3');
    await page.clock.runFor(400);
    await expect(page.locator('#burn-state')).toHaveText('燃燒 1 名 · 剩餘 2 跳');
    await expect(page.locator('#remaining')).toHaveText('敵人 3');
    const glyphs=await page.evaluate(()=>window.burnGlyphs);
    expect(glyphs['燃3']).toBeGreaterThan(10);
    expect(glyphs['燃2']).toBeGreaterThan(10);
    const masks=await page.evaluate(()=>{
      const c=document.createElement('canvas');c.width=c.height=48;
      const g=c.getContext('2d');g.font='700 26px "Noto Sans CJK TC","Microsoft JhengHei","PingFang TC",sans-serif';g.textAlign='center';g.textBaseline='middle';
      return ['燃','\uFFFD','\u{10FFFF}'].map(ch=>{
        g.clearRect(0,0,48,48);g.fillText(ch,24,24);
        return Array.from(g.getImageData(0,0,48,48).data.filter((_,i)=>i%4===3)).join(',');
      });
    });
    expect(masks[0]).not.toBe(masks[1]);expect(masks[0]).not.toBe(masks[2]);
    await testInfo.attach('burn-countdown',{body:await page.screenshot(),contentType:'image/png'});
    await tap(page.getByRole('button',{name:'斬：近身扇面'}));
    await page.clock.runFor(400);
    await expect(page.locator('#burn-state')).toHaveText('');
    await expect(page.locator('#remaining')).toHaveText('敵人 2');
    const stored=()=>page.evaluate(key=>[localStorage.getItem(key),localStorage.getItem(key+'-backup')],key);
    expect(await stored()).toEqual([primary,backup]);
    await page.getByRole('link',{name:'返回原版營地'}).tap();
    await expect(page.locator('#save-note')).toContainText('123 金幣');
    expect(await stored()).toEqual([primary,backup]);
    expect(errors).toEqual([]);
  });
});

test('HUD distinguishes selected word, last cast, and a subsequent real miss',async({page})=>{
  await page.setViewportSize({width:390,height:780});
  await page.addInitScript(()=>{
    window.wordSlashFrames=0;
    const fill=CanvasRenderingContext2D.prototype.fillText;
    CanvasRenderingContext2D.prototype.fillText=function(text,x,y,...args){
      const result=fill.call(this,text,x,y,...args);
      if(this.canvas.id==='arena'&&text==='斬')window.wordSlashFrames++;
      return result;
    };
  });
  await page.clock.install();
  await page.goto('/');
  await page.getByRole('link',{name:'字戰原型（獨立試玩，不寫入傳承）'}).click();
  await page.clock.pauseAt(new Date(await page.evaluate(()=>Date.now())+1000));
  await page.getByRole('button',{name:'進入字戰'}).click();
  await page.clock.runFor(800);
  await expect(page.locator('#choice')).toBeVisible();
  await page.getByRole('button',{name:'穿精進 · 直線傷害 2'}).click();
  await page.clock.runFor(750);
  await expect(page.locator('#last')).toHaveText('最近施放：穿 命中 2 名');
  await expect(page.locator('#remaining')).toHaveText('敵人 1');
  await page.locator('[data-word=slash]').click();
  await expect(page.locator('#active')).toHaveText('目前：斬 · 近身扇面');
  await expect(page.locator('#last')).toHaveText('最近施放：穿 命中 2 名');
  const before=await page.evaluate(()=>window.wordSlashFrames);
  await page.keyboard.down('a');
  await page.clock.runFor(1050);
  await page.keyboard.up('a');
  await expect(page.locator('#last')).toHaveText('最近施放：斬 未命中');
  await expect(page.locator('#remaining')).toHaveText('敵人 1');
  await expect(page.locator('#end')).toBeHidden();
  expect(await page.evaluate(()=>window.wordSlashFrames)).toBeGreaterThan(before);
});

for(const viewport of [{width:390,height:780},{width:844,height:390}]){
  test('firewall composition through normal entry, visible wall and blocked enemy '+viewport.width,async({page},testInfo)=>{
    await page.setViewportSize(viewport);
    await page.addInitScript(()=>{
      window.wallGlyphs={};window.wolfX=null;
      const fill=CanvasRenderingContext2D.prototype.fillText;
      CanvasRenderingContext2D.prototype.fillText=function(text,x,y,...args){
        const result=fill.call(this,text,x,y,...args);
        if(this.canvas.id==='arena'){
          if(text==='狼'){
            // First wolf is the aligned target, second is the flank. Collect per frame via 暮 below.
            (window.wolves??=[]).push(x);
          }
          if(text==='暮'){window.wolfX=window.wolves?.[0];window.wolves=[];}
          if(['火','牆'].includes(text)){
            const t=this.getTransform(),cx=t.a*x+t.c*y+t.e,cy=t.b*x+t.d*y+t.f;
            const l=Math.max(0,Math.floor(cx-14)),top=Math.max(0,Math.floor(cy-14));
            const w=Math.min(28,this.canvas.width-l),h=Math.min(28,this.canvas.height-top);
            if(w>0&&h>0){
              const data=this.getImageData(l,top,w,h).data;let n=0;
              for(let i=0;i<data.length;i+=4)if(Math.abs(data[i]-247)<12&&Math.abs(data[i+1]-177)<12&&Math.abs(data[i+2]-78)<12)n++;
              if(n>5)window.wallGlyphs[text]=n;
            }
          }
        }
        return result;
      };
    });
    await page.clock.install();
    await page.goto('/');
    await page.evaluate(({key,primary,backup})=>{localStorage.setItem(key,primary);localStorage.setItem(key+'-backup',backup);},{key,primary,backup});
    await page.reload();
    await expect(page.locator('#save-note')).toContainText('123 金幣');
    await page.getByRole('link',{name:'字戰原型（獨立試玩，不寫入傳承）'}).click();
    await page.clock.pauseAt(new Date(await page.evaluate(()=>Date.now())+1000));
    await page.getByRole('button',{name:'進入字戰'}).click();
    await expect(page.locator('[data-word=firewall]')).toBeDisabled();
    await expect(page.locator('#shared-cooldown')).toBeHidden();
    await page.clock.runFor(800);
    await page.locator('[data-focus=firewall]').click();
    await expect(page.locator('[data-word=firewall]')).toHaveAttribute('aria-pressed','true');
    await page.clock.runFor(950);
    await expect(page.locator('#last')).toHaveText('最近施放：火牆 已築起');
    await expect(page.locator('#wall-state')).toContainText('火牆剩餘');
    const glyphs=await page.evaluate(()=>window.wallGlyphs);
    expect(glyphs['火']).toBeGreaterThan(5);expect(glyphs['牆']).toBeGreaterThan(5);
    // Ensure the two glyphs are not merely differently positioned missing-character boxes.
    const masks=await page.evaluate(()=>{
      const canvas=document.createElement('canvas');canvas.width=canvas.height=48;
      const ctx=canvas.getContext('2d');ctx.font='700 26px "Noto Sans CJK TC","Microsoft JhengHei","PingFang TC",sans-serif';
      ctx.textAlign='center';ctx.textBaseline='middle';
      return ['火','牆','暮','\uFFFD','\u{10FFFF}'].map(ch=>{
        ctx.clearRect(0,0,48,48);ctx.fillText(ch,24,24);
        return Array.from(ctx.getImageData(0,0,48,48).data.filter((_,i)=>i%4===3)).join(',');
      });
    });
    expect(new Set(masks.slice(0,3)).size).toBe(3);
    for(const mask of masks.slice(0,2)){expect(mask).not.toBe(masks[3]);expect(mask).not.toBe(masks[4]);}
    const x=await page.evaluate(()=>window.wolfX);
    await page.clock.runFor(70);
    expect(await page.evaluate(()=>window.wolfX)).toBeCloseTo(x,3);
    await testInfo.attach('firewall-'+viewport.width,{body:await page.screenshot(),contentType:'image/png'});
    const cooldown=page.locator('#shared-cooldown');
    await expect(cooldown).toHaveText(/^共用冷卻 [12]\.\d 秒$/);
    const beforeSwitch=await cooldown.textContent();
    await page.locator('[data-word=slash]').click();
    await expect(cooldown).toHaveText(beforeSwitch); // paused clock; selection must not reset the timer
    await expect(page.locator('#wall-state')).toContainText('火牆剩餘');
    await page.clock.runFor(600);
    await expect(page.locator('#kills')).toHaveText('擊倒 3');
    await page.clock.runFor(1300);
    await expect(page.locator('#wall-state')).toHaveText('');
    await expect(cooldown).toHaveText(/^共用冷卻 0\.[1-9] 秒$/);
    await expect(page.locator('#last')).toHaveText('最近施放：火牆 已築起');
    await page.clock.runFor(800);
    await expect(page.locator('#last')).toContainText('最近施放：斬');
    const stored=()=>page.evaluate(key=>[localStorage.getItem(key),localStorage.getItem(key+'-backup')],key);
    expect(await stored()).toEqual([primary,backup]);
    await page.getByRole('link',{name:'返回原版營地'}).click();
    await expect(page.locator('#save-note')).toContainText('123 金幣');
    expect(await stored()).toEqual([primary,backup]);
  });
}


test('firewall then slash with real movement in both later waves',async({page},testInfo)=>{
  await page.setViewportSize({width:390,height:780});
  const errors=[];page.on('pageerror',e=>errors.push(e.message));
  await page.addInitScript(()=>{
    window.wordPositions=null;
    let wolves=[];
    const fill=CanvasRenderingContext2D.prototype.fillText;
    CanvasRenderingContext2D.prototype.fillText=function(text,x,y,...args){
      const result=fill.call(this,text,x,y,...args);
      if(this.canvas.id==='arena'){
        if(text==='狼')wolves.push({x,y});
        if(text==='暮'){window.wordPositions={player:{x,y},wolves};wolves=[];}
      }
      return result;
    };
  });
  await page.clock.install();
  await page.goto('/');
  await page.evaluate(({key,primary,backup})=>{
    localStorage.setItem(key,primary);localStorage.setItem(key+'-backup',backup);
  },{key,primary,backup});
  await page.reload();
  await expect(page.locator('#save-note')).toContainText('123 金幣');
  await page.getByRole('link',{name:'字戰原型（獨立試玩，不寫入傳承）'}).click();
  await page.clock.pauseAt(new Date(await page.evaluate(()=>Date.now())+1000));
  await page.getByRole('button',{name:'進入字戰'}).click();
  await page.clock.runFor(800);
  await expect(page.locator('#choice')).toBeVisible();
  await page.locator('[data-focus=firewall]').click();
  await page.clock.runFor(950);
  await expect(page.locator('#wave')).toHaveText('魔潮 2/3');
  await expect(page.locator('#last')).toHaveText('最近施放：火牆 已築起');
  const positions=()=>page.evaluate(()=>window.wordPositions);
  const move=async(key,ms)=>{
    await page.keyboard.down(key);
    try{await page.clock.runFor(ms);}finally{await page.keyboard.up(key);}
  };
  await page.locator('[data-word=slash]').click();
  const before=await positions();
  await move('w',240);
  const after=await positions();
  expect(after.player.y).toBeLessThan(before.player.y-10);
  expect(after.wolves[0].y).toBeLessThan(before.wolves[0].y-.1);
  expect(after.wolves[0].x).toBeCloseTo(before.wolves[0].x,2);
  await expect(page.locator('#wall-state')).toContainText('火牆剩餘');
  await testInfo.attach('wave2-slide',{body:await page.screenshot(),contentType:'image/png'});
  await move('s',240);
  // Let real automatic slash casts clear wave two; never mutate model state.
  for(let i=0;i<40&&(await page.locator('#wave').textContent())==='魔潮 2/3';i++)
    await page.clock.runFor(200);
  await expect(page.locator('#wave')).toHaveText('魔潮 3/3');
  await expect(page.locator('#end')).toBeHidden();
  await page.locator('[data-word=firewall]').click();
  for(let i=0;i<15&&!(await page.locator('#wall-state').textContent());i++)
    await page.clock.runFor(100);
  await expect(page.locator('#last')).toHaveText('最近施放：火牆 已築起');
  await expect(page.locator('#wall-state')).toContainText('火牆剩餘');
  await page.locator('[data-word=slash]').click();
  const third=await positions();
  await move('w',320);
  expect((await positions()).player.y).toBeLessThan(third.player.y-15);
  await expect(page.locator('#active')).toHaveText('目前：斬 · 近身扇面');
  await expect(page.locator('#wall-state')).toContainText('火牆剩餘');
  await testInfo.attach('wave3-wall-and-slash',{body:await page.screenshot(),contentType:'image/png'});
  await page.clock.runFor(2400);
  await expect(page.locator('#last')).toContainText('最近施放：斬');
  await expect(page.locator('#wall-state')).toHaveText('');
  await expect(page.locator('#end')).toBeHidden();
  const stored=()=>page.evaluate(key=>[localStorage.getItem(key),localStorage.getItem(key+'-backup')],key);
  expect(await stored()).toEqual([primary,backup]);
  await page.getByRole('link',{name:'返回原版營地'}).click();
  await expect(page.locator('#save-note')).toContainText('123 金幣');
  expect(await stored()).toEqual([primary,backup]);
  expect(errors).toEqual([]);
});


for(const viewport of [{width:390,height:780},{width:844,height:390}]){
  test.describe('touch-capable ice and seal '+viewport.width,()=>{
    test.use({hasTouch:true});
    test('ice then seal through ordinary camp entry, control and expiry '+viewport.width,async({page},testInfo)=>{
      await page.setViewportSize(viewport);
      const errors=[];page.on('pageerror',err=>errors.push(err.message));
      await page.addInitScript(()=>{
        window.coldFrame=null;window.coldGlyphs={};let enemies=[];
        const fill=CanvasRenderingContext2D.prototype.fillText;
        CanvasRenderingContext2D.prototype.fillText=function(text,x,y,...args){
          const result=fill.call(this,text,x,y,...args);
          if(this.canvas.id==='arena'){
            if(['狼','影'].includes(text))enemies.push({x,y});
            if(text==='暮'){window.coldFrame={player:{x,y},enemies};enemies=[];}
            if(['冰','封'].includes(text)){
              const t=this.getTransform(),cx=t.a*x+t.c*y+t.e,cy=t.b*x+t.d*y+t.f;
              const r=14*Math.min(2,devicePixelRatio||1);
              const l=Math.max(0,Math.floor(cx-r)),top=Math.max(0,Math.floor(cy-r));
              const w=Math.min(Math.ceil(2*r),this.canvas.width-l),h=Math.min(Math.ceil(2*r),this.canvas.height-top);
              const channels=text==='冰'?[158,220,255]:[182,184,255];
              if(w>0&&h>0){
                const pixels=this.getImageData(l,top,w,h).data;let n=0;
                for(let i=0;i<pixels.length;i+=4)if(channels.every((c,j)=>Math.abs(c-pixels[i+j])<15))n++;
                if(n>5)window.coldGlyphs[text]=n;
              }
            }
          }
          return result;
        };
      });
      await page.clock.install();
      await page.goto('/');
      await page.evaluate(({key,primary,backup})=>{localStorage.setItem(key,primary);localStorage.setItem(key+'-backup',backup);},{key,primary,backup});
      await page.reload();
      await expect(page.locator('#save-note')).toContainText('123 金幣');
      await page.getByRole('link',{name:'字戰原型（獨立試玩，不寫入傳承）'}).click();
      await page.clock.pauseAt(new Date(await page.evaluate(()=>Date.now())+1000));
      await page.getByRole('button',{name:'進入字戰'}).click();
      await page.clock.runFor(800);
      await expect(page.locator('#choice')).toBeVisible();
      await page.locator('[data-focus=ice]').tap();
      await page.locator('[data-word=slash]').tap();
      await page.locator('[data-word=ice]').tap();
      await expect(page.locator('[data-word=ice]')).toHaveAttribute('aria-pressed','true');
      await expect(page.locator('[data-word=seal]')).toBeDisabled();
      await page.clock.runFor(720);
      await expect(page.locator('#last')).toHaveText('最近施放：冰 減速 1 名');
      await expect(page.locator('#cold-state')).toContainText('減速 65%');
      await expect(page.locator('#cold-state')).toContainText('可預選封（6）');
      await expect(page.locator('[data-word=seal]')).toBeEnabled();
      const frame=()=>page.evaluate(()=>window.coldFrame);
      const a=await frame();await page.clock.runFor(400);const b=await frame();
      const slow=a.enemies[0].x-b.enemies[0].x,normal=a.enemies[1].x-b.enemies[1].x;
      expect(slow).toBeGreaterThan(.8);expect(normal).toBeGreaterThan(3);
      expect(slow/normal).toBeCloseTo(.35,1);
      await testInfo.attach('ice-'+viewport.width,{body:await page.screenshot(),contentType:'image/png'});
      await page.locator('[data-word=seal]').tap();
      await page.clock.runFor(520);
      await expect(page.locator('#last')).toHaveText('最近施放：封 束縛 1 名');
      await expect(page.locator('#cold-state')).toContainText('停止移動');
      const c=await frame();
      await page.keyboard.down('w');
      try{await page.clock.runFor(240);}finally{await page.keyboard.up('w');}
      const d=await frame();
      expect(d.enemies[0]).toEqual(c.enemies[0]);
      expect(d.enemies[1].x).toBeLessThan(c.enemies[1].x-1);
      expect(d.player.y).toBeLessThan(c.player.y-10);
      expect(await page.evaluate(()=>window.coldGlyphs['冰'])).toBeGreaterThan(5);
      expect(await page.evaluate(()=>window.coldGlyphs['封'])).toBeGreaterThan(5);
      const masks=await page.evaluate(()=>{
        const canvas=document.createElement('canvas');canvas.width=canvas.height=48;
        const ctx=canvas.getContext('2d');ctx.font='700 26px "Noto Sans CJK TC","Microsoft JhengHei","PingFang TC",sans-serif';
        ctx.textAlign='center';ctx.textBaseline='middle';
        return ['冰','封','暮','\uFFFD','\u{10FFFF}'].map(ch=>{
          ctx.clearRect(0,0,48,48);ctx.fillText(ch,24,24);
          return Array.from(ctx.getImageData(0,0,48,48).data.filter((_,i)=>i%4===3)).join(',');
        });
      });
      expect(new Set(masks.slice(0,3)).size).toBe(3);
      for(const mask of masks.slice(0,2)){expect(mask).not.toBe(masks[3]);expect(mask).not.toBe(masks[4]);}
      await testInfo.attach('seal-'+viewport.width,{body:await page.screenshot(),contentType:'image/png'});
      await page.locator('[data-word=slash]').click();
      await page.clock.runFor(780);
      await expect(page.locator('#cold-state')).toContainText('先用冰');
      const f=await frame();
      expect(Math.hypot(f.enemies[0].x-d.enemies[0].x,f.enemies[0].y-d.enemies[0].y)).toBeGreaterThan(.3);
      await expect(page.locator('#remaining')).toHaveText('敵人 3');
      await expect(page.locator('#active')).toContainText('近身扇面');
      const stored=()=>page.evaluate(key=>[localStorage.getItem(key),localStorage.getItem(key+'-backup')],key);
      expect(await stored()).toEqual([primary,backup]);
      await page.getByRole('link',{name:'返回原版營地'}).click();
      await expect(page.locator('#save-note')).toContainText('123 金幣');
      expect(await stored()).toEqual([primary,backup]);
      expect(errors).toEqual([]);
    });
  });
}


for(const viewport of [{width:390,height:780},{width:844,height:390}]){
  test.describe('seal range feedback '+viewport.width,()=>{
    test.use({hasTouch:true,isMobile:true,deviceScaleFactor:2});
    for(const retreat of [false,true]){
      test('preselect outside range, then '+(retreat?'retreat and miss':'stop and seal')+' '+viewport.width,async({page},testInfo)=>{
        await page.setViewportSize(viewport);
        await page.addInitScript(()=>{
          let enemies=[];window.rangeFrame=null;
          const fill=CanvasRenderingContext2D.prototype.fillText;
          CanvasRenderingContext2D.prototype.fillText=function(text,x,y,...args){
            const result=fill.call(this,text,x,y,...args);
            if(this.canvas.id==='arena'){
              if(['狼','影'].includes(text))enemies.push({x,y});
              if(text==='暮'){window.rangeFrame={player:{x,y},enemies};enemies=[];}
            }
            return result;
          };
        });
        await page.clock.install();await page.goto('/');
        await page.evaluate(({key,primary,backup})=>{localStorage.setItem(key,primary);localStorage.setItem(key+'-backup',backup);},{key,primary,backup});
        await page.reload();await expect(page.locator('#save-note')).toContainText('123 金幣');
        await page.getByRole('link',{name:'字戰原型（獨立試玩，不寫入傳承）'}).tap();
        await expect(page).toHaveURL(/word-battle\/$/);
        await page.clock.pauseAt(new Date(await page.evaluate(()=>Date.now())+1000));
        const client=await page.context().newCDPSession(page);
        const dispatch=(type,touchPoints=[])=>client.send('Input.dispatchTouchEvent',{type,touchPoints});
        const centre=async locator=>{
          await locator.scrollIntoViewIfNeeded();const b=await locator.boundingBox();expect(b).not.toBeNull();
          return {x:b.x+b.width/2,y:b.y+b.height/2,radiusX:1,radiusY:1,force:1};
        };
        const left=page.getByRole('button',{name:'向左'});
        const hold=async()=>dispatch('touchStart',[await centre(left)]);
        const release=()=>dispatch('touchEnd');
        const frame=()=>page.evaluate(()=>window.rangeFrame);
        const range=async()=>{const f=await frame(),e=f.enemies[0];return Math.hypot(e.x-f.player.x,e.y-f.player.y);};
        try{
          await page.getByRole('button',{name:'進入字戰'}).tap();await page.clock.runFor(800);
          await expect(page.locator('#choice')).toBeVisible();
          await page.locator('[data-focus=ice]').tap();
          await hold();await page.clock.runFor(450);await release();await page.clock.runFor(270);
          await expect(page.locator('#last')).toHaveText('最近施放：冰 減速 1 名');
          expect(await range()).toBeLessThan(95);
          await hold();
          for(let i=0;i<30&&(await range())<=95;i++)await page.clock.runFor(16);
          await release();
          expect(await range()).toBeGreaterThan(95);expect(await range()).toBeLessThan(97);
          await expect(page.locator('#cold-state')).toContainText('可預選封（6）');
          await expect(page.locator('#cold-state')).toContainText('目前太遠');
          const seal=page.locator('[data-word=seal]');await expect(seal).toBeEnabled();
          await seal.tap();await expect(seal).toHaveAttribute('aria-pressed','true');
          await testInfo.attach('preselect-outside-'+viewport.width,{body:await page.screenshot(),contentType:'image/png'});
          if(retreat)await hold();
          for(let i=0;i<40&&!(await page.locator('#last').textContent()).startsWith('最近施放：封');i++)await page.clock.runFor(25);
          if(retreat)await release();
          if(retreat){
            expect(await range()).toBeGreaterThan(95);
            await expect(page.locator('#last')).toHaveText('最近施放：封 未封住（施放時超出範圍）');
            await expect(page.locator('#cold-state')).toContainText('減速 65%');
          }else{
            expect(await range()).toBeLessThanOrEqual(95);
            await expect(page.locator('#last')).toHaveText('最近施放：封 束縛 1 名');
            await expect(page.locator('#cold-state')).toContainText('停止移動');
          }
          await expect(page.locator('#remaining')).toHaveText('敵人 3');await expect(page.locator('#end')).toBeHidden();
          await testInfo.attach('seal-range-'+retreat+'-'+viewport.width,{body:await page.screenshot(),contentType:'image/png'});
        }finally{await dispatch('touchCancel').catch(()=>{});await client.detach();}
        const stored=()=>page.evaluate(key=>[localStorage.getItem(key),localStorage.getItem(key+'-backup')],key);
        expect(await stored()).toEqual([primary,backup]);
        await page.getByRole('link',{name:'返回原版營地'}).tap();await expect(page.locator('#save-note')).toContainText('123 金幣');
        expect(await stored()).toEqual([primary,backup]);
      });
    }
  });
}


for(const viewport of [{width:390,height:780},{width:844,height:390}]){
  test.describe('optional escape trial '+viewport.width,()=>{
    test.use({hasTouch:true,isMobile:true,deviceScaleFactor:2});
    test('standing, walking and ice-seal escape via ordinary entry '+viewport.width,async({page},testInfo)=>{
      await page.setViewportSize(viewport);
      const errors=[];page.on('pageerror',err=>errors.push(err.message));
      await page.addInitScript(()=>{
        window.escapeFrame=null;let enemies=[];
        window.escapeEvents=[];
        const record=e=>window.escapeEvents.push([e.type,e.target?.id||e.target?.dataset?.dir||e.target?.nodeName]);
        for(const event of ['pointerdown','pointerup','pointercancel','lostpointercapture','click'])document.addEventListener(event,record,true);
        window.addEventListener('blur',record);
        document.addEventListener('visibilitychange',record);
        const fill=CanvasRenderingContext2D.prototype.fillText;
        CanvasRenderingContext2D.prototype.fillText=function(ch,x,y,...args){
          const result=fill.call(this,ch,x,y,...args);
          if(this.canvas.id==='arena'){
            if(ch==='離')window.escapeExit={x,y};
            if(['狼','影'].includes(ch))enemies.push({x,y});
            if(ch==='暮'){window.escapeFrame={player:{x,y},enemies};enemies=[];}
          }
          return result;
        };
      });
      await page.clock.install();await page.goto('/');
      await page.evaluate(({key,primary,backup})=>{localStorage.setItem(key,primary);localStorage.setItem(key+'-backup',backup);},{key,primary,backup});
      await page.reload();await expect(page.locator('#save-note')).toContainText('123 金幣');
      await page.getByRole('link',{name:'字戰原型（獨立試玩，不寫入傳承）'}).tap();
      await expect(page).toHaveURL(/word-battle\/$/);
      await page.clock.pauseAt(new Date(await page.evaluate(()=>Date.now())+1000));
      const client=await page.context().newCDPSession(page);
      const dispatch=(type,touchPoints=[])=>client.send('Input.dispatchTouchEvent',{type,touchPoints});
      const right=page.getByRole('button',{name:'向右'});
      const hold=async()=>{
        await right.scrollIntoViewIfNeeded();const b=await right.boundingBox();expect(b).not.toBeNull();
        await dispatch('touchStart',[{x:b.x+b.width/2,y:b.y+b.height/2,radiusX:1,radiusY:1,force:1}]);
      };
      const release=()=>dispatch('touchEnd');
      const frame=()=>page.evaluate(()=>window.escapeFrame);
      const readEscape=()=>page.evaluate(()=>({
        wave:document.getElementById('wave').textContent,
        hp:document.getElementById('hp').textContent,
        visible:!document.getElementById('end').hidden,
        result:document.getElementById('result').textContent,
        player:window.escapeFrame.player,
        events:window.escapeEvents.slice(-12)
      }));
      try{
        await page.getByRole('button',{name:'冰封走位試煉'}).tap();
        await page.clock.runFor(100);
        const start=await frame();
        expect(start.player).toEqual({x:85,y:110});
        expect(await page.evaluate(()=>window.escapeExit)).toEqual({x:270,y:110});
        await expect(page.locator('#wave')).toContainText('準備');
        await page.clock.runFor(2700);
        await expect(page.locator('#end')).toBeVisible();
        await expect(page.locator('#result')).toHaveText('逃脫失敗：遭追上或逾時');
        expect((await frame()).player).toEqual(start.player);

        await page.locator('#retry').tap();
        await page.locator('[data-word=slash]').tap();
        await hold();await page.clock.runFor(1900);await release();
        await hold();await page.clock.runFor(2000);await release();
        await expect(page.locator('#end')).toBeVisible();
        await expect(page.locator('#result')).toHaveText('逃脫失敗：遭追上或逾時');
        expect((await frame()).player.x).toBeGreaterThan(start.player.x+50);
        await expect(page.locator('#hp')).toHaveText('生命 0/1');

        await page.locator('#retry').tap();
        await expect(page.locator('[data-word=ice]')).toHaveAttribute('aria-pressed','true');
        await hold();await page.clock.runFor(1900);await release();
        await expect(page.locator('#last')).toHaveText('最近施放：冰 減速 1 名');
        await expect(page.locator('[data-word=seal]')).toBeEnabled();
        await page.locator('[data-word=seal]').tap();
        await hold();await page.clock.runFor(900);
        await expect(page.locator('#last')).toHaveText('最近施放：封 束縛 1 名');
        const a=await frame();await page.clock.runFor(250);const b=await frame();
        expect(b.enemies[0]).toEqual(a.enemies[0]);
        expect(b.enemies[1]).not.toEqual(a.enemies[1]);
        expect(b.player.x).toBeGreaterThan(a.player.x+10);
        await testInfo.attach('escape-seal-'+viewport.width,{body:await page.screenshot(),contentType:'image/png'});
        await page.clock.runFor(1300);
        const beforeRelease=await readEscape();
        await release();
        const afterRelease=await readEscape();
        expect(beforeRelease,JSON.stringify({beforeRelease,afterRelease})).toMatchObject({visible:true,result:'冰封走位試煉完成'});
        expect(afterRelease,JSON.stringify({beforeRelease,afterRelease})).toMatchObject({visible:true,result:'冰封走位試煉完成'});
        await expect(page.locator('#result')).toHaveText('冰封走位試煉完成');
        await expect(page.locator('#hp')).toHaveText('生命 1/1');
        expect((await frame()).player.x).toBeGreaterThanOrEqual(256);
        await page.locator('#back-to-intro').tap();
        await page.getByRole('button',{name:'進入字戰',exact:true}).tap();
        await expect(page.locator('#wave')).toHaveText('魔潮 1/3');
        await expect(page.locator('#hp')).toHaveText('生命 6/6');
        await expect(page.locator('[data-word=pierce]')).toBeVisible();
        await expect(page.locator('[data-word=ice]')).toBeHidden();
      }finally{await dispatch('touchCancel').catch(()=>{});await client.detach();}
      const stored=()=>page.evaluate(key=>[localStorage.getItem(key),localStorage.getItem(key+'-backup')],key);
      expect(await stored()).toEqual([primary,backup]);
      await page.getByRole('link',{name:'返回原版營地'}).tap();await expect(page.locator('#save-note')).toContainText('123 金幣');
      expect(await stored()).toEqual([primary,backup]);expect(errors).toEqual([]);
    });
  });
}

for(const viewport of [{width:390,height:780},{width:844,height:390}]){
  test.describe('lure flow '+viewport.width,()=>{
    test.use({hasTouch:true,isMobile:true,deviceScaleFactor:2});
    test('normal camp, lure redirects, switches attack and preserves saves '+viewport.width,async({page},testInfo)=>{
      await page.setViewportSize(viewport);
      const errors=[];page.on('pageerror',e=>errors.push(e.message));
      await page.addInitScript(()=>{
        let enemies=[];window.lureFrame=null;window.lureGlyph=null;
        const proto=CanvasRenderingContext2D.prototype;
        const transform=proto.setTransform,arc=proto.arc,move=proto.moveTo,line=proto.lineTo;
        proto.setTransform=function(...args){
          if(this.canvas.id==='arena')window.lureVisual={label:null,marker:null,point:null,route:[],scale:0};
          return transform.apply(this,args);
        };
        proto.arc=function(x,y,r,...args){
          if(this.canvas.id==='arena'&&this.strokeStyle==='#e6a9f0'&&this.getLineDash().length){
            window.lureVisual.point={x,y};
            window.lureVisual.scale=18/r;
          }
          return arc.call(this,x,y,r,...args);
        };
        for(const [name,original] of [['moveTo',move],['lineTo',line]]){
          proto[name]=function(x,y){
            if(this.canvas.id==='arena'&&this.strokeStyle==='#e6a9f0'&&this.getLineDash().length)
              window.lureVisual.route.push({x,y});
            return original.call(this,x,y);
          };
        }
        const fill=proto.fillText;
        CanvasRenderingContext2D.prototype.fillText=function(ch,x,y,...args){
          const result=fill.call(this,ch,x,y,...args);
          if(this.canvas.id==='arena'){
            if(ch==='誘影'){window.lureGlyph={x,y};window.lureVisual.label={x,y};}
            if(ch==='誘')window.lureVisual.marker={x,y};
            if(ch==='狼'||ch==='影')enemies.push({x,y});
            if(ch==='暮'){window.lureFrame={player:{x,y},enemies};enemies=[];}
          }
          return result;
        };
      });
      await page.clock.install();await page.goto('/');
      await page.evaluate(({key,primary,backup})=>{localStorage.setItem(key,primary);localStorage.setItem(key+'-backup',backup);},{key,primary,backup});
      await page.reload();await expect(page.locator('#save-note')).toContainText('123 金幣');
      await page.getByRole('link',{name:'字戰原型（獨立試玩，不寫入傳承）'}).tap();
      await expect(page).toHaveURL(/word-battle\/$/);
      await page.clock.pauseAt(new Date(await page.evaluate(()=>Date.now())+1000));
      await page.getByRole('button',{name:'進入字戰',exact:true}).tap();
      await page.clock.runFor(800);await expect(page.locator('#choice')).toBeVisible();
      await page.locator('[data-focus=lure]').tap();
      await page.clock.runFor(800);
      await expect(page.locator('#last')).toHaveText('最近施放：誘影 引開 1 名');
      await expect(page.locator('#lure-state')).toContainText('引開 1 名');
      const a=await page.evaluate(()=>({frame:window.lureFrame,point:window.lureGlyph}));
      expect(a.point).not.toBeNull();
      const visual=await page.evaluate(()=>window.lureVisual);
      expect(visual.point).not.toBeNull();
      expect(visual.route[0]).toEqual(a.frame.enemies[0]);
      expect(visual.route[1]).toEqual(visual.point);
      expect(visual.marker.x).toBeCloseTo(a.frame.enemies[0].x,5);
      expect(visual.marker.y+26/visual.scale).toBeCloseTo(a.frame.enemies[0].y,5);
      // The normal second wave puts another wolf next to the actual phantom.
      // The text must move away without moving the destination or losing the marker.
      expect(Math.hypot(visual.point.x-a.frame.enemies[2].x,visual.point.y-a.frame.enemies[2].y)*visual.scale).toBeLessThan(30);
      expect(visual.label).not.toEqual(visual.point);
      for(const actor of [a.frame.player,...a.frame.enemies]){
        const dx=Math.abs(visual.label.x-actor.x)*visual.scale;
        const dy=(visual.label.y-actor.y)*visual.scale;
        expect(Math.max(dx-47,dy-39,-dy-58)).toBeGreaterThanOrEqual(-.001);
      }
      const masks=await page.evaluate(()=>{
        const c=document.createElement('canvas');c.width=c.height=48;
        const g=c.getContext('2d');g.font='700 26px "Noto Sans CJK TC","Microsoft JhengHei","PingFang TC",sans-serif';g.textAlign='center';g.textBaseline='middle';
        return ['誘','影','\uFFFD','\u{10FFFF}'].map(ch=>{
          g.clearRect(0,0,48,48);g.fillText(ch,24,24);
          return Array.from(g.getImageData(0,0,48,48).data.filter((_,i)=>i%4===3)).join(',');
        });
      });
      expect(masks[0]).not.toBe(masks[1]);expect(masks[0]).not.toBe(masks[2]);expect(masks[0]).not.toBe(masks[3]);
      await page.locator('[data-word=slash]').tap();
      const client=await page.context().newCDPSession(page);
      const left=page.getByRole('button',{name:'向左'});
      await left.scrollIntoViewIfNeeded();const box=await left.boundingBox();expect(box).not.toBeNull();
      try{
        await client.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x:box.x+box.width/2,y:box.y+box.height/2}]});
        await page.clock.runFor(400);
        await client.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
      }finally{await client.send('Input.dispatchTouchEvent',{type:'touchCancel',touchPoints:[]}).catch(()=>{});await client.detach();}
      const b=await page.evaluate(()=>window.lureFrame);
      expect(b.player.x).toBeLessThan(a.frame.player.x-15);
      expect(b.enemies[0].x).toBeGreaterThan(a.frame.enemies[0].x);
      expect(b.enemies[1].x).toBeLessThan(a.frame.enemies[1].x);
      await expect(page.locator('#active')).toContainText('斬');
      await expect(page.locator('#lure-state')).toContainText('引開 1 名');
      await testInfo.attach('lure-'+viewport.width,{body:await page.screenshot(),contentType:'image/png'});
      await page.clock.runFor(1800);await expect(page.locator('#lure-state')).toHaveText('');
      expect(await page.evaluate(()=>window.lureVisual)).toMatchObject({label:null,marker:null,point:null,route:[]});
      const stored=()=>page.evaluate(key=>[localStorage.getItem(key),localStorage.getItem(key+'-backup')],key);
      expect(await stored()).toEqual([primary,backup]);
      await page.getByRole('link',{name:'返回原版營地'}).tap();await expect(page.locator('#save-note')).toContainText('123 金幣');
      expect(await stored()).toEqual([primary,backup]);expect(errors).toEqual([]);
    });
  });
}

for(const viewport of [{width:390,height:780},{width:844,height:390}]){
  test.describe('return blade '+viewport.width,()=>{
    test.use({isMobile:true,hasTouch:true,deviceScaleFactor:2});
    test('normal camp, travelling return blade, switch and move, isolated saves',async({page},testInfo)=>{
      await page.setViewportSize(viewport);
      const errors=[];page.on('pageerror',e=>errors.push(e.message));
      await page.addInitScript(()=>{
        const proto=CanvasRenderingContext2D.prototype,transform=proto.setTransform,fill=proto.fillText;
        proto.setTransform=function(...args){
          if(this.canvas.id==='arena')window.returnFrame={blade:null,player:null,guide:null,arrow:null};
          return transform.apply(this,args);
        };
        const begin=proto.beginPath,move=proto.moveTo,line=proto.lineTo,stroke=proto.stroke;
        let path=[];
        proto.beginPath=function(...args){
          if(this.canvas.id==='arena')path=[];
          return begin.apply(this,args);
        };
        for(const [name,original] of [['moveTo',move],['lineTo',line]]){
          proto[name]=function(x,y){
            if(this.canvas.id==='arena'&&this.strokeStyle==='#f5e88b')path.push({x,y});
            return original.call(this,x,y);
          };
        }
        proto.stroke=function(...args){
          if(this.canvas.id==='arena'&&this.strokeStyle==='#f5e88b'&&window.returnFrame){
            if(this.getLineDash().length&&path.length===2)window.returnFrame.guide=path.slice();
            if(!this.getLineDash().length&&path.length===3)window.returnFrame.arrow=path.slice();
          }
          return stroke.apply(this,args);
        };
        proto.fillText=function(ch,x,y,...args){
          const result=fill.call(this,ch,x,y,...args);
          if(this.canvas.id==='arena'){
            if(ch==='返')window.returnFrame.blade={x,y,size:parseFloat(this.font.match(/([\d.]+)px/)?.[1])*Math.hypot(this.getTransform().a,this.getTransform().b)/(devicePixelRatio||1)};
            if(ch==='暮')window.returnFrame.player={x,y};
          }
          return result;
        };
      });
      await page.clock.install();await page.goto('/');
      await page.evaluate(({key,primary,backup})=>{localStorage.setItem(key,primary);localStorage.setItem(key+'-backup',backup);},{key,primary,backup});
      await page.reload();await expect(page.locator('#save-note')).toContainText('123 金幣');
      await page.getByRole('link',{name:'字戰原型（獨立試玩，不寫入傳承）'}).tap();
      await expect(page).toHaveURL(/word-battle\/$/);
      await page.clock.pauseAt(new Date(await page.evaluate(()=>Date.now())+1000));
      await page.getByRole('button',{name:'進入字戰',exact:true}).tap();
      await page.clock.runFor(800);await expect(page.locator('#choice')).toBeVisible();
      await page.locator('[data-focus=return]').tap();
      await page.clock.runFor(720);
      await expect(page.locator('#return-state')).toHaveText('返 · 去程 · 去程 0 / 回程 0 次');
      const a=await page.evaluate(()=>window.returnFrame);
      expect(a.blade).not.toBeNull();expect(a.blade.size).toBeGreaterThanOrEqual(25);
      expect(a.guide).toBeNull();expect(a.arrow).toBeNull();
      await page.clock.runFor(350);
      const b=await page.evaluate(()=>window.returnFrame);
      expect(b.blade.x).toBeGreaterThan(a.blade.x+25);
      await expect(page.locator('#return-state')).toContainText('去程 1 / 回程 0 次');
      await page.locator('[data-word=slash]').tap();
      const client=await page.context().newCDPSession(page);
      const down=page.getByRole('button',{name:'向下'});
      await down.scrollIntoViewIfNeeded();const box=await down.boundingBox();expect(box).not.toBeNull();
      try{
        await client.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x:box.x+box.width/2,y:box.y+box.height/2}]});
        await page.clock.runFor(550);
        await client.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
      }finally{await client.send('Input.dispatchTouchEvent',{type:'touchCancel',touchPoints:[]}).catch(()=>{});await client.detach();}
      const c=await page.evaluate(()=>window.returnFrame);
      await expect(page.locator('#active')).toContainText('斬');
      await expect(page.locator('#return-state')).toContainText('回程，追向暮');
      expect(c.player.y).toBeGreaterThan(b.player.y+25);
      expect(c.blade.y).toBeGreaterThan(b.blade.y+1);
      // The arrow tracks the CURRENT player, even after switching to slash and moving.
      expect(c.guide).not.toBeNull();expect(c.arrow).not.toBeNull();
      const [start,tip]=c.guide,[wing1,arrowTip,wing2]=c.arrow;
      expect(arrowTip).toEqual(tip);
      const dx=c.player.x-c.blade.x,dy=c.player.y-c.blade.y;
      const cross=p=>dx*(p.y-c.blade.y)-dy*(p.x-c.blade.x);
      expect(Math.abs(cross(start))).toBeLessThan(1e-6);
      expect(Math.abs(cross(tip))).toBeLessThan(1e-6);
      expect((tip.x-start.x)*dx+(tip.y-start.y)*dy).toBeGreaterThan(0);
      expect((tip.x-wing1.x)*dx+(tip.y-wing1.y)*dy).toBeGreaterThan(0);
      expect((tip.x-wing2.x)*dx+(tip.y-wing2.y)*dy).toBeGreaterThan(0);
      const masks=await page.evaluate(()=>{
        const c=document.createElement('canvas');c.width=c.height=48;
        const g=c.getContext('2d');g.font='700 26px "Noto Sans CJK TC","Microsoft JhengHei","PingFang TC",sans-serif';g.textAlign='center';g.textBaseline='middle';
        return ['返','斬','\uFFFD','\u{10FFFF}'].map(ch=>{
          g.clearRect(0,0,48,48);g.fillText(ch,24,24);
          return Array.from(g.getImageData(0,0,48,48).data.filter((_,i)=>i%4===3)).join(',');
        });
      });
      for(const mask of masks.slice(1))expect(masks[0]).not.toBe(mask);
      await testInfo.attach('return-'+viewport.width,{body:await page.screenshot(),contentType:'image/png'});
      await page.clock.runFor(1000);
      await expect(page.locator('#return-state')).toHaveText('');
      const caught=await page.evaluate(()=>window.returnFrame);
      expect(caught.blade).toBeNull();expect(caught.guide).toBeNull();expect(caught.arrow).toBeNull();
      const stored=()=>page.evaluate(key=>[localStorage.getItem(key),localStorage.getItem(key+'-backup')],key);
      expect(await stored()).toEqual([primary,backup]);
      await page.getByRole('link',{name:'返回原版營地'}).tap();await expect(page.locator('#save-note')).toContainText('123 金幣');
      expect(await stored()).toEqual([primary,backup]);expect(errors).toEqual([]);
    });
  });
}


for(const viewport of [{width:390,height:780},{width:844,height:390}]){
  test.describe('optional return comparison '+viewport.width,()=>{
    test.use({isMobile:true,hasTouch:true,deviceScaleFactor:2});
    test('same start, standing then moving, actual side hit and stable result',async({page},testInfo)=>{
      await page.setViewportSize(viewport);
      const errors=[];page.on('pageerror',e=>errors.push(e.message));
      await page.clock.install();await page.goto('/');
      await page.evaluate(({key,primary,backup})=>{localStorage.setItem(key,primary);localStorage.setItem(key+'-backup',backup);},{key,primary,backup});
      await page.reload();await expect(page.locator('#save-note')).toContainText('123 金幣');
      await page.getByRole('link',{name:'字戰原型（獨立試玩，不寫入傳承）'}).tap();
      await expect(page).toHaveURL(/word-battle\/$/);
      await page.clock.pauseAt(new Date(await page.evaluate(()=>Date.now())+1000));
      await page.getByRole('button',{name:'返刃路徑對照',exact:true}).tap();
      await page.clock.runFor(1550);
      await expect(page.locator('#return-state')).toContainText('去程');
      await page.clock.runFor(1800);
      await expect(page.locator('#result')).toHaveText('比較完成：去程 2 次／回程 2 次；側方影 0 次命中');
      await expect(page.locator('#return-state')).toHaveText('');
      await page.getByRole('button',{name:'再次試煉'}).tap();
      await expect(page.locator('#wave')).toContainText('準備');
      const client=await page.context().newCDPSession(page);
      const down=page.getByRole('button',{name:'向下'});
      await down.scrollIntoViewIfNeeded();const box=await down.boundingBox();expect(box).not.toBeNull();
      try{
        await client.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x:box.x+box.width/2,y:box.y+box.height/2}]});
        // Hold the visible direction through countdown, launch, and catch.
        await page.clock.runFor(800);
        await expect(page.locator('#wave')).toContainText('準備');
        await expect(page.locator('#return-state')).toHaveText('');
        await page.clock.runFor(2600);
        await expect(page.locator('#result')).toHaveText(/比較完成：去程 2 次／回程 \d+ 次；側方影 1 次命中/);
        await client.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
      }finally{await client.send('Input.dispatchTouchEvent',{type:'touchCancel',touchPoints:[]}).catch(()=>{});await client.detach();}
      await expect(page.locator('#result')).toContainText('側方影 1 次命中');
      await expect(page.locator('#return-state')).toHaveText('');
      await expect(page.locator('#end')).toBeVisible();
      await testInfo.attach('return-trial-'+viewport.width,{body:await page.screenshot(),contentType:'image/png'});
      await page.getByRole('button',{name:'返回試煉選擇'}).tap();
      await page.getByRole('button',{name:'返刃路徑對照（上側鏡像）',exact:true}).tap();
      await expect(page.locator('#return-trial-help')).toContainText('上側鏡像');
      const hold=async(name,side)=>{
        const c=await page.context().newCDPSession(page);
        const direction=page.getByRole('button',{name});
        await direction.scrollIntoViewIfNeeded();const b=await direction.boundingBox();expect(b).not.toBeNull();
        try{
          await c.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x:b.x+b.width/2,y:b.y+b.height/2}]});
          await page.clock.runFor(3400);
          await expect(page.locator('#result')).toContainText('側方影 '+side+' 次命中');
          await c.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
        }finally{await c.send('Input.dispatchTouchEvent',{type:'touchCancel',touchPoints:[]}).catch(()=>{});await c.detach();}
        await expect(page.locator('#end')).toBeVisible();
        await expect(page.locator('#result')).toContainText('側方影 '+side+' 次命中');
        await expect(page.locator('#return-state')).toHaveText('');
      };
      await hold('向下',0);
      await page.getByRole('button',{name:'再次試煉'}).tap();
      await expect(page.locator('#return-trial-help')).toContainText('上側鏡像');
      await hold('向上',1);
      await testInfo.attach('return-trial-upper-'+viewport.width,{body:await page.screenshot(),contentType:'image/png'});
      const stored=()=>page.evaluate(key=>[localStorage.getItem(key),localStorage.getItem(key+'-backup')],key);
      expect(await stored()).toEqual([primary,backup]);
      await page.getByRole('link',{name:'返回原版營地'}).tap();await expect(page.locator('#save-note')).toContainText('123 金幣');
      expect(await stored()).toEqual([primary,backup]);expect(errors).toEqual([]);
    });
  });
}


for(const viewport of [{width:390,height:780},{width:844,height:390}]){
  test.describe('optional firewall pierce comparison '+viewport.width,()=>{
    test.use({isMobile:true,hasTouch:true,deviceScaleFactor:2});
    test('normal camp, equal wait versus real wall, expiry before pierce and isolated saves',async({page},testInfo)=>{
      await page.setViewportSize(viewport);
      const errors=[];page.on('pageerror',e=>errors.push(e.message));
      await page.addInitScript(()=>{
        const proto=CanvasRenderingContext2D.prototype,transform=proto.setTransform,fill=proto.fillText;
        proto.setTransform=function(...args){
          if(this.canvas.id==='arena')window.wallComparisonGlyphs=[];
          return transform.apply(this,args);
        };
        proto.fillText=function(ch,x,y,...args){
          const result=fill.call(this,ch,x,y,...args);
          if(this.canvas.id==='arena')window.wallComparisonGlyphs.push(ch);
          return result;
        };
      });
      await page.clock.install();await page.goto('/');
      await page.evaluate(({key,primary,backup})=>{localStorage.setItem(key,primary);localStorage.setItem(key+'-backup',backup);},{key,primary,backup});
      await page.reload();await expect(page.locator('#save-note')).toContainText('123 金幣');
      await page.getByRole('link',{name:'字戰原型（獨立試玩，不寫入傳承）'}).tap();
      await expect(page).toHaveURL(/word-battle\/$/);
      await page.clock.pauseAt(new Date(await page.evaluate(()=>Date.now())+1000));
      await page.getByRole('button',{name:'火牆穿擊對照：等待後穿',exact:true}).tap();
      await page.clock.runFor(2000);
      await expect(page.locator('#wave')).toContainText('穿倒數');
      await expect(page.locator('#wall-state')).toHaveText('無牆對照');
      await expect(page.locator('#controls')).toBeHidden();
      await expect(page.locator('#end')).toBeHidden();
      await page.clock.runFor(2400);
      await expect(page.locator('#end')).toBeVisible();
      await expect(page.locator('#result')).toHaveText('比較完成：等待後穿 命中 2 名；火牆傷害 0');
      await expect.poll(()=>page.evaluate(()=>window.wallComparisonGlyphs)).toContain('穿');
      await testInfo.attach('pierce-control-'+viewport.width,{body:await page.screenshot(),contentType:'image/png'});
      await page.getByRole('button',{name:'返回試煉選擇'}).tap();
      await page.getByRole('button',{name:'火牆穿擊對照：火牆後穿',exact:true}).tap();
      await page.clock.runFor(2000);
      await expect(page.locator('#wall-state')).toContainText('火牆剩餘');
      const glyphs=await page.evaluate(()=>window.wallComparisonGlyphs);
      for(const glyph of ['暮','狼','影','火','牆'])expect(glyphs).toContain(glyph);
      await testInfo.attach('wall-active-'+viewport.width,{body:await page.screenshot(),contentType:'image/png'});
      await page.clock.runFor(1600);
      await expect(page.locator('#wall-state')).toHaveText('火牆已消失');
      await expect(page.locator('#wave')).toContainText('穿倒數');
      await expect(page.locator('#end')).toBeHidden();
      const after=await page.evaluate(()=>window.wallComparisonGlyphs);
      for(const glyph of ['火','牆','穿'])expect(after).not.toContain(glyph);
      await page.clock.runFor(800);
      await expect(page.locator('#end')).toBeVisible();
      await expect(page.locator('#result')).toHaveText('比較完成：火牆後穿 命中 3 名；火牆傷害 3');
      await expect.poll(()=>page.evaluate(()=>window.wallComparisonGlyphs)).toContain('穿');
      await page.clock.runFor(800);
      await expect(page.locator('#result')).toHaveText('比較完成：火牆後穿 命中 3 名；火牆傷害 3');
      await testInfo.attach('wall-pierce-'+viewport.width,{body:await page.screenshot(),contentType:'image/png'});
      await page.getByRole('button',{name:'再次試煉'}).tap();
      await expect(page.locator('#wave')).toContainText('準備');
      await page.clock.runFor(4400);
      await expect(page.locator('#result')).toContainText('火牆後穿 命中 3 名');
      await page.getByRole('button',{name:'返回試煉選擇'}).tap();
      await page.locator('#manual-wall').check();
      await page.locator('#start-wall-pierce').tap();
      await page.clock.runFor(1800);
      await page.locator('#queue-pierce').tap();
      await expect(page.locator('#queue-pierce')).toBeDisabled();
      await expect(page.locator('#end')).toBeHidden();
      await page.clock.runFor(2600);
      await expect(page.locator('#result')).toContainText('火牆後穿 命中 3 名');
      await expect(page.locator('#result')).toContainText('施放於 2.');
      await page.getByRole('button',{name:'返回試煉選擇'}).tap();
      await page.locator('#start-wall-control').tap();
      await page.clock.runFor(6700);
      await expect(page.locator('#end')).toBeHidden();
      await expect(page.locator('#wave')).toContainText('可施放穿');
      await page.locator('#queue-pierce').tap();
      await page.clock.runFor(100);
      await expect(page.locator('#result')).toContainText('等待後穿 命中 3 名');
      await expect(page.locator('#result')).toContainText('施放於 5.');
      const stored=()=>page.evaluate(key=>[localStorage.getItem(key),localStorage.getItem(key+'-backup')],key);
      expect(await stored()).toEqual([primary,backup]);
      await page.getByRole('link',{name:'返回原版營地'}).tap();
      await expect(page.locator('#save-note')).toContainText('123 金幣');
      await expect(page.locator('#equipment')).toContainText('武器 ＋2');
      expect(await stored()).toEqual([primary,backup]);expect(errors).toEqual([]);
    });
  });
}

test('manual wall comparison accepts keyboard 2 only after preparation and preserves saves',async({page})=>{
  await page.setViewportSize({width:1000,height:800});
  const errors=[];page.on('pageerror',e=>errors.push(e.message));
  await page.clock.install();await page.goto('/');
  await page.evaluate(({key,primary,backup})=>{localStorage.setItem(key,primary);localStorage.setItem(key+'-backup',backup);},{key,primary,backup});
  await page.reload();await expect(page.locator('#save-note')).toContainText('123 金幣');
  await page.getByRole('link',{name:'字戰原型（獨立試玩，不寫入傳承）'}).click();
  await expect(page).toHaveURL(/word-battle\/$/);
  await page.clock.pauseAt(new Date(await page.evaluate(()=>Date.now())+1000));
  await page.locator('#manual-wall').check();
  await page.locator('#start-wall-control').click();
  await expect(page.locator('#wave')).toContainText('準備');
  await page.keyboard.press('2');
  await expect(page.locator('#queue-pierce')).not.toHaveText('已預選穿');
  await page.clock.runFor(1800);
  await page.keyboard.press('2');
  await expect(page.locator('#queue-pierce')).toHaveText('已預選穿');
  await expect(page.locator('#end')).toBeHidden();
  await page.clock.runFor(2600);
  await expect(page.locator('#result')).toContainText('等待後穿 命中 2 名');
  await expect(page.locator('#result')).toContainText('施放於 2.');
  await page.locator('#retry').click();
  await page.clock.runFor(6700);
  await expect(page.locator('#wave')).toContainText('可施放穿');
  await expect(page.locator('#end')).toBeHidden();
  await page.keyboard.press('2');
  await page.clock.runFor(100);
  await expect(page.locator('#result')).toContainText('等待後穿 命中 3 名');
  await expect(page.locator('#result')).toContainText('施放於 5.');
  const stored=()=>page.evaluate(key=>[localStorage.getItem(key),localStorage.getItem(key+'-backup')],key);
  expect(await stored()).toEqual([primary,backup]);
  await page.getByRole('link',{name:'返回原版營地'}).click();
  await expect(page.locator('#save-note')).toContainText('123 金幣');
  expect(await stored()).toEqual([primary,backup]);expect(errors).toEqual([]);
});

for(const viewport of [{width:390,height:780},{width:844,height:390}]){
  test.describe('burn focus shared cadence '+viewport.width,()=>{
    test.use({isMobile:true,hasTouch:true,deviceScaleFactor:2});
    test('burn ticks persist after preselecting pierce and cooldown does not reset',async({page},testInfo)=>{
      await page.setViewportSize(viewport);
      const errors=[];page.on('pageerror',e=>errors.push(e.message));
      await page.clock.install();await page.goto('/');
      await page.evaluate(({key,primary,backup})=>{localStorage.setItem(key,primary);localStorage.setItem(key+'-backup',backup);},{key,primary,backup});
      await page.reload();await expect(page.locator('#save-note')).toContainText('123 金幣');
      await page.getByRole('link',{name:'字戰原型（獨立試玩，不寫入傳承）'}).tap();
      await expect(page).toHaveURL(/word-battle\/$/);
      await page.clock.pauseAt(new Date(await page.evaluate(()=>Date.now())+1000));
      await page.locator('#start').tap();
      await expect(page.locator('#shared-cooldown')).toBeHidden();
      await page.clock.runFor(800);
      await page.locator('[data-focus=burn]').tap();
      await page.clock.runFor(750);
      await expect(page.locator('#last')).toHaveText('最近施放：燃 附著 1 名');
      await expect(page.locator('#burn-state')).toHaveText('燃燒 1 名 · 剩餘 3 跳');
      const cooldown=page.locator('#shared-cooldown');
      await expect(cooldown).toBeVisible();
      const before=await cooldown.textContent();
      await page.locator('[data-word=pierce]').tap();
      await expect(cooldown).toHaveText(before);
      await expect(page.locator('#active')).toContainText('目前：穿');
      await expect(page.locator('#burn-state')).toHaveText('燃燒 1 名 · 剩餘 3 跳');
      await testInfo.attach('burn-switch-'+viewport.width,{body:await page.screenshot(),contentType:'image/png'});
      await page.clock.runFor(450);
      await expect(page.locator('#burn-state')).toHaveText('');
      await expect(page.locator('#remaining')).toHaveText('敵人 2');
      await expect(page.locator('#last')).toHaveText('最近施放：燃 附著 1 名');
      await expect(cooldown).not.toHaveText(before);
      await page.clock.runFor(1100);
      await expect(page.locator('#last')).toContainText('最近施放：穿');
      const stored=()=>page.evaluate(key=>[localStorage.getItem(key),localStorage.getItem(key+'-backup')],key);
      expect(await stored()).toEqual([primary,backup]);
      await page.getByRole('link',{name:'返回原版營地'}).tap();
      await expect(page.locator('#save-note')).toContainText('123 金幣');
      expect(await stored()).toEqual([primary,backup]);expect(errors).toEqual([]);
    });
  });
}

for(const viewport of [{width:390,height:780},{width:844,height:390}]){
  test.describe('optional pierce preview '+viewport.width,()=>{
    test.use({isMobile:true,hasTouch:true,deviceScaleFactor:2});
    test('normal entry previews before switching, updates after burn kill, allows touch movement and preserves saves',async({page},testInfo)=>{
      await page.setViewportSize(viewport);
      const errors=[];page.on('pageerror',e=>errors.push(e.message));
      await page.addInitScript(()=>{
        const native=CanvasRenderingContext2D.prototype.fillText;
        CanvasRenderingContext2D.prototype.fillText=function(text,x,y,...args){
          if(this.canvas.id==='arena'&&text==='暮')window.previewPlayerY=y;
          return native.call(this,text,x,y,...args);
        };
      });
      await page.clock.install();await page.goto('/');
      await page.evaluate(({key,primary,backup})=>{localStorage.setItem(key,primary);localStorage.setItem(key+'-backup',backup);},{key,primary,backup});
      await page.reload();await expect(page.locator('#save-note')).toContainText('123 金幣');
      await page.getByRole('link',{name:'字戰原型（獨立試玩，不寫入傳承）'}).tap();
      await expect(page).toHaveURL(/word-battle\/$/);
      await page.clock.pauseAt(new Date(await page.evaluate(()=>Date.now())+1000));
      const option=page.locator('#show-pierce-preview'),preview=page.locator('#pierce-preview');
      await expect(option).not.toBeChecked();await option.check();
      await page.locator('#start').tap();await expect(preview).toBeHidden();
      await page.clock.runFor(800);await page.locator('[data-focus=burn]').tap();
      await page.clock.runFor(750);
      await expect(page.locator('#active')).toContainText('目前：燃');
      await expect(page.locator('#burn-state')).toContainText('剩餘 3 跳');
      await expect(preview).toContainText('穿預覽：此刻瞄準：狼 2 HP；穿每擊 1；此刻可命中 2 名（施放時重算）');
      await page.clock.runFor(450);
      await expect(page.locator('#remaining')).toHaveText('敵人 2');
      await expect(page.locator('#active')).toContainText('目前：燃');
      await expect(preview).toContainText('此刻可命中 1 名');
      await testInfo.attach('pierce-before-switch-'+viewport.width,{body:await page.screenshot(),contentType:'image/png'});
      const cooldown=await page.locator('#shared-cooldown').textContent();
      await page.locator('[data-word=pierce]').tap();
      await expect(page.locator('#shared-cooldown')).toHaveText(cooldown);
      await page.clock.runFor(1000);
      await expect(page.locator('#last')).toHaveText('最近施放：穿 命中 1 名');
      await page.locator('[data-word=slash]').tap();
      await expect(preview).toBeVisible();
      await preview.scrollIntoViewIfNeeded();
      const down=page.locator('[data-dir=down]');
      await expect(preview).toBeInViewport();
      await expect(down).toBeInViewport();
      await expect(page.locator('[data-word=pierce]')).toBeInViewport();
      const b=await down.boundingBox();expect(b).not.toBeNull();
      const y=await page.evaluate(()=>window.previewPlayerY);
      const client=await page.context().newCDPSession(page);
      try{
        await client.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x:b.x+b.width/2,y:b.y+b.height/2}]});
        await page.clock.runFor(100);
        expect(await page.evaluate(()=>window.previewPlayerY)).toBeGreaterThan(y);
        await expect(preview).toBeInViewport();
        await expect(page.locator('#active')).toContainText('目前：斬');
        await client.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
        const released=await page.evaluate(()=>window.previewPlayerY);
        await page.clock.runFor(100);
        expect(await page.evaluate(()=>window.previewPlayerY)).toBe(released);
      }finally{await client.send('Input.dispatchTouchEvent',{type:'touchCancel',touchPoints:[]}).catch(()=>{});await client.detach();}
      const stored=()=>page.evaluate(key=>[localStorage.getItem(key),localStorage.getItem(key+'-backup')],key);
      expect(await stored()).toEqual([primary,backup]);
      await page.getByRole('link',{name:'返回原版營地'}).tap();
      await expect(page.locator('#save-note')).toContainText('123 金幣');
      expect(await stored()).toEqual([primary,backup]);expect(errors).toEqual([]);
    });
  });
}
