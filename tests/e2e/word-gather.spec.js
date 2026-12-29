import {test,expect} from '@playwright/test';
const primary='{"version":2,"equipment":{"weapon":2,"armor":1,"boots":0},"gold":123,"best":90,"wins":0,"relic":"none"}';
const backup='{ "version":2, "equipment":{"weapon":1,"armor":0,"boots":0},"gold":45,"best":60,"wins":0,"relic":"none" }';
test.describe('optional gather trial',()=>{
  test.use({isMobile:true,hasTouch:true,deviceScaleFactor:2});
  for(const viewport of [{width:390,height:780},{width:844,height:390}]){
    test('camp gather geometry and saves '+viewport.width,async({page},testInfo)=>{
      await page.setViewportSize(viewport);
      const errors=[];page.on('pageerror',e=>errors.push(e.message));
      await page.addInitScript(()=>{
        window.glyphs={};window.glyphFrame=[];
        const rect=CanvasRenderingContext2D.prototype.fillRect;
        CanvasRenderingContext2D.prototype.fillRect=function(x,y,w,h){
          if(this.canvas.id==='gather-arena'&&x===0&&y===0&&w===320&&h===220){window.glyphs={};window.glyphFrame=[];}
          return rect.call(this,x,y,w,h);
        };
        const fill=CanvasRenderingContext2D.prototype.fillText;
        CanvasRenderingContext2D.prototype.fillText=function(t,x,y,...args){
          const result=fill.call(this,t,x,y,...args);
          if(this.canvas.id==='gather-arena'){
            const glyph={x,y,size:parseFloat(this.font.match(/([\d.]+)px/)[1])*this.getTransform().a/devicePixelRatio};
            window.glyphs[t]=glyph;window.glyphFrame.push({t,...glyph});
          }
          return result;
        };
      });
      await page.goto('/');
      await page.evaluate(({primary,backup})=>{localStorage.setItem('lineage-survivor-v1',primary);localStorage.setItem('lineage-survivor-v1-backup',backup);},{primary,backup});
      await page.reload();await expect(page.locator('#save-note')).toContainText('123 金幣');
      await page.getByRole('link',{name:'字戰原型（獨立試玩，不寫入傳承）'}).tap();
      await page.getByRole('link',{name:'聚合實驗（獨立試玩）'}).tap();
      await expect(page).toHaveURL(/word-gather\/$/);
      await page.clock.install();
      await page.clock.pauseAt(new Date(await page.evaluate(()=>Date.now())+1000));
      await page.getByRole('button',{name:'等待後穿'}).tap();
      await page.clock.runFor(2600);
      await expect(page.locator('#result')).toHaveText('穿 命中 1 名 · 生命 6/6');
      await page.getByRole('button',{name:'聚後穿'}).tap();
      await page.clock.runFor(1350);
      await expect(page.locator('#state')).toContainText('聚 2 名');
      expect((await page.evaluate(()=>window.glyphs['聚'])).size).toBeGreaterThanOrEqual(25);
      await testInfo.attach('gather-'+viewport.width,{body:await page.screenshot(),contentType:'image/png'});
      await page.clock.runFor(1200);
      await expect(page.locator('#result')).toHaveText('穿 命中 2 名 · 生命 6/6');
      const glyphs=await page.evaluate(()=>window.glyphs);
      for(const name of ['暮','狼','穿'])expect(glyphs[name].size).toBeGreaterThanOrEqual(25);
      const resultLabels=async wolfCount=>{
        const frame=await page.evaluate(()=>window.glyphFrame);
        const pierce=frame.find(g=>g.t==='穿'),gather=frame.find(g=>g.t==='聚');
        expect(pierce).toBeDefined();
        if(gather)expect(Math.abs(gather.x-pierce.x)>=30||Math.abs(gather.y-pierce.y)>=30).toBe(true);
        const wolves=frame.filter(g=>g.t==='狼');expect(wolves).toHaveLength(wolfCount);
        return frame;
      };
      const basicResult=await resultLabels(2);
      expect(basicResult.some(g=>g.t==='聚')).toBe(false);
      await testInfo.attach('gather-result-'+viewport.width,{body:await page.screenshot(),contentType:'image/png'});
      const masks=await page.evaluate(()=>{
        const c=document.createElement('canvas');c.width=c.height=48;
        const g=c.getContext('2d');g.font='700 28px "Noto Sans CJK TC","Microsoft JhengHei","PingFang TC",sans-serif';g.textAlign='center';g.textBaseline='middle';
        return ['暮','狼','聚','穿','斬','\uFFFD','\u{10FFFF}'].map(ch=>{g.clearRect(0,0,48,48);g.fillText(ch,24,24);return Array.from(g.getImageData(0,0,48,48).data.filter((_,i)=>i%4===3)).join(',');});
      });
      expect(new Set(masks.slice(0,5)).size).toBe(5);
      for(const m of masks.slice(0,5)){expect(m).not.toBe(masks[5]);expect(m).not.toBe(masks[6]);}
      // Native Chromium touch movement, release and cancel in the moving fixture.
      await page.locator('#scene').selectOption('safe');
      await page.getByRole('button',{name:'聚後穿'}).tap();
      await page.clock.runFor(1250);
      const client=await page.context().newCDPSession(page);
      const pos=()=>page.evaluate(()=>window.glyphs['暮']);
      const move=page.getByRole('button',{name:'向下'});
      await move.scrollIntoViewIfNeeded();
      const box=await move.boundingBox();
      const point={x:box.x+box.width/2,y:box.y+box.height/2};
      const dispatch=(type,points=[])=>client.send('Input.dispatchTouchEvent',{type,touchPoints:points});
      const initial=await pos();
      await dispatch('touchStart',[point]);await page.clock.runFor(160);
      expect((await pos()).y).toBeGreaterThan(initial.y+5);
      await dispatch('touchEnd');await page.clock.runFor(32);
      const released=await pos();await page.clock.runFor(100);
      expect((await pos()).y).toBeCloseTo(released.y,4);
      await dispatch('touchStart',[point]);await page.clock.runFor(100);
      expect((await pos()).y).toBeGreaterThan(released.y+3);
      await dispatch('touchCancel');await page.clock.runFor(32);
      const cancelled=await pos();await page.clock.runFor(100);
      expect((await pos()).y).toBeCloseTo(cancelled.y,4);
      await page.clock.runFor(1000);
      await expect(page.locator('#result')).toContainText('穿 命中');
      await client.detach();
      await resultLabels(3);
      for(const mirror of [false,true]){
        await page.locator('#scene').selectOption('aim');
        await page.locator('#mirror').setChecked(mirror);
        await page.getByRole('button',{name:'聚後穿'}).tap();
        await page.clock.runFor(2600);
        await expect(page.locator('#result')).toContainText('穿 命中');
        const frame=await resultLabels(3),pierce=frame.find(g=>g.t==='穿');
        for(const wolf of frame.filter(g=>g.t==='狼'))expect(Math.hypot(wolf.x-pierce.x,wolf.y-pierce.y)).toBeGreaterThanOrEqual(28);
        await testInfo.attach('aim-result-'+viewport.width+'-'+mirror,{body:await page.screenshot(),contentType:'image/png'});
      }
      // The player starts moving only after the 300 ms pull has finished.
      const aimClient=await page.context().newCDPSession(page);
      for(const mirror of [false,true]){
        await page.locator('#scene').selectOption('aim');
        await page.locator('#mirror').setChecked(mirror);
        const direction=page.getByRole('button',{name:mirror?'向下':'向上'});
        for(const withGather of [false,true]){
          await page.getByRole('button',{name:withGather?'聚後穿':'等待後穿'}).tap();
          await page.clock.runFor(1650);
          if(withGather)await expect(page.locator('#state')).toContainText('位移結束');
          await direction.scrollIntoViewIfNeeded();
          const b=await direction.boundingBox();
          const point={x:b.x+b.width/2,y:b.y+b.height/2};
          const initial=await pos();
          await aimClient.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[point]});
          await page.clock.runFor(320);
          const moved=await pos();
          expect((moved.y-initial.y)*(mirror?1:-1)).toBeGreaterThan(15);
          await aimClient.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
          await page.clock.runFor(650);
          await expect(page.locator('#result')).toHaveText('穿 命中 '+(withGather?3:1)+' 名 · 生命 6/6');
          await resultLabels(3);
        }
      }
      // Optional next-word choice is live after the pull and preserves the same first-cast time.
      await page.locator('#scene').selectOption('aim');
      await page.locator('#mirror').setChecked(false);
      const slashButton=page.getByRole('button',{name:'斬（每擊 2）'});
      const pierceButton=page.getByRole('button',{name:'穿（每擊 1）'});
      await pierceButton.tap();
      await page.getByRole('button',{name:'聚後穿'}).tap();
      await page.clock.runFor(1650);
      await expect(page.locator('#state')).toContainText('位移結束');
      await slashButton.tap();
      await expect(slashButton).toHaveAttribute('aria-pressed','true');
      await page.clock.runFor(1000);
      await expect(page.locator('#result')).toHaveText('斬 命中 3 名 · 生命 6/6');
      const slashFrame=await page.evaluate(()=>window.glyphFrame);
      expect(slashFrame.find(g=>g.t==='斬').size).toBeGreaterThanOrEqual(25);
      const slashGlyph=slashFrame.find(g=>g.t==='斬'),slashWolves=slashFrame.filter(g=>g.t==='狼');
      expect(slashWolves).toHaveLength(3);
      for(const wolf of slashWolves)expect(Math.hypot(wolf.x-slashGlyph.x,wolf.y-slashGlyph.y)).toBeGreaterThanOrEqual(28);
      await testInfo.attach('aim-slash-result-'+viewport.width,{body:await page.screenshot(),contentType:'image/png'});
      for(const word of ['slash','pierce']){
        await (word==='slash'?slashButton:pierceButton).tap();
        await page.getByRole('button',{name:word==='slash'?'聚後斬':'聚後穿'}).tap();
        await page.clock.runFor(1650);
        const left=page.getByRole('button',{name:'向左'});
        await left.scrollIntoViewIfNeeded();const b=await left.boundingBox();
        await aimClient.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x:b.x+b.width/2,y:b.y+b.height/2}]});
        await page.clock.runFor(500);
        await aimClient.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
        await page.clock.runFor(700);
        await expect(page.locator('#result')).toHaveText(word==='slash'?'斬 命中 0 名 · 生命 6/6':'穿 命中 1 名 · 生命 6/6');
      }
      await page.locator('#scene').selectOption('basic');
      await expect(slashButton).toBeHidden();
      await expect(page.getByRole('button',{name:'聚後穿'})).toBeVisible();
      await aimClient.detach();
      const stored=()=>page.evaluate(()=>[localStorage.getItem('lineage-survivor-v1'),localStorage.getItem('lineage-survivor-v1-backup')]);
      expect(await stored()).toEqual([primary,backup]);
      await page.clock.resume();await page.getByRole('link',{name:'返回字戰選擇'}).tap();
      await page.getByRole('link',{name:'返回原版營地'}).tap();
      await expect(page.locator('#save-note')).toContainText('123 金幣');
      expect(await stored()).toEqual([primary,backup]);expect(errors).toEqual([]);
    });
  }
});
