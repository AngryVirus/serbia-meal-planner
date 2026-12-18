import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,readdirSync,mkdtempSync,mkdirSync,writeFileSync,rmSync} from 'node:fs';
import {join,relative,dirname} from 'node:path';
import {tmpdir} from 'node:os';
import {fileURLToPath,pathToFileURL} from 'node:url';
import {collectJobModules,relativeImports} from '../job-modules.mjs';
const root=fileURLToPath(new URL('../tgcloud/',import.meta.url));
// The same module map bridge.mjs builds from serverless/tgcloud.
function botSources(){const sources={};const walk=dir=>{for(const e of readdirSync(dir,{withFileTypes:true})){const p=join(dir,e.name);if(e.isDirectory())walk(p);else if(e.name.endsWith('.js'))sources[relative(root,p).slice(0,-3)]=readFileSync(p,'utf8');}};walk(root);return sources;}
const remindJob=readFileSync(new URL('../jobs/remind.js',import.meta.url),'utf8');

test('weekly reminder job is sent with every module it needs, translations included',()=>{
 const selected=collectJobModules('endpoints/remind',remindJob,botSources());
 for(const name of ['endpoints/remind','lib/reminders','lib/retention','lib/broadcast','lib/i18n','lib/config','lib/guards','lib/columns','lib/links'])assert.ok(name in selected,`${name} missing`);
 for(const [name,text] of Object.entries(selected))for(const spec of relativeImports(text)){
  const target=join(dirname(name),spec).replace(/\\/g,'/').slice(0,-3);assert.ok(target in selected,`${name} imports ${spec}, not sent`);
 }
});

test('weekly reminder module set really loads on its own',async t=>{
 // Write only the selected modules to an empty folder, with a stand-in for the platform module, and import the job.
 const dir=mkdtempSync(join(tmpdir(),'remind-job-'));t.after(()=>rmSync(dir,{recursive:true,force:true}));
 writeFileSync(join(dir,'sdk-stub.mjs'),'export const db={},api={};\n');
 for(const [name,text] of Object.entries(collectJobModules('endpoints/remind',remindJob,botSources()))){
  const file=join(dir,`${name}.mjs`);mkdirSync(dirname(file),{recursive:true});
  const depth=name.split('/').length-1,stub=(depth?'../'.repeat(depth):'./')+'sdk-stub.mjs';
  writeFileSync(file,text.replace(/from\s*['"]sdk['"]/g,`from '${stub}'`).replace(/(['"])(\.{1,2}\/[^'"]+)\.js\1/g,'$1$2.mjs$1'));
 }
 const job=await import(pathToFileURL(join(dir,'endpoints/remind.mjs')).href);
 assert.equal(typeof job.default,'function');
 await assert.rejects(job.default({}, {}),/Owner run required/);
});

test('a missing module stops the job before it is sent',()=>{
 assert.throws(()=>collectJobModules('endpoints/x',"import {a} from '../lib/nope.js';",{}),/Job module not found: lib\/nope/);
 assert.throws(()=>collectJobModules('endpoints/x',"import {a} from '../../secret.js';",{}),/outside the bot/);
 assert.deepEqual(relativeImports("import a from './a.js';\nexport {b} from \"../b.js\";\nimport {db} from 'sdk';\nconst c=await import('./c.js');"),['./a.js','../b.js','./c.js']);
});

test('bridge builds the weekly job set from imports, not a hand-written list',()=>{
 const bridge=readFileSync(new URL('../bridge.mjs',import.meta.url),'utf8');
 assert.match(bridge,/collectJobModules\('endpoints\/remind',job,sources\)/);
});
