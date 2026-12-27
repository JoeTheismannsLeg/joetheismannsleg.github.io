import {test,expect} from '@playwright/test';
test('landing, historical season and matchup detail',async({page})=>{
 await page.goto('/');
 await expect(page.getByRole('heading',{name:'JTL Playoffs'})).toBeVisible();
 const landingSeason=await page.getByLabel('Season').inputValue();
 await expect(page.getByRole('heading',{name:'Championship bracket'})).toBeVisible();
 await expect(page.getByRole('heading',{name:'Consolation bracket'})).toBeVisible();
 await page.getByLabel('Season').selectOption('2020');
 await expect(page.getByText('Week 13',{exact:true}).first()).toBeVisible();
 await page.getByRole('button',{name:'Round view'}).first().click();
 const semifinal=page.getByRole('link').filter({hasText:'Semifinal 1'}).first();
 for(const label of ['W13','W14','Total'])await expect(semifinal.getByText(label,{exact:true})).toBeVisible();
 await semifinal.click();
 await expect(page).toHaveURL(/\/2020\/game\/semi_1/);
 await expect(page.getByRole('link',{name:'← Back'})).toBeVisible();
 await expect(page.locator('.seriesTotal')).toBeVisible();
 await expect.poll(()=>page.locator('.matchupDetail').evaluate(el=>el.clientWidth)).toBeLessThanOrEqual(900);
 await expect(page.locator('.seriesTotal th')).toHaveCSS('text-align','center');
 await expect(page.locator('.seriesTotal td').last()).toHaveCSS('text-align','right');
 await expect(page.getByRole('button',{name:'Both weeks'})).toHaveAttribute('aria-pressed','true');
 await expect(page.locator('.matchupLineup')).toHaveCount(2);
 await expect(page.getByRole('button',{name:'Week 14'})).toBeVisible();
 await page.getByRole('button',{name:'Week 14',exact:true}).click();
 await expect(page.locator('.matchupLineup')).toHaveCount(1);
 await expect(page.locator('.seriesTotal')).toBeVisible();
 await page.getByRole('link',{name:'JTL home'}).click();
 await expect(page).toHaveURL('/');
 await expect(page.getByLabel('Season')).toHaveValue(landingSeason);
 await expect(page.getByRole('heading',{name:'JTL Playoffs'})).toBeVisible();
});

test('labels both playoff weeks when the second score is pending', async ({page}) => {
  await page.route('**/data/2025/season.json',async route=>{
    const response=await route.fetch();
    const season=await response.json();
    const game=season.games.semi_1;
    game.status='in_progress';
    game.winner=null;
    game.weekly_scores=[{week:14,scores:[0,0]}];
    game.scores=[0,0];
    await route.fulfill({response,json:season});
  });
  await page.goto('/#/2025/playoffs');
  const semifinal=page.locator('.champ').getByRole('link').filter({hasText:'Semifinal 1'}).first();
  for(const label of ['W14','W15','Total'])await expect(semifinal.getByText(label,{exact:true})).toBeVisible();
  await expect(semifinal.getByTitle('Week 14: 0.00')).toHaveCount(2);
  await expect(semifinal.getByTitle('Week 15: Pending')).toHaveCount(2);
  await expect(semifinal.getByTitle('Series total').first()).toHaveText('0.00');
});

test('separates regular-season standings from postseason placements and Draftception Order', async ({page}) => {
  await page.goto('/#/2025/standings');
  await expect(page.getByRole('heading',{name:'Standings',exact:true})).toBeVisible();
  await expect(page.getByRole('columnheader',{name:'PF'}).first()).toBeVisible();
  await expect(page.getByRole('heading',{name:'Final regular-season standings'})).toBeVisible();
  const season=await (await page.request.get('/data/2025/season.json')).json();
  const records=Object.values(season.records) as {PF:number;PA:number}[];
  const standings=page.locator('.seedStandingsTable');
  await expect(standings.getByRole('columnheader',{name:'Points for'})).toBeVisible();
  await expect(standings.getByRole('img',{name:'Division champion'})).toHaveCount(2);
  await expect(standings.getByRole('img',{name:'Wildcard'})).toHaveCount(2);
  await expect(page.locator('.standingsTable').getByRole('img',{name:'Division champion'})).toHaveCount(2);
  await expect(page.locator('.standingsTable').getByRole('img',{name:'Wildcard'})).toHaveCount(2);
  await expect(page.getByRole('list',{name:'Standings legend'})).toContainText('Wildcard');
  for(const cell of await page.locator(':is(.standingsTable,.seedStandingsTable) tbody tr:last-child td:first-child').all()){
    await expect(cell).toHaveCSS('border-bottom-width','0px');
  }
  await expect(standings.getByRole('columnheader',{name:'Points against'})).toBeVisible();
  await expect(standings.getByRole('cell',{name:Math.max(...records.map(record=>record.PF)).toFixed(2)+' (1)',exact:true})).toBeVisible();
  await expect(standings.getByRole('cell',{name:Math.min(...records.map(record=>record.PA)).toFixed(2)+' (1)',exact:true})).toBeVisible();
  await expect(page.getByRole('heading',{name:'Final placements'})).toHaveCount(0);
  await expect(page.getByRole('heading',{name:'Draftception Order'})).toHaveCount(0);

  await page.getByRole('navigation').getByRole('link',{name:'Playoffs'}).click();
  const placements=page.getByRole('region',{name:'Final placements'});
  const order=page.getByRole('region',{name:'Draftception Order'});
  await expect(page.getByRole('heading',{name:'Final regular-season standings'})).toHaveCount(0);
  await expect(placements.getByRole('listitem')).toHaveCount(10);
  await expect(placements.getByRole('listitem').first()).toHaveText("Tom Brady's Arm");
  await expect(order.getByRole('listitem')).toHaveCount(10);
  await expect(order.getByRole('listitem').first()).toHaveText('Wilfork For Food');
});

test('shows partial draft swaps on a separate leaderboard without seed changes', async ({page}) => {
  await page.setViewportSize({width:320,height:720});
  const year = '2026';
  const roster = (roster_id: number, id: string, points: number) => ({
    roster_id, matchup_id: 1, points, players: [id], starters: [id], players_points: {[id]: points},
  });
  const files: Record<string,unknown> = {
    'index.json': {seasons: [year], live_configured: true},
    'players.json': {
      a: {name: 'Original Player With a Long Draft Selection Name', position: 'RB'},
      b: {name: 'Alternative Player', position: 'RB'},
    },
    [year+'/season.json']: {
      season: year, completed_week: 13, starter_slots: ['RB'], teams: {1:'Boats',2:'Hoes'},
      owner_ids: {1:'owner-a',2:'owner-b'}, divisions: {1:'a',2:'b'},
    },
    [year+'/roster-history.json']: {available:true,drafts:[
      {pick_no:1,round:1,player_id:'a',roster_id:1},
      {pick_no:2,round:1,player_id:'b',roster_id:2},
    ]},
    [year+'/week-1.json']: [roster(1,'a',100.001),roster(2,'b',100.002)],
  };
  await page.route('**/data/**', async route => {
    const path = new URL(route.request().url()).pathname.split('/data/')[1];
    await route.fulfill({json:files[path]??[]});
  });

  await page.goto('/#/'+year+'/draft-what-if');
  await expect(page.getByRole('cell',{name:'100.001',exact:true})).toBeVisible();
  await expect.poll(()=>page.evaluate(()=>document.documentElement.scrollWidth)).toBe(320);
  const selection=await page.getByLabel('Original selection').boundingBox();
  expect(selection!.x+selection!.width).toBeLessThanOrEqual(320);
  await page.getByText('Pick 2 · league standings').click();
  await expect(page.getByText('Seed changes require every regular-season week', {exact:false})).toBeVisible();
  await expect(page.getByRole('columnheader',{name:'Seed',exact:true})).toHaveCount(0);

  await page.getByRole('button',{name:'Calculate historical leaderboards'}).click();
  await expect(page.getByText('0 fully comparable selections')).toBeVisible();
  const rankings = page.getByRole('region',{name:'Matched-week rankings'});
  await expect(rankings.getByRole('cell',{name:'1/13',exact:true})).toBeVisible();
  await expect(rankings.getByRole('cell',{name:'0.001',exact:true})).toBeVisible();
  await expect(rankings.getByRole('link',{name:'Alternative Player'})).toBeVisible();
});

test('keeps the mobile consolation bracket legible and can fit the full graph', async ({page}) => {
  await page.setViewportSize({width:320,height:720});
  await page.goto('/');
  const bracket=page.getByRole('region',{name:'Consolation bracket'});
  await expect(bracket).toBeVisible();
  await expect.poll(()=>bracket.evaluate(el=>el.scrollWidth>el.clientWidth)).toBe(true);
  await expect.poll(()=>bracket.locator('.bracketCanvas').evaluate(el=>el.getBoundingClientRect().width)).toBeGreaterThan(800);
  await bracket.evaluate(el=>{el.scrollLeft=el.scrollWidth});
  await expect.poll(()=>bracket.evaluate(el=>el.scrollLeft)).toBeGreaterThan(0);
  const section=page.locator('section').filter({has:page.getByRole('heading',{name:'Consolation bracket'})});
  await section.getByRole('button',{name:'Fit',exact:true}).click();
  await expect.poll(()=>bracket.evaluate(el=>el.scrollWidth-el.clientWidth)).toBeLessThanOrEqual(1);
  await expect.poll(()=>page.evaluate(()=>document.documentElement.scrollWidth)).toBe(320);
});

test('uses the same week grid for both brackets and spans two columns for series', async ({page}) => {
  await page.goto('/#/2025/playoffs');
  const grids=page.locator('.fixedFlow');
  await expect(grids).toHaveCount(2);
  const measure=()=>grids.evaluateAll(elements=>elements.map(grid=>{
    const match=(id:string)=>grid.querySelector<HTMLElement>(`[data-id="${id}"] .game`);
    const card=(id:string)=>match(id)?.offsetWidth;
    // Compare week positions before each mobile bracket's independent scroll.
    const scrollLeft=grid.closest('.fixedBracket')!.scrollLeft;
    const x=(id:string)=>{
      const card=match(id);
      return card ? card.getBoundingClientRect().left+scrollLeft : undefined;
    };
    return {
      canvas:grid.parentElement!.getBoundingClientRect().width,
      cardsFit:[...grid.querySelectorAll('.game')].every(card=>card.getBoundingClientRect().bottom<=grid.getBoundingClientRect().bottom),
      headerWidths:[...grid.querySelectorAll<HTMLElement>('.fixedWeeks span')].map(week=>week.offsetWidth),
      first:card('1'),next:card('4'),series:card('7'),semifinal:card('semi_1'),final:card('championship'),
      start:x('1')??x('semi_1'),thirdWeek:x('7')??x('championship'),
    };
  }));
  await expect.poll(async()=>{
    const [championship,consolation]=await measure();
    return championship?.semifinal&&consolation?.series;
  }).toBeTruthy();
  const [championship,consolation]=await measure();
  expect(championship.canvas).toBeCloseTo(consolation.canvas,1);
  expect(championship.cardsFit).toBe(true);
  expect(consolation.cardsFit).toBe(true);
  expect(championship.headerWidths).toEqual([532,532]);
  expect(consolation.headerWidths).toEqual([245,245,245,245]);
  expect(championship.semifinal).toBe(532);
  expect(championship.final).toBe(532);
  expect(consolation.series).toBe(532);
  expect(consolation.first).toBe(245);
  expect(consolation.next).toBe(245);
  expect(championship.start).toBeCloseTo(consolation.start!,1);
  expect(championship.thirdWeek).toBeCloseTo(consolation.thirdWeek!,1);

  const consolationGrid=grids.nth(1);
  const fifthPlace=consolationGrid.getByRole('link').filter({hasText:'5th / 6th place'});
  const [series,week16,week17]=await Promise.all([
    fifthPlace.boundingBox(),
    consolationGrid.locator('.fixedWeeks').getByText('Week 16',{exact:true}).boundingBox(),
    consolationGrid.locator('.fixedWeeks').getByText('Week 17',{exact:true}).boundingBox(),
  ]);
  expect(series!.x).toBeCloseTo(week16!.x,1);
  expect(series!.x+series!.width).toBeCloseTo(week17!.x+week17!.width,1);
  await expect(fifthPlace.getByText('W16',{exact:true})).toBeVisible();
  await expect(fifthPlace.getByText('W17',{exact:true})).toBeVisible();
});

test('centers the championship between the semifinals', async ({page}) => {
  await page.goto('/#/2025/playoffs');
  const bracket=page.getByRole('region',{name:'Championship bracket'});
  const center=async (id:string)=>{
    const box=await bracket.locator(`[data-id="${id}"] .game`).boundingBox();
    return box!.y+box!.height/2;
  };
  await expect.poll(async()=>{
    const [upper,lower,final]=await Promise.all(['semi_1','semi_2','championship'].map(center));
    return Math.abs(final-(upper+lower)/2);
  }).toBeLessThan(1);
  await expect(bracket.locator('.react-flow__edge')).toHaveCount(2);
});

test('uses centered gray connectors in the consolation bracket', async ({page}) => {
  await page.goto('/#/2025/playoffs');
  const bracket=page.getByRole('region',{name:'Consolation bracket'});
  const placement=bracket.locator('.react-flow__node[data-id="10"]');
  const target=placement.locator('.react-flow__handle.target');
  await expect(target).toHaveCount(1);
  const [card,port]=await Promise.all([placement.boundingBox(),target.boundingBox()]);
  expect(Math.abs(card!.y+card!.height/2-port!.y-port!.height/2)).toBeLessThan(2);
  const winner=bracket.locator('[data-id="10-8:winner"] .react-flow__edge-path');
  await expect(winner).toHaveCSS('stroke','rgb(133, 151, 173)');
  await expect(bracket.locator('.react-flow__edge')).toHaveCount(10);
  for(const id of ['4','5']){
    await expect(bracket.locator(`[data-id="${id}-2:reseeded"] .react-flow__edge-path`)).toHaveCSS('stroke-dasharray','none');
  }
  for(const id of ['8','9']){
    await expect(bracket.locator(`[data-id="${id}-6:reseeded"] .react-flow__edge-path`)).toHaveCSS('stroke-dasharray','2px, 4px');
  }
  for(const id of ['6','11']){
    await expect(bracket.locator(`.react-flow__edge[data-id^="${id}-"]`)).toHaveCount(0);
  }
});

test('traces a mixed trade across seasons while ranking observed player-only returns', async ({page}) => {
  const trade=(id:string,at:number,fields:object)=>({
    transaction_id:id,status_updated:at,created:at,leg:0,type:'trade',status:'complete',...fields,
  });
  const pick={season:'2026',round:2,roster_id:1,owner_id:2,previous_owner_id:1};
  const files:Record<string,unknown>={
    'index.json':{seasons:['2026','2025'],live_configured:true},
    'players.json':{p:{name:'First Player'},d:{name:'Draft Return'},h:{name:'Second Return'}},
    '2025/season.json':{
      season:'2025',completed_week:0,teams:{1:'Franchise A',2:'Franchise B'},owner_ids:{1:'a',2:'b'},
    },
    '2026/season.json':{
      season:'2026',completed_week:1,teams:{7:'Franchise B',8:'Franchise A'},owner_ids:{7:'b',8:'a'},
    },
    '2025/roster-history.json':{available:true,drafts:[],transactions:[
      trade('initial',100,{adds:{p:2},drops:{p:1},draft_picks:[pick]}),
    ]},
    '2026/roster-history.json':{available:true,drafts:[
      {player_id:'d',round:2,original_roster_id:8,roster_id:8,pick_no:12,draft_start_at:300,draft_last_pick_at:400},
    ],transactions:[
      trade('transfer',200,{adds:{h:7},drops:{h:8},draft_picks:[{...pick,roster_id:8,owner_id:8,previous_owner_id:7}]}),
      trade('direct',500,{adds:{d:7},drops:{d:8}}),
    ]},
    '2026/week-1.json':[
      {roster_id:7,players:['d'],starters:['d'],players_points:{d:12}},
      {roster_id:8,players:[],starters:[]},
    ],
  };
  await page.route('**/data/**',async route=>{
    const path=new URL(route.request().url()).pathname.split('/data/')[1];
    await route.fulfill({json:files[path]??[]});
  });

  await page.goto('/#/2025/trades');
  await page.locator('summary').filter({hasText:'2025'}).click();
  await expect(page.getByText('Drafted after verified transfers',{exact:false})).toBeVisible();
  await expect(page.getByText('Return to Franchise B')).toBeVisible();
  await expect(page.getByRole('link',{name:'Draft Return'}).first()).toHaveAttribute('href','#/2026/players/d');
  await page.getByLabel('Scope').selectOption('career');
  const rankings=page.getByRole('region',{name:'Franchise trade rankings'});
  const winner=rankings.getByRole('row').filter({hasText:'Franchise B'});
  await expect(winner.getByRole('cell',{name:'1/3',exact:true})).toBeVisible();
  await expect(winner.getByRole('cell',{name:'12.00',exact:true})).toHaveCount(2);
});

test('shows a top-five record book and a colored rivalry matrix', async ({page}) => {
  await page.goto('/#/2025/records');
  await expect(page.getByRole('heading',{name:'League record book'})).toBeVisible();
  const high=page.getByRole('region',{name:'Highest weekly score'});
  const scores=high.locator('tbody tr');
  await expect(scores).toHaveCount(5);
  const values=(await scores.locator('td:last-child').allTextContents()).map(Number);
  expect(values).toEqual([...values].sort((a,b)=>b-a));

  await page.getByRole('link',{name:'Rivalries'}).click();
  const matrix=page.getByRole('region',{name:'Rivalry records'});
  await expect(matrix.locator('td[style*="48, 160, 91"]').first()).toBeVisible();
  await expect(matrix.locator('td[style*="210, 65, 65"]').first()).toBeVisible();
  await expect.poll(()=>page.evaluate(()=>document.documentElement.scrollWidth-document.documentElement.clientWidth)).toBe(0);
  await matrix.getByRole('button').first().click();
  await expect(page.getByRole('heading',{name:'Matchup history'})).toBeVisible();
});

test('links to Manager Efficiency and Below the Cronin through More', async ({page}) => {
  await page.goto('/#/2025/cue-ball');
  await expect(page.getByRole('heading',{name:'Behind the Cue Ball'})).toBeVisible();
  await expect(page.getByRole('heading',{name:'Below the Cronin'})).toHaveCount(0);
  const navigation=page.getByRole('navigation');
  await expect(navigation.getByRole('link',{name:'Manager Efficiency'})).toHaveCount(0);
  await navigation.getByRole('link',{name:'More'}).click();
  await page.getByRole('link',{name:'Manager Efficiency',exact:true}).click();
  await expect(page.getByRole('heading',{name:'Manager efficiency',level:1})).toBeVisible();
  await expect(navigation.getByRole('link',{name:'More'})).toHaveClass('active');
  await navigation.getByRole('link',{name:'More'}).click();
  await page.getByRole('link',{name:'Below the Cronin',exact:true}).click();
  await expect(page).toHaveURL(/#\/2025\/below-the-cronin$/);
  await expect(page.getByRole('heading',{name:'Below the Cronin',level:1})).toBeVisible();
  await expect(navigation.getByRole('link',{name:'More'})).toHaveClass('active');
  const franchise=page.getByLabel('Placement franchise');
  const plot=page.getByRole('img',{name:/Annual franchise placement benefit/});
  const title=plot.locator('circle[stroke="#f5c66a"] title').filter({hasText:'2025 league championship'});
  await franchise.selectOption({label:"Tom Brady's Arm"});
  await expect(title).toHaveCount(1);
  await franchise.selectOption({label:'Favre From Over'});
  await expect(title).toHaveCount(0);
});

test('weekly scoring team lines start hidden and can be toggled', async ({page}) => {
  await page.goto('/#/2025/history');
  await page.getByLabel('Weekly chart season').selectOption('2025');
  const chart=page.locator('.scoringRange').filter({
    has:page.getByRole('heading',{name:'Weekly scoring — 2025',exact:true}),
  });
  const team=chart.getByRole('button',{name:'Wilfork For Food',exact:true});
  const line=chart.locator('svg g[aria-label="Wilfork For Food"]');
  await expect(team).toHaveAttribute('aria-pressed','false');
  await expect(line).toHaveCount(0);
  await expect(chart.getByRole('button',{name:'1',exact:true})).toHaveCount(0);
  await team.click();
  await expect(team).toHaveAttribute('aria-pressed','true');
  await expect(line.locator('circle')).toHaveCount(13);
  await chart.getByRole('button',{name:'None',exact:true}).click();
  await expect(line).toHaveCount(0);
});
