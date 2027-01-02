import {test,expect} from '@playwright/test';
const primary='{"version":2,"equipment":{"weapon":2,"armor":1,"boots":0},"gold":123,"best":90,"wins":0,"relic":"none"}';
const backup='{ "version":2, "equipment":{"weapon":1,"armor":0,"boots":0},"gold":45,"best":60,"wins":0,"relic":"none" }';

test.describe('compact landscape gather without scrolling',()=>{
  test.use({isMobile:true,hasTouch:true,deviceScaleFactor:2});
  for(const viewport of [{width:640,height:360},{width:667,height:375}]){
    test('arena and live controls fit '+viewport.width,async({page},testInfo)=>{
      await page.setViewportSize(viewport);
      const errors=[];page.on('pageerror',e=>errors.push(e.message));
      await page.addInitScript(()=>{
        const fill=CanvasRenderingContext2D.prototype.fillText;
        CanvasRenderingContext2D.prototype.fillText=function(t,x,y,...args){
          if(this.canvas.id==='gather-arena'&&t==='暮')window.playerGlyph={x,y,size:parseFloat(this.font.match(/([\d.]+)px/)[1])*this.getTransform().a/devicePixelRatio};
          return fill.call(this,t,x,y,...args);
        };
      });
      await page.goto('/');
      await page.evaluate(({primary,backup})=>{localStorage.setItem('lineage-survivor-v1',primary);localStorage.setItem('lineage-survivor-v1-backup',backup);},{primary,backup});
      await page.reload();
      await expect(page.locator('#save-note')).toContainText('123 金幣');
      await page.getByRole('link',{name:'字戰原型（獨立試玩，不寫入傳承）'}).tap();
      await page.getByRole('link',{name:'聚合實驗（獨立試玩）'}).tap();
      await expect(page).toHaveURL(/word-gather\/$/);
      await page.locator('#scene').selectOption('aim');
      await page.clock.install();
      await page.clock.pauseAt(new Date(await page.evaluate(()=>Date.now())+1000));
      const client=await page.context().newCDPSession(page);
      const dispatch=(type,points=[])=>client.send('Input.dispatchTouchEvent',{type,touchPoints:points});
      const scroll=()=>page.evaluate(()=>({x:scrollX,y:scrollY,vx:visualViewport.offsetLeft,vy:visualViewport.offsetTop}));
      const origin=await scroll();
      expect(origin).toEqual({x:0,y:0,vx:0,vy:0});
      const visible=async running=>{
        const items=await page.evaluate(running=>{
          const v=visualViewport;
          const selectors=['#gather-arena','#scene','#mirror','#gather','#wait','[data-finisher=slash]','[data-finisher=pierce]','[data-dir=left]','[data-dir=up]','[data-dir=down]','[data-dir=right]','#life','#state','#result',...(running?['#time']:[])];
          return selectors.map(s=>{const el=document.querySelector(s),r=el.getBoundingClientRect();return {s,inside:r.width>0&&r.height>0&&r.left>=v.offsetLeft-0.5&&r.top>=v.offsetTop-0.5&&r.right<=v.offsetLeft+v.width+0.5&&r.bottom<=v.offsetTop+v.height+0.5,button:el.tagName==='BUTTON',width:r.width,height:r.height};});
        },running);
        for(const item of items){
          expect(item.inside,item.s+' inside visual viewport').toBe(true);
          if(item.button){expect(item.height,item.s+' height').toBeGreaterThanOrEqual(44);expect(item.width,item.s+' width').toBeGreaterThanOrEqual(44);}
        }
        expect(await scroll()).toEqual(origin);
        expect((await page.evaluate(()=>window.playerGlyph)).size).toBeGreaterThanOrEqual(25);
      };
      const point=async selector=>{
        const p=await page.locator(selector).evaluate(el=>{const r=el.getBoundingClientRect(),x=r.x+r.width/2,y=r.y+r.height/2;return {x,y,hit:el.contains(document.elementFromPoint(x,y))};});
        expect(p.hit,selector+' native hit target').toBe(true);
        return {x:p.x,y:p.y};
      };
      const tap=async selector=>{await dispatch('touchStart',[await point(selector)]);await dispatch('touchEnd');await page.clock.runFor(16);};
      const position=()=>page.evaluate(()=>window.playerGlyph);
      await visible(false);
      await testInfo.attach('compact-idle-'+viewport.width,{body:await page.screenshot(),contentType:'image/png'});
      // No scrollIntoViewIfNeeded or auto-scrolling locator actions after the scene is selected.
      await tap('#gather');
      await page.clock.runFor(1650);
      await expect(page.locator('#state')).toContainText('位移結束');
      await visible(true);
      await testInfo.attach('compact-live-'+viewport.width,{body:await page.screenshot(),contentType:'image/png'});
      const down=await point('[data-dir=down]'),initial=await position();
      await dispatch('touchStart',[down]);await page.clock.runFor(160);
      expect((await position()).y).toBeGreaterThan(initial.y+5);
      await dispatch('touchEnd');await page.clock.runFor(32);
      const released=await position();await page.clock.runFor(100);
      expect((await position()).y).toBeCloseTo(released.y,4);
      await dispatch('touchStart',[down]);await page.clock.runFor(100);
      expect((await position()).y).toBeGreaterThan(released.y+3);
      await dispatch('touchCancel');await page.clock.runFor(32);
      const cancelled=await position();await page.clock.runFor(100);
      expect((await position()).y).toBeCloseTo(cancelled.y,4);
      expect(await scroll()).toEqual(origin);
      await page.clock.runFor(1000);
      await expect(page.locator('#result')).toContainText('穿 命中');
      await tap('#gather');await page.clock.runFor(1650);
      await visible(true);
      await tap('[data-finisher=slash]');
      await expect(page.locator('[data-finisher=slash]')).toHaveAttribute('aria-pressed','true');
      await page.clock.runFor(1000);
      await expect(page.locator('#result')).toHaveText('斬 命中 3 名 · 生命 6/6');
      for(const word of ['slash','pierce']){
        await tap('[data-finisher='+word+']');
        await tap('#gather');await page.clock.runFor(1650);await visible(true);
        await dispatch('touchStart',[await point('[data-dir=left]')]);await page.clock.runFor(500);
        await dispatch('touchEnd');await page.clock.runFor(700);
        await expect(page.locator('#result')).toHaveText(word==='slash'?'斬 命中 0 名 · 生命 6/6':'穿 命中 1 名 · 生命 6/6');
        expect(await scroll()).toEqual(origin);
      }
      // In-flight decision: start with slash, retreat after the pull, then
      // choose pierce before the same first cast. No auto-scroll or restart.
      await tap('[data-finisher=slash]');
      await tap('#gather');await page.clock.runFor(1650);await visible(true);
      await expect(page.locator('#state')).toContainText('位移結束');
      const beforeRetreat=await position();
      await dispatch('touchStart',[await point('[data-dir=left]')]);
      await page.clock.runFor(500);
      await dispatch('touchEnd');await page.clock.runFor(16);
      const retreated=await position();
      expect(retreated.x).toBeLessThan(beforeRetreat.x-30);
      const remaining=async()=>Number((await page.locator('#time').innerText()).match(/冷卻 ([0-9]+(?:[.][0-9]+)?) 秒/)?.[1]);
      const beforeSwitch=await remaining();
      expect(beforeSwitch).toBeGreaterThan(0);
      await tap('[data-finisher=pierce]');
      await expect(page.locator('[data-finisher=pierce]')).toHaveAttribute('aria-pressed','true');
      await expect(page.locator('#time')).toContainText('穿冷卻');
      await expect(page.locator('#state')).toContainText('位移結束');
      expect(await remaining()).toBeLessThanOrEqual(beforeSwitch);
      expect((await position()).x).toBeCloseTo(retreated.x,4);
      await visible(true);
      await page.clock.runFor(700);
      await expect(page.locator('#result')).toHaveText('穿 命中 1 名 · 生命 6/6');
      expect(await scroll()).toEqual(origin);
      await testInfo.attach('compact-result-'+viewport.width,{body:await page.screenshot(),contentType:'image/png'});
      await client.detach();
      const stored=()=>page.evaluate(()=>[localStorage.getItem('lineage-survivor-v1'),localStorage.getItem('lineage-survivor-v1-backup')]);
      expect(await stored()).toEqual([primary,backup]);
      await page.clock.resume();
      await page.getByRole('link',{name:'返回字戰選擇'}).tap();
      await page.getByRole('link',{name:'返回原版營地'}).tap();
      await expect(page.locator('#save-note')).toContainText('123 金幣');
      expect(await stored()).toEqual([primary,backup]);
      expect(errors).toEqual([]);
    });
  }
});
