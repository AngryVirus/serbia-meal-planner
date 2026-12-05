import test from 'node:test';
import assert from 'node:assert/strict';
import {defaults,ingredients} from '../recipes.js';
import {normalizeProfile,recommendedBudget} from '../planner.js';
import {budgetTable} from '../budget-table.mjs';
const today='2026-12-02';
const offers=Object.keys(ingredients).map((k,i)=>({id:String(i),ingredient:k,amount:k==='egg'?10:1000,source:'lidl',format:'Lidl',regular:10000,date:today,name:k}));
const catalog={offers};
const measured={date:today,rows:{7:[{portions:1,budget:5000},{portions:2,budget:8000},{portions:3,budget:11000}],3:[{portions:1,budget:2500}]}};

test('a profile without a typed budget takes the suggestion; a saved budget stays as typed',()=>{
 assert.equal(normalizeProfile({}).budgetAuto,true);
 assert.equal(normalizeProfile(defaults).budgetAuto,true);
 assert.equal(normalizeProfile({budget:6000}).budgetAuto,false);
 assert.equal(normalizeProfile({budget:6000,budgetAuto:true}).budgetAuto,true);
});

test('the suggested budget is read off the measured households by portions',()=>{
 const at=(adults,children=0,extra={})=>recommendedBudget({...defaults,adults,children,...extra},measured);
 assert.equal(at(1),5000);
 assert.equal(at(2),8000);
 assert.equal(at(2,1),10000);            // 2.65 portions: 9 950 RSD, rounded up to 500
 assert.equal(at(4),14000);              // beyond the measured households: the same straight line
 assert.equal(at(2,0,{days:3}),5000);    // only one measured household for three days: scaled by portions
 assert.equal(at(2,0,{quality:'cheap'}),null); // only the middle food level is measured
 assert.equal(recommendedBudget(defaults,null),null);
});

test('the build measures one household with the planner, rounded up to 500 RSD',()=>{
 const table=budgetTable(catalog,today,{days:[3],households:[[1,0]]});
 assert.equal(table.rows[3].length,1);
 assert.equal(table.rows[3][0].portions,1);
 assert.equal(table.rows[3][0].budget%500,0);
 assert(table.rows[3][0].budget>0);
 assert.equal(recommendedBudget({...defaults,adults:1,days:3},table),table.rows[3][0].budget);
 // No prices at all: nothing is measured, and the build does not fail.
 assert.deepEqual(budgetTable({offers:[]},today,{days:[3],households:[[1,0]]}).rows[3],[]);
});

test('snacks raise the suggestion by the measured factor',()=>{
 const withSnacks={...measured,snacks:{1:1.1,2:1.2}};
 const at=meals=>recommendedBudget({...defaults,adults:2,children:0,meals},withSnacks);
 assert.equal(at(['breakfast','lunch','dinner']),8000);
 assert.equal(at(['breakfast','snack1','lunch','dinner']),9000);            // 8 000 × 1.1 = 8 800, rounded up to 500
 assert.equal(at(['breakfast','snack1','lunch','snack2','dinner']),10000); // 8 000 × 1.2 = 9 600
});
