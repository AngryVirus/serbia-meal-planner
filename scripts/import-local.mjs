import fs from 'node:fs/promises';
import {knownSources,validateCatalog,commitVerifiedCatalog} from '../miniapp/catalog-verify.mjs';
import {plausibleSource} from '../miniapp/catalog.mjs';
import {day} from '../miniapp/planner.js';
const [input,output]=process.argv.slice(2),known=await knownSources();
async function read(file){
 const bytes=(await fs.stat(file)).size;
 if(bytes>20000000)throw Error('Oversize catalog');
 const data=JSON.parse(await fs.readFile(file,'utf8'));
 const check=validateCatalog(data,{known,bytes});
 if(!check.ok)throw Error(check.reason);
 return data;
}
const incoming=await read(input),live=await read(output);
const age=Date.now()-Date.parse(incoming.fetchedAt);
if(age< -300000||age>6*3600000)throw Error('Expired upload');
const today=Date.parse(day());
let changed=0;
for(const s of incoming.sources){
 const id=s.alias,old=live.sources.find(x=>x.alias===id);
 const days=(today-Date.parse(s.date))/86400000;
 if(!s.count||days<0||days>2||incoming.failures.some(f=>f.source===id))continue;
 if(old&&(old.date>s.date||(old.date===s.date&&Date.parse(live.fetchedAt)>Date.parse(incoming.fetchedAt))))continue;
 const rows=incoming.offers.filter(o=>o.source===id);
 if(rows.some(o=>o.date!==s.date)||!plausibleSource(rows,live.offers.filter(o=>o.source===id)).ok)continue;
 live.sources=live.sources.filter(x=>x.alias!==id).concat(s);
 live.offers=live.offers.filter(o=>o.source!==id).concat(rows);
 live.failures=live.failures.filter(f=>f.source!==id);
 console.log(id,s.date,s.count);
 changed++;
}
if(!changed)throw Error('No usable updates');
if(Date.parse(incoming.fetchedAt)>Date.parse(live.fetchedAt))live.fetchedAt=incoming.fetchedAt;
await commitVerifiedCatalog(output,live,{known});
