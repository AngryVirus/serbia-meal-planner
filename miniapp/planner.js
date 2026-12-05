import {stores} from './stores.js';
import {ingredients,recipes,recipeById,defaults,cookingMethods,dishKind,mealType,mealOrder} from './recipes.js';
export {dishKind,mealType,mealOrder};
import {recipeKcal,recipeProtein} from './nutrition.js';
export const money=cents=>new Intl.NumberFormat('ru-RU',{maximumFractionDigits:2}).format(cents/100)+' RSD';
// A difference is worth a word (red, a warning, «дороже») only from 30 RSD, or from
// 1 % of the sum when that is more: a few dinars are not a reason to alarm anyone.
export const noticeAt=base=>Math.max(3000,Math.round(Math.abs(base)*0.01));
export const notable=(diff,base)=>Math.abs(diff)>=noticeAt(base);
// Over the budget by more than that margin (totals and budget in para, as in pricePlan).
export const overLimit=(total,budget)=>total-budget>=noticeAt(budget);
export function day(now=new Date()) {return new Intl.DateTimeFormat('en-CA',{timeZone:'Europe/Belgrade',year:'numeric',month:'2-digit',day:'2-digit'}).format(now);}
export function currentPrice(o,today=day()) {
 const age=(Date.parse(today)-Date.parse(o.date))/86400000;
 if(!Number.isFinite(age)||age<0||age>2||!Number.isSafeInteger(o.regular)||o.regular<=0)return null;
 return Number.isSafeInteger(o.discount)&&o.discount>0&&o.discount<o.regular&&o.begin&&o.end&&o.begin<=today&&today<=o.end?o.discount:o.regular;
}
export function normalizeProfile(input={}){
 const p={...defaults,...input};
 const int=(v,a,b,d)=>Number.isFinite(Number(v))?Math.min(b,Math.max(a,Math.round(Number(v)))):d;
 p.adults=int(p.adults,1,6,2);p.children=int(p.children,0,6,0);p.days=int(p.days,1,7,7);p.budget=int(p.budget,500,100000,7000);p.budgetAuto=Object.hasOwn(input??{},'budgetAuto')?input.budgetAuto===true:!Object.hasOwn(input??{},'budget');p.maxMinutes=int(p.maxMinutes,15,60,45);
 p.diet=['any','vegetarian','vegan'].includes(p.diet)?p.diet:'any';
 p.allergens=Array.isArray(p.allergens)?p.allergens.filter(x=>['gluten','milk','egg','nuts','soy','fish'].includes(x)):[];
 p.excluded=Array.isArray(p.excluded)?[...new Set(p.excluded.filter(k=>Object.hasOwn(ingredients,k)))]:[];
 p.stores=Array.isArray(p.stores)?p.stores.filter(x=>stores.some(s=>s.id===x)):defaults.stores;
 p.meals=Array.isArray(p.meals)?mealOrder.filter(x=>p.meals.includes(x)):defaults.meals;
 p.methods=Array.isArray(p.methods)?Object.keys(cookingMethods).filter(k=>p.methods.includes(k)):Object.keys(cookingMethods);
  p.quality=['cheap','middle','better'].includes(p.quality)?p.quality:'auto';
 p.store=p.stores.includes(p.store)?p.store:'auto';
 // "twice": lunch and dinner are cooked for two days, the second day eats what is left.
 p.cooking=p.cooking==='twice'?'twice':'daily';
 const ids=v=>Array.isArray(v)?[...new Set(v.filter(id=>recipeById[id]))]:[];
 p.likes=ids(p.likes);p.dislikes=ids(p.dislikes).filter(id=>!p.likes.includes(id));
 p.pantry=Object.fromEntries(Object.entries(p.pantry||{}).filter(([k,v])=>ingredients[k]&&Number.isFinite(+v)&&+v>0).map(([k,v])=>[k,Math.min(100000,+v)]));
 // Dishes of the last menus, newest first: they come back less often.
 p.recent=Array.isArray(p.recent)?p.recent.slice(0,8).map(w=>Array.isArray(w)?[...new Set(w.filter(id=>recipeById[id]))]:[]):[];
 // Left from last week's packs, by amount: only that much is not bought again.
 p.leftovers=Object.fromEntries(Object.entries(p.leftovers&&typeof p.leftovers==='object'?p.leftovers:{}).filter(([k,v])=>ingredients[k]&&!p.pantry[k]&&Number.isFinite(+v)&&+v>0).map(([k,v])=>[k,Math.min(100000,Math.round(+v))]));
 return p;
}
// Not liking fish means no tuna either: it is fish too.
export function allowed(r,p){
 // Snacks skip the cooking-method and time limits: they are an apple or a yogurt.
 return (r.meal==='snack'||r.methods.every(m=>(p.methods||defaults.methods).includes(m))&&r.minutes<=p.maxMinutes)&&Object.keys(r.items).every(k=>{
  const i=ingredients[k],ex=p.excluded||[];return !ex.includes(k)&&!(k==='tuna'&&ex.includes('fish'))&&!i.allergens?.some(a=>p.allergens.includes(a))&&(p.diet==='any'||!i.animal)&&(p.diet!=='vegan'||(!i.vegetarian&&!i.allergens?.some(a=>['milk','egg'].includes(a))));
 });
}
export const portions=p=>p.adults+p.children*0.65;
// The budget the first screen suggests for a household, read off the table the build
// measured (budget-table.mjs): by portions (adults + 0.65 per child), along the straight
// line between the two measured households around it, and through the two nearest
// beyond them. Days come from the nearest measured number of days. Only the middle food
// level is measured, so the other levels get no suggestion.
export function recommendedBudget(profile,budgets){
 const p=normalizeProfile(profile);
 if(!['auto','middle'].includes(p.quality)||!budgets?.rows)return null;
 const measured=Object.keys(budgets.rows).map(Number).filter(d=>budgets.rows[d]?.length);
 if(!measured.length)return null;
 const days=measured.reduce((a,b)=>Math.abs(b-p.days)<Math.abs(a-p.days)?b:a),rows=[...budgets.rows[days]].sort((a,b)=>a.portions-b.portions),x=portions(p);
 let rsd=rows[0].budget*x/rows[0].portions;
 if(rows.length>1){
  let i=rows.findIndex(r=>r.portions>=x);if(i===-1)i=rows.length-1;if(i===0)i=1;
  const a=rows[i-1],b=rows[i];
  rsd=b.portions>a.portions?a.budget+(x-a.portions)*(b.budget-a.budget)/(b.portions-a.portions):a.budget;
 }
 // Snacks: the table holds the week without them; one or two a day add the share the build measured.
 const snacks=p.meals.filter(m=>mealType(m)==='snack').length;
 return Math.min(100000,Math.max(500,Math.ceil(rsd*p.days/days*(budgets.snacks?.[snacks]??1)/500)*500));
}
// The same demand counted only for days from..to (0-based, inclusive).
export function demandsFor(plan,p,from,to){return demands(plan.filter(s=>s.day>=from&&s.day<=to),p);}
export function demands(plan,p){
 const totals={};
 for(const slot of plan)for(const id of [slot.recipe,slot.side]){const r=recipeById[id];if(!r)continue;for(const [k,v] of Object.entries(r.items))totals[k]=(totals[k]||0)+Math.ceil(v*portions(p));}
 return Object.fromEntries(Object.entries(totals).map(([k,v])=>[k,Math.ceil(v)]));
}
// Food that keeps only a few days in the fridge.
export const perishable=new Set(['sausage','chicken','beef','pork','mince','fish','cevapi','pljeskavica','grillSausage','milk','yogurt','sourCream','egg','spinach','mushroom','tomato','cucumber','zucchini','banana','pear','kiwi','grapes','eggplant']);
// What is left of bought packs and keeps for another week: dry goods, roots,
// cheese, butter, eggs, unopened cans. Fresh produce, bread and meat are not offered.
export function leftoverItems(quote){
 const keeps=k=>(!perishable.has(k)||k==='egg')&&!['bread','pepper','salt'].includes(k);
 return quote.lines.filter(l=>l.offer&&!l.offer.loose&&l.leftover>0&&keeps(l.key)&&(ingredients[l.key].unit==='шт.'?l.leftover>=2:l.leftover>=100)).map(l=>({key:l.key,amount:l.key==='tuna'?Math.floor(l.leftover/l.offer.amount)*l.offer.amount:ingredients[l.key].unit==='шт.'?Math.floor(l.leftover):Math.floor(l.leftover/10)*10})).filter(i=>i.amount>0).sort((a,b)=>ingredients[a.key].name.localeCompare(ingredients[b.key].name,'ru'));
}
// Meat, fish and fresh dairy for the second half of the week are best bought mid-week.
export const buyTwice=new Set(['chicken','beef','pork','mince','fish','cevapi','pljeskavica','grillSausage','milk','yogurt','sourCream','spinach','mushroom']);
// What one person sensibly eats of a product in a week; more makes the menu revolve around it.
const weeklyLimit={egg:9,cucumber:1200,tomato:1500,cheese:700};
export function createPricer(catalog,p,today=day()){
 // Offers in the person's shops, and in every shop. The open price lists are
 // incomplete (Lidl lists only a few hundred products), so a product missing
 // from the person's shops is priced from the others and marked as an estimate:
 // carrots are in every Lidl even when its list leaves them out.
 const mine={},any={};
 for(const o of catalog.offers||[]){const price=currentPrice(o,today);if(price===null||!ingredients[o.ingredient]||!Number.isFinite(o.amount)||o.amount<=0)continue;
  const x={...o,price,storeKey:o.source+'|'+o.format};(any[o.ingredient]||=[]).push(x);if(p.stores.includes(o.source))(mine[o.ingredient]||=[]).push(x);
 }
 const cache=new Map();
 // Which shelf to buy from. "cheap": the cheapest that fits. "middle": skips the
 // cheapest ~30 % and the dearest ~20 % of offers by price per kg (or piece).
 // "better": the upper half without the very dearest. With "auto" the middle
 // shelf is used, and the cheap one when the money is short (see tierFor).
 const tier=p.tier||(p.quality==='auto'?'middle':p.quality),bands={cheap:[0,1],middle:[0.3,0.8],better:[0.5,0.9]}[tier];
 const unit=o=>o.price/o.amount;
 // The band is cut once per product, over all the person's shops together, so every
 // shop is judged by the same price range. Cut shop by shop, one shop could come out
 // cheaper than the best mix of them.
 const cutBand=list=>{
  if(list.length<3||tier==='cheap')return null;
  const sorted=list.map(unit).sort((a,b)=>a-b),at=q=>sorted[Math.min(sorted.length-1,Math.floor(q*(sorted.length-1)))];
  return {lo:at(bands[0]),hi:at(bands[1])};
 };
 const bandOf=new Map();
 const band=key=>{if(!bandOf.has(key))bandOf.set(key,cutBand(mine[key]||[]));return bandOf.get(key);};
 const onShelf=(o,key)=>{const s=band(key);return !s||(unit(o)>=s.lo&&unit(o)<=s.hi);};
 // Where a line is bought: the chosen shop's own price (if it is on the shelf); a shop
 // without the product takes it from the person's other shops; a product in none of
 // them comes from any catalog shop. The last two are estimates.
 function candidates(key,shop){
  const all=mine[key]||[];
  if(!shop){const own=all.filter(o=>onShelf(o,key));if(own.length)return {list:own,estimate:false};}
  else{
   const here=all.filter(o=>o.source===shop);
   if(here.length){const onThe=here.filter(o=>onShelf(o,key));return {list:onThe.length?onThe:here,estimate:false};}
   const others=all.filter(o=>onShelf(o,key));if(others.length)return {list:others,estimate:true};
  }
  const every=any[key]||[],s=cutBand(every),onEvery=s?every.filter(o=>unit(o)>=s.lo&&unit(o)<=s.hi):[];
  return {list:onEvery.length?onEvery:every,estimate:true};
 }
 // shop: one store id (the person shops only there), or null for the best mix of their shops.
 function line(key,required,shop=null){
  const have=(p.pantry[key]||0)>0,left=have?0:Math.min(required,p.leftovers?.[key]||0),need=have?0:required-left;
  if(!need)return {key,required,need:0,cost:0,pantry:required,leftover:0,offer:null};
  const ck=[key,need,shop,tier].join('|');let picked=cache.get(ck);
  if(picked===undefined){
   picked=null;
   const {list,estimate}=candidates(key,shop);
   // Fresh food left over goes off, so a pack that leaves a lot behind counts as
   // dearer than it is: 30 eggs for a recipe that needs 12 lose to two tens.
   const waste=perishable.has(key)?0.8:0.15;
   for(const o of list){const packs=o.loose?need/o.amount:Math.ceil(need/o.amount),cost=o.loose?Math.ceil(need*o.price/o.amount):packs*o.price,leftover=o.loose?0:packs*o.amount-need,rank=cost+waste*leftover*o.price/o.amount;
    if(!picked||rank<picked.rank||(rank===picked.rank&&packs*o.amount<picked.packs*picked.offer.amount))picked={offer:o,packs,cost,leftover,rank,estimate};
   }
   cache.set(ck,picked);
  }
  return {key,required,need,pantry:have?required:left,...(picked||{cost:null,offer:null,packs:null,leftover:0})};
 }
 function basket(totals,shop=null){const lines=Object.entries(totals).map(([k,n])=>line(k,n,shop));return {lines,total:lines.reduce((s,l)=>s+(l.cost||0),0),missing:lines.filter(l=>l.need&&l.cost===null).length,estimated:lines.filter(l=>l.need&&l.estimate).length,store:shop};}
 return (totals,shop=p.store&&p.store!=='auto'?p.store:null)=>basket(totals,shop);
}
// The cheapest way to buy a list: the best mix of the person's shops, or the whole list
// in one of them when that costs less. «Где дешевле» is this basket, so no single shop
// can show less money than it does.
export function cheapestBasket(pricer,totals,p){
 return [pricer(totals,null),...p.stores.map(s=>pricer(totals,s))].reduce((best,b)=>b.missing<best.missing||(b.missing===best.missing&&b.total<best.total)?b:best);
}
// With "auto" the middle shelf is used while the week fits the budget; when it
// does not, the cheapest products are taken so the menu itself need not shrink.
// How filling a plan is: meat or fish at lunch and dinner (for omnivores) and
// grams of protein missing from each meal's target.
const meatKeys=['chicken','mince','pork','beef','cevapi','pljeskavica','grillSausage','bacon','fish','tuna'];
export function fullness(plan,p){
 let f=0;for(const s of plan){const r=recipeById[s.recipe];if(!r)continue;const type=mealType(s.meal);if(type==='snack')continue;
  if(p.diet==='any'&&type==='main'&&meatKeys.some(k=>r.items[k]))f+=1;
  f-=Math.max(0,(s.meal==='breakfast'?18:28)-recipeProtein(r)-(s.side?recipeProtein(recipeById[s.side]):0))/15;}
 return f;
}
// Shelves from the one asked for down to the cheapest. "auto" starts at the middle one.
const shelves=['better','middle','cheap'],shelfOrder=p=>shelves.slice(shelves.indexOf(p.quality==='auto'?'middle':p.quality));
const fitsShelf=(plan,p,catalog,t,today)=>{const b=cheapestBasket(createPricer(catalog,{...p,tier:t},today),demands(plan,p),p);return b.missing===0&&!overLimit(b.total,p.budget*100);};
// The shelf a plan is priced on: the one asked for while the week fits the
// budget there, otherwise the next cheaper one.
export function tierFor(plan,profile,catalog,today=day()){
 const p=normalizeProfile(profile),order=shelfOrder(p);
 for(const t of order.slice(0,-1))if(fitsShelf(plan,p,catalog,t,today))return t;
 return order.at(-1);
}
// The menu is built on the best mix of the person's shops. In the shopping list
// they may pick one of those shops: the list is then priced there, and `base`
// keeps the mixed price so dearer lines and the extra cost can be shown.
export function pricePlan(plan,profile,catalog,today=day(),store=undefined){
 const p=normalizeProfile(profile),tier=tierFor(plan,p,catalog,today),pricer=createPricer(catalog,{...p,tier},today),totals=demands(plan,p);
 // «Где дешевле»: the cheapest way to buy the list (the best mix, or one shop when that costs less).
 // A shop picked in the shopping list shows its own prices; `base` keeps the cheapest for comparison.
 const cheapest=cheapestBasket(pricer,totals,p),shop=store===undefined?(p.store==='auto'?null:p.store):store,basket=shop?pricer(totals,shop):{...cheapest,store:null};
 return {...basket,base:cheapest,tier,complete:basket.missing===0,withinBudget:basket.missing===0&&!overLimit(basket.total,p.budget*100)};
}
export function mealAvailability(profile){
 const p=normalizeProfile(profile),pool=recipes.filter(r=>allowed(r,p));
 const counts=Object.fromEntries(p.meals.map(meal=>[meal,pool.filter(r=>r.meal===mealType(meal)).length]));
 return {counts,missing:p.meals.filter(meal=>!counts[meal])};
}
export function generatePlan(profile,catalog,seed=0,today=day()){
 const p=normalizeProfile(profile);
 // Build the week on the shelf asked for ("auto": the middle one). When it does
 // not fit the budget, or leaves omnivores without meat on several days, build
 // it again a shelf cheaper: a full plate matters more than the shelf. The
 // menu and shopping list then say which shelf was used and why.
 if(!p.tier&&p.stores.length&&p.methods.length&&p.meals.length){
  const meatless=plan=>p.diet==='any'?plan.filter(s=>mealType(s.meal)==='main'&&!meatKeys.some(k=>recipeById[s.recipe].items[k])).length:0;
  const built=[];
  for(const t of shelfOrder(p)){const plan=generatePlan({...p,tier:t},catalog,seed,today),fits=fitsShelf(plan,p,catalog,t,today);built.push({plan,fits});if(fits&&meatless(plan)<=2)return plan;}
  const last=built.at(-1).plan,ok=built.find(x=>x.fits&&fullness(x.plan,p)>=fullness(last,p)-1);
  return (ok||built.at(-1)).plan;
 }
 if(!p.stores.length)throw Error('Выберите хотя бы один магазин.');
 if(!p.methods.length)throw Error('Выберите хотя бы один способ приготовления.');
 if(!p.meals.length)throw Error('Выберите хотя бы один приём пищи.');
 const pool=recipes.filter(r=>allowed(r,p)),pricer=createPricer(catalog,{...p,store:'auto'},today);
 const missing=mealAvailability(p).missing;if(missing.length){const names={breakfast:'завтрака',lunch:'обеда',dinner:'ужина'};const error=Error('Пока мало рецептов для '+missing.map(m=>names[m]).join(', ')+'. Проверьте способы готовки, время и питание.');error.code='recipe_coverage';throw error;}
 // Taste: liked dishes and their main products come first, disliked dishes last.
 const mainKeys=r=>Object.entries(r.items).filter(([k])=>!['salt','oil','onion'].includes(k)).sort((a,b)=>b[1]-a[1]).slice(0,2).map(e=>e[0]);
 const likedKeys=new Set(p.likes.flatMap(id=>mainKeys(recipeById[id]))),dislikedKeys=new Set(p.dislikes.flatMap(id=>mainKeys(recipeById[id])).filter(k=>!likedKeys.has(k)));
 // Products at home come first: dishes built on them are preferred, so they get
 // used up. With nothing at home every dish is bought in full, as usual.
 const home=new Set([...Object.keys(p.pantry),...Object.keys(p.leftovers||{})]),basics=['salt','oil','onion'];
 const fromHome=r=>home.size?mainKeys(r).filter(k=>home.has(k)).length*6000+Object.keys(r.items).filter(k=>home.has(k)&&!basics.includes(k)).length*2000:0;
 // Last weeks' dishes step back: last week's most, a month ago no longer.
 const lately={};p.recent.forEach((w,i)=>{for(const id of w)lately[id]=Math.max(lately[id]||0,[30000,24000,18000,13000,9000,6000,4000,2000][i]);});
 // Meat dishes step back half as much: there are fewer of them, and a meal without meat is worse than a repeat.
 const meatish=r=>['chicken','mince','pork','beef','cevapi','pljeskavica','grillSausage','bacon','fish','tuna','sausage'].some(k=>r.items[k]);
 // Liked dishes come back sooner: the penalty for a recent menu is lower for them.
 const taste=r=>(lately[r.id]||0)*(p.diet==='any'&&meatish(r)?0.45:1)*(p.likes.includes(r.id)?0.4:1)-fromHome(r)+(p.likes.includes(r.id)?-30000:0)+(p.dislikes.includes(r.id)?3e7:0)+mainKeys(r).reduce((s,k)=>s+(likedKeys.has(k)?-8000:0)+(dislikedKeys.has(k)?8000:0),0);
 // Balanced, not merely cheapest: spend toward the budget, keep protein in main
 // meals, sensible portions and different main products from meal to meal.
 const meats=['chicken','mince','pork','beef','cevapi','pljeskavica','grillSausage','bacon','fish','tuna'],budget=p.budget*100,slots=p.days*p.meals.length,protein=['chicken','egg','cheese','beans','lentils','sausage','mince','pork','beef','cevapi','pljeskavica','grillSausage','bacon','fish','tuna'];
 const quality=(r,meal,plan,d)=>{let q=0;const k=recipeKcal(r),main=mealType(meal)==='main',keys=mainKeys(r);
  if(mealType(meal)==='snack')return Math.max(0,120-k,k-350)*40+(plan.some(s=>s.day===d&&s.recipe===r.id)?50000:0);
  if(main&&!protein.some(x=>r.items[x]))q+=15000;
  if(main&&p.diet==='any'&&meats.some(x=>r.items[x]))q-=6000;
  // Satiety: a meal short of protein leaves people hungry an hour later.
  // Aim for about 18 g at breakfast and 28-30 g at lunch and dinner.
  q+=Math.max(0,(meal==='breakfast'?18:meal==='lunch'?30:28)-recipeProtein(r))*900;
  // Omnivores expect meat or fish most days: lunch or dinner without it costs
  // extra, and a day that reaches dinner with no meat at all costs a lot more.
  if(p.diet==='any'&&main&&!meats.some(x=>r.items[x])){const meatToday=plan.some(s=>s.day===d&&mealType(s.meal)==='main'&&meats.some(x=>recipeById[s.recipe].items[x]));q+=meatToday?1500:9000;if(meal==='dinner'&&!meatToday)q+=20000;}
  // A sandwich with ham or a omelette with sausage now and then: omnivores expect it.
  if(p.diet==='any'&&meal==='breakfast'&&[...meats,'sausage'].some(x=>r.items[x]))q-=7000;
  // Not chicken every day: each kind of meat or fish is welcome two or three
  // times a week, after that another kind is preferred.
  // Cooking for two days: today's lunch and dinner both come back tomorrow, so count them twice.
  const twice=p.cooking==='twice'&&main&&d%2===0&&d+1<p.days;
  for(const x of [...meats,'sausage'])if(r.items[x]){const n=plan.filter(s=>recipeById[s.recipe].items[x]).length+(twice?plan.filter(s=>s.day===d&&mealType(s.meal)==='main'&&recipeById[s.recipe].items[x]).length+1:0);if(n>=3)q+=(n-2)*12000;}
  if(!main&&(r.items.egg||r.items.cheese||r.items.yogurt||r.items.milk))q-=2500;
  // Usual split for adults: breakfast ~25 %, lunch ~35-40 % (the main meal of the
  // day in Serbia), dinner ~25-30 % and lighter. About 2 000 kcal a day.
  const [lo,hi]=meal==='breakfast'?[450,750]:meal==='lunch'?[650,1000]:[600,900];q+=Math.max(0,lo-k,k-hi)*40;
  // The whole day stays near a normal intake: past 2 500 kcal costs extra.
  // With cooking for two days, yesterday's lunch and dinner are already known for today.
  {const ahead=p.cooking==='twice'&&d%2===1?plan.filter(s=>s.day===d-1&&mealType(s.meal)==='main'&&!plan.some(x=>x.day===d&&x.meal===s.meal)):[];
   const day=[...plan.filter(s=>s.day===d),...ahead].reduce((n,s)=>n+recipeKcal(recipeById[s.recipe])+(s.side?recipeKcal(recipeById[s.side]):0),0)+k;q+=Math.max(0,day-2500)*150;}
  const kind=dishKind(r);
  if(main&&kind==='salad')q+=25000;
  if(main&&kind==='soup'&&meal==='dinner')q+=8000;
  if(kind!=='dish'&&plan.some(s=>s.day===d&&[s.recipe,s.side].some(id=>id&&dishKind(recipeById[id])===kind)))q+=30000;
  const today=plan.filter(s=>s.day===d).flatMap(s=>mainKeys(recipeById[s.recipe]));q+=keys.filter(x=>today.includes(x)).length*9000;
  const prev=plan.find(s=>s.day===d-1&&s.meal===meal);if(prev&&mainKeys(recipeById[prev.recipe]).some(x=>keys.includes(x)))q+=6000;
  return q;};
 // Light dishes (a 90 kcal salad, a thin soup) are not a meal on their own: leave
 // them out while enough fuller dishes remain for the chosen diet and exclusions.
 const filling={};
 for(const [type,floors] of [['breakfast',[330,250,0]],['main',[450,350,0]],['snack',[0]]]){const all=pool.filter(r=>r.meal===type&&!r.side);for(const f of floors){filling[type]=all.filter(r=>recipeKcal(r)>=f);if(filling[type].length>=Math.min(all.length,p.days*2))break;}}
 // Variety needs enough different dishes that can actually be bought in the
 // chosen shops. Each dish may appear at most twice a week (a snack three
 // times, any dish three times when the choice is small), so too small a choice is reported instead of a monotonous menu.
 // With a small choice a dish may come back three times (cook once, eat twice).
 const caps={breakfast:2,main:2,snack:3},cap=meal=>caps[mealType(meal)];
 for(const type of ['breakfast','main']){
  const slotsOfType=p.days*p.meals.filter(m=>mealType(m)===type).length;if(!slotsOfType)continue;
  const have=filling[type].filter(r=>pricer(Object.fromEntries(Object.entries(r.items).map(([k,v])=>[k,Math.ceil(v*portions(p))]))).missing===0).length;
  if(have<Math.ceil(slotsOfType/2))caps[type]=3;
  const need=Math.ceil(slotsOfType/3);
  // Too small a choice is not a dead end: the menu is still built, a dish just
  // comes back more often, and the menu page says how to get more variety.
  if(have<need){if(!have){const error=Error(`С такими настройками не подходит ни одного ${type==='main'?'обеда или ужина':'завтрака'}: в прайсах выбранных магазинов нет нужных продуктов или блюда не проходят по времени и способу готовки. Разрешите больше времени на готовку, другие способы приготовления или добавьте магазины.`);error.code='recipe_coverage';throw error;}caps[type]=Math.ceil(slotsOfType/have)+1;}
 }
 const sides={breakfast:pool.filter(r=>r.meal==='breakfast'&&r.side),main:pool.filter(r=>r.meal==='main'&&r.side)};
 let best=null;
 for(let attempt=0;attempt<6;attempt++){
  let plan=[],uses={},totals={};
  let qualitySum=0;
  for(let d=0;d<p.days;d++)for(const meal of p.meals){
   // Cooking for two days: yesterday's lunch or dinner comes back, nothing new to cook.
   const cooked=p.cooking==='twice'&&mealType(meal)==='main'&&d%2===1&&plan.find(s=>s.day===d-1&&s.meal===meal);
   if(cooked){const slot={day:d,meal,recipe:cooked.recipe,leftover:true};if(cooked.side)slot.side=cooked.side;
    for(const id of [cooked.recipe,cooked.side])if(id){uses[id]=(uses[id]||0)+1;for(const [k,v] of Object.entries(recipeById[id].items))totals[k]=(totals[k]||0)+Math.ceil(v*portions(p));}
    plan.push(slot);continue;}
   const at=d*p.meals.length+p.meals.indexOf(meal),pace=budget*0.85*(at+1)/slots;
   const all=filling[mealType(meal)],today=id=>plan.some(s=>s.day===d&&(s.recipe===id||s.side===id));
   // Never the same dish twice a day, and no more than `cap` times a week.
   let candidates=all.filter(r=>!today(r.id)&&(uses[r.id]||0)<cap(meal));
   if(!candidates.length)candidates=all.filter(r=>!today(r.id));
   if(!candidates.length)candidates=all;
   let choice=null;
   for(const r of candidates){
    const next={...totals};for(const [k,v] of Object.entries(r.items))next[k]=(next[k]||0)+Math.ceil(v*portions(p));
    const quote=pricer(Object.fromEntries(Object.entries(next).map(([k,v])=>[k,Math.ceil(v)])));
    const hash=[...r.id].reduce((h,c)=>(h*31+c.charCodeAt(0))>>>0,(seed+1)*17+attempt*239+d*97+meal.length);
    const repeat=(uses[r.id]||0)*(attempt<3?25000:9000);
    const sameDay=plan.some(s=>s.day===d&&s.recipe===r.id)?80000:0;
    const qual=quality(r,meal,plan,d);
    const over=Object.entries(weeklyLimit).reduce((n,[k,lim])=>r.items[k]&&next[k]>lim*portions(p)*p.days/7?n+1:n,0)*90000;
    const score=over+quote.missing*1e8+Math.max(0,quote.total-pace)*3+quote.total*0.15+repeat+sameDay+taste(r)+qual+(hash%22000);
    if(!choice||score<choice.score)choice={r,next,score,qual,missing:quote.missing,total:quote.total};
   }
   // A snack is the first thing to go when the money runs short.
   if(mealType(meal)==='snack'&&choice.total>budget*Math.min(1,(at+1.5)/slots))continue;
   totals=choice.next;qualitySum+=choice.qual;uses[choice.r.id]=(uses[choice.r.id]||0)+1;
   const slot={day:d,meal,recipe:choice.r.id};
   // An extra next to the main dish: soup at lunch, salad at dinner, a small
   // sandwich with a light breakfast. Skipped when the budget is already tight.
   const ahead=p.cooking==='twice'&&d%2===1?plan.filter(s=>s.day===d-1&&mealType(s.meal)==='main'&&!plan.some(x=>x.day===d&&x.meal===s.meal)):[];
   const mainKind=dishKind(choice.r),dayKcal=[...plan.filter(s=>s.day===d),...ahead].reduce((n,s)=>n+recipeKcal(recipeById[s.recipe])+(s.side?recipeKcal(recipeById[s.side]):0),0)+recipeKcal(choice.r),
    wanted=dayKcal>=2400||mealType(meal)==='snack'?[]:meal==='breakfast'?(recipeKcal(choice.r)<500&&mainKind!=='bread'?['bread']:[]):[...(meal==='lunch'?['soup','salad']:dayKcal<2200?['salad']:[]),...(dayKcal<2050?['bread']:[])].filter(k=>k!==mainKind);
   let side=null;
   for(const kind of wanted){
    for(const r of sides[meal==='breakfast'||kind==='bread'?'breakfast':'main']){
     if(dishKind(r)!==kind||plan.some(s=>s.day===d&&s.side===r.id)||dayKcal+recipeKcal(r)>2500)continue;
     const next={...totals};for(const [k,v] of Object.entries(r.items))next[k]=(next[k]||0)+Math.ceil(v*portions(p));
     const quote=pricer(next);if(quote.missing>choice.missing)continue;
     const hash=[...r.id].reduce((h,c)=>(h*31+c.charCodeAt(0))>>>0,(seed+1)*29+attempt*131+d*71);
     const score=quote.total*0.15+Math.max(0,quote.total-pace)*3+(uses[r.id]||0)*25000+taste(r)+(hash%9000);
     if(!side||score<side.score)side={r,next,score,total:quote.total};
    }
    if(side)break;
   }
   if(side&&side.total<=Math.min(budget*0.92,budget*(at+2)/slots)){totals=side.next;uses[side.r.id]=(uses[side.r.id]||0)+1;slot.side=side.r.id;}
   plan.push(slot);
  }
  const quote=pricer(demands(plan,p));const repeat=Object.values(uses).reduce((s,n)=>s+Math.max(0,n-2),0);
  const score=quote.missing*1e9+Math.max(0,quote.total-budget)*100+repeat*20000+Math.abs(quote.total-budget*0.85)*0.2+qualitySum;
  if(!best||score<best.score)best={plan,score};
 }
 return p.diet==='any'?spreadMeat(best.plan):best.plan;
}
// Meat dishes bunched on some days leave others without any. Moving whole dishes
// between days (lunch with lunch, dinner with dinner) changes neither the
// shopping list nor the price, only the order, so every day gets its share.
// A dish cooked for two days moves together with its second day.
export function spreadMeat(plan){
 plan=plan.map(s=>({...s}));
 const meaty=s=>meatKeys.some(k=>recipeById[s.recipe].items[k]),kcal=s=>recipeKcal(recipeById[s.recipe])+(s.side?recipeKcal(recipeById[s.side]):0);
 const units=()=>plan.map((s,i)=>i).filter(i=>mealType(plan[i].meal)==='main'&&!plan[i].leftover).map(i=>{const j=partner(plan,i);return j<0?[i]:[i,j];});
 const count=d=>plan.filter(s=>s.day===d&&mealType(s.meal)==='main'&&meaty(s)).length;
 const days=[...new Set(plan.map(s=>s.day))];
 for(let round=0;round<30;round++){
  let move=null;
  for(const a of units())for(const b of units()){
   const sa=plan[a[0]],sb=plan[b[0]];
   if(a.length!==b.length||sa.meal!==sb.meal||!meaty(sa)||meaty(sb))continue;
   const da=a.map(i=>plan[i].day),db=b.map(i=>plan[i].day);if(da.some(d=>db.includes(d)))continue;
   const gain=Math.min(...da.map(count))-Math.max(...db.map(count));if(gain<2)continue;
   // The swapped-in dish must not already be on that day, and the day must stay near a normal intake.
   const clash=(u,s)=>u.some(i=>plan.some((x,k)=>k!==i&&x.day===plan[i].day&&(x.recipe===s.recipe||(s.side&&x.side===s.side))));
   if(clash(a,sb)||clash(b,sa))continue;
   const dayK=(u,out,inn)=>u.some(i=>plan.filter(x=>x.day===plan[i].day).reduce((n,x)=>n+kcal(x),0)-kcal(out)+kcal(inn)>2600);
   if(dayK(a,sa,sb)||dayK(b,sb,sa))continue;
   if(!move||gain>move.gain)move={a,b,gain};
  }
  if(!move)break;
  const take=i=>({recipe:plan[i].recipe,side:plan[i].side});const A=take(move.a[0]),B=take(move.b[0]);
  const put=(u,v)=>{for(const i of u){plan[i].recipe=v.recipe;if(v.side)plan[i].side=v.side;else delete plan[i].side;}};
  put(move.a,B);put(move.b,A);
 }
 return plan;
}
export function replacement(plan,index,profile,catalog,today=day()){
 const p=normalizeProfile(profile),slot=plan[index];if(!slot)return null;
 const candidates=recipes.filter(r=>r.id!==slot.recipe&&r.meal===mealType(slot.meal)&&!r.side&&allowed(r,p));
 const ranked=candidates.map(r=>{const next=swapIn(plan,index,r.id),q=pricePlan(next,p,catalog,today);return {next,score:q.missing*1e9+Math.max(0,q.total-p.budget*100)*100+q.total+plan.filter(s=>s.recipe===r.id).length*30000};}).sort((a,b)=>a.score-b.score);
 return ranked[0]?.next||null;
}
// The other day of a dish cooked for two days (or -1).
export function partner(plan,index){
 const slot=plan[index];if(!slot)return -1;
 return plan.findIndex(s=>s.meal===slot.meal&&(slot.leftover?s.day===slot.day-1&&!s.leftover:s.day===slot.day+1&&s.leftover));
}
// Put a dish in a slot; a dish cooked for two days changes on both days.
const swapIn=(plan,index,recipeId)=>{const j=partner(plan,index);return plan.map((s,i)=>i===index||i===j?{...s,recipe:recipeId}:s);};
export function replaceWith(plan,index,recipeId,profile){
 const p=normalizeProfile(profile),slot=plan[index],r=recipeById[recipeId];
 if(!slot||!r||r.side||!allowed(r,p)||r.meal!==mealType(slot.meal))return null;
 return swapIn(plan,index,recipeId);
}
export function shoppingText(quote){return quote.lines.filter(l=>l.need>0).map(l=>`${ingredients[l.key].name}: ${l.need} ${ingredients[l.key].unit}${l.offer?` — ${l.offer.loose?"на развес":l.packs+" уп."} × ${l.offer.name} · ${l.offer.format} · ${money(l.cost)}`:' — цену уточнить'}`).join('\n');}

// Suggest only explicit changes to dislikes; never relax allergies or diet.
export function exclusionSuggestions(profile){
 const p=normalizeProfile(profile),missing=mealAvailability(p).missing;
 if(!missing.length||!p.excluded.length)return [];
 const pool=recipes.filter(r=>allowed(r,{...p,excluded:[]}));
 let sets=[[]];
 for(const meal of [...new Set(missing.map(mealType))]){
  const options=pool.filter(r=>r.meal===meal).map(r=>p.excluded.filter(k=>Object.hasOwn(r.items,k)));
  const unique=new Map();
  for(const a of sets)for(const b of options){const keys=[...new Set([...a,...b])].sort();unique.set(keys.join(','),keys);}
  sets=[...unique.values()].sort((a,b)=>a.length-b.length);
 }
 return sets.filter(keys=>keys.length&&!mealAvailability({...p,excluded:p.excluded.filter(k=>!keys.includes(k))}).missing.length).slice(0,3).map(keys=>({keys,counts:mealAvailability({...p,excluded:p.excluded.filter(k=>!keys.includes(k))}).counts}));
}

export function pantryMatches(profile){
 const p=normalizeProfile(profile);
 return recipes.filter(r=>r.meal!=='snack'&&allowed(r,p)).map(r=>{
  const needs=Object.entries(r.items).map(([key,n])=>({key,missing:p.pantry[key]>0?0:Math.ceil(n*portions(p))}));
  return {recipe:r,missing:needs.filter(n=>n.missing),matched:needs.filter(n=>p.pantry[n.key]>0).length};
 }).filter(x=>x.matched>0).sort((a,b)=>a.missing.length-b.missing.length||b.matched-a.matched||a.recipe.minutes-b.recipe.minutes);
}

// Typical cost of one adult portion on the chosen shelf: a price per gram near
// what that shelf buys ("cheap" the cheapest offers, "middle" and "better"
// higher up), never the single cheapest pack, so one mispriced row does not
// make every dish look free. `basket` (a priced plan) wins: dishes in the menu
// cost exactly what the shopping list pays per gram.
export function unitPrices(catalog,storeIds=null,today=day(),tier='middle',basket=null){
 const all={},any={};
 for(const o of catalog.offers||[]){const price=currentPrice(o,today);if(price===null||!(o.amount>0)||!ingredients[o.ingredient])continue;(any[o.ingredient]||=[]).push(price/o.amount);if(!storeIds||storeIds.includes(o.source))(all[o.ingredient]||=[]).push(price/o.amount);}
 const at={cheap:0.05,middle:0.35,better:0.55}[tier]??0.35;
 // A product missing from the person's shops' price lists is priced from the others, as in the shopping list.
 const units=Object.fromEntries(Object.entries(any).map(([k,list])=>{list=all[k]||list;list.sort((a,b)=>a-b);return [k,list[Math.floor((list.length-1)*at)]];}));
 for(const l of basket?.lines||[])if(l.offer)units[l.key]=l.offer.price/l.offer.amount;
 return units;
}
export function portionCost(r,units){let s=0;for(const [k,n] of Object.entries(r.items)){if(units[k]===undefined){if(k==='salt')continue;return null;}s+=units[k]*n;}return Math.round(s);}
// Every possible swap for one slot with its effect on the shopping bill.
export function replacementOptions(plan,index,profile,catalog,today=day()){
 const p=normalizeProfile(profile),slot=plan[index];if(!slot)return [];
 const pricer=createPricer(catalog,{...p,tier:tierFor(plan,p,catalog,today)},today),pair=partner(plan,index);
 // The bill as the shopping list shows it: the chosen shop, or «Где дешевле».
 const billOf=totals=>p.store&&p.store!=='auto'?pricer(totals,p.store):cheapestBasket(pricer,totals,p),base=billOf(demands(plan,p));
 // A side dish (a salad, a sandwich) is not a meal of its own.
 return recipes.filter(r=>r.id!==slot.recipe&&r.meal===mealType(slot.meal)&&!r.side&&allowed(r,p)).map(r=>{
  const q=billOf(demands(swapIn(plan,index,r.id),p));
  return {id:r.id,delta:q.total-base.total,basis:base.total,over:Math.max(0,q.total-p.budget*100),missing:q.missing>base.missing,used:plan.some(s=>s.recipe===r.id||s.side===r.id),sameDay:plan.some((s,i)=>i!==index&&i!==pair&&(s.day===slot.day||pair>=0&&s.day===plan[pair].day)&&(s.recipe===r.id||s.side===r.id))};
 });
}
// One-tap swap: a dish of about the same price and size that is not already in
// the menu; favourites first. `skip` holds dishes already shown for this slot.
export function quickReplacement(options,currentId,{skip=new Set(),favorites=new Set()}={}){
 const current=recipeById[currentId]||{items:{}},kcal=recipeKcal(current),main=current.meal==='main';
 const proteins=['chicken','egg','cheese','beans','lentils','sausage','mince','pork','beef','cevapi','pljeskavica','grillSausage','bacon','fish','tuna','chickpeas'];
 // Someone who taps "another dish" wants something different: each main product
 // already seen in this slot counts against a dish.
 const keys=r=>Object.entries(r.items).filter(([k])=>!['salt','oil','onion'].includes(k)).sort((a,b)=>b[1]-a[1]).slice(0,2).map(e=>e[0]);
 const seen={};for(const id of [currentId,...skip])for(const k of keys(recipeById[id]||{items:{}}))seen[k]=(seen[k]||0)+1;
 const score=o=>Math.abs(o.delta)+(o.delta>0?o.delta:0)+(o.used?60000:0)+Math.abs(recipeKcal(recipeById[o.id])-kcal)*30-(favorites.has(o.id)?25000:0)+keys(recipeById[o.id]).reduce((n,k)=>n+(seen[k]||0)*12000,0)+(main&&dishKind(recipeById[o.id])==='salad'?40000:0)+(main&&!proteins.some(k=>recipeById[o.id].items[k])?20000:0);
  const usable=options.filter(o=>!o.missing&&!o.sameDay&&!skip.has(o.id));
 return usable.sort((a,b)=>score(a)-score(b))[0]?.id||null;
}
