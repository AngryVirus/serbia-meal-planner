for (const key of ['TGCLOUD_DEBUG','TG_CLOUD_API_URL','TGCLOUD_BETA']) delete process.env[key];
const {runFunction} = await import('./node_modules/@tgcloud/cli/src/api/endpoints.js');
const source = `import {fetch} from 'sdk';
export default async function(input,ctx) {
 if (ctx?.ownerRun !== true) throw Error('Owner run required');
 const response = await fetch('https://data.gov.rs/api/1/datasets/68f203a18b8ba3a1d826fa77/', {headers:{'Accept':'application/json','User-Agent':'SerbiaMealPlanner/1.0'}});
 const body = await response.text();
 let dataset = null;
 try { const value = JSON.parse(body); dataset = {id:value.id,resources:Array.isArray(value.resources)?value.resources.length:null}; } catch {}
 return {status:response.status,dataset,bodyPrefix:dataset?null:body.slice(0,100)};
}`;
try {
 const result = await runFunction(process.env.TGCLOUD_TOKEN,'handlers/message',{'handlers/message':source},{},{ownerRun:true});
 console.log(JSON.stringify({result:result.result}));
} catch(error) {
 console.log(JSON.stringify({ok:false,status:Number.isInteger(error.status)?error.status:null,reason:'Remote probe failed; private details withheld'}));
 process.exitCode=1;
}
