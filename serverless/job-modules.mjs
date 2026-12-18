// Builds the module set for an owner-run job: the job itself plus every bot module it imports,
// directly or through other modules. Listing them by hand once missed lib/i18n, and the weekly
// reminder then failed to start.
import {posix} from 'node:path';
const importPattern=/(?:\bimport|\bexport)\s*(?:[^'"]*?\sfrom\s*)?['"]([^'"]+)['"]|\bimport\s*\(\s*['"]([^'"]+)['"]\s*\)/g;
export function relativeImports(text){
 const found=new Set();
 for(const match of String(text).matchAll(importPattern)){const spec=match[1]||match[2];if(spec.startsWith('.'))found.add(spec);}
 return [...found];
}
// entry: the module name the job runs as (e.g. 'endpoints/remind'); sources: name (no .js) → text.
export function collectJobModules(entry,entryText,sources){
 const selected={[entry]:entryText},queue=[entry];
 while(queue.length){
  const name=queue.shift();
  for(const spec of relativeImports(selected[name])){
   if(!spec.endsWith('.js'))throw Error(`Job import without .js: ${spec} in ${name}`);
   const target=posix.normalize(posix.join(posix.dirname(name),spec)).slice(0,-3);
   if(target.startsWith('..'))throw Error(`Job import outside the bot: ${spec} in ${name}`);
   if(Object.prototype.hasOwnProperty.call(selected,target))continue;
   if(typeof sources[target]!=='string')throw Error(`Job module not found: ${target} (imported by ${name})`);
   selected[target]=sources[target];queue.push(target);
  }
 }
 return selected;
}
