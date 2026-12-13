import './ru-locale.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import {compareBasket} from '../store-comparison.js';
const today='2026-12-10';
const offer=(source,ingredient,regular,extra={})=>({source,ingredient,regular,amount:1000,date:today,format:source,name:ingredient,...extra});
const profile={stores:['lidl','maxi'],quality:'better'};

test('same basket compares whole packs in one chain and the cheapest pair',()=>{
 const catalog={offers:[offer('lidl','rice',10000),offer('lidl','carrot',30000),offer('maxi','rice',30000),offer('maxi','carrot',10000)]};
 const c=compareBasket({rice:1200,carrot:500},profile,catalog,today);
 assert.equal(c.bestSingle.total,50000);
 assert.equal(c.bestPair.total,30000);
 assert.equal(c.savings,20000);
 assert.equal(c.bestPair.lines[0].packs,2);
 assert.deepEqual(c.bestPair.lines.map(l=>l.offer.source),['lidl','maxi']);
});
test('missing prices are not imported from a third chain or treated as savings',()=>{
 const catalog={offers:[offer('lidl','rice',10000),offer('maxi','carrot',10000),offer('gomex','egg',1000)]};
 const c=compareBasket({rice:100,carrot:100},profile,catalog,today);
 assert.equal(c.bestSingle,null);assert.equal(c.bestPair.total,20000);assert.equal(c.savings,null);
 const missing=compareBasket({rice:100,egg:1},profile,catalog,today);
 assert.equal(missing.bestPair,null);assert.equal(missing.bestSingle,null);assert.equal(missing.single[0].missing,1);
});
test('one chain never combines incompatible formats, including inside a pair',()=>{
 const catalog={offers:[offer('lidl','rice',100,{format:'A'}),offer('lidl','carrot',100,{format:'B'}),offer('maxi','egg',100)]};
 const c=compareBasket({rice:100,carrot:100,egg:1},profile,catalog,today);
 assert.equal(c.bestPair,null);assert(c.single.every(q=>!q.complete));
});
test('expired and future prices are excluded; promotions respect their dates',()=>{
 const catalog={offers:[offer('lidl','rice',10,{date:'2026-12-07'}),offer('lidl','rice',10,{date:'2026-12-11'}),offer('maxi','rice',1000,{discount:500,begin:'2026-12-10',end:'2026-12-10'})]};
 assert.equal(compareBasket({rice:100},profile,catalog,today).bestSingle.total,500);
 assert.equal(compareBasket({rice:100},{stores:['maxi']},catalog,'2026-12-12').bestSingle.total,1000);
 assert.equal(compareBasket({rice:100},profile,catalog,'2026-12-14').bestSingle,null);
});
test('pantry and leftover quantities are deducted once; loose weights are not rounded to packs',()=>{
 const catalog={offers:[offer('lidl','rice',1000),offer('lidl','carrot',1000,{loose:true})]};
 const c=compareBasket({rice:2000,carrot:1000},{...profile,pantry:{rice:1},leftovers:{carrot:250}},catalog,today);
 assert.equal(c.needs,1);assert.equal(c.bestSingle.total,750);assert.equal(c.bestSingle.lines[0].need,750);
 const empty=compareBasket({rice:100},{...profile,pantry:{rice:1}},catalog,today);assert.equal(empty.needs,0);assert.equal(empty.bestSingle.total,0);
});
