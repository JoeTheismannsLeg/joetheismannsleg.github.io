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
