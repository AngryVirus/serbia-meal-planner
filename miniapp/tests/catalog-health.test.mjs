import './ru-locale.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import {sourceHealth,catalogHealth} from '../catalog-health.js';
import {stores} from '../stores.js';
const now=Date.parse('2026-12-10T12:00:00Z');
const catalog=()=>({fetchedAt:'2026-12-10T07:00:00Z',failures:[],sources:stores.map(s=>({alias:s.id,date:'2026-12-10'})),offers:stores.map(s=>({source:s.id,date:'2026-12-10',regular:1000}))});
test('all configured feeds must be current, including a missing feed',()=>{
 assert.equal(catalogHealth(catalog(),now).ok,true);
 const c=catalog();c.sources.pop();c.offers.pop();assert(catalogHealth(c,now).problems.includes('gomex:unavailable'));
});
test('failed refresh is reported separately from usable retained prices',()=>{
 const c=catalog();c.failures=[{source:'lidl',reason:'http_503'}];
 const s=sourceHealth(c,'2026-12-10').find(s=>s.id==='lidl');assert.equal(s.freshness,'fresh');assert.equal(s.failed,true);
 assert(catalogHealth(c,now).problems.includes('lidl:refresh_failed'));
});
test('fresh fetch time cannot disguise stale offers or a stalled refresh',()=>{
 const c=catalog();c.sources[0].date=c.offers[0].date='2026-12-07';
 assert.equal(sourceHealth(c,'2026-12-10')[0].freshness,'stale');assert.equal(catalogHealth(c,now).ok,false);
 const c2=catalog();c2.fetchedAt='2026-12-08T06:00:00Z';assert(catalogHealth(c2,now).problems.includes('refresh_overdue'));
});
test('two-day boundary remains usable, future dates and empty prices do not',()=>{
 const c=catalog();c.sources[0].date=c.offers[0].date='2026-12-08';assert.equal(sourceHealth(c,'2026-12-10')[0].freshness,'fresh');
 c.sources[0].date=c.offers[0].date='2026-12-11';assert.equal(sourceHealth(c,'2026-12-10')[0].freshness,'unavailable');
 c.offers=[];assert(sourceHealth(c,'2026-12-10').every(s=>s.freshness==='unavailable'));
});
test('card indicators distinguish today, the previous two days and unusable prices',()=>{
 const c=catalog();
 for(const [date,indicator] of [['2026-12-10','fresh'],['2026-12-09','recent'],['2026-12-08','recent'],['2026-12-07','unavailable'],['2026-12-11','unavailable']]){
  c.sources[0].date=c.offers[0].date=date;
  assert.equal(sourceHealth(c,'2026-12-10')[0].indicator,indicator,date);
 }
 c.sources[0].date=c.offers[0].date='2026-12-10';
 c.failures=[{source:'lidl',reason:'network_error'}];
 assert.equal(sourceHealth(c,'2026-12-10')[0].indicator,'fresh','retained usable prices stay available after a failed refresh');
 c.offers=[];
 assert(sourceHealth(c,'2026-12-10').every(s=>s.indicator==='unavailable'));
});
