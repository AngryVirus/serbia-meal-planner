import test from 'node:test';
import assert from 'node:assert/strict';
import './ru-locale.mjs';
import {ingredients,defaults,recipeById,recipes,cookingMethods} from '../recipes.js';
import {generatePlan,pricePlan,createPricer,currentPrice,allowed,normalizeProfile,replacement,replaceWith,demands,leftoverItems} from '../planner.js';
import {classify,catalogRows} from '../catalog.mjs';
const today='2026-12-02';
const offers=Object.keys(ingredients).map((k,i)=>({id:String(i),ingredient:k,amount:k==='egg'?10:1000,source:'lidl',format:'Lidl',regular:10000,date:today,name:k}));
const catalog={offers};
test('family portions buy the sum of rounded quantities shown in each recipe',()=>{
 const p={...defaults,adults:1,children:1};
 const plan=[{day:0,meal:'breakfast',recipe:'eggs-tomato'},{day:1,meal:'breakfast',recipe:'eggs-tomato'}];
 assert.equal(demands(plan,p).egg,8);
});
test('shopping buys whole packs, and an item marked as at home is not bought',()=>{
 const without=createPricer(catalog,{...defaults},today)({rice:1400});
 assert.equal(without.lines[0].need,1400);assert(without.total>0);
 const withPantry=createPricer(catalog,{...defaults,pantry:{rice:1}},today)({rice:1400});
 assert.equal(withPantry.lines[0].need,0);assert.equal(withPantry.total,0);
});
test('unknown and expired prices are not zero-cost coverage or a budget success',()=>{
 const plan=[{day:0,meal:'breakfast',recipe:'oats-apple'}];
 const q=pricePlan(plan,defaults,{offers:[]},today);assert.equal(q.complete,false);assert.equal(q.withinBudget,false);assert.equal(q.missing,3);
 assert.equal(currentPrice({...offers[0],date:'2026-11-29'},today),null);
 assert.equal(currentPrice({...offers[0],date:'2026-12-03'},today),null);
});
test('promotion activates only between inclusive begin/end dates',()=>{
 const o={...offers[0],discount:7000,begin:'2026-12-01',end:'2026-12-02'};
 assert.equal(currentPrice(o,today),7000);assert.equal(currentPrice({...o,begin:'2026-12-03'},today),10000);assert.equal(currentPrice({...o,end:'2026-12-01'},today),10000);
});
test('a shop picked in the shopping list prices there; products missing from its list are estimated from other shops',()=>{
 const rows=[{...offers[0],ingredient:'rice',source:'maxi',format:'Maxi',regular:20000,amount:1000},{...offers[0],ingredient:'rice',source:'lidl',format:'Lidl',regular:26000,amount:1000},{...offers[0],ingredient:'carrot',source:'maxi',format:'Maxi',regular:9000,amount:1000}];
 const p={...defaults,stores:['lidl','maxi']},price=createPricer({offers:rows},p,today);
 const mixed=price({rice:1000,carrot:1000},null),lidl=price({rice:1000,carrot:1000},'lidl');
 assert.equal(mixed.lines.find(l=>l.key==='rice').offer.source,'maxi');
 assert.equal(lidl.lines.find(l=>l.key==='rice').offer.source,'lidl');
 const carrot=lidl.lines.find(l=>l.key==='carrot');assert.equal(carrot.estimate,true);assert.equal(carrot.cost,9000);assert.equal(lidl.missing,0);
 // Not in any chosen shop at all: still estimated from the rest of the market.
 const only=createPricer({offers:rows},{...defaults,stores:['lidl']},today)({carrot:1000});assert.equal(only.missing,0);assert.equal(only.lines[0].estimate,true);
});
test('allergen and vegan filters remain enforced in generation and replacement',()=>{
 const p=normalizeProfile({...defaults,diet:'vegan',allergens:['gluten'],maxMinutes:45});
 const plan=generatePlan(p,catalog,0,today);assert.equal(plan.length,21);
 for(const s of plan){const r=recipeById[s.recipe];assert(allowed(r,p));for(const k of Object.keys(r.items))assert(!ingredients[k].animal&&!ingredients[k].vegetarian&&!ingredients[k].allergens?.includes('gluten'));}
 const next=replacement(plan,0,p,catalog,today);if(next)assert(allowed(recipeById[next[0].recipe],p));
});
test('insufficient recipe coverage is explicit, not silently relaxed',()=>{
 assert.throws(()=>generatePlan({...defaults,diet:'vegan',allergens:['gluten'],maxMinutes:15},catalog,0,today),/мало рецептов/);
 assert.throws(()=>generatePlan({...defaults,stores:[]},catalog,0,today),/магазин/);
});
test('very low budget never fabricates affordability',()=>{
 const expensive={offers:offers.map(o=>({...o,regular:1000000}))};
 const plan=generatePlan({...defaults,budget:500},expensive,0,today);const q=pricePlan(plan,{...defaults,budget:500},expensive,today);assert.equal(q.complete,true);assert.equal(q.withinBudget,false);
});
test('stored invalid settings are bounded and sanitized',()=>{
 const p=normalizeProfile({adults:Infinity,children:-4,budget:'bad',pantry:{rice:-1,milk:NaN,evil:100},meals:'bad',stores:['unknown']});
 assert.equal(p.adults,2);assert.equal(p.children,0);assert.equal(p.budget,7000);assert.deepEqual(p.pantry,{});assert.deepEqual(p.stores,[]);
});
test('product mapping rejects sauces, pet food, bakery salt, canned tomatoes and uncertain weights',()=>{
 for(const name of ['Kuvani paradajz Tomatino 1.03kg','Paradajz oljusteni Gustona 400g','Kifla kim I morska so Kircanski 100g','Mleko za mačke 2x200ml','SVEŽE POVRĆE PAPRIKA CRVENA DŽAK CCA 6 KG','Suncokretovo ulje 500g','Jogurt jagoda 400g','Pileći file dimljeni 500g','Pirinac 500g 1kg'])assert.equal(classify({name}),null,name);
 assert.deepEqual(classify({name:'Ovsene pahuljice MK16 500g'}),{ingredient:'oats',amount:500});
 assert.deepEqual(classify({name:'Jaja M 10/1 MK20 10kom.'}),{ingredient:'egg',amount:10});
 assert.equal(classify({name:'Jaja M 10/1 15kom.'}),null);
 assert.equal(catalogRows([{name:'Socivo Gustona 400g'}],{alias:'maxi'}).length,0);
});
test('available pantry can cover missing prices without inventing purchases',()=>{
 const q=createPricer({offers:[]},{...defaults,pantry:{rice:500}},today)({rice:200});assert.equal(q.missing,0);assert.equal(q.total,0);assert.equal(q.lines[0].need,0);
});

test('every recipe has explicit valid methods and mixed cooking needs every method',()=>{
 for(const r of recipes){assert(r.methods.length>0);assert(r.methods.every(m=>cookingMethods[m]));}
 assert(!allowed(recipeById['chicken-pasta'],normalizeProfile({...defaults,methods:['boil','stew']})));
 assert(allowed(recipeById['chicken-potato'],normalizeProfile({...defaults,methods:['bake']})));
});
test('oven-only generation and replacements do not introduce frying or boiling',()=>{
 const p=normalizeProfile({...defaults,methods:['bake']});
 const plan=generatePlan(p,catalog,0,today);
 assert(plan.every(s=>recipeById[s.recipe].methods.every(m=>m==='bake')));
 const index=plan.findIndex(s=>s.meal==='lunch'),next=replacement(plan,index,p,catalog,today);
 assert(next);assert(next.every(s=>recipeById[s.recipe].methods.every(m=>m==='bake')));
 assert.throws(()=>generatePlan({...defaults,methods:[]},catalog,0,today),/способ/);
 assert.equal(normalizeProfile({}).methods.length,5);
});

test('expanded collection is valid and covers simple one-method meals',()=>{
 assert(recipes.length>=100);assert.equal(new Set(recipes.map(r=>r.id)).size,recipes.length);
 for(const r of recipes){assert(r.steps.length>=2,r.id);for(const [key,n] of Object.entries(r.items)){assert(ingredients[key],key);assert(n>0,r.id);}}
 for(const methods of [['boil'],['fry'],['bake'],['raw'],['stew']]){
  const p=normalizeProfile({...defaults,methods,maxMinutes:45});const plan=generatePlan(p,catalog,0,today);
  assert.equal(plan.length,21);assert(plan.every(s=>allowed(recipeById[s.recipe],p)));
 }
 const veganBoiled=normalizeProfile({...defaults,diet:'vegan',methods:['boil']});
 assert.equal(generatePlan(veganBoiled,catalog,0,today).length,21);
});

test('new vegan breakfasts support raw, baked and stewed full-week plans',()=>{
 for(const method of ['raw','bake','stew']){
  const p=normalizeProfile({...defaults,diet:'vegan',allergens:['milk','egg'],methods:[method],maxMinutes:45});
  // Too few vegan dinners for one method still gives a menu: dishes repeat across
  // the week, and twice in one day only when a single dish fits at all.
  let plan;try{plan=generatePlan(p,catalog,0,today);}catch(e){assert.equal(e.code,'recipe_coverage',method);continue;}
  assert.equal(plan.length,21,method);
  const mains=new Set(plan.filter(s=>recipeById[s.recipe].meal==='main').map(s=>s.recipe));
  if(mains.size>1)for(let d=0;d<7;d++){const ids=plan.filter(s=>s.day===d).map(s=>s.recipe);assert.equal(new Set(ids).size,ids.length,method+' day '+d);}
  for(const slot of plan){
   const recipe=recipeById[slot.recipe];
   assert(allowed(recipe,p),recipe.id);
   assert.deepEqual(recipe.methods,[method]);
   for(const key of Object.keys(recipe.items))assert(!ingredients[key].animal&&!ingredients[key].vegetarian,key);
  }
  const next=replacement(plan,0,p,catalog,today);
  assert(next,method);assert(allowed(recipeById[next[0].recipe],p));
 }
});


test('disliked foods stay excluded from generated menus and chosen replacements',()=>{
 const p=normalizeProfile({...defaults,excluded:['mushroom','onion','unknown','mushroom']});
 assert.deepEqual(p.excluded,['mushroom','onion']);
 const plan=generatePlan(p,catalog,0,today);
 for(const slot of plan)assert(Object.keys(recipeById[slot.recipe].items).every(k=>!p.excluded.includes(k)));
 const lunch=plan.findIndex(s=>s.meal==='lunch');
 const blocked=recipes.find(r=>r.meal==='main'&&r.items.mushroom);
 assert.equal(replaceWith(plan,lunch,blocked.id,p),null);
 const good=recipes.find(r=>r.meal==='main'&&allowed(r,p)&&r.id!==plan[lunch].recipe);
 const next=replaceWith(plan,lunch,good.id,p);
 assert.equal(next[lunch].recipe,good.id);assert.equal(plan[lunch].recipe===good.id,false);
 assert.equal(replaceWith(plan,0,good.id,p),null,'main cannot replace breakfast');
 assert.equal(replaceWith(plan,-1,good.id,p),null);
});

test('recovery suggestions restore all meals without relaxing allergies or diet',async()=>{
 const {exclusionSuggestions,mealAvailability}=await import('../planner.js');
 const p=normalizeProfile({...defaults,diet:'vegan',allergens:['gluten'],excluded:Object.keys(ingredients),maxMinutes:60});
 const suggestions=exclusionSuggestions(p);assert.ok(suggestions.length);
 for(const {keys} of suggestions){const recovered={...p,excluded:p.excluded.filter(k=>!keys.includes(k))};assert.equal(mealAvailability(recovered).missing.length,0);for(const k of keys){assert.ok(!ingredients[k].animal&&!ingredients[k].vegetarian);assert.ok(!ingredients[k].allergens?.includes('gluten'));}}
 assert.deepEqual(exclusionSuggestions({...p,methods:[]}),[]);
});

test('new store preferences persist and a store without prices is never free',()=>{
 for(const store of ['aman','metro','matijevic','idea'])assert.deepEqual(normalizeProfile({...defaults,stores:[store]}).stores,[store]);
 const p={...defaults,stores:['lidl']};const q=pricePlan([{day:0,meal:'breakfast',recipe:'oats-apple'}],p,{offers:[],sources:[]},today);assert.deepEqual(normalizeProfile({...defaults,stores:['mixmarkt']}).stores,[]);
 assert.ok(q.missing>0);assert.equal(q.complete,false);assert.equal(q.withinBudget,false);
});

test('bread and ready-to-eat sausage produce sandwiches with quantity-aware pantry matching',async()=>{
 const {pantryMatches}=await import('../planner.js');
 const p={...defaults,adults:1,children:0,pantry:{bread:100,sausage:70}};
 const matches=pantryMatches(p);assert.equal(matches[0].recipe.id,'sausage-sandwich');assert.deepEqual(matches[0].missing,[]);
 assert.ok(pantryMatches({...p,pantry:{sausage:70}}).find(x=>x.recipe.id==='sausage-sandwich').missing.some(x=>x.key==='bread'));
 assert.ok(!pantryMatches({...p,excluded:['sausage']}).some(x=>x.recipe.items.sausage));
 assert.ok(!pantryMatches({...p,allergens:['soy']}).some(x=>x.recipe.items.sausage));
 assert.ok(!pantryMatches({...p,diet:'vegetarian'}).some(x=>x.recipe.items.sausage));
});

test('a day adds up to a normal adult intake, with salads and light soups only as extras',async()=>{
 const {recipeKcal}=await import('../nutrition.js');const {dishKind}=await import('../planner.js');
 const p={...defaults,budget:6000,adults:2},plan=generatePlan(p,catalog,0,today);
 for(let d=0;d<p.days;d++){const k=plan.filter(s=>s.day===d).reduce((n,s)=>n+recipeKcal(recipeById[s.recipe])+(s.side?recipeKcal(recipeById[s.side]):0),0);assert(k>=1600&&k<=2500,`day ${d+1}: ${k} kcal`);}
 assert(plan.every(s=>!recipeById[s.recipe].side),'a light salad or soup is never the whole meal');
 assert(plan.filter(s=>s.meal!=='breakfast').every(s=>dishKind(recipeById[s.recipe])!=='salad'));
 assert(plan.some(s=>s.meal==='lunch'&&s.side&&dishKind(recipeById[s.side])==='soup'),'lunch comes with soup');
 const sides=plan.filter(s=>s.side).map(s=>s.side);assert(sides.every(id=>recipeById[id].side));
 const q=pricePlan(plan,p,catalog,today),without=pricePlan(plan.map(({side,...s})=>s),p,catalog,today);assert(q.total>without.total,'extras are in the shopping list');
});

test('snacks fill five meals a day when the budget allows and go first when it is tight',async()=>{
 const {mealType}=await import('../planner.js');
 const meals=['breakfast','snack1','lunch','snack2','dinner'];
 const rich=generatePlan({...defaults,budget:9000,adults:1,meals},catalog,0,today);
 assert.equal(rich.filter(s=>mealType(s.meal)==='snack').length,14);
 assert(rich.filter(s=>mealType(s.meal)==='snack').every(s=>recipeById[s.recipe].meal==='snack'&&!s.side));
 assert.equal(rich.filter(s=>mealType(s.meal)!=='snack').length,21);
 const poor=generatePlan({...defaults,budget:300,adults:2,meals},catalog,0,today);
 assert.equal(poor.filter(s=>mealType(s.meal)!=='snack').length,21,'main meals are never dropped');
 assert(poor.filter(s=>mealType(s.meal)==='snack').length<14,'snacks are dropped first');
});

test('no dish twice a day and at most three times a week, even with narrow settings',()=>{
 for(const input of [{},{methods:['fry'],maxMinutes:30},{methods:['fry','raw'],maxMinutes:15},{diet:'vegetarian',methods:['boil','stew'],maxMinutes:30},{budget:3000,adults:3}]){
  const p=normalizeProfile({...defaults,...input});let plan;
  try{plan=generatePlan(p,catalog,1,today);}catch(e){assert.equal(e.code,'recipe_coverage');continue;}
  const uses={};
  for(let d=0;d<p.days;d++){const ids=plan.filter(s=>s.day===d).flatMap(s=>[s.recipe,s.side].filter(Boolean));assert.equal(new Set(ids).size,ids.length,JSON.stringify(input));}
  for(const s of plan)uses[s.recipe]=(uses[s.recipe]||0)+1;
  assert(Math.max(...Object.values(uses))<=3,JSON.stringify(input));
  for(const s of plan)if(s.meal!=='breakfast')assert(!recipeById[s.recipe].side||s.meal.startsWith('snack'),s.recipe);
 }
});
test('product shelf: cheap costs least, better most, auto falls back to cheap when short of money',()=>{
 const offers=['cheap','mid1','mid2','mid3','dear'].flatMap((n,i)=>Object.keys(ingredients).map(k=>({id:n+k,ingredient:k,amount:1000,source:'lidl',format:'Lidl',regular:1000*(i+1),date:today,name:n})));
 const p={...defaults,stores:['lidl']},plan=generatePlan({...p,quality:'cheap'},{offers},0,today);
 const total=quality=>pricePlan(plan,{...p,quality},{offers},today).total;
 assert(total('cheap')<total('middle'));assert(total('middle')<total('better'));
 assert.equal(pricePlan(plan,{...p,quality:'auto',budget:100000},{offers},today).tier,'middle');
 assert.equal(pricePlan(plan,{...p,quality:'auto',budget:500},{offers},today).tier,'cheap');
});
test('disliking fish also keeps tuna out of the menu',()=>{
 const p=normalizeProfile({...defaults,excluded:['fish']});
 assert(!recipes.filter(r=>r.items.tuna).some(r=>allowed(r,p)));
});
test('one-shop mode buys in the shop the person picked',()=>{
 const offers=['lidl','maxi'].flatMap((source,i)=>Object.keys(ingredients).map(k=>({id:source+k,ingredient:k,amount:1000,source,format:source,regular:source==='lidl'?2000:1000,date:today,name:k})));
 const p=normalizeProfile({...defaults,stores:['lidl','maxi'],shopping:'single',store:'lidl'});
 const plan=generatePlan(p,{offers},0,today),q=pricePlan(plan,p,{offers},today);
 assert(q.lines.filter(l=>l.offer).every(l=>l.offer.source==='lidl'));
 assert(pricePlan(plan,{...p,store:'auto'},{offers},today).lines.filter(l=>l.offer).every(l=>l.offer.source==='maxi'));
});
test('ready-to-eat cold cuts count as sausage; raw sausages, frankfurters and raw cuts do not',()=>{
 for(const [name,amount] of [['Pariska kobasica MK30 350g',350],['Praška šunka, narezak MK18 100g',100],['Mortadella Bologna MK10 150g',150],['Posebne salame MK16 200g',200],['Suva pečenica narezak MK24 100g',100],['NAREZAK MESNI K PLUS 150G',150]])
  assert.deepEqual(classify({name}),{ingredient:'sausage',amount},name);
 for(const name of ['SVEZA DOMACA KOBASICA JOKIC','Pileća viršla MK20 500g','Carnex pašteta sa šunkom MK14 75g','Čajni kolutići MK12 800g','JUN. BUT B/K "BELA PECENICA"','SMRZNUTI CURECI MEDALJONI SA CURECOM SUNKOM 1KG','DIVACKA GRIL KOBASICA VAKUUM','ARO SVINJSKA PEČENICA'])
  assert.notEqual(classify({name,unit:'kg'})?.ingredient,'sausage',name);
});
test('cooking every other day: lunch and dinner come back the next day and change together',async()=>{
 const {partner,replacementOptions,mealType}=await import('../planner.js');
 const p={...defaults,budget:7000,adults:2,cooking:'twice'},plan=generatePlan(p,catalog,0,today);
 for(const s of plan.filter(s=>s.leftover)){const prev=plan.find(x=>x.day===s.day-1&&x.meal===s.meal);assert.equal(s.recipe,prev.recipe);assert.equal(s.day%2,1);}
 assert(plan.some(s=>s.leftover),'some meals are leftovers');
 assert(plan.filter(s=>s.leftover).every(s=>mealType(s.meal)==='main'),'breakfast is made fresh');
 const i=plan.findIndex(s=>s.leftover),j=partner(plan,i);assert(j>=0);assert.equal(partner(plan,j),i);
 const opt=replacementOptions(plan,j,p,catalog,today).find(o=>!o.missing&&!o.sameDay);
 const next=replaceWith(plan,j,opt.id,p);assert.equal(next[i].recipe,opt.id);assert.equal(next[j].recipe,opt.id);
 const daily=generatePlan({...p,cooking:'daily'},catalog,0,today);assert(!daily.some(s=>s.leftover));
});
test('price lists: fractions, wrong products and per-kg prices next to big packs',async()=>{
 const {packageMeasure}=await import('../lib/domain.js');const {dropImplausible}=await import('../catalog.mjs');
 assert.equal(packageMeasure('PASULJ TETOVAC 1/2KG ALLORO').amount,500);
 assert.equal(packageMeasure('1/4 KG SIR').amount,250);
 assert.equal(packageMeasure('MLEKO 1L 6/1').amount,1000);
 const c=name=>classify({name,unit:'',regular:20000})?.ingredient||null;
 for(const name of ['PARADAJZ POLPA 400G MUTTI','PARADAJZ KOMADI 400G HEINZ','Kecap paradajz pvc Heinz 342g','Pavlaka masl.paradajz Moja kravica 150g','Kikirki Puter 470G Granum','Puter od badema Lucar 170g','SMRZNUTO TESTO ALFA MINI KIHI SA FETA SIROM 500G','Bezglut.cajni kolutici heljda NP 300g','Pavlaka za kafu 10% MK15 20x10g','Mesni hleb SK4 500g','So Finish 1.5kg','120G FLIPS CAROBNJACI SUNKA','SMRZNUTA PITA JABUKA CIMET 600G','1KG MC KROMPIR WEDGES','PASULJ BELI 400G GARDEN GOOD','Krastavac Maxi 680g','ŠAMPINJONI CELI 700G LIBERO','Peglana paprika Maxi 550g','Torteloni rikota i spanać MK12 500g','BRAŠNO KUKUR ŽUTO INTEG 500G DREN','TESTENINA ALFA SPIRALE SA VRGANJEM 300G','Paradajz čeri, 500g 500g','PARADAJZ CHERRY 400G MUTTI'])assert.equal(c(name),null,name);
 assert.equal(classify({name:'JAPANSKA JABUKA KAKI  KG',unit:'kg',regular:20000}),null);
 assert.equal(classify({name:'PLATANO BANANA KG',unit:'kg',regular:20000}),null);
 for(const [name,key] of [['Paradajz šljivar roma, 500g 500g','tomato'],['Paradajz, 1kg 1kg','tomato'],['PASULJ TETOVAC 1KG ALLORO','beans'],['Šampinjoni, 400g 400g','mushroom'],['Maslac Moja kravica 200g','butter'],['Beli pasulj - Gradištanac MK18 500g','beans'],['Krompir beli, 2kg 2kg','potato']])assert.equal(c(name),key,name);
 const rows=[...Array(10)].map((_,i)=>({ingredient:'carrot',amount:1000,regular:9000+i*1000})).concat([{ingredient:'carrot',amount:5000,regular:5499,name:'5KG ARO SARGAREPA'}]);
 const kept=dropImplausible(rows);assert.equal(kept.length,10);assert(!kept.some(r=>r.name));
});
test('a dish in the menu costs per portion what the shopping list pays for it',async()=>{
 const {unitPrices,portionCost,portions}=await import('../planner.js');
 const p={...defaults,budget:7000,adults:2},plan=generatePlan(p,catalog,0,today),q=pricePlan(plan,p,catalog,today),units=unitPrices(catalog,normalizeProfile(p).stores,today,q.tier,q);
 const eaten=plan.reduce((s,x)=>s+[x.recipe,x.side].filter(Boolean).reduce((t,id)=>t+portionCost(recipeById[id],units),0)*portions(normalizeProfile(p)),0);
 const bought=q.lines.reduce((s,l)=>s+(l.offer&&l.need?l.cost*l.need/(l.offer.loose?l.need:l.packs*l.offer.amount):0),0);
 assert(Math.abs(eaten-bought)<=plan.length*200,`${eaten} vs ${bought}`);
 const cheap=unitPrices(catalog,null,today,'cheap'),better=unitPrices(catalog,null,today,'better');
 assert(Object.keys(cheap).every(k=>cheap[k]<=better[k]),'a better shelf never looks cheaper');
});
test('plain pasta and bread never match egg pasta or milk bread (vegan and allergy menus)',()=>{
 for(const name of ['Testenina sa jajima MK15 500g','TESTENINA SA JAJIMA FETTUCI 500G TR','HLEB TOST PUTER&MLEKO 500G KLAS','HLEB DON DON TOST MLEČNI 500G'])assert.equal(classify({name,regular:20000}),null,name);
 assert.equal(classify({name:'TESTENINA TAGLIATELLE BEZ JAJA 500G',regular:20000})?.ingredient,'pasta');
 assert.equal(classify({name:'HLEB BELI 500G',regular:9000})?.ingredient,'bread');
});
test('vegetarian and vegan menus use only products their diet allows',()=>{
 for(const diet of ['vegetarian','vegan']){const p=normalizeProfile({...defaults,diet});const plan=generatePlan(p,catalog,0,today);
  for(const s of plan)for(const id of [s.recipe,s.side].filter(Boolean))for(const k of Object.keys(recipeById[id].items)){const i=ingredients[k];assert(!i.animal,diet+' '+id+' '+k);if(diet==='vegan')assert(!i.vegetarian&&!i.allergens?.some(a=>a==='milk'||a==='egg'),id+' '+k);}}
});
test('automatic replacement never puts a side dish (salad, soup) in place of a meal',()=>{
 const p=normalizeProfile(defaults),plan=generatePlan(p,catalog,0,today);
 for(const i of [0,1,2,5]){const next=replacement(plan,i,p,catalog,today);if(next)assert(!recipeById[next[i].recipe].side,next[i].recipe);}
});

test('leftovers count by amount: only the missing part is bought',()=>{
 const q=createPricer(catalog,{...defaults,leftovers:{rice:600}},today)({rice:1400});
 const l=q.lines[0];assert.equal(l.need,800);assert.equal(l.pantry,600);assert.equal(l.packs,1);
 const all=createPricer(catalog,{...defaults,leftovers:{rice:2000}},today)({rice:1400});assert.equal(all.lines[0].need,0);assert.equal(all.total,0);
 assert.deepEqual(normalizeProfile({leftovers:{rice:-5,evil:3,pasta:'250'}}).leftovers,{pasta:250});
 assert.deepEqual(normalizeProfile({pantry:{rice:1},leftovers:{rice:300}}).leftovers,{},'marked as at home wins');
});
test('leftover list keeps dry goods and skips fresh food and small rests',()=>{
 const q=createPricer(catalog,{...defaults},today)({rice:1400,chicken:500,bread:300,pasta:950,egg:4,tomato:200,oil:432,tuna:300});
 const items=leftoverItems(q);const keys=items.map(i=>i.key);
 assert(keys.includes('rice'));assert.equal(items.find(i=>i.key==='rice').amount,600);
 assert(keys.includes('egg'));assert(!keys.includes('chicken'));assert(!keys.includes('bread'));assert(!keys.includes('tomato'));assert(!keys.includes('pasta'),'50 g is too little to offer');
 assert.equal(items.find(i=>i.key==='oil').amount,560);assert(!keys.includes('tuna'),'an opened can does not keep');
});
