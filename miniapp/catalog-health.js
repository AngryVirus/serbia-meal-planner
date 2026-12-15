import {day,currentPrice} from './planner.js';
import {stores} from './stores.js';

// Keep freshness separate from the last download result: a failed refresh can
// still leave a usable price list, and a successful download can be too old.
export function sourceHealth(catalog,today=day()){
 return stores.map(store=>{
  const source=catalog.sources?.find(s=>s.alias===store.id);
  const failed=Boolean(catalog.failures?.some(f=>f.source===store.id));
  const rows=(catalog.offers||[]).filter(o=>o.source===store.id);
  const usable=rows.filter(o=>currentPrice(o,today)!==null).length;
  const age=source?(Date.parse(today)-Date.parse(source.date))/86400000:NaN;
  const freshness=!source||!rows.length||!Number.isFinite(age)||age<0?'unavailable':age>2||!usable?'stale':'fresh';
  const indicator=freshness==='fresh'?(age===0?'fresh':'recent'):'unavailable';
  return {...store,indicator,date:source?.date||null,url:source?.url||null,failed,usable,freshness};
 });
}

export function catalogHealth(catalog,now=Date.now()){
 const sources=sourceHealth(catalog,day(new Date(now)));
 const age=now-Date.parse(catalog.fetchedAt);
 const problems=[];
 if(!Number.isFinite(age)||age< -5*60*1000)problems.push('invalid_fetch_time');
 else if(age>36*3600*1000)problems.push('refresh_overdue');
 for(const s of sources){
  if(s.freshness!=='fresh')problems.push(`${s.id}:${s.freshness}`);
  if(s.failed)problems.push(`${s.id}:refresh_failed`);
 }
 return {ok:!problems.length,problems,sources};
}
