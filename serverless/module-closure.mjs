// Owner-run jobs (bridge.mjs) send the platform a set of modules. A job must send every module it
// imports, directly or through other modules, or the platform cannot load it. Building that set
// from the imports keeps it complete when a job or a library gains an import.
import {readdirSync,readFileSync} from 'node:fs';
import {join,posix,relative,sep} from 'node:path';

// Module specifiers of static imports, re-exports and dynamic import() calls.
const SPECIFIER=/\b(?:import|export)\b[^'";]*?\bfrom\s*['"]([^'"]+)['"]|\bimport\s*['"]([^'"]+)['"]|\bimport\s*\(\s*['"]([^'"]+)['"]\s*\)/g;

export function relativeImports(source){
 return [...source.matchAll(SPECIFIER)].map(m=>m[1]??m[2]??m[3]).filter(spec=>spec.startsWith('./')||spec.startsWith('../'));
}

// Every module the entry needs, keyed as the platform expects: a path relative to the bundle root,
// without ".js", e.g. "lib/i18n". Throws when an import is missing, so the mistake shows up in tests
// instead of as a failed weekly run.
export function importClosure(entryKey,entrySource,sources){
 const bundle={[entryKey]:entrySource},queue=[entryKey];
 while(queue.length){
  const key=queue.shift();
  for(const spec of relativeImports(bundle[key])){
   const target=posix.join(posix.dirname(key),spec).replace(/\.js$/,'');
   if(Object.hasOwn(bundle,target))continue;
   if(typeof sources[target]!=='string')throw Error(`${key} imports ${spec}, but ${target} is not in the bundle`);
   bundle[target]=sources[target];
   queue.push(target);
  }
 }
 return bundle;
}

// Every .js file under the bundle root, keyed by its path without ".js" and always with "/" separators.
export function readSources(root){
 const sources={};
 const walk=dir=>{
  for(const entry of readdirSync(dir,{withFileTypes:true})){
   const path=join(dir,entry.name);
   if(entry.isDirectory())walk(path);
   else if(entry.name.endsWith('.js'))sources[relative(root,path).split(sep).join('/').slice(0,-3)]=readFileSync(path,'utf8');
  }
 };
 walk(root);
 return sources;
}
