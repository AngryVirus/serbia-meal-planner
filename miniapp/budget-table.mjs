// The budget the first screen suggests for each household. The build measures it
// (see build.mjs) with the same planner the app uses, on the day's prices, so the
// phone only reads the numbers and never builds a menu to find them.
import {day,generatePlan,mealOrder,normalizeProfile,portions,pricePlan} from './planner.js';
import {defaults} from './recipes.js';
// Households measured: adults 1–4 with 0–2 children for a week, and adults 1–4 alone
// for three and five days.
export const households=days=>[1,2,3,4].flatMap(adults=>(days===7?[0,1,2]:[0]).map(children=>[adults,children]));
const seeds=[1,2,3,4,5,6,7,8];
// The week's cost on the middle shelf over eight menus: the 75th percentile, so three
// weeks in four stay within it. Menus differ by up to 15 % from one to the next, which
// is why four were too few. Null when too few menus could be priced.
function measure(p,catalog,today){
 const costs=[];
 for(const seed of seeds){
  try{const q=pricePlan(generatePlan(p,catalog,seed,today),p,catalog,today);if(q.base.missing===0)costs.push(q.base.total);}catch{}
 }
 if(costs.length<6)return null;
 costs.sort((a,b)=>a-b);
 return costs[Math.ceil(costs.length*0.75)-1];
}
// Menus built at a budget come out a few per cent dearer than the same weeks built without
// one, so each budget gets this much on top (checked on weeks the build did not use).
const HEADROOM=1.05;
// The budget for each household, rounded up to 500 RSD. `snacks` is how much one or two
// snacks a day raise the two adults' week, as a factor on the same week without them.
export function budgetTable(catalog,today=day(),{days=[7,5,3],households:grid,snacks:withSnacks=true}={}){
 const rows={};
 let base=null;
 for(const d of days){
  rows[d]=[];
  for(const [adults,children] of grid??households(d)){
   const p=normalizeProfile({...defaults,adults,children,days:d,quality:'auto',budget:100000}),cost=measure(p,catalog,today);
   if(cost==null)continue;
   rows[d].push({portions:portions(p),budget:Math.ceil(cost*HEADROOM/100/500)*500});
   if(d===7&&adults===2&&children===0)base=cost;
  }
 }
 const snacks={};
 if(withSnacks&&base){
  for(const [count,meals] of [[1,['breakfast','snack1','lunch','dinner']],[2,mealOrder]]){
   const cost=measure(normalizeProfile({...defaults,adults:2,children:0,days:7,meals,quality:'auto',budget:100000}),catalog,today);
   if(cost!=null)snacks[count]=Math.round(cost/base*100)/100;
  }
 }
 return {date:today,rows,snacks};
}
