import fs from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {pathToFileURL} from 'node:url';
import {validateCatalog,knownSources,LIMITS} from '../miniapp/catalog-verify.mjs';
import {catalogHealth} from '../miniapp/catalog-health.js';

export async function inspectPublished({url,expected=null,known,now=Date.now(),fetcher=fetch}){
 const response=await fetcher(url,{cache:'no-store',signal:AbortSignal.timeout(30000)});
 if(!response.ok)throw Error('download_failed');
 const reader=response.body?.getReader();
 let content;
 if(reader){
  const chunks=[];let bytes=0;
  try{while(true){const {value,done}=await reader.read();if(done)break;bytes+=value.byteLength;if(bytes>LIMITS.bytes)throw Error('file_too_large');chunks.push(value);}}
  finally{await reader.cancel();}
  content=Buffer.concat(chunks).toString('utf8');
 }else content=await response.text();
 const data=JSON.parse(content),check=validateCatalog(data,{known,now,bytes:Buffer.byteLength(content)});
 if(!check.ok)throw Error('invalid_catalog');
 if(expected!==null&&content!==expected)throw Error('publication_mismatch');
 return {data,health:catalogHealth(data,now)};
}

export function reportOf(result,{error=null,pipelineFailed=false}={}){
 const problems=error?[error]:[...result.health.problems];
 if(pipelineFailed)problems.push('pipeline_failed');
 const ok=!problems.length;
 const fingerprint=createHash('sha256').update(JSON.stringify(problems.sort())).digest('hex');
 const labels={invalid_fetch_time:'Некорректное время обновления',refresh_overdue:'Каталог не обновлялся больше 36 часов',pipeline_failed:'Последний запуск публикации завершился ошибкой',download_failed:'Опубликованный каталог не удалось скачать',invalid_catalog:'Опубликованный каталог не прошёл проверку',publication_mismatch:'На сайте не появился ожидаемый каталог',unreachable:'Не удалось проверить опубликованный каталог'};
 const details=problems.map(p=>labels[p]||p.replace(':unavailable',': нет доступных цен').replace(':stale',': прайс устарел').replace(':refresh_failed',': обновление не удалось'));
 const dates=result?.health.sources.map(s=>`${s.name}: ${s.date||'нет прайса'}`).join('\n');
 return {ok,fingerprint,text:(ok?'Цены в порядке.':'Нужна проверка цен:\n'+details.join('\n'))+(dates?'\n\n'+dates:'')};
}

if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
 const args=process.argv.slice(2),value=k=>args[args.indexOf(k)+1];
 const url=new URL(value('--url'));
 if(url.protocol!=='https:')throw Error('HTTPS required');
 const expected=args.includes('--expected')?await fs.readFile(value('--expected'),'utf8'):null;
 const known=await knownSources();
 let result,error;
 // Give Pages/CDN time to converge; a mismatch must never count as a successful deploy.
 for(let attempt=0;attempt<5;attempt++){
  try{const fresh=new URL(url);fresh.searchParams.set('check',String(Date.now()));result=await inspectPublished({url:fresh,expected,known});error=null;break;}
  catch(e){error=['download_failed','invalid_catalog','publication_mismatch'].includes(e.message)?e.message:'unreachable';if(attempt<4)await new Promise(r=>setTimeout(r,15000));}
 }
 const report=reportOf(result,{error,pipelineFailed:args.includes('--pipeline-failed')});
 if(args.includes('--report'))await fs.writeFile(value('--report'),JSON.stringify(report));
 console.log(JSON.stringify(report));
 if(error||(!args.includes('--publication')&&!report.ok))process.exitCode=1;
}
