import fs from 'node:fs/promises';
import {publishedCatalog} from './catalog.mjs';
import {commitVerifiedCatalog,knownSources,validateCatalog} from './catalog-verify.mjs';
const input=process.argv[2],output=process.argv[3];
if(!input||!output)throw Error('Usage: node miniapp/export-catalog.mjs INPUT OUTPUT');
const known=await knownSources();
const snapshot=JSON.parse(await fs.readFile(input,'utf8'));
// The file at OUTPUT is the last verified catalog: a store that fails to download, or whose
// new prices fail the check against its own published prices (catalog.mjs), keeps its rows.
// Only a catalog that passes the structural check is used as the previous one.
let previous=null;
try{
  const text=await fs.readFile(output,'utf8');
  const candidate=JSON.parse(text);
  const check=validateCatalog(candidate,{known,bytes:Buffer.byteLength(text)});
  if(check.ok)previous=candidate;else console.log(JSON.stringify({previous:'ignored',reason:check.reason}));
}catch{}
const {offers,sources,failures,held}=publishedCatalog(snapshot,previous);
for(const h of held)console.log(JSON.stringify({source:h.source,status:'kept_previous',reason:h.reason}));
const data={schema:1,fetchedAt:snapshot.fetchedAt,license:'Serbian Open Data License',sources,failures,offers};
// Refuses (and leaves OUTPUT as it was) when the new catalog does not pass the check.
const summary=await commitVerifiedCatalog(output,data,{known});
console.log(JSON.stringify({offers:offers.length,ingredients:[...new Set(offers.map(o=>o.ingredient))].length,sources:summary.stores}));
