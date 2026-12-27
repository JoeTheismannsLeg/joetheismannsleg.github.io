import {rankDraftAlternatives,replayFullSeason,summarizeSwap,swapWeekDetailed} from './draftWhatIf';
import {observedProduction,pickBenchmark,tradeAssets,draftValue,type Observation,type PickAsset} from './draftTradeAnalytics';
import {createTradeHistory,type Chain,type DraftSelection,type TradeSeason,type TradeTransaction} from './tradeLineage';
import {evaluate,seasonPositions} from './lineupOptimizer';
import {homeStage,weeklyAwards,recentCompleted,seasonAwards,postseasonAwards,careerMilestones} from './homeAnalytics';
import {validLuckWeek,calculateLuck,pointsStandings,cutoffShare,historyStats,performanceHeat,topRecords,seasonStrength} from './analytics';
import {formatBuildAge} from './buildTime';
import katex from 'katex';
import 'katex/dist/katex.min.css';
import {useEffect,useLayoutEffect,useState,useRef} from 'react';
import {createRoot} from 'react-dom/client';
import {HashRouter,Link,useNavigate,useLocation} from 'react-router-dom';
import {ReactFlow,Background,Handle,Position, type Node, type Edge, type OnNodesChange} from '@xyflow/react';
import '@xyflow/react/dist/style.css';
import './style.css';

type Score=number|null;
type Game={teams:(string|null)[];weeks:number[];scores:Score[];weekly_scores:{week:number;scores:Score[]}[];feeders:string[];status:string;winner:string|null;resolution_method:string|null};
type SeedTrace={pool:string;method:string;wins?:number;tied?:string[];leader?:string|null;opponents?:Record<string,number[]>;value?:number;peers?:Record<string,number>};
type Season={seed_discrepancies?:Record<string,number|null>;seed_trace?:Record<string,SeedTrace[]>;owner_ids?:Record<string,string>;weekly_records?:Record<string,Record<string,{W:number;L:number}>>;starter_slots?:string[];season:string;teams:Record<string,string>;avatars:Record<string,string|null>;divisions:Record<string,string>;records:Record<string,{W:number;L:number;PF:number;PA:number}>;seeds:Record<string,string>;games:Record<string,Game>;current_week:number;completed_week:number;complete:boolean;final_standings:Record<string,string>;draft_order:Record<string,string>};
type Row={roster_id:number;matchup_id:number|null;points:Score;players?:string[];starters?:string[];players_points?:Record<string,number>;starters_points?:number[];bench_points?:number};
type Player={name:string;position:string;team:string;fantasy_positions?:string[]};
const base=import.meta.env.BASE_URL+'data/';
async function get<T>(path:string):Promise<T>{const res=await fetch(base+path);if(!res.ok)throw Error('Data unavailable: '+path);return res.json();}
function useData<T>(path:string):{data?:T;error?:string}{const [state,set]=useState<{path:string;data?:T;error?:string}>({path:''});useEffect(()=>{let active=true;get<T>(path).then(data=>{if(active)set({path,data})}).catch(e=>{if(active)set({path,error:String(e)})});return()=>{active=false}},[path]);return state.path===path?state:{};}
const score=(n:Score|undefined)=>n==null?'—':n.toFixed(2);
const label=(id:string)=>(({semi_1:'Semifinal 1',semi_2:'Semifinal 2',championship:'Championship',third_place:'Third place','7':'5th / 6th place','10':'7th / 8th place','11':'9th / 10th place'} as Record<string,string>)[id]||'Game '+id);
const regularEnd=(s:Season)=>Number(s.season)<=2020?12:13;
function Team({s,id,week,showRecord=true,showSeed=false}:{s:Season;id:string|null;week?:number;showRecord?:boolean;showSeed?:boolean}){if(!id)return <span>To be determined</span>;const avatar=s.avatars?.[id];const record=week===undefined?s.records[id]:s.weekly_records?.[String(week)]?.[id];return <span className="team">{avatar?<img alt="" src={'https://sleepercdn.com/avatars/thumbs/'+avatar}/>:<span className="avatar">{s.teams[id]?.slice(0,2)}</span>}<span>{showSeed&&<span className="weeklySeed">{Object.keys(s.seeds).find(k=>s.seeds[k]===id)||"—"}. </span>}{s.teams[id]||id}{showRecord&&<small>{record?record.W+'–'+record.L:'—'}</small>}</span></span>}
function feederLabel(feeder?:string){if(!feeder)return 'TBD';const [source,outcome]=feeder.split(':');if(source==='seed')return 'Seed '+outcome;return label(source)+(outcome?' '+outcome.charAt(0).toUpperCase()+outcome.slice(1):'');}
function Card({s,g,id,to,week}:{s:Season;g:Game;id:string;to:string;week?:number}){
 const twoWeekSeries=g.weeks.length>1;
 return <Link className="game" data-active={g.status==='in_progress'} state={{fromPlayoffs:true}} to={to}>
  <header>{label(id)} <small>{g.status.replace('_',' ')}</small></header>
  {twoWeekSeries&&<div className="seriesCardHeading">
   <div className="seriesCardScores">
    {g.weeks.map(week=><span key={week}>W{week}</span>)}<span>Total</span>
   </div>
  </div>}
  {g.teams.map((team,i)=><div key={i} className={'scoreRow '+(team&&g.winner===team?'winner':team&&g.winner?'loser':'')}>
   <span className="seed">{Object.keys(s.seeds).find(key=>s.seeds[key]===team)||''}</span>
   {team?<Team s={s} id={team} week={week}/>:<span className="feederTeam">{feederLabel(g.feeders[i])}</span>}
   {g.winner&&<span className="resultMark">{g.winner===team?'W':'L'}</span>}
   {twoWeekSeries?<div className="seriesCardScores">
    {g.weeks.map(week=>{
     const points=g.weekly_scores.find(entry=>entry.week===week)?.scores[i];
     return <span className="weekly" key={week} title={`Week ${week}: ${points==null?'Pending':score(points)}`}>{score(points)}</span>;
    })}
    <strong title="Series total">{score(g.scores[i])}</strong>
   </div>:<strong>{score(g.scores[i])}</strong>}
  </div>)}
 </Link>;
}
function MatchNode({data}:{data:Record<string,unknown>}){const {s,g,id}=data as {s:Season;g:Game;id:string};return <>{id!=='third_place'&&!id.startsWith('semi_')&&<Handle type="target" position={Position.Left}/>}<Card s={s} g={g} id={id} to={'/'+s.season+'/game/'+id}/>{id!=='third_place'&&id!=='championship'&&<Handle type="source" position={Position.Right}/>}</>}
const nodeTypes={match:MatchNode};
const champ:Record<string,number>={semi_1:0,semi_2:190,championship:95,third_place:285};
// The visual bracket shows only the advancement paths highlighted in the reference.
const consolationLinks:Record<string,readonly string[]>={
 '4':['1:winner','2:reseeded'],
 '5':['3:winner','2:reseeded'],
 '7':['4:winner','5:winner'],
 '8':['6:reseeded'],
 '9':['6:reseeded'],
 '10':['8:winner','9:winner'],
};
const cons:Record<string,number>={'1':0,'2':190,'3':380,'4':93,'5':283,'6':552,'7':188,'8':435,'9':625,'10':530,'11':720};
function Bracket({s,championship}:{s:Season;championship:boolean}){
 const layout=championship?champ:cons;
 const [collapsed,setCollapsed]=useState(false);
 const [list,setList]=useState(false);
 const [zoom,setZoom]=useState<number|'fit'>();
 const nav=useNavigate();
 const columnWidth=245, columnGap=42, columnStep=columnWidth+columnGap;
 const spanWidth=(weeks:number)=>weeks*columnStep-columnGap;
 const startWeek=regularEnd(s)+1;
 const width=spanWidth(4),height=championship?510:920;
 const [available,setAvailable]=useState(0);
 const ref=useRef<HTMLDivElement>(null);
 useEffect(()=>{
  const el=ref.current;
  if(!el)return;
  let frame=0;
  const measure=()=>{if(el.clientWidth)setAvailable(el.clientWidth)};
  const observer=new ResizeObserver(()=>{
   cancelAnimationFrame(frame);
   frame=requestAnimationFrame(measure);
  });
  measure();
  observer.observe(el);
  return()=>{observer.disconnect();cancelAnimationFrame(frame)};
 },[list]);
 const fit=Math.min(1,(available||width)/width);
 const readingScale=Math.max(fit,.8);
 const scale=zoom==='fit'?fit:Math.max(fit,zoom??readingScale);
 const scrollable=available>0&&width*scale>available+1;
 // Championship rounds span two weeks. Consolation has a column per week.
 const weekOffset=Math.min(3,Math.max(0,s.current_week-startWeek));
 const roundStart=championship?weekOffset-weekOffset%2:weekOffset;
 const roundCenter=roundStart*columnStep+spanWidth(championship?2:1)/2;
 const enlarged=scale>readingScale+1e-6;
 const anchor=useRef<{x:number;y:number;offset:number;offsetY:number}|null>(null);
 const fitted=zoom==='fit'||(zoom!==undefined&&scale===fit);
 useLayoutEffect(()=>{
  const el=ref.current;
  if(!el||!available)return;
  if(!enlarged)el.scrollTop=0;
  if(anchor.current){
   el.scrollLeft=anchor.current.x*scale-anchor.current.offset;
   if(enlarged)el.scrollTop=anchor.current.y*scale-anchor.current.offsetY;
   anchor.current=null;
  }else if(window.matchMedia('(max-width:650px)').matches){
   el.scrollLeft=roundCenter*scale-el.clientWidth/2;
  }else if(zoom===undefined)el.scrollLeft=0;
 },[available,scale,roundCenter,s.season,list,zoom,enlarged]);

 useEffect(()=>{
  const el=ref.current;
  if(!el||!available)return;
  const canvas=el.querySelector<HTMLElement>('.bracketCanvas')!;
  let pinch:{distance:number;scale:number;x:number;y:number}|undefined;
  const handleTouch=(event:TouchEvent)=>{
   if(event.touches.length!==2){pinch=undefined;return}
   if(event.cancelable)event.preventDefault();
   const [a,b]=Array.from(event.touches);
   const distance=Math.hypot(a.clientX-b.clientX,a.clientY-b.clientY);
   if(!distance)return;
   const center=(a.clientX+b.clientX)/2;
   const centerY=(a.clientY+b.clientY)/2;
   if(!pinch){
    const rect=canvas.getBoundingClientRect();
    const initial=rect.width/width;
    pinch={distance,scale:initial,x:(center-rect.left)/initial,y:(centerY-rect.top)/initial};
    return;
   }
   const next=Math.min(2,Math.max(fit,pinch.scale*distance/pinch.distance));
   if(Math.abs(canvas.getBoundingClientRect().width-next*width)<.01)return;
   const viewport=el.getBoundingClientRect();
   anchor.current={x:pinch.x,y:pinch.y,offset:center-viewport.left,offsetY:centerY-viewport.top};
   setZoom(next);
  };
  const end=()=>{pinch=undefined};
  // Capture two-finger gestures before the graph, leaving single-touch scrolling native.
  el.addEventListener('touchstart',handleTouch,{passive:false,capture:true});
  el.addEventListener('touchmove',handleTouch,{passive:false,capture:true});
  el.addEventListener('touchend',end,true);
  el.addEventListener('touchcancel',end,true);
  return()=>{
   el.removeEventListener('touchstart',handleTouch,true);
   el.removeEventListener('touchmove',handleTouch,true);
   el.removeEventListener('touchend',end,true);
   el.removeEventListener('touchcancel',end,true);
  };
 },[available,fit,width,list]);
 const name=championship?'Championship bracket':'Consolation bracket';
 const [cardHeights,setCardHeights]=useState<Record<string,number>>({});
 const measureCards:OnNodesChange=changes=>{
  setCardHeights(previous=>{
   let updated=previous;
   for(const change of changes){
    if(change.type!=='dimensions'||!change.dimensions||updated[change.id]===change.dimensions.height)continue;
    updated={...updated,[change.id]:change.dimensions.height};
   }
   return updated;
  });
 };
 const firstHeight=cardHeights.semi_1,secondHeight=cardHeights.semi_2,finalHeight=cardHeights.championship;
 const finalY=firstHeight&&secondHeight&&finalHeight
  ?(champ.semi_1+champ.semi_2)/2+(firstHeight+secondHeight)/4-finalHeight/2
  :champ.championship;
 const nodes:Node[]=Object.entries(layout).map(([id,y])=>{
  const g=s.games[id];
  const alignedY=(id==='championship'||id==='third_place')?y+finalY-champ.championship:y;
  return {id,type:'match',position:{x:(g.weeks[0]-startWeek)*columnStep,y:alignedY+44},
   style:{width:spanWidth(g.weeks.length)},data:{s,g,id},draggable:false,selectable:false};
 });
 const edges:Edge[]=Object.entries(championship?{championship:s.games.championship.feeders}:consolationLinks).flatMap(([id,feeders])=>feeders.flatMap(feeder=>{
  const [source,outcome]=feeder.split(':');
  if(source==='seed'||!(source in layout))return [];
  const strokeDasharray=outcome==='loser'?'7 4':outcome==='reseeded'&&source!=='2'?'2 4':undefined;
  return [{id:id+'-'+feeder,source,target:id,type:'smoothstep',pathOptions:{offset:0,borderRadius:championship?0:3},style:{stroke:'#8597ad',strokeWidth:2,strokeDasharray}}];
 }));
 const headings=championship?[0,2]:[0,1,2,3];
 return <section><div className="sectionHead"><h2>{name}</h2>
 <button className="collapseBracket" aria-expanded={!collapsed} aria-label={(collapsed?'Expand ':'Collapse ')+name} onClick={()=>setCollapsed(!collapsed)}>{collapsed?'Expand':'Collapse'}</button>
 <button className={collapsed?'collapsedView':''} onClick={()=>setList(!list)}>{list?'Full bracket':'Round view'}</button></div>
 <div className={collapsed?'collapsedView':''}>
 {list?<div className="cards">{Object.keys(layout).sort((a,b)=>s.games[a].weeks[0]-s.games[b].weeks[0]).map(id=><Card key={id} s={s} g={s.games[id]} id={id} to={'/'+s.season+'/game/'+id}/>)}</div>:<>
 <div className="bracketZoom"><button aria-label="Zoom out" disabled={scale<=fit} onClick={()=>setZoom(Math.max(fit,scale-.25))}>−</button><button onClick={()=>setZoom(fitted?undefined:'fit')}>{fitted?'Reset':'Fit'}</button><button aria-label="Zoom in" disabled={scale>=2} onClick={()=>setZoom(Math.min(2,scale+.25))}>+</button></div>
 {!championship&&<ul className="bracketLegend"><li>Winner</li><li>Loser</li><li>Reseeded</li></ul>}
 {scrollable&&<p className="bracketScrollHint">Scroll sideways to see other rounds.</p>}
 <div ref={ref} className="fixedBracket" style={enlarged?{maxHeight:`min(${height*readingScale}px, 70svh)`,overflowY:'auto',overscrollBehavior:'contain'}:undefined} role="region" aria-label={name} tabIndex={scrollable?0:undefined}><div className="bracketCanvas" style={{width:width*scale,height:height*scale}}><div className={'flow fixedFlow '+(championship?'champ':'cons')} style={{width,height,transform:'scale('+scale+')',transformOrigin:'top left'}}>
 <div className="fixedWeeks">{headings.map(w=><span key={w} style={{left:w*columnStep,width:spanWidth(championship?2:1)}}>Week {startWeek+w}{championship?'–'+(startWeek+1+w):''}</span>)}</div>
 <ReactFlow proOptions={{hideAttribution:true}} nodes={nodes} edges={edges} onNodesChange={championship?measureCards:undefined} nodeTypes={nodeTypes} viewport={{x:0,y:0,zoom:1}} minZoom={1} maxZoom={1} nodesConnectable={false} nodesDraggable={false} elementsSelectable={false} panOnDrag={false} panOnScroll={false} zoomOnScroll={false} zoomOnPinch={false} zoomOnDoubleClick={false} nodesFocusable={false} preventScrolling={false} onNodeClick={(event,node)=>{if(!(event.target as Element).closest('a'))nav('/'+s.season+'/game/'+node.id,{state:{fromPlayoffs:true}})}}><Background/></ReactFlow></div></div></div></>}</div></section>
}
const divisionChampion={icon:'👑',label:'Division champion'};
const wildcardTeam={icon:'🏅',label:'Wildcard'};
function StandingSeed({seed,qualified=true}:{seed:number;qualified?:boolean}){
 const marker=qualified?(seed<=2?divisionChampion:seed<=4?wildcardTeam:null):null;
 return <span className="standingSeed">{seed}{marker&&<span role="img" aria-label={marker.label} title={marker.label}>{marker.icon}</span>}</span>;
}
function StandingsLegend(){
 return <ul className="standingsLegend" aria-label="Standings legend">
  {[divisionChampion,wildcardTeam].map(({icon,label})=><li key={label}><span aria-hidden="true">{icon}</span> {label}</li>)}
 </ul>;
}
function SeedStandings({s}:{s:Season}){
 const rankPoints=(metric:'PF'|'PA')=>{
  const totals=Object.values(s.records).map(record=>record[metric]).filter(Number.isFinite);
  totals.sort((a,b)=>metric==='PF'?b-a:a-b);
  return totals;
 };
 const pointsFor=rankPoints('PF'),pointsAgainst=rankPoints('PA');
 const pointCell=(total:number|undefined,totals:number[])=>{
  const rank=total===undefined?-1:totals.indexOf(total)+1;
  if(total===undefined||rank<=0)return '—';
  const position=(rank-1)/Math.max(1,totals.length-1);
  return <>{total.toFixed(2)} <span className="seedPointsRank" style={{color:`hsl(${130*(1-position)} 72% 70%)`}}>({rank})</span></>;
 };
 const name=(id:string)=>s.teams[id]||id;
 const short=(id:string)=>({'Wilfork For Food':'Food','Bratwurst Aficionado':'Brat','Paper Champions':'Paper','Sweet Carroll Line':'Sweet','Favre From Over':'Favre','Los Dophins':'Dophs',"Tom Brady's Arm":'Arm','Tiny Bruschi':'Bruschi','Hide Your Beagles':'Beagles','patjablonski':'Jabl','Team Jablonski':'Jabl'} as Record<string,string>)[name(id)]||name(id);
 const division=(id:string)=>String(s.divisions[id])==='1'?'Boats':String(s.divisions[id])==='2'?'Hoes':s.divisions[id];
 const describe=(t:SeedTrace)=>{
  if(t.method==='head_to_head')return 'H2H: '+Object.entries(t.opponents||{}).map(([id,wl])=>wl.join('–')+' against '+short(id)).join(', ')+'.'+(Object.keys(t.opponents||{}).length>1?(t.leader?' Clear leader: '+short(t.leader)+'.':' No clear leader.'):'');
  if(t.method==='fallback')return 'Exact tie; league vote not verified.';
  if(t.method==='points_for'||t.method==='points_against'){
   const peers=Object.entries(t.peers||{});if(t.value===undefined||!peers.length)return '';
   return (t.method==='points_for'?'PF: ':'PA: ')+peers.map(([id,v])=>{const d=Math.round((t.value!-v)*100)/100;return (d===0?'tied':(d>0?'+':'')+d.toFixed(2))+(peers.length>1?' against '+short(id):'')}).join(', ')+'.';
  }
  return '';
 };
 return <section><h2>{s.completed_week<regularEnd(s)?'Projected regular-season standings':'Final regular-season standings'}</h2><table className="croninTable seedStandingsTable"><colgroup><col className="seedRankCol"/><col className="seedTeamCol"/><col className="seedRecordCol"/><col className="seedPointsCol"/><col className="seedPointsCol"/><col/></colgroup><thead><tr><th>Seed</th><th>Team</th><th>W–L</th><th>Points for</th><th>Points against</th><th>Ranking explanation</th></tr></thead><tbody>{Array.from({length:10},(_,i)=>{
  const id=s.seeds[String(i+1)],r=s.records[id],trace=s.seed_trace?.[id]||[];
  const pool=i<2?'Division champions':'Non-division winners';
  const parts:string[]=[];
  if(i<2)parts.push(division(id)+' Division champion.');
  else if(i<4)parts.push('Wildcard '+(i-1)+'.');
  if(i===0&&trace.some(t=>t.pool===pool&&t.method==='wins'&&!t.tied?.length))parts.push('Most wins.');
  if(i<2){const divisionTrace=trace.filter(t=>t.pool==='Division '+s.divisions[id]&&t.method!=='wins').map(describe).filter(Boolean);if(divisionTrace.length)parts.push('Division: '+divisionTrace.join(' '));}
  parts.push(...trace.filter(t=>t.pool===pool&&t.method!=='wins').map(describe).filter(Boolean));
  const mismatch=Object.prototype.hasOwnProperty.call(s.seed_discrepancies||{},id);
  return <tr key={i}><td><StandingSeed seed={i+1} qualified={Boolean(id)}/></td><td>{id?<Link to={'/'+s.season+'/teams/'+id}>{short(id)}</Link>:'—'}</td><td>{r?r.W+'–'+r.L:'—'}</td><td>{pointCell(r?.PF,pointsFor)}</td><td>{pointCell(r?.PA,pointsAgainst)}</td><td>{mismatch?'Archived seed differs from replay (seed '+(s.seed_discrepancies?.[id]??'unknown')+').':trace.length?parts.join(' ')||'—':'Ranking evidence missing.'}</td></tr>;
 })}</tbody></table></section>
}
const draftOrderTitle='Draftception Order';

function PlayoffResults({s}:{s:Season}){
 return [
  {title:'Final placements',places:s.final_standings},
  {title:draftOrderTitle,places:s.draft_order},
 ].map(({title,places})=>{
  const entries=Object.entries(places);
  if(!entries.length)return null;
  return <section key={title} aria-label={title}>
   <h2>{title}</h2>
   {!s.complete&&<p>Confirmed results so far.</p>}
   <ol>{entries.map(([rank,id])=><li key={rank} value={Number(rank)}>{s.teams[id]}</li>)}</ol>
  </section>;
 });
}

const mobileGameNames:Record<string,string>={
 third_place:'Third Place','7':'Fifth Place (Game 7)','8':'Trinket Semi 1 (Game 8)','9':'Trinket Semi 2 (Game 9)',
};
function ScoreFreshness({active}:{active:boolean}){
 const updated=import.meta.env.VITE_DEPLOY_TIME;
 const now=useBuildClock(updated);
 const age=updated&&formatBuildAge(updated,now);
 if(!age)return null;
 const stale=active&&now-Date.parse(updated)>=30*60_000;
 return <small className={stale?'staleScores':''}>Site updated <time dateTime={updated} title={new Date(updated).toLocaleString()}>{age}</time>{stale&&' · Scores may be stale'}</small>
}
function MobileScoreboard({s}:{s:Season}){
 if(s.complete||s.current_week<=regularEnd(s))return null;
 const games=[...Object.keys(champ),...Object.keys(cons)]
  .map(id=>[id,s.games[id]] as const)
  .filter(([,game])=>game?.weeks.includes(s.current_week)&&game.teams.every(Boolean));
 if(!games.length)return null;

 return <section className="mobileScores" aria-label="Current matchups">
  <h2>Week {s.current_week} matchups</h2>
  <ScoreFreshness active={games.some(([,g])=>g.status==='in_progress')}/>
  {games.map(([id,game])=><Link key={id} data-active={game.status==='in_progress'} state={{fromPlayoffs:true}} to={'/'+s.season+'/game/'+id}>
   <div className="mobileScoreLine">
    <strong>{mobileGameNames[id]??label(id)}</strong>
    {game.weeks.length>1&&game.weeks.map(w=><span key={w}>W{w}</span>)}
    <span>{game.weeks.length>1?'Total':'Score'}</span>
   </div>
   {game.teams.map((team,i)=><div className="mobileScoreLine" key={team}>
    <span>{s.teams[team!]||team}</span>
    {game.weeks.length>1&&game.weeks.map(w=><span key={w}>{score(game.weekly_scores.find(row=>row.week===w)?.scores[i])}</span>)}
    <strong>{score(game.scores[i])}</strong>
   </div>)}
  </Link>)}
 </section>
}

// Keep the bracket components mounted during a matchup visit so zoom, pan,
 // round view and collapsed sections survive browser Back and the in-app link.
function Playoffs({s,away}:{s:Season;away:boolean}){
 const savedY=useRef<number|null>(null);
 useLayoutEffect(()=>{
  if(away)window.scrollTo(0,0);
  else if(savedY.current!==null)window.scrollTo(0,savedY.current);
 },[away]);
 return <div hidden={away} onClickCapture={()=>{savedY.current=window.scrollY}}><h1>{s.completed_week<regularEnd(s)?'Projected playoffs':'JTL Playoffs'}</h1><p>{s.completed_week<regularEnd(s)?'If the regular season ended today · standings through completed week '+s.completed_week:s.complete?'Final results':'Official bracket · scores through week '+s.current_week}</p><MobileScoreboard s={s}/><Bracket s={s} championship/><Bracket s={s} championship={false}/><PlayoffResults s={s}/></div>}
function regularWinner(rows:Row[],complete:boolean){if(!complete||rows.length!==2||rows.some(r=>r.points==null)||rows[0].points===rows[1].points)return null;return String((rows[0].points!>rows[1].points!?rows[0]:rows[1]).roster_id)}
function WeeklyRow({s,g,week,to}:{s:Season;g:Game;week:number;to:string}){const scores=g.weekly_scores.find(w=>w.week===week)?.scores??(g.weeks.length===1?g.scores:[null,null]);return <Link className="weeklyRow" to={to}>{[0,1].map(i=><span key={i} className={'weeklySide side'+i}><span className="weeklyName">{g.teams[i]?<Team s={s} id={g.teams[i]} week={week} showSeed={week>regularEnd(s)} showRecord={week<=regularEnd(s)}/>:feederLabel(g.feeders[i])}</span><strong className={g.winner?(g.winner===g.teams[i]?'winner':'loser'):''}>{score(scores[i])}</strong></span>)}<span className="weeklyVs" aria-hidden="true">vs</span></Link>}
function Weekly({s,week}:{s:Season;week:number}){const {data,error}=useData<Row[]>(s.season+'/week-'+week+'.json');const nav=useNavigate();const postseason=week>regularEnd(s);const groups=Object.entries((data||[]).reduce<Record<string,Row[]>>((a,r)=>{(a[String(r.matchup_id)]??=[]).push(r);return a},{})).filter(([k,v])=>k!=='null'&&v?.length===2);return <><div className="sectionHead"><h1>Weekly matchups</h1><select aria-label="Week" value={week} onChange={e=>nav('/'+s.season+'/matchups/'+e.target.value)}>{Array.from({length:Math.max(s.current_week,s.completed_week,week,1)},(_,i)=><option key={i} value={i+1}>Week {i+1}</option>)}</select></div>{postseason?<div className="weeklyPostseason">{[{title:'Playoff',layout:champ},{title:'Consolation',layout:cons}].map(({title,layout})=>{const games=Object.entries(s.games).filter(([id,g])=>id in layout&&g.weeks.includes(week));return games.length?<div className="weeklyBracketGroup" key={title}><h2>{title}</h2><div className="weeklyRows">{games.map(([id,g])=><WeeklyRow key={id} s={s} g={g} week={week} to={'/'+s.season+'/game/'+id+'?week='+week}/>)}</div></div>:null})}</div>:<>{error&&<p role="alert">{error}</p>}{!data&&!error&&<p>Loading matchups…</p>}<div className="weeklyRows">{groups.map(([id,rs])=>{const rows=rs!;const g:Game={teams:rows.map(r=>String(r.roster_id)),weeks:[week],scores:rows.map(r=>r.points),weekly_scores:[],feeders:[],status:week<=s.completed_week?'complete':'in_progress',winner:regularWinner(rows,week<=s.completed_week),resolution_method:null};return <WeeklyRow key={id} s={s} g={g} week={week} to={'/'+s.season+'/matchups/'+week+'/'+id}/>})}</div></>}</>}
function Lineups({s,week,ids,winner}:{s:Season;week:number;ids:(string|null)[];winner?:string|null}){
 const {data,error}=useData<Row[]>(s.season+'/week-'+week+'.json');
 const {data:players}=useData<Record<string,Player>>('players.json');
 if(!data&&!error)return <p>Loading lineups…</p>;
 const left=data?.find(x=>String(x.roster_id)===ids[0]),right=data?.find(x=>String(x.roster_id)===ids[1]);
 const name=(p?:string)=>!p||p==='0'?'—':players?.[p]?.name||p;
 const pos=(p?:string)=>p?players?.[p]?.position:undefined;
 const player=(p?:string)=><>{p&&p!=='0'?<Link to={'/'+s.season+'/players/'+p}>{name(p)}</Link>:name(p)} {pos(p)&&<small className="playerPosition">{pos(p)}</small>}</>;
 const slot=(k:number)=>{const raw=s.starter_slots?.[k];return raw==='FLEX'||raw==='RB_WR_TE'?'FLEX':raw==='SUPER_FLEX'?'SFLEX':raw||'—'};
 const pts=(r:Row|undefined,p:string|undefined,k:number,bench:boolean)=>p&&p!=='0'?score(r?.players_points?.[p]??(!bench?r?.starters_points?.[k]:undefined)):'—';
 const renderRows=(bench:boolean)=>{
  const list=(r?:Row)=>bench?(r?.players||[]).filter(p=>!r?.starters?.includes(p)):(r?.starters||[]);
  const l=list(left),r=list(right);
  return Array.from({length:Math.max(l.length,r.length,bench?0:(s.starter_slots?.length||0))},(_,k)=>{
   return <tr key={k}><td>{player(l[k])}</td><td>{pts(left,l[k],k,bench)}</td><td className="slot">{bench?'':slot(k)}</td><td>{pts(right,r[k],k,bench)}</td><td>{player(r[k])}</td></tr>;
  });
 };
 return <div className="matchupLineup"><div className="lineupTotals"><div className={winner?(winner===ids[0]?'winner':'loser'):''}><Team s={s} id={ids[0]??null} week={week}/><strong>{score(left?.points)} {winner&&<small className="resultMark">{winner===ids[0]?'W':'L'}</small>}</strong></div><span>W{week}</span><div className={winner?(winner===ids[1]?'winner':'loser'):''}><Team s={s} id={ids[1]??null} week={week}/><strong>{score(right?.points)} {winner&&<small className="resultMark">{winner===ids[1]?'W':'L'}</small>}</strong></div></div>
 {!left?.starters&&!right?.starters&&<p>Lineups not yet available.</p>}<><table className="versus"><colgroup><col/><col className="pointsCol"/><col className="positionCol"/><col className="pointsCol"/><col/></colgroup><thead><tr><th>Starter</th><th>PTS</th><th>POS</th><th>PTS</th><th>Starter</th></tr></thead><tbody>{renderRows(false)}</tbody></table><details className="bench" open><summary>Bench</summary><table className="versus"><colgroup><col/><col className="pointsCol"/><col className="positionCol"/><col className="pointsCol"/><col/></colgroup><tbody>{renderRows(true)}</tbody></table></details></></div>
}
function SeriesScore({s,g}:{s:Season;g:Game}){
 return <div className="seriesScore"><div className="lineupTotals">{[0,1].map(i=><div key={i} className={g.winner?(g.winner===g.teams[i]?'winner':'loser'):''}><Team s={s} id={g.teams[i]??null} week={Math.min(s.current_week,g.weeks[g.weeks.length-1])}/>{g.winner&&<small className="resultMark">{g.winner===g.teams[i]?'Winner':'Loser'}</small>}</div>)}</div><table className="seriesTable"><tbody>{g.weeks.map(w=><tr key={w}><td>{score(g.weekly_scores.find(x=>x.week===w)?.scores[0])}</td><th>Week {w}</th><td>{score(g.weekly_scores.find(x=>x.week===w)?.scores[1])}</td></tr>)}<tr className="seriesTotal"><td>{score(g.scores[0])}</td><th>Total</th><td>{score(g.scores[1])}</td></tr></tbody></table></div>
}
function Detail({s,id,week}:{s:Season;id:string;week?:number}){const navigate=useNavigate();const {data}=useData<Row[]>(s.season+'/week-'+(week||s.games[id]?.weeks[0]||1)+'.json');const location=useLocation();const requested=Number(new URLSearchParams(location.search).get('week'))||null;const [selected,setSelected]=useState<number|null>(requested);const rows=data?.filter(r=>String(r.matchup_id)===id)||[];const g=week?{teams:rows.map(r=>String(r.roster_id)),weeks:[week],scores:rows.map(r=>r.points),status:week<=s.completed_week?'complete':'in_progress',resolution_method:null,winner:regularWinner(rows,week<=s.completed_week)}:s.games[id];if(!g)return <p>Matchup not found.</p>;return <article className="matchupDetail"><div className="matchupToolbar"><Link onClick={event=>{
 if(location.state?.fromPlayoffs&&event.button===0&&!event.metaKey&&!event.ctrlKey&&!event.shiftKey&&!event.altKey){
  event.preventDefault();
  navigate(-1);
 }
}} to={'/'+s.season+(week||requested?'/matchups/'+(week||requested):'/playoffs')}>← Back</Link><span>{g.status.replaceAll('_',' ')} {g.resolution_method&&' · '+g.resolution_method.replaceAll('_',' ')}</span></div>{!week&&s.games[id]?.weeks.length>1&&<SeriesScore s={s} g={s.games[id]}/>} {g.weeks.length>1&&<div className="tabs"><button aria-pressed={selected===null} onClick={()=>setSelected(null)}>Both weeks</button>{g.weeks.map(w=><button key={w} aria-pressed={selected===w} onClick={()=>setSelected(w)}>Week {w}</button>)}</div>}{(selected&&g.weeks.includes(selected)?[selected]:g.weeks).map(w=><div key={w}><Lineups s={s} week={w} ids={g.teams} winner={g.weeks.length===1?g.winner:null}/></div>)}</article>}
function Standings({s}:{s:Season}){return <><h1>Standings</h1>{[...new Set(Object.values(s.divisions))].map(d=><section className="divisionStandings" key={d}><h2>{String(d)==="1"?"Boats":String(d)==="2"?"Hoes":d}</h2><table className="standingsTable"><thead><tr><th>Seed</th><th>Team</th><th>W–L</th><th>PF</th><th>PA</th></tr></thead><tbody>{Object.entries(s.seeds).filter(([,id])=>s.divisions[id]===d).map(([seed,id])=><tr key={id}><td><StandingSeed seed={Number(seed)}/></td><td><Link to={'/'+s.season+'/teams/'+id}><Team s={s} id={id} showRecord={false}/></Link></td><td>{s.records[id].W}–{s.records[id].L}</td><td>{score(s.records[id].PF)}</td><td>{score(s.records[id].PA)}</td></tr>)}</tbody></table></section>)}<SeedStandings s={s}/><StandingsLegend/></>}
function HistoryMatch({s,id,week,g,to}:{s:Season;id:string;week:number;g:Game;to:string}){
 const left=g.teams.indexOf(id),right=left===0?1:0;
 return <Link className="historyMatch" to={to} aria-label={'Week '+week+' matchup'}><span className="historyWeek">W{week}</span><strong className="historyScores">{score(g.scores[left])}</strong><span className={'historyResult '+(g.winner===id?'winner':g.winner?'loser':'')}>{g.winner===id?'W':g.winner?'L':'—'}</span><strong className="historyScores">{score(g.scores[right])}</strong><span className="historyOpponent">{s.teams[g.teams[right]||'']||'TBD'}</span></Link>;
}
function TeamHistoryWeek({s,id,week}:{s:Season;id:string;week:number}){
 const {data,error}=useData<Row[]>(s.season+'/week-'+week+'.json');
 if(week>regularEnd(s)){
  const entry=Object.entries(s.games).find(([,g])=>g.weeks.includes(week)&&g.teams.includes(id));
  if(!entry)return null;
  const [gameId,g]=entry;
  const weekly=g.weekly_scores.find(w=>w.week===week);
  const display={...g,weeks:[week],scores:weekly?.scores??[null,null],weekly_scores:[],winner:g.weeks.length===1?g.winner:null};
  return <HistoryMatch s={s} id={id} week={week} g={display} to={'/'+s.season+'/game/'+gameId+'?week='+week}/>;
 }
 const own=data?.find(r=>String(r.roster_id)===id);
 const opponent=own?.matchup_id!=null?data?.find(r=>r.matchup_id===own.matchup_id&&String(r.roster_id)!==id):undefined;
 if(!own||!opponent)return <div className="historyMatch historyEmpty"><span className="historyWeek">W{week}</span><span>{error?'Data unavailable':data?'No recorded matchup':'Loading…'}</span></div>;
 const rows=[own,opponent];
 const g:Game={teams:rows.map(r=>String(r.roster_id)),weeks:[week],scores:rows.map(r=>r.points),weekly_scores:[],feeders:[],status:week<=s.completed_week?'complete':'in_progress',winner:regularWinner(rows,week<=s.completed_week),resolution_method:null};
 return <HistoryMatch s={s} id={id} week={week} g={g} to={'/'+s.season+'/matchups/'+week+'/'+own.matchup_id}/>;
}
function Teams({s,id}:{s:Season;id?:string}){return <><h1>{id?s.teams[id]:'Teams'}</h1>{id?<><p>{s.records[id]?.W}–{s.records[id]?.L} · {score(s.records[id]?.PF)} points for</p><div className="historySchedule"><div className="historyMatch historyHeader"><span>Week</span><span>Matchup</span><span>Opponent</span></div>{Array.from({length:s.current_week},(_,i)=><TeamHistoryWeek key={i} s={s} id={id} week={i+1}/>)}</div><RosterHistory s={s} id={id}/></>:<div className="cards">{Object.keys(s.teams).map(t=><Link className="game" key={t} to={'/'+s.season+'/teams/'+t}><Team s={s} id={t}/></Link>)}</div>}</>}
type ScoringPoint={label:string;low:number;high:number;avg:number;lowNames:string;highNames:string;count:number};
type ScoringSample={id:string;points:number;name:string;week:number;owner?:string};
function scoringPoint(label:string,samples:ScoringSample[]):ScoringPoint|null{if(!samples.length)return null;const low=Math.min(...samples.map(x=>x.points)),high=Math.max(...samples.map(x=>x.points));const names=(v:number)=>samples.filter(x=>x.points===v).map(x=>x.name+' (W'+x.week+')').join(', ');return {label,low,high,avg:samples.reduce((a,x)=>a+x.points,0)/samples.length,lowNames:names(low),highNames:names(high),count:samples.length}}
function ScoringRange({title,labels,points,series=[],relative=false,weekly=false}:{title:string;labels:string[];points:(ScoringPoint|null)[];series?:{id:string;name:string;values:(number|null)[]}[];relative?:boolean;weekly?:boolean}){
 const [selected,setSelected]=useState<number|null>(null);const [visible,setVisible]=useState<string[]>([]);const colors=['#fbbf24','#34d399','#f472b6','#60a5fa','#fb923c','#c084fc','#2dd4bf','#f87171','#a3e635','#e2e8f0'];const valid=points.filter((p):p is ScoringPoint=>p!==null);const bound=Math.max(10,Math.ceil(Math.max(0,...valid.flatMap(p=>[Math.abs(p.low),Math.abs(p.high)]))/10)*10);const max=relative?bound:Math.max(50,Math.ceil(Math.max(0,...valid.map(p=>p.high))/50)*50),min=relative?-bound:Math.min(0,Math.floor(Math.min(0,...valid.map(p=>p.low))/50)*50);const x=(i:number)=>45+i*540/Math.max(1,labels.length-1),y=(v:number)=>210-(v-min)*185/(max-min);const groups:number[][]=[];points.forEach((p,i)=>{if(p){const last=groups[groups.length-1];if(last&&last[last.length-1]===i-1)last.push(i);else groups.push([i])}});const p=selected==null?null:points[selected];
 return <section className="scoringRange"><h3>{title}</h3><svg viewBox="0 0 600 240" role="img" onPointerLeave={weekly?()=>setSelected(null):undefined} aria-label={title+(relative?' in percent relative to league average':' in fantasy points')}>{Array.from({length:5},(_,i)=>min+(max-min)*i/4).map(v=><g key={v}><line x1="45" x2="585" y1={y(v)} y2={y(v)} stroke="#52647c" strokeDasharray="3 4"/><text x="39" y={y(v)+4} textAnchor="end" fontSize="12" fill="currentColor">{relative?(v>0?'+':'')+v.toFixed(0)+'%':Math.round(v)}</text></g>)}{groups.map(g=><g key={g[0]}><polygon points={[...g.map(i=>x(i)+','+y(points[i]!.high)),...g.slice().reverse().map(i=>x(i)+','+y(points[i]!.low))].join(' ')} fill="#416caa" fillOpacity=".35"/>{(['high','low','avg'] as const).map(k=><polyline key={k} points={g.map(i=>x(i)+','+y(points[i]![k])).join(' ')} fill="none" stroke={k==='avg'?'#e9edf5':'#7097c8'} strokeWidth={k==='avg'?2.5:1}/>)}{g.map(i=><g key={i}><line x1={x(i)} x2={x(i)} y1={y(points[i]!.low)} y2={y(points[i]!.high)} stroke="#7097c8" opacity={g.length===1?1:0}/><circle cx={x(i)} cy={y(points[i]!.avg)} r="3" fill="#e9edf5"/></g>)}</g>)}{series.map((t,j)=>visible.includes(t.id)&&<g key={t.id} aria-label={t.name} stroke={colors[j%colors.length]}>{t.values.map((v,i)=>v!=null&&<g key={i}>{i>0&&t.values[i-1]!=null&&<line x1={x(i-1)} y1={y(t.values[i-1]!)} x2={x(i)} y2={y(v)} strokeWidth="2"/>}<circle cx={x(i)} cy={y(v)} r="3" fill={colors[j%colors.length]}/></g>)}</g>)}{labels.map((l,i)=><g key={l}><text x={x(i)} y="230" textAnchor="middle" fontSize="11" fill="currentColor">{l}</text>{selected===i&&<line x1={x(i)} x2={x(i)} y1="25" y2="210" stroke="currentColor" strokeDasharray="3 3"/>}<rect x={x(i)-Math.min(20,260/Math.max(1,labels.length-1))} y="15" width={Math.min(40,520/Math.max(1,labels.length-1))} height="200" fill="transparent" onPointerEnter={e=>{if(!weekly||e.pointerType==='mouse')setSelected(i)}} onClick={weekly?undefined:()=>setSelected(i)}><title>{points[i]?l+': '+points[i]!.low.toFixed(2)+' / '+points[i]!.avg.toFixed(2)+' / '+points[i]!.high.toFixed(2):l+': No completed data'}</title></rect></g>)}</svg><div className="scoringLegend"><span>■ Min–max range</span><span>━ Average</span></div>{series.length>0&&<div className="scoringSelect"><button onClick={()=>setVisible(series.map(t=>t.id))}>All teams</button><button onClick={()=>setVisible([])}>None</button>{series.map((t,j)=><button key={t.id} aria-pressed={visible.includes(t.id)} style={{borderColor:colors[j%colors.length],color:visible.includes(t.id)?colors[j%colors.length]:undefined}} onClick={()=>setVisible(v=>v.includes(t.id)?v.filter(id=>id!==t.id):[...v,t.id])}>{t.name}</button>)}</div>}{!weekly&&<div className="scoringSelect">{labels.map((l,i)=><button key={l} aria-pressed={selected===i} onClick={()=>setSelected(i)}>{l}</button>)}</div>}{p?<div className="scoringDetail"><strong>{p.label} · {p.count} team scores</strong><div>Lowest: {p.low.toFixed(2)} — {p.lowNames}</div><div>Average: {p.avg.toFixed(2)}</div><div>Highest: {p.high.toFixed(2)} — {p.highNames}</div>{series.filter(t=>visible.includes(t.id)).map(t=><div key={t.id}>{t.name}: {selected!=null?t.values[selected]?.toFixed(2)??'—':'—'}</div>)}</div>:!weekly&&<p>{selected===null?'Select a year to inspect scores.':'No completed scoring data.'}</p>}</section>
}
function LeagueScoring({years}:{years:string[]}){const [year,setYear]=useState(years[0]),[phase,setPhase]=useState('regular'),[data,setData]=useState<{year:string;season?:Season;weeks:{week:number;samples:ScoringSample[];missing:boolean}[]}[]|null>(null);const key=years.join(',');useEffect(()=>{let active=true;setData(null);Promise.all(years.map(async year=>{try{const season=await get<Season>(year+'/season.json');const end=Math.min(season.completed_week,regularEnd(season)+4);const weeks=await Promise.all(Array.from({length:end},async(_,i)=>{const week=i+1;try{const rows=await get<Row[]>(year+'/week-'+week+'.json');const samples=rows.filter(r=>r.matchup_id!=null&&r.points!=null&&Number.isFinite(r.points)&&season.teams[String(r.roster_id)]).map(r=>({id:String(r.roster_id),points:r.points!,name:season.teams[String(r.roster_id)],week,owner:season.owner_ids?.[String(r.roster_id)]}));const expected=week<=regularEnd(season)?Object.keys(season.teams).length:0;const missing=!samples.length||new Set(samples.map(x=>x.id)).size!==samples.length||(expected>0&&samples.length!==expected);return {week,samples:missing?[]:samples,missing}}catch{return {week,samples:[],missing:true}}}));return {year,season,weeks}}catch{return {year,weeks:[]}}})).then(v=>{if(active)setData(v)});return()=>{active=false}},[key]);const include=(w:number,s:Season)=>phase==='all'||(phase==='regular'?w<=regularEnd(s):w>regularEnd(s));const sorted=[...years].sort((a,b)=>Number(a)-Number(b));const teamSeries=new Map<string,{id:string;name:string;values:(number|null)[]}>();sorted.forEach((y,i)=>{const d=data?.find(x=>x.year===y);if(!d?.season)return;const totals=new Map<string,{name:string;sum:number;n:number}>();for(const w of d.weeks.filter(w=>include(w.week,d.season!)))for(const sample of w.samples){if(!sample.owner)continue;const t=totals.get(sample.owner)||{name:sample.name,sum:0,n:0};t.sum+=sample.points;t.n++;totals.set(sample.owner,t)}for(const [id,t] of totals){const line=teamSeries.get(id)||{id,name:t.name,values:Array<number|null>(sorted.length).fill(null)};line.name=t.name;line.values[i]=t.sum/t.n;teamSeries.set(id,line)}});const relativeYears=sorted.map(y=>{const d=data?.find(x=>x.year===y);const samples=d?.season?d.weeks.filter(w=>include(w.week,d.season!)).flatMap(w=>w.samples):[];if(!samples.length)return null;const mean=samples.reduce((a,t)=>a+t.points,0)/samples.length;if(!mean)return null;const totals=new Map<string,{name:string;sum:number;n:number}>();for(const t of samples){const id=t.owner||t.name;const a=totals.get(id)||{name:t.name,sum:0,n:0};a.sum+=t.points;a.n++;totals.set(id,a)}return {mean,count:samples.length,teams:[...totals.values()].map(t=>({name:t.name,value:100*(t.sum/t.n/mean-1)}))}});const chosen=data?.find(d=>d.year===year);const season=chosen?.season;const start=season&&phase==='postseason'?regularEnd(season)+1:1,end=season?regularEnd(season)+(phase==='regular'?0:4):13;const weeks=Array.from({length:Math.max(0,end-start+1)},(_,i)=>start+i);
 const weeklySamples=new Map(chosen?.weeks.map(({week,samples})=>[week,samples]));
 const weeklySeries=Object.entries(season?.teams??{}).map(([id,name])=>({
  id,name,values:weeks.map(week=>weeklySamples.get(week)?.find(sample=>sample.id===id)?.points??null),
 }));
 return <section><h2>League scoring history</h2><label>Scoring period <select value={phase} onChange={e=>setPhase(e.target.value)}><option value="regular">Regular season</option><option value="postseason">Postseason</option><option value="all">All weeks</option></select></label>{!data?<p>Loading scoring history…</p>:<><p>Historical range uses each team's total points divided by games played; the average is league-wide points per game. Weekly range uses individual weekly scores. Completed scores only; seasons in progress are partial. Missing weeks are excluded.</p>{data.some(d=>!d.season||d.weeks.some(w=>w.missing&&include(w.week,d.season!)))&&<p className="notice">Some historical scoring data is unavailable; ranges use available complete weeks.</p>}<ScoringRange key={'history'+phase} title="Historical scoring by season (points per game)" series={[...teamSeries.values()].sort((a,b)=>a.id.localeCompare(b.id))} labels={sorted} points={sorted.map(y=>{const d=data.find(x=>x.year===y);const samples=d?.season?d.weeks.filter(w=>include(w.week,d.season!)).flatMap(w=>w.samples):[];const teams=new Map<string,{sum:number;games:number}>();for(const sample of samples){const t=teams.get(sample.name)||{sum:0,games:0};t.sum+=sample.points;t.games++;teams.set(sample.name,t)}if(!teams.size)return null;const averages=[...teams].map(([name,t])=>({name,points:t.sum/t.games}));const low=Math.min(...averages.map(t=>t.points)),high=Math.max(...averages.map(t=>t.points));return {label:y,low,high,avg:samples.reduce((a,t)=>a+t.points,0)/samples.length,lowNames:averages.filter(t=>t.points===low).map(t=>t.name).join(', '),highNames:averages.filter(t=>t.points===high).map(t=>t.name).join(', '),count:samples.length}})}/><ScoringRange key={'relative'+phase} relative title="Historical scoring relative to league average (%)" labels={sorted} series={[...teamSeries.values()].sort((a,b)=>a.id.localeCompare(b.id)).map(t=>({...t,values:t.values.map((v,i)=>{const m=relativeYears[i]?.mean;return v==null||!m?null:100*(v/m-1)})}))} points={relativeYears.map((d,i)=>{if(!d)return null;const low=Math.min(...d.teams.map(t=>t.value)),high=Math.max(...d.teams.map(t=>t.value));return {label:sorted[i],low,high,avg:0,lowNames:d.teams.filter(t=>t.value===low).map(t=>t.name).join(', '),highNames:d.teams.filter(t=>t.value===high).map(t=>t.name).join(', '),count:d.count}})}/><p>Zero is the league average for that season and scoring period. +10% means a team averaged 10% more points per game than the league. Toggle franchise lines to compare across eras.</p><label>Weekly chart season <select value={year} onChange={e=>setYear(e.target.value)}>{years.map(y=><option key={y}>{y}</option>)}</select></label><ScoringRange key={year+phase} weekly title={'Weekly scoring — '+year} labels={weeks.map(String)} series={weeklySeries} points={weeks.map(w=>scoringPoint('Week '+w,weeklySamples.get(w)??[]))}/></>}</section>}
function LeagueHistory({years}:{years:string[]}){const [state,setState]=useState<{key:string;rows:{year:string;season?:Season}[]}>({key:'',rows:[]});const key=years.join(',');useEffect(()=>{let active=true;Promise.all(years.map(async year=>({year,season:await get<Season>(year+'/season.json').catch(()=>undefined)}))).then(rows=>{if(active)setState({key,rows})});return()=>{active=false}},[key]);const rows=state.key===key?state.rows:[];const places=['1','2','5','10'];const counts=new Map<string,number[]>();const names=new Map<string,string>();for(const {season} of [...rows].sort((a,b)=>a.year.localeCompare(b.year))){if(!season)continue;for(const [id,owner] of Object.entries(season.owner_ids||{}))names.set(owner,season.teams[id]||id);if(!season.complete)continue;places.forEach((p,i)=>{const owner=season.owner_ids?.[season.final_standings[p]];if(owner){const c=counts.get(owner)||[0,0,0,0];c[i]++;counts.set(owner,c)}})}return <><h1>League history</h1>{!rows.length&&<p>Loading history…</p>}<table className="historyAwards"><thead><tr><th>Season</th><th>Champion</th><th>Runner-up</th><th>Consolation</th><th>Trinket Master</th></tr></thead><tbody>{rows.map(({year,season})=><tr key={year}><td><Link to={'/'+year+'/playoffs'}>{year}</Link></td>{places.map(p=><td key={p}>{season?.teams[season.final_standings[p]]||'—'}</td>)}</tr>)}</tbody></table><h2>Historical placement counts</h2><p>Completed seasons grouped by Sleeper owner ID; latest team name displayed. Unknown owners excluded.</p><table className="historyCounts"><thead><tr><th>Team</th><th>1st</th><th>2nd</th><th>5th</th><th>Trinket Master</th></tr></thead><tbody>{[...counts].sort((a,b)=>b[1][0]-a[1][0]||b[1][1]-a[1][1]||a[0].localeCompare(b[0])).map(([owner,c])=><tr key={owner}><td>{names.get(owner)||owner}</td>{c.map((n,i)=><td key={i}>{n}</td>)}</tr>)}</tbody></table><LeagueScoring years={years}/></>}
function useBuildClock(time?:string){
 const [now,setNow]=useState(Date.now);
 useEffect(()=>{
  if(!time)return;
  const timer=window.setInterval(()=>setNow(Date.now()),15_000);
  return()=>window.clearInterval(timer);
 },[time]);
 return now;
}
function DeployInfo(){
 const branch=import.meta.env.VITE_DEPLOY_BRANCH||'local';
 const commit=import.meta.env.VITE_DEPLOY_COMMIT||'';
 const time=import.meta.env.VITE_DEPLOY_TIME;
 const repo='https://github.com/JoeTheismannsLeg/joetheismansleg.github.io';
 const now=useBuildClock(time);
 const age=time?formatBuildAge(time,now):null;
 return <div className="deployInfo">
  <a href={repo+'/tree/'+encodeURIComponent(branch)}>{branch}</a>
  {commit&&<a href={repo+'/commit/'+commit}>{commit.slice(0,7)}</a>}
  <span>{time?<><time dateTime={time}>Deploy build: {new Date(time).toLocaleString(undefined,{timeZoneName:'short'})}</time>{age&&' · '+age}</>:'Local build'}</span>
 </div>;
}

type DraftPick=DraftSelection & {team_name?:string;season?:string;metadata?:{amount?:string}};
type Tx=TradeTransaction & {metadata?:{notes?:string};team_names?:Record<string,string>;season?:string;created:number;settings?:{waiver_bid?:number}};
type RosterHistoryData={available:boolean;drafts:DraftPick[];transactions:Tx[];rosters:{roster_id:number;players?:string[]}[];traded_picks?:PickAsset[];conflicting_transaction_ids?:string[]};
function PlayerLink({year,pid,players}:{year:string;pid:string;players?:Record<string,Player>}){return <Link to={'/'+year+'/players/'+pid}>{players?.[pid]?.name||pid}</Link>}
function Transactions({year,rows,teams,players}:{year:string;rows:Tx[];teams?:Record<string,string>;players?:Record<string,Player>}){
 const [outcome,setOutcome]=useState('all');
 const team=(id:number,tx:Tx)=>tx.team_names?.[String(id)]||teams?.[String(id)]||'Roster '+id;
 return <><label>Outcome <select aria-label="Transaction outcome" value={outcome} onChange={e=>setOutcome(e.target.value)}>{['all','complete','failed','pending'].map(v=><option key={v} value={v}>{v}</option>)}</select></label><table className="transactionTable"><thead><tr><th>Date / type</th><th>Details</th></tr></thead><tbody>{rows.filter(t=>outcome==='all'||t.status===outcome).sort((a,b)=>b.created-a.created).map(tx=><tr key={(tx.season||year)+tx.transaction_id}><td>{new Date(tx.created).toLocaleDateString()}<small> {tx.type.replaceAll('_',' ')} · {tx.status}</small>{tx.settings?.waiver_bid!=null&&<div>FAAB {tx.status==='complete'?'paid':'bid'} ${tx.settings.waiver_bid}</div>}{tx.metadata?.notes&&<div>{tx.metadata.notes}</div>}</td><td>{Object.entries(tx.adds||{}).map(([pid,id])=><div key={'a'+pid}>{tx.status==='complete'?'+':'Attempted add:'} <PlayerLink year={tx.season||year} pid={pid} players={players}/> → {team(id,tx)}</div>)}{Object.entries(tx.drops||{}).map(([pid,id])=><div key={'d'+pid}>{tx.status==='complete'?'−':'Proposed drop:'} <PlayerLink year={tx.season||year} pid={pid} players={players}/> · {team(id,tx)}</div>)}{tx.waiver_budget?.map((v,i)=><div key={i}>FAAB ${v.amount}: {team(v.sender,tx)} → {team(v.receiver,tx)}</div>)}{tx.draft_picks?.map((v,i)=><div key={i}>{v.season} round {v.round}: {team(v.previous_owner_id,tx)} → {team(v.owner_id,tx)}</div>)}</td></tr>)}</tbody></table></>
}
function RosterHistory({s,id}:{s:Season;id?:string}){
 const {data,error}=useData<RosterHistoryData>(s.season+'/roster-history.json');const {data:players}=useData<Record<string,Player>>('players.json');const [kind,setKind]=useState('all');const [teamFilter,setTeamFilter]=useState('all');const [query,setQuery]=useState('');
 if(!data?.available)return <p>{error||data?'Roster history unavailable in this export.':'Loading roster history…'}</p>;
 const rows=data.transactions.filter(t=>(!id||t.roster_ids?.includes(Number(id))||Object.values(t.adds||{}).includes(Number(id))||Object.values(t.drops||{}).includes(Number(id)))&&(kind==='all'||t.type===kind)&&(teamFilter==='all'||t.roster_ids?.includes(Number(teamFilter)))&&(!query||[...Object.keys(t.adds||{}),...Object.keys(t.drops||{})].some(pid=>(players?.[pid]?.name||pid).toLowerCase().includes(query.toLowerCase()))));
 const spending=Object.entries(s.teams).filter(([rid])=>!id||rid===id).map(([rid,name])=>({name,amount:data.transactions.filter(t=>t.status==='complete'&&t.type==='waiver'&&Object.values(t.adds||{}).includes(Number(rid))).reduce((n,t)=>n+(t.settings?.waiver_bid??0),0)}));
 return <><h2>Roster history</h2>{id&&<details><summary>Latest recorded roster</summary>{data.rosters.find(r=>String(r.roster_id)===id)?.players?.map(pid=><div key={pid}><PlayerLink year={s.season} pid={pid} players={players}/></div>)}</details>}<details open><summary>Draft</summary><table><thead><tr><th>Pick</th><th>Player</th><th>Team</th></tr></thead><tbody>{data.drafts.filter(p=>!id||String(p.roster_id)===id).map((p,i)=><tr key={i}><td>{p.round} / {p.pick_no}</td><td><PlayerLink year={s.season} pid={p.player_id} players={players}/></td><td>{s.teams[String(p.roster_id)]}</td></tr>)}</tbody></table></details><h2>FAAB spending</h2><table><tbody>{spending.map(t=><tr key={t.name}><td>{t.name}</td><td>${t.amount}</td></tr>)}</tbody></table><h2>Waiver claims</h2><p>{rows.filter(t=>t.type==='waiver'&&t.status==='complete').length} successful · {rows.filter(t=>t.type==='waiver'&&t.status==='failed').length} failed (filtered records)</p><h2>Transactions</h2>{!id&&<select aria-label="Transaction team" value={teamFilter} onChange={e=>setTeamFilter(e.target.value)}><option value="all">All teams</option>{Object.entries(s.teams).map(([rid,name])=><option key={rid} value={rid}>{name}</option>)}</select>}<input aria-label="Filter transactions by player" placeholder="Player name" value={query} onChange={e=>setQuery(e.target.value)}/><select aria-label="Transaction type" value={kind} onChange={e=>setKind(e.target.value)}>{['all','waiver','free_agent','trade','commissioner'].map(k=><option key={k} value={k}>{k.replaceAll('_',' ')}</option>)}</select><Transactions year={s.season} rows={rows} teams={s.teams} players={players}/></>
}
function PlayerHistory({s,id}:{s:Season;id?:string}){
 const {data:players}=useData<Record<string,Player>>('players.json');const {data,error}=useData<{weeks:{season:string;week:number;team:string;role:string;points:Score;complete:boolean}[];drafts:DraftPick[];transactions:Tx[];weekly_ownership?:{season:string;week:number;teams:string[];complete:boolean;conflict:boolean}[];ownership?:{season:string;at:number|null;from_name?:string;to_name?:string;type:string}[]}>('players/'+id+'.json');
 if(!id)return <><h1>Players</h1><PlayerSearch year={s.season} players={players}/></>;
 if(!data)return <><h1>{players?.[id]?.name||id}</h1><p>{error?'No recorded player history available.':'Loading player history…'}</p></>;
 const total=(role:string,year?:string)=>{const rows=data.weeks.filter(w=>w.role===role&&w.complete&&w.points!=null&&(!year||w.season===year));return rows.length?rows.reduce((n,w)=>n+(w.points??0),0):null};
 const years=[...new Set(data.weeks.map(w=>w.season))].sort().reverse();
 return <><h1>{players?.[id]?.name||id}</h1><p>Starter points: {score(total('Starter'))} · Bench points: {score(total('Bench'))}</p><p>Totals include completed weeks with recorded scores only.</p><h2>Season scoring</h2><table className="playerSeasonTable"><thead><tr><th>Season</th><th>Fantasy teams</th><th>Starter</th><th>Bench</th></tr></thead><tbody>{years.map(y=><tr key={y}><td>{y}</td><td>{[...new Set(data.weeks.filter(w=>w.season===y).map(w=>w.team))].join(', ')}</td><td>{score(total('Starter',y))}</td><td>{score(total('Bench',y))}</td></tr>)}</tbody></table><h2>Weekly history</h2><table className="playerWeeklyTable"><thead><tr><th>Season / week</th><th>Fantasy team</th><th>Role</th><th>PTS</th></tr></thead><tbody>{[...data.weeks].sort((a,b)=>Number(b.season)-Number(a.season)||b.week-a.week).map((w,i)=><tr key={i}><td>{w.season} W{w.week}</td><td>{w.team}</td><td>{w.role}</td><td>{score(w.points)}</td></tr>)}</tbody></table><h2>Recorded weekly ownership</h2><p>Matchup snapshots establish recorded weekly ownership, not exact transfer times.</p><table className="playerOwnershipTable"><thead><tr><th>Season / week</th><th>Fantasy team</th><th>Status</th></tr></thead><tbody>{data.weekly_ownership?.map(w=><tr key={w.season+'-'+w.week}><td>{w.season} W{w.week}</td><td>{w.teams.join(', ')}</td><td>{w.conflict?'Conflicting records':w.complete?'Recorded':'In progress'}</td></tr>)}</tbody></table><h2>Ownership events</h2><table><thead><tr><th>Season / date</th><th>From</th><th>To</th><th>Type</th></tr></thead><tbody>{data.ownership?.map((e,i)=><tr key={i}><td>{e.season} {e.at?new Date(e.at).toLocaleDateString():'Date unknown'}</td><td>{e.from_name||'—'}</td><td>{e.to_name||'—'}</td><td>{e.type}</td></tr>)}</tbody></table><h2>Draft history</h2>{data.drafts.map((p,i)=><p key={i}>{p.season} · Round {p.round}, pick {p.pick_no} · {p.team_name||'Roster '+p.roster_id}</p>)}<h2>Waiver claims</h2><p>{data.transactions.filter(t=>t.type==='waiver'&&t.status==='failed'&&id in (t.adds||{})).length} failed acquisition attempts</p><h2>Transactions</h2><Transactions year={s.season} rows={data.transactions} players={players}/></>
}
function PlayerSearch({year,players}:{year:string;players?:Record<string,Player>}){const [q,setQ]=useState('');return <><input aria-label="Search players" placeholder="Search players" value={q} onChange={e=>setQ(e.target.value)}/>{q.trim().length>=2&&Object.entries(players||{}).filter(([,p])=>p.name.toLowerCase().includes(q.toLowerCase())).slice(0,100).map(([pid])=><p key={pid}><PlayerLink year={year} pid={pid} players={players}/></p>)}</>}
function CueHistory({years}:{years:string[]}){
 const key=years.join(','),[state,setState]=useState<{key:string;results:{year:string;name:string;ownerId?:string;id:string;actual:number;truePct:number;alt:number;luck:number;newLuck:number}[];excluded:string[]}>({key:'',results:[],excluded:[]});
 useEffect(()=>{let active=true;Promise.all(years.map(async year=>{try{const season=await get<Season>(year+'/season.json'),n=regularEnd(season),ids=Object.keys(season.teams);if(season.completed_week<n||ids.length<2)return {year,rows:[]};const weeks=await Promise.all(Array.from({length:n},(_,i)=>get<Row[]>(year+'/week-'+(i+1)+'.json')));if(!weeks.every(w=>validLuckWeek(ids,w)))return {year,rows:[]};return {year,rows:calculateLuck(ids,weeks,n).map(r=>({...r,year,name:season.teams[r.id],ownerId:season.owner_ids?.[r.id]}))}}catch{return {year,rows:[]}}})).then(all=>{if(active)setState({key,results:all.flatMap(x=>x.rows),excluded:all.filter(x=>!x.rows.length).map(x=>x.year)})});return()=>{active=false}},[key]);
 const [metric,setMetric]=useState<'truePct'|'luck'|'newLuck'|'actual'|'alt'>('luck'),[ascending,setAscending]=useState(false);
 if(state.key!==key)return <p>Loading historical schedule luck…</p>;
 const rows=state.results,groups=new Map<string,typeof rows>();
 for(const row of rows){if(!row.ownerId)continue;const k=row.ownerId;groups.set(k,[...(groups.get(k)||[]),row])}
 const mean=(a:number[])=>a.reduce((x,y)=>x+y,0)/a.length;
 const averages=[...groups.values()].map(a=>({ownerId:a[0].ownerId,name:[...a].sort((x,y)=>Number(y.year)-Number(x.year))[0].name,seasons:a.length,actual:mean(a.map(x=>x.actual)),truePct:mean(a.map(x=>x.truePct)),alt:mean(a.map(x=>x.alt)),luck:mean(a.map(x=>x.luck)),newLuck:mean(a.map(x=>x.newLuck)),factor:mean(a.map(x=>Math.abs(x.luck))),newFactor:mean(a.map(x=>Math.abs(x.newLuck)))}));
 const order=(a:Record<typeof metric,number>,b:Record<typeof metric,number>)=>(ascending?1:-1)*(a[metric]-b[metric]);
 const fmt=(v:number,signed=false)=>(signed&&v>0?'+':'')+(v*100).toFixed(1)+'%';
 const cell=(v:number,signed=false)=> <td style={signed?{background:v>0?'#245e3c':v<0?'#73353b':undefined}:undefined}>{fmt(v,signed)}</td>;
 return <section><h2>Historical schedule luck</h2><p>Completed regular seasons only · {new Set(rows.map(r=>r.year)).size} seasons. {state.excluded.length?'Excluded (unfinished or missing data): '+state.excluded.join(', ')+'.':''}</p><div className="sectionHead"><select aria-label="Historical ranking metric" value={metric} onChange={e=>setMetric(e.target.value as typeof metric)}><option value="luck">Luck</option><option value="truePct">True %</option><option value="actual">Win %</option><option value="alt">New %</option><option value="newLuck">New Luck</option></select><button onClick={()=>setAscending(v=>!v)}>{ascending?'Lowest first':'Highest first'}</button></div><h3>All-time season rankings</h3><div className="cueScroll"><table className="cueTable"><thead><tr>{['Rank','Season','Team','Win %','True %','Luck','New %','New Luck'].map(x=><th key={x}>{x}</th>)}</tr></thead><tbody>{[...rows].sort(order).map((r,i)=><tr key={r.year+':'+r.id}><td>{i+1}</td><td>{r.year}</td><td>{r.name}</td>{cell(r.actual)}{cell(r.truePct)}{cell(r.luck,true)}{cell(r.alt)}{cell(r.newLuck,true)}</tr>)}</tbody></table></div><h3>Franchise averages</h3><p>Each completed season has equal weight. Grouped by Sleeper owner ID; franchise labels use the latest included season's team name. Season rankings retain each season's name. {rows.filter(r=>!r.ownerId).length} team-seasons without an owner ID are excluded from franchise averages. Luck Factor is the mean absolute seasonal luck, not the absolute mean.</p><div className="cueScroll"><table className="cueTable"><thead><tr>{['Franchise','Seasons','Win %','True %','Luck','New %','New Luck','Luck Factor','New Luck Factor'].map(x=><th key={x}>{x}</th>)}</tr></thead><tbody>{averages.sort(order).map(r=><tr key={r.ownerId}><td>{r.name}</td><td>{r.seasons}</td>{cell(r.actual)}{cell(r.truePct)}{cell(r.luck,true)}{cell(r.alt)}{cell(r.newLuck,true)}{cell(r.factor)}{cell(r.newFactor)}</tr>)}</tbody></table></div></section>
}
type CroninSeason={year:string;entries:{id:string;owner?:string;name:string;points:number}[];placements?:Record<string,string>};
function CroninPlacements({seasons}:{seasons:CroninSeason[]}){
 const [owner,setOwner]=useState('');
 const ordered=[...seasons].sort((a,b)=>Number(a.year)-Number(b.year));
 const rows=ordered.flatMap(s=>s.entries.map(e=>{const pure=s.entries.findIndex(x=>x.points===e.points)+1;const actual=Number(Object.keys(s.placements||{}).find(k=>s.placements?.[k]===e.id));return {...e,year:s.year,pure,actual,delta:actual-pure}}).filter(e=>Number.isInteger(e.actual)&&e.actual>=1&&e.actual<=s.entries.length));
 const owners=[...new Set(rows.flatMap(e=>e.owner?[e.owner]:[]))];const groups=owners.map(id=>{const r=rows.filter(e=>e.owner===id);const sum=r.reduce((a,e)=>a+e.delta,0);return {id,name:r[r.length-1].name,rows:r,sum,avg:sum/r.length,abs:r.reduce((a,e)=>a+Math.abs(e.delta),0)/r.length,actual:r.reduce((a,e)=>a+e.actual,0)/r.length,pure:r.reduce((a,e)=>a+e.pure,0)/r.length}}).sort((a,b)=>a.sum-b.sum);
 const selected=groups.find(g=>g.id===owner)||groups[0];const fmt=(v:number,d=0)=>(v>0?'+':'')+v.toFixed(d);const heat=(v:number)=>({background:v===0?'transparent':v<0?'rgba(34,197,94,'+Math.min(.65,.12+Math.abs(v)*.09)+')':'rgba(239,68,68,'+Math.min(.65,.12+Math.abs(v)*.09)+')',color:v<0?'#a7f3b9':v>0?'#ffc0c0':undefined});const total=rows.length;const cumulative=(g:typeof groups[number],y:string)=>g.rows.filter(e=>Number(e.year)<=Number(y)).reduce((a,e)=>a+e.delta,0);const [running,setRunning]=useState(false);
 return <><h3>Season standings comparison</h3><p>Placement benefit = points placement − actual placement. Positive (green) means a better actual finish; negative (red) means a worse finish. Cumulative score is the running sum of annual benefits.</p>{total>0&&<p>Exact placement agreement: {(100*rows.filter(e=>e.delta===0).length/total).toFixed(1)}% · Average displacement: {(rows.reduce((a,e)=>a+Math.abs(e.delta),0)/total).toFixed(2)} places · Largest swings: {fmt(-Math.min(...rows.map(e=>e.delta)))} / {fmt(-Math.max(...rows.map(e=>e.delta)))}</p>}{ordered.length>0&&<p>Championship agreement: {(100*ordered.filter(s=>rows.some(e=>e.year===s.year&&e.actual===1&&e.pure===1)).length/ordered.length).toFixed(1)}% of scoring-eligible seasons (unknown actual champions count as unavailable, not agreement).</p>}<label><input type="checkbox" checked={running} onChange={e=>setRunning(e.target.checked)}/> Running cumulative score</label><table className="croninTable croninHeat"><thead><tr><th>Team</th>{ordered.map(s=><th key={s.year}>{s.year.slice(2)}</th>)}<th>Σ</th></tr></thead><tbody>{groups.map(g=><tr key={g.id}><td title={g.name}>{g.name}</td>{ordered.map(s=>{const e=g.rows.find(e=>e.year===s.year);const v=running?cumulative(g,s.year):e?.delta;return <td key={s.year} style={e&&v!==undefined?heat(v):{}} title={e?'Actual '+e.actual+' / Points '+e.pure+' / Annual benefit '+(-e.delta)+' / Cumulative '+(-cumulative(g,s.year)):'Unavailable'}>{e&&v!==undefined?fmt(-v):'—'}</td>})}<td style={heat(g.sum)}>{fmt(-g.sum)}</td></tr>)}</tbody></table><h3>Franchise placement distribution</h3><select aria-label="Placement franchise" value={selected?.id||''} onChange={e=>setOwner(e.target.value)}>{groups.map(g=><option key={g.id} value={g.id}>{g.name}</option>)}</select>{selected&&(()=>{const limit=Math.max(1,...rows.map(e=>Math.abs(e.delta)));const step=320/Math.max(1,ordered.length);return <><svg className="croninPlot" viewBox="0 0 360 220" role="img" aria-label="Annual franchise placement benefit, positive above zero and negative below zero">{[-limit,0,limit].map(v=><g key={v}><line x1="30" x2="350" y1={100-v*80/limit} y2={100-v*80/limit} stroke="currentColor" opacity={v===0?.8:.2}/><text x="25" y={104-v*80/limit} textAnchor="end" fontSize="10" fill="currentColor">{fmt(v)}</text></g>)}{ordered.map((s,i)=>{const e=selected.rows.find(e=>e.year===s.year);const v=e?-e.delta:null;const x=30+(i+.5)*step;return <g key={s.year}>{e?.actual===1&&<circle cx={x} cy="197" r="11" fill="none" stroke="#f5c66a" strokeWidth="1.5"><title>{s.year} league championship</title></circle>}<text x={x} y="200" textAnchor="middle" fontSize="10" fill="currentColor">{s.year.slice(2)}</text>{v!==null&&<><rect x={x-step*.3} y={v>0?100-v*80/limit:100} width={step*.6} height={Math.max(v===0?2:0,Math.abs(v)*80/limit)} fill={v>0?'#22c55e':v<0?'#ef4444':'#8795aa'}/><text x={x} y={v<0?112-v*80/limit:94-v*80/limit} textAnchor="middle" fontSize="10" fill="currentColor">{fmt(v)}</text><title>{s.year+': '+fmt(v)+' places'}</title></>}</g>})}</svg><p>Annual placement benefit by season. Green above zero: gained places. Red below zero: lost places. A yellow circle marks a league championship.</p><h4>Running cumulative placement score</h4><table className="croninTable"><thead><tr><th>Season</th><th>Annual benefit</th><th>Cumulative score</th></tr></thead><tbody>{selected.rows.map(e=><tr key={e.year}><td>{e.year}</td><td style={heat(e.delta)}>{fmt(-e.delta)}</td><td style={heat(cumulative(selected,e.year))}>{fmt(-cumulative(selected,e.year))}</td></tr>)}</tbody></table></>})()}<h3>Franchise placement leaderboard</h3><table className="croninTable"><thead><tr><th>Team</th><th>Actual avg</th><th>Pure avg</th><th>Avg benefit</th><th>Abs Δ</th><th>Cumulative score</th></tr></thead><tbody>{groups.map(g=><tr key={g.id}><td>{g.name}</td><td>{g.actual.toFixed(1)}</td><td>{g.pure.toFixed(1)}</td><td style={heat(g.avg)}>{fmt(-g.avg,1)}</td><td>{g.abs.toFixed(1)}</td><td style={heat(g.sum)}>{fmt(-g.sum)}</td></tr>)}</tbody></table>{rows.length<ordered.reduce((a,s)=>a+s.entries.length,0)&&<p>Missing actual placements are excluded from placement comparisons.</p>}</>
}
function BelowCronin({years}:{years:string[]}){
 type Entry={id:string;owner?:string;name:string;points:number};type Result={year:string;entries:Entry[];actual?:string;placements?:Record<string,string>;playoffIds?:string[];reason?:string};
 const [data,setData]=useState<Result[]|null>(null),[expanded,setExpanded]=useState<string|null>(null);const key=years.join(',');
 useEffect(()=>{let active=true;setData(null);Promise.all(years.map(async(year):Promise<Result>=>{try{const s=await get<Season>(year+'/season.json'),end=regularEnd(s)+4,ids=Object.keys(s.teams);if(s.completed_week<end)return {year,entries:[],reason:'Season unfinished'};const weeks=await Promise.all(Array.from({length:end},(_,i)=>get<Row[]>(year+'/week-'+(i+1)+'.json')));if(!ids.length||weeks.some(rows=>ids.some(id=>{const matches=rows.filter(r=>String(r.roster_id)===id);return matches.length!==1||matches[0].points==null||!Number.isFinite(matches[0].points)})))return {year,entries:[],reason:'Missing team-week scores'};const entries=pointsStandings(ids,weeks,s.teams,s.owner_ids);return {year,entries,actual:s.final_standings['1'],placements:s.final_standings,playoffIds:['1','2','3','4'].map(k=>s.seeds[k]).filter(Boolean)}}catch{return {year,entries:[],reason:'Season data unavailable'}}})).then(v=>{if(active)setData(v)});return()=>{active=false}},[key]);
 const eligible=(data||[]).filter(d=>d.entries.length),groups=new Map<string,{name:string;year:string;wins:number;actual:number;seasons:number;purePlayoffs:number;actualPlayoffs:number;playoffSeasons:number}>();
 for(const d of eligible){const winners=d.entries.filter(e=>e.points===d.entries[0].points);for(const e of d.entries){if(!e.owner)continue;const g=groups.get(e.owner)||{name:e.name,year:d.year,wins:0,actual:0,seasons:0,purePlayoffs:0,actualPlayoffs:0,playoffSeasons:0};if(Number(d.year)>Number(g.year)){g.name=e.name;g.year=d.year}g.seasons++;if(winners.includes(e))g.wins+=1/winners.length;if(e.id===d.actual)g.actual++;if(d.playoffIds?.length===4&&new Set(d.playoffIds).size===4){g.playoffSeasons++;g.purePlayoffs+=cutoffShare(d.entries,e.points,4);if(d.playoffIds.includes(e.id))g.actualPlayoffs++;}groups.set(e.owner,g)}}
 const short=(name:string)=>({'Wilfork For Food':'Food','Bratwurst Aficionado':'Brat','Paper Champions':'Paper','Sweet Carroll Line':'Sweet','Favre From Over':'Favre','Los Dophins':'Dophs',"Tom Brady's Arm":'Arm','Tiny Bruschi':'Bruschi','Hide Your Beagles':'Beagles','patjablonski':'Jabl','Team Jablonski':'Jabl'} as Record<string,string>)[name]||name;const shade=(v:number)=>({background:v===0?'transparent':v>0?'rgba(34,197,94,'+Math.min(.65,.12+Math.abs(v)*.09)+')':'rgba(239,68,68,'+Math.min(.65,.12+Math.abs(v)*.09)+')'});const fmt=(n:number)=>Number.isInteger(n)?String(n):n.toFixed(2);return <section className="cronin"><h1>Below the Cronin</h1><p>What if there were no matchups, schedule luck or playoff elimination? Every team's points count from Week 1 through the final fantasy playoff week. The highest total wins.</p>{!data?<p>Loading full-season scoring…</p>:<><p>{eligible.length} completed seasons with full scoring coverage. Exact ties share one championship equally. Actual titles below use the same eligible seasons. Points playoffs are the top four by full-season points; actual playoffs are championship bracket seeds 1–4. Ties at the cutoff share the remaining spots. Positive differences indicate benefit from the actual format.</p>{eligible.some(d=>d.entries.some(e=>!e.owner))&&<p className="notice">Teams without owner IDs are included in season results but excluded from franchise totals.</p>}<table className="croninTable"><thead><tr><th>Franchise</th><th>Points titles</th><th>Actual titles</th><th>Δ</th><th>Points playoffs</th><th>Actual playoffs</th><th>Δ</th></tr></thead><tbody>{[...groups.entries()].sort((a,b)=>b[1].wins-a[1].wins||b[1].actual-a[1].actual||a[1].name.localeCompare(b[1].name)).map(([id,g])=><tr key={id}><td title={g.name}>{short(g.name)}</td><td>{fmt(g.wins)}</td><td style={shade(g.actual)}>{fmt(g.actual)}</td><td style={shade(g.actual-g.wins)} className={g.actual>g.wins?'croninGain':g.actual<g.wins?'croninLoss':''}>{g.actual>g.wins?'+':''}{fmt(g.actual-g.wins)}</td><td>{g.playoffSeasons?fmt(g.purePlayoffs):'—'}</td><td style={g.playoffSeasons?shade(g.actualPlayoffs):{}}>{g.playoffSeasons?fmt(g.actualPlayoffs):'—'}</td><td style={g.playoffSeasons?shade(g.actualPlayoffs-g.purePlayoffs):{}} className={g.actualPlayoffs>g.purePlayoffs?'croninGain':g.actualPlayoffs<g.purePlayoffs?'croninLoss':''}>{g.playoffSeasons?(g.actualPlayoffs>g.purePlayoffs?'+':'')+fmt(g.actualPlayoffs-g.purePlayoffs):'—'}</td></tr>)}</tbody></table>{eligible.some(d=>d.playoffIds?.length!==4||new Set(d.playoffIds).size!==4)&&<p>Seasons without four distinct playoff seeds are excluded from both playoff counts.</p>}<CroninPlacements seasons={eligible}/><h3>Season-by-season champions</h3><p>Select a season to see all team point totals.</p><table className="croninTable"><thead><tr><th>Year</th><th>Points champion</th><th>Points</th><th>Actual champion</th></tr></thead><tbody>{eligible.map(d=>{const winners=d.entries.filter(e=>e.points===d.entries[0].points);return <tr key={d.year}><td><button aria-expanded={expanded===d.year} onClick={()=>setExpanded(v=>v===d.year?null:d.year)}>{d.year}</button></td><td style={d.entries.some(e=>e.id===d.actual)?shade(winners.some(e=>e.id===d.actual)?1:-1):{}} className={d.entries.some(e=>e.id===d.actual)?(winners.some(e=>e.id===d.actual)?'croninGain':'croninLoss'):''}>{winners.map(e=>short(e.name)).join(' / ')}</td><td>{d.entries[0].points.toFixed(2)}</td><td>{short(d.entries.find(e=>e.id===d.actual)?.name||'Unknown')}</td></tr>})}</tbody></table>{expanded&&<><h3>{expanded} full-season points standings</h3><table className="croninTable"><thead><tr><th>Rank</th><th>Team</th><th>Points</th></tr></thead><tbody>{eligible.find(d=>d.year===expanded)?.entries.map((e,i,a)=><tr key={e.id}><td>{a.findIndex(x=>x.points===e.points)+1}</td><td title={e.name}>{short(e.name)}</td><td>{e.points.toFixed(2)}</td></tr>)}</tbody></table></>}{data.some(d=>d.reason)&&<p className="notice">Excluded: {data.filter(d=>d.reason).map(d=>d.year+' ('+d.reason+')').join('; ')}.</p>}</>}</section>
}
function DominanceTable({s,weeks,n}:{s:Season;weeks:Row[][];n:number}){
 const [alpha,setAlpha]=useState(1),[sort,setSort]=useState({col:1,asc:false});
 const ids=Object.keys(s.teams),results=ids.map(id=>{let rank=0,zsum=0,luck=0;for(const week of weeks.slice(0,n)){const own=week.find(r=>String(r.roster_id)===id)!;const p=own.points!;const mean=week.reduce((a,r)=>a+r.points!,0)/week.length;const sd=Math.sqrt(week.reduce((a,r)=>a+(r.points!-mean)**2,0)/week.length);const z=sd?(p-mean)/sd:0;const expected=week.filter(r=>r!==own).reduce((a,r)=>a+(p>r.points!?1:p===r.points?.5:0),0)/(week.length-1);const other=week.find(r=>r!==own&&r.matchup_id===own.matchup_id)!;const win=p>other.points!?1:p===other.points?.5:0;rank+=expected**2;zsum+=z;luck+=(win-expected)*(1+alpha*Math.abs(z));}return {id,name:s.teams[id],rank:rank/n,z:zsum/n,luck:luck/n}});
 const baseline=results.reduce((a,r)=>a+r.rank,0)/results.length;const value=(r:typeof results[number])=>[r.name,r.rank,r.z,r.luck][sort.col];results.sort((a,b)=>(sort.asc?1:-1)*(sort.col===0?String(value(a)).localeCompare(String(value(b))):Number(value(a))-Number(value(b))));const heat=(v:number,range:number)=>{const d=Math.max(-1,Math.min(1,v/range));return {background:d===0?'transparent':d>0?'rgba(48,160,91,'+(.12+.58*d)+')':'rgba(210,65,65,'+(.12-.58*d)+')'}};const signed=(v:number,d=2)=>(v>0?'+':'')+v.toFixed(d);
 return <section><h2>Scoring dominance and weighted luck</h2><p>Through Week {n}. Weighted rank rewards top finishes; dominance measures scoring strength; weighted luck measures matchup benefit or disadvantage.</p><label>Dominance weighting (α): {alpha.toFixed(1)} <input type="range" min="0" max="3" step=".1" value={alpha} onChange={e=>setAlpha(Number(e.target.value))}/></label><table className="croninTable"><thead><tr>{['Team','Weighted rank','Dominance (Z)','Weighted luck'].map((label,i)=><th key={i} aria-sort={sort.col===i?(sort.asc?'ascending':'descending'):'none'}><button className="cueSort" onClick={()=>setSort(v=>({col:i,asc:v.col===i?!v.asc:i===0}))}>{label}{sort.col===i?(sort.asc?' ↑':' ↓'):''}</button></th>)}</tr></thead><tbody>{results.map(r=><tr key={r.id}><td><Link to={'/'+s.season+'/teams/'+r.id}>{r.name}</Link></td><td style={heat(r.rank-baseline,.35)}>{(100*r.rank).toFixed(1)}%</td><td style={heat(r.z,1)}>{signed(r.z)}</td><td style={heat(r.luck,.5)}>{signed(r.luck*100,1)}</td></tr>)}</tbody></table><p>Weighted rank league mean: {(baseline*100).toFixed(1)}%. Weighted rank is a raw strength score, not a win probability. Dominance is mean weekly Z-score. Weighted luck is in units scaled by 100, not a percentage; α = 0 reproduces ordinary luck in percentage points. Positive luck means benefited.</p><details><summary>Definitions and equations</summary>{[String.raw`S=\\frac{1}{N}\\sum_{w=1}^{N} E_w^2`,String.raw`Z_w=\\frac{P_w-\\mu_w}{\\sigma_w},\\quad D=\\frac{1}{N}\\sum_{w=1}^{N}Z_w`,String.raw`L=\\frac{100}{N}\\sum_{w=1}^{N}(W_w-E_w)(1+\\alpha|Z_w|)`].map(tex=><div key={tex} className="cueEquation" dangerouslySetInnerHTML={{__html:katex.renderToString(tex,{displayMode:true,throwOnError:false,output:'htmlAndMathml'})}}/>)}<p>E = weekly all-play win fraction; W = actual result (ties count half); P = points; μ and σ = weekly league mean and population standard deviation; N = selected completed weeks. If all scores are equal, Z is zero.</p></details></section>
}
function CueBall({s,years}:{s:Season;years:string[]}){
 const [history,setHistory]=useState(false); const [sort,setSort]=useState({col:2,asc:false}); const end=Math.min(regularEnd(s),s.completed_week), [selected,setSelected]=useState<number|null>(null),[hidden,setHidden]=useState<string[]>([]),[state,setState]=useState<{key:string;weeks:Row[][];error?:string}>({key:'',weeks:[]});
 const key=s.season+':'+end,week=Math.min(selected??end,end);
 useEffect(()=>{let active=true;Promise.all(Array.from({length:end},(_,i)=>get<Row[]>(s.season+'/week-'+(i+1)+'.json'))).then(weeks=>{if(active)setState({key,weeks})}).catch(e=>{if(active)setState({key,weeks:[],error:String(e)})});return()=>{active=false}},[key]);
 const ids=Object.keys(s.teams), weeks=state.key===key?state.weeks:[];
 const usable=weeks.findIndex(w=>!validLuckWeek(ids,w)), available=usable<0?weeks.length:usable;
 const calc=(n:number)=>calculateLuck(ids,weeks,n);
 const n=Math.min(week,available), rows=n?calc(n).sort((a,b)=>b.truePct-a.truePct):[],progress=Array.from({length:n},(_,i)=>calc(i+1));
 const delta=(r:typeof rows[number],metric:'truePct'|'luck')=>{const prev=n>1?progress[n-2].find(p=>p.id===r.id):undefined;return prev?r[metric]-prev[metric]:null}; const sortValue=(r:typeof rows[number])=>[s.teams[r.id],r.actual,r.truePct,delta(r,'truePct'),r.luck,delta(r,'luck')][sort.col]; rows.sort((a,b)=>{const av=sortValue(a),bv=sortValue(b);if(av==null||bv==null)return av==null?(bv==null?0:1):-1;return (sort.asc?1:-1)*(typeof av==='string'?av.localeCompare(String(bv)):Number(av)-Number(bv))});
 const pct=(v:number,signed=false)=>(signed&&v>0?'+':'')+(v*100).toFixed(1)+'%';
 const mean=(a:number[])=>a.reduce((x,y)=>x+y,0)/a.length;
 const factor=mean(rows.map(r=>Math.abs(r.luck))),newFactor=mean(rows.map(r=>Math.abs(r.newLuck))),sd=Math.sqrt(mean(rows.map(r=>(r.luck-mean(rows.map(x=>x.luck)))**2)));
 const heat=performanceHeat;
 const colors=['#70c5ff','#f5c66a','#8ee5aa','#f29d9d','#c6a5ff','#65d9cf','#f5a66a','#e8a9d4','#b4c4d9','#b9d86e'];
 return <><div className="sectionHead"><h1>Behind the Cue Ball</h1>{available>0&&<select aria-label="Luck week" value={n} onChange={e=>setSelected(Number(e.target.value))}>{Array.from({length:available},(_,i)=><option key={i} value={i+1}>Week {i+1}</option>)}</select>}</div><p>Schedule luck · {s.season} regular season</p>{state.key===key&&state.error&&<p role="alert">{state.error}</p>}{usable>=0&&<p className="notice">Week {usable+1} has incomplete matchup data; later weeks excluded.</p>}{!n?<p>{end?'Waiting for complete matchup data.':'No completed regular-season weeks.'}</p>:<><div className="cueStats"><div>Luck Factor<strong>{pct(factor)}</strong></div><div>New Luck Factor<strong>{pct(newFactor)}</strong></div><div>Luck std. dev.<strong>{pct(sd)}</strong></div></div><table className="cueCompact"><thead><tr>{[s.season,'Win %','True %','Δ','Luck','Δ'].map((x,i)=><th key={i} aria-sort={sort.col===i?(sort.asc?'ascending':'descending'):'none'} title={i===3?'Change in True % from previous week':i===5?'Change in Luck from previous week':undefined}><button className="cueSort" onClick={()=>setSort(v=>({col:i,asc:v.col===i?!v.asc:i===0}))}>{x}{sort.col===i?(sort.asc?' ↑':' ↓'):''}</button></th>)}</tr></thead><tbody>{rows.map(r=>{const prev=n>1?progress[n-2].find(x=>x.id===r.id):undefined;const short:Record<string,string>={'Wilfork For Food':'Food','Bratwurst Aficionado':'Brat','Paper Champions':'Paper','Sweet Carroll Line':'Sweet','Favre From Over':'Favre','Los Dophins':'Dophs',"Tom Brady's Arm":'Arm','Tiny Bruschi':'Bruschi','Hide Your Beagles':'Beagles','patjablonski':'Jabl','Team Jablonski':'Jabl'};const name=s.teams[r.id];const values=[r.actual,r.truePct,prev?r.truePct-prev.truePct:null,r.luck,prev?r.luck-prev.luck:null];return <tr key={r.id}><td><Link title={name} to={'/'+s.season+'/teams/'+r.id}>{short[name]||name}</Link></td>{values.map((v,i)=><td key={i} style={v==null||i===0?undefined:heat(v,i===1?.5:0,i===1?.25:i===2||i===4?.06:.2)}>{v==null?'—':i===0?Math.round(v*100)+'%':pct(v)}</td>)}</tr>})}</tbody></table><details className="cueAlternative"><summary>Alternative scoring comparison</summary><table className="cueCompact"><thead><tr>{['Team','New %','New Luck','Luck Factor','New Luck Factor'].map(x=><th key={x}>{x}</th>)}</tr></thead><tbody>{rows.map(r=><tr key={r.id}><td>{s.teams[r.id]}</td>{[r.alt,r.newLuck,Math.abs(r.luck),Math.abs(r.newLuck)].map((v,i)=><td key={i} style={heat(i>=2?-v:v,i===0?.5:0,i===0?.5:.35)}>{pct(v,i===1)}</td>)}</tr>)}</tbody></table></details><DominanceTable s={s} weeks={weeks} n={n}/><h2>Weekly luck progression</h2><svg className="cueChart" viewBox="0 0 600 240" role="img" aria-label="Cumulative schedule luck by week">{[-1,-.5,0,.5,1].map(v=><g key={v}><line x1="48" x2="590" y1={120-v*100} y2={120-v*100} stroke="#52647c" strokeDasharray={v===0?'0':'4 4'}/><text x="3" y={124-v*100} fill="currentColor" fontSize="11">{v*100}%</text></g>)}{ids.map((id,i)=>!hidden.includes(id)&&<polyline key={id} fill="none" stroke={colors[i%colors.length]} strokeWidth="2" points={progress.map((rs,j)=>(48+j*542/Math.max(1,n-1))+','+(120-rs.find(r=>r.id===id)!.luck*100)).join(' ')}/>)}{progress.map((_,i)=><text key={i} x={48+i*542/Math.max(1,n-1)} y="235" textAnchor="middle" fontSize="10" fill="currentColor">{i+1}</text>)}</svg><div className="cueLegend"><button onClick={()=>setHidden([])}>All</button><button onClick={()=>setHidden([...ids])}>None</button>{ids.map((id,i)=><button key={id} aria-pressed={!hidden.includes(id)} style={{color:colors[i%colors.length],opacity:hidden.includes(id)?.4:1}} onClick={()=>setHidden(a=>a.includes(id)?a.filter(x=>x!==id):[...a,id])}>{s.teams[id]}</button>)}</div><h2>Weekly all-play results</h2><p className="cueMatrixKey">Number = all-play wins · W/L/T = head-to-head result</p><div><table className="cueMatrix cueMatrixFit"><thead><tr><th>Team</th>{Array.from({length:regularEnd(s)},(_,i)=><th key={i}>{i+1}</th>)}<th>Total</th></tr></thead><tbody>{rows.map(r=><tr key={r.id}><td title={s.teams[r.id]}>{({'Wilfork For Food':'Food','Bratwurst Aficionado':'Brat','Paper Champions':'Paper','Sweet Carroll Line':'Sweet','Favre From Over':'Favre','Los Dophins':'Dophs',"Tom Brady\'s Arm":'Arm','Tiny Bruschi':'Bruschi','Hide Your Beagles':'Beagles','patjablonski':'Jabl','Team Jablonski':'Jabl'} as Record<string,string>)[s.teams[r.id]]||s.teams[r.id]}</td>{Array.from({length:regularEnd(s)},(_,i)=>{const v=r.ranks[i];return <td key={i} style={v==null?undefined:heat(v,(ids.length-1)/2,(ids.length-1)/2)}>{v!=null&&<><span className="cueRank">{v}</span><span className={'cueOutcome cueOutcome'+r.outcomes[i]} aria-label={r.outcomes[i]==='W'?'Win':r.outcomes[i]==='L'?'Loss':'Tie'}>{r.outcomes[i]}</span></>}</td>})}<td>{r.ranks.reduce((a,b)=>a+b,0)}</td></tr>)}</tbody></table></div></>}<button aria-expanded={history} onClick={()=>setHistory(v=>!v)}>{history?'Hide historical rankings':'Show historical rankings and franchise averages'}</button>{history&&<CueHistory years={years}/>}<section><h2>Understanding the calculations</h2><p><b>Win %:</b> head-to-head wins divided by completed weeks. Ties count as half a win.</p><p><b>True %:</b> all-play wins divided by all possible opponents across completed weeks. In a ten-team league, the highest weekly score earns nine wins and the lowest earns zero. Equal scores count as half a win.</p><p><b>Δ:</b> change in the preceding metric since the previous completed week, in percentage points. Week 1 has no prior comparison.</p><p><b>Luck:</b> Win % minus True %, in percentage points. Positive means the schedule helped; negative means it hurt.</p><p><b>New %:</b> (head-to-head wins + wins against the weekly league median) divided by twice the completed weeks. Median ties count as half a win.</p><p><b>New Luck:</b> New % minus True %. This is a statistical comparison, not a proposed rule change.</p><p><b>Luck Factor:</b> absolute luck; the league value is the average across teams. New Luck Factor uses the alternative system. Standard deviation measures the population spread of luck.</p><div className="cueEquations">{["\\mathrm{Win}\\% = 100\\frac{W+\\frac12 T}{N}","\\mathrm{True}\\% = 100\\frac{A}{N(M-1)}","\\mathrm{Luck}=\\mathrm{Win}\\%-\\mathrm{True}\\%","\\mathrm{New}\\% = 100\\frac{W+\\frac12 T+B}{2N}","\\mathrm{New\\ Luck}=\\mathrm{New}\\%-\\mathrm{True}\\%","\\Delta X_N=X_N-X_{N-1}","\\mathrm{Luck\\ Factor}=\\frac{1}{M}\\sum_{i=1}^{M}|L_i|","\\mathrm{New\\ Luck\\ Factor}=\\frac{1}{M}\\sum_{i=1}^{M}|L_i^{\\mathrm{new}}|","\\mu=\\frac{1}{M}\\sum_{i=1}^{M}L_i","\\sigma=\\sqrt{\\frac{1}{M}\\sum_{i=1}^{M}(L_i-\\mu)^2}"].map(tex=><div key={tex} className="cueEquation" dangerouslySetInnerHTML={{__html:katex.renderToString(tex,{displayMode:true,throwOnError:false,output:'htmlAndMathml'})}}/>)}<p>N = completed weeks; M = teams; W = head-to-head wins; T = ties; A = all-play wins including half-credit ties; B = median wins including half-credit ties; L = luck in percentage points; μ = mean league luck.</p></div><p>Example: a team winning its matchup while outscoring six of nine opponents has Win % 100%, True % 66.7%, and Luck +33.3 percentage points for that week.</p></section></>
}
type HistoricalGame={week:number;matchup_id:string;roster_ids:string[];owner_ids:(string|null)[];scores:number[];winner:string|null};
type HistoricalSeason={season:string;owner_ids:Record<string,string>;teams:Record<string,string>;regular_games:HistoricalGame[];postseason_games:Record<string,Game>;completed_regular_weeks:number;complete:boolean;final_standings:Record<string,string>;seeds:Record<string,string>;coverage_gaps:unknown[];missing_owner_ids:string[];archive_discrepancies:Record<string,unknown>};
type HistoryMatch={year:string;week:number;phase:'regular'|'postseason';id:string;rosters:string[];owners:string[];scores:number[];winner:string|null};
function HistoryAnalytics({page}:{page:string}){
 const {data,error}=useData<{schema_version:number;seasons:Record<string,HistoricalSeason>}>('analytics.json');
 const [phase,setPhase]=useState('all'),[first,setFirst]=useState(''),[second,setSecond]=useState('');
 if(error)return <p role="alert">{error}</p>;
 if(!data)return <p>Loading historical analytics…</p>;
 const seasons=Object.values(data.seasons).sort((a,b)=>a.season.localeCompare(b.season));
 const names:Record<string,string>={},matches:HistoryMatch[]=[];
 const excluded:string[]=[];
 for(const s of seasons){
  for(const [rid,owner] of Object.entries(s.owner_ids))names[owner]=s.teams[rid]||rid;
  if(s.coverage_gaps.length||s.missing_owner_ids.length||Object.keys(s.archive_discrepancies).length)excluded.push(s.season);
  for(const g of s.regular_games){if(g.owner_ids.every(Boolean)&&g.scores.every(Number.isFinite))matches.push({year:s.season,week:g.week,phase:'regular',id:g.matchup_id,rosters:g.roster_ids,owners:g.owner_ids as string[],scores:g.scores,winner:g.winner==null?null:s.owner_ids[g.winner]||null});}
  for(const [id,g] of Object.entries(s.postseason_games)){if(g.status==='complete'&&g.teams.length===2&&g.teams.every(t=>t&&s.owner_ids[t])&&g.scores.every(v=>v!=null&&Number.isFinite(v)))matches.push({year:s.season,week:Math.max(...g.weeks),phase:'postseason',id,rosters:g.teams as string[],owners:g.teams.map(t=>s.owner_ids[t!]),scores:g.scores as number[],winner:g.winner?s.owner_ids[g.winner]||null:null});}
 }
 matches.sort((a,b)=>a.year.localeCompare(b.year)||a.week-b.week);
 const ids=Object.keys(names).sort((a,b)=>names[a].localeCompare(names[b]));
 const selected=matches.filter(g=>phase==='all'||g.phase===phase);
 const stats=historyStats;
 const record=(x:ReturnType<typeof stats>)=>x.w+'–'+x.l+(x.t?'–'+x.t:'');
 const a=first||ids[0],b=second&&second!==a?second:ids.find(id=>id!==a);
 const pair=selected.filter(g=>g.owners.includes(a)&&b&&g.owners.includes(b));
 const weekly=matches.filter(g=>g.phase==='regular').flatMap(g=>g.owners.map((owner,i)=>({owner,points:g.scores[i],year:g.year,week:g.week})));
 const regular=matches.filter(g=>g.phase==='regular');
 const streaks=ids.map(id=>({id,...stats(id,regular)})).sort((a,b)=>b.best-a.best);
 const ppg=seasons.filter(s=>s.complete&&!s.coverage_gaps.length).flatMap(s=>Object.values(s.owner_ids).map(id=>({id,year:s.season,...stats(id,regular.filter(g=>g.year===s.season))}))).filter(x=>x.n===(Number(x.year)<=2020?12:13)).sort((a,b)=>b.pf/b.n-a.pf/a.n);
 const strengths=ppg.map(x=>({...x,relative:seasonStrength(x.pf/x.n,regular.filter(g=>g.year===x.year))})).filter(x=>x.relative!==null).sort((a,b)=>b.relative!-a.relative!);
 const pct=(v:number|null)=>v===null?'—':(100*v).toFixed(1)+'%';
 const pairStats=stats(a,pair);
 const trend=ppg.filter(x=>x.id===a).sort((a,b)=>a.year.localeCompare(b.year));
 const matchLink=(g:HistoryMatch)=>g.phase==='postseason'?'/'+g.year+'/game/'+g.id:'/'+g.year+'/matchups/'+g.week+'/'+g.id;
 const shortName=(id:string)=>({'Wilfork For Food':'Food','Bratwurst Aficionado':'Brat','Paper Champions':'Paper','Sweet Carroll Line':'Sweet','Favre From Over':'Favre','Los Dophins':'Dophs',"Tom Brady's Arm":'Arm','Tiny Bruschi':'Bruschi','Hide Your Beagles':'Beagles','patjablonski':'Jabl','Team Jablonski':'Jabl'} as Record<string,string>)[names[id]]||names[id];
 const board=<T,>(title:string,rows:T[],value:(row:T)=>number,holder:(row:T)=>React.ReactNode,
  highest=true,precision=2,format=(number:number)=>number.toFixed(precision))=>({
  title,rows:topRecords(rows,value,highest,precision).map(({row,rank})=>({rank,holder:holder(row),value:format(value(row))})),
 });
 const recordBook=page==='records'?[
  board('Highest weekly score',weekly,row=>row.points,row=>names[row.owner]+' · '+row.year+' W'+row.week),
  board('Lowest weekly score',weekly,row=>row.points,row=>names[row.owner]+' · '+row.year+' W'+row.week,false),
  ...['Largest margin','Closest matchup'].map((title,i)=>board(title,regular,
   game=>Math.abs(game.scores[0]-game.scores[1]),
   game=><Link to={matchLink(game)}>{game.owners.map(shortName).join(' / ')} · {game.year} W{game.week}</Link>,i===0)),
  board('Longest regular-season win streak',streaks,row=>row.best,row=>names[row.id],true,0),
  board('Highest completed season PPG',ppg,row=>row.pf/row.n,row=>names[row.id]+' · '+row.year),
  board('Most dominant season (above league PPG)',strengths,row=>row.relative!*100,row=>names[row.id]+' · '+row.year,
   true,1,value=>value.toFixed(1)+'%'),
 ]:[];
 return <section><h1>{page==='records'?'League record book':page==='rivalries'?'Franchise rivalries':'Franchise profiles'}</h1><p>Observed Sleeper history · {seasons[0]?.season}–{seasons.at(-1)?.season}. Postseason series count as one matchup; scoring records use regular-season weeks only.</p>{excluded.length>0&&<p className="notice">Coverage or archive discrepancies reported for {excluded.join(', ')}. Results are provisional.</p>}
 {page==='records'?<div className="recordBook">{recordBook.map(category=><section key={category.title} aria-label={category.title}>
  <h2>{category.title}</h2>
  {category.rows.length?<table className="recordLeaders"><thead><tr><th>Rank</th><th>Holder</th><th>Value</th></tr></thead>
   <tbody>{category.rows.map((entry,index)=><tr key={index}><td>{entry.rank}</td><td>{entry.holder}</td><td>{entry.value}</td></tr>)}</tbody>
  </table>:<p>No records available.</p>}
 </section>)}</div>:<><label>Matchups <select value={phase} onChange={e=>setPhase(e.target.value)}><option value="all">All</option><option value="regular">Regular season</option><option value="postseason">Postseason</option></select></label>{page==='rivalries'?<><p>Color shows the row team’s win rate. Green is above 50%, red is below 50%, and even records are neutral.</p>
 <div className="historicalMatrix rivalryMatrix" role="region" aria-label="Rivalry records" tabIndex={0}>
  <table className="croninTable"><thead><tr><th scope="col">Team</th>{ids.map(id=><th key={id} scope="col">{shortName(id)}</th>)}</tr></thead>
   <tbody>{ids.map(id=><tr key={id}><th scope="row">{shortName(id)}</th>{ids.map(other=>{
    if(id===other)return <td key={other}>—</td>;
    const matchup=stats(id,selected.filter(game=>game.owners.includes(other)));
    const description=names[id]+' vs '+names[other]+': '+(matchup.n?record(matchup)+' · '+pct(matchup.winPct)+' win rate':'No matchups');
    const shade=matchup.winPct===null||matchup.winPct===.5?undefined:performanceHeat(matchup.winPct,.5,.5);
    return <td key={other} style={shade}><button aria-label={description} title={description}
     onClick={()=>{setFirst(id);setSecond(other)}}>{matchup.n?record(matchup):'—'}</button></td>;
   })}</tr>)}</tbody>
  </table>
 </div><h2>Matchup history</h2><label>Team <select value={a} onChange={e=>setFirst(e.target.value)}>{ids.map(id=><option key={id} value={id}>{names[id]}</option>)}</select></label> <label>Opponent <select value={b} onChange={e=>setSecond(e.target.value)}>{ids.filter(id=>id!==a).map(id=><option key={id} value={id}>{names[id]}</option>)}</select></label><p>{record(pairStats)} · {pct(pairStats.winPct)} win rate · {pairStats.n?((pairStats.pf-pairStats.pa)/pairStats.n).toFixed(2):'—'} average margin · {pairStats.best} longest win streak · {pairStats.n?(pairStats.pf/pairStats.n).toFixed(2)+' / '+(pairStats.pa/pairStats.n).toFixed(2):'—'} average matchup scores</p><table className="croninTable"><thead><tr><th>Season / week</th><th>Score</th><th>Winner</th></tr></thead><tbody>{[...pair].reverse().map(g=><tr key={g.year+g.phase+g.week+g.id}><td><Link to={matchLink(g)}>{g.year} W{g.week} {g.phase==='postseason'?'P':''}</Link></td><td>{g.scores[g.owners.indexOf(a)].toFixed(2)} – {g.scores[g.owners.indexOf(b!)].toFixed(2)}</td><td>{g.winner?names[g.winner]:'Unresolved'}</td></tr>)}</tbody></table></>:<><table className="croninTable"><thead><tr><th>Franchise</th><th>Record</th><th>Win %</th><th>Titles</th><th>Division titles</th><th>Playoffs</th></tr></thead><tbody>{ids.map(id=>{const x=stats(id,selected);return <tr key={id}><td><button onClick={()=>setFirst(id)}>{names[id]}</button></td><td>{record(x)}</td><td>{x.n?(100*(x.w+x.t*.5)/x.n).toFixed(1)+'%':'—'}</td><td>{seasons.filter(s=>s.complete&&s.owner_ids[s.final_standings['1']]===id).length}</td><td>{seasons.filter(s=>s.complete&&['1','2'].some(k=>s.owner_ids[s.seeds[k]]===id)).length}</td><td>{seasons.filter(s=>s.complete&&['1','2','3','4'].some(k=>s.owner_ids[s.seeds[k]]===id)).length}</td></tr>})}</tbody></table><h2>{names[a]} · season history</h2><div className="historicalMatrix"><svg viewBox="0 0 600 180" className="cueChart" role="img" aria-label="Regular season points per game by year">{trend.map((x,i)=>{const max=Math.max(1,...trend.map(t=>t.pf/t.n)),height=130*x.pf/x.n/max;return <g key={x.year}><rect x={35+i*550/Math.max(1,trend.length)} y={145-height} width={Math.min(42,400/Math.max(1,trend.length))} height={height} fill="#70c5ff"/><text x={35+i*550/Math.max(1,trend.length)} y={160} fill="currentColor" fontSize="12">{x.year}</text><text x={35+i*550/Math.max(1,trend.length)} y={140-height} fill="currentColor" fontSize="11">{(x.pf/x.n).toFixed(1)}</text></g>})}</svg></div><table className="croninTable"><thead><tr><th>Season</th><th>Record</th><th>Regular PPG</th><th>Luck (pp)</th><th>Seed</th><th>Finish</th></tr></thead><tbody>{seasons.filter(s=>Object.values(s.owner_ids).includes(a)).map(s=>{const rid=Object.keys(s.owner_ids).find(k=>s.owner_ids[k]===a)!;const x=stats(a,selected.filter(g=>g.year===s.season)),reg=stats(a,regular.filter(g=>g.year===s.season));const weeks=Array.from({length:s.completed_regular_weeks},(_,i)=>s.regular_games.filter(g=>g.week===i+1).flatMap((g,j)=>g.roster_ids.map((id,k)=>({roster_id:Number(id),matchup_id:j,points:g.scores[k]}))));const rosterIds=Object.keys(s.teams);const luck=weeks.length&&weeks.every(w=>validLuckWeek(rosterIds,w))?calculateLuck(rosterIds,weeks,weeks.length).find(x=>x.id===rid)?.luck:undefined;return <tr key={s.season}><td><Link to={'/'+s.season+'/teams/'+rid}>{s.season}</Link></td><td>{record(x)}</td><td>{reg.n?(reg.pf/reg.n).toFixed(2):'—'}</td><td>{luck==null?'—':(100*luck).toFixed(1)}</td><td>{Object.keys(s.seeds).find(k=>s.seeds[k]===rid)||'—'}</td><td>{s.complete?Object.keys(s.final_standings).find(k=>s.final_standings[k]===rid)||'—':'—'}</td></tr>})}</tbody></table></>}</>}
 </section>
}
function LeagueHome({s,offseason=false}:{s:Season;offseason?:boolean}){
 const end=regularEnd(s),stage=homeStage(s,end,offseason),awardWeek=Math.min(s.completed_week,end);
 const {data:history,error:historyError}=useData<{seasons:Record<string,HistoricalSeason>}>('analytics.json');
 const {data:roster,error:rosterError}=useData<RosterHistoryData>(s.season+'/roster-history.json');
 const {data:players}=useData<Record<string,Player>>('players.json');
 const current=history?.seasons[s.season],ids=Object.keys(s.teams);
 const rows=current?.regular_games.filter(g=>g.week===awardWeek).flatMap((g,i)=>g.roster_ids.map((id,j)=>({roster_id:Number(id),matchup_id:i,points:g.scores[j]})))||[];
 const awards=weeklyAwards(ids,rows);
 const fullWeeks=Array.from({length:end},(_,i)=>current?.regular_games.filter(g=>g.week===i+1).flatMap((g,j)=>g.roster_ids.map((id,k)=>({roster_id:Number(id),matchup_id:j,points:g.scores[k]})))||[]);
 const seasonPrizes=s.completed_week>=end?seasonAwards(ids,fullWeeks,end):[];
 const playoffPrizes=postseasonAwards(Object.values(s.games),s.completed_week);
 const renderAwards=(items:ReturnType<typeof weeklyAwards>)=><div className="homeAwards">{items.map(a=><div className="homeAward" key={a.label}><small>{a.label}</small>{a.rows.length?a.rows.map((r,i)=><div key={i}>{r.ids.map(id=>s.teams[id]).join(' / ')} <strong>{r.value.toFixed(2)} {a.unit}</strong></div>):<p>None</p>}</div>)}</div>;
 const milestones:string[]=[];
 if(current&&history&&!current.coverage_gaps.length&&!current.missing_owner_ids.length){
  const past=Object.values(history.seasons).filter(y=>y.season<=s.season).sort((a,b)=>a.season.localeCompare(b.season));
  const prior=past.flatMap(y=>y.regular_games.filter(g=>y.season<s.season||g.week<awardWeek).flatMap(g=>g.owner_ids.map((owner,i)=>({owner,points:g.scores[i],win:g.winner===g.roster_ids[i]}))));
  const reliable=past.every(y=>!y.coverage_gaps.length&&!y.missing_owner_ids.length&&!Object.keys(y.archive_discrepancies).length);
  if(reliable)for(const g of current.regular_games.filter(g=>g.week===awardWeek))for(const [i,owner] of g.owner_ids.entries()){
   if(!owner)continue;const name=s.teams[g.roster_ids[i]],p=g.scores[i],own=prior.filter(x=>x.owner===owner);
   const outcomes=past.flatMap(y=>y.regular_games.filter(x=>(y.season<s.season||x.week<=awardWeek)&&x.owner_ids.includes(owner)).sort((a,b)=>a.week-b.week).map(x=>x.winner==null?'T':x.winner===x.roster_ids[x.owner_ids.indexOf(owner)]?'W':'L'));
   for(const m of careerMilestones(own,prior.map(x=>x.points),p,g.winner===g.roster_ids[i],outcomes))milestones.push(name+' · '+m);
  }
  if(s.completed_week>=end&&!Object.keys(s.seed_discrepancies||{}).length){for(const k of ['1','2'])if(s.seeds[k])milestones.push(s.teams[s.seeds[k]]+' · division champion');for(const k of ['3','4'])if(s.seeds[k])milestones.push(s.teams[s.seeds[k]]+' · playoff qualifier');}
  for(const [id,title] of [['championship','League champion'],['7','Consolation winner']]){const g=s.games[id];if(g?.status==='complete'&&g.winner)milestones.push(s.teams[g.winner]+' · '+title);}
 }
 const recent=recentCompleted(roster?.transactions||[]);
 return <section className="leagueHome"><h1>League home</h1><p>{s.season} season · {stage}</p>
 {s.complete?<><h2>Final placements</h2><table><tbody>{Object.entries(s.final_standings).sort((a,b)=>Number(a[0])-Number(b[0])).map(([rank,id])=><tr key={rank}><td>{rank}</td><td><Team s={s} id={id} showRecord={false}/></td></tr>)}</tbody></table><h2>{draftOrderTitle}</h2><p>{Object.entries(s.draft_order).sort((a,b)=>Number(a[0])-Number(b[0])).map(([rank,id])=>rank+'. '+s.teams[id]).join(' · ')}</p></>:s.current_week>0?<Weekly s={s} week={s.current_week}/>:<><h2>Preseason draft</h2><p>{roster?.available?roster.drafts.length+' recorded picks':'Draft data unavailable'} · <Link to={'/'+s.season+'/transactions'}>Draft results</Link></p><p>Upcoming matchups will appear when the schedule is available.</p></>}
 {!s.complete&&s.completed_week>0&&<p><Link to={'/'+s.season+'/standings'}>Standings</Link> · <Link to={'/'+s.season+'/playoffs'}>Playoff bracket</Link></p>}
 {awardWeek>0&&<><h2>Weekly awards · Week {awardWeek}</h2><p>Latest completed regular-season week. Luck uses raw-score Cue Ball outcomes.</p>{awards.length?<div className="homeAwards">{awards.map(a=><div className="homeAward" key={a.label}><small>{a.label}</small>{a.rows.length?a.rows.map((r,i)=><div key={i}>{r.ids.map(id=>s.teams[id]).join(' / ')} <strong>{r.value.toFixed(2)} {a.unit}</strong></div>):<p>None</p>}</div>)}</div>:<p>{historyError||'Complete weekly scores unavailable.'}</p>}</>}
 {playoffPrizes.length>0&&<><h2>Postseason awards</h2><p>Latest completed series round; margins use aggregate scores.</p>{renderAwards(playoffPrizes)}</>}
 {seasonPrizes.length>0&&<><h2>Regular-season awards</h2>{renderAwards(seasonPrizes)}</>}
 <h2>League milestones</h2><p>Observed regular-season history through week {awardWeek}; career streaks span seasons.</p>{milestones.length?<ul>{milestones.map((m,i)=><li key={i}>{m}</li>)}</ul>:<p>{historyError||'No verified milestones for this period.'}</p>}
 <h2>Recent transactions</h2>{roster?.available?recent.length?<Transactions year={s.season} rows={recent} teams={s.teams} players={players}/>:<p>No completed recent transactions.</p>:<p>{rosterError||'Transaction history unavailable or loading.'}</p>}<p><Link to={'/'+s.season+'/transactions'}>Full transaction history</Link></p></section>
}
function ManagerEfficiency({s,years}:{s:Season;years:string[]}){
 const [scope,setScope]=useState('season'),[sort,setSort]=useState('efficiency'),[selected,setSelected]=useState('');
 const [result,setResult]=useState<{rows:{year:string;week:number;id:string;owner:string;name:string;actual:number;optimal:number;left:number;ids:string[];recoverable:boolean;starters:string[];slots:string[]}[];missing:number;error?:string}>();
 const {data:players}=useData<Record<string,Player>>('players.json');
 useEffect(()=>{let active=true;setResult(undefined);if(!players)return;const run=async()=>{const rows:NonNullable<typeof result>['rows']=[];let missing=0;
 for(const year of scope==='career'?years:[s.season]){const positions=seasonPositions(year,players);const season=year===s.season?s:await get<Season>(year+'/season.json');const end=Math.min(season.completed_week,regularEnd(season));for(let week=1;week<=end;week++){let data:Row[];try{data=await get<Row[]>(year+'/week-'+week+'.json')}catch{missing+=Object.keys(season.teams).length;continue}
 for(const id of Object.keys(season.teams)){const own=data.filter(r=>String(r.roster_id)===id);const row=own[0],owner=season.owner_ids?.[id];if(own.length!==1||!owner||!row||row.matchup_id==null){missing++;continue}const pair=data.filter(r=>r.matchup_id===row.matchup_id);const other=pair.find(r=>r!==row);const x=evaluate(season.starter_slots||[],row,positions);if(!x||pair.length!==2||other?.points==null||!Number.isFinite(other.points)){missing++;continue}rows.push({year,week,id,owner,name:season.teams[id],...x,recoverable:x.actual<other.points&&x.optimal>other.points,starters:row.starters!,slots:season.starter_slots!});}}}if(active)setResult({rows,missing});};run().catch(e=>{if(active)setResult({rows:[],missing:0,error:String(e)})});return()=>{active=false}},[s,years,scope,players]);
 const groups=Object.values((result?.rows||[]).reduce<Record<string,{owner:string;name:string;actual:number;optimal:number;left:number;n:number;recoverable:number}>>((a,r)=>{const g=a[r.owner]??={owner:r.owner,name:r.name,actual:0,optimal:0,left:0,n:0,recoverable:0};g.actual+=r.actual;g.optimal+=r.optimal;g.left+=r.left;g.n++;g.recoverable+=Number(r.recoverable);return a},{}));
 const efficiency=(g:{actual:number;optimal:number})=>g.optimal>0?g.actual/g.optimal:null;
 groups.sort((a,b)=>sort==='left'?b.left-a.left:sort==='recoverable'?b.recoverable-a.recoverable:(efficiency(b)??-Infinity)-(efficiency(a)??-Infinity));
 return <section><h1>Manager efficiency</h1><p>Hindsight optimization of completed regular-season lineups. Player eligibility uses Sleeper multi-position metadata and league-confirmed season-specific exceptions. Other historical eligibility remains provisional. Missing scores and unreconciled lineups are excluded. Optimization permits at most the number of empty slots in the actual lineup.</p><label>Scope <select value={scope} onChange={e=>{setScope(e.target.value);setSelected('')}}><option value="season">Season</option><option value="career">Career</option></select></label> <label>Sort <select value={sort} onChange={e=>setSort(e.target.value)}><option value="efficiency">Efficiency</option><option value="left">Points left</option><option value="recoverable">Recoverable losses</option></select></label>{!result?<p>Loading lineup data…</p>:result.error?<p role="alert">{result.error}</p>:<><p>{result.rows.length} evaluated team-weeks · {result.missing} excluded</p><table className="croninTable"><thead><tr><th>Team</th><th>Weeks</th><th>Actual</th><th>Optimal</th><th>Left</th><th>Efficiency</th><th>Recoverable</th></tr></thead><tbody>{groups.map(g=><tr key={g.owner}><td><button onClick={()=>setSelected(g.owner)}>{g.name}</button></td><td>{g.n}</td><td>{score(g.actual)}</td><td>{score(g.optimal)}</td><td>{score(g.left)}</td><td>{efficiency(g)==null?'—':(100*efficiency(g)!).toFixed(1)+'%'}</td><td>{g.recoverable}</td></tr>)}</tbody></table><h2>Weekly lineup details</h2>{result.rows.filter(r=>r.owner===selected).map(r=><details key={r.year+r.week+r.id}><summary>{r.year} W{r.week} · {score(r.actual)} / {score(r.optimal)} · {score(r.left)} left {r.recoverable?'· Recoverable loss':''}</summary><table><thead><tr><th>Slot</th><th>Actual</th><th>Optimal</th></tr></thead><tbody>{r.slots.map((slot,i)=><tr key={i}><td>{slot}</td><td>{r.starters[i]==='0'?'Empty':<PlayerLink year={r.year} pid={r.starters[i]} players={players}/>}</td><td>{r.ids[i]==='0'?'Empty':<PlayerLink year={r.year} pid={r.ids[i]} players={players}/>}</td></tr>)}</tbody></table></details>)}</>}</section>
}
function TradeChain({node,players}:{node:Chain;players?:Record<string,Player>}) {
  const asset=node.asset;
  return <li>
    {asset.kind==='player'
      ? <PlayerLink year={node.year} pid={asset.id} players={players}/>
      : <>{asset.pick.season} round {asset.pick.round} · original roster {asset.pick.roster_id??'unknown'}</>}
    {' · '}{node.status}{node.at&&' · '+new Date(node.at).toLocaleDateString()}
    {node.selection&&asset.kind==='pick'&&<> · Pick {node.selection.pick_no}: <PlayerLink year={asset.pick.season} pid={node.selection.player_id} players={players}/></>}
    {!!node.transfers?.length&&<ol>{node.transfers.map(move=><li key={move.at}>
      {new Date(move.at).toLocaleDateString()} · {move.from} → {move.to}
      {!!move.returned?.length&&<><div>Return to {move.from}</div><ul>{move.returned.map(child=><TradeChain key={chainKey(child)} node={child} players={players}/>)}</ul></>}
    </li>)}</ol>}
    {!!node.children?.length&&<ul>{node.children.map(child=><TradeChain key={chainKey(child)} node={child} players={players}/>)}</ul>}
  </li>;
}

function chainKey({asset}:Chain) {
  return asset.kind==='player'?asset.id:[asset.pick.season,asset.pick.round,asset.pick.roster_id].join(':');
}

function TableScroll({label,children}:{label:string;children:React.ReactNode}) {
  return <div className="tableScroll" role="region" aria-label={label} tabIndex={0}>{children}</div>;
}

function TradeAnalytics({seasons,years,team,players}:{seasons:TradeSeason[];years:Set<string>;team:string;players?:Record<string,Player>}) {
  const engine=createTradeHistory(seasons);
  const rankings=engine.rankings(years);
  const trades=seasons.filter(season=>years.has(season.year)).flatMap(season=>season.transactions
    .filter(tx=>tx.type==='trade'&&tx.status==='complete')
    .map(tx=>{
      const assets=tradeAssets(tx);
      const rosters=[...new Set([...(tx.roster_ids||[]),...assets.players.flatMap(p=>p.from===null?[p.to]:[p.to,p.from]),
        ...assets.picks.flatMap(p=>[p.owner_id,p.previous_owner_id]),...(tx.waiver_budget||[]).flatMap(p=>[p.sender,p.receiver])])];
      return {season,tx,assets,rosters};
    })).filter(({season,rosters})=>team==='all'||rosters.some(roster=>season.owners[String(roster)]===team))
    .sort((a,b)=>(b.tx.created??0)-(a.tx.created??0));
  return <>
    <h2>Franchise trade rankings</h2>
    <p>Ranked by net observed roster points per matched trade-week. A week counts when every player in a player-only trade has a score with their recipient. Acquisition and departure weeks are excluded. Trades involving draft picks or waiver budget count toward trade volume.</p>
    {!rankings.length?<p>No completed trades in this scope.</p>:
      <TableScroll label="Franchise trade rankings"><table className="tradeRankings">
        <thead><tr><th>Rank</th><th>Franchise</th><th scope="col">Net PTS / week</th><th>Net PTS</th><th>Scored / total trades</th><th>Matched weeks</th></tr></thead>
        <tbody>{rankings.map((row,index)=>(team==='all'||row.owner===team)&&<tr key={row.owner}>
          <td>{row.rate===null?'—':index+1}</td><td>{row.name}</td><td>{score(row.rate)}</td>
          <td>{score(row.weeks?row.net:null)}</td><td>{row.scored}/{row.trades}</td><td>{row.weeks}</td>
        </tr>)}</tbody>
      </table></TableScroll>}
    <h2>Completed trades</h2>
    <p>Pick transfers can span draft seasons. Each later transfer must agree with the last recorded holder. Player traces stay within their season’s draft and roster history. Return bundles are shown once per receiving side of a transaction.</p>
    {!trades.length&&<p>No completed trades for this selection.</p>}
    {trades.map(({season,tx,assets,rosters})=><details key={season.year+':'+tx.transaction_id}>
      <summary>{season.year} · {tx.created?new Date(tx.created).toLocaleDateString():'Unknown date'} · {rosters.map(roster=>season.names[String(roster)]||'Roster '+roster).join(' / ')}</summary>
      {!!assets.players.length&&<TableScroll label="Trade player production"><table>
        <thead><tr><th>Player</th><th>From</th><th>To</th><th>Owned PTS</th><th>Starter PTS</th><th>Scored weeks</th></tr></thead>
        <tbody>{assets.players.map(player=>{
          const prod=engine.production(season,tx,player);
          return <tr key={player.id}><td><PlayerLink year={season.year} pid={player.id} players={players}/></td>
            <td>{player.from===null?'Unknown':season.names[String(player.from)]||player.from}</td>
            <td>{season.names[String(player.to)]||player.to}</td><td>{score(prod?.points)}</td>
            <td>{score(prod?.starter)}</td><td>{prod?.scored??'Unknown'}</td></tr>;
        })}</tbody>
      </table></TableScroll>}
      <h3>Trade return chains</h3>
      {rosters.map(roster=>{
        const chains=engine.trace(season,tx,roster);
        return chains.length>0&&<div key={roster}><h4>Received by {season.names[String(roster)]||'roster '+roster}</h4>
          <ul>{chains.map((node,index)=><TradeChain key={chainKey(node)+':'+index} node={node} players={players}/>)}</ul></div>;
      })}
      {!!tx.waiver_budget?.length&&<ul>{tx.waiver_budget.map((budget,index)=><li key={index}>
        {season.names[String(budget.sender)]||budget.sender} → {season.names[String(budget.receiver)]||budget.receiver} · ${budget.amount} waiver budget
      </li>)}</ul>}
    </details>)}
  </>;
}

function DraftTradeAnalytics({s,years,page}:{s:Season;years:string[];page:string}){
 const {data:players}=useData<Record<string,Player>>('players.json');
 const [scope,setScope]=useState('season'),[team,setTeam]=useState('all');
 const loadCareer=page==='trades'||scope==='career';
 const [data,setData]=useState<{seasons:{season:Season;history:RosterHistoryData;rows:Observation[];missing:number}[];error?:string}>();
 useEffect(()=>{
   let active=true;
   setData(undefined);
   const run=async()=>{
     const seasons:NonNullable<typeof data>['seasons']=[];
     for(const year of loadCareer?years:[s.season]){
       const [season,history]=await Promise.all([
         year===s.season?s:get<Season>(year+'/season.json'),
         get<RosterHistoryData>(year+'/roster-history.json'),
       ]);
       const count=Math.min(season.completed_week,regularEnd(season));
       const weeks=await Promise.all(Array.from({length:count},(_,i)=>
         get<Row[]>(year+'/week-'+(i+1)+'.json').catch(()=>null)
       ));
       const rows:Observation[]=[];
       let missing=0;
       for(const [i,weekRows] of weeks.entries()){
         const week=i+1;
         if(!weekRows){missing+=Object.keys(season.teams).length;continue;}
         for(const row of weekRows){
           if(!row.players||!row.starters){missing++;continue;}
           for(const id of new Set([...row.players,...row.starters])){
             if(!id||id==='0')continue;
             const slot=row.starters.indexOf(id);
             rows.push({week,id,roster:String(row.roster_id),points:row.players_points?.[id]??row.starters_points?.[slot]??null,starter:slot>=0});
           }
         }
       }
       seasons.push({season,history,rows,missing});
     }
     if(active)setData({seasons});
   };
   run().catch(error=>{if(active)setData({seasons:[],error:String(error)})});
   return ()=>{active=false};
 },[s,years,loadCareer]);
 const drafts=(data?.seasons||[]).flatMap(({season,history,rows,missing})=>history.drafts.map(p=>({year:season.season,p,owner:season.owner_ids?.[String(p.roster_id)],name:season.teams[String(p.roster_id)],all:observedProduction(rows,p.player_id),owned:observedProduction(rows,p.player_id,String(p.roster_id)),complete:season.completed_week>=regularEnd(season)&&!missing})));
 const benchmarkRows=drafts.map(d=>({year:d.year,pick:d.p.pick_no,points:d.all.points,complete:d.complete&&d.all.scored===d.all.weeks&&!d.all.conflicts}));
 const values=drafts.map((d,i)=>({...d,value:draftValue(benchmarkRows,benchmarkRows[i])})).filter(d=>d.value.delta!=null&&(team==='all'||d.owner===team));
 const tradeSeasons:TradeSeason[]=(data?.seasons||[]).map(({season,history,rows})=>({
   year:season.season,owners:season.owner_ids||{},names:season.teams,available:history.available,
   drafts:history.drafts,transactions:history.transactions,tradedPicks:history.traded_picks,
   conflictingIds:history.conflicting_transaction_ids,rows,
 }));
 const tradeYears=new Set(scope==='career'?years:[s.season]);
 const franchiseOptions=new Map(Object.entries(s.teams).map(([id,name])=>[s.owner_ids?.[id]||id,name]));
 if(scope==='career')for(const {season} of [...(data?.seasons||[])].reverse()){
   for(const [id,owner] of Object.entries(season.owner_ids||{}))franchiseOptions.set(owner,season.teams[id]||owner);
 }
 return <section><h1>{page==='drafts'?'Draft analytics':'Trade analytics'}</h1><p>Completed regular-season roster observations only. Unrostered player production is unavailable. Observed ownership weeks are not continuous ownership intervals.</p><label>Scope <select value={scope} onChange={e=>{setScope(e.target.value);setTeam('all')}}><option value="season">Season</option><option value="career">All seasons</option></select></label> <label>Franchise <select value={team} onChange={e=>setTeam(e.target.value)}><option value="all">All franchises</option>{[...franchiseOptions].map(([owner,name])=><option key={owner} value={owner}>{name}</option>)}</select></label>{!data?<p>Loading historical data…</p>:data.error?<p role="alert">{data.error}</p>:<><p>{data.seasons.filter(x=>!x.history.available).length} seasons without roster history · {data.seasons.reduce((n,x)=>n+x.missing,0)} missing team-week records</p>{page==='drafts'?<><h2>Historical draft board</h2><table className="croninTable"><thead><tr><th>Season</th><th>Pick</th><th>Player</th><th>Team</th><th>Observed PTS</th><th>Owned PTS</th><th>Starter PTS</th><th>Owned weeks</th></tr></thead><tbody>{drafts.filter(d=>team==='all'||d.owner===team).sort((a,b)=>b.year.localeCompare(a.year)||a.p.pick_no-b.p.pick_no).map(d=><tr key={d.year+':'+d.p.pick_no}><td>{d.year}</td><td>{d.p.pick_no}</td><td><PlayerLink year={d.year} pid={d.p.player_id} players={players}/></td><td>{d.name}</td><td>{score(d.all.points)}</td><td>{score(d.owned.points)}</td><td>{score(d.owned.starter)}</td><td>{d.owned.weeks} ({d.owned.scored} scored)</td></tr>)}</tbody></table>{scope==='career'&&<><h2>Draft value leaders</h2><p>Compared with other completed seasons at the same overall pick; observed scoring only. No self-comparison.</p>{[true,false].map(best=><div key={String(best)}><h3>{best?'Best observed value':'Lowest observed value'}</h3><table><thead><tr><th>Season / pick</th><th>Player</th><th>Franchise</th><th>Above expected</th><th>Sample</th></tr></thead><tbody>{[...values].sort((a,b)=>(best?-1:1)*(a.value.delta!-b.value.delta!)).slice(0,10).map(d=><tr key={d.year+':'+d.p.pick_no}><td>{d.year} / {d.p.pick_no}</td><td><PlayerLink year={d.year} pid={d.p.player_id} players={players}/></td><td>{d.name}</td><td>{score(d.value.delta)}</td><td>{d.value.n}</td></tr>)}</tbody></table></div>)}<h2>Franchise draft value</h2><table><thead><tr><th>Franchise</th><th>Comparable picks</th><th>Mean above expected</th></tr></thead><tbody>{[...new Set(values.map(d=>d.owner).filter(Boolean))].map(owner=>{const v=values.filter(d=>d.owner===owner);return <tr key={owner}><td>{Object.entries(s.owner_ids||{}).find(([,o])=>o===owner)?s.teams[Object.entries(s.owner_ids||{}).find(([,o])=>o===owner)![0]]:v[0].name}</td><td>{v.length}</td><td>{score(v.reduce((n,d)=>n+d.value.delta!,0)/v.length)}</td></tr>})}</tbody></table><h2>Observed production by draft position</h2><p>Completed regular seasons only; not a full NFL scoring baseline.</p><table><thead><tr><th>Pick</th><th>Sample</th><th>Mean observed points</th></tr></thead><tbody>{[...new Set(drafts.map(d=>d.p.pick_no))].sort((a,b)=>a-b).map(p=>{const x=pickBenchmark(drafts.map(d=>({pick:d.p.pick_no,points:d.all.points,complete:d.complete&&d.all.scored===d.all.weeks&&!d.all.conflicts})),p);return <tr key={p}><td>{p}</td><td>{x.n}</td><td>{score(x.mean)}</td></tr>})}</tbody></table></>}</>:<TradeAnalytics seasons={tradeSeasons} years={tradeYears} team={team} players={players}/>}</>}</section>
}
type DraftLeader = {
  year: string;
  pick: number;
  round: number;
  id: string;
  owner: string;
  name: string;
};
type FullSeasonLeader = DraftLeader & {delta: number; advantage: number; wins: number};
type MatchedWeekLeader = DraftLeader & {
  alternative: number;
  alternativeId: string;
  weeks: number;
  regularWeeks: number;
  compared: number;
  candidates: number;
  pointsPerWeek: number;
  winsPerWeek: number;
};
const draftScoreFormat = new Intl.NumberFormat(undefined,{minimumFractionDigits:2,maximumFractionDigits:6});
const draftScore = (value: number | null) => value === null ? '—' : draftScoreFormat.format(value);

function DraftWhatIf({s,years}:{s:Season;years:string[]}){
  const {data:players,error:playersError}=useData<Record<string,Player>>('players.json');
  const {data:history,error:historyError}=useData<RosterHistoryData>(s.season+'/roster-history.json');
  const [weeks,setWeeks]=useState<Row[][]>();
  const [error,setError]=useState('');
  const [pick,setPick]=useState('');
  const [mode,setMode]=useState<'swap'|'isolated'>('swap');
  const [leaders,setLeaders]=useState<{full:FullSeasonLeader[]; matched:MatchedWeekLeader[]}>();
  const [leaderError,setLeaderError]=useState('');
  const [busy,setBusy]=useState(false);

  useEffect(()=>{
    let active=true;
    const count=Math.min(s.completed_week,regularEnd(s));
    Promise.all(Array.from({length:count},(_,i)=>get<Row[]>(s.season+'/week-'+(i+1)+'.json')))
      .then(rows=>{if(active)setWeeks(rows)})
      .catch(error=>{if(active)setError(String(error))});
    return ()=>{active=false};
  },[s]);

  const buildLeaders = async () => {
    if (!players) return;
    setBusy(true);
    setLeaderError('');
    try {
      const full: FullSeasonLeader[] = [];
      const matched: MatchedWeekLeader[] = [];
      for (const year of years) {
        const season = await get<Season>(year+'/season.json');
        const regularWeeks = regularEnd(season);
        if (season.completed_week < regularWeeks) continue;
        const history = await get<RosterHistoryData>(year+'/roster-history.json');
        if (!history.available) continue;

        const weeks = await Promise.all(Array.from({length:regularWeeks},(_,i)=>get<Row[]>(year+'/week-'+(i+1)+'.json')));
        const positions = seasonPositions(year,players);
        for (const [index,pick] of history.drafts.entries()) {
          // Let the page handle input and paint while calculating historical swaps.
          if (index % 8 === 0) await new Promise(resolve=>setTimeout(resolve,0));
          const owner = season.owner_ids?.[String(pick.roster_id)];
          if (!owner) continue;
          const candidates = history.drafts.filter(q=>q.pick_no>pick.pick_no && q.pick_no<=pick.pick_no+6);
          const comparisons = candidates.map(candidate => summarizeSwap(candidate.pick_no, weeks.map(rows =>
            swapWeekDetailed(season.starter_slots||[], rows, positions,
              {id:pick.player_id,roster:pick.roster_id},
              {id:candidate.player_id,roster:candidate.roster_id},'swap')
          )));
          const ranked = rankDraftAlternatives(comparisons,regularWeeks);
          const selection = {
            year,pick:pick.pick_no,round:pick.round,id:pick.player_id,owner,name:season.teams[String(pick.roster_id)],
          };
          if (ranked.fullSeason) {
            const {delta,advantage,wins} = ranked.fullSeason;
            full.push({...selection,delta:Math.max(0,delta),advantage,wins});
          }
          if (ranked.matchedWeek) {
            const {pick:alternative,weeks,compared,pointsPerWeek,winsPerWeek} = ranked.matchedWeek;
            const candidate = candidates.find(candidate=>candidate.pick_no===alternative)!;
            matched.push({...selection,alternative,alternativeId:candidate.player_id,weeks,regularWeeks,compared,
              candidates:candidates.length,pointsPerWeek,winsPerWeek});
          }
        }
      }
      matched.sort((a,b)=>b.pointsPerWeek-a.pointsPerWeek || b.weeks-a.weeks || a.year.localeCompare(b.year) || a.pick-b.pick);
      setLeaders({full,matched});
    } catch (error) {
      setLeaderError(String(error));
    } finally {
      setBusy(false);
    }
  };

  const picks=history?.drafts||[];
  const original=picks.find(p=>String(p.pick_no)===pick)||picks[0];
  const positions=players?seasonPositions(s.season,players):{};
  const alternatives=original&&weeks&&players?picks.filter(p=>p.pick_no>original.pick_no&&p.pick_no<=original.pick_no+6).map(candidate=>{
    const results=weeks.map(rows=>swapWeekDetailed(s.starter_slots||[],rows,positions,
      {id:original.player_id,roster:original.roster_id},{id:candidate.player_id,roster:candidate.roster_id},mode));
    return {candidate,results,summary:summarizeSwap(candidate.pick_no,results)};
  }):[];
  const loadError=error||historyError||playersError;

  return <section>
    <h1>Draft What If</h1>
    <p>Compare the next six selections. Optimized baseline and alternative use the same observed weeks, when both players are uniquely rostered by their drafting franchises. Other opponents retain their actual scores. Weekly win deltas count exact ties as half wins.</p>
    {loadError?<p role="alert">{loadError}</p>:!weeks||!history||!players?<p>Loading…</p>:!original?<p>No draft records available.</p>:<>
      <div className="whatIfFilters">
        <label>Original selection <select value={String(original.pick_no)} onChange={e=>setPick(e.target.value)}>
          {picks.map(p=><option key={p.pick_no} value={p.pick_no}>{p.pick_no} · {players[p.player_id]?.name||p.player_id} · {s.teams[String(p.roster_id)]}</option>)}
        </select></label>
        <label>Simulation <select value={mode} onChange={e=>setMode(e.target.value as 'swap'|'isolated')}>
          <option value="swap">Two-team swap</option><option value="isolated">Isolated replacement</option>
        </select></label>
      </div>
      <TableScroll label="Draft comparison"><table>
        <thead><tr><th>Alternative</th><th>Matched weeks</th><th>Delta</th><th>Win delta</th><th>Baseline PTS</th><th>Alternative PTS</th></tr></thead>
        <tbody>{alternatives.map(({candidate,results,summary})=><tr key={candidate.pick_no}>
          <td>{candidate.pick_no} · <PlayerLink year={s.season} pid={candidate.player_id} players={players}/></td>
          <td>{summary.weeks}/{weeks.length}</td>
          <td>{draftScore(summary.weeks?summary.delta:null)}</td><td>{summary.weeks?summary.wins:'—'}</td>
          <td>{draftScore(summary.weeks?results.reduce((n,x)=>n+(x?.base??0),0):null)}</td>
          <td>{draftScore(summary.weeks?results.reduce((n,x)=>n+(x?.alternative??0),0):null)}</td>
        </tr>)}</tbody>
      </table></TableScroll>
      {mode==='swap'&&alternatives.map(({candidate,results})=>{
        const replay=replayFullSeason(weeks,regularEnd(s),Object.keys(s.teams),s.divisions,results);
        return <details key={candidate.pick_no}>
          <summary>Pick {candidate.pick_no} · league standings</summary>
          {!replay?<p>Seed changes require every regular-season week to match and all matchup and seeding ties to be resolved.</p>:
            <TableScroll label={`Pick ${candidate.pick_no} standings`}><table>
              <thead><tr><th>Team</th><th>Baseline W–L</th><th>Alternative W–L</th><th>Seed</th><th>PF change</th></tr></thead>
              <tbody>{replay.changed.map(row=>{
                const baseline=replay.baseline.find(b=>b.id===row.id)!;
                return <tr key={row.id}><td>{s.teams[row.id]}</td><td>{baseline.w}–{baseline.l}</td><td>{row.w}–{row.l}</td>
                  <td>{baseline.seed} → {row.seed}{(baseline.seed<=4)!==(row.seed<=4)?' (qualification changed)':''}</td>
                  <td>{draftScore(row.pf-baseline.pf)}</td></tr>;
              })}</tbody>
            </table></TableScroll>}
        </details>;
      })}
    </>}

    <h2>Historical What If leaderboards</h2>
    <button disabled={busy||!players} onClick={buildLeaders}>{busy?'Calculating…':'Calculate historical leaderboards'}</button>
    {leaderError&&<p role="alert">{leaderError}</p>}

    <h3>Full-season leaderboards</h3>
    <p>Every available next-six comparison must cover every week of a completed regular season.</p>
    {leaders&&<><p>{leaders.full.length} fully comparable selections</p>
      {[{title:'Early-round regret',rows:leaders.full.filter(x=>x.round<=3).sort((a,b)=>b.delta-a.delta)},
        {title:'Late-round advantage (round 8+)',rows:leaders.full.filter(x=>x.round>=8).sort((a,b)=>b.advantage-a.advantage)},
        {title:'Largest win gains at best-points alternative',rows:[...leaders.full].sort((a,b)=>b.wins-a.wins)}].map(group=>
        <div key={group.title}><h4>{group.title}</h4><TableScroll label={group.title}><table>
          <thead><tr><th>Season / pick</th><th>Player</th><th>Team</th><th>Regret PTS</th><th>Advantage PTS</th><th>Win delta</th></tr></thead>
          <tbody>{group.rows.slice(0,10).map(x=><tr key={x.year+':'+x.pick}>
            <td>{x.year} / {x.pick}</td><td><PlayerLink year={x.year} pid={x.id} players={players}/></td>
            <td>{x.name}</td><td>{score(x.delta)}</td><td>{score(x.advantage)}</td><td>{x.wins}</td>
          </tr>)}</tbody>
        </table></TableScroll></div>)}
      <h4>Franchise averages</h4><TableScroll label="Franchise averages"><table>
        <thead><tr><th>Franchise</th><th>Comparable picks</th><th>Mean regret</th><th>Mean advantage</th></tr></thead>
        <tbody>{[...new Set(leaders.full.map(x=>x.owner))].map(owner=>{
          const rows=leaders.full.filter(x=>x.owner===owner);
          return <tr key={owner}><td>{rows[0].name}</td><td>{rows.length}</td>
            <td>{score(rows.reduce((n,x)=>n+x.delta,0)/rows.length)}</td>
            <td>{score(rows.reduce((n,x)=>n+x.advantage,0)/rows.length)}</td>
          </tr>;
        })}</tbody>
      </table></TableScroll>
    </>}

    <h3>Matched-week leaderboard</h3>
    <p>Ranks each selection’s best positive two-team swap by points gained per matched week. A comparison can qualify with one week, and alternatives can cover different weeks. The rates describe the observed games.</p>
    {leaders&&(leaders.matched.length===0?<p>No selections gained points in their matched weeks.</p>:<>
      <p>Top {Math.min(10,leaders.matched.length)} of {leaders.matched.length} selections with a positive points gain</p>
      <div className="historicalMatrix" role="region" aria-label="Matched-week rankings" tabIndex={0}><table>
        <thead><tr><th>Season / pick</th><th>Player</th><th>Alternative</th><th>Matched weeks</th><th>Alternatives with data</th><th>PTS gained / week</th><th>Win delta / week</th></tr></thead>
        <tbody>{leaders.matched.slice(0,10).map(row=><tr key={row.year+':'+row.pick}>
          <td>{row.year} / {row.pick}</td><td><PlayerLink year={row.year} pid={row.id} players={players}/></td>
          <td>{row.alternative} · <PlayerLink year={row.year} pid={row.alternativeId} players={players}/></td>
          <td>{row.weeks}/{row.regularWeeks}</td><td>{row.compared}/{row.candidates}</td>
          <td>{draftScore(row.pointsPerWeek)}</td><td>{draftScore(row.winsPerWeek)}</td>
        </tr>)}</tbody>
      </table></div>
    </>)}
  </section>;
}
const morePages=[
 {path:'manager-efficiency',label:'Manager Efficiency'},
 {path:'below-the-cronin',label:'Below the Cronin'},
];

function More({year}:{year:string}){
 return <section><h1>More</h1><ul className="moreLinks">
  {morePages.map(({path,label})=><li key={path}><Link to={'/'+year+'/'+path}>{label}</Link></li>)}
 </ul></section>;
}

function App(){const {data:index,error}=useData<{seasons:string[];live_configured:boolean;nfl_season_type?:string}>('index.json');const location=useLocation();const nav=useNavigate();const parts=location.pathname.split('/').filter(Boolean);const year=parts[0]||index?.seasons[0]||'';const {data:s,error:seasonError}=useData<Season>(year+'/season.json');if(error)return <main role="alert">{error}</main>;if(!index)return <main>Loading league…</main>;if(!s)return <main>{seasonError||'Loading season…'}</main>;const page=parts[1]||'playoffs';const week=Number(parts[2]||s.current_week||1);return <><header className="top"><a className="brand" aria-label="JTL home" href={import.meta.env.BASE_URL}><img src={import.meta.env.BASE_URL+"jtl-logo.png"} alt="" style={{height:44,width:"auto",objectFit:"contain"}}/><span className="brandName">Joe Theismann’s Leg</span></a><select aria-label="Season" value={year} onChange={e=>nav('/'+e.target.value+'/'+(page==='game'?'playoffs':page))}>{index.seasons.map(y=><option key={y}>{y}</option>)}</select></header><nav>{['matchups','standings','playoffs','history','cue-ball','more'].map(p=><Link className={page===p||p==='more'&&morePages.some(item=>item.path===page)||p==='history'&&['teams','players','transactions','records','rivalries','franchises','drafts','trades','draft-what-if'].includes(page)?'active':''} key={p} to={'/'+year+'/'+p}>{p==='cue-ball'?'Behind the Cue Ball':p==='more'?'More':p}</Link>)}</nav><main>{['history','records','rivalries','franchises','teams','players','transactions','drafts','trades','draft-what-if'].includes(page)&&<div className="historySubnav">{['history','records','rivalries','franchises','teams','players','transactions','drafts','trades','draft-what-if'].map(p=><Link key={p} className={page===p?'active':''} to={'/'+year+'/'+p}>{p==='history'?'Overview':p==='draft-what-if'?'Draft What If':p}</Link>)}</div>}{!index.live_configured&&<p className="notice">Live season not configured. Showing available archived data.</p>}{(page==='playoffs'||(page==='game'&&location.state?.fromPlayoffs))&&<Playoffs key={year} s={s} away={page==='game'}/>}{page==='playoffs'?null:page==='home'?<LeagueHome s={s} offseason={year===index.seasons[0]&&index.nfl_season_type==='off'}/>:page==='matchups'?parts[3]?<Detail key={location.pathname} s={s} week={week} id={parts[3]}/>:<Weekly s={s} week={week}/>:page==='game'?<Detail key={location.pathname} s={s} id={parts[2]}/>:page==='standings'?<Standings s={s}/>:page==='teams'?<Teams s={s} id={parts[2]}/>:page==='players'?<PlayerHistory s={s} id={parts[2]}/>:page==='draft-what-if'?<DraftWhatIf key={year} s={s} years={index.seasons}/>:page==='drafts'||page==='trades'?<DraftTradeAnalytics key={year+page} s={s} years={index.seasons} page={page}/>:page==='transactions'?<RosterHistory s={s}/>:page==='more'?<More year={year}/>:page==='below-the-cronin'?<BelowCronin years={index.seasons}/>:page==='manager-efficiency'?<ManagerEfficiency key={year} s={s} years={index.seasons}/>:page==='cue-ball'?<CueBall key={year} s={s} years={index.seasons}/>:['records','rivalries','franchises'].includes(page)?<HistoryAnalytics key={page} page={page}/>:page==='history'?<LeagueHistory years={index.seasons}/>:<p>Page not found.</p>}</main><footer><DeployInfo/></footer></>}
createRoot(document.getElementById('root')!).render(<HashRouter><App/></HashRouter>);
