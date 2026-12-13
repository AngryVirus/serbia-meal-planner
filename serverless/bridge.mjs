// Private management credential remains in the process environment.
import {readFileSync,readdirSync} from 'node:fs';
import {relative,join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {compareModuleSources} from './deployment-state.mjs';
import {pacedManagement} from './management-pacing.mjs';
for(const key of ['TGCLOUD_DEBUG','TG_CLOUD_API_URL','TGCLOUD_BETA'])delete process.env[key];
const rawClient=await import('./node_modules/@tgcloud/cli/src/api/endpoints.js');
const token=process.env.TGCLOUD_TOKEN;
try{
 if(!/^app\d+:[A-Za-z0-9_-]+$/.test(token||''))throw Error('Missing dedicated Cloud credential');
 const input=JSON.parse(readFileSync(0,'utf8')),root=fileURLToPath(new URL('./tgcloud/',import.meta.url)),sources={};
 const client=['diagnose','deploy'].includes(input.command)?pacedManagement(rawClient):rawClient;
 const walk=dir=>{for(const entry of readdirSync(dir,{withFileTypes:true})){const path=join(dir,entry.name);if(entry.isDirectory())walk(path);else if(entry.name.endsWith('.js'))sources[relative(root,path).slice(0,-3)]=readFileSync(path,'utf8');}};walk(root);
 let result;
 if(input.command==='catalog-alert'){
  const job=readFileSync(new URL('./jobs/catalog-alert.js',import.meta.url),'utf8');
  const core=readFileSync(new URL('./jobs/catalog-alert-core.js',import.meta.url),'utf8');
  result=(await client.runFunction(token,'endpoints/catalog-alert',{'endpoints/catalog-alert':job,'lib/catalog-alert-core':core},input.report,{ownerRun:true})).result;
 }else if(input.command==='remind'){
  // Weekly reminder job: sent as an owner run, never deployed as a public endpoint.
  const job=readFileSync(new URL('./jobs/remind.js',import.meta.url),'utf8');
  // Every module the weekly job imports must be sent with it (reminders, clean-up and their helpers).
  const selected={'lib/links':sources['lib/links'],'lib/reminders':sources['lib/reminders'],'lib/retention':sources['lib/retention'],'lib/broadcast':sources['lib/broadcast'],'lib/config':sources['lib/config'],'lib/guards':sources['lib/guards'],'lib/columns':sources['lib/columns'],'endpoints/remind':job};
  result=(await client.runFunction(token,'endpoints/remind',selected,{},{ownerRun:true})).result;
 }else if(input.command==='diagnose'){
  const routing=await client.getWebhook(token),remote=await client.getFiles(token);
  const text=String(routing.last_error_message||'');
  result={revision:remote.revision,deployed:compareModuleSources(sources,remote.canonical_modules),routing:{in_sync:routing.in_sync,pending:routing.pending_update_count,last_error_date:routing.last_error_date||null,error_hints:['500','502','503','timeout','failed','error','limit','memory'].filter(word=>text.toLowerCase().includes(word))}};
 }else if(input.command==='remote'){const r=await client.getFiles(token);result={revision:r.revision,canonical_modules:r.canonical_modules};}
 else if(input.command==='deploy'){
  const remote=await client.getFiles(token);
  if(Object.keys(remote.canonical_modules||{}).length&&input.expected_revision!==remote.revision)throw Error('Existing remote code requires explicit revision review');
  const deployed=await client.batchDeploy(token,{expected_revision:remote.revision,manifest:Object.keys(sources),changed_sources:sources});
  const installed=await client.getFiles(token),comparison=compareModuleSources(sources,installed.canonical_modules);
  if(installed.revision!==deployed.revision||!comparison.matches_local)throw Error('Installed module verification failed');
  // New handlers (e.g. payments) need Telegram to send those update types too.
  let webhook=await client.getWebhook(token);if(!webhook.in_sync)webhook=await client.syncWebhook(token);
  result={revision:installed.revision,modules:Object.keys(sources).length,verified:true,updates:webhook.allowed_updates,routing_in_sync:webhook.in_sync};
 }else if(input.command==='revision'){const remote=await client.getFiles(token);result={revision:remote.revision,modules:Object.keys(remote.canonical_modules||{})};}
 else if(input.command==='routing')result=await client.getWebhook(token);
 else if(input.command==='sync')result=await client.syncWebhook(token);
 else throw Error('Unsupported command');
 process.stdout.write(JSON.stringify({ok:true,result}));
}catch(error){
 const message=String(error.description||error.message||'')+' '+JSON.stringify(error.parameters||{}).replace(/[_-]/g,' ');
 const categories=[['sqlite_full',/SQLITE_FULL|database or disk is full|storage.{0,30}(quota|limit)/i],['pragma_restricted',/pragma/i],['execution_limit',/time.{0,20}(limit|out)|execution.{0,20}(limit|budget)|memory.{0,20}limit/i],['sql_error',/SQLITE_|SQL error|syntax error|no such (table|column)/i],['source_lease',/Source (busy|lease expired)|Publication lost lease/],['revision_review',/explicit revision review/]];
 const category=categories.find(([,pattern])=>pattern.test(message))?.[0]||'unclassified';
 const vocabulary=['database','quota','limit','size','disk','full','memory','timeout','execution','sql','sqlite','pragma','authorized','denied','syntax','column','table','request','payload','argument','module','invalid','unsupported','function','rate','maximum','rows','bytes','budget','read','only','statement','failed','step','steps','instruction','instructions','row','scanned','scan','exceeded','result','returned','output'];
 const hints=vocabulary.filter(word=>new RegExp('\\b'+word+'\\b','i').test(message));
 process.stdout.write(JSON.stringify({ok:false,status:Number.isInteger(error.status)?error.status:null,retry_after:Number(error.parameters?.retry_after)||null,category,hints,reason:'Management operation failed; private output withheld'}));process.exitCode=1;
}
