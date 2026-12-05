import fs from 'node:fs/promises';
import {publishedCatalog} from './catalog.mjs';
const input=process.argv[2],output=process.argv[3];
if(!input||!output)throw Error('Usage: node miniapp/export-catalog.mjs INPUT OUTPUT');
const snapshot=JSON.parse(await fs.readFile(input,'utf8'));
// The committed catalog is the last good snapshot: a store that fails to download, or whose
// new prices fail the check against its own published prices (catalog.mjs), keeps its rows.
let previous=null;try{previous=JSON.parse(await fs.readFile(output,'utf8'));}catch{}
const {offers,sources,failures,held}=publishedCatalog(snapshot,previous);
for(const h of held)console.log(JSON.stringify({source:h.source,status:'kept_previous',reason:h.reason}));
const data={schema:1,fetchedAt:snapshot.fetchedAt,license:'Serbian Open Data License',sources,failures,offers};
await fs.writeFile(output+'.tmp',JSON.stringify(data,null,2)+'\n');await fs.rename(output+'.tmp',output);
console.log(JSON.stringify({offers:offers.length,ingredients:[...new Set(offers.map(o=>o.ingredient))].length,sources:data.sources.map(s=>({alias:s.alias,count:s.count,date:s.date}))}));
