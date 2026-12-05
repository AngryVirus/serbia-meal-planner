// Checks a published price catalog before it is written, cached or deployed, and picks the
// newest copy that passes. Only the fields the app reads are allowed: an unknown field,
// unknown store, wrong date or implausible number makes the whole catalog invalid, so a
// broken feed can never replace the last verified one. No user data and no secrets belong
// in a catalog; the field whitelist is what keeps them out.
import fs from 'node:fs/promises';
import path from 'node:path';
import {fileURLToPath,pathToFileURL} from 'node:url';
import {ingredients} from './recipes.js';

const ROOT=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
const DAY=24*3600*1000;
export const LIMITS={bytes:20_000_000,offers:50_000,sources:20,failures:50,amount:10000,regular:50_000_000};
const TOP_KEYS=['schema','fetchedAt','license','sources','failures','offers'];
const SOURCE_KEYS=['alias','name','date','count','url'];
const OFFER_KEYS=['ingredient','amount','source','store','format','name','regular','discount','begin','end','date','loose'];
const FAILURE_KEYS=['source','reason'];

const plain=(value,keys)=>value!==null&&typeof value==='object'&&!Array.isArray(value)&&Object.keys(value).every(k=>keys.includes(k));
const text=(value,max)=>typeof value==='string'&&value.length<=max&&!/[\u0000-\u001f\u007f]/.test(value);
const isDay=value=>{
  if(typeof value!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(value))return false;
  const d=new Date(value+'T00:00:00Z');
  return !Number.isNaN(d.getTime())&&d.toISOString().slice(0,10)===value;
};
const optionalDay=value=>value===null||value===undefined||isDay(value);

// Reads the store list the collector uses: alias → {id, name}.
export async function knownSources(root=ROOT){
  const list=JSON.parse(await fs.readFile(path.join(root,'collector','sources.json'),'utf8'));
  return new Map(list.map(s=>[s.alias,{id:s.id,name:s.name}]));
}

// Returns {ok, reason}. `known` (from knownSources) also checks each store's identity.
export function validateCatalog(data,{known=null,now=Date.now(),bytes=null}={}){
  const fail=reason=>({ok:false,reason});
  if(bytes!==null&&bytes>LIMITS.bytes)return fail('file too large');
  if(!plain(data,TOP_KEYS))return fail('unexpected top-level fields, or not an object');
  if(data.schema!==1)return fail('unknown schema');
  if(typeof data.fetchedAt!=='string'||Number.isNaN(Date.parse(data.fetchedAt)))return fail('bad fetch time');
  if(!text(data.license,100))return fail('bad license');
  if(!Array.isArray(data.sources)||data.sources.length===0||data.sources.length>LIMITS.sources)return fail('bad store list');
  if(!Array.isArray(data.offers)||data.offers.length>LIMITS.offers)return fail('bad price list');
  if(!Array.isArray(data.failures)||data.failures.length>LIMITS.failures)return fail('bad failure list');

  const stores=new Map();
  for(const s of data.sources){
    if(!plain(s,SOURCE_KEYS))return fail('unexpected store fields');
    if(typeof s.alias!=='string'||!/^[a-z0-9]{2,20}$/.test(s.alias)||stores.has(s.alias))return fail('bad or repeated store alias');
    if(!text(s.name,100)||!isDay(s.date)||!Number.isSafeInteger(s.count)||s.count<0)return fail(`bad store entry ${s.alias}`);
    if(!/^https:\/\/data\.gov\.rs\/sr\/datasets\/[a-f0-9]{24}\/$/.test(s.url))return fail(`bad store link ${s.alias}`);
    if(known){
      const k=known.get(s.alias);
      if(!k||k.name!==s.name||s.url!==`https://data.gov.rs/sr/datasets/${k.id}/`)return fail(`store ${s.alias} is not one of the known stores`);
    }
    stores.set(s.alias,s);
  }

  const counts=new Map();
  for(const o of data.offers){
    if(!plain(o,OFFER_KEYS))return fail('unexpected price fields');
    const store=stores.get(o.source);
    if(!store)return fail('price from a store that is not listed');
    if(o.store!==store.name)return fail('price store name does not match its store');
    if(!Object.prototype.hasOwnProperty.call(ingredients,o.ingredient))return fail('unknown ingredient');
    if(!Number.isFinite(o.amount)||o.amount<=0||o.amount>LIMITS.amount)return fail('implausible amount');
    if(!Number.isSafeInteger(o.regular)||o.regular<=0||o.regular>LIMITS.regular)return fail('implausible price');
    if(o.discount!==null&&o.discount!==undefined&&(!Number.isSafeInteger(o.discount)||o.discount<=0||o.discount>LIMITS.regular))return fail('implausible discount');
    if(!text(o.name,200))return fail('bad product name');
    if(o.format!==null&&o.format!==undefined&&!text(o.format,100))return fail('bad format');
    if(!isDay(o.date))return fail('bad price date');
    if(Date.parse(o.date)>now+2*DAY)return fail('price date is in the future');
    if(!optionalDay(o.begin)||!optionalDay(o.end))return fail('bad promotion dates');
    if(o.loose!==undefined&&typeof o.loose!=='boolean')return fail('bad loose flag');
    counts.set(o.source,(counts.get(o.source)||0)+1);
  }
  for(const s of data.sources){
    if((counts.get(s.alias)||0)!==s.count)return fail(`price count does not match for ${s.alias}`);
  }
  for(const f of data.failures){
    if(!plain(f,FAILURE_KEYS)||!text(f.source,40)||!text(f.reason,300))return fail('bad failure entry');
  }
  return {ok:true,reason:'ok'};
}

// A short description for the log: which stores, dated when, how many prices.
export function summarize(data){
  return {fetchedAt:data.fetchedAt,stores:data.sources.map(s=>({alias:s.alias,date:s.date,count:s.count})),prices:data.offers.length};
}

async function writeAtomic(file,content){
  await fs.writeFile(file+'.tmp',content);
  await fs.rename(file+'.tmp',file);
}

// Writes the catalog only if it passes the check. A failed check leaves the file untouched.
export async function commitVerifiedCatalog(file,data,{known=null,now=Date.now()}={}){
  const content=JSON.stringify(data,null,2)+'\n';
  const check=validateCatalog(data,{known,now,bytes:Buffer.byteLength(content)});
  if(!check.ok)throw new Error(`Catalog not written: ${check.reason}`);
  await writeAtomic(file,content);
  return summarize(data);
}

// Reads a candidate file; returns the parsed catalog, or null with the reason it was refused.
async function readCandidate(file,known,now){
  let content;
  try{content=await fs.readFile(file,'utf8');}catch{return {data:null,reason:'missing'};}
  let data;
  try{data=JSON.parse(content);}catch{return {data:null,reason:'not valid JSON'};}
  const check=validateCatalog(data,{known,now,bytes:Buffer.byteLength(content)});
  return check.ok?{data,content,reason:'ok'}:{data:null,reason:check.reason};
}

// Picks the first candidate that passes the check (candidates are in order of preference),
// and writes it to `output`. Returns what was chosen and what was refused.
export async function selectPrevious(output,candidates,{known=null,now=Date.now()}={}){
  const refused=[];
  for(const file of candidates){
    const {data,content,reason}=await readCandidate(file,known,now);
    if(!data){refused.push({file:path.basename(file),reason});continue;}
    if(path.resolve(file)!==path.resolve(output))await writeAtomic(output,content);
    return {selected:path.basename(file),summary:summarize(data),refused};
  }
  return {selected:null,refused};
}

if(process.argv[1]&&import.meta.url===pathToFileURL(path.resolve(process.argv[1])).href){
  const [command,...args]=process.argv.slice(2);
  const known=await knownSources();
  if(command==='check'){
    const {data,reason}=await readCandidate(args[0],known,Date.now());
    if(!data){console.error(`Catalog refused: ${reason}`);process.exit(1);}
    console.log(JSON.stringify({ok:true,bytes:(await fs.stat(args[0])).size,...summarize(data)}));
  }else if(command==='select'){
    const [output,...candidates]=args;
    const result=await selectPrevious(output,candidates,{known});
    for(const r of result.refused)console.log(JSON.stringify({refused:r.file,reason:r.reason}));
    console.log(JSON.stringify({selected:result.selected,...(result.selected?{summary:result.summary}:{})}));
  }else{
    console.error('Usage: catalog-verify.mjs check FILE | select OUTPUT CANDIDATE...');
    process.exit(2);
  }
}
