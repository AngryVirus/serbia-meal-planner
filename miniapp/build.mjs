import fs from 'node:fs/promises';
import path from 'node:path';
import {metaTag,policy} from './csp.mjs';
import {budgetTable} from './budget-table.mjs';
import {day} from './planner.js';
import {fileURLToPath} from 'node:url';
const root=path.dirname(fileURLToPath(import.meta.url)),out=path.join(root,'dist');
await fs.rm(out,{recursive:true,force:true});
await fs.mkdir(path.join(out,'data'),{recursive:true});
for(const file of ['index.html','style.css','experience.css','quiz.js','kitchen.js','cook.js','stores.js','app.js','visuals.js','food-photos.js','planner.js','pantry.js','nutrition.js','shop-code.js','snacks.js','recipes-meat.js','recipes-fresh.js','recipes.js','recipes-extra.js','recipes-batch-2.js','recipes-batch-3.js','recipes-batch-4.js','recipes-batch-5.js','recipes-batch-6.js','more-recipes.js','icon.svg','manifest.webmanifest'])await fs.copyFile(path.join(root,file),path.join(out,file));
// The catalog, plus the budget each household is suggested: measured here, on the day's
// prices (budget-table.mjs), so the suggestions follow the morning price refresh.
const catalogData=JSON.parse(await fs.readFile(path.join(root,'data/catalog.json'),'utf8'));
try{catalogData.budgets=budgetTable(catalogData,day());}catch(error){console.warn('No budget suggestions in this build: '+error.message);}
await fs.writeFile(path.join(out,'data/catalog.json'),JSON.stringify(catalogData));
await fs.cp(path.join(root,'assets'),path.join(out,'assets'),{recursive:true});
// Version every page and module link so Telegram never mixes old and new files.
const version=Date.now().toString(36);
for(const file of await fs.readdir(out)){
 if(!/\.(html|js)$/.test(file))continue;
 const p=path.join(out,file),text=await fs.readFile(p,'utf8');
 await fs.writeFile(p,text.replace(/((?:from|import)\s*\(?\s*['"]|(?:src|href)=")(\.\/[\w.-]+\.(?:js|css))(['"])/g,`$1$2?v=${version}$3`));
}
// Telegram's in-app browser can keep an old index.html for a long time. The page
// asks for the current build number (never cached) and reloads itself once
// under a new address when a newer build is out.
await fs.writeFile(path.join(out,'version.json'),JSON.stringify({v:version}));
const check=`<script>(function(){var v='${version}';fetch('./version.json',{cache:'no-store'}).then(function(r){return r.json()}).then(function(d){if(!d||!d.v||d.v===v)return;var u=new URL(location.href);if(u.searchParams.get('v')===d.v)return;u.searchParams.set('v',d.v);location.replace(u.toString())}).catch(function(){})})()</script>`;
// The policy (csp.mjs) hashes the inline version check exactly as written here.
const csp=metaTag(policy(check.slice('<script>'.length,-'</script>'.length)));
for(const file of ['index.html']){const p=path.join(out,file),text=await fs.readFile(p,'utf8');const head=text.match(/<head[^>]*>/);if(!head)throw Error('No <head> in '+file);await fs.writeFile(p,text.replace(head[0],head[0]+csp+check));}
// Offline: a service worker keeps the last loaded app, prices and pictures, so a
// menu and shopping list open in the shop even without internet. Fresh files
// always come first; the saved copy is used only when the network fails.
const shell=['./','./data/catalog.json',...(await fs.readdir(out)).filter(f=>/\.(js|css)$/.test(f)).map(f=>`./${f}?v=${version}`)];
const sw=`const CACHE='mp-offline',V='${version}',SHELL=${JSON.stringify(shell)};
self.addEventListener('install',e=>{self.skipWaiting();e.waitUntil(caches.open(CACHE).then(c=>Promise.all(SHELL.map(u=>fetch(u).then(r=>r.ok&&c.put(u==='./data/catalog.json'?new Request(new URL(u,location.href).href):new Request(new URL(u,location.href).href),r)).catch(()=>{})))));});
self.addEventListener('activate',e=>e.waitUntil((async()=>{const c=await caches.open(CACHE);for(const r of await c.keys()){const u=new URL(r.url),v=u.searchParams.get('v');if(v&&v!==V)await c.delete(r);}await self.clients.claim();})()));
const timeout=(p,ms)=>Promise.race([p,new Promise((_,no)=>setTimeout(()=>no(Error('slow')),ms))]);
self.addEventListener('fetch',e=>{const r=e.request,u=new URL(r.url);
 if(r.method!=='GET'||u.origin!==location.origin||u.pathname.endsWith('/version.json'))return;
 const nav=r.mode==='navigate',key=nav?new Request(new URL('./',location.href)):u.pathname.endsWith('/data/catalog.json')?new Request(u.origin+u.pathname):r;
 if(u.pathname.includes('/assets/'))return e.respondWith(caches.open(CACHE).then(async c=>(await c.match(r))||fetch(r).then(res=>{if(res.ok)c.put(r,res.clone());return res;})));
 e.respondWith(caches.open(CACHE).then(async c=>{try{const res=await timeout(fetch(r),nav?6000:15000);if(res.ok)await c.put(key,res.clone());return res;}catch(err){const hit=await c.match(key);if(hit)return hit;throw err;}}));
});`;
await fs.writeFile(path.join(out,'sw.js'),sw);
console.log('Static Mini App built in '+out);
