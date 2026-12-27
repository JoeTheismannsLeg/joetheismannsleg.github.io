import {test,expect} from '@playwright/test';

test('mobile playoff scores show five current matchups and link to details',async({page})=>{
 await page.route('**/data/2025/season.json',async route=>{
  const response=await route.fetch();
  const season=await response.json();
  const final=season.games.championship;
  final.weekly_scores[1].scores=[null,null];
  final.scores=final.weekly_scores[0].scores;
  await route.fulfill({response,json:{...season,current_week:16,completed_week:15,complete:false}});
 });
 await page.setViewportSize({width:320,height:720});
 await page.goto('/#/2025/playoffs');
 const board=page.getByRole('region',{name:'Current matchups'});
 const links=board.getByRole('link');
 await expect(links).toHaveCount(5);
 await expect(board.locator('.mobileScoreLine:first-child strong')).toHaveText([
  'Championship','Third Place','Fifth Place (Game 7)','Trinket Semi 1 (Game 8)','Trinket Semi 2 (Game 9)',
 ]);
 await expect(links.first()).toContainText('W16W17Total');
 await expect(links.first().getByText('—',{exact:true})).toHaveCount(2);
 await expect(links.nth(3)).toContainText('Score');
 await expect(links.nth(3)).not.toContainText('Total');
 await expect(links.last()).toHaveAttribute('href','#/2025/game/9');
 expect(await board.evaluate(el=>el.scrollWidth<=el.clientWidth)).toBe(true);
 await page.setViewportSize({width:1200,height:800});
 await expect(board).toBeHidden();
 await page.setViewportSize({width:390,height:844});
 await links.first().click();
 await expect(page).toHaveURL(/\/game\/championship$/);
});

test('active score cards, sticky lineups and independent bracket restoration',async({page})=>{
 await page.setViewportSize({width:390,height:844});
 // The offline archive contains scores only. Supply enough rows to scroll the lineup.
 await page.route('**/data/2025/week-16.json',async route=>{
  const rows=await (await route.fetch()).json();
  const players=Array.from({length:18},(_,i)=>String(i+1));
  await route.fulfill({json:rows.map((row:object)=>({...row,players,starters:players.slice(0,10)}))});
 });
 await page.route('**/data/2025/season.json',async route=>{
  const season=await (await route.fetch()).json();
  season.games.championship.status='in_progress';
  await route.fulfill({json:{...season,current_week:16,completed_week:15,complete:false}});
 });
 await page.goto('/#/2025/playoffs');
 const board=page.getByRole('region',{name:'Current matchups'});
 await expect(board.locator('[data-active=true]')).toHaveCount(1);
 if(process.env.VITE_DEPLOY_TIME)await expect(board.locator('time')).toBeVisible();
 const collapse=page.getByRole('button',{name:'Collapse Consolation bracket'});
 await collapse.click();
 const bracket=page.getByRole('region',{name:'Championship bracket'});
 await page.getByLabel('Zoom in').first().click();
 await bracket.evaluate(el=>{el.scrollIntoView({block:'center'});el.scrollTo(600,80)});
 const position=()=>bracket.evaluate(el=>[scrollY,el.scrollLeft,el.scrollTop,el.scrollWidth]);
 const card=bracket.locator('[data-id=championship] a');
 await expect(card).toHaveAttribute('data-active','true');
 const before=await position();
 await card.click({position:{x:150,y:40}});
 await expect(page.locator('.matchupDetail')).toBeVisible();
 const header=page.locator('.matchupLineup>.lineupTotals').first();
 await expect(page.locator('.matchupLineup')).toHaveCount(2);
 await header.evaluate(el=>{
  const lineup=el.parentElement!;
  window.scrollTo(0,window.scrollY+lineup.getBoundingClientRect().top+100);
 });
 await expect.poll(()=>header.evaluate(el=>Math.abs(el.getBoundingClientRect().top))).toBeLessThan(2);
 await page.getByRole('link',{name:'← Back'}).click();
 await expect(page.getByRole('button',{name:'Expand Consolation bracket'})).toBeVisible();
 await expect.poll(position).toEqual(before);
 await card.click({position:{x:150,y:40}});
 await expect(page.locator('.matchupDetail')).toBeVisible();
 await page.goBack();
 await expect.poll(position).toEqual(before);
});
