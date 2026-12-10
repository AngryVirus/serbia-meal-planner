import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import './ru-locale.mjs';
import {generatePlan,normalizeProfile,replacementOptions,quickReplacement,allowed,day,currentPrice} from '../planner.js';
import {recipeById} from '../recipes.js';

const catalog=JSON.parse(readFileSync(new URL('../data/catalog.json',import.meta.url)));
// Evaluate the saved prices on their fetch date, independently of the CI run date.
const today=day(new Date(catalog.fetchedAt));

test('quick swap gives a different allowed dish of the same meal, never repeating while cycling',()=>{
 const profile=normalizeProfile({diet:'vegetarian'}),plan=generatePlan(profile,catalog,3,today),index=1,slot=plan[index];
 const options=replacementOptions(plan,index,profile,catalog,today);
 assert(options.length>3);
 const seen=new Set([slot.recipe]);
 for(let i=0;i<4;i++){
  const id=quickReplacement(options,slot.recipe,{skip:seen});
  assert(id&&!seen.has(id));
  assert(allowed(recipeById[id],profile));
  assert.equal(recipeById[id].meal,recipeById[slot.recipe].meal);
  seen.add(id);
 }
});

test('a favourite of similar price is picked first',()=>{
 const profile=normalizeProfile({}),plan=generatePlan(profile,catalog,2,today),slot=plan[0];
 const options=replacementOptions(plan,0,profile,catalog,today).filter(o=>!o.missing);
 const fav=options.find(o=>Math.abs(o.delta)<3000&&!o.used);
 if(!fav)return;
 assert.equal(quickReplacement(options,slot.recipe,{favorites:new Set([fav.id])}),fav.id);
});

test('saved catalog tests survive clock changes while expired prices stay unusable',t=>{
 const future=new Date(catalog.fetchedAt);future.setUTCFullYear(future.getUTCFullYear()+10);
 t.mock.timers.enable({apis:['Date'],now:future.getTime()});
 const profile=normalizeProfile({});
 assert.equal(currentPrice(catalog.offers[0],day()),null,'real-time pricing still rejects the old fixture');
 assert.throws(()=>generatePlan(profile,catalog,2),{code:'recipe_coverage'});
 const plan=generatePlan(profile,catalog,2,today);
 assert.equal(plan.length,21,'fixture-based generation is independent of the machine clock');
 assert(replacementOptions(plan,0,profile,catalog,today).length>0);
});
