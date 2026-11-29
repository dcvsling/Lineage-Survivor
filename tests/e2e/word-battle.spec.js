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
    await expect(page.locator('#last')).toHaveText('斬 命中 2 名');
    await expect(page.locator('#choice')).toBeVisible();
    await testInfo.attach('slash-'+viewport.width,{body:await page.screenshot(),contentType:'image/png'});
    await page.getByRole('button',{name:'穿精進 · 直線傷害 2'}).click();
    await expect(page.locator('#last')).toHaveText('穿 命中 2 名');
    await expect(page.locator('#remaining')).toHaveText('敵人 1');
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
