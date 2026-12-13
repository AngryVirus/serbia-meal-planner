import {currentPrice,day,demands,normalizeProfile} from './planner.js';

// Strict comparison: no other-store estimates, one format per chain, whole
// packs (or exact loose weight), and the same demand for every alternative.
// Cheapest shelf only; travel costs and availability are not in the price lists.
export function compareBasket(totals,profile,catalog,today=day()){
 const p=normalizeProfile(profile),formats=new Map();
 for(const o of catalog.offers||[]){
  const price=currentPrice(o,today);
  if(!p.stores.includes(o.source)||price===null||!Number.isFinite(o.amount)||o.amount<=0)continue;
  const id=JSON.stringify([o.source,o.format||'']);
  if(!formats.has(id))formats.set(id,{source:o.source,format:o.format||'',offers:[]});
  formats.get(id).offers.push({...o,price});
 }
 const needs=Object.entries(totals).map(([key,required])=>({key,need:p.pantry[key]?0:Math.max(0,required-(p.leftovers[key]||0))})).filter(l=>l.need>0);
 const quote=selected=>{
  const rows=selected.flatMap(s=>s.offers);
  const lines=needs.map(({key,need})=>{
   let best=null;
   for(const offer of rows){
    if(offer.ingredient!==key)continue;
    const packs=offer.loose?need/offer.amount:Math.ceil(need/offer.amount);
    const cost=offer.loose?Math.ceil(need*offer.price/offer.amount):packs*offer.price;
    if(!best||cost<best.cost||(cost===best.cost&&packs*offer.amount<best.packs*best.offer.amount))best={offer,packs,cost};
   }
   return {key,need,...(best||{offer:null,packs:null,cost:null})};
  });
  const missing=lines.filter(l=>l.cost===null).length;
  return {stores:selected.map(s=>({source:s.source,format:s.format})),lines,missing,complete:missing===0,total:lines.reduce((n,l)=>n+(l.cost||0),0)};
 };
 const rank=(a,b)=>a.missing-b.missing||a.total-b.total;
 const single=p.stores.map(source=>{
  const candidates=[...formats.values()].filter(s=>s.source===source).map(s=>quote([s]));
  return candidates.sort(rank)[0]||quote([{source,format:'',offers:[]}]);
 }).sort(rank);
 const pairs=[];
 for(let i=0;i<p.stores.length;i++)for(let j=i+1;j<p.stores.length;j++){
  const a=[...formats.values()].filter(s=>s.source===p.stores[i]);
  const b=[...formats.values()].filter(s=>s.source===p.stores[j]);
  for(const x of a)for(const y of b)pairs.push(quote([x,y]));
 }
 const bestSingle=single.find(q=>q.complete)||null;
 const bestPair=pairs.filter(q=>q.complete).sort(rank)[0]||null;
 // Never call the known part of an incomplete basket a saving.
 const savings=bestSingle&&bestPair?Math.max(0,bestSingle.total-bestPair.total):null;
 return {single,bestSingle,bestPair,savings,needs:needs.length};
}

export function compareStores(plan,profile,catalog,today=day()){
 return compareBasket(demands(plan,normalizeProfile(profile)),profile,catalog,today);
}
