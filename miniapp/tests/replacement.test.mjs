import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import './ru-locale.mjs';
import {generatePlan,normalizeProfile,replacementOptions,quickReplacement,allowed} from '../planner.js';
import {recipeById} from '../recipes.js';

const catalog=JSON.parse(readFileSync(new URL('../data/catalog.json',import.meta.url)));

test('quick swap gives a different allowed dish of the same meal, never repeating while cycling',()=>{
 const profile=normalizeProfile({diet:'vegetarian'}),plan=generatePlan(profile,catalog,3),index=1,slot=plan[index];
 const options=replacementOptions(plan,index,profile,catalog);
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
 const profile=normalizeProfile({}),plan=generatePlan(profile,catalog,2),slot=plan[0];
 const options=replacementOptions(plan,0,profile,catalog).filter(o=>!o.missing);
 const fav=options.find(o=>Math.abs(o.delta)<3000&&!o.used);
 if(!fav)return;
 assert.equal(quickReplacement(options,slot.recipe,{favorites:new Set([fav.id])}),fav.id);
});
