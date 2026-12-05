import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import {JSDOM} from 'jsdom';

test('the budget screen suggests a sum for the household until the person types their own',async()=>{
 const html=await fs.readFile(new URL('../index.html',import.meta.url),'utf8');
 const dom=new JSDOM(html,{url:'https://meal.test/',pretendToBeVisual:true});
 const w=dom.window;
 for(const name of ['window','document','location','localStorage'])globalThis[name]=name==='window'?w:w[name];
 w.scrollTo=()=>{};
 w.matchMedia=()=>({matches:false});
 w.HTMLElement.prototype.animate=function(){return {cancel(){}};};
 w.HTMLDialogElement.prototype.showModal=function(){this.open=true;};
 w.HTMLDialogElement.prototype.close=function(){this.open=false;this.dispatchEvent(new w.Event('close'));};
 const catalog=JSON.parse(await fs.readFile(new URL('../data/catalog.json',import.meta.url),'utf8'));
 // The build adds these suggestions to the catalog; three households are enough here.
 catalog.budgets={date:'2026-12-02',rows:{7:[{portions:1,budget:5000},{portions:2,budget:8000},{portions:3,budget:11000}]}};
 globalThis.fetch=async()=>({ok:true,json:async()=>catalog});
 await import('../app.js?budget-screen-test');
 const $=s=>w.document.querySelector(s);
 const click=s=>{const el=$(s);assert(el,s);el.click();};
 const settle=()=>new Promise(r=>setTimeout(r,150));
 const typeBudget=v=>{const el=$('#budget');el.value=String(v);el.dispatchEvent(new w.Event('input',{bubbles:true}));};
 const label=()=>$('.budget-card .field-title').textContent;
 click('[data-route="setup"]');await settle();
 for(let i=0;i<4;i++)click('[data-action="next"]');
 assert.match($('#step-content h2').textContent,/бюджет/);
 assert.equal(label(),'Рекомендуемый бюджет на неделю');
 assert.equal($('#budget').value,'8000');                      // two adults by default
 assert.equal($('#budget-explain').hidden,true);
 click('[data-budget-help]');
 assert.equal($('#budget-explain').hidden,false);
 assert.match($('#budget-explain').textContent,/на всю семью/);
 typeBudget(6000);
 assert.equal(label(),'Ваш бюджет на неделю');                  // the caption follows at once
 assert.match($('.budget-note').textContent,/Вернуть рекомендуемый/);
 click('.budget-reset');
 assert.equal($('#budget').value,'8000');
 assert.equal(label(),'Рекомендуемый бюджет на неделю');
 click('[data-step="1"]');
 click('[data-counter="adults"][data-delta="1"]');              // a third adult: the suggestion follows
 click('[data-step="4"]');
 assert.equal($('#budget').value,'11000');
 const saved=JSON.parse(w.localStorage.getItem('dobar-plan-v1'));
 assert.equal(saved.profile.budget,11000);
 assert.equal(saved.profile.budgetAuto,true);
});
