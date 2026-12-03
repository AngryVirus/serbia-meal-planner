import fs from 'node:fs/promises';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
const root=path.dirname(fileURLToPath(import.meta.url)),out=path.join(root,'dist');
await fs.rm(out,{recursive:true,force:true});
await fs.mkdir(path.join(out,'data'),{recursive:true});
for(const file of ['index.html','cookbook.html','cookbook.js','style.css','experience.css','quiz.js','kitchen.js','stores.js','app.js','visuals.js','food-photos.js','planner.js','pantry.js','nutrition.js','shop-code.js','snacks.js','recipes-meat.js','recipes.js','recipes-extra.js','recipes-batch-2.js','recipes-batch-3.js','recipes-batch-4.js','recipes-batch-5.js','recipes-batch-6.js','more-recipes.js','icon.svg','manifest.webmanifest'])await fs.copyFile(path.join(root,file),path.join(out,file));
await fs.copyFile(path.join(root,'data/catalog.json'),path.join(out,'data/catalog.json'));
await fs.copyFile(path.join(root,'data/world-recipes.json'),path.join(out,'data/world-recipes.json'));
await fs.cp(path.join(root,'assets'),path.join(out,'assets'),{recursive:true});
// Version every page and module link so Telegram never mixes old and new files.
const version=Date.now().toString(36);
for(const file of await fs.readdir(out)){
 if(!/\.(html|js)$/.test(file))continue;
 const p=path.join(out,file),text=await fs.readFile(p,'utf8');
 await fs.writeFile(p,text.replace(/((?:from|import)\s*\(?\s*['"]|(?:src|href)=")(\.\/[\w.-]+\.(?:js|css))(['"])/g,`$1$2?v=${version}$3`));
}
console.log('Static Mini App built in '+out);
