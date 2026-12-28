import {test,expect} from '@playwright/test';

test('mobile brackets open on the active round and allow native scrolling',async({page,browserName,isMobile})=>{
 await page.setViewportSize({width:390,height:844});
 await page.route('**/data/2025/season.json',async route=>{
  const response=await route.fetch();
  await route.fulfill({response,json:{...await response.json(),current_week:16}});
 });
 await page.goto('/#/2025/playoffs');
 for(const [name,week] of [['Championship','Week 16–17'],['Consolation','Week 16']]){
  const bracket=page.getByRole('region',{name:name+' bracket'});
  const heading=bracket.getByText(week,{exact:true});
  await expect.poll(()=>heading.evaluate(el=>{
   const region=el.closest('.fixedBracket')!.getBoundingClientRect();
   const title=el.getBoundingClientRect();
   return Math.abs(title.left+title.width/2-region.left-region.width/2);
  })).toBeLessThan(2);
  await expect(bracket.locator('.react-flow__pane')).toHaveCSS('touch-action','auto');
  if(browserName!=='chromium'||!isMobile)continue;
  const card=bracket.locator('.react-flow__node[data-id="'+(name==='Championship'?'championship':'8')+'"]');
  await card.evaluate(el=>el.scrollIntoView({block:'center',inline:'nearest'}));
  const box=(await card.boundingBox())!;
  const y=box.y+box.height/2;
  const before=await bracket.evaluate(el=>el.scrollLeft);
  const session=await page.context().newCDPSession(page);
  await session.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x:130,y}]});
  for(let x=140;x<=270;x+=10)await session.send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[{x,y}]});
  await session.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
  await expect.poll(()=>bracket.evaluate(el=>el.scrollLeft)).toBeLessThan(before-40);
  await session.detach();
 }
});

test('Fit and Reset restore each bracket independently after zooming',async({page,browserName,isMobile})=>{
 await page.setViewportSize({width:390,height:844});
 await page.goto('/#/2025/playoffs');
 const bracket=page.getByRole('region',{name:'Championship bracket'});
 const controls=page.locator('.bracketZoom').first();
 const width=()=>bracket.locator('.bracketCanvas').evaluate(el=>el.getBoundingClientRect().width);
 await expect.poll(width).toBeCloseTo(884.8,0);
 const initial=await bracket.evaluate(el=>el.scrollLeft);
 await controls.getByLabel('Zoom in').click();
 await expect.poll(width).toBeGreaterThan(1000);
 await controls.getByLabel('Zoom out').click();
 await expect.poll(width).toBeCloseTo(884.8,0);
 await controls.getByText('Fit').click();
 await expect.poll(()=>bracket.evaluate(el=>el.scrollWidth-el.clientWidth)).toBeLessThanOrEqual(1);
 await expect(page.locator('.bracketZoom').last().getByText('Fit')).toBeVisible();
 await controls.getByText('Reset').click();
 await expect.poll(width).toBeCloseTo(884.8,0);
 await expect.poll(()=>bracket.evaluate(el=>el.scrollLeft)).toBe(initial);
 if(browserName!=='chromium'||!isMobile)return;
 await bracket.evaluate(el=>el.scrollIntoView({block:'center'}));
 const session=await page.context().newCDPSession(page);
 const points=(radius:number)=>[195-radius,195+radius].map((x,id)=>({x,y:410,id}));
 await session.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:points(50)});
 for(const r of [60,70,80])await session.send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:points(r)});
 await expect.poll(width).toBeGreaterThan(1200);
 for(const r of [60,40,30])await session.send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:points(r)});
 await session.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
 await expect.poll(width).toBeLessThan(700);
 expect(await page.evaluate(()=>window.visualViewport?.scale)).toBe(1);
 await session.detach();
});

test('enlarged brackets pan on both axes and reset to page scrolling',async({page,browserName,isMobile})=>{
 await page.setViewportSize({width:390,height:844});
 await page.goto('/#/2025/playoffs');
 for(const name of ['Championship','Consolation']){
  const region=page.getByRole('region',{name:name+' bracket'});
  const controls=page.locator('section').filter({has:region}).locator('.bracketZoom');
  await expect(region).toHaveCSS('overflow-y','hidden');
  await controls.getByLabel('Zoom in').click();
  await expect(region).toHaveCSS('overflow-y','auto');
  await region.evaluate(el=>el.scrollIntoView({block:'center'}));
  const top=await page.evaluate(()=>scrollY);
  if(browserName==='chromium'&&isMobile){
   const session=await page.context().newCDPSession(page);
   const touch=(y:number)=>[{x:190,y}];
   await session.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:touch(490)});
   for(let y=480;y>=370;y-=10)await session.send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:touch(y)});
   await session.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
   await expect.poll(()=>region.evaluate(el=>el.scrollTop)).toBeGreaterThan(30);
   expect(await page.evaluate(()=>scrollY)).toBe(top);
   await session.detach();
  }
  await region.evaluate(el=>el.scrollTo(40,40));
  await expect.poll(()=>region.evaluate(el=>el.scrollLeft>0&&el.scrollTop>0)).toBe(true);
  await controls.getByText('Fit').click();
  await controls.getByText('Reset').click();
  await expect(region).toHaveCSS('overflow-y','hidden');
  expect(await region.evaluate(el=>el.scrollTop)).toBe(0);
 }
});
