import fs from 'node:fs/promises';
import {catalogRows,dropImplausible} from './catalog.mjs';
const input=process.argv[2],output=process.argv[3];
if(!input||!output)throw Error('Usage: node miniapp/export-catalog.mjs INPUT OUTPUT');
const snapshot=JSON.parse(await fs.readFile(input,'utf8'));
let offers=dropImplausible(snapshot.sources.flatMap(s=>catalogRows(s.offers,s.source)));
// A store that failed today keeps its last published rows; the app still hides
// any price older than two days, so this only bridges short outages.
let previous=null;try{previous=JSON.parse(await fs.readFile(output,'utf8'));}catch{}
const fresh=new Set(snapshot.sources.map(s=>s.source.alias));
const kept=(previous?.sources||[]).filter(s=>!fresh.has(s.alias)&&(snapshot.failures||[]).some(f=>f.source===s.alias));
offers.push(...(previous?.offers||[]).filter(o=>kept.some(s=>s.alias===o.source)));
const data={schema:1,fetchedAt:snapshot.fetchedAt,license:'Serbian Open Data License',sources:[...snapshot.sources.map(s=>({alias:s.source.alias,name:s.source.name,date:s.date,count:offers.filter(o=>o.source===s.source.alias).length,url:`https://data.gov.rs/sr/datasets/${s.source.id}/`})),...kept],failures:snapshot.failures||[],offers};
await fs.writeFile(output+'.tmp',JSON.stringify(data,null,2)+'\n');await fs.rename(output+'.tmp',output);
console.log(JSON.stringify({offers:offers.length,ingredients:[...new Set(offers.map(o=>o.ingredient))].length,sources:data.sources.map(s=>({alias:s.alias,count:s.count,date:s.date}))}));
