import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {notifyCatalog} from '../jobs/catalog-alert-core.js';
const DAY=86400000;
function setup(){const con=new DatabaseSync(':memory:');const bind=p=>Object.fromEntries(Object.entries(p).map(([k,v])=>[k.replace(/^:/,''),v]));return {db:{async run(s,p){return con.prepare(s).run(bind(p));},async get(s,p){return con.prepare(s).get(bind(p));}},close:()=>con.close()};}
const healthy={ok:true,fingerprint:'a'.repeat(64),text:'Цены в порядке.'};
const failed={ok:false,fingerprint:'b'.repeat(64),text:'Прайс устарел.'};
test('only owner is notified: setup, failure, daily repeat and recovery',async t=>{
 const {db,close}=setup();t.after(close);const sent=[],api={async sendMessage(m){sent.push(m);}};
 await notifyCatalog({db,api,report:healthy,now:1});await notifyCatalog({db,api,report:healthy,now:2});assert.equal(sent.length,1);
 await notifyCatalog({db,api,report:failed,now:3});await notifyCatalog({db,api,report:failed,now:4});assert.equal(sent.length,2);
 await notifyCatalog({db,api,report:failed,now:DAY+3});assert.equal(sent.length,3);
 await notifyCatalog({db,api,report:healthy,now:DAY+4});assert.equal(sent.length,4);assert.match(sent[3].text,/восстановлено/);
 assert(sent.every(m=>m.chat_id===340780041));
});
test('failed Telegram delivery is retryable, malformed report cannot send',async t=>{
 const {db,close}=setup();t.after(close);
 await assert.rejects(notifyCatalog({db,api:{async sendMessage(){throw Error('offline');}},report:failed,now:1}),/offline/);
 const sent=[];await notifyCatalog({db,api:{async sendMessage(m){sent.push(m);}},report:failed,now:2});assert.equal(sent.length,1);
 await assert.rejects(notifyCatalog({db,api:{},report:{...failed,fingerprint:'invalid'}}),/Invalid/);
});
