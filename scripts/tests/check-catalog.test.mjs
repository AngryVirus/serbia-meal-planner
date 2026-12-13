import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import {inspectPublished,reportOf} from '../check-catalog.mjs';
import {knownSources} from '../../miniapp/catalog-verify.mjs';
const content=await fs.readFile(new URL('../../miniapp/data/catalog.json',import.meta.url),'utf8');
const now=Date.parse(JSON.parse(content).fetchedAt),known=await knownSources();
const fetcher=async()=>new Response(content);
test('published data must match the verified artifact byte for byte',async()=>{
 const result=await inspectPublished({url:'https://meal.test',expected:content,known,now,fetcher});assert.equal(result.health.ok,true);
 await assert.rejects(inspectPublished({url:'https://meal.test',expected:content+' ',known,now,fetcher}),/publication_mismatch/);
});
test('200 response with invalid catalog and network failures never look healthy',async()=>{
 await assert.rejects(inspectPublished({url:'https://meal.test',known,now,fetcher:async()=>new Response('{}')}),/invalid_catalog/);
 await assert.rejects(inspectPublished({url:'https://meal.test',known,now,fetcher:async()=>new Response('',{status:503})}),/download_failed/);
 const report=reportOf(null,{error:'unreachable'});assert.equal(report.ok,false);assert.match(report.text,/Не удалось/);
});
test('freshness is assessed on the downloaded data, not just HTTP success',async()=>{
 const result=await inspectPublished({url:'https://meal.test',known,now:now+4*86400000,fetcher});
 const report=reportOf(result);assert.equal(report.ok,false);assert.match(report.text,/устарел/);
 assert.equal(reportOf(result).fingerprint,report.fingerprint);
});
test('failed pipeline alerts even when the last published data is still fresh',async()=>{
 const result=await inspectPublished({url:'https://meal.test',known,now,fetcher});
 assert.equal(reportOf(result).ok,true);assert.equal(reportOf(result,{pipelineFailed:true}).ok,false);
});
